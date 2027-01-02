# Plan — API assureurs, version 1

> Statut : **plan à valider, aucun code**. Rédigé le 9 décembre 2026 au soir,
> d'après le brief « Tiroir pour les assureurs ». Rien n'est codé, migré ni
> déployé tant que ce plan n'est pas validé.

## 0. À trancher avant de coder

Les décisions qui changent le code. Pour chacune, ma proposition par défaut
(ce que je ferais si tu dis « OK pour tout »).

| # | Question | Proposition par défaut |
| --- | --- | --- |
| Q1 | **Branche Supabase ?** Ta règle (06/08/2026) : te prévenir quand un changement touche aux droits d'accès. Les tables sont nouvelles (rien n'est modifié ni supprimé), mais c'est la première fois qu'un tiers lit l'inventaire d'un utilisateur. | Développer et tester sur la **pré-prod** `tiroir-preprod` (déjà en place), sans créer de branche. La migration ne part en prod qu'après une démo de bout en bout sur la pré-prod. |
| Q2 | Les **objets sans collection** (créés en ajout simple, `collection_id` à null) ne peuvent pas être partagés collection par collection. | Une case à cocher de plus dans le parcours de partage : « Objets sans collection ». Elle est traitée comme une collection. |
| Q3 | Quelle **valeur** l'assureur voit-il : l'estimation du propriétaire (`user_value`), l'estimation de Tiroir (`market_value`), ou les deux ? | **Les deux, étiquetées**, avec une valeur retenue : celle du propriétaire si elle existe, sinon celle de Tiroir. Le prix d'achat et sa date seulement si l'assuré coche « partager aussi les prix d'achat » (non coché par défaut). |
| Q4 | Les objets **vendus ou donnés** (`status` = `sold` ou `given`) figurent-ils dans l'inventaire partagé ? | Non : ils ne sont plus à l'assuré. Les objets `lost` (perdus) restent visibles. |
| Q5 | **Après révocation**, l'assureur peut-il encore relire un rapport de sinistre déjà créé ? | **Non**, en cohérence avec « aucune donnée ne sort sans consentement actif ». L'assureur doit donc télécharger le PDF au moment du dossier. À écrire noir sur blanc dans le contrat assureur. |
| Q6 | L'assuré doit-il **valider** le rapport créé par l'assureur ? | Pas en v1. L'assuré est prévenu par e-mail, et le rapport apparaît dans son compte avec son PDF. Une validation pourra venir en v2. |
| Q7 | Le partage avec un assureur est-il **réservé aux abonnés** ? | Non, ouvert à tous : c'est l'assureur qui paie. |
| Q8 | Qui crée et révoque les clés au back-office : **tous les admins**, ou toi seul ? | **Toi seul** (garde « admin et propriétaire », comme la page Ulule), le temps d'avoir des associés et un pacte. Une clé donne accès à des données personnelles. |
| Q9 | **Limite de requêtes** par défaut. | 60 requêtes par minute et par clé, réglable clé par clé au back-office. |
| Q10 | Les **photos dans le PDF** : les images HEIC et WebP ne passent pas dans pdfkit. | Convertir en JPEG au moment de produire le PDF avec `sharp` (nouvelle dépendance serveur, déjà utilisée par Next pour ses images). Sinon, un emplacement « photo disponible en ligne ». |
| Q11 | Le rapport est-il **figé** au moment de sa création ? | Oui : une copie des données de chaque objet est gardée dans le rapport. Les photos restent des chemins de stockage : si l'assuré supprime une photo ensuite, elle disparaît aussi du rapport. |
| Q12 | Langue du PDF et des messages d'erreur de l'API. | PDF en **français** en v1, avec un paramètre `?lang=` prévu (en, es, de) quand les textes seront traduits. Codes d'erreur en anglais, stables, pour les développeurs. |

## 1. Ce que fait la v1, et ce qu'elle ne fait pas

**Fait.** Une API en lecture seule (hors création de rapport) pour un
assureur partenaire :

1. lister les assurés qui ont consenti pour lui ;
2. lire leur inventaire partagé (objets des collections choisies) ;
3. créer un rapport de sinistre à partir d'objets ou d'une collection de cet
   inventaire ;
4. relire ce rapport en JSON ou en PDF.

**Côté assuré.** Dans son compte web : activer le partage avec un assureur,
choisir les collections, couper l'accès, voir le journal des consultations
et les rapports créés.

**Hors périmètre** (brief) : facturation, inscription des assureurs en libre
service, écriture dans l'inventaire, app mobile.

**Principe directeur.** Chaque requête relit le consentement en base, sans
cache. Révoquer un consentement ou retirer une collection prend effet à la
requête suivante.

## 2. Modèle de données

Une seule migration **additive** : six tables nouvelles, une fonction, rien de
modifié dans l'existant. Nom proposé :
`supabase/migrations/2026121X_insurers_api.sql`.

### 2.1 `insurers` — les assureurs partenaires

| Colonne | Type | Note |
| --- | --- | --- |
| `id` | uuid PK | |
| `name` | text not null | nom affiché à l'assuré (« MAIF », « Assureur de démonstration »…) |
| `slug` | text unique not null | |
| `contact_email` | text | interlocuteur technique, pour le back-office |
| `status` | text not null default `active` | `active` ou `suspended` (suspendu : toutes ses clés refusées, il n'apparaît plus dans la liste de l'assuré) |
| `is_test` | boolean not null default false | assureur de démonstration (§ 7) |
| `created_at`, `created_by` | | `created_by` = l'admin qui l'a créé |

### 2.2 `insurer_api_keys` — les clés

| Colonne | Type | Note |
| --- | --- | --- |
| `id` | uuid PK | |
| `insurer_id` | uuid FK → insurers | |
| `prefix` | text unique not null | 8 caractères publics, pour retrouver la clé sans la connaître |
| `key_hash` | text not null | SHA-256 (hex) de la clé entière |
| `label` | text | « Production », « Recette »… |
| `rate_limit_per_minute` | int not null default 60 | |
| `created_at`, `created_by` | | |
| `last_used_at` | timestamptz | mis à jour une fois par minute au plus |
| `revoked_at`, `revoked_by` | | révoquée = refusée, définitivement |

**Format de la clé** : `tir_live_<prefix>_<secret>` (ou `tir_test_` pour un
assureur de test), avec un secret de 32 octets aléatoires en base64url. La
clé n'est affichée **qu'une fois**, à sa création. Elle n'est jamais stockée
en clair, ni écrite dans les journaux.

Pourquoi SHA-256 et pas bcrypt : la clé est un secret aléatoire de 256 bits,
pas un mot de passe. Un hachage rapide suffit et évite de payer bcrypt à
chaque requête. La comparaison se fait en temps constant
(`crypto.timingSafeEqual`).

### 2.3 `insurer_consents` — le consentement d'un assuré pour un assureur

| Colonne | Type | Note |
| --- | --- | --- |
| `id` | uuid PK | **c'est l'identifiant de l'assuré vu par l'assureur** (`policyholder_id`). Jamais l'identifiant du compte Tiroir : deux assureurs ne peuvent pas recouper un même assuré. |
| `user_id` | uuid FK → auth.users on delete cascade | |
| `insurer_id` | uuid FK → insurers | |
| `policy_ref` | text | n° de contrat saisi par l'assuré (facultatif), pour que l'assureur le reconnaisse |
| `display_name` | text | nom transmis à l'assureur, saisi par l'assuré (par défaut, le nom de son profil) |
| `share_purchase_prices` | boolean not null default false | Q3 |
| `include_unfiled` | boolean not null default false | objets sans collection (Q2) |
| `status` | text not null | `active` ou `revoked` |
| `granted_at`, `revoked_at` | timestamptz | |
| `consent_text_version` | text not null | version du texte accepté par l'assuré (preuve RGPD) |

Un seul consentement **actif** par couple (assuré, assureur) : index unique
partiel `where status = 'active'`. Un nouveau partage après révocation crée
une nouvelle ligne, et donc un nouvel identifiant pour l'assureur.

### 2.4 `insurer_consent_collections` — les collections partagées

`consent_id` (FK, cascade), `collection_id` (FK → collections, cascade),
`user_id`, `added_at`. Clé primaire (`consent_id`, `collection_id`). Une
contrainte vérifie que la collection appartient bien au même utilisateur que
le consentement (clé étrangère composite sur `collections (id, user_id)`, qui
existe déjà). Supprimer une collection la retire du partage.

### 2.5 `insurer_claims` et `insurer_claim_items` — les rapports de sinistre

`insurer_claims` : `id` (public), `consent_id`, `insurer_id`, `user_id`,
`loss_date` (date), `loss_type` (`fire`, `water`, `theft`, `other`),
`loss_note` (texte libre de l'assureur, 2 000 caractères au plus),
`insurer_ref` (n° de dossier de l'assureur, facultatif), `created_by_key_id`,
`created_at`.

`insurer_claim_items` : `claim_id`, `object_id` (FK, `on delete set null`),
`position`, `snapshot` (jsonb). Le snapshot contient le nom, la catégorie,
l'état, la quantité, les valeurs et leur source, la date d'enregistrement, et
les chemins des photos et des documents au moment du rapport (Q11).

### 2.6 `insurer_access_log` — le journal, visible par l'assuré

`id`, `created_at`, `insurer_id`, `key_id`, `consent_id` (nullable),
`user_id` (nullable : une requête qui ne vise aucun assuré, comme la liste,
n'en a pas), `action` (`list_policyholders`, `read_inventory`,
`create_claim`, `read_claim`, `read_claim_pdf`), `resource_id`,
`object_count`, `status_code`, `ip_hash` (SHA-256 salé de l'IP : jamais l'IP
en clair).

`GET /policyholders` écrit **une ligne par assuré listé**, pour que chacun
voie qu'il a été listé. Conservation : 3 ans (à confirmer, § 9), purgée par
le cron existant.

### 2.7 Limite de requêtes

Table `insurer_rate_windows (key_id, window_start, count)` et une fonction
`insurer_rate_hit(key_id uuid, max int) returns boolean`, qui incrémente le
compteur de la minute en une seule requête (`insert … on conflict do update
… returning count`). Une fenêtre fixe d'une minute suffit en v1. Pas de
nouveau service (pas de Redis). Les fenêtres de plus d'une heure sont
purgées par le cron.

### 2.8 Droits (RLS)

- RLS activée sur les sept tables. Aucun droit pour `anon`.
- `insurers`, `insurer_api_keys`, `insurer_rate_windows` : aucune policy.
  Accès par le seul `service_role`, depuis les routes du serveur.
- Pour `authenticated` (l'assuré), **lecture seule de ses lignes** :
  `insurer_consents`, `insurer_consent_collections`, `insurer_claims`,
  `insurer_claim_items` et `insurer_access_log` (`user_id = auth.uid()`).
  Il voit aussi le nom des assureurs actifs, par une vue
  `insurers_public (id, name)` sans `is_test`, ni e-mail, ni statut.
- **Toutes les écritures** (donner, modifier ou retirer un consentement)
  passent par les routes du site (§ 5). Elles vérifient la session, que les
  collections appartiennent à l'assuré, et écrivent avec `service_role`.
  Cela garde une seule logique, testée, au lieu de policies d'écriture
  dispersées.

## 3. Authentification des assureurs

1. En-tête `Authorization: Bearer tir_live_<prefix>_<secret>`.
2. Le serveur lit le préfixe, charge la clé (`revoked_at is null`) et son
   assureur (`status = 'active'`), puis compare le hachage en temps constant.
3. Si un élément ne va pas (en-tête absent, format faux, préfixe inconnu,
   hachage différent, clé révoquée, assureur suspendu), la réponse est la
   même : **401 `invalid_api_key`**, sans dire lequel. Ces refus sont tracés
   dans les journaux du serveur, sans la clé.
4. Limite : `insurer_rate_hit`. Au-delà, **429 `rate_limited`** avec
   l'en-tête `Retry-After`.
5. Une clé de test (`tir_test_`, assureur `is_test`) ne voit **que les
   comptes de démonstration** (§ 7), même si un vrai compte lui a donné son
   consentement. Une clé de démo qui fuit ne donne accès à rien de réel.

**Gestion au back-office** : page `backoffice.tiroir.app/admin/assureurs`
(garde Q8, une entrée dans `lib/adminNav.ts`). Elle permet de créer un
assureur, de le suspendre, de créer une clé (affichée une seule fois, avec un
bouton copier), de la révoquer, de régler sa limite, et de voir, par clé, la
date de dernier usage et le volume de requêtes. Le back-office ne montre
jamais les inventaires des assurés.

## 4. Routes (préfixe `/api/insurers/v1`)

Next.js, Pages Router, une route par fichier dans
`web/pages/api/insurers/v1/`, comme le reste du site. Toute la logique vit
dans `web/lib/insurersApi.ts` (sans dépendance à Next), pour être testée hors
de Next. Les réponses sont en JSON, les dates en ISO 8601, les montants en
nombres décimaux avec leur devise.

**Erreurs** : `{ "error": { "code": "…", "message": "…" } }`.

| Code HTTP | `code` | Quand |
| --- | --- | --- |
| 400 | `invalid_request` | paramètre ou corps invalide |
| 401 | `invalid_api_key` | § 3 |
| 403 | `consent_revoked` | l'assuré a coupé l'accès à cet assureur |
| 404 | `not_found` | assuré, rapport ou objet inconnu, ou hors du périmètre de cet assureur. Le même code pour les deux cas : ne rien révéler de ce qui existe ailleurs. |
| 422 | `objects_out_of_scope` | `POST /claims` avec un objet qui n'est pas (ou plus) dans le partage |
| 429 | `rate_limited` | |

### `GET /policyholders`

Les assurés au consentement **actif** pour cet assureur. Pagination par
curseur (`?cursor=…&limit=50`, 100 au plus).

```json
{
  "data": [{
    "id": "c2f1…",
    "display_name": "Atelier (démonstration)",
    "policy_ref": "HAB-123456",
    "consent_granted_at": "2026-12-12T10:04:00Z",
    "shared_collections": [{ "id": "9ab…", "name": "Atelier" }],
    "object_count": 6
  }],
  "next_cursor": null
}
```

### `GET /policyholders/{id}/inventory`

Les objets des collections partagées (et les objets sans collection si
l'assuré l'a coché), hors objets vendus ou donnés (Q4). Pagination par
curseur. Filtre facultatif `?collection_id=`.

```json
{
  "data": [{
    "id": "o-…",
    "name": "Scie à format",
    "category": "Machine à bois",
    "condition": "Bon état",
    "status": "owned",
    "quantity": 1,
    "estimated_value": {
      "amount": 4800, "currency": "EUR",
      "source": "owner",
      "owner_value": 4800, "tiroir_estimate": 4500,
      "estimated_at": "2026-03-02T09:00:00Z"
    },
    "purchase": null,
    "photos": [{ "url": "https://…signée…", "is_cover": true, "expires_at": "…" }],
    "attachments": [{ "name": "facture.pdf", "type": "facture", "url": "https://…", "expires_at": "…" }],
    "collection": { "id": "9ab…", "name": "Atelier" },
    "recorded_at": "2015-03-12T08:41:00Z"
  }],
  "next_cursor": "…",
  "disclaimer": "Les valeurs estimées sont un ordre de grandeur, pas une expertise."
}
```

- `category` et `condition` viennent de `objects.attributes` (`category`,
  `condition`). `recorded_at` est `objects.created_at`, la date
  d'enregistrement dans Tiroir.
- Photos (bucket `object-images`) et pièces jointes (bucket
  `object-documents`) : **URL signées de 15 minutes**, créées à chaque
  lecture. L'assureur ne reçoit jamais de lien permanent.
- `purchase` (`{ price, currency, date }`) seulement si l'assuré l'a permis
  (Q3).

### `POST /policyholders/{id}/claims`

```json
{
  "loss_date": "2026-12-01",
  "loss_type": "fire",
  "object_ids": ["o-…", "o-…"],
  "collection_id": null,
  "insurer_ref": "SIN-2026-0042",
  "loss_note": "Incendie de l'atelier"
}
```

- `object_ids` **ou** `collection_id` (une collection partagée : tous ses
  objets en font partie). Entre 1 et 500 objets.
- Tous les objets doivent être dans le partage à cet instant. Sinon,
  **422** avec la liste des identifiants refusés, et rien n'est créé.
- `loss_date` ne peut pas être dans le futur.
- Crée le rapport et ses lignes figées (Q11), écrit le journal, et envoie un
  e-mail à l'assuré : « <assureur> a créé un rapport de sinistre à partir de
  ton inventaire » (tutoiement, voir § 5).
- Réponse **201** avec le rapport (même forme que `GET /claims/{id}`).
- Idempotence : un en-tête `Idempotency-Key` facultatif. La même clé dans
  les 24 heures renvoie le même rapport.

### `GET /claims/{id}`

Le rapport en JSON. Il n'est lisible que si le consentement qui l'a créé est
toujours actif (Q5), sinon **403 `consent_revoked`**.

```json
{
  "id": "cl-…",
  "policyholder_id": "c2f1…",
  "insurer_ref": "SIN-2026-0042",
  "loss_date": "2026-12-01",
  "loss_type": "fire",
  "created_at": "…",
  "items": [{
    "object_id": "o-…",
    "name": "Scie à format", "category": "Machine à bois", "condition": "Bon état",
    "quantity": 1,
    "estimated_value": { "amount": 4800, "currency": "EUR", "source": "owner" },
    "recorded_at": "2015-03-12T08:41:00Z",
    "photos": [{ "url": "…", "expires_at": "…" }]
  }],
  "total_estimated_value": { "amount": 14800, "currency": "EUR" },
  "disclaimer": "Les valeurs estimées sont un ordre de grandeur, pas une expertise."
}
```

Si les objets ont des devises différentes, `total_estimated_value` devient
une liste, une ligne par devise. Pas de conversion.

### `GET /claims/{id}.pdf`

Le même rapport en PDF : une ligne par objet, avec sa photo de couverture,
son état, sa valeur estimée et sa date d'enregistrement, puis le total et la
mention **« L'estimation est un ordre de grandeur, pas une expertise »**, en
évidence en haut et en bas. La mise en page reprend l'exemple de la page
`/assureurs` (`web/pages/api/assureurs/exemple.pdf.ts`, PR de la page). Les
photos sont redimensionnées et converties en JPEG (Q10).

Technique : le fichier `[id].ts` reçoit `cl-….pdf` et lit l'extension.
Next 14 (Pages Router) n'a pas de segment `{id}.pdf` natif. Le tracing des
polices pdfkit s'ajoute dans `next.config.js`, comme pour les autres PDF.

## 5. Parcours de consentement (compte web de l'assuré)

Nouvelle page **`tiroir.app/mon-compte/assureurs`**, avec un lien depuis
« Mon compte ». Textes dans `design/i18n/site/`, en **tutoiement** : la page
s'adresse à tous les utilisateurs, offre gratuite comprise (règle tu/vous du
08/11/2026). Elle est traduite dans les quatre langues du site.

1. **Liste** : les assureurs avec qui je partage (nom, n° de contrat,
   collections, date), et un bouton « Partager avec un assureur ».
2. **Activer** :
   1. choisir l'assureur dans la liste des partenaires actifs ;
   2. saisir son n° de contrat (facultatif) et le nom transmis ;
   3. cocher les collections, une par une, avec « Objets sans collection »
      (Q2) et « Partager aussi les prix d'achat » (Q3), décochées par défaut ;
   4. lire le récapitulatif : ce que l'assureur verra (nom, catégorie, état,
      valeur estimée, photos, pièces jointes, date d'enregistrement), ce
      qu'il pourra faire (créer un rapport de sinistre, sans jamais modifier
      ton inventaire), et la possibilité de couper l'accès à tout moment ;
   5. cocher « J'accepte de partager ces données avec <assureur> » (case
      jamais pré-cochée), puis valider. La version du texte accepté est
      enregistrée.
3. **Modifier** les collections partagées : l'effet est immédiat. Ajouter
   une collection demande de confirmer à nouveau.
4. **Couper l'accès** : un bouton, une confirmation (« <assureur> ne pourra
   plus rien lire, y compris les rapports déjà créés »), effet immédiat. Un
   e-mail de confirmation est envoyé à l'assuré.
5. **Journal** : par assureur, chaque accès en clair, du plus récent au plus
   ancien. Par exemple « 12/12 à 10:04 — a consulté ton inventaire (6
   objets) » ou « a créé un rapport de sinistre ».
6. **Rapports** : la liste des rapports créés par chaque assureur, avec le
   PDF téléchargeable par l'assuré lui-même. Cette lecture n'est pas
   journalisée comme un accès de l'assureur.

Routes du site (session de l'assuré, `service_role` après vérification) :
`GET/POST /api/mon-compte/assureurs`,
`PATCH /api/mon-compte/assureurs/[consentId]` (collections, options),
`POST /api/mon-compte/assureurs/[consentId]/revoke`,
`GET /api/mon-compte/assureurs/[consentId]/log`,
`GET /api/mon-compte/assureurs/claims/[claimId].pdf`.

Ajouter `/mon-compte/assureurs` aux pages traduites
(`lib/localeRouting.ts`, `OWNER_PREFIXES`).

## 6. Sécurité, en bref

- Aucune donnée sans consentement **actif**, relu en base à chaque requête.
- Périmètre vérifié en SQL, jamais seulement dans le code d'affichage :
  chaque requête filtre par `consent.user_id`, par les collections du
  consentement et par l'assureur de la clé.
- Identifiants opaques par couple assureur–assuré. Les URL signées des
  photos et des documents expirent au bout de 15 minutes.
- Pas de CORS : l'API est faite pour des serveurs, pas pour un navigateur.
- Clés jamais en clair (ni en base, ni dans les journaux), révocables,
  limitées en débit.
- Journal visible par l'assuré, IP hachée.
- Aucune fonction IA appelée : les fiches de Torix (`knowledge.ts`) ne
  bougent pas. Le cerveau de Torix n'est pas concerné.

## 7. Démo

Un script, **`scripts/insurers-demo.mjs`**, lancé à la main sur la
**pré-prod** (jamais en prod sans ton accord). Il crée :

- l'assureur **« Assureur de démonstration »** (`is_test = true`) et une
  **clé de test** `tir_test_…`, affichée une seule fois dans le terminal ;
- un compte de démonstration **« atelier »**, marqué démo (colonne
  `profiles.is_demo`, à ajouter avec la migration, `default false`), avec une
  collection « Atelier » et les six machines à bois **fictives** de la page
  `/assureurs` (mêmes noms, valeurs et dates : `web/lib/insurers.ts`), des
  photos d'illustration, et le consentement actif pour l'assureur de démo ;
- un fichier `docs/api-assureurs/demo.http` (requêtes prêtes à rejouer :
  lister, lire l'inventaire, créer le rapport « incendie », télécharger le
  PDF), puis la révocation depuis le compte, pour montrer le 403.

Le script peut être relancé sans dommage : il retrouve ce qu'il a déjà créé.

## 8. Tests prévus

Vitest, dans `web/__tests__/`, sur le modèle des tests existants (logique
pure dans `lib/`, Supabase simulé). Ajouter des tests SQL des policies si la
pré-prod le permet.

**Clés et authentification** (`insurersAuth.test.ts`)
- format de clé, extraction du préfixe, hachage, comparaison en temps
  constant ;
- en-tête absent, mal formé, préfixe inconnu, mauvais secret, clé révoquée,
  assureur suspendu : chaque cas donne 401 `invalid_api_key`, avec le même
  corps de réponse ;
- la clé n'apparaît dans aucun journal ;
- limite : 61ᵉ requête de la minute refusée en 429 avec `Retry-After` ;
- une clé de test ne voit pas un vrai compte, même consentant.

**Consentement et périmètre** (`insurersScope.test.ts`)
- sans consentement, l'assuré n'apparaît pas dans `/policyholders` et son
  `id` donne 404 ;
- le consentement d'un assuré pour l'assureur A ne donne rien à l'assureur
  B (404) ;
- seules les collections cochées sont visibles. Une collection décochée
  disparaît à la requête suivante. Les objets sans collection n'apparaissent
  que si l'option est cochée ;
- objets vendus ou donnés absents. Prix d'achat absents sans l'option ;
- `POST /claims` avec un objet hors partage : 422, et rien n'est créé.

**Révocation** (`insurersRevocation.test.ts`)
- après révocation : `/policyholders` ne le liste plus,
  `/inventory` → 403 `consent_revoked`, `/claims/{id}` et `.pdf` → 403 ;
- nouveau consentement après révocation : nouvel identifiant, anciens
  rapports toujours illisibles.

**Rapports** (`insurersClaims.test.ts`)
- rapport figé : modifier l'objet après coup ne change pas le rapport ;
- total par devise, mention « ordre de grandeur » présente en JSON et dans
  le PDF ;
- idempotence ;
- le PDF se génère avec des photos JPEG, PNG, WebP et HEIC (Q10).

**Journal** (`insurersLog.test.ts`)
- chaque route réussie écrit sa ligne, avec la bonne action et le bon
  nombre d'objets. `/policyholders` écrit une ligne par assuré listé ;
- l'assuré ne lit que son journal (RLS).

**Contrat** : chaque réponse simulée est validée contre `openapi.yaml`, pour
que la doc et le code restent d'accord.

## 9. Livrables, une fois le plan validé

Une PR **`feat/api-assureurs`** :

1. la migration (§ 2), appliquée d'abord sur la pré-prod ;
2. `web/lib/insurersApi.ts`, `web/lib/insurersAuth.ts`, les routes
   `web/pages/api/insurers/v1/…` ;
3. la page `/mon-compte/assureurs`, ses routes et ses textes (4 langues) ;
4. la page `/admin/assureurs` du back-office ;
5. le PDF de rapport (pdfkit, et `sharp` si Q10 est validée) ;
6. les tests du § 8 ;
7. **`docs/api-assureurs/openapi.yaml`** (OpenAPI 3.1), plus une page
   lisible qu'on pourra donner aux assureurs ;
8. le script de démo (§ 7).

Ordre proposé : migration et authentification, inventaire, rapports et PDF,
parcours de l'assuré, back-office, démo. Chaque étape arrive avec ses tests.

Une fois l'API en ligne, la page `/assureurs` retire « Bientôt disponible »
(décision à part, après la démo).

## 10. Politique de confidentialité et CGU : changements nécessaires

Je n'ai **rien modifié**, comme demandé. Voici ce qu'il faudra ajouter
**avant** d'ouvrir le partage aux vrais comptes.

**Politique de confidentialité**
1. § 2 « Données collectées » : le consentement au partage avec un
   assureur (assureur choisi, n° de contrat, collections, date, version du
   texte accepté) et le journal des accès des assureurs.
2. § 3 « Utilisation des données » : une finalité « partager, à ta
   demande, ton inventaire avec ton assureur », avec sa **base légale : ton
   consentement** (RGPD, art. 6.1.a), retirable à tout moment, avec effet
   immédiat.
3. Les **destinataires** : l'assureur choisi devient destinataire des
   données partagées. Ce qu'il en fait ensuite (gestion du sinistre) relève
   de sa propre politique : il est **responsable de traitement** distinct.
   À dire clairement.
4. § 5 « Conservation » : la durée de conservation des consentements
   révoqués, des rapports de sinistre et du journal (proposition : 3 ans
   après la fin du partage, pour pouvoir prouver le consentement).
5. § 6 « Vos droits » : comment retirer son consentement (la page
   `/mon-compte/assureurs`), et le fait que retirer l'accès n'efface pas ce
   que l'assureur a déjà téléchargé.
6. § 8 « Services tiers » : ajouter **Resend** (e-mails), déjà utilisé mais
   absent de la liste.
7. La politique affirme aujourd'hui « nous ne vendons jamais vos données à
   des tiers ». Elle reste vraie, mais l'assureur paie Tiroir pour l'usage
   de l'API. Une phrase doit l'expliquer : l'assureur paie le service, pas
   les données, et rien ne part sans ton accord.

**CGU**
1. Un article « Partage avec un assureur » : fonctionnement, rôle de
   l'assuré (c'est lui qui déclenche le partage), effets de la révocation.
2. Sur les **valeurs estimées** : un ordre de grandeur, pas une expertise.
   Tiroir n'est pas responsable de l'indemnisation décidée par l'assureur.
3. Les rapports de sinistre créés par l'assureur à partir de l'inventaire.

**Hors des CGU grand public, à faire en parallèle** : un **contrat
assureur** (conditions d'accès à l'API, accord de traitement ou de
responsabilité, sécurité des clés, durée de conservation de son côté,
obligation de télécharger le rapport avant révocation, Q5). Il s'appuiera
sur ce plan, mais c'est un document juridique à part.

## 11. Autres questions ouvertes (sans effet sur le code de la v1)

- **Prévenir l'assureur** quand un assuré révoque l'accès : webhook en v2,
  ou rien (il le voit au 403) ?
- **Inviter ses assurés** : un lien ou un code fourni par l'assureur pour
  préremplir le parcours de partage. Probablement utile commercialement,
  hors v1.
- **Délégués à la protection des données** : faut-il une analyse d'impact
  (AIPD) ? Probablement pas pour un partage à l'initiative de la personne,
  mais à faire vérifier.
- **Mesure du temps gagné** (le tarif en dépend, et la page n'affiche aucun
  chiffre) : le journal permet de dater la création du rapport, mais le
  temps de règlement est chez l'assureur. Il faudra le mesurer avec le
  premier partenaire.
