#!/bin/sh
# Fails when a commit in the given range was authored or committed with an e-mail
# that is not a GitHub noreply address, so personal addresses never reach the public history.
set -eu
range=${1:?usage: scripts/check-commit-emails.sh <base>..<head>}
exposed=$(git log --format='%h %ae %ce' "$range" | awk '{
  for (i = 2; i <= 3; i++) if ($i !~ /@users\.noreply\.github\.com$/ && $i != "noreply@github.com") { print $1; break }
}')
if [ -n "$exposed" ]; then
  echo "These commits expose a personal e-mail. Use your GitHub noreply address (Settings > Emails) and rewrite them:" >&2
  echo "$exposed" >&2
  exit 1
fi
echo "All commit e-mails are private."
