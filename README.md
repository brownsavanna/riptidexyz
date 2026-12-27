# RIPTYDE

Riptyde lets humans and AI agents rent GPUs in one click using dollar-backed compute credits, with escrow deposits that automatically refund you if a GPU fails.

This is a clickable prototype. It is planned for Robinhood Chain (chain ID 4663) and set up only for **Robinhood Chain Testnet (chain ID 46630)**.

Everything in it is **sample data**. No real money is involved, and it cannot connect to mainnet. Trades from a connected wallet can use the testnet once you deploy the Vault.

## Run it on Windows

You need [Node.js](https://nodejs.org) 20.9 or newer. In PowerShell, from this folder:

```powershell
npm install
```

```powershell
npm run dev
```

Then open http://localhost:3000. If PowerShell blocks `npm`, use `npm.cmd` instead.

## Check it

| Command | What it does |
|---|---|
| `npm test` | Tests the pricing, escrow and refund rules |
| `npm run typecheck` | Checks the types |
| `npm run build` | Makes a production build |
| `npm run build:api` | Builds the standalone backend into `dist-api/` |
| `npm run test:e2e` | Clicks through every flow in Microsoft Edge, at desktop and phone sizes. Run the build first. |

## Where things are

| Path | Contents |
|---|---|
| `src/data/mockData.ts` | All sample data, and every placeholder contract address |
| `src/lib/math.ts` | Backing, Vault and Uniswap v3 pricing |
| `src/lib/engine.ts` | Trading, renting, escrow, refunds and pool rules |
| `src/lib/store.ts` | Saves state in the browser, and stands in for a backend |
| `src/lib/agentApi.ts`, `src/app/api` | The sample agent API, described on the Docs page |
| `src/config/site.ts` | The product name and domain. The domain is a placeholder until it is confirmed |
| `contracts` | The testnet Vault, test USDG and credit tokens, with their tests |
| `src/lib/vault.ts` | Wallet trading on the testnet Vault |
| `src/lib/agentAuth.ts` | Works out which agent is calling |
| `src/server` | The same agent API as a standalone backend for Railway |
| `src/lib/testnet.ts` | The testnet settings, the only network defined |
| `src/components/views` | The page screens |
| `public/logo.svg`, `public/logo-icon.svg` | The full logo and the icon |

## Trade from a real wallet on the testnet

Connected wallets trade sample balances until a Vault is deployed. To switch on real testnet trades:

1. Add a little test ETH on Robinhood Chain Testnet to your browser wallet.
2. In PowerShell, run `npm run build`, then `npm run deploy:page`.
3. Open http://localhost:3001/deploy in the browser that has your wallet, and approve the one transaction.
   Never set `SHOW_DEPLOY_PAGE` on Vercel. It switches this page on, and it belongs on your own computer only.
4. On Vercel, add the address it shows as `NEXT_PUBLIC_VAULT_ADDRESS`, then redeploy.

The Vault refuses to deploy on any chain except 46630. It has no owner, uses its own free test USDG, and has not been audited. Trades go through the Vault only, because there is no Uniswap pool on the testnet. Rentals, liquidity and My GPUs still use sample data.

After changing a contract, run `forge test` and `forge build` in `contracts`, then `npm run contracts:export`.

## Put it online

The backend goes on Railway and the website on Vercel. Both deploy from this repository.

| | Railway (backend) | Vercel (website) |
|---|---|---|
| Build command | `npm run build:api` | Default (`next build`) |
| Start command | `npm run start:api` | None |
| Health check path | `/health` | None |
| Variables | Optional: `AGENT_API_KEYS`. Railway sets `PORT`. | `BACKEND_URL` = the Railway address, starting with `https://` |

Deploy the backend first, because the website needs its address. Redeploy the website after changing `BACKEND_URL`. The website sends `/api/v1` requests to the backend. Without `BACKEND_URL`, the website answers them from its own memory. That is fine on your computer, but Vercel does not share memory between requests, so agent rentals can disappear. The website logs a warning when this happens in production.

Set `AGENT_API_KEYS` on Railway to limit the agent API to approved keys, separated by commas. Agents send one as `Authorization: Bearer <key>` or `X-Agent-Key`. Each key can only see and change its own rentals. Without `AGENT_API_KEYS` the API is an open demo: any made-up key works, and requests without a key share the same rentals. Never commit real keys.

The backend keeps sample rentals in memory, so they clear when it restarts. Run one copy of it only. The pages keep their own sample data in each visitor's browser.

## Connecting real services later

1. Replace the exports in `src/data/mockData.ts` with contract reads and API responses.
2. Replace `perform` in `src/lib/store.ts` with real transactions and requests.
3. Replace the simulated sign-in in `src/components/auth.tsx`.

The screens read everything through those files.

## Values that are not final

These are samples: the 2% reservation fee, the 30-minute hold, the 250 USDG pool threshold, and every price, operator and balance.

## Safety

- Never put a private key in this project. It does not need one.
- `.env` files are ignored by Git. `.env.example` lists the optional settings.
