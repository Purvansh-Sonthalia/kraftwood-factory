"use client";

import Link from "next/link";
import { useSyncExternalStore, type ReactNode } from "react";
import { Capacitor } from "@capacitor/core";
import { inventoryDesktopMessage, isMobileInventoryRequest } from "@/lib/inventory/device";

const desktopQuery = "(any-pointer: fine) and (any-hover: hover)";
function subscribe(callback: () => void) {
  const pointer = window.matchMedia(desktopQuery);
  pointer.addEventListener("change", callback);
  return () => pointer.removeEventListener("change", callback);
}
function getDesktop() {
  const { userAgent, maxTouchPoints } = navigator;
  return !Capacitor.isNativePlatform() &&
    !isMobileInventoryRequest(new Headers({ "user-agent": userAgent })) &&
    !(/Macintosh/i.test(userAgent) && maxTouchPoints > 1) &&
    window.matchMedia(desktopQuery).matches;
}
export function useInventoryDesktop() {
  return useSyncExternalStore(subscribe, getDesktop, () => null);
}
export function InventoryDesktopRequired() {
  return <main className="inventory inv-empty"><h1>Inventory requires a desktop</h1>
    <p>{inventoryDesktopMessage}</p><Link href="/">Return to Factory</Link></main>;
}
export function InventoryDesktopAccess({ children }: { children: ReactNode }) {
  const desktop = useInventoryDesktop();
  if (desktop === null) return <p role="status">Checking desktop access…</p>;
  return desktop ? children : <InventoryDesktopRequired />;
}
