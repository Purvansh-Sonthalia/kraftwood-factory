import { SelectField } from "@/components/ui/form-fields";
import { useState, useEffect, useRef, type FormEvent } from "react";
import {
  type Fields,
  type Item,
  type Status,
  type Priority,
  canWorkAt,
  type Site,
  type Snapshot,
  type Diagram,
  attachmentLabels, type AttachmentKind, type PendingFile,
  message,
  media,
} from "@/lib/factory";
import { captureDiagramPhoto } from "@/lib/diagram-camera";
import { allocateUniqueCode, suggestWorksiteCode } from "@/lib/worksite-code";
import { generateUsername } from "@/lib/username";
import { Capacitor } from "@capacitor/core";
export type Editor = {
  op: string;
  item?: Item;
  site?: Site;
  status?: Status;
  priority?: Priority;
  file?: Diagram;
  kind?: AttachmentKind;
};
const titles: Record<string, string> = {
  create: "Add work item",
  edit: "Edit work item",
  move: "Move to worksite",
  site: "Worksite",
  progress: "Update status",
  status: "Production status",
  retire: "Remove status",
  priority: "Priority",
  retire_priority: "Remove priority",
  supervisor: "Create supervisor",
  attach: "Add files",
  caption: "Edit caption",
};
export function Sheet({
  title,
  close,
  children,
}: {
  title: string;
  close: () => void;
  children: React.ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = dialog.current!;
    el.showModal();
    el.querySelector<HTMLInputElement>(
      'input[name="name"],input[name="full_name"]',
    )?.focus();
    return () => el.close();
  }, []);
  return (
    <dialog
      ref={dialog}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      onClick={(e) => {
        if (e.target === dialog.current) close();
      }}
    >
      <section>
        <header>
          <h2>{title}</h2>
          <button type="button" aria-label="Close" onClick={close}>
            ×
          </button>
        </header>
        {children}
      </section>
    </dialog>
  );
}
const imageCache = new Map<string, Promise<{ url: string; pages: number }>>();
export function clearImageCache() {
  for (const pending of imageCache.values())
    void pending.then(({ url }) => URL.revokeObjectURL(url), () => undefined);
  imageCache.clear();
}
function cachedImage(org: string, id: string, page = 1, thumb = true, original = false, recycle = false) {
  const key = `${org}:${id}:${page}:${recycle ? "recycle" : original ? "original" : thumb ? "thumb" : "page"}`;
  const found = imageCache.get(key);
  if (found) {
    imageCache.delete(key);
    imageCache.set(key, found);
    return found;
  }
  const request = media({ org, id, ...(recycle
    ? { recycle: "1", page: String(page), ...(thumb ? { thumb: "1" } : {}) }
    : original ? { download: "1" } : { page: String(page), ...(thumb ? { thumb: "1" } : {}) }) })
    .then(async response => ({
      url: URL.createObjectURL(await response.blob()),
      pages: Number(response.headers.get("X-Pages")) || 1,
    }));
  imageCache.set(key, request);
  while (imageCache.size > 120) {
    const [oldestKey, oldest] = imageCache.entries().next().value!;
    imageCache.delete(oldestKey);
    void oldest.then(result => URL.revokeObjectURL(result.url), () => undefined);
  }
  void request.catch(() => { if (imageCache.get(key) === request) imageCache.delete(key); });
  return request;
}
export function Thumbnail({ org, file, original = false, recycle = false }: { org: string; file: Diagram; original?: boolean; recycle?: boolean }) {
  const [url, setUrl] = useState("");
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    let link = "",
      active = true;
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      observer.disconnect();
      cachedImage(org, file.id, 1, true, original && file.mime !== "application/pdf", recycle)
        .then(({ url }) => {
          if (active) {
            link = url;
            setUrl(link);
          }
        })
        .catch(() => undefined);
    });
    observer.observe(ref.current!);
    return () => {
      active = false;
      observer.disconnect();
    };
  }, [org, file.id, file.mime, original, recycle]);
  return (
    <span
      ref={ref}
      className="diagram-thumb"
      style={{ backgroundImage: url ? "url(" + url + ")" : undefined }}
    />
  );
}
export function Viewer({ org, file, files, select, close, original = false, recycle = false }: {
  org: string;
  file: Diagram;
  files: Diagram[];
  select: (file: Diagram) => void;
  close: () => void;
  original?: boolean;
  recycle?: boolean;
}) {
  const [documents, setDocuments] = useState(false);
  const [selection, setSelection] = useState({ attachment: file.id, page: 1, zoom: 1 });
  const [preview, setPreview] = useState<{ key: string; url?: string; pages?: number; error?: string }>();
  const [downloadError, setDownloadError] = useState("");
  const [downloading, setDownloading] = useState(false);
  const viewer = useRef<HTMLDivElement>(null);
  const page = selection.attachment === file.id ? selection.page : 1;
  const zoom = selection.attachment === file.id ? selection.zoom : 1;
  const requestKey = file.id + ":" + page;
  const image = preview?.key === requestKey ? preview : undefined;
  const pages = preview?.key.startsWith(file.id + ":") ? preview.pages ?? 1 : 1;
  const index = files.findIndex((entry) => entry.id === file.id);
  const pdfs = files.filter((entry) => entry.mime === "application/pdf");
  useEffect(() => { viewer.current?.focus(); }, []);
  useEffect(() => {
    let active = true;
    cachedImage(org, file.id, page, false, original && file.mime !== "application/pdf", recycle).then(({ url, pages }) => {
      if (active) setPreview({ key: requestKey, url, pages });
    }).catch((e) => {
      if (active) setPreview({ key: requestKey, error: message(e) });
    });
    return () => { active = false; };
  }, [org, file.id, file.mime, original, recycle, page, requestKey]);
  function choose(entry?: Diagram) {
    if (!entry) return;
    setSelection({ attachment: entry.id, page: 1, zoom: 1 });
    setDocuments(false);
    setDownloadError("");
    select(entry);
  }
  function changePage(next: number) {
    setSelection({ attachment: file.id, page: next, zoom });
  }
  async function download() {
    setDownloadError("");
    setDownloading(true);
    try {
      const blob = await (await media({ org, id: file.id, download: "1" })).blob();
      const filename = file.name.replace(/[\\/]/g, "_").replace(/^\.+/, "") || "diagram";
      if (Capacitor.isNativePlatform()) {
        const [{ Filesystem, Directory }, { Share }] = await Promise.all([
          import("@capacitor/filesystem"), import("@capacitor/share"),
        ]);
        const data = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result).split(",")[1]);
          reader.onerror = () => reject(reader.error);
          reader.readAsDataURL(blob);
        });
        const saved = await Filesystem.writeFile({
          path: "factory-downloads/" + crypto.randomUUID() + "/" + filename,
          data, directory: Directory.Cache, recursive: true,
        });
        try { await Share.share({ files: [saved.uri], title: filename }); }
        finally { await Filesystem.deleteFile({ path: saved.uri }).catch(() => undefined); }
      } else {
        const link = document.createElement("a");
        link.href = URL.createObjectURL(blob);
        link.download = filename;
        document.body.append(link);
        link.click();
        link.remove();
        window.setTimeout(() => URL.revokeObjectURL(link.href), 1500);
      }
    } catch (e) {
      setDownloadError(message(e));
    } finally {
      setDownloading(false);
    }
  }
  return (
    <Sheet title={file.caption || attachmentLabels[file.kind ?? "diagram"]} close={close}>
      <div className="diagram-viewer" ref={viewer} onKeyDown={(e) => {
        if (e.altKey || e.ctrlKey || e.metaKey) return;
        if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
          e.preventDefault();
          choose(files[index + (e.key === "ArrowLeft" ? -1 : 1)]);
        }
        if (e.key === "PageUp" || e.key === "PageDown") {
          e.preventDefault();
          changePage(Math.max(1, Math.min(pages, page + (e.key === "PageUp" ? -1 : 1))));
        }
      }} tabIndex={0}>
        <div className="bar">
          <button onClick={() => choose(files[index - 1])} disabled={index <= 0}>‹ Previous</button>
          <span>{index + 1} / {files.length}</span>
          <button onClick={() => choose(files[index + 1])} disabled={index >= files.length - 1}>Next ›</button>
          {!!pdfs.length && <button aria-expanded={documents} onClick={() => setDocuments(!documents)}>Documents</button>}
          {!recycle && <button onClick={download} disabled={downloading}>{downloading ? "Preparing…" : "Download original"}</button>}
        </div>
        {downloadError && <p role="alert">{downloadError}</p>}
        {documents && <div className="document-list">{pdfs.map((entry) =>
          <button onClick={() => choose(entry)} key={entry.id}>{entry.caption || "PDF document"}</button>
        )}</div>}
        <div className="preview" aria-busy={!image}>
          {image?.url ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img alt={file.caption || "Attachment preview"} draggable={false} src={image.url}
              style={{ width: zoom * 100 + "%", maxWidth: "none" }} />
          ) : image?.error ? <p role="alert">{image.error}</p> : <p>Loading preview…</p>}
        </div>
        <div className="bar">
          <button aria-label="Zoom out" disabled={zoom <= 1} onClick={() => setSelection({ attachment: file.id, page, zoom: zoom - 1 })}>−</button>
          <span>{zoom}×</span>
          <button aria-label="Zoom in" disabled={zoom >= 5} onClick={() => setSelection({ attachment: file.id, page, zoom: zoom + 1 })}>+</button>
          {file.mime === "application/pdf" && <>
            <button disabled={page <= 1} onClick={() => changePage(page - 1)}>Previous page</button>
            <span>Page {page} of {pages}</span>
            <button disabled={page >= pages} onClick={() => changePage(page + 1)}>Next page</button>
          </>}
        </div>
      </div>
    </Sheet>
  );
}
function SuggestedFields({
  site,
  usernames,
  sites,
}: {
  site?: Site;
  usernames?: string[];
  sites: Site[];
}) {
  const [name, setName] = useState(site?.name ?? "");
  const [manual, setManual] = useState<string | undefined>(site?.code);
  const [skipped, setSkipped] = useState<string[]>([]);
  const reserved = new Set(
    usernames
      ? usernames.map((u) => u.toLowerCase())
      : sites.map((w) => w.code.toUpperCase()),
  );
  for (const value of skipped) reserved.add(value);
  const suggestion =
    !name.trim() || site
      ? ""
      : usernames
        ? generateUsername(name, reserved)
        : allocateUniqueCode(suggestWorksiteCode(name), reserved);
  const value = manual ?? suggestion;
  return (
    <>
      <label>
        {usernames ? "Full name" : "Name"}
        <input
          required
          name={usernames ? "full_name" : "name"}
          value={name}
          onChange={(e) => {
            setName(e.target.value);
            setSkipped([]);
          }}
        />
      </label>
      <label>
        {usernames ? "Username" : "Code"}
        <input
          required
          name={usernames ? "username" : "code"}
          autoComplete="off"
          maxLength={usernames ? 32 : 40}
          value={value}
          onChange={(e) => setManual(e.target.value)}
        />
      </label>
      {!site && (
        <button
          type="button"
          disabled={!name.trim()}
          onClick={() => {
            setSkipped([
              ...skipped,
              usernames
                ? value.trim().toLowerCase()
                : value.trim().toUpperCase(),
            ]);
            setManual(undefined);
          }}
        >
          Regenerate {usernames ? "username" : "code"}
        </button>
      )}
    </>
  );
}

export function EditorForm({
  editor,
  notice,
  usernames,
  data,
  save,
  close,
  busy,
  error,
  scope,
}: {
  editor: Editor;
  notice: string;
  usernames: string[];
  data: Snapshot;
  save: (op: string, d: Fields, files: PendingFile[], again: boolean) => void;
  close: () => void;
  busy: boolean;
  error: string;
  scope: string;
}) {
  const { op, item, site, status, priority, file } = editor;
  const editing = ["create", "edit"].includes(op);
  const repeatable = op === "create" || (op === "site" && !site);
  const draftKey =
    scope +
    ":" +
    op +
    ":" +
    (item?.id || site?.id || "new") +
    ":" +
    (item?.version ?? 0);
  const [draft] = useState<Record<string, string>>(() =>
    {
      try { return editing ? JSON.parse(localStorage.getItem(draftKey) || "{}") : {}; }
      catch { return {}; }
    },
  );
  const [qty, setQty] = useState(draft.quantity ?? String(item?.quantity || 1));
  const [source, setSource] = useState("");
  const [destination, setDestination] = useState("");
  const [moving, setMoving] = useState(1);
  const [files, setFiles] = useState<PendingFile[]>([]);
  const [warning, warn] = useState("");
  const [dirty, setDirty] = useState(false);
  const balances = Object.keys(item?.balances ?? {});
  const selectedKind = file?.kind ?? editor.kind ?? "diagram";
  const groups = editing ? Object.keys(attachmentLabels) as AttachmentKind[] : [selectedKind];
  const existing = (kind: AttachmentKind) => item?.files?.filter(f => (f.kind ?? "diagram") === kind) ?? [];
  const capacity = (kind: AttachmentKind) => file ? 1 : 20 - existing(kind).length;
  const reduction =
    op === "edit" ? (item?.quantity || 0) - Number(qty || 1) : 0;
  function add(kind: AttachmentKind, list: File[]) {
    const remaining = capacity(kind) - files.filter(f => f.kind === kind).length;
    if (kind === "final_build" && list.some(f => !/^(image\/(jpe?g|png|webp|heic|heif))$/i.test(f.type) && (f.type || !/\.(jpe?g|png|webp|heic|heif)$/i.test(f.name)))) {
      warn("Choose JPEG, PNG, WebP or HEIC photos.");
      return;
    }
    if (
      list.length > remaining ||
      list.some((f) => f.size > 26214400)
    ) {
      warn("Up to " + remaining + " files, 25 MB each.");
      return;
    }
    warn("");
    setDirty(true);
    setFiles((old) => [...old, ...list.map(file => ({ file, kind }))]);
  }
  const camera = useRef<AbortController | null>(null);
  useEffect(() => () => camera.current?.abort(), []);
  async function capture(kind: AttachmentKind) {
    if (camera.current) return;
    const controller = new AbortController();
    camera.current = controller;
    warn("");
    try {
      const photo = await captureDiagramPhoto(controller.signal);
      if (!controller.signal.aborted)
        add(kind, [
          new File(
            [photo],
            "Camera-" +
              Date.now() +
              (photo.type === "image/png" ? ".png" : ".jpg"),
            { type: photo.type },
          ),
        ]);
    } catch (err) {
      if (
        !controller.signal.aborted &&
        !(
          err instanceof Error &&
          (err.name === "AbortError" || /cancel/i.test(err.message))
        )
      )
        warn(message(err));
    } finally {
      camera.current = null;
    }
  }
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const d: Fields = Object.fromEntries(f);
    if (item) {
      d.id = item.id;
      d.version = item.version;
    }
    if (op === "edit" && !d.priority_id)
      d.priority_id = data.priorities.find((entry) => entry.is_default)?.id;
    if (status || priority) d.id = (status ?? priority)?.id;
    if (op === "retire_priority") {
      d.affected = priority?.affected ?? 0;
      if (!confirm("Reassign work items and remove this priority?")) return;
    }
    if (op === "retire") d.affected = status?.affected;
    if (op === "site" && site) {
      d.id = site.id;
      d.updated_at = site.updated_at;
    }
    for (const key of ["finished", "default", "active", "enabled"])
      d[key] = f.has(key);
    if (op === "caption") d.attachment = file?.id;
    if (op === "attach" && file) {
      d.replaces = file.id;
      d.caption = file.caption;
    }
    if (op === "progress" && !source) {
      delete d.src;
      d.quantity = item?.quantity;
    }
    if (reduction > 0) {
      const remove = Object.fromEntries(
        balances.map((id) => [
          id,
          balances.length === 1 ? reduction : Number(f.get("reduce" + id)),
        ]),
      );
      if (Object.values(remove).reduce((a, b) => a + b, 0) !== reduction) {
        warn("Remove exactly " + reduction + " units.");
        return;
      }
      d.remove = remove;
    }
    if (op === "attach" && !files.length) {
      warn("Choose a file first.");
      return;
    }
    if (
      op === "retire" &&
      !confirm(
        "Transfer active quantities and retire this status? Frozen items will update when restored.",
      )
    )
      return;
    const again =
      repeatable &&
      (e.nativeEvent as SubmitEvent).submitter?.getAttribute("value") ===
        "again";
    save(op, { ...d, draftKey: editing ? draftKey : undefined }, files, again);
  }
  const options = data.statuses.map((s) => (
    <option key={s.id} value={s.id}>
      {s.name}
    </option>
  ));
  return (
    <Sheet
      title={op === "attach" ? (file ? (selectedKind === "diagram" ? "Replace diagram" : "Replace photo of item") : "Add " + attachmentLabels[selectedKind]) : titles[op]}
      close={() => {
        if (
          !busy &&
          (!dirty ||
            confirm(
              editing
                ? "Close editor? Text fields remain saved on this device."
                : "Discard changes?",
            ))
        )
          close();
      }}
    >
      <form
        data-factory-dirty={dirty}
        onSubmit={submit}
        onChange={(e) => {
          setDirty(true);
          if (editing)
            localStorage.setItem(
              draftKey,
              JSON.stringify(Object.fromEntries(new FormData(e.currentTarget))),
            );
        }}
      >
        {notice && repeatable && (
          <p className="notice" role="status">
            {notice}
          </p>
        )}
        {draft.name && (
          <small>
            Local draft restored.{" "}
            <button
              type="button"
              onClick={() => {
                localStorage.removeItem(draftKey);
                close();
              }}
            >
              Discard draft
            </button>
          </small>
        )}
        {op === "create" && site && canWorkAt(site) && <input type="hidden" name="site" value={site.id} />}
        {(op === "move" || (op === "create" && !canWorkAt(site))) && (
          <SelectField
            label="Worksite"
            name="site"
            required
            defaultValue={draft.site ?? ""}
          >
            <option value="">Choose worksite</option>
            {data.sites
              .filter(
                (w) =>
                  canWorkAt(w) && (op !== "move" || w.id !== item?.worksite_id),
              )
              .map((w) => (
                <option key={w.id} value={w.id}>
                  {w.name} · {w.code}
                </option>
              ))}
          </SelectField>
        )}
        {editing && (
          <>
            <label>
              Name
              <input
                required
                name="name"
                defaultValue={draft.name ?? item?.name}
                pattern=".*\S.*"
              />
            </label>
            <div className="item-field-pair">
            <label>
              Quantity
              <input
                type="number"
                inputMode="numeric"
                min={1}
                step={1}
                placeholder="1"
                name="quantity"
                value={qty}
                onChange={(e) => setQty(e.target.value)}
              />
            </label>
            <label>
              Dimensions
              <textarea
                name="dimensions"
                defaultValue={draft.dimensions ?? item?.dimensions}
              />
            </label>
            </div>
            {reduction > 0 && (
              <fieldset>
                Remove {reduction} units{" "}
                {balances.length === 1
                  ? "from " +
                    data.statuses.find((s) => s.id === balances[0])?.name
                  : balances.map((id) => (
                      <label key={id}>
                        {data.statuses.find((s) => s.id === id)?.name} (
                        {item?.balances[id]})
                        <input
                          type="number"
                          min={0}
                          max={item?.balances[id]}
                          name={"reduce" + id}
                          defaultValue="0"
                        />
                      </label>
                    ))}
              </fieldset>
            )}
            <div className="item-field-pair">
              <label>Target date <input type="date" name="date" defaultValue={draft.date ?? item?.target_date ?? ""} /></label>
              <SelectField label="Priority" name="priority_id"
                defaultValue={draft.priority_id ?? item?.priority_id ?? data.priorities.find((p) => p.name === draft.priority)?.id ?? ""}>
                <option value="">Use default ({data.priorities.find((p) => p.is_default)?.name ?? "Normal"})</option>
                {data.priorities.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </SelectField>
            </div>
            <label>
              Notes
              <textarea
                name="notes"
                defaultValue={draft.notes ?? item?.notes}
              />
            </label>
          </>
        )}
        {(editing || op === "attach") && groups.map(kind => {
          const saved = existing(kind);
          const pending = files.filter(f => f.kind === kind);
          const remaining = capacity(kind);
          return <fieldset key={kind}>
            <legend>
              {attachmentLabels[kind]} · {file ? pending.length : saved.length + pending.length}/{file ? 1 : 20}
            </legend>
            {editing && !!saved.length && <ul className="editor-diagrams">
              {saved.filter(entry => entry.caption).map((entry) => <li key={entry.id}>{entry.caption}</li>)}
            </ul>}
            <div className="bar">
              <label className="control">
                Choose files
                <input
                  hidden
                  type="file"
                  multiple={remaining > 1}
                  disabled={busy || pending.length >= remaining}
                  accept={"image/jpeg,image/png,image/webp,image/heic,image/heif" + (kind === "diagram" ? ",application/pdf" : "")}
                  onChange={(e) => {
                    add(kind, Array.from(e.target.files || []));
                    e.target.value = "";
                  }}
                />
              </label>
              <button
                type="button"
                disabled={busy || pending.length >= remaining}
                onClick={() => capture(kind)}
              >
                Camera
              </button>
            </div>
            {pending.map((f, index) => (
              <div key={index} className="bar">
                {f.kind === "diagram" && f.file.type === "application/pdf" ? "PDF selected" : "Photo selected"}
                <button
                  type="button"
                  aria-label="Remove selected file"
                  onClick={() => setFiles(files.filter(entry => entry !== f))}
                >
                  Remove
                </button>
              </div>
            ))}
          </fieldset>;
        })}
        {op === "caption" && (
          <label>
            Caption
            <input name="caption" defaultValue={file?.caption} />
          </label>
        )}
        {op === "site" && (
          <>
            <SuggestedFields sites={data.sites} site={site} />
            <label>
              Address
              <textarea name="address" defaultValue={site?.address} />
            </label>
            <label>
              Timezone
              <input
                required
                name="timezone"
                defaultValue={site?.timezone || "Asia/Kolkata"}
              />
            </label>
            <label>
              {site ? (
                <>
                  <input type="checkbox" name="active" defaultChecked /> Active
                </>
              ) : (
                <input type="hidden" name="active" value="true" />
              )}
            </label>
            <small>These settings apply only to Factory.</small>
          </>
        )}
        {op === "progress" && (
          <>
            <SelectField
              label="Apply to"
              name="src"
              value={source}
              onChange={(e) => {
                setSource(e.target.value);
                setDestination("");
                setMoving(1);
              }}
            >
              <option value="">All {item?.quantity} units</option>
              {data.statuses
                .filter((s) => balances.includes(s.id))
                .map((s) => (
                  <option key={s.id} value={s.id}>
                    From {s.name} · {item?.balances[s.id]}
                  </option>
                ))}
            </SelectField>
            {source && (
              <label>
                Units to move
                <input
                  name="quantity"
                  type="number"
                  required
                  min={1}
                  max={item?.balances[source]}
                  value={moving || ""}
                  onChange={(e) => setMoving(Number(e.target.value))}
                />
              </label>
            )}
            <SelectField
              label="New status"
              required
              name="dest"
              value={destination}
              onChange={(e) => setDestination(e.target.value)}
            >
              <option value="">Choose status</option>
              {options.filter((o) => o.key !== source)}
            </SelectField>
            <label>Remarks (optional)<textarea name="remarks" maxLength={1000} rows={3} /></label>
            {destination && item && (
              <small>
                After saving ·{" "}
                {data.statuses
                  .map((s) => {
                    const next = source
                      ? (item.balances[s.id] || 0) +
                        (destination === s.id
                          ? moving
                          : s.id === source
                            ? -moving
                            : 0)
                      : s.id === destination
                        ? item.quantity
                        : 0;
                    return next ? s.name + " " + next : null;
                  })
                  .filter(Boolean)
                  .join(" · ")}
              </small>
            )}
          </>
        )}
        {(op === "status" || op === "priority") && (
          <>
            <label>
              Name
              <input required name="name" defaultValue={(status ?? priority)?.name} />
            </label>
            <label>
              Colour
              <input
                type="color"
                name="colour"
                defaultValue={(status ?? priority)?.colour || "#0284c7"}
              />
            </label>
            {op === "status" && (
            <label>
              <input
                type="checkbox"
                name="finished"
                defaultChecked={status?.finished}
              />{" "}
              Counts as finished
            </label>)}
            <label>
              <input
                type="checkbox"
                name="default"
                defaultChecked={(status ?? priority)?.is_default}
                disabled={(status ?? priority)?.is_default}
              />{" "}
              {op === "status" ? "Default for new units" : "Default for new items"}
            </label>
          </>
        )}
        {op === "retire" && (
          <SelectField
            label={
              "Transfer " +
              status?.affected +
              " live units from " +
              status?.name +
              " to" +
              (status?.is_default ? " (new default)" : "")
            }
            name="dest"
            required
          >
            <option value="">Choose replacement</option>
            {options.filter((o) => o.key !== status?.id)}
          </SelectField>
        )}
        {op === "retire_priority" && (
          <SelectField label={"Replace " + priority?.name + " on " + (priority?.affected ?? 0) + " work items with"} name="replacement" required>
            <option value="">Choose replacement</option>
            {data.priorities.filter((p) => p.id !== priority?.id).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </SelectField>
        )}
        {op === "supervisor" && (
          <>
            <SuggestedFields sites={data.sites} usernames={usernames} />
            <label>
              Password
              <input
                required
                name="password"
                type="password"
                autoComplete="new-password"
              />
            </label>
            <small>
              New supervisors start without Factory access. Use the access list
              to enable them.
            </small>
          </>
        )}
        <footer>
          {(warning || error) && <p role="alert">{warning || error}</p>}
          {repeatable ? (
            <div className="repeat-save">
              <button
                type="submit"
                value="again"
                disabled={busy}
                className="primary"
              >
                {busy ? "Saving…" : "Save & add another"}
              </button>
              <button type="submit" disabled={busy}>
                Save & close
              </button>
            </div>
          ) : (
            <button disabled={busy} className="primary">
              {busy
                ? "Saving…"
                : op === "retire"
                  ? "Transfer and remove"
                  : "Save"}
            </button>
          )}
        </footer>
      </form>
    </Sheet>
  );
}
