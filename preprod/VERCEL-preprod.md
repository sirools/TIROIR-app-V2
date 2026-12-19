# Pré-prod publique sur Vercel — procédure

> Décidé le 19/12/2026 pour l'atelier Gobelins : un **projet Vercel à part**,
> branché sur la base de pré-prod, joignable depuis Internet (le NAS, lui,
> reste fermé au réseau de la maison).
>
> **Créé et déployé le 19/12/2026** : projet `tiroir-preprod`
> (`prj_VMjejG8qbleogACy2U1XYsSef8VG`), https://tiroir-preprod.vercel.app,
> Node 22.x comme la prod, les 15 variables du § 2 posées en production
> (secrets en « sensitive », neufs). La branche `preprod` a été créée depuis
> `feat/atelier-gobelins` (PR 220), pas depuis `main` : `main` n'a pas encore
> le bac à sable des e-mails ni le `noindex`. Une fois la PR fusionnée,
> revenir à `git push origin main:preprod`. Vérifié : `x-robots-tag: noindex,
> nofollow`, base de pré-prod seule dans le code servi, `/etudiants` en 404,
> `/admin/bac-a-sable` demande une connexion.
>
> **§ 3 fait le 19/12/2026** (API d'administration Supabase) : Site URL et
> redirections sur `tiroir-preprod.vercel.app` (avant : `localhost:3000`,
> aucune redirection) ; `encheres_cron_url` sur la pré-prod, et le secret
> `encheres_cron` remplacé par un neuf, généré en base ; premier passage de
> `encheres-cloture` à 07:20 UTC → 200. Le compte du fondateur est admin de
> la pré-prod (`profiles.is_admin`, seul admin).

## Ce que le code garantit déjà (branche `feat/atelier-gobelins`)

Dès qu'un site est branché sur la base de pré-prod
(`NEXT_PUBLIC_SUPABASE_URL` = `https://qjcwunmfhgkflebguoxo.supabase.co`),
quel que soit son domaine et même si une variable est oubliée :

- **aucun e-mail ne part** sauf aux adresses de `EMAIL_SANDBOX_ALLOW`
  (`lib/emailSandbox.ts` : le bac à sable s'active tout seul sur cette base,
  y compris dans les Edge Functions, qui reçoivent `SUPABASE_URL`) ;
- **rien n'est indexé** : en-tête `X-Robots-Tag: noindex, nofollow` sur
  toutes les pages (`middleware.ts`, `lib/preprod.ts`).

Tests : `__tests__/preprod.test.ts`, `__tests__/emailSandbox.test.ts`.
Ces garanties n'existent qu'une fois la branche fusionnée (ou déployée sur
le projet de pré-prod).

## 1. Créer le projet

Vercel → **Add New… → Project** → importer `sirools/TIROIR-app-V2` une
seconde fois :

| Réglage | Valeur |
| --- | --- |
| Nom du projet | `tiroir-preprod` → adresse `https://tiroir-preprod.vercel.app` |
| Root Directory | `web` (reprend `web/vercel.json` : installation, build, cron) |
| Framework | Next.js |
| Branche de production | **`preprod`** (à créer depuis `main`), pas `main` |

Pourquoi une branche `preprod` : le projet ne se redéploie que quand tu
pousses sur `preprod`. Un push sur `main` (qui déploie la prod) ne change
pas la pré-prod en pleine séance. Mettre à jour la pré-prod :
`git push origin main:preprod`.

Settings → Git → **Ignored Build Step** : « Only build production » (sinon
chaque branche poussée crée un aperçu de pré-prod en plus).

Domaine : garder `tiroir-preprod.vercel.app`. Pas de sous-domaine de
`tiroir.app` : la page ne doit pas pouvoir passer pour le vrai site, et le
middleware n'a ainsi aucune règle de domaine à appliquer (ni
`BACKOFFICE_HOST`, ni redirection).

Protection : sur un projet Vercel, le déploiement de **production** est
public (c'est ce qu'on veut pour les étudiants) ; les aperçus restent
derrière la connexion Vercel.

## 2. Variables d'environnement (environnement « Production » du projet)

**Ne jamais importer les variables du projet de prod.** Les saisir une à
une, valeurs de pré-prod (`preprod/tiroir/.env.preprod.example`).

| Variable | Valeur |
| --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | `https://qjcwunmfhgkflebguoxo.supabase.co` |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | clé anon de la pré-prod (`supabase projects api-keys --project-ref qjcwunmfhgkflebguoxo`) |
| `SUPABASE_SERVICE_ROLE_KEY` | clé service de la pré-prod — secrète |
| `SITE_URL` | `https://tiroir-preprod.vercel.app` |
| `SITE_HOST` | `tiroir-preprod.vercel.app` (sinon les liens des e-mails et d'Ulule visent `tiroir.app`) |
| `TORIX_OWNER_EMAIL` | ton adresse (sans elle, le Torix Lab est fermé à tous : acceptable aussi) |
| `EMAIL_SANDBOX` | `true` (redondant avec la base, mais lisible) |
| `BACKOFFICE_SANDBOX` | `true` pour l'atelier (`/admin/bac-a-sable`) ; refusé d'office par le code sur toute autre base que la pré-prod |
| `EMAIL_SANDBOX_ALLOW` | ton adresse |
| `SHARE_LINK_SECRET`, `SHARE_COOKIE_SECRET`, `ANALYTICS_SALT`, `MESSAGES_KEY` | valeurs neuves : `openssl rand -hex 32` chacune |
| `CRON_SECRET` | `openssl rand -hex 32` (purge nocturne des promotions terminées, `web/vercel.json`) |
| `OBJECTS_TABLE` | `objects` |

Volontairement **absentes** :

- `RESEND_API_KEY` : sans elle, rien ne part du tout, même aux adresses
  autorisées. À n'ajouter que pour tester un e-mail précis.
- `BACKOFFICE_HOST` : le back-office de pré-prod est
  `https://tiroir-preprod.vercel.app/admin`.
- `STRIPE_*` : sans elles, le paiement affiche « Bientôt disponible ». Les
  étudiants n'en ont pas besoin. (Clés de **test** seulement, si un jour.)
- `MULTI_CHANNEL_SELLING`, `AUCTIONS`, `LISTING_EXPORT`, `MARKETING_EMAILS`,
  `ULULE_*`, `GOOGLE_*`, clés eBay : fonctions coupées en pré-prod.

## 3. Côté Supabase (projet `tiroir-preprod`)

- Authentication → URL Configuration : **Site URL**
  `https://tiroir-preprod.vercel.app`, et dans **Redirect URLs**
  `https://tiroir-preprod.vercel.app/**`.
- Vault : faire viser la pré-prod par la clôture d'enchères (sinon pg_cron
  appelle la prod toutes les 5 minutes, `preprod/EMAILS-preprod.md`, § 3) :
  ```sql
  SELECT vault.update_secret(
    (SELECT id FROM vault.secrets WHERE name = 'encheres_cron_url'),
    'https://tiroir-preprod.vercel.app/api/cron/encheres');
  ```
- Les Edge Functions de pré-prod restent sur la pré-prod : rien à changer.

## 4. Vérifier après le premier déploiement

```bash
curl -sI https://tiroir-preprod.vercel.app/ | grep -i x-robots-tag
```
→ `x-robots-tag: noindex, nofollow`.

- Code source de la page d'accueil : l'adresse Supabase porte
  `qjcwunmfhgkflebguoxo`, jamais `jsduaelevpwflvwhhhvx`.
- `/admin` : connexion avec ton compte de pré-prod (admin dans la base de
  pré-prod, `profiles.is_admin`).
- `/etudiants` : 404 tant que l'espace est fermé (normal).
- Journaux Vercel : une ligne `[email-sandbox]` quand un e-mail est refusé.

## 5. Après l'atelier

Le projet peut rester (il ne coûte rien sans trafic), être mis en pause
ou supprimé depuis ses réglages. Remettre `encheres_cron_url` sur ce qui
convient alors (ou désactiver la tâche en pré-prod).
