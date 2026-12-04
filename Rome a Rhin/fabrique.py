#!/usr/bin/env python3
"""Rome à Rhin — fabrique tous les sons (WAV) et tous les clips (MIDI) du set.

Usage :  python3 fabrique.py        (Python 3 + numpy, rien d'autre)

Tout est synthétisé ici : aucun échantillon extérieur.
Les fichiers sont réécrits à chaque lancement, dans Samples/ et Clips/
à côté de ce script.
"""

# ── Réglages en tête ────────────────────────────────────────────────────────
TEMPO = 122          # BPM — change-le ici puis relance le script
SR = 44100           # 44,1 kHz
CRETE_DB = -6.0      # crête de chaque son, en dBFS
GRAINE = 7           # graine du hasard : même graine = mêmes sons, mêmes clips

import os
import struct
import numpy as np

ICI = os.path.dirname(os.path.abspath(__file__))
SAMPLES = os.path.join(ICI, "Samples")
CLIPS = os.path.join(ICI, "Clips")
rng = np.random.default_rng(GRAINE)
NOIRE = 60.0 / TEMPO            # durée d'une noire, en secondes


# ── Outils audio ────────────────────────────────────────────────────────────
def t_(dur):
    return np.arange(int(dur * SR)) / SR


def bruit(dur):
    return rng.standard_normal(int(dur * SR))


def env_exp(dur, decay, attaque=0.002):
    t = t_(dur)
    e = np.exp(-t / decay)
    a = max(int(attaque * SR), 1)
    e[:a] *= np.linspace(0, 1, a)
    return e


def filtre(x, bas=None, haut=None, pente=4):
    """Filtre doux dans le domaine fréquentiel (passe-haut à `bas`, passe-bas à `haut`)."""
    n = len(x)
    X = np.fft.rfft(x, n=2 * n)
    f = np.fft.rfftfreq(2 * n, 1 / SR)
    g = np.ones_like(f)
    if bas:
        g *= 1 / np.sqrt(1 + (bas / np.maximum(f, 1e-3)) ** (2 * pente))
    if haut:
        g *= 1 / np.sqrt(1 + (f / haut) ** (2 * pente))
    return np.fft.irfft(X * g)[:n]


def resonateurs(dur, modes, decay):
    """Synthèse modale : somme de sinusoïdes amorties (métal, céramique, verre)."""
    t = t_(dur)
    out = np.zeros_like(t)
    for f, amp, dk in modes:
        out += amp * np.sin(2 * np.pi * f * t + rng.uniform(0, 6.28)) * np.exp(-t / (decay * dk))
    return out


def peigne(x, retard_s, gain):
    """Écho à réinjection y[n] = x[n] + g·y[n-D], vectorisé par blocs de D."""
    d = max(int(retard_s * SR), 1)
    y = np.array(x, dtype=float)
    for k in range(d, len(y), d):
        fin = min(k + d, len(y))
        y[k:fin] += gain * y[k - d:fin - d]
    return y


def voute(x, taille=1.0, mix=0.35, queue=1.5):
    """Réverbération de voûte (peignes parallèles + amorti des aigus), renvoie un stéréo."""
    x = np.concatenate([x, np.zeros(int(queue * SR))])
    gauche = np.zeros_like(x)
    droite = np.zeros_like(x)
    for i, r in enumerate([0.0297, 0.0371, 0.0411, 0.0437, 0.0503, 0.0571]):
        g = 0.80 if taille >= 1 else 0.72
        w = peigne(x, r * taille, g)
        (gauche if i % 2 == 0 else droite)[:] += w
    gauche = filtre(gauche, bas=120, haut=4500)
    droite = filtre(droite, bas=120, haut=4500)
    wet = np.stack([gauche, droite]) / 6
    wet /= max(np.max(np.abs(wet)), 1e-9)
    sec = np.stack([x, x]) / max(np.max(np.abs(x)), 1e-9)
    return (1 - mix) * sec + mix * wet


def stereo(x):
    return np.stack([x, x]) if x.ndim == 1 else x


def ecrire_wav(chemin, x):
    """WAV PCM 24 bits, 44,1 kHz, crête à CRETE_DB."""
    x = stereo(np.asarray(x, dtype=float))
    # petit fondu de sortie pour éviter tout clic
    f = min(int(0.01 * SR), x.shape[1])
    x[:, -f:] *= np.linspace(1, 0, f)
    x = x / max(np.max(np.abs(x)), 1e-9) * 10 ** (CRETE_DB / 20)
    pcm = np.round(x.T.reshape(-1) * (2 ** 23 - 1)).astype(np.int32)
    b = pcm.astype("<i4").tobytes()
    data = b"".join(b[i:i + 3] for i in range(0, len(b), 4))
    ch, bloc = 2, 6
    with open(chemin, "wb") as fh:
        fh.write(b"RIFF" + struct.pack("<I", 36 + len(data)) + b"WAVE")
        fh.write(b"fmt " + struct.pack("<IHHIIHH", 16, 1, ch, SR, SR * bloc, bloc, 24))
        fh.write(b"data" + struct.pack("<I", len(data)) + data)


# ── Les sons ────────────────────────────────────────────────────────────────
def kick():
    t = t_(0.6)
    f = 55 + 95 * np.exp(-t / 0.035)                 # finit sur la (A1, 55 Hz)
    corps = np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t / 0.28)
    clic = filtre(bruit(0.6), bas=2000) * np.exp(-t / 0.004) * 0.3
    return np.tanh(1.6 * (corps + clic))


def charley(ouvert=False):
    dur = 0.45 if ouvert else 0.09
    metal = sum(np.sign(np.sin(2 * np.pi * f * t_(dur))) for f in [205, 304, 369, 522, 540, 800])
    x = filtre(0.5 * metal + bruit(dur), bas=7000)
    return x * env_exp(dur, 0.16 if ouvert else 0.025)


def bulle(f_fin, dur=0.25, montee=0.6, decay=0.08):
    """Goutte d'eau : sinusoïde dont la hauteur remonte vite vers f_fin."""
    t = t_(dur)
    f = f_fin * (1 - montee * np.exp(-t / 0.012))
    x = np.sin(2 * np.pi * np.cumsum(f) / SR) + 0.15 * np.sin(4 * np.pi * np.cumsum(f) / SR)
    return x * env_exp(dur, decay, 0.001)


def goutte_seche():
    return bulle(1250, 0.12, 0.5, 0.03)


def cles_tintent(dur=0.9, n=5):
    out = np.zeros(int(dur * SR))
    for _ in range(n):
        p = int(rng.uniform(0, 0.35) * SR)
        base = rng.uniform(2600, 4200)
        s = resonateurs(dur, [(base, 1, 1), (base * 2.76, .5, .6), (base * 5.4, .25, .4)], 0.12)
        out[p:] += s[:len(out) - p] * rng.uniform(0.4, 1)
    return out


def clap_voute():
    dur = 0.25
    x = np.zeros(int(dur * SR))
    for k, d in enumerate([0, 0.011, 0.022]):
        p = int(d * SR)
        n = len(x) - p
        x[p:] += bruit(n / SR) * np.exp(-np.arange(n) / SR / (0.006 if k < 2 else 0.06))
    x = filtre(x, bas=800, haut=3500)
    return voute(x, 0.8, 0.4, 0.6)


def shaker_vapeur():
    x = filtre(bruit(0.18), bas=5000, haut=12000)
    e = env_exp(0.18, 0.05, 0.03)
    return x * e


def basse_ronde():
    t = t_(2.5)
    f = 55.0                                         # la1 (A1) — note racine pour Simpler
    x = np.sin(2 * np.pi * f * t) + 0.25 * np.sin(4 * np.pi * f * t) + 0.08 * np.sin(6 * np.pi * f * t)
    e = np.minimum(t / 0.008, 1) * (0.55 + 0.45 * np.exp(-t / 0.4))
    return np.tanh(1.3 * x * e)


def goutte_accordee():
    return bulle(440.0, 0.6, 0.18, 0.22)          # la4 (A4, 440 Hz) — racine pour Simpler


def vapeur_nappe():
    dur = 5.0
    t = t_(dur)
    f = 220.0                                        # la3 (A3) — racine pour Simpler
    x = np.zeros_like(t)
    for d in [-0.11, -0.04, 0.0, 0.05, 0.12]:
        ph = rng.uniform(0, 1)
        x += 2 * ((f * (1 + d / 100) * t + ph) % 1) - 1   # scies légèrement désaccordées
    x = filtre(x, haut=1400, pente=2)
    souffle = filtre(bruit(dur), bas=1500, haut=6000) * 0.12
    e = np.minimum(t / 1.2, 1)
    return voute((x / 5 + souffle) * e, 1.2, 0.3, 1.0)


def klaxon():
    """Klaxon deux tons (la + do), deux coups : tut… tuuuut."""
    out = []
    for dur in (0.22, 0.75):
        t = t_(dur)
        x = sum(np.sign(np.sin(2 * np.pi * f * t)) * a for f, a in [(440, 1), (523.25, 0.9)])
        x = filtre(x, bas=300, haut=3200, pente=3)
        e = np.minimum(t / 0.01, 1) * np.minimum((dur - t) / 0.03, 1)
        out += [np.tanh(1.5 * x * e), np.zeros(int(0.12 * SR))]
    return voute(np.concatenate(out), 1.0, 0.15, 0.8)


def porte_lourde():
    # grincement : frottement par saccades, hauteur qui glisse
    dur = 1.6
    t = t_(dur)
    f = 70 + 60 * np.sin(np.pi * t / dur) + 15 * np.sin(2 * np.pi * 3 * t)
    saccades = (np.sin(2 * np.pi * np.cumsum(f) / SR) > 0.6).astype(float)
    grince = filtre(saccades * (1 + 0.3 * bruit(dur)), bas=150, haut=2500) * np.minimum(t / 0.2, 1)
    # choc sourd à la fin
    choc = np.zeros_like(t)
    p = int(1.35 * SR)
    tc = t_(dur - 1.35)
    choc[p:] = (np.sin(2 * np.pi * 60 * tc) * 2 + filtre(bruit(dur - 1.35), haut=600)) * np.exp(-tc / 0.08)
    return voute(0.5 * grince + choc, 1.3, 0.35, 1.8)


def cle_serrure():
    dur = 0.9
    out = np.zeros(int(dur * SR))
    for p_s, amp in [(0.0, .5), (0.08, .4), (0.15, .4), (0.45, 1.0), (0.52, .8)]:
        p = int(p_s * SR)
        s = resonateurs(dur - p_s, [(2900, 1, 1), (4700, .6, .7), (7300, .4, .4)], 0.02)
        s += filtre(bruit(dur - p_s), bas=1500) * np.exp(-t_(dur - p_s) / 0.004) * 0.6
        out[p:] += amp * s
    return voute(out, 0.6, 0.2, 0.5)


def pieces():
    dur = 1.4
    out = np.zeros(int(dur * SR))
    for k in range(9):
        p = int((0.05 + 0.9 * (1 - 0.8 ** k) + rng.uniform(0, .03)) * SR)
        base = rng.uniform(4800, 6500)
        s = resonateurs(dur, [(base, 1, 1), (base * 1.52, .6, .8), (base * 2.27, .4, .5)], 0.09)
        out[p:] += s[:len(out) - p] * (0.85 ** k)
    return out


def tasse_cafe():
    dur = 1.2
    t = t_(dur)
    tinte = resonateurs(dur, [(1780, 1, 1), (4120, .5, .6), (6930, .25, .4)], 0.25)
    table = np.sin(2 * np.pi * 140 * t) * np.exp(-t / 0.05) * 1.5
    return 0.6 * tinte + table


def papier_croissant():
    dur = 1.3
    x = np.zeros(int(dur * SR))
    for _ in range(140):
        p = int(rng.beta(2, 2) * (dur - 0.02) * SR)
        n = int(rng.uniform(0.001, 0.006) * SR)
        x[p:p + n] += rng.standard_normal(n) * rng.uniform(0.2, 1)
    return filtre(x, bas=1800, haut=9000)


def douche():
    dur = 8.0
    t = t_(dur)
    jet = filtre(bruit(dur), bas=900, haut=9000, pente=2)
    grave = filtre(bruit(dur), bas=200, haut=900) * 0.4
    debit = np.minimum(t / 0.6, 1) * (1 + 0.05 * np.sin(2 * np.pi * 0.7 * t))
    clic = np.zeros_like(t)
    clic[:int(0.03 * SR)] = filtre(bruit(0.03), bas=400) * np.exp(-t_(0.03) / 0.005) * 3
    gouttes = np.zeros_like(t)
    for _ in range(60):
        p = int(rng.uniform(0.6, dur - 0.3) * SR)
        b = bulle(rng.uniform(900, 2200), 0.1, 0.5, 0.025)
        gouttes[p:p + len(b)] += b * 0.3
    return voute((jet + grave) * debit * 0.5 + gouttes + clic, 1.2, 0.3, 1.5)


def goutte_echo():
    """Goutte seule (la5) avec écho en croche pointée calé sur le tempo, ping-pong."""
    g = bulle(880.0, 0.3, 0.3, 0.1)
    d = int(NOIRE * 0.75 * SR)
    n = len(g) + d * 8
    gauche = np.zeros(n)
    droite = np.zeros(n)
    for k in range(8):
        cible = gauche if k % 2 == 0 else droite
        cible[k * d:k * d + len(g)] += g * (0.55 ** k) * (1 if k == 0 else 0.8)
    return np.stack([gauche + 0.3 * droite, droite + 0.3 * gauche])


SONS = {
    "PADS": [
        ("36 Klaxon deux tons", klaxon),
        ("37 Porte lourde qui s'ouvre", porte_lourde),
        ("38 Cle dans la serrure", cle_serrure),
        ("39 Pieces de monnaie", pieces),
        ("40 Tasse de cafe posee", tasse_cafe),
        ("41 Papier de croissant froisse", papier_croissant),
        ("42 Douche qui demarre", douche),
        ("43 Goutte seule avec echo", goutte_echo),
    ],
    "KICK": [("36 Kick rond (la)", kick)],
    "PERCUS": [
        ("36 Charley ferme", lambda: charley(False)),
        ("37 Charley ouvert", lambda: charley(True)),
        ("38 Goutte seche", goutte_seche),
        ("39 Cles qui tintent", cles_tintent),
        ("40 Clap de voute", clap_voute),
        ("41 Shaker vapeur", shaker_vapeur),
    ],
    "INSTRUMENTS": [
        ("Basse ronde - racine A1", basse_ronde),
        ("Goutte accordee - racine A4", goutte_accordee),
        ("Vapeur nappe - racine A3", vapeur_nappe),
    ],
}


# ── MIDI ────────────────────────────────────────────────────────────────────
PPQ = 480
MESURE = 4 * PPQ


def vlq(n):
    out = [n & 0x7F]
    n >>= 7
    while n:
        out.insert(0, (n & 0x7F) | 0x80)
        n >>= 7
    return bytes(out)


def ecrire_mid(chemin, nom, notes, mesures):
    """notes : liste de (début en noires, durée en noires, note, vélocité)."""
    ev = []
    for debut, duree, note, vel in notes:
        a = int(round(debut * PPQ))
        b = int(round((debut + duree) * PPQ)) - 1
        assert 0 <= a < mesures * MESURE, (chemin, debut)
        b = min(b, mesures * MESURE - 1)
        vel = int(max(1, min(127, vel)))
        ev.append((a, 1, bytes([0x90, note, vel])))
        ev.append((b, 0, bytes([0x80, note, 0])))
    ev.sort(key=lambda e: (e[0], e[1]))
    us = int(60_000_000 / TEMPO)
    corps = b"\x00\xff\x03" + vlq(len(nom.encode())) + nom.encode()
    corps += b"\x00\xff\x51\x03" + us.to_bytes(3, "big")
    corps += b"\x00\xff\x58\x04\x04\x02\x18\x08"
    tps = 0
    for t, _, msg in ev:
        corps += vlq(t - tps) + msg
        tps = t
    corps += vlq(mesures * MESURE - tps) + b"\xff\x2f\x00"   # fin de piste pile en fin de boucle
    with open(chemin, "wb") as fh:
        fh.write(b"MThd" + struct.pack(">IHHH", 6, 0, 1, PPQ))
        fh.write(b"MTrk" + struct.pack(">I", len(corps)) + corps)


def h(v, ecart=6):
    """Vélocité légèrement humaine."""
    return v + int(rng.integers(-ecart, ecart + 1))


# Notes utiles (Live : 36 = C1 = do1)
A1, C2, D2, E1, E2, F1, G1 = 33, 36, 38, 28, 40, 29, 31
PENTA = [57, 60, 62, 64, 67, 69, 72, 74, 76, 79, 81, 84]   # la mineur penta, la3 → do6

# Kit PERCUS
CH, CHO, GS, CL, CLAP, SH = 36, 37, 38, 39, 40, 41


def quatre(mesures, vel=110, debut=0):
    return [(debut + m * 4 + b, 0.5, 36, h(vel, 4) if b else vel) for m in range(mesures) for b in range(4)]


def kick_clips():
    c = {}
    c[3] = (4, quatre(4, 104))
    n = quatre(8, 122)
    n.append((8 * 4 - 0.25, 0.25, 36, 70))                 # petit coup fantôme avant le retour
    c[4] = (8, n)
    n = quatre(4, 100)
    n += [(16 + i * 0.5, 0.25, 36, 90 + i * 2) for i in range(8)]      # croches
    n += [(20 + i * 0.25, 0.2, 36, 80 + i * 3) for i in range(16)]     # doubles : roulement
    n += [(28 + i * 0.25, 0.2, 36, 100 + i) for i in range(12)]
    c[6] = (8, n)
    n = quatre(8, 124)
    for m in range(8):
        if m % 2 == 1:
            n.append((m * 4 + 2.75, 0.25, 36, 72))        # syncope du drop 2
    c[8] = (8, n)
    return c


def percus_clips():
    c = {}
    # 2 GLYCINE — très léger : gouttes sèches éparses, shaker doux
    n = [(m * 4 + b + 0.5, 0.2, SH, h(42)) for m in range(8) for b in range(4)]
    n += [(float(p), 0.2, GS, h(70)) for p in rng.choice(np.arange(0, 32, 0.5), 9, replace=False)]
    n.append((31.5, 0.2, GS, 60))
    c[2] = (8, n)

    def complet(mesures, vel, extra_gouttes, clap_flam=False, accents=(0, 2)):
        n = []
        for m in range(mesures):
            for s in range(16):
                p = m * 4 + s * 0.25
                if s % 4 == 2:
                    n.append((p, 0.4, CHO, h(vel - 10)))
                else:
                    n.append((p, 0.1, CH, h(vel - (0 if s % 4 in accents else 35))))
            for b in (1, 3):
                if clap_flam:
                    n.append((m * 4 + b - 0.06, 0.1, CLAP, h(55)))
                n.append((m * 4 + b, 0.2, CLAP, h(vel)))
        for p in rng.choice(np.arange(0, mesures * 4, 0.25), extra_gouttes, replace=False):
            n.append((float(p), 0.1, GS, h(75)))
        return n

    n = complet(4, 98, 4)
    n.append((0.0, 0.5, CL, 100))                          # les clés tintent : Dudul rend la clé
    c[3] = (4, n)
    c[4] = (8, complet(8, 112, 14))
    # 5 LA DOUCHE — shaker qui s'éteint, dernières gouttes
    n = [(m * 4 + b + 0.5, 0.2, SH, max(20, 70 - m * 7)) for m in range(8) for b in range(4)]
    n += [(float(p), 0.1, GS, h(60)) for p in rng.choice(np.arange(0, 32, 0.5), 6, replace=False)]
    c[5] = (8, n)
    # 6 MONTEE — charleys + roulement de claps qui accélère
    n = []
    for m in range(8):
        for s in range(16):
            n.append((m * 4 + s * 0.25, 0.1, CH, h(60 + m * 6)))
        pas = 1.0 if m < 4 else (0.5 if m < 6 else 0.25)
        k = 0.0
        while k < 4:
            n.append((m * 4 + k, 0.1, CLAP, min(127, 60 + m * 8 + int(k * 3))))
            k += pas
    c[6] = (8, n)
    # 7 BREAK — respiration
    n = [(float(p), 0.1, GS, h(65)) for p in rng.choice(np.arange(0, 32, 0.5), 12, replace=False)]
    n += [(m * 4 + 2.5, 0.2, SH, h(40)) for m in range(8)]
    n.append((31.5, 0.2, SH, 45))
    c[7] = (8, n)
    n = complet(8, 112, 10, clap_flam=True, accents=(0, 3))
    n += [(m * 4, 0.5, CL, 85) for m in (0, 4)]
    c[8] = (8, n)
    return c


def basse_clips():
    c = {}
    # 3 LA CLE — basse en contretemps (croches), la | la | fa | sol
    n = []
    for m, r in enumerate([A1, A1, F1, G1]):
        for b in range(4):
            n.append((m * 4 + b + 0.5, 0.4, r, h(100)))
    c[3] = (4, n)
    # 4 ROUVREZ — basse roulante en doubles, la | fa | do | sol (2 mesures chacun)
    n = []
    for m, r in enumerate([A1, A1, F1, F1, C2, C2, G1, G1]):
        for s in range(16):
            if s % 4 == 0:
                continue                                  # on laisse le temps au kick
            note = r + (12 if s in (7, 15) else 0)
            n.append((m * 4 + s * 0.25, 0.2, note, h(110 if s % 4 == 2 else 92)))
    c[4] = (8, n)
    # 5 LA DOUCHE — une longue note ronde qui s'éteint
    c[5] = (8, [(0, 16, A1, 100), (16, 15.5, A1, 70)])
    # 6 MONTEE — croches qui pompent, puis montée d'octave
    n = []
    for m in range(8):
        r = A1 if m < 6 else E1 + 12
        for b in range(8):
            if b % 2 == 0 and m < 6:
                continue
            n.append((m * 4 + b * 0.5, 0.35, r + (12 if m == 7 and b >= 4 else 0), h(85 + m * 5)))
    c[6] = (8, n)
    # 8 DROP 2 — autre ligne : syncopée, la | sol | fa | mi (cadence andalouse)
    n = []
    motif = [(0.0, 0.5), (0.75, 0.25), (1.5, 0.5), (2.5, 0.25), (2.75, 0.5), (3.5, 0.25)]
    for m, r in enumerate([A1, A1, G1, G1, F1, F1, E1, E1]):
        for k, (p, d) in enumerate(motif):
            note = r + (12 if k in (2, 5) else 0)
            n.append((m * 4 + p, d, note, h(112 if k == 0 else 96)))
    c[8] = (8, n)
    return c


def gouttes_clips():
    c = {}

    def eparses(debut, fin, nombre, notes, vel, duree=0.5):
        pos = sorted(rng.choice(np.arange(debut, fin, 0.5), nombre, replace=False))
        return [(float(p), duree, int(rng.choice(notes)), h(vel, 10)) for p in pos]

    # 1 KLAXON — mesure 1 vide (le klaxon), puis gouttes accordées
    n = eparses(4, 31.5, 22, PENTA[3:10], 85)
    n.append((31.5, 0.5, 69, 80))
    c[1] = (8, n)
    # 2 GLYCINE — motif lent, place pour la voix
    motif = [69, 72, 76, 74, 72, 69, 67, 64]
    n = [(i * 4.0, 1.5, motif[i], h(80)) for i in range(8)]
    n += [(i * 4.0 + 2.5, 0.5, motif[i] + 12, h(55)) for i in range(0, 8, 2)]
    n.append((31.0, 0.5, 69, 60))
    c[2] = (8, n)
    # 3 LA CLE — arpège en croches
    arp = [69, 72, 76, 72, 74, 72, 69, 67]
    n = []
    for m in range(4):
        for k in range(8):
            if (m, k) in [(1, 3), (3, 7)]:
                continue
            n.append((m * 4 + k * 0.5, 0.4, arp[k] + (12 if m == 2 and k in (2, 4) else 0), h(88)))
    n.append((15.5, 0.4, 67, 80))
    c[3] = (4, n)
    # 4 ROUVREZ L'EAU — le motif du refrain : « Rou-vrez l'eau »
    refrain = [(0, 1, 76), (1, 1, 74), (2, 2, 69), (4, 1, 76), (5, 1, 74), (6, 2, 69),
               (8, 0.5, 72), (8.5, 0.5, 74), (9, 1, 76), (10, 1, 79), (11, 1, 76), (12, 4, 74)]
    n = [(p, d * 0.9, k, h(100)) for p, d, k in refrain]
    n += [(16 + p, d * 0.9, k, h(104)) for p, d, k in refrain[:9]]
    n += [(26.0, 1, 72, 100), (27.0, 1, 74, 100), (28.0, 3.5, 69, 108)]
    n += [(p + 0.75, 0.25, 81, h(60)) for p in range(0, 32, 2)]       # éclaboussures
    c[4] = (8, n)
    # 5 LA DOUCHE — dernières gouttes, qui descendent et s'espacent
    n = []
    pos, notes = 0.0, PENTA[::-1][:10]
    for i, k in enumerate(notes):
        n.append((pos, 0.6, k, max(35, 95 - i * 6)))
        pos += 1.0 + i * 0.35
    n.append((31.0, 0.5, 57, 40))
    c[5] = (8, n)
    # 6 MONTEE — densité et hauteur qui montent
    n = []
    for m in range(8):
        pas = [1, 1, 0.5, 0.5, 0.5, 0.25, 0.25, 0.25][m]
        k = 0.0
        while k < 4:
            idx = min(len(PENTA) - 1, m + int(k / pas) % 5)
            n.append((m * 4 + k, pas * 0.8, PENTA[idx], min(127, 70 + m * 7)))
            k += pas
    c[6] = (8, n)
    # 7 BREAK — doux, plus aigu
    n = eparses(0, 31.5, 14, PENTA[5:11], 70, 1.0)
    n.append((31.5, 0.5, 76, 60))
    c[7] = (8, n)
    # 8 DROP 2 — variante du refrain, en contretemps
    n = [(p + 0.5, d * 0.8, k + (12 if i % 4 == 3 else 0), h(98)) for i, (p, d, k) in enumerate(refrain)]
    n += [(16 + p + 0.5, d * 0.8, k, h(102)) for p, d, k in refrain[:9]]
    n += [(26.5, 1, 74, 100), (28.0, 3.5, 76, 108)]
    n += [(p + 0.25, 0.25, 84, h(55)) for p in range(1, 32, 2)]
    c[8] = (8, n)
    return c


def accord(debut, duree, notes, vel):
    return [(debut, duree, k, h(vel, 4)) for k in notes]


Am, Am9, F, Fmaj7, C, G, E, Gsus = [57, 60, 64], [57, 60, 64, 71], [53, 57, 60], [53, 57, 60, 64], \
    [55, 60, 64], [55, 59, 62], [56, 59, 64], [55, 60, 62]


def vapeur_clips():
    c = {}
    c[2] = (8, accord(0, 15.9, Am, 60) + accord(16, 15.9, Fmaj7, 58))                     # froid
    c[3] = (4, sum([accord(i * 4, 3.9, ch, 75) for i, ch in enumerate([Am, F, C, G])], []))  # tiède
    c[4] = (8, sum([accord(i * 8, 7.9, ch, 98) for i, ch in enumerate([Am9, Fmaj7, C, Gsus])], []))  # chaud
    c[5] = (8, accord(0, 31.9, Am9, 70))
    c[6] = (8, accord(0, 15.9, Am, 80) + accord(16, 15.9, E, 95) +
            [(16 + i * 2, 1.9, 64 + [0, 2, 4, 5, 7, 9, 11, 12][i], 70 + i * 6) for i in range(8)])
    c[7] = (8, accord(0, 15.9, Fmaj7, 62) + accord(16, 15.9, Am9, 62))
    c[8] = (8, sum([accord(i * 8, 7.9, ch, 98) for i, ch in enumerate([Am9, G, Fmaj7, E])], []))
    return c


def pads_clips():
    # Un seul coup par clip : coupe « Loop » sur ces clips dans Live (voir LISEZ-MOI).
    return {
        1: (8, [(0, 2, 36, 120)]),                          # klaxon, puis les gouttes partent
        3: (4, [(0, 2, 37, 110), (2, 1, 38, 115)]),         # la porte, la clé
        5: (8, [(0, 16, 42, 115)]),                         # la douche démarre
    }


SCENES = {1: "KLAXON", 2: "GLYCINE", 3: "LA CLE", 4: "ROUVREZ L'EAU", 5: "LA DOUCHE",
          6: "MONTEE", 7: "BREAK", 8: "DROP 2"}
PISTES = [("1 KICK", kick_clips), ("2 PERCUS", percus_clips), ("3 BASSE", basse_clips),
          ("4 GOUTTES", gouttes_clips), ("5 VAPEUR", vapeur_clips), ("6 PADS", pads_clips)]


def main():
    for dossier, sons in SONS.items():
        os.makedirs(os.path.join(SAMPLES, dossier), exist_ok=True)
        for nom, fn in sons:
            ecrire_wav(os.path.join(SAMPLES, dossier, nom + ".wav"), fn())
            print("son   ", dossier, "/", nom)
    total = 0
    for piste, fn in PISTES:
        rep = os.path.join(CLIPS, piste)
        os.makedirs(rep, exist_ok=True)
        for f in os.listdir(rep):
            if f.endswith(".mid"):
                os.remove(os.path.join(rep, f))
        nom_piste = piste.split(" ", 1)[1]
        for s, (mesures, notes) in sorted(fn().items()):
            nom = f"{s} {SCENES[s]} - {nom_piste}"
            fichier = nom.replace("'", "") + ".mid"
            ecrire_mid(os.path.join(rep, fichier), nom, notes, mesures)
            total += 1
            print("clip  ", piste, "/", fichier, f"({mesures} mesures, {len(notes)} notes)")
    print(f"\n{total} clips, tempo {TEMPO} BPM.")


if __name__ == "__main__":
    main()
