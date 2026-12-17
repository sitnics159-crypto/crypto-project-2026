# Pilot PDF report (operator preview)

This dependency-free Node.js renderer consumes the JSON produced by `commercial/mainnet-pilot-report.mjs` (pilot-v1). It is a read-only, English-language A4 research report for 1–20 unique Ethereum Mainnet hashes. It has no payment, signing, account or database integration.

## Operator instructions

From the repository root, using a shell with UTF-8 stdout redirection (bash or PowerShell 7.4+):

```sh
node commercial/mainnet-pilot-report.mjs HASH_1 HASH_2 > pilot-report.json
node commercial/pilot-report-pdf.mjs pilot-report.json new-output.pdf
node --test commercial/pilot-report-pdf.test.mjs
```

Replace HASH_1 and HASH_2 with actual public Ethereum Mainnet hashes. The collector returns exit code 2 for partial data, preserving the JSON for review, and 1 for invalid input. Use the renderer only for valid JSON. The renderer rejects malformed reports and never overwrites an existing PDF. For synthetic demonstrations use `--fixture` before the JSON filename; examples are visibly watermarked and explorer links disabled.

## Acceptance and delivery gate

- Check source/explorer links and each requested hash independently; the renderer does not verify the blockchain or authenticate the JSON.
- Check missing/failed transactions, exact decimal amounts, page count, and source restrictions. Missing values are not zero. Matching hashes do not imply finality, payment or a complete account history.
- Use only approved sources and agreed scope, confirm permission for commercial use and protect customer information. Do not send fixture documents to customers or treat the draft as a certified audit.
- This is a manual operator tool, not an automated checkout, ordering, billing or delivery mechanism.
