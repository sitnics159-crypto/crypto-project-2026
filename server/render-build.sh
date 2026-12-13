#!/bin/sh
set -eu
cd "$(dirname "$0")"
npm ci --omit=dev --ignore-scripts
node --input-type=module -e "import { verifyMessage } from 'ethers'; if (typeof verifyMessage !== 'function') process.exit(1)"
