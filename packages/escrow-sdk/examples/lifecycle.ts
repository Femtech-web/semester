// Semester Escrow without Semester: create a schedule, let two wallets fund it, inspect it, release it, close it.
// Uses only this SDK, @solana/web3.js and @solana/spl-token. Needs one funded devnet keypair:
//   PAYER_KEYPAIR=~/my-devnet.json node --import tsx packages/escrow-sdk/examples/lifecycle.ts
import fs from "node:fs";
import { Connection, Keypair, LAMPORTS_PER_SOL, SystemProgram, Transaction, sendAndConfirmTransaction, type TransactionInstruction } from "@solana/web3.js";
import { createAssociatedTokenAccountIdempotentInstruction, createInitializeMint2Instruction, createMintToInstruction, getAssociatedTokenAddressSync, getMinimumBalanceForRentExemptMint, MINT_SIZE, TOKEN_PROGRAM_ID } from "@solana/spl-token";
import { closeScheduleIx, createScheduleIx, fetchSchedule, findSchedulePda, fundIx, periodViews, releaseIx, summary } from "../src/index.ts";

const connection = new Connection(process.env.DEVNET_RPC || "https://api.devnet.solana.com", "confirmed");
const payer = Keypair.fromSecretKey(Uint8Array.from(JSON.parse(fs.readFileSync(process.env.PAYER_KEYPAIR!.replace("~", process.env.HOME!), "utf8"))));
const recipient = Keypair.generate(), alice = Keypair.generate(), bob = Keypair.generate(), mint = Keypair.generate();
const send = (ixs: TransactionInstruction[], ...signers: Keypair[]) => sendAndConfirmTransaction(connection, new Transaction().add(...ixs), [payer, ...signers], { commitment: "confirmed" });
const PERIOD = 60, PERIODS = 3, AMOUNT = 5_000_000n; // 5 tokens a minute, three times

// A token for the example; any SPL Token mint works.
await send([
  SystemProgram.createAccount({ fromPubkey: payer.publicKey, newAccountPubkey: mint.publicKey, lamports: await getMinimumBalanceForRentExemptMint(connection), space: MINT_SIZE, programId: TOKEN_PROGRAM_ID }),
  createInitializeMint2Instruction(mint.publicKey, 6, payer.publicKey, null),
  ...[alice, bob].flatMap((w) => [createAssociatedTokenAccountIdempotentInstruction(payer.publicKey, getAssociatedTokenAddressSync(mint.publicKey, w.publicKey), w.publicKey, mint.publicKey), createMintToInstruction(mint.publicKey, getAssociatedTokenAddressSync(mint.publicKey, w.publicKey), payer.publicKey, 100_000_000n)]),
], mint);

// 1. The recipient signs; the payer covers rent and fees.
const start = Math.floor(Date.now() / 1000) + 30;
const schedule = findSchedulePda(recipient.publicKey, 1n);
console.log("create", await send([createScheduleIx({ payer: payer.publicKey, recipient: recipient.publicKey, mint: mint.publicKey, scheduleId: 1n, amountPerPeriod: AMOUNT, startTs: start, periodSecs: PERIOD, periods: PERIODS })], recipient));

// 2. Two independent funders prepay different periods. Funding a taken period fails as a whole.
console.log("alice funds 1-2", await send([fundIx({ funder: alice.publicKey, schedule, mint: mint.publicKey, firstPeriod: 0, count: 2 })], alice));
console.log("bob funds 3", await send([fundIx({ funder: bob.publicKey, schedule, mint: mint.publicKey, firstPeriod: 2, count: 1 })], bob));
await send([fundIx({ funder: bob.publicKey, schedule, mint: mint.publicKey, firstPeriod: 0, count: 1 })], bob).then(() => console.log("unexpected: double funding went through"), () => console.log("bob funds period 1 again: refused"));

// 3. Inspect.
const s = (await fetchSchedule(connection, schedule))!;
console.table(periodViews(s, Math.floor(Date.now() / 1000)).map((v) => ({ period: v.index + 1, state: v.state, funder: v.funder?.toBase58().slice(0, 8) })));

// 4. Anyone releases what's due; it can only go to the recipient.
for (let i = 0; i < PERIODS; i++) {
  while (Date.now() / 1000 < start + i * PERIOD + 2) await new Promise((r) => setTimeout(r, 1000));
  console.log(`release period ${i + 1}`, await send([releaseIx({ schedule, mint: mint.publicKey, recipient: recipient.publicKey })]));
}
const done = (await fetchSchedule(connection, schedule))!;
console.log(summary(done, Math.floor(Date.now() / 1000)));

// 5. After the end, anyone closes it and the rent goes back to whoever paid.
while (Date.now() / 1000 < start + PERIODS * PERIOD) await new Promise((r) => setTimeout(r, 1000));
const before = await connection.getBalance(payer.publicKey);
console.log("close", await send([closeScheduleIx({ schedule, mint: mint.publicKey, recipient: recipient.publicKey, rentPayer: payer.publicKey })]));
console.log(`rent back: ${((await connection.getBalance(payer.publicKey)) - before) / LAMPORTS_PER_SOL} SOL (net of the fee)`);
