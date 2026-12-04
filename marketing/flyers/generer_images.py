#!/usr/bin/env python3
"""Génère à la chaîne les images des flyers avec l'API Gemini (Nano Banana).

Lit PROMPTS-IMAGES.md (bloc « Style commun » + un prompt par flyer), demande
N propositions par flyer et les range dans images/candidats/. Si un flyer
n'a pas encore d'image retenue, la première proposition devient
images/<NN>-<slug>.jpg, pour que build.py la prenne aussitôt. Pour en
retenir une autre, copier le candidat voulu par-dessus.

    export GEMINI_API_KEY=...            # clé de Google AI Studio
    python3 marketing/flyers/generer_images.py                 # les 9 flyers, 2 propositions chacun
    python3 marketing/flyers/generer_images.py 1 7 --variantes 4
    python3 marketing/flyers/build.py && node marketing/flyers/render.mjs

Aucune dépendance hors de Python 3. Outil de marketing, hors de l'app :
ne touche ni aux quotas ni aux fournisseurs IA de Tiroir.
"""
import argparse
import base64
import json
import os
import re
import shutil
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path

ICI = Path(__file__).resolve().parent
IMAGES = ICI / "images"
CANDIDATS = IMAGES / "candidats"
URL = "https://generativelanguage.googleapis.com/v1beta/interactions"
API_REVISION = "2026-05-20"
MODELE = "gemini-nano-banana-2.1"


def lire_prompts() -> tuple[str, dict]:
    md = (ICI / "PROMPTS-IMAGES.md").read_text()
    style = re.search(r"## Style commun.*?```\n(.*?)```", md, re.S)
    if not style:
        sys.exit("Bloc « Style commun » introuvable dans PROMPTS-IMAGES.md")
    flyers = {}
    for m in re.finditer(r"## (\d+) · [^\n]*?`images/(\d+-[a-z]+)\.jpg`\s*\n+```\n(.*?)```", md, re.S):
        flyers[int(m.group(1))] = (m.group(2), m.group(3).strip())
    return style.group(1).strip(), flyers


def trouver_image(o):
    """Premier bloc image (base64) de la réponse, où qu'il soit."""
    if isinstance(o, dict):
        if o.get("type") == "image" and isinstance(o.get("data"), str):
            return o["data"]
        for v in o.values():
            r = trouver_image(v)
            if r:
                return r
    elif isinstance(o, list):
        for v in o:
            r = trouver_image(v)
            if r:
                return r
    return None


def generer(cle: str, modele: str, prompt: str, taille: str) -> bytes:
    corps = {
        "model": modele,
        "input": [{"type": "text", "text": prompt}],
        "response_format": {"type": "image", "mime_type": "image/jpeg", "aspect_ratio": "16:9", "image_size": taille},
    }
    req = urllib.request.Request(
        URL,
        data=json.dumps(corps).encode(),
        headers={"x-goog-api-key": cle, "Content-Type": "application/json", "Api-Revision": API_REVISION},
        method="POST",
    )
    for essai in range(4):
        try:
            with urllib.request.urlopen(req, timeout=180) as r:
                rep = json.load(r)
            data = trouver_image(rep)
            if not data:
                raise RuntimeError("pas d'image dans la réponse : " + json.dumps(rep)[:400])
            return base64.b64decode(data)
        except urllib.error.HTTPError as e:
            detail = e.read().decode(errors="replace")[:400]
            if e.code in (429, 500, 503) and essai < 3:
                time.sleep(10 * (essai + 1))
                continue
            raise RuntimeError(f"HTTP {e.code} : {detail}") from None
    raise RuntimeError("abandon après 4 essais")


def main() -> None:
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("flyers", nargs="*", type=int, help="numéros des flyers (défaut : tous)")
    p.add_argument("--variantes", type=int, default=2, help="propositions par flyer (défaut : 2)")
    p.add_argument("--modele", default=MODELE)
    p.add_argument("--taille", default="2K", choices=["1K", "2K", "4K"])
    a = p.parse_args()

    cle = os.environ.get("GEMINI_API_KEY")
    if not cle:
        sys.exit("Définis GEMINI_API_KEY (clé créée sur aistudio.google.com).")
    style, prompts = lire_prompts()
    choix = a.flyers or sorted(prompts)
    CANDIDATS.mkdir(parents=True, exist_ok=True)
    print(f"{len(choix)} flyer(s) × {a.variantes} proposition(s) avec {a.modele}, {a.taille}")
    for n in choix:
        if n not in prompts:
            print(f"  flyer {n} : pas de prompt, ignoré")
            continue
        nom, prompt = prompts[n]
        for v in range(1, a.variantes + 1):
            dest = CANDIDATS / f"{nom}-{v}.jpg"
            try:
                dest.write_bytes(generer(cle, a.modele, prompt + "\n\n" + style, a.taille))
            except RuntimeError as e:
                print(f"  ✗ {nom} n°{v} : {e}")
                continue
            print(f"  ✓ {dest.relative_to(ICI)}")
            retenue = IMAGES / f"{nom}.jpg"
            if not retenue.exists():
                shutil.copyfile(dest, retenue)
                print(f"    → retenue par défaut : {retenue.relative_to(ICI)}")
    print("Ensuite : python3 marketing/flyers/build.py && node marketing/flyers/render.mjs")


if __name__ == "__main__":
    main()
