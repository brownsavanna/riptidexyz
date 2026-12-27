import { createHash } from "node:crypto";

/** The headers that say who is calling. The standalone backend must pass them on. */
export const KEY_HEADERS = ["authorization", "x-agent-key"] as const;
const MAX_KEY_LENGTH = 200;
/** A key a caller makes up has to be long enough that nobody else would pick it. */
const MIN_OPEN_KEY_LENGTH = 16;

/** Keys are kept only as hashes, so a key can never end up in a rental, a log or an error. */
const callerFor = (key: string) => createHash("sha256").update(key).digest("hex");

function presentedKey(headers: Headers): string | null {
  const bearer = /^Bearer\s+(\S+)\s*$/i.exec(headers.get("authorization") ?? "")?.[1];
  return bearer ?? (headers.get("x-agent-key")?.trim() || null);
}

/**
 * Says who is calling, or null when the request must be refused.
 * With AGENT_API_KEYS (separated by commas), only those keys work. Without it, any key of 16 characters or more works
 * and gets its own private set of rentals. A key is always needed, because a rental's answer lets people into the GPU.
 */
export function identifyCaller(headers: Headers, allowedKeys = process.env.AGENT_API_KEYS): string | null {
  const key = presentedKey(headers);
  if (key === null || key.length > MAX_KEY_LENGTH) return null;
  const caller = callerFor(key);
  if (!allowedKeys?.trim()) return key.length >= MIN_OPEN_KEY_LENGTH ? caller : null;
  const allowed = allowedKeys.split(",").map((item) => item.trim()).filter(Boolean);
  return allowed.some((item) => callerFor(item) === caller) ? caller : null;
}
