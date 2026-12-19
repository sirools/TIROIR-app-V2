# E-mails en pré-prod — état au 19/12/2026

But : **aucun vrai e-mail ne part de la pré-prod**, sauf vers une adresse
explicitement autorisée. Relevé fait en lecture seule (code du dépôt, secrets
et fonctions du projet `tiroir-preprod` par la CLI, comptage des tables par
l'API, sans afficher une seule adresse). Rien n'a été modifié en pré-prod ni
en prod.

## 1. Toutes les sorties d'e-mails

Deux familles seulement écrivent à Resend, plus l'Auth de Supabase, qui a son
propre canal.

| Sortie | Où | Déclenchée par | Destinataire | En pré-prod aujourd'hui |
| --- | --- | --- | --- | --- |
| **`sendEmail`** — point unique du site | `web/lib/ululeServer.ts` | voir les 6 lignes suivantes | — | Part si `RESEND_API_KEY` est posée dans l'environnement du site. Le `.env.preprod` du Mac est un gabarit vide (sans clé) ; celui du NAS n'a pas pu être relu (NAS injoignable le 19/12). **À vérifier.** |
| ↳ Campagne Ulule (prélancement, relances, merci, labyrinthe) | `pages/api/admin/ulule.ts` | un admin, à la main (`/admin/ulule`) | contributeurs et ambassadeurs importés | Tables `contributions` et `ulule_emails` vides, 2 ambassadeurs sans adresse : rien à envoyer. |
| ↳ Messagerie (vérification d'un invité, notifications) | `lib/messagingServer.ts` | un message sur `/messages` | **l'adresse saisie par un invité** (n'importe laquelle) ou un membre | `thread_participants` vide. Risque réel dès qu'on joue avec : un invité peut taper l'adresse de quelqu'un d'autre. |
| ↳ Market (file `market_notifications`) | `lib/market/emails.ts`, vidée par `/api/cron/market` et `/api/cron/encheres` | cron ou appel à la main | vendeur / acheteur (adresse du compte) | **30 notifications en attente**, jamais envoyées : elles partiront toutes d'un coup au premier passage d'un cron avec une clé Resend. Destinataires : les 4 comptes de la pré-prod (voir § 2). |
| ↳ Alertes du Market | `lib/market/alerts.ts` | litiges, contestations, remboursements | le fondateur (`TORIX_OWNER_EMAIL`) | sans risque pour des tiers. |
| ↳ Clôture d'enchères | `lib/auctionClose.ts`, `/api/cron/encheres` | pg_cron toutes les 5 min | vendeur, gagnant | voir § 3 (le cron vise la prod). |
| ↳ « Écrire au fondateur » | `pages/api/contact/founder.ts` | formulaire public | le fondateur | sans risque pour des tiers. |
| **`create-share-link`** (Edge Function) | `supabase/functions/create-share-link` | partage d'une collection à un destinataire | **adresse saisie par l'utilisateur** | **Ne peut pas partir** : pas de `RESEND_API_KEY` dans les secrets de la pré-prod (relevé le 19/12). Les comptes étudiants ne peuvent pas partager. |
| **`send-lifecycle-emails`** (Edge Function) | `supabase/functions/send-lifecycle-emails` | pg_cron, toutes les heures à :17 | comptes inscrits depuis 3 jours | **Ne peut pas partir** : pas de clé Resend (la fonction répond 500). En plus, le cron de la migration `20260807140000` appelle l'adresse **de la prod** (voir § 3). |
| **Auth Supabase** (confirmation d'inscription, lien magique de `/etudiants`, mot de passe oublié) | Supabase Auth, gabarits posés par `scripts/auth-emails-apply.mjs` | inscription, connexion par lien, oubli | l'adresse saisie | Passe par le SMTP réglé dans le projet, **pas par notre code** : `EMAIL_SANDBOX` ne la couvre pas. Sans SMTP personnalisé, Supabase n'écrit qu'aux membres de l'équipe du projet et quelques fois par heure — donc **les étudiants ne recevraient pas leur lien**. À relever dans le dashboard : Authentication → SMTP Settings. |
| `resend-webhook` | Edge Function | Resend | — | reçoit seulement, n'envoie rien. |

Les scripts `web/scripts/preprod-*.ts` retirent `RESEND_API_KEY` avant de
tourner : ils n'envoient rien.

## 2. Vraies adresses dans la base de pré-prod ?

Non, pas de clients. Comptage du 19/12/2026, sans afficher d'adresse :

- `auth.users` : **4 comptes** — le fondateur, 2 adresses de test, 1 adresse
  en `.invalid`. Aucune autre.
- `stripe_credit_purchases` : 3 lignes, adresses de test.
- `contributions`, `ulule_emails`, `share_links`, `thread_participants`,
  `email_sends` : vides. `ambassadors` : 2 lignes sans adresse.

Donc aujourd'hui, le pire cas d'un envoi est un e-mail au fondateur ou à une
adresse de test. Le risque vient de ce qu'on **ajoute** : un étudiant qui tape
sa vraie adresse, un invité de messagerie, un partage vers un tiers.

## 3. Deux tâches pg_cron de la pré-prod visent la prod

> **19/12/2026 :** `encheres-cloture` corrigée (`encheres_cron_url` sur
> `https://tiroir-preprod.vercel.app/api/cron/encheres`, secret renouvelé,
> réponse 200 vérifiée). `lifecycle-presentation` **désactivée** le même
> jour (`cron.alter_job(..., active := false)`, la tâche reste, à réactiver
> de la même façon) ; la prod refusait bien ses appels (401 à chaque passage
> relevé, 05:17 à 07:17 UTC).

Rejouées telles quelles par `db push`, deux migrations planifient en
pré-prod un appel à une adresse **de la prod** :

- `20260807140000_lifecycle_email_cron.sql` : adresse écrite en dur,
  `https://jsduaelevpwflvwhhhvx.supabase.co/functions/v1/send-lifecycle-emails`.
- `20261216130000_encheres_cloture.sql` : adresse rangée dans le Vault
  (`encheres_cron_url`), par défaut `https://www.tiroir.app/api/cron/encheres`.

Le secret présenté est celui de la pré-prod, que la prod refuse (401 / 404) :
aucun e-mail ne part, mais la pré-prod frappe la prod toutes les heures et
toutes les 5 minutes. À corriger en pré-prod (avec ton accord), dans l'éditeur
SQL du projet `tiroir-preprod` :

```sql
-- Lire d'abord
SELECT jobname, schedule, active FROM cron.job;
-- Couper la relance (inutile en pré-prod)
SELECT cron.unschedule('lifecycle-presentation');
-- Faire viser la pré-prod par la clôture d'enchères
SELECT vault.update_secret(
  (SELECT id FROM vault.secrets WHERE name = 'encheres_cron_url'),
  'https://tiroir-preprod.vercel.app/api/cron/encheres');
```

## 4. Le garde-fou : `EMAIL_SANDBOX`

Code : `web/lib/emailSandbox.ts` (copie identique pour les Edge Functions :
`supabase/functions/_shared/emailSandbox.ts`). Branché dans `sendEmail` (site),
`create-share-link` et `send-lifecycle-emails`. **Sans la variable, rien ne
change** : la prod ne la porte pas.

| Variable | Valeur en pré-prod |
| --- | --- |
| `EMAIL_SANDBOX` | `true` |
| `EMAIL_SANDBOX_ALLOW` | ton adresse (ou `@domaine`), séparées par des virgules |
| `EMAIL_SANDBOX_REDIRECT` | facultatif : ton adresse, pour recevoir à la place des autres, sujet « [pré-prod] (pour e***@gmail.com) … » |

**Sur la base de pré-prod, le bac à sable est toujours actif**, même si
`EMAIL_SANDBOX` est oubliée ou vaut `false` : le site le reconnaît à
`NEXT_PUBLIC_SUPABASE_URL`, les Edge Functions à `SUPABASE_URL` (injectée
par Supabase). Sans `EMAIL_SANDBOX_ALLOW`, rien ne part du tout.

Comportement : adresse autorisée → envoyée, sujet préfixé « [pré-prod] » ;
autre adresse → **rien ne part**, une ligne de journal avec l'adresse masquée
(`e***@gmail.com`), et l'envoi est compté comme fait (les files ne le
rejouent pas) ; liste vide ou adresse mal formée → rien ne part.

Tests (`web/__tests__/emailSandbox.test.ts`, 15) : la règle, son câblage dans
`sendEmail` (une adresse refusée n'atteint jamais `fetch`), **et un test qui
parcourt `web/` et `supabase/functions/`** : tout fichier qui écrit à
`api.resend.com` doit passer par `sandboxDecision`. Un nouvel envoi qui
l'oublierait casse le test.

Pas encore appliqué. Pour l'activer en pré-prod :

1. Site (NAS ou autre hébergement de la pré-prod) : ajouter les trois
   variables à `.env.preprod`, puis redéployer.
2. Edge Functions :
   ```bash
   supabase secrets set --project-ref qjcwunmfhgkflebguoxo EMAIL_SANDBOX=true EMAIL_SANDBOX_ALLOW=<ton adresse>
   supabase functions deploy create-share-link send-lifecycle-emails --project-ref qjcwunmfhgkflebguoxo
   ```
3. Seulement ensuite, si besoin, une clé Resend en pré-prod.

Ce que le garde-fou **ne couvre pas** : les e-mails de l'Auth Supabase
(§ 1). Pour l'atelier, décidé le 19/12/2026 : comptes créés d'avance en
`@atelier.tiroir.invalid` (`web/scripts/preprod-atelier-comptes.ts`), donc
aucun e-mail de l'Auth non plus (voir `strategie/atelier-gobelins.md`).
