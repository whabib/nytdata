#!/usr/bin/env bash
# Runs the image's own start command (migrations, then the job) twice against an empty,
# disposable database, and checks what it saved.
#   .github/ci/check-image.sh IMAGE DATABASE_URL
set -euo pipefail
image=$1
database_url=$2
ci_dir=$(cd "$(dirname "$0")" && pwd)

for run in 1 2; do
  echo "== Run $run"
  docker run --rm --network host -e DATABASE_URL="$database_url" \
    -e NODE_OPTIONS="--require /ci/fake-feeds.js" -v "$ci_dir:/ci:ro" "$image"
done

saved=$(psql "$database_url" -tA -c "
  SELECT a.section, a.subsection, a.title, string_agg(u.name, ',' ORDER BY u.name)
  FROM \"Article\" a JOIN \"_ArticleToAuthor\" j ON j.\"A\" = a.id JOIN \"Author\" u ON u.id = j.\"B\"
  GROUP BY a.id")
expected='us|politics|CI & Containers|Jane Doe,John Roe'
if [ "$saved" != "$expected" ]; then
  echo "::error::Expected '$expected' in the database, found '$saved'"
  exit 1
fi
echo "The image migrated the database and saved the story once."
