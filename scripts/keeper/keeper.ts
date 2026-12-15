// Standalone keeper: releases every due week of every Semester plan. No browser, no frontend.
// Run: node --import tsx scripts/keeper/keeper.ts [--once]   (KEEPER_INTERVAL seconds, default 10)
// Safe to run alongside other keepers: the program refuses a week that was already paid.
import { dueSchedules, releaseIx } from "../../packages/escrow-sdk/src/index.ts";
import { conn, deployments, key, pk, send } from "../lib.ts";

const relayer = key("relayer");
const mint = pk(deployments().testUsdcMint);
const interval = Number(process.env.KEEPER_INTERVAL ?? 10) * 1000;
const once = process.argv.includes("--once");
const only = process.env.KEEPER_ONLY ? new Set(process.env.KEEPER_ONLY.split(",")) : null;
const log = (o: object) => console.log(JSON.stringify({ t: Math.floor(Date.now() / 1000), ...o }));

async function pass() {
  let due;
  try { due = await dueSchedules(conn, mint); } catch (e) { log({ event: "scan_failed", error: String(e).slice(0, 120) }); return; }
  for (const s of due.filter((x) => !only || only.has(x.address!.toBase58()))) {
    try {
      const r = await send([releaseIx({ schedule: s.address!, mint: s.mint, recipient: s.recipient })], relayer);
      log({ event: r.ok ? "released" : "release_failed", schedule: s.address!.toBase58(), sig: r.sig, error: r.error });
    } catch (e) {
      log({ event: "release_failed", schedule: s.address!.toBase58(), error: String(e).slice(0, 120) });
    }
  }
  if (!due.length) log({ event: "idle" });
}

log({ event: "keeper_started", relayer: relayer.publicKey.toBase58(), intervalSec: interval / 1000 });
do {
  await pass();
  if (!once) await new Promise((r) => setTimeout(r, interval));
} while (!once);
