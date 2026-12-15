import { dueSchedules, releaseIx } from "semester-escrow";
import { connection, json, prepare, submit, testUsdc } from "@/lib/server";

export const maxDuration = 60;

// Scheduled by vercel.json. Releases every due week for every plan, no browser involved.
// Safe to run twice: the program refuses a week that was already paid.
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) return json({ error: "unauthorized" }, 401);
  const due = await dueSchedules(connection, testUsdc());
  const results: { schedule: string; sig?: string; error?: string }[] = [];
  for (const s of due.slice(0, 25)) {
    try {
      results.push({ schedule: s.address!.toBase58(), sig: await submit(await prepare([releaseIx({ schedule: s.address!, mint: s.mint, recipient: s.recipient })])) });
    } catch (e) {
      results.push({ schedule: s.address!.toBase58(), error: (e as Error).message.slice(0, 120) });
    }
  }
  return json({ checked: due.length, results });
}
