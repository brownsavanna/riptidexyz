import { PROVIDERS, type ProviderId } from "@/config/network";
import { MAX_ANSWER_BYTES, problem, readCapped, readJsonBody } from "./http";

/** The header a browser or agent uses to pass its LATENS rental token. Its own Authorization header is never forwarded. */
export const LATENS_TOKEN_HEADER = "x-latens-rental-token";

const UPSTREAMS: Record<ProviderId, { base: string; forwards: (header: string) => boolean }> = {
  texel: {
    base: "https://texel.run/api/v1",
    forwards: (header) => ["content-type", "x-payment", "payment-signature"].includes(header) || header.startsWith("x-texel-"),
  },
  latens: {
    base: "https://latens.trade/api/v1/agent",
    forwards: (header) => ["content-type", "x-latens-wallet", "x-payment"].includes(header),
  },
};

const RETURNED = ["payment-required", "payment-response", "x-payment-required", "x-payment-response", "x-payment-quote-id", "x-payment-expires-at", "www-authenticate", "retry-after"];
export const isForwarded = (header: string) => header === LATENS_TOKEN_HEADER || UPSTREAMS.texel.forwards(header) || UPSTREAMS.latens.forwards(header);

const GET_TIMEOUT_MS = 20_000;
/** Starting a GPU can take a while. Giving up early would leave a payment without an answer. */
const POST_TIMEOUT_MS = 100_000;

/** Plain segments only. Percent signs are refused, so an encoded dot or slash cannot be decoded into one further along. */
export const isSafePath = (path: string) => /^[A-Za-z0-9._~-]+(\/[A-Za-z0-9._~-]+)*$/.test(path) && !path.split("/").some((part) => part === "." || part === "..");

/** Checks the address exactly as it was sent, because reading it as a URL quietly removes `..`. */
export function hasTraversal(target: string): boolean {
  const path = target.split("?")[0] ?? "";
  return /\\|%5c|%2f|%00|%25/i.test(path) || /(^|\/)(\.|%2e){1,2}(\/|$)/i.test(path);
}

/** Sends one request to a fixed address. Returns JSON answers with only the listed headers. */
export async function callUpstream(provider: ProviderId, path: string, init: { method: "GET" | "POST"; headers: Headers; body?: string }): Promise<Response> {
  const { name } = PROVIDERS[provider];
  const headers = new Headers({ accept: "application/json" });
  init.headers.forEach((value, header) => {
    if (UPSTREAMS[provider].forwards(header)) headers.set(header, value);
  });
  const token = init.headers.get(LATENS_TOKEN_HEADER);
  if (token && provider === "latens" && path.startsWith("rentals/")) headers.set("authorization", `Bearer ${token}`);

  let answer: Response;
  let text: string | null;
  try {
    answer = await fetch(`${UPSTREAMS[provider].base}/${path}`, {
      method: init.method,
      headers,
      body: init.body,
      redirect: "manual",
      cache: "no-store",
      signal: AbortSignal.timeout(init.method === "GET" ? GET_TIMEOUT_MS : POST_TIMEOUT_MS),
    });
    text = await readCapped(answer.body, MAX_ANSWER_BYTES);
  } catch (error) {
    const slow = error instanceof Error && error.name === "TimeoutError";
    return problem(slow ? `${name} did not answer in time.` : `${name} could not be reached.`, slow ? 504 : 502);
  }
  // Anything but JSON would be shown as if this site had written it, so it is not passed on.
  if (text === null || (text !== "" && !/^application\/([a-z.+-]+\+)?json\b/i.test(answer.headers.get("content-type") ?? "")) || (answer.status >= 300 && answer.status < 400)) {
    return problem(`${name} sent an answer that could not be read.`, 502);
  }
  const returned = new Headers({ "Content-Type": "application/json", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" });
  for (const header of RETURNED) {
    const value = answer.headers.get(header);
    if (value !== null) returned.set(header, value);
  }
  const empty = answer.status === 204 || answer.status === 205;
  return new Response(empty ? null : text, { status: answer.status, headers: returned });
}

/** /api/texel/* and /api/latens/*. The upstream address is fixed, so this cannot be used to reach any other site. */
export async function proxy(request: Request, provider: ProviderId, path: string, search: string): Promise<Response> {
  if (request.method !== "GET" && request.method !== "POST") return problem("Use GET or POST for this address.", 405, { Allow: "GET, POST" });
  if (!isSafePath(path)) return problem("That address is not allowed.", 400);
  let body: string | undefined;
  if (request.method === "POST") {
    const read = await readJsonBody(request);
    if (read instanceof Response) return read;
    body = read;
  }
  return callUpstream(provider, path + search, { method: request.method, headers: request.headers, body });
}
