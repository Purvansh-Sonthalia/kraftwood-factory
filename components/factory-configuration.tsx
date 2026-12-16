"use client";

import { useRef, useState } from "react";
import type { Priority, Status } from "@/lib/factory";

type Entry = Status | Priority;

export function SortableConfiguration({
  title, singular, entries, busy, add, edit, retire, save,
}: {
  title: string;
  singular: string;
  entries: Entry[];
  busy: boolean;
  add: () => void;
  edit: (entry: Entry) => void;
  retire: (entry: Entry) => void;
  save: (expected: string[], order: string[]) => Promise<boolean>;
}) {
  const baseline = entries.map(({ id }) => id);
  const [draft, setDraft] = useState<{ expected: string[]; order: string[] }>();
  const [picked, setPicked] = useState<string>();
  const [announcement, setAnnouncement] = useState("");
  const list = useRef<HTMLUListElement>(null);
  const pointer = useRef<{ id: string; x: number; y: number; started: boolean }>(null);
  const current = draft?.expected.join() === baseline.join() ? draft : undefined;
  const order = current?.order ?? baseline;
  const changed = order.join() !== baseline.join();

  function move(id: string, to: number) {
    const from = order.indexOf(id);
    if (from < 0 || from === to || to < 0 || to >= order.length) return;
    const next = order.filter((value) => value !== id);
    next.splice(to, 0, id);
    setDraft({ expected: current?.expected ?? baseline, order: next });
    setAnnouncement(`${entries.find((entry) => entry.id === id)?.name}, position ${to + 1} of ${order.length}`);
  }

  return (
    <section className="panel">
      <header><h2>{title}</h2><button onClick={add} disabled={busy}>+ {singular}</button></header>
      <p className="muted">Drag the handles to reorder. With a handle focused, press Space and use the arrow keys.</p>
      <p className="sr-only" aria-live="polite">{announcement}</p>
      <ul className="configuration-list" ref={list}
        onPointerMove={(e) => {
          const drag = pointer.current;
          if (!drag || !e.isPrimary) return;
          if (!drag.started && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 8) return;
          drag.started = true;
          setPicked(drag.id);
          const over = document.elementFromPoint(e.clientX, e.clientY)?.closest("[data-sort-id]");
          if (over instanceof HTMLElement && list.current?.contains(over))
            move(drag.id, order.indexOf(over.dataset.sortId ?? ""));
          if (e.clientY < 72) window.scrollBy(0, -24);
          if (e.clientY > window.innerHeight - 72) window.scrollBy(0, 24);
        }}
        onLostPointerCapture={() => { pointer.current = null; setPicked(undefined); }}
      >
        {order.map((id, index) => {
          const entry = entries.find((value) => value.id === id)!;
          return (
            <li className={"configuration-row" + (picked === id ? " picked" : "")} key={id} data-sort-id={id}>
              <button
                type="button"
                className="sort-handle"
                aria-label={`Reorder ${entry.name}, position ${index + 1} of ${order.length}`}
                aria-pressed={picked === id}
                disabled={busy || order.length < 2}
                onPointerDown={(e) => {
                  if (!e.isPrimary || e.button !== 0) return;
                  list.current?.setPointerCapture(e.pointerId);
                  pointer.current = { id, x: e.clientX, y: e.clientY, started: false };
                }}
                onKeyDown={(e) => {
                  if (e.key === " " || e.key === "Enter") {
                    e.preventDefault();
                    setPicked(picked === id ? undefined : id);
                  } else if (picked === id && ["ArrowUp", "ArrowDown", "Escape"].includes(e.key)) {
                    e.preventDefault();
                    e.stopPropagation();
                    if (e.key === "Escape") setPicked(undefined);
                    else move(id, index + (e.key === "ArrowUp" ? -1 : 1));
                  }
                }}
              >⠿</button>
              <span><i style={{ background: entry.colour }} />{entry.name}
                <small>{[entry.is_default && "Default", "finished" in entry && entry.finished && "Finished"].filter(Boolean).join(" · ")}</small>
              </span>
              <div className="bar">
                <button disabled={busy} onClick={() => edit(entry)}>Edit</button>
                <button disabled={busy || entries.length < 2} onClick={() => retire(entry)}>Remove</button>
              </div>
            </li>
          );
        })}
      </ul>
      {changed && <div className="bar">
        <button disabled={busy} onClick={() => { setDraft(undefined); setPicked(undefined); }}>Reset order</button>
        <button className="primary" disabled={busy} onClick={async () => {
          if (await save(current!.expected, order)) { setDraft(undefined); setPicked(undefined); }
        }}>Save order</button>
      </div>}
    </section>
  );
}
