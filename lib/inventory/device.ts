export const inventoryDesktopMessage = "Open Factory on a desktop computer with a keyboard and mouse to use Inventory.";

export function isMobileInventoryRequest(headers: Pick<Headers, "get">) {
  return headers.get("sec-ch-ua-mobile") === "?1" ||
    /android|iphone|ipad|ipod|windows phone|blackberry|mobile/i.test(
      (headers.get("user-agent") ?? "") + " " + (headers.get("sec-ch-ua-platform") ?? ""),
    );
}
