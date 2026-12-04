#!/usr/bin/env bash
# Publish the website to GitHub Pages and tell installed apps to update.
# Usage: npm run deploy
set -euo pipefail
cd "$(dirname "$0")/.."
version="$(date -u +%Y.%m.%d-%H%M)"
printf '{ "version": "%s" }\n' "$version" > www/version.json
git add www/version.json
git commit -q -m "Release $version" || true
branch="$(git rev-parse --abbrev-ref HEAD)"
git push -q origin "$branch"
git push -q origin "HEAD:gh-pages"
echo "Deployed version $version. Installed apps update the next time they're opened."
