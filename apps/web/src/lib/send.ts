// Sends a signed transaction and reports success only once the chain shows it executed without error.

export interface Rpc {
  sendRawTransaction(raw: Buffer | Uint8Array, opts: { skipPreflight: boolean; maxRetries?: number }): Promise<string>;
  getSignatureStatuses(sigs: string[], opts?: { searchTransactionHistory: boolean }): Promise<{ value: ({ err: unknown; confirmationStatus?: string | null } | null)[] }>;
  getBlockHeight(commitment?: "confirmed"): Promise<number>;
}

export class TxFailed extends Error { constructor(public sig: string, public err: unknown) { super(`Transaction ${sig} failed on chain: ${JSON.stringify(err)}`); } }
export class TxExpired extends Error { constructor(public sig: string) { super(`Transaction ${sig} expired before it was confirmed. Nothing happened; try again.`); } }

const ALPHABET = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
export function base58(bytes: Uint8Array): string {
  let n = BigInt("0x" + (Buffer.from(bytes).toString("hex") || "0")), out = "";
  while (n > 0n) { out = ALPHABET[Number(n % 58n)] + out; n /= 58n; }
  for (const b of bytes) { if (b !== 0) break; out = "1" + out; }
  return out;
}

/** The fee payer's signature, which is the transaction's id; known before sending. */
export const signatureOf = (raw: Buffer) => base58(raw.subarray(1, 65));

const landed = (s: { confirmationStatus?: string | null } | null) => !!s && (s.confirmationStatus === "confirmed" || s.confirmationStatus === "finalized");

export async function sendAndConfirm(rpc: Rpc, raw: Buffer, lastValidBlockHeight: number, { pollMs = 1000, maxPolls = 120 } = {}): Promise<{ sig: string; duplicate: boolean }> {
  const sig = signatureOf(raw);
  const prior = (await rpc.getSignatureStatuses([sig], { searchTransactionHistory: true })).value[0];
  if (landed(prior)) {
    if (prior!.err) throw new TxFailed(sig, prior!.err);
    return { sig, duplicate: true };
  }
  try {
    await rpc.sendRawTransaction(raw, { skipPreflight: false, maxRetries: 5 });
  } catch (e) {
    if (!/already been processed/i.test(String((e as Error).message))) throw e;
  }
  for (let i = 0; i < maxPolls; i++) {
    const s = (await rpc.getSignatureStatuses([sig])).value[0];
    if (landed(s)) {
      if (s!.err) throw new TxFailed(sig, s!.err);
      return { sig, duplicate: false };
    }
    if ((await rpc.getBlockHeight("confirmed")) > lastValidBlockHeight) {
      const last = (await rpc.getSignatureStatuses([sig], { searchTransactionHistory: true })).value[0];
      if (landed(last)) { if (last!.err) throw new TxFailed(sig, last!.err); return { sig, duplicate: false }; }
      throw new TxExpired(sig);
    }
    await new Promise((r) => setTimeout(r, pollMs));
  }
  throw new TxExpired(sig);
}
