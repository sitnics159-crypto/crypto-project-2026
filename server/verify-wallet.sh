#!/bin/sh
set -eu
cd "$(dirname "$0")"
if [ ! -f package-lock.json ]; then
  npm install --package-lock-only --ignore-scripts
fi
npm ci --ignore-scripts
node --test payment-wallet-verifier.test.mjs
