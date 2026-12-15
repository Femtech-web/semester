// Reads an Allot schedule from devnet and prints every week. No keys needed.
import { Connection, PublicKey } from "@solana/web3.js";
import { fetchSchedule, periodViews, summary } from "../src/index.ts";

const address = process.argv[2];
if (!address) throw new Error("usage: read-schedule.ts <schedule address>");
const connection = new Connection(process.env.DEVNET_RPC || "https://api.devnet.solana.com", "confirmed");
const s = await fetchSchedule(connection, new PublicKey(address));
if (!s) throw new Error("no Allot schedule at that address on devnet");

const now = Math.floor(Date.now() / 1000);
const per = Number(s.amountPerPeriod) / 1e6;
console.log(`recipient ${s.recipient.toBase58()}  ${s.periods} periods of ${per} (mint ${s.mint.toBase58()}), each ${s.periodSecs}s`);
for (const v of periodViews(s, now)) {
  console.log(`  ${String(v.index + 1).padStart(2)}  ${new Date(v.startsAt * 1000).toISOString()}  ${v.state.padEnd(8)} ${v.funder?.toBase58() ?? ""}`);
}
const sum = summary(s, now);
console.log(`paid ${Number(sum.paid) / 1e6}, ready ${Number(sum.readyNow) / 1e6}, prepaid ahead ${Number(sum.prepaidFuture) / 1e6}, open ${Number(sum.unfundedFuture) / 1e6}`);
