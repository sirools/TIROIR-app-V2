# Audit des ventes — 16 décembre 2026

Ce qui est audité : ce qui a été livré par les PR #191 à #194, c'est-à-dire
les offres sur la fiche de vente, les réponses du vendeur, l'aperçu Facebook
et les enchères bouclées. L'audit vient avant le paiement en ligne (Stripe
Connect, 5 % de commission).

Légende : **OK** · **corrigé** (dans la PR `audit-ventes`) · **à corriger**
(plus tard, proposition donnée) · **risque** (à surveiller ou à trancher).

## Comment on a testé

- **En préproduction**, avec `web/scripts/preprod-ventes.ts`.
  - Le script crée trois comptes de test jetables (supprimés à la fin) et
    joue les parcours sur la vraie base : vraies fonctions Postgres, vrais
    verrous, vraies requêtes simultanées.
  - Aucun e-mail ne part : sans clé Resend, l'envoi échoue proprement et
    l'échec est journalisé.
  - Il refuse de tourner sur une autre base que la préprod.
  - Résultat au premier passage : 17/18. Le point en échec est la double
    réservation (point 3). Après correction : **17/17**.
- **Tests unitaires** sur une base simulée : `offers.test.ts`,
  `auctionClose.test.ts`, `messagingFlow.test.ts`, `auction.test.ts`.
- **En production** : seulement des lectures (droits, fonctions, politiques
  RLS) et des appels sans effet (montant invalide, cron sans secret).

## 1. Parcours complets

| Parcours | État | Où | Commentaire |
|---|---|---|---|
| Offre → contre-proposition → acceptation → réservation → vendu | OK | `lib/messagingServer.ts` (`contactSeller`, `answerOffer`) | Testé en préprod et en unitaire, avec le scénario du brief : 2 300 €, contre-proposition à 2 600 €, acceptation, vendu. |
| Offre d'un invité (pseudo + e-mail confirmé) | OK | `contactSeller`, `deliverPending` | Rien n'arrive au vendeur avant la confirmation. |
| Réservation qui ne se conclut pas (l'acheteur ne vient pas) | **corrigé** | `answerOffer` (`release`), `pages/messages/[id].tsx` | Rien ne permettait de libérer l'objet : il restait réservé pour toujours. Le vendeur a maintenant « Annuler la réservation ». L'acheteur est prévenu, et la fiche reprend les offres. |
| Enchère → clôture → gagnant → conversation → remis | OK | `lib/auctionClose.ts`, `manageAuction` | Testé en préprod. La remise passe l'objet en « vendu » au prix gagnant. |
| Enchère gagnée, puis offres sur la fiche de vente du même objet | **corrigé** | `lib/offerServer.ts` (`promisedAtAuction`), `vente.tsx` | Une fois l'enchère finie, la fiche acceptait de nouveau des offres sur un objet promis au gagnant. Elle affiche désormais « Réservé » jusqu'à la remise. |
| Gagnant qui ne se présente pas | **à corriger** (partie 2) | `manageAuction` | Le vendeur ne peut ni retirer une vente « gagnée », ni la proposer au deuxième enchérisseur. Le délai de paiement de 48 h de la partie 2 règle ce cas ; il faut ajouter un geste « Le gagnant ne s'est pas présenté ». |
| Vente terminée sans enchère suffisante | OK | `closeAuction` | Le vendeur est prévenu et peut retirer la vente. |

## 2. Sécurité

| Point | État | Où | Commentaire |
|---|---|---|---|
| Accepter l'offre d'un autre | OK | `answerOffer` → `viewerParticipant` | Un tiers reçoit `NOT_FOUND`, l'acheteur ne peut pas accepter sa propre offre (`NOT_OPEN`). Testé en préprod. |
| Annuler une réservation, marquer vendu | OK | `answerOffer` | Le vendeur seulement. Testé. |
| Enchérir sur son propre objet | OK | `place_auction_bid` (base) | `OWN_AUCTION`. Faire une offre sur son propre objet renvoie `OWN_LISTING`. Testé en préprod. |
| Clore ou retirer la vente d'un autre | OK | `pages/api/auctions/[token].ts` | La route vérifie le vendeur et répond 404 sinon. La clôture n'est déclenchée par personne : par le cron (secret) ou à la visite, et elle ne fait que ce que la date impose. |
| Défense en profondeur de `manageAuction` | risque (faible) | `lib/auctionServer.ts` | La fonction ne vérifie pas elle-même le vendeur ; la route le fait. Proposition : lui passer l'identifiant du compte et filtrer dessus. |
| Accès direct aux tables | OK | prod | `auctions`, `auction_bids`, `threads`, `thread_participants`, `thread_messages` et `sale_offers` : RLS active, aucune politique, aucun droit pour `anon` ni `authenticated`. Tout passe par le serveur. |
| Fonctions de la base | OK | prod | `place_auction_bid` et `encheres_cron_secret_matches` ne sont pas appelables par `anon` ni `authenticated`. |
| Cron de clôture | OK | `pages/api/cron/encheres.ts` | Sans secret valable : 404, vérifié en prod. Le secret est dans Vault et n'est pas copié dans Vercel. |
| Limites anti-abus des offres et messages | OK | `sendAllowed` | Par compte, par adresse e-mail et par IP (empreinte). |
| Limite anti-abus des enchères | **corrigé** | `bidAllowed` (`lib/auctionServer.ts`) | Il n'y avait aucune limite : une rafale d'enchères à +1 € déclenchait autant d'e-mails, et le quota Resend se vide vite. Maintenant : 30 enchères par heure et par compte. |
| Cookies et liens signés | OK | `lib/shareCookieSignature.ts`, `messagingCrypto.ts` | Le mot de passe du partage ou de la vente donne un cookie signé, lié à l'empreinte du mot de passe (changer le mot de passe ferme les sessions). Le lien d'un invité (`?k=`) est signé et a une époque, qui peut être révoquée. |
| Validation des montants | OK | `parseAmount`, `parseOffer`, `NUMERIC(12,2)` | Strictement positifs, deux décimales, plafonds 10⁸ et 10⁷. L'enchère minimale est vérifiée en base. |

## 3. Concurrence

| Cas | État | Commentaire |
|---|---|---|
| Deux enchères simultanées | OK | `place_auction_bid` verrouille la vente (`SELECT … FOR UPDATE`). En préprod, 10 enchères au même montant au même instant : une seule passe, les 9 autres reçoivent `BID_TOO_LOW`. **Le verrou suffit.** |
| Enchère dans la dernière seconde | **corrigé** | La base décide avec son heure, mais la clôture regardait l'heure du serveur du site ; quelques secondes d'écart pouvaient faire oublier la dernière enchère dans le calcul du gagnant. La vente est maintenant close **60 s après** sa fin (`CLOSE_GRACE_MS`). |
| Cron lancé deux fois (ou cron et visite en même temps) | OK | `closed_at` est posé par une mise à jour conditionnelle. En préprod, deux clôtures simultanées donnent `won` + `skipped`, une seule conversation et un seul message. |
| Deux acceptations simultanées sur le même objet | **corrigé** | Trouvé en préprod : deux offres de deux fils acceptées en même temps donnaient **deux réservations**. Nouvel index unique `sale_offers_one_accepted` (migration `20261216170000`) : la seconde reçoit « déjà réservé ». Revérifié en préprod. |
| Deux clics sur la même offre | OK | Mise à jour conditionnelle (`status = 'open'`). |
| Enchère de dernière minute (« sniping ») | **risque, à trancher** | Pas de prolongation automatique. Proposition : une enchère dans les 2 dernières minutes repousse la fin de 2 minutes. C'est une décision produit, à prendre avant la vente du 21/12 si possible. |

## 4. E-mails

| Point | État | Commentaire |
|---|---|---|
| Expéditeur | OK | Tous les e-mails de vente partent de `Tiroir <hello@tiroir.app>`, avec réponse à `hello@tiroir.app` (`messagingServer.ts`, `auctionClose.ts`, `ululeServer.ts`). |
| Liste des e-mails | OK | Offre (vendeur), copie (acheteur), confirmation (invité), réponse (accepté, refusé, contre-proposition, **réservation annulée**), offres closes, nouvelle enchère, enchère dépassée, gagné, vendu, sans acheteur. |
| Quota Resend atteint (alerte du 15/12) | OK + **corrigé** | L'envoi échoue proprement : `sendEmail` rend `ok: false` et l'échec est journalisé (`[messagerie] …`, `[enchères] …`). La rafale d'enchères, principale source de volume, est limitée : un e-mail « nouvelle enchère » au plus par vente et par 10 minutes, en plus des 30 enchères par heure. |
| Échec visible par le vendeur, côté offres | OK | `notified_at` nul : le fil affiche « le vendeur n'a pas été prévenu par e-mail », et de même pour les réponses. |
| Échec visible par le vendeur, côté enchères | **à corriger** | Les échecs des e-mails d'enchère ne sont que journalisés. Proposition : une colonne `auctions.mail_failed_at` et une mention dans l'onglet Ventes. |
| Offre Resend | **risque** | Le quota de l'offre en cours a déjà été atteint le 15/12. Avant le paiement en ligne, dont les e-mails sont indispensables, passer à l'offre payante ou séparer les e-mails de campagne (Ulule) de ceux du produit. |

## 5. Données personnelles

| Point | État | Commentaire |
|---|---|---|
| E-mail de l'acheteur jamais montré au vendeur | OK | Les adresses ne sortent que dans `contactOf` et `memberContact`, côté serveur. Celle d'un invité est chiffrée en base. Les tests vérifient qu'aucun e-mail ne contient l'adresse de l'autre. |
| Prix d'achat jamais affiché | OK | Ni sur la fiche (`buildSaleSheet`), ni sur la page d'enchère (`loadAuctionView`), ni dans l'aperçu Facebook. |
| Section 10 de la politique de confidentialité | **corrigé** | Elle ne parlait pas des enchères. Ajouté dans les 4 langues : ce que voient les participants, les e-mails d'enchère, la mise en relation à la fin. |
| Prénom des enchérisseurs visible de tous | **risque** | La page d'enchère montre le prénom et la photo de chaque enchérisseur à quiconque a le lien. Les e-mails, eux, utilisent le pseudo. Proposition : le pseudo partout, pour la cohérence et la discrétion. |
| Données transmises à Stripe | à venir (partie 2) | À ajouter à la politique avant l'ouverture du paiement. |

## 6. Aperçu Facebook

| Point | État | Commentaire |
|---|---|---|
| Balises og/twitter en prod | OK | Avec le robot de Facebook (`facebookexternalhit`) sur la fiche du Vision Pro : titre, prix indicatif, état, image absolue en `https://www.tiroir.app`. L'image (PNG 1200×630) répond 200. |
| Débogueur de partage de Facebook | **à faire par Clément** | L'outil demande une connexion à Facebook. À ouvrir : `https://developers.facebook.com/tools/debug/`, coller le lien de vente, puis « Récupérer à nouveau ». |

## 7. Tests

Ce qui est couvert, en unitaire et en préprod :
- offre : membre, invité, quota atteint, anti-abus, objet vendu, expiré ou réservé ;
- réponses : acceptation, refus, contre-proposition, vendu, réservation annulée ;
- refus : offre sur son propre objet, réponse par un tiers ;
- enchère : trop basse, sur sa propre vente, rafale limitée, e-mails ;
- clôture : unique, marge de 60 s, sans gagnant ;
- enchère gagnée qui ferme la fiche aux offres ;
- concurrence (préprod seulement : enchères simultanées, double clôture, double acceptation).

Ce qui manque :
- les pages elles-mêmes, dans un vrai navigateur et connecté (formulaire « Mettre aux enchères », onglet Ventes, boutons du fil) : un test de bout en bout (Playwright) avec un compte de test en préprod ;
- un compte invité qui répond à une contre-proposition par son lien signé (couvert par morceaux, pas d'un bout à l'autre) ;
- le cron réel sur la préprod : sa tâche planifiée vise l'adresse de prod. Mettre l'adresse d'un aperçu Vercel dans le secret Vault `encheres_cron_url` de la préprod.

## Corrigé dans la PR `audit-ventes`

1. Une seule réservation par objet : index unique et erreur « déjà réservé ».
2. Le vendeur peut annuler une réservation, et l'acheteur en est prévenu.
3. Une enchère gagnée et pas encore remise ferme la fiche aux offres.
4. Clôture 60 s après la fin.
5. 30 enchères par heure et par compte ; au plus un e-mail « nouvelle enchère » par vente et par 10 minutes.
6. Politique de confidentialité : les enchères (4 langues).
7. Script de parcours sur la préprod : `web/scripts/preprod-ventes.ts`.

## Reste à décider ou à faire (hors PR)

- Prolonger la vente en cas d'enchère de dernière minute (décision produit).
- « Le gagnant ne s'est pas présenté », et proposer au deuxième enchérisseur (avec la partie 2).
- Rendre visibles au vendeur les échecs des e-mails d'enchère.
- Le pseudo à la place du prénom sur la page d'enchère.
- Faire vérifier le vendeur par `manageAuction` elle-même.
- Passer à l'offre payante de Resend, ou séparer les envois, avant le paiement en ligne.
- Débogueur Facebook (Clément).
