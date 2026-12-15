// Cash-out through the app API in Pulse's test environment: refusals, then a signed order followed to its final status.
// Synthetic data only: Pulse's reserved test accounts and test NIN; Pulse simulates the deposit, so no tokens move.
// Run with the app up: APP_URL=http://localhost:3210 ACCOUNT=1111111111 node --env-file=.env --import tsx scripts/evidence/cashout-sandbox.ts
import { sign, createPrivateKey } from "node:crypto";
import { key } from "../lib.ts";
const APP = process.env.APP_URL ?? "http://localhost:3210";
const ACCOUNT = process.env.ACCOUNT ?? "1111111111";
const student = key("student"), wallet = student.publicKey.toBase58(), schedule = "GxzL7SLboJtCJKjQe6f6jNiAnFNPh4KNZsCEnE9sDvtC";
const post = async (b: any) => { const r = await fetch(`${APP}/api/cashout`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(b) }); const d = await r.json(); if (!r.ok) throw new Error(`${r.status} ${d.error}`); return d; };
console.log("balance", await post({ action: "balance", schedule, wallet }));
try { await post({ action: "balance", schedule, wallet: "11111111111111111111111111111111" }); } catch (e) { console.log("other wallet:", (e as Error).message); }
try { await post({ action: "quote", schedule, wallet, amount: "12", bankCode: "000013", accountNumber: "0123456789" }); } catch (e) { console.log("real-looking account:", (e as Error).message); }
const q = await post({ action: "quote", schedule, wallet, amount: "18.27", bankCode: "000013", accountNumber: ACCOUNT });
console.log("quote", q.quote.rate, q.quote.destination_amount, "\n" + q.message);
const priv = createPrivateKey({ key: Buffer.concat([Buffer.from("302e020100300506032b657004220420", "hex"), Buffer.from(student.secretKey.slice(0, 32))]), format: "der", type: "pkcs8" });
const signature = sign(null, Buffer.from(q.message), priv).toString("base64");
try { await post({ action: "order", schedule, wallet, quote: { ...q.quote, destination_amount: "99999" }, account: q.account, token: q.token, signature }); } catch (e) { console.log("tampered quote:", (e as Error).message); }
try { await post({ action: "order", schedule, wallet, quote: q.quote, account: q.account, token: q.token, signature: Buffer.alloc(64).toString("base64") }); } catch (e) { console.log("bad signature:", (e as Error).message); }
let o = await post({ action: "order", schedule, wallet, quote: q.quote, account: q.account, token: q.token, signature });
console.log("order", o.id, o.status);
const again = await post({ action: "order", schedule, wallet, quote: q.quote, account: q.account, token: q.token, signature }).catch((e) => ({ error: e.message }));
console.log("same authorization again:", again.id === o.id ? "same order (idempotent)" : JSON.stringify(again).slice(0, 120));
for (let i = 0; i < 25 && !["completed", "failed", "expired"].includes(o.status); i++) { await new Promise((r) => setTimeout(r, 5000)); o = await (await fetch(`${APP}/api/cashout?order=${o.id}`)).json(); console.log(new Date().toISOString().slice(11, 19), o.status); }
console.log(JSON.stringify({ id: o.id, reference: o.reference, status: o.status, rate: o.rate, source: o.source, destination: o.destination, credit: o.credit }, null, 1));
