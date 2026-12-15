import { createScheduleIx, findSchedulePda } from "semester-escrow";
import { weeklyUsdcFor } from "semester-engine";
import { json, prepare, relayer, testUsdc, coingecko } from "@/lib/server";
import { LIMITS, Refusal, fail, int, pubkey, rateLimit, relayerFloor } from "@/lib/guard";
import { CURRENCIES, DEMO_WEEK_SECS, REAL_WEEK_SECS, encodeMeta, planHash, type PlanMeta } from "@/lib/plan";

export async function POST(req: Request) {
  try {
    rateLimit(req, "plan");
    await relayerFloor();
    const b = await req.json().catch(() => ({}));
    const recipient = pubkey(b.recipient, "wallet");
    const currency = String(b.currency || "ngn");
    if (!CURRENCIES.some((c) => c.code === currency)) throw new Refusal(400, "Unsupported currency");
    const name = String(b.name || "").trim().replace(/[^\p{L}\p{N} .'-]/gu, "").slice(0, 24);
    if (!name) throw new Refusal(400, "Add your first name");
    const weeklyLocal = Number(b.weeklyLocal);
    if (!(weeklyLocal > 0) || weeklyLocal > 1e9) throw new Refusal(400, "Enter a weekly amount");
    const weeks = int(b.weeks, "weeks", 1, 26);
    const weekSecs = Number(b.weekSecs) === REAL_WEEK_SECS ? REAL_WEEK_SECS : DEMO_WEEK_SECS;

    const { rate } = await coingecko().usdcIn(currency);
    const weeklyUsdc = weeklyUsdcFor(weeklyLocal, rate);
    if (Number(weeklyUsdc) / 1e6 > LIMITS.maxWeeklyUsdc) throw new Refusal(400, `The public demo allows up to ${LIMITS.maxWeeklyUsdc} USDC a week.`);
    const now = Math.floor(Date.now() / 1000);
    const start = weekSecs === DEMO_WEEK_SECS ? now + 60 : Math.min(now + 60 * 86400, Math.max(now + 60, Math.floor(Number(b.start) || now + 60)));
    const meta: PlanMeta = { v: 1, name, currency, weeklyLocal, rate, weeks, start, weekSecs };
    const scheduleId = BigInt.asUintN(64, BigInt(Date.now()) * 1000n + BigInt(Math.floor(Math.random() * 1000)));
    const ix = createScheduleIx({ payer: relayer().publicKey, recipient, mint: testUsdc(), scheduleId, amountPerPeriod: weeklyUsdc, startTs: start, periodSecs: weekSecs, periods: weeks, planHash: await planHash(meta) });
    return json({ tx: await prepare([ix]), schedule: findSchedulePda(recipient, scheduleId).toBase58(), meta, p: encodeMeta(meta), weeklyUsdc });
  } catch (e) {
    const f = fail(e);
    return json(f.body, f.status);
  }
}
