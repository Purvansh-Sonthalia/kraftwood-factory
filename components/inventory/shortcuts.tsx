"use client";

import { createContext, useContext, useEffect, type FocusEvent as ReactFocusEvent, type KeyboardEvent as ReactKeyboardEvent } from "react";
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
  if (!key || typeof event.key !== "string") return false;
  return event.key.toLowerCase() === key.toLowerCase() &&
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

export function advanceInventoryForm(event: ReactKeyboardEvent<HTMLElement>) {
  if (event.defaultPrevented || event.nativeEvent.isComposing || event.altKey || event.metaKey) return;
  const target=event.target;
  if (!(target instanceof HTMLElement)) return;
  const input=target instanceof HTMLInputElement?target:undefined;
  const textEntry=!!input&&!['button','submit','file','checkbox','radio','hidden','range','color'].includes(input.type)||target instanceof HTMLTextAreaElement;
  const empty=textEntry?(input?input.value==="":(target as HTMLTextAreaElement).value===""):
    target instanceof HTMLSelectElement&&target.value==="";
  if(event.key==="Backspace"&&!event.ctrlKey&&!event.shiftKey&&empty){
    event.preventDefault();
    const controls=[...event.currentTarget.querySelectorAll<HTMLElement>("input:not([type=hidden]),select,textarea,button[type=submit]")]
      .filter(el=>!el.matches(":disabled,[hidden]")&&el.getClientRects().length);
    const index=controls.indexOf(target);
    if(index>0)controls[index-1].focus();
    return;
  }
  if(event.shiftKey||target.getAttribute("aria-expanded")==="true")return;
  const boundary=event.ctrlKey&&(event.key==="Home"||event.key==="End");
  const advance=!event.ctrlKey&&event.key==="Enter"&&(textEntry||target instanceof HTMLSelectElement);
  if(!boundary&&!advance)return;
  const controls=[...event.currentTarget.querySelectorAll<HTMLElement>("input:not([type=hidden]),select,textarea,button[type=submit]")]
    .filter(el=>!el.matches(":disabled,[hidden]")&&el.getClientRects().length);
  const index=controls.indexOf(target);
  const next=boundary?controls[event.key==="Home"?0:controls.length-1]:index>=0?controls[index+1]:undefined;
  if(next){event.preventDefault();next.focus();}
  else if(advance)event.preventDefault();
}

export function inventoryTableRowFocus(event: ReactFocusEvent<HTMLTableRowElement>) {
  const row=event.currentTarget;
  if(!row.hasAttribute("data-inventory-keyboard-row"))return;
  for(const sibling of Array.from(row.parentElement?.querySelectorAll<HTMLTableRowElement>("tr[data-inventory-keyboard-row]")??[])){
    sibling.tabIndex=sibling===row?0:-1;
  }
}

export function inventoryTableRowKey(event: ReactKeyboardEvent<HTMLTableRowElement>) {
  const row=event.currentTarget;
  if(event.target!==row||!row.hasAttribute("data-inventory-keyboard-row")||event.defaultPrevented||
    event.nativeEvent.isComposing||event.altKey||event.metaKey||event.shiftKey||(event.ctrlKey&&event.key!=="Enter"))return;
  const rows=Array.from(row.parentElement?.querySelectorAll<HTMLTableRowElement>("tr[data-inventory-keyboard-row]")??[]);
  const current=rows.indexOf(row);
  if(current<0)return;
  if(["ArrowDown","ArrowUp","Home","End","PageDown","PageUp"].includes(event.key)){
    event.preventDefault();
    const next=event.key==="Home"||event.key==="PageUp"?0:event.key==="End"||event.key==="PageDown"?rows.length-1:
      Math.max(0,Math.min(current+(event.key==="ArrowDown"?1:-1),rows.length-1));
    rows[next]?.focus({preventScroll:true});
    const container=rows[next]?.closest<HTMLElement>(".inv-table");
    const bounds=rows[next]?.getBoundingClientRect();
    const frame=container?.getBoundingClientRect();
    if(container&&bounds&&frame){
      if(bounds.top<frame.top)container.scrollTop-=frame.top-bounds.top;
      else if(bounds.bottom>frame.bottom)container.scrollTop+=bounds.bottom-frame.bottom;
    }
  }else if(event.key==="Enter"){
    event.preventDefault();
    const action=row.querySelector<HTMLElement>(event.ctrlKey?"a[href]":"a[href],button:not(:disabled)");
    action?.click();
  }
}

export function handleLooseInventoryBackspace(event: KeyboardEvent) {
  if(event.defaultPrevented||event.isComposing||event.key!=="Backspace"||event.ctrlKey||event.altKey||event.metaKey||event.shiftKey)return false;
  const target=event.target;
  if(!(target instanceof HTMLInputElement||target instanceof HTMLTextAreaElement||target instanceof HTMLSelectElement))return false;
  const app=target.closest<HTMLElement>(".inventory");
  if(!app)return false;
  const empty=target instanceof HTMLSelectElement?target.value==="":target.value==="";
  if(!empty)return false;
  event.preventDefault();
  const scope=target.closest<HTMLElement>("form,.inv-report-editor,dialog,.inv-panel")??app;
  const fields=Array.from(scope.querySelectorAll<HTMLElement>("input:not([type=hidden]):not([hidden]),select:not([hidden]),textarea"))
    .filter(field=>!field.matches(":disabled")&&field.getClientRects().length);
  const previous=fields[fields.indexOf(target)-1];
  previous?.focus({preventScroll:true});
  return true;
}
