#!/usr/bin/env bash
# Safe release: ./scripts/release.sh <new-version> "<commit message>"
# Stops at the first problem: someone else pushed, version already taken, or any test failed.
set -euo pipefail
cd "$(dirname "$0")/.."
VER="$1"; MSG="$2"
git fetch -q origin
if [ -n "$(git log HEAD..origin/main --oneline)" ]; then
  echo "✗ origin/main has commits you don't have (another agent pushed). Pull and re-test first:"; git log HEAD..origin/main --oneline; exit 1
fi
CUR=$(node -p "require('./package.json').version")
PUB=$(npm view mini-poker version 2>/dev/null || echo 0.0.0)
node -e "const v=s=>s.split('.').map(Number),[a,b,c]=[v('$VER'),v('$CUR'),v('$PUB')];const gt=(x,y)=>x[0]-y[0]||x[1]-y[1]||x[2]-y[2];if(gt(a,b)<=0||gt(a,c)<=0){console.error('✗ version $VER must be newer than package.json $CUR and npm $PUB');process.exit(1)}"
LOG=$(mktemp)
if ! npm test >"$LOG" 2>&1 || grep -q "✗" "$LOG"; then grep -A4 "✗" "$LOG" | head -20; echo "✗ tests failed, nothing released"; exit 1; fi
grep "passed" "$LOG"
npm version "$VER" --no-git-tag-version >/dev/null   # updates package.json and package-lock.json
git add -A
git commit -q -m "$MSG

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
git push -q origin main
# Railway deploys by itself when main is pushed (service linked to GitHub)
npm publish 2>&1 | grep "^+ "
for i in $(seq 1 45); do v=$(curl -s https://mini-poker.up.railway.app/version || true); echo "$v" | grep -q "$VER" && break; sleep 10; done
echo "live: $v"
echo "$v" | grep -q "$VER" || { echo "✗ server did not report $VER"; exit 1; }
echo "✓ released $VER"
