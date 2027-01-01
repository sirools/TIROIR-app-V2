"""Installe l'app sur l'émulateur, ouvre ses écrans, capture, et relève les plantages."""
import os, re, subprocess, sys, time
import xml.etree.ElementTree as ET
apk, nom = sys.argv[1:3]; PKG = 'com.tiroir.app'
os.makedirs('sortie', exist_ok=True); bilan = []
def adb(*a, bin=False):
    r = subprocess.run(['adb', *a], capture_output=True, timeout=180)
    return r.stdout if bin else r.stdout.decode('utf8', 'ignore') + r.stderr.decode('utf8', 'ignore')
sh = lambda *a: adb('shell', *a)
def noeuds():
    for _ in range(4):
        sh('uiautomator', 'dump', '/sdcard/u.xml'); x = adb('exec-out', 'cat', '/sdcard/u.xml')
        try: return list(ET.fromstring(x[x.index('<?xml'):]).iter('node'))
        except Exception: time.sleep(2)
    return []
txt = lambda n: n.get('text') or n.get('content-desc') or ''
def centre(n):
    a, b, c, d = map(int, re.findall(r'\d+', n.get('bounds'))); return str((a + c) // 2), str((b + d) // 2)
def note(etape, dep):
    """dep : motif attendu à l'écran, ou None."""
    open(f'sortie/{etape}.png', 'wb').write(adb('exec-out', 'screencap', '-p', bin=True))
    ns = noeuds(); t = ' | '.join(filter(None, map(txt, ns)))
    vivant = bool(sh('pidof', PKG).strip())
    devant = any(n.get('package') == PKG for n in ns)
    ok = vivant and devant and (dep is None or re.search(dep, t, re.I) is not None)
    bilan.append(ok); print(f"{'OK ' if ok else 'ECHEC'} {etape} vivant={vivant} devant={devant} texte={t[:700]}", flush=True)
    return ns
def touche(motif):
    for n in noeuds():
        if re.search(motif, txt(n), re.I): sh('input', 'tap', *centre(n)); time.sleep(3); return True
    print('introuvable:', motif); bilan.append(False); return False
def lien(u, att=6):
    sh('am', 'start', '-W', '-a', 'android.intent.action.VIEW', '-d', u, PKG); time.sleep(att)
print(adb('install', '-r', apk)); print(sh('getprop', 'ro.build.version.release'))
print(re.findall(r'version\w+=\S+', sh('dumpsys', 'package', PKG))[:3])
adb('logcat', '-c')
print(sh('am', 'start', '-W', '-n', PKG + '/.MainActivity')); time.sleep(20)
if 'sansgarde' in nom:
    note('01-accueil', None)
    for i, r in enumerate(['paywall', 'settings', 'profile', 'collections', 'search', 'capture', 'assistant', 'shares'], 2):
        lien('tiroir://' + r); note(f'{i:02}-{r}', None)
        if r == 'paywall':
            for k in range(3):
                sh('input', 'swipe', '540', '1700', '540', '600', '400'); time.sleep(2); note(f'{i:02}-{r}-bas{k+1}', None)
else:
    note('01-connexion', r'password|mot de passe')
    ch = [n for n in noeuds() if 'EditText' in n.get('class', '')]
    if len(ch) >= 2:
        sh('input', 'tap', *centre(ch[0])); time.sleep(2); sh('input', 'text', 'essai@example.com'); time.sleep(1)
        note('02-clavier', None)
        sh('input', 'tap', *centre([n for n in noeuds() if 'EditText' in n.get('class', '')][1])); time.sleep(1)
        sh('input', 'text', 'pasUnVraiCompte1'); sh('input', 'keyevent', '66'); time.sleep(8)
        # Réponse du serveur attendue : identifiants refusés. Prouve que l'app parle au serveur.
        note('03-refus', r'incorrect|invalid|wrong')
    sh('input', 'keyevent', '111'); time.sleep(1)
    lien('tiroir://register'); note('04-inscription', None)
    lien('tiroir://forgot-password'); note('05-mot-de-passe-oublie', None)
    lien('tiroir://privacy'); note('06-confidentialite', r'privacy|confidentialit')
    lien('tiroir://s/lien-inexistant'); note('07-partage-inexistant', None)
    sh('input', 'keyevent', '3'); time.sleep(3)
    sh('am', 'start', '-n', PKG + '/.MainActivity'); time.sleep(4); note('08-retour-dans-app', None)
    sh('am', 'force-stop', PKG); sh('am', 'start', '-W', '-n', PKG + '/.MainActivity'); time.sleep(12); note('09-relance', r'password|mot de passe')
log = adb('logcat', '-d'); open('sortie/journal.txt', 'w').write(log)
pl = [l for l in log.splitlines() if re.search(r'FATAL EXCEPTION|ANR in ' + PKG + r'|Fatal signal|E ReactNativeJS|W ReactNativeJS', l)]
print('PLANTAGES ET ERREURS:', len(pl)); print('\n'.join(pl[:40]))
grave = [l for l in pl if 'ReactNativeJS' not in l and (PKG in l or 'FATAL' in l)]
print(f'BILAN {nom}: {sum(bilan)}/{len(bilan)} étapes, {len(grave)} plantage(s)')
sys.exit(0 if all(bilan) and not grave else 1)
