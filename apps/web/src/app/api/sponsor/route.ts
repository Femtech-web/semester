import { PublicKey } from "@solana/web3.js";
import { createAssociatedTokenAccountIdempotentInstruction, createMintToInstruction, getAssociatedTokenAddressSync } from "@solana/spl-token";
import { fundIx } from "allot-sdk";
import { json, mintAuthority, prepare, relayer, testUsdc } from "@/lib/server";
import { runCheck } from "@/lib/check";

// Devnet has no Jupiter liquidity, so the sponsor's side settles in test dollars:
// exactly the weeks the live mainnet check approved, an amount the live quote guarantees.
export async function POST(req: Request) {
  const { schedule, funder, mint, firstPeriod, weeks } = await req.json();
  try {
    const { check, schedule: s } = await runCheck(schedule, mint, Number(firstPeriod), Number(weeks));
    if (check.verdict === "refuse" || check.weeks < 1) return json({ error: check.reasons[0], check }, 422);
    const who = new PublicKey(funder), usdc = testUsdc(), ata = getAssociatedTokenAddressSync(usdc, who);
    const needed = s.amountPerPeriod * BigInt(check.weeks);
    const ixs = [
      createAssociatedTokenAccountIdempotentInstruction(relayer().publicKey, ata, who, usdc),
      createMintToInstruction(usdc, ata, mintAuthority().publicKey, needed),
      fundIx({ funder: who, schedule: new PublicKey(schedule), mint: usdc, firstPeriod: Number(firstPeriod), count: check.weeks }),
    ];
    return json({ tx: await prepare(ixs, [mintAuthority()]), weeks: check.weeks, verdict: check.verdict, needed });
  } catch (e) {
    return json({ error: (e as Error).message }, 400);
  }
}
