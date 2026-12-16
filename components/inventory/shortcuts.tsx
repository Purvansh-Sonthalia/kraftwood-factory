"use client";

import { createContext, useContext, useEffect, type KeyboardEvent as ReactKeyboardEvent } from "react";
import { createPortal } from "react-dom";

export const InventoryShortcutSlot = createContext<HTMLDivElement | null>(null);

type Shortcut = {
  keys: string[];
  label: string;
  run: () => void;
  disabled?: boolean;
};

function matches(event: KeyboardEvent, shortcut: string) {
  const parts = shortcut.split("+");
  const key = parts.pop();
  return event.key.toLowerCase() === key?.toLowerCase() &&
    event.altKey === parts.includes("Alt") && event.ctrlKey === parts.includes("Ctrl") &&
    event.metaKey === parts.includes("Meta") && event.shiftKey === parts.includes("Shift");
}

export function inventoryOverlayOpen() {
  return !!document.querySelector('.inventory dialog[open], .inventory [role="dialog"], [role="combobox"][aria-expanded="true"]');
}

function inventoryModalOpen() {
  return !!document.querySelector('.inventory dialog[open], .inventory [role="dialog"]');
}

export function ShortcutKey({ children }: { children: string }) {
  return <kbd className="inv-key" aria-hidden="true">{children}</kbd>;
}

export function InventoryShortcuts({ commands, hint }: { commands: Shortcut[]; hint?: string }) {
  const slot = useContext(InventoryShortcutSlot);
  useEffect(() => {
    if (!slot) return;
    function onKey(event: KeyboardEvent) {
      // Searchable pickers stay open while their combobox has focus. Tally
      // commands such as Ctrl+A must still work from those fields; only a
      // modal editor should suspend the page's shortcuts.
      if (event.defaultPrevented || event.isComposing || event.repeat || inventoryModalOpen()) return;
      const command = commands.find(item => !item.disabled && item.keys.some(key => matches(event, key)));
      if (!command) return;
      event.preventDefault();
      command.run();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [commands, slot]);

  if (!slot) return null;
  return createPortal(<>
    {commands.map(command => <button type="button" key={command.keys[0]} disabled={command.disabled}
      aria-keyshortcuts={command.keys.map(key => key.replace("Ctrl+", "Control+")).join(" ")} onClick={command.run}>
      <ShortcutKey>{command.keys[0]}</ShortcutKey><span>{command.label}</span>
    </button>)}
    {hint && <p className="inv-key-hint">{hint}</p>}
  </>, slot);
}

export function advanceInventoryForm(event: ReactKeyboardEvent<HTMLFormElement>) {
  if (event.defaultPrevented || event.nativeEvent.isComposing || event.altKey || event.metaKey || event.shiftKey) return;
  const target=event.target;
  if (!(target instanceof HTMLElement) || target.getAttribute("aria-expanded")==="true") return;
  const boundary=event.ctrlKey&&(event.key==="Home"||event.key==="End");
  const advance=!event.ctrlKey&&event.key==="Enter"&&(
    (target instanceof HTMLInputElement && !["button","submit","file","checkbox","radio"].includes(target.type)) ||
    target instanceof HTMLSelectElement
  );
  if(!boundary&&!advance)return;
  const controls=[...event.currentTarget.querySelectorAll<HTMLElement>("input:not([type=hidden]),select,textarea,button[type=submit]")]
    .filter(el=>!el.matches(":disabled,[hidden]")&&el.getClientRects().length);
  const index=controls.indexOf(target);
  const next=boundary?controls[event.key==="Home"?0:controls.length-1]:index>=0?controls[index+1]:undefined;
  if(next){event.preventDefault();next.focus();}
}
