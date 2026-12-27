export const SSH_KEY = "ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIPoGSMzLAMZHqOZrFi+1mmYnPRz6vPhBhg154wu+NVCd";
export const WALLET = "0x1111111111111111111111111111111111111111";
export const USDG = "0x5fc5360D0400a0Fd4f2af552ADD042D716F1d168";
export const TEXEL = "0x0F9Ca8534Fe3E2282d3E483861319381219445f0";
export const LATENS = "0x4a1E1fa45ad73CFD51850cEE668C80FdD68E6a81";

/** Copies of real answers, trimmed. Used only by tests. */
export const TEXEL_GPUS = {
  open: ["h100-pcie", "h200-sxm", "b200", "b300", "l40", "l40s"],
  data: [
    { id: "h100-pcie", name: "H100 PCIe", vramGb: 80, rateCreditsPerHour: 2.89 },
    { id: "h200-sxm", name: "H200 SXM", vramGb: 141, rateCreditsPerHour: 5.29 },
    { id: "b200", name: "B200", vramGb: 180, rateCreditsPerHour: 7.99 },
    { id: "b300", name: "B300", vramGb: 288, rateCreditsPerHour: 8.99 },
    { id: "a100-pcie", name: "A100 PCIe", vramGb: 80, rateCreditsPerHour: 1.79 },
    { id: "l40", name: "L40", vramGb: 48, rateCreditsPerHour: 0.99 },
    { id: "l40s", name: "L40S", vramGb: 48, rateCreditsPerHour: 1.09 },
  ],
};
const offer = (id: string, gpu_model: string, price: number, more: object = {}) => ({ id, provider: "vast", gpu_model, gpu_count: 1, vram_per_gpu_gb: 80, price_per_gpu_usd: price, hourly_price_usd: price, region: "Texas, US", availability_status: "available", is_stale: false, vastCryptoRentable: true, directCryptoRentable: true, ...more });
export const LATENS_OFFERS = [
  offer("vast:1", "A100 SXM", 0.54),
  offer("vast:2", "L40S", 0.73, { is_stale: true }),
  offer("runpod:1", "H100 PCIe", 1.99, { vastCryptoRentable: false, directCryptoRentable: false }),
  offer("lambda:1", "GH200", 2.29),
  offer("vast:3", "H200", 14, { gpu_count: 4 }),
  offer("vast:4", "RTX A1000", 0.1),
];

export const texelChallenge = (amount = "2023000", change: object = {}) => ({
  x402Version: 2,
  resource: { url: "https://texel.run/api/v1/instances" },
  accepts: [{ scheme: "exact", network: "eip155:4663", amount, asset: USDG, payTo: TEXEL, maxTimeoutSeconds: 120, extra: { name: "Global Dollar", version: "1" }, ...change }],
});
export const latensChallenge = (change: object = {}) => ({
  object: "x402_payment_required",
  quote: { id: "q-1" },
  accepts: [
    { scheme: "evm-transfer", chainId: 4663, recipient: WALLET, maxAmountRequired: "590000" },
    { scheme: "latens-escrow-lock", chainId: 4663, escrowContract: LATENS, leaseId: `0x${"ab".repeat(32)}`, supplier: "0x304ba12941910e932ed92d650a66391f527d2d29", durationSeconds: 3600, feeBps: 100, tokenAddress: USDG.toLowerCase(), maxAmountRequired: "590000", quoteId: "q-1", expiresAt: "2099-01-01T00:00:00Z", ...change },
  ],
});
export const base64 = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64");
