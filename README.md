# Semester

> "My family doesn't have to send me money every week anymore. They funded my semester together."

**Semester turns occasional help from family and friends into a reliable weekly allowance.** A student creates one plan and shares one link. Different people prepay different weeks with the crypto they already hold. A keeper pays each week when it starts, with no app open, and nobody can take a prepaid week back.

Built for the CoinGecko × Superteam **Long Tail** hackathon (Consumer Apps), from 1 Dec 2026. It runs on Solana devnet with test USDC; market data comes live from CoinGecko and Jupiter on mainnet. Underneath is **Semester Escrow**, a standalone program and [SDK](packages/escrow-sdk) any app can use.

- **Live app:** https://semester-eta.vercel.app · **Demo semester:** https://semester-eta.vercel.app/s/EgAMaVR4HVoL3Xitht8j4dNpgFuc1Po34EuF3vPH94Ht (link with details from the home page) · **Video:** _added at upload_
- **Proof, no wallet needed:** https://semester-eta.vercel.app/proof re-checks every claim live against devnet: program bytes, every funding and payout, refusals, closure, the live plan's vault and a tampered-link request.
- **Escrow program:** [`CrrpK5kqadSLkCbfasPjDAJfxFi4qvusedyLJd1hk63v`](https://explorer.solana.com/address/CrrpK5kqadSLkCbfasPjDAJfxFi4qvusedyLJd1hk63v?cluster=devnet) (devnet). Its deployed bytes hash to `dd65d869…f55c`, the same as this repository's SBPF v3 build (`scripts/evidence/verify-program.sh`).

**Strongest evidence:**
- A complete semester on devnet: three sponsors, four live market checks and five refusals (four enforced on chain, one by the API). Payouts came from a keeper process while no browser was open; it caught up a missed week, then the plan closed and its rent was recovered.
- A real reduced contribution (PEARL), a real refusal (COIN) and a long-tail token priced from onchain data (ANT).
- The public API resisted 17 attacks.

**Main limits:**
- **Devnet and test USDC only.** Swap-and-prepay in one transaction has been simulated on mainnet, never sent.
- **Not audited, and one key can upgrade it.**
- **A lost student wallet can't be recovered.**
- **No built-in naira cash-out.** Bachs isn't a fit; see Limits.
- **Not yet tested with real users.**

| Home | A semester | Live check | Tampered link |
|---|---|---|---|
| ![Home](docs/media/screen-home.png) | ![Tolu's semester](docs/media/screen-plan.png) | ![A live contribution check](docs/media/screen-check.png) | ![A tampered link is blocked](docs/media/screen-tampered.png) |

Data by [CoinGecko](https://www.coingecko.com/en/api).

## Judges: two minutes, no wallet

1. **Open `/proof`.** It reads the program, a finished semester and the live demo plan from devnet and checks 21 claims itself. Each claim is marked verified, failed or couldn't check, with explorer links.
2. **Open the demo semester and tap an open week.** Pick a token: USDC, SOL, BONK, JUP, ANT (no CoinGecko coin page), or paste any mint. The check shows CoinGecko's value, what Jupiter says selling it returns, the guaranteed minimum and the weeks it covers.
3. **Choose "Use a test wallet" and prepay.** Semester's relayer pays the fees. The receipt shows exactly what settled, in test USDC.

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
| Can it be taken back? | n/a | n/a | Platform rules | Optional | **No: there is no cancel instruction** |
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

There is no cancel and no refund.

**The keeper** (`scripts/keeper/keeper.ts`, built on the SDK's `dueSchedules`) scans every plan on chain and releases what's due. It retries on the next pass, and duplicates are harmless because the program refuses a paid week. It runs from three places:
- a standalone process (used for the evidence, with 60-second weeks);
- a GitHub Actions workflow every 5 minutes (`.github/workflows/keeper.yml`, best effort);
- a Vercel cron at `/api/keeper` (daily on the Hobby plan; protected by `CRON_SECRET`).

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

## Run it

```bash
make install
make test            # program (LiteSVM) + decision engine
make checks          # live CoinGecko + Jupiter checks (COINGECKO_API_KEY in .env)
make lifecycle       # a complete semester on devnet (needs the app running for the tampered-link step)
make keeper          # run the background keeper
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
- **Cash-out is a hand-off.** Students receive USDC; the app points to naira off-ramps (PAJ Cash, Busha, Yellow Card, Quidax) but integrates none.
  - **Bachs** was checked and doesn't fit. Its [terms](https://bachs.io/merchant-terms) say the service is "not for personal or household use" and bar transactions that aren't "a bona fide sale of goods or services", or that are processed "on behalf of any third party" without a written agreement.
  - Its [Connect payouts](https://docs.bachs.io/connect/payouts) pay out a business's own balance, and a flow where users send USDC in and withdraw naira isn't documented. A student converting their own allowance is exactly that flow, so we didn't fake one.
  - The rate a student gets from any off-ramp can differ from CoinGecko's.
- **Estimates, not promises.** Local-currency amounts move with the exchange rate. Only USDC amounts are fixed.
- **Keeper timing.** The hosted keeper is a GitHub Actions schedule calling the deployed `/api/keeper` every 5 minutes; GitHub can delay scheduled runs. Vercel Hobby's own cron runs daily. A payout arrives soon after its week starts, not at an exact minute.
- **Not yet tested with users.** A usability kit for a real student and a real sponsor is in [`docs/usability-test.md`](docs/usability-test.md); there are no results yet.
