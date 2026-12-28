import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { SITE, SITE_URL } from "@/config/site";

// These read every project file, which is slow on a busy computer.
vi.setConfig({ testTimeout: 60_000 });

const read = (path: string) => readFileSync(path, "utf8");

describe("product name", () => {
  it("has one spelling in three forms", () => {
    expect(SITE.name.toUpperCase()).toBe(SITE.wordmark);
    expect(SITE.name.toLowerCase()).toBe(SITE.slug);
    expect(new URL(SITE_URL).hostname).toBe(`www.${SITE.domain}`);
    expect(read(".github/workflows/check-live.yml")).toContain(`'${SITE_URL}'`);
  });

  it("matches the files that cannot read the config", () => {
    expect(JSON.parse(read("package.json")).name).toBe(SITE.slug);
    expect(JSON.parse(read("package-lock.json")).name).toBe(SITE.slug);
    expect(read("README.md")).toMatch(new RegExp(`^# ${SITE.wordmark}\\r?\\n`));
    for (const file of ["public/logo.svg", "public/logo-icon.svg", "src/app/icon.svg"]) expect(read(file)).toContain(`aria-label="${SITE.wordmark}"`);
    expect(read("contracts/src/RiptydeVault.sol")).toContain(`"${SITE.name} H100 Credit"`);
  });

  it("uses one logo everywhere, and none of the first design's colours or logo shapes", () => {
    const waves = [...read("src/components/Logo.tsx").matchAll(/(?:top|bottom): "(M[^"]+)"/g)].map(([, path]) => path!);
    expect(waves).toHaveLength(2);
    for (const file of ["public/logo.svg", "public/logo-icon.svg", "src/app/icon.svg"]) for (const wave of waves) expect(read(file)).toContain(wave);
    const old = ["053B44", "032A31", "E9F5F1", "FF5A3C", "0B7A84", "6FD0C8", "M4 50V43C15"].map((value) => value.toLowerCase());
    const files = execFileSync("git", ["ls-files", "--cached", "--others", "--exclude-standard", "src", "public"], { encoding: "utf8" }).split("\n").filter((file) => file && !file.startsWith("src/contracts/"));
    expect(files.filter((file) => old.some((value) => read(file).toLowerCase().includes(value)))).toEqual([]);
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
