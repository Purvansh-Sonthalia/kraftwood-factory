import { getSupabaseClient } from "./supabase/client";
import { media, write, rpc, message, type Snapshot } from "./factory";
type Upload = {
  scope: string;
  id: string;
  file: File;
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
  files: File[],
  replaces?: string,
  caption?: string,
) {
  for (const file of files)
    await queue((s) =>
      s.put({
        scope,
        id,
        file,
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
  let count = 0;
  const failures: string[] = [];
  for (const job of await pending(scope)) {
    try {
      if (!versions[job.id]) {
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
      const result = await write(
        org,
        "attach",
        {
          ...job.uploaded,
          id: job.id,
          name: job.file.name,
          replaces: job.replaces,
          caption: job.caption,
          version: job.version,
        },
        job.request,
      );
      versions[job.id] = result.version;
      await queue((s) => s.delete(job.request));
      count++;
    } catch (e) {
      if (e instanceof Error && e.message.includes("Refresh")) {
        const current = await rpc<Snapshot>("read", {
          org,
          page: "Item",
          target: job.id,
        });
        job.version = current.rows[0]?.version;
        await queue((s) => s.put(job));
      }
      failures.push(job.file.name + " · " + message(e));
    }
  }
  if (failures.length) throw new Error(failures.join(" / "));
  return count;
}
