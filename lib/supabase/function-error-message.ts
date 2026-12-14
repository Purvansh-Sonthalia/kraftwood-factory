export async function functionErrorMessage(error: { message: string; context?: unknown }) {
  const ctx = error.context;
  if (ctx && typeof ctx === "object" && "json" in ctx && typeof ctx.json === "function") {
    try {
      const body = (await ctx.json()) as { error?: string };
      if (body?.error) return body.error;
    } catch {
      /* use default message */
    }
  }
  return error.message;
}