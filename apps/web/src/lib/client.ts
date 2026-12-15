"use client";
import { useCallback, useSyncExternalStore } from "react";
import { Keypair, PublicKey, Transaction } from "@solana/web3.js";
import { useWallet } from "@solana/wallet-adapter-react";

const TEST_WALLET = "semester.testWallet";
const MODE = "semester.walletMode";

export async function api<T = any>(path: string, body?: unknown): Promise<T> {
  const r = await fetch(path, body === undefined ? undefined : { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const d = await r.json();
  if (!r.ok) throw Object.assign(new Error(d.error || `Request failed (${r.status})`), { data: d, status: r.status });
  return d;
}

function loadTestWallet(): Keypair {
  try {
    const raw = localStorage.getItem(TEST_WALLET);
    if (raw) return Keypair.fromSecretKey(Uint8Array.from(JSON.parse(raw)));
  } catch {}
  const k = Keypair.generate();
  try { localStorage.setItem(TEST_WALLET, JSON.stringify(Array.from(k.secretKey))); } catch {}
  return k;
}

// one shared choice for every component on the page
const listeners = new Set<() => void>();
let shared: { mode: "test" | null; test: Keypair | null } | null = null;
function snapshot() {
  if (!shared) {
    let mode: "test" | null = null;
    try { mode = localStorage.getItem(MODE) === "test" ? "test" : null; } catch {}
    shared = { mode, test: mode === "test" ? loadTestWallet() : null };
  }
  return shared;
}
const subscribe = (fn: () => void) => { listeners.add(fn); return () => listeners.delete(fn); };
const serverSnapshot = { mode: null, test: null };

/** A real wallet when one is connected; otherwise an optional in-browser test wallet (devnet only). */
export function useSigner() {
  const wallet = useWallet();
  const { mode, test } = useSyncExternalStore(subscribe, snapshot, () => serverSnapshot);

  const setMode = (m: "test" | null) => {
    try { m === "test" ? localStorage.setItem(MODE, "test") : localStorage.removeItem(MODE); } catch {}
    shared = { mode: m, test: m === "test" ? loadTestWallet() : null };
    listeners.forEach((fn) => fn());
  };

  const publicKey: PublicKey | null = wallet.connected && wallet.publicKey ? wallet.publicKey : mode === "test" && test ? test.publicKey : null;

  const sign = useCallback(async (base64: string) => {
    const tx = Transaction.from(Buffer.from(base64, "base64"));
    if (wallet.connected && wallet.signTransaction) {
      const signed = await wallet.signTransaction(tx);
      return signed.serialize({ requireAllSignatures: true }).toString("base64");
    }
    if (mode === "test" && test) {
      tx.partialSign(test);
      return tx.serialize({ requireAllSignatures: true }).toString("base64");
    }
    throw new Error("Connect a wallet or use a test wallet first.");
  }, [wallet, mode, test]);

  /** Signs plain text with the wallet; used to authorize a cash-out. Returns base64. */
  const signMessage = useCallback(async (text: string) => {
    const bytes = new TextEncoder().encode(text);
    if (wallet.connected && wallet.signMessage) return Buffer.from(await wallet.signMessage(bytes)).toString("base64");
    if (mode === "test" && test) {
      const pkcs8 = new Uint8Array([...Buffer.from("302e020100300506032b657004220420", "hex"), ...test.secretKey.slice(0, 32)]);
      const k = await crypto.subtle.importKey("pkcs8", pkcs8, { name: "Ed25519" }, false, ["sign"]);
      return Buffer.from(await crypto.subtle.sign("Ed25519", k, bytes)).toString("base64");
    }
    throw new Error("This wallet can't sign messages. Try a different wallet.");
  }, [wallet, mode, test]);

  /** Server builds, this signs, the server submits and pays the fee. */
  const run = useCallback(async (built: { tx: string }) => api<{ sig: string }>("/api/submit", { tx: await sign(built.tx) }), [sign]);

  return { publicKey, mode, setMode, isTest: !wallet.connected && mode === "test", run, signMessage, wallet };
}

export const short = (a: string | PublicKey | null | undefined) => {
  const s = typeof a === "string" ? a : a?.toBase58() ?? "";
  return s ? `${s.slice(0, 4)}…${s.slice(-4)}` : "";
};
export const explorer = (x: string, kind: "tx" | "address" = "tx") => `https://explorer.solana.com/${kind}/${x}?cluster=devnet`;
