import { PublicKey } from "@solana/web3.js";
import { createScheduleIx, findSchedulePda } from "allot-sdk";
import { weeklyUsdcFor } from "semester-engine";
import { json, prepare, relayer, testUsdc, coingecko } from "@/lib/server";
import { CURRENCIES, DEMO_WEEK_SECS, REAL_WEEK_SECS, encodeMeta, planHash, type PlanMeta } from "@/lib/plan";

export async function POST(req: Request) {
  const body = await req.json();
  const recipient = new PublicKey(body.recipient);
  const currency = String(body.currency || "ngn");
  const weeklyLocal = Number(body.weeklyLocal);
  const weeks = Math.round(Number(body.weeks));
  const weekSecs = body.weekSecs === REAL_WEEK_SECS ? REAL_WEEK_SECS : DEMO_WEEK_SECS;
  const name = String(body.name || "").trim().slice(0, 24);
  if (!name || !CURRENCIES.some((c) => c.code === currency) || !(weeklyLocal > 0) || weeks < 1 || weeks > 26) return json({ error: "Check the name, amount and number of weeks (1 to 26)." }, 400);

  const { rate } = await coingecko().usdcIn(currency);
  const now = Math.floor(Date.now() / 1000);
  const start = weekSecs === DEMO_WEEK_SECS ? now + 60 : Math.max(now + 60, Math.floor(Number(body.start) || now + 60));
  const meta: PlanMeta = { v: 1, name, currency, weeklyLocal, rate, weeks, start, weekSecs };
  const weeklyUsdc = weeklyUsdcFor(weeklyLocal, rate);
  const scheduleId = BigInt.asUintN(64, BigInt(Date.now()) * 1000n + BigInt(Math.floor(Math.random() * 1000)));
  const ix = createScheduleIx({
    payer: relayer().publicKey, recipient, mint: testUsdc(), scheduleId, amountPerPeriod: weeklyUsdc,
    startTs: start, periodSecs: weekSecs, periods: weeks, planHash: await planHash(meta),
  });
  return json({ tx: await prepare([ix]), schedule: findSchedulePda(recipient, scheduleId).toBase58(), meta, p: encodeMeta(meta), weeklyUsdc });
}
