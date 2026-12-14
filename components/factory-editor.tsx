import { SelectField } from "@/components/ui/form-fields";
import { useState, useEffect, useRef, type FormEvent } from "react";
import {
  type Fields,
  type Item,
  type Status,
  type Site,
  type Snapshot,
  type Diagram,
  message,
  media,
} from "@/lib/factory";
import { captureDiagramPhoto } from "@/lib/diagram-camera";
import { allocateUniqueCode, suggestWorksiteCode } from "@/lib/worksite-code";
import { generateUsername } from "@/lib/username";
export type Editor = {
  op: string;
  item?: Item;
  site?: Site;
  status?: Status;
  file?: Diagram;
};
const titles: Record<string, string> = {
  create: "Add work item",
  duplicate: "Duplicate item",
  edit: "Edit work item",
  move: "Move to worksite",
  site: "Worksite",
  progress: "Update status",
  status: "Production status",
  retire: "Remove status",
  supervisor: "Create supervisor",
  attach: "Add diagrams",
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
export function Thumbnail({ org, file }: { org: string; file: Diagram }) {
  const [url, setUrl] = useState("");
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    let link = "",
      active = true;
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      observer.disconnect();
      media({ org, id: file.id, thumb: "1" })
        .then((r) => r.blob())
        .then((blob) => {
          if (active) {
            link = URL.createObjectURL(blob);
            setUrl(link);
          }
        })
        .catch(() => undefined);
    });
    observer.observe(ref.current!);
    return () => {
      active = false;
      observer.disconnect();
      if (link) URL.revokeObjectURL(link);
    };
  }, [org, file.id]);
  return (
    <span
      ref={ref}
      className="diagram-thumb"
      style={{ backgroundImage: url ? "url(" + url + ")" : undefined }}
    />
  );
}
export function Viewer({
  org,
  file,
  close,
}: {
  org: string;
  file: Diagram;
  close: () => void;
}) {
  const [page, setPage] = useState(1),
    [zoom, setZoom] = useState(1),
    [pages, setPages] = useState(1),
    [url, setUrl] = useState(""),
    [error, setError] = useState("");
  useEffect(() => {
    let active = true,
      link = "";
    media({ org, id: file.id, page: String(page) })
      .then(async (r) => {
        const blob = await r.blob();
        if (active) {
          setPages(Number(r.headers.get("X-Pages")));
          link = URL.createObjectURL(blob);
          setUrl(link);
        }
      })
      .catch((e) => {
        if (active) setError(message(e));
      });
    return () => {
      active = false;
      if (link) URL.revokeObjectURL(link);
    };
  }, [org, file.id, page]);
  function change(n: number) {
    setUrl("");
    setError("");
    setPage(n);
  }
  return (
    <Sheet title={file.caption || file.name} close={close}>
      <div className="bar">
        <button disabled={zoom <= 1} onClick={() => setZoom(zoom - 1)}>
          −
        </button>
        {zoom}×
        <button disabled={zoom >= 5} onClick={() => setZoom(zoom + 1)}>
          +
        </button>
        {pages > 1 && (
          <>
            <button disabled={page === 1} onClick={() => change(page - 1)}>
              Previous
            </button>
            {page}/{pages}
            <button disabled={page === pages} onClick={() => change(page + 1)}>
              Next
            </button>
          </>
        )}
      </div>
      <div className="preview" onContextMenu={(e) => e.preventDefault()}>
        {url ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            alt={file.name}
            draggable={false}
            src={url}
            style={{ width: zoom * 100 + "%", maxWidth: "none" }}
          />
        ) : (
          error || "Loading…"
        )}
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
  save: (op: string, d: Fields, files: File[], again: boolean) => void;
  close: () => void;
  busy: boolean;
  error: string;
  scope: string;
}) {
  const { op, item, site, status, file } = editor;
  const editing = ["create", "duplicate", "edit"].includes(op);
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
    editing ? JSON.parse(localStorage.getItem(draftKey) || "{}") : {},
  );
  const [qty, setQty] = useState(draft.quantity ?? String(item?.quantity || 1));
  const [source, setSource] = useState("");
  const [destination, setDestination] = useState("");
  const [moving, setMoving] = useState(1);
  const [files, setFiles] = useState<File[]>([]);
  const [warning, warn] = useState("");
  const [dirty, setDirty] = useState(false);
  const balances = Object.keys(item?.balances ?? {});
  const remaining = file
    ? 1
    : 20 - (op === "attach" ? item?.files?.length || 0 : 0);
  const reduction =
    op === "edit" ? (item?.quantity || 0) - Number(qty || 1) : 0;
  function add(list: File[]) {
    if (
      list.length + files.length > remaining ||
      list.some((f) => f.size > 26214400)
    ) {
      warn("Up to " + remaining + " diagrams, 25 MB each.");
      return;
    }
    warn("");
    setDirty(true);
    setFiles((old) => [...old, ...list]);
  }
  const camera = useRef<AbortController | null>(null);
  useEffect(() => () => camera.current?.abort(), []);
  async function capture() {
    if (camera.current) return;
    const controller = new AbortController();
    camera.current = controller;
    warn("");
    try {
      const photo = await captureDiagramPhoto(controller.signal);
      if (!controller.signal.aborted)
        add([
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
    if (status) d.id = status.id;
    if (op === "retire") d.affected = status?.affected;
    if (op === "site" && site) {
      d.id = site.id;
      d.updated_at = site.updated_at;
    }
    for (const key of ["copy", "finished", "default", "active", "enabled"])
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
      title={op === "attach" && file ? "Replace diagram" : titles[op]}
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
        {["create", "duplicate", "move"].includes(op) && (
          <SelectField
            label="Worksite"
            name="site"
            required
            defaultValue={
              draft.site ||
              site?.id ||
              (op === "duplicate" ? item?.worksite_id : "")
            }
          >
            <option value="">Choose worksite</option>
            {data.sites
              .filter(
                (w) =>
                  w.is_active && (op !== "move" || w.id !== item?.worksite_id),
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
            <label>
              Dimensions
              <textarea
                name="dimensions"
                defaultValue={draft.dimensions ?? item?.dimensions}
              />
            </label>
            <label>
              Notes
              <textarea
                name="notes"
                defaultValue={draft.notes ?? item?.notes}
              />
            </label>
            <details>
              <summary>More details</summary>
              <label>
                Target completion
                <input
                  type="date"
                  name="date"
                  defaultValue={
                    draft.date ?? (op === "edit" ? item?.target_date : "")
                  }
                />
              </label>
              <SelectField
                label="Priority"
                name="priority"
                defaultValue={
                  draft.priority ?? (op === "edit" ? item?.priority : "Normal")
                }
              >
                <option value="Normal">Normal</option>
                <option value="High">High</option>
                <option value="Urgent">Urgent</option>
              </SelectField>
            </details>
            {op === "duplicate" && (
              <label>
                <input name="copy" type="checkbox" /> Copy diagrams
              </label>
            )}
          </>
        )}
        {(op === "create" || op === "attach") && (
          <fieldset>
            <legend>
              Diagrams · {files.length}/{remaining}
            </legend>
            <div className="bar">
              <label className="control">
                Choose files
                <input
                  hidden
                  type="file"
                  multiple
                  accept="image/jpeg,image/png,image/webp,image/heic,image/heif,application/pdf"
                  onChange={(e) => {
                    add(Array.from(e.target.files || []));
                    e.target.value = "";
                  }}
                />
              </label>
              <button
                type="button"
                disabled={busy || files.length >= remaining}
                onClick={capture}
              >
                Camera
              </button>
            </div>
            {files.map((f, index) => (
              <div key={index} className="bar">
                {f.name}
                <button
                  type="button"
                  onClick={() => setFiles(files.filter((_, i) => index !== i))}
                >
                  Remove
                </button>
              </div>
            ))}
          </fieldset>
        )}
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
            <small>Worksite changes also affect Attendance.</small>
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
        {op === "status" && (
          <>
            <label>
              Name
              <input required name="name" defaultValue={status?.name} />
            </label>
            <label>
              Colour
              <input
                type="color"
                name="colour"
                defaultValue={status?.colour || "#0284c7"}
              />
            </label>
            <label>
              Display order
              <input
                type="number"
                required
                name="position"
                defaultValue={status?.position ?? data.statuses.length + 1}
              />
            </label>
            <label>
              <input
                type="checkbox"
                name="finished"
                defaultChecked={status?.finished}
              />{" "}
              Counts as finished
            </label>
            <label>
              <input
                type="checkbox"
                name="default"
                defaultChecked={status?.is_default}
                disabled={status?.is_default}
              />{" "}
              Default for new units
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
