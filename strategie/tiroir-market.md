# Tiroir Market — plan V1 (ventes privées entre membres, paiement bloqué)

> Rédigé le 05/12/2026 (branche `claude/kind-planck-7wslyb`). **Plan à
> valider par le fondateur avant toute modification de la base de prod.**
> Aucun code, aucune migration appliquée à ce stade.

Positionnement, partout dans le produit et les textes :
**vente privée entre membres → Tiroir Market** ; **vente publique sur le
web → leboncoin**, depuis un bouton dans Tiroir.

## 0. Ce qui existe déjà et ce qu'on en fait

| Existant | Où | Décision proposée |
| --- | --- | --- |
| Statuts `for_sale` / `sold`, `listing_platform`, `listed_at`, `sold_price`, `sold_at` sur `objects` | `20261113063854_object_for_sale.sql` | **Réutilisés tels quels** : `listing_platform = 'tiroir_market'` (respecte le format existant). Aucune colonne ajoutée à `objects`. |
| Salle des ventes **sans paiement** (`auctions`, `auction_bids`, `place_auction_bid` avec verrou `FOR UPDATE`) | `20261113100144_auctions.sql`, `web/lib/auction*.ts`, `/ventes` | **Laissée intacte.** Le Market a ses propres tables `market_*` : pas de risque de casser une fonction en prod, retrait propre si besoin. Les règles pures (`parseAmount`, `topBid`, `timeLeft`) sont réutilisées. |
| « Préparer une annonce » leboncoin (Pro / Business) | `web/lib/listing.ts`, `components/listing/ListingPanel`, `/mes-collections/annonces` | Mise derrière une interface `LeboncoinBridge` (§ 7). |
| Stripe : client `fetch` sans SDK, signature de webhook, idempotence (`stripe_events`), TVA (`vatMode`, taux Stripe HT / TTC), factures `TIROIR-` | `web/lib/stripe/*`, `web/lib/stripeConfig.ts` | Réutilisés. Clés **séparées** pour le Market (§ 3.1). |
| Drapeaux : `app_settings` + `get_feature_flags()` (app), variables `AUCTIONS=off`, `LISTING_EXPORT=off` (site) | | Nouveau drapeau `market_enabled` par liste de comptes (§ 1). |
| E-mails : Resend (`sendEmail`, `web/lib/ululeServer.ts`), gabarits de `messagingEmails.ts`, textes dans `design/i18n/` | | Réutilisés ; textes ajoutés dans `design/i18n/site/*` puis `node design/generate.mjs`. |
| Messagerie interne (`messagerie.sql`) et `profiles.pseudo` | | Pseudos affichés dans l'historique des enchères ; notifications dans l'app = messages système de la messagerie **si** elle le permet sans changement de schéma, sinon e-mail seul en V1. |
| Cron : Vercel (`/api/cron/etudiants`, `CRON_SECRET`) et `pg_cron` + `pg_net` + secret dans le Vault (e-mails de relance) | | `pg_cron` appelle `/api/cron/market` toutes les 5 min (Vercel Hobby n'autorise qu'un cron quotidien). |
| Admin : `requireAdminPage`, `requireTorixOwnerPage` (adresse du fondateur) | `web/lib/adminAuth.ts` | Écran `/admin/market` sur `backoffice.tiroir.app`, garde « fondateur seul » (même vérification que Torix). |

Pas d'adresse postale stockée aujourd'hui dans Tiroir : c'est une donnée
nouvelle (voir § 9, RGPD).

**Périmètre V1 : site web seulement.** L'app mobile n'affiche rien du
Market (à décider pour la V2 ; règles Apple/Google à revérifier pour des
biens physiques payés hors achat intégré).

## 1. Drapeau `market_enabled`

- Table `market_access (user_id PK, added_at, note)` : la liste des comptes
  autorisés (les vôtres au départ). Interrupteur global en plus :
  variable serveur `MARKET_ENABLED=1` (absente = tout fermé, même pour la
  liste).
- Une seule fonction serveur `marketAllowed(userId)` lue par **chaque**
  page (`getServerSideProps` → `notFound`) et **chaque** route API
  (`404`, comme les pages admin) du Market. Le webhook Stripe du Market
  et le cron n'en dépendent pas (ils doivent finir une vente commencée).
- Liens d'entrée (« Mettre en vente sur Tiroir Market » sur la fiche,
  « Market » dans le menu) rendus seulement si le serveur dit oui.
- Test automatique : toute page ou route sous `market` qui n'appelle pas
  la garde fait casser la suite (même principe que `torixPrive.test.ts`).

## 2. Schéma de données (migration additive, réversible)

Brouillon `supabase/drafts/market.sql` + retour arrière
`supabase/drafts/rollback/market.rollback.sql` (`DROP` des seules tables et
fonctions `market_*`), testés par `supabase/drafts/tests/run.sh` sur une
base jetable. **Aucune table existante modifiée.** RLS activée sans
politique (comme `auctions`) : tout passe par les routes du site, clé
service.

| Table | Contenu |
| --- | --- |
| `market_access` | comptes autorisés (drapeau) |
| `market_config` | une ligne : `seller_fee_bps`, `buyer_fee_bps`, `min_fee_cents`, `payment_hours` (48), `ship_days` (5), `release_days` (10), `anti_snipe_seconds` (120), `bid_step_cents`. Les variables d'environnement `MARKET_*` l'emportent si posées. |
| `market_sellers` | `user_id`, `stripe_mode` (test/live), `stripe_account_id`, `charges_enabled`, `payouts_enabled`, `details_submitted`, `requirements_due` (jsonb), dates. Une ligne par mode : un compte de test n'est jamais pris pour un compte réel. |
| `market_buyers` | `user_id`, `stripe_mode`, `stripe_customer_id`, `default_payment_method`, `payment_method_ready_at` |
| `market_listings` | `object_id`, `seller_id`, `mode` (`open` / `invite`), `invite_token`, `format` (`auction` ; `fixed_price` prévu, non exposé), `title`, `description`, `photo_paths` (copie de l'ordre choisi), `start_cents`, `reserve_cents`, `shipping_cents`, `hand_delivery`, `starts_at`, `ends_at`, `original_ends_at`, `status` (`draft`, `live`, `ended_unsold`, `awaiting_payment`, `sold`, `cancelled`), `currency` (EUR seul en V1), `stripe_mode` |
| `market_invites` | `listing_id`, `user_id` (membres choisis) |
| `market_bids` | `listing_id`, `bidder_id`, `amount_cents`, `created_at` **horloge du serveur** (`now()` dans la fonction) |
| `market_orders` | `listing_id`, `buyer_id`, `seller_id`, `rank` (1 = gagnant, 2 = second), montants en centimes : `price`, `shipping`, `buyer_fee_ht`, `buyer_fee_vat`, `seller_fee_ht`, `seller_fee_vat`, `buyer_total`, `seller_net` ; Stripe : `checkout_session_id`, `payment_intent_id`, `charge_id`, `transfer_id`, `refund_id`, `transfer_group` ; `pay_by`, `paid_at`, `ship_by`, `shipped_at`, `release_at`, `received_at`, `released_at`, `refunded_at` ; `shipping_address` (jsonb, purgée § 9) ; `status` : `en_attente_paiement`, `paye`, `expedie`, `recu`, `fonds_verses`, `rembourse`, `litige`, `expire` |
| `market_shipments` | `order_id`, `carrier`, `tracking_number`, `label_photo_path`, `shipped_at` (déclaré) |
| `market_disputes` | `order_id`, `reason` (`not_received` / `not_as_described`), `body`, `photo_paths`, `opened_at`, `decision` (`release` / `refund`), `decided_at`, `decided_by`, `admin_note` |
| `market_order_events` | journal : `order_id`, `from_status`, `to_status`, `actor` (`buyer` / `seller` / `admin` / `cron` / `stripe`), `payload`, `created_at`. Écrit par la **même** fonction SQL qui change le statut. |
| `market_invoices` | factures de commission : `order_id`, `party` (`seller` / `buyer`), `stripe_invoice_id`, `number`, montants HT / TVA / TTC |
| `market_stripe_events` | idempotence des webhooks du Market (même rôle que `stripe_events`, séparée pour ne pas mêler test et réel) |
| `market_notifications` | file d'envoi des e-mails (une ligne par e-mail, clé unique → jamais envoyé deux fois) |

Stockage : bucket privé `market` (photos de bordereau et de litige),
chemins `<order_id>/…`, URL signées courtes.

### Fonctions SQL (toutes `SECURITY DEFINER`, `service_role` seul)

- `market_place_bid(listing, bidder, amount)` : `SELECT … FOR UPDATE` sur
  l'annonce ; refuse si fermée (`ends_at <= now()`), si vendeur, si pas
  invité (mode invitation), si pas de moyen de paiement prêt, si montant
  < max(départ, meilleure + pas). **Anti-sniping** : si
  `ends_at - now() < 120 s`, `ends_at = ends_at + 120 s` dans la même
  transaction. Renvoie l'offre, la nouvelle fin et l'enchérisseur
  dépassé (pour l'e-mail).
- `market_close_due()` : clôt les annonces échues (verrou, idempotente) :
  réserve atteinte → commande rang 1 `en_attente_paiement`,
  `pay_by = now() + 48 h` ; sinon `ended_unsold`.
- `market_transition(order, to, actor, payload)` : seul chemin pour
  changer un statut ; vérifie que la transition est permise (table de
  transitions) et écrit le journal.

## 3. Stripe Connect

### 3.1 Clés et modes

Le site en prod parle à Stripe en **réel** (abonnements). Pour tester le
Market en prod en **mode test** sans toucher aux abonnements, le Market a
ses propres variables :

| Variable | Rôle |
| --- | --- |
| `MARKET_ENABLED` | `1` pour ouvrir (aux seuls comptes de `market_access`) |
| `MARKET_STRIPE_MODE` | `test` puis `live` |
| `MARKET_STRIPE_SECRET_KEY` | `sk_test_…` puis clé restreinte `rk_live_…` (mode vérifié comme `stripeEnv`) |
| `MARKET_STRIPE_WEBHOOK_SECRET` | endpoint « compte » `/api/market/stripe/webhook` |
| `MARKET_STRIPE_CONNECT_WEBHOOK_SECRET` | endpoint « comptes connectés » (même route, second secret) |
| `MARKET_SELLER_FEE_PERCENT` (8), `MARKET_BUYER_FEE_PERCENT` (3), `MARKET_MIN_FEE_EUR`, `MARKET_PAYMENT_HOURS` (48), `MARKET_SHIP_DAYS` (5), `MARKET_RELEASE_DAYS` (10) | règles (sinon `market_config`) |
| `STRIPE_TAX_RATE_ID` (existant, HT + 20 %) | TVA des commissions ; une version de test est nécessaire en mode test : `MARKET_STRIPE_TAX_RATE_ID` |

### 3.2 Montage retenu (vérifié dans la doc Stripe, § 3.6)

- **Charges et transferts séparés** (*separate charges and transfers*) :
  l'acheteur paie **la plateforme** ; les fonds restent sur le solde
  Stripe de Tiroir ; un **transfert** vers le compte connecté du vendeur
  est créé à la libération (`source_transaction` = la charge,
  `transfer_group` = l'id de commande, clé d'idempotence = l'id de
  commande). C'est ce qui permet « bloqué jusqu'à réception » sans que
  l'argent passe par la banque de Tiroir.
- **Comptes connectés** créés avec les *controller properties* (les types
  Standard / Express / Custom sont dépréciés pour les nouvelles
  plateformes) : `stripe_dashboard.type = express` (tableau de bord Stripe
  léger pour le vendeur), `fees.payer = application`,
  `losses.payments = application`, KYC collecté par Stripe ; capacité
  `transfers` seule (pas de `card_payments`) ; accord de service `full`
  (l'accord `recipient` n'est pas proposé pour un vendeur français sur une
  plateforme française). Onboarding hébergé par Stripe (Account Links) :
  nom, date de naissance, adresse, téléphone, IBAN, vérification
  d'identité. Pas d'`on_behalf_of` : Tiroir reste le marchand de la
  transaction.
- **Enregistrement du moyen de paiement** pour enchérir : Checkout en
  `mode=setup` (SetupIntent) sur un client Stripe de la plateforme.
- **Paiement du gagnant** : Checkout `mode=payment`, **en session**
  (l'acheteur revient payer, 3-D Secure si demandé, Apple Pay comme
  aujourd'hui), carte enregistrée proposée. On ne débite pas la carte
  enregistrée à son insu : la SetupIntent sert à filtrer les enchères
  fantômes, pas à prélever automatiquement.
- Lignes du Checkout : objet (vendu par le membre, sans TVA Tiroir), port
  (sans TVA Tiroir), « Frais de service Tiroir » (HT + TVA 20 %).
  Adresse de livraison collectée par Checkout (`shipping_address_collection`,
  FR en V1) sauf remise en main propre.

### 3.3 Remboursements

- Avant transfert (cas normal : non-expédition, litige tranché pour
  l'acheteur) : remboursement de la charge, intégral, commission
  acheteur comprise. Les frais Stripe de la charge ne sont pas rendus par
  Stripe : **perte pour Tiroir** (à chiffrer).
- Après transfert (rare, admin) : remboursement + *transfer reversal*.

### 3.4 Litiges carte (chargebacks)

Avec des charges séparées, le litige bancaire est porté par la
plateforme. Webhook `charge.dispute.created` → commande en `litige`,
libération suspendue, alerte dans `/admin/market`.

### 3.5 Webhooks du Market (`/api/market/stripe/webhook`)

Signature vérifiée (deux secrets), mode vérifié, idempotence par
`market_stripe_events`, chaque effet lui-même idempotent (contraintes
uniques sur les identifiants Stripe). Événements :
`checkout.session.completed` (setup et payment),
`checkout.session.expired`, `payment_intent.payment_failed`,
`charge.refunded`, `charge.dispute.created` / `closed`,
`transfer.reversed`, et côté comptes connectés `account.updated`,
`payout.failed`.

### 3.6 Points vérifiés dans la doc Stripe

Documentation lue le 05/12/2026 :

| Point | Ce que dit Stripe | Conséquence pour Tiroir |
| --- | --- | --- |
| Charges séparées FR → FR | Disponible ; plateforme et comptes dans la même région (EEE) ([doc](https://docs.stripe.com/connect/separate-charges-and-transfers)). Stripe le recommande quand la plateforme répond des soldes négatifs. | Montage retenu. |
| Conservation des fonds | **90 jours au plus** hors États-Unis et Thaïlande ; à réserver à un but clair (« transférer quand un événement survient ») ([doc](https://docs.stripe.com/connect/account-balances)). « Stripe ne fournit pas de service de séquestre. » | 48 h + 5 j + 10 j ≈ 17 j : large. Alerte admin si une commande bloquée dépasse 60 j (litige non tranché). Le mot « séquestre » est à éviter dans les textes : dire « paiement conservé jusqu'à réception ». |
| `source_transaction` | Le transfert attend que les fonds de la charge soient disponibles ; montant ≤ charge ; à éviter avec le prélèvement SEPA. | Carte et Apple Pay seulement au Checkout du Market. |
| Remboursement | Avant transfert : débité du solde de la plateforme ; **frais Stripe non rendus** (sauf annulation très rapide). Après transfert : *transfer reversal* séparé. | Perte des frais sur chaque remboursement pour non-expédition. |
| Litiges carte | Montant et frais débités de la plateforme ; récupération par reversal du transfert. | Libération suspendue dès `charge.dispute.created`. |
| Carte enregistrée | Débit hors session = MIT, mandat requis, 3-D Secure pouvant être exigé quand même ([doc](https://docs.stripe.com/payments/save-and-reuse)). | Paiement du gagnant **en session** par Checkout (3-D Secure, transfert de responsabilité). |
| Empreinte bancaire pendant l'enchère | 7 jours standard ; 30 jours seulement en tarification IC+. Aucune doc Stripe spécifique aux enchères. | Pas d'empreinte : SetupIntent seulement. |
| Apple Pay | Fonctionne sans configuration avec Checkout hébergé. | Rien à faire. |
| DAC7 | « Platform tax reporting » en **aperçu privé** (rapports XML UE, TIN à l'onboarding) ; Stripe décline toute responsabilité. | À demander à Stripe ; la déclaration reste à la charge de Tiroir. |
| Tarifs Connect (« vous gérez la tarification ») | **2 € par compte actif et par mois** (actif = a reçu un virement), **0,25 % + 0,10 € par virement** ; cartes EEE 1,5 % + 0,25 € (premium 2,8 %) ; litige ≈ 20 €. | Sur une vente de 20 € : ≈ 0,55 € (carte) + 2 € (compte actif) + 0,15 € (virement) ≈ **2,70 € de frais**. Le minimum de commission doit en tenir compte (voir § 11). |
| Webhooks | Paiements, remboursements, litiges, Checkout : endpoint « votre compte ». `account.updated`, `payout.failed` : endpoint « comptes connectés ». | Deux endpoints, une route, deux secrets. |

Non vérifié : liste exacte des événements `transfer.*` ; format XML DAC7
accepté par la DGFiP ; montant exact des frais de litige.

## 4. Commissions et TVA

Module pur `web/lib/marketFees.ts` (testé), en **centimes entiers** :

```
buyer_fee_ht  = max(min_fee, round(price × buyer%))
seller_fee_ht = max(min_fee, round(price × seller%))
TVA           = round(fee_ht × 20 %)          (0 en franchise : vatMode)
acheteur paie = price + shipping + buyer_fee_ht + buyer_fee_vat
vendeur reçoit = price + shipping − seller_fee_ht − seller_fee_vat
```

Le port n'entre jamais dans l'assiette. Exemple (8 % / 3 %, objet 100 €,
port 6 €) : l'acheteur paie 100 + 6 + 3,00 + 0,60 = **109,60 €** ; le
vendeur reçoit 106 − 8,00 − 1,60 = **96,40 €** ; Tiroir garde 13,20 € TTC
(11 € HT), moins les frais Stripe.

Affichage avant tout engagement : formulaire de mise en vente (« vous
recevrez … si l'objet part au prix de départ », recalculé en direct) ;
champ d'enchère (« total à payer si vous gagnez : … »).

**Factures** : une facture de commission au vendeur, et une pour les frais
acheteur, émises dans Stripe Invoicing au nom de Tiroir (numérotation
`TIROIR-` existante, pied `consumerInvoiceFooter`), marquées payées hors
Stripe (`paid_out_of_band`) puisque le montant est déjà retenu. Elles
entrent ainsi dans l'export TVA mensuel existant. Envoyées à la libération
des fonds (ou annulées si remboursement avant).

## 5. Parcours et écrans (site)

| Écran | Route | Contenu |
| --- | --- | --- |
| Fiche objet | `/mes-collections/objets/[id]` | bouton « Mettre en vente sur Tiroir Market » (drapeau) + bouton « Vendre sur leboncoin » |
| Devenir vendeur | `/market/vendeur` | état du compte Connect, bouton vers l'onboarding Stripe, retour |
| Nouvelle annonce | `/market/nouvelle?object=…` | photos / titre / description repris de la fiche et modifiables, prix de départ = estimation Torix, réserve, fin (3 / 5 / 7 j + heure), port ou main propre, mode ouvert / invitation, **récapitulatif « vous recevrez »** |
| Market | `/market` | ventes ouvertes à tous les membres autorisés |
| Annonce | `/market/[id]` (+ `?invitation=<jeton>`) | photos, compte à rebours (heure du serveur), historique par pseudo, enchérir (total affiché), enregistrer une carte si besoin |
| Mes ventes / achats | `/market/mes-ventes`, `/market/mes-achats` | commandes, payer, adresse de l'acheteur (vendeur), déclarer l'expédition, suivi, « J'ai bien reçu le colis », ouvrir un litige |
| Admin | `backoffice.tiroir.app/admin/market` | ventes, paiements bloqués (montant, échéance de libération), litiges ; actions « Libérer au vendeur » / « Rembourser l'acheteur » (confirmation, journalisées) |

Routes API sous `/api/market/*` : `listings`, `listings/[id]/bid`,
`listings/[id]/cancel`, `listings/[id]/relist`, `seller/onboarding`,
`buyer/setup`, `orders/[id]/pay`, `orders/[id]/ship`,
`orders/[id]/received`, `orders/[id]/dispute`, `admin/orders/[id]`,
`stripe/webhook`, `cron/market`.

## 6. Tâches planifiées (`/api/cron/market`, toutes les 5 min par `pg_cron`)

1. `market_close_due()` (clôtures).
2. Paiement non reçu à `pay_by` → commande `expire` ; offre au **deuxième
   enchérisseur** (rang 2, à son offre la plus haute, 48 h) s'il existe et
   atteint la réserve, sinon annonce `ended_unsold` (relance possible).
3. `paye` sans expédition à `ship_by` → remboursement intégral, `rembourse`.
4. `expedie` à `release_at` (expédition déclarée + 10 j) sans litige →
   transfert au vendeur, `fonds_verses`, facture, e-mail.
5. Envoi de la file `market_notifications`.

La clôture est aussi faite « à la lecture » (une annonce échue ne
s'affiche jamais ouverte), le cron ne fait que la confirmer.

## 7. « Vendre sur leboncoin » — `LeboncoinBridge`

```ts
interface LeboncoinBridge {
  prepare(objectId): Promise<ListingDraft>     // titre, description, catégorie, prix, photos
  publish(draft): Promise<{ kind: 'manual'; url: string } | { kind: 'api'; adId: string }>
}
```

V1 : `ManualLeboncoinBridge` = la génération existante de `listing.ts`
(copie en un clic, téléchargement des photos en ZIP via `zipStore.ts`) +
ouverture de `https://www.leboncoin.fr/deposer-une-annonce` dans un nouvel
onglet. Aucun scraping, aucune automatisation, aucune API non officielle.

## 8. Tests automatisés

- `marketFees.test.ts` : commissions, minimum, port exclu, TVA assujetti /
  franchise, arrondis au centime, totaux.
- `marketRules.test.ts` : transitions permises, échéances (48 h, 5 j,
  10 j), litige qui suspend la libération, choix du second.
- SQL (`supabase/drafts/tests/market.sql`) : enchères simultanées (deux
  connexions, verrou), anti-sniping (prolongation de 2 min, cumulative),
  propre annonce refusée, clôture avec réserve atteinte / non atteinte /
  sans offre.
- Webhook : signature invalide refusée, événement rejoué sans double
  effet, mode test refusé par un serveur réel.
- Cron (store en mémoire, Stripe simulé) : libération automatique,
  remboursement sur non-expédition, idempotence du transfert.
- Garde : toute page / route `market` appelle `marketAllowed`.

## 9. Étapes de déploiement

1. **Vous validez ce plan** (et les questions du § 11).
2. Code sur la branche, derrière le drapeau ; brouillon SQL + retour
   arrière + tests sur base jetable.
3. **Avec votre accord** : application du SQL en prod (additif), relevé de
   la version, rangement dans `supabase/migrations/`.
4. Stripe **test** : activer Connect, profil de plateforme, branding,
   deux endpoints webhook, taux de TVA de test ; variables `MARKET_*` de
   test dans Vercel ; `MARKET_ENABLED=1` ; vos deux comptes dans
   `market_access`.
5. Parcours complet en test (cartes et IBAN de test Stripe).
6. Stripe **réel** : mêmes réglages, clé restreinte, une vente de quelques
   euros entre vos deux comptes, contrôle des montants dans le tableau de
   bord (charge, frais, transfert, facture).

## 10. Points juridiques à valider (non tranchés ici)

- CGV propres au Market ; information des membres sur la nature du service
  (enchères entre particuliers, Tiroir intermédiaire et non vendeur, pas
  de « vente aux enchères publiques » au sens de la loi de 2000 ?) ;
  droit de rétractation quand le vendeur est un professionnel ;
  obligations d'information des places de marché (Code de la
  consommation, L111-7 et suivants).
- Qualification des montants encaissés pour le compte des vendeurs
  (encaissement par Stripe, Tiroir ne reçoit que sa commission) : avis du
  comptable sur ce qui est du chiffre d'affaires et sur la TVA des frais
  acheteur.
- DAC7 : collecte des données des vendeurs (NIF, date de naissance…),
  seuils (30 ventes ou 2 000 €), déclaration annuelle et information des
  vendeurs.
- RGPD : adresses postales des acheteurs (communiquées au seul vendeur de
  la commande, effacées N mois après la clôture — durée à fixer), données
  d'identité des vendeurs (gardées par Stripe, Tiroir ne stocke que
  l'identifiant du compte), photos de litige ; mise à jour de la politique
  de confidentialité et du registre, cohérence avec l'audit déjà mené ;
  Stripe comme responsable de traitement distinct pour le KYC.
- Lutte contre la fraude et objets interdits (contrefaçons, objets
  réglementés) : règles de contenu et signalement.

## 11. Décisions du fondateur (05/12/2026)

« HT, minimum 2 € vendeur, le reste comme proposé, vas-y » :

1. Commissions **HT**, TVA ajoutée : 8 % HT vendeur, 3 % HT acheteur. La
   TVA suit `BILLING_VAT_MODE`, comme les abonnements : 20 % en
   `assujetti`, **0 en franchise** (alors aucune TVA facturée).
2. Minimum **2 € HT** par commission vendeur, **1 € HT** par commission
   acheteur.
3. Bouton leboncoin : inchangé (Pro / Business), désormais derrière
   `LeboncoinBridge` (`web/lib/leboncoin.ts`, dépôt manuel seulement).
4. `/ventes` (salle des ventes sans paiement) reste à côté du Market.
5. Invitations **par pseudo** (et lien privé).
6. **Web seulement** en V1.

## 12. Ce qui est livré (code derrière le drapeau)

| Où | Quoi |
| --- | --- |
| `supabase/drafts/market.sql` | Schéma, fonctions (`market_place_bid`, `market_close_due`, `market_expire_order`…), garde des transitions, journal. Retour arrière : `rollback/market.rollback.sql`. Tests : `tests/market.test.sql`, `tests/market_concurrency.sh` (par `tests/run.sh`). |
| `supabase/drafts/market_cron.sql` | `pg_cron` → `/api/cron/market` toutes les 5 min (à jouer à la main). |
| `web/lib/market/` | `config` (variables), `fees` (montants), `rules` (règles pures), `engine` (paiement, expédition, libération, remboursement, échéances), `store` (Supabase), `stripe` (appels Connect, Checkout, factures), `webhook`, `emails`, `server` (lectures des pages), `access` (drapeau). |
| `web/pages/market/` | Accueil, `nouvelle`, `[id]` (vente, enchère, invitation), `vendeur` (compte Stripe), `commandes/`, `commandes/[id]`. |
| `web/pages/api/market/` | Annonces, enchères, carte, vendeur, commandes, webhook Stripe. |
| `web/pages/api/cron/market.ts` | Échéances + e-mails (`CRON_SECRET`). |
| `web/pages/admin/market.tsx`, `web/pages/api/admin/market.ts` | Back-office (propriétaire de Torix seul) : verser / rembourser, avec note. |
| `design/i18n/site/*.json` → section `market` | Textes fr, en, es, de (tutoiement). |
| Tests `web/__tests__/market*.test.ts` | Montants et TVA, règles, moteur (libération auto, remboursement, litige, idempotence), webhook (signature, mode, doublon), gardes. |

### Variables (Vercel, serveur)

| Variable | Défaut | Rôle |
| --- | --- | --- |
| `MARKET_ENABLED` | absent = éteint | `1` allume le Market pour les comptes de `market_access`. |
| `MARKET_STRIPE_MODE` | — | `test` ou `live`. |
| `MARKET_STRIPE_SECRET_KEY` | — | Clé du compte plateforme (test : `sk_test_…`). |
| `MARKET_STRIPE_WEBHOOK_SECRET` | — | Endpoint « votre compte ». |
| `MARKET_STRIPE_CONNECT_WEBHOOK_SECRET` | — | Endpoint « comptes connectés ». |
| `MARKET_STRIPE_TAX_RATE_ID` | — | Taux 20 % exclusif, pour les factures de commission. |
| `MARKET_SELLER_FEE_PERCENT` / `MARKET_BUYER_FEE_PERCENT` | 8 / 3 | Taux HT. |
| `MARKET_MIN_SELLER_FEE_EUR` / `MARKET_MIN_BUYER_FEE_EUR` | 2 / 1 | Minimums HT. |
| `MARKET_MIN_START_EUR`, `MARKET_BID_STEP_EUR` | 5 / 1 | Prix de départ minimal, pas d'enchère. |
| `MARKET_ANTI_SNIPE_SECONDS` | 120 | Prolongation si enchère dans les dernières secondes. |
| `MARKET_PAYMENT_HOURS`, `MARKET_SHIP_DAYS`, `MARKET_RELEASE_DAYS` | 48 / 5 / 10 | Délais. |
| `MARKET_ADDRESS_RETENTION_DAYS`, `MARKET_HOLD_ALERT_DAYS` | 90 / 60 | Effacement des adresses, alerte de retenue. |
| `CRON_SECRET` | (existe déjà) | Bearer du cron. |

Les taux sont figés sur chaque annonce à sa publication : les changer ne
touche pas les ventes en cours.

### Mise en route (test)

1. Avec l'accord du fondateur : `market.sql` en prod (éditeur SQL),
   version relevée, rangé dans `supabase/migrations/`.
2. Stripe (mode test) → Connect → activer ; profil de plateforme
   (France, place de marché), branding. Créer un taux de TVA 20 %
   exclusif → `MARKET_STRIPE_TAX_RATE_ID`.
3. Deux endpoints webhook vers `https://tiroir.app/api/market/stripe/webhook` :
   « votre compte » (`checkout.session.completed`, `charge.refunded`,
   `charge.dispute.created`, `charge.dispute.updated`,
   `charge.dispute.closed`) et « comptes connectés » (`account.updated`,
   `payout.failed`).
4. Variables ci-dessus dans Vercel (Production), `MARKET_ENABLED=1`,
   redéployer.
5. `market_cron.sql` (secret dans le Vault d'abord).
6. Ajouter les comptes testeurs :
   `INSERT INTO market_access (user_id, note) SELECT id, 'testeur' FROM auth.users WHERE email IN ('…', '…');`

## 13. Reprise du 16/12/2026 (brief « paiement en ligne avec 5 % de commission »)

Le moteur ci-dessus est repris pour payer en ligne les ventes de Tiroir
(offres, enchères, prix fixe). Décisions du fondateur du 16/12/2026, qui
**remplacent le § 11** :

1. Commission **5 % TTC**, au vendeur seul (`MARKETPLACE_FEE_RATE`,
   `web/lib/offers.ts` : seule source, plus de variable `MARKET_*_FEE_*`).
   Sur 3 000 € : 150 €, dont 25 € de TVA ; le vendeur reçoit 2 850 €.
   L'acheteur paie le prix (et le port), sans frais.
2. Les frais Stripe sont payés par Tiroir, sur ses 5 %.
3. Remise en main propre **et** envoi postal (port fixé par le vendeur,
   payé par l'acheteur, hors assiette ; adresse par Stripe Checkout ;
   numéro de suivi saisi par le vendeur). Étiquettes plus tard.
4. Ventes payées en ligne de **20 € à 5 000 €** (`MARKETPLACE_MIN_EUR`,
   `MARKETPLACE_MAX_EUR`).

Découpage en PR : `connect-onboarding` (comptes vendeurs, « Recevoir les
paiements en ligne » dans Mes ventes), `paiement-vente`,
`remboursements-litiges`, `cgv-marketplace`. Stripe en mode test jusqu'à la
validation du fondateur.
