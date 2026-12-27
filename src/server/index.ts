import { createServer, type IncomingMessage } from "node:http";
import { SITE } from "@/config/site";
import { handle, isReadHeader } from "./app";
import { MAX_BODY_BYTES, problem } from "./http";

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
  if (body === null) return problem("That request is too large.", 413, { Connection: "close" });
  const headers = new Headers();
  for (const [name, value] of Object.entries(incoming.headers)) if (typeof value === "string" && isReadHeader(name)) headers.set(name, value);
  const target = incoming.url?.startsWith("/") ? incoming.url : "/";
  return handle(new Request(`http://backend.internal/${target.replace(/^\/+/, "")}`, { method, headers, body: body && new Uint8Array(body) }), Date.now(), target);
}

const server = createServer(async (incoming, outgoing) => {
  let response: Response;
  try {
    response = await respond(incoming);
  } catch (error) {
    console.error("Request failed:", error instanceof Error ? error.message : "unknown error");
    response = problem("Something went wrong.", 500);
  }
  outgoing.writeHead(response.status, { ...Object.fromEntries(response.headers), "X-Content-Type-Options": "nosniff", "X-Served-By": `${SITE.slug}-api` });
  outgoing.end(Buffer.from(await response.arrayBuffer()));
});

if (!process.env.AGENT_API_KEYS?.trim()) console.warn("AGENT_API_KEYS is not set, so any agent key of 16 characters or more is accepted.");
if (!process.env.ALLOWED_ORIGINS?.trim()) console.warn("ALLOWED_ORIGINS is not set. Set it to your website's address so its pages can start rentals.");
server.requestTimeout = 15_000;
server.listen(port, () => console.log(`${SITE.name} API is listening on port ${port}`));
process.on("SIGTERM", () => server.close(() => process.exit(0)));
