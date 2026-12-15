import { PublicKey } from "@solana/web3.js";
import { getAccount } from "@solana/spl-token";
import { decodeSchedule, periodViews, summary } from "allot-sdk";
import { connection, json, coingecko } from "@/lib/server";

export async function GET(req: Request, { params }: { params: Promise<{ schedule: string }> }) {
  const { schedule } = await params;
  const vs = new URL(req.url).searchParams.get("c") || "ngn";
  let address: PublicKey;
  try { address = new PublicKey(schedule); } catch { return json({ error: "Not a plan address" }, 400); }
  const info = await connection.getAccountInfo(address);
  if (!info) return json({ error: "Plan not found on devnet" }, 404);
  const s = decodeSchedule(info.data, address);
  const now = Math.floor(Date.now() / 1000);
  const [vault, rate] = await Promise.all([
    getAccount(connection, s.vault).then((a) => a.amount).catch(() => 0n),
    coingecko().usdcIn(vs).catch(() => null),
  ]);
  return json({
    address: address.toBase58(),
    now,
    schedule: { ...s, address: address.toBase58(), recipient: s.recipient.toBase58(), rentPayer: s.rentPayer.toBase58(), mint: s.mint.toBase58(), vault: s.vault.toBase58(), funders: s.funders.map((f) => f.toBase58()), planHash: Buffer.from(s.planHash).toString("hex") },
    weeks: periodViews(s, now).map((v) => ({ ...v, funder: v.funder?.toBase58() ?? null })),
    summary: summary(s, now),
    vaultBalance: vault,
    rate,
  });
}
