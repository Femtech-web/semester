# allot-sdk

TypeScript client for **Allot**, a Solana program for prepaid, collectively funded payout schedules. Semester is the first app built on it.

A schedule pays a fixed amount to one recipient at the start of each period. Anyone can prepay any unfunded period. Once a period is funded:
- once confirmed, it is committed: its funder can't withdraw it;
- nobody else can fund it again;
- it can only ever be paid to the recipient.

Anyone can trigger a payout, so a keeper, the recipient or a friend can do it, and the recipient never needs SOL.

| | |
|---|---|
| Program | `CrrpK5kqadSLkCbfasPjDAJfxFi4qvusedyLJd1hk63v` (devnet, not audited) |
| Instructions | `create_schedule`, `fund`, `release`, `close_schedule` (a confirmed period is committed: no instruction returns it to its funder) |
| Limits | 1–26 periods, each lasting 1 minute to 31 days. SPL Token or Token-2022 mints. |

## Use

```ts
import { Connection, PublicKey } from "@solana/web3.js";
import { createScheduleIx, fundIx, releaseIx, findSchedulePda, fetchSchedule, periodViews, summary, composeFundTransaction } from "allot-sdk";

// 1. The recipient creates a schedule; any payer can cover rent and fees.
const ix = createScheduleIx({ payer, recipient, mint: USDC, scheduleId: 1n, amountPerPeriod: 18_270_000n, startTs, periodSecs: 604_800, periods: 14 });

// 2. Anyone prepays periods 3 and 4. If someone else got there first, the whole transaction fails and nothing moves.
const schedule = findSchedulePda(recipient, 1n);
const fund = fundIx({ funder, schedule, mint: USDC, firstPeriod: 2, count: 2 });

// 3. Swap and prepay in one transaction: the swap's guaranteed minimum must cover the weeks, or both fail.
const tx = await composeFundTransaction(connection, { payer: funder, fund, swap: jupiterSwapInstructions });

// 4. Anyone releases what's due. It goes to the recipient's token account and nowhere else.
const release = releaseIx({ schedule, mint: USDC, recipient });

// Read it back.
const s = await fetchSchedule(connection, schedule);
console.log(periodViews(s!, Date.now() / 1000), summary(s!, Date.now() / 1000));
```

The runnable example is in [`examples/read-schedule.ts`](examples/read-schedule.ts). It reads a live devnet schedule and needs no keys:

```bash
node --import tsx packages/allot-sdk/examples/read-schedule.ts <schedule address>
```

## Errors

`decodeAllotError(err)` maps program errors (6000–6013) to names and plain messages: `AlreadyFunded`, `NothingDue`, `WrongRecipientAccount`, and the rest.
