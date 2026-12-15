import { coingecko, json } from "@/lib/server";

export async function GET(req: Request) {
  const vs = new URL(req.url).searchParams.get("vs") || "ngn";
  try {
    return json(await coingecko().usdcIn(vs));
  } catch (e) {
    return json({ error: (e as Error).message }, 502);
  }
}
