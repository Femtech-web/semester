import { getAccount, getAssociatedTokenAddressSync } from "@solana/spl-token";
import { connection, json, testUsdc } from "@/lib/server";
import { Refusal, fail, pubkey, rateLimit } from "@/lib/guard";
import { loadSchedule } from "@/lib/check";
import { MIN_USDC, authorization, checkQuoteToken, checkSignature, createOrder, createQuote, getOrder, listBanks, quoteToken, resolveAccount, type Account, type Quote } from "@/lib/pulse";

// Cash-out runs in Pulse's test environment: Pulse simulates the USDC deposit, so no tokens leave the wallet.
export async function GET(req: Request) {
  try {
    rateLimit(req, "cashout");
    const order = new URL(req.url).searchParams.get("order");
    return json(order ? await getOrder(order) : { banks: await listBanks() });
  } catch (e) {
    const f = fail(e);
    return json(f.body, f.status);
  }
}

/** Only the plan's student can cash out, and only up to the test USDC they've actually received. */
async function studentBalance(scheduleArg: unknown, walletArg: unknown) {
  const schedule = pubkey(scheduleArg, "plan");
  const wallet = pubkey(walletArg, "wallet");
  const s = await loadSchedule(schedule);
  if (!s.recipient.equals(wallet)) throw new Refusal(403, "Only the student on this plan can cash out.");
  const ata = getAssociatedTokenAddressSync(testUsdc(), wallet);
  const amount = await getAccount(connection, ata).then((a) => a.amount).catch(() => 0n);
  return { wallet: wallet.toBase58(), usdc: Number(amount) / 1e6 };
}

export async function POST(req: Request) {
  try {
    rateLimit(req, "cashout");
    const b = await req.json().catch(() => ({}));
    if (b.action === "resolve") return json(await resolveAccount(String(b.bankCode ?? ""), b.accountNumber));

    const { wallet, usdc } = await studentBalance(b.schedule, b.wallet);
    if (b.action === "balance") return json({ usdc, min: MIN_USDC });
    if (b.action === "quote") {
      const amount = Math.floor(Number(b.amount) * 100) / 100;
      if (!(amount >= MIN_USDC)) throw new Refusal(400, `Pulse cashes out at least ${MIN_USDC} USDC.`);
      if (amount > usdc) throw new Refusal(400, `You've received ${usdc.toFixed(2)} USDC so far.`);
      const account = await resolveAccount(String(b.bankCode ?? ""), b.accountNumber);
      const quote = await createQuote(amount.toFixed(2));
      return json({ quote, account, token: quoteToken(quote, wallet), message: authorization({ wallet, quote, account }) });
    }
    if (b.action === "order") {
      const quote = b.quote as Quote, account = b.account as Account;
      if (!quote?.id || !account?.account_number) throw new Refusal(400, "Missing quote or bank account");
      checkQuoteToken(quote, wallet, b.token);
      if (Number(quote.source_amount) > usdc) throw new Refusal(400, `You've received ${usdc.toFixed(2)} USDC so far.`);
      const verified = await resolveAccount(account.bank_code, account.account_number);
      const signature = checkSignature(wallet, authorization({ wallet, quote, account: verified }), b.signature);
      return json(await createOrder({ quote, account: verified, signature }));
    }
    throw new Refusal(400, "Unknown action");
  } catch (e) {
    const f = fail(e);
    return json(f.body, f.status);
  }
}
