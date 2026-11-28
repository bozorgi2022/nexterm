#!/usr/bin/env bash
# Build PulseTerm Linux packages (.deb, .AppImage, .rpm) on a Debian/Ubuntu or
# Fedora machine. Installs missing build dependencies (asks for sudo), then builds.
#   bash scripts/build-linux.sh
# Output: ./release/
set -euo pipefail
cd "$(dirname "$0")/.."

need_node_major=20

if command -v apt-get >/dev/null 2>&1; then
  echo ">> Installing system libraries (apt)…"
  sudo apt-get update
  sudo apt-get install -y build-essential curl wget file ca-certificates pkg-config rpm xdg-utils \
    libwebkit2gtk-4.1-dev libssl-dev libxdo-dev libayatana-appindicator3-dev librsvg2-dev libsecret-1-dev
elif command -v dnf >/dev/null 2>&1; then
  echo ">> Installing system libraries (dnf)…"
  sudo dnf install -y webkit2gtk4.1-devel openssl-devel curl wget file libxdo-devel \
    libappindicator-gtk3-devel librsvg2-devel libsecret-devel rpm-build
  sudo dnf group install -y "c-development" || sudo dnf groupinstall -y "Development Tools"
else
  echo "!! Unsupported distro: install webkit2gtk-4.1, openssl, libxdo, librsvg2, libsecret dev packages manually." >&2
fi

node_major=$(node -p 'process.versions.node.split(".")[0]' 2>/dev/null || echo 0)
if [ "$node_major" -lt "$need_node_major" ]; then
  echo "!! Node.js >= $need_node_major is required (found: ${node_major})."
  echo "   Ubuntu/Debian:  curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash - && sudo apt-get install -y nodejs"
  echo "   Fedora:         sudo dnf install -y nodejs20 || sudo dnf module install -y nodejs:20"
  exit 1
fi

if ! command -v cargo >/dev/null 2>&1; then
  echo ">> Installing Rust (rustup)…"
  curl -sSf https://sh.rustup.rs | sh -s -- -y --profile minimal
  # shellcheck disable=SC1091
  source "$HOME/.cargo/env"
fi

export APPIMAGE_EXTRACT_AND_RUN=1
npm ci
cargo test -p pulseterm-core
npm test
npm run build:linux
echo
echo ">> Done. Packages:"
ls -lh release/
