// Naira cash-out through Pulse's test environment. Server-only: the key never reaches the browser.
// Only Pulse's reserved sandbox bank accounts and its documented test identity values are ever sent.
import { createHash, createHmac, createPublicKey, timingSafeEqual, verify } from "node:crypto";
import { PublicKey } from "@solana/web3.js";
import { ConfigError } from "@/lib/server";
import { Refusal } from "@/lib/guard";

const BASE = "https://engine-api.pilot.pulseshiga.io/v1";
export const SANDBOX_ACCOUNTS: Record<string, string> = {
  "1111111111": "completes",
  "7777777777": "completes slowly",
  "2222222222": "is rejected by the bank",
  "5555555555": "fails at payout",
  "9999999999": "expires",
};
const TEST_IDENTITY = { email: "sandbox-student@example.com", nin: "12345678901" };
export const MIN_USDC = 10;

function key() {
  const k = process.env.PULSE_API_KEY;
  if (!k) throw new ConfigError("PULSE_API_KEY is not set");
  if (!/test/i.test(k)) throw new ConfigError("PULSE_API_KEY must be a test-environment key");
  return k;
}

async function pulse<T>(path: string, body?: unknown): Promise<T> {
  const r = await fetch(`${BASE}${path}`, {
    method: body ? "POST" : "GET",
    headers: { "X-API-Key": key(), "content-type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(15_000),
  });
  const d = await r.json().catch(() => ({}));
  if (!r.ok || !d.status) throw new Refusal(r.status >= 500 ? 502 : 400, `Pulse: ${String(d.error ?? `request failed (${r.status})`).slice(0, 160)}`);
  return d.data as T;
}

export interface Bank { name: string; code: string }
export interface Account { account_number: string; account_name: string; bank_code: string; bank_name: string }
export interface Quote { id: string; rate: string; source_amount: string; destination_amount: string; expires_at: string }
export interface Order {
  id: string; reference: string; status: string; rate: string;
  source: { currency: string; network?: string; amount: string }; destination: { currency: string; amount: string };
  party?: { name: string }; credit?: { transaction_hash: string; confirmed_at: string };
  expires_at: string; created_at: string; updated_at: string;
}

let banks: { at: number; list: Bank[] } | null = null;
export async function listBanks() {
  if (!banks || Date.now() - banks.at > 3_600_000) banks = { at: Date.now(), list: await pulse<Bank[]>("/banks") };
  return banks.list;
}

export function sandboxAccount(v: unknown) {
  const n = String(v ?? "");
  if (!SANDBOX_ACCOUNTS[n]) throw new Refusal(400, "This is Pulse's test environment. Use one of its test account numbers, such as 1111111111.");
  return n;
}

export const resolveAccount = (bankCode: string, accountNumber: string) =>
  pulse<Account>("/banks/resolve", { bank_code: bankCode, account_number: sandboxAccount(accountNumber) });

export const createQuote = (usdc: string) =>
  pulse<Quote>("/quotes", { source_currency: "USDC", destination_currency: "NGN", network: "SOLANA", source_amount: usdc });

export const getOrder = (id: string) => {
  if (!/^[0-9a-f-]{36}$/i.test(id)) throw new Refusal(400, "Not an order id");
  return pulse<Order>(`/orders/${id}`);
};

// binds a quote's numbers to this server, so the student signs exactly what Pulse quoted
const mac = (q: Quote, wallet: string) => createHmac("sha256", key()).update(["semester-quote", q.id, q.source_amount, q.destination_amount, q.rate, wallet].join("|")).digest("hex");
export const quoteToken = mac;
export function checkQuoteToken(q: Quote, wallet: string, token: unknown) {
  const want = Buffer.from(mac(q, wallet), "hex"), got = Buffer.from(String(token ?? ""), "hex");
  if (got.length !== want.length || !timingSafeEqual(got, want)) throw new Refusal(400, "This quote wasn't issued here. Get a new quote.");
}

/** The exact text the student signs to authorize a cash-out. */
export function authorization(a: { wallet: string; quote: Quote; account: Account }) {
  return [
    "Semester cash-out (Pulse test environment)",
    `Wallet: ${a.wallet}`,
    `Send: ${a.quote.source_amount} USDC on Solana`,
    `Receive: NGN ${a.quote.destination_amount} at ${a.quote.rate} per USDC`,
    `Bank: ${a.account.bank_name}, account ending ${a.account.account_number.slice(-4)} (${a.account.account_name})`,
    `Quote: ${a.quote.id}`,
  ].join("\n");
}

const SPKI_ED25519 = Buffer.from("302a300506032b6570032100", "hex");
export function checkSignature(wallet: string, message: string, signatureB64: unknown) {
  const sig = Buffer.from(String(signatureB64 ?? ""), "base64");
  const pub = createPublicKey({ key: Buffer.concat([SPKI_ED25519, new PublicKey(wallet).toBuffer()]), format: "der", type: "spki" });
  if (sig.length !== 64 || !verify(null, Buffer.from(message), pub, sig)) throw new Refusal(403, "The student's signature doesn't match this cash-out.");
  return sig;
}

export async function createOrder(a: { quote: Quote; account: Account; signature: Buffer }) {
  return pulse<Order>("/offramp/orders", {
    reference: `semester-${createHash("sha256").update(a.signature).digest("hex").slice(0, 32)}`,
    quote_id: a.quote.id,
    beneficiary: { name: a.account.account_name, ...TEST_IDENTITY, bank_account: { bank_code: a.account.bank_code, account_number: sandboxAccount(a.account.account_number) } },
  });
}
