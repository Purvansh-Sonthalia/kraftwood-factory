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
import { Activity, describe } from "@/components/factory-activity";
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
  type Actor,
  type Item,
  type EventRow,
} from "@/lib/factory";
import {
  clearLocal,
  enqueue,
  flush,
  cancelUpload,
  pendingNames,
} from "@/lib/factory-queue";
import "./factory.css";

export default function HomePage() {
  return (
    <RequireAuth>
      <Access />
    </RequireAuth>
  );
}
function Access() {
  const { user, signOut } = useAuth();
  const previous = useRef<Org[]>([]);
  const [orgs, setOrgs] = useState<Org[]>([]),
    [error, setError] = useState(""),
    [current, select] = useState("");
  const check = useCallback(async () => {
    try {
      const allowed = await rpc<Org[]>("access");
      for (const old of previous.current) {
        if (
          old.role !== "supervisor" &&
          !allowed.some((o) => o.id === old.id && o.role !== "supervisor")
        ) {
          void clearLocal("factory:" + user?.id + ":" + old.id);
        }
      }
      previous.current = allowed;
      setOrgs(allowed);
      setError(
        allowed.length
          ? ""
          : "Factory access is disabled. Contact an administrator.",
      );
    } catch (e) {
      setError(message(e));
      setOrgs([]);
    }
  }, [user]);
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
      select={select}
    />
  );
}
const pages = [
  "Dashboard",
  "Worksites",
  "Work Items",
  "Activity",
  "Recycle Bin",
  "Statuses",
  "Factory Access",
  "Settings",
];
const empty: Snapshot = {
  manager: false,
  sites: [],
  statuses: [],
  rows: [],
  recent: null,
};
type View = { page: string; site?: string; id?: string };
function Factory({
  scope,
  org,
  orgs,
  select,
}: {
  scope: string;
  org: Org;
  orgs: Org[];
  select: (id: string) => void;
}) {
  const { signOut } = useAuth();
  const [view, setView] = useState<View>({ page: pages[0] }),
    [drawer, showDrawer] = useState(false);
  const [data, setData] = useState(empty),
    [events, setEvents] = useState<EventRow[]>([]),
    [people, setPeople] = useState<Actor[]>([]);
  const [editor, edit] = useState<Editor>(),
    [preview, show] = useState<Diagram>();
  const [error, fail] = useState(""),
    [loading, load] = useState(true),
    [busy, lock] = useState(false),
    [queueError, setQueueError] = useState("");
  const [search, searchFor] = useState(""),
    [status, filter] = useState(""),
    [priority, rank] = useState(""),
    [deadline, date] = useState(""),
    [inactive, include] = useState(false),
    [limit, more] = useState(40);
  const [actor, by] = useState(""),
    [day, onDay] = useState("");
  const history = useRef<
      Array<{
        view: View;
        search: string;
        status: string;
        priority: string;
        deadline: string;
        inactive: boolean;
        limit: number;
        scroll: number;
      }>
    >([]),
    seq = useRef(0),
    syncing = useRef(false);
  const manager = org.role !== "supervisor";
  const [pending, setPending] = useState<{ name: string; request: string }[]>(
    [],
  );
  useEffect(() => {
    if (queueError) void pendingNames(scope).then(setPending);
  }, [scope, queueError]);
  const { page, id } = view;
  const bin = page === "Recycle Bin";
  const [picks, setPicks] = useState<Map<string, Item> | null>(null);
  const selecting = page === "Work Items" && manager && picks !== null;
  function togglePick(i: Item) {
    setPicks((previous) => {
      const next = new Map(previous);
      if (next.has(i.id)) next.delete(i.id);
      else next.set(i.id, i);
      return next;
    });
  }
  const configPage = ["Statuses", "Factory Access", "Settings"].includes(page);
  const [changes, updateChanges] = useState<Changes>({});
  const [notice, notify] = useState("");
  const [entryNumber, advance] = useState(0);
  const dirtyAccess = Object.keys(changes).length > 0;
  useEffect(() => {
    if (!dirtyAccess) return;
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = true;
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirtyAccess]);
  function canLeave() {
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
      const batch = Object.entries(changes).map(([id, enabled]) => ({
        id,
        expected: !enabled,
        enabled,
      }));
      await rpc("save_access", {
        org: org.id,
        changes: batch,
        request: crypto.randomUUID(),
      });
      updateChanges({});
      await refresh();
      notify("Factory access saved.");
    } catch (e) {
      fail(message(e));
    } finally {
      lock(false);
    }
  }
  const refresh = useCallback(async () => {
    const num = ++seq.current;
    load(true);
    try {
      if (page === "Settings" && !manager) return;
      const result =
        page === "Activity"
          ? await rpc<EventRow[]>("activity", { org: org.id })
          : await rpc<Snapshot>("read", {
              org: org.id,
              page: configPage ? "Settings" : page,
              target: id,
            });
      if (num !== seq.current) return;
      if (page === "Activity") setEvents((result as EventRow[]) || []);
      else {
        const snapshot = result as Snapshot;
        if (page === "Item" && !snapshot.rows.length)
          fail("This item is no longer available.");
        if (configPage) {
          setPeople(snapshot.rows as unknown as Actor[]);
          snapshot.rows = [];
        }
        setData(snapshot);
        if (manager && !id && !configPage && !bin)
          try {
            localStorage.setItem(scope + ":cache", JSON.stringify(snapshot));
          } catch {}
      }
    } catch (e) {
      if (num !== seq.current) return;
      const cache =
        manager && !navigator.onLine && localStorage.getItem(scope + ":cache");
      setData(
        cache && !configPage && !["Activity", "Recycle Bin"].includes(page)
          ? JSON.parse(cache)
          : empty,
      );
      setEvents([]);
      setPeople([]);
      fail(
        cache
          ? "Offline · Showing last saved data. Reconnect before saving."
          : message(e),
      );
    } finally {
      if (num === seq.current) load(false);
    }
  }, [org.id, page, id, manager, scope, configPage, bin]);
  useEffect(() => {
    void refresh();
  }, [refresh]);
  const sync = useCallback(async () => {
    if (!manager || syncing.current || !navigator.onLine) return;
    syncing.current = true;
    try {
      const versions = Object.fromEntries(
        data.rows.map((i) => [i.id, i.version]),
      );
      if (await flush(scope, org.id, versions)) await refresh();
      setQueueError("");
    } catch (e) {
      setQueueError(message(e));
    } finally {
      syncing.current = false;
    }
  }, [manager, scope, org.id, data.rows, refresh]);
  useEffect(() => {
    const online = () => {
      fail("");
      void refresh().then(sync);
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
    if (manager && !started.current && data.manager) {
      started.current = true;
      void sync();
    }
  }, [manager, data.manager, sync]);
  function go(next: View, back = false) {
    if (!canLeave()) return false;
    setPicks(null);
    notify("");
    if (!back)
      history.current.push({
        view,
        search,
        status,
        priority,
        deadline,
        inactive,
        limit,
        scroll: window.scrollY,
      });
    setView(next);
    showDrawer(false);
    edit(undefined);
    show(undefined);
    fail("");
    searchFor("");
    filter("");
    rank("");
    date("");
    include(false);
    more(40);
    load(true);
    if (next.page === page && next.id === id) void refresh();
    window.scrollTo(0, 0);
    return true;
  }
  function back() {
    if (preview) show(undefined);
    else if (editor || document.querySelector("dialog[open]"))
      document
        .querySelector("dialog")
        ?.dispatchEvent(new Event("cancel", { cancelable: true }));
    else if (document.querySelector('[role="dialog"]'))
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    else if (drawer) showDrawer(false);
    else if (selecting) setPicks(null);
    else if (history.current.length) {
      const last = history.current.at(-1)!;
      if (!go(last.view, true)) return;
      history.current.pop();
      searchFor(last.search);
      filter(last.status);
      rank(last.priority);
      date(last.deadline);
      include(last.inactive);
      more(last.limit);
      scrollTarget.current = last.scroll;
    } else if (Capacitor.isNativePlatform()) void App.exitApp();
  }
  const scrollTarget = useRef(0);
  useEffect(() => {
    if (!loading && scrollTarget.current) {
      window.scrollTo(0, scrollTarget.current);
      scrollTarget.current = 0;
    }
  }, [loading]);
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
    files: File[] = [],
    again = false,
  ) {
    if (busy) return;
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
        edit(undefined);
        notify(
          "Supervisor created. Enable access below and save changes when ready.",
        );
        await refresh();
        return;
      }
      const payload = JSON.stringify([op, d]);
      if (retry.current?.payload !== payload)
        retry.current = { payload, request: crypto.randomUUID() };
      const result =
        op === "attach"
          ? { id: String(d.id), version: Number(d.version) }
          : await write(org.id, op, d, retry.current.request);
      retry.current = undefined;
      committed = true;
      if (draft) localStorage.removeItem(String(draft));
      if (!again) edit(undefined);
      if (files.length) {
        await enqueue(
          scope,
          result.id,
          files,
          d.replaces as string | undefined,
          d.caption as string | undefined,
        );
        try {
          await flush(scope, org.id, {
            ...Object.fromEntries(data.rows.map((i) => [i.id, i.version])),
            [result.id]: result.version,
          });
          setQueueError("");
        } catch (e) {
          setQueueError(message(e));
        }
      }
      if ((op === "site" && !d.id) || op === "create" || op === "duplicate") {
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
        const scroll = window.scrollY;
        await refresh();
        scrollTarget.current = scroll;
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
        go({ page: "Worksites" });
      else await refresh();
    } catch (e) {
      if (committed) await refresh();
      fail((committed ? "Saved. Check pending changes. " : "") + message(e));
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
            remove: "Remove this diagram from the item?",
          } as Record<string, string>
        )[op],
      )
    )
      void save(op, { id: i.id, version: i.version, attachment: file?.id });
  }
  const siteFor = (i: Item) => data.sites.find((w) => w.id === i.worksite_id)!;
  const selected = data.sites.find((w) => w.id === view.site);
  const active = data.rows.filter((i) => siteFor(i)?.is_active);
  const statuses = data.statuses;
  const finished = (i: Item) =>
    statuses.reduce(
      (sum, s) => sum + (s.finished ? i.balances[s.id] || 0 : 0),
      0,
    );
  const total = (items: Item[], fn: (i: Item) => number) =>
    items.reduce((a, i) => a + fn(i), 0);
  const quantity = (i: Item) => i.quantity;
  const units = total(active, quantity),
    done = total(active, finished);
  const item = data.rows.find((i) => i.id === id);
  const match = (...strings: string[]) =>
    strings.join(" ").toLowerCase().includes(search.trim().toLowerCase());
  const sites = data.sites
    .filter((w) =>
      inactive
        ? !w.is_active
        : search.trim()
          ? match(w.name, w.code)
          : w.is_active && active.some((i) => i.worksite_id === w.id),
    )
    .filter((w) => match(w.name, w.code));
  const results = data.rows.filter((i) => {
    const w = siteFor(i);
    return (
      w &&
      (!view.site || view.site === w.id) &&
      (view.site || bin || w.is_active || search.trim()) &&
      match(i.name, w.name, w.code) &&
      (!status || i.balances[status]) &&
      (!priority || priority === i.priority) &&
      (!deadline || deadline === due(i, w, finished(i)))
    );
  });
  const visible = results.slice(0, limit);
  const selectable = visible.filter((i) => siteFor(i).is_active);
  const progress = (items: Item[]) => {
    const n = total(items, quantity),
      ready = total(items, finished);
    return (
      <div className="meter">
        <progress value={ready} max={n || 1} />
        <small>
          {ready} / {n} finished
        </small>
      </div>
    );
  };
  function card(i: Item) {
    const w = siteFor(i),
      flag = due(i, w, finished(i));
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
        className={"panel" + (selecting && picks.has(i.id) ? " picked" : "")}
      >
        <ItemRow
          item={i}
          editable={manager && !bin && w.is_active}
          disabled={bin || busy}
          checked={selecting ? picks.has(i.id) : undefined}
          onSelect={() => togglePick(i)}
          open={() => go({ page: "Item", id: i.id })}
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
          <div>
            <strong>{i.name}</strong> × {i.quantity}
            <small>
              {w.name} {!w.is_active && " · Inactive"}
            </small>
            {(flag || i.priority !== "Normal") && (
              <em>
                {i.priority !== "Normal" ? i.priority + " " : ""}
                {flag} {flag && i.target_date}
              </em>
            )}
          </div>
          {!bin && (
            <span className="item-dimensions">{i.dimensions?.trim()}</span>
          )}
        </ItemRow>
        {bin && w.is_active && (
          <div className="bar">
            <button disabled={busy} onClick={() => action("restore", i)}>
              Restore
            </button>
            <button disabled={busy} onClick={() => action("archive", i)}>
              Clear from bin
            </button>
          </div>
        )}
      </article>
    );
  }
  function siteCards() {
    return sites.map((w) => {
      const rows = data.rows.filter((i) => i.worksite_id === w.id);
      return (
        <button
          className="panel row"
          key={w.id}
          onClick={() => go({ page: "Work Items", site: w.id })}
        >
          <div>
            <strong>{w.name}</strong>
            <small>
              {w.code} · {rows.length} items {!w.is_active && " · Inactive"}
            </small>
          </div>
          {progress(rows)}
        </button>
      );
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
      {pages
        .filter((p, i) => manager || i < 3 || p === "Settings")
        .map((p) => (
          <button
            key={p}
            aria-current={page === p ? "page" : undefined}
            onClick={() => go({ page: p })}
          >
            {p}
          </button>
        ))}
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
            {history.current.length > 0 && (
              <button onClick={back}>‹ Back</button>
            )}
            {page !== "Settings" && <h1>{selected?.name || page}</h1>}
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
            Diagram pending · {queueError} <button onClick={sync}>Retry</button>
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
        {loading ? (
          <p>Loading…</p>
        ) : (
          <>
            {page === "Dashboard" && (
              <>
                <div className="metrics">
                  {[
                    [
                      "Worksites",
                      new Set(active.map((i) => i.worksite_id)).size,
                    ],
                    ["Work items", active.length],
                    ["Units", units],
                    [
                      "Finished",
                      units ? Math.round((100 * done) / units) + "%" : "—",
                    ],
                  ].map(([label, n]) => (
                    <div className="panel" key={label}>
                      <small>{label}</small>
                      <b>{n}</b>
                    </div>
                  ))}
                </div>
                <section className="panel">
                  <header>
                    <h2>Production</h2>
                    {manager && (
                      <details className="menu">
                        <summary>+ Add</summary>
                        <div>
                          <button onClick={() => edit({ op: "create" })}>
                            Work item
                          </button>
                          <button onClick={() => edit({ op: "site" })}>
                            Worksite
                          </button>
                        </div>
                      </details>
                    )}
                  </header>
                  {statuses.map((s) => (
                    <button
                      key={s.id}
                      className="row"
                      onClick={() => {
                        go({ page: "Work Items" });
                        filter(s.id);
                      }}
                    >
                      <span>
                        <i style={{ background: s.colour }} />
                        {s.name}
                      </span>
                      <strong>
                        {total(active, (i) => i.balances[s.id] || 0)}
                      </strong>
                    </button>
                  ))}
                  <div className="bar">
                    {["Overdue", "Upcoming"].map((label) => {
                      const n = active.filter(
                        (i) => due(i, siteFor(i), finished(i)) === label,
                      ).length;
                      return n > 0 ? (
                        <button
                          key={label}
                          onClick={() => {
                            go({ page: "Work Items" });
                            date(label);
                          }}
                        >
                          {n} {label}
                        </button>
                      ) : null;
                    })}
                  </div>
                </section>
                <header>
                  <h2>Worksites</h2>
                  <button onClick={() => go({ page: "Worksites" })}>
                    Find worksite
                  </button>
                </header>
                {siteCards()}
                {!sites.length && (
                  <p>Search Worksites to add the first item.</p>
                )}
                {manager && !!data.recent?.length && (
                  <section className="panel">
                    <h2>Recent activity</h2>
                    {data.recent.map((e, i) => (
                      <p key={i}>
                        {e.actor || "System"} · {describe(e).title}{" "}
                        <small>
                          {new Date(e.occurred_at).toLocaleString()}
                        </small>
                      </p>
                    ))}
                  </section>
                )}
              </>
            )}

            {!selecting &&
              ["Worksites", "Work Items", "Recycle Bin", "Activity"].includes(
                page,
              ) && (
                <div className="bar">
                  <input
                    className="search"
                    type="search"
                    placeholder={
                      page === "Worksites"
                        ? "Search all worksites by name or code"
                        : page === "Activity"
                          ? "Search by person, activity or date…"
                          : "Search " + page.toLowerCase()
                    }
                    value={search}
                    onChange={(e) => searchFor(e.target.value)}
                  />
                  {manager && page === "Worksites" && (
                    <button
                      className="primary"
                      onClick={() => edit({ op: "site" })}
                    >
                      + Worksite
                    </button>
                  )}
                  {manager && bin && active.length > 0 && (
                    <button
                      disabled={busy}
                      onClick={() => {
                        const items = results
                          .filter((i) => siteFor(i).is_active)
                          .map(({ id, version }) => ({ id, version }));
                        if (
                          items.length &&
                          confirm(
                            "Clear " +
                              items.length +
                              " matching items from the bin? This cannot be undone. Files and history stay retained.",
                          )
                        )
                          void save("archive_batch", { items });
                      }}
                    >
                      Clear matching items
                    </button>
                  )}
                  {manager &&
                    page === "Work Items" &&
                    (!selected || selected.is_active) && (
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
                {manager && (
                  <label>
                    <input
                      type="checkbox"
                      checked={inactive}
                      onChange={(e) => include(e.target.checked)}
                    />{" "}
                    Inactive only
                  </label>
                )}
                {siteCards()}
                {!sites.length && (
                  <p>
                    No matching sites. Search by name or code to include empty
                    sites.
                  </p>
                )}
              </>
            )}
            {(page === "Work Items" || bin) && (
              <>
                {!selecting && selected && (
                  <section className="panel">
                    <div className="bar">
                      {selected.code} · {selected.address || selected.timezone}
                      {manager &&
                        (selected.is_active ? (
                          <button
                            onClick={() => edit({ op: "site", site: selected })}
                          >
                            Edit worksite
                          </button>
                        ) : (
                          <button
                            onClick={() => {
                              if (
                                confirm("Reactivate in Factory and Attendance?")
                              )
                                void save("reactivate", { id: selected.id });
                            }}
                          >
                            Reactivate
                          </button>
                        ))}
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
                        <option value="Normal">Normal</option>
                        <option value="High">High</option>
                        <option value="Urgent">Urgent</option>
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
                          rank("");
                          date("");
                          filter("");
                          searchFor("");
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
                      setPicks(null);
                      fail("");
                      notify(text);
                      await refresh();
                    }}
                  />
                )}
                <header>
                  <small>
                    {results.length} items · {total(results, quantity)} units{" "}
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
                {results.length > limit && (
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
                    {manager && siteFor(item).is_active && (
                      <EditItemButton
                        item={item}
                        onEdit={() => edit({ op: "edit", item })}
                        disabled={busy}
                      />
                    )}
                  </header>
                  <p>
                    {item.priority} priority{" "}
                    {item.target_date && " · Due " + item.target_date}
                  </p>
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
                  {manager && siteFor(item).is_active && (
                    <button onClick={() => edit({ op: "duplicate", item })}>
                      Duplicate item
                    </button>
                  )}
                </section>
                <section className="panel">
                  <header>
                    <h2>Progress</h2>
                    {manager && siteFor(item).is_active && (
                      <button
                        className="primary"
                        onClick={() => edit({ op: "progress", item })}
                      >
                        Update status
                      </button>
                    )}
                  </header>
                  {Object.entries(item.balances).map(([key, n]) => {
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
                <section className="panel">
                  <header>
                    <h2>Diagrams · {item.files?.length || 0}</h2>
                    {manager &&
                      siteFor(item).is_active &&
                      (item.files?.length || 0) < 20 && (
                        <button onClick={() => edit({ op: "attach", item })}>
                          + Add
                        </button>
                      )}
                  </header>
                  {item.files?.map((file) => (
                    <div className="row" key={file.id}>
                      <button onClick={() => show(file)}>
                        <Thumbnail org={org.id} file={file} />
                        {file.caption || file.name} ↗
                      </button>
                      {manager && siteFor(item).is_active && (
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
                  ))}
                </section>
              </>
            )}
            {page === "Statuses" && manager && (
              <>
                <section className="panel">
                  <header>
                    <h2>Manage statuses</h2>
                    <button onClick={() => edit({ op: "status" })}>
                      + Status
                    </button>
                  </header>
                  {statuses.map((s) => (
                    <div className="row" key={s.id}>
                      <span>
                        <i style={{ background: s.colour }} />
                        {s.name}
                        <small>
                          {s.is_default && "Default "}
                          {s.finished && "Finished"}
                        </small>
                      </span>
                      <div className="bar">
                        <button
                          onClick={() => edit({ op: "status", status: s })}
                        >
                          Edit
                        </button>
                        <button
                          disabled={statuses.length < 2}
                          onClick={() => edit({ op: "retire", status: s })}
                        >
                          Remove
                        </button>
                      </div>
                    </div>
                  ))}
                </section>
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
            {page === "Activity" && manager && (
              <>
                <div className="bar">
                  <input
                    placeholder="Filter by person"
                    value={actor}
                    onChange={(e) => by(e.target.value)}
                  />
                  <input
                    type="date"
                    value={day}
                    onChange={(e) => onDay(e.target.value)}
                  />
                </div>
                <Activity
                  query={search}
                  events={events.filter(
                    (e) =>
                      (e.actor || "System")
                        .toLowerCase()
                        .includes(actor.toLowerCase()) &&
                      (!day ||
                        new Date(e.occurred_at).toLocaleDateString("sv-SE") ===
                          day),
                  )}
                />
                {events.length >= 100 && (
                  <button
                    onClick={async () => {
                      try {
                        const older = await rpc<EventRow[]>("activity", {
                          org: org.id,
                          cursor_id: events.at(-1)?.id,
                        });
                        if (older?.length) setEvents([...events, ...older]);
                        else notify("No earlier events.");
                      } catch (e) {
                        fail(message(e));
                      }
                    }}
                  >
                    Load earlier events
                  </button>
                )}
              </>
            )}
          </>
        )}
      </main>
      {editor && manager && (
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
        <Viewer org={org.id} file={preview} close={() => show(undefined)} />
      )}
    </div>
  );
}
