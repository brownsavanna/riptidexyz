export const CREDIT_SYMBOLS = ["SURGE", "CREST", "SWELL", "EDDY", "DRIFT"] as const;
export type CreditSymbol = (typeof CREDIT_SYMBOLS)[number];

/** The GPU each credit is for. */
export const CREDITS: Record<CreditSymbol, { gpu: string; goodFor: string }> = {
  SURGE: { gpu: "H100", goodFor: "Training and serving large models" },
  CREST: { gpu: "H200", goodFor: "Large models that need more memory" },
  SWELL: { gpu: "B200", goodFor: "The heaviest training jobs" },
  EDDY: { gpu: "A100", goodFor: "Fine-tuning and research" },
  DRIFT: { gpu: "L40S", goodFor: "Image work and smaller models" },
};

export const isCredit = (value: unknown): value is CreditSymbol => CREDIT_SYMBOLS.includes(value as CreditSymbol);

/** Matches the chip itself, so GH200 is not an H200, a B300 is not a B200 and an L40 is not an L40S. */
export function creditForGpu(model: string): CreditSymbol | null {
  return CREDIT_SYMBOLS.find((symbol) => new RegExp(`(?<![a-z0-9])${CREDITS[symbol].gpu}(?!\\d)`, "i").test(model)) ?? null;
}
