import { createAssociatedTokenAccountIdempotentInstruction, createMintToInstruction, getAssociatedTokenAddressSync } from "@solana/spl-token";
import { fundIx } from "semester-escrow";
import { json, mintAuthority, prepare, relayer, testUsdc } from "@/lib/server";
import { runCheck } from "@/lib/check";
import { LIMITS, fail, int, pubkey, rateLimit, relayerFloor } from "@/lib/guard";
import { decodeMeta } from "@/lib/plan";

// Devnet has no Jupiter liquidity, so the sponsor's side settles in test USDC:
// exactly the weeks the live mainnet check approved, an amount the live quote guarantees.
export async function POST(req: Request) {
  try {
    rateLimit(req, "sponsor");
    await relayerFloor();
    const b = await req.json().catch(() => ({}));
    const schedule = pubkey(b.schedule, "schedule"), funder = pubkey(b.funder, "wallet"), mint = pubkey(b.mint, "token");
    const firstPeriod = int(b.firstPeriod, "first week", 0, 25);
    const { check, schedule: s } = await runCheck(schedule, mint, firstPeriod, int(b.weeks, "weeks", 1, LIMITS.maxWeeksPerSponsorship), decodeMeta(b.p));
    if (check.verdict === "refuse" || check.weeks < 1) return json({ error: check.reasons[0], check }, 422);
    if (Number(s.amountPerPeriod) / 1e6 > LIMITS.maxWeeklyUsdc) return json({ error: "This plan's weekly amount is above the public demo's limit." }, 400);
    // the sponsor approved a specific number of weeks; if the market moved, they approve again
    if (b.expectWeeks !== undefined && Number(b.expectWeeks) !== check.weeks) return json({ changed: true, check, error: `The market moved: this now covers ${check.weeks} week(s), not ${b.expectWeeks}.` }, 409);
    const usdc = testUsdc(), ata = getAssociatedTokenAddressSync(usdc, funder);
    const amount = s.amountPerPeriod * BigInt(check.weeks);
    const tx = await prepare([
      createAssociatedTokenAccountIdempotentInstruction(relayer().publicKey, ata, funder, usdc),
      createMintToInstruction(usdc, ata, mintAuthority().publicKey, amount),
      fundIx({ funder, schedule, mint: usdc, firstPeriod, count: check.weeks }),
    ], [mintAuthority()]);
    return json({ tx, settled: { firstPeriod, weeks: check.weeks, amount: amount.toString(), verdict: check.verdict, guaranteedUsdc: check.guaranteedUsdc.toString(), marketCostPct: check.marketCostPct, route: check.quote?.route ?? null, slot: (check.quote?.raw as { contextSlot?: number })?.contextSlot ?? null } });
  } catch (e) {
    const f = fail(e);
    return json(f.body, f.status);
  }
}
