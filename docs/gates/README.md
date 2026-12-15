# Semester feasibility gates (S1, S2, S4)

15 Dec 2026. No real funds were spent and nothing was sent on mainnet. Test wallets live outside this folder (`SEMESTER_KEYS`).

## Reproduce

```bash
npm install
# S1 needs a local validator running the real mainnet Streamflow program and its live fee oracle
solana-test-validator --reset --url https://api.mainnet-beta.solana.com \
  --clone-upgradeable-program strmRqUCoQUgGUan5YhzUZa6KqdzwX5L6FpUxfmKg5m \
  --clone B743wFVk2pCYhV91cn287e1xY7f1vt4gdY48hhNiuQmT \
  --clone 5SEpbdjFK5FxwTvfsGMXVQTD2v4M2c5tyRTxhdsPkgDw \
  --clone-upgradeable-program pardpVtPjC8nLj1Dwncew62mUzfChdCX1EaoZe8oCAa
SEMESTER_KEYS=/path/to/disposable/keys node s1-streamflow.mjs local 15   # one "week" = 15 s
node s2-swap-settle.mjs                                                   # unsigned mainnet simulations
node fees.mjs                                                             # live Streamflow fee tables
```

The public devnet faucet rate-limited this machine, so S1 ran on a local validator. This is a stronger test of the economics: devnet's fee table (0.01 SOL creation fee) is not mainnet's (0.21 SOL).

## S1: Streamflow (`results/s1-local.json`)

| Check | Result |
|---|---|
| 3 independent sponsors, 1 student, weeks 1–2 / 3–4 / 5, no overlap | pass |
| Cliff, then weekly periods (15 s here) | pass |
| Withdraw before the semester starts | refused (`0x74`) |
| Withdraw the same week twice | refused (`0x74`) |
| Withdraw a future block | refused (`0x74`) |
| Sponsor cancels a non-cancellable stream | refused (`0x83`) |
| Sponsor or student reassigns the recipient | refused (`0x67`) |
| Student with **0 SOL** withdraws (student signs, relayer pays the fee) | pass |
| Third party withdraws on the student's behalf | refused (the student must sign) |
| Student misses weeks 2–4, then claims once | pass: 40 of 40 |
| Cancellable probe: the sponsor cancels mid-way | vested part to the student, the rest back to the sponsor |
| **Cost per stream (mainnet fee table)** | **0.2206 SOL (~$12.24), not refunded after the stream ends**, plus 0.19% of tokens (0.5% for a single-week "lock") |
| Automatic withdrawals | Streamflow's auto-claim fee is 0.25 SOL per stream on mainnet |

## S2: swap and settle in one transaction (`results/s2-mainnet-sim*.json`)

Unsigned `simulateTransaction` on mainnet, using recent real traders as simulated payers. Instructions: compute budget (400k), the Jupiter swap to USDC with 50 bps slippage, then a settlement leg that moves exactly the guaranteed `minOut`.

| Asset | $10: bytes / CU | $100: bytes / CU | Executable vs Jupiter price |
|---|---|---|---|
| SOL | 741 / 97,757 | 746 / 87,796 | −0.03% to +0.04% |
| BONK | 906 / 234,444 | 621 / 100,229 | +0.04% to +0.14% |
| JUP | 621 / 99,692 | 621 / 100,251 | +0.02% to +0.09% |
| ANT (long tail, no CoinGecko coin id) | 601 / 88,960 | 703 / 63,636 | −0.05% to +0.03% |

The Streamflow-create version also simulates, at **1,022 to 1,224 bytes of the 1,232 limit**, and needs a second signer (the metadata keypair). Jupiter's own compute limit covers only the swap, so the composed transaction must set its own limit (the first run failed without it).

## S4: what a sponsorship costs ($1 ≈ 0.018 SOL at $55.46)

| Sponsorship | Streamflow, one stream each | Own escrow (measured swap; estimated fee and rent) |
|---|---|---|
| $5 | ≈ $12.26 (**245%**) | ≈ $0.01 (≈ 0.3%) |
| $10 | ≈ $12.26 (**123%**) | ≈ $0.02 (≈ 0.2%) |
| $25 | ≈ $12.29 (**49%**) | ≈ $0.04 (≈ 0.2%) |
| $50 | ≈ $12.34 (**25%**) | ≈ $0.08 (≈ 0.2%) |
| $100 | ≈ $12.43 (**12%**) | ≈ $0.15 (≈ 0.15%) |

The own-escrow column assumes the funded weeks are recorded in the plan account, so a sponsorship adds no new account. It also assumes:
- one plan account plus one vault (about 0.009 SOL, returned when the plan closes);
- a fee of about $0.006 per transaction;
- the swap costs measured above.

It must be re-measured on the real program in phase 1.
