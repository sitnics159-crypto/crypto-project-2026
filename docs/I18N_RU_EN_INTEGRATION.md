# Russian and English interface localization

This branch adds an explicit RU/EN toggle to the static Sepolia application.

## Included in this first integration pass
- Russian remains the default language.
- The user can switch between Russian and English with a keyboard-accessible button.
- The document language, page title, static transaction/address labels, filters, report controls, market headings, and safety disclosures are translated.
- The translation module is same-origin, loaded with Subresource Integrity, and allowed by the existing Content Security Policy.
- Translated strings are assigned with `textContent`; no HTML injection or external translation service is used.
- Exact token amounts, hashes, addresses, and CSV data remain independent of locale.

## Known limitation — not yet full localization
Dynamic status and error messages created by the existing inline application script still include Russian text. Transaction explanations, some report content, token-list status messages, chart accessibility descriptions, and market data formatting also need a dedicated follow-up pass. Do not describe the product as fully bilingual until those paths and the complete browser workflow are translated and tested.

## Acceptance gates
- RU remains the default.
- Toggle works without wallet connection or persistent tracking.
- Dictionary key parity and all HTML translation keys are tested.
- CSP and SRI checks pass.
- Existing offline, accessibility, and browser smoke suites pass.
- No changes to the production `main` branch or deployment from this feature branch.
