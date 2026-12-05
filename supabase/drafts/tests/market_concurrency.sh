#!/usr/bin/env bash
# Enchères simultanées (market.sql) : deux connexions enchérissent en même
# temps au même montant. Le verrou sur l'annonce sérialise les deux : une
# seule passe, l'autre reçoit BID_TOO_LOW. Puis 20 enchères parallèles
# croissantes : la meilleure enchère enregistrée est bien la plus haute.
# Base jetable, après market.sql (comptes de stub.sql et stub_market.sql).
#
#   ./market_concurrency.sh "postgresql://postgres@localhost:5432/tiroir_drafts_test"
set -euo pipefail
DB="${1:?Usage : ./market_concurrency.sh URL_DE_BASE_POSTGRES_VIDE}"
L=20000000-0000-0000-0000-000000000001
B=bbbbbbbb-0000-0000-0000-000000000000
C=cccccccc-0000-0000-0000-000000000000

psql "$DB" -q -v ON_ERROR_STOP=1 <<SQL
INSERT INTO public.market_customers (user_id, stripe_mode, stripe_customer_id, payment_method_id, payment_method_ready_at)
VALUES ('$B', 'test', 'cus_cB', 'pm_B', now()), ('$C', 'test', 'cus_cC', 'pm_C', now()) ON CONFLICT DO NOTHING;
INSERT INTO public.objects (id, user_id, title) VALUES ('00000000-0000-0000-0000-0000000000c1', 'aaaaaaaa-0000-0000-0000-000000000000', 'Course');
INSERT INTO public.market_listings (id, seller_id, object_id, stripe_mode, mode, invite_token, title, start_cents, fee_snapshot, ends_at, original_ends_at)
VALUES ('$L', 'aaaaaaaa-0000-0000-0000-000000000000', '00000000-0000-0000-0000-0000000000c1', 'test', 'open', 'tokenconcurrent00001', 'Course', 1000, '{}', now() + interval '1 day', now() + interval '1 day');
SQL

# 1. Même montant, en même temps : la première transaction garde le verrou 2 s.
out1=$(mktemp); out2=$(mktemp)
psql "$DB" -qtA -c "BEGIN; SELECT public.market_place_bid('$L', '$B', 1000) ? 'bid_id'; SELECT pg_sleep(2); COMMIT;" >"$out1" 2>&1 &
sleep 0.5
psql "$DB" -qtA -c "SELECT public.market_place_bid('$L', '$C', 1000) ? 'bid_id';" >"$out2" 2>&1 || true
wait
grep -q '^t$' "$out1" || { echo "✗ la première enchère aurait dû passer"; cat "$out1"; exit 1; }
grep -q 'BID_TOO_LOW' "$out2" || { echo "✗ la seconde enchère simultanée aurait dû être refusée"; cat "$out2"; exit 1; }
n=$(psql "$DB" -qtA -c "SELECT count(*) FROM public.market_bids WHERE listing_id = '$L'")
[ "$n" = "1" ] || { echo "✗ $n enchères au même montant enregistrées"; exit 1; }
echo "✓ deux enchères simultanées au même montant : une seule passe"

# 2. 20 enchères en parallèle, B et C en alternance, montants croissants.
for i in $(seq 1 20); do
  who=$([ $((i % 2)) -eq 0 ] && echo "$B" || echo "$C")
  psql "$DB" -qtA -c "SELECT public.market_place_bid('$L', '$who', $((1000 + i * 100)))" >/dev/null 2>&1 &
done
wait
psql "$DB" -qtA -v ON_ERROR_STOP=1 <<SQL | grep -qx t || { echo "✗ historique incohérent"; exit 1; }
-- Chaque enchère acceptée dépasse strictement la meilleure précédente (ordre d'horodatage serveur).
SELECT bool_and(amount_cents > COALESCE(prev, 0)) FROM (
  SELECT amount_cents, max(amount_cents) OVER (ORDER BY created_at, id ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING) prev
    FROM public.market_bids WHERE listing_id = '$L') s;
SQL
echo "✓ enchères parallèles : chaque enchère acceptée dépasse la précédente"
