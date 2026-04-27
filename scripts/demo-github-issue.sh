#!/usr/bin/env bash
# Create a runtime from a GitHub issue URL (git clone + GitHub REST enrichment on the server).
#
# Prerequisites:
#   - runtime-creator listening on SERVER (default http://127.0.0.1:3000)
#   - Start the server WITH GITHUB_TOKEN (or GH_TOKEN) exported so clone + API metadata work:
#       GITHUB_TOKEN=ghp_xxx npx tsx src/index.ts
#   - git + curl + jq on PATH
#
# Required env for this script:
#   GITHUB_OWNER   your username or org
#   GITHUB_REPO    demo repo name
# Optional:
#   GITHUB_ISSUE   issue number (default 1)
#   SERVER         API base URL

set -euo pipefail

: "${GITHUB_OWNER:?set GITHUB_OWNER (e.g. your GitHub username)}"
: "${GITHUB_REPO:?set GITHUB_REPO (your demo repo name)}"

SERVER="${SERVER:-http://127.0.0.1:3000}"
GITHUB_ISSUE="${GITHUB_ISSUE:-1}"
ISSUE_URL="https://github.com/${GITHUB_OWNER}/${GITHUB_REPO}/issues/${GITHUB_ISSUE}"

echo "==> POST ${SERVER}/runtimes (git.issueUrl + server-side GitHub API enrichment)"
PAYLOAD="$(jq -n --arg u "$ISSUE_URL" '{git:{issueUrl:$u, depth:1}}')"
RESP="$(curl -sS -X POST "${SERVER}/runtimes" \
  -H "Content-Type: application/json" \
  -d "$PAYLOAD")"

echo "$RESP" | jq .

ID="$(echo "$RESP" | jq -r .id)"
if [[ "$ID" == "null" || -z "$ID" ]]; then
  echo "Create failed" >&2
  exit 1
fi

echo ""
echo "==> POST ${SERVER}/runtimes/${ID}/install (last SSE events; ok if no package.json)"
curl -sS -N -X POST "${SERVER}/runtimes/${ID}/install" | tail -n 8 || true

echo ""
echo "==> DELETE ${SERVER}/runtimes/${ID}"
curl -sS -o /dev/null -w "HTTP %{http_code}\n" -X DELETE "${SERVER}/runtimes/${ID}"

echo ""
echo "Done. Response should include github.issueDetail (title, bodyPreview) and github.defaultBranch when the server has GITHUB_TOKEN and API access."
