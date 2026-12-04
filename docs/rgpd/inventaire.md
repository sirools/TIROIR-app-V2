# Inventaire RGPD — Tiroir (étape 0)

État au 4 décembre 2026, établi en lisant le code et la configuration du
dépôt (branche de travail du chantier RGPD). Aucune modification de code
n'a été faite à cette étape. Les chemins sont relatifs à la racine du dépôt.

Légende :
- **Constaté** : lu dans le code.
- `[À COMPLÉTER PAR CLÉMENT]` : information qui n'est ni dans le code ni
  dans la configuration (compte fournisseur, contrat, réglage de console).
- `[À VÉRIFIER]` : le code ne permet pas de conclure.

---

## Résumé — ce qu'il faut retenir

1. **Fournisseurs de Torix en prod : Anthropic (Claude) et Google
   (Gemini, par l'API « développeur » `generativelanguage.googleapis.com`,
   pas Vertex AI).** Aucun OpenAI, aucun Firebase AI Logic en prod
   (seulement dans la build « hackathon », désactivée).
2. **Torix n'intervient ni dans les e-mails ni dans la mesure d'audience.**
   Les e-mails ont des textes fixes (`design/i18n/email/`, gabarits) ; la
   mesure d'audience est un compteur maison sans aucun modèle. Le « Torix »
   du back-office (`/admin/torix-lab`) répond à partir de fiches, sans
   modèle ni donnée d'utilisateur. Le brief part d'une hypothèse que le
   code ne confirme pas : à décrire tel quel dans la politique.
3. **Une mesure d'audience tourne sur toutes les pages sans consentement**
   (identifiant persistant en localStorage, user-agent complet, IP hachée),
   alors que la politique dit « aucun cookie … de tracking ».
4. **La politique (25 juin 2026) ne nomme ni Google, ni Stripe, ni Resend,
   ni Vercel, ni RevenueCat**, ne donne aucune base légale, aucun responsable
   de traitement identifié, et promet des choses que le code ne fait pas
   (purge des liens de partage à 90 jours, suppression « complète »).
5. **La suppression de compte n'existe que dans l'app mobile** et laisse
   des fichiers derrière elle (documents joints, photos de scènes,
   couvertures de collections), sans rien faire chez Stripe ni RevenueCat.
6. **Aucune durée de conservation n'est appliquée**, sauf pour la
   messagerie (12 mois) et les cohortes étudiantes.

---

## 1. Services tiers qui reçoivent des données personnelles

| Service | Rôle | Données transmises | Pays / région | Où (fichier) |
|---|---|---|---|---|
| **Supabase** (projet de prod) | Base de données, authentification (e-mail, mot de passe, OAuth), stockage des photos et documents, Edge Functions, pg_cron | Tout : compte, inventaire, photos, documents, journaux | Non indiquée dans le dépôt. Seul indice : un exemple de config de sauvegarde mentionne `eu-west-3` (Paris), `preprod/sauvegarde/.sauvegarde.env.exemple:8`. La politique affirme « Union Européenne ». `[À COMPLÉTER PAR CLÉMENT : région réelle du projet de prod]` | `web/lib/supabase.ts`, `supabase/functions/*`, `mobile/` |
| **Anthropic** (API Claude, `api.anthropic.com`) | Torix : analyse de photo, fiche, estimation, assistant | Photos (base64) et texte des fiches ; aucun e-mail ni identifiant de compte (pas de `metadata.user_id`) — détail § 2 | États-Unis par défaut ; aucun paramètre de région dans le code. `[À COMPLÉTER PAR CLÉMENT : offre souscrite, DPA, région de traitement]` | `supabase/functions/{chat-turn,describe-object,detect-scene,estimate-value,assistant-chat}` |
| **Anthropic — recherche web** (outil `web_search` de l'API) | Estimation de valeur | Le texte de la fiche (titre, marque, modèle, catégorie, couleur, état, description) sert à formuler des requêtes de recherche exécutées par Anthropic | Hors UE `[À VÉRIFIER : sous-traitant de recherche d'Anthropic]` | `supabase/functions/estimate-value/index.ts:131-210` |
| **Google — API Gemini « développeur »** (`generativelanguage.googleapis.com`, modèle `gemini-2.5-flash-image`) | Torix : photo embellie (fond uni), vignettes de scène | La photo de l'objet (base64) ; en mode « generate », titre et catégorie | Non garanti UE (API mondiale). `[À COMPLÉTER PAR CLÉMENT : la clé est-elle sur un compte facturé ? voir § 2.3]` | `supabase/functions/enhance-object-photo/index.ts:150`, `scene-thumbnail/index.ts:150` |
| **Google Cloud Text-to-Speech** | Torix Voix : paroles du fondateur en MP3 | Texte saisi par le fondateur ; **aucune donnée d'utilisateur** | `[À VÉRIFIER]` | `web/pages/api/torix/voix.ts:24`, `web/lib/googleServiceAccount.ts` |
| **Google Fonts** (`fonts.googleapis.com`, `fonts.gstatic.com`) | Police Inter du site | Adresse IP et navigateur de **chaque visiteur**, sans consentement | États-Unis | `web/pages/_document.tsx:15-26` |
| **Google — Firebase AI Logic, App Check, reCAPTCHA Enterprise** | Fiche express (build « hackathon » seulement) | Photo, nom et description de l'objet | Hors UE | `web/lib/hybridAI/firebase.ts`, `web.ts:55` ; page en 404 hors `NEXT_PUBLIC_HACKATHON_BUILD=true` (`web/pages/fiche-express.tsx:20`) |
| **Resend** (`api.resend.com`) | Envoi des e-mails (présentation J+3, partage, messagerie, campagne Ulule) ; suivi des ouvertures et clics (pixel, liens) renvoyé par webhook | Adresse e-mail, prénom/pseudo, contenu de l'e-mail ; événements d'ouverture et de clic | `[À COMPLÉTER PAR CLÉMENT : région du compte Resend, DPA]` (société américaine) | `supabase/functions/send-lifecycle-emails/index.ts:79`, `create-share-link/index.ts:222`, `web/lib/ululeServer.ts:37`, `web/lib/messagingServer.ts:252,363,428,479`, webhook `supabase/functions/resend-webhook/` |
| **Supabase Auth — e-mails** | Réinitialisation du mot de passe, codes de connexion | Adresse e-mail | Fournisseur SMTP non configuré dans le dépôt `[À COMPLÉTER PAR CLÉMENT]` | `web/pages/mot-de-passe-oublie.tsx:24`, `web/pages/etudiants/index.tsx:75` |
| **Stripe** (`api.stripe.com`, Checkout hébergé) | Paiements web, abonnements, factures, portail client | E-mail, identifiant utilisateur (`metadata.user_id`, `client_reference_id`), adresse et numéro de TVA (pro/business), données de carte (saisies chez Stripe) | Stripe Payments Europe (Irlande) pour l'UE, transferts vers les États-Unis `[À COMPLÉTER PAR CLÉMENT : entité contractante]` | `web/lib/stripe/api.ts:38`, `web/pages/api/stripe/*`, `web/lib/stripe/orgBilling.ts`, `proInvoice.ts` |
| **RevenueCat** | Achats intégrés iOS/Android | Identifiant utilisateur Supabase (`Purchases.logIn`), produit, transaction | États-Unis | `mobile/app/_layout.tsx:22,38` ; webhook `supabase/functions/revenuecat-webhook/` |
| **Apple App Store / Google Play** | Distribution, paiement intégré | Gérées par les stores (via RevenueCat) | — | — |
| **Connexion Google / Apple** | OAuth via Supabase Auth | Identité OAuth (e-mail, nom) | — | `web/pages/login.tsx:85`, `web/pages/inscription.tsx:90`, `mobile/src/features/auth/socialAuth.ts` |
| **Vercel** | Hébergement du site et des API Next.js, cron | Toutes les requêtes du site (IP, journaux) | Région non fixée dans `web/vercel.json` `[À COMPLÉTER PAR CLÉMENT : région des fonctions, DPA]` | `web/vercel.json`, `web/next.config.js` |
| **Ulule** | Campagne de financement | Aucune donnée envoyée (lecture publique du montant collecté). Données **reçues** : import CSV manuel des contributeurs (nom, e-mail, montant) | — | `web/lib/ululeProgress.ts:13`, `web/lib/ululeServer.ts:189-265` |
| **Le Bon Coin** | Aide à la mise en vente | **Aucun pont ni API** : texte mis en forme et lien vers le dépôt d'annonce (`web/lib/listing.ts:5`) | — | `web/components/listing/ListingPanel.tsx:83` |
| **Cloudflare (cdnjs)** — app mobile | Lecteur PDF (pdf.js) des documents joints | IP de l'utilisateur ; le document reste chez Supabase | — | `mobile/src/components/DocumentViewer.tsx:39-41` |
| **Sauvegarde maison** | `pg_dump` chiffré de la base de prod vers le NAS du fondateur | Toute la base (pas les fichiers) | France `[À COMPLÉTER PAR CLÉMENT : confirmer]` | `preprod/sauvegarde/sauvegarde-base.sh`, `README.md` |

**Absents du code (vérifié)** : Google Analytics/Tag Manager, pixels Meta
et TikTok, Plausible, PostHog, Sentry, Hotjar, Vercel Analytics/Speed
Insights, OpenAI, Vertex AI, notifications push.

**Hors périmètre produit** : `agents/` (équipe CrewAI lancée à la main par
le fondateur, modèles Anthropic) travaille sur des fichiers du dépôt et
des chiffres agrégés, pas sur des données d'utilisateurs.

---

## 2. Appels à Torix (modèles d'IA)

Tous les appels partent **à la demande de l'utilisateur** (un bouton dans
l'app ou l'atelier étudiant). **Aucun appel automatique** (cron, trigger)
n'existe aujourd'hui. Chaque appel est journalisé dans `ai_usage`
(`user_id`, fonction, modèle, jetons, coût, identifiant d'objet/scène).

### 2.1 Tableau

| Fonction | Fournisseur / modèle | Données envoyées | Déclenchement |
|---|---|---|---|
| `chat-turn` — ajout d'objet par photo | Anthropic `claude-haiku-4-5-20251001` | Toutes les photos du brouillon (base64) + note libre de l'utilisateur (≤ 500 car.) | Utilisateur (app ; atelier étudiant web) |
| `describe-object` — fiche | Anthropic `claude-haiku-4-5` | Jusqu'à 3 photos + titre, attributs (dont n° de série éventuel), quantité, emplacement, date d'achat | Utilisateur |
| `detect-scene` — analyse d'une pièce | Anthropic `claude-haiku-4-5` (gratuit), `claude-sonnet-5` (premium), `claude-opus-5` (pro) | Une photo de scène (base64) | Utilisateur |
| `estimate-value` — estimation | Anthropic `claude-sonnet-4-6` + outil de recherche web | Texte seul : titre, marque, modèle, catégorie, couleur, état, description. Sert à des recherches web (Le Bon Coin, Vinted, eBay…) | Utilisateur |
| `assistant-chat` — assistant | Anthropic `claude-haiku-4-5-20251001` | Question (≤ 500 car.), 6 derniers échanges, objets correspondants (titre, emplacement, statut) | Utilisateur (accès restreint par drapeau) |
| `enhance-object-photo` — photo embellie | Google `gemini-2.5-flash-image` | La photo stockée (base64) | Utilisateur |
| `scene-thumbnail` — vignettes | Google `gemini-2.5-flash-image` | Recadrage de la photo de scène, ou texte seul (titre, catégorie) | Utilisateur |

Jamais envoyés à un modèle (constaté) : documents joints (factures,
notices, assurances), adresse e-mail, nom, identifiant de compte.

À noter : les photos d'une **scène** (une pièce entière) peuvent montrer
des personnes, des visages, des documents ou l'intérieur du domicile.

### 2.2 Anthropic — réutilisation pour l'entraînement

Le code appelle l'API commerciale (clé `ANTHROPIC_API_KEY`). Selon les
conditions commerciales d'Anthropic, les contenus envoyés par l'API ne
servent pas à entraîner ses modèles et sont conservés un temps limité.
Le code ne pose aucun en-tête de non-conservation (« zero data retention »),
qui relève d'un accord séparé.
`[À COMPLÉTER PAR CLÉMENT : confirmer l'offre (API commerciale, pas un
compte grand public), la durée de conservation applicable et la
signature du DPA]`.

### 2.3 Google Gemini — point d'attention

Les deux fonctions utilisent l'API Gemini « développeur » (AI Studio),
clé passée dans l'URL, **pas Vertex AI**. Selon les conditions de cette
API, **sur l'offre gratuite Google peut utiliser les contenus pour
améliorer ses produits** (y compris par relecture humaine) ; sur un compte
facturé (« paid services »), non. Le code ne permet pas de savoir lequel
est utilisé.
`[À COMPLÉTER PAR CLÉMENT : la clé GEMINI_API_KEY est-elle rattachée à un
projet Google Cloud avec facturation activée ?]` Si ce n'est pas le cas,
c'est **bloquant** : les photos des utilisateurs pourraient servir à
Google, ce qui contredit la landing et le futur principe « jamais transmis
à un fournisseur pour qu'il entraîne ses modèles ». Pour garantir un
traitement en UE, il faudrait passer par Vertex AI avec une région
européenne.

### 2.4 Mémoire collective, entraînement

Aucun jeu de données d'entraînement n'existe dans le code. La « mémoire
collective des estimations » et l'usage des corrections comme données
d'entraînement ne sont que des projets (`strategie/torix-et-tiroir.md`,
phases 0 et 2).

---

## 3. Torix pour les e-mails et la mesure d'audience

**Constaté : aucun.**

- **E-mails** : textes fixes, générés depuis `design/i18n/email/` et
  `marketing/emails/gabarits/`. Destinataires choisis par requête SQL
  (`claim_lifecycle_recipients`, `ulule_next_recipients`), sans modèle.
  Seul lien avec Torix : la page d'admin de la campagne Ulule est protégée
  par la garde « propriétaire de Torix » (`web/pages/api/admin/ulule.ts:13`).
- **Mesure d'audience** : compteur maison (§ 4), lu par `/admin` et
  `/admin/marketing` sous forme de totaux, sans modèle
  (`web/pages/admin/marketing.tsx:1-4`).
- **Torix Lab** (`/admin/torix-lab`, `/api/torix/ask`) : réponses tirées
  de fiches (`web/components/torix/knowledge.ts`, `savoir.md`), aucun
  modèle, aucune donnée d'utilisateur, réservé au propriétaire.
- **Torix Voix** : la reconnaissance vocale du navigateur
  (`webkitSpeechRecognition`, `web/components/torix/voice.ts`) envoie en
  pratique l'audio aux serveurs de Google sous Chrome, contrairement à ce
  que dit un commentaire du code. Ne concerne que le fondateur.

→ Si le projet est de faire intervenir Torix dans les e-mails ou les
statistiques, c'est un **nouveau traitement**, à décrire avant d'être codé.

---

## 4. Cookies, stockage local et scripts tiers du site

### 4.1 Cookies

| Nom | Finalité | Durée | Essentiel ? | Où |
|---|---|---|---|---|
| `sb-<ref>-auth-token` (+ `-code-verifier` pendant OAuth) | Session de connexion Supabase | Défaut de la bibliothèque | Oui | `web/lib/supabase.ts:11-18` |
| `tiroir_share_<slug>` | Accès à un partage protégé | 7 jours, httpOnly | Oui | `web/pages/api/shares/verify.ts:52,87`, `web/lib/shareAuth.ts:5-6` |
| `tiroir_share_enchere_<token>` | Accès à une enchère protégée | 7 jours, httpOnly | Oui | `web/pages/api/auctions/[token].ts:45` |
| `tiroir_fil_<threadId>` | Accès invité à une conversation | 7 jours, httpOnly | Oui | `web/pages/messages/[id].tsx:61` |
| `NEXT_LOCALE` | Langue choisie dans le pied de page | 1 an | Oui (demandé par l'utilisateur) | `web/components/layout/FooterTiroirWeb.tsx:131` |
| `share_debug` | Reste de débogage, sans fonction | 5 min, non httpOnly | **Non — à supprimer** | `web/pages/api/shares/verify.ts:59,94` |

### 4.2 localStorage / sessionStorage

| Clé | Finalité | Essentiel ? | Où |
|---|---|---|---|
| `tiroir_visitor_id` | UUID de visiteur, gardé indéfiniment, envoyé à chaque page vue | **Non (mesure d'audience)** | `web/components/SiteVisitTracker.tsx:7-16` |
| `tiroir_first_touch` | Source de la première visite (utm, référent, page d'arrivée), recopiée dans le compte à l'inscription (`user_metadata.acq`) | **Non (attribution marketing)** | `web/components/SiteVisitTracker.tsx:24-62`, `web/pages/inscription.tsx:65` |
| `tiroir.collections.sort` | Préférence de tri | Oui (fonctionnel) | `web/pages/mes-collections/index.tsx:23` |
| `tiroir.ficheExpress.drafts` | Brouillons photo (build hackathon) | Oui (fonctionnel) | `web/lib/hybridAI/drafts.ts:55` |
| `tiroir_ulule_toast_dismissed` (session) | Bandeau Ulule fermé | Oui | `web/components/UluleInvite.tsx:10` |
| `tiroir.persona.later` (session) | « Plus tard » sur la question de profil | Oui | `web/pages/accueil.tsx:57` |
| `tiroir:credits-before` (session) | Solde avant achat | Oui | `web/pages/credits.tsx:38` |
| Clés admin (`tiroir.admin.sim.v1`, `torix-awake-until`, `torix-voix:*`) | Back-office | — | `web/pages/admin*.tsx` |

### 4.3 Scripts et ressources tiers

- **Google Fonts** sur toutes les pages (`web/pages/_document.tsx:15-26`) :
  non essentiel sous cette forme, à héberger sur le site.
- Firebase / reCAPTCHA : build hackathon seulement.
- Aucun autre script, iframe ou pixel tiers. Stripe n'est utilisé que côté
  serveur et par redirection.

### 4.4 Mesure d'audience maison

- `web/components/SiteVisitTracker.tsx`, monté sur toutes les pages
  (`web/pages/_app.tsx:17`) **sans aucune vérification de consentement** ;
  envoie `{chemin complet avec paramètres, référent, visitor_id}` à
  `/api/track`.
- `web/pages/api/track.ts` enregistre dans `site_pageviews` : chemin,
  référent, **user-agent complet**, `sha256(sel + IP)`, `visitor_id`,
  source. Le sel retombe sur la clé de service, puis sur la constante
  `'tiroir'` si `ANALYTICS_SALT` manque.
- Le chemin complet peut contenir des jetons : `/s/<jeton>` (partages),
  `/desinscription?t=<jeton>` (désinscription).
- **Aucune purge** de `site_pageviews`.
- Aucun bandeau de consentement n'existe.

### 4.5 Autres collectes d'IP ou de navigateur

- `waitlist` et `beta_signups` : **IP en clair**, user-agent, référent,
  `marketing_consent` jamais lu (`web/pages/api/waitlist.ts:57-71`,
  `web/pages/api/subscribe.ts:45-59`). Aucune page n'appelle plus ces API ;
  les tables ne sont créées par aucune migration
  `[À VÉRIFIER : existent-elles en prod, et que contiennent-elles ?]`.
- `link_clicks` (liens d'ambassadeurs Ulule) : user-agent et référent
  (`web/pages/u/[slug].tsx:29-33`).
- Messagerie : empreinte HMAC de l'IP (`thread_messages.ip_hash`).

---

## 5. Durées de conservation réelles

| Donnée | Durée réelle (code) | Promesse actuelle |
|---|---|---|
| Compte, objets, photos, collections | Tant que le compte existe | Idem |
| Documents joints (`object-documents`) | Tant que le compte existe ; **restent après suppression du compte** (fichiers) | « tout est effacé » |
| Photos de scènes (`{uid}/scenes/`), couvertures (`{uid}/collections/`) | **Restent après suppression du compte** (fichiers) | « tout est effacé » |
| Brouillons IA (`ai_drafts`, photos) | Expirent logiquement à 24 h mais **jamais supprimés** (`supabase/migrations/*discard_draft.sql:36-38`) | — |
| Analyses de scène (`scene_analyses`) | **Aucune purge** (`*scene_analyses.sql:22-26`) | — |
| Liens de partage | Expiration au choix (7/30/90 jours ou **jamais**, défaut : jamais) ; vérifiée à la lecture ; **aucune suppression automatique** | « supprimés automatiquement après 90 jours » |
| Messagerie (fils, messages) | 12 mois après le dernier message ; 30 jours si jamais distribué (pg_cron `messagerie-conservation`) | 12 mois (textes du site) — conforme |
| Comptes étudiants | Supprimés à la fin de la promotion (cron Vercel), **mais la fonction SQL appelée n'est que dans un brouillon** non appliqué `[À VÉRIFIER]` | Effacement à la fin de la promotion |
| `site_pageviews`, `activity_log`, `ai_usage`, `email_sends` (dont ouvertures/clics), `link_clicks`, `ulule_*`, `waitlist`, `beta_signups`, `conversations`/`messages` de l'assistant | **Indéfinie** (sauf cascade à la suppression du compte pour celles liées à un compte) | — |
| Journaux des Edge Functions (contiennent des identifiants utilisateur) | Durée de Supabase `[À COMPLÉTER PAR CLÉMENT : forfait]` | — |
| Factures | Chez Stripe uniquement ; `stripe_credit_purchases` (e-mail) et `checkout_consents` gardés après suppression du compte (`user_id` mis à NULL), volontairement (« pièce comptable ») | Rien n'est dit (10 ans à annoncer) |
| Sauvegardes | `pg_dump` chiffré sur le NAS du fondateur, 30 fichiers gardés (≈ 30 jours si quotidien) ; fichiers non sauvegardés ; suppressions de compte non propagées. PITR / sauvegardes Supabase : `[À COMPLÉTER PAR CLÉMENT]` | Rien n'est dit |

### Suppression de compte (`supabase/functions/delete-account/index.ts`)

- Appelée **seulement par l'app mobile** (`mobile/app/(app)/settings.tsx:132`).
  Aucun équivalent sur le site.
- Supprime : photos d'objets et de brouillons (et zooms), avatars ; lignes
  `share_links`, `object_images`, `ai_draft_images`, `ai_drafts`,
  `objects`, `collections`, `drawers`, `profiles` ; puis l'utilisateur
  Auth, ce qui supprime en cascade toutes les tables liées à
  `auth.users ON DELETE CASCADE` (dont `scene_analyses`, `object_documents`,
  `ai_usage`, `email_sends`, `email_preferences`, conversations, enchères).
- **Ne supprime pas** : les fichiers du bucket `object-documents`, les
  fichiers `{uid}/scenes/*` et `{uid}/collections/*` ; rien chez Stripe
  (client, abonnement en cours non annulé), RevenueCat ou Resend.
- Les erreurs des suppressions sont ignorées ; si la suppression Auth
  échoue, les données sont déjà parties.
- Effet de bord : supprimer un compte efface ses enchères et donc les
  fils de discussion des acheteurs.

### Export des données

**Aucun export complet n'existe** (le droit à la portabilité est pourtant
annoncé). Seuls existent les exports CSV/PDF d'un lien de partage.

### Consentements existants

- Aucune colonne d'opt-in pour les utilisateurs de l'app. L'e-mail de
  présentation (J+3, pg_cron horaire) part à **tout compte confirmé non
  désinscrit** : modèle opt-out. Il est de nature promotionnelle → selon
  le tableau du brief, il doit passer en opt-in.
- Désinscription : lien à jeton + en-têtes `List-Unsubscribe` en un clic
  (`web/pages/desinscription.tsx`, RPC `unsubscribe_by_token`). Les
  contributeurs Ulule importés n'ont qu'un `mailto:` de désinscription.
- `checkout_consents` : renonciation au droit de rétractation lors du
  paiement Stripe (version `2026-11-08`) — sans rapport avec la table
  `consents` à créer.

---

## 6. Écarts avec `/privacy`, `/cgu` et la landing

Sources : `web/components/legal/privacy/FrBody.tsx` (daté du 25 juin 2026,
`web/components/legal/privacy/index.ts:11`), `web/components/legal/cgu/FrBody.tsx`
(1er juillet 2026), `design/i18n/site/fr.json` (landing, FAQ). Copie à part
dans l'app : `mobile/app/privacy.tsx`.

| # | Texte actuel | Réalité du code | Gravité |
|---|---|---|---|
| 1 | Politique : responsable « TiROiR », aucune identité | Entreprise individuelle (`web/lib/offers.ts:24`) ; identité dans des variables vides (`web/.env.example:47-49`) `[À COMPLÉTER PAR CLÉMENT : nom, adresse, SIRET]` | Haute |
| 2 | Politique : aucune base légale | — | Haute |
| 3 | Politique : sous-traitants = Supabase, Anthropic, Expo | Manquent Google (Gemini, Fonts), Stripe, Resend, Vercel, RevenueCat ; Expo n'est pas un sous-traitant (bibliothèque) | Haute |
| 4 | Politique : « Supabase (Union Européenne) », aucun transfert mentionné | Anthropic, Google, Stripe, Resend, RevenueCat : transferts hors UE probables, non décrits | Haute |
| 5 | Politique : « uniquement des cookies techniques… aucun cookie de tracking » ; « données de navigation anonymisées » | Identifiant de visiteur persistant + user-agent + IP hachée, sans consentement ; Google Fonts ; attribution recopiée dans le compte (non anonyme) | Haute |
| 6 | Landing : « rien n'est … utilisé pour entraîner des modèles » | Vrai pour Anthropic ; **incertain pour Gemini** (§ 2.3) | Haute (à confirmer) |
| 7 | Landing : « Supprimer ton compte efface tout, immédiatement » | Documents joints, photos de scènes et couvertures restent ; rien chez Stripe/RevenueCat ; aucune suppression depuis le site | Haute |
| 8 | Politique : suppression « en nous contactant par e-mail » ; CGU : « depuis l'application ou à support@tiroir.app » | Bouton dans l'app mobile seulement ; les trois textes se contredisent | Moyenne |
| 9 | Politique : liens expirés « supprimés après 90 jours » | Aucune purge ; expiration par défaut : jamais | Moyenne |
| 10 | Politique : droit à la portabilité | Aucun export | Moyenne |
| 11 | Politique : manquent limitation, retrait du consentement, directives post-mortem, réclamation CNIL, durées, version | — | Moyenne |
| 12 | Politique et CGU : 13 ans minimum | Brief : 15 ans ; rien sur la page d'inscription | Moyenne |
| 13 | Politique : finalités = fonctionnement, IA, partage, e-mails essentiels | E-mail de présentation promotionnel en opt-out, campagne Ulule, mesure d'audience, attribution : non décrits | Moyenne |
| 14 | Politique : « images chiffrées au repos et en transit » | Chiffrement assuré par l'infrastructure (Supabase/AWS) — vrai si confirmé, rien dans le code `[À VÉRIFIER]` | Basse |
| 15 | Politique : « l'IA (traitement à la demande uniquement) » ; app : « traitement **local** à votre requête » | À la demande : vrai. « Local » (app) : **faux**, les photos partent chez Anthropic/Google | Moyenne |
| 16 | CGU : Torix et les fournisseurs d'IA ne sont pas nommés | — | Basse |
| 17 | Inscription : seul le lien CGU sous le bouton ; mot de passe de 6 caractères minimum (8 au changement) ; profils « Santé » proposés | Brief : CGU + politique, 12 caractères, pas de profils Santé | Moyenne (PR 1) |
| 18 | Adresses de contact : `privacy@`, `support@`, `hello@`, `partage@`, `clement@`, `bonjour@tiroir.app` | Existence des boîtes non vérifiable depuis le code `[À COMPLÉTER PAR CLÉMENT : lesquelles reçoivent vraiment du courrier ?]`. L'adresse Gmail personnelle du fondateur figure dans le texte « Tiroir Business » de l'app (`design/i18n/app/*.json`, clé `proBilling`) | Basse |
| 19 | Aucune page de mentions légales | Ni éditeur, ni directeur de publication, ni hébergeur | Haute (obligation LCEN) |

### Hypothèses du brief que le code ne confirme pas

- **Torix dans les e-mails et la mesure d'audience** : aucun (§ 3).
- **Champ « histoire » des objets** : n'existe dans aucune migration.
- **Collections partagées en famille** : seulement en brouillon V4
  (`v4/supabase/drafts/0001_drawer_members.sql`) ; aujourd'hui, le partage
  passe par des liens.
- **Torix étendu (analyses automatiques)** : n'existe pas encore ; tout
  est à la demande. La table `consents` pourra donc encadrer cette
  finalité avant qu'elle soit codée.

---

## 7. Questions pour Clément avant la suite

1. Région du projet Supabase de prod, et forfait (durée des journaux,
   PITR).
2. `GEMINI_API_KEY` : projet Google Cloud avec facturation activée ? Sinon,
   faut-il couper ces deux fonctions, ou passer à Vertex AI (région UE) ?
3. Offre Anthropic et DPA signé ?
4. Identité légale pour les mentions légales et la politique : nom,
   adresse de l'EI, SIRET, numéro de TVA, directeur de publication.
5. Boîtes e-mail qui existent vraiment (`privacy@`, `support@`, `hello@`).
6. L'e-mail de présentation à J+3 : à classer en « e-mail d'actualité »
   (donc opt-in, ce qui le coupe pour les comptes qui n'ont pas répondu) ?
7. Les tables `waitlist` et `beta_signups` existent-elles en prod ? Si
   oui : supprimer les IP en clair, ou supprimer les tables ?
8. Faut-il garder la mesure d'audience maison (soumise à consentement),
   ou la rendre exemptée au sens de la CNIL (sans identifiant persistant,
   sans user-agent complet, durée limitée) ? La seconde voie évite un
   bandeau pour les visiteurs.

---

## 8. Décisions de Clément

- **4 déc. 2026 — mesure d'audience** : la rendre exemptée de consentement
  au sens de la CNIL, sans bannière pour les visiteurs (plus d'identifiant
  persistant ni de user-agent complet, durée de conservation limitée). À
  faire avec les contrôles côté serveur (PR 2).
- **4 déc. 2026 — amélioration de Torix** : opt-in, désactivé par défaut
  (brief du chantier).
