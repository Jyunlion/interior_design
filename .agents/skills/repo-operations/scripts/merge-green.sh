#!/bin/bash
# usage: merge_green.sh <pr> <expected head sha>; merges only if backend, frontend and e2e all succeeded on that head
set -euo pipefail
R=repos/Jyunlion/interior_design; pr=$1; sha=$2
info=$(gh api "$R/pulls/$pr" -q '"\(.head.sha) \(.base.ref) \(.state)"')
[ "$info" = "$sha develop open" ] || { echo "REFUSED: PR is $info"; exit 1; }
for c in backend frontend e2e; do
  got=$(gh api "$R/commits/$sha/check-runs?check_name=$c&filter=latest" -q '[.check_runs[]|.conclusion]|unique|join(",")')
  [ "$got" = "success" ] || { echo "REFUSED: $c is '$got'"; exit 1; }
done
bad=$(gh api "$R/commits/$sha/check-runs?per_page=100&filter=latest" -q '[.check_runs[]|select(.conclusion=="failure" or .conclusion=="cancelled" or .conclusion=="timed_out")|.name]|join(",")')
[ -z "$bad" ] || { echo "REFUSED: failing: $bad"; exit 1; }
gh api -X PUT "$R/pulls/$pr/merge" -f merge_method=squash -f sha="$sha" -q '"merged \(.sha)"'
