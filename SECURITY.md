# Security notes

Allot has not been audited. It runs on devnet with test dollars only.

What the program enforces, each covered by a test in `contracts/solana/tests/allot.test.ts`:
- A funded period can't be funded again. Overlapping or racing sponsorships fail as a whole, swap included.
- There is no cancel or refund instruction. Once a period is prepaid, its funder can't take it back.
- `release` pays only the schedule's recipient token account. Another account fails with `WrongRecipientAccount`.
- Nothing is paid before its period starts, and nothing is paid twice.
- `close_schedule` waits until the schedule ends and every funded period has been paid. Rent goes back to whoever paid it.
- The vault is owned by the schedule PDA. No signer can move tokens out of it directly.

Known limits:
- **Program upgrades:** the devnet upgrade authority is a single deployer key. Before any mainnet use, move it to a multisig with a time lock, or make the program immutable.
- **Lost wallets:** payouts are bound to the student's wallet. If that wallet is lost, its unpaid weeks can't be redirected. There is no recovery path.
- **Issuer powers:** USDC's issuer can freeze token accounts, the vault included.
- **Relayer:** it pays fees and rent and builds transactions, and it only co-signs transactions the server built. It can't move a vault's funds.
- **Market checks:** these run off chain. On chain, the swap's minimum output protects the amount; the 2% market-cost rule is applied by the server before it builds a transaction.
