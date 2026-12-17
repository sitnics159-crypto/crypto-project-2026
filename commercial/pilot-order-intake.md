# One-time Ethereum research pilot inquiry (USD 49)

The public pricing page lists a one-time report for up to 20 public Ethereum Mainnet transaction hashes. This is not the Basic, Pro or Business recurring subscription. The local inquiry tool records exact scope and advertised USD 49 price (4900 cents), without payment details, recurring commitments, customer identity or any revenue.

From a trusted checkout:

```sh
node commercial/pilot-order-intake.mjs new-inquiry.json HASH_1 HASH_2
node --test commercial/pilot-order-intake.test.mjs
```

Replace placeholders with real public transaction hashes for scope discussion; do not provide private keys or personal information. Output is an inquiry draft, not an invoice or payment instruction. Keep it private, associate it with the customer only in authorized internal records, and do not commit customer requests or reports to GitHub. The scope digest detects inconsistent data but is not an authentication signature. `inspectPilotInquiry(inquiry, report)` matches validated pilot report rows to the same ordered hashes and flags partial results. Neither a complete report nor the inquiry authorizes delivery or payment.

Before accepting payment or committing to delivery, agree the scope, confirm commercial source permission, legal merchant identity and approved payment rail, and separately implement and test settlement for the one-time service. The existing subscription settlement is not valid for this product. No $49 payment link, public API, production migration or financial entry is enabled. Review missing data, finality limitations and the draft PDF independently; only deliver after those gates and appropriate customer agreement. No revenue is recorded by this module.
