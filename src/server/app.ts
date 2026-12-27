import { KEY_HEADERS } from "@/lib/agentAuth";
import { changeRental, createRental, getRental, listOffers } from "@/lib/agentApi";

/** The request headers the API reads. Everything else is dropped. */
export const FORWARDED_HEADERS = ["content-type", "idempotency-key", ...KEY_HEADERS] as const;

const reply = (body: object, status: number, headers: Record<string, string> = {}) => Response.json(body, { status, headers: { "Cache-Control": "no-store", ...headers } });
const wrongMethod = (allowed: string) => reply({ error: `Use ${allowed} for this address.` }, 405, { Allow: allowed });

/** The backend's addresses. They match the ones the website serves under /api/v1. */
export async function handle(request: Request, now: number): Promise<Response> {
  const url = new URL(request.url);
  const parts = url.pathname.split("/").filter(Boolean);
  if (parts.length === 1 && parts[0] === "health") return reply({ status: "ok", sampleData: true }, 200);
  if (parts[0] === "api" && parts[1] === "v1") {
    const [, , resource, id, action, extra] = parts;
    if (resource === "offers" && !id) return request.method === "GET" ? listOffers(url, now) : wrongMethod("GET");
    if (resource === "rentals" && !id) return request.method === "POST" ? createRental(request, now) : wrongMethod("POST");
    if (resource === "rentals" && id && !action) return request.method === "GET" ? getRental(id, now, request.headers) : wrongMethod("GET");
    if (resource === "rentals" && id && action && !extra) return request.method === "POST" ? changeRental(id, action, now, request.headers) : wrongMethod("POST");
  }
  return reply({ error: "Not found." }, 404);
}
