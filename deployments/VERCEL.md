# Deploying the web app (for Codex)

The app is `apps/web` in an npm workspace, and it imports `packages/escrow-sdk` and `packages/semester-engine` from source.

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
| `DEVNET_RPC` or `DEVNET_RPC_URL` | a devnet RPC URL; the app reads `DEVNET_RPC` first, then `DEVNET_RPC_URL`. The public RPC rate-limits, so a free Helius or QuickNode devnet URL is better |
| `CRON_SECRET` | any long random string. `/api/keeper` accepts only `Authorization: Bearer <CRON_SECRET>`. It must be the same value as the GitHub repository secret `CRON_SECRET` |
| `PULSE_API_KEY` | a Pulse **test-environment** key (console.pulseshiga.io, test environment, Developers, Keys). The server refuses keys that aren't test keys. Without it, cash-out falls back to off-ramp links |
| `NEXT_PUBLIC_DEMO_PLAN_URL` | `/s/EgAMaVR4HVoL3Xitht8j4dNpgFuc1Po34EuF3vPH94Ht?p=eyJ2IjoxLCJuYW1lIjoiVG9sdSIsImN1cnJlbmN5IjoibmduIiwid2Vla2x5TG9jYWwiOjI1MDAwLCJyYXRlIjoxMzc4LjgsIndlZWtzIjoxNCwic3RhcnQiOjE3OTczNjA4MTEsIndlZWtTZWNzIjo2MDQ4MDB9` (also in `deployments/demo-plan-path.txt`) |

**Fonts:** they're bundled from npm (`@fontsource-variable/*`); the build no longer downloads Google Fonts, which is what failed on Vercel.

**Keeper:** the relayer key stays on Vercel. Schedulers only call `GET /api/keeper` with the bearer secret.
- **GitHub Actions** (`.github/workflows/keeper.yml`, every 5 minutes, plus a manual "Run workflow"): needs only the repository secret `CRON_SECRET`, set to the same value as on Vercel. An optional repository variable `APP_URL` overrides `https://semester-eta.vercel.app`. A 401 in the run log means the two secrets differ.
- **Vercel cron** (`apps/web/vercel.json`): daily on the Hobby plan, same endpoint.
- **Response:** `{ plansDue, attempted, succeeded, failed, remaining, releases[] }`. It returns 500 when any payout failed, and the workflow then fails.
- `make keeper` runs the same logic as a standalone process on any machine.

**Deploy:** run `scripts/deploy/web.sh --prod`. It deploys a clean export and refuses if any secret appears in it.

**Keep the relayer funded.** It pays every fee and rent deposit on devnet. Check it with:

```bash
solana balance 8Bzy8cLkhjT74GFoSEJEEGC6FtvKZohjN2bvmx2MzzKz -u devnet
```
