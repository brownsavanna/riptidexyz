import { problem } from "./http";

const EXPOSED = "payment-required, payment-response, x-payment-required, x-payment-response, x-payment-quote-id, x-payment-expires-at, www-authenticate, retry-after, idempotent-replay";
const REQUESTED = "content-type, authorization, x-agent-key, idempotency-key, payment-signature, x-payment, x-latens-wallet, x-latens-rental-token";

const allowedOrigins = () => (process.env.ALLOWED_ORIGINS ?? "").split(",").map((item) => item.trim().replace(/\/+$/, "").toLowerCase()).filter(Boolean);

/** True when the page and the API share an address. The website passes requests on, so its own host may be the forwarded one. */
function isSameSite(origin: string, request: Request): boolean {
  const host = URL.canParse(origin) ? new URL(origin).host : null;
  return host !== null && [new URL(request.url).host, request.headers.get("host"), request.headers.get("x-forwarded-host")].includes(host);
}

/** Lets other websites call the API only when ALLOWED_ORIGINS names them. Agents and servers send no Origin header. */
export async function withCors(request: Request, respond: () => Promise<Response>): Promise<Response> {
  const origin = request.headers.get("origin");
  if (!origin) return request.method === "OPTIONS" ? new Response(null, { status: 204, headers: { Allow: "GET, POST, OPTIONS" } }) : respond();
  const listed = allowedOrigins().includes(origin.toLowerCase());
  if (!listed && !isSameSite(origin, request)) return problem("This website is not on the list of allowed origins.", 403, { Vary: "Origin" });
  const headers: Record<string, string> = { Vary: "Origin", "Access-Control-Allow-Origin": origin, "Access-Control-Expose-Headers": EXPOSED };
  if (request.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: { ...headers, "Access-Control-Allow-Methods": "GET, POST, OPTIONS", "Access-Control-Allow-Headers": REQUESTED, "Access-Control-Max-Age": "600" } });
  }
  const answer = await respond();
  for (const [name, value] of Object.entries(headers)) answer.headers.set(name, value);
  return answer;
}
