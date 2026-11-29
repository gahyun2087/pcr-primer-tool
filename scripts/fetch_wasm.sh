#!/usr/bin/env bash
set -euo pipefail
DEST="$(cd "$(dirname "$0")/.." && pwd)/vendor/primer3"
mkdir -p "$DEST"

echo "Downloading Aioli runtime and Primer3 v2.5.0 WebAssembly files into vendor/primer3/ ..."
curl -fL "https://biowasm.com/cdn/v3/aioli.js" -o "$DEST/aioli.js"
curl -fL "https://biowasm.com/cdn/v3/primer3/2.5.0/primer3.js" -o "$DEST/primer3.js"
curl -fL "https://biowasm.com/cdn/v3/primer3/2.5.0/primer3.wasm" -o "$DEST/primer3.wasm"
curl -fL "https://biowasm.com/cdn/v3/primer3/2.5.0/primer3.data" -o "$DEST/primer3.data"

echo "Done! All Primer3 WASM files are now stored locally in vendor/primer3/."
