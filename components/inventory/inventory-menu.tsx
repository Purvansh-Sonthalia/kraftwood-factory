"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { inventoryOverlayOpen, ShortcutKey } from "./shortcuts";

export type InventoryMenuGroup = { label: string; entries: { label: string; href: string }[] };

export function InventoryMenu({ label, groups }: { label: string; groups: InventoryMenuGroup[] }) {
  const menu = useRef<HTMLElement>(null);
  const [selected, select] = useState(0);

  useEffect(() => {
    const root = menu.current;
    function onKey(event: KeyboardEvent) {
      if (!root || event.defaultPrevented || event.isComposing || inventoryOverlayOpen() ||
        event.altKey || event.metaKey || event.shiftKey) return;
      const target = event.target;
      if (target !== document.body && !(target instanceof Node && root.contains(target))) return;
      const links = Array.from(root.querySelectorAll<HTMLAnchorElement>("a"));
      if (!links.length) return;
      if (["ArrowDown","ArrowUp","Home","End","PageUp","PageDown"].includes(event.key)) {
        event.preventDefault();
        const next = ["Home","PageUp"].includes(event.key)||(event.ctrlKey&&event.key==="ArrowUp") ? 0 :
          ["End","PageDown"].includes(event.key)||(event.ctrlKey&&event.key==="ArrowDown") ? links.length-1 :
            (selected + (event.key === "ArrowDown" ? 1 : -1) + links.length) % links.length;
        select(next);
        links[next].focus();
      } else if (event.key === "Enter" && !event.ctrlKey && !event.repeat) {
        event.preventDefault();
        links[selected]?.click();
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [selected]);

  const entries = groups.flatMap(group => group.entries);
  return <nav ref={menu} className="inv-menu" aria-label={label}>
    {groups.map(group => <section key={group.label}>
      <h2>{group.label}</h2>
      {group.entries.map(entry => {
        const index = entries.indexOf(entry);
        return <Link key={entry.href} href={entry.href} tabIndex={selected === index ? 0 : -1}
          data-highlighted={selected === index ? true : undefined}
          onFocus={() => select(index)} onMouseEnter={() => select(index)}>
          <span>{entry.label}</span><span aria-hidden="true">›</span>
        </Link>;
      })}
    </section>)}
    <p className="inv-menu-help"><ShortcutKey>↑ / ↓</ShortcutKey> Select <ShortcutKey>Enter</ShortcutKey> Open</p>
  </nav>;
}
