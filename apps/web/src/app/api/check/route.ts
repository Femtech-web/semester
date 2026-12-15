import { json } from "@/lib/server";
import { runCheck } from "@/lib/check";

export async function POST(req: Request) {
  const { schedule, mint, firstPeriod, weeks } = await req.json();
  try {
    const { check, checkedAt } = await runCheck(schedule, mint, Number(firstPeriod), Number(weeks));
    const q = check.quote;
    return json({ ...check, checkedAt, quote: q ? { route: q.route, inAmount: q.inAmount, outAmount: q.outAmount, minOut: q.minOut, priceImpactPct: q.priceImpactPct, slot: (q.raw as { contextSlot?: number })?.contextSlot } : null });
  } catch (e) {
    return json({ error: (e as Error).message }, 400);
  }
}
