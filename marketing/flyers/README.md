# Flyers Tiroir par usage (série de décembre 2026)

Travail d'impression uniquement : rien n'est mis en ligne, le site n'est pas
modifié.

## Livrables

| Fichier | Contenu |
| --- | --- |
| `out/pdf/01-brocanteur.pdf` … `13-grand-public.pdf` | Un flyer prêt à imprimer par persona : A6 portrait, recto seul, 3 mm de fonds perdus (fichier 111 × 154 mm) |
| `out/pdf/serie-complete.pdf` | Tous les flyers à la suite, une page chacun, au même format |
| `out/pdf/planche-serie.pdf`, `out/png/planche-serie.png` | La série entière côte à côte, au format fini |
| `out/png/*.png` | Aperçus de chaque flyer |
| `out/liens-qr.md` | L'adresse encodée dans chaque QR code |
| `TEXTES-A-VALIDER.md` | Les textes proposés pour les flyers 3 à 13 |
| `PROMPTS-IMAGES.md` | Le prompt de chaque image à générer, et où la déposer |
| `VERIFICATIONS.md` | Ce qui a été vérifié dans le code, ce qui est supposé, les hésitations |

## Grille commune

Mesures depuis le bord du fichier, fonds perdus compris. Marge de sécurité :
8 mm.

1. Image photoréaliste, pleine largeur, de 0 à 62 mm (16:9)
2. Titre-question sur deux lignes (Inter gras, 21,5 pt)
3. Deux phrases où Tiroir parle à la première personne
4. Trois pictos, chacun avec un verbe et une ligne d'explication
5. Bandeau orange : logo et signature, « Gratuit. Scanne et commence. »,
   QR code de 27,5 mm dans sa tuile blanche

D'un flyer à l'autre, seuls l'image et les mots changent.

## Refaire les fichiers

```bash
python3 marketing/flyers/build.py
```

```bash
node marketing/flyers/render.mjs
```

- Textes, suivi et adresse : `personas.json`
- Images : `images/<NN>-<slug>.jpg`, prises en compte dès qu'elles existent
- Couleurs et police : `design/tokens.json`, la seule source (rien n'est
  défini en dur dans les flyers)

Les dépendances sont Python 3 avec ReportLab (pour le QR code), Playwright
et Chromium, `pdfunite` (poppler-utils, pour le PDF de la série), et la police Inter installée sur la machine.

**Avant le tirage**, scanne chaque flyer au téléphone (voir
`VERIFICATIONS.md`).

## Générer les images à la chaîne (Gemini)

`generer_images.py` envoie chaque prompt de `PROMPTS-IMAGES.md` (avec le
bloc « Style commun ») à l'API Gemini, modèle Nano Banana 2.1
(`gemini-nano-banana-2.1`). Il fait 2 propositions par flyer en 16:9 et en
2K, et les range dans `images/candidats/`, dossier non versionné. La
première proposition devient l'image retenue (`images/<NN>-<slug>.jpg`) si
aucune n'existe encore. Pour en retenir une autre, copie-la par-dessus.

```bash
export GEMINI_API_KEY=ta_cle_ai_studio
```

```bash
python3 marketing/flyers/generer_images.py
```

```bash
python3 marketing/flyers/build.py && node marketing/flyers/render.mjs
```

Options : numéros de flyers (`… generer_images.py 1 7`), `--variantes 4`,
`--taille 4K`, `--modele gemini-3-pro-image` (Nano Banana Pro, plus cher).

Les images portent le filigrane invisible SynthID de Google.
