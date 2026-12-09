#!/usr/bin/env bash
# Rejoue la migration de modération (20261209120000_moderation_modele.sql)
# sur une base Postgres VIDE et jetable (pas la même que run.sh : son stub
# crée ses propres tables objects et object_images), puis lance les tests.
# Jamais sur la prod ni la preprod.
#
#   ./run_moderation.sh "postgresql://postgres@localhost:5432/tiroir_moderation_test"
set -euo pipefail
DB="${1:?Usage : ./run_moderation.sh URL_DE_BASE_POSTGRES_VIDE}"
HERE="$(cd "$(dirname "$0")" && pwd)"
MIG="$HERE/../../migrations"
psql "$DB" -q -f "$HERE/stub.sql" >/dev/null 2>&1 || true
psql "$DB" -q -v ON_ERROR_STOP=1 -f "$MIG/20260625173437_create_share_links.sql" >/dev/null
psql "$DB" -q -v ON_ERROR_STOP=1 -f "$MIG/20261111160815_share_links_private.sql" >/dev/null
psql "$DB" -q -v ON_ERROR_STOP=1 -f "$HERE/stub_moderation.sql" >/dev/null 2>&1
psql "$DB" -q -v ON_ERROR_STOP=1 -f "$MIG/20261209120000_moderation_modele.sql" >/dev/null 2>&1
psql "$DB" -q -v modfile="$MIG/20261209120000_moderation_modele.sql" -f "$HERE/moderation_modele.test.sql" 2>/dev/null | tee /dev/stderr | tail -3 | grep -qE "^ +0$"
echo "✓ moderation_modele : tous les tests passent"
psql "$DB" -q -v ON_ERROR_STOP=1 -f "$HERE/stub_moderation_filtre.sql" >/dev/null 2>&1
psql "$DB" -q -v ON_ERROR_STOP=1 -f "$MIG/20261209140000_moderation_filtre.sql" >/dev/null 2>&1
psql "$DB" -q -v filtrefile="$MIG/20261209140000_moderation_filtre.sql" -f "$HERE/moderation_filtre.test.sql" 2>/dev/null | tee /dev/stderr | tail -3 | grep -qE "^ +0$"
echo "✓ moderation_filtre : tous les tests passent"
