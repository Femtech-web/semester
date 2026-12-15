import { dueSchedules, releaseIx } from "semester-escrow";
import { connection, json, prepare, submit, testUsdc } from "@/lib/server";

export const maxDuration = 60;

// Scheduled by GitHub Actions (every 5 minutes) and Vercel cron (daily). Releases every due week of every plan.
// A duplicate run is harmless: the program refuses a week that was already paid.
// Any failed payout makes the response 500, so a run can't look green when a student wasn't paid.
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) return json({ error: "unauthorized" }, 401);
  const started = Date.now();
  const due = await dueSchedules(connection, testUsdc());
  const releases: { schedule: string; ok: boolean; sig?: string; error?: string }[] = [];
  for (const s of due.slice(0, 20)) {
    if (Date.now() - started > 45_000) break;
    try { releases.push({ schedule: s.address!.toBase58(), ok: true, sig: await submit(await prepare([releaseIx({ schedule: s.address!, mint: s.mint, recipient: s.recipient })])) }); }
    catch (e) { releases.push({ schedule: s.address!.toBase58(), ok: false, error: (e as Error).message.slice(0, 160) }); }
  }
  const remaining = (await dueSchedules(connection, testUsdc()).catch(() => due)).length;
  const failed = releases.filter((r) => !r.ok).length;
  return json({ plansDue: due.length, attempted: releases.length, succeeded: releases.length - failed, failed, remaining, releases }, failed ? 500 : 200);
}
