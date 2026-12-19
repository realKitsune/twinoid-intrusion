# Intrusion — conversion JS du jeu Flash (Motion Twin)

Portage complet du jeu Flash `Intrusion` (Haxe/AS2, 600×400) en JavaScript/canvas,
sur le modèle du portage Snake.

- **Client** : `web/` → https://intrusion.kitsune.ovh/
  (ancienne adresse `https://kitsune.ovh/intrusion/` redirigée)
- **Serveur** : `server/` (Node + Postgres, port 4001, 127.0.0.1)
- **Source d'origine** : `<sources Flash>/Intrusion_flash/`

Les trois jeux du site (Snake, Intrusion, Fever) partagent la base `kitsune`, la table
`users` (comptes), la table `mt_sessions` (cookie `mt_token` sur `.kitsune.ovh`) et les
jetons (`users.tokens`).

## Installation

### Prérequis

| Composant | Version testée | Rôle |
|---|---|---|
| Debian | 13 | hôte |
| Node.js | 20.x | serveur API (`server.js`, ES modules) |
| PostgreSQL | 17 | base `kitsune` |
| Apache 2.4 | + `mod_proxy`, `mod_proxy_http`, `mod_rewrite`, `mod_headers`, `mod_ssl` | sert le client, proxifie `/api/` |
| Certificat TLS | Let's Encrypt | HTTPS obligatoire (cookie `Secure`) |
| Python 3 + Pillow | 3.13 / 12 | `bust_cache.py`, pipeline d'assets |
| Java + JPEXS ffdec | `~/tools/jre`, `~/tools/ffdec/ffdec.jar` | uniquement pour régénérer `gfx/atlas.*` depuis `_gfx.swf` |

Paquets npm (`package.json`) : `express`, `pg`, `bcryptjs`, `canvas`.

### Base de données

```bash
sudo -u postgres createdb kitsune
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f server/schema.sql   # rejouable, commun aux 3 jeux
```

`schema.sql` : `users`, `users_uid_seq`, `mt_sessions` et les tables `mt_intrusion_*`
(voir le tableau plus bas). Elles sont aussi créées/complétées au démarrage
(`CREATE TABLE IF NOT EXISTS`, `ALTER TABLE … ADD COLUMN IF NOT EXISTS`).
Conventions des comptes : login en minuscules, mot de passe comparé en majuscules,
bcrypt ; `uid 0` = administration (`ADMIN_UID`).

### Serveur

```bash
cd server/
npm install
cp ../snake-server/.env.example .env      # puis DATABASE_URL
./start.sh                                 # nohup PORT=4001 node server.js
tail -f logs/intrusion-server.log
```

| Variable | Défaut | Rôle |
|---|---|---|
| `DATABASE_URL` | — (obligatoire) | connexion Postgres |
| `PORT` | 4001 | port d'écoute (127.0.0.1) |
| `COOKIE_DOMAIN` | `.kitsune.ovh` | domaine du cookie `mt_token` |
| `INTRUSION_NETCHECK_ENFORCE` | 0 | `1` pour sanctionner les rapports de mission incohérents avec le réseau régénéré |
| `YOUTUBE_API_KEY` | vide | recherche de médias pour le disque dur (optionnel) |

Redémarrage : tuer le `node server.js` dont le cwd est `intrusion-server` (ne pas
utiliser `pkill -f` sur la ligne de commande : il tue aussi le shell appelant), puis
`./start.sh` (refuse de relancer si déjà lancé).

### Serveur web (Apache / nginx)

Voir les modèles prêts à adapter dans [`deploy/`](../deploy/) et la section « Serveur web » du README principal.

### Assets (optionnel)

`<sources Flash>/Intrusion_flash/tools/build_assets.py` reconstruit
`gfx/atlas.png` + `gfx/atlas.json` (et les polices TTF) depuis `_gfx.swf` via ffdec.
Toute correction visuelle passe par ce script, pas par des retouches à la main.
`js/game/missiongen.js` est partagé client/serveur (mission régénérée des deux côtés
depuis le seed : ne pas changer l'ordre des tirages sans vérifier que client et serveur retombent sur la même mission).

### Sauvegarde / restauration

- Archive : `tar -czf intrusion_AAAAMMJJ.tar.gz --exclude=node_modules -C <racine du site>/ intrusion -C ~ intrusion-server`
- Base : `pg_dump kitsune -t users -t mt_sessions -t 'mt_intrusion_*' > intrusion.sql`
- Restauration : recopier `client/` et `server/`, `npm install`, `.env`, `psql -f`,
  `bust_cache.py`, `start.sh`.

Log : `logs/intrusion-server.log`.

## Publier une modification du client (IMPORTANT)

kitsune.ovh est derrière **Cloudflare**, qui met en cache les `.js`/`.css`/`.png`
pendant ~4 h (l'origine renvoie `cache-control: max-age=14400`). Modifier un fichier
en place ne suffit pas : le CDN continue de servir l'ancienne version, et
Ctrl+Shift+R n'y change rien (il ne purge que le cache du navigateur).

Après **toute** modification de `js/`, `css/` ou d'un asset :

```bash
python3 server/bust_cache.py
```

Le script copie `js/` vers `js-<hash>/`, `css/intrusion.css` vers
`css/intrusion-<hash>.css`, réécrit les pages pour pointer dessus et supprime les
copies obsolètes. Comme `index.html` n'est pas mis en cache par Cloudflare
(`cf-cache-status: DYNAMIC`), les nouvelles URLs sont vues immédiatement, sans purge.

Le versionnage se fait **par chemin et non par `?v=`** : en ES modules, deux URLs du
même fichier créent deux instances distinctes, ce qui dupliquerait les singletons du
jeu (`Manager`, `Stage`, `Progress`…) si un import était oublié. Les données chargées
par `fetch` (`xml/`, `gfx/atlas.*`), elles, portent bien un `?v=` fourni par
`js-<hash>/game/version.js`.

**En-tête `no-cache` sur les `.html` (recommandé).** Les assets sont versionnés, mais les
pages `.html` gardent la même URL et sont le seul point d'entrée vers la bonne version —
or l'origine ne renvoie aucun en-tête de cache pour elles. Sans en-tête, le navigateur
applique son heuristique et peut resservir la page sans revalider : il charge alors
l'ancien dossier `js-<hash>`, lui aussi en cache, et le joueur tourne sur un client
périmé. Symptôme observé : `/mission/init` répond `no_mission`, l'ancien client ne connaît
pas ce cas, bascule en mode démo et lance le tutoriel au lieu de la liste des missions.
Les modèles de `deploy/` posent `Cache-Control: no-cache, must-revalidate` sur les seuls
`.html` (les assets versionnés gardent leur cache).

## Base de données

Même base que Snake (`DATABASE_URL` du `.env`, base `kitsune`).
La table `users` est **commune** avec Snake ; toutes les autres tables sont préfixées
`mt_intrusion_` et créées automatiquement au démarrage :

| table | contenu |
|---|---|
| `mt_intrusion_sessions` | jetons de session (cookie `mt_intrusion_token`) |
| `mt_intrusion_players` | xp, crédits, chipset équipé, BIOS, stats, préférences |
| `mt_intrusion_viruses` | virus achetés |
| `mt_intrusion_chipsets` | chipsets achetés |
| `mt_intrusion_decks` | decks (4 max), avec leur taille et le favori |
| `mt_intrusion_missions` | missions générées, tentatives, résultats |
| `mt_intrusion_files` | fichiers copiés pendant les missions |
| `mt_intrusion_media` | cache des recherches vidéo/image (30 jours) |

## API (proxifiée sous `/api/` du sous-domaine, ex-`/intrusion/api/`)

`POST /login` · `POST /register` · `POST /logout` · `GET /me` · `POST /prefs`
`GET /mission/init` (PInit du client) · `POST /mission/start` · `POST /mission/end`
· `GET /mission/offers` · `POST /mission/choose` · `POST /mission/reroll` · `GET /mission/debrief/:id`
`GET /shop` · `POST /shop/buy` · `POST /chipset/equip` · `GET /ranking` · `GET /media/search`
`POST /decks/save` · `/decks/rename` · `/decks/create` · `/decks/grow` · `/decks/favorite` · `/decks/delete`

La mission est générée **des deux côtés** à partir du même seed (`missiongen.js` est
partagé par le client et le serveur) : le serveur ne stocke que seed / niveau / type /
primes, le client reconstruit les textes et le réseau localement. La parité est
vérifiée par `node -e` (voir historique) et par les scripts de test.

## Missions du jour

Les trois premiers niveaux sont les tutoriels : ils s'enchaînent d'office, sans choix.
Au-delà, le joueur retient lui-même son contrat dans la liste du jour, comme sur le site
d'origine — dont l'habillage contient les cinq états de mission (`mission_easy`,
`mission_medium`, `mission_hard`, `mission_blocked`, `mission_done`).

- **Cinq propositions par jour**, de niveaux `[gl-1, gl, gl, gl+1, gl+2]` : facile (verte),
  moyenne ×2 (jaune), difficile (rouge), et une dernière hors de portée (grise barrée) qui
  donne un aperçu du palier suivant. Le niveau facile ne descend jamais sous 4, les
  niveaux 1 à 3 étant réservés aux tutoriels.
- **Liste reproductible** : le seed de chaque emplacement vient de
  `sha1(uid | jour | slot)`, le jour étant la date à Paris. Elle est donc stable dans la
  journée et se renouvelle à minuit, sans rien stocker.
- **Une tentative = une partie terminée.** `tries` était incrémenté au démarrage du
  client : recharger la page de jeu consommait une tentative et faisait fondre la prime
  (un joueur s'est retrouvé à « 13 tentatives sur 10 » sans avoir joué). Le compteur monte
  désormais dans `/mission/end`, et la prime est calculée sur les tentatives déjà
  terminées.
- **Une offre est identifiée par (seed, niveau).** Le seed du jour ne dépend que de
  `uid|jour|emplacement` : si le niveau du joueur change dans la journée, l'emplacement
  reste mais son niveau — donc sa mission — change. Le rapprochement par seed seul
  rattachait alors la partie jouée à l'ancienne offre, avec ses tentatives et son état.
- **Toutes jouables** : le joueur enchaîne les contrats de la liste. Une mission accomplie
  est cochée et ne peut plus être reprise ; une mission ratée peut l'être, les tentatives
  déjà consommées continuant de réduire la prime (`TRIES_REDUC`, prime nulle au dixième
  essai — règle du jeu d'origine).
- **`PInit._gl` porte le niveau de la mission**, pas celui du joueur : c'est lui que le
  client passe à `MissionGen.generate` et qui règle la difficulté en jeu (`gameDiff`,
  durée d'alarme, virus cachés disponibles). Le niveau du joueur reste celui du bandeau.
- Le serveur calcule le type et la prime avec des textes stub, le client régénère le
  briefing complet avec les vrais XML (les textes dépendent du profil « contenu adulte ») :

## Page « Decks »

Reprise de l'écran d'origine (capture de référence : `jeux-alternatifs.com/im/ill/906.jpg`) :
un onglet par deck plus « Ajouter un deck ( 2500 ¢ ) », un panneau **CONTENU DU DECK**
(encart d'aide, emplacements numérotés, renommage, ré-initialisation, agrandissement,
favori) et un panneau **RÉSERVE**. Les virus se déposent au glisser-déposer entre les deux
panneaux ; un clic sur un virus de la réserve le place au premier emplacement libre, un
clic sur un emplacement le renvoie en réserve.

Le modèle de données a suivi : chaque deck porte sa **taille** et un indicateur
**favori** (`ALTER TABLE … ADD COLUMN IF NOT EXISTS`, appliqué au démarrage). Le favori
est envoyé en tête de `PInit._decks`, donc présélectionné en jeu.

Tarifs : la capture donne deux valeurs — 2500 ¢ pour un deck supplémentaire, 14000 ¢ pour
agrandir un deck de 6 emplacements. La suite n'est pas documentée : le coût **double** à
chaque palier (14000, 28000, 56000, 112000 jusqu'à 10 emplacements, plafond
`MAX_DECK_SIZE`). Les decks antérieurs aux tailles conservent leurs virus : `getDecks`
remonte la taille au contenu réel.

## Médias du disque dur (remplacement de `Live.hx`)

Le jeu d'origine cherchait une **vraie** vidéo (API YouTube) ou une **vraie** image (Yahoo
Image Search) à partir du nom du fichier copié, et l'affichait dans le panneau latéral
puis sur le disque dur — c'est ce qui donnait envie de copier des fichiers sans rapport
avec le contrat. Les deux services ont disparu.

`GET /media/search?kind=video|image&q=<mots-clés>` les remplace :

- **vidéos** : YouTube Data API v3 si `YOUTUBE_API_KEY` est présent dans le `.env`
  (`safeSearch=strict`, `videoEmbeddable=true`), sinon **SepiaSearch** (index PeerTube),
  qui ne demande aucune clé ;
- **images** : **Openverse** (`mature=false`), sans clé ;
- **cache** en base (`mt_intrusion_media`, clé `(kind, q)`, 30 jours) — les noms de
  fichiers reviennent d'une mission à l'autre, et les recherches infructueuses sont
  mémorisées aussi. Second appel : ~30 ms au lieu d'une requête réseau.

`embedData` conserve l'esprit du format d'origine en l'étendant :
`video|source|urlEmbed|page|titre` et `image|miniature|image|page|titre`. L'ancien format
`video|<mots-clés>` reste toléré et retombe sur le cadre de remplacement.

En jeu, la vignette est affichée avec une façade cliquable : l'iframe ne se charge qu'au
clic, pour qu'un lecteur tiers ne prenne pas le focus clavier en pleine partie. Sur la
page Disque dur, la vidéo est directement jouable et l'image ouvre son plein format.

## Assets

Régénération complète (atlas + polices) :

```bash
python3 <sources Flash>/Intrusion_flash/tools/build_assets.py [--force]
```

Le script :
1. `ffdec -swf2xml` de `client/swf/_gfx.swf` ;
2. retire des sprites tous les placements **nommés** et les champs texte (ils sont
   recréés en JS) → `gfx_mod.swf` ;
3. exporte les rendus statiques restants en PNG ×2 et les assemble dans
   `intrusion/gfx/atlas.png` ;
4. écrit `intrusion/gfx/atlas.json` : pour chaque clip, ses frames (position dans
   l'atlas + point de référence exact calculé depuis les bounds SWF), ses labels de
   frames, ses enfants nommés (position/échelle/rotation/alpha/profondeur), ses champs
   texte (police, taille, couleur, alignement), ses masques de calque (`clipDepth`,
   position animée frame par frame), **ses couches ordonnées** et **les tweens de ses
   enfants** (voir ci-dessous) ;
5. exporte les polices du SWF en TTF (`intrusion/font/`, copies sans espaces dans le nom).

### Ordre de profondeur, sous-clips animés et tweens

Trois points ont demandé un traitement particulier pour coller au rendu Flash :

- **Couches ordonnées.** Flash dessine par profondeur croissante. Le rendu aplati des
  éléments anonymes ne peut donc pas être systématiquement placé *sous* les enfants
  nommés : dans `tutoPop` par exemple, le fond `bg` est à la profondeur 1 et l'avatar de
  Circé aux profondeurs 3 à 10 — l'aplatir au fond faisait disparaître l'avatar derrière
  le fond. Le script découpe le rendu en couches (`layers`, avec le rang `zi` = nombre
  d'enfants qu'elles recouvrent) en synthétisant au besoin des copies filtrées du sprite
  dans `gfx_mod.swf` ; le moteur les intercale entre les enfants.
- **Enfants nommés dans les couches.** Le découpage en couches filtre par profondeur, or
  une même profondeur peut porter un décor anonyme sur une frame et un enfant nommé sur
  une autre : dans `fileIcon`, la profondeur 3 est un décor sur « parent »/« disconnect »
  et `lockIcon` sur « folder ». La copie de couche embarquait donc le cadenas dans son
  rendu aplati, et **tous** les dossiers l'affichaient, le `lockIcon._visible = false` du
  jeu n'ayant aucune prise dessus. Les copies retirent maintenant les placements recréés
  en JS, comme le fait `make_mod` pour le sprite principal.
- **Sous-clips animés anonymes.** Un sprite multi-frames placé sans nom (les parasites de
  l'écran de Circé) était figé dans le rendu aplati. Il est désormais promu en enfant
  (`_a<profondeur>`, marqué `auto`) et rejoue sa timeline en boucle comme en Flash.
- **Tweens.** Les `PlaceObject` de déplacement (sans `characterId`) animent position,
  alpha **et matrice** dans la timeline. Ils sont enregistrés par frame
  (`tr = [x, y, alphaMul, alphaAdd, a, b, c, d]`) et rejoués par le moteur — sans quoi la
  flèche du tutoriel ne bougeait pas, le losange des fichiers ne montait pas, les
  parasites de Circé restaient opaques et le sablier du popup « Connexion » restait figé
  sur un quart de tour (sa rotation ne passe que par la matrice).

Attention au nom d'attribut ffdec : l'alpha d'un `colorTransform` est `alphaMultTerm`
(et non `alphaMulTerm`). Le lire de travers rend tous les placements opaques.

### Matrices, marge des filtres et boîte géométrique

- **Matrice complète.** Les placements sont stockés sous forme de matrice linéaire
  (`mtx: [a,b,c,d]`) et non décomposés en rotation + échelle : certains contiennent un
  cisaillement (les titres de dossier et de réseau, affichés en perspective) qui n'est
  pas décomposable. Le moteur l'applique via `ctx.transform` après `_rotation`/`_xscale`.
- **Couche de rang 0.** Quand un clip est découpé en couches, celle de rang `zi == 0`
  passe sous tous les enfants : c'est le rendu de base du clip (`frames`). L'oublier
  faisait disparaître le fond — les icônes 3D des fichiers notamment.
- **Marge des filtres.** ffdec élargit le PNG exporté pour y loger l'ombre ou le halo :
  le popup `loading` mesure 384×64 en géométrie mais 476×168 en PNG. La marge est
  répartie autour de la boîte géométrique, d'où le recentrage de `ox`/`oy`. Sans lui le
  texte « Connexion <ip>… » tombait au-dessus de sa carte.
- **`bb` = boîte géométrique.** `getBounds` de Flash ignore les filtres ; `_width` et
  `_height` doivent donc se baser sur la boîte SWF (`bb` dans l'atlas), pas sur la taille
  de l'image exportée.

### Polices et gabarits du bandeau

Le bandeau d'origine est en **monospace sans empattement** (Lucida Console sous Windows) :
pile `'Lucida Console', 'DejaVu Sans Mono', 'Liberation Mono', Consolas, monospace`. Les
monospaces du SWF ne conviennent pas — Miriam Fixed, d'abord retenue, porte des
empattements que la capture n'a pas, et Visitor n'embarque que les glyphes utilisés dans
le SWF. Tailles relevées sur la capture : 12 px pour les liens (« HackStore » y mesure
66 px), 15 px + 0,5 px d'interlettrage pour le niveau (« Niveau 4 » : 77 px), 12 px pour
les crédits. Les deux encarts partagent le même gabarit, 104 × 23 px, alignés sur le bord
droit du cadre.

**Le contenu des pages, lui, est en sans-serif proportionnelle** (Tahoma/Verdana) avec un
léger interlettrage : c'est ce que montre la capture de la page Decks (onglets, encart
d'aide, boutons). Ne pas y propager la police du bandeau.

### Fond du bandeau et affichage mobile

L'illustration `site_header.png` (1276×450, cadre à x=182) est portée par un
`#int-page::before` décalé de `-188 px`, et non par le `body`. Posée sur le body elle
était centrée sur la fenêtre : dès que le viewport passait sous 906 px (mobile), la page
ne pouvait plus être centrée alors que le fond l'était encore — le cadre se décalait
jusqu'à 280 px, les liens de navigation partaient à droite et l'encart « Niveau »/crédits
sortait du bandeau. Ancré sur la page, l'écart cadre/page reste de -6 px à toute largeur,
comme dans le portage Snake (dont l'image de bandeau est portée par `#head`). La colonne
`site_header_bg.png` (2×450), répétée en x sur le body, prolonge le dégradé au-delà de
l'illustration. Contrôle : `dev/responsive_check.py`.

Le `z-index: -1` du `::before` suppose que `#int-page` ne crée pas de contexte
d'empilement : ne lui ajoutez ni `opacity`, ni `transform`, ni `z-index`.

Conséquence sur le calage horizontal : le cadre dessiné dans l'image (x 182→1088) tombe
**6 px à gauche** de `#int-page`, son bord droit à 900 et son liseré clair sur 899-900.
Tout ce qui doit rester dans le cadre s'arrête donc à 898 : `.int-level` a `right: 8px`
et la barre de navigation `width: 792px` (elle porte les crédits, alignés sur son bord
droit). `dev/layout_check.py` et `dev/mockup_check.py` prennent la même origine (`page_x = 188`)
pour que leurs contrôles tombent juste.

## Habillage du site (chrome)

Le bandeau, la barre de navigation et la fenêtre « INTRUSION.PRG » reprennent les assets
muxxu (`img/site/design/`, `img/site/icons/`). La géométrie est calée sur
`site_header.png` (1276×450) : cadre du bandeau x 182→1088 (**906 px**, largeur de
`#int-page`), bande sombre y 62→96 (encart « Niveau N »), filet orange y 96→99,
barre de navigation y 100→138. Le fond est porté par le `body`
(`no-repeat calc(50% - 3px) top`) pour que le cadre tombe exactement sur le contenu.

`js/chrome.js` construit le bandeau (nav icône + libellé + séparateurs « | », item actif
encadré orange, encart « Niveau N » sombre avec sa jauge d'xp, compteur de crédits) et la
barre de titre de la fenêtre ; chaque page appelle `initChrome('<rubrique>', '<PRG>')`
avant son propre script.

La barre de navigation démarre à 106 px du bord du cadre, à l'aplomb du logo, comme dans
le jeu d'origine. Icônes retrouvées dans `img/site/icons/` : Missions `disk`, Decks `deck`,
HackStore `uc`, Disque dur `storage`, Profil `id`, Classement `lead1`, Aide `help`,
crédits `money`.

La barre de titre reproduit la structure d'origine : bloc hachuré (`window_title.png`),
titre `NOM.PRG —CONNECT=<id>` sur fond uni, hachures jusqu'à la croix
(`window_close.png` / `_over`), 19 px de haut sur fond `#d9dca0`.

### Cadres biseautés (`.int-frame`)

Le jeu, l'objectif, le panneau latéral et les panneaux de page utilisent le même cadre que
le jeu d'origine, relevé au pixel sur la capture : `#262b0a` (trait sombre) · `#929776`
(liseré clair, 2 px) · `#535935` (bande olive, 5 px) · `#2b2f14` (trait interne) · fond.
Il tient en un seul élément CSS :

```css
.int-frame {
  border: 5px solid #535935;
  box-shadow: 0 0 0 2px #929776, 0 0 0 3px #262b0a, inset 0 0 0 1px #2b2f14;
  background-clip: padding-box;
}
```

Autres couleurs mesurées : fond de page `#353729`, fond de fenêtre `#2f3419`, objectif
`#2b2f16` (1re ligne `#f4e76e` en gras, détail `#d1d6ae`), en-tête de bloc latéral
`#130400` avec titre `#e6cf89` en Agency FB et lien « MASQUER » `#aa743b`, corps du bloc
`#432417`→`#35180f` (astuce) ou `#3b4021`→`#2a2e13` (contenu de fichier).

## Points de portage notables

- Moteur `js/game/engine.js` : display-list façon Flash 8 (`_x/_y/_xscale/_alpha/…`,
  `attachMovie`, `gotoAndStop(label)`, `DepthManager`, `TextField`, `Key`, `Mouse`,
  `Selection`), 32 fps logiques (`Data.SECONDS(n) = n*32`), rendu ×2.
- Filtres Flash approximés : `GlowFilter` → `shadowBlur/shadowColor`, `BlurFilter` →
  `ctx.filter`, `DropShadowFilter` → ombre portée ; `Col.setPercentColor` → teinte
  `source-atop` sur un canvas temporaire.
- `mt.Rand` : xorshift32 (`js/game/rand.js`), partagé client/serveur — le déterminisme
  interne suffit, la compatibilité binaire avec le PRNG Haxe n'est pas requise puisque
  les seeds viennent de notre serveur.
- Le pont `ExternalInterface` de la page muxxu (`JsMain.print/printBriefing/printTip/
  embedVideo/embedImage`) est réimplémenté en DOM (`js/game/jsmain.js`) : panneau latéral
  + briefing sous le canvas.
- `Live.hx` interrogeait les API YouTube/Yahoo (mortes) : remplacé par un aperçu local.
- `Dialog.hx` (dialogues téléphoniques) était déjà mort dans le SWF livré : non porté.
- `Codec`/`FastCrypt` (XML chiffrés) inutiles : les XML sont servis en clair et le
  protocole start/end est du JSON.

## Correctifs par rapport au source d'origine

- `Data.spread(seed, total, n=0, …)` : le Haxe divisait par zéro (NaN silencieux) quand
  aucun système ne pouvait recevoir d'argent ; on renvoie une liste vide (boucle infinie
  sinon).
- `VirusMan.exec(null)` : garde ajoutée (le Flash n'appelait jamais avec un virus absent
  du deck, mais la ligne de commande le permet).
- **Accès à `term.fs` après déconnexion.** Détruire le dernier fichier COEUR provoque
  `crash()` → `disconnectFS()` → `term.fs = null` *au milieu* de `FSNode.damage()`. La
  suite du flux (`avman.onDamageFile`, `onVirusRun`, `attackAll`, `unregister`…)
  continuait de déréférencer `term.fs` : silencieux en ActionScript, `TypeError` fatal en
  JavaScript — c'était le crash de fin de tutoriel. Ces méthodes ont désormais une garde,
  et `FSNode` s'adresse à son propre système (`this.fs`) plutôt qu'au système connecté.
- **Info-bulles des fichiers (divergence assumée).** Le source ne titre que les
  anti-virus ; pour un CONTROL, un COEUR ou un GARDIEN il n'affiche que l'explication
  générique, et les fichiers ordinaires n'ont aucune bulle. Le nom du fichier survolé
  sert désormais de titre partout, et tout fichier reçoit une bulle (le nom seul quand
  il n'y a rien à expliquer — `attachBubble` ne réserve alors pas de ligne vide). Le type
  d'anti-virus passe en première ligne du corps.
- **Descriptions de virus dans le HackStore.** Les textes de `virus.xml` portent des
  variables (`::p::` dégâts, `::info::` répétitions…) et des segments entre crochets
  réservés au combo, que le jeu résout via `VirusXml.getDesc`. La boutique affichait la
  description brute et remplaçait les variables par « ? ». Le serveur applique maintenant
  la même résolution (`virusDesc`) : plus aucune variable ne subsiste sur les 40
  descriptions concernées.
- **Flèche de défilement droite.** Le source retourne `scrollNext.smc.smc._xscale` — le
  clip **interne**. Le portage inversait `scrollNext.smc`, c'est-à-dire le calque qui
  porte l'inclinaison isométrique : la flèche droite se retrouvait penchée dans l'autre
  sens que la gauche.
- `GFileSystem.setTarget` ignore un fichier sans clip (hors du dossier affiché).
- **Retour au dossier parent.** `VirusMan._cd` fait clignoter l'icône du dossier ouvert
  (`f.mc.icon`) ; or le dossier parent n'a pas de `FSNode` dans la liste courante (son
  icône est celle de sortie), donc `f.mc` est `null`. AS2 l'ignorait, JS levait une
  `TypeError` qui annulait le `cd` : la deuxième mission devenait infinissable une fois
  descendu dans le dossier des mails. Garde ajoutée.
- **`TextField.htmlText`.** Le parseur exigeait une balise `</font>` fermante, si bien
  que la révélation caractère par caractère des messages de Circé affichait le code
  source de la balise. Il suit maintenant Flash : une balise tronquée n'affiche rien, une
  balise ouverte non refermée s'applique jusqu'à la fin du texte.
- **Chronomètre de mission (`getTimer`).** Le source compare `flash.Lib.getTimer()` —
  millisecondes depuis le lancement du film — à `gtimer`, initialisé à `0` et seulement
  renseigné dans `onStartGame`. Traduit avec `Date.now()`, l'écart valait l'âge de
  l'epoch : le temps restant était négatif dès la génération de la mission et le joueur
  était « repéré par l'administrateur » (`TimeOut`, `fl_busted`) une seconde après le
  début. Invisible sur les missions 1 à 3, qui sont des tutoriels sans chronomètre ; la
  quatrième, première mission chronométrée, était injouable. `Data.getTimer()` reproduit
  l'horloge relative de Flash.
- **Bascule silencieuse en mode démo.** Sans réponse exploitable de `/mission/init`, le
  client lançait le tutoriel de démonstration sans le dire : le joueur croyait avoir été
  renvoyé au début de sa progression et ne pouvait « pas terminer » sa mission, puisque
  rien n'est envoyé au serveur en démo. Un bandeau annonce désormais le mode et sa cause
  (non connecté, serveur injoignable, réponse inattendue), et les pages du site affichent
  l'erreur au lieu de rester sur « Chargement… ».
- **Butin revendu ≠ disque dur.** Le débriefing listait les identifiants bruts des
  données extraites des fichiers PACK (`ximg`, `soft`…), ce qui laissait croire à des
  fichiers récupérés. Ce butin est revendu et converti en crédits (`_valuables` →
  `earned`) ; seuls les fichiers dupliqués avec le virus **Copie** (`saveStorage`)
  rejoignent `mt_intrusion_files`. Le débriefing affiche désormais les noms, les
  quantités, la valeur unitaire et le total, avec un renvoi vers le disque dur ; la
  liste des fichiers copiés a sa propre page `disque.html` (`STORAGE.PRG`), comme dans le
  bandeau d'origine où « Disque dur » et « Profil » sont deux entrées distinctes ; le
  profil n'en garde qu'un renvoi.
- **Fichiers médias sans contenu.** `FSNode.getContent` ne testait que les clés
  `file.video` / `file.image` / `file.rar`. Les mêmes fichiers rangés dans une archive
  (clé `archive.video`, nom en `.video`) et les pistes audio (`file.music`, `.mp3`)
  n'avaient donc aucun contenu — or `Dock.onMyFiles` et `UserTerminal.saveStorage`
  filtrent sur `getContent() != null`. Copiés, ces fichiers occupaient un emplacement de
  disque puis disparaissaient : absents de « Mes fichiers » en jeu comme du disque dur du
  profil. Le test porte désormais sur l'extension, comme il le fait déjà pour `.doc` et
  `.mail` ; `displayContent` déclenche l'aperçu sur le même critère..
- **`UserTerminal.attachBubble`.** Le port repositionnait `bg`, `l` et `r` (`_y`), ce que
  l'original ne fait pas : ces éléments sont centrés sur leur origine comme le texte. Le
  fond des infobulles se retrouvait décalé d'une demi-hauteur et les descriptions de virus
  débordaient de leur cadre.
