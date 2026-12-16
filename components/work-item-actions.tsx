import { useEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { Sheet } from "./factory-editor";
import { SelectField } from "./ui/form-fields";
import { rpc, message, canWorkAt, type Item, type Site } from "@/lib/factory";

export function EditItemButton({
  item,
  onEdit,
  disabled,
}: {
  item: Item;
  onEdit: () => void;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      className="edit-item"
      title="Edit work item"
      aria-label={"Edit " + item.name}
      aria-haspopup="dialog"
      disabled={disabled}
      onClick={onEdit}
    >
      <svg
        width="18"
        height="18"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M15 5l4 4M3 21l5-1L21 7a2.83 2.83 0 0 0-4-4L4 16z" />
      </svg>
    </button>
  );
}

export function ItemRow({
  item,
  editable,
  disabled,
  checked,
  onSelect,
  href,
  onNavigate,
  onProgress,
  onEdit,
  meter,
  children,
}: {
  item: Item;
  editable: boolean;
  disabled: boolean;
  checked: boolean | undefined;
  onSelect: () => void;
  href: string;
  onNavigate: (event: { preventDefault: () => void }) => void;
  onProgress: () => void;
  onEdit: () => void;
  meter: ReactNode;
  children: ReactNode;
}) {
  const timer = useRef<number | undefined>(undefined);
  const origin = useRef({ x: 0, y: 0 });
  const suppressClick = useRef(false);
  function cancel() {
    window.clearTimeout(timer.current);
    timer.current = undefined;
  }
  useEffect(() => () => cancel(), []);
  const selecting = checked !== undefined;
  return (
    <div
      className="item-line"
      onPointerDown={(e) => {
        cancel();
        suppressClick.current = false;
        if (
          disabled ||
          !editable ||
          selecting ||
          !e.isPrimary ||
          e.button !== 0
        )
          return;
        origin.current = { x: e.clientX, y: e.clientY };
        timer.current = window.setTimeout(() => {
          suppressClick.current = true;
          onSelect();
        }, 500);
      }}
      onPointerMove={(e) => {
        if (
          timer.current !== undefined &&
          Math.hypot(
            e.clientX - origin.current.x,
            e.clientY - origin.current.y,
          ) > 10
        ) {
          cancel();
          suppressClick.current = true;
        }
      }}
      onPointerUp={cancel}
      onPointerLeave={cancel}
      onPointerCancel={cancel}
      onContextMenu={(e) => {
        if (editable) e.preventDefault();
      }}
      onClickCapture={(e) => {
        if (e.detail && suppressClick.current) {
          suppressClick.current = false;
          e.stopPropagation();
          e.preventDefault();
        }
      }}
    >
      {selecting ? <button
        className="row item-hit"
        disabled={disabled || !editable}
        aria-pressed={checked}
        onClick={onSelect}
      >
        {selecting && editable && (
          <span aria-hidden className="pick-mark">
            {checked ? "✓" : ""}
          </span>
        )}
        {children}
      </button> : disabled ? <div className="row item-hit">{children}</div> :
        <Link className="row item-hit" href={href} onNavigate={onNavigate}>{children}</Link>}
      {editable ? (
        <button
          type="button"
          className="progress-hit"
          disabled={disabled}
          aria-label={
            (selecting ? "Select " : "Update status for ") + item.name
          }
          aria-haspopup={selecting ? undefined : "dialog"}
          onClick={selecting ? onSelect : onProgress}
        >
          {meter}
        </button>
      ) : (
        meter
      )}
      {editable && !selecting && (
        <EditItemButton item={item} onEdit={onEdit} disabled={disabled} />
      )}
    </div>
  );
}

export function SelectionBar({
  org,
  items,
  sites,
  visible,
  toggleAll,
  finish,
  refresh,
}: {
  org: string;
  items: Item[];
  sites: Site[];
  visible: Item[];
  toggleAll: (items: Item[]) => void;
  finish: () => void;
  refresh: (notice: string) => Promise<void>;
}) {
  const [op, setOp] = useState<"move" | "trash">();
  const [dest, setDest] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const request = useRef(crypto.randomUUID());
  const moving = op === "move";
  const targets = sites.filter(
    (s) => canWorkAt(s) && items.some((i) => i.worksite_id !== s.id),
  );
  const affected = moving ? items.filter((i) => i.worksite_id !== dest) : items;
  function begin(action: "move" | "trash") {
    setOp(action);
    setDest("");
    setError("");
    request.current = crypto.randomUUID();
  }
  async function submit() {
    if (!op || busy || !items.length || (moving && !dest)) return;
    setBusy(true);
    setError("");
    try {
      const { changed } = await rpc<{ changed: number }>("batch_items", {
        org,
        op,
        destination: moving ? dest : null,
        items: items.map(({ id, version }) => ({ id, version })),
        request: request.current,
      });
      setOp(undefined);
      await refresh(
        changed +
          (changed === 1 ? " item" : " items") +
          (moving ? " moved." : " moved to the recycle bin."),
      );
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <section className="selection-bar panel">
        <header>
          <strong aria-live="polite">{items.length} selected</strong>
          <button
            onClick={() =>
              toggleAll(items.length === visible.length ? [] : visible)
            }
          >
            {items.length === visible.length
              ? "Clear selection"
              : "Select all shown"}
          </button>
          <button onClick={finish}>Cancel</button>
        </header>
        <div className="bar">
          <button
            className="primary"
            disabled={!items.length}
            onClick={() => begin("move")}
          >
            Move
          </button>
          <button
            className="recycle"
            disabled={!items.length}
            onClick={() => begin("trash")}
          >
            Recycle
          </button>
        </div>
      </section>
      {op && (
        <Sheet
          title={moving ? "Move work items" : "Move to recycle bin?"}
          close={() => {
            if (!busy) setOp(undefined);
          }}
        >
          {moving && (
            <SelectField
              label="Destination worksite"
              required
              value={dest}
              disabled={busy}
              onChange={(e) => {
                setDest(e.target.value);
                request.current = crypto.randomUUID();
                setError("");
              }}
            >
              <option value="">Choose worksite</option>
              {targets.map((s) => (
                <option value={s.id} key={s.id}>
                  {s.name} · {s.code}
                </option>
              ))}
            </SelectField>
          )}
          {moving && !targets.length && (
            <p>No other active worksites are available.</p>
          )}
          <p>
            {affected.length} {affected.length === 1 ? "item" : "items"} ·{" "}
            {affected.reduce((n, i) => n + i.quantity, 0)} units
          </p>
          {items.length > affected.length && (
            <small>
              {items.length - affected.length} already at this worksite will
              stay unchanged.
            </small>
          )}
          <ul className="selection-review">
            {affected.map((i) => (
              <li key={i.id}>
                {i.name} × {i.quantity}
                <small>{sites.find((s) => s.id === i.worksite_id)?.name}</small>
              </li>
            ))}
          </ul>
          {!moving && <p>You can restore these items from the recycle bin.</p>}
          {error && (
            <p role="alert">
              {error} <button onClick={() => refresh("")}>Refresh list</button>
            </p>
          )}
          <footer>
            <button
              className="primary"
              disabled={busy || !affected.length || (moving && !dest)}
              onClick={submit}
            >
              {busy
                ? "Saving…"
                : moving
                  ? "Confirm move"
                  : "Move to recycle bin"}
            </button>
          </footer>
        </Sheet>
      )}
    </>
  );
}
