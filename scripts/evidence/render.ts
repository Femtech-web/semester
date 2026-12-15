// Prints the README evidence table from docs/results/devnet-run.json.
import fs from "node:fs";

const run = JSON.parse(fs.readFileSync("docs/results/devnet-run.json", "utf8"));
const tx = (s: string) => `[${s.slice(0, 8)}…](https://explorer.solana.com/tx/${s}?cluster=devnet)`;
const kind = (k: string, ok: boolean) => (k === "refusal" ? "refused" : k === "check" ? "live check" : ok ? "done" : "failed");
console.log(`Run on ${run.at.slice(0, 16).replace("T", " ")} UTC. Plan [${run.schedule.slice(0, 8)}…](${run.scheduleExplorer}), weeks of ${run.plan.weekSecs} s.\n`);
console.log("| # | Step | Result | Transaction |\n|---|---|---|---|");
run.steps.forEach((s: any, i: number) => console.log(`| ${i + 1} | ${s.title} | ${kind(s.kind, s.ok)}: ${s.detail.replace(/\|/g, "/")} | ${s.sig ? tx(s.sig) : "–"} |`));
