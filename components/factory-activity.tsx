import { useEffect, useRef, useState } from "react";
import { Sheet } from "./factory-editor";
import { type EventRow, rpc, message } from "@/lib/factory";
import { useSearchParams } from "next/navigation";

type Entry = EventRow &
  Partial<
    Record<
      | "person"
      | "item"
      | "site"
      | "old_site"
      | "file"
      | "replacement"
      | "status"
      | "request_id",
      string
    >
  >;
const titles: Record<string, string> = {
  create: "Created work item",
  duplicate: "Duplicated work item",
  edit: "Edited work item",
  progress: "Updated production",
  move: "Moved work item",
  trash: "Moved to recycle bin",
  restore: "Restored work item",
  archive: "Cleared from recycle bin",
  archive_batch: "Cleared from recycle bin",
  access: "Updated Factory access",
  attach: "Added attachment",
  remove: "Moved attachment to recycle bin",
  caption: "Edited attachment caption",
  retire: "Retired status",
  priority: "Updated priority",
  retire_priority: "Retired priority",
  order_statuses: "Reordered statuses",
  order_priorities: "Reordered priorities",
  complete: "Completed worksite",
  reopen: "Reopened worksite",
  reactivate: "Reactivated worksite",
  site: "Updated worksite",
  status: "Updated production status",
};
const shared: Record<string, string> = {
  worksites: "worksite",
  factory_worksites: "worksite",
  factory_priorities: "priority",
  organization_memberships: "organization membership",
  factory_statuses: "production status",
  factory_supervisor_access: "Factory access",
  factory_work_items: "work item",
  factory_item_status_quantities: "production quantities",
  factory_item_attachments: "attachment",
  factory_files: "file",
  factory_item_sites: "worksite assignment",
  factory_work_item_materials: "materials",
};
const labels: Record<string, string> = {
  name: "Name",
  full_name: "Full name",
  username: "Username",
  quantity: "Quantity",
  dimensions: "Dimensions",
  notes: "Notes",
  target_date: "Target date",
  priority: "Priority",
  state: "Location",
  units: "Units",
  is_active: "Active",
  completed_at: "Completed at",
  remarks: "Remarks",
  role: "Role",
  position: "Display order",
  finished: "Counts as finished",
  is_default: "Default status",
  enabled: "Factory access",
  caption: "Caption",
  address: "Address",
  timezone: "Time zone",
  page: "Page",
  estimated_quantity: "Estimated quantity",
  actual_quantity: "Actual quantity",
  unit: "Unit",
};
function fields(v: unknown): Record<string, unknown> {
  return v && typeof v === "object" ? (v as Record<string, unknown>) : {};
}
function value(v: unknown) {
  if (typeof v === "boolean") return v ? "Yes" : "No";
  if (v == null || v === "") return "—";
  if (typeof v !== "string" && typeof v !== "number") return "—";
  return String(v);
}
export function describe(e: Entry) {
  const [op, raw = ""] = e.action.split(" · ");
  const [table, verb] = raw.split(" ");
  const before = fields(e.before_data),
    after = fields(e.after_data);
  let title =
    titles[op] ??
    (op.startsWith("View ")
      ? "Viewed " + op.slice(5)
      : op.replaceAll("_", " "));
  if (op === "shared")
    title =
      ({ INSERT: "Added", UPDATE: "Updated", DELETE: "Removed" }[verb] ||
        "Updated") +
      " " +
      (shared[table] || "record");
  if (op === "site" && verb === "INSERT") title = "Created worksite";
  if (op === "status" && verb === "INSERT") title = "Created production status";
  if (
    table === "factory_supervisor_access" &&
    typeof after.enabled === "boolean"
  )
    title = after.enabled ? "Granted Factory access" : "Revoked Factory access";
  if (table === "factory_item_status_quantities") title = "Updated production";
  if (op === "View Preview") title = "Opened attachment";
  if (op === "Write failed") title = "Change could not be saved";
  const subject = [
    e.person,
    e.item,
    !e.item &&
      !e.person &&
      (after.name || before.name || after.full_name || before.full_name),
    e.site,
    e.status,
    e.file,
  ].filter((s): s is string => typeof s === "string" && !!s);
  const changes = Object.entries(labels).flatMap(([key, label]) => {
    if (before[key] === after[key]) return [];
    const format = (v: unknown) =>
      key === "state"
        ? { live: "Active", bin: "Recycle bin", archive: "Archived" }[
            String(v)
          ] || "—"
        : value(v);
    return [{ label, from: format(before[key]), to: format(after[key]) }];
  });
  if (e.old_site && e.site && e.site !== e.old_site)
    changes.push({ label: "Worksite", from: e.old_site, to: e.site });
  if (e.replacement)
    changes.push({ label: "Replacement", from: "—", to: e.replacement });
  if (typeof e.after_data === "boolean")
    changes.push({
      label: "Active",
      from: value(e.before_data),
      to: value(e.after_data),
    });
  return { title, subject: [...new Set(subject)].join(" · "), changes };
}
function group(rows: Entry[]) {
  const groups = new Map<string, Entry[]>();
  for (const row of rows) {
    const key =
      row.request_id && (row.action.includes(" · ") || row.action === "Status history")
        ? row.request_id + row.entity_id
        : "row" + row.id;
    const existing = groups.get(key);
    if (existing) existing.push(row);
    else groups.set(key, [row]);
  }
  return [...groups.values()].map((events) => {
    const main =
      events.find(
        (e) => e.action === "Status history",
      ) || events.find(
        (e) => e.action.includes("factory_work_items ") || e.action.includes("factory_item_attachments "),
      ) || events[0];
    const info = describe(main);
    const structured = main.action === "Status history";
    if (structured) info.title = String(fields(main.after_data).reason ?? main.action);
    const changes = events.filter((e) => !structured || !e.action.includes("factory_item_status_quantities ")).flatMap((e) =>
      describe(e).changes.map((c) => ({
        ...c,
        label: c.label === "Units" && e.status ? e.status : c.label,
      })),
    );
    if (structured) {
      const before = fields(main.before_data);
      const after = fields(fields(main.after_data).balances);
      for (const id of new Set([...Object.keys(before), ...Object.keys(after)])) {
        const from = fields(before[id]);
        const to = fields(after[id]);
        if ((from.units ?? 0) !== (to.units ?? 0))
          changes.push({ label: String(to.name ?? from.name), from: String(from.units ?? 0), to: String(to.units ?? 0) });
      }
    }
    const subjects = events.map((e) => e.file).filter(Boolean);
    return {
      ...info,
      subject: [...new Set([info.subject, ...subjects].filter(Boolean))].join(
        " · ",
      ),
      changes,
      actor: main.actor || "System",
      role: main.role,
      when: new Date(main.occurred_at),
      key: main.id,
    };
  });
}
function Activity({ events }: { events: Entry[] }) {
  const [selected, select] = useState<ReturnType<typeof group>[number]>();
  const rows = group(events);
  return (
    <section className="panel">
      <p>Choose an activity to see details.</p>
      <div className="activity-grid headings">
        <strong>Who</strong>
        <strong>What happened</strong>
        <strong>When</strong>
      </div>
      {!rows.length && <p>No matching activity.</p>}
      {rows.map((r) => (
        <button className="activity-grid" key={r.key} onClick={() => select(r)}>
          <strong>{r.actor}</strong>
          <span>
            {r.title}
            <small>{r.subject}</small>
          </span>
          <small>{r.when.toLocaleString()}</small>
        </button>
      ))}
      {selected && (
        <Sheet title={selected.title} close={() => select(undefined)}>
          <strong>{selected.subject}</strong>
          <p>
            {selected.actor} {selected.role && " · " + selected.role}{" "}
            <small>{selected.when.toLocaleString()}</small>
          </p>
          {selected.changes.map((c, i) => (
            <div className="row" key={i}>
              <strong>{c.label}</strong>
              <span>
                {c.from !== "—" && <>{c.from} → </>}
                {c.to}
              </span>
            </div>
          ))}
        </Sheet>
      )}
    </section>
  );
}

const activityCategories = [
  ["changes","Business changes"], ["views","Page views"], ["media","Media access"], ["failures","Failures"],
] as const;

type Feed = { events: Entry[]; next: number | null };

function dateBound(day: string, following: boolean) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return undefined;
  const value = new Date(day + "T00:00:00");
  if (!Number.isFinite(value.getTime())) return undefined;
  if (following) value.setDate(value.getDate() + 1);
  return value.toISOString();
}

export function ActivityFeed({ org }: { org: string }) {
  const query = useSearchParams();
  const search = query.get("q") ?? "";
  const actor = query.get("actor") ?? "";
  const from = query.get("from") ?? "";
  const through = query.get("through") ?? "";
  const exclude = query.get("exclude_admins") === "1";
  const categoryKey = query.get("events") ?? "changes";
  const categories = categoryKey.split(",").filter(Boolean);
  const strictKey = JSON.stringify([org, search, actor, from, through, exclude, categoryKey]);
  const [feed, setFeed] = useState<{key: string; data: Feed}>();
  const [state, setState] = useState<{key:string; pending?:boolean; error?:string}>();
  const revision = useRef(0);
  const args = {
    org, categories, exclude_admins: exclude, actor_query: actor.trim(), search_query: search.trim(),
    start_at: dateBound(from,false), end_at: dateBound(through,true),
  };
  const argsKey = JSON.stringify(args);
  const reversed = !!from && !!through && from > through;
  useEffect(() => {
    const current = ++revision.current;
    if (reversed) return;
    let active = true;
    const timer = setTimeout(async () => {
      try {
        const data = await rpc<Feed>("activity_feed", JSON.parse(argsKey));
        if (active && current === revision.current) { setFeed({ key: strictKey, data }); setState(undefined); }
      } catch (e) {
        if (active && current === revision.current) setState({ key: strictKey, error: message(e) });
      }
    }, 250);
    return () => { clearTimeout(timer); active = false; };
  }, [strictKey,argsKey,reversed]);

  function update(key: string,value: string) {
    const url = new URL(window.location.href);
    if (value) url.searchParams.set(key,value);
    else url.searchParams.delete(key);
    window.history.replaceState({ factoryNavigated: window.history.state?.factoryNavigated },"",url.pathname + url.search);
  }
  const current = feed?.key === strictKey ? feed.data : undefined;
  const pending = state?.key === strictKey && state.pending;
  const error = state?.key === strictKey ? state.error : undefined;
  async function loadMore() {
    if (!current?.next || pending) return;
    const active = revision.current;
    setState({ key: strictKey,pending: true });
    try {
      const result = await rpc<Feed>("activity_feed",{ ...args,cursor_id:current.next });
      if (active === revision.current) {
        setFeed({ key: strictKey,data: { events: [...current.events,...result.events],next:result.next } });
        setState(undefined);
      }
    } catch (e) {
      if (active === revision.current) setState({ key: strictKey,error: message(e) });
    }
  }

  return <>
    <section className="panel activity-filters">
      <div className="item-field-pair">
        <label>Search activity <input type="search" value={search} onChange={(e) => update("q",e.target.value)} /></label>
        <label>Person <input type="search" value={actor} onChange={(e) => update("actor",e.target.value)} /></label>
        <label>From <input type="date" value={from} onChange={(e) => update("from",e.target.value)} /></label>
        <label>Through <input type="date" value={through} onChange={(e) => update("through",e.target.value)} /></label>
      </div>
      <fieldset className="activity-categories"><legend>Show</legend>
        {activityCategories.map(([key,label]) => <label key={key}>
          <input type="checkbox" checked={categories.includes(key)} onChange={(e) => {
            const next = e.target.checked ? [...categories,key] : categories.filter((v) => v !== key);
            update("events",next.length ? next.join(",") : "none");
          }} /> {label}
        </label>)}
        <label><a href={"/inventory/activity?org=" + encodeURIComponent(org)}>Inventory</a></label>
      </fieldset>
      <label><input type="checkbox" checked={exclude} onChange={(e) => update("exclude_admins",e.target.checked ? "1" : "")} /> Exclude admins and owners</label>
    </section>
    {reversed && <p role="alert">The end date must be on or after the start date.</p>}
    {!reversed && error && <p role="alert">{error}</p>}
    {!reversed && !current && !error && <p>Loading activity…</p>}
    {!reversed && current && <Activity key={strictKey} events={current.events} />}
    {!reversed && !!current?.next && <button disabled={pending} onClick={loadMore}>{pending ? "Loading…" : "Load earlier activity"}</button>}
  </>;
}
