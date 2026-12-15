// Tries to misuse the public demo API. Run against a running app: APP_URL=http://localhost:3210 node --env-file=.env --import tsx scripts/evidence/api-adversarial.ts
import fs from "node:fs";
import { Keypair, SystemProgram, Transaction } from "@solana/web3.js";
import { ROOT, conn, key } from "../lib.ts";

const APP = process.env.APP_URL ?? "http://localhost:3210";
const relayer = key("relayer");
const results: { attack: string; expected: string; got: string; pass: boolean }[] = [];
const post = async (path: string, body: unknown) => {
  const r = await fetch(APP + path, { method: "POST", headers: { "content-type": "application/json" }, body: typeof body === "string" ? body : JSON.stringify(body) });
  return { status: r.status, body: await r.json().catch(() => ({})) };
};
const record = (attack: string, expected: number[], got: { status: number; body: any }) => {
  const pass = expected.includes(got.status);
  results.push({ attack, expected: expected.join(" or "), got: `${got.status} ${got.body.error ?? ""}`.trim(), pass });
  console.log(`${pass ? "PASS" : "FAIL"} ${attack} -> ${got.status} ${got.body.error ?? ""}`);
};

const before = await conn.getBalance(relayer.publicKey);
const { blockhash } = await conn.getLatestBlockhash();
const drain = (payer = relayer.publicKey) => {
  const t = new Transaction().add(SystemProgram.transfer({ fromPubkey: relayer.publicKey, toPubkey: Keypair.generate().publicKey, lamports: 1_000_000_000 }));
  t.feePayer = payer; t.recentBlockhash = blockhash;
  return t.serialize({ requireAllSignatures: false, verifySignatures: false }).toString("base64");
};

record("Submit a transaction that moves the relayer's SOL", [403], await post("/api/submit", { tx: drain() }));
const other = Keypair.generate();
const foreign = new Transaction().add(SystemProgram.transfer({ fromPubkey: other.publicKey, toPubkey: other.publicKey, lamports: 1 }));
foreign.feePayer = other.publicKey; foreign.recentBlockhash = blockhash; foreign.sign(other);
record("Submit someone else's transaction through the relayer", [403], await post("/api/submit", { tx: foreign.serialize().toString("base64") }));
record("Submit garbage", [400], await post("/api/submit", { tx: "bm90IGEgdHJhbnNhY3Rpb24=" }));
record("Submit an oversized payload", [400], await post("/api/submit", { tx: "A".repeat(5000) }));
record("Submit malformed JSON", [400], await post("/api/submit", "{not json"));

const live = fs.readFileSync(`${ROOT}/deployments/demo-plan-path.txt`, "utf8").trim();
const [path, q] = live.split("?");
const schedule = path.split("/").pop()!;
const p = new URLSearchParams(q).get("p")!;
const usdc = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
record("Sponsor with a malformed wallet address", [400], await post("/api/sponsor", { schedule, funder: "not-a-key", mint: usdc, firstPeriod: 9, weeks: 1, p }));
record("Sponsor 99 weeks at once", [400], await post("/api/sponsor", { schedule, funder: other.publicKey.toBase58(), mint: usdc, firstPeriod: 9, weeks: 99, p }));
record("Sponsor a negative week", [400], await post("/api/sponsor", { schedule, funder: other.publicKey.toBase58(), mint: usdc, firstPeriod: -1, weeks: 1, p }));
record("Sponsor a 'plan' that's really the relayer's wallet", [404], await post("/api/sponsor", { schedule: relayer.publicKey.toBase58(), funder: other.publicKey.toBase58(), mint: usdc, firstPeriod: 0, weeks: 1, p }));
record("Sponsor without the link's plan details", [409], await post("/api/sponsor", { schedule, funder: other.publicKey.toBase58(), mint: usdc, firstPeriod: 9, weeks: 1 }));
const tampered = Buffer.from(JSON.stringify({ ...JSON.parse(Buffer.from(p.replace(/-/g, "+").replace(/_/g, "/"), "base64").toString()), name: "Scammer" })).toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
record("Sponsor through a link renamed to someone else", [409], await post("/api/sponsor", { schedule, funder: other.publicKey.toBase58(), mint: usdc, firstPeriod: 9, weeks: 1, p: tampered }));
record("Create a plan paying 1,000,000 USDC a week", [400, 429], await post("/api/plan", { recipient: other.publicKey.toBase58(), name: "X", currency: "usd", weeklyLocal: 1_000_000, weeks: 4 }));
record("Release a plan with nothing due", [409], await post("/api/release", { schedule }));
const openWeek = Number(process.env.OPEN_WEEK ?? 12);
record("Confirm with a stale preview (approved 3 weeks, market now gives 1)", [409], await post("/api/sponsor", { schedule, funder: other.publicKey.toBase58(), mint: usdc, firstPeriod: openWeek, weeks: 1, expectWeeks: 3, p }));

let limited = { status: 0, body: {} as any };
for (let i = 0; i < 8; i++) limited = await post("/api/plan", { recipient: "bad", name: "x", weeklyLocal: 1, weeks: 1 });
record("Hammer plan creation from one address", [429], limited);

const pages = ["/", "/new", "/proof", path + "?" + q];
const secrets = [process.env.COINGECKO_API_KEY!, ...["relayer", "mintauth", "deployer"].map((n) => JSON.stringify(JSON.parse(fs.readFileSync(`${ROOT}/.secrets/${n}.json`, "utf8"))).slice(1, 40))];
let leaks = 0, scanned = 0;
for (const pg of pages) {
  const html = await (await fetch(APP + pg)).text();
  const assets = [...html.matchAll(/\/_next\/static\/[^"']+\.js/g)].map((m) => m[0]);
  for (const body of [html, ...(await Promise.all([...new Set(assets)].map(async (a) => (await fetch(APP + a)).text())))]) {
    scanned++;
    for (const s of secrets) if (s && body.includes(s)) leaks++;
  }
}
results.push({ attack: `Look for the CoinGecko key or any keypair in ${scanned} pages and scripts`, expected: "0 found", got: `${leaks} found`, pass: leaks === 0 });
console.log(`${leaks === 0 ? "PASS" : "FAIL"} secrets in ${scanned} pages and scripts: ${leaks}`);

const after = await conn.getBalance(relayer.publicKey);
results.push({ attack: "Relayer balance after every attack", expected: "unchanged", got: `${(after - before) / 1e9} SOL`, pass: after === before });
console.log(`${after === before ? "PASS" : "FAIL"} relayer balance change ${(after - before) / 1e9} SOL`);
fs.writeFileSync(`${ROOT}/docs/results/api-adversarial.json`, JSON.stringify({ at: new Date().toISOString(), app: APP, results }, null, 2));
