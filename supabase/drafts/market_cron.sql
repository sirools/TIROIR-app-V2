-- ================================================================
-- market_cron.sql — tâche planifiée du Market : appelle
-- https://tiroir.app/api/cron/market toutes les 5 minutes (pg_cron +
-- pg_net, déjà installés : 20260807140000_lifecycle_email_cron.sql).
--
-- À jouer À LA MAIN, après market.sql, une fois CRON_SECRET posé dans
-- Vercel. Le secret n'est écrit ni ici ni dans le dépôt : il est rangé
-- dans le Vault par la première commande (remplacer <CRON_SECRET> dans
-- l'éditeur SQL, sans l'enregistrer nulle part).
--
--   SELECT vault.create_secret('<CRON_SECRET>', 'market_cron', 'Bearer de /api/cron/market');
--
-- Retour arrière : SELECT cron.unschedule('tiroir-market');
-- ================================================================
SELECT cron.schedule(
  'tiroir-market',
  '*/5 * * * *',
  $$
  SELECT net.http_get(
    url := 'https://tiroir.app/api/cron/market',
    headers := jsonb_build_object(
      'Authorization', 'Bearer ' || (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'market_cron')
    ),
    timeout_milliseconds := 55000
  );
  $$
);
