# Semester

> "My family doesn't have to send me money every week anymore. They funded my semester together."

**Semester turns occasional help from family and friends into a reliable weekly allowance.** A student creates one plan and shares one link. Different people prepay different weeks, using crypto they already hold. Each funded week arrives on its own, and nobody can take a prepaid week back.

Built for the CoinGecko × Superteam **Long Tail** hackathon (Consumer Apps), from 1 Dec 2026. It runs on Solana devnet with test dollars. Market data comes live from CoinGecko and Jupiter on mainnet.

- **Live app:** _added at deploy_ · **Demo video:** _added at upload_
- **Proof, no wallet needed:** `/proof` in the app, or [`docs/results/`](docs/results/)
- **Escrow program:** `CrrpK5kqadSLkCbfasPjDAJfxFi4qvusedyLJd1hk63v` on devnet ([explorer](https://explorer.solana.com/address/CrrpK5kqadSLkCbfasPjDAJfxFi4qvusedyLJd1hk63v?cluster=devnet)). Its on-chain bytes match this source's SBPF v3 build: run `scripts/evidence/verify-program.sh`.
- **A living demo semester** (14 real weeks, partly prepaid): `/s/EgAMaVR4HVoL3Xitht8j4dNpgFuc1Po34EuF3vPH94Ht` in the app

| Plan | Live check: accepted | Live check: refused | Home |
|---|---|---|---|
| ![Tolu's semester, 9 of 14 weeks prepaid](docs/media/screen-plan.png) | ![BONK covers two full weeks](docs/media/screen-check-accepted.png) | ![COIN would lose 8.06% selling one week](docs/media/screen-check-refused.png) | ![Home](docs/media/screen-home.png) |

Data by [CoinGecko](https://www.coingecko.com/en/api).

## Judges: two minutes, no wallet

1. Open `/proof`. It shows a whole semester run on devnet, with every transaction linked: three sponsors, one student and five refusals made on chain. It also shows the live market checks behind each contribution.
2. Open the funded demo semester from the home page and expand **Check it yourself on Solana**. The vault balance equals the prepaid weeks not yet paid, and the link's details match the hash stored on chain.
3. Tap **Prepay a week**, choose a token and check it. Pick **Use a test wallet** to sponsor a week yourself. Semester pays the fees, so you need no SOL.

## Why this exists

Students who depend on family run short mid-semester because support arrives in lumps, from several people, at unpredictable times:
- "Nigerian students in tertiary institutions face intense financial pressure as their allowances no longer last through the semester" ([Gazette, Jul 2026](https://gazettengr.com/coping-strategies-how-nigerian-students-bet-skip-classes-work-side-jobs-to-survive-in-school/)).
- Undergraduates live on "allowances and grants from parents, relatives and friends" ([BusinessDay survey](https://businessday.ng/?p=106800)).
- Nigeria's student loan fund pays upkeep the same way, as a fixed monthly allowance ([Blueprint](https://blueprint.ng/nelfund-between-relief-and-delays/)).

## What it does

1. **Create a semester.** Set the weekly need in your currency and the number of weeks. Semester converts it to USDC at CoinGecko's live rate. The plan is fixed in USDC; local-currency amounts are always shown as estimates.
2. **Share one link.** It carries the plan's details, and their hash is stored on chain, so the page can prove nobody edited them.
3. **Anyone prepays weeks** with the crypto they hold. Before anything is accepted, Semester checks what the tokens are worth (CoinGecko) against what selling them really returns (Jupiter), and counts the full weeks that covers.
4. **The allowance arrives weekly.** Each funded week is released when it starts. The student needs no SOL and does nothing.

![How Semester works](docs/media/how-it-works.png)

## Why not just send USDC?

| | Each relative sends USDC | Remittance apps | GoFundMe-style pots | Payment streams (Streamflow) | **Semester** |
|---|---|---|---|---|---|
| Who pays | Each one, every time | One sender per transfer | Many, once | One sender per stream | **Many, each for the weeks they choose** |
| Arrives | In lumps, spent early | In lumps | One lump | Continuously | **One week at a time, on schedule** |
| Can it be taken back? | n/a | n/a | Platform rules | Optional | **No: there is no cancel instruction** |
| Who covers which week | Nobody knows | Nobody knows | n/a | n/a | **One calendar; a week can't be paid twice** |
| Pays with any token | Must swap first | No | No | Token of the stream | **Yes, checked live before it's accepted** |
| Cost of a $10 week | Fee per transfer | FX spread + fee | 2.9% + 30¢ | **≈ $12.26 creation fee, measured** | **≈ $0.02, measured** |

Neighbouring entries in this hackathon solve parts of this:
- **Kinrill** gives one family admin spending limits.
- **SchoolFees** checks whether savings will cover a fee.
- **Keepsake** gifts a lump sum that's opened later.

Semester is the one where many people fill **one weekly income** that nobody can pull back.

## How CoinGecko API is used

CoinGecko decides whether a contribution is accepted, cut down to fewer weeks, or refused. All calls are server-side, through `packages/semester-engine/src/coingecko.ts`.

| Endpoint | What it decides |
|---|---|
| `/simple/price?ids=usd-coin&vs_currencies=<local>` | The weekly need in USDC when a plan is created, and the local-currency estimate shown next to every USDC amount |
| `/onchain/simple/networks/solana/token_price/{mint}` with `include_total_reserve_in_usd`, `include_24hr_vol`, `include_inactive_source` | The reference value of a sponsor's tokens. Also its **last trade time**: no trade in 24 hours means no live price, so the contribution is refused |
| `/onchain/networks/solana/tokens/{mint}` | Decimals, symbol, and whether the token has a CoinGecko coin page (many long-tail tokens don't) |
| `/onchain/networks/solana/tokens/{mint}/pools` | The deepest pool, its reserves and 24h trades, shown with the check |
| `/onchain/pools/megafilter` | Finds thin but active long-tail pools for the live evidence run |

**The rule, and why each limit exists** (each is tested in `packages/semester-engine/test/check.test.ts`):
- **Market cost limit, 2%.** Market cost = 1 − (what selling returns, Jupiter) ÷ (what the tokens are worth, CoinGecko). Above 2%, a sponsor would lose a real share of their gift to a thin market. Liquid tokens measured 0.0–0.7%, so the limit only triggers on genuinely thin markets.
- **If the full amount is over the limit:** Semester finds the most weeks that stay under it and offers those. The rest can be paid with another asset. If not even one week fits, the contribution is refused, with the real loss stated.
- **Weeks are counted from the guaranteed minimum** of the quote (0.5% slippage), never the expected amount. A week either is fully covered or isn't offered.
- **Pool TVL is not depth.** A token can show tens of thousands of dollars in reserves and still lose 8% selling $18. The check uses an executable quote at the exact size.

**Live results** (₦25,000 a week, two weeks wanted; [`docs/results/contribution-checks.json`](docs/results/contribution-checks.json)):

| Token | CoinGecko coin page | Market cost | Verdict |
|---|---|---|---|
| USDC | – | 0% | Accepted, goes straight in |
| SOL | yes | 0.26% | Accepted, 2 weeks |
| BONK | yes | 0.25% | Accepted, 2 weeks |
| JUP | yes | 0.62% | Accepted, 2 weeks |
| ANT | **no** | 0.18% | Accepted, 2 weeks |
| COIN (8-bit-coin) | yes | **8.1% for one week**, despite $67k of reported reserves | **Refused** |
| Three thin pump tokens (≈$1.2–1.6k reserves) | no | no route for one week | **Refused** |

## How Solana is used

![Semester system design](docs/media/system-design.png)

**Allot** is a small, standalone Anchor program for prepaid, collectively funded payout schedules (`contracts/solana/programs/allot`). Semester is its first app; the [SDK](packages/allot-sdk) is usable on its own.

| Instruction | What it does |
|---|---|
| `create_schedule` | The student signs; any payer covers rent. It records the recipient, mint, weekly amount, start, week length and a hash of the plan's details. |
| `fund(first, count)` | Anyone prepays a run of open weeks. A week already funded fails the whole transaction. |
| `release` | Anyone triggers it; it pays every started, funded, unpaid week to the student's token account and nowhere else. |
| `close_schedule` | After the end, once everything is paid, returns the rent to whoever paid it. |

There is no cancel and no refund. That's the product promise, enforced on chain.

- **One transaction for any token.** On mainnet, a Jupiter swap and `fund` compose into one atomic transaction (`composeFundTransaction`). If the swap's guaranteed minimum doesn't cover the weeks, or someone took the week a moment earlier, everything reverts. Unsigned mainnet simulations: SOL, BONK, JUP and ANT at $10 and $100 fit in 601–906 bytes.
- **The student never needs SOL.** A relayer pays fees and rent, and the program pays only the student.
- **Tests:** 10 adversarial program tests in LiteSVM with real 7-day weeks (clock warp), plus 7 decision tests. Run `make test`. LiteSVM 0.8 can't load SBPF v3, so the suite runs the SBPF v0 build of the same source. The deployed v3 binary is exercised by the devnet run below.
- **Deployed and verified.** Devnet (Agave 4.5) rejects SBPF v0 deployments, and CLI 3.1 can't parse v3, so `scripts/deploy/deploy-program.ts` writes the v3 binary through the upgradeable loader. It checks every chunk on chain before deploying. The on-chain bytes hash to `8ecdc9e6…526dc8`, the same as the local build.

## Evidence

Everything below is a real devnet transaction, produced by `make evidence` ([`docs/results/devnet-run.json`](docs/results/devnet-run.json)). The market checks use live mainnet data from CoinGecko and Jupiter; no mainnet funds moved.

**Rows marked "refused":**
- **On chain:** the transaction was sent anyway, failed inside the program, and the failure is recorded on chain.
- **The live check row** (the thin token): no transaction was built.

Run on 2026-12-15 18:49 UTC. Plan [CrdKaSid…](https://explorer.solana.com/address/CrdKaSid1tSXycLSvVghE8ggC9pYaaQRnq87WGCjjBou?cluster=devnet), weeks of 120 s.

| # | Step | Result | Transaction |
|---|---|---|---|
| 1 | Tolu creates a 6-week semester | done: ₦25,000 a week = 18.133945 USDC at ₦1378.63 per USDC (CoinGecko). Tolu signs; the relayer pays rent and fees. Tolu holds 0 SOL. | [5LvrSwm1…](https://explorer.solana.com/tx/5LvrSwm129agQbhyBmFiwY3cP8Qu1He3p7eYDe38eb11BFtXRaUDEMXaPjq5PuMasmU3fxheEcRX6eKLjDX3Z21B?cluster=devnet) |
| 2 | Aunt Ngozi checks 2 week(s) in USDC | live check: USDC: USDC goes straight in. No swap, no market cost. Covers 2 week(s). | – |
| 3 | Aunt Ngozi prepays weeks 1–2 | done: Settled on devnet in test dollars: exactly 36.26789 USDC, the amount the live USDC quote guarantees. Aunt Ngozi holds 0 SOL. | [2i996vg9…](https://explorer.solana.com/tx/2i996vg9Yxd1PywXEFMuohnGjB394VSQqeD7UYz571U2m5WD3q8uZb13Cgc5nCxRsm42A8YZRBNXgog2TGWZtELH?cluster=devnet) |
| 4 | Cousin Dayo checks 2 week(s) in ANT (no CoinGecko coin page) | live check: ANT (no CoinGecko coin page): Selling it returns $36.64 against a CoinGecko value of $36.52: a -0.33% market cost. Covers 2 week(s). | – |
| 5 | Cousin Dayo prepays weeks 3–4 | done: Settled on devnet in test dollars: exactly 36.26789 USDC, the amount the live ANT (no CoinGecko coin page) quote guarantees. Cousin Dayo holds 0 SOL. | [2kg8jsSb…](https://explorer.solana.com/tx/2kg8jsSbX6K4mLW9HCopKZS9pELVGaBhi5SvRfREjwotkjWNsRGSZuPLTpkkXFGxjw26DihzFr5sqk61sW5pFg5?cluster=devnet) |
| 6 | Uncle Femi checks 1 week(s) in 3xvLSH… | refused: Even one week ($18.13) would sell at a 8.0% loss against CoinGecko's price. The market is too thin to turn this token into a reliable allowance. | – |
| 7 | Uncle Femi checks 1 week(s) in SOL | live check: SOL: Selling it returns $18.24 against a CoinGecko value of $18.32: a 0.41% market cost. Covers 1 week(s). | – |
| 8 | Uncle Femi prepays week 5 | done: Settled on devnet in test dollars: exactly 18.133945 USDC, the amount the live SOL quote guarantees. Uncle Femi holds 0 SOL. | [5Xih8tAe…](https://explorer.solana.com/tx/5Xih8tAeGt7pjnipmzLwD6BL8nFUycdie8P3BqnQkQ9gwtFMrqGRR74UfGMnJcFYMhEu7icxNq62kwX7sMY8yaSo?cluster=devnet) |
| 9 | A second sponsor tries to buy week 3 again | refused: Refused by the program (AlreadyFunded). Nothing moved. | [31kxFyAj…](https://explorer.solana.com/tx/31kxFyAjJMQEEBgMA7CSXN7RBvVauBFDJzXTnurnfboknJ8MsRuHroXCfLVKvJAhc4mp2vqpAVJ3ijUzcDvChzoC?cluster=devnet) |
| 10 | A payout is attempted before the semester starts | refused: Refused (NothingDue). | [2vyy4TpY…](https://explorer.solana.com/tx/2vyy4TpYiM3YfY3L7bgTHxkoiC8xgHwJDxw2skgcVhxxmcCxxX9dP85FmyqYkdJdP3j9L5J3cFZAorYrrAYkC4mV?cluster=devnet) |
| 11 | Someone tries to pay week 1 to a sponsor's account | refused: Refused (WrongRecipientAccount). Payouts only go to Tolu. Target was BnoJjs3C…. | [tiUQgQwF…](https://explorer.solana.com/tx/tiUQgQwFiLojSb4RSseq2MGFMR7npXbj8e8sUcCWzJGi6iLmgmQSZQ1NXdxJpcQzU7A4zNFX5XCvn8ENcWDbcfM?cluster=devnet) |
| 12 | Week 1 starts and pays out | done: Anyone can trigger this; the relayer did. Tolu now holds 18.133945 USDC and still 0 SOL. | [2keBLxfz…](https://explorer.solana.com/tx/2keBLxfzE9kkGyGNPjteHtACNxhM6sy8Dm7fR3wvgnRubwCSFjsuRfJR4fvPSW2kqiCQCnwmrYUyiJYSemLmecdL?cluster=devnet) |
| 13 | Week 1 is requested again | refused: Refused (NothingDue). No week pays twice. | [MkNS5AZa…](https://explorer.solana.com/tx/MkNS5AZahyCcKbDoDvrxJWUNqbxpvRNG85QSwwvvLGhjj8sSKsnhgUsQ31TDUDEALNdkZAdXHU5yVysdaP1mYyW?cluster=devnet) |
| 14 | Nobody claimed week 2; week 3 starts | done: One release pays both. Tolu now holds 54.401835 USDC. | [2R54X3vN…](https://explorer.solana.com/tx/2R54X3vNFbQbWD4EeDML5g6RMwd43VLycAtqgGSpaDSeGyKsaoJmEGAXEaaEgtRhS9vHTQhXJeThpbRkttR7Di4M?cluster=devnet) |
| 15 | Where the semester stands | live check: 5 of 6 weeks prepaid by 3 people. Paid 54.401835 USDC; 36.26789 USDC waiting in the vault (vault holds 36.26789); week 6 still open. | – |

## Cost of a sponsorship

The first design used Streamflow payment streams. Measured against the real mainnet Streamflow program on a local validator ([`docs/gates`](docs/gates/README.md)), each stream costs 0.2206 SOL that isn't refunded, plus 0.19% of tokens:

| Sponsorship | Streamflow, one stream each | Allot |
|---|---|---|
| $10 | ≈ $12.26 (123%) | ≈ $0.02 |
| $25 | ≈ $12.29 (49%) | ≈ $0.04 |
| $100 | ≈ $12.43 (12%) | ≈ $0.15 |

Allot adds no account per sponsorship. A plan costs 0.0083 + 0.0020 SOL in rent, returned when it closes. A `fund` uses about 11k compute units.

## Run it

```bash
make install
make test            # program (LiteSVM) + decision engine
make checks          # live CoinGecko + Jupiter checks (needs COINGECKO_API_KEY in .env)
make evidence        # a whole semester on devnet with 2-minute weeks
make dev             # the app on http://localhost:3210
```

Keys live in git-ignored `.secrets/` (devnet only). `make web-env` writes `apps/web/.env.local` without printing values.

## Limits, said plainly

- **Devnet only.** Sponsorships settle in test dollars equal to what the live mainnet quote guarantees, because Jupiter has no devnet liquidity. Swap-and-fund in one transaction is proven by mainnet simulation, not by a mainnet transaction.
- **Not audited.** The devnet upgrade authority is one key (see [SECURITY.md](SECURITY.md)).
- **Lost wallet, lost unpaid weeks.** Payouts are bound to the student's wallet, and there is no recovery yet.
- **Off-ramp not included.** Students receive USDC. Turning it into naira needs an exchange or off-ramp app, and the rate they get can differ from CoinGecko's.
- **Estimates, not promises.** Local-currency amounts move with the exchange rate. Only the USDC amount is fixed.
- **Sponsors need a Solana wallet** holding a supported asset. Card on-ramps are not built in.
