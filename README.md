# RIPTYDE

Riptyde lets people and AI agents rent H100, H200, B200, A100 and L40S GPUs from Texel and LATENS, and pay with USDG or USDG-backed compute credits, on Robinhood Chain (chain ID 4663).

Payments are real. **The contracts have not been audited**, so keep the Vault's limits low until they are.

## How it fits together

| Part | What it does |
|---|---|
| `RiptydeVault` | Creates five credits (SURGE, CREST, SWELL, EDDY, DRIFT) for USDG and redeems them. The owner can pause buying, but never redeeming, and cannot take USDG out of the reserves. Its 0.25% fee is set aside for the owner's chosen wallet |
| `RentalEscrow` | Holds a renter's USDG and an operator's deposit until a rental has an outcome. For operators that agree to use it. Texel and LATENS do not, so it is not deployed yet |
| Texel | Paid with one signed USDG payment (x402). It starts the GPU before it takes the money |
| LATENS | Paid by locking USDG in LATENS' own escrow contract, which returns it if no GPU arrives within 30 minutes |
| Website (Vercel) | The pages. Payments go from the visitor's wallet straight to the contract or provider |
| Backend (Railway) | Live offers, the Texel and LATENS proxies, and the agent API. It never holds money or keys |

`redeemToVendor` only accepts an approved provider, but sends the USDG to the caller, who then pays the provider. Texel and LATENS credit the wallet that pays them, so USDG sent to them by the Vault would be lost.

### How the Vault earns money

Each purchase and redemption pays a fee of 0.25% (`feeBps`, never above 2%). Only that fee is split:

- `treasuryShareBps` of it, out of 10,000, is counted in `accruedFees`. It starts at 10,000, which is all of it. `accruedFees` is never part of a reserve, a price or the Vault's limit.
- The rest stays in the reserve of the credit that was traded and raises its backing. For a 50/50 split, the owner calls `setTreasuryShareBps(5000)`.

`claimFees()` sends `accruedFees`, and nothing else, to `feeRecipient`. Anyone can call it, because the money can only go there. `feeRecipient` starts as the owner. The owner changes it with `setFeeRecipient(address)`, and moving the ownership does not change it.

To collect the fees, run this in PowerShell with any Foundry wallet that has a little ETH:

```powershell
cast send 0xYourVaultAddress "claimFees()" --rpc-url https://rpc.mainnet.chain.robinhood.com --account riptyde-deployer
```

## Run it on Windows

You need [Node.js](https://nodejs.org) 20.9 or newer. In PowerShell, from this folder:

```powershell
npm install
```

```powershell
npm run dev
```

Then open http://localhost:3000. If PowerShell blocks `npm`, use `npm.cmd` instead. The pages use live prices and the real network, even on your computer.

## Check it

| Command | What it does |
|---|---|
| `npm test` | Tests the API, payment checks, pricing and settings |
| `npm run typecheck` | Checks the types |
| `npm run build` | Makes a production build |
| `npm run build:api` | Builds the standalone backend into `dist-api/` |
| `npm run test:e2e` | Clicks through the pages in Microsoft Edge. Run the build first |
| `forge test` in `contracts` | Tests both contracts. Needs [Foundry](https://getfoundry.sh) |

After changing a contract, run `forge test` and `forge build` in `contracts`, then `npm run contracts:export`.

## Deploy the Vault

Only `RiptydeVault` is deployed for now, with Texel and LATENS approved as its vendors.

Use a folder with a short path, such as `C:\riptyde`. Windows limits path lengths, and Foundry stops in very deep folders. Your deploying wallet needs a little ETH on Robinhood Chain and becomes the owner of the Vault and receives its fees.

**With your browser wallet.** Run `npm run build`, then `npm run deploy:page`, and open http://localhost:3001/deploy. Approve the three transactions, then copy the settings it shows. Never set `SHOW_DEPLOY_PAGE` on Vercel.

**With Foundry.** Run `npm install` first. Then in PowerShell, from the `contracts` folder:

```powershell
$env:Path += ";$HOME\.foundry\bin"
```

```powershell
cast wallet import riptyde-deployer --interactive
```

```powershell
$env:USDG_ADDRESS = "0x5fc5360D0400a0Fd4f2af552ADD042D716F1d168"
$env:TEXEL_VENDOR = "0x0F9Ca8534Fe3E2282d3E483861319381219445f0"
$env:LATENS_VENDOR = "0x4a1E1fa45ad73CFD51850cEE668C80FdD68E6a81"
```

Rehearse it first. This sends nothing:

```powershell
forge script script/DeployMainnet.s.sol:DeployMainnet --rpc-url https://rpc.mainnet.chain.robinhood.com --account riptyde-deployer
```

Then deploy for real by adding `--broadcast --slow` to the same command. It prints the settings to copy. Optional: `MAX_MINT_USDG` (500) and `MAX_VAULT_USDG` (10000) set the starting limits in whole USDG.

Leave `NEXT_PUBLIC_ESCROW_ADDRESS` blank. Before the Vault holds much money, move the ownership to a multisig if you can, with `transferOwnership` and then `acceptOwnership`.

Deploy the website from the same version of this repository as the Vault, because it reads the Vault's own layout.

## Put it online

Both deploy from this repository. Deploy the backend first, because the website needs its address.

| | Railway (backend) | Vercel (website) |
|---|---|---|
| Build command | `npm run build:api` | Default (`next build`) |
| Start command | `npm run start:api` | None |
| Health check path | `/health` | None |

| Setting | Where | Value |
|---|---|---|
| `ALLOWED_ORIGINS` | Railway | Every address of your website, separated by commas, such as `https://www.riptyde.xyz,https://riptyde.xyz`. Other websites are refused |
| `AGENT_API_KEYS` | Railway | The keys agents must send, separated by commas |
| `BACKEND_URL` | Vercel | The Railway address, starting with `https://` |
| `NEXT_PUBLIC_VAULT_ADDRESS` | Vercel | From the deployment |
| `NEXT_PUBLIC_ESCROW_ADDRESS` | Vercel | Leave blank. The escrow is not deployed |
| `NEXT_PUBLIC_USDG_ADDRESS` | Vercel | `0x5fc5360D0400a0Fd4f2af552ADD042D716F1d168` |
| `NEXT_PUBLIC_RPC_URL` | Vercel | `https://rpc.mainnet.chain.robinhood.com`, or your own |
| `NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID` | Vercel | Optional. The Project ID from [WalletConnect](https://dashboard.walletconnect.com). It lets people connect a wallet app on their phone. Allow only your own domains for it there |
| `NEXT_PUBLIC_DEPLOY_BLOCK` | Vercel | Optional. The block the Vault was deployed in |

Redeploy the website after changing a setting. Run one copy of the backend only: it remembers agent orders in memory, which clears when it restarts.

## API

| Address | What it does |
|---|---|
| `GET /api/v1/gpu/offers` | Live GPUs. Optional: `provider=texel`, `latens` or `all`, and `sku` |
| `POST /api/v1/gpu/rent` | Returns the provider's 402 payment request, then starts the GPU once it is paid. Needs an agent key and an `Idempotency-Key` |
| `GET /api/v1/gpu/rentals/{id}` | The live state of a rental made with the same key |
| `POST /api/v1/gpu/rentals/{id}/end` | Ends a Texel rental |
| `/api/texel/*`, `/api/latens/*` | Texel's and LATENS' public APIs. `GET` and `POST` only. Cookies and `Authorization` are never passed on |
| `GET /health` | On the backend, says it is running |

The Docs page explains how an agent pays.

## Terms and Privacy

These pages answer 404, and nothing links to them, until every fact in `src/config/legal.ts` is filled in. To read the drafts on your own computer, run this in PowerShell and open http://localhost:3000/terms:

```powershell
$env:NEXT_PUBLIC_LEGAL_DRAFT = "1"; npm run dev
```

## Alerts

GitHub runs `scripts/check-live.mjs` about every 30 minutes. It opens each page and checks the backend, the live prices and the network. If something stays down for three tries, the run fails and GitHub emails the person who last changed the schedule. GitHub can start a run late, and it pauses the schedule after 60 days without a change to the repository. If the website or backend moves, set `SITE_URL` and `API_URL` under Settings, Secrets and variables, Actions, Variables.

## Where things are

| Path | Contents |
|---|---|
| `src/config/network.ts` | The network, contract addresses and provider addresses |
| `src/config/legal.ts` | The owner's facts for the Terms and Privacy pages |
| `src/config/site.ts` | The product name and domain. The domain is a placeholder until it is confirmed |
| `src/server` | The API, shared by the website and the standalone backend |
| `src/lib/payments.ts` | Checks every payment request before anyone pays it |
| `src/lib/launch.ts` | Pays for and starts a GPU from the browser |
| `src/lib/vault.ts`, `src/lib/activity.ts` | Trading, and reading onchain history |
| `src/components/views` | The page screens |
| `contracts` | Both contracts, their tests and the deploy script |

## Safety

- Never put a private key in this project, on Vercel or on Railway. Nothing needs one.
- `.env` files are ignored by Git. `.env.example` lists every setting.
