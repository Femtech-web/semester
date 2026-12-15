import { createHash } from "node:crypto";
import { Keypair } from "@solana/web3.js";
import { ALLOT_PROGRAM_ID, SCHEDULE_SIZE, createScheduleIx, decodeSchedule, findSchedulePda, openRun } from "semester-escrow";
import { weeklyUsdcFor } from "semester-engine";
import { connection, coingecko, json, prepare, relayer, submit, testUsdc } from "@/lib/server";
import { fail, rateLimit, relayerFloor } from "@/lib/guard";
import { REAL_WEEK_SECS, encodeMeta, planHash, type PlanMeta } from "@/lib/plan";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

// A renewable judge demo: sends visitors to the newest demo semester that still has open weeks, and opens a
// new one only when every demo semester is fully prepaid. New plans therefore follow real sponsorships, which
// are rate-limited, rather than page visits. The demo student's key is derived from the relayer's on the server.
const TAG = 0xden;
const WEEKS = 12, WEEKLY_NGN = 25_000;
const student = () => Keypair.fromSeed(createHash("sha256").update("semester-demo-student").update(relayer().secretKey).digest());

// the schedule id carries the rate, so the plan's link can be rebuilt from chain data alone
const idFor = (rateCents: number, now: number) => (TAG << 56n) | (BigInt(rateCents) << 32n) | BigInt(now >>> 0);
const metaOf = (s: ReturnType<typeof decodeSchedule>): PlanMeta | null => {
  if (s.scheduleId >> 56n !== TAG) return null;
  return { v: 1, name: "Tolu", currency: "ngn", weeklyLocal: WEEKLY_NGN, rate: Number((s.scheduleId >> 32n) & 0xffffffn) / 100, weeks: s.periods, start: s.startTs, weekSecs: s.periodSecs };
};
const go = (req: Request, address: string, meta: PlanMeta) => Response.redirect(new URL(`/s/${address}?p=${encodeMeta(meta)}`, req.url), 303);

export async function GET(req: Request) {
  try {
    const now = Math.floor(Date.now() / 1000);
    const me = student().publicKey;
    const accounts = await connection.getProgramAccounts(ALLOT_PROGRAM_ID, { filters: [{ dataSize: SCHEDULE_SIZE }, { memcmp: { offset: 19, bytes: me.toBase58() } }, { memcmp: { offset: 83, bytes: testUsdc().toBase58() } }] });
    const open = accounts
      .map((a) => ({ address: a.pubkey.toBase58(), s: decodeSchedule(a.account.data, a.pubkey) }))
      .filter(({ s }) => metaOf(s) && (openRun(s, now)?.count ?? 0) >= 2)
      .sort((a, b) => b.s.startTs - a.s.startTs)[0];
    if (open) return go(req, open.address, metaOf(open.s)!);

    rateLimit(req, "demo");
    await relayerFloor();
    const rate = Math.round((await coingecko().usdcIn("ngn")).rate * 100) / 100;
    const start = now + 3600;
    const scheduleId = idFor(Math.round(rate * 100), now);
    const meta = metaOf({ scheduleId, startTs: start, periods: WEEKS, periodSecs: REAL_WEEK_SECS } as ReturnType<typeof decodeSchedule>)!;
    const ix = createScheduleIx({ payer: relayer().publicKey, recipient: me, mint: testUsdc(), scheduleId, amountPerPeriod: weeklyUsdcFor(WEEKLY_NGN, rate), startTs: start, periodSecs: REAL_WEEK_SECS, periods: WEEKS, planHash: await planHash(meta) });
    await submit(await prepare([ix], [student()]));
    return go(req, findSchedulePda(me, scheduleId).toBase58(), meta);
  } catch (e) {
    const f = fail(e);
    return json(f.body, f.status);
  }
}
