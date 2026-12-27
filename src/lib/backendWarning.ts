type Env = Partial<Record<"NODE_ENV" | "BACKEND_URL", string>>;

/** For the website only. The standalone backend is one long-running process, so its memory is shared by every request. */
export function backendWarning(env: Env): string | null {
  if (env.NODE_ENV !== "production" || env.BACKEND_URL?.trim()) return null;
  return "BACKEND_URL is not set, so this website answers the API itself. On serverless hosting, repeat protection and agent rentals can be lost between requests. Set BACKEND_URL to the address of the Railway backend, then redeploy.";
}
