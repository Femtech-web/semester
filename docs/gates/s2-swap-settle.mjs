// S2: Jupiter swap -> USDC + settlement instruction in ONE transaction, simulated unsigned on mainnet.
import fs from "node:fs";
import { ComputeBudgetProgram, Connection, PublicKey, TransactionInstruction, TransactionMessage, VersionedTransaction, AddressLookupTableAccount, LAMPORTS_PER_SOL, Keypair } from "@solana/web3.js";
import { getAssociatedTokenAddressSync, createAssociatedTokenAccountIdempotentInstruction, createTransferCheckedInstruction, TOKEN_PROGRAM_ID } from "@solana/spl-token";
import BN from "bn.js";
import { SolanaStreamClient } from "@streamflow/stream";
import { ICluster } from "@streamflow/common";

const RPC = "https://api.mainnet-beta.solana.com";
const conn = new Connection(RPC, "confirmed");
const JUP = "https://lite-api.jup.ag/swap/v1";
const USDC = new PublicKey("EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v");
const SYSTEM = "11111111111111111111111111111111";
const ONLY = process.env.ONLY ? process.env.ONLY.split(",") : null;
const ASSETS_ALL = [
  { sym: "SOL", mint: "So11111111111111111111111111111111111111112", dec: 9 },
  { sym: "BONK", mint: "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263", dec: 5 },
  { sym: "JUP", mint: "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN", dec: 6 },
  { sym: "ANT (long tail, no CoinGecko coin id)", mint: "ANTBTZQ1EUuTxUs3tfeampxdqTWPHmwyJmcWj4xoAyNe", dec: null },
];
const ASSETS = ONLY ? ASSETS_ALL.filter((a) => ONLY.some((o) => a.sym.startsWith(o))) : ASSETS_ALL;
const j = async (u, tries = 4) => { const r = await fetch(u); if (r.status === 429 && tries > 0) { await new Promise((res) => setTimeout(res, 20000)); return j(u, tries - 1); } if (!r.ok) throw new Error(u.split("?")[0] + " " + r.status + " " + (await r.text()).slice(0, 200)); return r.json(); };
const pj = async (u, body) => { const r = await fetch(u, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }); if (!r.ok) throw new Error(u + " " + r.status + " " + (await r.text()).slice(0, 200)); return r.json(); };
const toIx = (i) => new TransactionInstruction({ programId: new PublicKey(i.programId), keys: i.accounts.map((a) => ({ pubkey: new PublicKey(a.pubkey), isSigner: a.isSigner, isWritable: a.isWritable })), data: Buffer.from(i.data, "base64") });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// a recent trader (GeckoTerminal trades) whose wallet is a plain system account holding the input token and SOL for fees
async function findHolder(mint, minUsd) {
  const gt = "https://api.geckoterminal.com/api/v2/networks/solana";
  const tokenForPools = mint.startsWith("So111") ? mint : mint;
  const pools = await j(`${gt}/tokens/${tokenForPools}/pools?page=1`);
  for (const pool of pools.data.slice(0, 3)) {
    const trades = await j(`${gt}/pools/${pool.attributes.address}/trades`); await wait(2200);
    const wallets = [...new Set(trades.data.filter((t) => Number(t.attributes.volume_in_usd) > minUsd).map((t) => t.attributes.tx_from_address))];
    for (const w of wallets.slice(0, 12)) {
      const oi = await conn.getAccountInfo(new PublicKey(w)); await wait(400);
      if (!oi || oi.owner.toBase58() !== SYSTEM || oi.lamports < 0.05 * LAMPORTS_PER_SOL) continue;
      if (mint.startsWith("So111")) { if (oi.lamports > 3 * LAMPORTS_PER_SOL) return { owner: w, sol: oi.lamports / LAMPORTS_PER_SOL }; continue; }
      const ta = await conn.getParsedTokenAccountsByOwner(new PublicKey(w), { mint: new PublicKey(mint) }); await wait(400);
      const bal = ta.value.reduce((s, a) => s + (a.account.data.parsed.info.tokenAmount.uiAmount || 0), 0);
      if (bal > 0) return { owner: w, uiAmount: bal, sol: oi.lamports / LAMPORTS_PER_SOL, pool: pool.attributes.address };
    }
  }
  throw new Error("no suitable recent trader for " + mint);
}

async function priceUsd(mint) { const p = await j(`https://lite-api.jup.ag/price/v3?ids=${mint}`); return Number(p[mint]?.usdPrice); }

async function build(asset, usd, mode, holder) {
  const px = await priceUsd(asset.mint);
  const mintInfo = await conn.getParsedAccountInfo(new PublicKey(asset.mint));
  const dec = asset.dec ?? mintInfo.value.data.parsed.info.decimals;
  const inAmount = BigInt(Math.floor((usd / px) * 10 ** dec));
  const quote = await j(`${JUP}/quote?inputMint=${asset.mint}&outputMint=${USDC}&amount=${inAmount}&slippageBps=50&restrictIntermediateTokens=true&maxAccounts=${mode === "streamflow" ? 24 : 40}`);
  const si = await pj(`${JUP}/swap-instructions`, { quoteResponse: quote, userPublicKey: holder.owner, wrapAndUnwrapSol: true, dynamicComputeUnitLimit: true, prioritizationFeeLamports: 0 });
  const user = new PublicKey(holder.owner);
  const minOut = BigInt(quote.otherAmountThreshold);
  const ixs = [ComputeBudgetProgram.setComputeUnitLimit({ units: 400000 }), ...(si.setupInstructions || []).map(toIx), toIx(si.swapInstruction), ...(si.cleanupInstruction ? [toIx(si.cleanupInstruction)] : [])];
  const extraSigners = [];
  if (mode === "vault") {
    // stand-in for our program's deposit: exactly the guaranteed minimum goes into a plan vault in the same tx
    const planPda = PublicKey.findProgramAddressSync([Buffer.from("plan"), user.toBuffer()], new PublicKey("Memo1UhkJRfHyvLMcVucJwxXeuD728EqVDDwQDxFMNo"))[0];
    const vault = getAssociatedTokenAddressSync(USDC, planPda, true);
    ixs.push(createAssociatedTokenAccountIdempotentInstruction(user, vault, planPda, USDC));
    ixs.push(createTransferCheckedInstruction(getAssociatedTokenAddressSync(USDC, user), USDC, vault, user, minOut, 6));
  } else {
    const sf = new SolanaStreamClient(RPC, ICluster.Mainnet);
    const now = Math.floor(Date.now() / 1000) + 3600;
    const weekly = new BN((minOut / 2n).toString());
    const { ixs: sixs, metadata } = await sf.prepareCreateInstructions({ recipient: Keypair.generate().publicKey.toBase58(), tokenId: USDC.toBase58(), name: "Semester wk", start: now, cliff: now, period: 604800, cliffAmount: weekly, amountPerPeriod: weekly, amount: weekly.muln(2), cancelableBySender: false, cancelableByRecipient: false, transferableBySender: false, transferableByRecipient: false, canTopup: false, canUpdateRate: false, canPause: false, automaticWithdrawal: false, withdrawalFrequency: 0 }, { sender: { publicKey: user } });
    ixs.push(...sixs.filter((i) => !i.programId.equals(new PublicKey("ComputeBudget111111111111111111111111111111"))));
    if (metadata) extraSigners.push(metadata.publicKey);
  }
  const alts = await Promise.all((si.addressLookupTableAddresses || []).map(async (a) => (await conn.getAddressLookupTable(new PublicKey(a))).value));
  const { blockhash } = await conn.getLatestBlockhash();
  const msg = new TransactionMessage({ payerKey: user, recentBlockhash: blockhash, instructions: ixs }).compileToV0Message(alts.filter(Boolean));
  const tx = new VersionedTransaction(msg);
  let size; try { size = tx.serialize().length; } catch (e) { size = "too large: " + e.message.slice(0, 60); }
  const sim = typeof size === "number" ? await conn.simulateTransaction(tx, { sigVerify: false, replaceRecentBlockhash: true, commitment: "processed" }) : null;
  return {
    asset: asset.sym, usd, mode, holder: holder.owner, route: quote.routePlan.map((r) => r.swapInfo.label).join(" > "),
    inAmount: quote.inAmount, outUsdc: Number(quote.outAmount) / 1e6, minOutUsdc: Number(minOut) / 1e6, priceImpactPct: Number(quote.priceImpactPct), slippageBps: quote.slippageBps,
    referenceUsdAtJupPrice: usd, executableShortfallPct: +(((usd - Number(quote.outAmount) / 1e6) / usd) * 100).toFixed(3),
    instructions: ixs.length, alts: alts.length, signers: msg.header.numRequiredSignatures + extraSigners.length * 0, txBytes: size, limit: 1232,
    simErr: sim ? JSON.stringify(sim.value.err) : "not simulated", computeUnits: sim?.value.unitsConsumed, logTail: sim?.value.err ? (sim.value.logs || []).slice(-4) : undefined,
  };
}

const out = [];
for (const a of ASSETS) {
  let holder;
  try { holder = await findHolder(a.mint, 150); } catch (e) { out.push({ asset: a.sym, error: e.message }); console.log(e.message); continue; }
  for (const [usd, mode] of [[10, "vault"], [100, "vault"], [10, "streamflow"]]) {
    try { const r = await build(a, usd, mode, a.sym === "SOL" ? holder : holder); out.push(r); console.log(JSON.stringify(r)); }
    catch (e) { out.push({ asset: a.sym, usd, mode, error: e.message.slice(0, 200) }); console.log("ERR", a.sym, usd, mode, e.message.slice(0, 200)); }
    await wait(1200);
  }
}
fs.mkdirSync("results", { recursive: true });
fs.writeFileSync(`results/s2-mainnet-sim${ONLY ? "-" + ONLY.join("_") : ""}.json`, JSON.stringify({ at: new Date().toISOString(), rpc: RPC, note: "unsigned simulateTransaction, sigVerify=false; nothing sent", out }, null, 2));
