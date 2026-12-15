// One-time devnet setup: the "Semester test dollars" mint and a funded relayer.
// Run: node --import tsx scripts/deploy/devnet-bootstrap.ts
import { Keypair, LAMPORTS_PER_SOL, SystemProgram } from "@solana/web3.js";
import { MINT_SIZE, TOKEN_PROGRAM_ID, createInitializeMint2Instruction, getMinimumBalanceForRentExemptMint } from "@solana/spl-token";
import { conn, deployments, explorer, key, saveDeployment, send } from "../lib.ts";

const deployer = key("deployer"), relayer = key("relayer"), mintAuth = key("mintauth");
const d = deployments();

if (!d.testUsdcMint) {
  const mint = Keypair.generate();
  const rent = await getMinimumBalanceForRentExemptMint(conn);
  const r = await send([
    SystemProgram.createAccount({ fromPubkey: deployer.publicKey, newAccountPubkey: mint.publicKey, lamports: rent, space: MINT_SIZE, programId: TOKEN_PROGRAM_ID }),
    createInitializeMint2Instruction(mint.publicKey, 6, mintAuth.publicKey, null),
  ], deployer, [mint]);
  saveDeployment("testUsdcMint", mint.publicKey.toBase58());
  console.log("test dollars mint", mint.publicKey.toBase58(), explorer(r.sig));
}

for (const [name, kp, sol] of [["relayer", relayer, 2], ["mintauth", mintAuth, 0.2]] as const) {
  const bal = (await conn.getBalance(kp.publicKey)) / LAMPORTS_PER_SOL;
  if (bal < sol / 2) {
    const r = await send([SystemProgram.transfer({ fromPubkey: deployer.publicKey, toPubkey: kp.publicKey, lamports: Math.round(sol * LAMPORTS_PER_SOL) })], deployer);
    console.log(`funded ${name} with ${sol} SOL`, explorer(r.sig));
  }
}
saveDeployment("program", "CrrpK5kqadSLkCbfasPjDAJfxFi4qvusedyLJd1hk63v");
saveDeployment("relayer", relayer.publicKey.toBase58());
saveDeployment("rpc", "devnet");
console.log(deployments());
