"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from "react";
import { inventoryOverlayOpen, ShortcutKey } from "./shortcuts";

export type InventoryMenuGroup = { label: string; entries: { label: string; href: string }[] };
export type InventoryMenuCommand = { key: string; label: string; run: () => void };

export function InventoryCommandMenu({ label, commands }: { label: string; commands: InventoryMenuCommand[] }) {
  const menu = useRef<HTMLElement>(null);
  const [selected, select] = useState(0);

  function onKeyDown(event: ReactKeyboardEvent<HTMLElement>) {
    const root = menu.current;
    if (!root || event.defaultPrevented || event.nativeEvent.isComposing || inventoryOverlayOpen() ||
      event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || !(event.target instanceof Node && root.contains(event.target))) return;
    const buttons = Array.from(root.querySelectorAll<HTMLButtonElement>("button:not(:disabled)"));
    if (!buttons.length) return;
    const current = event.target instanceof HTMLButtonElement ? buttons.indexOf(event.target) : selected;
    if (["ArrowDown","ArrowUp","ArrowLeft","ArrowRight","Home","End"].includes(event.key)) {
      event.preventDefault();
      const next = event.key === "Home" ? 0 : event.key === "End" ? buttons.length - 1 :
        Math.max(0, Math.min(current + (["ArrowDown","ArrowRight"].includes(event.key) ? 1 : -1), buttons.length - 1));
      select(next);
      buttons[next].focus();
    } else if (event.key === "Enter") {
      event.preventDefault();
      buttons[current]?.click();
    }
  }

  return <nav ref={menu} className="inv-system-menu" aria-label={label} onKeyDownCapture={onKeyDown}>
    {commands.map((command, index) => <button type="button" key={command.key} tabIndex={selected === index ? 0 : -1}
      aria-keyshortcuts={command.key.replace("Ctrl+", "Control+")} onFocus={() => select(index)} onClick={command.run}>
      <ShortcutKey>{command.key}</ShortcutKey> {command.label}
    </button>)}
  </nav>;
}

export function InventoryMenu({ label, groups, autoFocus = false }: { label: string; groups: InventoryMenuGroup[]; autoFocus?: boolean }) {
  const menu = useRef<HTMLElement>(null);
  const [selected, select] = useState(0);

  useEffect(() => {
    if (!autoFocus) return;
    menu.current?.querySelector<HTMLAnchorElement>("a")?.focus({ preventScroll: true });
    function onUnfocusedMenuKey(event: KeyboardEvent) {
      const root = menu.current;
      if (!root || event.defaultPrevented || event.isComposing || inventoryOverlayOpen() ||
        event.altKey || event.metaKey || event.shiftKey || (event.ctrlKey && !["ArrowUp", "ArrowDown"].includes(event.key)) ||
        (event.target instanceof Node && root.contains(event.target))) return;
      const active = document.activeElement;
      const passivePageFocus = active === document.body || active === document.documentElement ||
        (active instanceof Element && !!active.closest(".inventory") &&
          !active.matches("a[href],button,input,select,textarea,[contenteditable=true],[role=combobox]"));
      if (!passivePageFocus || !["ArrowDown","ArrowUp","Home","End","PageUp","PageDown"].includes(event.key)) return;
      const links = Array.from(root.querySelectorAll<HTMLAnchorElement>("a"));
      if (!links.length) return;
      event.preventDefault();
      const current = Math.max(0, links.findIndex(link => link.dataset.highlighted !== undefined));
      const next = ["Home","PageUp"].includes(event.key)||(event.ctrlKey&&event.key==="ArrowUp") ? 0 :
        ["End","PageDown"].includes(event.key)||(event.ctrlKey&&event.key==="ArrowDown") ? links.length-1 :
        Math.max(0, Math.min(links.length - 1, current + (event.key === "ArrowDown" ? 1 : -1)));
      select(next);
      links[next].focus({ preventScroll: true });
      const linkRect = links[next].getBoundingClientRect();
      const menuRect = root.getBoundingClientRect();
      if (linkRect.top < menuRect.top) root.scrollTop -= menuRect.top - linkRect.top;
      else if (linkRect.bottom > menuRect.bottom) root.scrollTop += linkRect.bottom - menuRect.bottom;
    }
    document.addEventListener("keydown", onUnfocusedMenuKey, true);
    return () => document.removeEventListener("keydown", onUnfocusedMenuKey, true);
  }, [autoFocus]);

  function onKeyDown(event: ReactKeyboardEvent<HTMLElement>) {
    const root = menu.current;
    if (!root || event.defaultPrevented || event.nativeEvent.isComposing || inventoryOverlayOpen() ||
      event.altKey || event.metaKey || event.shiftKey || !(event.target instanceof Node && root.contains(event.target))) return;
    const links = Array.from(root.querySelectorAll<HTMLAnchorElement>("a"));
    if (!links.length) return;
    const current = event.target instanceof HTMLAnchorElement ? links.indexOf(event.target) : selected;
    if (["ArrowDown","ArrowUp","ArrowLeft","ArrowRight","Home","End","PageUp","PageDown"].includes(event.key)) {
      event.preventDefault();
      const groupedLinks = groups.map(group => group.entries.map(entry =>
        links.findIndex(link => link.getAttribute("href") === entry.href)
      ).filter(index => index >= 0)).filter(group => group.length > 0);
      const currentGroup = groupedLinks.findIndex(group => group.includes(current));
      const nextGroup = event.key === "ArrowRight" ? Math.min(currentGroup + 1, groupedLinks.length - 1) :
        event.key === "ArrowLeft" ? Math.max(currentGroup - 1, 0) : currentGroup;
      const next = ["Home","PageUp"].includes(event.key)||(event.ctrlKey&&event.key==="ArrowUp") ? 0 :
        ["End","PageDown"].includes(event.key)||(event.ctrlKey&&event.key==="ArrowDown") ? links.length-1 :
        event.key === "ArrowRight" ? groupedLinks[nextGroup]?.[0] ?? current :
        event.key === "ArrowLeft" ? groupedLinks[nextGroup]?.[0] ?? current :
        Math.max(0, Math.min(links.length - 1, current + (event.key === "ArrowDown" ? 1 : -1)));
      select(next);
      links[next].focus({ preventScroll: true });
      const linkRect = links[next].getBoundingClientRect();
      const menuRect = root.getBoundingClientRect();
      if (linkRect.top < menuRect.top) root.scrollTop -= menuRect.top - linkRect.top;
      else if (linkRect.bottom > menuRect.bottom) root.scrollTop += linkRect.bottom - menuRect.bottom;
    } else if (event.key === "Enter" && !event.ctrlKey) {
      event.preventDefault();
      links[current]?.click();
    }
  }

  const entries = groups.flatMap(group => group.entries);
  return <nav ref={menu} className="inv-menu" aria-label={label} onKeyDownCapture={onKeyDown}>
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
    <p className="inv-menu-help"><ShortcutKey>↑ / ↓</ShortcutKey> Select <ShortcutKey>← / →</ShortcutKey> Change group <ShortcutKey>Enter</ShortcutKey> Open</p>
  </nav>;
}
