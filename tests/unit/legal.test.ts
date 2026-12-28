import { spawn } from "node:child_process";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { UnauthorizedProviderError, UserRejectedRequestError } from "viem";
import { afterEach, describe, expect, it, vi } from "vitest";
import { explain, walletProblem } from "@/lib/wallet";

// The first page load compiles the page, which can pass the usual 5 seconds on a busy computer.
vi.setConfig({ testTimeout: 30_000 });

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

const PAGES = ["terms", "privacy"] as const;
const load = (page: (typeof PAGES)[number]) => (page === "terms" ? import("@/app/terms/page") : import("@/app/privacy/page"));
const COMPLETE = { operator: "Example Operator", address: "1 Example Street", email: "help@example.test", law: "example law", courts: "example courts", excluded: "example countries", liabilityCap: "an example amount", effective: "an example date" };

describe("Terms and Privacy", () => {
  it.each(PAGES)("keeps /%s off the public website while a fact is missing", async (page) => {
    const { LEGAL, isComplete } = await import("@/config/legal");
    if (isComplete(LEGAL)) return;
    for (const value of ["", "0", "true"]) {
      vi.resetModules();
      vi.stubEnv("NEXT_PUBLIC_LEGAL_DRAFT", value);
      const { default: Page } = await load(page);
      expect(() => renderToStaticMarkup(createElement(Page))).toThrow(expect.objectContaining({ digest: expect.stringContaining("404") }));
    }
  });

  it.each(PAGES)("shows /%s as a draft with its gaps marked", async (page) => {
    vi.doMock("@/config/legal", async (original) => ({ ...(await original<typeof import("@/config/legal")>()), LEGAL: Object.fromEntries(Object.keys(COMPLETE).map((key) => [key, null])), LEGAL_DRAFT: true, LEGAL_OPEN: true }));
    const { default: Page } = await load(page);
    const html = renderToStaticMarkup(createElement(Page));
    vi.doUnmock("@/config/legal");
    expect(html).toContain("Draft for legal review");
    expect(html).toContain("[legal name of the operator]");
  });

  it.each(PAGES)("shows /%s without a gap or a draft label once the facts are complete", async (page) => {
    vi.doMock("@/config/legal", async (original) => ({ ...(await original<typeof import("@/config/legal")>()), LEGAL: COMPLETE, LEGAL_DRAFT: false, LEGAL_OPEN: true }));
    const { default: Page } = await load(page);
    const html = renderToStaticMarkup(createElement(Page));
    vi.doUnmock("@/config/legal");
    expect(html).toContain("Example Operator");
    expect(html).not.toMatch(/<mark|Draft for legal review/);
  });

  it("needs every fact, and an empty one does not count", async () => {
    const { isComplete } = await import("@/config/legal");
    expect(isComplete(COMPLETE)).toBe(true);
    for (const key of Object.keys(COMPLETE)) for (const value of [null, " "]) expect(isComplete({ ...COMPLETE, [key]: value })).toBe(false);
  });
});

describe("wallet errors", () => {
  const nested = (code: number, message = "x") => Object.assign(new Error("outer"), { cause: Object.assign(new Error(message), { code }) });

  it("explains an account the wallet has not shared, which stopped the first deploy", () => {
    expect(explain(new UnauthorizedProviderError(new Error("The requested account and/or method has not been authorized by the user."))).message).toContain("has not allowed this site to use that account");
    expect(explain(nested(4100)).message).toContain("connect again");
  });
  it("explains a request that is already waiting, a lost connection and a missing network", () => {
    expect(explain(nested(-32002)).message).toContain("already has a request waiting");
    expect(explain(nested(4900)).message).toContain("lost its connection");
    expect(walletProblem(nested(4902))).toContain("does not have Robinhood Chain");
    expect(walletProblem(nested(4001))).toBeNull();
  });
  it("still says when the person declined", () => {
    expect(explain(new UserRejectedRequestError(new Error("no"))).message).toContain("You declined");
  });
  it("passes on an unknown reason, short and without web addresses", () => {
    const { message } = explain(nested(-32603, `Nonce too low at https://node.test/secret-key ${"z".repeat(400)}\nRequest body: {}`));
    expect(message).toContain("could not start this");
    expect(message).toContain("The reason given was: Nonce too low at");
    expect(message).not.toMatch(/secret-key|Request body/);
    expect(message.length).toBeLessThan(330);
  });
  it("says so when the network does not answer", () => {
    expect(explain(Object.assign(new Error("HTTP request failed."), { name: "HttpRequestError" })).message).toContain("did not answer");
  });
});

describe("the live check", () => {
  let server: Server | undefined;
  afterEach(() => server?.close());

  /** A stand-in for the website and backend. The network check is left to the real run. */
  const check = async (broken: string | null) => {
    server = createServer((request, response) => {
      response.statusCode = request.url === broken ? 500 : 200;
      response.end(request.url === "/health" ? '{"status":"ok","chainId":4663}' : '{"offers":[{}]}');
    });
    await new Promise<void>((resolve) => server!.listen(0, "127.0.0.1", resolve));
    const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    const child = spawn(process.execPath, ["scripts/check-live.mjs", url, url], { env: { ...process.env, CHECK_WAIT_MS: "1" } });
    let output = "";
    child.stdout.on("data", (chunk) => (output += chunk));
    const code = await new Promise<number | null>((resolve) => child.on("close", resolve));
    return { code, output };
  };

  it("names each part that is down and fails the run", async () => {
    const { code, output } = await check("/health");
    expect(code).toBe(1);
    expect(output).toContain("DOWN  Backend: answered 500");
    expect(output).toContain("OK    Website /trade");
    expect(output).toContain("OK    Live GPU prices");
  }, 70_000);
});
