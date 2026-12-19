#!/usr/bin/env python3
"""Publication du client Intrusion avec contournement du cache CDN.

kitsune.ovh est derrière Cloudflare, qui met en cache les .css/.js/.png ~4 h
(l'origine renvoie `cache-control: max-age=14400`). Ni Ctrl+Shift+R ni un
rechargement forcé ne purgent le cache du CDN : la seule façon fiable de publier
une modification est de **changer l'URL** des fichiers.

On versionne par **chemin** (et non par query string) :

    js/            (sources, servent aussi aux tests Node)
    js-<version>/  copie publiée, référencée par les pages
    css/intrusion-<version>.css

Pourquoi pas `?v=…` sur les imports : deux URLs différentes du même module créent
deux instances distinctes en ES modules ; les singletons du jeu (Manager, Stage,
Progress…) seraient dupliqués si un seul import était oublié. Avec un dossier
versionné, les imports relatifs restent inchangés et cohérents.

Les données (xml/, gfx/) sont chargées par `fetch` : pour elles un `?v=` suffit,
via `js-<version>/game/version.js`.

Usage :
    python3 bust_cache.py            publie une nouvelle version
    python3 bust_cache.py --check    affiche la version calculée
    python3 bust_cache.py --clean    supprime les copies publiées obsolètes
"""
import hashlib, os, re, shutil, sys

SITE = os.environ.get('WEB_ROOT') or os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'web')
HTML = ['index.html', 'boutique.html', 'decks.html', 'profil.html', 'disque.html', 'bonus.html',
        'classement.html', 'debrief.html', 'aide.html', 'connexion.html', 'gestion.html']


def walk_js(root):
    out = []
    for base, _, files in os.walk(root):
        out += [os.path.join(base, f) for f in files if f.endswith('.js')]
    return sorted(out)


def compute_version():
    h = hashlib.sha1()
    paths = walk_js(os.path.join(SITE, 'js'))
    paths += [os.path.join(SITE, f) for f in HTML]
    paths += [os.path.join(SITE, 'css', 'intrusion.css'),
              os.path.join(SITE, 'gfx', 'atlas.json'),
              os.path.join(SITE, 'gfx', 'atlas.png')]
    for p in paths:
        if not os.path.exists(p):
            continue
        with open(p, 'rb') as fh:
            data = fh.read()
        # neutralise les références de version pour que le hash soit stable
        data = re.sub(rb'js-[0-9a-f]{8}/', b'js/', data)
        data = re.sub(rb'intrusion-[0-9a-f]{8}\.css', b'intrusion.css', data)
        data = re.sub(rb"V = '[0-9a-f]{8}'", b"V = 'dev'", data)
        h.update(os.path.relpath(p, SITE).encode())
        h.update(data)
    return h.hexdigest()[:8]


def clean(keep=None):
    removed = []
    for name in os.listdir(SITE):
        if re.fullmatch(r'js-[0-9a-f]{8}', name) and name != keep:
            shutil.rmtree(os.path.join(SITE, name))
            removed.append(name)
    cssdir = os.path.join(SITE, 'css')
    for name in os.listdir(cssdir):
        m = re.fullmatch(r'intrusion-([0-9a-f]{8})\.css', name)
        if m and (keep is None or m.group(1) != keep.replace('js-', '')):
            os.remove(os.path.join(cssdir, name))
            removed.append('css/' + name)
    return removed


V = compute_version()
if '--check' in sys.argv:
    print(V)
    sys.exit(0)
if '--clean' in sys.argv and '--publish' not in sys.argv:
    print('supprimé :', ', '.join(clean()) or '(rien)')
    sys.exit(0)

jsdir = f'js-{V}'
dst = os.path.join(SITE, jsdir)

# 1. copie des sources JS dans le dossier versionné
if os.path.exists(dst):
    shutil.rmtree(dst)
shutil.copytree(os.path.join(SITE, 'js'), dst)

# 2. version des données (xml/, gfx/) pour cette copie
with open(os.path.join(dst, 'game', 'version.js'), 'w', encoding='utf-8') as f:
    f.write('// généré par intrusion-server/bust_cache.py\n')
    f.write(f"export const V = '{V}';\n")

# 3. CSS versionné
shutil.copyfile(os.path.join(SITE, 'css', 'intrusion.css'),
                os.path.join(SITE, 'css', f'intrusion-{V}.css'))

# 4. pages : pointent vers les copies versionnées
changed = []
for name in HTML:
    p = os.path.join(SITE, name)
    if not os.path.exists(p):
        continue
    s = open(p, encoding='utf-8').read()
    orig = s
    s = re.sub(r'css/(?:intrusion|intrusion-[0-9a-f]{8})\.css', f'css/intrusion-{V}.css', s)
    s = re.sub(r'(src=")(?:js|js-[0-9a-f]{8})/', rf'\1{jsdir}/', s)
    s = re.sub(r"(from\s+'\./)(?:js|js-[0-9a-f]{8})/", rf"\1{jsdir}/", s)
    s = re.sub(r"(import\('\./)(?:js|js-[0-9a-f]{8})/", rf"\1{jsdir}/", s)
    if s != orig:
        open(p, 'w', encoding='utf-8').write(s)
        changed.append(name)

removed = clean(keep=jsdir)

print('version publiée :', V)
print('dossier         :', jsdir, '+ css/intrusion-%s.css' % V)
print('pages réécrites :', ', '.join(changed) or '(aucune)')
if removed:
    print('anciennes copies supprimées :', ', '.join(removed))
print()
print('Les sources restent dans js/ et css/intrusion.css (utilisées par les tests Node).')
print('Relancer ce script après chaque modification du client.')
