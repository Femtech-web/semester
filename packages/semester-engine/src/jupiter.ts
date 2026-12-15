import { SLIPPAGE_BPS, USDC_MINT, type Quote, type QuoteFn } from "./index.ts";

const JUP = "https://lite-api.jup.ag/swap/v1";

export function jupiterQuoter(fetcher: typeof fetch = fetch): QuoteFn {
  return async (inputMint, inAmount) => {
    const url = `${JUP}/quote?inputMint=${inputMint}&outputMint=${USDC_MINT}&amount=${inAmount}&slippageBps=${SLIPPAGE_BPS}&restrictIntermediateTokens=true&maxAccounts=40`;
    for (let attempt = 0; attempt < 3; attempt++) {
      const r = await fetcher(url);
      if (r.status === 429) { await new Promise((res) => setTimeout(res, 1500 * (attempt + 1))); continue; }
      if (!r.ok) return null;
      const q: any = await r.json();
      if (!q.outAmount) return null;
      return {
        inAmount: BigInt(q.inAmount),
        outAmount: BigInt(q.outAmount),
        minOut: BigInt(q.otherAmountThreshold),
        priceImpactPct: Number(q.priceImpactPct) * 100,
        route: q.routePlan.map((s: any) => s.swapInfo.label).join(" > "),
        raw: q,
      } satisfies Quote;
    }
    return null;
  };
}

export async function swapInstructions(quote: Quote, user: string, fetcher: typeof fetch = fetch) {
  const r = await fetcher(`${JUP}/swap-instructions`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ quoteResponse: quote.raw, userPublicKey: user, wrapAndUnwrapSol: true, dynamicComputeUnitLimit: false }),
  });
  if (!r.ok) throw new Error(`Jupiter swap-instructions ${r.status}`);
  return r.json();
}
