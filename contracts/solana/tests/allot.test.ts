import { test } from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { LiteSVM, Clock } from "litesvm";
import { Keypair, LAMPORTS_PER_SOL, PublicKey, SystemProgram, Transaction, TransactionInstruction } from "@solana/web3.js";
import {
  AccountLayout,
  MINT_SIZE,
  TOKEN_PROGRAM_ID,
  TOKEN_2022_PROGRAM_ID,
  createAssociatedTokenAccountIdempotentInstruction,
  createInitializeMint2Instruction,
  createMintToInstruction,
  createTransferCheckedInstruction,
  getAssociatedTokenAddressSync,
} from "@solana/spl-token";
import {
  ALLOT_PROGRAM_ID,
  closeScheduleIx,
  createScheduleIx,
  decodeSchedule,
  findSchedulePda,
  fundIx,
  periodViews,
  releaseIx,
  summary,
  vaultAddress,
} from "../../../packages/escrow-sdk/src/index.ts";

const here = path.dirname(fileURLToPath(import.meta.url));
const SO = process.env.ALLOT_SO ?? path.join(here, "../target/deploy/allot.so");
const WEEK = 604_800;
const USDC = (n: number) => BigInt(Math.round(n * 1e6));
const T0 = 1_800_000_000n;

type Result = { ok: boolean; logs: string[]; cu: bigint; code?: number };

function setup() {
  const svm = new LiteSVM();
  svm.addProgramFromFile(ALLOT_PROGRAM_ID, SO);
  setTime(svm, T0);
  const relayer = Keypair.generate(), student = Keypair.generate(), mintAuth = Keypair.generate(), mint = Keypair.generate();
  const sponsors = [Keypair.generate(), Keypair.generate(), Keypair.generate(), Keypair.generate()];
  for (const k of [relayer, mintAuth, ...sponsors]) svm.airdrop(k.publicKey, BigInt(10 * LAMPORTS_PER_SOL));
  const rent = Number(svm.minimumBalanceForRentExemption(BigInt(MINT_SIZE)));
  must(send(svm, [SystemProgram.createAccount({ fromPubkey: mintAuth.publicKey, newAccountPubkey: mint.publicKey, lamports: rent, space: MINT_SIZE, programId: TOKEN_PROGRAM_ID }), createInitializeMint2Instruction(mint.publicKey, 6, mintAuth.publicKey, null)], mintAuth, [mint]));
  for (const s of sponsors) {
    const ata = getAssociatedTokenAddressSync(mint.publicKey, s.publicKey);
    must(send(svm, [createAssociatedTokenAccountIdempotentInstruction(mintAuth.publicKey, ata, s.publicKey, mint.publicKey), createMintToInstruction(mint.publicKey, ata, mintAuth.publicKey, USDC(1000))], mintAuth));
  }
  return { svm, relayer, student, mintAuth, mint: mint.publicKey, sponsors };
}

function setTime(svm: LiteSVM, ts: bigint) {
  const c = svm.getClock();
  svm.setClock(new Clock(c.slot + 1n, c.epochStartTimestamp, c.epoch, c.leaderScheduleEpoch, ts));
}

function send(svm: LiteSVM, ixs: TransactionInstruction[], payer: Keypair, signers: Keypair[] = []): Result {
  const tx = new Transaction().add(...ixs);
  tx.recentBlockhash = svm.latestBlockhash();
  tx.feePayer = payer.publicKey;
  tx.sign(payer, ...signers);
  const r = svm.sendTransaction(tx);
  svm.expireBlockhash();
  const meta = "meta" in r && typeof (r as any).err === "function" ? (r as any).meta() : r;
  const logs: string[] = meta.logs();
  const failed = typeof (r as any).err === "function";
  const m = logs.join("\n").match(/Error Number: (\d+)/);
  return { ok: !failed, logs, cu: meta.computeUnitsConsumed(), code: m ? Number(m[1]) : undefined };
}

function must(r: Result) { assert.ok(r.ok, r.logs.slice(-6).join("\n")); return r; }
function refused(r: Result, code?: number) {
  assert.equal(r.ok, false, "expected refusal");
  if (code !== undefined) assert.equal(r.code, code, r.logs.slice(-4).join("\n"));
}
const tokens = (svm: LiteSVM, owner: PublicKey, mint: PublicKey) => {
  const a = svm.getAccount(getAssociatedTokenAddressSync(mint, owner, true));
  return a ? AccountLayout.decode(Buffer.from(a.data)).amount : null;
};
const lamports = (svm: LiteSVM, pk: PublicKey) => Number(svm.getBalance(pk) ?? 0n);

function createPlan(env: ReturnType<typeof setup>, opts: Partial<{ id: number; periods: number; weekly: bigint; start: bigint; periodSecs: number }> = {}) {
  const { svm, relayer, student, mint } = env;
  const id = opts.id ?? 1;
  const r = send(svm, [createScheduleIx({ payer: relayer.publicKey, recipient: student.publicKey, mint, scheduleId: id, amountPerPeriod: opts.weekly ?? USDC(10), startTs: Number(opts.start ?? T0 + 100n), periodSecs: opts.periodSecs ?? WEEK, periods: opts.periods ?? 4 })], relayer, [student]);
  return { r, schedule: findSchedulePda(student.publicKey, id) };
}
const read = (env: ReturnType<typeof setup>, schedule: PublicKey) => decodeSchedule(env.svm.getAccount(schedule)!.data, schedule);
const fund = (env: ReturnType<typeof setup>, schedule: PublicKey, sponsor: Keypair, first: number, count: number) =>
  send(env.svm, [fundIx({ funder: sponsor.publicKey, schedule, mint: env.mint, firstPeriod: first, count })], sponsor);
const release = (env: ReturnType<typeof setup>, schedule: PublicKey, caller: Keypair) =>
  send(env.svm, [releaseIx({ schedule, mint: env.mint, recipient: env.student.publicKey })], caller);

test("a student with no SOL creates a plan; the relayer pays rent", () => {
  const env = setup();
  const { r, schedule } = createPlan(env);
  must(r);
  const s = read(env, schedule);
  assert.equal(s.periods, 4);
  assert.equal(s.recipient.toBase58(), env.student.publicKey.toBase58());
  assert.equal(s.rentPayer.toBase58(), env.relayer.publicKey.toBase58());
  assert.equal(lamports(env.svm, env.student.publicKey), 0);
  assert.equal(tokens(env.svm, env.student.publicKey, env.mint), 0n, "student token account exists from the start");
  console.log(`  rent: schedule ${lamports(env.svm, schedule) / 1e9} SOL, vault ${lamports(env.svm, vaultAddress(schedule, env.mint)) / 1e9} SOL; create used ${r.cu} CU`);
});

test("three sponsors prepay different weeks; overlaps and out-of-range are refused and move nothing", () => {
  const env = setup();
  const { schedule } = createPlan(env);
  const [a, b, c, d] = env.sponsors;
  const f = must(fund(env, schedule, a, 0, 2));
  must(fund(env, schedule, b, 2, 1));
  must(fund(env, schedule, c, 3, 1));
  const before = tokens(env.svm, d.publicKey, env.mint);
  refused(fund(env, schedule, d, 1, 1), 6005);
  refused(fund(env, schedule, d, 2, 2), 6005);
  refused(fund(env, schedule, d, 3, 2), 6004);
  refused(fund(env, schedule, d, 0, 0), 6000);
  assert.equal(tokens(env.svm, d.publicKey, env.mint), before);
  const s = read(env, schedule);
  assert.equal(s.fundedMask, 0b1111);
  assert.equal(tokens(env.svm, schedule, env.mint), USDC(40));
  assert.deepEqual(s.funders.map((p) => p.toBase58()), [a, a, b, c].map((k) => k.publicKey.toBase58()));
  console.log(`  fund used ${f.cu} CU`);
});

test("two sponsors race for the same week: exactly one is charged", () => {
  const env = setup();
  const { schedule } = createPlan(env);
  const [a, b] = env.sponsors;
  const balA = tokens(env.svm, a.publicKey, env.mint)!, balB = tokens(env.svm, b.publicKey, env.mint)!;
  must(fund(env, schedule, a, 1, 1));
  refused(fund(env, schedule, b, 1, 1), 6005);
  assert.equal(balA - tokens(env.svm, a.publicKey, env.mint)!, USDC(10));
  assert.equal(tokens(env.svm, b.publicKey, env.mint), balB);
});

test("nothing pays out early, nothing pays twice, and a missed week catches up", () => {
  const env = setup();
  const { schedule } = createPlan(env);
  const stranger = env.sponsors[3];
  must(fund(env, schedule, env.sponsors[0], 0, 4));
  refused(release(env, schedule, stranger), 6006);
  setTime(env.svm, T0 + 100n);
  must(release(env, schedule, stranger));
  assert.equal(tokens(env.svm, env.student.publicKey, env.mint), USDC(10));
  refused(release(env, schedule, stranger), 6006);
  setTime(env.svm, T0 + 100n + BigInt(3 * WEEK) - 1n);
  must(release(env, schedule, stranger));
  assert.equal(tokens(env.svm, env.student.publicKey, env.mint), USDC(30), "weeks 2 and 3 arrive together, week 4 not yet");
  setTime(env.svm, T0 + 100n + BigInt(3 * WEEK));
  must(release(env, schedule, stranger));
  assert.equal(tokens(env.svm, env.student.publicKey, env.mint), USDC(40));
  assert.equal(lamports(env.svm, env.student.publicKey), 0, "the student never needed SOL");
});

test("payouts can only go to the student", () => {
  const env = setup();
  const { schedule } = createPlan(env);
  const thief = env.sponsors[3];
  must(fund(env, schedule, env.sponsors[0], 0, 1));
  setTime(env.svm, T0 + 200n);
  must(send(env.svm, [createAssociatedTokenAccountIdempotentInstruction(thief.publicKey, getAssociatedTokenAddressSync(env.mint, thief.publicKey), thief.publicKey, env.mint)], thief));
  refused(send(env.svm, [releaseIx({ schedule, mint: env.mint, recipient: thief.publicKey })], thief), 6012);
  // the vault is owned by the schedule PDA: a direct token transfer signed by anyone else fails
  const drain = createTransferCheckedInstruction(vaultAddress(schedule, env.mint), env.mint, getAssociatedTokenAddressSync(env.mint, thief.publicKey), thief.publicKey, USDC(10), 6);
  refused(send(env.svm, [drain], thief));
  assert.equal(tokens(env.svm, schedule, env.mint), USDC(10));
});

test("a sponsor has no way to take a prepaid week back", () => {
  const env = setup();
  const { schedule } = createPlan(env);
  const [a] = env.sponsors;
  must(fund(env, schedule, a, 0, 2));
  refused(send(env.svm, [closeScheduleIx({ schedule, mint: env.mint, recipient: env.student.publicKey, rentPayer: env.relayer.publicKey })], a), 6007);
  setTime(env.svm, T0 + 100n + BigInt(4 * WEEK));
  refused(send(env.svm, [closeScheduleIx({ schedule, mint: env.mint, recipient: env.student.publicKey, rentPayer: env.relayer.publicKey })], a), 6008);
  refused(send(env.svm, [closeScheduleIx({ schedule, mint: env.mint, recipient: env.student.publicKey, rentPayer: a.publicKey })], a), 6013);
  const ix = fundIx({ funder: a.publicKey, schedule, mint: env.mint, firstPeriod: 0, count: 1 });
  assert.ok(ix.keys.length === 6, "the program has no refund or cancel instruction to call");
});

test("after the last payout the plan closes and the rent goes back to whoever paid it", () => {
  const env = setup();
  const { schedule } = createPlan(env, { periods: 2 });
  must(fund(env, schedule, env.sponsors[0], 0, 2));
  // someone sends tokens straight to the vault; they still end up with the student
  must(send(env.svm, [createTransferCheckedInstruction(getAssociatedTokenAddressSync(env.mint, env.sponsors[1].publicKey), env.mint, vaultAddress(schedule, env.mint), env.sponsors[1].publicKey, USDC(1), 6)], env.sponsors[1]));
  setTime(env.svm, T0 + 100n + BigInt(2 * WEEK));
  const relayerBefore = lamports(env.svm, env.relayer.publicKey);
  const rent = lamports(env.svm, schedule) + lamports(env.svm, vaultAddress(schedule, env.mint));
  must(release(env, schedule, env.sponsors[2]));
  must(send(env.svm, [closeScheduleIx({ schedule, mint: env.mint, recipient: env.student.publicKey, rentPayer: env.relayer.publicKey })], env.sponsors[2]));
  assert.equal(env.svm.getAccount(schedule), null);
  assert.equal(tokens(env.svm, env.student.publicKey, env.mint), USDC(21));
  assert.equal(lamports(env.svm, env.relayer.publicKey) - relayerBefore, rent);
});

test("a missed week can be covered later and pays out at once", () => {
  const env = setup();
  const { schedule } = createPlan(env);
  setTime(env.svm, T0 + 100n + BigInt(WEEK) + 10n);
  assert.deepEqual(periodViews(read(env, schedule), Number(T0) + 100 + WEEK + 10).map((v) => v.state), ["missed", "missed", "unfunded", "unfunded"]);
  must(fund(env, schedule, env.sponsors[0], 0, 2));
  must(release(env, schedule, env.sponsors[0]));
  assert.equal(tokens(env.svm, env.student.publicKey, env.mint), USDC(20));
  const sum = summary(read(env, schedule), Number(T0) + 100 + WEEK + 10);
  assert.equal(sum.paid, USDC(20));
  assert.equal(sum.unfundedFuture, USDC(20));
});

test("bad plans are refused, and a plan needs the student's signature", () => {
  const env = setup();
  const base = { payer: env.relayer.publicKey, recipient: env.student.publicKey, mint: env.mint, amountPerPeriod: USDC(10), startTs: Number(T0) + 100, periodSecs: WEEK };
  refused(send(env.svm, [createScheduleIx({ ...base, scheduleId: 1, periods: 0 })], env.relayer, [env.student]), 6000);
  refused(send(env.svm, [createScheduleIx({ ...base, scheduleId: 2, periods: 27 })], env.relayer, [env.student]), 6000);
  refused(send(env.svm, [createScheduleIx({ ...base, scheduleId: 3, periods: 4, periodSecs: 30 })], env.relayer, [env.student]), 6002);
  refused(send(env.svm, [createScheduleIx({ ...base, scheduleId: 4, periods: 4, amountPerPeriod: 0 })], env.relayer, [env.student]), 6001);
  const unsigned = createScheduleIx({ ...base, scheduleId: 5, periods: 4 });
  unsigned.keys[1].isSigner = false;
  refused(send(env.svm, [unsigned], env.relayer));
});

test("a wrong token or a fake vault is refused", () => {
  const env = setup();
  const { schedule } = createPlan(env);
  const [a] = env.sponsors;
  const other = Keypair.generate();
  const rent = Number(env.svm.minimumBalanceForRentExemption(BigInt(MINT_SIZE)));
  must(send(env.svm, [SystemProgram.createAccount({ fromPubkey: a.publicKey, newAccountPubkey: other.publicKey, lamports: rent, space: MINT_SIZE, programId: TOKEN_PROGRAM_ID }), createInitializeMint2Instruction(other.publicKey, 6, a.publicKey, null)], a, [other]));
  must(send(env.svm, [createAssociatedTokenAccountIdempotentInstruction(a.publicKey, getAssociatedTokenAddressSync(other.publicKey, a.publicKey), a.publicKey, other.publicKey), createMintToInstruction(other.publicKey, getAssociatedTokenAddressSync(other.publicKey, a.publicKey), a.publicKey, USDC(100))], a));
  const wrongMint = fundIx({ funder: a.publicKey, schedule, mint: other.publicKey, firstPeriod: 0, count: 1 });
  wrongMint.keys[4].pubkey = vaultAddress(schedule, env.mint);
  refused(send(env.svm, [wrongMint], a), 6011);
  const fake = fundIx({ funder: a.publicKey, schedule, mint: env.mint, firstPeriod: 0, count: 1 });
  fake.keys[4].pubkey = getAssociatedTokenAddressSync(env.mint, env.sponsors[1].publicKey);
  refused(send(env.svm, [fake], a), 6010);
});

test("a Token-2022 mint is refused when the plan is created", () => {
  const env = setup();
  const m22 = Keypair.generate();
  const rent = Number(env.svm.minimumBalanceForRentExemption(BigInt(MINT_SIZE)));
  must(send(env.svm, [SystemProgram.createAccount({ fromPubkey: env.relayer.publicKey, newAccountPubkey: m22.publicKey, lamports: rent, space: MINT_SIZE, programId: TOKEN_2022_PROGRAM_ID }), createInitializeMint2Instruction(m22.publicKey, 6, env.relayer.publicKey, null, TOKEN_2022_PROGRAM_ID)], env.relayer, [m22]));
  const ix = createScheduleIx({ payer: env.relayer.publicKey, recipient: env.student.publicKey, mint: m22.publicKey, scheduleId: 9, amountPerPeriod: USDC(10), startTs: Number(T0) + 100, periodSecs: WEEK, periods: 4, tokenProgram: TOKEN_2022_PROGRAM_ID });
  refused(send(env.svm, [ix], env.relayer, [env.student]), 6014);
});

test("funds are conserved: vault = funded − paid after every step", () => {
  const env = setup();
  const { schedule } = createPlan(env, { periods: 3 });
  const vault = () => tokens(env.svm, schedule, env.mint)!;
  must(fund(env, schedule, env.sponsors[0], 0, 1));
  must(fund(env, schedule, env.sponsors[1], 1, 2));
  let s = read(env, schedule);
  assert.equal(vault(), s.totalFunded - s.totalReleased);
  setTime(env.svm, T0 + 100n + BigInt(WEEK));
  must(release(env, schedule, env.sponsors[2]));
  s = read(env, schedule);
  assert.equal(vault(), s.totalFunded - s.totalReleased);
  assert.equal(tokens(env.svm, env.student.publicKey, env.mint)! + vault(), USDC(30));
});
