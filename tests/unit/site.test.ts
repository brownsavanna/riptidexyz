import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { SITE, SITE_URL } from "@/config/site";

const read = (path: string) => readFileSync(path, "utf8");

describe("product name", () => {
  it("has one spelling in three forms", () => {
    expect(SITE.name.toUpperCase()).toBe(SITE.wordmark);
    expect(SITE.name.toLowerCase()).toBe(SITE.slug);
    expect(new URL(SITE_URL).hostname).toBe(SITE.domain);
  });

  it("matches the files that cannot read the config", () => {
    expect(JSON.parse(read("package.json")).name).toBe(SITE.slug);
    expect(JSON.parse(read("package-lock.json")).name).toBe(SITE.slug);
    expect(read("README.md")).toMatch(new RegExp(`^# ${SITE.wordmark}\\r?\\n`));
    for (const file of ["public/logo.svg", "public/logo-icon.svg", "src/app/icon.svg"]) expect(read(file)).toContain(`aria-label="${SITE.wordmark}"`);
    expect(read("contracts/src/RiptydeVault.sol")).toContain(`"${SITE.name} H100 Credit"`);
  });

  it("leaves no old spelling in any project file, in text or in compiled code", () => {
    const old = ["rip", "tide"].join("");
    const files = execFileSync("git", ["ls-files", "--cached", "--others", "--exclude-standard"], { encoding: "utf8" }).split("\n").filter(Boolean);
    const hex = [old, old.toUpperCase(), "R" + old.slice(1)].map((word) => Buffer.from(word).toString("hex"));
    const found = files.filter((file) => {
      const text = read(file).toLowerCase();
      return file.toLowerCase().includes(old) || text.includes(old) || (file.endsWith("bytecode.ts") && hex.some((code) => text.includes(code)));
    });
    expect(found).toEqual([]);
  });
});
