import { Transaction } from "@solana/web3.js";
import { ASSOCIATED_TOKEN_PROGRAM_ID, TOKEN_PROGRAM_ID } from "@solana/spl-token";
import { ALLOT_PROGRAM_ID, decodeAllotError } from "semester-escrow";
import { connection, json, relayer } from "@/lib/server";
import { Refusal, fail, rateLimit } from "@/lib/guard";

const ALLOWED = new Set([ALLOT_PROGRAM_ID, TOKEN_PROGRAM_ID, ASSOCIATED_TOKEN_PROGRAM_ID].map((p) => p.toBase58()));

// Only transactions this server built, signed by the relayer, touching the escrow and token programs, are sent.
export async function POST(req: Request) {
  try {
    rateLimit(req, "submit");
    const b = await req.json().catch(() => ({}));
    if (typeof b.tx !== "string" || b.tx.length > 2400) throw new Refusal(400, "Not a transaction");
    const raw = Buffer.from(b.tx, "base64");
    let tx: Transaction;
    try { tx = Transaction.from(raw); } catch { throw new Refusal(400, "Not a transaction"); }
    const r = relayer().publicKey;
    if (!tx.feePayer?.equals(r)) throw new Refusal(403, "Not a Semester transaction");
    if (!tx.instructions.every((ix) => ALLOWED.has(ix.programId.toBase58()))) throw new Refusal(403, "Not a Semester transaction");
    if (!tx.verifySignatures(true)) throw new Refusal(400, "The transaction isn't fully signed");
    const sig = await connection.sendRawTransaction(raw, { skipPreflight: false, maxRetries: 5 });
    const bh = await connection.getLatestBlockhash();
    const conf = await connection.confirmTransaction({ signature: sig, ...bh }, "confirmed");
    if (conf.value.err) throw new Refusal(400, "The transaction failed on chain");
    return json({ sig });
  } catch (e) {
    const known = decodeAllotError(e);
    if (known) return json({ error: known.message, code: known.code }, 409);
    const f = fail(e);
    return json(f.body, f.status === 500 ? 400 : f.status);
  }
}
