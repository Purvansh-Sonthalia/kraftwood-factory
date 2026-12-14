import { isValidUsername, normalizeUsername } from "@/lib/auth/login";

const USERNAME_MAX = 32;

/** Strip trailing parenthetical for username generation only. */
export function nameForUsername(fullName: string): string {
  return fullName.replace(/\s*\([^)]*\)\s*$/u, "").trim();
}

function asciiToken(word: string): string {
  return word
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9]/g, "")
    .toLowerCase();
}

function initial(word: string): string {
  const a = asciiToken(word);
  return a.charAt(0) || "";
}

function candidateVariants(fullName: string): string[] {
  const base = nameForUsername(fullName);
  const words = base.split(/\s+/).filter(Boolean);
  if (words.length === 0) return ["supervisor"];

  const first = asciiToken(words[0]!);
  const last = words.length > 1 ? asciiToken(words[words.length - 1]!) : "";
  const lastInit = initial(words[words.length - 1]!);

  const out: string[] = [];

  if (first && lastInit) out.push(`${first}.${lastInit}`);
  if (words.length >= 3) {
    const midInit = initial(words[1]!);
    if (first && midInit && lastInit) out.push(`${first}.${midInit}.${lastInit}`);
  }
  if (words.length >= 2) {
    const li = initial(words[words.length - 1]!);
    const si = words.length >= 2 ? initial(words[words.length - 2]!) : "";
    if (first && li && si) out.push(`${first}.${si}${li}`);
  }
  if (first && last) out.push(`${first}.${last.slice(0, 1)}`);

  if (first) out.push(first);

  const seen = new Set<string>();
  const unique: string[] = [];
  for (const c of out) {
    const clipped = sanitizeUsername(c);
    if (!seen.has(clipped)) {
      seen.add(clipped);
      unique.push(clipped);
    }
  }
  return unique;
}

export function sanitizeUsername(raw: string): string {
  let s = raw
    .toLowerCase()
    .replace(/[^a-z0-9._-]/g, "")
    .replace(/^[^a-z0-9]+/, "");
  if (!s) s = "user";
  if (!/^[a-z0-9]/.test(s)) s = `u${s}`;
  if (s.length > USERNAME_MAX) s = s.slice(0, USERNAME_MAX);
  if (s.length < 3) s = s.padEnd(3, "0");
  return s;
}

function withNumericSuffix(base: string, n: number): string {
  const suffix = n <= 1 ? "" : String(n);
  const maxBase = USERNAME_MAX - suffix.length;
  const clipped = base.slice(0, Math.max(3, maxBase));
  return sanitizeUsername(`${clipped}${suffix}`);
}

export function generateUsername(
  fullName: string,
  reserved: ReadonlySet<string>,
): string {
  const variants = candidateVariants(fullName);
  for (const v of variants) {
    const u = normalizeUsername(sanitizeUsername(v));
    if (isValidUsername(u) && !reserved.has(u)) {
      return u;
    }
  }

  const fallback = sanitizeUsername(asciiToken(wordsFromName(fullName)[0] ?? "supervisor"));
  for (let n = 2; n < 10000; n++) {
    const u = normalizeUsername(withNumericSuffix(fallback, n));
    if (isValidUsername(u) && !reserved.has(u)) return u;
  }
  return normalizeUsername(withNumericSuffix(fallback, Date.now() % 10000));
}

function wordsFromName(fullName: string): string[] {
  return nameForUsername(fullName).split(/\s+/).filter(Boolean);
}

/** Re-assign usernames for an ordered list, avoiding batch collisions. */
export function assignUsernamesForRows(
  fullNames: string[],
  existingUsernames: ReadonlySet<string>,
): string[] {
  const batch = new Set(existingUsernames);
  const result: string[] = [];
  for (const name of fullNames) {
    const u = generateUsername(name, batch);
    batch.add(u);
    result.push(u);
  }
  return result;
}
