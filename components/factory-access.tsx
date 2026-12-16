import { useState } from "react";
import type { Actor } from "@/lib/factory";
export type Changes = Record<string, { factory?: boolean; inventory?: boolean }>;
export function AccessSwitch({
  name,
  checked,
  disabled,
  onChange,
}: {
  name: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (enabled: boolean) => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={name}
      className="access-switch"
      disabled={disabled}
      onClick={() => onChange(!checked)}
    >
      <span />
    </button>
  );
}
export function FactoryAccess({
  people,
  busy,
  changes,
  update,
  save,
  create,
}: {
  people: Actor[];
  busy: boolean;
  changes: Changes;
  update: (next: Changes) => void;
  save: () => void;
  create: () => void;
}) {
  const [query, setQuery] = useState("");
  const [open, toggle] = useState([true, false]);
  const count = Object.keys(changes).length;
  return (
    <>
      <section className="panel">
        <header>
          <h2>Supervisor access</h2>
          <button disabled={busy} onClick={create}>
            + Supervisor
          </button>
        </header>
        <p>
          Supervisors with Factory access can also be granted Inventory access. Changes apply when you save.
        </p>
        <input
          type="search"
          aria-label="Find supervisor"
          placeholder="Find supervisor"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </section>
      {[true, false].map((enabled, index) => {
        const list = people.filter(
          (p) =>
            p.enabled === enabled &&
            (p.name + " " + p.username)
              .toLowerCase()
              .includes(query.trim().toLowerCase()),
        );
        const shown = query.trim() ? list.length > 0 : open[index];
        return (
          <section className="panel" key={index}>
            <button
              className="row"
              aria-expanded={shown}
              onClick={() => {
                toggle(open.map((val, i) => (i === index ? !shown : val)));
                setQuery("");
              }}
            >
              <strong>
                {enabled ? "Whitelisted" : "Not whitelisted"} · {list.length}
              </strong>
              <span>{shown ? "−" : "+"}</span>
            </button>
            {shown &&
              (!list.length ? (
                <small>No supervisors in this group.</small>
              ) : (
                list.map((p) => {
                  const pending = changes[p.id];
                  const factory = pending?.factory ?? p.enabled;
                  const inventory = pending?.inventory ?? !!p.inventory_enabled;
                  const change = (patch: Changes[string]) => {
                    const entry = { ...pending, ...patch };
                    const next = { ...changes };
                    if (entry.factory === p.enabled) delete entry.factory;
                    if (entry.inventory === !!p.inventory_enabled || entry.factory === false) delete entry.inventory;
                    if (entry.factory === undefined && entry.inventory === undefined) delete next[p.id];
                    else next[p.id] = entry;
                    update(next);
                  };
                  return (
                  <div className="row" key={p.id}>
                    <div>
                      <strong>{p.name}</strong>
                      <small>
                        {p.username}{" "}
                        {pending?.factory !== undefined &&
                          (pending.factory
                            ? " · Will enable"
                            : " · Will disable")}
                      </small>
                    </div>
                    <div className="access-options">
                      <div className="access-option">
                        <span>Factory</span>
                        <AccessSwitch name={"Factory access for " + p.name} disabled={busy}
                          checked={factory} onChange={(value) => change({ factory: value })} />
                      </div>
                      {factory && <div className="access-option">
                        <span>Inventory</span>
                        <AccessSwitch name={"Inventory access for " + p.name} disabled={busy}
                          checked={inventory} onChange={(value) => change({ inventory: value })} />
                      </div>}
                    </div>
                  </div>
                  );
                })
              ))}
          </section>
        );
      })}
      <footer className="access-save">
        <small aria-live="polite">
          {count ? count + " unsaved" : "No changes"}
        </small>
        <button disabled={!count || busy} onClick={() => update({})}>
          Discard
        </button>
        <button className="primary" disabled={!count || busy} onClick={save}>
          {busy ? "Saving…" : "Save changes"}
        </button>
      </footer>
    </>
  );
}
