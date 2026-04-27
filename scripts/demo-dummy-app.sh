#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
SERVER="${SERVER:-http://127.0.0.1:3000}"
ZIP="/tmp/dummy-app-$$.zip"
trap 'rm -f "$ZIP"' EXIT
rm -f "$ZIP"

echo "==> Zipping fixture from $ROOT/fixtures/dummy-app"
( cd "$ROOT/fixtures/dummy-app" && zip -q -r "$ZIP" . -x "*.git*" -x "node_modules/*" )

echo "==> POST $SERVER/runtimes (multipart zip)"
CREATE_JSON="$(curl -sS -X POST "$SERVER/runtimes" -F "zip=@$ZIP;type=application/zip")"
echo "$CREATE_JSON" | jq .
ID="$(echo "$CREATE_JSON" | jq -r .id)"

echo ""
echo "==> POST $SERVER/runtimes/$ID/install (streaming, showing last events)"
curl -sS -N -X POST "$SERVER/runtimes/$ID/install" | tail -n 12

echo ""
echo "==> POST $SERVER/runtimes/$ID/exec — npm run greet + verify stdout"
curl -sS -N -X POST "$SERVER/runtimes/$ID/exec" \
  -H "Content-Type: application/json" \
  -d "$(jq -n \
    --arg cmd 'npm run greet' \
    '{command: $cmd, expect: {stdoutIncludes: ["dummy-app says hello"], exitCode: 0}}')" | tail -n 8

echo ""
echo "==> POST $SERVER/runtimes/$ID/exec — sum 2 3 5"
curl -sS -N -X POST "$SERVER/runtimes/$ID/exec" \
  -H "Content-Type: application/json" \
  -d "$(jq -n \
    --arg cmd 'node src/main.js 2 3 5' \
    --arg want '{"sum":10' \
    '{command: $cmd, expect: {stdoutIncludes: [$want], exitCode: 0}}')" | tail -n 8

echo ""
echo "==> DELETE $SERVER/runtimes/$ID"
curl -sS -o /dev/null -w "HTTP %{http_code}\n" -X DELETE "$SERVER/runtimes/$ID"

echo "Done."
