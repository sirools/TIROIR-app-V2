# Prompts de génération des images

Les dix images ont été générées le 5 décembre 2026 avec Flux 2 Pro (Weavy,
dans Figma), une par flyer, validées par le fondateur, et déposées dans
`images/`. Elles font 1024 × 576 px, soit environ 234 dpi à l'impression :
en dessous des 2400 px demandés plus bas. Pour en refaire une, relancer son
prompt ci-dessous.

**Où déposer l'image :** `marketing/flyers/images/<NN>-<slug>.jpg` (par
exemple `images/01-brocanteur.jpg`), puis relancer
`python3 marketing/flyers/build.py && node marketing/flyers/render.mjs`. La
page prend l'image dès qu'elle existe et la recadre sur le bandeau du haut.

**Format demandé :** 16:9 paysage, **2400 × 1350 px minimum**. La zone
d'image fait 111 × 62 mm fonds perdus compris (environ 1310 × 730 px à
300 dpi) : 2400 px laissent de la marge pour recadrer.

**Cadrage commun :** le visage et le téléphone dans les deux tiers
supérieurs de l'image. Rien d'important à moins de 7 % des bords gauche,
droit et haut (coupe et fonds perdus). Le bas de l'image touche le titre :
pas de détail clé tout en bas.

Rendu demandé (fondateur, 4 décembre 2026) : visuels 3D photoréalistes
dans la DA Tiroir, avec du grain, des ombres portées, et des scènes de la
vie quotidienne des utilisateurs, une par métier.

Les prompts sont en anglais, la langue où les générateurs d'images sont
les plus fiables. Le bloc « Style » est commun : collez-le à la suite de
chaque prompt pour que la série reste homogène.

## Style commun (à coller après chaque prompt)

```
Style: photorealistic 3D render in the Tiroir art direction, same rendering as the photorealistic 3D objects of the tiroir.app landing page: physically based materials, realistic textures (wood grain, fabric weave, brushed metal, worn leather), soft global illumination. A scene from the everyday working life of this person, in their real workplace, at eye level as if shot with a 35mm lens at f/2.8. Warm soft daylight from a large window on one side, gentle golden highlights, clear soft cast shadows under every object and under the person (contact shadows on the floor and table), no harsh flash. Visible fine film grain over the whole image, like a photo printed on matte paper. Palette: warm cream and light beige (#FFF8EF, #FFF4E6), honey wood, natural linen, deep near-black accents (#121212), with exactly one small touch of bright orange (#F26900) somewhere in the scene (an object, a strap, a label), never on the person's face. Clean, calm, airy. The person is the subject; the phone is a tool in their hand, held naturally, its screen turned away from the camera or seen at a steep angle so no interface is readable. The moment shown: the clutter is becoming readable, part of the space is still messy in the background while in the foreground objects are now grouped, lined up or labelled. Any tags or labels are blank, with no writing on them. Realistic human proportions, natural skin texture, real hands with five fingers.
Composition: 16:9 landscape, slightly wider framing, the person's face and the phone in the upper two thirds of the frame but with generous headroom (the top of the head at least 12% below the top edge), nothing important near the edges, the bottom tenth of the frame calm (floor, table edge, soft blur).
Avoid: any text, letters, numbers, words on labels, logos or brand names, app interface or screenshot, close-up of a phone screen, mascot, drawer with a face, cartoon, toy-like or plastic look, clay render, isometric view, robot, hologram, virtual assistant, glowing UI overlay, flat illustration, watercolor, stock-photo smile at the camera, extra fingers, distorted hands.
```

## 1 · Brocanteur — `images/01-brocanteur.jpg`

```
A French flea-market dealer in his fifties, grey stubble, flat cap, worn canvas jacket, standing behind his stall at an outdoor Sunday flea market in the early morning. Around him: tables crowded with brass candlesticks, old clocks, vintage cameras, enamel jugs, stacked plates, wooden crates of vinyl records. He holds his phone up with one hand to photograph a small brass clock he lifts with the other, concentrated, a slight satisfied smile. On the right side of the table, the objects he has already photographed are lined up neatly in a row, each with a small handwritten paper tag; on the left, the jumble is still piled up. Morning sun low and warm from the side, other stalls softly blurred in the background, the orange touch is a small enamel coffee pot on the table.
```

## 2 · Réparateur — `images/02-reparateur.jpg`

```
A repairman in his forties, rolled-up sleeves, reading glasses pushed up on his head, in a small cluttered workshop for vintage audio equipment. Shelves full of tube amplifiers, old loudspeakers with their grilles removed, reel-to-reel decks, drawers of spare tubes and knobs, a soldering station on the workbench. He holds his phone to photograph an open guitar amplifier on the bench, its chassis visible. In the foreground, several amplifiers waiting for repair are now lined up on a shelf with masking-tape labels; deeper in the room, boxes are still stacked chaotically. Warm window light from the left mixed with the soft glow of a desk lamp. The orange touch is a coiled cable on the bench.
```

## 3 · Costumière — `images/03-costumiere.jpg`

```
A theatre costume maker in her thirties, hair tied up, measuring tape around her neck, a pincushion bracelet on her wrist, standing between long rolling clothing racks in a costume workshop. The racks hold period costumes: embroidered jackets, long dresses, cloaks, hats on a top shelf, a dressmaker's mannequin wearing a half-finished jacket. She holds her phone up to photograph a velvet frock coat she holds out on its hanger. On the nearest rack, costumes are now spaced out and grouped by color; further back, garments are still crammed together and a pile of fabric lies on a chair. Soft daylight from tall windows, dust motes in the light. The orange touch is a spool of thread on the cutting table.
```

## 4 · Vidéaste — `images/04-videaste.jpg`

```
A young video maker in her late twenties, beanie and dark sweater, kneeling on the floor of a small studio next to open flight cases and camera bags before a shoot. Around her: a cinema camera body, lenses, a gimbal, light stands folded, LED panels, coiled cables, batteries, memory card cases. She holds her phone above an open hard case to photograph the lenses neatly seated in the foam. In front of her, the equipment she has already checked is laid out in tidy rows on a grey blanket; behind her, bags are still half-open with cables spilling out. Daylight from a large studio window, soft and warm, a softbox switched off in the background. The orange touch is a strap on one of the camera bags.
```

## 5 · Mécano — `images/05-mecano.jpg`

```
A mechanic in his thirties, navy work overalls with the top tied at the waist, grey t-shirt, a little grease on his forearms, in an independent car garage. Metal shelving full of parts: brake discs, filters, alternators, boxes of bolts, a carburetor on the bench, a classic car with its hood open softly blurred in the background. He holds his phone to photograph a used alternator he holds in his other hand. On the shelf next to him, parts are now sorted into clear bins with blank labels; the lower shelf is still a jumble of parts and cardboard boxes. Warm daylight entering through the open garage door, light dust in the air. The orange touch is a pair of work gloves on the shelf.
```

## 6 · Cuisinier — `images/06-cuisinier.jpg`

```
A chef in his forties, white chef's jacket with sleeves rolled up, apron, in the kitchen of a small restaurant during the calm afternoon before service. Stainless steel shelves loaded with copper pans, cast iron pots, pastry molds, whisks, mandolines, stacked bowls, a stand mixer. He holds his phone to photograph a fluted tart mold he holds up. On the steel counter in front of him, molds and utensils are now grouped and lined up by size; on the shelf behind, pots are still stacked haphazardly. Warm daylight from a small window mixed with the soft glow of the kitchen, steam-free, clean. The orange touch is a bright orange enamelled cast iron cocotte on a shelf, clearly visible.
```

## 7 · Famille — `images/07-famille.jpg`

```
A grandmother in her late seventies, silver hair, cardigan, seated at a wooden dining table in her apartment, with her adult daughter in her forties and a teenage grandson standing beside her. On the table: a jewelry box, an old wristwatch, a framed photograph, a porcelain teapot, a stack of letters tied with ribbon, a small wooden toy. The daughter holds her phone to photograph the wristwatch the grandmother holds out in her palm while telling its story; the grandmother is speaking and smiling, the others are listening. On one side of the table, the objects already photographed are arranged neatly in a row; on the sideboard behind, cardboard boxes are still open and full. Soft afternoon light through lace curtains, warm and gentle. The orange touch is a bright orange knitted cushion on a chair, clearly visible.
```

## 8 · Musicien (persona ajouté) — `images/08-musicien.jpg`

```
A musician in his thirties, short beard, flannel shirt, in his rehearsal room. Around him: electric guitars and a bass on stands, an amplifier, a pedalboard, a keyboard, cables, a drum kit softly blurred in the background, flight cases against the wall. He stands next to a cream-colored electric guitar resting on its stand, not wearing it, and holds his phone with both hands pointed at the guitar to photograph it, an open folder of paper receipts with no readable writing on the amplifier next to it. In the foreground, the pedals are now neatly placed on the pedalboard and cables are coiled; in the corner, cases and cables are still piled up. Warm window light from the side, a dim warm lamp in the corner. The orange touch is a bright orange guitar strap on the cream guitar, clearly visible. All instruments, amplifiers and pedals are unbranded generic gear: plain grille cloth with no logo plate, blank headstocks, no printed names anywhere.
```

## 9 · Décoratrice (persona ajouté) — `images/09-decoratrice.jpg`

```
A set decorator in her forties, short hair, denim shirt, a pencil behind her ear, in a large prop storage warehouse for film and theatre. Tall shelving holding vintage lamps, chandeliers, picture frames, armchairs, vases, typewriters, telephones, rolled carpets, cardboard boxes. She holds her phone to photograph a small crystal chandelier she has just taken out of a cardboard box, the box open at her feet. Along one aisle, props are now grouped by type with blank labels on the shelves; in the background, furniture and boxes are still stacked high and unsorted. Soft daylight from skylights high above, warm dust in the light. The orange touch is a bright orange vintage table lamp shade on a shelf, clearly visible.
```

## 10 · Agriculteur (persona ajouté) — `images/10-agriculteur.jpg`

```
A farmer in her forties, sun-tanned, hair tied back, wax jacket over a checked shirt, rubber boots, standing in the open doorway of an old stone barn on a small mixed farm in the early morning. Around her: a few hens pecking on the straw at her feet, two goats behind a wooden gate, a small group of sheep in the paddock beyond, a chestnut horse looking over the half door of its stall. She holds her phone with both hands to photograph a brown hen standing on a hay bale in front of her. On the barn wall next to her, halters and lead ropes now hang neatly in a row on pegs, each with a blank wooden tag; deeper in the barn, hay bales, buckets and tools are still piled up unsorted. Low golden morning sun from the side, light mist over the meadow, warm dust in the light. The orange touch is a bright orange halter hanging on a peg, clearly visible. No ear tags with numbers, no brand marks on the animals.
```

## 11 · École et crèche (persona ajouté) — `images/11-ecole.jpg`

```
A nursery school teacher in her thirties, hair in a loose bun, soft knitted cardigan over a linen shirt, alone in a bright kindergarten playroom at the end of the day, after the children have gone home: small wooden chairs stacked on low tables, low open shelves, a reading corner with cushions. She kneels by a low wooden shelf and holds her phone with both hands to photograph a wooden toy box full of building blocks. On the shelf in front of her, toys and supplies are now sorted into rows of identical woven baskets and clear jars of crayons and felt pens, each basket with a blank wooden tag; on a table behind her, puzzles, dolls, toy cars and paper rolls are still piled up in a jumble. Warm late-afternoon sun through large windows, long soft shadows on the light wooden floor. The orange touch is a bright orange wooden toy truck on the shelf, clearly visible. No children in the room, no children's drawings with writing, no alphabet posters, no letters or numbers on the walls.
```

## 12 · Designeuse (persona ajouté) — `images/12-designeuse.jpg`

Image à générer (5 décembre 2026). La même image sert à la page
`tiroir.app/pour/designeuse` : la copier aussi dans
`web/public/usages/designeuse.jpg`, en 1024 × 576 px.

```
A product designer in her early thirties, hair in a low bun, linen apron over a striped shirt, standing behind the wooden counter of a small shared boutique-workshop where designers sell their own 3D-printed creations. Around her: open shelves with 3D-printed vases with fine layered ridges, lampshades, planters, small jewelry trays and earrings on stands, in matte cream, terracotta and sage tones; a desktop 3D printer softly blurred on a workbench in the background, spools of filament on a peg. She holds her phone with one hand to photograph a ribbed 3D-printed vase she has set on the counter. On the shelf beside her, pieces are now lined up by model in neat rows with blank paper tags; behind her, cardboard boxes of unsorted stock are still open and half unpacked. Soft daylight from the shop window on one side. The orange touch is a spool of bright orange filament on the peg, clearly visible. No readable signage, no price tags with numbers, unbranded printer.
```

## 13 · Grand public (flyer généraliste) — `images/13-grand-public.jpg`

Image à générer (5 décembre 2026). Pas de page `/pour/` : le QR mène à la
page d'accueil.

```
A woman in her thirties, casual sweater and jeans, at home in a bright lived-in living room on a weekend morning, kneeling in front of an open wooden chest of drawers and a low bookshelf. Around her, ordinary everyday belongings: books, a film camera, a board game, a toolbox, a sewing kit, cables in a box, a record player, a suitcase, a houseplant. She holds her phone with both hands to photograph a vintage film camera placed on top of the chest of drawers. In the foreground, the things she has already photographed are grouped neatly in an open drawer and on one shelf; on the floor behind her, a moving box and a pile of mixed objects are still waiting. Warm morning light from a large window, a cup of coffee on the floor beside her. The orange touch is a bright orange ceramic mug, clearly visible. Nobody looks at the camera.
```
