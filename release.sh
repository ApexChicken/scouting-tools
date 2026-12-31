#!/usr/bin/env bash
# Makes a release: bash release.sh 1.1.0
# Commit your changes first, including an entry for the version in CHANGELOG.md.
set -euo pipefail
cd "$(dirname "$0")"

fail() { echo "Not released: $1" >&2; exit 1; }

new="${1:-}"
[[ "$new" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]] || fail "give a version such as 1.1.0. The current one is $(cat VERSION)."
[ -z "$(git status --porcelain)" ] || fail "commit your changes first."
! git rev-parse -q --verify "refs/tags/v$new" >/dev/null || fail "v$new already exists."
[ "$(printf '%s\n%s\n' "$(cat VERSION)" "$new" | sort -t. -k1,1n -k2,2n -k3,3n | tail -n 1)" = "$new" ] && [ "$(cat VERSION)" != "$new" ] ||
  fail "$new isn't newer than $(cat VERSION)."
tr -d '\r' < CHANGELOG.md | grep -qxF "## $new" || fail "add a \"## $new\" entry to CHANGELOG.md and commit it."

echo "$new" > VERSION
sed "s/^const APP_VERSION = .*/const APP_VERSION = \"$new\";/" resources/js/version.js > version.tmp
mv version.tmp resources/js/version.js
git add VERSION resources/js/version.js
git commit -q -m "Release v$new"
git tag -a "v$new" -m "Version $new"
echo "Released v$new. To publish it: git push --follow-tags"
