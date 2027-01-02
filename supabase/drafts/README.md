# Brouillons de migrations (Tiroir en prod)

Migrations écrites et testées, **pas encore appliquées** à la prod. Une fois
appliquées, elles passent dans `supabase/migrations/` sous le nom
`<version>_<nom>.sql`, avec la version que la base a enregistrée (voir
`supabase/migrations/README.md`).

| Brouillon | Pour quoi | Tests |
| --- | --- | --- |
| ~~`ai_credits.sql`~~ | ✅ **En prod depuis le 30/09/2026** : `supabase/migrations/20260930080000_ai_credits.sql` | `tests/run.sh` (20 tests) |
| ~~`ai_credits_spend.sql`~~ | ✅ **En prod depuis le 08/11/2026** : `supabase/migrations/20261108143238_ai_credits_spend.sql`, fonctions IA et revenuecat-webhook redéployées dans la foulée. | `tests/run.sh` (31 tests) |
| `profiles_locale.sql` | Langue des comptes : `profiles.locale`, recopiée de `user_metadata.locale` (posée par le site et l'app dès l'inscription), suivie à chaque changement, rattrapée pour les comptes existants. Prépare les e-mails dans la langue du compte | `tests/run_locale.sh` (11 tests, base à part) |
| ~~`stripe_credits.sql`~~ | ✅ **En prod depuis le 08/11/2026** : `supabase/migrations/20261108143328_stripe_credits.sql`. | `tests/run.sh` |
| `business_billing.sql` | Formule Business : organisations, membres, factures, droits Pro des membres sans toucher aux Premium. | `tests/run.sh` |
| ~~`stripe_subscriptions.sql`~~ | ✅ **En prod depuis le 08/11/2026** : `supabase/migrations/20261108130727_stripe_subscriptions.sql` (avec `20261108130004_stripe_events.sql`, la table d'événements extraite de `stripe_credits.sql`). | Abonnements Premium / Pro achetés sur le site : client et abonnement Stripe sur `profiles`, statut, fin de période, `plan_source` (web / app) ; journal `subscriptions` toutes sources (stripe, apple, google) ; palier posé par le webhook seul, sans toucher aux paliers de l'app ni aux Pro sur facture. Après `business_billing.sql`. | `tests/run.sh` |
| ~~`stripe_end_keeps_store.sql`~~ | ✅ **En prod depuis le 09/11/2026** : `supabase/migrations/20261109050731_stripe_end_keeps_store.sql`, après sauvegarde (fonction et colonnes de facturation). Retour arrière : `rollback/stripe_end_keeps_store.rollback.sql` (définition de prod relevée juste avant). Audit du 09/11/2026 : quand un abonnement du site s'arrête, un abonnement Apple ou Google encore payé (journal `subscriptions`) prend le relais au lieu de faire retomber le compte en gratuit. `CREATE OR REPLACE` de `apply_stripe_subscription`, additif, rejouable. | `tests/run.sh` (7 tests) |
| ~~`refund_ai_credits_lock.sql`~~ | ✅ **En prod depuis le 09/11/2026** : `supabase/migrations/20261109055040_refund_ai_credits_lock.sql`, droits relevés juste avant (identiques à la sauvegarde). Après : `{postgres,service_role}=X`, authenticated et anon sans droit, définition inchangée. Ferme un trou ouvert en prod : un compte connecté pouvait se rendre lui-même des crédits dépensés (`refund_ai_credits`). Un `REVOKE` aux comptes, à anon et à PUBLIC ; service_role garde le droit. Aucun appelant (vérifié le 09/11/2026), aucune donnée modifiée. Retour arrière : `rollback/refund_ai_credits_lock.rollback.sql` (droits de prod relevés le 09/11/2026). | `tests/run.sh` (10 tests) |
| ~~`share_links_private.sql`~~ | ✅ **En prod depuis le 11/11/2026** : `supabase/migrations/20261111160815_share_links_private.sql`, appliqué par l'éditeur SQL puis inscrit à la main dans `schema_migrations`, état relevé juste avant (identique au retour arrière). Après : une seule règle (`owner can manage`, authenticated, avec `WITH CHECK`), droits `authenticated=arwdm`, anon sans droit, lecture anonyme par l'API refusée (401, `42501`), liens intacts. Audit du 11/11/2026 : la table des partages était lisible par tous avec la clé anonyme (règle « public can read by token » à `USING (true)`) — jetons, empreintes de mot de passe et coordonnées de contact de tous les liens. Le site, les Edge Functions et les fonctions SQL lisent par la clé service ou en `SECURITY DEFINER` : rien à redéployer. Aucune donnée modifiée, rejouable. Retour arrière : `rollback/share_links_private.rollback.sql`. | `tests/run.sh` (15 tests) |
| `espace_etudiant.sql` | Espace étudiant (TP d'une promotion, `strategie/espace-etudiant.md`) : promotions à code, comptes marqués `profiles.student_cohort_id`, dépense IA sur le compteur de la promotion (jamais crédits ni quota du plan), bac à sable (ni partage, ni vente, ni enchère, ni messagerie, ni e-mail de relance), questionnaire, purge à la date de fin. Interrupteur `app_settings.student_space_enabled`, faux par défaut. `CREATE OR REPLACE` de `spend_ai` et `refund_ai_spend` (versions du 08/11/2026 reprises mot pour mot, une branche ajoutée). Additif, rejouable. Puis redéployer les fonctions IA (message de refus). | `tests/run.sh` (60 tests) |
| `espace_etudiant_responsables.sql` | **Après `espace_etudiant.sql`.** Responsables de promotion (enseignants, `student_cohort_managers`, par adresse confirmée) et groupes (`student_groups`, un code par TD, quota et plafond partagés par la promotion). Un code de groupe désactivé coupe l'entrée et l'IA de ce groupe. Tableau de bord filtré par promotion, sans nom ni adresse d'étudiant. `CREATE OR REPLACE` de six fonctions de `espace_etudiant.sql` (contrats inchangés) ; `get_student_dashboard` prend en option la liste des promotions. Additif, rejouable. | `tests/run.sh` (29 tests) |
| `espace_etudiant_quotas_reduits.sql` | **Après `espace_etudiant.sql`.** Quotas par défaut d'une nouvelle promotion réduits de 3/4 (8 analyses et 3 estimations par étudiant, au lieu de 30 et 12) et plafond par défaut à 60 € (au lieu de 200 €). Trois `ALTER COLUMN … SET DEFAULT`, aucune donnée modifiée : les promotions existantes gardent leurs quotas. | `tests/run.sh` |
| ~~`market.sql`~~ | ✅ **En prod depuis le 05/12/2026** : `supabase/migrations/20261205212657_market.sql`, appliqué par l'éditeur SQL puis inscrit à la main dans `schema_migrations` ; 13 tables vérifiées par l'API ; anon et authenticated sans aucun droit sur les tables `market_*`, version `20261205212657` relevée dans `schema_migrations`. Tiroir Market (V1, ventes privées entre membres, paiement bloqué par Stripe Connect, `strategie/tiroir-market.md`) : tables `market_*` (accès, vendeurs, clients, annonces, invitations, enchères, commandes, expéditions, litiges, journal, factures, événements Stripe, e-mails), enchère sous verrou avec anti-sniping, clôture avec ou sans prix de réserve, second enchérisseur si le gagnant ne paie pas, garde des transitions de commande. Seau privé `market`. Droits : `service_role` seul. Additif, rejouable. Retour arrière : `rollback/market.rollback.sql`. Puis, à la main : `market_cron.sql` (secret dans le Vault). | `tests/run.sh` (`market.test.sql`, `market_concurrency.sh`) |
| ~~`verrou_vente.sql`~~ | ✅ **En prod depuis le 02/01/2027** : `supabase/migrations/20270102094526_verrou_vente.sql`. Un objet ne se promet qu'une fois (audit du 02/01/2027) : déclencheurs sur `objects`, `market_orders`, `sale_offers`, `auctions` et `auction_bids`. Un objet réservé, aux enchères ou en cours de paiement ne part pas sur une autre plateforme ; un objet vendu, donné ou perdu (app mobile comprise) fait tomber ses commandes non payées. Côté site : `web/lib/saleLock.ts`. Aucune donnée modifiée, rejouable. Retour arrière : `rollback/verrou_vente.rollback.sql`. | `tests/run_verrou.sh` (32 tests, deux gestes simultanés, base à part) |
| `liens_annonces.sql` | Liens des annonces déposées à la main (Vestiaire Collective, Vinted, Selency, Reverb, Leboncoin) : élargit la liste des canaux de `channel_listings`. Aucune donnée modifiée, droits inchangés, rejouable. Sans lui, « Garder le lien » échoue sur la fiche d'un objet. | à la main |
| `messages_favoris.sql` | Contacts favoris de la messagerie : table `message_favorites` (compte, contact). Droits : `service_role` seul. Additif, rejouable. Sans elle, les contacts s'affichent sans l'étoile. | à la main |
| `coffre_fondateur.sql` | Coffre des pièces justificatives du fondateur (page `/admin/financement`, section Documents) : seau privé `coffre-fondateur` (blocs chiffrés seulement), tables `coffre_fondateur` (sel et témoin de la phrase secrète) et `coffre_documents` (case, taille, date). Chiffrement dans le navigateur (`web/lib/coffre.ts`) : la base ne voit aucun document lisible. Droits : `service_role` seul. Additif, rejouable. | à la main, après application : créer le coffre, déposer, télécharger |

## Tester

Sur une base Postgres **vide et jetable** (jamais la prod ni la preprod) :

```bash
./tests/run.sh "postgresql://postgres@localhost:5432/tiroir_drafts_test"
```

## Appliquer en prod, dans l'ordre

1. ✅ `ai_credits.sql` — fait (30/09/2026) ;
2. `ai_credits_spend.sql` ;
3. **aussitôt**, redéployer les fonctions `detect-scene`,
   `describe-object`, `chat-turn`, `enhance-object-photo`,
   `scene-thumbnail`, `estimate-value` et `revenuecat-webhook` :

   ```bash
   supabase functions deploy detect-scene describe-object chat-turn \
     enhance-object-photo scene-thumbnail estimate-value revenuecat-webhook
   ```

Puis, le jour où le paiement par Stripe ouvre (`strategie/paiements-stripe.md`) :
`stripe_credits.sql`, puis `business_billing.sql`, puis `stripe_subscriptions.sql`.
Additifs. Après `stripe_subscriptions.sql` seulement : redéployer
`revenuecat-webhook` (il lit et écrit `profiles.plan_source`).

Pourquoi « aussitôt » : l'étape 2 retire aux comptes le droit de se
rembourser eux-mêmes. Les anciennes fonctions, qui remboursaient au nom du
compte, ne rendraient plus un quota en cas d'échec de l'IA. Les nouvelles
fonctions marchent avant comme après le SQL (repli sur les anciens quotas,
`_shared/aiSpend.ts`).

## Appliquer `profiles_locale.sql` en prod

Indépendant des crédits : peut passer avant ou après.

1. Supabase → SQL Editor : coller le fichier, exécuter. Additif, rejouable.
2. Vérifier : `select locale, count(*) from profiles group by 1;`
3. Relire la version enregistrée, puis déplacer le fichier dans
   `supabase/migrations/<version>_profiles_locale.sql`.

Rien d'autre à redéployer : le site et l'app posent déjà la langue dans
`user_metadata.locale` ; ce SQL la recopie dans `profiles`.

## Appliquer `ai_credits.sql` en prod

1. Supabase → SQL Editor : coller le fichier, exécuter. Il est additif et
   peut être rejoué sans effet.
2. Relire la version enregistrée, puis déplacer le fichier dans
   `supabase/migrations/<version>_ai_credits.sql`.
