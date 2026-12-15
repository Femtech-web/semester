# Deploying the web app (for Codex)

The app is `apps/web` in an npm workspace, and it imports `packages/allot-sdk` and `packages/semester-engine` from source.

**Vercel project settings:**

| Setting | Value |
|---|---|
| Framework | Next.js |
| Root Directory | `apps/web` (with "Include files outside the root directory" on) |
| Install Command | `cd ../.. && npm install` |
| Build Command | `cd ../.. && npm run build -w semester-web` |
| Node | 22 |

**Environment variables:** all server-only except `NEXT_PUBLIC_*`. Get the values from the owner and never paste them into the repo.

| Name | What |
|---|---|
| `COINGECKO_API_KEY` | CoinGecko Analyst key |
| `RELAYER_SECRET_KEY` | devnet relayer keypair, JSON byte array (`.secrets/relayer.json`) |
| `TEST_USDC_MINT_AUTHORITY` | devnet test-dollar mint authority, JSON byte array (`.secrets/mintauth.json`) |
| `TEST_USDC_MINT` | `DygebBdGQXxqkorLRXNtQrAQtM8w1LA6YR44EBM91bqs` |
| `DEVNET_RPC` | a devnet RPC URL; the public one rate-limits, so a free Helius or QuickNode devnet URL is better |
| `NEXT_PUBLIC_DEMO_PLAN_URL` | path of the funded demo plan, from `docs/results/devnet-run.json` (`/s/<schedule>?p=…`) |

**Deploy:** run `scripts/deploy/web.sh --prod`. It deploys a clean export and refuses if any secret appears in it.

**Keep the relayer funded.** It pays every fee and rent deposit on devnet. Check it with:

```bash
solana balance 8Bzy8cLkhjT74GFoSEJEEGC6FtvKZohjN2bvmx2MzzKz -u devnet
```
