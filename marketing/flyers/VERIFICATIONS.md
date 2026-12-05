# Ce que j'ai vérifié, ce que j'ai supposé, où j'ai hésité

Relevé fait le 4 décembre 2026 sur la branche de travail.

## Vérifié dans le code

| Promesse du flyer | Où je l'ai vue |
| --- | --- |
| « Prends en photo… je les range » : une photo produit la fiche (nom, catégorie, état), l'objet va dans une collection | landing `home.photo` (`design/i18n/site/fr.json`), écran de dépôt de l'app (`uploading.stepSheetSub`), table `objects` (`supabase/migrations/20260622214224_inventory.sql`) |
| « Je les retrouve pour toi » : recherche dans l'inventaire, emplacement compris | `mobile/app/(app)/search.tsx` (`search.matchLocation = Lieu`), recherche approchée `supabase/migrations/20260702001230_search_objects_fuzzy.sql` |
| « Tu sais où est chaque objet / sur quel portant / dans quel carton » : champ « Emplacement exact », sur plusieurs niveaux (« Garage, étagère du haut ») | colonne `location_note`, `mobile/app/(app)/objects/edit/[id].tsx`, textes `object.locationSheet.*` |
| « Je te dis ce qu’ils valent » : estimation fondée sur des annonces comparables | `supabase/functions/estimate-value/index.ts` ; ouverte à l'offre gratuite, sur le quota mensuel (`spendAi`, `_shared/aiSpend.ts`) |
| « Vendre / Revendre » : statut « Vendu » et prix de vente | statut `sold`, colonne `sold_price`, texte `object.value.salePrice` |
| « Je garde la trace de qui les a empruntés / ce que tu prêtes / quand il revient » : statut « Prêté », « Prêté à », « Date de retour » | `mobile/app/(app)/objects/[id].tsx` (`LoanCard`, `loaned_to`, `loan_return_date`), pas réservé à Premium |
| « Je garde leurs factures » : documents joints, type « Facture » | `mobile/src/components/DocumentsSection.tsx`, `documents.typeFacture`, pas réservé à Premium |
| « Un lien privé, protégé par mot de passe », lecture seule | `supabase/functions/create-share-link/index.ts` (`password_protected`), `mobile/src/components/SharePanel.tsx`, pas réservé à Premium |
| « Je garde leur histoire » (famille) : ce qu'on écrit sur la fiche | champ `description` ; la landing présente l'usage ainsi (`home.family.steps`) |
| « Gratuit » : inscription sans carte bancaire | landing (`home.photo.reassure`, `pricing.plans.free`) |
| Suivi par flyer : les paramètres `utm_…` sont lus au premier passage, rattachés au compte à l'inscription, et comptés à chaque visite | `web/lib/attribution.ts`, `web/components/SiteVisitTracker.tsx` (dans `_app.tsx`), `web/pages/api/track.ts` |
| Format : les flyers existants sont des A6 portrait, imprimés par 4 sur A4 avec traits de coupe, QR vers `tiroir.app/inscription` | Figma « Tiroir V2 — MVP essentiel », section « Flyers — planches A4 à imprimer » (format seulement : ni mise en page ni visuel repris) |
| Couleurs et police | `design/tokens.json`, lu directement par `build.py` : beige-2 `#FFF8EF` (fond), beige `#FFF4E6`, encre `#121212`, gris `#5b5b5b`, orange `#F26900`, police Inter |

Aucun texte ne contient « IA », « intelligence artificielle » ni « Torix ».
Aucun ne parle de la cagnotte. Tout est au tutoiement.

## Flyer 10, agriculteur (ajouté le 5 décembre 2026)

Rien dans le code ne parle d'animaux, d'élevage ni d'agriculture : Tiroir
est un inventaire d'**objets**. Le flyer ne promet donc que ce que les
champs génériques font, pour une bête comme pour un objet :

| Promesse | Où je l'ai vue |
| --- | --- |
| « Je les répertorie », « la bête a sa fiche » | une fiche par photo, table `objects` (nom, catégorie, description, photos) |
| « Tes poules en lot, sur une seule fiche » | `objects.quantity` (`supabase/migrations/20260806185511_object_quantity.sql`) : « 6 chaises identiques = une fiche » |
| « Dans quel pré est chacune » | champ « Emplacement exact » (`location_note`), texte libre |
| « Papiers et factures du véto » | documents joints, type « Facture » ou « Autre » (`DocumentsSection.tsx`) |

Ce que l'app **ne fait pas** pour un troupeau, et que le flyer ne dit pas :
- **pas de champ pour le numéro d'identification** (boucle, puce, SIRE) : il
  irait dans la description, à la main ;
- **pas de suivi sanitaire, de naissances ni de filiation** ;
- **ce n'est pas un registre d'élevage.** Bovins, ovins, caprins, porcins et
  équidés ont des déclarations obligatoires (EDE, IFCE…). Un éleveur pourrait
  croire que Tiroir les remplace : le flyer évite tout mot comme
  « registre » ou « identification » ;
- **l'analyse photo est écrite pour des objets** (`detect-scene`,
  `describe-object` : « la description d'un objet »). Je n'ai pas testé ce
  qu'elle donne sur une poule ou un cheval : à essayer avant le tirage ;
- **pas d'estimation de valeur promise** : `estimate-value` cherche des
  annonces d'objets comparables, rien ne dit qu'elle tient pour une bête ;
- **l'offre gratuite plafonne à 100 fiches** : un lot de poules tient sur
  une fiche, mais un troupeau de 150 brebis suivies une par une non.

## Flyer 11, école et crèche (ajouté le 5 décembre 2026)

| Promesse | Où je l'ai vue |
| --- | --- |
| « Je les compte » | l'analyse photo compte les exemplaires visibles (`supabase/functions/detect-scene/index.ts`, « tu comptes leurs exemplaires ») ; le nombre va dans `objects.quantity` |
| « Tu vois ce qu’il reste avant de commander » | la quantité se lit sur la fiche ; c'est la personne qui la met à jour |
| « Dans quelle armoire est chacun » | champ « Emplacement exact » (`location_note`) |
| « Quel jeu est parti, et chez qui » | statut « Prêté », « Prêté à », « Date de retour » (`LoanCard`) |

Ce que l'app **ne fait pas**, et que le flyer ne dit pas :
- **pas d'alerte de stock bas** : rien ne prévient quand il reste deux
  paquets de feutres. D'où « tu vois », et pas « je te préviens » ;
- **un compte, une personne** : les collègues ne peuvent pas modifier le même
  inventaire. Le lien de partage est en lecture seule ;
- **100 fiches dans l'offre gratuite** : une classe tient, une crèche entière
  peut dépasser. Si les crèches doivent aller vers une offre payante, le
  flyer devrait passer au vouvoiement (règle de `CLAUDE.md`) : à trancher ;
- **l'image ne montre aucun enfant**, exprès : une maîtresse ne doit pas
  croire qu'on photographie les enfants dans Tiroir.

## Flyer 12, designeuse (ajouté le 5 décembre 2026)

| Promesse | Où je l'ai vue |
| --- | --- |
| « Je les compte » | l'analyse photo compte les exemplaires visibles (`detect-scene`) ; le nombre va dans `objects.quantity` |
| « Je garde en mémoire tout ce que tu as en stock » | une fiche par création, avec sa quantité ; c'est la personne qui la met à jour après une vente |
| « Ce qui est en boutique ou à l’atelier » | champ « Emplacement exact » (`location_note`), texte libre |
| « Tu notes ce qui est parti, et à quel prix » | statut « Vendu » (`sold`) et prix de vente (`sold_price`) |

Ce que l'app **ne fait pas**, et que le flyer ne dit pas :
- **pas de stock qui baisse tout seul** : passer une fiche en « Vendu » ne
  retire pas un exemplaire d'un lot. La quantité se corrige à la main ;
- **pas d'estimation de prix promise** : `estimate-value` cherche des
  annonces comparables, et une création originale n'en a pas ;
- **un compte, une personne** : trois designeuses qui partagent une boutique
  ne peuvent pas modifier le même inventaire. Le lien de partage est en
  lecture seule. Chacune a son compte, ou une seule tient l'inventaire ;
- **pas de caisse, pas de lien avec une boutique en ligne** ;
- **100 fiches dans l'offre gratuite** : large pour des modèles en lot, juste
  pour des pièces uniques suivies une par une ;
- **aucun profil « designer » à l'inscription** (`web/lib/personas.ts`) : la
  page `/pour/designeuse` ne présélectionne donc rien.

## Flyer 13, grand public (ajouté le 5 décembre 2026)

Flyer généraliste, pour un lieu de passage (un café). Il ne promet que le
socle : fiche par photo, recherche et emplacement, prêts (`LoanCard`). Son
QR mène à `https://tiroir.app/` (champ `url` du flyer dans `personas.json`),
avec `utm_source=flyer-grand-public` : l'adresse est plus courte, le QR
aussi. « Tu sais toujours ce que tu as » vaut dans la limite des 100 fiches
de l'offre gratuite.

## Supposé, non vérifié

- **Le QR code n'a pas été scanné.** Il est produit par l'encodeur QR de
  ReportLab, en vecteur, avec la correction d'erreur M. Je n'avais aucun
  lecteur de QR dans cet environnement. **Scanne chaque flyer au téléphone
  avant le tirage**, à bout de bras.
- **Taille du QR** : 23 mm de modules dans une tuile blanche de 27,5 mm. À
  ma connaissance, on compte environ 10 cm de distance de lecture par
  centimètre de QR, soit une lecture confortable jusqu'à 25–30 cm, et
  au-delà avec un téléphone récent. À confirmer au scan.
- **Les images** : générées par Flux 2 Pro (Weavy), 1024 × 576 px, environ
  234 dpi sur le flyer (300 dpi est la norme d'imprimerie). Ça passe en A6,
  mais un imprimeur peut le signaler : demande une épreuve. Défauts connus :
  tête près du bord haut sur plusieurs flyers (2, 7, 8), touche orange
  absente sur 4, 5, 6, 7 et 9, petits textes imprimés illisibles sur
  quelques cartons.
- **Imprimeur** : PDF en RVB, polices Inter incorporées (sous forme
  Type 3, ce que fait Chromium). Les imprimeurs en ligne convertissent
  d'ordinaire en CMJN. L'orange `#F26900` vif peut se ternir un peu à la
  conversion : demande une épreuve.
- **Format du fichier** : 111 × 154 mm (A6 + 3 mm de fonds perdus de
  chaque côté). Chromium l'arrondit à 111,2 × 154,2 mm, un écart que les
  imprimeurs centrent sans problème. Pas de traits de coupe dans le fichier
  (la plupart des imprimeurs les refusent), pas de TrimBox.

## Hésitations

1. **Le « Bleu Bitanium » n'existe pas dans le dépôt.** Ni dans
   `design/tokens.json`, ni ailleurs. Le seul bleu de ce genre que j'ai
   trouvé est le fond de la couverture du « Livre bleu », dans le Figma :
   environ `#1C2E9E`, relevé sur une capture d'écran, donc approximatif.
   Je ne l'ai **pas** utilisé. La règle du dépôt (`CLAUDE.md`) interdit
   toute couleur décidée hors de `tokens.json`, et l'ajouter là toucherait
   les variables du site, ce que tu ne voulais pas. Si c'est la bonne
   couleur, donne-moi sa valeur exacte : on l'ajoute à `tokens.json` et je
   l'applique aux flyers (aux pictos, par exemple).
2. **« Les visuels 3D photoréalistes de la landing ».** La landing du dépôt
   n'a pas d'images de personnes. Son héros est un téléphone-commode en 3D
   stylisée (isométrique, pas photoréaliste), et ses autres images sont des
   objets photographiés en studio sur fond beige
   (`web/public/screens/chain/`). Les personnes photoréalistes en lumière
   chaude sont dans le Figma, section « Com — Lancement V4 ». Les prompts
   reprennent ces deux sources : les gens et la lumière dorée du Figma, la
   palette crème et beige des objets de la landing. Le téléphone-commode
   du héros, lui, n'est pas repris : il rappelle la mascotte.
3. **L'offre gratuite est plus étroite que ce que la landing promet.** La
   base en ligne (`app_settings`, lue en lecture seule) donne : **10
   actions IA par mois, 100 objets au maximum, 3 photos par objet**. La
   landing dit « objets et collections illimités », et la fiche de Torix
   dit 20 actions par mois. Pour un brocanteur ou un mécano, 100 objets et
   10 analyses par mois partent vite, et chaque estimation de valeur
   consomme une action. Les flyers ne promettent rien de chiffré, donc rien
   de faux, mais « je te dis ce qu’ils valent » n'est vrai que dans la
   limite du quota. Je n'ai rien modifié sur le site.
4. **« Tu sais où est chaque objet »** (texte validé du flyer 1, repris sur
   les autres). C'est vrai si la personne renseigne l'emplacement. Tiroir
   ne le devine pas, il le garde et le retrouve. Je l'ai jugé honnête :
   c'est le geste de la personne, comme « réparer ».
5. **Famille : un titre qui n'est pas une question.** Voir
   `TEXTES-A-VALIDER.md`.
6. **Où mène le QR : la page de la cible.** D'abord `/inscription` (le
   chemin le plus court, celui des anciens flyers) ; depuis le 5 décembre,
   à la demande du fondateur, `tiroir.app/pour/<cible>`, la page d'entrée
   faite pour la cible (son image, sa question, le bouton d'inscription).
   Le suivi reste celui des flyers : `utm_source=flyer-<cible>`,
   `utm_medium=print`, `utm_campaign=flyers-2026-12`, à part des campagnes
   Instagram (`usage-<cible>`). L'adresse plus longue grossit le QR de 41 à
   45 modules : 0,51 mm par module sur 23 mm, lisible, à scanner sur
   l'épreuve. Pour changer de destination : `url` dans `personas.json`.
7. **Comment lire les résultats.** Le back-office (Marketing) regroupe
   visites et inscriptions **par source seulement**. J'ai donc mis le
   persona dans `utm_source` (`flyer-brocanteur`, `flyer-mecano`…), avec
   `utm_medium=print` et `utm_campaign=flyers-2026-12`. Chaque flyer aura
   ainsi sa ligne dans « Inscriptions par source » sans toucher au site.
   Limite : la source d'inscription est celle du **premier** passage. Une
   personne qui connaissait déjà le site sur ce téléphone ne sera pas
   comptée pour le flyer. La ligne « Visites par source », elle, compte
   chaque scan.
8. **Lisibilité du bandeau.** Texte blanc sur orange `#F26900` : contraste
   faible pour les petits corps (la remarque figure déjà dans
   `design/README.md`). L'action est en gras 13 pt, donc ça passe. La
   signature est à 7,4 pt : à juger sur l'épreuve papier.
9. **Pictos.** Dessinés au trait dans l'esprit des icônes du site
   (`web/public/icons/`), pas repris d'une bibliothèque. Le logo est celui
   de `web/public/logo-tiroir.svg` (deux tiroirs, sans visage), en
   négatif blanc.
