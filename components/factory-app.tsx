"use client";
import { SelectField } from "@/components/ui/form-fields";
import {
  EditItemButton,
  ItemRow,
  SelectionBar,
} from "@/components/work-item-actions";
import { useState, useEffect, useRef, useCallback } from "react";
import SettingsPage from "@/components/factory-settings";
import { FactoryAccess, type Changes } from "@/components/factory-access";
import { PlatformAdminAccess } from "@/components/platform-admin-access";
import { useInventoryDesktop } from "@/components/inventory/desktop-access";
import { ActivityFeed } from "@/components/factory-activity";
import { SortableConfiguration } from "@/components/factory-configuration";
import { ItemHistory } from "@/components/factory-history";
import Link from "next/link";
import { inv, platformIsAdmin, type OrgAccess } from "@/lib/inventory/client";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { canWorkAt, type Production, type Status, type Priority, type RecycleBin, purgeRecycleEntry } from "@/lib/factory";
import { factoryHref, factoryView, factoryPages, adminPage, type View } from "@/lib/factory-navigation";
import { App } from "@capacitor/app";
import { Capacitor } from "@capacitor/core";
import { RequireAuth } from "@/components/auth/require-auth";
import { useAuth } from "@/components/auth/auth-provider";
import { ThemeToggle } from "@/components/theme/theme-toggle";
import { BrandLogo } from "@/components/brand-logo";
import {
  EditorForm,
  Viewer,
  Thumbnail,
  clearImageCache,
  type Editor,
} from "@/components/factory-editor";
import { getSupabaseClient } from "@/lib/supabase/client";
import {
  rpc,
  write,
  due,
  message,
  type Fields,
  type Org,
  type Snapshot,
  type Diagram,
  attachmentLabels, type AttachmentKind, type PendingFile,
  type Actor,
  type Item,
} from "@/lib/factory";
import {
  clearLocal,
  enqueue,
  flush,
  cancelUpload,
  pendingNames,
} from "@/lib/factory-queue";


export default function HomePage() {
  return (
    <RequireAuth>
      <Access />
    </RequireAuth>
  );
}
function Access() {
  const inventoryDesktop = useInventoryDesktop();
  const { user, signOut } = useAuth();
  const previous = useRef<Org[]>([]);
  const previousUser = useRef<string | undefined>(undefined);
  const query = useSearchParams();
  const router = useRouter();
  const [orgs, setOrgs] = useState<Org[]>([]),
    [error, setError] = useState("");
  const [inventory, setInventory] = useState<OrgAccess[]>([]);
  const [platformAdmin,setPlatformAdmin]=useState<boolean>();
  const current = query.get("org");
  const check = useCallback(async () => {
    try {
      const [allowed, storeAccess, isPlatformAdmin] = await Promise.all([
        rpc<Org[]>("access"),
        inventoryDesktop ? inv<OrgAccess[]>("access").catch(() => []) : Promise.resolve([]),
        platformIsAdmin(),
      ]);
      setPlatformAdmin(isPlatformAdmin);
      for (const old of previous.current) {
        if (
          !allowed.some((o) => o.id === old.id && o.role === old.role)
        ) {
          void clearLocal("factory:" + user?.id + ":" + old.id);
          clearImageCache();
        }
      }
      previous.current = allowed;
      setOrgs(allowed);
      setInventory(storeAccess);
      setError(
        allowed.length
          ? ""
          : "Factory access is disabled. Contact an administrator.",
      );
    } catch (e) {
      setError(message(e));
      setOrgs([]);
      setInventory([]);
      setPlatformAdmin(false);
    }
  }, [user,inventoryDesktop]);
  useEffect(() => {
    if (previousUser.current !== user?.id) clearImageCache();
    previousUser.current = user?.id;
  }, [user?.id]);
  useEffect(() => {
    const offline = () => {
      setOrgs((old) => old.filter((o) => o.role !== "supervisor"));
      setError("Offline. Reconnect to check access.");
    };
    const poll = () => {
      if (!document.hidden && navigator.onLine) void check();
    };
    queueMicrotask(navigator.onLine ? poll : offline);
    const timer = setInterval(poll, 30000);
    window.addEventListener("offline", offline);
    window.addEventListener("online", poll);
    document.addEventListener("visibilitychange", poll);
    return () => {
      clearInterval(timer);
      window.removeEventListener("offline", offline);
      window.removeEventListener("online", poll);
      document.removeEventListener("visibilitychange", poll);
    };
  }, [check]);
  const org = orgs.find((o) => o.id === current) ?? orgs[0];
  if(platformAdmin)return <PlatformAdminAccess signOut={signOut}/>;
  if (!org || !user)
    return (
      <div className="factory empty">
        <BrandLogo />
        {error || "Checking access…"}
        <button onClick={check}>Retry</button>
        <button onClick={signOut}>Sign out</button>
      </div>
    );
  return (
    <Factory
      key={user.id + org.id + org.role}
      scope={"factory:" + user.id + ":" + org.id}
      org={org}
      orgs={orgs}
      inventory={inventoryDesktop ? inventory.find((entry) => entry.id === org.id) : undefined}
      select={(id) => router.push(factoryHref({ page: "Dashboard" }, id))}
    />
  );
}
const empty: Snapshot = { manager: false, sites: [], statuses: [], priorities: [], rows: [] };
type RecyclePick = { key: string; kind: "site" | "item" | "attachment"; id: string; version?: number; label: string; blockedRestore?: boolean };
const PAGE_CACHE_LIFETIME = 20_000;
function listFilters(site?: string) {
  const query = new URLSearchParams(window.location.search);
  return {
    site_id: site ?? null,
    search_term: query.get("q")?.trim() ?? "",
    status_id: query.get("status") ?? "",
    priority_key: query.get("priority") ?? "",
    deadline_filter: query.get("deadline") ?? "",
    production_only: query.get("state") === "production",
  };
}
function Factory({
  scope,
  org,
  orgs,
  inventory,
  select,
}: {
  scope: string;
  org: Org;
  orgs: Org[];
  inventory?: OrgAccess;
  select: (id: string) => void;
}) {
  const { signOut } = useAuth();
  const pathname = usePathname();
  const query = useSearchParams();
  const router = useRouter();
  const view = factoryView(pathname);
  const [drawer, showDrawer] = useState(false);
  const [data, setData] = useState(empty),
    [people, setPeople] = useState<Actor[]>([]);
  const [recycle, setRecycle] = useState<RecycleBin>({ sites: [], items: [], attachments: [] });
  const [recyclePicks, setRecyclePicks] = useState<Map<string, RecyclePick>>(new Map());
  const recycleSelectAllRef = useRef<HTMLInputElement>(null);
  const [editor, edit] = useState<Editor>(),
    [preview, show] = useState<Diagram>();
  const [error, fail] = useState(""),
    [busy, lock] = useState(false),
    [queueError, setQueueError] = useState("");
  const search = query.get("q") ?? "";
  const status = query.get("status") ?? "";
  const priority = query.get("priority") ?? "";
  const deadline = query.get("deadline") ?? "";
  const siteState = query.get("state") ?? "active";
  const [limit, more] = useState(40);
  const [loadingMore, setLoadingMore] = useState(false);
  const seq = useRef(0);
  const syncing = useRef(false);
  const pageCache = useRef(new Map<string, { snapshot: Snapshot; loadedAt: number }>());
  const loaded = useRef("");
  const navigated = useRef(false);
  const restoringHistory = useRef(false);
  const manager = org.role === "admin" || org.role === "owner";
  const blocked = !manager && adminPage(view.page);
  const [loadedPath, setLoadedPath] = useState("");
  function setFilters(values: Record<string, string>) {
    const url = new URL(window.location.href);
    for (const [key, value] of Object.entries(values)) {
      if (value) url.searchParams.set(key, value);
      else url.searchParams.delete(key);
    }
    window.history.replaceState({ factoryNavigated: window.history.state?.factoryNavigated }, "", url.pathname + url.search);
    more(40);
  }
  const searchFor = (value: string) => setFilters({ q: value });
  const filter = (value: string) => setFilters({ status: value });
  const rank = (value: string) => setFilters({ priority: value });
  const date = (value: string) => setFilters({ deadline: value });
  const [pending, setPending] = useState<{ name: string; request: string }[]>(
    [],
  );
  useEffect(() => {
    if (queueError) void pendingNames(scope).then(setPending);
  }, [scope, queueError]);
  const { page, id, site: siteId } = view;
  const bin = page === "Recycle Bin";
  const [picks, setPicks] = useState<Map<string, Item> | null>(null);
  const selecting = page === "Work Items" && picks !== null;
  function togglePick(i: Item) {
    setPicks((previous) => {
      const next = new Map(previous);
      if (next.has(i.id)) next.delete(i.id);
      else next.set(i.id, i);
      return next;
    });
  }
  const [changes, updateChanges] = useState<Changes>({});
  const [notice, notify] = useState("");
  const [entryNumber, advance] = useState(0);
  const dirtyAccess = Object.keys(changes).length > 0;
  useEffect(() => {
    if (!dirtyAccess && !editor) return;
    const warn = (e: BeforeUnloadEvent) => {
      if (!dirtyAccess && !document.querySelector("[data-factory-dirty=true]")) return;
      e.preventDefault();
      e.returnValue = true;
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirtyAccess, editor]);
  function canLeave() {
    if (editor && busy) return false;
    if (editor && document.querySelector("[data-factory-dirty=true]") && !confirm("Close the editor and leave this page?")) return false;
    if (!dirtyAccess) return true;
    if (busy || !confirm("Discard unsaved Factory access changes?"))
      return false;
    updateChanges({});
    return true;
  }
  async function saveAccess() {
    lock(true);
    fail("");
    notify("");
    try {
      const batch = people.filter((person) => person.id in changes).map((person) => {
        const pending = changes[person.id];
        return {
          id: person.id,
          expected: person.enabled,
          enabled: pending.factory ?? person.enabled,
          inventory: pending.inventory,
          expected_inventory: pending.inventory === undefined ? undefined : !!person.inventory_enabled,
        };
      });
      await rpc("save_access", {
        org: org.id,
        changes: batch,
        request: crypto.randomUUID(),
      });
      pageCache.current.clear();
      setPeople((rows) => rows.map((person) => {
        const pending = changes[person.id];
        if (!pending) return person;
        const enabled = pending.factory ?? person.enabled;
        return { ...person, enabled, inventory_enabled: enabled && (pending.inventory ?? !!person.inventory_enabled) };
      }));
      updateChanges({});
      notify("Factory access saved.");
    } catch (e) {
      fail(message(e));
    } finally {
      lock(false);
    }
  }
  const refresh = useCallback(async (useCached = false) => {
    const num = ++seq.current;
    const { page, id, site } = factoryView(pathname);
    const configPage = adminPage(page) || page === "Settings";
    const filters = page === "Work Items" ? listFilters(site) : undefined;
    const key = filters ? pathname + JSON.stringify(filters) : pathname;
    try {
      if ((!manager && configPage) || page === "Activity" || page === "Not found") {
        setData(empty);
        setPeople([]);
        return;
      }
      const routes: Record<string,string> = {
        Dashboard: "Dashboard Summary", Worksites: "Site Directory",
        "Statuses/Priorities": "Configuration", "Factory Access": "Access roster", Settings: "Access roster", "Recycle Bin": "Work context",
      };
      const rpcPage = routes[page] ?? page;
      const cached = useCached && navigator.onLine ? pageCache.current.get(key) : undefined;
      const fresh = cached && Date.now() - cached.loadedAt < PAGE_CACHE_LIFETIME;
      const snapshotRequest = fresh ? Promise.resolve(cached.snapshot) : filters
        ? rpc<Snapshot>("work_item_list", { org: org.id, ...filters })
        : page === "Factory Access" ? rpc<Snapshot>("access_roster", { org: org.id })
        : rpc<Snapshot>("read", { org: org.id, page: rpcPage, target: id });
      const recycleRequest = page === "Recycle Bin" && manager
        ? rpc<RecycleBin>("recycle_bin", { org: org.id })
        : Promise.resolve<RecycleBin>({ sites: [], items: [], attachments: [] });
      const [snapshot, recycleData] = await Promise.all([snapshotRequest, recycleRequest]);
      if (num !== seq.current) return;
      if (!fresh) {
        if (pageCache.current.size >= 12) {
          const oldest = pageCache.current.keys().next().value;
          if (oldest !== undefined) pageCache.current.delete(oldest);
        }
        pageCache.current.set(key, { snapshot, loadedAt: Date.now() });
      }
      if (page === "Item" && !snapshot.rows.length) fail("This item is no longer available.");
      setPeople(rpcPage === "Access roster" ? snapshot.rows as unknown as Actor[] : []);
      const viewData = rpcPage === "Access roster" ? { ...snapshot, rows: [] }
        : page === "Recycle Bin" ? { ...snapshot, rows: recycleData.items as unknown as Item[] }
        : snapshot;
      setData(viewData);
      setRecycle(recycleData);
      if (!fresh && manager && !id && !configPage)
        try { localStorage.setItem(scope + ":cache:" + pathname, JSON.stringify(viewData)); } catch {}
    } catch (e) {
      if (num !== seq.current) return;
      const cache =
        manager && !navigator.onLine && localStorage.getItem(scope + ":cache:" + pathname);
      if (loaded.current !== pathname) {
        setData(
          cache && !configPage && !["Activity", "Recycle Bin"].includes(page)
            ? JSON.parse(cache)
            : empty,
        );
        setPeople([]);
      }
      fail(
        cache
          ? "Offline · Showing last saved data. Reconnect before saving."
          : message(e),
      );
    } finally {
      if (num === seq.current) {
        loaded.current = pathname;
        setLoadedPath(pathname);
      }
    }
  }, [org.id, manager, scope, pathname, fail]);
  useEffect(() => {
    const timer = window.setTimeout(() => void refresh(true), 0);
    return () => window.clearTimeout(timer);
  }, [refresh]);
  const filterKey = JSON.stringify([search,status,priority,deadline,siteState]);
  const previousFilters = useRef(filterKey);
  const previousFilterPath = useRef(pathname);
  useEffect(() => {
    if (previousFilterPath.current !== pathname) {
      previousFilterPath.current = pathname;
      previousFilters.current = filterKey;
      return;
    }
    if (previousFilters.current === filterKey) return;
    if (page !== "Work Items") { previousFilters.current = filterKey; return; }
    const timer = window.setTimeout(() => {
      previousFilters.current = filterKey;
      void refresh(true);
    }, 220);
    return () => window.clearTimeout(timer);
  }, [filterKey,page,pathname,refresh]);
  async function loadItems() {
    if (!data.list_cursor || loadingMore) return;
    setLoadingMore(true);
    const current = seq.current;
    const requestedUrl = window.location.href;
    try {
      const next = await rpc<Snapshot>("work_item_list", {
        org: org.id, ...listFilters(siteId),
        after_date: data.list_cursor.date, after_id: data.list_cursor.id,
      });
      if (seq.current === current && window.location.href === requestedUrl) {
        setData((prior) => {
          const known = new Set(prior.rows.map(({ id }) => id));
          return { ...next, rows: [...prior.rows,...next.rows.filter((row) => !known.has(row.id))] };
        });
      }
    } catch (e) {
      if (seq.current === current) fail(message(e));
    } finally {
      setLoadingMore(false);
    }
  }
  const syncUploads = useCallback(async (versions: Record<string, number>, updateVisible: boolean) => {
    const originalPath = loaded.current;
    const visibleIds = new Set(Object.keys(versions));
    const { saved, failures } = await flush(scope, org.id, versions);
    const currentPath = loaded.current;
    const current = factoryView(currentPath);
    // Other route snapshots, such as dashboard and worksite totals, remain valid.
    if (saved.size) {
      for (const [key, entry] of pageCache.current) {
        if (entry.snapshot.rows.some((row) => saved.has(row.id))) pageCache.current.delete(key);
      }
    }
    if (updateVisible && currentPath === window.location.pathname) {
      // Read each changed, visible item once after all its uploads finish.
      const affected = [...saved.keys()].filter((id) =>
        current.page === "Item" ? id === current.id
          : current.page === "Work Items" && currentPath === originalPath && visibleIds.has(id),
      );
      const updated = new Map<string, Item>();
      await Promise.all(affected.map(async (id) => {
        try {
          const { rows } = await rpc<Snapshot>("read", { org: org.id, page: "Item", target: id });
          if (rows[0]) updated.set(id, rows[0]);
        } catch {
          if (currentPath === window.location.pathname) fail("Attachment saved. Refresh the item to see it.");
        }
      }));
      if (updated.size && currentPath === loaded.current && currentPath === window.location.pathname) {
        setData((prior) => ({
          ...prior,
          rows: prior.rows.map((row) => {
            const next = updated.get(row.id);
            return next && next.version >= row.version ? next : row;
          }),
        }));
      }
    }
    setQueueError(failures.join(" / "));
  }, [org.id, scope, fail]);
  const sync = useCallback(async (updateVisible = true) => {
    if (syncing.current || !navigator.onLine) return;
    syncing.current = true;
    try {
      const versions = Object.fromEntries(
        data.rows.map((i) => [i.id, i.version]),
      );
      await syncUploads(versions, updateVisible);
    } catch (e) {
      setQueueError(message(e));
    } finally {
      syncing.current = false;
    }
  }, [data.rows, syncUploads]);
  useEffect(() => {
    const online = () => {
      fail("");
      void sync(false).then(() => refresh());
    };
    const offline = () => {
      show(undefined);
      fail("Offline · Viewing saved data. Reconnect to save changes.");
    };
    window.addEventListener("offline", offline);
    window.addEventListener("online", online);
    return () => {
      window.removeEventListener("online", online);
      window.removeEventListener("offline", offline);
    };
  }, [refresh, sync]);
  const started = useRef(false);
  useEffect(() => {
    if (!blocked && !started.current && loadedPath === pathname) {
      started.current = true;
      void sync();
    }
  }, [blocked, loadedPath, pathname, sync]);
  function resetNavigation() {
    setPicks(null); setRecyclePicks(new Map()); notify(""); showDrawer(false); edit(undefined); show(undefined); fail(""); more(40);
  }
  function navigate(event?: { preventDefault: () => void }) {
    if (!canLeave()) { event?.preventDefault(); return false; }
    navigated.current = true;
    resetNavigation();
    return true;
  }
  function go(next: View, filters?: Record<string, string>, committed = false) {
    if (!committed && !navigate()) return false;
    navigated.current = true;
    if (committed) resetNavigation();
    router.push(factoryHref(next, org.id, filters));
    return true;
  }
  useEffect(() => {
    if (navigated.current) window.history.replaceState({ ...window.history.state, factoryNavigated: true }, "");
  }, [pathname]);
  useEffect(() => {
    const onPop = () => {
      if (restoringHistory.current) { restoringHistory.current = false; return; }
      if (!canLeave() && window.history.state?.factoryNavigated) {
        restoringHistory.current = true;
        window.history.forward();
        return;
      }
      resetNavigation();
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  });
  function back() {
    if (preview) show(undefined);
    else if (editor || document.querySelector("dialog[open]"))
      document.querySelector("dialog")?.dispatchEvent(new Event("cancel", { cancelable: true }));
    else if (document.querySelector('[role="dialog"]'))
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    else if (drawer) showDrawer(false);
    else if (selecting) setPicks(null);
    else if (!canLeave()) return;
    else if (window.history.state?.factoryNavigated && window.history.length > 1) router.back();
    else if (page === "Item") go({ page: "Work Items" });
    else if (view.site) go({ page: "Worksites" });
    else if (page !== "Dashboard") go({ page: "Dashboard" });
    else if (Capacitor.isNativePlatform()) void App.exitApp();
  }
  useEffect(() => {
    const escape = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || document.querySelector("dialog[open]"))
        return;
      if (drawer) showDrawer(false);
      else if (selecting) setPicks(null);
    };
    window.addEventListener("keydown", escape);
    return () => window.removeEventListener("keydown", escape);
  }, [drawer, selecting]);
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;
    const handle = App.addListener("backButton", back);
    return () => {
      void handle.then((h) => h.remove());
    };
  });
  const retry = useRef<
    | { payload: string; request: ReturnType<typeof crypto.randomUUID> }
    | undefined
  >(undefined);
  async function save(
    op: string,
    d: Fields,
    files: PendingFile[] = [],
    again = false,
  ) {
    if (busy) return false;
    lock(true);
    fail("");
    let committed = false;
    try {
      const draft = d.draftKey;
      delete d.draftKey;
      if (!navigator.onLine)
        throw Error("Reconnect to save. Your editor is still open.");
      if (op === "supervisor") {
        const { data: created, error } =
          await getSupabaseClient().functions.invoke("create-supervisor", {
            body: {
              username: d.username,
              password: d.password,
              full_name: d.full_name,
              organization_id: org.id,
            },
          });
        if (error || !created?.membership_id)
          throw Error(error?.message || "Account creation failed");
        committed = true;
        pageCache.current.clear();
        edit(undefined);
        notify(
          "Supervisor created. Enable access below and save changes when ready.",
        );
        await refresh();
        return true;
      }
      const payload = JSON.stringify([op, d]);
      if (retry.current?.payload !== payload)
        retry.current = { payload, request: crypto.randomUUID() };
      let result: { id: string; version: number };
      if (op === "attach") result = { id: String(d.id), version: Number(d.version) };
      else try {
        result = await write(org.id, op, d, retry.current.request);
      } catch (e) {
        const failure = message(e);
        if (!failure.startsWith("Reopen worksites|")) throw e;
        const [, affected, ...names] = failure.split("|");
        if (!confirm("Saving this change will reopen these completed worksites: " + names.join("|") + ". Continue?")) return false;
        result = await write(org.id, op, { ...d, confirm_reopen: affected });
      }
      retry.current = undefined;
      committed = true;
      if (!["attach", "caption", "remove"].includes(op)) pageCache.current.clear();
      if (draft) localStorage.removeItem(String(draft));
      if (!again) edit(undefined);
      if (op === "caption" || op === "remove") {
        const patchAttachment = (prior: Snapshot): Snapshot => ({
          ...prior,
          rows: prior.rows.map((item) => {
            if (item.id !== result.id || item.version > result.version) return item;
            const files = item.files ?? [];
            return {
              ...item,
              version: result.version,
              files: op === "remove"
                ? files.filter((file) => file.id !== d.attachment)
                : files.map((file) => file.id === d.attachment ? { ...file, caption: String(d.caption ?? "") } : file),
            };
          }),
        });
        setData(patchAttachment);
        for (const [key, entry] of pageCache.current) {
          const cachedItem = entry.snapshot.rows.find((row) => row.id === result.id);
          if (cachedItem?.version === d.version)
            pageCache.current.set(key, { ...entry, snapshot: patchAttachment(entry.snapshot) });
          else if (cachedItem) pageCache.current.delete(key);
        }
        notify(op === "remove" ? "Attachment removed." : "Caption saved.");
        return true;
      }
      if (files.length) {
        await enqueue(
          scope,
          result.id,
          files,
          d.replaces as string | undefined,
          d.caption as string | undefined,
        );
        try {
          await syncUploads({
            ...Object.fromEntries(data.rows.map((i) => [i.id, i.version])),
            [result.id]: result.version,
          }, op === "attach");
        } catch (e) {
          setQueueError(message(e));
        }
      }
      if (op === "attach") {
        return true;
      } else if (op === "site" && !d.id && !again) {
        go({ page: "Work Items", site: result.id }, undefined, true);
      } else if ((op === "site" && !d.id) || op === "create") {
        await refresh();
        notify(String(d.name) + " saved.");
        if (again) {
          advance((n) => n + 1);
          edit(
            op === "site"
              ? { op: "site" }
              : { op: "create", site: data.sites.find((w) => w.id === d.site) },
          );
        }
      } else if (
        page === "Work Items" &&
        ["edit", "progress", "move", "trash"].includes(op)
      ) {
        await refresh();
        notify(
          op === "trash"
            ? "Item moved to the recycle bin."
            : op === "move"
              ? "Item moved."
              : op === "progress"
                ? "Status updated."
                : "Item saved.",
        );
      } else if (
        op === "trash" ||
        op === "move" ||
        (op === "site" && !d.active)
      )
        go({ page: "Worksites" }, undefined, true);
      else await refresh();
      return true;
    } catch (e) {
      if (committed) await refresh();
      fail((committed ? "Saved. Check pending changes. " : "") + message(e));
      return false;
    } finally {
      lock(false);
    }
  }
  function action(op: string, i: Item, file?: Diagram) {
    if (
      confirm(
        (
          {
            archive:
              "Permanently hide this item? History and files will remain retained.",
            trash: "Move " + i.name + " to the recycle bin?",
            restore: "Restore item?",
            remove: "Move this attachment to the recycle bin?",
          } as Record<string, string>
        )[op],
      )
    )
      void save(op, { id: i.id, version: i.version, attachment: file?.id });
  }
  function recycleAction(actionName: "trash", kind: "site", id: string) {
    if (busy || !confirm("Move this worksite and its contents to the Recycle Bin?")) return;
    lock(true);
    void rpc("recycle_action", { org: org.id, action: actionName, kind, target: id })
      .then(async () => { pageCache.current.clear(); await refresh(); notify("Worksite moved to the Recycle Bin."); })
      .catch(e => fail(message(e)))
      .finally(() => lock(false));
  }
  function toggleRecyclePick(entry: RecyclePick) {
    setRecyclePicks(current => {
      const next = new Map(current);
      if (next.has(entry.key)) next.delete(entry.key);
      else next.set(entry.key, entry);
      return next;
    });
  }
  async function applyRecycleSelection(actionName: "restore" | "purge") {
    const entries = [...recyclePicks.values()];
    if (!entries.length || busy) return;
    if (actionName === "restore" && entries.some(entry => entry.blockedRestore)) {
      fail("Deselect entries that are already being deleted or whose worksite is inactive or complete.");
      return;
    }
    const label = entries.length === 1 ? entries[0].label : `${entries.length} selected entries`;
    const messageText = actionName === "purge"
      ? `Permanently delete ${label} and its stored media? This cannot be undone.`
      : `Restore ${label} from the Recycle Bin?`;
    if (!confirm(messageText)) return;
    lock(true);
    fail("");
    let completed = 0;
    try {
      for (const entry of entries) {
        if (actionName === "purge") await purgeRecycleEntry(org.id, entry.kind, entry.id);
        else await rpc("recycle_action", { org: org.id, action: actionName, kind: entry.kind, target: entry.id, expected_version: entry.version });
        completed++;
        setRecyclePicks(current => {
          const next = new Map(current);
          next.delete(entry.key);
          return next;
        });
      }
      pageCache.current.clear();
      await refresh();
      notify(actionName === "purge" ? `Permanently deleted ${completed} entries.` : `Restored ${completed} entries.`);
    } catch (e) {
      if (completed) { pageCache.current.clear(); await refresh(); }
      fail(message(e));
    } finally { lock(false); }
  }
  const siteById = new Map(data.sites.map((site) => [site.id, site]));
  const siteFor = (i: Item) => siteById.get(i.worksite_id)!;
  const selected = data.sites.find((w) => w.id === view.site);

  const statuses = data.statuses;
  const finished = (i: Item) =>
    statuses.reduce(
      (sum, s) => sum + (s.finished ? i.balances[s.id] || 0 : 0),
      0,
    );
  const item = data.rows.find((i) => i.id === id);
  const match = (...strings: string[]) =>
    strings.join(" ").toLowerCase().includes(search.trim().toLowerCase());
  const sites = data.sites.filter((w) => match(w.name,w.code) &&
    (page === "Dashboard" ? w.is_active && (w.completed_at || data.summary?.[w.id]?.items)
      : siteState === "all" || (siteState === "inactive" ? !w.is_active
        : siteState === "completed" ? !!w.completed_at : canWorkAt(w))));
  const results = page === "Work Items" && data.list_total !== undefined ? data.rows : data.rows.filter((i) => {
    const w = siteFor(i);
    return w && (!view.site || view.site === w.id) &&
      (siteState !== "production" || canWorkAt(w)) &&
      (view.site || bin || w.is_active || search.trim()) &&
      match(i.name, w.name, w.code) &&
      (!status || i.balances[status]) &&
      (!priority || priority === i.priority_id) &&
      (!deadline || deadline === due(i, w, finished(i)));
  });
  const visible = page === "Work Items" && data.list_total !== undefined ? results : results.slice(0, limit);
  const recycleEntries: RecyclePick[] = bin ? [
    ...recycle.sites.map(site => ({ key: "site:" + site.id, kind: "site" as const, id: site.id, label: site.name, blockedRestore: !!site.purging_at })),
    ...data.rows.map(i => ({ key: "item:" + i.id, kind: "item" as const, id: i.id, version: i.version, label: i.name, blockedRestore: !!i.purging_at || !canWorkAt(siteFor(i)) })),
    ...recycle.attachments.map(file => ({ key: "attachment:" + file.id, kind: "attachment" as const, id: file.id, label: file.caption || file.item_name, blockedRestore: !!file.purging_at })),
  ] : [];
  const allRecycleSelected = recycleEntries.length > 0 && recycleEntries.every(entry => recyclePicks.has(entry.key));
  useEffect(() => {
    if (recycleSelectAllRef.current) recycleSelectAllRef.current.indeterminate = recyclePicks.size > 0 && !allRecycleSelected;
  }, [allRecycleSelected, recyclePicks.size]);
  const selectable = visible.filter((i) => canWorkAt(siteFor(i)));
  const blank: Production = { items: 0, units: 0, balances: {} };
  const liveSites = sites.filter((w) => canWorkAt(w));
  const dashboard = liveSites.reduce<Production>((acc, w) => {
    const summary = data.summary?.[w.id];
    if (!summary) return acc;
    acc.items += summary.items;
    acc.units += summary.units;
    for (const [stage, units] of Object.entries(summary.balances))
      acc.balances[stage] = (acc.balances[stage] ?? 0) + units;
    return acc;
  }, { ...blank, balances: {} });
  function progress(summary: Production, site?: string) {
    const stages = statuses.filter((s) => summary.balances[s.id] > 0);
    const finishedUnits = stages.reduce((sum, s) => sum + (s.finished ? summary.balances[s.id] : 0), 0);
    const retired = summary.units - stages.reduce((sum, s) => sum + summary.balances[s.id], 0);
    return (
      <div className="production-meter">
        <div className="status-track" aria-hidden="true">
          {stages.map((s) => <span key={s.id} style={{ flexGrow: summary.balances[s.id], backgroundColor: s.colour }} />)}
          {retired > 0 && <span style={{ flexGrow: retired, backgroundColor: "var(--muted)" }} />}
        </div>
        <small>{finishedUnits} / {summary.units} units finished{summary.units ? " · " + Math.round(finishedUnits * 100 / summary.units) + "%" : ""}</small>
        <div className="stage-legend">
          {stages.map((s) => <Link key={s.id} href={factoryHref({ page: "Work Items", site },org.id,
            site ? { status: s.id } : { status: s.id, state: "production" })}
            onNavigate={navigate}><i style={{ background: s.colour }} />{s.name} <strong>{summary.balances[s.id]}</strong>
          </Link>)}
          {retired > 0 && <span>Retired stages {retired}</span>}
        </div>
      </div>
    );
  }
  function card(i: Item) {
    const w = siteFor(i),
      flag = due(i, w, finished(i));
    const itemPriority = data.priorities.find((entry) => entry.id === i.priority_id);
    const priorityLabel = itemPriority && !itemPriority.is_default ? itemPriority.name : "";
    const segments = statuses
      .map((s) => ({
        name: s.name,
        colour: s.colour,
        units: i.balances[s.id] ?? 0,
      }))
      .filter((s) => s.units > 0);
    const retired = i.quantity - segments.reduce((sum, s) => sum + s.units, 0);
    if (retired > 0) {
      segments.push({
        name: "Retired status",
        colour: "var(--muted)",
        units: retired,
      });
    }
    const breakdown = segments.map((s) => `${s.name}: ${s.units}`).join(" · ");
    return (
      <article
        key={i.id}
        className={"panel" + (bin ? " recycle-item-card" : "") + (recyclePicks.has("item:" + i.id) ? " recycle-selected" : "") + (selecting && picks.has(i.id) ? " picked" : "")}
      >
        <ItemRow
          item={i}
          editable={!bin && canWorkAt(w)}
          disabled={bin || busy}
          checked={selecting ? picks.has(i.id) : undefined}
          onSelect={() => togglePick(i)}
          href={factoryHref({ page: "Item", id: i.id }, org.id)}
          onNavigate={navigate}
          onEdit={() => edit({ op: "edit", item: i })}
          onProgress={() => {
            notify("");
            edit({ op: "progress", item: i });
          }}
          meter={
            <div className="meter" title={breakdown}>
              <div className="status-track" role="img" aria-label={breakdown}>
                {segments.map((s) => (
                  <span
                    key={s.name}
                    style={{ flexGrow: s.units, backgroundColor: s.colour }}
                  />
                ))}
              </div>
              <small>
                {finished(i)} / {i.quantity} finished
              </small>
              {status && <small>{i.balances[status]} matching</small>}
            </div>
          }
        >
          <div className={bin ? "recycle-item-heading" : undefined}>
            {bin && <label className="recycle-inline-check"><input type="checkbox" disabled={busy} checked={recyclePicks.has("item:" + i.id)} onChange={() => toggleRecyclePick({ key: "item:" + i.id, kind: "item", id: i.id, version: i.version, label: i.name, blockedRestore: !!i.purging_at || !canWorkAt(w) })} aria-label={`Select ${i.name}`} /></label>}
            <div>
              <strong>{i.name}</strong> × {i.quantity}
              <small>
                {w.name} {!w.is_active && " · Inactive"}
              </small>
              {(flag || priorityLabel) && (
                <em>
                  {priorityLabel && <><i style={{ background: itemPriority?.colour }} />{priorityLabel}{" "}</>}
                  {flag} {flag && i.target_date}
                </em>
              )}
            </div>
          </div>
          {!bin && (
            <span className="item-dimensions">{i.dimensions?.trim()}</span>
          )}
        </ItemRow>
      </article>
    );
  }
  function siteCards(rows = sites) {
    return rows.map((w) => {
      const summary = data.summary?.[w.id] ?? blank;
      return <article className="panel site-card" key={w.id}>
        <Link className="site-card-title" href={factoryHref({ page: "Work Items", site: w.id },org.id)} onNavigate={navigate}>
          <strong>{w.name}</strong>
          <small>{w.code} · {summary.items} {summary.items === 1 ? "item" : "items"}{w.completed_at ? " · Complete" : !w.is_active ? " · Inactive" : ""}</small>
        </Link>
        {progress(summary,w.id)}
      </article>;
    });
  }
  const nav = (
    <>
      <div className="bar">
        <BrandLogo />
        <strong>Kraftwood Factory</strong>
      </div>
      {orgs.length > 1 ? (
        <SelectField
          label="Organization"
          value={org.id}
          onChange={(e) => {
            if (canLeave()) select(e.target.value);
          }}
        >
          {orgs.map((o) => (
            <option key={o.id} value={o.id}>
              {o.name}
            </option>
          ))}
        </SelectField>
      ) : (
        <small>
          {org.name} · {org.role}
        </small>
      )}
      {org.role === "owner" && <small role="status">Read-only access</small>}
      {factoryPages.filter((p) => manager || !adminPage(p)).map((p) => (
        <Link key={p} aria-current={page === p || (page === "Item" && p === "Work Items") ? "page" : undefined}
          href={factoryHref({ page: p }, org.id)} onNavigate={navigate}>{p}</Link>
      ))}
      {inventory && <Link href={"/inventory" + (inventory.operator || inventory.managing ? "" : "/settings") + "?org=" + org.id}>
        {inventory.operator || inventory.managing ? "Inventory" : "Inventory period settings"}
      </Link>}
      <button
        onClick={async () => {
          if (!canLeave()) return;
          try {
            await Promise.all(
              orgs.map((o) =>
                clearLocal(scope.slice(0, scope.lastIndexOf(":") + 1) + o.id),
              ),
            );
          } finally {
            await signOut();
          }
        }}
      >
        Sign out
      </button>
      {Capacitor.isNativePlatform() && (
        <button onClick={() => App.exitApp()}>Exit app</button>
      )}
    </>
  );
  return (
    <div className="factory">
      <aside className={drawer ? "open" : ""}>{nav}</aside>
      {drawer && (
        <button
          aria-label="Close menu"
          className="shade"
          onClick={() => showDrawer(false)}
        />
      )}
      <main inert={drawer}>
        <header>
          <div className="bar">
            <button
              className="hamburger"
              onClick={() => showDrawer(true)}
              aria-label="Menu"
            >
              ☰
            </button>
            {page !== "Dashboard" && (
              <button onClick={back}>‹ Back</button>
            )}
            {page !== "Settings" && <h1>{selected?.name || (page === "Item" && item ? item.name : page)}</h1>}
            {(inventory?.operator || inventory?.managing) && (selected || (page === "Item" && item)) &&
              <Link href={"/inventory/reports?" + new URLSearchParams({org:org.id,source:"costs",
                ...(page === "Item" && item ? {item:item.id} : {site:selected!.id})})}>Material costs</Link>}
          </div>
          <ThemeToggle />
        </header>
        {notice && !editor && (
          <p role="status" className="notice">
            {notice}
          </p>
        )}
        {error && !editor && (
          <p role="alert">
            {error}{" "}
            <button
              onClick={() => {
                fail("");
                if (canLeave()) void refresh();
              }}
            >
              Refresh
            </button>
          </p>
        )}
        {queueError && (
          <p role="alert">
            Attachment pending · {queueError} <button onClick={() => void sync()}>Retry</button>
            {pending.map((job) => (
              <button
                key={job.request}
                onClick={async () => {
                  if (!confirm("Discard this local pending upload?")) return;
                  await cancelUpload(scope, job.request);
                  const left = await pendingNames(scope);
                  setPending(left);
                  if (!left.length) setQueueError("");
                }}
              >
                Cancel {job.name}
              </button>
            ))}
          </p>
        )}
        {blocked ? <p role="alert">You do not have access to this page.</p> : page === "Not found" ? <p>Page not found.</p> : loadedPath !== pathname ? (
          <p>Loading…</p>
        ) : (
          <>
            {page === "Dashboard" && (
              <>
                <div className="metrics">
                  <div className="panel"><small>Active worksites</small><b>{liveSites.length}</b></div>
                  <div className="panel"><small>Work items</small><b>{dashboard.items}</b></div>
                  <div className="panel"><small>Units at active sites</small><b>{dashboard.units}</b></div>
                  <div className="panel"><small>Completed worksites</small><b>{sites.length - liveSites.length}</b></div>
                </div>
                <section className="panel">
                  <header><h2>Production by stage</h2><div className="bar">
                    <button onClick={() => edit({ op: "create" })} disabled={!data.sites.some(canWorkAt)}>+ Work item</button>
                    <button onClick={() => edit({ op: "site" })}>+ Worksite</button>
                  </div></header>
                  {progress(dashboard)}
                </section>
                <h2>Active worksites</h2>
                {siteCards(liveSites)}
                {!liveSites.length && <p>No active worksites with work items.</p>}
                {sites.some((w) => w.completed_at) && <><h2>Completed worksites</h2>{siteCards(sites.filter((w) => w.completed_at))}</>}
              </>
            )}

            {!selecting &&
              ["Worksites", "Work Items", "Recycle Bin"].includes(
                page,
              ) && (
                <div className="bar">
                  <input
                    className="search"
                    type="search"
                    placeholder={
                      page === "Worksites"
                        ? "Search all worksites by name or code"
                        : "Search " + page.toLowerCase()
                    }
                    value={search}
                    onChange={(e) => searchFor(e.target.value)}
                  />
                  {page === "Worksites" && (
                    <button
                      className="primary"
                      onClick={() => edit({ op: "site" })}
                    >
                      + Worksite
                    </button>
                  )}
                  {page === "Work Items" &&
                    (selected ? canWorkAt(selected) : data.sites.some(canWorkAt)) && (
                      <button
                        className="primary"
                        onClick={() => edit({ op: "create", site: selected })}
                      >
                        + Work item
                      </button>
                    )}
                </div>
              )}
            {page === "Worksites" && (
              <>
                <SelectField label="Worksite state" value={siteState} onChange={(e) => setFilters({ state: e.target.value === "active" ? "" : e.target.value })}>
                  <option value="active">Active</option><option value="completed">Completed</option>
                  <option value="inactive">Inactive</option><option value="all">All worksites</option>
                </SelectField>
                {siteCards()}
                {!sites.length && (
                  <p>
                    No matching worksites.
                  </p>
                )}
              </>
            )}
            {bin && manager && <>
              <section className="panel recycle-bulk-actions">
                <label className="recycle-select-all"><input ref={recycleSelectAllRef} type="checkbox" disabled={busy || !recycleEntries.length} checked={allRecycleSelected} onChange={() => setRecyclePicks(allRecycleSelected ? new Map() : new Map(recycleEntries.map(entry => [entry.key, entry])))} /> Select all</label>
                <strong>{recyclePicks.size} selected</strong>
                <div className="bar">
                  <button className="primary" disabled={busy || !recyclePicks.size} onClick={() => void applyRecycleSelection("restore")}>Restore selected</button>
                  <button disabled={busy || !recyclePicks.size} onClick={() => void applyRecycleSelection("purge")}>Permanently delete selected</button>
                  {!!recyclePicks.size && <button disabled={busy} onClick={() => setRecyclePicks(new Map())}>Clear selection</button>}
                </div>
              </section>
              <section className="panel">
                <h2>Worksites in Recycle Bin</h2>
                {recycle.sites.map(site => <div className={"recycle-list-entry" + (recyclePicks.has("site:" + site.id) ? " recycle-selected" : "")} key={site.id}>
                  <label className="recycle-entry-check"><input type="checkbox" disabled={busy} checked={recyclePicks.has("site:" + site.id)} onChange={() => toggleRecyclePick({ key: "site:" + site.id, kind: "site", id: site.id, label: site.name, blockedRestore: !!site.purging_at })} aria-label={`Select worksite ${site.name}`} /></label>
                  <div><strong>{site.name}</strong><small>{site.code} · {site.items} items</small></div>
                </div>)}
                {!recycle.sites.length && <p>No worksites in the bin.</p>}
              </section>
              <section className="panel">
                <h2>Deleted diagrams and photos</h2>
                <div className="diagram-gallery recycle-gallery">{recycle.attachments.map(file => <div className={"diagram-card" + (recyclePicks.has("attachment:" + file.id) ? " recycle-selected" : "")} key={file.id}>
                  <div className="recycle-card-heading">
                    <label className="recycle-entry-check"><input type="checkbox" disabled={busy} checked={recyclePicks.has("attachment:" + file.id)} onChange={() => toggleRecyclePick({ key: "attachment:" + file.id, kind: "attachment", id: file.id, label: file.caption || file.item_name, blockedRestore: !!file.purging_at })} aria-label={`Select ${file.kind === "diagram" ? "diagram" : "photo"} for ${file.item_name}`} /></label>
                    <div><strong>{file.kind === "diagram" ? "Diagram" : "Photo of item"}</strong><small>{file.caption || file.item_name} · {file.worksite_name}</small></div>
                  </div>
                  <button aria-label={`Preview ${file.kind === "diagram" ? "diagram" : "photo"} for ${file.item_name}`} onClick={() => show(file as unknown as Diagram)}>
                    <Thumbnail org={org.id} file={file as unknown as Diagram} original={manager} recycle />
                  </button>
                </div>)}</div>
                {!recycle.attachments.length && <p>No deleted attachments.</p>}
              </section>
            </>}
            {(page === "Work Items" || bin) && (
              <>
                {!selecting && selected && (
                  <section className="panel">
                    <div className="bar">
                      {selected.code} · {selected.address || selected.timezone}
                      {manager && <button disabled={busy} onClick={() => void recycleAction("trash", "site", selected.id)}>Move worksite to Recycle Bin</button>}
                      {canWorkAt(selected) && <div className="bar">
                        <button onClick={() => edit({ op: "site", site: selected })}>Edit worksite</button>
                        <button disabled={busy || !selected.ready} onClick={() => {
                          if (confirm("Mark this worksite complete? Reopen it to resume work."))
                            void save("complete", { id: selected.id, updated_at: selected.updated_at });
                        }}>Mark complete</button>
                      </div>}
                      {selected.completed_at && <div className="bar">
                        <strong>Complete</strong>
                        <button disabled={busy} onClick={() => {
                          if (confirm("Reopen this worksite?"))
                            void save("reopen", { id: selected.id, updated_at: selected.updated_at });
                        }}>Reopen worksite</button>
                      </div>}
                      {!selected.is_active && <button disabled={busy} onClick={() => {
                        if (confirm("Reactivate this Factory worksite?")) void save("reactivate", { id: selected.id });
                      }}>Reactivate</button>}
                    </div>
                  </section>
                )}
                {!selecting && (
                  <details className="panel">
                    <summary>
                      Filters ·{" "}
                      {[priority, deadline, status].filter(Boolean).length}{" "}
                      active
                    </summary>
                    <div className="filters">
                      <SelectField
                        label="Status"
                        value={status}
                        onChange={(e) => filter(e.target.value)}
                      >
                        <option value="">All statuses</option>
                        {statuses.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.name}
                          </option>
                        ))}
                      </SelectField>
                      <SelectField
                        label="Priority"
                        value={priority}
                        onChange={(e) => rank(e.target.value)}
                      >
                        <option value="">All priorities</option>
                        {data.priorities.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                      </SelectField>
                      <SelectField
                        label="Deadline"
                        value={deadline}
                        onChange={(e) => date(e.target.value)}
                      >
                        <option value="">Any deadline</option>
                        <option value="Upcoming">Upcoming</option>
                        <option value="Overdue">Overdue</option>
                      </SelectField>
                      <button
                        onClick={() => {
                          setFilters({ priority: "", deadline: "", status: "", q: "" });
                        }}
                      >
                        Clear
                      </button>
                    </div>
                  </details>
                )}
                {selecting && (
                  <SelectionBar
                    org={org.id}
                    sites={data.sites}
                    items={[...picks.values()]}
                    visible={selectable}
                    toggleAll={(items) =>
                      setPicks(new Map(items.map((i) => [i.id, i])))
                    }
                    finish={() => setPicks(null)}
                    refresh={async (text) => {
                      pageCache.current.clear();
                      setPicks(null);
                      fail("");
                      notify(text);
                      await refresh();
                    }}
                  />
                )}
                <header>
                  <small>
                    {data.list_total ?? results.length} items · {data.list_units ?? results.reduce((sum, row) => sum + row.quantity, 0)} units{" "}
                    {status &&
                      " · " + statuses.find((s) => s.id === status)?.name}{" "}
                    {deadline}
                  </small>
                </header>
                {!selected
                  ? data.sites.map((w) => {
                      const rows = visible.filter(
                        (i) => i.worksite_id === w.id,
                      );
                      return rows.length ? (
                        <details open key={w.id}>
                          <summary>
                            {w.name} · {rows.length}
                          </summary>
                          {rows.map(card)}
                        </details>
                      ) : null;
                    })
                  : visible.map(card)}
                {!visible.length && <p>No work items here yet.</p>}
                {page === "Work Items" && data.list_cursor && (
                  <button disabled={loadingMore} onClick={loadItems}>{loadingMore ? "Loading…" : "Show more"}</button>
                )}
                {data.list_total === undefined && results.length > limit && (
                  <button onClick={() => more(limit + 40)}>Show more</button>
                )}
              </>
            )}
            {page === "Item" && item && (
              <>
                <section className="panel">
                  <header>
                    <div>
                      <small>{siteFor(item).name}</small>
                      <h2>
                        {item.name} × {item.quantity}
                      </h2>
                    </div>
                    {canWorkAt(siteFor(item)) && <div className="bar">
                      <EditItemButton item={item} onEdit={() => edit({ op: "edit", item })} disabled={busy} />
                      <details className="menu">
                        <summary aria-label="Work item actions">•••</summary>
                        <div>
                          <button disabled={busy || !data.sites.some((w) => w.id !== item.worksite_id && canWorkAt(w))}
                            onClick={() => edit({ op: "move", item })}>Move to worksite</button>
                          <button disabled={busy} onClick={() => action("trash", item)}>Move to Recycle Bin</button>
                        </div>
                      </details>
                    </div>}
                  </header>
                  <p>
                    <i style={{ backgroundColor: data.priorities.find((p) => p.id === item.priority_id)?.colour }} />
                    {item.priority} priority{" "}
                    {item.target_date && " · Due " + item.target_date}
                  </p>
                  {item.created_at && (
                    <p>
                      <small>Created at</small>
                      <time dateTime={item.created_at}>
                        {new Intl.DateTimeFormat("en-IN", {
                          dateStyle: "medium",
                          timeStyle: "short",
                          timeZone: siteFor(item).timezone,
                        }).format(new Date(item.created_at))}
                      </time>
                    </p>
                  )}
                  {item.dimensions && (
                    <p>
                      <small>Dimensions</small>
                      {item.dimensions}
                    </p>
                  )}
                  {item.notes && (
                    <p>
                      <small>Notes</small>
                      {item.notes}
                    </p>
                  )}
                </section>
                <section className="panel">
                  <header>
                    <h2>Progress</h2>
                    {canWorkAt(siteFor(item)) && (
                      <button
                        className="primary"
                        onClick={() => edit({ op: "progress", item })}
                      >
                        Update status
                      </button>
                    )}
                  </header>
                  {[...Object.entries(item.balances)].sort(([a], [b]) =>
                    (statuses.find((s) => s.id === a)?.position ?? Infinity) -
                    (statuses.find((s) => s.id === b)?.position ?? Infinity)
                  ).map(([key, n]) => {
                    const s = statuses.find((s) => s.id === key);
                    return (
                      <div key={key} className="row">
                        <span>
                          <i style={{ background: s?.colour }} />
                          {s?.name || "Retired status"}
                        </span>
                        {n}
                      </div>
                    );
                  })}
                </section>
                <ItemHistory key={item.id} org={org.id} id={item.id} balances={item.balances} />
                {(Object.keys(attachmentLabels) as AttachmentKind[]).map(kind => {
                  const group = item.files?.filter(f => (f.kind ?? "diagram") === kind) ?? [];
                  if (kind === "final_build") {
                    if (group.some(file => file.created_at)) {
                      group.sort((a, b) => Date.parse(b.created_at ?? "") - Date.parse(a.created_at ?? ""));
                    } else {
                      group.reverse();
                    }
                  }
                  return <section className="panel" key={kind}>
                  <header>
                    <h2>{attachmentLabels[kind]} · {group.length}</h2>
                    {canWorkAt(siteFor(item)) &&
                      group.length < 20 && (
                        <button onClick={() => edit({ op: "attach", item, kind })}>
                          + Add
                        </button>
                      )}
                  </header>
                  <div className="diagram-gallery">{group.map((file) => (
                    <div className="diagram-card" key={file.id}>
                      <button aria-label={file.caption || (kind === "diagram" ? "Open diagram" : "Open photo of item")} onClick={() => show(file)}>
                        <Thumbnail org={org.id} file={file} original={manager} />
                        {file.caption && <span>{file.caption} ↗</span>}
                      </button>
                      {canWorkAt(siteFor(item)) && (
                        <details className="menu">
                          <summary>•••</summary>
                          <div>
                            <button
                              onClick={() =>
                                edit({ op: "caption", item, file })
                              }
                            >
                              Edit caption
                            </button>
                            <button
                              onClick={() => edit({ op: "attach", item, file })}
                            >
                              Replace
                            </button>
                            <button
                              onClick={() => action("remove", item, file)}
                            >
                              Remove
                            </button>
                          </div>
                        </details>
                      )}
                    </div>
                  ))}</div>
                </section>;
                })}
              </>
            )}
            {page === "Statuses/Priorities" && manager && (
              <>
                <SortableConfiguration title="Statuses" singular="Status" entries={statuses} busy={busy}
                  add={() => edit({ op: "status" })}
                  edit={(entry) => edit({ op: "status", status: entry as Status })}
                  retire={(entry) => edit({ op: "retire", status: entry as Status })}
                  save={async (expected, order) => !!await save("order_statuses", { expected, order })} />
                <SortableConfiguration title="Priorities" singular="Priority" entries={data.priorities} busy={busy}
                  add={() => edit({ op: "priority" })}
                  edit={(entry) => edit({ op: "priority", priority: entry as Priority })}
                  retire={(entry) => edit({ op: "retire_priority", priority: entry as Priority })}
                  save={async (expected, order) => !!await save("order_priorities", { expected, order })} />
              </>
            )}
            {page === "Factory Access" && manager && (
              <FactoryAccess
                busy={busy}
                changes={changes}
                update={(next) => {
                  updateChanges(next);
                  notify("");
                }}
                people={people}
                save={saveAccess}
                create={() => edit({ op: "supervisor" })}
              />
            )}
            {page === "Settings" && (
              <div className="factory-settings">
                <SettingsPage org={org} people={people} />
              </div>
            )}
            {page === "Activity" && manager && <ActivityFeed org={org.id} />}
          </>
        )}
      </main>
      {editor && !blocked && (
        <EditorForm
          key={entryNumber}
          notice={notice}
          editor={editor}
          usernames={people.map((person) => person.username)}
          scope={scope}
          data={data}
          save={save}
          busy={busy}
          error={error}
          close={() => {
            edit(undefined);
            fail("");
          }}
        />
      )}
      {preview && (
        <Viewer org={org.id} file={preview} files={bin
          ? recycle.attachments.filter(f => f.kind === (preview.kind ?? "diagram")) as unknown as Diagram[]
          : item?.files?.filter(f => (f.kind ?? "diagram") === (preview.kind ?? "diagram")) ?? [preview]}
          select={show} close={() => show(undefined)} original={manager} recycle={bin} />
      )}
    </div>
  );
}
