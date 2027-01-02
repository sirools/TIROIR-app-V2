#!/usr/bin/env bash
# Teste verrou_vente.sql sur une base Postgres VIDE et jetable (jamais la
# prod ni la préprod) : ./run_verrou.sh "postgresql://…/tiroir_verrou_test"
set -euo pipefail
DB="${1:?Usage : ./run_verrou.sh URL_DE_BASE_POSTGRES_VIDE}"
export PGOPTIONS="-c client_min_messages=warning"
HERE="$(cd "$(dirname "$0")" && pwd)"; M="$HERE/../../migrations"
psql "$DB" -q -f "$HERE/stub.sql" >/dev/null 2>&1 || true
psql "$DB" -q -v ON_ERROR_STOP=1 -f "$HERE/stub_market.sql"
psql "$DB" -q -v ON_ERROR_STOP=1 -f "$M/20261205212657_market.sql"
# Formes réduites des tables d'enchères et d'offres.
psql "$DB" -q -v ON_ERROR_STOP=1 <<'SQL'
CREATE TABLE public.auctions (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), object_ids uuid[] NOT NULL, reserve_price numeric, ends_at timestamptz NOT NULL, cancelled_at timestamptz, handed_over_at timestamptz);
CREATE TABLE public.auction_bids (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), auction_id uuid REFERENCES public.auctions(id), amount numeric NOT NULL);
CREATE TABLE public.sale_offers (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), object_id uuid, status text NOT NULL DEFAULT 'open');
-- pg_cron, absent d'une base de test.
CREATE SCHEMA cron;
CREATE TABLE cron.job (jobname text);
CREATE FUNCTION cron.unschedule(text) RETURNS boolean LANGUAGE sql AS 'SELECT true';
CREATE FUNCTION cron.schedule(text, text, text) RETURNS bigint LANGUAGE sql AS 'SELECT 1::bigint';
SQL
psql "$DB" -q -v ON_ERROR_STOP=1 -f "$M/20261216200000_paiement_vente.sql"
psql "$DB" -q -v ON_ERROR_STOP=1 -f "$M/20270102094526_verrou_vente.sql"
psql "$DB" -q -v ON_ERROR_STOP=1 -f "$M/20270102094526_verrou_vente.sql" # rejouable
psql "$DB" -q -f "$HERE/verrou_vente.test.sql" | tee /dev/stderr | tail -3 | grep -qE "^ +0$"
# Deux gestes au même instant : acheter ici, mettre sur Vinted.
O=00000000-0000-4000-8000-0000000000aa
psql "$DB" -q -c "INSERT INTO objects (id, user_id, status) VALUES ('$O','aaaaaaaa-0000-0000-0000-000000000000','for_sale')"
psql "$DB" -q -c "BEGIN; INSERT INTO market_orders (source, object_id, title, buyer_id, seller_id, stripe_mode, hand_delivery, fee_snapshot, price_cents, pay_by) VALUES ('fixed','$O','t','bbbbbbbb-0000-0000-0000-000000000000','aaaaaaaa-0000-0000-0000-000000000000','test',true,'{}',1000,now()+interval '1 day'); SELECT pg_sleep(2); COMMIT;" >/dev/null &
sleep 0.7
OUT=$(psql "$DB" -q -c "UPDATE objects SET listing_platform='vinted' WHERE id='$O'" 2>&1 || true)
case "$OUT" in *"SALE_LOCKED order"*) echo "✓ simultané : un seul des deux gestes passe" ;; *) echo "✗ simultané : $OUT"; exit 1 ;; esac
wait
psql "$DB" -q -v ON_ERROR_STOP=1 -f "$HERE/../rollback/verrou_vente.rollback.sql"
echo "✓ verrou_vente : tous les tests passent, retour arrière compris"
