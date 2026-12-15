import { SolanaStreamClient } from "@streamflow/stream";
import { ICluster } from "@streamflow/common";
for (const [name, url, cluster] of [["mainnet","https://api.mainnet-beta.solana.com",ICluster.Mainnet],["devnet","https://api.devnet.solana.com",ICluster.Devnet]]) {
  const c = new SolanaStreamClient(url, cluster);
  try {
    const d = await c.getDefaultFees();
    console.log(name, "default fees:", JSON.stringify(d));
  } catch (e) { console.log(name, "error", e.message); }
}
