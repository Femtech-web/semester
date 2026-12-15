import { PublicKey } from "@solana/web3.js";
import { ConfigError, connection, relayer } from "@/lib/server";
import { canonical, type PlanMeta } from "@/lib/plan";
import { createHash } from "node:crypto";

// Public demo limits. Per-instance memory: on serverless each warm instance keeps its own counters,
// so the relayer floor below is the backstop that can't be exceeded.
export const LIMITS = {
  perIpPerHour: { plan: 6, sponsor: 20, check: 60, release: 30, submit: 40, demo: 3, cashout: 60 },
  globalPerHour: { plan: 60, sponsor: 200, demo: 10 },
  maxWeeksPerSponsorship: 8,
  maxWeeklyUsdc: 500,
  relayerFloorSol: 0.3,
};

const hits = new Map<string, number[]>();
function take(key: string, max: number) {
  const now = Date.now(), hour = 3_600_000;
  const list = (hits.get(key) ?? []).filter((t) => now - t < hour);
  if (list.length >= max) return false;
  list.push(now);
  hits.set(key, list);
  return true;
}

export class Refusal extends Error {
  constructor(public status: number, message: string) { super(message); }
}

export function ipOf(req: Request) {
  return (req.headers.get("x-forwarded-for") ?? "local").split(",")[0].trim().slice(0, 64);
}

export function rateLimit(req: Request, route: keyof typeof LIMITS.perIpPerHour) {
  if (!take(`${route}:${ipOf(req)}`, LIMITS.perIpPerHour[route])) throw new Refusal(429, "Too many requests from here. Try again in a little while.");
  const g = (LIMITS.globalPerHour as Record<string, number>)[route];
  if (g && !take(`${route}:global`, g)) throw new Refusal(429, "The public demo is busy. Try again in a little while.");
}

let floorCheckedAt = 0, floorOk = true;
/** Stops anything that costs the relayer once it falls below its floor. */
export async function relayerFloor() {
  if (Date.now() - floorCheckedAt > 30_000) {
    floorOk = (await connection.getBalance(relayer().publicKey)) / 1e9 >= LIMITS.relayerFloorSol;
    floorCheckedAt = Date.now();
  }
  if (!floorOk) throw new Refusal(503, "The demo relayer is low on devnet SOL. Please try again later.");
}

export function pubkey(v: unknown, field: string) {
  if (typeof v !== "string" || v.length < 32 || v.length > 44) throw new Refusal(400, `${field} is not a Solana address`);
  try { return new PublicKey(v); } catch { throw new Refusal(400, `${field} is not a Solana address`); }
}

export function int(v: unknown, field: string, min: number, max: number) {
  const n = Number(v);
  if (!Number.isInteger(n) || n < min || n > max) throw new Refusal(400, `${field} must be a whole number from ${min} to ${max}`);
  return n;
}

/** A link's details must hash to what the plan stored on chain; otherwise nobody may sponsor through it. */
export function checkMeta(meta: PlanMeta | null, onchainHashHex: string) {
  if (!meta) throw new Refusal(409, "This link is missing the plan's details. Ask the student for their original link.");
  const h = createHash("sha256").update(canonical(meta)).digest("hex");
  if (h !== onchainHashHex) throw new Refusal(409, "This link's details don't match the plan stored on Solana. Sponsorship is blocked.");
}

export function fail(e: unknown) {
  if (e instanceof Refusal) return { status: e.status, body: { error: e.message } };
  if (e instanceof ConfigError) { console.error(e.message); return { status: 503, body: { error: "The demo server isn't fully configured right now. Nothing was sent." } }; }
  console.error(e);
  return { status: 500, body: { error: "Something went wrong on our side. Nothing was sent." } };
}
