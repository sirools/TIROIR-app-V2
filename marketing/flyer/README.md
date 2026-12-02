# Flyer Tiroir V2

Flyer A5 à poser dans les cafés et restos de Montmartre. Un seul message :
**une app gratuite pour prendre ses objets en photo et les retrouver**. Un
seul appel à l'action : scanner le QR code (→ https://tiroir.app) pour
télécharger l'app.

Par rapport à la V1 (« version Artwork ») : plus de mention « IA : Torix »,
plus de clés ni de cadenas, la mascotte passe au second plan. Le flyer
montre un vrai objet (un ampli de guitare) photographié, rangé, retrouvé.

## Fichiers

| Fichier | Rôle |
| --- | --- |
| `textes.mjs` | Les textes (propositions du brief, à valider par Clément) |
| `dessins.mjs` | Les dessins SVG au trait feutre : ampli, trois étapes, mascotte (4 émotions) |
| `build.mjs` | Mise en page A5 et génération des PDF |
| `export-figma.mjs` | Exporte les dessins en SVG (`sortie/figma/`) pour Figma |
| `polices/` | Fredoka (titres) et Patrick Hand (texte), licence SIL OFL |
| `sortie/flyers-A5.pdf` | **À imprimer** : 4 pages A5 (joie, clin d'œil, surprise, dodo) |
| `sortie/planche-A4-2poses.pdf` | **Impression maison** : A4 paysage, deux fois le même flyer, repère de coupe au milieu. 25 feuilles = 50 flyers |
| `sortie/apercu-*.png` | Aperçus écran |

Couleurs et polices : `design/tokens.json`, section `flyer` (une couleur
d'accent par émotion ; l'orange de la joie est l'orange de Tiroir).

## Régénérer

```bash
cd marketing/flyer && npm install --omit=dev && node build.mjs
```

Playwright doit être disponible (celui du poste, ou `npm install` complet).
Le script vérifie au passage que le pied de page garde 10 mm de marge.

## Figma

Fichier « Tiroir — Flyer V2 » : https://www.figma.com/design/1LArSIXx6GlhhZGphq6fRP

- `Flyer A5` : composant à variantes, propriété **émotion** (joie, clin,
  surprise, dodo).
- `.Flyer / contenu` : le contenu commun. **Modifier un texte ici le change
  sur les quatre flyers.**
- `Mascotte` : le personnage-tiroir, quatre émotions.
- Collection de variables `Flyer` : `accent`, `encre`, `fond`, un mode par
  émotion ; chaque variante choisit son mode.
- Quatre planches A4 deux poses, prêtes à exporter en PDF (export 1x = format exact).

## Contraintes d'impression respectées

A5 portrait 148 × 210 mm, recto ; marge de 10 mm au moins pour le texte ;
corps de texte ≥ 10 pt ; traits ≥ 1 px ; QR code 31 mm, noir sur blanc
(vérifié : il se lit et renvoie https://tiroir.app) ; aplats sans dégradé,
lisible en noir et blanc. **Reste à tester le QR code au téléphone sur une
épreuve imprimée.**

## À confirmer avec Clément avant impression

- L'accroche « Où sont tes affaires ? » et la phrase d'explication.
- L'objet d'exemple (ampli de guitare).
- La mascotte est redessinée d'après la V1 : un scan bien à plat du vrai
  dessin des carnets la remplacerait avantageusement.
- La ligne des langues de la V1 (« FR · EN · DA · ES · … ») a été retirée ;
  à remettre ou non.
- « iOS · Android » : l'app est référencée sur l'App Store
  (id6751784101) et Google Play (com.tiroir.app) ; vérifier qu'elle est
  bien téléchargeable sur les deux le jour de l'impression.
