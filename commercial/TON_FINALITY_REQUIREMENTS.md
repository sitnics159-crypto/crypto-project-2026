# TON finality acceptance criteria

Production credit remains disabled. Indexed confirmation depth and agreement between APIs are not cryptographic proof.

Before enabling automatic USDT credits:
- Establish a trusted TON masterchain checkpoint and validate validator-set transitions and signatures using a reviewed light-client implementation.
- Verify masterchain inclusion of the relevant shard block and account transaction inclusion against authenticated block roots.
- Bind the recipient transaction and inbound message to the source transfer, authenticated USDT jetton master and recipient wallet, exact integer amount and successful execution.
- Reject missing, malformed, stale, inconsistent or unsupported proofs. Never substitute indexed depth for proof.
- Test known valid proofs and mutated signatures, roots, shard links, message hashes and amounts; test replay and concurrent credits.
- Keep proof verification separate from database writes. Require independent review before production activation.

No cryptographic verifier is implemented by this document. Existing staging records remain unverified.
