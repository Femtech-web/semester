import type { Market } from "./index.ts";

const BASE = "https://pro-api.coingecko.com/api/v3";

export class CoinGecko {
  constructor(private key: string, private fetcher: typeof fetch = fetch) {}

  async get<T = any>(path: string): Promise<T> {
    let last: unknown;
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const r = await this.fetcher(BASE + path, { headers: { "x-cg-pro-api-key": this.key, accept: "application/json" }, signal: AbortSignal.timeout(15_000) });
        if (r.status === 429 || r.status >= 500) throw new Error(`CoinGecko ${path.split("?")[0]} ${r.status}`);
        if (!r.ok) throw Object.assign(new Error(`CoinGecko ${path.split("?")[0]} ${r.status}`), { final: true });
        return (await r.json()) as T;
      } catch (e) {
        if ((e as { final?: boolean }).final) throw e;
        last = e;
        await new Promise((res) => setTimeout(res, 1000 * (attempt + 1)));
      }
    }
    throw last;
  }

  /** USDC priced in a local currency, e.g. "ngn". */
  async usdcIn(vs: string): Promise<{ rate: number; updatedAt: number }> {
    const d = await this.get(`/simple/price?ids=usd-coin&vs_currencies=${vs}&include_last_updated_at=true`);
    return { rate: d["usd-coin"][vs], updatedAt: d["usd-coin"].last_updated_at };
  }

  /** Onchain price, reserves, 24h volume, last trade and the deepest pool for a Solana token. */
  async market(mint: string): Promise<Market> {
    const [simple, token, pools] = await Promise.all([
      this.get(`/onchain/simple/networks/solana/token_price/${mint}?include_total_reserve_in_usd=true&include_24hr_vol=true&include_inactive_source=true`),
      this.get(`/onchain/networks/solana/tokens/${mint}`),
      this.get(`/onchain/networks/solana/tokens/${mint}/pools?page=1`),
    ]);
    const a = simple.data.attributes;
    const price = a.token_prices?.[mint];
    const lastTrade = a.last_trade_timestamp?.[mint];
    const t = token.data.attributes;
    const top = pools.data?.[0];
    return {
      priceUsd: price ? Number(price) : null,
      reserveUsd: a.total_reserve_in_usd?.[mint] ? Number(a.total_reserve_in_usd[mint]) : null,
      volume24hUsd: a.h24_volume_usd?.[mint] ? Number(a.h24_volume_usd[mint]) : null,
      lastTradeAt: lastTrade ? Number(lastTrade) : null,
      coinId: t.coingecko_coin_id ?? null,
      symbol: t.symbol ?? null,
      decimals: Number(t.decimals),
      topPool: top
        ? { address: top.attributes.address, dex: top.relationships.dex.data.id, reserveUsd: Number(top.attributes.reserve_in_usd), trades24h: top.attributes.transactions.h24.buys + top.attributes.transactions.h24.sells }
        : null,
      fetchedAt: Math.floor(Date.now() / 1000),
    };
  }
}
