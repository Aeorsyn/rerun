#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

# 1. Build web bundle + standalone HTML
npm run build
node "$ROOT_DIR/scripts/build-standalone.mjs"

# 2. Compile stripped release Linux x86_64 binary embedding dist/rerun-standalone.html
cargo build --release --manifest-path "$ROOT_DIR/native/Cargo.toml" -p rerun-linux

mkdir -p "$ROOT_DIR/releases"
cp "$ROOT_DIR/native/target/release/rerun" "$ROOT_DIR/releases/rerun-linux-x86_64"
chmod +x "$ROOT_DIR/releases/rerun-linux-x86_64"

file "$ROOT_DIR/releases/rerun-linux-x86_64"
ls -lh "$ROOT_DIR/releases/rerun-linux-x86_64"
"$ROOT_DIR/releases/rerun-linux-x86_64" --help
