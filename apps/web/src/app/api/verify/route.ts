import { createHash } from "node:crypto";
import { PublicKey } from "@solana/web3.js";
import { getAccount } from "@solana/spl-token";
import { ALLOT_PROGRAM_ID, decodeSchedule } from "semester-escrow";
import { connection, json } from "@/lib/server";
import { canonical } from "@/lib/plan";
import lifecycle from "@/data/lifecycle.json";
import reduced from "@/data/reduce-settle.json";

export const maxDuration = 60;

// The SBPF v3 build of this repository's escrow source; see scripts/evidence/verify-program.sh.
const PROGRAM_SHA256 = "dd65d8692863807d9e8ef8f27c514385e1f3655273c692fe145d01e62fd8f55c";
const PROGRAM_LEN = 232_144;
const LOADER = "BPFLoaderUpgradeab1e11111111111111111111111";

type Status = "verified" | "failed" | "unverified";
type Result = { group: string; label: string; status: Status; detail: string; source: "live chain" | "live API"; link?: string };
const txUrl = (s: string) => `https://explorer.solana.com/tx/${s}?cluster=devnet`;
const addrUrl = (s: string) => `https://explorer.solana.com/address/${s}?cluster=devnet`;
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
let cache: { at: number; key: string; results: Result[] } | null = null;

async function retry<T>(fn: () => Promise<T>): Promise<T | undefined> {
  for (let i = 0; i < 4; i++) { try { const v = await fn(); if (v !== null || i === 3) return v; } catch {} await wait(700 * (i + 1)); }
  return undefined;
}
async function pool<T, R>(items: T[], n: number, fn: (t: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => { while (next < items.length) { const i = next++; out[i] = await fn(items[i]); } }));
  return out;
}
const getTx = (sig: string) => retry(() => connection.getTransaction(sig, { commitment: "confirmed", maxSupportedTransactionVersion: 0 }));
type Tx = NonNullable<Awaited<ReturnType<typeof getTx>>>;
const signers = (t: Tx) => { const m = t.transaction.message; return m.staticAccountKeys.slice(0, m.header.numRequiredSignatures).map((k) => k.toBase58()); };
function tokenDelta(t: Tx, owner: string, mint: string) {
  const find = (l: any[] | null | undefined) => (l ?? []).find((b) => b.owner === owner && b.mint === mint);
  return BigInt(find(t.meta?.postTokenBalances)?.uiTokenAmount.amount ?? "0") - BigInt(find(t.meta?.preTokenBalances)?.uiTokenAmount.amount ?? "0");
}
function lamportDelta(t: Tx, who: string) {
  const i = t.transaction.message.staticAccountKeys.findIndex((k) => k.toBase58() === who);
  return i < 0 ? 0 : t.meta!.postBalances[i] - t.meta!.preBalances[i];
}

async function program(): Promise<Result[]> {
  const g = "The escrow program";
  const acct = await retry(() => connection.getAccountInfo(ALLOT_PROGRAM_ID));
  if (!acct) return [{ group: g, label: "Program is deployed", status: "unverified", detail: "Couldn't read the program account right now", source: "live chain", link: addrUrl(ALLOT_PROGRAM_ID.toBase58()) }];
  const out: Result[] = [{ group: g, label: "Program is deployed and executable", status: acct.executable && acct.owner.toBase58() === LOADER ? "verified" : "failed", detail: `Owned by the upgradeable loader; executable: ${acct.executable}`, source: "live chain", link: addrUrl(ALLOT_PROGRAM_ID.toBase58()) }];
  const pd = await retry(() => connection.getAccountInfo(new PublicKey(acct.data.subarray(4, 36))));
  if (!pd) return [...out, { group: g, label: "Deployed code matches this repository", status: "unverified", detail: "Couldn't read the program data", source: "live chain" }];
  const hash = createHash("sha256").update(pd.data.subarray(45, 45 + PROGRAM_LEN)).digest("hex");
  out.push({ group: g, label: "Deployed code is this repository's build, byte for byte", status: hash === PROGRAM_SHA256 && pd.data.subarray(45 + PROGRAM_LEN).every((b) => b === 0) ? "verified" : "failed", detail: `sha256 of the deployed bytes ${hash.slice(0, 16)}…, expected ${PROGRAM_SHA256.slice(0, 16)}…. Rebuild and compare with scripts/evidence/verify-program.sh.`, source: "live chain" });
  out.push({ group: g, label: "Who can change it", status: "verified", detail: pd.data[12] === 1 ? `Upgradeable by one devnet key, ${new PublicKey(pd.data.subarray(13, 45)).toBase58().slice(0, 10)}…. Not audited.` : "Immutable: nobody can change it", source: "live chain" });
  return out;
}

async function semester(): Promise<Result[]> {
  const L = lifecycle as any;
  if (!L.steps?.length) return [];
  const g = "A complete semester, end to end";
  const weekly = BigInt(L.weeklyUsdc);
  const withSig = (L.steps as any[]).filter((s) => s.sig && s.expect);
  const txs = await pool(withSig, 2, (s) => getTx(s.sig));
  const out: Result[] = [];
  let paidTotal = 0n, fundedTotal = 0n, releasesOk = 0, releases = 0, missing = 0;
  withSig.forEach((s, i) => {
    const t = txs[i];
    if (!t) { missing++; out.push({ group: g, label: s.title, status: "unverified", detail: "Couldn't fetch this transaction from devnet right now", source: "live chain", link: txUrl(s.sig) }); return; }
    const err = t.meta?.err as any;
    if (!s.expect.ok) {
      const code = err?.InstructionError?.[1]?.Custom;
      out.push({ group: g, label: s.title, status: code === s.expect.code ? "verified" : "failed", detail: code === s.expect.code ? `Failed inside the program with ${s.expect.name} (${code}); no tokens moved.` : `Expected ${s.expect.name}; the chain shows ${JSON.stringify(err)}`, source: "live chain", link: txUrl(s.sig) });
      return;
    }
    if (err) { out.push({ group: g, label: s.title, status: "failed", detail: `Failed on chain: ${JSON.stringify(err)}`, source: "live chain", link: txUrl(s.sig) }); return; }
    if (s.id?.startsWith("fund")) {
      const d = tokenDelta(t, L.schedule, L.mint);
      fundedTotal += d;
      const ok = d === BigInt(s.data.amount) && signers(t).includes(s.data.funder);
      out.push({ group: g, label: s.title, status: ok ? "verified" : "failed", detail: `The vault received ${Number(d) / 1e6} USDC (${Number(d / weekly)} week${d / weekly > 1n ? "s" : ""}), signed by the sponsor ${s.data.funder.slice(0, 6)}…`, source: "live chain", link: txUrl(s.sig) });
    } else if (s.kind === "keeper") {
      releases++;
      const d = tokenDelta(t, L.student, L.mint);
      paidTotal += d;
      const started = Math.min(L.weeks, Math.floor(((t.blockTime ?? 0) - L.plan.start) / L.weekSecs) + 1);
      const by = signers(t);
      const ok = d > 0n && d % weekly === 0n && by.length === 1 && by[0] === L.relayer && Number(paidTotal / weekly) <= started;
      if (ok) releasesOk++;
      out.push({ group: g, label: s.title, status: ok ? "verified" : "failed", detail: `Paid ${Number(d) / 1e6} USDC (${Number(d / weekly)} week${d / weekly > 1n ? "s" : ""}) into the student's own account at ${new Date((t.blockTime ?? 0) * 1000).toISOString().slice(11, 19)} UTC, when ${started} week(s) had started. Signed only by the keeper ${String(L.relayer).slice(0, 6)}…, not by the student.`, source: "live chain", link: txUrl(s.sig) });
    } else if (s.id === "close") {
      const fee = t.meta?.fee ?? 0;
      const returned = lamportDelta(t, L.relayer) + fee;
      out.push({ group: g, label: s.title, status: returned > 0 ? "verified" : "failed", detail: `Recomputed from the transaction: ${(returned / 1e9).toFixed(6)} SOL of rent went back to the payer that put it up (fee ${(fee / 1e9).toFixed(6)} SOL).`, source: "live chain", link: txUrl(s.sig) });
    } else {
      out.push({ group: g, label: s.title, status: "verified", detail: "Succeeded on chain", source: "live chain", link: txUrl(s.sig) });
    }
  });
  out.push({ group: g, label: "Every funded week was paid, and nothing more", status: missing ? "unverified" : paidTotal === fundedTotal && releasesOk === releases && releases > 0 ? "verified" : "failed", detail: `Sponsors put in ${Number(fundedTotal) / 1e6} USDC; the keeper paid out ${Number(paidTotal) / 1e6} USDC across ${releases} releases, each signed by the keeper alone.`, source: "live chain" });
  const closed = await retry(() => connection.getAccountInfo(new PublicKey(L.schedule)));
  out.push({ group: g, label: "The finished plan is closed", status: closed === null ? "verified" : closed ? "failed" : "unverified", detail: closed === null ? "The schedule account no longer exists on chain" : "The schedule account still exists", source: "live chain", link: addrUrl(L.schedule) });
  return out;
}

async function reduction(): Promise<Result[]> {
  const R = reduced as any;
  if (!R.sig) return [];
  const g = "Market checks that changed the outcome";
  const t = await getTx(R.sig);
  if (!t) return [{ group: g, label: `${R.symbol}: asked for ${R.wanted} weeks, settled ${R.weeks}`, status: "unverified", detail: "Couldn't fetch the transaction", source: "live chain", link: txUrl(R.sig) }];
  const d = tokenDelta(t, R.schedule, (lifecycle as any).mint);
  return [{ group: g, label: `${R.symbol} (no CoinGecko coin page): asked for ${R.wanted} weeks, settled ${R.weeks}`, status: !t.meta?.err && Number(d) / 1e6 === R.settledUsdc ? "verified" : "failed", detail: `Recorded live check: ${R.reasons.join(" ")} The chain shows the vault received ${Number(d) / 1e6} USDC, exactly ${R.weeks} weeks.`, source: "live chain", link: txUrl(R.sig) }];
}

async function livePlan(address: string, p: string | null, origin: string): Promise<Result[]> {
  const g = "The live demo semester";
  const info = await retry(() => connection.getAccountInfo(new PublicKey(address)));
  if (!info) return [{ group: g, label: "Plan can be read", status: "unverified", detail: "Couldn't read the plan account right now", source: "live chain", link: addrUrl(address) }];
  const s = decodeSchedule(info.data, new PublicKey(address));
  const vault = await retry(() => getAccount(connection, s.vault).then((a) => a.amount));
  const owed = s.totalFunded - s.totalReleased;
  const funders = s.funders.filter((f) => !f.equals(PublicKey.default));
  const out: Result[] = [
    { group: g, label: "Owned by the escrow program and pays one student", status: info.owner.equals(ALLOT_PROGRAM_ID) ? "verified" : "failed", detail: `Pays only ${s.recipient.toBase58().slice(0, 8)}…`, source: "live chain", link: addrUrl(address) },
    vault === undefined
      ? { group: g, label: "The vault covers every prepaid week not yet paid", status: "unverified", detail: "Couldn't read the vault", source: "live chain" }
      : { group: g, label: "The vault covers every prepaid week not yet paid", status: vault >= owed ? "verified" : "failed", detail: `Owed to the student: ${Number(owed) / 1e6} USDC (${Number(owed / s.amountPerPeriod)} weeks). The vault holds ${Number(vault) / 1e6} USDC${vault > owed ? `, of which ${Number(vault - owed) / 1e6} USDC is surplus sent outside \`fund\` (paid to the student at close)` : "; no surplus"}.`, source: "live chain", link: addrUrl(s.vault.toBase58()) },
    { group: g, label: "Funded weeks and who funded them", status: "verified", detail: `${funders.length} of ${s.periods} weeks prepaid by ${new Set(funders.map((f) => f.toBase58())).size} wallets`, source: "live chain" },
  ];
  if (p) {
    let meta: any = null;
    try { meta = JSON.parse(Buffer.from(p.replace(/-/g, "+").replace(/_/g, "/"), "base64").toString()); } catch {}
    const ok = !!meta && createHash("sha256").update(canonical(meta)).digest("hex") === Buffer.from(s.planHash).toString("hex");
    out.push({ group: g, label: "The share link's name and amounts match the chain", status: ok ? "verified" : "failed", detail: ok ? `"${meta.name}", ${Number(meta.weeklyLocal).toLocaleString()} ${String(meta.currency).toUpperCase()} a week` : "Hash mismatch", source: "live chain" });
    if (meta) {
      const tampered = Buffer.from(JSON.stringify({ ...meta, weeklyLocal: meta.weeklyLocal * 10 })).toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
      const r = await retry(() => fetch(`${origin}/api/check`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ schedule: address, mint: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v", firstPeriod: 0, weeks: 1, p: tampered }) }).then(async (x) => ({ status: x.status, body: await x.json() })));
      out.push({ group: g, label: "A link edited to ask for 10× the amount is refused", status: r?.status === 409 ? "verified" : r ? "failed" : "unverified", detail: r ? `Sent just now to this server's /api/check: HTTP ${r.status}, "${r.body.error}"` : "The endpoint didn't answer", source: "live API" });
    }
  }
  return out;
}

export async function GET(req: Request) {
  const url = new URL(req.url);
  const demo = (process.env.NEXT_PUBLIC_DEMO_PLAN_URL ?? "").split("?");
  const plan = demo[0]?.split("/").pop() ?? "";
  const p = new URLSearchParams(demo[1] ?? "").get("p");
  if (cache && cache.key === plan && Date.now() - cache.at < 60_000) return json({ results: cache.results, cached: true, at: new Date(cache.at).toISOString() });
  const settle = (x: Promise<Result[]>) => x.catch((e) => [{ group: "Checks", label: "A group of checks couldn't run", status: "unverified" as Status, detail: String(e).slice(0, 120), source: "live chain" as const }]);
  const groups = await Promise.all([settle(program()), settle(semester()), settle(reduction()), settle(plan ? livePlan(plan, p, url.origin) : Promise.resolve([]))]);
  const results = groups.flat();
  cache = { at: Date.now(), key: plan, results };
  return json({ results, cached: false, at: new Date().toISOString() });
}
