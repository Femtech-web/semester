import { Connection, Keypair, PublicKey, Transaction, VersionedTransaction } from "@solana/web3.js";
import { CoinGecko } from "semester-engine";
import { ALLOT_PROGRAM_ID, decodeSchedule, periodViews } from "semester-escrow";
import { TxExpired, sendAndConfirm } from "@/lib/send";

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

const DISC = { create: [200, 176, 213, 214, 210, 121, 35, 225], fund: [218, 188, 111, 221, 152, 113, 174, 7], release: [253, 249, 15, 206, 28, 127, 193, 241] };
const is = (data: Buffer, d: number[]) => d.every((b, i) => data[i] === b);

/** Re-reads the plan and checks that what the transaction claims to do is now true on chain. */
async function verifyEffects(tx: Transaction) {
  const now = Math.floor(Date.now() / 1000);
  for (const ix of tx.instructions.filter((i) => i.programId.equals(ALLOT_PROGRAM_ID))) {
    const read = async (k: PublicKey) => {
      const info = await connection.getAccountInfo(k, "confirmed");
      if (!info) throw new Error("the plan isn't on chain after the transaction");
      return decodeSchedule(info.data, k);
    };
    if (is(ix.data, DISC.fund)) {
      const s = await read(ix.keys[1].pubkey), first = ix.data[8], count = ix.data[9], funder = ix.keys[0].pubkey;
      for (let i = first; i < first + count; i++) if (!((s.fundedMask >>> i) & 1) || !s.funders[i].equals(funder)) throw new Error(`week ${i + 1} isn't recorded as funded by this sponsor`);
    } else if (is(ix.data, DISC.release)) {
      const s = await read(ix.keys[0].pubkey);
      if (periodViews(s, now).some((v) => v.state === "ready" && v.startsAt <= now - 60)) throw new Error("a due week is still unpaid after the release");
    } else if (is(ix.data, DISC.create)) {
      await read(ix.keys[3].pubkey);
    }
  }
}

/**
 * Submits a fully signed transaction the relayer pays for, waits for its execution result
 * within its own blockhash's lifetime, and checks the plan changed as expected.
 */
export async function submit(base64: string) {
  const raw = Buffer.from(base64, "base64");
  const tx = Transaction.from(raw);
  if (!tx.feePayer?.equals(relayer().publicKey)) throw new Error("not a Semester transaction");
  const valid = await connection.isBlockhashValid(tx.recentBlockhash!, { commitment: "confirmed" });
  const height = await connection.getBlockHeight("confirmed");
  const { sig, duplicate } = await sendAndConfirm(connection, raw, valid.value ? height + 151 : height, { pollMs: 1000 }).catch((e) => {
    if (e instanceof TxExpired && !valid.value) throw new TxExpired("(not sent: its blockhash had already expired)");
    throw e;
  });
  await verifyEffects(tx);
  void duplicate;
  return sig;
}

export type { VersionedTransaction };
