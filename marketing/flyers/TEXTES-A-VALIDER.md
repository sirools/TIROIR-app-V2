# Textes proposés : flyers 3 à 13, à valider

Les flyers 1 (brocanteur) et 2 (réparateur) reprennent mot pour mot les
textes validés. Seule la typographie a changé : apostrophe courbe (’) et
espace fine insécable avant « ? ».

Ce qui est commun à tous les flyers :
- Action : « Gratuit. Scanne et commence. » + QR code
- Signature par défaut : « Tiroir. Inventorie ton stock, réinvente ta façon
  de travailler. »
- Premier picto : « Inventorier : une photo, et c’est rangé »

Pour changer un texte : `personas.json`, puis
`python3 marketing/flyers/build.py && node marketing/flyers/render.mjs`.

---

## 3 · Costumière

- **Titre :** Qui a encore ce costume ?
- **Texte :** Prends tes costumes en photo. Je les range, je les retrouve
  pour toi, et je garde la trace de qui les a empruntés.
- **Pictos :** Inventorier (une photo, et c’est rangé) / Retrouver (tu sais
  sur quel portant il est) / Habiller (tu sais qui l’a, et quand il revient)
- **Signature :** Tiroir. Inventorie tes costumes, réinvente ta façon de
  travailler.

## 4 · Vidéaste

- **Titre :** Il manque quoi dans le sac ?
- **Texte :** Prends ton matériel en photo. Je le range, je le retrouve
  pour toi, et je garde la trace de ce que tu prêtes.
- **Pictos :** Inventorier (une photo, et c’est rangé) / Retrouver (tu sais
  dans quelle valise est chaque câble) / Tourner (tu sais ce qui est prêté,
  et à qui)
- **Signature :** Tiroir. Inventorie ton matériel, réinvente ta façon de
  travailler.

## 5 · Mécano

- **Titre :** Elle est où, cette pièce ?
- **Texte :** Prends tes pièces en photo. Je les range, je les retrouve
  pour toi, et je te dis ce qu’elles valent.
- **Pictos :** Inventorier (une photo, et c’est rangé) / Retrouver (tu sais
  sur quelle étagère est chaque pièce) / Réparer (la bonne pièce en main, tu
  t’y mets)
- **Signature :** celle par défaut (« stock » convient aux pièces).

## 6 · Cuisinier

- **Titre :** Tu cherches encore ce moule ?
- **Texte :** Prends ton matériel en photo. Je le range, je le retrouve
  pour toi, et je te dis ce qu’il vaut.
- **Pictos :** Inventorier (une photo, et c’est rangé) / Retrouver (tu sais
  dans quel placard est chaque ustensile) / Cuisiner (moins à chercher, plus
  aux fourneaux)
- **Signature :** Tiroir. Inventorie ta cuisine, réinvente ta façon de
  travailler.

## 7 · Famille

- **Titre :** Les objets d’une vie, rangés en famille. *(accroche validée)*
- **Texte :** Prends en photo les objets de la famille. Je les range, je
  garde leur histoire, et toute la famille voit la même liste.
- **Pictos :** Inventorier (une photo, et c’est rangé) / Partager (un lien
  privé, protégé par mot de passe) / Transmettre (chacun sait d’où vient
  chaque objet)
- **Signature :** Tiroir. Range les objets d’une vie, transmets-les en
  famille.
- **À trancher :** l'accroche validée n'est pas une question, alors que la
  structure demande un titre-question. Je l'ai gardée en titre. Si tu
  préfères la question, je propose : « Qui saura d’où vient cette montre ? »,
  et l'accroche passe en signature : « Tiroir. Les objets d’une vie, rangés
  en famille. »

## 8 · Musicien *(persona ajouté)*

- **Titre :** Tu sais ce que vaut ton matos ?
- **Texte :** Prends tes instruments en photo. Je les range, je garde leurs
  factures, et je te dis ce qu’ils valent.
- **Pictos :** Inventorier (une photo, et c’est rangé) / Assurer (photos et
  factures, prêtes pour l’assureur) / Revendre (tu connais son prix avant de
  l’afficher)
- **Signature :** Tiroir. Inventorie ton matos, réinvente ta façon de
  travailler.

## 9 · Décoratrice *(persona ajouté)*

- **Titre :** Il est dans quel carton, ce lustre ?
- **Texte :** Prends tes accessoires en photo. Je les range, je les
  retrouve pour toi, et je garde la trace de ce que tu prêtes.
- **Pictos :** Inventorier (une photo, et c’est rangé) / Retrouver (tu sais
  dans quel carton est chaque pièce) / Décorer (tu choisis tes pièces sans
  tout déballer)
- **Signature :** Tiroir. Inventorie tes décors, réinvente ta façon de
  travailler.

## 10 · Agriculteur *(persona ajouté à ta demande, le 5 décembre)*

- **Titre :** Combien de bêtes, et dans quel pré ?
- **Texte :** Prends tes bêtes en photo. Je les répertorie, je garde leurs
  papiers, et tu sais dans quel pré est chacune.
- **Pictos :** Inventorier (une photo, et la bête a sa fiche) / Compter (tes
  poules en lot, sur une seule fiche) / Suivre (papiers et factures du véto,
  avec chaque bête)
- **Signature :** Tiroir. Inventorie ton troupeau, réinvente ta façon de
  travailler.
- **Écarts avec le reste de la série :** le premier picto ne dit pas « une
  photo, et c’est rangé » (on ne « range » pas une chèvre), et le texte dit
  « je les répertorie » au lieu de « je les range ». Pas d'estimation de
  valeur : voir `VERIFICATIONS.md`.

## 11 · École et crèche *(persona ajouté à ta demande, le 5 décembre)*

- **Titre :** Il reste combien de feutres ?
- **Texte :** Prends les jouets et le matériel en photo. Je les range, je les
  compte, et tu sais dans quelle armoire est chacun.
- **Pictos :** Inventorier (une photo, et c’est rangé) / Compter (tu vois ce
  qu’il reste avant de commander) / Prêter (tu sais quel jeu est parti, et
  chez qui)
- **Signature :** Tiroir. Inventorie tes jouets, réinvente ta façon de
  travailler.
- **Un seul flyer pour la maîtresse et la crèche :** le titre parle de
  feutres (classe comme crèche) et le texte de « jouets et matériel ».
  Tutoiement, comme toute la série (offre gratuite) : voir `VERIFICATIONS.md`
  sur la taille d'une crèche.

## 12 · Designeuse *(persona ajouté à ta demande, le 5 décembre)*

- **Titre :** Tu as quoi en stock, déjà ?
- **Texte :** Prends tes créations en photo. Je les range, je les compte, et
  je garde en mémoire tout ce que tu as en stock.
- **Pictos :** Inventorier (une photo, et c’est rangé) / Retrouver (tu sais
  ce qui est en boutique ou à l’atelier) / Vendre (tu notes ce qui est
  parti, et à quel prix)
- **Signature :** Tiroir. Inventorie tes créations, réinvente ta façon de
  travailler.
- **D'où vient l'accroche :** les trois designeuses de la boutique (créations
  imprimées en 3D) ont dit que Tiroir les aiderait à mémoriser ce qu'elles
  ont en stock. Le titre et « je garde en mémoire » reprennent ce mot.
- **Écart avec le brocanteur :** « Vendre » ne promet pas d'estimation de
  prix (une création originale n'a pas d'annonces comparables), seulement
  de noter la vente : voir `VERIFICATIONS.md`.
- **Page :** `tiroir.app/pour/designeuse`, mêmes textes.

## 13 · Grand public *(flyer généraliste, pour le café, le 5 décembre)*

- **Titre :** Tu sais tout ce que tu as chez toi ?
- **Texte :** Prends tes affaires en photo. Je les range, je les retrouve
  pour toi, et tu sais toujours ce que tu as.
- **Pictos :** Inventorier (une photo, et c’est rangé) / Retrouver (tu sais
  où est chaque objet) / Prêter (tu sais ce que tu as prêté, et à qui)
- **Signature :** Tiroir. Inventorie tout ce que tu as, en photo.
- **Écarts avec le reste de la série :** aucun métier, aucun « stock » ni
  « façon de travailler » : une app qui répertorie ce qu'on a, pour tout le
  monde. Le QR mène à la page d'accueil (`tiroir.app`), pas à une page
  `/pour/`, avec son propre suivi (`utm_source=flyer-grand-public`).

---

## Pourquoi ces deux ajouts

Le musicien figure à la fois sur la landing (carte « Musicien » de la
section « Pour les créatifs et les pros ») et dans l'onboarding (métier
« Musicien »). La décoratrice figure dans l'onboarding (« Décoratrice »,
usage Créatif : « mon matériel, mes costumes, mes décors ») et elle a un
vrai lieu de travail, distinct des autres personas.

Métiers de l'onboarding que je n'ai pas transformés en flyer :
- **Photographe** : même parcours que le vidéaste. Ce flyer peut le couvrir
  (persona « Vidéaste ou photographe »).
- **Antiquaire, Revendeur** : même parcours que le brocanteur.
- **Artisan** : proche du réparateur.
- **Loueur de matériel**, aussi le « Régisseur » de la landing : proche du
  vidéaste (prêts, retours). Il mériterait son propre flyer dans un
  deuxième lot si le flyer vidéaste marche.
- **Collectionneur, Particulier** : pas de lieu de travail, ce qui sort de
  l'idée du lot. La landing les vise par « Ça sert aussi à… » (assurance,
  déménagement, vide-grenier).
- **Hôpital** : laissé de côté comme demandé (offre Business).
