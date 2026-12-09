-- ================================================================
-- 20261209210000_insurers_api.sql
-- API assureurs, version 1 (docs/PLAN-API-ASSUREURS.md).
--
-- Un assureur partenaire lit, avec l'accord actif de l'assuré, les
-- objets des collections que celui-ci a choisi de partager, et crée des
-- rapports de sinistre. Migration ADDITIVE : huit tables nouvelles, trois
-- fonctions, une colonne profiles.is_demo (default false).
-- Rien de l'existant n'est modifié.
--
-- Droits : RLS partout, rien pour anon. L'assuré (authenticated) LIT ses
-- propres lignes ; la liste des assureurs lui est servie par le site (pas
-- de vue : une vue SECURITY DEFINER contournerait la RLS) ; toutes les écritures passent par les routes du site
-- (session vérifiée, puis clé service) : web/pages/api/mon-compte/assureurs
-- et web/pages/api/insurers/v1.
-- ================================================================

-- ── Comptes de démonstration ──────────────────────────────────────
-- Une clé de test (assureur is_test) ne voit que les comptes marqués démo.
-- Le propriétaire ne peut pas changer ce drapeau (privilège UPDATE borné à
-- display_name, avatar_path, updated_at : 20260926140000).
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS is_demo BOOLEAN NOT NULL DEFAULT false;

-- ── Assureurs ─────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.insurers (
  id            UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  name          TEXT        NOT NULL CHECK (length(trim(name)) BETWEEN 1 AND 120),
  slug          TEXT        NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9][a-z0-9-]{1,62}$'),
  contact_email TEXT        NULL,
  status        TEXT        NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'suspended')),
  is_test       BOOLEAN     NOT NULL DEFAULT false,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_by    UUID        NULL REFERENCES auth.users(id) ON DELETE SET NULL
);

-- ── Clés API ──────────────────────────────────────────────────────
-- Format : tir_live_<prefix>_<secret> (tir_test_ pour un assureur de
-- test). Seul le SHA-256 de la clé entière est gardé.
CREATE TABLE IF NOT EXISTS public.insurer_api_keys (
  id                    UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  insurer_id            UUID        NOT NULL REFERENCES public.insurers(id) ON DELETE CASCADE,
  prefix                TEXT        NOT NULL UNIQUE CHECK (prefix ~ '^[a-z0-9]{8}$'),
  key_hash              TEXT        NOT NULL CHECK (key_hash ~ '^[0-9a-f]{64}$'),
  label                 TEXT        NULL,
  rate_limit_per_minute INTEGER     NOT NULL DEFAULT 60 CHECK (rate_limit_per_minute BETWEEN 1 AND 10000),
  created_at            TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_by            UUID        NULL REFERENCES auth.users(id) ON DELETE SET NULL,
  last_used_at          TIMESTAMPTZ NULL,
  revoked_at            TIMESTAMPTZ NULL,
  revoked_by            UUID        NULL REFERENCES auth.users(id) ON DELETE SET NULL
);
CREATE INDEX IF NOT EXISTS insurer_api_keys_insurer_idx ON public.insurer_api_keys (insurer_id);

-- ── Consentements ─────────────────────────────────────────────────
-- id = identifiant de l'assuré vu par l'assureur (policyholder_id) :
-- jamais l'identifiant du compte, un par couple assureur–assuré.
CREATE TABLE IF NOT EXISTS public.insurer_consents (
  id                    UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id               UUID        NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  insurer_id            UUID        NOT NULL REFERENCES public.insurers(id) ON DELETE CASCADE,
  policy_ref            TEXT        NULL CHECK (policy_ref IS NULL OR length(policy_ref) <= 80),
  display_name          TEXT        NOT NULL CHECK (length(trim(display_name)) BETWEEN 1 AND 120),
  share_purchase_prices BOOLEAN     NOT NULL DEFAULT false,
  include_unfiled       BOOLEAN     NOT NULL DEFAULT false,
  status                TEXT        NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'revoked')),
  granted_at            TIMESTAMPTZ NOT NULL DEFAULT now(),
  revoked_at            TIMESTAMPTZ NULL,
  consent_text_version  TEXT        NOT NULL,
  CHECK ((status = 'revoked') = (revoked_at IS NOT NULL))
);
-- Un seul consentement actif par couple (assuré, assureur).
CREATE UNIQUE INDEX IF NOT EXISTS insurer_consents_one_active
  ON public.insurer_consents (user_id, insurer_id) WHERE status = 'active';
CREATE INDEX IF NOT EXISTS insurer_consents_insurer_active_idx
  ON public.insurer_consents (insurer_id, granted_at, id) WHERE status = 'active';

-- ── Collections partagées ─────────────────────────────────────────
-- La clé étrangère composite garantit que la collection appartient au
-- même compte que le consentement.
CREATE TABLE IF NOT EXISTS public.insurer_consent_collections (
  consent_id    UUID        NOT NULL REFERENCES public.insurer_consents(id) ON DELETE CASCADE,
  collection_id UUID        NOT NULL,
  user_id       UUID        NOT NULL,
  added_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (consent_id, collection_id),
  FOREIGN KEY (collection_id, user_id) REFERENCES public.collections (id, user_id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS insurer_consent_collections_collection_idx
  ON public.insurer_consent_collections (collection_id);

-- ── Rapports de sinistre ──────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.insurer_claims (
  id                UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  consent_id        UUID        NOT NULL REFERENCES public.insurer_consents(id) ON DELETE CASCADE,
  insurer_id        UUID        NOT NULL REFERENCES public.insurers(id) ON DELETE CASCADE,
  user_id           UUID        NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  loss_date         DATE        NOT NULL,
  loss_type         TEXT        NOT NULL CHECK (loss_type IN ('fire', 'water', 'theft', 'other')),
  loss_note         TEXT        NULL CHECK (loss_note IS NULL OR length(loss_note) <= 2000),
  insurer_ref       TEXT        NULL CHECK (insurer_ref IS NULL OR length(insurer_ref) <= 80),
  idempotency_key   TEXT        NULL CHECK (idempotency_key IS NULL OR length(idempotency_key) <= 120),
  created_by_key_id UUID        NULL REFERENCES public.insurer_api_keys(id) ON DELETE SET NULL,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS insurer_claims_user_idx ON public.insurer_claims (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS insurer_claims_consent_idx ON public.insurer_claims (consent_id);
CREATE UNIQUE INDEX IF NOT EXISTS insurer_claims_idempotency
  ON public.insurer_claims (insurer_id, idempotency_key) WHERE idempotency_key IS NOT NULL;

-- Lignes figées au moment du rapport (snapshot) : modifier l'objet ensuite
-- ne change pas le rapport.
CREATE TABLE IF NOT EXISTS public.insurer_claim_items (
  claim_id  UUID    NOT NULL REFERENCES public.insurer_claims(id) ON DELETE CASCADE,
  position  INTEGER NOT NULL CHECK (position >= 0),
  object_id UUID    NULL REFERENCES public.objects(id) ON DELETE SET NULL,
  user_id   UUID    NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  snapshot  JSONB   NOT NULL,
  PRIMARY KEY (claim_id, position)
);

-- ── Journal des accès, visible par l'assuré ───────────────────────
CREATE TABLE IF NOT EXISTS public.insurer_access_log (
  id           UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  insurer_id   UUID        NOT NULL REFERENCES public.insurers(id) ON DELETE CASCADE,
  key_id       UUID        NULL REFERENCES public.insurer_api_keys(id) ON DELETE SET NULL,
  consent_id   UUID        NULL REFERENCES public.insurer_consents(id) ON DELETE SET NULL,
  user_id      UUID        NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  action       TEXT        NOT NULL CHECK (action IN (
                 'list_policyholders', 'read_inventory', 'create_claim', 'read_claim', 'read_claim_pdf')),
  resource_id  UUID        NULL,
  object_count INTEGER     NULL,
  status_code  INTEGER     NOT NULL,
  ip_hash      TEXT        NULL
);
CREATE INDEX IF NOT EXISTS insurer_access_log_user_idx ON public.insurer_access_log (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS insurer_access_log_insurer_idx ON public.insurer_access_log (insurer_id, created_at DESC);
CREATE INDEX IF NOT EXISTS insurer_access_log_created_idx ON public.insurer_access_log (created_at);

-- ── Limite de requêtes : fenêtre fixe d'une minute par clé ────────
CREATE TABLE IF NOT EXISTS public.insurer_rate_windows (
  key_id       UUID        NOT NULL REFERENCES public.insurer_api_keys(id) ON DELETE CASCADE,
  window_start TIMESTAMPTZ NOT NULL,
  count        INTEGER     NOT NULL DEFAULT 0,
  PRIMARY KEY (key_id, window_start)
);

-- Compte une requête dans la minute en cours ; vrai si la limite tient.
CREATE OR REPLACE FUNCTION public.insurer_rate_hit(p_key_id UUID, p_max INTEGER)
RETURNS BOOLEAN
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  INSERT INTO public.insurer_rate_windows AS w (key_id, window_start, count)
  VALUES (p_key_id, date_trunc('minute', now()), 1)
  ON CONFLICT (key_id, window_start) DO UPDATE SET count = w.count + 1
  RETURNING count <= p_max;
$$;
REVOKE ALL ON FUNCTION public.insurer_rate_hit(UUID, INTEGER) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.insurer_rate_hit(UUID, INTEGER) TO service_role;

-- ── Périmètre d'un partage, en SQL ────────────────────────────────
-- Les objets qu'un assureur peut voir : ceux du compte, dans les
-- collections partagées (et sans collection si l'assuré l'a coché), hors
-- objets vendus ou donnés. Le périmètre est appliqué ici, jamais
-- seulement dans le code d'affichage. Pagination par curseur
-- (created_at, id). p_only_ids : restreint à ces objets (rapport).
-- Appelées par la clé service seulement.
CREATE OR REPLACE FUNCTION public.insurer_shared_objects(
  p_user UUID,
  p_collections UUID[],
  p_unfiled BOOLEAN,
  p_after_created TIMESTAMPTZ DEFAULT NULL,
  p_after_id UUID DEFAULT NULL,
  p_limit INTEGER DEFAULT 100,
  p_only_ids UUID[] DEFAULT NULL,
  p_collection UUID DEFAULT NULL
)
RETURNS TABLE (
  id UUID, collection_id UUID, title TEXT, status TEXT, quantity INTEGER, attributes JSONB,
  market_value NUMERIC, user_value NUMERIC, value_currency TEXT, value_estimated_at TIMESTAMPTZ,
  purchase_price NUMERIC, purchase_currency TEXT, purchase_date DATE, created_at TIMESTAMPTZ
)
LANGUAGE sql
STABLE
SET search_path = public
AS $$
  SELECT o.id, o.collection_id, o.title, o.status, o.quantity, o.attributes,
         o.market_value, o.user_value, o.value_currency, o.value_estimated_at,
         o.purchase_price, o.purchase_currency, o.purchase_date, o.created_at
    FROM public.objects o
   WHERE o.user_id = p_user
     AND o.status NOT IN ('sold', 'given')
     AND (o.collection_id = ANY (p_collections) OR (p_unfiled AND o.collection_id IS NULL))
     AND (p_only_ids IS NULL OR o.id = ANY (p_only_ids))
     AND (p_collection IS NULL OR o.collection_id = p_collection)
     AND (p_after_created IS NULL
          OR o.created_at > p_after_created
          OR (o.created_at = p_after_created AND o.id > p_after_id))
   ORDER BY o.created_at, o.id
   LIMIT LEAST(GREATEST(p_limit, 1), 1000);
$$;
REVOKE ALL ON FUNCTION public.insurer_shared_objects(UUID, UUID[], BOOLEAN, TIMESTAMPTZ, UUID, INTEGER, UUID[], UUID)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.insurer_shared_objects(UUID, UUID[], BOOLEAN, TIMESTAMPTZ, UUID, INTEGER, UUID[], UUID)
  TO service_role;

CREATE OR REPLACE FUNCTION public.insurer_shared_object_count(p_user UUID, p_collections UUID[], p_unfiled BOOLEAN)
RETURNS INTEGER
LANGUAGE sql
STABLE
SET search_path = public
AS $$
  SELECT count(*)::INTEGER FROM public.objects o
   WHERE o.user_id = p_user
     AND o.status NOT IN ('sold', 'given')
     AND (o.collection_id = ANY (p_collections) OR (p_unfiled AND o.collection_id IS NULL));
$$;
REVOKE ALL ON FUNCTION public.insurer_shared_object_count(UUID, UUID[], BOOLEAN) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.insurer_shared_object_count(UUID, UUID[], BOOLEAN) TO service_role;

-- ── RLS ───────────────────────────────────────────────────────────
ALTER TABLE public.insurers                    ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.insurer_api_keys            ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.insurer_consents            ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.insurer_consent_collections ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.insurer_claims              ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.insurer_claim_items         ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.insurer_access_log          ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.insurer_rate_windows        ENABLE ROW LEVEL SECURITY;

-- Aucune écriture hors clé service, aucun accès pour anon.
REVOKE ALL ON public.insurers, public.insurer_api_keys, public.insurer_rate_windows,
  public.insurer_consents, public.insurer_consent_collections, public.insurer_claims,
  public.insurer_claim_items, public.insurer_access_log
  FROM anon, authenticated;

-- L'assuré lit ses lignes (et rien d'autre).
GRANT SELECT ON public.insurer_consents, public.insurer_consent_collections, public.insurer_claims,
  public.insurer_claim_items, public.insurer_access_log TO authenticated;

CREATE POLICY "insurer_consents: read own" ON public.insurer_consents
  FOR SELECT TO authenticated USING (user_id = (SELECT auth.uid()));
CREATE POLICY "insurer_consent_collections: read own" ON public.insurer_consent_collections
  FOR SELECT TO authenticated USING (user_id = (SELECT auth.uid()));
CREATE POLICY "insurer_claims: read own" ON public.insurer_claims
  FOR SELECT TO authenticated USING (user_id = (SELECT auth.uid()));
CREATE POLICY "insurer_claim_items: read own" ON public.insurer_claim_items
  FOR SELECT TO authenticated USING (user_id = (SELECT auth.uid()));
CREATE POLICY "insurer_access_log: read own" ON public.insurer_access_log
  FOR SELECT TO authenticated USING (user_id = (SELECT auth.uid()));
