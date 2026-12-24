#!/usr/bin/env bash
cd "$(dirname "$0")"
if command -v node >/dev/null 2>&1; then
  exec node server/server.js
else
  echo "Node.js مش متثبت. ثبته الأول:"
  echo "  Ubuntu/Debian/WSL:  sudo apt update && sudo apt install -y nodejs"
  echo "أو من https://nodejs.org"
  exit 1
fi
