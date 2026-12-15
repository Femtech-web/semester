#!/usr/bin/env bash
# Deploys apps/web to Vercel from a clean export of the repo: no .secrets, .env*, node_modules or build output.
# Refuses to deploy if any key from .secrets or the CoinGecko key appears in the export.
# Usage: scripts/deploy/web.sh [--prod]. Set the server env vars in the Vercel project first (see apps/web/.env.example).
set -euo pipefail
ROOT="$(git rev-parse --show-toplevel)"
OUT="$(mktemp -d)/semester"
rsync -a --exclude '.secrets' --exclude '.env*' --exclude 'node_modules' --exclude '.next' --exclude '.git' --exclude 'marketing' \
  --exclude 'contracts/solana/target' --exclude 'test-ledger' --exclude '.vercel' --exclude '*.tsbuildinfo' "$ROOT/" "$OUT/"
cp "$ROOT/apps/web/.env.example" "$OUT/apps/web/.env.example"
node -e '
  const fs = require("fs"), path = require("path");
  const [secretsDir, envFile, out] = process.argv.slice(1);
  const needles = [];
  for (const f of fs.readdirSync(secretsDir)) if (f.endsWith(".json")) needles.push(JSON.stringify(JSON.parse(fs.readFileSync(path.join(secretsDir, f), "utf8"))).slice(1, 60));
  const cg = (fs.existsSync(envFile) ? fs.readFileSync(envFile, "utf8") : "").match(/^COINGECKO_API_KEY=(.+)$/m);
  if (cg && cg[1].trim()) needles.push(cg[1].trim());
  let hits = 0;
  const walk = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name);
    if (e.isDirectory()) walk(p); else { const s = fs.readFileSync(p, "latin1"); for (const n of needles) if (s.includes(n)) { console.error("secret found in", p); hits++; } } } };
  walk(out);
  if (hits) process.exit(1);
  console.log(`secret scan: clean (${needles.length} secrets checked)`);
' "$ROOT/.secrets" "$ROOT/.env" "$OUT"
mkdir -p "$OUT/.vercel"
[ -f "$ROOT/.vercel/project.json" ] && cp "$ROOT/.vercel/project.json" "$OUT/.vercel/project.json"
cd "$OUT"
if [ -n "${VERCEL_BIN:-}" ]; then "$VERCEL_BIN" deploy --yes "$@"; else npx --yes vercel@latest deploy --yes "$@"; fi
