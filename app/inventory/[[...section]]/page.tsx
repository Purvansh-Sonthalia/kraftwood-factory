import { Suspense } from "react";
import { headers } from "next/headers";
import { RequireAuth } from "@/components/auth/require-auth";
import { InventoryApp } from "@/components/inventory/inventory-app";
import { InventoryDesktopAccess, InventoryDesktopRequired } from "@/components/inventory/desktop-access";
import { isMobileInventoryRequest } from "@/lib/inventory/device";
import "../inventory.css";

export default async function InventoryPage() {
  if (isMobileInventoryRequest(await headers())) return <InventoryDesktopRequired />;
  return <InventoryDesktopAccess><RequireAuth><Suspense fallback={<p>Loading Inventory…</p>}><InventoryApp /></Suspense></RequireAuth></InventoryDesktopAccess>;
}
