# Semester

**Family and friends prepay a student's allowance week by week, in whatever crypto they hold, and the student is paid every week automatically.**

Students who depend on family run short mid-semester because help arrives in lumps, from several people, at unpredictable times. With Semester, a student creates one plan and shares one link. Relatives each prepay different weeks with the tokens they already hold. CoinGecko and Jupiter decide, live, how many weeks a token can safely fund. The money waits in an on-chain escrow and is released to the student as each week starts, with no app open. The student can then cash out to a Nigerian bank account.

Built from 1 Dec 2026 for the CoinGecko × Superteam **Long Tail** hackathon (Consumer Apps); it's a new project, and everything in this repository was written for it. It runs on Solana devnet with test USDC; market data is live from CoinGecko and Jupiter on mainnet. Underneath is **Semester Escrow**, a standalone program and [SDK](packages/escrow-sdk) any app can use.

| | |
|---|---|
| **Live app** | https://semester-eta.vercel.app |
| **Try it now** | https://semester-eta.vercel.app/demo opens a demo semester that still has open weeks, and a fresh one when they're all prepaid |
| **Featured demo semester** | [Tolu's semester](https://semester-eta.vercel.app/s/EgAMaVR4HVoL3Xitht8j4dNpgFuc1Po34EuF3vPH94Ht?p=eyJ2IjoxLCJuYW1lIjoiVG9sdSIsImN1cnJlbmN5IjoibmduIiwid2Vla2x5TG9jYWwiOjI1MDAwLCJyYXRlIjoxMzc4LjgsIndlZWtzIjoxNCwic3RhcnQiOjE3OTczNjA4MTEsIndlZWtTZWNzIjo2MDQ4MDB9) (the link carries the plan details that are verified on chain) |
| **Proof, no wallet needed** | https://semester-eta.vercel.app/proof re-checks the claims below live against devnet |
| **Demo video (2:45)** | https://youtu.be/baQjDQRWRBw |
| **Escrow program** | [`CrrpK5kqadSLkCbfasPjDAJfxFi4qvusedyLJd1hk63v`](https://explorer.solana.com/address/CrrpK5kqadSLkCbfasPjDAJfxFi4qvusedyLJd1hk63v?cluster=devnet) on devnet; its bytes hash to `dd65d869…f55c`, the same as this repository's build |

| Home | A semester | Live CoinGecko check | Cash-out (Pulse test environment) |
|---|---|---|---|
| ![Home](docs/media/screen-home.png) | ![Tolu's semester](docs/media/screen-plan.png) | ![A live contribution check](docs/media/screen-check.png) | ![Pulse receipt after a signed cash-out](docs/media/screen-cashout-receipt.png) |

<details><summary>More screenshots: tampered link, cash-out quote, proof page</summary>

| Tampered link | Cash-out quote | Proof page |
|---|---|---|
| ![A tampered link is blocked](docs/media/screen-tampered.png) | ![A naira quote next to CoinGecko's rate](docs/media/screen-cashout-quote.png) | ![Live proof](docs/media/screen-proof.png) |

</details>

## What it does, shown on devnet

- **A whole semester, start to finish.** Three sponsors with no SOL, four live market checks, five refusals (four enforced by the program), automatic payouts with no browser open, a missed week caught up, then the plan closed and its rent returned. [Steps and transactions](#evidence).
- **Paid by a hosted keeper.** GitHub Actions calls the deployed app's `/api/keeper`, which found the due weeks on chain and paid them: [run 49650696731](https://github.com/Femtech-web/semester/actions/runs/49650696731) released weeks 2–4 of a plan in [one transaction](https://explorer.solana.com/tx/2QeMLh3Xpb6bT5hFvAVhfhMcB1oBW6Pp4EmFY8zGTqaVnWqbgcvVgP7ndxSHM3oCAb54hCvZzv2u29Nyv8TuqyDj?cluster=devnet) ([`hosted-keeper-catchup.json`](docs/results/hosted-keeper-catchup.json)). A failed payout fails the run.
- **CoinGecko changes the outcome.** PEARL was cut from 5 weeks to 2 and [settled](https://explorer.solana.com/tx/2fufySSBr9a62bwqQFyQPvpVntXFeaRwZD2X7nCxx39N8WidoQWbxhhdwr5QXaG2q3i1EFc5gqBrn6kBEB8TN7Xb?cluster=devnet); COIN was refused at an 8.0% loss despite $67k of reported reserves; ANT, which has no CoinGecko coin page, was accepted from on-chain data.
- **Cash-out to naira (Pulse test environment).** The student picks a bank account, Pulse verifies it, quotes USDC→NGN next to CoinGecko's rate, the student signs that exact quote, and the order is followed to Pulse's receipt. Completed and bank-rejected orders are recorded in [`cashout-sandbox.log`](docs/results/cashout-sandbox.log).
- **Hard to misuse.** The public API resisted 17 attacks, and a transaction is reported as successful only after the chain shows it executed and the plan holds the expected state.

**Tests:** 12 adversarial program tests (LiteSVM, real 7-day weeks), 7 decision-engine tests and 8 transaction-confirmation tests. Run `make test`.

[Data provided by CoinGecko](https://www.coingecko.com?utm_source=semester&utm_medium=referral). Disclosures are in [Limits](#limits-said-plainly) and [SECURITY.md](SECURITY.md).

## How CoinGecko decides each contribution

Before any token is accepted, the server reads its live price, reserves and last trade from CoinGecko, and asks Jupiter what selling exactly that amount would return. If more than 2% would be lost against CoinGecko's value, it offers fewer weeks or refuses. Weeks are counted from the quote's guaranteed minimum, and a token with no trade in 24 hours is refused. [Endpoints and outcomes](#how-coingecko-api-is-used).

## Judges: two minutes, no wallet

1. **Open [`/proof`](https://semester-eta.vercel.app/proof).** It reads the program, a finished semester and the featured plan from devnet and checks each claim itself, marking it verified, failed or couldn't check, with explorer links.
2. **Open [`/demo`](https://semester-eta.vercel.app/demo) and tap an open week.** Pick a token: USDC, SOL, BONK, JUP, ANT (no CoinGecko coin page), or paste any mint. The check shows CoinGecko's value, what selling returns, the guaranteed minimum and the weeks it covers.
3. **Choose "Use a test wallet" and prepay.** Semester's relayer pays the fees. The receipt shows exactly what settled, in test USDC.
4. **The student side (about 3 minutes).** On [`/new`](https://semester-eta.vercel.app/new), create a semester with 2-minute demo weeks using the test wallet, then choose "Prepay a week yourself". When the week starts, it's paid automatically (or press "Release due weeks now"), and "Cash out to naira" takes it through Pulse's test environment.

## Why this exists

Students who depend on family run short mid-semester, because support arrives in lumps, from several people, at unpredictable times:
- "Nigerian students in tertiary institutions face intense financial pressure as their allowances no longer last through the semester" ([Gazette, Jul 2026](https://gazettengr.com/coping-strategies-how-nigerian-students-bet-skip-classes-work-side-jobs-to-survive-in-school/)).
- Undergraduates live on "allowances and grants from parents, relatives and friends" ([BusinessDay](https://businessday.ng/?p=106800)).
- Nigeria's student loan fund pays upkeep as a fixed monthly allowance ([Blueprint](https://blueprint.ng/nelfund-between-relief-and-delays/)).

## How it works

![How Semester works](docs/media/how-it-works.png)

1. **Plan the semester.** Set the weekly need in your currency and the number of weeks. It's converted at CoinGecko's live USDC rate and stored on chain in USDC. Local-currency amounts are always shown as estimates.
2. **Share one link.** It carries the plan's name and amounts, and their SHA-256 is stored on chain. If anyone edits the link, the page blocks sponsorship and the API refuses to build a transaction.
3. **Anyone prepays weeks.** Each contribution is checked live first (below). A week that's already funded can't be bought again; the whole transaction fails, and nothing moves.
4. **Paid every week, automatically.** A keeper finds every due week on chain and releases it to the student's own token account. Anyone can release too, but the program pays nobody else. The student needs no SOL and doesn't need the app open.

## Why not just send USDC?

| | Each relative sends USDC | Remittance apps | Pooled fundraisers | Streamflow streams | **Semester** |
|---|---|---|---|---|---|
| Who pays | Each one, every time | One sender per transfer | Many, once | One sender per stream | **Many, each for the weeks they choose** |
| Arrives | In lumps, spent early | In lumps | One lump | Continuously | **One week at a time** |
| Once confirmed | Already spent or not | Already sent | Platform rules | Sender can cancel (optional) | **Committed to the student: no sponsor can withdraw a confirmed week** |
| Who covers which week | Nobody knows | Nobody knows | n/a | n/a | **One shared calendar; no double cover** |
| Pays with any token | Must swap first | No | No | The stream's token | **Yes, checked live first** |
| Cost of a $10 week | Fee per transfer | FX spread + fee | 2.9% + 30¢ | ≈ $12.26 creation fee (measured) | **≈ $0.02 (measured)** |

## How CoinGecko API is used

CoinGecko decides whether a contribution is accepted, cut to fewer weeks, or refused. Calls are server-side only (`packages/semester-engine/src/coingecko.ts`), with retries and timeouts.

| Endpoint | What it decides |
|---|---|
| `/simple/price?ids=usd-coin&vs_currencies=<local>` | The weekly need in USDC, and every local-currency estimate |
| `/onchain/simple/networks/solana/token_price/{mint}` with `include_total_reserve_in_usd`, `include_24hr_vol` and `include_inactive_source` | The token's reference value and its **last trade time**. No trade in 24 hours means no live price, so the contribution is refused. |
| `/onchain/networks/solana/tokens/{mint}` | Decimals and symbol, plus whether the token has a CoinGecko coin page (long-tail tokens often don't; they're priced from on-chain pools) |
| `/onchain/networks/solana/tokens/{mint}/pools` | The deepest pool and its activity, shown with the check |
| `/onchain/pools/megafilter` | Finding real thin markets for the evidence runs |

**The rule:**
- **Market cost** = 1 − (what selling returns, from a live Jupiter quote) ÷ (what the tokens are worth on CoinGecko).
- **Accept** if it's 2% or less. Liquid tokens measured 0–0.7%, so the limit only triggers on thin markets.
- **Reduce** above 2%: offer the most weeks that stay under the limit.
- **Refuse** if not even one week fits, stating the real loss.
- **Weeks are counted from the quote's guaranteed minimum** (0.5% slippage), never the expected amount.
- **If the market moves between preview and confirmation,** the server returns the new numbers and the sponsor must approve them again. Tested in `api-adversarial.json`.

**Real outcomes, all live:**

| Token | CoinGecko coin page | Result |
|---|---|---|
| ANT | **no**: priced from on-chain pools | **Accepted:** 2 weeks at 0.0% market cost. Settled in the lifecycle run. |
| SOL, BONK, JUP | yes | Accepted, 0.0–0.6% |
| PEARL (`ZEZr9G…pump`, ≈ $16k reserves) | **no** | **Reduced:** asked for 5 weeks, approved 2 at 1.94%. Selling enough for 5 would have lost 2.4%. [Settled](https://explorer.solana.com/tx/2fufySSBr9a62bwqQFyQPvpVntXFeaRwZD2X7nCxx39N8WidoQWbxhhdwr5QXaG2q3i1EFc5gqBrn6kBEB8TN7Xb?cluster=devnet) on the demo plan ([`reduce-settle.json`](docs/results/reduce-settle.json)). Markets move: a later live check gave 3 weeks at 1.99%. |
| COIN (8-bit-coin) | yes | **Refused:** one $18 week would lose 8.0%, despite $67k of reported reserves. Pool TVL is not depth. |

## How Solana is used

![Semester system design](docs/media/system-design.png)

**Semester Escrow** (Anchor, `contracts/solana/programs/allot`; the crate keeps its original name so the program ID doesn't change):

| Instruction | What it does |
|---|---|
| `create_schedule` | The student signs; any payer covers rent. It records the recipient, mint, weekly amount, start, week length and the plan-details hash. |
| `fund(first, count)` | Anyone prepays a run of open weeks. A week already funded fails the whole transaction. |
| `release` | Anyone triggers it. It pays every started, funded, unpaid week to the student's token account and nowhere else. |
| `close_schedule` | After the end, once everything is paid, it returns the rent to whoever paid it. |

A confirmed sponsorship is committed: no instruction returns a funded week to its sponsor, and `release` pays only the student. A preview that's closed, or a transaction that fails, moves nothing. The devnet program can still be upgraded by one key ([SECURITY.md](SECURITY.md)).

**The keeper** (`scripts/keeper/keeper.ts`, built on the SDK's `dueSchedules`) scans every plan on chain and releases what's due. It retries on the next pass, and duplicates are harmless because the program refuses a paid week. It runs from three places:
- a standalone process (used for the evidence, with 60-second weeks);
- a GitHub Actions workflow every 5 minutes (`.github/workflows/keeper.yml`) that calls the deployed `/api/keeper`;
- a Vercel cron at the same endpoint (daily on the Hobby plan). Both use the bearer `CRON_SECRET`.

`/api/keeper` reports how many payouts it attempted, how many succeeded, how many failed and how many plans are still due. It answers 500 if any payout failed, so the workflow run goes red instead of looking successful.

Students can also press "Release due weeks now". That's the permissionless fallback, not the mechanism.

**One transaction for any token (mainnet design, simulated only).** A Jupiter swap and `fund` compose into one atomic transaction (`composeFundTransaction`). Unsigned mainnet simulations for SOL, BONK, JUP and ANT at $10 and $100 fit in 601–906 bytes ([`docs/gates`](docs/gates/README.md)). No mainnet transaction was sent.

**Supported tokens, enforced on chain.**
- **Mints:** `create_schedule` accepts only classic SPL Token mints (`UnsupportedMint`, 6014, otherwise). No Token-2022 extension, such as transfer fees, hooks or permanent delegates, can change what a transfer moves.
- **Accounting:** `fund` and `release` re-read the vault after every transfer and fail with `AccountingMismatch` (6015) unless it moved by exactly the expected amount.
- **Tests:** a Token-2022 plan is refused in the tests and on devnet, and a conservation test checks vault = funded − paid after every step.
- **Freezing:** USDC's issuer can still freeze accounts. That would block payouts but can't move funds.

## Evidence

**A complete semester, start to finish** (`make lifecycle`; [`docs/results/lifecycle.json`](docs/results/lifecycle.json); keeper output in [`keeper.log`](docs/results/keeper.log)). Plan `GCDn7D5N…`: 4 weeks of 60 seconds. Every on-chain step below is re-verified live by `/proof`.

| # | Step | What happened | Transaction |
|---|---|---|---|
| 1 | Ada creates a 4-week semester | **done.** ₦25,000 a week = 18.268978 USDC at ₦1368.44 (CoinGecko). Ada signs; the relayer pays. Ada holds 0 SOL. | [21XDR3LQ…](https://explorer.solana.com/tx/21XDR3LQzBof3V12cNF5MDErY7s6xwzuyEyeuzNYuLcj3xcswjR5US56vpQW9yYmu13WVuuUfDpGfJJjjnrnU1hJ?cluster=devnet) |
| 2 | Mum: live check of 1 week(s) in USDC | **live check.** USDC goes straight in. No swap, no market cost. | – |
| 3 | Mum prepays week 1 | **done.** Settled in test USDC: exactly 18.268978, what the live USDC check approved. Mum holds 0 SOL. | [wySCr9j3…](https://explorer.solana.com/tx/wySCr9j3zHuT34grZ2ZJzhaEQguDxLX46q8HiPJ9t1rNKep2smFecUSxVLrkNiRsEKLTuXN6ByMjWqRhKqMaCey?cluster=devnet) |
| 4 | Cousin: live check of 2 week(s) in ANT (no CoinGecko coin page) | **live check.** Selling it returns $36.84 against a CoinGecko value of $36.79: a -0.12% market cost. | – |
| 5 | Cousin prepays weeks 2–3 | **done.** Settled in test USDC: exactly 36.537956, what the live ANT (no CoinGecko coin page) check approved. Cousin holds 0 SOL. | [3vswgYWD…](https://explorer.solana.com/tx/3vswgYWDwCxyn8YkPoGEBfst7CowYAaR5tbfkDWnoe8TTE5Ezybu4rbAvYBpZWddHSwmEwxudigZjNuBLvZi44NQ?cluster=devnet) |
| 6 | Uncle: live check of 1 week(s) in COIN (8-bit-coin) | **live check.** Even one week ($18.27) would sell at a 8.0% loss against CoinGecko's price. The market is too thin to turn this token into a reliable allowance. | – |
| 7 | Uncle: live check of 1 week(s) in SOL | **live check.** Selling it returns $18.55 against a CoinGecko value of $18.40: a -0.84% market cost. | – |
| 8 | Uncle prepays week 4 | **done.** Settled in test USDC: exactly 18.268978, what the live SOL check approved. Uncle holds 0 SOL. | [5YS4wQym…](https://explorer.solana.com/tx/5YS4wQym2tiP39MgweURfV5d6oUE2A7qLgzUJDmk9vvUqnzGLPqY2zHQrDYRKHqcCDCADurW4PE34YNCLbuq8MWA?cluster=devnet) |
| 9 | A sponsor opens a link edited to show ₦250,000 a week | **refused by the API.** The API refused to build a transaction: HTTP 409, "This link's details don't match the plan stored on Solana. Sponsorship is blocked." | – |
| 10 | Week 3 is bought a second time | **refused on chain.** Refused by the program: AlreadyFunded. Nothing moved. | [4Kgdxqvn…](https://explorer.solana.com/tx/4KgdxqvnwKqDxjWS3txHbjdG2ziP6AGttAF9e1ZWzMmQsMpritQRvm3VMyrUcgmsFeRUHApagFB8Vp5gZn9Qtyx6?cluster=devnet) |
| 11 | A payout before the semester starts | **refused on chain.** Refused: NothingDue. | [3eo3r6aC…](https://explorer.solana.com/tx/3eo3r6aCPAMuBeWX4m2WZXQpCxpJnNL3xBGLkdxW96MtJeVTFc4vNsStws4Q5XEXiyyrVNH8mKftzDTay6KqGD7c?cluster=devnet) |
| 12 | A payout sent to a sponsor's account instead | **refused on chain.** Refused: WrongRecipientAccount. Target BnoJjs3C…. | [35fAW1Sb…](https://explorer.solana.com/tx/35fAW1SbZGnDd5i4AF48gNpRAfYR8jZmiwWYucMDZHd1LiJcds4NV3vpydLHujExU9j6AoLGDBZGsB8so3hbMtAN?cluster=devnet) |
| 13 | Weeks 1 and 2 have started; nothing has been paid | **state.** Ada holds 345.610542 USDC. Now a separate keeper process starts; this script never releases anything. | – |
| 14 | The keeper pays weeks 1 and 2 in one release (catch-up) | **paid by the keeper.** Released at 19:49:17 UTC by the keeper process. No browser was open. | [3a3fkPKm…](https://explorer.solana.com/tx/3a3fkPKmsr9xDLdSUTYHwx5pHPeatciSMySq2Wqjj4teDvGHMHPQPZ9S1Gg6QkbHDXkvyms6S9KAQhytXJLXXUer?cluster=devnet) |
| 15 | The keeper pays the next week on its own | **paid by the keeper.** Released at 19:50:10 UTC by the keeper process. No browser was open. | [62KwQNGn…](https://explorer.solana.com/tx/62KwQNGnpLUBdreYvdAhD7pKGWj9k4pCKCzMpGbqCTwZRFQL9KT9b2NYR6qhY6WUmDQyR311dDmC59To3Z22GMmr?cluster=devnet) |
| 16 | The keeper pays the next week on its own | **paid by the keeper.** Released at 19:51:11 UTC by the keeper process. No browser was open. | [2qHiZQXA…](https://explorer.solana.com/tx/2qHiZQXAXhzQq8c4YHAgt1g5fEhaWC91qXj8j9AWeh3gYkqRmpFgZVjzVAs48NewWyxVKDGczSAM1hMm47G2gPnp?cluster=devnet) |
| 17 | Every funded week reached Ada | **state.** Ada holds 418.686454 USDC = 4 × 18.268978. Ada never held SOL. | – |
| 18 | The semester ends and closes; rent goes back | **done.** Anyone can close a finished plan; the relayer did. 0.003811 SOL of rent went back to the relayer that paid it (+0.003806 after the fee). | [5qN6oKGb…](https://explorer.solana.com/tx/5qN6oKGbQ4j44vERuMyJ91R8xASh1fFqfJxgXF2QPPeEVKeHvZ7YREgGWShMW8igY4akxEua8FT17LEgfHmTzczf?cluster=devnet) |

**What the run establishes:**
- 3 independent sponsors with 0 SOL.
- 4 live market checks, one of them refused.
- 1 tampered link refused by the API.
- 3 refusals enforced on chain.
- The student received nothing until the keeper, started as a separate process, paid weeks 1–2 in one catch-up release, then weeks 3 and 4 on its own. No browser was open, and this script never released anything.
- The plan closed and its rent was recovered.

**The public demo API, attacked** ([`api-adversarial.json`](docs/results/api-adversarial.json)). All 17 attacks failed:
- relayer-paid transactions that move SOL, foreign transactions, garbage and oversized payloads;
- malformed inputs and a fake plan account;
- links missing or editing the plan's details;
- a 1,000,000-USDC plan;
- a stale preview;
- request flooding, stopped by rate limits.

No secret appears in 59 pages and scripts, and the relayer's balance didn't move.

**Earlier evidence:** a 6-week run with three sponsors ([`devnet-run.json`](docs/results/devnet-run.json), weeks 1–3 paid, not closed) and the Streamflow and Jupiter gates ([`docs/gates`](docs/gates/README.md)).

**Tests:** 12 adversarial program tests in LiteSVM with real 7-day weeks (including Token-2022 refusal and fund conservation), plus 7 decision-engine tests. Run `make test`. LiteSVM 0.8 can't load SBPF v3, so the suite runs the SBPF v0 build of the same source; the deployed v3 binary is what the devnet runs exercise.

## Cost of a sponsorship

| Sponsorship | Streamflow, one stream each (measured) | Semester Escrow |
|---|---|---|
| $10 | ≈ $12.26 (123%) | ≈ $0.02 |
| $25 | ≈ $12.29 (49%) | ≈ $0.04 |
| $100 | ≈ $12.43 (12%) | ≈ $0.15 |

A sponsorship adds no account. A plan's rent (schedule plus vault) is returned when it closes.

## Public demo safety

- **Rate limits:** per IP and globally. They're per serverless instance, so the relayer balance floor is the backstop.
- **A relayer floor of 0.3 SOL,** below which nothing that costs the relayer is built.
- **Strict validation:** canonical program-owned plans only, the demo mint only, at most 8 weeks per sponsorship and 500 USDC per week.
- **`/api/submit` sends only transactions the server built and signed,** with every instruction limited to the escrow, token and associated-token programs.
- **Success means executed.** The server keeps the transaction's own blockhash window and reports success only when the chain confirms the transaction ran without error. It then re-reads the plan: the funded weeks and funder for `fund`, no due week left for `release`, the account for `create_schedule`. Duplicate submissions return the first result without resending. These are covered by `apps/web/test/send.test.ts`.
- **The renewable demo** (`/demo`) reuses any demo semester with open weeks and opens a new one only when all are prepaid, so new plans follow rate-limited sponsorships, not page visits. It's also capped per IP and globally.
- **Cash-out is test-only.** The server refuses a Pulse key that isn't a test key, and sends only Pulse's reserved sandbox account numbers and its documented test identity values. The quote is bound to the server by an HMAC, and the order needs the student's signature over the exact amount, rate and account.

## Run it

**Setup** (Node 22+; the Solana CLI only to make devnet keypairs). The app runs against the deployed escrow program on devnet with your own relayer and test-dollar mint:

```bash
make install && make test                      # no keys needed
cp apps/web/.env.example .env                  # add COINGECKO_API_KEY; PULSE_API_KEY (a Pulse test key) is optional
mkdir -p .secrets && for k in deployer relayer mintauth student sponsorA sponsorB sponsorC; do
  solana-keygen new --no-bip39-passphrase -s -o .secrets/$k.json; done
solana airdrop 5 $(solana-keygen pubkey .secrets/deployer.json) -u devnet   # or https://faucet.solana.com
make bootstrap                                 # creates your test-dollar mint and funds the relayer
make dev                                       # writes apps/web/.env.local and serves http://localhost:3210
```

`.env`, `.secrets/` and `apps/web/.env.local` are git-ignored. Variable names are in [`apps/web/.env.example`](apps/web/.env.example), and the hosted setup is in [`deployments/VERCEL.md`](deployments/VERCEL.md).

**Everything else:**

```bash
make test            # program (LiteSVM) + decision engine
make checks          # live CoinGecko + Jupiter checks (COINGECKO_API_KEY in .env)
make lifecycle       # a complete semester on devnet (needs the app running for the tampered-link step)
make keeper          # run the background keeper
APP_URL=http://localhost:3210 node --env-file=.env --import tsx scripts/evidence/cashout-sandbox.ts   # needs PULSE_API_KEY (test)
make dev             # the app on http://localhost:3210
```

**Integrate the protocol without this app:**

```bash
PAYER_KEYPAIR=~/devnet.json node --import tsx packages/escrow-sdk/examples/lifecycle.ts
```

It creates a schedule, has two wallets fund it, inspects it, releases it and closes it. A recorded devnet run is in [`docs/results/sdk-example.log`](docs/results/sdk-example.log): two funders, a second funding of period 1 refused, three releases paying exactly 15 tokens, then close and rent recovery.

## Limits, said plainly

- **Devnet and test USDC.** Contributions settle in test USDC equal to what the live mainnet check approved. The one-transaction swap-and-prepay is proven by mainnet simulation, not a mainnet transaction.
- **Not audited, and one upgrade key.** The devnet upgrade authority is a single key; see [SECURITY.md](SECURITY.md).
- **Lost wallet, lost unpaid weeks.** Payouts are bound to the student's wallet, and there is no recovery path.
  - **The safe design:** the student names a recovery key when creating the plan. That key can propose a new destination, which takes effect only after a delay during which the student's wallet can veto it. Sponsors, Semester and any admin can never redirect funds.
  - **Why it isn't built yet:** it needs its own adversarial tests (rotation during payouts, races with release, veto timing) before we'd ship it.
- **Cash-out runs in Pulse's test environment only.** Pulse simulates the USDC deposit, so a test cash-out moves no tokens, and nothing is sent to its deposit address (it's a mainnet address; devnet tokens must never go there).
  - **Going live needs** a Pulse live-environment key, which we don't have, and a mainnet transfer of the student's USDC to the order's deposit address.
  - Other currencies, and students below Pulse's 10 USDC minimum, get a hand-off to other off-ramps (PAJ Cash, Busha, Yellow Card, Quidax).
  - **Bachs** was checked and doesn't fit. Its [terms](https://bachs.io/merchant-terms) say the service is "not for personal or household use" and bar transactions that aren't "a bona fide sale of goods or services", or that are processed "on behalf of any third party" without a written agreement.
  - Its [Connect payouts](https://docs.bachs.io/connect/payouts) pay out a business's own balance, and a flow where users send USDC in and withdraw naira isn't documented. A student converting their own allowance is exactly that flow, so we didn't fake one.
  - The rate a student gets from any off-ramp can differ from CoinGecko's.
- **Estimates, not promises.** Local-currency amounts move with the exchange rate. Only USDC amounts are fixed.
- **Keeper timing.** The hosted keeper is a GitHub Actions schedule calling the deployed `/api/keeper` every 5 minutes. GitHub can delay or skip scheduled runs, and Vercel Hobby's own cron runs only daily. A payout arrives after its week starts, not at an exact minute. Anyone can also release due weeks from the plan page.
- **Not yet tested with users.** A usability kit for a real student and a real sponsor is in [`docs/usability-test.md`](docs/usability-test.md); there are no results yet.
