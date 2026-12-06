#!/usr/bin/env python3
"""Flyers Tiroir par usage : génère les pages HTML (une par persona, plus la
planche de la série) à partir de personas.json et de design/tokens.json.

    python3 marketing/flyers/build.py      # écrit marketing/flyers/out/html/
    node marketing/flyers/render.mjs       # en tire les PDF et les PNG

Couleurs et police : lues dans design/tokens.json, seule source de vérité.
Images : déposer images/<NN>-<slug>.jpg (ou .png, .webp) ; à défaut, la page
montre un emplacement réservé.
"""
import html
import json
from pathlib import Path
from urllib.parse import urlencode

from reportlab.graphics.barcode import qrencoder

ICI = Path(__file__).resolve().parent
RACINE = ICI.parent.parent
SORTIE = ICI / "out" / "html"

TOKENS = json.loads((RACINE / "design" / "tokens.json").read_text())
C = {k: v["value"] for k, v in TOKENS["color"].items()}
POLICE = TOKENS["font"]["body"]["value"]
DATA = json.loads((ICI / "personas.json").read_text())

# Format : A6 portrait (celui des flyers existants, planches Figma « Flyer A6 »),
# 105 × 148 mm, fonds perdus de 3 mm.
FP = 3
LARGEUR, HAUTEUR = 105 + 2 * FP, 148 + 2 * FP

# Pictos au trait, grille 24, dans l'esprit des icônes du site (web/public/icons).
ICONES = {
    "photo": '<path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z"/><circle cx="12" cy="13" r="3.2"/>',
    "loupe": '<circle cx="11" cy="11" r="7"/><path d="m20.5 20.5-4.5-4.5"/>',
    "etiquette": '<path d="M12.6 2.6A2 2 0 0 0 11.2 2H4a2 2 0 0 0-2 2v7.2a2 2 0 0 0 .6 1.4l8.7 8.7a2.4 2.4 0 0 0 3.4 0l6.6-6.6a2.4 2.4 0 0 0 0-3.4z"/><circle cx="7.5" cy="7.5" r="1.2"/>',
    "cle": '<path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.8-3.8a6 6 0 0 1-7.9 7.9l-6.9 6.9a2.1 2.1 0 0 1-3-3l6.9-6.9a6 6 0 0 1 7.9-7.9z"/>',
    "cintre": '<path d="M12 7.5V7a2 2 0 1 0-2-2"/><path d="M12 7.5 2.8 14.6A1.5 1.5 0 0 0 3.7 17.3h16.6a1.5 1.5 0 0 0 .9-2.7z"/>',
    "camera": '<path d="m16 13 5.2 3.5a.5.5 0 0 0 .8-.4V7.9a.5.5 0 0 0-.8-.4L16 10.5"/><rect x="2" y="6" width="14" height="12" rx="2"/>',
    "casserole": '<path d="M2 12h20"/><path d="M20 12v7a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-7"/><path d="m4 8 16-4"/><path d="m8.9 6.8-.5-1.8a2 2 0 0 1 1.5-2.4l1.9-.5a2 2 0 0 1 2.4 1.5l.5 1.8"/>',
    "partage": '<circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="m8.6 13.5 6.8 4"/><path d="m15.4 6.5-6.8 4"/>',
    "cadeau": '<rect x="3" y="8" width="18" height="4" rx="1"/><path d="M12 8v13"/><path d="M19 12v7a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-7"/><path d="M7.5 8a2.5 2.5 0 0 1 0-5C10 3 12 8 12 8s2-5 4.5-5a2.5 2.5 0 0 1 0 5"/>',
    "bouclier": '<path d="M20 13c0 5-3.5 7.5-7.7 9a1 1 0 0 1-.6 0C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.2-2.7a1.2 1.2 0 0 1 1.6 0C14.5 3.8 17 5 19 5a1 1 0 0 1 1 1z"/><path d="m9 12 2 2 4-4"/>',
    "dossier": '<path d="M4 20h16a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.7-.9l-.8-1.2A2 2 0 0 0 7.9 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2z"/><path d="M8 13h8"/>',
    "lampe": '<path d="M8 2h8l4 10H4z"/><path d="M12 12v6"/><path d="M8 22v-2a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2z"/>',
}

# Logo : même dessin que web/public/logo-tiroir.svg (deux tiroirs blancs sur orange).
LOGO = (
    '<svg class="logo" viewBox="0 0 1024 1024" aria-label="Tiroir">'
    f'<rect width="1024" height="1024" rx="230" fill="{C["white"]}"/>'
    f'<g fill="{C["orange"]}"><rect x="252" y="252" width="520" height="242" rx="104"/>'
    '<rect x="252" y="520" width="520" height="252" rx="104"/>'
    '<rect x="252" y="390" width="520" height="104"/><rect x="252" y="520" width="520" height="104"/></g>'
    f'<g fill="{C["white"]}"><rect x="417" y="354" width="190" height="38" rx="19"/>'
    '<rect x="417" y="627" width="190" height="38" rx="19"/></g></svg>'
)


def fr(texte: str) -> str:
    """Échappe, puis met l'espace fine insécable de la typographie française."""
    t = html.escape(texte, quote=False)
    for signe in ("?", "!", ";", ":"):
        t = t.replace(f" {signe}", f" {signe}")
    return t


def lien(flyer: dict) -> str:
    u = DATA["utm"]
    q = urlencode({
        # Le persona va dans utm_source : le back-office (Marketing) regroupe
        # visites et inscriptions par source seulement.
        "utm_source": u["sourcePrefix"] + flyer["slug"],
        "utm_medium": u["medium"],
        "utm_campaign": u["campaign"],
    })
    # Chaque flyer mène à la page de sa cible (tiroir.app/pour/<cible>), sauf
    # s'il donne sa propre « url » (le flyer généraliste : la page d'accueil).
    return f'{flyer.get("url", DATA["url"]).format(slug=flyer["slug"])}?{q}'


def qr_svg(url: str) -> str:
    """QR code en vecteur (niveau de correction M), sans marge : la marge
    blanche de 4 modules est donnée par la tuile blanche autour."""
    qr = qrencoder.QRCode(None, qrencoder.QRErrorCorrectLevel.M)
    qr.addData(url)
    qr.make()
    n = qr.getModuleCount()
    d = "".join(
        f"M{c} {r}h1v1h-1z" for r in range(n) for c in range(n) if qr.isDark(r, c)
    )
    return (
        f'<svg class="qr" viewBox="0 0 {n} {n}" shape-rendering="crispEdges">'
        f'<path d="{d}" fill="{C["ink"]}"/></svg>'
    ), n


def image(flyer: dict) -> str:
    nom = f'{flyer["n"]:02d}-{flyer["slug"]}'
    for ext in ("jpg", "jpeg", "png", "webp"):
        f = ICI / "images" / f"{nom}.{ext}"
        if f.exists():
            return f'<img class="photo" src="{f.as_uri()}" alt="">'
    return (
        '<div class="reserve"><div class="reserve-cadre">'
        f'<p class="reserve-titre">Image à générer · {fr(flyer["persona"])}</p>'
        f'<p>images/{nom}.jpg · 16:9 · 2400 × 1350 px minimum</p>'
        f'<p>Prompt : PROMPTS-IMAGES.md, flyer {flyer["n"]}</p>'
        "</div></div>"
    )


CSS = f"""
@page {{ size: {LARGEUR}mm {HAUTEUR}mm; margin: 0; }}
* {{ box-sizing: border-box; margin: 0; padding: 0; }}
html, body {{ font-family: {POLICE}; color: {C["ink"]}; -webkit-print-color-adjust: exact; print-color-adjust: exact; }}
.flyer {{ position: relative; width: {LARGEUR}mm; height: {HAUTEUR}mm; overflow: hidden; background: {C["beige-2"]}; }}
/* Grille commune (mm depuis le bord du fichier, fonds perdus compris) :
   image 0–62 · titre 65,5 · texte · pictos · bandeau 118–154. Marge de sécurité 8 mm. */
.visuel {{ position: absolute; left: 0; top: 0; width: 100%; height: 62mm; background: {C["beige"]}; }}
.photo {{ width: 100%; height: 100%; object-fit: cover; display: block; }}
.reserve {{ position: absolute; inset: 0; padding: 9mm 9mm 4mm; }}
.reserve-cadre {{ height: 100%; border: 0.35mm dashed {C["text-tertiary"]}; border-radius: 3mm;
  display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 1.2mm;
  color: {C["muted"]}; font-size: 6.5pt; text-align: center; }}
.reserve-titre {{ font-weight: 700; font-size: 8pt; color: {C["ink"]}; text-transform: uppercase; letter-spacing: .06em; }}
.corps {{ position: absolute; left: 9mm; right: 9mm; top: 65.5mm; }}
h1 {{ font-size: 21.5pt; line-height: 1.02; font-weight: 700; letter-spacing: -0.025em; height: 15.5mm; }}
.texte {{ margin-top: 2.4mm; font-size: 8.4pt; line-height: 1.36; color: {C["muted"]}; height: 11.5mm; }}
.texte b {{ color: {C["ink"]}; font-weight: 600; }}
.pictos {{ margin-top: 2.4mm; display: grid; grid-template-columns: repeat(3, 1fr); gap: 3mm; }}
.picto svg {{ width: 6mm; height: 6mm; fill: none; stroke: {C["orange"]}; stroke-width: 1.9; stroke-linecap: round; stroke-linejoin: round; display: block; }}
.verbe {{ margin-top: 1.3mm; font-size: 8.4pt; font-weight: 700; }}
.ligne {{ margin-top: .5mm; font-size: 6.6pt; line-height: 1.3; color: {C["muted"]}; }}
.bandeau {{ position: absolute; left: 0; right: 0; top: 118mm; bottom: 0; background: {C["orange"]}; color: {C["white"]}; }}
.signature {{ position: absolute; left: 9mm; top: 4.2mm; width: 55mm; display: flex; gap: 2mm; align-items: flex-start; }}
.logo {{ width: 6.4mm; height: 6.4mm; flex: none; }}
.signature p {{ font-size: 7.4pt; line-height: 1.3; font-weight: 500; }}
.signature b {{ font-weight: 700; }}
.action {{ position: absolute; left: 9mm; top: 16.5mm; width: 56mm; font-size: 13.2pt; line-height: 1.08; font-weight: 700; letter-spacing: -0.01em; }}
.adresse {{ position: absolute; left: 9mm; top: 27.2mm; font-size: 6.6pt; font-weight: 600; opacity: .92; }}
.tuile {{ position: absolute; right: 9mm; top: 3mm; width: 27.5mm; height: 27.5mm; background: {C["white"]}; border-radius: 2mm; padding: 2.2mm; }}
.qr {{ width: 100%; height: 100%; display: block; }}
"""


def flyer_html(f: dict) -> str:
    titre = "<br>".join(fr(x) for x in f["titre"].split("|"))
    signature = f.get("signature", DATA["signatureDefaut"])
    qr, _ = qr_svg(lien(f))
    pictos = "".join(
        f'<div class="picto"><svg viewBox="0 0 24 24">{ICONES[p["icone"]]}</svg>'
        f'<p class="verbe">{fr(p["verbe"])}</p><p class="ligne">{fr(p["ligne"])}</p></div>'
        for p in f["pictos"]
    )
    return f"""<section class="flyer" data-slug="{f['slug']}">
  <div class="visuel">{image(f)}</div>
  <div class="corps">
    <h1>{titre}</h1>
    <p class="texte">{fr(f['texte'])}</p>
    <div class="pictos">{pictos}</div>
  </div>
  <div class="bandeau">
    <div class="signature">{LOGO}<p><b>Tiroir.</b> {fr(signature)}</p></div>
    <p class="action">{fr(DATA['action']).replace('. ', '.<br>', 1)}</p>
    <p class="adresse">tiroir.app</p>
    <div class="tuile">{qr}</div>
  </div>
</section>"""


def page(corps: str, css_en_plus: str = "") -> str:
    return (
        '<!DOCTYPE html><html lang="fr"><head><meta charset="utf-8">'
        f"<style>{CSS}{css_en_plus}</style></head><body>{corps}</body></html>"
    )


def planche(flyers: list) -> str:
    """Planche de présentation : la série entière, au format fini (sans fonds
    perdus), en 3 colonnes."""
    cartes = "".join(
        f'<figure><div class="rogne">{flyer_html(f)}</div>'
        f'<figcaption>{f["n"]:02d} · {fr(f["persona"])} — <span>{fr(f["statut"])}</span></figcaption></figure>'
        for f in flyers
    )
    css = f"""
@page {{ size: 420mm 594mm; margin: 0; }}
body {{ background: {C["beige"]}; padding: 18mm 24mm; width: 420mm; }}
.entete h2 {{ font-size: 30pt; font-weight: 700; letter-spacing: -0.02em; }}
.entete p {{ margin-top: 2mm; font-size: 11pt; color: {C["muted"]}; }}
.grille {{ margin-top: 10mm; display: grid; grid-template-columns: repeat(3, 105mm); justify-content: space-between; row-gap: 9mm; }}
figure {{ width: 105mm; }}
.rogne {{ width: 105mm; height: 148mm; overflow: hidden; position: relative; border-radius: 1.5mm;
  box-shadow: 0 1.5mm 5mm rgba(0,0,0,.08); }}
.rogne .flyer {{ position: absolute; left: -{FP}mm; top: -{FP}mm; }}
figcaption {{ margin-top: 2.2mm; font-size: 9pt; font-weight: 600; }}
figcaption span {{ color: {C["orange-700"]}; font-weight: 500; }}
"""
    corps = (
        '<div class="entete"><h2>Tiroir — flyers par usage</h2>'
        "<p>Série de décembre 2026 · A6 portrait, recto seul · un QR code suivi par persona · "
        "format fini, sans fonds perdus</p></div>"
        f'<div class="grille">{cartes}</div>'
    )
    return page(corps, css)


def main() -> None:
    SORTIE.mkdir(parents=True, exist_ok=True)
    liens = []
    for f in DATA["flyers"]:
        nom = f'{f["n"]:02d}-{f["slug"]}'
        (SORTIE / f"{nom}.html").write_text(page(flyer_html(f)))
        liens.append(f"| {f['n']:02d} | {f['persona']} | {lien(f)} |")
    (SORTIE / "planche-serie.html").write_text(planche(DATA["flyers"]))
    (ICI / "out" / "liens-qr.md").write_text(
        "# Liens des QR codes (générés par build.py)\n\n"
        "| # | Persona | Adresse |\n| --- | --- | --- |\n" + "\n".join(liens) + "\n"
    )
    print(f"{len(DATA['flyers'])} flyers + planche → {SORTIE}")


if __name__ == "__main__":
    main()
