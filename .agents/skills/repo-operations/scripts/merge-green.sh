#!/bin/bash
set -euo pipefail
[ $# -eq 2 ] || [ $# -eq 3 ] || { echo 'usage: merge-green.sh <pr> <expected head sha> [squash|rebase]'; exit 2; }
R=repos/Jyunlion/interior_design; pr=$1; sha=$2; method=${3:-squash}
info=$(gh api "$R/pulls/$pr" -q '"\(.head.sha) \(.base.ref) \(.state)"')
[ "$info" = "$sha develop open" ] || { echo "REFUSED: PR is $info"; exit 1; }
for c in backend frontend e2e; do
  got=$(gh api "$R/commits/$sha/check-runs?check_name=$c&filter=latest" -q '[.check_runs[]|.conclusion]|unique|join(",")')
  [ "$got" = "success" ] || { echo "REFUSED: $c is '$got'"; exit 1; }
done
bad=$(gh api "$R/commits/$sha/check-runs?per_page=100&filter=latest" -q '[.check_runs[]|select(.conclusion=="failure" or .conclusion=="cancelled" or .conclusion=="timed_out")|.name]|join(",")')
[ -z "$bad" ] || { echo "REFUSED: failing: $bad"; exit 1; }
base=$(gh api "$R/compare/develop...$sha" -q .merge_base_commit.sha)
changed() { gh api "$R/compare/$1...$2?per_page=100" -q '.files[].filename' | grep -vE '^docs/|\.md$' | sort || true; }
overlap=$(comm -12 <(changed "$base" "$sha") <(changed "$base" develop))
[ -z "$overlap" ] || { echo "REFUSED: develop also changed: $(echo $overlap); merge develop, push and wait for CI again"; exit 1; }
gh api -X PUT "$R/pulls/$pr/merge" -f merge_method="$method" -f sha="$sha" -q '"merged \(.sha)"'
