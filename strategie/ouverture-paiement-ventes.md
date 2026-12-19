# Ouvrir le paiement en ligne des ventes, pour le compte du fondateur seul

> 19/12/2026. **Préparé, rien n'est allumé.** But : vendre quelques
> vêtements à des amis, par une collection partagée en lien privé avec mot de
> passe, payés en ligne par Stripe et remis en main propre. Le Market reste
> fermé à tous les autres comptes.

## État vérifié le 19/12/2026

| Où | Ce qui est en place | Ce qui manque |
| --- | --- | --- |
| Code (en prod) | Paiement d'une vente au prix affiché, d'une offre acceptée ou d'une enchère (`web/lib/market/sales.ts`, `/api/sales/pay`) ; remise en main propre ; versement retenu jusqu'à la remise ; remboursement ; litige ; `/conditions-ventes`. | — |
| Stripe, mode réel (compte de Tiroir) | Clés réelles ; un seul point de notification, celui des abonnements (`/api/stripe/webhook`). | Connect à activer (aucun compte vendeur) ; les deux points de notification des ventes. |
| Vercel, projet `tiroir` | `STRIPE_MODE=live` et les clés des abonnements et des crédits. | Toutes les variables `MARKET_*` : sans elles, le paiement des ventes n'existe pas. |
| Base de prod | Tables des ventes ; la tâche `encheres-cloture` (toutes les 5 min) fait aussi les échéances des paiements et les e-mails des ventes. | Aucun compte dans `market_access` ; aucun vendeur ; aucune commande. |

Ce que le code exige (lu le 19/12/2026) :

- **Le vendeur** : `MARKET_ENABLED=1`, des clés `MARKET_STRIPE_*` valides et
  de même mode, son compte dans `market_access`, et son compte Stripe Connect
  actif (identité et IBAN).
- **L'acheteur** : un compte Tiroir (gratuit) et connecté, sinon « Payer »
  demande de se connecter. Il n'a pas besoin d'être dans `market_access`.
- **Le prix** : de 20 € à 5 000 € par vente payée en ligne
  (`MARKETPLACE_MIN_EUR`, `MARKETPLACE_MAX_EUR`). En dessous de 20 €, la
  vente se règle en main propre.
- **La commission** : 5 % TTC au vendeur, même au fondateur (sur 40 € : 2 €,
  le vendeur reçoit 38 €) ; les frais Stripe sont pris par Tiroir sur ces 5 %.

## La marche à suivre, dans l'ordre

### 1. Stripe, mode réel (toi, tableau de bord)

1. **Connect → activer.** Profil de plateforme : France, place de marché,
   comptes **Express** (le code crée des comptes particuliers, `FR`,
   transferts seulement). Branding : nom et logo de Tiroir.
2. **Développeurs → Webhooks → deux points de notification**, tous deux vers
   `https://www.tiroir.app/api/market/stripe/webhook` (avec `www`, comme
   celui des abonnements) :

   | Point | Écoute | Événements |
   | --- | --- | --- |
   | « Votre compte » | ton compte | `checkout.session.completed`, `charge.refunded`, `charge.dispute.created`, `charge.dispute.updated`, `charge.dispute.closed` |
   | « Comptes connectés » | les comptes connectés | `account.updated`, `payout.failed` |

   Noter le secret de signature (`whsec_…`) de chacun.
3. **La clé** : la clé secrète réelle des abonnements convient, ou une clé
   restreinte dédiée aux ventes (plus propre : on la coupe sans toucher aux
   abonnements).

### 2. Vercel, projet `tiroir`, environnement Production

| Variable | Valeur | Qui |
| --- | --- | --- |
| `MARKET_STRIPE_MODE` | `live` | Claude, sur ton accord |
| `MARKET_STRIPE_TAX_RATE_ID` | `txr_1UZW6zBreZezGY6XvnObjnR7` (le taux HT + 20 % déjà utilisé par les abonnements, `STRIPE_TAX_RATE_ID`) | Claude, sur ton accord |
| `MARKET_STRIPE_SECRET_KEY` | la clé du § 1.3 | **toi** (une clé ne passe pas par Claude) |
| `MARKET_STRIPE_WEBHOOK_SECRET` | secret du point « Votre compte » | **toi** |
| `MARKET_STRIPE_CONNECT_WEBHOOK_SECRET` | secret du point « Comptes connectés » | **toi** |
| `MARKET_ENABLED` | `1`, **en dernier** | Claude, sur ton accord |

Puis redéployer la prod (Deployments → le dernier → Redeploy).

### 3. Base de prod : ton compte, et lui seul

```sql
INSERT INTO public.market_access (user_id, note)
SELECT id, 'fondateur — vente entre amis, 19/12/2026'
FROM auth.users
WHERE email = '<ton adresse>' AND email_confirmed_at IS NOT NULL
ON CONFLICT DO NOTHING;
```

Claude le lance sur ton accord ; le connecteur Supabase vise bien la prod.

### 4. Sur le site (toi)

1. « Mes ventes » → **Recevoir les paiements en ligne** : Stripe demande
   ton identité et ton IBAN. Attendre que le compte soit « actif ».
2. Pour chaque vêtement : un **prix affiché** (20 € au moins), remise en
   main propre (pas de port).
3. Partager la collection depuis l'app : lien privé **avec mot de passe**.

### 5. Le premier achat (à faire avec un ami, sur un petit prix)

1. L'ami crée son compte Tiroir, ouvre le lien, saisit le mot de passe,
   touche « Acheter » → page de paiement Stripe. L'objet lui est réservé
   1 heure le temps de payer.
2. Tu remets le vêtement, puis tu le déclares remis dans « Mes ventes ».
3. L'argent t'est versé quand ton ami confirme « J'ai bien reçu », ou
   automatiquement quelques jours après sans problème signalé.
4. Vérifier : la commande dans `/admin/market` (back-office), le paiement et
   le transfert dans Stripe, l'e-mail de facture de commission.

## Revenir en arrière

`MARKET_ENABLED` retiré (ou à `0`), puis redéployer : plus aucun bouton
« Payer ». Une vente déjà payée se termine quand même (le webhook et la
tâche planifiée ne dépendent pas du drapeau). Retirer le compte de
`market_access` suffit aussi à couper.

## Ce qui reste ouvert (à régler avant d'ouvrir à d'autres vendeurs)

- Médiateur de la consommation, avis juridique sur les conditions des ventes,
  déclaration fiscale des ventes (DAC7) : `strategie/tiroir-market.md`, § 10
  et 13.
- Jamais essayé en réel : un remboursement **après** versement au vendeur
  (reprise du transfert).
- Pour tes amis, la collection et les fiches de vente sont celles de
  l'existant : la mise en scène d'une collection privée de vêtements (vitrine,
  drop, story) est le sujet de `strategie/td-vente-instantanee.md` (PR 220).
