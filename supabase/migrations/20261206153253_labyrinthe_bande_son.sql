-- Bande son originale du labyrinthe Torix 360° (© Clément Ougier).
--
-- Un bucket PRIVÉ : les pistes ne sont pas dans le dépôt (public sur
-- GitHub) et aucune adresse publique ne les sert. Seul le serveur du site
-- (clé de service) les liste et signe une adresse de quelques minutes, pour
-- le navigateur qui a ouvert le labyrinthe avec la bonne clé
-- (web/pages/api/labyrinthe/son/[piste].ts).
--
-- Pistes attendues, dans le dossier bande-son/ :
--   monde-1.m4a … monde-6.m4a (une par monde), fin.m4a (la sortie).
--   .mp3 accepté aussi. Une piste absente : ce monde reste silencieux.
--   Depuis le 07/12/2026 : la-cle.mp3 (ou .m4a), « La Clé », tourne en fond
--   dans tous les mondes à la place des pistes monde-N.
--
-- Aucune politique RLS : ni les visiteurs ni les comptes n'y lisent.
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'labyrinthe',
  'labyrinthe',
  false,
  52428800,
  ARRAY['audio/mpeg', 'audio/mp4', 'audio/x-m4a', 'audio/aac']
)
ON CONFLICT (id) DO NOTHING;
