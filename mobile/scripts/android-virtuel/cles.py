"""Lit l'adresse et la clé publiques de Supabase dans le JavaScript du site public."""
import re, sys, urllib.request
S = 'https://www.tiroir.app'
def get(u):
    r = urllib.request.Request(u, headers={'User-Agent': 'Mozilla/5.0'})
    return urllib.request.urlopen(r, timeout=30).read().decode('utf8', 'ignore')
js = set()
for p in ('/', '/login', '/auth', '/privacy'):
    try: js |= set(re.findall(r'/_next/static/[^"\' ]+?\.js', get(S + p)))
    except Exception as e: print(p, e, file=sys.stderr)
url = cle = None
for j in sorted(js):
    try: t = get(S + j)
    except Exception: continue
    url = url or next(iter(re.findall(r'https://[a-z]{20}\.supabase\.co', t)), None)
    cle = cle or next(iter(re.findall(r'sb_publishable_[\w-]+|eyJ[\w-]+\.eyJ[\w-]+\.[\w-]+', t)), None)
    if url and cle: break
if not (url and cle): sys.exit(f'clés introuvables ({len(js)} fichiers lus)')
if cle.startswith('eyJ'):
    import base64, json
    c = cle.split('.')[1]; role = json.loads(base64.urlsafe_b64decode(c + '=' * (-len(c) % 4))).get('role')
    if role != 'anon': sys.exit('clé inattendue, arrêt')
print(f'EXPO_PUBLIC_SUPABASE_URL={url}\nEXPO_PUBLIC_SUPABASE_ANON_KEY={cle}')
