import { describe, expect, it } from "vitest";
import { createReadGuard } from "@/lib/readGuard";

describe("Vault reads", () => {
  it("drops a read for an account that is no longer shown", () => {
    const guard = createReadGuard();
    guard.activate("ana");
    const ana = guard.begin("ana");
    guard.activate("ben");
    const ben = guard.begin("ben");
    expect(ben()).toBe(true);
    expect(ana()).toBe(false);
  });
  it("drops an old account's read even when it finishes first, or starts after the switch", () => {
    const guard = createReadGuard();
    guard.activate("ana");
    const before = guard.begin("ana");
    guard.activate("ben");
    const after = guard.begin("ana");
    expect([before(), after(), guard.begin("ben")()]).toEqual([false, false, true]);
  });
  it("never lets an earlier read replace a later one, including after switching back", () => {
    const guard = createReadGuard();
    guard.activate("ana");
    const slow = guard.begin("ana");
    guard.activate("ben");
    guard.activate("ana");
    const quick = guard.begin("ana");
    expect([quick(), slow()]).toEqual([true, false]);
  });
  it("still shows slow reads when newer ones have only started", () => {
    const guard = createReadGuard();
    guard.activate("ana");
    const first = guard.begin("ana");
    const second = guard.begin("ana");
    expect([first(), second()]).toEqual([true, true]);
  });
});
