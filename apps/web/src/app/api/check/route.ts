import { json } from "@/lib/server";
import { runCheck } from "@/lib/check";
import { LIMITS, fail, int, pubkey, rateLimit } from "@/lib/guard";
import { decodeMeta } from "@/lib/plan";

export async function POST(req: Request) {
  try {
    rateLimit(req, "check");
    const b = await req.json().catch(() => ({}));
    const { check, checkedAt } = await runCheck(pubkey(b.schedule, "schedule"), pubkey(b.mint, "token"), int(b.firstPeriod, "first week", 0, 25), int(b.weeks, "weeks", 1, LIMITS.maxWeeksPerSponsorship), decodeMeta(b.p));
    const q = check.quote;
    return json({ ...check, checkedAt, quote: q ? { route: q.route, inAmount: q.inAmount, outAmount: q.outAmount, minOut: q.minOut, priceImpactPct: q.priceImpactPct, slot: (q.raw as { contextSlot?: number })?.contextSlot } : null });
  } catch (e) {
    const f = fail(e);
    return json(f.body, f.status);
  }
}
