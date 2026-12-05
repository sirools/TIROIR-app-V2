-- 20261205212657_market.sql — Tiroir Market V1, appliqué en prod le 05/12/2026 (brouillon d'origine :
-- supabase/drafts/market.sql ; retour arrière : supabase/drafts/rollback/market.rollback.sql).
-- ================================================================
-- market.sql — Tiroir Market (V1) : ventes privées entre membres, avec
-- paiement conservé par Stripe Connect jusqu'à réception
-- (strategie/tiroir-market.md).
--
-- ADDITIF : aucune table existante n'est modifiée. Les objets gardent
-- leurs colonnes de vente actuelles (status for_sale / sold,
-- listing_platform = 'tiroir_market', sold_price, sold_at).
-- Retour arrière : rollback/market.rollback.sql (supprime seulement ce
-- qui est créé ici).
--
-- Accès : RLS activée SANS politique, droits retirés à anon et
-- authenticated. Tout passe par les routes du site (web/lib/market/),
-- avec la clé service, après la garde du drapeau market_enabled.
--
-- Montants en CENTIMES entiers (jamais de flottants). Horodatages par
-- l'horloge de la base (now()), jamais celle du navigateur.
--
-- Rejouable (IF NOT EXISTS, CREATE OR REPLACE).
-- ================================================================

-- ── Drapeau : comptes autorisés ─────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.market_access (
  user_id  UUID        PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  note     TEXT        NULL CHECK (note IS NULL OR char_length(note) <= 200),
  added_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
COMMENT ON TABLE public.market_access IS
  'Comptes qui voient Tiroir Market (drapeau market_enabled). Avec MARKET_ENABLED=1 cote serveur.';

-- ── Stripe : vendeurs (comptes connectés) et clients ────────────────
-- Une ligne par mode : un compte de test n'est jamais pris pour un réel.
CREATE TABLE IF NOT EXISTS public.market_sellers (
  user_id           UUID        NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  stripe_mode       TEXT        NOT NULL CHECK (stripe_mode IN ('test', 'live')),
  stripe_account_id TEXT        NOT NULL UNIQUE CHECK (stripe_account_id ~ '^acct_[A-Za-z0-9]+$'),
  details_submitted BOOLEAN     NOT NULL DEFAULT false,
  transfers_active  BOOLEAN     NOT NULL DEFAULT false,
  payouts_enabled   BOOLEAN     NOT NULL DEFAULT false,
  requirements_due  JSONB       NOT NULL DEFAULT '[]'::jsonb,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, stripe_mode)
);

CREATE TABLE IF NOT EXISTS public.market_customers (
  user_id                 UUID        NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  stripe_mode             TEXT        NOT NULL CHECK (stripe_mode IN ('test', 'live')),
  stripe_customer_id      TEXT        NOT NULL UNIQUE CHECK (stripe_customer_id ~ '^cus_[A-Za-z0-9]+$'),
  payment_method_id       TEXT        NULL,
  payment_method_ready_at TIMESTAMPTZ NULL,
  created_at              TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at              TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, stripe_mode)
);
COMMENT ON COLUMN public.market_customers.payment_method_ready_at IS
  'Moyen de paiement enregistre (SetupIntent reussie) : condition pour encherir. Jamais debite a l insu du membre.';

-- ── Annonces ────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.market_listings (
  id               UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  seller_id        UUID        NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  -- L'objet peut être supprimé de l'inventaire : l'annonce et ses
  -- commandes restent (comptabilité, litiges).
  object_id        UUID        NULL REFERENCES public.objects(id) ON DELETE SET NULL,
  stripe_mode      TEXT        NOT NULL CHECK (stripe_mode IN ('test', 'live')),
  format           TEXT        NOT NULL DEFAULT 'auction' CHECK (format IN ('auction', 'fixed_price')),
  mode             TEXT        NOT NULL CHECK (mode IN ('open', 'invite')),
  invite_token     TEXT        NOT NULL UNIQUE CHECK (invite_token ~ '^[a-z0-9]{16,40}$'),
  title            TEXT        NOT NULL CHECK (char_length(title) BETWEEN 1 AND 100),
  description      TEXT        NULL CHECK (description IS NULL OR char_length(description) <= 4000),
  photo_paths      TEXT[]      NOT NULL DEFAULT '{}' CHECK (cardinality(photo_paths) <= 12),
  currency         TEXT        NOT NULL DEFAULT 'EUR' CHECK (currency = 'EUR'),
  start_cents      INTEGER     NOT NULL CHECK (start_cents > 0),
  reserve_cents    INTEGER     NULL,
  shipping_cents   INTEGER     NOT NULL DEFAULT 0 CHECK (shipping_cents >= 0 AND shipping_cents <= 100000),
  hand_delivery    BOOLEAN     NOT NULL DEFAULT false,
  -- Commissions et TVA figées à la publication : le vendeur a vu ce qu'il
  -- recevrait, l'acheteur ce qu'il paierait (web/lib/market/fees.ts).
  fee_snapshot     JSONB       NOT NULL,
  starts_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  ends_at          TIMESTAMPTZ NOT NULL,
  original_ends_at TIMESTAMPTZ NOT NULL,
  status           TEXT        NOT NULL DEFAULT 'live'
                   CHECK (status IN ('live', 'ended_unsold', 'awaiting_payment', 'sold', 'cancelled')),
  closed_at        TIMESTAMPTZ NULL,
  relisted_from    UUID        NULL REFERENCES public.market_listings(id) ON DELETE SET NULL,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT market_listings_reserve CHECK (reserve_cents IS NULL OR reserve_cents >= start_cents),
  CONSTRAINT market_listings_dates   CHECK (ends_at > starts_at),
  CONSTRAINT market_listings_hand    CHECK (NOT hand_delivery OR shipping_cents = 0)
);
CREATE INDEX IF NOT EXISTS market_listings_live_idx   ON public.market_listings (status, ends_at);
CREATE INDEX IF NOT EXISTS market_listings_seller_idx ON public.market_listings (seller_id, created_at DESC);
-- Un objet n'est que dans une annonce active à la fois.
CREATE UNIQUE INDEX IF NOT EXISTS market_listings_one_active_per_object
  ON public.market_listings (object_id) WHERE status IN ('live', 'awaiting_payment');

CREATE TABLE IF NOT EXISTS public.market_invites (
  listing_id UUID        NOT NULL REFERENCES public.market_listings(id) ON DELETE CASCADE,
  user_id    UUID        NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  via        TEXT        NOT NULL CHECK (via IN ('link', 'seller')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (listing_id, user_id)
);

-- ── Enchères ────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.market_bids (
  id           UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  listing_id   UUID        NOT NULL REFERENCES public.market_listings(id) ON DELETE CASCADE,
  bidder_id    UUID        NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  amount_cents INTEGER     NOT NULL CHECK (amount_cents > 0),
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS market_bids_listing_idx ON public.market_bids (listing_id, amount_cents DESC, created_at);
CREATE INDEX IF NOT EXISTS market_bids_bidder_idx  ON public.market_bids (bidder_id);

-- ── Commandes ───────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.market_orders (
  id                   UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  listing_id           UUID        NOT NULL REFERENCES public.market_listings(id) ON DELETE RESTRICT,
  -- Pas de suppression en cascade : une commande payée se garde
  -- (comptabilité, DAC7). La suppression d'un compte est bloquée tant
  -- qu'une commande existe (voir la note RGPD du plan).
  buyer_id             UUID        NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  seller_id            UUID        NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  stripe_mode          TEXT        NOT NULL CHECK (stripe_mode IN ('test', 'live')),
  rank                 SMALLINT    NOT NULL DEFAULT 1 CHECK (rank >= 1),
  status               TEXT        NOT NULL DEFAULT 'en_attente_paiement'
                       CHECK (status IN ('en_attente_paiement', 'paye', 'expedie', 'recu', 'fonds_verses', 'rembourse', 'litige', 'expire')),
  hand_delivery        BOOLEAN     NOT NULL DEFAULT false,
  fee_snapshot         JSONB       NOT NULL,
  -- Montants (centimes). price et shipping posés à la clôture ; les
  -- commissions calculées depuis fee_snapshot (web/lib/market/fees.ts).
  price_cents          INTEGER     NOT NULL CHECK (price_cents > 0),
  shipping_cents       INTEGER     NOT NULL DEFAULT 0 CHECK (shipping_cents >= 0),
  buyer_fee_ht_cents   INTEGER     NULL CHECK (buyer_fee_ht_cents >= 0),
  buyer_fee_vat_cents  INTEGER     NULL CHECK (buyer_fee_vat_cents >= 0),
  seller_fee_ht_cents  INTEGER     NULL CHECK (seller_fee_ht_cents >= 0),
  seller_fee_vat_cents INTEGER     NULL CHECK (seller_fee_vat_cents >= 0),
  buyer_total_cents    INTEGER     NULL CHECK (buyer_total_cents > 0),
  seller_net_cents     INTEGER     NULL CHECK (seller_net_cents >= 0),
  -- Stripe
  checkout_session_id  TEXT        NULL,
  payment_intent_id    TEXT        NULL UNIQUE,
  charge_id            TEXT        NULL,
  amount_paid_cents    INTEGER     NULL,
  transfer_id          TEXT        NULL UNIQUE,
  refund_id            TEXT        NULL,
  card_dispute_id      TEXT        NULL,
  card_dispute_status  TEXT        NULL,
  -- Échéances et dates
  pay_by               TIMESTAMPTZ NOT NULL,
  paid_at              TIMESTAMPTZ NULL,
  ship_by              TIMESTAMPTZ NULL,
  shipped_at           TIMESTAMPTZ NULL,
  release_at           TIMESTAMPTZ NULL,
  received_at          TIMESTAMPTZ NULL,
  released_at          TIMESTAMPTZ NULL,
  refunded_at          TIMESTAMPTZ NULL,
  -- Adresse de livraison (Checkout) : montrée au seul vendeur de cette
  -- commande, effacée après la clôture (purge_after).
  shipping_address     JSONB       NULL,
  purge_after          TIMESTAMPTZ NULL,
  -- Dernier acteur d'un changement de statut (journal, déclencheur).
  last_actor           TEXT        NOT NULL DEFAULT 'system'
                       CHECK (last_actor IN ('buyer', 'seller', 'admin', 'cron', 'stripe', 'system')),
  last_note            TEXT        NULL,
  invoice_error        TEXT        NULL,
  created_at           TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at           TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT market_orders_buyer_not_seller CHECK (buyer_id <> seller_id)
);
CREATE INDEX IF NOT EXISTS market_orders_listing_idx ON public.market_orders (listing_id, rank);
CREATE INDEX IF NOT EXISTS market_orders_buyer_idx   ON public.market_orders (buyer_id, created_at DESC);
CREATE INDEX IF NOT EXISTS market_orders_seller_idx  ON public.market_orders (seller_id, created_at DESC);
CREATE INDEX IF NOT EXISTS market_orders_status_idx  ON public.market_orders (status);
-- Une seule commande en cours par annonce (le second n'est sollicité
-- qu'une fois la première expirée).
CREATE UNIQUE INDEX IF NOT EXISTS market_orders_one_open_per_listing
  ON public.market_orders (listing_id) WHERE status NOT IN ('expire', 'rembourse');

CREATE TABLE IF NOT EXISTS public.market_shipments (
  order_id         UUID        PRIMARY KEY REFERENCES public.market_orders(id) ON DELETE CASCADE,
  carrier          TEXT        NOT NULL CHECK (char_length(carrier) BETWEEN 1 AND 60),
  tracking_number  TEXT        NULL CHECK (tracking_number IS NULL OR char_length(tracking_number) <= 80),
  label_photo_path TEXT        NULL,
  shipped_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.market_disputes (
  id          UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id    UUID        NOT NULL REFERENCES public.market_orders(id) ON DELETE CASCADE,
  opened_by   UUID        NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  reason      TEXT        NOT NULL CHECK (reason IN ('not_received', 'not_as_described')),
  body        TEXT        NOT NULL CHECK (char_length(body) BETWEEN 1 AND 4000),
  photo_paths TEXT[]      NOT NULL DEFAULT '{}' CHECK (cardinality(photo_paths) <= 8),
  opened_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  decision    TEXT        NULL CHECK (decision IN ('release', 'refund')),
  decided_at  TIMESTAMPTZ NULL,
  decided_by  UUID        NULL REFERENCES auth.users(id) ON DELETE SET NULL,
  admin_note  TEXT        NULL CHECK (admin_note IS NULL OR char_length(admin_note) <= 2000)
);
-- Un seul litige ouvert par commande.
CREATE UNIQUE INDEX IF NOT EXISTS market_disputes_one_open
  ON public.market_disputes (order_id) WHERE decision IS NULL;

-- ── Journal des statuts ─────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.market_order_events (
  id          BIGSERIAL   PRIMARY KEY,
  order_id    UUID        NOT NULL REFERENCES public.market_orders(id) ON DELETE CASCADE,
  from_status TEXT        NULL,
  to_status   TEXT        NOT NULL,
  actor       TEXT        NOT NULL,
  note        TEXT        NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS market_order_events_order_idx ON public.market_order_events (order_id, id);

-- ── Factures de commission ──────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.market_invoices (
  order_id          UUID        NOT NULL REFERENCES public.market_orders(id) ON DELETE RESTRICT,
  party             TEXT        NOT NULL CHECK (party IN ('seller', 'buyer')),
  stripe_invoice_id TEXT        NOT NULL UNIQUE,
  number            TEXT        NULL,
  ht_cents          INTEGER     NOT NULL,
  vat_cents         INTEGER     NOT NULL,
  hosted_url        TEXT        NULL,
  pdf_url           TEXT        NULL,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (order_id, party)
);

-- ── Webhooks Stripe (idempotence) et file d'e-mails ─────────────────
CREATE TABLE IF NOT EXISTS public.market_stripe_events (
  id           TEXT        PRIMARY KEY,
  type         TEXT        NOT NULL,
  livemode     BOOLEAN     NOT NULL,
  received_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  processed_at TIMESTAMPTZ NULL,
  error        TEXT        NULL
);

CREATE TABLE IF NOT EXISTS public.market_notifications (
  id         BIGSERIAL   PRIMARY KEY,
  -- Clé unique : un même e-mail n'est jamais mis deux fois en file.
  dedupe_key TEXT        NOT NULL UNIQUE,
  user_id    UUID        NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  kind       TEXT        NOT NULL,
  payload    JSONB       NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  sent_at    TIMESTAMPTZ NULL,
  attempts   SMALLINT    NOT NULL DEFAULT 0,
  error      TEXT        NULL
);
CREATE INDEX IF NOT EXISTS market_notifications_pending_idx ON public.market_notifications (created_at) WHERE sent_at IS NULL;

-- ── Droits : rien par la clé publique ───────────────────────────────
ALTER TABLE public.market_access        ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.market_sellers       ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.market_customers     ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.market_listings      ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.market_invites       ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.market_bids          ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.market_orders        ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.market_shipments     ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.market_disputes      ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.market_order_events  ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.market_invoices      ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.market_stripe_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.market_notifications ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.market_access, public.market_sellers, public.market_customers, public.market_listings,
  public.market_invites, public.market_bids, public.market_orders, public.market_shipments,
  public.market_disputes, public.market_order_events, public.market_invoices,
  public.market_stripe_events, public.market_notifications FROM anon, authenticated;
REVOKE ALL ON SEQUENCE public.market_order_events_id_seq, public.market_notifications_id_seq FROM anon, authenticated;

-- ── Transitions de statut : validées et journalisées par la base ────
-- Tout changement de market_orders.status, par n'importe quel chemin,
-- passe par ces déclencheurs : une transition non prévue est refusée,
-- une transition prévue est écrite dans market_order_events.
CREATE OR REPLACE FUNCTION public.market_transition_allowed(p_from TEXT, p_to TEXT)
RETURNS BOOLEAN
LANGUAGE sql IMMUTABLE
SET search_path = pg_catalog, public
AS $$
  SELECT (p_from, p_to) IN (
    ('en_attente_paiement', 'paye'),
    ('en_attente_paiement', 'expire'),
    ('paye',                'expedie'),
    ('paye',                'recu'),
    ('paye',                'litige'),
    ('paye',                'rembourse'),
    ('expedie',             'recu'),
    ('expedie',             'litige'),
    ('expedie',             'fonds_verses'),
    ('expedie',             'rembourse'),
    ('recu',                'fonds_verses'),
    ('recu',                'litige'),
    ('recu',                'rembourse'),
    ('litige',              'fonds_verses'),
    ('litige',              'rembourse'),
    -- Après versement, seul l'admin peut encore rembourser (reversal du transfert).
    ('fonds_verses',        'rembourse')
  )
$$;

CREATE OR REPLACE FUNCTION public.market_orders_guard()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    NEW.updated_at := now();
    IF NEW.status IS DISTINCT FROM OLD.status AND NOT public.market_transition_allowed(OLD.status, NEW.status) THEN
      RAISE EXCEPTION 'MARKET_BAD_TRANSITION % -> %', OLD.status, NEW.status;
    END IF;
  ELSIF NEW.status <> 'en_attente_paiement' THEN
    RAISE EXCEPTION 'MARKET_BAD_TRANSITION (creation) %', NEW.status;
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.market_orders_journal()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    INSERT INTO public.market_order_events (order_id, from_status, to_status, actor, note)
    VALUES (NEW.id, NULL, NEW.status, NEW.last_actor, NEW.last_note);
  ELSIF NEW.status IS DISTINCT FROM OLD.status THEN
    INSERT INTO public.market_order_events (order_id, from_status, to_status, actor, note)
    VALUES (NEW.id, OLD.status, NEW.status, NEW.last_actor, NEW.last_note);
  END IF;
  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS market_orders_guard ON public.market_orders;
CREATE TRIGGER market_orders_guard BEFORE INSERT OR UPDATE ON public.market_orders
  FOR EACH ROW EXECUTE FUNCTION public.market_orders_guard();
DROP TRIGGER IF EXISTS market_orders_journal ON public.market_orders;
CREATE TRIGGER market_orders_journal AFTER INSERT OR UPDATE ON public.market_orders
  FOR EACH ROW EXECUTE FUNCTION public.market_orders_journal();

-- ── Poser une enchère ───────────────────────────────────────────────
-- L'annonce est verrouillée (FOR UPDATE) le temps de comparer : deux
-- enchères simultanées sont sérialisées, la seconde voit la première.
-- Anti-sniping : une enchère posée à moins de p_snipe_seconds de la fin
-- repousse la fin de p_snipe_seconds (à partir de la fin actuelle).
-- Erreurs (message exact, repris par la route) :
--   LISTING_NOT_FOUND, LISTING_CLOSED, OWN_LISTING, NOT_INVITED,
--   NO_PAYMENT_METHOD, ALREADY_LEADING, BID_TOO_LOW
CREATE OR REPLACE FUNCTION public.market_place_bid(
  p_listing UUID, p_bidder UUID, p_amount_cents INTEGER,
  p_step_cents INTEGER DEFAULT 100, p_snipe_seconds INTEGER DEFAULT 120
)
RETURNS JSONB
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_listing public.market_listings;
  v_top     public.market_bids;
  v_bid     public.market_bids;
  v_now     TIMESTAMPTZ := clock_timestamp();
  v_extended BOOLEAN := false;
BEGIN
  SELECT * INTO v_listing FROM public.market_listings WHERE id = p_listing FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'LISTING_NOT_FOUND'; END IF;
  IF v_listing.status <> 'live' OR v_listing.ends_at <= v_now OR v_listing.starts_at > v_now THEN
    RAISE EXCEPTION 'LISTING_CLOSED';
  END IF;
  IF v_listing.seller_id = p_bidder THEN RAISE EXCEPTION 'OWN_LISTING'; END IF;
  IF v_listing.mode = 'invite' AND NOT EXISTS (
    SELECT 1 FROM public.market_invites WHERE listing_id = p_listing AND user_id = p_bidder
  ) THEN
    RAISE EXCEPTION 'NOT_INVITED';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.market_customers
     WHERE user_id = p_bidder AND stripe_mode = v_listing.stripe_mode AND payment_method_ready_at IS NOT NULL
  ) THEN
    RAISE EXCEPTION 'NO_PAYMENT_METHOD';
  END IF;

  SELECT * INTO v_top FROM public.market_bids
   WHERE listing_id = p_listing ORDER BY amount_cents DESC, created_at, id LIMIT 1;
  IF FOUND AND v_top.bidder_id = p_bidder THEN RAISE EXCEPTION 'ALREADY_LEADING'; END IF;
  IF p_amount_cents IS NULL
     OR p_amount_cents < COALESCE(v_top.amount_cents + GREATEST(p_step_cents, 1), v_listing.start_cents) THEN
    RAISE EXCEPTION 'BID_TOO_LOW';
  END IF;

  INSERT INTO public.market_bids (listing_id, bidder_id, amount_cents, created_at)
  VALUES (p_listing, p_bidder, p_amount_cents, v_now)
  RETURNING * INTO v_bid;

  IF v_listing.ends_at - v_now < make_interval(secs => p_snipe_seconds) THEN
    UPDATE public.market_listings
       SET ends_at = ends_at + make_interval(secs => p_snipe_seconds), updated_at = v_now
     WHERE id = p_listing
     RETURNING * INTO v_listing;
    v_extended := true;
  END IF;

  RETURN jsonb_build_object(
    'bid_id', v_bid.id,
    'amount_cents', v_bid.amount_cents,
    'created_at', v_bid.created_at,
    'ends_at', v_listing.ends_at,
    'extended', v_extended,
    'outbid_user', CASE WHEN v_top.bidder_id IS NOT NULL THEN v_top.bidder_id END
  );
END;
$$;

-- ── Ouvrir une commande pour le meilleur enchérisseur suivant ──────
-- Interne. Le candidat : la meilleure enchère (une par membre, sa plus
-- haute) d'un membre qui n'a pas encore eu de commande sur cette annonce,
-- et qui atteint la réserve. Renvoie l'id de la commande, ou NULL.
CREATE OR REPLACE FUNCTION public.market_open_order_for_next(
  p_listing public.market_listings, p_payment_hours INTEGER, p_actor TEXT
)
RETURNS UUID
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_candidate RECORD;
  v_rank      SMALLINT;
  v_order     UUID;
BEGIN
  SELECT b.bidder_id, max(b.amount_cents) AS amount_cents, min(b.created_at) AS first_at
    INTO v_candidate
    FROM public.market_bids b
   WHERE b.listing_id = p_listing.id
     AND NOT EXISTS (SELECT 1 FROM public.market_orders o WHERE o.listing_id = p_listing.id AND o.buyer_id = b.bidder_id)
   GROUP BY b.bidder_id
   ORDER BY max(b.amount_cents) DESC, min(b.created_at)
   LIMIT 1;

  IF v_candidate.bidder_id IS NULL
     OR (p_listing.reserve_cents IS NOT NULL AND v_candidate.amount_cents < p_listing.reserve_cents) THEN
    RETURN NULL;
  END IF;

  SELECT COALESCE(max(rank), 0) + 1 INTO v_rank FROM public.market_orders WHERE listing_id = p_listing.id;
  INSERT INTO public.market_orders (
    listing_id, buyer_id, seller_id, stripe_mode, rank, hand_delivery, fee_snapshot,
    price_cents, shipping_cents, pay_by, last_actor
  ) VALUES (
    p_listing.id, v_candidate.bidder_id, p_listing.seller_id, p_listing.stripe_mode, v_rank,
    p_listing.hand_delivery, p_listing.fee_snapshot, v_candidate.amount_cents, p_listing.shipping_cents,
    now() + make_interval(hours => p_payment_hours), p_actor
  ) RETURNING id INTO v_order;
  RETURN v_order;
END;
$$;

-- ── Clôturer les annonces échues ────────────────────────────────────
-- Idempotente et sûre en parallèle (FOR UPDATE SKIP LOCKED) : appelée
-- par le cron et à la lecture d'une annonce échue. Réserve atteinte →
-- commande au gagnant (paiement sous p_payment_hours) ; sinon, close
-- sans gagnant (le vendeur peut relancer).
CREATE OR REPLACE FUNCTION public.market_close_due(p_payment_hours INTEGER DEFAULT 48, p_listing UUID DEFAULT NULL)
RETURNS TABLE (listing_id UUID, order_id UUID, outcome TEXT)
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_listing public.market_listings;
  v_order   UUID;
BEGIN
  FOR v_listing IN
    SELECT * FROM public.market_listings l
     WHERE l.status = 'live' AND l.ends_at <= now()
       AND (p_listing IS NULL OR l.id = p_listing)
     ORDER BY l.ends_at
     FOR UPDATE SKIP LOCKED
  LOOP
    v_order := public.market_open_order_for_next(v_listing, p_payment_hours, 'cron');
    UPDATE public.market_listings
       SET status = CASE WHEN v_order IS NULL THEN 'ended_unsold' ELSE 'awaiting_payment' END,
           closed_at = now(), updated_at = now()
     WHERE id = v_listing.id;
    listing_id := v_listing.id;
    order_id := v_order;
    outcome := CASE WHEN v_order IS NULL THEN 'unsold' ELSE 'won' END;
    RETURN NEXT;
  END LOOP;
END;
$$;

-- ── Paiement non reçu à l'échéance ──────────────────────────────────
-- La commande expire ; la vente est proposée au meilleur enchérisseur
-- suivant (s'il atteint la réserve), sinon l'annonce est close sans
-- vente. Renvoie la nouvelle commande, ou NULL.
CREATE OR REPLACE FUNCTION public.market_expire_order(p_order UUID, p_payment_hours INTEGER DEFAULT 48)
RETURNS JSONB
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_order   public.market_orders;
  v_listing public.market_listings;
  v_next    UUID;
BEGIN
  SELECT * INTO v_order FROM public.market_orders WHERE id = p_order FOR UPDATE;
  IF NOT FOUND OR v_order.status <> 'en_attente_paiement' OR v_order.pay_by > now() THEN
    RETURN jsonb_build_object('expired', false);
  END IF;
  SELECT * INTO v_listing FROM public.market_listings WHERE id = v_order.listing_id FOR UPDATE;

  UPDATE public.market_orders SET status = 'expire', last_actor = 'cron', last_note = 'paiement non recu' WHERE id = p_order;
  v_next := public.market_open_order_for_next(v_listing, p_payment_hours, 'cron');
  IF v_next IS NULL THEN
    UPDATE public.market_listings SET status = 'ended_unsold', updated_at = now() WHERE id = v_listing.id;
  END IF;
  RETURN jsonb_build_object('expired', true, 'next_order', v_next);
END;
$$;

REVOKE EXECUTE ON FUNCTION public.market_place_bid(UUID, UUID, INTEGER, INTEGER, INTEGER) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.market_open_order_for_next(public.market_listings, INTEGER, TEXT) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.market_close_due(INTEGER, UUID) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.market_expire_order(UUID, INTEGER) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.market_orders_guard() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.market_orders_journal() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.market_place_bid(UUID, UUID, INTEGER, INTEGER, INTEGER) TO service_role;
GRANT EXECUTE ON FUNCTION public.market_close_due(INTEGER, UUID) TO service_role;
GRANT EXECUTE ON FUNCTION public.market_expire_order(UUID, INTEGER) TO service_role;

-- ── Stockage privé : bordereaux et pièces de litige ─────────────────
-- Seulement sur Supabase (schéma storage) ; ignoré sur une base de test.
DO $$
BEGIN
  IF to_regclass('storage.buckets') IS NOT NULL THEN
    INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    VALUES ('market', 'market', false, 10485760, ARRAY['image/jpeg', 'image/png', 'image/webp', 'image/heic'])
    ON CONFLICT (id) DO NOTHING;
  END IF;
END $$;
