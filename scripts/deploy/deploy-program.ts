// Deploys or upgrades the SBPF v3 escrow binary through the upgradeable loader (CLI 3.1 can't parse v3 ELFs).
// Writes are verified against the file and only missing chunks are resent. Run: node --import tsx scripts/deploy/deploy-program.ts
import fs from "node:fs";
import path from "node:path";
import { ComputeBudgetProgram, Keypair, PublicKey, SYSVAR_CLOCK_PUBKEY, SYSVAR_RENT_PUBKEY, SystemProgram, Transaction, TransactionInstruction } from "@solana/web3.js";
import { ROOT, conn, explorer, key } from "../lib.ts";

const LOADER = new PublicKey("BPFLoaderUpgradeab1e11111111111111111111111");
const BUFFER_META = 37, PROGRAM_SIZE = 36, PROGRAMDATA_META = 45, CHUNK = 900;
const bin = fs.readFileSync(path.join(ROOT, process.env.PROGRAM_SO ?? "contracts/solana/target/deploy-v3/allot.so"));
const payer = key("deployer"), program = key("allot-program");
const bufferName = `deploy-buffer-${bin.length}`;
const bufferFile = path.join(ROOT, ".secrets", bufferName + ".json");
if (!fs.existsSync(bufferFile)) fs.writeFileSync(bufferFile, JSON.stringify(Array.from(Keypair.generate().secretKey)));
const buffer = key(bufferName);
const programData = PublicKey.findProgramAddressSync([program.publicKey.toBuffer()], LOADER)[0];

const u32 = (n: number) => { const b = Buffer.alloc(4); b.writeUInt32LE(n); return b; };
const u64 = (n: number) => { const b = Buffer.alloc(8); b.writeBigUInt64LE(BigInt(n)); return b; };
const ix = (keys: [PublicKey, boolean, boolean][], data: Buffer) => new TransactionInstruction({ programId: LOADER, keys: keys.map(([pubkey, isSigner, isWritable]) => ({ pubkey, isSigner, isWritable })), data });

async function sendTx(ixs: TransactionInstruction[], signers: Keypair[], skipPreflight = true, blockhash?: string) {
  const tx = new Transaction().add(ComputeBudgetProgram.setComputeUnitPrice({ microLamports: 20_000 }), ...ixs);
  tx.recentBlockhash = blockhash ?? (await conn.getLatestBlockhash()).blockhash;
  tx.feePayer = payer.publicKey;
  tx.sign(...signers);
  return conn.sendRawTransaction(tx.serialize(), { skipPreflight, maxRetries: 3 });
}

async function writeBuffer() {
  if (!(await conn.getAccountInfo(buffer.publicKey))) {
    const space = BUFFER_META + bin.length;
    const sig = await sendTx([
      SystemProgram.createAccount({ fromPubkey: payer.publicKey, newAccountPubkey: buffer.publicKey, lamports: await conn.getMinimumBalanceForRentExemption(space), space, programId: LOADER }),
      ix([[buffer.publicKey, false, true], [payer.publicKey, false, false]], u32(0)),
    ], [payer, buffer], false);
    await conn.confirmTransaction(sig, "confirmed");
    console.log("buffer", buffer.publicKey.toBase58());
  }
  const chunks = Array.from({ length: Math.ceil(bin.length / CHUNK) }, (_, i) => i * CHUNK);
  for (let round = 1; round <= 10; round++) {
    const onChain = (await conn.getAccountInfo(buffer.publicKey, "confirmed"))!.data.subarray(BUFFER_META);
    const missing = chunks.filter((o) => !onChain.subarray(o, o + CHUNK).equals(bin.subarray(o, o + CHUNK)));
    console.log(`round ${round}: ${missing.length} of ${chunks.length} chunks to write`);
    if (!missing.length) return;
    let blockhash = (await conn.getLatestBlockhash()).blockhash;
    for (let i = 0; i < missing.length; i += 4) {
      if (i % 80 === 0 && i) blockhash = (await conn.getLatestBlockhash()).blockhash;
      await Promise.all(missing.slice(i, i + 4).map((o) => {
        const bytes = bin.subarray(o, o + CHUNK);
        return sendTx([ix([[buffer.publicKey, false, true], [payer.publicKey, true, false]], Buffer.concat([u32(1), u32(o), u64(bytes.length), bytes]))], [payer], true, blockhash).catch(() => undefined);
      }));
      await new Promise((r) => setTimeout(r, 900));
    }
    await new Promise((r) => setTimeout(r, 15_000));
  }
  throw new Error("buffer still incomplete; run again to resume");
}

await writeBuffer();
const existing = await conn.getAccountInfo(program.publicKey);
if (!existing) {
  const sig = await sendTx([
    ComputeBudgetProgram.setComputeUnitLimit({ units: 1_400_000 }),
    SystemProgram.createAccount({ fromPubkey: payer.publicKey, newAccountPubkey: program.publicKey, lamports: await conn.getMinimumBalanceForRentExemption(PROGRAM_SIZE), space: PROGRAM_SIZE, programId: LOADER }),
    ix([[payer.publicKey, true, true], [programData, false, true], [program.publicKey, false, true], [buffer.publicKey, false, true], [SYSVAR_RENT_PUBKEY, false, false], [SYSVAR_CLOCK_PUBKEY, false, false], [SystemProgram.programId, false, false], [payer.publicKey, true, false]], Buffer.concat([u32(2), u64(bin.length)])),
  ], [payer, program], false);
  await conn.confirmTransaction(sig, "confirmed");
  console.log("deployed", program.publicKey.toBase58(), explorer(sig));
} else {
  const pd = (await conn.getAccountInfo(programData))!;
  const room = pd.data.length - PROGRAMDATA_META;
  if (room < bin.length) {
    // ExtendProgramChecked: programdata, program, authority, system program, payer
    const sig = await sendTx([ix([[programData, false, true], [program.publicKey, false, true], [payer.publicKey, true, false], [SystemProgram.programId, false, false], [payer.publicKey, true, true]], Buffer.concat([u32(9), u32(bin.length - room)]))], [payer], false);
    await conn.confirmTransaction(sig, "confirmed");
    console.log(`extended program data by ${bin.length - room} bytes`, explorer(sig));
  }
  const sig = await sendTx([
    ComputeBudgetProgram.setComputeUnitLimit({ units: 1_400_000 }),
    ix([[programData, false, true], [program.publicKey, false, true], [buffer.publicKey, false, true], [payer.publicKey, false, true], [SYSVAR_RENT_PUBKEY, false, false], [SYSVAR_CLOCK_PUBKEY, false, false], [payer.publicKey, true, false]], u32(3)),
  ], [payer], false);
  await conn.confirmTransaction(sig, "confirmed");
  console.log("upgraded", program.publicKey.toBase58(), explorer(sig));
}
