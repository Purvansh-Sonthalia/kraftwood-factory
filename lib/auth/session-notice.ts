const AUTH_NOTICE_KEY = "kraftwood-factory-auth-notice";

export function setAuthNotice(message: string) {
  if (typeof sessionStorage === "undefined") return;
  try {
    sessionStorage.setItem(AUTH_NOTICE_KEY, message);
  } catch {
    /* ignore */
  }
}

export function consumeAuthNotice(): string | null {
  if (typeof sessionStorage === "undefined") return null;
  try {
    const raw = sessionStorage.getItem(AUTH_NOTICE_KEY);
    if (raw) sessionStorage.removeItem(AUTH_NOTICE_KEY);
    return raw;
  } catch {
    return null;
  }
}
