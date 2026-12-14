/** Uppercase alphanumeric code from name, max ~12 chars. */
export function suggestWorksiteCode(name: string): string {
  const letters = name
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .trim()
    .split(/\s+/)
    .filter(Boolean);

  let code: string;
  if (letters.length === 0) {
    code = "SITE";
  } else if (letters.length === 1) {
    code = letters[0]!.slice(0, 12).toUpperCase().replace(/[^A-Z0-9]/gi, "");
  } else {
    const words = letters.map((w) => w.replace(/[^A-Za-z0-9]/g, ""));
    if (words.length <= 3) {
      code = words.map((w) => w.slice(0, 4).toUpperCase()).join("-").slice(0, 12);
    } else {
      code = words
        .map((w) => w.charAt(0).toUpperCase())
        .join("")
        .slice(0, 12);
    }
  }

  if (!code) code = "SITE";
  return code.slice(0, 40);
}

export function allocateUniqueCode(
  base: string,
  reserved: Set<string>,
): string {
  const upper = (s: string) => s.toUpperCase();
  let code = base.slice(0, 40);
  if (!reserved.has(upper(code))) {
    reserved.add(upper(code));
    return code;
  }
  for (let n = 2; n < 1000; n++) {
    const suffix = String(n);
    const trimmed = base.slice(0, Math.max(1, 40 - suffix.length - 1));
    code = `${trimmed}${n}`;
    if (!reserved.has(upper(code))) {
      reserved.add(upper(code));
      return code;
    }
  }
  const fallback = `S${Date.now().toString(36).slice(-6)}`.toUpperCase();
  reserved.add(fallback);
  return fallback.slice(0, 40);
}
