import fs from "node:fs";
import path from "node:path";
import { Connection, Keypair, PublicKey, Transaction, TransactionInstruction, VersionedTransaction } from "@solana/web3.js";

export const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
export const DEVNET_RPC = process.env.DEVNET_RPC || process.env.DEVNET_RPC_URL || "https://api.devnet.solana.com";
export const conn = new Connection(DEVNET_RPC, "confirmed");
export const explorer = (sig: string, kind: "tx" | "address" = "tx") => `https://explorer.solana.com/${kind}/${sig}?cluster=devnet`;

export const key = (name: string) => Keypair.fromSecretKey(Uint8Array.from(JSON.parse(fs.readFileSync(path.join(ROOT, ".secrets", name + ".json"), "utf8"))));

const DEPLOYMENTS = path.join(ROOT, "deployments", "devnet.json");
export const deployments = (): Record<string, string> => (fs.existsSync(DEPLOYMENTS) ? JSON.parse(fs.readFileSync(DEPLOYMENTS, "utf8")) : {});
export function saveDeployment(k: string, v: string) {
  fs.mkdirSync(path.dirname(DEPLOYMENTS), { recursive: true });
  fs.writeFileSync(DEPLOYMENTS, JSON.stringify({ ...deployments(), [k]: v }, null, 2) + "\n");
}

/** Sends and confirms; with `land` a failing transaction is still sent so the refusal is recorded on chain. */
export async function send(ixs: TransactionInstruction[], payer: Keypair, signers: Keypair[] = [], land = false): Promise<{ sig: string; ok: boolean; error?: string; logs?: string[] }> {
  const tx = new Transaction().add(...ixs);
  const { blockhash, lastValidBlockHeight } = await conn.getLatestBlockhash();
  tx.recentBlockhash = blockhash;
  tx.feePayer = payer.publicKey;
  tx.sign(payer, ...signers.filter((s) => !s.publicKey.equals(payer.publicKey)));
  const sig = await conn.sendRawTransaction(tx.serialize(), { skipPreflight: land, maxRetries: 5 });
  try {
    await conn.confirmTransaction({ signature: sig, blockhash, lastValidBlockHeight }, "confirmed");
  } catch (e) {
    if (!land) throw e;
  }
  let st = null;
  for (let i = 0; i < 10 && !st; i++) {
    st = await conn.getTransaction(sig, { commitment: "confirmed", maxSupportedTransactionVersion: 0 });
    if (!st) await new Promise((r) => setTimeout(r, 1500));
  }
  const err = st?.meta?.err;
  return { sig, ok: !err, error: err ? JSON.stringify(err) : undefined, logs: st?.meta?.logMessages ?? undefined };
}

export const sleepUntil = async (ts: number) => { while (Date.now() / 1000 < ts) await new Promise((r) => setTimeout(r, 1000)); };
export const pk = (s: string) => new PublicKey(s);
export type { VersionedTransaction };
