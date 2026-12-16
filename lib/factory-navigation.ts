const paths = {
  Dashboard: "/",
  Worksites: "/worksites",
  "Work Items": "/work-items",
  Activity: "/activity",
  "Recycle Bin": "/recycle-bin",
  "Statuses/Priorities": "/statuses-priorities",
  "Factory Access": "/factory-access",
  Settings: "/settings",
} as const;
export const factoryPages = Object.keys(paths) as Array<keyof typeof paths>;
export type View = { page: string; site?: string; id?: string };
export function adminPage(page: string) {
  return ["Activity","Recycle Bin","Statuses/Priorities","Factory Access"].includes(page);
}
const uuid = /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i;
export function factoryView(path: string): View {
  const parts = path.split("/").filter(Boolean);
  if (parts.length === 2 && uuid.test(parts[1])) {
    if (parts[0] === "worksites") return { page: "Work Items", site: parts[1] };
    if (parts[0] === "work-items") return { page: "Item", id: parts[1] };
  }
  return { page: factoryPages.find((page) => paths[page] === path) ?? "Not found" };
}
export function factoryHref(view: View, org: string, filters?: Record<string,string>) {
  const path = view.id ? "/work-items/" + view.id : view.site ? "/worksites/" + view.site
    : paths[view.page as keyof typeof paths] ?? "/";
  return path + "?" + new URLSearchParams({ org, ...filters });
}
