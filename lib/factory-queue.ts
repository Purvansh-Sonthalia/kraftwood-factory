import type { PendingFile, AttachmentKind } from "@/lib/factory";
import { getSupabaseClient } from "./supabase/client";
import { media, write, rpc, message, type Snapshot } from "./factory";
type Upload = {
  scope: string;
  id: string;
  file: File;
  kind?: AttachmentKind;
  replaces?: string;
  caption?: string;
  request: ReturnType<typeof crypto.randomUUID>;
  uploaded?: Record<string, unknown>;
  version?: number;
};
async function queue<T>(action: (store: IDBObjectStore) => IDBRequest<T>) {
  return new Promise<T>((resolve, reject) => {
    const open = indexedDB.open("kraftwood-factory", 1);
    open.onupgradeneeded = () =>
      open.result.createObjectStore("uploads", { keyPath: "request" });
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result,
        tx = db.transaction("uploads", "readwrite"),
        request = action(tx.objectStore("uploads"));
      tx.oncomplete = () => {
        db.close();
        resolve(request.result);
      };
      tx.onabort = () => {
        db.close();
        reject(tx.error);
      };
    };
  });
}
export async function enqueue(
  scope: string,
  id: string,
  files: PendingFile[],
  replaces?: string,
  caption?: string,
) {
  for (const { file, kind } of files)
    await queue((s) =>
      s.put({
        scope,
        id,
        file,
        kind,
        replaces,
        caption,
        request: crypto.randomUUID(),
      }),
    );
}
async function pending(scope: string) {
  return ((await queue((s) => s.getAll())) as Upload[]).filter(
    (entry) => entry.scope === scope,
  );
}
export async function pendingNames(scope: string) {
  return (await pending(scope)).map((job) => ({
    name: job.file.name,
    request: job.request,
  }));
}
export async function cancelUpload(scope: string, request: string) {
  if ((await pending(scope)).some((job) => job.request === request))
    await queue((s) => s.delete(request));
}
export async function clearLocal(scope: string) {
  for (const k of Object.keys(localStorage))
    if (k.startsWith(scope + ":")) localStorage.removeItem(k);
  for (const entry of await pending(scope))
    await queue((s) => s.delete(entry.request));
}
export async function flush(
  scope: string,
  org: string,
  versions: Record<string, number>,
) {
  // A reconnect and an editor save can happen together. Process each local
  // queue once, while allowing jobs enqueued during a run to follow it.
  const previous = activeFlushes.get(scope) ?? Promise.resolve();
  const run = previous.catch(() => undefined).then((completed) => {
    for (const [id, version] of completed?.saved ?? [])
      versions[id] = Math.max(versions[id] ?? 0, version);
    return flushPending(scope, org, versions);
  });
  activeFlushes.set(scope, run);
  try {
    return await run;
  } finally {
    if (activeFlushes.get(scope) === run) activeFlushes.delete(scope);
  }
}

type UploadResult = { saved: Map<string, number>; failures: string[] };
const activeFlushes = new Map<string, Promise<UploadResult>>();

async function flushPending(
  scope: string,
  org: string,
  versions: Record<string, number>,
): Promise<UploadResult> {
  const saved = new Map<string, number>();
  const failures: string[] = [];
  const unavailable = new Set<string>();
  for (const job of await pending(scope)) {
    if (unavailable.has(job.id)) continue;
    try {
      if (!versions[job.id] && job.version === undefined) {
        const current = await rpc<Snapshot>("read", {
          org,
          page: "Item",
          target: job.id,
        });
        if (!current.rows.length) throw new Error("Item unavailable");
        versions[job.id] = current.rows[0].version;
      }
      if (!job.uploaded) {
        const file_key = job.request;
        const slot = await rpc<{
          path: string;
          stored: boolean;
          verified?: Record<string, unknown>;
        }>("begin_diagram", { org, target: job.id, file_key });
        if (!slot.stored) {
          const mime =
            job.file.type
              .toLowerCase()
              .replace("image/heif", "image/heic")
              .replace("image/jpg", "image/jpeg") ||
            (
              {
                jpg: "image/jpeg",
                jpeg: "image/jpeg",
                png: "image/png",
                webp: "image/webp",
                pdf: "application/pdf",
                heic: "image/heic",
                heif: "image/heic",
              } as Record<string, string>
            )[job.file.name.split(".").pop()!.toLowerCase()];
          if (!mime || !job.file.size)
            throw Error("Choose a valid image or PDF.");
          const { error } = await getSupabaseClient()
            .storage.from("factory-private")
            .upload(slot.path, job.file.slice(0, job.file.size, mime), {
              contentType: mime,
              upsert: false,
            });
          if (error && String(error.statusCode) !== "409") throw error;
        }
        job.uploaded =
          slot.verified ??
          (await (await media({ org, id: job.id, prepare: file_key })).json());
        job.version = versions[job.id];
        await queue((s) => s.put(job));
      }
      const attach = () =>
        write(org, "attach", {
          ...job.uploaded,
          id: job.id,
          name: job.file.name,
          kind: job.kind ?? "diagram",
          replaces: job.replaces,
          caption: job.caption,
          version: job.version ?? versions[job.id],
        }, job.request);
      let result;
      try {
        result = await attach();
      } catch (error) {
        if (!(error instanceof Error) || !error.message.includes("Refresh")) throw error;
        const current = await rpc<Snapshot>("read", { org, page: "Item", target: job.id });
        const version = current.rows[0]?.version;
        if (!version || version === (job.version ?? versions[job.id])) {
          unavailable.add(job.id);
          throw error;
        }
        // A stale version rejection leaves the request ID free for a retry.
        job.version = versions[job.id] = version;
        await queue((s) => s.put(job));
        result = await attach();
      }
      versions[job.id] = result.version;
      saved.set(job.id, result.version);
      await queue((s) => s.delete(job.request));
    } catch (e) {
      if (e instanceof Error && e.message.includes("Refresh")) unavailable.add(job.id);
      failures.push(job.file.name + " · " + message(e));
    }
  }
  return { saved, failures };
}
