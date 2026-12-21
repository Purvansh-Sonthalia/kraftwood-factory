import { getSupabaseClient } from "./supabase/client";
export type Site = {
  id: string;
  name: string;
  code: string;
  address: string;
  timezone: string;
  today: string;
  is_active: boolean;
  completed_at: string | null;
  ready?: boolean;
  updated_at: string;
};
export type Priority = {
  id: string;
  name: string;
  colour: string;
  position: number;
  is_default: boolean;
  affected?: number;
};
export type Status = {
  affected?: number;
  id: string;
  name: string;
  position: number;
  colour: string;
  finished: boolean;
  is_default: boolean;
};
export const attachmentLabels = { diagram: "Diagrams", final_build: "Photos of Item" };
export type AttachmentKind = keyof typeof attachmentLabels;
export type PendingFile = { file: File; kind: AttachmentKind };
export type Diagram = {
  kind?: AttachmentKind;
  id: string;
  created_at?: string;
  name: string;
  mime: string;
  caption: string;
};
export type Item = {
  id: string;
  purging_at?: string | null;
  created_at: string | null;
  name: string;
  version: number;
  worksite_id: string;
  quantity: number;
  dimensions: string;
  notes: string;
  priority: string;
  priority_id: string;
  target_date: string;
  balances: Record<string, number>;
  files: Diagram[] | null;
};
export type Actor = {
  id: string;
  name: string;
  username: string;
  enabled: boolean;
  inventory_enabled?: boolean;
};
export type EventRow = {
  id: number;
  actor: string;
  action: string;
  occurred_at: string;
  entity_id: string;
  role: string;
  before_data: unknown;
  after_data: unknown;
};
export type Snapshot = {
  manager: boolean;
  sites: Site[];
  statuses: Status[];
  rows: Item[];
  priorities: Priority[];
  summary?: Record<string, Production> | null;
  list_total?: number;
  list_units?: number;
  list_cursor?: { id: string; date: string } | null;
};
export type RecycleBin = {
  sites: { id: string; name: string; code: string; items: number; purging_at?: string | null }[];
  items: { id: string; name: string; quantity: number; worksite_id: string; worksite_name: string; version: number; purging_at?: string | null }[];
  attachments: { id: string; item_id: string; item_name: string; worksite_name: string; kind: AttachmentKind; caption: string | null; mime: string; purging_at?: string | null }[];
};
export type Production = { items: number; units: number; balances: Record<string, number> };
export const canWorkAt = (site?: Site) => !!site?.is_active && !site.completed_at;
export type Org = { id: string; name: string; role: string };
export type Fields = Record<string, unknown>;
export async function rpc<T>(name: string, args: Fields = {}): Promise<T> {
  const { data, error } = await getSupabaseClient().rpc(
    "factory_" + name,
    args,
  );
  if (error) throw new Error(error.message);
  if (data?.failure) throw new Error(data.failure);
  return data;
}
export const write = (
  org: string,
  op: string,
  d: Fields,
  request = crypto.randomUUID(),
) => rpc<{ id: string; version: number }>("write", { org, op, d, request });
export async function purgeRecycleEntry(org: string, kind: string, id: string) {
  const prepared = await rpc<{ files: { id: string; pages: number }[] }>("recycle_prepare_purge", { org, kind, target: id });
  const client = getSupabaseClient();
  for (const file of prepared.files) {
    const paths = [org + "/" + file.id];
    for (let page = 1; page <= file.pages; page++) paths.push(`${org}/${file.id}/preview/${page}.jpg`);
    for (let offset = 0; offset < paths.length; offset += 100) {
      const { error } = await client.storage.from("factory-private").remove(paths.slice(offset, offset + 100));
      if (error) throw new Error("Could not remove stored media. The entry remains in the bin and can be retried.");
    }
  }
  return rpc<{ id: string; kind: string }>("recycle_finish_purge", { org, kind, target: id });
}
export async function media(params: Record<string, string>, signal?: AbortSignal) {
  const session = (await getSupabaseClient().auth.getSession()).data.session;
  const response = await fetch("/api/diagram?" + new URLSearchParams(params), {
    method: "POST",
    headers: { Authorization: "Bearer " + session?.access_token },
    cache: "no-store",
    signal,
  });
  if (!response.ok) throw new Error(await response.text());
  return response;
}
export function due(item: Item, site: Site, finished: number) {
  if (!item.target_date || finished === item.quantity) return "";
  const days =
    (Date.parse(item.target_date) - Date.parse(site.today)) / 86400000;
  return days < 0 ? "Overdue" : days < 7 ? "Upcoming" : "";
}
export const message = (e: unknown) =>
  e instanceof Error ? e.message : "Please reconnect and retry.";
