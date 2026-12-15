import { decodeAllotError } from "allot-sdk";
import { json, submit } from "@/lib/server";

export async function POST(req: Request) {
  const { tx } = await req.json();
  try {
    return json({ sig: await submit(tx) });
  } catch (e) {
    const known = decodeAllotError(e);
    return json({ error: known?.message ?? (e as Error).message.slice(0, 300), code: known?.code }, 400);
  }
}
