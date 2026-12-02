# Chainstack Sepolia integration

Status: preparation only. Blockscout remains the production source.

## Configuration

Store the authenticated HTTPS RPC endpoint in Render as a secret environment variable `CHAINSTACK_SEPOLIA_RPC_URL`. Do not commit the URL, expose it in browser code, logs or public health responses. The variable is reserved for future server wiring; setting it alone does not enable the adapter yet.

## Activation gates

- Confirm free trial terms and no automatic paid conversion with Chainstack.
- Register account and provision Ethereum Sepolia only.
- Verify eth_chainId equals 0xaa36a7 (11155111).
- Run isolated read-only probes for block number, balance, transaction and receipt.
- Measure latency, error rate and request consumption; compare equivalent block heights with Blockscout.
- Keep address history and token indexing on Blockscout; standard RPC does not replace indexed history.
- Never enable signing, wallet credentials or transaction submission.
- Enable production routing only after offline and live acceptance checks. Roll back by disabling optional RPC routing and removing the secret.

## Trial plan

Day 1: configuration and network checks. Days 2–3: correctness and failure handling. Days 4–5: latency and request usage. Day 6: comparison and cost assessment. Day 7: decision and trial closure before any paid commitment.

## Render startup verification

After deployment of the startup probe, set `CHAINSTACK_STARTUP_PROBE=true` only when ready to test. The server performs a nonblocking network check after listening. Inspect Render logs for `Chainstack startup probe: Sepolia verified`. Failure does not disable Blockscout. Remove the flag to disable checks. This does not route production requests to Chainstack.
