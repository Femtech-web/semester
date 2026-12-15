import { PublicKey } from "@solana/web3.js";
import { decodeAllotError, decodeSchedule, releaseIx } from "allot-sdk";
import { connection, json, prepare, submit } from "@/lib/server";

// Anyone may trigger a release; the program only ever pays the plan's student.
export async function POST(req: Request) {
  const { schedule } = await req.json();
  try {
    const address = new PublicKey(schedule);
    const info = await connection.getAccountInfo(address);
    if (!info) return json({ error: "Plan not found" }, 404);
    const s = decodeSchedule(info.data);
    const sig = await submit(await prepare([releaseIx({ schedule: address, mint: s.mint, recipient: s.recipient })]));
    return json({ sig });
  } catch (e) {
    const known = decodeAllotError(e);
    return json({ error: known?.message ?? (e as Error).message.slice(0, 200), code: known?.code }, known?.code === 6006 ? 409 : 400);
  }
}
