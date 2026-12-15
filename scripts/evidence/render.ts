// Prints a README evidence table from a results file. Run: node --import tsx scripts/evidence/render.ts docs/results/lifecycle.json
import fs from "node:fs";

const run = JSON.parse(fs.readFileSync(process.argv[2] ?? "docs/results/lifecycle.json", "utf8"));
const tx = (s: string) => `[${s.slice(0, 8)}…](https://explorer.solana.com/tx/${s}?cluster=devnet)`;
const kind: Record<string, string> = { tx: "done", refusal: "refused on chain", check: "live check", api: "refused by the API", keeper: "paid by the keeper", state: "state" };
console.log("| # | Step | What happened | Transaction |\n|---|---|---|---|");
run.steps.forEach((s: any, i: number) => console.log(`| ${i + 1} | ${s.title} | **${kind[s.kind] ?? s.kind}.** ${String(s.detail).replace(/\|/g, "/")} | ${s.sig ? tx(s.sig) : "–"} |`));
