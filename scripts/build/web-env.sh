#!/usr/bin/env bash
# Writes apps/web/.env.local from git-ignored secrets. Prints variable names only.
set -euo pipefail
cd "$(dirname "$0")/../.."
out=apps/web/.env.local
mint=$(python3 -I -c 'import json;print(json.load(open("deployments/devnet.json"))["testUsdcMint"])')
cg=$(grep -E '^COINGECKO_API_KEY=' .env | head -1)
pulse=$(grep -E '^PULSE_API_KEY=' .env | head -1 || true)
{
  echo "$cg"
  [ -n "$pulse" ] && echo "$pulse"
  echo "RELAYER_SECRET_KEY=$(tr -d '\n ' < .secrets/relayer.json)"
  echo "TEST_USDC_MINT_AUTHORITY=$(tr -d '\n ' < .secrets/mintauth.json)"
  echo "TEST_USDC_MINT=$mint"
  echo "DEVNET_RPC=${DEVNET_RPC:-https://api.devnet.solana.com}"
  echo "NEXT_PUBLIC_DEMO_PLAN_URL=${NEXT_PUBLIC_DEMO_PLAN_URL:-}"
} > "$out"
chmod 600 "$out"
grep -oE '^[A-Z_]+=' "$out" | tr -d '='
