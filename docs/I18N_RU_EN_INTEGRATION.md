# Russian and English interface localization

This branch adds an explicit RU/EN toggle to the static Sepolia application.

## Included in this first integration pass
- Russian remains the default language.
- The user can switch between Russian and English with a keyboard-accessible button.
- The document language, page title, static transaction/address labels, filters, report controls, market headings, and safety disclosures are translated.
- The translation module is same-origin, loaded with Subresource Integrity, and allowed by the existing Content Security Policy.
- Translated strings are assigned with `textContent`; no HTML injection or external translation service is used.
- Exact token amounts, hashes, addresses, and CSV data remain independent of locale.

## Runtime localization coverage
- A same-origin MutationObserver translates dynamic transaction statuses, address/transaction errors, token-transfer summaries, market status messages, and report disclosures.
- Runtime translation is bidirectional, so changing EN back to RU restores generated messages.
- Dynamically updated controls are translated by their stable `data-i18n` key while transient loading/error text uses the runtime dictionary.
- Browser regression coverage checks transaction status switching and the asynchronous token-pagination control.
- Insight Report unit coverage checks RU/EN labels, UTC timestamp formatting, count formatting, malformed snapshot rejection, and safe text-only rendering.
- The observer updates text nodes only; it does not use `innerHTML`, rewrite hashes/addresses/amounts, or alter CSV exports.

## Remaining localization work — do not yet claim full bilingual coverage
- Review remaining chart-axis and chart accessibility formatting for locale-specific number and date conventions.
- The Insight Report now supports RU/EN labels, UTC-localized generation time, and locale-aware grouping of record counts.
- USD quote cards, chart-table prices, and the USD component of transaction fee estimates reformat when the locale changes; 24-hour percentage changes use locale-aware decimal formatting.
- Perform a broader manual review on small-screen devices and with real Sepolia/Kraken responses.
- Confirm that every new dynamic string added to the application has a corresponding translation and regression test.

## Acceptance gates
- RU remains the default.
- Toggle works without wallet connection or persistent tracking.
- Dictionary key parity and all HTML translation keys are tested.
- CSP and SRI checks pass.
- Existing offline, accessibility, and browser smoke suites pass.
- No changes to the production `main` branch or deployment from this feature branch.

## Prepublication audit — 2026-11-30
- Tested implementation: `ceda5a73756c383d97de3860f01c8150af17f3ce`. All four CI suites passed, including offline run 46377769438.
- Mobile browser checks cover RU/EN at 320, 375 and 390 px, including translation-sensitive token identifiers, decoded method names and exact balances.
- Source review checked text-only rendering, script integrity, fixed explorer origins, server-side API key configuration and GET-only HTTP handling.
- Small-text palette contrast was improved; conservative contrast calculations for reviewed foreground/background pairs meet 4.5:1. Axe still reports incomplete gradient contrast checks; this is not a full WCAG conformance claim.
- Physical-device visual review and exhaustive dynamic translation coverage remain open. Do not claim complete bilingual coverage or a comprehensive security audit.
- Keep main unchanged until release acceptance.
