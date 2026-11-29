-- ================================================================
-- Rotation d'une photo, choisie depuis la vue détail (V4.4).
--
-- Quart de tour horaire à appliquer à l'affichage, par-dessus
-- l'orientation déjà redressée à l'envoi (EXIF appliqué au ré-encodage
-- JPEG). Le fichier n'est jamais réécrit : storage_path et zoom_path
-- restent l'original, et revenir à 0 rend la photo telle qu'elle était.
--
-- L'analyse IA lit le fichier, pas cette colonne : une rotation ne
-- relance rien et ne consomme aucun crédit.
--
-- La politique « object_images: update own » couvre déjà la mise à jour
-- par le propriétaire ; rien à ajouter côté RLS.
-- ================================================================

ALTER TABLE public.object_images
  ADD COLUMN IF NOT EXISTS rotation SMALLINT NOT NULL DEFAULT 0;

ALTER TABLE public.object_images
  DROP CONSTRAINT IF EXISTS object_images_rotation_check;
ALTER TABLE public.object_images
  ADD CONSTRAINT object_images_rotation_check CHECK (rotation IN (0, 90, 180, 270));

COMMENT ON COLUMN public.object_images.rotation IS
  'Quart de tour horaire appliqué à l affichage (0, 90, 180, 270). Le fichier reste l original.';
