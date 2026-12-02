# Torix Chant — notes d'utilisation

Torix rechante une mélodie avec sa propre voix, hors ligne, sur le Mac. La
mélodie vient de ta voix chantée au dictaphone, ou d'un fichier MIDI. Les
paroles peuvent être en français ou en darija. Le résultat est une voix seule
et sèche, à poser dans Ableton.

Tout tourne sur le Mac (mode avion compris). La voix est celle d'Apple
(AVSpeechSynthesizer) : celle de Clément ne s'entend jamais, seuls sa
mélodie et son phrasé sont gardés.

## 1. Préparer le Mac (une fois)

- **Voix de Torix.** Ouvre Réglages Système → Accessibilité → Contenu énoncé
  → Voix du système → Gérer les voix.
  - Télécharge une voix **française** « améliorée » ou « premium » : elle
    sonne mieux que la voix compacte.
  - Pour la darija, télécharge une voix **arabe** (Majed). Elle lit
    l'alphabet phonétique que Torix tire de l'arabizi.

  Les voix Siri (« Daniel », « Marie »…) sont muettes pour une app : Torix
  les écarte. Une fois téléchargées, les
  voix marchent hors ligne.
- **L'app.** Ouvre `torix/chant/Package.swift` dans Xcode, choisis le schéma
  **TorixStudio**, puis ⌘R. Tu peux aussi lancer en ligne de commande :

```bash
cd torix/chant && swift run -c release TorixStudio
```

## 2. Enregistrer la voix de référence

- Dictaphone du Mac, au calme, micro à 20 cm. Le format importe peu (M4A
  compressé ou sans perte).
- **Lance l'enregistrement, puis le clic d'Ableton à 90 BPM** au casque, et
  chante sur ce clic. Ce n'est pas obligatoire, mais la quantification
  devient alors possible.
- **Une syllabe = une note nette.** Articule les consonnes. Le virelangue en
  « cr » aide : chaque consonne coupe la voix, et Torix y voit une nouvelle
  note.
- Marque un **vrai silence entre deux phrases** (au moins 0,4 s) : c'est là
  que Torix respire. Une phrase chantée correspond à une ligne des paroles.
- Chante juste, mais sans chercher la perfection. Par défaut, Torix arrondit
  chaque note au demi-ton.
- **Ne coupe pas le fichier après coup.** L'export reprend sa durée exacte,
  à partir de son premier échantillon.

## 3. Écrire les paroles

Écris une phrase par ligne. Les lignes vides et celles qui commencent par
`#` sont ignorées.

```text
# L'hymne du grillon — couplet
Cri-quet cro-que cro-quant
le gril-lon chante
```

- **Découpage automatique.** Torix découpe les mots en syllabes tout seul.
  Le e muet final ne compte pas, comme à l'oral : « crique » = 1 syllabe.
- **Tiret** : il impose le découpage. `cri-que` donne 2 syllabes, e muet
  chanté.
- **`syllabe=API`** : il impose une prononciation en alphabet phonétique
  international. Par exemple `quet=kɛ`, si la voix dit mal une syllabe isolée.
- **Darija en arabizi.** Écris comme d'habitude : `3` = ع, `7` = ح, `9` = ق,
  `5`/`kh` = خ, `gh` = غ, `ch` = ش, `2` = ء, `ou` = u, `e` = schwa, `j` = ʒ,
  `y` = j. Les majuscules `T D S Z` donnent les emphatiques, `aa`/`ii`/`uu`
  les voyelles longues. Torix convertit le tout en API, et la voix arabe le
  prononce son par son.
  - Les mots sans voyelle (`f`, `l-`) se collent au mot suivant.
  - Pour vérifier un découpage :

```bash
swift run -c release torix-chant syllabes --paroles dudul-ary.txt --langue ary
```

## 4. Chanter dans l'app

1. Choisis **Chanter**, la langue, la voix et le titre.
2. Clique **Voix de référence ou MIDI…**. Les notes extraites s'affichent, et
   tu peux les corriger :
   - hauteur, avec ± ;
   - début et durée, en secondes ;
   - ÷ coupe une note, ✕ la supprime.

   Avec un **MIDI** (monophonique), ses notes remplacent la mélodie chantée.
   Le curseur **Grille 90 BPM** recale les notes, de « libre » (placement de
   ta voix) jusqu'à 100 %.
3. Colle les paroles, puis clique **Écouter** (barre d'espace). Torix répartit
   les syllabes sur les notes :
   - **trop de syllabes** : il coupe les notes les plus longues ;
   - **pas assez** : une syllabe tient plusieurs notes. Ce sont les notes que
     tu as enchaînées sans reprendre de consonne.
4. Le rapport sous les boutons donne l'écart de justesse de chaque note. Le
   critère est moins de 20 cents.
5. Clique **Exporter…** et choisis un dossier.

Pour **retoucher la répartition** :
- ouvre le JSON d'alignement exporté ;
- change `debut`, `duree` ou `note` (« D4 »), ou bien la liste `notes` d'une
  syllabe ;
- dans l'app, clique **Relire un alignement…**, puis réécoute et réexporte.

Le mode **Lire** fait dire un texte par la même voix. Écouter lit le texte,
Exporter l'enregistre en WAV. La page web Torix Voix du back-office existe
toujours, sans changement.

## 5. Les fichiers exportés

| Fichier | Contenu |
|---|---|
| `torix_<titre>_<langue>_complet_90bpm.wav` | toute la voix, 48 kHz, 24 bits, mono |
| `torix_<titre>_<langue>_p01_90bpm.wav`… | une phrase par fichier, **même durée** que le complet (silence ailleurs) |
| `torix_<titre>_melodie_90bpm.mid` | la mélodie (après tes corrections), à 90 BPM |
| `torix_<titre>_<langue>_alignement.json` | syllabe, début, durée, note : à retoucher à la main |

`<langue>` vaut `fr` ou `ary` (darija).

Les WAV sont **secs** : pas de réverbération, pas d'effet, pas de
normalisation. Le volume n'est baissé que si le son dépassait −1 dBFS.

## 6. Caler dans Ableton

1. Projet à **90 BPM**. Désactive le warp à l'import :
   Préférences → Enregistrement/Warp/Lancement → « Warper automatiquement les
   longs échantillons », décoché. Sinon Ableton peut étirer le fichier.
2. Glisse la voix de référence (le M4A) sur une piste, au début d'une mesure.
   Exemple : mesure 1, au point 1.1.1.
3. Glisse le WAV `_complet_` (ou un `_pNN_`) sur une autre piste, **au même
   point exact**. Il a la même durée et commence au même échantillon : il
   tombe en place sans retouche. Pour vérifier, mets les deux pistes en solo
   et regarde les attaques.
4. Le MIDI se pose au même point. Ses notes tombent sur celles de la voix.
   Ableton nomme le do central C3, alors que le JSON l'appelle C4 (convention
   scientifique) : c'est la même note.

## 7. En ligne de commande

```bash
cd torix/chant
swift run -c release torix-chant voix --langue fr
swift run -c release torix-chant chanter --ref ~/Desktop/dudul.m4a --paroles dudul-fr.txt \
  --langue fr --titre "L'hymne du grillon" --sortie ~/Desktop/torix-export
swift run -c release torix-chant chanter --ref ~/Desktop/dudul.m4a --paroles dudul-ary.txt \
  --langue ary --titre "L'hymne du grillon" --sortie ~/Desktop/torix-export
```

Options :
- `--midi m.mid` : mélodie lue dans un MIDI ;
- `--quantifier 0.5` : recalage sur la grille ;
- `--hauteur-libre` : ne pas arrondir au demi-ton ;
- `--alignement a.json` : relire une retouche ;
- `--voix <identifiant>` : choisir la voix ;
- `--vibrato 15` : amplitude du vibrato, en cents ;
- `--transition 0.05` : glissement entre notes, en secondes ;
- `--transposer -12` : si la mélodie est hors de la tessiture de la voix ;
- `--sans-respiration`.

## 8. Comment ça marche (et ses limites)

- **Mélodie.** Torix suit la hauteur par YIN (analyse à 16 kHz, une mesure
  toutes les 5 ms), puis découpe en notes. Une note commence à chaque trou de
  voix (consonne ou silence), à chaque changement de hauteur durable et à
  chaque creux d'énergie (réattaque sur la même note).
- **Chant.** Chaque syllabe est dite seule par la voix d'Apple.
  - Torix y repère la voyelle (le noyau voisé le plus fort).
  - La consonne d'attaque passe juste avant la note, à sa durée naturelle.
  - La voyelle s'étire sur toute la note et prend sa hauteur exacte, par
    TD-PSOLA : les formants, donc le timbre de Torix, sont préservés.
  - La consonne finale ferme la note.
  - Entre deux notes, un glissement de 50 ms. Sur les notes de plus de
    0,4 s, un vibrato de ±15 cents.
- **Limites connues.**
  - Une syllabe dite seule sonne moins liée qu'une phrase.
  - Les très grands écarts de hauteur (plus d'une octave au-dessus de la voix
    parlée) deviennent nasillards. Utilise `--transposer` ou change de voix.
  - La darija est lue par une voix d'arabe standard, guidée en API :
    l'accent n'est pas marocain.

  Si le résultat ne suffit pas, l'étape suivante sera un modèle embarqué de
  voix chantée. Il ne sera pas intégré sans ton accord.
- **Tests.** Pour les lancer, `swift test` (macOS ou Linux). Sous Linux, la
  couche Apple est absente : `torix-chant chanter --voix-test` fait tourner
  toute la chaîne avec une voix de test rudimentaire.
