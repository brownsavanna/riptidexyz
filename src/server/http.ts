export const MAX_BODY_BYTES = 32 * 1024;
export const MAX_ANSWER_BYTES = 2 * 1024 * 1024;

export const reply = (body: object, status = 200, headers: Record<string, string> = {}) => Response.json(body, { status, headers: { "Cache-Control": "no-store", ...headers } });
export const problem = (message: string, status: number, headers: Record<string, string> = {}) => reply({ error: message }, status, headers);

/** Reads a stream, or returns null as soon as it passes the limit. */
export async function readCapped(stream: ReadableStream<Uint8Array> | null, limit: number): Promise<string | null> {
  if (!stream) return "";
  const reader = stream.getReader();
  const decoder = new TextDecoder();
  let size = 0;
  let text = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return text + decoder.decode();
    size += value.byteLength;
    if (size > limit) {
      await reader.cancel();
      return null;
    }
    text += decoder.decode(value, { stream: true });
  }
}

/** Reads a JSON request body as text, or says what is wrong with it. */
export async function readJsonBody(request: Request): Promise<string | Response> {
  if (!/^application\/json\s*(;|$)/i.test(request.headers.get("content-type") ?? "")) return problem("Send the body as application/json.", 415);
  if (Number(request.headers.get("content-length") ?? 0) > MAX_BODY_BYTES) return problem("That request is too large.", 413);
  return (await readCapped(request.body, MAX_BODY_BYTES)) ?? problem("That request is too large.", 413);
}
