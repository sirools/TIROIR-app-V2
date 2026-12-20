-- Coffre du fondateur : pièces justificatives du dossier de financement
-- (avis d'imposition, bulletins, relevés…), page /admin/financement.
--
-- Chiffrées dans le navigateur avant l'envoi (AES-GCM 256, clé tirée d'une
-- phrase secrète par PBKDF2, voir web/lib/coffre.ts) : la base et le seau ne
-- reçoivent que des fichiers illisibles. Ni la phrase ni la clé ne quittent
-- le navigateur. Le nom d'origine du fichier est chiffré avec lui.
--
-- Droits : service_role seul (route /api/admin/coffre, gardée par
-- requireTorixOwnerApi). Aucune politique RLS : ni les visiteurs ni les
-- comptes connectés n'y lisent. Additif, rejouable.

-- Seau privé. 50 Mo par fichier, uniquement des blocs chiffrés.
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('coffre-fondateur', 'coffre-fondateur', false, 52428800, ARRAY['application/octet-stream'])
ON CONFLICT (id) DO NOTHING;

-- Une ligne : le sel de la phrase secrète et un témoin chiffré, pour
-- vérifier la phrase sans jamais la stocker.
CREATE TABLE IF NOT EXISTS public.coffre_fondateur (
  id         smallint PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  salt       text NOT NULL,
  check_iv   text NOT NULL,
  check_ct   text NOT NULL,
  iterations integer NOT NULL DEFAULT 600000,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Une ligne par pièce déposée. `slot` : la case du dossier (ex. avis-2026),
-- jamais le nom du fichier, qui est chiffré dans le bloc.
CREATE TABLE IF NOT EXISTS public.coffre_documents (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slot       text NOT NULL CHECK (slot ~ '^[a-z0-9-]{1,40}$'),
  path       text NOT NULL UNIQUE,
  size       integer NOT NULL CHECK (size > 0),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS coffre_documents_slot ON public.coffre_documents (slot, created_at DESC);

ALTER TABLE public.coffre_fondateur ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.coffre_documents ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.coffre_fondateur, public.coffre_documents FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.coffre_fondateur, public.coffre_documents TO service_role;
