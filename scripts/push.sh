#!/bin/bash
# push kanz-express main using the deploy token helper
# rules learned the hard way (see RUNBOOK.md):
#  1. push AFTER the daily-refresh bot finishes, not while it is running
#  2. if the Pages build for our commit errors, check live that our change is there
#     before assuming someone else's build covered it
set -e
cd /tmp/kanz
V=/home/sandbox/.vault/github-deploy-token-ahmedashour3020-c274b9
TOKEN=$(cat "$V/password")
API=https://api.github.com/repos/NxEG/kanz-express

running=$(curl -s -H "Authorization: Bearer $TOKEN" "$API/actions/runs?per_page=5" \
  | jq -r '[.workflow_runs[]? | select(.name=="daily-refresh" and (.status=="in_progress" or .status=="queued"))] | length')
if [ "$running" != "0" ]; then
  echo "daily-refresh is running ($running) — waiting for it before pushing"
  for i in $(seq 1 12); do
    sleep 15
    running=$(curl -s -H "Authorization: Bearer $TOKEN" "$API/actions/runs?per_page=5" \
      | jq -r '[.workflow_runs[]? | select(.name=="daily-refresh" and (.status=="in_progress" or .status=="queued"))] | length')
    [ "$running" = "0" ] && break
  done
  echo "daily-refresh finished — pushing"
fi

git -c credential.helper="!f(){ echo username=ahmedashour3020; echo password=\$(cat $V/password); };f" push https://github.com/NxEG/kanz-express.git main
SHA=$(git rev-parse HEAD)
echo "pushed $SHA"

# report the Pages build state for our own commit
for i in $(seq 1 6); do
  sleep 15
  line=$(curl -s -H "Authorization: Bearer $TOKEN" "$API/pages/builds?per_page=5" \
    | jq -r --arg sha "$SHA" '.[] | select(.commit==$sha) | "\(.status)"' | head -1)
  echo "pages build for ${SHA:0:7}: ${line:-not started yet}"
  case "$line" in
    built) echo "build: success · live verified: no (run the live check)"; break ;;
    errored) echo "build: errored · a newer commit may have superseded it — verify the change on the live site before trusting it"; break ;;
  esac
done
