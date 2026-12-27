import { robinhoodChain, type ProviderId } from "@/config/network";
import { KEY_HEADERS } from "@/lib/agentAuth";
import { withCors } from "./cors";
import { problem, reply } from "./http";
import { listOffers } from "./offers";
import { endRental, getRental, rentGpu } from "./rent";
import { hasTraversal, isForwarded, proxy } from "./upstream";

/** The request headers the API reads. The standalone backend drops everything else, cookies included. */
export const isReadHeader = (name: string) => ["idempotency-key", "origin", "host", "x-forwarded-host", "content-length", ...KEY_HEADERS].includes(name) || isForwarded(name);

const wrongMethod = (allowed: string) => problem(`Use ${allowed} for this address.`, 405, { Allow: allowed });
const isProvider = (value: string | undefined): value is ProviderId => value === "texel" || value === "latens";

/** Every API address, for both the website and the standalone backend. `target` is the address exactly as it was sent. */
export function handle(request: Request, now: number, target = new URL(request.url).pathname): Promise<Response> {
  if (hasTraversal(target)) return Promise.resolve(problem("That address is not allowed.", 400));
  return withCors(request, () => route(request, now));
}

async function route(request: Request, now: number): Promise<Response> {
  const url = new URL(request.url);
  const { method, headers } = request;
  const parts = url.pathname.split("/").filter(Boolean);
  if (parts.length === 1 && parts[0] === "health") return reply({ status: "ok", chainId: robinhoodChain.id });
  if (parts[0] !== "api") return problem("Not found.", 404);
  if (isProvider(parts[1])) return proxy(request, parts[1], url.pathname.slice(`/api/${parts[1]}/`.length), url.search);
  if (parts[1] === "v1" && parts[2] === "gpu") {
    const [, , , resource, id, action, extra] = parts;
    if (resource === "offers" && !id) return method === "GET" ? listOffers(url, now) : wrongMethod("GET");
    if (resource === "rent" && !id) return method === "POST" ? rentGpu(request, now) : wrongMethod("POST");
    if (resource === "rentals" && id && !action) return method === "GET" ? getRental(id, headers) : wrongMethod("GET");
    if (resource === "rentals" && id && action === "end" && !extra) return method === "POST" ? endRental(id, headers) : wrongMethod("POST");
  }
  return problem("Not found.", 404);
}
