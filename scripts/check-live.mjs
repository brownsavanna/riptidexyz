/**
 * Checks that the public website, the backend and the network answer as they should. It only reads. Exits with 1 when
 * something is wrong, which makes GitHub email the owner.
 *
 *   node scripts/check-live.mjs https://your-website https://your-backend
 */
const CHAIN_ID = 4663;
const RPC_URL = "https://rpc.mainnet.chain.robinhood.com";
const PAGES = ["/", "/trade", "/gpu", "/liquidity", "/activity", "/portfolio", "/docs"];
const TRIES = 3;
const WAIT_MS = Number(process.env.CHECK_WAIT_MS ?? 20_000);

const repo = process.env.GITHUB_REPOSITORY?.split("/")[1];
const site = (process.argv[2] || process.env.SITE_URL || (repo && `https://${repo}.vercel.app`) || "").replace(/\/+$/, "");
const api = (process.argv[3] || process.env.API_URL || (repo && `https://${repo}-production.up.railway.app`) || "").replace(/\/+$/, "");
if (!site || !api) {
  console.error("Give the website's address and the backend's address.");
  process.exit(1);
}

const get = async (url, init) => {
  const answer = await fetch(url, { ...init, signal: AbortSignal.timeout(20_000) });
  if (!answer.ok) throw new Error(`answered ${answer.status}`);
  return answer;
};

const checks = [
  ...PAGES.map((path) => [`Website ${path}`, async () => void (await get(site + path))]),
  ["Backend", async () => {
    const { status, chainId } = await (await get(`${api}/health`)).json();
    if (status !== "ok" || chainId !== CHAIN_ID) throw new Error("gave an unexpected answer");
  }],
  ["Live GPU prices", async () => {
    const { offers } = await (await get(`${site}/api/v1/gpu/offers`)).json();
    if (!Array.isArray(offers) || offers.length === 0) throw new Error("listed no GPUs");
  }],
  ["Robinhood Chain", async () => {
    const body = JSON.stringify({ jsonrpc: "2.0", id: 1, method: "eth_chainId", params: [] });
    const { result } = await (await get(RPC_URL, { method: "POST", headers: { "Content-Type": "application/json" }, body })).json();
    if (Number(result) !== CHAIN_ID) throw new Error("gave an unexpected answer");
  }],
];

/** Tries more than once, so a short hiccup does not send an email. */
async function run([name, check]) {
  for (let attempt = 1; ; attempt += 1) {
    try {
      await check();
      console.log(`OK    ${name}`);
      return true;
    } catch (error) {
      if (attempt === TRIES) {
        console.log(`DOWN  ${name}: ${error instanceof Error ? error.message : "unknown error"}`);
        return false;
      }
      await new Promise((resolve) => setTimeout(resolve, WAIT_MS));
    }
  }
}

const results = await Promise.all(checks.map(run));
process.exitCode = results.every(Boolean) ? 0 : 1;
