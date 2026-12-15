#!/usr/bin/env bash
# Checks that the program on devnet is byte-for-byte the SBPF v3 build of this source.
# Rebuild first: (cd contracts/solana && cargo build-sbf --tools-version v1.57 --arch v3 --manifest-path programs/allot/Cargo.toml --sbf-out-dir target/deploy-v3)
set -euo pipefail
cd "$(dirname "$0")/../.."
tmp=$(mktemp -d)
solana program dump CrrpK5kqadSLkCbfasPjDAJfxFi4qvusedyLJd1hk63v "$tmp/onchain.so" -u devnet >/dev/null
python3 -I - "$tmp/onchain.so" contracts/solana/target/deploy-v3/allot.so <<'PY'
import sys, hashlib
chain, local = open(sys.argv[1], "rb").read(), open(sys.argv[2], "rb").read()
chain = chain[:len(local)] if chain[len(local):].strip(b"\0") == b"" else chain
print("devnet", hashlib.sha256(chain).hexdigest())
print("local ", hashlib.sha256(local).hexdigest())
sys.exit(0 if chain == local else 1)
PY
echo "match"
