"use client";

import { useEffect, useState } from "react";
import { message, rpc } from "@/lib/factory";

type Balance = Record<string, { name: string; units: number }>;
type Change = {
  id: number;
  actor: string | null;
  occurred_at: string;
  before_data: Balance;
  after_data: { balances: Balance; reason: string; remarks?: string };
};

export function ItemHistory({ org, id, balances }: { org: string; id: string; balances: Record<string, number> }) {
  const stageKey = JSON.stringify(Object.entries(balances).sort(([a], [b]) => a.localeCompare(b)));
  const [older, setOlder] = useState(false);
  const [pending, setPending] = useState(true);
  const [rows, setRows] = useState<Change[]>([]);
  const [error, setError] = useState("");
  useEffect(() => {
    let current = true;
    rpc<Change[]>("item_history", { org, target: id }).then((result) => {
      if (!current) return;
      setRows((previous) => {
        const returned = new Set(result.map((entry) => entry.id));
        return [...result, ...previous.filter((entry) => !returned.has(entry.id))].sort((a, b) => b.id - a.id);
      });
      setOlder(result.length === 30);
    }).catch((e) => { if (current) setError(message(e)); })
      .finally(() => { if (current) setPending(false); });
    return () => { current = false; };
  }, [org, id, stageKey]);
  async function more() {
    setPending(true);
    setError("");
    try {
      const result = await rpc<Change[]>("item_history", { org, target: id, before_id: rows.at(-1)?.id });
      setRows((previous) => [...previous, ...result]);
      setOlder(result.length === 30);
    } catch (e) {
      setError(message(e));
    } finally {
      setPending(false);
    }
  }

  return (
    <section className="panel">
      <h2>Status history</h2>
      {pending && !rows.length && <p>Loading history…</p>}
      {error && <p role="alert">{error}</p>}
      {!pending && !error && !rows.length && <p>No recorded status changes.</p>}
      <ol className="history-list" aria-label="Status history">
        {rows.map((event) => {
          const before = event.before_data;
          const after = event.after_data.balances;
          const changes = [...new Set([...Object.keys(before), ...Object.keys(after)])].flatMap((key) => {
            const from = before[key]?.units ?? 0;
            const to = after[key]?.units ?? 0;
            return from === to ? [] : [`${(after[key] ?? before[key]).name}: ${from} → ${to}`];
          });
          return <li key={event.id}>
            <strong>{event.after_data.reason}</strong>
            <small>{event.actor || "System"} · <time dateTime={event.occurred_at}>{new Date(event.occurred_at).toLocaleString()}</time></small>
            <p>{changes.join(" · ")}</p>
            {event.after_data.remarks && <p className="preserve-lines">{event.after_data.remarks}</p>}
          </li>;
        })}
      </ol>
      {older && <button disabled={pending} onClick={more}>Load earlier changes</button>}
    </section>
  );
}
