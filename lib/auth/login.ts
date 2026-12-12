const AUTH_EMAIL_DOMAIN = "login.kraftwood.internal";

const USERNAME_RE = /^[a-z0-9][a-z0-9._-]{2,31}$/;

export function normalizeUsername(raw: string): string {
  return raw.trim().toLowerCase();
}

export function isValidUsername(username: string): boolean {
  return USERNAME_RE.test(username);
}

/** Maps login username to the Supabase Auth email stored at provision time. */
export function authEmailFromUsername(username: string): string {
  const normalized = normalizeUsername(username);
  if (!isValidUsername(normalized)) {
    throw new Error("Invalid username");
  }
  return `${normalized}@${AUTH_EMAIL_DOMAIN}`;
}

export function usernameFromAuthEmail(email: string | null | undefined): string | null {
  if (!email) return null;
  const at = email.lastIndexOf("@");
  if (at <= 0) return null;
  const domain = email.slice(at + 1).toLowerCase();
  if (domain !== AUTH_EMAIL_DOMAIN) return null;
  const local = email.slice(0, at).toLowerCase();
  return isValidUsername(local) ? local : null;
}
