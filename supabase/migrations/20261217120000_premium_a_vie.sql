-- ================================================================
-- premium_a_vie.sql — Premium à vie, offert depuis le back-office à des
-- proches et à des contributeurs (une trentaine de comptes au plus).
-- Brief du 17/12/2026.
--
-- Le palier reste lu dans profiles.plan (site, iOS, Android : même
-- source, rien à changer côté app). On ajoute :
--   - plan_source = 'gift' : Premium offert, sans date de fin, sans client
--     ni abonnement Stripe ;
--   - public.premium_gifts : une ligne par cadeau (qui a offert, à qui,
--     quand, note libre, palier d'avant, retrait) ;
--   - deux fonctions, appelées par /api/admin/premium-gifts (clé service,
--     après vérification de is_admin) : offrir, retirer ;
--   - une liste des accès à vie pour le back-office.
--
-- Le droit offert n'est jamais écrasé par un événement de paiement :
--   - apply_stripe_subscription (webhook Stripe) note l'abonnement mais ne
--     touche plus le palier d'un compte offert ;
--   - le webhook RevenueCat (Apple, Google) fait de même, côté code
--     (supabase/functions/_shared/storeProducts.ts, nextPlan).
--
-- Un compte qui paie déjà (Stripe, Apple, Google) ou qui est Pro ne
-- reçoit pas de cadeau : la fonction refuse et dit pourquoi, son
-- abonnement n'est pas touché.
--
-- Quota IA : inchangé. consume_ai_quota lit effective_plan(), qui rend
-- 'premium' : le plafond mensuel du Premium s'applique.
--
-- ADDITIF et rejouable : une contrainte élargie, une table, quatre
-- fonctions (dont une remplacée). Aucune donnée existante modifiée.
-- Retour arrière : supabase/drafts/rollback/premium_a_vie.rollback.sql.
-- ================================================================

-- ── 1. Nouvelle origine : offert ──────────────────────────────────
ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS profiles_plan_source_check;
ALTER TABLE public.profiles
  ADD CONSTRAINT profiles_plan_source_check
  CHECK (plan_source IS NULL OR plan_source IN ('web', 'app', 'gift'));

COMMENT ON COLUMN public.profiles.plan_source IS
  'Origine du palier payant : web (Stripe), app (achats intégrés, RevenueCat), gift (Premium à vie offert depuis le back-office, voir premium_gifts). NULL : gratuit, ou attribué à la main / par une organisation.';

-- ── 2. Journal des cadeaux ────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.premium_gifts (
  id                   UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id              UUID        NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  granted_by           UUID        REFERENCES auth.users(id) ON DELETE SET NULL,
  granted_at           TIMESTAMPTZ NOT NULL DEFAULT now(),
  note                 TEXT        CHECK (note IS NULL OR char_length(note) <= 500),
  previous_plan        TEXT        NOT NULL DEFAULT 'free',
  previous_plan_source TEXT,
  revoked_at           TIMESTAMPTZ,
  revoked_by           UUID        REFERENCES auth.users(id) ON DELETE SET NULL,
  restored_plan        TEXT
);
-- Un seul cadeau en cours par compte.
CREATE UNIQUE INDEX IF NOT EXISTS premium_gifts_active_user_key
  ON public.premium_gifts (user_id) WHERE revoked_at IS NULL;
ALTER TABLE public.premium_gifts ENABLE ROW LEVEL SECURITY;
-- Aucune règle d'accès : seule la clé service (back-office) lit et écrit.
REVOKE ALL ON public.premium_gifts FROM PUBLIC, anon, authenticated;

COMMENT ON TABLE public.premium_gifts IS
  'Premium à vie offert depuis le back-office : une ligne par cadeau, retrait compris. Écrit par admin_grant_lifetime_premium / admin_revoke_lifetime_premium seulement.';

-- ── 3. Offrir ─────────────────────────────────────────────────────
-- Renvoie un code : OK, UNKNOWN (pas de compte), ALREADY (déjà offert),
-- PRO (Pro en cours), PAYING_WEB (abonnement Stripe en cours),
-- PAYING_STORE (abonnement Apple ou Google en cours).
CREATE OR REPLACE FUNCTION public.admin_grant_lifetime_premium(p_user_id UUID, p_admin_id UUID, p_note TEXT DEFAULT NULL)
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  p      public.profiles%ROWTYPE;
  v_plan TEXT;
BEGIN
  SELECT * INTO p FROM public.profiles WHERE id = p_user_id FOR UPDATE;
  IF NOT FOUND THEN RETURN 'UNKNOWN'; END IF;
  IF p.plan_source = 'gift' THEN RETURN 'ALREADY'; END IF;

  v_plan := public.effective_plan(p.plan, p.pro_expires_at);

  IF p.subscription_status IN ('active', 'trialing', 'past_due')
     OR EXISTS (SELECT 1 FROM public.subscriptions s
                 WHERE s.user_id = p_user_id AND s.source = 'stripe'
                   AND s.status IN ('active', 'trialing', 'past_due')) THEN
    RETURN 'PAYING_WEB';
  END IF;
  IF (p.plan_source = 'app' AND v_plan <> 'free')
     OR EXISTS (SELECT 1 FROM public.subscriptions s
                 WHERE s.user_id = p_user_id AND s.source IN ('apple', 'google')
                   AND s.status IN ('active', 'past_due')
                   AND (s.current_period_end IS NULL OR s.current_period_end > now())) THEN
    RETURN 'PAYING_STORE';
  END IF;
  IF v_plan = 'pro' THEN RETURN 'PRO'; END IF;

  INSERT INTO public.premium_gifts (user_id, granted_by, note, previous_plan, previous_plan_source)
  VALUES (p_user_id, p_admin_id, NULLIF(btrim(p_note), ''), v_plan, CASE WHEN v_plan = 'free' THEN NULL ELSE p.plan_source END);

  UPDATE public.profiles
     SET plan = 'premium', plan_source = 'gift', updated_at = now()
   WHERE id = p_user_id;
  RETURN 'OK';
END;
$$;
REVOKE EXECUTE ON FUNCTION public.admin_grant_lifetime_premium(UUID, UUID, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_grant_lifetime_premium(UUID, UUID, TEXT) TO service_role;

-- ── 4. Retirer ────────────────────────────────────────────────────
-- Rend au compte son palier d'avant. Si un abonnement a été pris entre-
-- temps (Apple, Google ou Stripe, noté dans public.subscriptions), c'est
-- lui qui reprend la main. Les objets du compte ne sont pas touchés.
-- Renvoie le palier rendu (free, premium, pro), ou UNKNOWN / NOT_GIFT.
CREATE OR REPLACE FUNCTION public.admin_revoke_lifetime_premium(p_user_id UUID, p_admin_id UUID)
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  p        public.profiles%ROWTYPE;
  g        public.premium_gifts%ROWTYPE;
  v_plan   TEXT;
  v_source TEXT;
BEGIN
  SELECT * INTO p FROM public.profiles WHERE id = p_user_id FOR UPDATE;
  IF NOT FOUND THEN RETURN 'UNKNOWN'; END IF;
  IF p.plan_source IS DISTINCT FROM 'gift' THEN RETURN 'NOT_GIFT'; END IF;

  SELECT * INTO g FROM public.premium_gifts
   WHERE user_id = p_user_id AND revoked_at IS NULL FOR UPDATE;

  -- Abonnement pris pendant le cadeau : le plus haut palier vivant.
  SELECT s.tier, CASE WHEN s.source = 'stripe' THEN 'web' ELSE 'app' END
    INTO v_plan, v_source
    FROM public.subscriptions s
   WHERE s.user_id = p_user_id
     AND s.status IN ('active', 'trialing', 'past_due')
     AND (s.current_period_end IS NULL OR s.current_period_end > now())
   ORDER BY (s.tier = 'pro') DESC, (s.source = 'stripe') DESC
   LIMIT 1;

  IF v_plan IS NULL THEN
    v_plan   := COALESCE(g.previous_plan, 'free');
    v_source := CASE WHEN v_plan = 'free' THEN NULL ELSE g.previous_plan_source END;
  END IF;

  UPDATE public.profiles
     SET plan = v_plan, plan_source = v_source, updated_at = now()
   WHERE id = p_user_id;

  IF g.id IS NOT NULL THEN
    UPDATE public.premium_gifts
       SET revoked_at = now(), revoked_by = p_admin_id, restored_plan = v_plan
     WHERE id = g.id;
  END IF;
  RETURN v_plan;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.admin_revoke_lifetime_premium(UUID, UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_revoke_lifetime_premium(UUID, UUID) TO service_role;

-- ── 5. Liste des accès à vie (back-office) ────────────────────────
CREATE OR REPLACE FUNCTION public.admin_list_lifetime_premium()
RETURNS TABLE(user_id UUID, email TEXT, display_name TEXT, note TEXT, granted_at TIMESTAMPTZ, granted_by_email TEXT, previous_plan TEXT)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public, auth
AS $$
  SELECT g.user_id, u.email::TEXT, p.display_name, g.note, g.granted_at, a.email::TEXT, g.previous_plan
    FROM public.premium_gifts g
    JOIN auth.users u ON u.id = g.user_id
    LEFT JOIN public.profiles p ON p.id = g.user_id
    LEFT JOIN auth.users a ON a.id = g.granted_by
   WHERE g.revoked_at IS NULL
   ORDER BY g.granted_at DESC;
$$;
REVOKE EXECUTE ON FUNCTION public.admin_list_lifetime_premium() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_list_lifetime_premium() TO service_role;

-- ── 6. Webhook Stripe : le Premium offert n'est jamais écrasé ─────
-- Seul changement par rapport à 20261109050731_stripe_end_keeps_store.sql :
-- le bloc « Premium offert » (v_gift). L'abonnement reste noté dans le
-- journal et sur le compte, le palier ne bouge pas.
CREATE OR REPLACE FUNCTION public.apply_stripe_subscription(
  p_user_id              UUID,
  p_customer_id          TEXT,
  p_subscription_id      TEXT,
  p_plan                 TEXT,
  p_status               TEXT,
  p_period_end           TIMESTAMPTZ,
  p_cancel_at_period_end BOOLEAN,
  p_livemode             BOOLEAN,
  p_period               TEXT DEFAULT NULL
)
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  p        public.profiles%ROWTYPE;
  v_live   BOOLEAN := p_status IN ('active', 'trialing', 'past_due');
  v_kept   BOOLEAN;
  v_gift   BOOLEAN;
  v_store_tier TEXT;
BEGIN
  IF p_plan NOT IN ('premium', 'pro') THEN RAISE EXCEPTION 'Palier invalide : %', p_plan; END IF;
  SELECT * INTO p FROM public.profiles WHERE id = p_user_id FOR UPDATE;
  IF NOT FOUND THEN RETURN 'ignoré (compte inconnu)'; END IF;

  -- Journal, toutes sources (y compris un ancien abonnement qui s'arrête).
  INSERT INTO public.subscriptions (user_id, source, external_id, tier, period, status, current_period_end, cancel_at_period_end)
  VALUES (p_user_id, 'stripe', p_subscription_id, p_plan, p_period, p_status, p_period_end, COALESCE(p_cancel_at_period_end, false))
  ON CONFLICT (source, external_id) DO UPDATE SET
    tier = EXCLUDED.tier, period = COALESCE(EXCLUDED.period, subscriptions.period), status = EXCLUDED.status,
    current_period_end = EXCLUDED.current_period_end, cancel_at_period_end = EXCLUDED.cancel_at_period_end,
    user_id = EXCLUDED.user_id, updated_at = now();

  -- Un ancien abonnement qui s'arrête n'écrase pas le courant.
  IF NOT v_live AND p.stripe_subscription_id IS NOT NULL AND p.stripe_subscription_id <> p_subscription_id
     AND p.subscription_status IN ('active', 'trialing', 'past_due') THEN
    RETURN 'ignoré (ancien abonnement)';
  END IF;

  -- Pro sur facture ou par une organisation, encore valide : on garde.
  v_kept := p.pro_invoice_ref IS NOT NULL AND public.effective_plan(p.plan, p.pro_expires_at) = 'pro';
  -- Premium à vie offert : on garde, quoi que dise Stripe.
  v_gift := p.plan_source = 'gift';

  UPDATE public.profiles SET
    stripe_customer_id                = COALESCE(p_customer_id, stripe_customer_id),
    stripe_livemode                   = p_livemode,
    stripe_subscription_id            = p_subscription_id,
    subscription_status               = p_status,
    subscription_period_end           = p_period_end,
    subscription_cancel_at_period_end = COALESCE(p_cancel_at_period_end, false)
  WHERE id = p_user_id;

  IF v_gift THEN RETURN 'abonnement ' || p_status || ' noté, Premium offert gardé'; END IF;

  IF v_live THEN
    IF v_kept THEN RETURN 'abonnement noté, Pro existant gardé'; END IF;
    UPDATE public.profiles SET
      plan = p_plan, plan_source = 'web',
      -- Restes d'un ancien Pro sur facture, échu : effacés.
      pro_since = NULL, pro_expires_at = NULL, pro_invoice_ref = NULL, pro_company = NULL
    WHERE id = p_user_id
      AND (plan IS DISTINCT FROM p_plan OR plan_source IS DISTINCT FROM 'web' OR pro_expires_at IS NOT NULL OR pro_invoice_ref IS NOT NULL);
    RETURN p_plan || ' (' || p_status || ')';
  END IF;

  IF p.plan_source = 'web' AND NOT v_kept THEN
    -- Abonnement des stores encore payé : il prend le relais.
    SELECT s.tier INTO v_store_tier FROM public.subscriptions s
     WHERE s.user_id = p_user_id AND s.source IN ('apple', 'google')
       AND s.status IN ('active', 'past_due')
       AND (s.current_period_end IS NULL OR s.current_period_end > now())
     ORDER BY (s.tier = 'pro') DESC LIMIT 1;
    IF v_store_tier IS NOT NULL THEN
      UPDATE public.profiles SET plan = v_store_tier, plan_source = 'app' WHERE id = p_user_id;
      RETURN v_store_tier || ' (abonnement de l''app gardé)';
    END IF;
    UPDATE public.profiles SET plan = 'free', plan_source = NULL WHERE id = p_user_id;
    RETURN 'gratuit (' || p_status || ')';
  END IF;
  RETURN 'abonnement ' || p_status || ', palier inchangé';
END;
$$;
REVOKE EXECUTE ON FUNCTION public.apply_stripe_subscription(UUID, TEXT, TEXT, TEXT, TEXT, TIMESTAMPTZ, BOOLEAN, BOOLEAN, TEXT)
  FROM PUBLIC, anon, authenticated;
