# Mainnet transaction research pilot (operator tool)

This is a bounded report generator for one to twenty public Ethereum Mainnet
transaction hashes. It does not activate a subscription, change the finance
ledger, initiate payment, or expose a new public route. Use for review and
fixture demonstrations only until commercial data use and merchant approval
are confirmed.

## Run in a trusted checkout

```
node --test commercial/mainnet-pilot-report.test.mjs
node commercial/mainnet-pilot-report.mjs <public-transaction-hash> [additional-public-hashes] > pilot-report.json
```

Replace placeholders with actual 0x-prefixed 64-hex-digit Ethereum Mainnet
transaction hashes supplied for the research. Do not enter private keys,
seed phrases, customer names, or credentials. No API key is required by
the tool; it reads the project's existing public server endpoint.

JSON reports include the source, network, exact wei amounts, declared
value, actual fee when available, block, UTC timestamp, addresses and
source-record status. Missing fields are null. Failed, not found, unavailable,
rate-limited and unattempted records must not be represented as successful
payments. A partial report exits with status 2; an invalid input exits with 1.
There is no automatic retry or fallback after throttling, and no transaction
is sent. A public blockchain record is not proof of a customer's identity,
intent, finality, credit or safety.

Before delivery, an operator reviews source links, completeness, and the
client's agreed scope. The JSON is not a professional PDF or an audit; a
customer UI, report formatting and authenticated access enforcement remain
separate work. Commercial release still requires provider and legal review
and authorization; do not enable live payment or mark this as paid revenue.
