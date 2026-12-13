# Etherlink Shadownet read-only prototype

Research stage, not production integration. No grant approval, payment acceptance, wallet connection, transaction signing or submission. This pilot is self-funded work at zero additional service cost; no reimbursement or grant eligibility is assumed.

Official references:
- https://docs.etherlink.com/testing/migrating-testnet/
- https://docs.etherlink.com/evm/developing/estimating-fees/
- https://docs.etherlink.com/evm/

The adapter uses only the official Shadownet endpoint, checks chain ID 127823 before each lookup, accepts only public transaction hashes and addresses, and calculates XTZ amounts with BigInt (18 decimals). Receipt/block identifiers must agree. The declared transaction value is not proof of receipt of funds. The receipt gas product is reported with its calculation basis, not an independently reconciled debit. Included transactions are not a claim of L1 finality. Balance is a latest-state observation, not a ledger or payment confirmation.

Run offline: node --test server/etherlink-shadownet.test.mjs

Next: verify real public RPC response shapes against explorer records without sending transactions; confirm API terms, rate limits and finality semantics; add bounded API routing and user interface only in a separate reviewed PR. Mainnet and payment monitoring remain out of scope. No new dependencies or paid services.

Funding inquiry: USD 10,000–12,500 indicative scope, subject to funder eligibility and an agreed budget. This preliminary prototype is not a billable grant milestone. No licensing rights are granted by this document.
