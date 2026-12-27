const number = (value: number, minimum: number, maximum: number) =>
  value.toLocaleString("en-US", { minimumFractionDigits: minimum, maximumFractionDigits: maximum });

/** USDG and credits both have six decimals. */
export const fromUnits = (value: bigint | string) => Number(value) / 1e6;

export const usd = (value: number, digits = 2) => `$${number(value, digits, digits)}`;
export const usdg = (value: number) => `${number(value, 2, value !== 0 && Math.abs(value) < 1 ? 6 : 2)} USDG`;
export const credits = (value: number) => number(value, 0, 4);
export const percent = (value: number, digits = 2) => `${number(value, 0, digits)}%`;

export function minutesLabel(minutes: number): string {
  if (minutes % 60 !== 0 || minutes < 60) return `${minutes} minutes`;
  return minutes === 60 ? "1 hour" : `${minutes / 60} hours`;
}

export function duration(ms: number): string {
  const minutes = Math.max(0, Math.ceil(ms / 60_000));
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest ? `${hours} h ${rest} min` : `${hours} h`;
}

export function timeAgo(at: number, now: number): string {
  const minutes = Math.floor((now - at) / 60_000);
  if (minutes < 1) return "Just now";
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  return hours < 24 ? `${hours} h ago` : `${Math.floor(hours / 24)} d ago`;
}

/** Reads a typed amount. Returns null for anything that is not a plain positive number with up to six decimals. */
export function parseAmount(text: string): number | null {
  const value = text.trim();
  return /^(\d{1,12}\.?\d{0,6}|\.\d{1,6})$/.test(value) ? Number(value) : null;
}
