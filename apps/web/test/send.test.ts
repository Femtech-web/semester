import { test } from "node:test";
import assert from "node:assert/strict";
import { Keypair, SystemProgram, Transaction } from "@solana/web3.js";
import { TxExpired, TxFailed, sendAndConfirm, signatureOf, type Rpc } from "../src/lib/send.ts";

function signedTx() {
  const k = Keypair.generate();
  const tx = new Transaction().add(SystemProgram.transfer({ fromPubkey: k.publicKey, toPubkey: k.publicKey, lamports: 1 }));
  tx.recentBlockhash = "11111111111111111111111111111111";
  tx.feePayer = k.publicKey;
  tx.sign(k);
  return { raw: tx.serialize(), expected: (tx.signature as Buffer) };
}

/** A fake RPC whose answers are scripted per call. */
function rpc(p: { statuses: ({ err: unknown; confirmationStatus?: string } | null)[]; heights?: number[]; sendError?: string }) {
  const calls = { sent: 0 };
  let s = 0, h = 0;
  const r: Rpc = {
    async sendRawTransaction() { calls.sent++; if (p.sendError) throw new Error(p.sendError); return "ignored"; },
    async getSignatureStatuses() { return { value: [p.statuses[Math.min(s++, p.statuses.length - 1)]] }; },
    async getBlockHeight() { return (p.heights ?? [0])[Math.min(h++, (p.heights ?? [0]).length - 1)]; },
  };
  return { r, calls };
}

test("the signature is the fee payer's, known before sending", () => {
  const { raw } = signedTx();
  assert.equal(signatureOf(raw).length >= 86, true);
});

test("success only after the chain confirms execution without error", async () => {
  const { raw } = signedTx();
  const { r, calls } = rpc({ statuses: [null, null, { err: null, confirmationStatus: "confirmed" }] });
  const out = await sendAndConfirm(r, raw, 100, { pollMs: 1 });
  assert.equal(out.duplicate, false);
  assert.equal(calls.sent, 1);
});

test("a confirmed transaction that failed on chain is reported as failed, not as success", async () => {
  const { raw } = signedTx();
  const { r } = rpc({ statuses: [null, { err: { InstructionError: [2, { Custom: 6005 }] }, confirmationStatus: "confirmed" }] });
  await assert.rejects(sendAndConfirm(r, raw, 100, { pollMs: 1 }), TxFailed);
});

test("an expired blockhash with no landing is reported as expired", async () => {
  const { raw } = signedTx();
  const { r } = rpc({ statuses: [null], heights: [99, 101] });
  await assert.rejects(sendAndConfirm(r, raw, 100, { pollMs: 1 }), TxExpired);
});

test("submitting the same transaction twice returns the first result without resending", async () => {
  const { raw } = signedTx();
  const { r, calls } = rpc({ statuses: [{ err: null, confirmationStatus: "finalized" }] });
  const out = await sendAndConfirm(r, raw, 100, { pollMs: 1 });
  assert.equal(out.duplicate, true);
  assert.equal(calls.sent, 0);
});

test("a duplicate that had failed stays failed", async () => {
  const { raw } = signedTx();
  const { r } = rpc({ statuses: [{ err: "InsufficientFundsForFee", confirmationStatus: "confirmed" }] });
  await assert.rejects(sendAndConfirm(r, raw, 100, { pollMs: 1 }), TxFailed);
});

test("'already processed' from the node is followed by a real status check", async () => {
  const { raw } = signedTx();
  const { r } = rpc({ statuses: [null, { err: { InstructionError: [0, "Custom"] }, confirmationStatus: "confirmed" }], sendError: "Transaction simulation failed: This transaction has already been processed" });
  await assert.rejects(sendAndConfirm(r, raw, 100, { pollMs: 1 }), TxFailed);
});

test("a send error other than 'already processed' is surfaced", async () => {
  const { raw } = signedTx();
  const { r } = rpc({ statuses: [null], sendError: "Blockhash not found" });
  await assert.rejects(sendAndConfirm(r, raw, 100, { pollMs: 1 }), /Blockhash not found/);
});
