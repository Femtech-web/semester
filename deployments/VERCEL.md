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
| `DEVNET_RPC` (or `DEVNET_RPC_URL`) | a devnet RPC URL; the public one rate-limits, so a free Helius or QuickNode devnet URL is better |
| `CRON_SECRET` | any long random string; Vercel sends it to `/api/keeper` (daily cron in `apps/web/vercel.json`) |
| `NEXT_PUBLIC_DEMO_PLAN_URL` | `/s/EgAMaVR4HVoL3Xitht8j4dNpgFuc1Po34EuF3vPH94Ht?p=eyJ2IjoxLCJuYW1lIjoiVG9sdSIsImN1cnJlbmN5IjoibmduIiwid2Vla2x5TG9jYWwiOjI1MDAwLCJyYXRlIjoxMzc4LjgsIndlZWtzIjoxNCwic3RhcnQiOjE3OTczNjA4MTEsIndlZWtTZWNzIjo2MDQ4MDB9` (also in `deployments/demo-plan-path.txt`) |

**Fonts:** they're bundled from npm (`@fontsource-variable/*`); the build no longer downloads Google Fonts, which is what failed on Vercel.

**Keeper:**
- **Vercel Hobby:** the cron runs only once a day.
- **GitHub Actions:** for payouts within minutes of a week starting, add the repository secrets `RELAYER_SECRET_KEY` (and optionally `DEVNET_RPC`) so `.github/workflows/keeper.yml` runs every 5 minutes. Or run `make keeper` on any machine.

**Deploy:** run `scripts/deploy/web.sh --prod`. It deploys a clean export and refuses if any secret appears in it.

**Keep the relayer funded.** It pays every fee and rent deposit on devnet. Check it with:

```bash
solana balance 8Bzy8cLkhjT74GFoSEJEEGC6FtvKZohjN2bvmx2MzzKz -u devnet
```
