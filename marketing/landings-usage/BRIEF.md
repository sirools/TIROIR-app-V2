# Brief pour Claude Code : une page d'entrée par cible sur tiroir.app

Rédigé le 5 décembre 2026, à la demande du fondateur, après la série de
flyers par usage (`marketing/flyers/`). Ce brief décrit le travail ; il ne
le fait pas. Rien n'est encore codé.

## Le besoin

Le fondateur va publier les visuels des flyers sur le compte Instagram de
Tiroir, une campagne par cible (brocanteur, mécano, crèche…), chacune
vers son public. Une personne qui clique doit arriver sur une page
**faite pour elle** : son image, sa question, ses mots. Pas onze sites :
**une seule page modèle, en marque blanche**, dont le visuel, le titre et
les textes changent selon la cible. Chaque cible a son adresse et son
suivi, pour comparer les campagnes dans le back-office.

## À lire avant de coder

- `CLAUDE.md` (racine) : design system, traductions, tutoiement et
  vouvoiement, adresses à donner au fondateur.
- `design/README.md`, `design/i18n/README.md` : couleurs et textes ne se
  décident que dans `design/tokens.json` et `design/i18n/`.
- `web/pages/index.tsx` et `web/components/home/` : la page d'accueil, dont
  la page modèle reprend les blocs.
- `web/lib/attribution.ts`, `web/components/SiteVisitTracker.tsx`,
  `web/pages/api/track.ts`, `web/pages/admin/marketing.tsx` : le suivi des
  sources, déjà en place.
- `marketing/flyers/personas.json`, `TEXTES-A-VALIDER.md` et surtout
  `VERIFICATIONS.md` : les textes de chaque cible et ce que l'app fait
  vraiment pour elle.

## Ce qu'il faut construire

### 1. Une page modèle, une adresse par cible

- Adresse : `https://tiroir.app/pour/<cible>` (exemple :
  `/pour/brocanteur`). Une page Next (Pages Router) `web/pages/pour/[cible].tsx`,
  générée statiquement (`getStaticPaths` + `getStaticProps`). Une cible
  inconnue renvoie la 404.
- Les langues du site : fr, en, es, de, comme le reste. Pas de portugais
  (il n'existe que dans l'app).
- `/pour` (sans cible) : une page qui liste les cibles, utile pour le lien
  de la bio Instagram. Facultatif : à confirmer avec le fondateur.

### 2. Le contenu de chaque page

De haut en bas, avec les blocs de la page d'accueil quand ils existent
(même grille, mêmes composants, mêmes styles) :

1. **En-tête** du site, inchangé.
2. **Héros de la cible** : son image (celle du flyer), sa question en
   titre, ses deux phrases où Tiroir parle à la première personne, et le
   bouton d'inscription.
3. **Les trois pictos** de la cible (verbe et ligne), comme sur le flyer.
4. **Le fonctionnement** : le bloc « une photo, et c'est rangé » de la page
   d'accueil (`PhotoSimple`), commun à toutes les cibles.
5. **Prix et questions** (`PricingFaq`) et **appel final** (`FinalCta`),
   communs.
6. **Pied de page**, inchangé.

À ne pas reprendre : `UluleInvite` (pas de cagnotte sur ces pages), les
blocs qui parlent d'autres publics (`ForPros`, `ForEveryone`, `Family`),
sauf si le fondateur en décide autrement.

### 3. Les textes

- **Seule source : `design/i18n/site/<langue>.json`**, dans une nouvelle
  section (par exemple `usages`), une entrée par cible : `meta` (titre et
  description de la page), `titre`, `texte`, `pictos` (verbe et ligne),
  texte du bouton. Puis `node design/generate.mjs` et
  `node scripts/i18n-check.mjs`. Jamais de texte en dur dans la page, jamais
  dans `web/locales` (fichiers générés).
- **Point de départ, en français : les textes des flyers**, mot pour mot
  (`marketing/flyers/personas.json`). Les flyers 1 et 2 sont validés ; les
  autres sont encore « à valider » (`TEXTES-A-VALIDER.md`) : demander au
  fondateur avant la mise en ligne.
- **Traductions en, es, de** : à écrire, en respectant le tutoiement de
  l'offre gratuite dans chaque langue (tú, du). Les signaler comme
  traductions à relire.
- **Règles du fondateur, pour toutes les langues** : jamais « IA »,
  « intelligence artificielle » ni « Torix » ; phrases courtes ; ne promettre
  que ce que l'app fait vraiment (vérifié dans le code) ; pas de cagnotte.

### 4. Les images

- Les images des flyers sont dans `marketing/flyers/images/<NN>-<cible>.jpg`.
  Les copier dans `web/public/usages/<cible>.jpg` et les servir avec
  `next/image` (formats modernes, tailles adaptées).
- Elles font 1024 × 576 px : suffisant pour le web en largeur moyenne, un
  peu juste en plein écran sur grand écran. Le héros ne doit pas les
  étirer au-delà de leur taille.
- Texte alternatif décrivant la scène, dans `design/i18n/site/`.

### 5. Le suivi, une ligne par cible dans le back-office

- Les liens des campagnes Instagram suivront ce modèle :
  `https://tiroir.app/pour/<cible>?utm_source=instagram&utm_medium=paid-social&utm_campaign=usage-<cible>`
  (`utm_medium=social` pour une publication non sponsorisée).
- **Problème à régler** : la page Marketing du back-office
  (`web/pages/admin/marketing.tsx`) regroupe visites et inscriptions **par
  source seulement**. Toutes les campagnes tomberaient dans une seule
  ligne « instagram ». Deux solutions, la première est préférable :
  1. Ajouter à la page Marketing un tableau **par campagne** (ou par
     première page vue, déjà gardée dans `Acquisition.landing`) : visites,
     inscriptions, comptes actifs, pour les 30 derniers jours. Vérifier
     d'abord que `site_pageviews` et `user_metadata.acq` gardent bien la
     campagne et la page ; sinon, les ajouter. Lecture seule, chiffres
     agrégés, comme le reste de la page.
  2. À défaut, mettre la cible dans la source
     (`utm_source=instagram-brocanteur`), comme les flyers
     (`flyer-brocanteur`). Rien à coder, mais la ligne « instagram »
     disparaît.
- La page Marketing est une page du back-office : sa garde d'accès reste
  celle d'aujourd'hui. Elle se consulte sur
  `https://backoffice.tiroir.app/admin/marketing`, jamais sur
  `tiroir.app/admin`.
- Le bouton d'inscription mène à `/inscription`. Les paramètres `utm_…` sont
  déjà gardés au premier passage (`attribution.ts`) : vérifier qu'une
  inscription faite après un passage par `/pour/<cible>` garde bien la
  campagne.

### 6. Référencement

- Titre et description propres à chaque cible, adresse canonique, liens
  entre langues (`localeLinks`, comme sur la page d'accueil).
- Pages indexables : leurs textes diffèrent assez de la page d'accueil. À
  confirmer avec le fondateur s'il les veut réservées aux campagnes
  (`noindex`).
- Les ajouter au plan du site s'il en existe un.

## Les cibles

| Cible | Adresse | Image | Points d'attention (voir `VERIFICATIONS.md`) |
| --- | --- | --- | --- |
| Brocanteur | `/pour/brocanteur` | `01-brocanteur.jpg` | textes validés |
| Réparateur | `/pour/reparateur` | `02-reparateur.jpg` | textes validés |
| Costumière | `/pour/costumiere` | `03-costumiere.jpg` | |
| Vidéaste | `/pour/videaste` | `04-videaste.jpg` | |
| Mécano | `/pour/mecano` | `05-mecano.jpg` | |
| Cuisinier | `/pour/cuisinier` | `06-cuisinier.jpg` | |
| Famille | `/pour/famille` | `07-famille.jpg` | titre qui n'est pas une question |
| Musicien | `/pour/musicien` | `08-musicien.jpg` | |
| Décoratrice | `/pour/decoratrice` | `09-decoratrice.jpg` | |
| Agriculteur | `/pour/agriculteur` | `10-agriculteur.jpg` | Tiroir n'est pas un registre d'élevage ; pas d'estimation de valeur promise |
| École et crèche | `/pour/ecole` | `11-ecole.jpg` | pas d'alerte de stock ; un compte par personne ; limite de 100 fiches gratuites |

Pour les cibles agriculteur et école, ne rien ajouter sur la page que le
flyer ne promet pas : relire `VERIFICATIONS.md` avant d'écrire le moindre
texte de plus.

## Critères de fin

- Les onze adresses s'ouvrent dans les quatre langues du site, et une
  cible inconnue renvoie la 404.
- Aucune couleur ni police hors de `design/tokens.json`, aucun texte hors de
  `design/i18n/`.
- `node design/generate.mjs` ne change plus rien, `node scripts/i18n-check.mjs`
  ne signale aucun trou, les tests de `web/` passent, `next build` passe.
- Une visite de `/pour/mecano?utm_source=instagram&utm_campaign=usage-mecano`
  puis une inscription apparaissent dans la page Marketing, sur la ligne
  de cette campagne.
- Une capture de chaque page, en mobile et en ordinateur, est montrée au
  fondateur avant toute mise en ligne.

## Ce qui reste au fondateur

- Valider les textes des flyers 3 à 11, qui deviennent ceux des pages.
- Décider si `/pour` (la liste des cibles) existe, et si les pages sont
  indexées.
- La mise en ligne : le travail se fait sur une branche ; rien ne part sur
  tiroir.app sans son accord.
