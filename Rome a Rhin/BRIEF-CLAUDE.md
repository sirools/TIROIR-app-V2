# Brief pour Claude Code (sur le Mac de Clément) : monter le set « Rome à Rhin »

## Contexte

Je suis Clément. J'enregistre aujourd'hui un slam techno, « Rome à Rhin », avec
l'artiste Mum Singer. Une session Claude dans le cloud a déjà préparé tout le
matériel dans le dossier où tu te trouves :
`/Users/clementougier/Music/Rome a Rhin`.

- `LISEZ-MOI.md` : la description complète du set (pistes, instruments,
  Transpose de Simpler, tableau scènes × pistes, couleurs, réglages de mon
  APC40 mkII et de mon MPK Mini mk3). **Lis-le en entier avant de commencer :
  c'est la référence.**
- `Samples/` : 18 WAV synthétisés (PADS, KICK, PERCUS, INSTRUMENTS),
  préfixés par leur note MIDI.
- `Clips/` : 34 fichiers `.mid`, un dossier par piste, nommés
  « scène NOM - PISTE ». Le premier chiffre du nom est le numéro de scène.
- `fabrique.py` : régénère sons et clips (TEMPO en tête). Ne le relance que
  si je te le demande.
- `paroles.md` : mes paroles. Ne les modifie pas.

Ce qui manque : le set Live monté. C'est ta mission.

## Ta mission

Construire `Rome a Rhin - monte.als`, un set complet prêt à jouer, dans ce
dossier :

- tempo 122, 4/4 ;
- 8 pistes dans l'ordre : 1 KICK, 2 PERCUS, 3 BASSE, 4 GOUTTES, 5 VAPEUR,
  6 PADS (MIDI), 7 VOIX CLEMENT, 8 VOIX MUM SINGER (audio) ;
- les instruments du tableau « 1. Créer le set » du LISEZ-MOI, avec les
  instruments fournis avec Live (Drum Rack, Simpler) et les WAV de
  `Samples/` ;
- 8 scènes nommées : KLAXON, GLYCINE, LA CLE, ROUVREZ L'EAU, LA DOUCHE,
  MONTEE, BREAK, DROP 2, colorées du bleu froid à l'orange comme dans le
  tableau ;
- les 34 clips dans leurs cases, à leur longueur (4 ou 8 mesures), en
  boucle, à la couleur de leur scène. Les cases sans fichier restent vides.
  Les 3 clips de PADS sont sans boucle ;
- GOUTTES : Simpler dans un Instrument Rack, zone Key de 44 à 127 ;
- pistes 7 et 8 : entrées 1 et 2 de la carte son, Monitor Auto.

## Règles

1. **Commence par me dire** quelle version d'Ableton Live est installée
   (cherche dans `/Applications`) et où sont mes projets. Ne lance rien
   d'autre avant.
2. **Ne modifie et n'écrase aucun de mes projets existants**, ni mon test de
   piano d'hier. Tu ne touches qu'à des fichiers de ce dossier.
3. **Pars d'une copie d'un set enregistré par moi.** Le fichier
   `Rome a Rhin.als` (ou celui du sous-dossier `Rome a Rhin Project`) est ce
   set. S'il contient encore une piste piano, retire-la dans ta copie
   seulement. Tu ne modifies jamais l'original.
4. Un `.als` est un XML compressé en gzip, et son schéma change selon la
   version de Live. **N'invente pas le XML d'un appareil** (Drum Rack,
   Simpler, Instrument Rack) : si mon set ne contient pas déjà un exemple de
   chaque appareil, demande-moi d'enregistrer un set modèle avec une piste
   Drum Rack, une piste Simpler et une piste audio, puis clone ces éléments
   en adaptant les valeurs (chemins des samples, noms, notes, couleurs). Fais
   attention aux identifiants uniques (`Id`, `NextPointeeId`, etc.).
5. Choisis la méthode la plus fiable et dis-moi laquelle (modifier le XML,
   ou piloter Live s'il existe un moyen sûr). Garde le script que tu écris
   dans le dossier, pour pouvoir refaire le set.
6. **Ne dis jamais que le set marche sans l'avoir vérifié** :
   - le fichier se décompresse et le XML est valide ;
   - ouvre-le dans Live (`open "…/Rome a Rhin - monte.als"`) et lis le
     journal de Live (`~/Library/Preferences/Ableton/Live */Log.txt`) pour
     y chercher des erreurs ;
   - demande-moi de confirmer à l'écran : 8 pistes, 8 scènes nommées, clips
     en place, sons qui jouent.
7. Si le set ne s'ouvre pas proprement après des corrections raisonnables,
   arrête-toi, dis-le-moi clairement, et guide-moi pour le montage à la main
   (sections 1 et 2 du LISEZ-MOI).
8. Tu ne peux pas régler les préférences de Live (APC40, MPK) dans le set :
   rappelle-moi les sections 3 et 4 du LISEZ-MOI à la fin.

## C'est réussi si

- j'ouvre `Rome a Rhin - monte.als` et je lance la scène 1 sur l'APC40 mkII :
  j'entends le klaxon, puis les gouttes ;
- les scènes s'enchaînent sans trou, et le morceau monte en intensité ;
- mes 8 pads du MPK jouent les 8 sons de PADS, et le clavier joue les gouttes ;
- les pistes 7 et 8 sont prêtes à enregistrer.
