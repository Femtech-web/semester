import { Connection, Keypair, PublicKey, Transaction, VersionedTransaction } from "@solana/web3.js";
import { CoinGecko } from "semester-engine";

export class ConfigError extends Error {}
const need = (k: string) => {
  const v = process.env[k];
  if (!v) throw new ConfigError(`${k} is not set`);
  return v;
};

export const RPC = process.env.DEVNET_RPC || process.env.DEVNET_RPC_URL || "https://api.devnet.solana.com";
export const connection = new Connection(RPC, "confirmed");
export const relayer = () => Keypair.fromSecretKey(Uint8Array.from(JSON.parse(need("RELAYER_SECRET_KEY"))));
export const mintAuthority = () => Keypair.fromSecretKey(Uint8Array.from(JSON.parse(need("TEST_USDC_MINT_AUTHORITY"))));
export const testUsdc = () => new PublicKey(need("TEST_USDC_MINT"));
export const coingecko = () => new CoinGecko(need("COINGECKO_API_KEY"));

export function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data, (_, v) => (typeof v === "bigint" ? v.toString() : v)), { status, headers: { "content-type": "application/json" } });
}

/** Builds a legacy transaction with the relayer as fee payer and the given server-side signers applied. */
export async function prepare(ixs: Transaction["instructions"], serverSigners: Keypair[] = []) {
  const r = relayer();
  const tx = new Transaction().add(...ixs);
  tx.feePayer = r.publicKey;
  tx.recentBlockhash = (await connection.getLatestBlockhash()).blockhash;
  tx.partialSign(r, ...serverSigners);
  return tx.serialize({ requireAllSignatures: false }).toString("base64");
}

/** Submits a fully signed transaction and waits for it. Only transactions the relayer pays for are accepted. */
export async function submit(base64: string) {
  const raw = Buffer.from(base64, "base64");
  const tx = Transaction.from(raw);
  if (!tx.feePayer?.equals(relayer().publicKey)) throw new Error("not a Semester transaction");
  const sig = await connection.sendRawTransaction(raw, { skipPreflight: false, maxRetries: 5 });
  const bh = await connection.getLatestBlockhash();
  await connection.confirmTransaction({ signature: sig, ...bh }, "confirmed");
  return sig;
}

export type { VersionedTransaction };
