import { PublicKey } from "@solana/web3.js";
import { getAccount } from "@solana/spl-token";
import { ALLOT_PROGRAM_ID, decodeSchedule, periodViews, summary } from "semester-escrow";
import { connection, coingecko, testUsdc } from "@/lib/server";

export type WeekState = "paid" | "ready" | "prepaid" | "unfunded" | "missed";
export interface PlanData {
  address: string;
  now: number;
  schedule: { recipient: string; amountPerPeriod: string; periods: number; periodSecs: number; startTs: number; planHash: string; vault: string; mint: string; totalFunded: string; totalReleased: string; rentPayer: string };
  weeks: { index: number; startsAt: number; state: WeekState; funder: string | null }[];
  summary: { paid: string; readyNow: string; prepaidFuture: string; unfundedFuture: string; missed: string; weeksFunded: number; endsAt: number };
  vaultBalance: string;
  rate: { rate: number; updatedAt: number } | null;
}

const big = (v: unknown) => (typeof v === "bigint" ? v.toString() : v);

/** Reads a schedule straight from Solana. Only accounts owned by the escrow program, holding the demo's test USDC, count. */
export async function loadPlan(addr: string, currency = "ngn"): Promise<PlanData | null> {
  let address: PublicKey;
  try { address = new PublicKey(addr); } catch { return null; }
  const info = await connection.getAccountInfo(address);
  if (!info || !info.owner.equals(ALLOT_PROGRAM_ID)) return null;
  let s;
  try { s = decodeSchedule(info.data, address); } catch { return null; }
  if (!s.mint.equals(testUsdc())) return null;
  const now = Math.floor(Date.now() / 1000);
  const [vault, rate] = await Promise.all([
    getAccount(connection, s.vault).then((a) => a.amount).catch(() => 0n),
    coingecko().usdcIn(currency).catch(() => null),
  ]);
  const sum = summary(s, now);
  return {
    address: address.toBase58(),
    now,
    schedule: {
      recipient: s.recipient.toBase58(), amountPerPeriod: s.amountPerPeriod.toString(), periods: s.periods, periodSecs: s.periodSecs, startTs: s.startTs,
      planHash: Buffer.from(s.planHash).toString("hex"), vault: s.vault.toBase58(), mint: s.mint.toBase58(), totalFunded: s.totalFunded.toString(), totalReleased: s.totalReleased.toString(), rentPayer: s.rentPayer.toBase58(),
    },
    weeks: periodViews(s, now).map((v) => ({ index: v.index, startsAt: v.startsAt, state: v.state, funder: v.funder?.toBase58() ?? null })),
    summary: Object.fromEntries(Object.entries(sum).map(([k, v]) => [k, big(v)])) as PlanData["summary"],
    vaultBalance: vault.toString(),
    rate,
  };
}
