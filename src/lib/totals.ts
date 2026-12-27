import { ACTIVITY_TYPES, type Activity, type ActivityType } from "./types";

export type ActivityTotals = Record<ActivityType, { count: number; usdg: number }>;

const addUsdg = (a: number, b: number) => Math.round((a + b) * 1e6) / 1e6;

/** Adds one entry to the running totals. They keep counting after old entries drop off the activity list. */
export function addToTotals(totals: ActivityTotals, { type, usdg }: Pick<Activity, "type" | "usdg">): ActivityTotals {
  const { count, usdg: sum } = totals[type];
  return { ...totals, [type]: { count: count + 1, usdg: addUsdg(sum, usdg) } };
}

export function totalsOf(activity: readonly Pick<Activity, "type" | "usdg">[]): ActivityTotals {
  const empty = Object.fromEntries(ACTIVITY_TYPES.map((type) => [type, { count: 0, usdg: 0 }])) as ActivityTotals;
  return activity.reduce(addToTotals, empty);
}

export function isActivityTotals(value: unknown): value is ActivityTotals {
  const totals = value as Partial<ActivityTotals> | null | undefined;
  return ACTIVITY_TYPES.every((type) => Number.isFinite(totals?.[type]?.count) && Number.isFinite(totals?.[type]?.usdg));
}
