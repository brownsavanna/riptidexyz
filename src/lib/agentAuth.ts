import { createHash } from "node:crypto";

/** Requests without a key share this caller, and only while AGENT_API_KEYS is not set. */
export const DEMO_CALLER = "demo";
/** The headers that say who is calling. The standalone backend must pass them on. */
export const KEY_HEADERS = ["authorization", "x-agent-key"] as const;
const MAX_KEY_LENGTH = 200;

/** Keys are kept only as hashes, so a key can never end up in a rental, a log or an error. */
const callerFor = (key: string) => createHash("sha256").update(key).digest("hex");

function presentedKey(headers: Headers): string | null {
  const bearer = /^Bearer\s+(\S+)\s*$/i.exec(headers.get("authorization") ?? "")?.[1];
  return bearer ?? (headers.get("x-agent-key")?.trim() || null);
}

/**
 * Says who is calling, or null when the request must be refused.
 * With AGENT_API_KEYS (separated by commas), only those keys work. Without it this is an open demo: any key gets its
 * own private set of rentals, and requests without a key share one.
 */
export function identifyCaller(headers: Headers, allowedKeys = process.env.AGENT_API_KEYS): string | null {
  const key = presentedKey(headers);
  if (key !== null && key.length > MAX_KEY_LENGTH) return null;
  if (!allowedKeys?.trim()) return key === null ? DEMO_CALLER : callerFor(key);
  if (key === null) return null;
  const caller = callerFor(key);
  const allowed = allowedKeys.split(",").map((item) => item.trim()).filter(Boolean);
  return allowed.some((item) => callerFor(item) === caller) ? caller : null;
}
