import { createServer, type IncomingMessage } from "node:http";
import { SITE } from "@/config/site";
import { FORWARDED_HEADERS, handle } from "./app";

const MAX_BODY_BYTES = 10_000;
const port = Number(process.env.PORT || 8080);

/** Reads the body, or returns null as soon as it is too large. */
async function readBody(incoming: IncomingMessage): Promise<Buffer | null> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of incoming as AsyncIterable<Buffer>) {
    size += chunk.length;
    if (size > MAX_BODY_BYTES) return null;
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

async function respond(incoming: IncomingMessage): Promise<Response> {
  const method = incoming.method ?? "GET";
  const body = method === "GET" || method === "HEAD" ? undefined : await readBody(incoming);
  if (body === null) return Response.json({ error: "That order is too large." }, { status: 413, headers: { Connection: "close" } });
  const headers = new Headers();
  for (const name of FORWARDED_HEADERS) {
    const value = incoming.headers[name];
    if (typeof value === "string") headers.set(name, value);
  }
  const path = incoming.url?.startsWith("/") ? incoming.url : "/";
  return handle(new Request(`http://backend.internal/${path.replace(/^\/+/, "")}`, { method, headers, body: body && new Uint8Array(body) }), Date.now());
}

const server = createServer(async (incoming, outgoing) => {
  let response: Response;
  try {
    response = await respond(incoming);
  } catch (error) {
    console.error("Request failed:", error instanceof Error ? error.message : "unknown error");
    response = Response.json({ error: "Something went wrong." }, { status: 500 });
  }
  outgoing.writeHead(response.status, { ...Object.fromEntries(response.headers), "X-Content-Type-Options": "nosniff", "X-Served-By": `${SITE.slug}-api` });
  outgoing.end(Buffer.from(await response.arrayBuffer()));
});

if (!process.env.AGENT_API_KEYS?.trim()) {
  console.warn("AGENT_API_KEYS is not set, so this is an open demo: anyone can make sample rentals, and requests without a key share them.");
}
server.requestTimeout = 15_000;
server.listen(port, () => console.log(`${SITE.name} sample API is listening on port ${port}`));
process.on("SIGTERM", () => server.close(() => process.exit(0)));
