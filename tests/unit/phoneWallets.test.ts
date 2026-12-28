import { existsSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { PHONE_WALLETS, appLink, readProjectId } from "@/config/phoneWallets";
import { walletProblem } from "@/lib/wallet";

describe("phone wallets", () => {
  it("stays off without a Project ID and refuses one that is not real", () => {
    expect([readProjectId(undefined), readProjectId("  ")]).toEqual([null, null]);
    expect(readProjectId(` ${"a1".repeat(16)} `)).toBe("a1".repeat(16));
    expect(() => readProjectId("riptyde")).toThrow("NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID");
  });

  it("opens each app on its connect screen with the whole code", () => {
    const code = "wc:abc@2?relay-protocol=irn&symKey=123";
    expect(appLink("metamask://", code)).toBe(`metamask://wc?uri=${encodeURIComponent(code)}`);
    expect(appLink("okxwallet://main", code)).toBe(`okxwallet://main/wc?uri=${encodeURIComponent(code)}`);
    for (const { app } of PHONE_WALLETS) expect(new URL(appLink(app, code)).searchParams.get("uri")).toBe(code);
  });

  it("keeps every wallet's icon in this project", () => {
    for (const { icon } of PHONE_WALLETS) expect(existsSync(`public${icon}`), icon).toBe(true);
    expect(existsSync("public/icon.png")).toBe(true);
  });

  it("explains a phone that did not answer in time", () => {
    for (const message of ["Proposal expired", "Request expired. Please try again."]) expect(walletProblem(new Error(message))).toContain("did not answer in time");
    expect(walletProblem(new Error("The quote has expired"))).toBeNull();
  });
});
