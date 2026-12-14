import { useState } from "react";
import { Sheet } from "./factory-editor";
import type { EventRow } from "@/lib/factory";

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
  attach: "Added diagram",
  remove: "Removed diagram",
  caption: "Edited diagram caption",
  retire: "Retired status",
  reactivate: "Reactivated worksite",
  site: "Updated worksite",
  status: "Updated production status",
};
const shared: Record<string, string> = {
  worksites: "worksite",
  organization_memberships: "organization membership",
  factory_statuses: "production status",
  factory_supervisor_access: "Factory access",
  factory_work_items: "work item",
  factory_item_status_quantities: "production quantities",
  factory_item_attachments: "diagram",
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
  if (op === "View Preview") title = "Opened diagram";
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
      row.request_id && row.action.includes(" · ")
        ? row.request_id + row.entity_id
        : "row" + row.id;
    const existing = groups.get(key);
    if (existing) existing.push(row);
    else groups.set(key, [row]);
  }
  return [...groups.values()].map((events) => {
    const main =
      events.find(
        (e) =>
          e.action.includes("factory_work_items ") ||
          e.action.includes("factory_item_attachments "),
      ) || events[0];
    const info = describe(main);
    const changes = events.flatMap((e) =>
      describe(e).changes.map((c) => ({
        ...c,
        label: c.label === "Units" && e.status ? e.status : c.label,
      })),
    );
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
export function Activity({
  events,
  query,
}: {
  events: Entry[];
  query: string;
}) {
  const [selected, select] = useState<ReturnType<typeof group>[number]>();
  const rows = group(events).filter((r) =>
    [
      r.actor,
      r.title,
      r.subject,
      r.when.toLocaleString(),
      ...r.changes.flatMap((c) => [c.label, c.from, c.to]),
    ]
      .join(" ")
      .toLowerCase()
      .includes(query.trim().toLowerCase()),
  );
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
