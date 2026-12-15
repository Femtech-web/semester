import { ConfigError, coingecko, json } from "@/lib/server";

export async function GET(req: Request) {
  const vs = new URL(req.url).searchParams.get("vs") || "ngn";
  if (!/^[a-z]{3}$/.test(vs)) return json({ error: "Unsupported currency" }, 400);
  try {
    return json(await coingecko().usdcIn(vs), 200);
  } catch (e) {
    if (e instanceof ConfigError) { console.error(e.message); return json({ error: "Live rates are unavailable on this server right now." }, 503); }
    return json({ error: "CoinGecko didn't answer. Try again in a moment." }, 502);
  }
}
