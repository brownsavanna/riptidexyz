# RIPTIDExyz

RIPTIDExyz lets humans and AI agents rent GPUs in one click using dollar-backed compute credits, with escrow deposits that automatically refund you if a GPU fails.

This is a clickable prototype. It is planned for Robinhood Chain (chain ID 4663) and set up only for **Robinhood Chain Testnet (chain ID 46630)**.

Everything in it is **sample data**. No contracts are deployed, no real money is involved, and it cannot connect to mainnet.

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
| `npm run test:e2e` | Clicks through every flow in Microsoft Edge, at desktop and phone sizes. Run the build first. |

## Where things are

| Path | Contents |
|---|---|
| `src/data/mockData.ts` | All sample data, and every placeholder contract address |
| `src/lib/math.ts` | Backing, Vault and Uniswap v3 pricing |
| `src/lib/engine.ts` | Trading, renting, escrow, refunds and pool rules |
| `src/lib/store.ts` | Saves state in the browser, and stands in for a backend |
| `src/lib/agentApi.ts`, `src/app/api` | The sample agent API, described on the Docs page |
| `src/lib/testnet.ts` | The testnet settings, the only network defined |
| `src/components/views` | The page screens |
| `public/logo.svg`, `public/logo-icon.svg` | The full logo and the icon |

## Connecting real services later

1. Replace the exports in `src/data/mockData.ts` with contract reads and API responses.
2. Replace `perform` in `src/lib/store.ts` with real transactions and requests.
3. Replace the simulated sign-in in `src/components/auth.tsx`.

The screens read everything through those files.

## Values that are not final

These are samples: the 2% reservation fee, the 30-minute hold, the 250 USDG pool threshold, and every price, operator and balance.

## Safety

- Never put a private key in this project. It does not need one.
- `.env` files are ignored by Git. `.env.example` lists the only optional setting.
