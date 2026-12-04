# Rome à Rhin — monter le set en cinq minutes

Slam techno, 122 BPM, 4/4, la mineur. Trois salles d'un bain romain :
froid (scènes 1-2), tiède (scène 3), chaud (scène 4).

## Ce qu'il y a dans ce dossier

```
Rome a Rhin/
├── LISEZ-MOI.md          ce fichier
├── paroles.md            la trame et le refrain, place pour tes couplets
├── fabrique.py           refait tous les sons et clips (TEMPO en tête du script)
├── Samples/
│   ├── PADS/             les 8 sons des pads, préfixés par leur note (36 à 43)
│   ├── KICK/             36 Kick rond (accordé en la)
│   ├── PERCUS/           6 sons du kit, préfixés par leur note (36 à 41)
│   └── INSTRUMENTS/      basse, goutte accordée, nappe de vapeur (pour Simpler)
└── Clips/
    ├── 1 KICK/ … 6 PADS/ un fichier .mid par clip, nommé « scène NOM - PISTE »
```

Tous les sons sont synthétisés par `fabrique.py` (Python 3 + numpy) :
aucun échantillon venu d'ailleurs. WAV 44,1 kHz, 24 bits, crêtes à −6 dB.
Pour changer le tempo : modifier `TEMPO = 122` en haut du script, puis
`python3 fabrique.py` (l'écho de la goutte du pad 8 se recale aussi).

## 1. Créer le set (1 min)

1. Live → **Fichier › Nouveau Live Set**, puis **Enregistrer sous…** dans ce
   dossier `Rome a Rhin`, sous le nom `Rome a Rhin.als`.
2. Tempo **122**, signature **4/4**.
3. Crée 6 pistes MIDI et 2 pistes audio, dans cet ordre, et renomme-les
   (Cmd+R) :

| N° | Piste | Type | Instrument à poser |
|---|---|---|---|
| 1 | KICK | MIDI | Drum Rack, `Samples/KICK/36 Kick rond (la).wav` sur le pad C1 |
| 2 | PERCUS | MIDI | Drum Rack, les 6 fichiers de `Samples/PERCUS/` sur C1 à F1 |
| 3 | BASSE | MIDI | Simpler + `Basse ronde - racine A1.wav`, **Transpose +27 st** (ou Operator, onde sinus) |
| 4 | GOUTTES | MIDI | Simpler + `Goutte accordee - racine A4.wav`, **Transpose −9 st** |
| 5 | VAPEUR | MIDI | Simpler + `Vapeur nappe - racine A3.wav`, **Transpose +3 st**, mode Classic, Attack ~400 ms, Release ~1,5 s (ou Drift/Wavetable) |
| 6 | PADS | MIDI | Drum Rack, les 8 fichiers de `Samples/PADS/` sur C1 à G1 |
| 7 | VOIX CLEMENT | Audio | entrée de ton Rode (Ext. In 1) |
| 8 | VOIX MUM SINGER | Audio | entrée du 2e micro (Ext. In 2) |

Pourquoi ces Transpose : Simpler joue un échantillon à sa hauteur d'origine
sur C3 (note 60). La basse est enregistrée en la1 (note 33) : +27 demi-tons
la remettent en place ; la goutte est en la4 (69) : −9 ; la nappe en la3 (57) : +3.

**Drum Rack** : glisse les fichiers un par un sur les pads, dans l'ordre de
leur préfixe (36 = C1 = do1, en bas à gauche, puis 37, 38…). Si tu les
glisses tous d'un coup sur le pad C1, Live les range en principe à la suite,
dans l'ordre alphabétique, donc dans l'ordre des préfixes : vérifie que le
nom de chaque pad correspond à sa note.

Sur les pads 42 (douche) et 36 (klaxon) du Drum Rack PADS, mets le Simpler en
mode **One-Shot**, pour que le son aille jusqu'au bout même sur un coup bref.

Pour retoucher à l'oreille : tout est dans des instruments de Live (Simpler,
Drum Rack). Ajoute à volonté un Auto Filter sur VAPEUR (la température qui
monte : ouvre le filtre de scène en scène), un Echo sur GOUTTES, un Hybrid
Reverb en départ pour la voûte.

## 2. Ranger les clips (3 min)

Le premier chiffre du nom du fichier est la scène, donc la ligne. Glisse
chaque `.mid` depuis le navigateur de Live dans la case de sa ligne, sur sa
piste. Les cases sans fichier restent **vides exprès** : en lançant la
scène, la case vide arrête la piste (c'est ce qui fait « le kick sort »).

| Scène | KICK | PERCUS | BASSE | GOUTTES | VAPEUR | PADS | Couleur |
|---|---|---|---|---|---|---|---|
| 1 KLAXON | — | — | — | 8 mes. | — | klaxon | bleu nuit |
| 2 GLYCINE | — | 8 mes. | — | 8 mes. | 8 mes. | — | bleu glacier |
| 3 LA CLE | 4 mes. | 4 mes. | 4 mes. | 4 mes. | 4 mes. | porte + clé | turquoise |
| 4 ROUVREZ L'EAU | 8 mes. | 8 mes. | 8 mes. | 8 mes. | 8 mes. | — | orange |
| 5 LA DOUCHE | — | 8 mes. | 8 mes. | 8 mes. | 8 mes. | douche | orange doux |
| 6 MONTEE | 8 mes. | 8 mes. | 8 mes. | 8 mes. | 8 mes. | — | jaune |
| 7 BREAK | — | 8 mes. | — | 8 mes. | 8 mes. | — | bleu clair |
| 8 DROP 2 | 8 mes. | 8 mes. | 8 mes. | 8 mes. | 8 mes. | — | orange vif |

34 clips en tout (31 sur les pistes 1 à 5, 3 sur PADS). Les 9 cases « — »
des pistes 1 à 5 sont les silences voulus par la grille (pas de beat au
début, pas de kick à la fin ni au break, pas de basse avant la clé).

Puis :

- **Noms des scènes** : clic sur la scène, Cmd+R, tape le nom.
- **Couleurs** : sélectionne la ligne de clips (clic sur le premier,
  Maj+clic sur le dernier), clic droit, choisis la couleur ; fais de même
  sur le bouton de scène.
- **Clips PADS** : ouvre chacun des 3 clips et **décoche Loop** dans la
  vue Clip. Sinon le klaxon revient toutes les 8 mesures.
- **Longueur** : chaque clip doit faire la longueur du tableau. Si Live en
  a raccourci un à l'import, règle sa longueur de boucle à la main.
- **Quantification globale** : laisse **1 Bar** (en haut à gauche) : les
  scènes changent pile sur la mesure, sans trou.

Enregistre (Cmd+S). Lance la scène 1 : klaxon, puis les gouttes dès la
mesure 2.

## 3. Le clavier et les pads (MPK Mini mk3)

Préférences de Live › **Link, Tempo & MIDI** › **MIDI Ports** : en face de
**MPK mini 3** en entrée (Input), coche **Track**. Laisse Remote décoché.

**Arme les deux pistes ensemble** : Cmd+clic sur le bouton d'armement de
GOUTTES (4) puis de PADS (6) (Live n'arme qu'une piste à la fois sans Cmd).

**Pour que les pads ne jouent pas de gouttes, et le clavier pas de pads** :
sur la piste GOUTTES, sélectionne le Simpler et fais Cmd+G (il passe dans un
Instrument Rack). Dans le Rack, ouvre la zone **Key** et règle la chaîne de
**G#1 à G8** (notes 44 à 127). Les notes des pads (36-43) n'atteignent plus
les gouttes. Le Drum Rack PADS n'a de sons que sur 36-43 : le clavier,
joué au-dessus, n'y déclenche rien. Appuie deux fois sur **OCT +** du MPK
pour jouer la mélodie vers la3–la5 (la touche la plus grave devient do3).

Autre solution, si tes pads et tes touches sortent sur deux canaux MIDI
différents (à vérifier dans le MPK mini III Program Editor) : règle
**MIDI From** de GOUTTES sur *MPK mini 3, canal des touches* et celui de PADS
sur *MPK mini 3, canal des pads*. Chaque piste n'entend alors que son côté.

Les gouttes de la grille sont en **la mineur pentatonique** : la, do, ré,
mi, sol. Pour ne jouer que ces notes au clavier, ajoute l'effet MIDI
**Scale** devant le Simpler (Base A, échelle Minor Pentatonic), ou, dans
Live 12, active l'échelle du set (Scale : A Minor Pentatonic) et le
**Scale Mode**.

### Vérifier que tes pads envoient 36 à 43

Je ne peux pas le vérifier d'ici : à faire une fois, et dis-moi le résultat.
Sur le MPK mini mk3, les pads 1 à 4 sont la rangée du bas, 5 à 8 celle du
haut ; avec le programme d'usine, la banque A doit envoyer 36 à 43.

1. PADS armée. Sur le MPK : banque **A** (bouton **BANK A/B** éteint),
   **NOTE REPEAT** et **FULL LEVEL** éteints.
2. Tape le pad 1 (en bas à gauche) : le pad **C1 / 36 Klaxon** du Drum Rack
   doit s'allumer. Pad 4 (en bas à droite) : **D#1 / 39 Pièces**. Pad 5 (en
   haut à gauche) : **E1 / 40 Tasse**. Pad 8 (en haut à droite) : **G1 / 43 Goutte**.
3. Si autre chose s'allume :
   - 44 à 51 : tu es en banque B, repasse en A ;
   - une autre plage : sur la piste PADS, ajoute l'effet MIDI **Pitch**
     devant le Drum Rack et décale de la bonne valeur (ex. −12 si le pad 1
     allume C2), ou recharge le programme d'usine du MPK dans le
     MPK mini III Program Editor.

## 4. L'APC40 mkII comme surface de contrôle

Branche l'APC40 mkII **avant** d'ouvrir Live. Préférences de Live › **Link,
Tempo & MIDI** › **Control Surface**, sur une ligne libre :

| Control Surface | Input | Output |
|---|---|---|
| APC40 mkII | APC40 mkII | APC40 mkII |

Un cadre de couleur apparaît alors dans la vue Session : c'est la zone de
8 pistes × 5 scènes que la grille de l'APC pilote. Les pads prennent la
couleur des clips.

### Vérifier que la grille lance bien les 8 pistes et les scènes

1. Le cadre doit couvrir les pistes 1 à 8 et les scènes 1 à 5. Les pads
   allumés de l'APC doivent correspondre aux cases pleines du tableau
   ci-dessus (ex. ligne 1 : seules les colonnes 4 GOUTTES et 6 PADS).
2. Appuie sur le bouton **Scene Launch** à droite de la 1re ligne : la
   scène 1 part dans Live (klaxon, puis les gouttes). Fais de même pour les
   lignes 2 à 5.
3. Appuie sur un pad de la grille (ex. ligne 3, colonne 1) : seul ce clip
   part. Le bouton **Clip Stop** sous une colonne arrête cette piste ;
   **Stop All Clips**, en bas de la colonne Scene Launch, arrête tout.
4. Scènes 6 à 8 : déplace le cadre d'une ligne vers le bas avec la flèche
   ▼ de la section **Bank Select** (en haut à droite), ou de 5 lignes avec
   **Shift** + ▼. Remonte avec ▲.
5. Les colonnes 7 et 8 sont les voix : le bouton **Record Arm** de ces
   colonnes (rangée de boutons juste au-dessus des faders) doit armer les
   pistes 7 et 8 dans Live.

Si rien ne s'allume : vérifie que les menus Input/Output ne sont pas sur
« None », puis débranche et rebranche l'APC.

## 5. Enregistrer la prise

1. Préférences › **Record, Warp & Launch** : « Start Recording on Scene
   Launch » sur **Off** (sinon, lancer une scène ouvre aussi un
   enregistrement dans les cases vides des voix).
2. Piste 7 VOIX CLEMENT : Audio From **Ext. In › 1** (ton Rode). Piste 8 VOIX
   MUM SINGER : **Ext. In › 2**. Monitor **Auto**. Vérifie le niveau : les
   crêtes de voix doivent rester sous −6 dB.
3. Arme 7 et 8 (Cmd+clic), et aussi 4 et 6 si tu veux garder ce que tu joues
   au clavier et aux pads.
4. Mets-toi au début de l'Arrangement, appuie sur **Arrangement Record**
   (le rond en haut, ou F9). Live part et enregistre.
5. Lance les scènes depuis l'APC. Tout est écrit dans l'Arrangement : les
   clips lancés, les deux voix, tes pads et ton clavier.
6. Fin : barre d'espace. Pour réécouter la prise telle quelle, clique sur
   **Back to Arrangement** (le bouton orange en haut) : sinon les clips de la
   vue Session prennent le dessus.

### Ordre conseillé pour la prise

1 KLAXON (8 mes.) → 2 GLYCINE (16-32 mes., couplet de Mère Cédess) →
3 LA CLE (16 mes., Dudul rend la clé) → 6 MONTEE (8 mes.) →
4 ROUVREZ L'EAU (16 mes., refrain) → 7 BREAK (petit déjeuner) →
8 DROP 2 (l'étranger, dernier couplet) → 5 LA DOUCHE (fin).

## Ce qui n'est pas encore fait

- **Le set `.als` complet n'est pas livré.** Je n'ai pas pu joindre ton Mac
  depuis cette session : je n'ai donc trouvé ni ta version de Live, ni tes
  projets, et je ne pouvais pas ouvrir un set pour vérifier qu'il marche.
  Ce dossier se monte à la main en cinq minutes avec les étapes ci-dessus.
  Pour que je te monte le set : enregistre un set vide (`Vide.als`) dans ce
  dossier et rends le dossier joignable (voir le message qui accompagne ce
  dossier) ; je partirai d'une copie de ce set vide, sans toucher à tes autres projets.
- Les sons n'ont été écoutés par personne : leurs hauteurs et niveaux sont
  mesurés, leur caractère est à affiner à l'oreille.
