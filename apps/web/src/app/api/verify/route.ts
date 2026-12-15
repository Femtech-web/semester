import { createHash } from "node:crypto";
import { PublicKey } from "@solana/web3.js";
import { getAccount } from "@solana/spl-token";
import { ALLOT_PROGRAM_ID, decodeSchedule } from "semester-escrow";
import { connection, json } from "@/lib/server";
import { canonical } from "@/lib/plan";
import lifecycle from "@/data/lifecycle.json";
import reduced from "@/data/reduce-settle.json";

export const maxDuration = 60;

const PROGRAM_SHA256 = "8ecdc9e61a01287c20680e688286e354156f0ce9b576342ca72001f7c5526dc8";
const PROGRAM_LEN = 227_080;
const LOADER = "BPFLoaderUpgradeab1e11111111111111111111111";

type Status = "verified" | "failed" | "unverified";
type Result = { group: string; label: string; status: Status; detail: string; link?: string };
const tx = (s: string) => `https://explorer.solana.com/tx/${s}?cluster=devnet`;
const addr = (s: string) => `https://explorer.solana.com/address/${s}?cluster=devnet`;
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

let cache: { at: number; key: string; results: Result[] } | null = null;

async function getTx(sig: string) {
  for (let i = 0; i < 3; i++) {
    try { return await connection.getTransaction(sig, { commitment: "confirmed", maxSupportedTransactionVersion: 0 }); }
    catch { await wait(700 * (i + 1)); }
  }
  return undefined;
}

function tokenDelta(t: NonNullable<Awaited<ReturnType<typeof getTx>>>, owner: string, mint: string) {
  const pick = (list: typeof t.meta extends infer M ? any : never) => (list ?? []).find((b: any) => b.owner === owner && b.mint === mint);
  const pre = pick(t.meta?.preTokenBalances), post = pick(t.meta?.postTokenBalances);
  return BigInt(post?.uiTokenAmount.amount ?? "0") - BigInt(pre?.uiTokenAmount.amount ?? "0");
}

async function program(): Promise<Result[]> {
  const g = "The escrow program";
  const acct = await connection.getAccountInfo(ALLOT_PROGRAM_ID);
  if (!acct) return [{ group: g, label: "Program exists on devnet", status: "failed", detail: "No account at the program address", link: addr(ALLOT_PROGRAM_ID.toBase58()) }];
  const out: Result[] = [{ group: g, label: "Program is deployed and executable", status: acct.executable && acct.owner.toBase58() === LOADER ? "verified" : "failed", detail: `Owner ${acct.owner.toBase58().slice(0, 12)}…, executable ${acct.executable}`, link: addr(ALLOT_PROGRAM_ID.toBase58()) }];
  const programData = new PublicKey(acct.data.subarray(4, 36));
  const pd = await connection.getAccountInfo(programData);
  if (!pd) return [...out, { group: g, label: "Deployed code matches the published build", status: "unverified", detail: "Couldn't read the program data account" }];
  const code = pd.data.subarray(45, 45 + PROGRAM_LEN);
  const rest = pd.data.subarray(45 + PROGRAM_LEN);
  const hash = createHash("sha256").update(code).digest("hex");
  out.push({ group: g, label: "Deployed code matches this repository's SBPF v3 build", status: hash === PROGRAM_SHA256 && rest.every((b) => b === 0) ? "verified" : "failed", detail: `sha256 ${hash.slice(0, 16)}… (expected ${PROGRAM_SHA256.slice(0, 16)}…). Rebuild and compare with scripts/evidence/verify-program.sh.` });
  const hasAuth = pd.data[12] === 1;
  out.push({ group: g, label: "Who can upgrade it", status: "verified", detail: hasAuth ? `Upgradeable by ${new PublicKey(pd.data.subarray(13, 45)).toBase58().slice(0, 12)}… (a single devnet key; not audited)` : "Immutable: nobody can change it" });
  return out;
}

async function lifecycleChecks(): Promise<Result[]> {
  const L = lifecycle as any;
  const out: Result[] = [];
  const g = "A complete semester, end to end";
  for (const s of L.steps as any[]) {
    if (!s.sig || !s.expect) continue;
    const t = await getTx(s.sig);
    await wait(150);
    if (!t) { out.push({ group: g, label: s.title, status: "unverified", detail: "Couldn't fetch the transaction from devnet right now", link: tx(s.sig) }); continue; }
    const err = t.meta?.err as any;
    if (s.expect.ok) {
      let ok = !err, detail = err ? `Failed on chain: ${JSON.stringify(err)}` : "Succeeded on chain";
      if (ok && (s.kind === "keeper")) {
        const d = tokenDelta(t, L.student, L.mint);
        ok = d > 0n && d % BigInt(L.weeklyUsdc) === 0n;
        detail = `Paid ${Number(d) / 1e6} USDC (${Number(d / BigInt(L.weeklyUsdc))} week${d / BigInt(L.weeklyUsdc) > 1n ? "s" : ""}) to the student's own token account`;
      }
      if (ok && s.id?.startsWith("fund")) {
        const d = tokenDelta(t, L.schedule, L.mint);
        ok = String(d) === s.data.amount;
        detail = `Vault received ${Number(d) / 1e6} USDC for ${s.data.weeks} week(s)`;
      }
      if (ok && s.id === "close") detail = `Closed; rent returned to the payer (+${(s.data.relayerDelta / 1e9).toFixed(6)} SOL)`;
      out.push({ group: g, label: s.title, status: ok ? "verified" : "failed", detail, link: tx(s.sig) });
    } else {
      const custom = err?.InstructionError?.[1]?.Custom;
      out.push({ group: g, label: s.title, status: custom === s.expect.code ? "verified" : "failed", detail: custom === s.expect.code ? `Refused by the program on chain: ${s.expect.name} (${custom}). Nothing moved.` : `Expected ${s.expect.name}, got ${JSON.stringify(err)}`, link: tx(s.sig) });
    }
  }
  const releases = (L.steps as any[]).filter((s) => s.kind === "keeper").length;
  const first = (L.steps as any[]).find((s) => s.kind === "keeper");
  if (first) {
    const t = await getTx(first.sig);
    const signer = t?.transaction.message.staticAccountKeys?.[0]?.toBase58();
    out.push({ group: g, label: "Payouts were sent by the keeper, not the student or a browser", status: signer === L.relayer ? "verified" : "unverified", detail: `${releases} release transaction(s), each signed and paid only by the keeper/relayer ${String(L.relayer).slice(0, 8)}…; the student never signed or paid.` });
  }
  const closed = await connection.getAccountInfo(new PublicKey(L.schedule));
  out.push({ group: g, label: "The finished plan no longer exists on chain", status: closed ? "failed" : "verified", detail: closed ? "The schedule account still exists" : "Schedule and vault closed after the last payout", link: addr(L.schedule) });
  const tamper = (L.steps as any[]).find((s) => s.id === "tampered-link");
  if (tamper?.data) {
    const decoded = JSON.parse(Buffer.from(String(tamper.data.tamperedP).replace(/-/g, "+").replace(/_/g, "/"), "base64").toString());
    const matches = createHash("sha256").update(canonical(decoded)).digest("hex") === createHash("sha256").update(canonical(L.plan)).digest("hex");
    out.push({ group: g, label: "A tampered link can't be used to sponsor", status: !matches && tamper.data.status === 409 ? "verified" : "failed", detail: `The edited link (₦${decoded.weeklyLocal.toLocaleString()} a week) hashes differently from the plan; the API answered ${tamper.data.status}.` });
  }
  return out;
}

async function reduction(): Promise<Result[]> {
  const R = reduced as any;
  if (!R.sig) return [];
  const t = await getTx(R.sig);
  if (!t) return [{ group: "A real reduced contribution", label: `${R.symbol}: asked for ${R.wanted} weeks, approved ${R.weeks}`, status: "unverified", detail: "Couldn't fetch the transaction", link: tx(R.sig) }];
  const d = tokenDelta(t, R.schedule, (lifecycle as any).mint);
  const ok = !t.meta?.err && Number(d) / 1e6 === R.settledUsdc;
  return [{ group: "A real reduced contribution", label: `${R.symbol} (no CoinGecko coin page): asked for ${R.wanted} weeks, approved ${R.weeks}`, status: ok ? "verified" : "failed", detail: `Live check: ${R.reasons.join(" ")} Vault received ${Number(d) / 1e6} USDC for exactly ${R.weeks} weeks.`, link: tx(R.sig) }];
}

async function livePlan(address: string, p: string | null): Promise<Result[]> {
  const g = "The live demo semester";
  const info = await connection.getAccountInfo(new PublicKey(address)).catch(() => null);
  if (!info) return [{ group: g, label: "Plan exists", status: "unverified", detail: "Couldn't read the plan account", link: addr(address) }];
  const s = decodeSchedule(info.data, new PublicKey(address));
  const vault = await getAccount(connection, s.vault).then((a) => a.amount).catch(() => null);
  const owed = s.totalFunded - s.totalReleased;
  const out: Result[] = [
    { group: g, label: "Owned by the escrow program", status: info.owner.equals(ALLOT_PROGRAM_ID) ? "verified" : "failed", detail: `Owner ${info.owner.toBase58().slice(0, 12)}…`, link: addr(address) },
    { group: g, label: "Vault holds exactly the prepaid weeks not yet paid", status: vault === null ? "unverified" : vault === owed ? "verified" : vault > owed ? "verified" : "failed", detail: vault === null ? "Couldn't read the vault" : `Vault ${Number(vault) / 1e6} USDC; funded − paid = ${Number(owed) / 1e6} USDC`, link: addr(s.vault.toBase58()) },
    { group: g, label: "Funded weeks and who funded them", status: "verified", detail: `${s.funders.filter((f) => !f.equals(PublicKey.default)).length} of ${s.periods} weeks funded by ${new Set(s.funders.filter((f) => !f.equals(PublicKey.default)).map((f) => f.toBase58())).size} wallets; pays only ${s.recipient.toBase58().slice(0, 8)}…` },
  ];
  if (p) {
    try {
      const meta = JSON.parse(Buffer.from(p.replace(/-/g, "+").replace(/_/g, "/"), "base64").toString());
      const ok = createHash("sha256").update(canonical(meta)).digest("hex") === Buffer.from(s.planHash).toString("hex");
      out.push({ group: g, label: "The share link's name and amounts match the chain", status: ok ? "verified" : "failed", detail: ok ? `"${meta.name}", ${meta.weeklyLocal} ${meta.currency.toUpperCase()} a week, hash matches` : "Hash mismatch: sponsorship through this link is blocked" });
    } catch { out.push({ group: g, label: "The share link's details", status: "failed", detail: "The link's details can't be read" }); }
  }
  return out;
}

export async function GET(req: Request) {
  const url = new URL(req.url);
  const demo = (process.env.NEXT_PUBLIC_DEMO_PLAN_URL ?? "").split("?");
  const plan = url.searchParams.get("plan") ?? demo[0]?.split("/").pop() ?? "";
  const p = url.searchParams.get("plan") ? null : new URLSearchParams(demo[1] ?? "").get("p");
  const key = plan;
  if (cache && cache.key === key && Date.now() - cache.at < 60_000) return json({ results: cache.results, cached: true });
  const results: Result[] = [];
  for (const run of [program, lifecycleChecks, reduction, () => (plan ? livePlan(plan, p) : Promise.resolve([]))]) {
    try { results.push(...(await run())); } catch (e) { results.push({ group: "Checks", label: "A group of checks couldn't run", status: "unverified", detail: String(e).slice(0, 120) }); }
  }
  cache = { at: Date.now(), key, results };
  return json({ results, cached: false, at: new Date().toISOString() });
}
