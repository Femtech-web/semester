import { PublicKey } from "@solana/web3.js";
import { releaseIx, periodViews } from "semester-escrow";
import { json, prepare, submit } from "@/lib/server";
import { loadSchedule } from "@/lib/check";
import { Refusal, fail, pubkey, rateLimit, relayerFloor } from "@/lib/guard";

// The permissionless fallback: anyone can ask for due weeks to be released; the program only ever pays the student.
export async function POST(req: Request) {
  try {
    rateLimit(req, "release");
    await relayerFloor();
    const b = await req.json().catch(() => ({}));
    const address: PublicKey = pubkey(b.schedule, "schedule");
    const s = await loadSchedule(address);
    if (!periodViews(s, Math.floor(Date.now() / 1000)).some((v) => v.state === "ready")) throw new Refusal(409, "Nothing is due yet.");
    return json({ sig: await submit(await prepare([releaseIx({ schedule: address, mint: s.mint, recipient: s.recipient })])) });
  } catch (e) {
    const f = fail(e);
    return json(f.body, f.status);
  }
}
