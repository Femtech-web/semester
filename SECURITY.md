# Security notes

Semester Escrow (program `CrrpK5kqadSLkCbfasPjDAJfxFi4qvusedyLJd1hk63v`, crate `allot`) has not been audited. It runs on devnet with test USDC only.

**What the program enforces.** Each property is covered by `contracts/solana/tests/allot.test.ts`, and the devnet lifecycle re-checks it on chain.
- A funded period can't be funded again. Overlapping or racing sponsorships fail as a whole.
- A confirmed sponsorship is committed: no instruction returns a funded period to its funder, so a sponsor can't withdraw it. The exceptions are the upgrade authority and a lost student wallet (below).
- `release` pays only the schedule's recipient token account (`WrongRecipientAccount` otherwise). Nothing is paid before its period starts or paid twice (`NothingDue`).
- `close_schedule` waits for the end and for every funded period to be paid. Rent goes back to whoever paid it.
- The vault is owned by the schedule PDA. No signer can move tokens out of it directly.

**Token support, enforced on chain.**
- **Mints:** `create_schedule` accepts only classic SPL Token mints and the SPL Token program (`UnsupportedMint`, 6014). Token-2022 extensions can't apply.
- **Accounting:** `fund` and `release` reload the vault after each transfer and require it to have moved by exactly the expected amount (`AccountingMismatch`, 6015).
- **Freezing:** a mint's freeze authority (USDC has one) can still freeze the vault. That blocks payouts but can't move funds.

**Public demo API** (`apps/web/src/lib/guard.ts`; attacked in `docs/results/api-adversarial.json`):
- **Submission:** `/api/submit` relays only transactions the server built and the relayer signed, and only instructions for the escrow, SPL Token and associated-token programs. Anything else gets a 403.
- **Rate limits:** per IP and global. They're per serverless instance, so the relayer balance floor (0.3 SOL) is the backstop: below it, nothing that costs the relayer is built.
- **Validation:** inputs are checked; only program-owned plans for the demo mint are served; a sponsorship is at most 8 weeks; a plan is at most 500 USDC a week.
- **Linked plan details** must hash to the value stored on chain, or sponsorship is refused (409).
- **The keeper endpoint** `/api/keeper` requires `Authorization: Bearer $CRON_SECRET`, and answers 500 if any payout failed.
- **Confirmation:** a submitted transaction counts as successful only once the chain shows it executed without error within its own blockhash window, and the plan then holds the expected state. Duplicates return the first result without resending.
- **Renewable demo:** `/demo` creates a plan only when no demo plan has two or more open weeks, and is rate-limited per IP and globally.
- **Cash-out:** runs only with a Pulse test-environment key and only with Pulse's reserved sandbox accounts and test identity values. Quotes are bound to the server with an HMAC, and orders need the student's ed25519 signature over the exact amount, rate and bank account. No token is ever sent to a Pulse deposit address.

**Known limits:**
- **Upgrades:** the devnet upgrade authority is a single deployer key. Before any mainnet use, move it to a multisig with a time lock, or make the program immutable.
- **Lost wallets:** payouts are bound to the student's wallet, and there is no recovery path. The intended design is a recovery key the student names at creation, a time-delayed redirection the student's wallet can veto, and no sponsor or admin power. It isn't built until it can be tested adversarially.
- **USDC's issuer** can freeze token accounts, including vaults.
- **The relayer** pays fees and rent. It can't move vault funds: only the program can, and only to the student.
