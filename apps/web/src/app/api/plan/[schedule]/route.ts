import { json } from "@/lib/server";
import { loadPlan } from "@/lib/planData";

export async function GET(req: Request, { params }: { params: Promise<{ schedule: string }> }) {
  const { schedule } = await params;
  const c = new URL(req.url).searchParams.get("c") || "ngn";
  try {
    const plan = await loadPlan(schedule, /^[a-z]{3}$/.test(c) ? c : "ngn");
    return plan ? json(plan) : json({ error: "That isn't a Semester plan on devnet." }, 404);
  } catch {
    return json({ error: "Couldn't reach Solana devnet. Try again in a moment." }, 502);
  }
}
