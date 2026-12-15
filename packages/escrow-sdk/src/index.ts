import {
  AddressLookupTableAccount,
  ComputeBudgetProgram,
  Connection,
  PublicKey,
  SystemProgram,
  TransactionInstruction,
  TransactionMessage,
  VersionedTransaction,
} from "@solana/web3.js";
import {
  ASSOCIATED_TOKEN_PROGRAM_ID,
  TOKEN_PROGRAM_ID,
  getAssociatedTokenAddressSync,
} from "@solana/spl-token";

export const ALLOT_PROGRAM_ID = new PublicKey("CrrpK5kqadSLkCbfasPjDAJfxFi4qvusedyLJd1hk63v");
export const SCHEDULE_SEED = Buffer.from("schedule");
export const MAX_PERIODS = 26;
export const SCHEDULE_SIZE = 1059;

const DISC = {
  createSchedule: [200, 176, 213, 214, 210, 121, 35, 225],
  fund: [218, 188, 111, 221, 152, 113, 174, 7],
  release: [253, 249, 15, 206, 28, 127, 193, 241],
  closeSchedule: [61, 207, 168, 139, 106, 172, 225, 12],
  schedule: [217, 243, 116, 56, 73, 82, 207, 51],
};

export const ALLOT_ERRORS: Record<number, { name: string; message: string }> = {
  6000: { name: "InvalidPeriods", message: "A schedule has 1 to 26 periods" },
  6001: { name: "InvalidAmount", message: "The amount per period must be above zero" },
  6002: { name: "InvalidPeriodLength", message: "A period lasts between 1 minute and 31 days" },
  6003: { name: "InvalidStart", message: "The start time is invalid" },
  6004: { name: "PeriodOutOfRange", message: "That period is outside the schedule" },
  6005: { name: "AlreadyFunded", message: "That period is already funded" },
  6006: { name: "NothingDue", message: "Nothing is due yet" },
  6007: { name: "NotEnded", message: "The schedule hasn't ended" },
  6008: { name: "Outstanding", message: "Funded periods are still waiting to be paid" },
  6009: { name: "MathOverflow", message: "Amount overflow" },
  6010: { name: "WrongVault", message: "Wrong vault for this schedule" },
  6011: { name: "WrongMint", message: "Wrong mint for this schedule" },
  6012: { name: "WrongRecipientAccount", message: "Payouts go only to the recipient's own token account" },
  6013: { name: "WrongRentPayer", message: "Rent goes back only to whoever paid it" },
  6014: { name: "UnsupportedMint", message: "Only classic SPL Token mints are supported" },
  6015: { name: "AccountingMismatch", message: "A transfer didn't move exactly the expected amount" },
};

const u8 = (n: number) => Buffer.from([n]);
const u64 = (n: bigint | number) => { const b = Buffer.alloc(8); b.writeBigUInt64LE(BigInt(n)); return b; };
const i64 = (n: bigint | number) => { const b = Buffer.alloc(8); b.writeBigInt64LE(BigInt(n)); return b; };

export function findSchedulePda(recipient: PublicKey, scheduleId: bigint | number, programId = ALLOT_PROGRAM_ID): PublicKey {
  return PublicKey.findProgramAddressSync([SCHEDULE_SEED, recipient.toBuffer(), u64(scheduleId)], programId)[0];
}

export function vaultAddress(schedule: PublicKey, mint: PublicKey, tokenProgram = TOKEN_PROGRAM_ID): PublicKey {
  return getAssociatedTokenAddressSync(mint, schedule, true, tokenProgram);
}

export interface CreateScheduleArgs {
  payer: PublicKey;
  recipient: PublicKey;
  mint: PublicKey;
  scheduleId: bigint | number;
  amountPerPeriod: bigint | number;
  startTs: number;
  periodSecs: number;
  periods: number;
  planHash?: Uint8Array;
  tokenProgram?: PublicKey;
  programId?: PublicKey;
}

export function createScheduleIx(a: CreateScheduleArgs): TransactionInstruction {
  const programId = a.programId ?? ALLOT_PROGRAM_ID;
  const tokenProgram = a.tokenProgram ?? TOKEN_PROGRAM_ID;
  const schedule = findSchedulePda(a.recipient, a.scheduleId, programId);
  const planHash = Buffer.alloc(32);
  if (a.planHash) Buffer.from(a.planHash).copy(planHash);
  return new TransactionInstruction({
    programId,
    keys: [
      { pubkey: a.payer, isSigner: true, isWritable: true },
      { pubkey: a.recipient, isSigner: true, isWritable: false },
      { pubkey: a.mint, isSigner: false, isWritable: false },
      { pubkey: schedule, isSigner: false, isWritable: true },
      { pubkey: vaultAddress(schedule, a.mint, tokenProgram), isSigner: false, isWritable: true },
      { pubkey: getAssociatedTokenAddressSync(a.mint, a.recipient, false, tokenProgram), isSigner: false, isWritable: true },
      { pubkey: tokenProgram, isSigner: false, isWritable: false },
      { pubkey: ASSOCIATED_TOKEN_PROGRAM_ID, isSigner: false, isWritable: false },
      { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
    ],
    data: Buffer.concat([
      Buffer.from(DISC.createSchedule),
      u64(a.scheduleId),
      u64(a.amountPerPeriod),
      i64(a.startTs),
      i64(a.periodSecs),
      u8(a.periods),
      planHash,
    ]),
  });
}

export interface FundArgs {
  funder: PublicKey;
  schedule: PublicKey;
  mint: PublicKey;
  firstPeriod: number;
  count: number;
  funderToken?: PublicKey;
  tokenProgram?: PublicKey;
  programId?: PublicKey;
}

export function fundIx(a: FundArgs): TransactionInstruction {
  const tokenProgram = a.tokenProgram ?? TOKEN_PROGRAM_ID;
  return new TransactionInstruction({
    programId: a.programId ?? ALLOT_PROGRAM_ID,
    keys: [
      { pubkey: a.funder, isSigner: true, isWritable: false },
      { pubkey: a.schedule, isSigner: false, isWritable: true },
      { pubkey: a.mint, isSigner: false, isWritable: false },
      { pubkey: a.funderToken ?? getAssociatedTokenAddressSync(a.mint, a.funder, false, tokenProgram), isSigner: false, isWritable: true },
      { pubkey: vaultAddress(a.schedule, a.mint, tokenProgram), isSigner: false, isWritable: true },
      { pubkey: tokenProgram, isSigner: false, isWritable: false },
    ],
    data: Buffer.concat([Buffer.from(DISC.fund), u8(a.firstPeriod), u8(a.count)]),
  });
}

export interface ReleaseArgs {
  schedule: PublicKey;
  mint: PublicKey;
  recipient: PublicKey;
  tokenProgram?: PublicKey;
  programId?: PublicKey;
}

export function releaseIx(a: ReleaseArgs): TransactionInstruction {
  const tokenProgram = a.tokenProgram ?? TOKEN_PROGRAM_ID;
  return new TransactionInstruction({
    programId: a.programId ?? ALLOT_PROGRAM_ID,
    keys: [
      { pubkey: a.schedule, isSigner: false, isWritable: true },
      { pubkey: a.mint, isSigner: false, isWritable: false },
      { pubkey: vaultAddress(a.schedule, a.mint, tokenProgram), isSigner: false, isWritable: true },
      { pubkey: getAssociatedTokenAddressSync(a.mint, a.recipient, false, tokenProgram), isSigner: false, isWritable: true },
      { pubkey: tokenProgram, isSigner: false, isWritable: false },
    ],
    data: Buffer.from(DISC.release),
  });
}

export function closeScheduleIx(a: ReleaseArgs & { rentPayer: PublicKey }): TransactionInstruction {
  const tokenProgram = a.tokenProgram ?? TOKEN_PROGRAM_ID;
  return new TransactionInstruction({
    programId: a.programId ?? ALLOT_PROGRAM_ID,
    keys: [
      { pubkey: a.schedule, isSigner: false, isWritable: true },
      { pubkey: a.rentPayer, isSigner: false, isWritable: true },
      { pubkey: a.mint, isSigner: false, isWritable: false },
      { pubkey: vaultAddress(a.schedule, a.mint, tokenProgram), isSigner: false, isWritable: true },
      { pubkey: getAssociatedTokenAddressSync(a.mint, a.recipient, false, tokenProgram), isSigner: false, isWritable: true },
      { pubkey: tokenProgram, isSigner: false, isWritable: false },
    ],
    data: Buffer.from(DISC.closeSchedule),
  });
}

export interface Schedule {
  address?: PublicKey;
  version: number;
  bump: number;
  periods: number;
  scheduleId: bigint;
  recipient: PublicKey;
  rentPayer: PublicKey;
  mint: PublicKey;
  vault: PublicKey;
  amountPerPeriod: bigint;
  startTs: number;
  periodSecs: number;
  fundedMask: number;
  releasedMask: number;
  totalFunded: bigint;
  totalReleased: bigint;
  planHash: Uint8Array;
  funders: PublicKey[];
}

export function decodeSchedule(data: Uint8Array, address?: PublicKey): Schedule {
  const b = Buffer.from(data);
  if (b.length < SCHEDULE_SIZE || !b.subarray(0, 8).equals(Buffer.from(DISC.schedule))) throw new Error("not an Allot schedule account");
  const pk = (o: number) => new PublicKey(b.subarray(o, o + 32));
  const periods = b[10];
  return {
    address,
    version: b[8],
    bump: b[9],
    periods,
    scheduleId: b.readBigUInt64LE(11),
    recipient: pk(19),
    rentPayer: pk(51),
    mint: pk(83),
    vault: pk(115),
    amountPerPeriod: b.readBigUInt64LE(147),
    startTs: Number(b.readBigInt64LE(155)),
    periodSecs: Number(b.readBigInt64LE(163)),
    fundedMask: b.readUInt32LE(171),
    releasedMask: b.readUInt32LE(175),
    totalFunded: b.readBigUInt64LE(179),
    totalReleased: b.readBigUInt64LE(187),
    planHash: new Uint8Array(b.subarray(195, 227)),
    funders: Array.from({ length: periods }, (_, i) => pk(227 + 32 * i)),
  };
}

export async function fetchSchedule(connection: Connection, address: PublicKey): Promise<Schedule | null> {
  const info = await connection.getAccountInfo(address);
  return info ? decodeSchedule(info.data, address) : null;
}

export type PeriodState = "paid" | "ready" | "prepaid" | "unfunded" | "missed";

export interface PeriodView {
  index: number;
  startsAt: number;
  state: PeriodState;
  funder: PublicKey | null;
}

/**
 * paid: released to the recipient. ready: funded and started, waiting for release.
 * prepaid: funded, starts later. unfunded: not funded yet, starts later. missed: started with no funding.
 */
export function periodViews(s: Schedule, now: number): PeriodView[] {
  return Array.from({ length: s.periods }, (_, i) => {
    const startsAt = s.startTs + i * s.periodSecs;
    const funded = (s.fundedMask >>> i) & 1;
    const released = (s.releasedMask >>> i) & 1;
    const started = now >= startsAt;
    const state: PeriodState = released ? "paid" : funded ? (started ? "ready" : "prepaid") : started ? "missed" : "unfunded";
    return { index: i, startsAt, state, funder: funded ? s.funders[i] : null };
  });
}

export function summary(s: Schedule, now: number) {
  const views = periodViews(s, now);
  const count = (st: PeriodState) => views.filter((v) => v.state === st).length;
  const amt = (n: number) => s.amountPerPeriod * BigInt(n);
  return {
    paid: amt(count("paid")),
    readyNow: amt(count("ready")),
    prepaidFuture: amt(count("prepaid")),
    unfundedFuture: amt(count("unfunded")),
    missed: amt(count("missed")),
    weeksFunded: views.filter((v) => v.funder).length,
    firstOpenPeriod: views.find((v) => v.state === "unfunded")?.index ?? null,
    endsAt: s.startTs + s.periods * s.periodSecs,
  };
}

/** Longest run of consecutive unfunded future periods starting at or after `from`. */
export function openRun(s: Schedule, now: number, from = 0): { first: number; count: number } | null {
  const views = periodViews(s, now);
  const first = views.findIndex((v, i) => i >= from && v.state === "unfunded");
  if (first < 0) return null;
  let count = 0;
  while (first + count < views.length && views[first + count].state === "unfunded") count++;
  return { first, count };
}

export function decodeAllotError(err: unknown): { code: number; name: string; message: string } | null {
  const text = typeof err === "string" ? err : JSON.stringify(err ?? "") + String((err as Error)?.message ?? "");
  const m = text.match(/"Custom":(\d+)/) || text.match(/custom program error: 0x([0-9a-f]+)/i);
  if (!m) return null;
  const code = m[0].includes("0x") ? parseInt(m[1], 16) : Number(m[1]);
  const e = ALLOT_ERRORS[code];
  return e ? { code, ...e } : null;
}

export interface JupiterInstruction {
  programId: string;
  accounts: { pubkey: string; isSigner: boolean; isWritable: boolean }[];
  data: string;
}

export interface JupiterSwapInstructions {
  setupInstructions?: JupiterInstruction[];
  swapInstruction: JupiterInstruction;
  cleanupInstruction?: JupiterInstruction | null;
  addressLookupTableAddresses?: string[];
}

export const jupiterIx = (i: JupiterInstruction) =>
  new TransactionInstruction({
    programId: new PublicKey(i.programId),
    keys: i.accounts.map((a) => ({ pubkey: new PublicKey(a.pubkey), isSigner: a.isSigner, isWritable: a.isWritable })),
    data: Buffer.from(i.data, "base64"),
  });

/**
 * One transaction: optional Jupiter swap into the schedule's mint, then `fund`.
 * If the swap returns less than the quote's minimum, or the weeks were taken a
 * moment earlier, the whole transaction fails and nothing moves.
 */
export async function composeFundTransaction(
  connection: Connection,
  p: { payer: PublicKey; fund: TransactionInstruction; swap?: JupiterSwapInstructions; computeUnits?: number; microLamports?: number }
): Promise<VersionedTransaction> {
  const ixs: TransactionInstruction[] = [ComputeBudgetProgram.setComputeUnitLimit({ units: p.computeUnits ?? 400_000 })];
  if (p.microLamports) ixs.push(ComputeBudgetProgram.setComputeUnitPrice({ microLamports: p.microLamports }));
  if (p.swap) {
    ixs.push(...(p.swap.setupInstructions ?? []).map(jupiterIx), jupiterIx(p.swap.swapInstruction));
    if (p.swap.cleanupInstruction) ixs.push(jupiterIx(p.swap.cleanupInstruction));
  }
  ixs.push(p.fund);
  const alts: AddressLookupTableAccount[] = [];
  for (const a of p.swap?.addressLookupTableAddresses ?? []) {
    const t = (await connection.getAddressLookupTable(new PublicKey(a))).value;
    if (t) alts.push(t);
  }
  const { blockhash } = await connection.getLatestBlockhash();
  return new VersionedTransaction(new TransactionMessage({ payerKey: p.payer, recentBlockhash: blockhash, instructions: ixs }).compileToV0Message(alts));
}

/**
 * Every schedule for `mint` with at least one funded, started, unpaid period.
 * A keeper releases these; the program rejects anything not yet due, so a duplicate or racing keeper costs nothing but a failed simulation.
 */
export async function dueSchedules(connection: Connection, mint: PublicKey, now = Math.floor(Date.now() / 1000), programId = ALLOT_PROGRAM_ID): Promise<Schedule[]> {
  const accounts = await connection.getProgramAccounts(programId, {
    filters: [{ dataSize: SCHEDULE_SIZE }, { memcmp: { offset: 83, bytes: mint.toBase58() } }],
  });
  return accounts
    .map((a) => decodeSchedule(a.account.data, a.pubkey))
    .filter((s) => periodViews(s, now).some((v) => v.state === "ready"));
}
