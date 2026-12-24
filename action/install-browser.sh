#!/usr/bin/env bash
# Installs the browser and ffmpeg. GitHub's package mirror can slow down so much that
# this takes 20 minutes, so after 90 seconds it leaves that mirror out and tries again.
set -euo pipefail

playwright="$(cd "$(dirname "$0")/.." && pwd)/node_modules/.bin/playwright"
mirrors="${APT_MIRRORS:-/etc/apt/apt-mirrors.txt}"
patience="${FIRST_TRY:-90s}"

as_root() {
  if [ "$(id -u)" = 0 ]; then "$@"; else sudo "$@"; fi
}

packages() {
  as_root timeout --kill-after=10 "$1" env "PATH=$PATH" bash -ec '
    dpkg --configure -a
    "$0" install-deps chromium
    command -v ffmpeg || apt-get install -y ffmpeg
  ' "$playwright"
}

"$playwright" install --only-shell chromium
if ! packages "$patience"; then
  echo "::warning title=Doubletake::Installing packages failed or took longer than $patience. Trying again without GitHub's own mirror."
  if [ -f "$mirrors" ]; then as_root sed -i /azure/d "$mirrors"; fi
  packages 10m
fi
