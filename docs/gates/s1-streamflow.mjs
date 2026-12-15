// S1: Streamflow as the allowance rail. Run: node s1-streamflow.mjs <local|devnet> [weekSeconds]
import fs from "node:fs";
import path from "node:path";
import BN from "bn.js";
import { Connection, Keypair, LAMPORTS_PER_SOL, PublicKey, Transaction, sendAndConfirmTransaction } from "@solana/web3.js";
import { createMint, getOrCreateAssociatedTokenAccount, mintTo, getAccount, getAssociatedTokenAddressSync } from "@solana/spl-token";
import { SolanaStreamClient, WITHDRAW_AVAILABLE_AMOUNT } from "@streamflow/stream";
import { ICluster } from "@streamflow/common";

const NET = process.argv[2] || "local";
const W = Number(process.argv[3] || 15);
const RPC = NET === "devnet" ? "https://api.devnet.solana.com" : "http://127.0.0.1:8899";
const CLUSTER = NET === "devnet" ? ICluster.Devnet : ICluster.Mainnet; // local runs the cloned mainnet program
const KEYS = process.env.SEMESTER_KEYS;
const conn = new Connection(RPC, "confirmed");
const client = new SolanaStreamClient(RPC, CLUSTER, "confirmed");
const load = (n) => Keypair.fromSecretKey(Uint8Array.from(JSON.parse(fs.readFileSync(path.join(KEYS, n + ".json")))));
const [A, B, C, student, relayer, mintAuth] = ["sponsorA", "sponsorB", "sponsorC", "student", "relayer", "mintauth"].map(load);
const log = [];
const note = (step, data) => { const e = { step, t: Math.floor(Date.now() / 1000), ...data }; log.push(e); console.log(JSON.stringify(e)); };
const sleepUntil = async (ts) => { while (Date.now() / 1000 < ts) await new Promise((r) => setTimeout(r, 500)); };
const sol = async (pk) => (await conn.getBalance(pk)) / LAMPORTS_PER_SOL;

async function send(ixs, feePayer, signers) {
  const tx = new Transaction().add(...ixs);
  tx.feePayer = feePayer.publicKey;
  return sendAndConfirmTransaction(conn, tx, [feePayer, ...signers.filter((s) => !s.publicKey.equals(feePayer.publicKey))], { commitment: "confirmed" });
}

async function expectFail(step, fn) {
  try { const sig = await fn(); note(step, { outcome: "UNEXPECTED_SUCCESS", sig }); }
  catch (e) { const msg = (e.transactionMessage || e.message || "").slice(0, 160); const logs = (e.transactionLogs || e.logs || []).filter((l) => /Error|error|failed/.test(l)).slice(0, 3); note(step, { outcome: "refused", msg, logs }); }
}

const DEC = 6, UNIT = 10 ** DEC, WEEKLY = 10 * UNIT;

async function main() {
  if (NET === "local") for (const k of [A, B, C, relayer, mintAuth]) await conn.confirmTransaction(await conn.requestAirdrop(k.publicKey, 5 * LAMPORTS_PER_SOL));
  note("balances_start", { student_sol: await sol(student.publicKey), relayer_sol: await sol(relayer.publicKey) });

  const mint = await createMint(conn, mintAuth, mintAuth.publicKey, null, DEC);
  for (const s of [A, B, C]) { const ata = await getOrCreateAssociatedTokenAccount(conn, mintAuth, mint, s.publicKey); await mintTo(conn, mintAuth, mint, ata.address, mintAuth, 1000 * UNIT); }
  note("mint", { mint: mint.toBase58(), weekSeconds: W });

  const t0 = Math.floor(Date.now() / 1000) + 25;
  const locked = { cancelableBySender: false, cancelableByRecipient: false, transferableBySender: false, transferableByRecipient: false, canTopup: false, canUpdateRate: false, canPause: false, automaticWithdrawal: false, withdrawalFrequency: 0 };
  // one stream per sponsor block: the block's first week unlocks at its start (cliff), the rest one week per period
  const block = (weeksFrom, weeks) => ({ start: t0 + (weeksFrom - 1) * W, cliff: t0 + (weeksFrom - 1) * W, period: W, cliffAmount: new BN(WEEKLY), amountPerPeriod: new BN(WEEKLY), amount: new BN(WEEKLY * weeks) });

  const streams = {};
  for (const [name, kp, from, weeks] of [["A_weeks_1_2", A, 1, 2], ["B_weeks_3_4", B, 3, 2], ["C_week_5", C, 5, 1]]) {
    const before = await conn.getBalance(kp.publicKey);
    const tokBefore = (await getAccount(conn, getAssociatedTokenAddressSync(mint, kp.publicKey))).amount;
    const p = block(from, weeks);
    const { ixs, metadata, metadataPubKey } = await client.prepareCreateInstructions({ recipient: student.publicKey.toBase58(), tokenId: mint.toBase58(), name: "Semester " + name, ...p, ...locked }, { sender: { publicKey: kp.publicKey } });
    let sig;
    try { sig = await send(ixs, kp, [kp, ...(metadata ? [metadata] : [])]); }
    catch (e) { note("create_failed_" + name, { msg: e.message.slice(0, 300), logs: (e.transactionLogs || e.logs || []).slice(-8) }); throw e; }
    const after = await conn.getBalance(kp.publicKey);
    const tokAfter = (await getAccount(conn, getAssociatedTokenAddressSync(mint, kp.publicKey))).amount;
    const s = await client.getOne({ id: metadataPubKey.toBase58() });
    streams[name] = metadataPubKey.toBase58();
    note("create_" + name, { sig, stream: metadataPubKey.toBase58(), sponsor_sol_spent: (before - after) / LAMPORTS_PER_SOL, sponsor_tokens_spent: Number(tokBefore - tokAfter) / UNIT, deposited: s.depositedAmount.toNumber() / UNIT, streamflowFeePercent: s.streamflowFeePercent, streamflowFeeTotal: s.streamflowFeeTotal.toNumber() / UNIT, start: s.start, end: s.end, cancelableBySender: s.cancelableBySender, transferableBySender: s.transferableBySender, transferableByRecipient: s.transferableByRecipient });
  }
  const meta = await conn.getAccountInfo(new PublicKey(streams.A_weeks_1_2));
  const escrow = (await client.getOne({ id: streams.A_weeks_1_2 })).escrowTokens;
  const escrowInfo = await conn.getAccountInfo(new PublicKey(escrow));
  note("rent", { metadata_bytes: meta.data.length, metadata_rent_sol: meta.lamports / LAMPORTS_PER_SOL, escrow_bytes: escrowInfo.data.length, escrow_rent_sol: escrowInfo.lamports / LAMPORTS_PER_SOL, student_ata_exists: !!(await conn.getAccountInfo(getAssociatedTokenAddressSync(mint, student.publicKey))) });

  const studentAta = getAssociatedTokenAddressSync(mint, student.publicKey);
  const studentTokens = async () => Number((await getAccount(conn, studentAta)).amount) / UNIT;
  const withdrawAs = async (id, invoker) => send(await client.prepareWithdrawInstructions({ id, amount: WITHDRAW_AVAILABLE_AMOUNT }, { invoker: { publicKey: invoker.publicKey } }), relayer, [invoker]);

  await expectFail("withdraw_before_semester_start", () => withdrawAs(streams.A_weeks_1_2, student));
  await expectFail("sponsor_cancel_noncancelable", async () => send(await client.prepareCancelInstructions({ id: streams.A_weeks_1_2 }, { invoker: { publicKey: A.publicKey } }), A, [A]));
  await expectFail("sponsor_reassign_recipient", async () => send(await client.prepareTransferInstructions({ id: streams.A_weeks_1_2, newRecipient: A.publicKey.toBase58() }, { invoker: { publicKey: A.publicKey } }), A, [A]));
  await expectFail("student_transfer_stream", async () => send(await client.prepareTransferInstructions({ id: streams.A_weeks_1_2, newRecipient: relayer.publicKey.toBase58() }, { invoker: { publicKey: student.publicKey } }), relayer, [student]));

  await sleepUntil(t0 + 2);
  const sig1 = await withdrawAs(streams.A_weeks_1_2, student);
  note("withdraw_week1_student_signs_relayer_pays", { sig: sig1, student_tokens: await studentTokens(), student_sol: await sol(student.publicKey) });
  await expectFail("duplicate_withdraw_same_week", () => withdrawAs(streams.A_weeks_1_2, student));
  await expectFail("withdraw_future_block_B", () => withdrawAs(streams.B_weeks_3_4, student));
  try { const sig = await withdrawAs(streams.A_weeks_1_2, relayer); note("third_party_withdraw_A", { outcome: "allowed", sig, student_tokens: await studentTokens() }); }
  catch (e) { note("third_party_withdraw_A", { outcome: "refused", msg: (e.message || "").slice(0, 160) }); }

  // student misses weeks 2-4 and claims once at week 4
  await sleepUntil(t0 + 3 * W + 2);
  const sA = await withdrawAs(streams.A_weeks_1_2, student).catch((e) => "fail:" + e.message.slice(0, 80));
  const sB = await withdrawAs(streams.B_weeks_3_4, student).catch((e) => "fail:" + e.message.slice(0, 80));
  note("catch_up_after_missed_weeks", { sigA: sA, sigB: sB, student_tokens: await studentTokens(), expected: 40 });

  await sleepUntil(t0 + 4 * W + 2);
  const sC = await withdrawAs(streams.C_week_5, student).catch((e) => "fail:" + e.message.slice(0, 80));
  note("withdraw_week5", { sig: sC, student_tokens: await studentTokens(), expected: 50 });
  for (const [name, id] of Object.entries(streams)) {
    const acct = await conn.getAccountInfo(new PublicKey(id));
    const s = acct ? await client.getOne({ id }) : null;
    note("final_" + name, { metadata_exists: !!acct, metadata_lamports: acct?.lamports, withdrawn: s ? s.withdrawnAmount.toNumber() / UNIT : null, closed: s?.closed });
  }
  for (const [n, k] of [["A", A], ["B", B], ["C", C]]) note("sponsor_sol_end_" + n, { sol: await sol(k.publicKey) });

  // separate: what cancellation would mean, on a cancelable stream
  const p = { start: Math.floor(Date.now() / 1000) + 5, cliff: Math.floor(Date.now() / 1000) + 5, period: W, cliffAmount: new BN(WEEKLY), amountPerPeriod: new BN(WEEKLY), amount: new BN(WEEKLY * 4) };
  const c = await client.prepareCreateInstructions({ recipient: student.publicKey.toBase58(), tokenId: mint.toBase58(), name: "cancel probe", ...p, ...locked, cancelableBySender: true }, { sender: { publicKey: A.publicKey } });
  await send(c.ixs, A, [A, ...(c.metadata ? [c.metadata] : [])]);
  await sleepUntil(p.start + W + 2);
  const before = await studentTokens();
  const cs = await send(await client.prepareCancelInstructions({ id: c.metadataPubKey.toBase58() }, { invoker: { publicKey: A.publicKey } }), A, [A]);
  note("cancel_probe_cancelable_stream", { sig: cs, student_received_on_cancel: (await studentTokens()) - before, note: "vested part goes to student, unvested back to sponsor" });

  fs.mkdirSync("results", { recursive: true });
  fs.writeFileSync(`results/s1-${NET}.json`, JSON.stringify({ net: NET, rpc: NET === "devnet" ? RPC : "local validator (mainnet program cloned)", program: client.getProgramId(), weekSeconds: W, log }, null, 2));
}
main().catch((e) => { console.error("FATAL", e.message); process.exit(1); });
