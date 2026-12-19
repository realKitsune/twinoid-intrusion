# Portage Intrusion (Flash/Haxe → JS) — Journal v1

## Sources
- Client Haxe : `<sources Flash>/Intrusion_flash/client/src/` (~14k LOC, Flash 8 AS2-style, 600×400 @30fps, fond FFFFFF)
- Partagé : `com/Protocol.hx`, `com/MissionGen.hx`, `com/data/{TextXml,VirusXml,ValuablesXml,ChipsetsXml}.hx`
- XML : `xml/*.xml` (fr/en : lang.client, fsNames, names, tutorials, texts, dialogs + virus.xml, antivirus.xml, valuables.xml, chipsets.xml, sysPatterns.xml)
- SWF gfx : `client/swf/_gfx.swf` (bibliothèque attachée par linkage), `_cinematics.swf`
- Assets : `client/img/`, `client/dockIcons/`, `client/img_faces/`, `client/img_cine/`, `www/sfx/*.wav.mp3`, `www/img/`
- Libs mt.* (DepthManager, Rand, Timer, bumdum.Lib/Bmp, FastCrypt, Volatile) et Codec : ABSENTES du repo → à réimplémenter (mt.Rand = PRNG déterministe critique pour la génération seedée !)

## Cibles
- Client : `web/` (index.html, js/, css/, img/, sfx/, dockIcons/, img_faces/, img_cine/)
- Serveur : `server/` (Node + pg, DATABASE_URL identique snake-server : postgresql://postgres:...@localhost:5432/kitsune)
- Tables : préfixe `mt_intrusion_` ; table users COMMUNE avec Snake (voir schéma snake-server)

## Architecture Flash d'origine
- Boot.main → Manager(mc root) ; onEnterFrame = Manager.main → mt.Timer.update() ; decryptXml (FastCrypt sur resource soundData → Hash xml brut) → data XMLs init → PARAMS=Codec.getData("init") → new UserTerminal() ; term.update() chaque frame.
- Le jeu tourne DANS une page web (muxxu) : ExternalInterface "hackerConnect" → JsMain.initCnx/lockBar/print(title,html)/printBriefing(short,full)/printTip(title,html) = panneau latéral HTML hors Flash. _Com reçoit _nextTutoStep/_anotherTip.
- Protocole : Codec.load(_startUrl) → PStart{_error,_init} (vérif seed/gl) ; fin : Codec.load(_endUrl, MISSION_RESULT(PEnd)) → SEND_OK(url) → redirect. PEnd = {_init,_success,_kills,_rt (sec restants),_valuables (ids),_storage (SimpleFile{_name,_content html,_embed}),_goals ({_gid,_n}),_fps}.
- PInit : voir Protocol.hx. Champs clés : _seed, _gl (game level 1-9+), _m (MissionData), _decks (List {_name,_content:[virusIds]}), _chip (chipset id), _c (challenge), _bios (0-3+ : vitesse), _profile {_uname,_ulevel,_low,_adult,_leet,_cfg (aliases),_sfx,_ambiant,_beat}.
- PARAMS standalone de debug dans Manager.getParams (utile pour mode dev).

## Data.hx
- WID=600 HEI=400 MATRIX_WID=3 ; couleurs GREEN=0xa5f231 CORRUPT=0xFF2709 RED=0xDE2929 WARNING=0xFFDF00 BLUE=0x73BBF7.
- Profondeurs DP_BG(0)..DP_TOPTOP(7) : BG, BG_ITEM, ITEM, FS, FX, APP, TOP, TOPTOP.
- SECONDS(n)=n*32 (32 frames/s logique ! tmod basé 32fps).
- spread(seed,total,n,min,moves,movePct), shuffle(seed,list) (max 500 swaps), newRandSeed(s)=mt.Rand initSeed, hasLine(matrix 3×3), toIso, zsort, leadingZeros, trim, htmlize("<p>...</p>").

## MissionGen.hx
- XP_LEVELS=[0,1,2,3,10,30,90,150,250] → getGameLevel(xp)= nb niveaux dont xp>=seuil ; getXp(gl).
- TRIES_REDUC=[0.90..0.50] ; getPrime(base,tries): 0 tries→base, >=10→0, sinon base*TRIES_REDUC[tries-1] ceil.
- CORP_COLORS 6 couleurs sombres (#14341F, #132335, #261B34, #371606, #2F380C, #2E0C17).
- getPrimeByLevel(gl,rseed): total=floor(400+gl^1.45*400), variation -30% : round(0.7t + rand(30)/100*t); prime=floor(total*0.6/10)*10, bonus=floor(total*0.4).
- generate(gl,seed) : rseed mt.Rand initSeed(seed) ; liste missions par palier gl (voir source) ; _MTutorial (gl1, prime500), _MTutorialDelete("mail",5) (gl2, 700), _MTutorialBypass (gl3, 800). isTutorial = gl<=3.
- getTime(mdata,leet) : 999ms + (TutorialDelete: 24h; sinon minutes(2+gl*0.5)) ; gl4:+10min ; gl5:+1min ; leet:+40s. hasTimer = !isTutorial.
- Textes mission via TextXml texts/fsNames/names avec set() de variables puis get(clé du type ss préfixe _M...) et clé+"_details" ; missionDetails wrapper (briefing).
- getMissionEffectName : _MGetVirus→v sinon null.

## UserTerminal.hx (3194 l.) — résumé structure
- Constantes : MAX_SHIELD=30, MAX_LOG_LENGTH=18, MAX_STORAGE=10 (x2 si chipset storag), COOKIE_VERSION=3, ALARM_DURATION=60.
- Cookie SharedObject "intrusionSettings" : LocalSettings{version,wheelSpeed=5,shortcuts[10]=keycodes 49..57,48}.
- Sons : declareSfx(id,channel 0=sfx/1=ambiant/2=beat, vol, ?liste) ; loops drones(drone_01s,02,03 vol30), electro_01..06 (10/25), rythme_01..03 (25/25/30) ; restriction : gl<6 retire rythme_03 sinon rythme_01, puis restrict à 2 par liste via rseed(seed). "menu" channel 2 vol30. SFX unitaires : absorb_02(15), bleep_01(9),02..07(15), corrupt_01(30),02(50), explode_01..05(25,25,15,15,15), single_01(15),02(15),03(5),04(7), hit_01..04(15), bonus_01/02(15), shield(12), modem_03(20), progress_01(10), alarm_01/02(15). Vol channel!=0 → v*2. URL: _sfxUrl+id+".wav.mp3?v=".
  - playSound(id,offset), startLoop (9999 loops, fade 0→vol par pas 0.5), stopLoop(fade), startLocalLoop/stopLocalLoops/inheritLoop ; getDrone/getElectro/getRythm(seed) → choix seedé.
- Boot screen : attach "bootScreen" (field + field2), A_FadeIn + A_Text du field ; "Loading system : N%" ; à la fin loop menu (si beat&&!tuto) sinon drone/electro selon seed%2 ; puis initGenerate.
- initGenerate : TD.init + setSeed(seed) ; attach "border" (_y=-11) ; "more" bouton historique log (bas gauche, gotoAndStop 1/2 hover, bubble Tooltip_History) ; vman=VirusMan, avman=AntivirMan, net=GNetwork ; dock=Dock ; decks enregistrés (tuto : getStartingViruses) + missionVirus (vman.getMissionVirus) ajouté à chaque deck + virus cachés (VirusXml.getCategory("hidden",gl,true)) dans virList mais pas les decks ; dock.attach/lock/hide ; timerLimit=MissionGen.getTime ; bg attach "bg" teinté 100% mdata._color ; lifeBar/manaBar attach "barTerm" (mana teinté 55% bleu, x=WID-w-2,y=HEI-36 et en dessous) ; gtimerMC "timer" centré sur lifeBar ; logMC ; cmdLine si leet.
- startGame → Codec.load(_startUrl) → vérifie seed/gl → onStartGame : fade boot, gtimer=now, dock.show, updateStats, Key listener, "Connecté au réseau global", chipset log, +1s bigLog BigConnected + tuto éventuel.
- updateStats : maxCombo=3 (5 si chipset combo) ; life=lifeTotal=100 ; manaTotal=250 (350 chipset mana, 500 smana) ; mana=full.
- speed : 1 (1.5 si chipset turbo) ; bios<4 : speed+=bios, dspeed+=bios*0.6. gameDiff par gl : 10,10,10,20,30,40,55,70,90, sinon gl².
- endGame : PEnd (voir plus haut), _success=!abandon&&checkMissionStatus(), storage sauvé via saveStorage (fichiers avec contenu non-target → {_name,_content htmlisé,_embed}).
- checkMissionStatus : par type de mission (voir source L1012-1152) — dépend de net.getTargetNodes(), n.system (GFileSystem distant), storage, missionCpt, etc. Chipset scout → toujours false.
- damage(n, canBeBlocked) : UE_Shield absorbe 1/point ; anim Shake lifeBar, popNumber, flash bar, son hit_03/shield ; loseMana → si mana<=0 && fs : log OOM + disconnectFS ; gainMoney(ValuablesXml.getByValue) ; gainTime(+s, sauf busted/challenge) ; gainLife/gainMana (blink bar).
- ueffects List{source:Virus,type:UserEffectType,cpt} ; addEffect (UE_Shield → son shield ; UE_Combo max=maxCombo) ; gainCombo/loseCombo ; clearEffect.
- Anims génériques : startAnim(type,mc,?str,?delay,?linkToProgress) — types et comportements (updateAnims L2727-2892) : A_PlayFrames, A_FadeIn/Out, A_BlurIn (blur 16→0), A_FadeRemove, A_Text (curseur "_"), A_HtmlText, A_EraseText, A_Decrypt (remplace les * progressivement), A_Shake, A_Move, A_Delete (gotoAndStop décroissant + blur), A_Blink (glow blanc), A_StrongBlink, A_Auth (lignes binaires → ACCESS GRANTED + welcome popup), A_Connect ("Connecting X..." + erreurs/connecting aléat), A_BubbleIn (yscale 5→100 + blur), A_Bump (chute), A_MenuIn (slide X -30 + fade). spd base 0.06*dspeed ; t peut être lié à Progress.get().
- Fx : AFX_PopUp (dy-1), AFX_Binary (chiffres qui montent, xscale=cos(data), alpha rnd 30-100), AFX_PlayFrames, AFX_Spark (grandes étincelles coin, alpha 15-50) ; addIconRain(links,chance=75%,mc) 20-35 icônes (5-10 lowq) "fx_binary" par défaut à mc+35,+50 ; popNumber/popString (attach "fx_pop" + option icône "sicon" gotoAndStop(icon), anti-recouvrement disoverlap).
- log(str,color=GREEN) : attach "logLine", rendu en BitmapData (texte figé), glow si couleur ≠ GREEN, empilé bas-gauche (x=16, y=HEI-20-n*16, -20 si leet), alpha décroissant (decayLog : après 200ms nouvelles lignes → anciennes ta=45/-20) ; logHistory max 18 ; moreLog bouton → WinAppLog.
- bigLog : "bigField" centré WID/2, y=30%HEI+ydelta, A_Text puis FadeRemove (délai -2.5, spd*0.2 si long).
- popUp(str,?cb) : mask 50% cliquable + "pop" centré, "__"→ ligne séparation, dock lock/hide.
- bubble(mc,title,?str,delay,cbOver,cbOut) : tooltip souris ("bubble" : title+field+bg+l+r), suit souris (updateBubble, clamp bords), A_BubbleIn si !lowq.
- askPass(f) : attach "password" (field+input), A_Text+BubbleIn, focus input, son bleep_07 ; validatePass : compare avec fs.mpass (trim) ; si ok → fichiers du dossier avec av==passwd → disableAV, pf.password=null, goal "passwd" (1re fois), iconRain fx_lock, bleep_06 ; sinon popUp LoginFailed.
- cmdLine (leet only) : attach "cmdLine" x=16 y bas ; TAB autocomplete (virus id puis nom fichier dans dossier courant + aliases, complétion partie commune + suggestions "compSuggest" empilées), UP/DOWN historique (20), ENTER → vman.commandLine(cmd), ESC clear/cancel Progress ; SPACE (non-leet) → fs.onGotoParent() ; C switch deck (si fs==null) ; CTRL+D clearTarget ; CTRL+←/→ ou TAB : fs.next/prevTarget ; PGUP/PGDN scroll ; raccourcis dock ls.shortcuts (1..9,0) → dock.onShortcut(i).
- showSystemGame(file) : mini-jeu matrix 3×3 (attach "sysGameCube" à 100+x*w,50+y*w) ; cases autorisées file.allowMatrix[x][y] (glow vert, cliquables) ; fs.matrix toggle ; max MATRIX_WID-1=2 cases cochées hors ligne ; si Data.hasLine(fs.matrix) → fs.corrupt() + detach ; case allumée smc frame 2.
- Alarme : startAlarm(node) d=60 (+60 si net.isShielded(node), +30 si gl>=9) ; onTick 1×/s : vman.onTick, regen chipset (mana+1/5s), smana dmg 1/4s, alarme : toutes les 10s bigLog AlarmStatus+sons, net.bleep(alarmOrigin), 0 → onAlarmEnd : stopGame (busted) + popUp. stopAlarm si node status changé. onNodeStatusChanged → alarme liée.
- cinematic(link) : attach depuis _cinematics (frames avancées 1/frame après fade-in, fade-out à la fin, glows).
- updateTimer : DateTools.parse(rest) "m:ss", blink chaque minute, onTick à chaque changement de seconde ; timeout → stopGame+popUp TimeOut. Progress en cours → alpha 30.
- update() : fpsAvg=(fpsAvg+fps)*0.5 ; nextStack ; soundAnims ; Progress.update ; fs.update ; updateLog/Timer ; apps.update ; net.update ; dock.update ; vman.onEndTurn ; avman.onEndTurn ; flood boot screen ; updateAnims/Fx/Cinematics ; bubble ; focus ; mort si life==0 ; pointeurs tuto.
- disconnectFS(stealth) : avman.onDisconnect (sauf stealth), log, detach systemGame/pass, hideCmdLine, dock lock+showSwitcher, fs.disconnect, fs=null, net.updateVisibility/unlock/refresh, clearEffect(UE_Furtivity/UE_MoveFurtivity), bigLog BigDisconnected.
- copyFile → storage (max getMaxStorage), dock.onStorageChange ; hasFileByName/Ext/Owner ; hasTargetFiles(n) = storage fl_target count>=n.
- winGoal(id,delta) → goals hash (gids vus : "passwd", "crash", "corrup", "log", "av", "eextra").
- printSide(title,str,?f) → JsMain.print (html côté page, class file_<ext>) ; printBriefing ; printTip (aléa parmi 40 tirages texts."tips").

## GNetwork.hx (1891 l.)
- NodeType enum (ordre = frames du clip "node" : gotoAndStop(enumIndex+2) au refresh, +1 à l'attach) : Empty, TargetEmpty, Entrance, Terminal, Gateway, Printer, Slower, TerminalMul, Database, Keypad, Camera, CrimeDatabase, LockServer, BigDisplay, GameServer, Ftp, Tv, TutoTerm, TutoFirewall, LockServerLight, Alarm, Treasure. Frames 30+ du même clip = décors d'ambiance.
- NetNode {mc,id,ip(baseIp+id),type,x,y,links List{mc,node},users[],dist,path[],system:GFileSystem,sibling,fl_target,fl_visible,fl_generated}.
- Grille wid=11×11, iso : x_screen=-350+x*64+y*64 ; y_screen=350-(x*32)+(y*32) (HEXWID=128, HEXHEI=64). Scroll : scroller container, clic bg → stx/sty (drag focus), lerp SCROLL_SPEED=0.15 (x2 lowq), clamp sx±260, sy[-260,0]. Pas de scroll pendant tuto.
- Génération (rseed seedée _seed, retry seed++ jusqu'à MAX_TRIES=200 si throw) :
  1. generateStructure : useful par gl [1:1,2:3,3:3,4:4,5:5,6:6,7:7,8:7,9+:8+(gl-8)] ; gl>=3 +rand(2), gl>=8 +rand(2) ; genEmpty = rand(100)<66 ? rand(5) : rand(8)+4. Tutos : (1,1),(3,2),(1,1). Marche aléatoire generateNode récursive depuis centre (5,5), Entrance=id0 ; Terminal→Empty si dist<5&&genEmpty>0&&rand<80. makeAllLinks (liens symétriques).
  2. generateDetails : gateways gw par gl [<=4:0, 5:1, 6:1+rand(2), 7:2, 8+:3] (TutorialBypass:1) placés sur Empty ; computeDist (Empty=0, Gateway=4, Slower=2, autres=1) ; LockServer/Light si gl>=5&&count(Terminal)>=3&&rand<60 (gl>=7&&rand<75→LockServer sinon Light) ; Alarm si gl>=5&&count(Term)>=3 : n=[gl5:rand(2), gl6:1, gl7-8:rand(2)+1, gl9+:rand(2)+2] via addReactiveNodes(minNeighbours=1) ; Treasure gl>=7&&count(Term)>=2&&rand<60 (transform 1 Terminal dist 0-5) ; Printer et Database 50% chacun si count(Term)>=3 (links==1) ; target = getHardNode(Terminal, dmin 3) → TargetEmpty ; contraintes : dist<=1&&gl>=5 throw, dist>5&&gl<=5 throw, dist>2&&gl==4 throw, tuto2 : tout dist<=1.
  3. dispatchUsers : pool usernames uniques (10×nb nodes non-Empty/Entrance), shuffle(seed) ; Terminal → 1 user.
  4. createMissionNode : node TargetEmpty→fl_target + type selon mission (voir source L862-1008 ; ex : _MCrashPrinter→Printer, _MPasswords→Database, missions TV → node + jusqu'à 3 Terminals→Tv, etc.)
  5. generateFS(node) par frame (progressif !) : new GFileSystem(term, node.type, gameDiff), setUsers, generate(seed+node.id) ; Entrance → fl_auth=true.
  6. LockServerLight → sibling = node aléatoire même dist relié.
  7. updateMissionSystems : contenu fichier cible par mission (L1010-1150) ; fillRouteFiles(getNeighbours) sur chaque node ; storeMasterPasswords (fichiers "global.pass" : contenu "user : pass\n" de tous les systèmes) ; dispatchMoney(_bonus) : nodes avec fichiers "pack" (hors Treasure), retire 1-3 nodes si pool>=4/6, Data.spread(seed,total,n,min5,moves20,movePct25) → system.spreadMoney(m) ; cleanUpPacks ; dispatchCards(_cards : cartes bancaires) dans mails/docs aléatoires (forceMail sellerMail/creditCardMail ou creditCardDoc + rename creditCard.doc).
  8. onGenerate → attach() + term.onGenerate().
- attach() : fond "bgNet" (blendMode overlay via BitmapData 1300×800 dans conteneur x=-300, alpha ambiance) ; décors : 10-50 clips "node" frames 30+ sur cases vides, alpha 5+min(1,dist/600)*60 ; groundField (texte iso corpWelcome, alpha 70, A_Text) sur getFreeLine ; nodes attach "node" (field=ip caché, base/sicon cachés, teinte 75% mdata._color, cacheAsBitmap) ; links attach "link" frame3 posés à mi-chemin (xscale flip selon direction, visible seulement pour 2 des 4 directions) ; ldm filters DropShadow x3 ; arrow au-dessus target si gl==4 ; Entrance : A_Blink + scrollTo ; anims d'apparition A_BlurIn décalées par path.length (base 100 si >40 mcs sinon 20).
- onReleaseNode : detachCMenu ; scrollTo (sauf tuto) ; tmc "target" (3 cercles c1/c2/c3 rotation +4/-5.2/+2 par frame, glow blanc, alpha 50, scale 175→90 lerp 0.4, y-12) vert si canReach sinon rouge ; fx "fx_glight" ×5-9 si atteignable ; Entrance → CMenu [MenuLogout→startConnect] ; sinon startConnect = vman.exec(VirusXml.connec, node).
- connect(node) : disconnectFS avant ; crashed → popUp SystemIsCrashed ; Slower lié → speed 0.4 + popUp SystemSlowedDown sinon dock.unlock ; dock.hideSwitcher ; fs=node.system ; fs.connect(speed) ; lock() (réseau caché) ; log Log_ConnectedNode(curFolder name upper).
- canReach : tout le path (sauf soi) doit être Entrance/Empty/down(crashed|auth) ; isUp = system null || !crashed&&!auth.
- isShielded(node) : bouclier si LockServer lié même dist, ou LockServerLight lié même dist ET sibling==node. getLinkedAlarm → Alarm lié up.
- updateVisibility : révèle nodes (dist<=1 || canReach) avec anim FadeOut→FadeIn+Move(y-10..40) + décoloration (Col 0%) ; links frame 1 si les 2 bouts atteignables (A_FadeIn).
- refresh() : shield._visible=isShielded ; gotoAndStop(typeIdx+2) ; bubbles (EntranceName / name+description NDescLock/Light/Alarm + Crashed/Auth/Shielded / HiddenNode) ; sicon "smile" si auth, "corrupt"+teinte 30% 0xaa2244 si crashed ; drawPath(curNode) en pointillés ("link" frame2, rouge 75% si !canReach + glow rouge node).
- bleep(node) : attach "mapBleep" à y-24, autodestruction fin de clip.
- update() : génération progressive tant que !fl_generated ; fl_lock → rien ; anim tmc ; fx aléatoires fx_glight (15%, cap 10 fx, hors lowq) ; groundField spam : A_Text corpWelcome→shortCorpoSpam, A_EraseText après 5-10s (spamCpt -= tmod²) ; scrolling spams verticaux "groundFieldV" (max 3, 1 lowq, 3%/frame, alterne direction, texte corpoSpam<70c + shadow blur, snapshot BitmapData, alpha 25, dérive dx 1-3/frame) ; lerp scroll ; tutorialPoints.
- storeMasterPasswords : passList {user,p} ; contenu = globalPassHeader + "user : pass\n"* + globalPassFooter.

## GFileSystem.hx (1811 l.)
- Constantes : SCROLL_SPEED=0.2, FWID=152, FHEI=81, MIN_DANGER_FOR_MUSIC=15. Icônes en grille iso : x=5+ix*hexWid*0.5+iy*hexWid*0.4, y=200-ix*hexHei*0.5+iy*hexHei*0.5 avec hexWid=150*zoom², hexHei=75*zoom² (zoom=1) ; ICON_BY_LINE (voir FSNode).
- patternName par NodeType : Terminal→"/sys_terminal_"+subclass(1..min(gl-3,5) si gl>4 sinon 1), TerminalMul→/sys_multi_users, Printer→/sys_printer, Gateway→/sys_gate, Slower→/sys_slower, Database→/sys_db, Keypad→/sys_keypad, Camera→/sys_camera, CrimeDatabase→/sys_crime_db, LockServer→/sys_lock, Light→/sys_lock_light, Alarm→/sys_alarm, BigDisplay→/sys_display, GameServer→/sys_game, Ftp→/sys_ftp, Tv→/sys_tv, TutoTerm→/sys_tuto, TutoFirewall→/sys_tuto_firewall, Treasure→/sys_treasure ; Empty/TargetEmpty/Entrance→null (canConnect=false).
- generate(seed) : TD.setSeed(seed) ; fsNames.set("owner") ; mpass=texts.get("password",rseed).lowercase ; generateFolder(patternName) récursif via TD.patterns.getContent(pname) {folders[],files[]} × PatternXml.getCount(rseed,key) ; "/programs" skippé en tuto ; fichier : id=uniq, sortIndex=1000+rand(500) (dossier: rand(500)), seed=uniq+seed, owner (crime.data → username aléatoire, name=owner+".data") ; avman.generate+scan ; gl>=5 : lockFoldersWithPasswords(rand(10)) (dossiers non-root non-/program, skip si pool<=3&&rand<60 ; password=mpass) + hidePasswords (cache mpass dans file.pass/doc/mail/data : forceMail(SysAdmin,passwordMail) ou name=fsNames(file.pass), content=passwordDoc ; fallback création dossier /pass à la racine) ; highLevelFiles : retire "index" si gl<2, "log" si gl<3, "route" si gl<4 ; packs : Treasure ou rand<75&&!tuto → fillPackFiles(E_PackMana, rand(30)+20*gl) (2-3 packs max selon total via Data.spread(seed,total,n,0,10,25), content=montant) ; encodage : encodeFiles(key,n)=addEffect(E_Encoded,n) si gl>4 : global.pass rand(2)+1, file.pass (gl>=6: rand(3)+1 sinon rand(2)), antivir.index 1+rand(2), file.route rand(2), file.control (gl>=6:rand(3), gl>=3:rand(2)), inv/stats/gold.game même rand(3) ; cleanUp (retire avslot et file.pass sans contenu) ; applyNameUnicity (regenerateName si doublon) ; fillIndexes (antivir.index : liste "path name" des fichiers AV) ; avman.applyEffects ; guardians : d=nb file.guardian, chaque file.core += E_CShield(d,max d).
- spreadMoney(total) : packs vides → divideInBills(total, n, ValuablesXml.getValues()) (glouton du + gros billet, casse le dernier billet si piles restantes) → E_PackMoney + content=valeur.
- fillRouteFiles : file.route content = routeEntry par voisin (ip+sysName) joints "||" via texts "route", ou noRoute.
- buildTree : tree IntHash parentId→[files], index Hash ext→List pour .log ; getFolderFiles(parent) ; getRoot=tree[-1][0] ; name=root.name.
- uploadFile(parent,key) : remplace un fichier deleted (reprend sortIndex) sinon sortIndex=2000+UNIQ ; attachFolder(curFolder,false) ; iconRain sur f.mc.
- crash() : kills++ (si !fl_auth), onNodeStatusChanged, son explode_05, fl_crashed=true, fx binary ×10-24 + glight ×5-9 + fx_explosion sur node, bigLog Crashed, disconnectFS, goal "crash".
- corrupt() : kills++ si !auth, son corrupt_02, fl_auth=true+fl_authRecent, sub A_Text "gotcha", bigLog Corrupted, updateBg (bg frame2 + wallpaper sicon "corrupt" en screen 30%), goal "corrup".
- onCorruptControl : si plus aucun file.control non corrompu → corrupt() sinon son corrupt_01.
- delete(f) : fl_deleted, clearEffect(E_Dot) ; .log → bonus_01 + gainTime(30) + goal "log" ; antivir → goal "av" + si rythmes actifs && !requiresMusic → drone ; logEvent(TraceDelete) ; A_Delete anim ; avman.onDeleteFile ; term.onDeleteFile ; si plus de file.core → crash().
- logEvent(str) : skip si UE_Furtivity ; préfixe "<p>forcedLog</p>" (time %H:%M) sur tous les fichiers index "log" (contenu de base texts."log" seedé).
- requiresMusic : !tuto && avman.countDanger()>15 && type ∈ {Gateway,Slower,Database,CrimeDatabase,LockServer,TutoFirewall}.
- connect(spd) : avman.scan ; stopLocalLoops ; stop modem_03, play bleep_01 ; musique : requiresMusic → electro+rythme sinon 50/50 drone+electro ordre ; attach() ; showCmdLine.
- attach() : bg="bg" (frame1/2 selon auth, blendMode layer, Col.setColor(bg, color,-60)) ; wallIso ×2 (R x=250 flippé teinté -50, L x=380 y=50 -30, sous scroller) ; scroller x=32 ; title attach "title" (x0,y5) = nom dossier (A_Text) ; sub 60% alpha70 x10 y85 = corpoSpam/hackerSpam (A_Text -3) ; attachFolder(root) ; molette souris ; effets fichiers.
- attachFolder(parent) : icône exit (parent!=null?"parent":"disconnect") + fichiers triés sortIndex (dossiers d'abord car sortIndex<1000) ; hit.onRelease → onGotoParent/onReleaseFolder(cd)/onReleaseFile(target ou giveTarget si dock.needTarget) ; smin=0, smax=90*max(0,ceil(n/ICON_BY_LINE)-2) ; zsort ; scrollArrows si >=2 lignes (x510 y50 / +30,+17 flip, scroll(±1)) ; focus(0).
- scroll : molette delta*wheelSpeed/5*6 → sty, lerp 0.1, rappel élastique vers [smin,smax] hors délai stimer ; scroller._x=10-sy ( ! horizontal), scroller._y=(30-sy)*0.5 → scroll diagonal iso.
- setTarget(file) : anim tmc "target" (mêmes cercles, blendMode screen, glow, scale 175→120 lerp, à mc+35,+58 ; lowq : c2/c3 cachés) ; rouge alpha 65 si f.av!=null && !masked sinon blanc 40 ; menu "hack" si allowMatrix (showSystemGame) ; son single_01 ; focus(mcIndex). nextTarget/prevTarget cycle les fichiers triés du dossier.
- unmaskFolder : A_Decrypt sur noms masqués → onUnmask redraw.
- openFolder : avman.onOpenDir (sauf stealth), clearTarget, dock.clearPending, attachFolder, son single_03.
- getDiff : baseDiff, plafonné 15 si node Terminal.
- disconnect() : detach, inheritLoop(dernier son), clearEffects Dot, fx corrupt/binary si fl_authRecent.

## FSNode.hx (994 l.)
- ICON_BY_LINE=5. Grille iso fichiers : hexWid=170, hexHei=85 ; x=5+ix*85+iy*85 ; y=200-ix*42.5+iy*42.5 (attach), clip "file" (29 frames, gotoAndStop(totalframes) ; A_PlayFrames à l'anim d'ouverture).
- Vies : guardian=10 (GUARDIAN_LIFE), core=30 (CORE_LIFE, 15 en tuto), control=15, av (av!=null)=15 sauf bomb=1, autres=1. sizes : folder2, video5, mp3 2, doc1, pack3, guardian1, core2, control1, défaut 1.
- key ".antivir" → av=avslot (slot rempli par AntivirMan.generate). generateName : av → av.key+fsNames"ver"+"."+fsNames"antivirExt" ; sinon fsNames.get(key).
- getName masqué : "*"×len ; chipset unmask : révèle char si (id+i)%3==0.
- getContent : seedé (texts.rseed=Rand(f.seed)) ; econtent=texts"encoded" ; contenus par ext/key : doc→document, mail→mail, crime.data→crimeLog, av passwd→fileSettings(content=mpass), inv.game→inventory, money.game→gold, stats.game→stats, control→controlFile, video→videoFile, image→imageFile, rar→rarFile ; pack→null ; encoded→econtent.
- damage(base,canBeBoosted=true,ignoreShield=false,canSpread=true) : brute→round(1.5×) ; scout → 0 sur guardian/core ; UE_DamageBurst +power (end:remove) ; UE_Charge ×count (end:clear) ; E_Exploit ×1.5×count ; E_Shield -4×count, E_CShield -5×count (extra "Shielded") ; E_Immune→0 ; E_Tag : spread base×count/100 aux autres taggés (endEvent, no boost/spread) ; popNumber rose 0xdb95c2 à mc+36,+15 ; iconRain si dmg>0 ; si dmg<base : son shield + clip "shield" FadeRemove à y-10 ; life<=0 → son explode_04, log Log_Death (ou DistantDeath), E_Splash : dmg×count/100 aux core/guardian/av du dossier (endEvent, ignoreShield=false? => (dmg,true,false,true)), fs.delete ; sinon hit_01 + Shake + Blink (ou log DistantDamage) ; avman.onDamageFile.
- extractBonus : content=montant ; PackMana→bonus_01+gainMana+fx_mana+goal "eextra" ; PackMoney→bonus_02+gainMoney+fx_money+goal "mextra" ; A_FadeOut lent, delete stealth, iconRain(fxLink,40), 10×fx_glight.
- decode/disableAV/changeContent/forceMail (file.mail + nom unique + forcedMail[NoSubject], owner=from).
- updateIcon : folder→"folder" + label court fsNames key_short (lockIcon si password/passwd AV) ; masked→"unknown" ; antivir→"antivir" + field 3 premières lettres av ou ":-)" ; core→"core" ; sinon ext (frame label) ; icon2 = copie (ombre?). redraw : field gris 0x999999 (masqué/simple) ou blanc (av) ; bar visible si lifeTotal>1 ; rouge CORRUPT si life<=0 ; bubbles (MaskedFile, av.key+desc, Tooltip_Extract/Guardian/Core/Control/LogFile).
- Effets fichiers : frames clip "effect" (19f) : SkipAction1, Copy2, Shield3, Immune4, Corrupt5, Counter6, Exploit7, CShield8, Tag9, Encoded10, PackMoney11, PackMana12, PackLife13, Dot/Splash14, Mission15, Revenge16, Target17, Weaken18, Disabled19 ; emc x=18*i y=50, compteur si cpt>1, bubble desc.

## VirusMan.hx — virus (méthode _id) ; start(ct,cb) : sons par target (_net:bleep_05+modem_03 offset rnd; _folder:bleep_04; défaut bleep_01) ; leet → ct=0.1 ; Progress.start(ct, cb…, virus.name, BA_Slow si ct>=3) ; après cb : uses--, checkMission, avman.onVirusRun, decayLog, dock.updateBubbles, perte UE_Furtivity (1/virus), loseMana(cc ×1.3 brute si damage).
- getCT(f) = 1/term.getSpeed() × f.size. Mults par virus (voir source) : dmgs 0.2, dmgm 0.35, dmgl 0.7, dmgxl 1, zone 0.6, dshld 0.3, clone 0.6, avdmg 0.3, fdmg 0.15, dsilen/dsile2 1, dot 0.1, stun 1, copy 1, unmask 0.3, scan1 0.4/scan2 0.5/scan3 0.6/scan4 1/scan42 1/hunt 0.5, panic1 0.5/panic2 1.5, extrac 0.4, disabl 1, rolbck 0.5, heal/mana 1.5, fmove/invis 1.5, corrup 0.25, reveng 0.5, pbomb 6, cbomb 4.5, weak 0.7, exploi 1, unshld 1, dec (n+1) ou n*1.3 dec3, chrge 0.7, shld 0.7, rconv 0.1, libxpl 0.5, tag 0.3, cevi/cstun/cshld* 0.5, cchrge 1, dckswi 1, cd 0.6 (×0.5 parent/tuto), connec 2, exit 0.1, target 0.1, _cust getCT(f)*len (len selon mission).
- commandLine : parse alias, virus dans deck courant (uses>0) ou virList hidden ; cible = target si vide, ".." = parent (_folder), sinon getFile.
- onTick : E_Dot toutes les 5s → damage(count E_Dot), remove E_DotLength, clear si plus de length.
- getMissionVirus : copie de "cust", personnalisé par mission (nom/desc/uses/target) — cf source L274-335 ; _cust : checks et effets par mission (L338-458).
- Détails notables : _corrup barre les lignes sans "//" avec <del> + cfLineHacker, onCorruptControl ; _reboo1/2 : SkipAction 3 (+Exploit 1 reboo2) sur tous les AV + reboot ; _pbomb delete file.core + crash ; _rconv damage(info,false)+gainMana(power) ; chipsets thief/deciph remboursent une part du cc.

## AntivirMan.hx
- Constantes : BOMB_LIMIT=10, SHIELD_ABSORB=4, CSHIELD_ABSORB=5, AV_LIFE=15, CORE_LIFE=30, GUARDIAN_LIFE=10.
- fast = Hash avKey→List fichiers actifs (scan à chaque connect). generate : diff=fs.getDiff() budget ; avList = AV avec minLevel<=gl ; tirage répété (av.diff<=diff restant, 200 essais), passwd interdit à la racine ; assigne aux slots ".antivir".
- applyEffects : mask → E_Masked récursif sur parent du fichier mask ; shield → E_Shield(n=nb shields) sur canBeShielded (av/core/guardian) ; paladin → E_Immune sur fichiers simples sans av.
- attackAll(av, local?) : skip si E_SkipAction (consomme +log AntivirusBlocked) ; esquives : UE_Furtivity → tout ; UE_MoveFurtivity → oxy/bigoxy/mine ; UE_SilentDeath → repurgator/sysdef ; dmg = getAttackModified (nox : oxy/bigoxy ÷2 ceil ; E_Weaken ÷count round; inferno ×1.5 floor) ; log jaune "[AV] AV_<key> : -N" + term.damage.
- Triggers : onOpenDir/onDisconnect → mine(local)+oxy+bigoxy ; onVirusRun (sauf cd/connec/extrac/target) → fantassin (local, endTurn), bomb : E_Counter++, log décompte, explose si >10 (endTurn) ; onDamageFile → eject (dossier courant, endTurn → disconnectFS), tique (endTurn) ; onDeleteFile → gainCombo si av (endTurn), guardian→remove E_CShield des cores ; !stealth → repurgator + sysdef (si core/guardian/control) ; onAttackSuccessful → E_Revenge : AV subit reveng.power.
- unregister : shield→remove E_Shield partout ; mask→unmaskFolder+removeEffect récursif ; dernier paladin→remove E_Immune.
- onEndTurn : draine endTurn (boucle), clearEffect(UE_SilentDeath).

## Dock.hx
- ICON_WIDTH=39 ; slots attach "slot" centrés (WID/2 - n*39/2 + i*39, y=4), A_Move depuis y-42 ; leet : virusId text, pas de clic ; sinon field=numéro 1..n ; icônes = dockIcons/<id>.png (MovieClipLoader dans smc) ; glow noir base ; pending = glow vert double ; uses==0 → smc alpha 0 (onDepleted fade).
- Boutons : fButton "Mes fichiers" (WID-w-4,4 ; visible si storage>0 ; menu fichiers copiés → displayContent) ; swButton "Changer deck" (4,4) si decks>1 ; menu decks (préfixe "* " courant) ; switchDeck : son absorb_02, log Log_ChangedDeck ; caché quand fs!=null (1 switch par connexion : swButton._visible=false après).
- onClickSlot : _none → exec direct ; sinon pending + si target existant giveTarget sinon bleep_03. lock() : teinte 65% 0x505336 + clearPending ; unlock 0%.
- displayEffects : "userEffect" sur slot du virus source avec cpt (UE_*).

## Progress.hx — barre attach "bar" (x=WID-w-10, y=HEI-50), field=label, smc xscale 0→100 ; total=d*32 frames ; BA_Normal lerp (0.1+rnd0.2), chaotic/slow retiennent ; clic = cancel (son single_04) ; loop progress_01 si d>=0.5 ; get() = progression [0,1] du 1er ; isRunning. NB : d/=getSpeed() dans start ; si d<0.1 cb immédiat.

## WinApp / WinAppLog / WinAppMap / WinAppOptions
- WinApp : mask 70% + "window" centré (field=titre TITLE.PRG, close btn, mask=zone scroll), scrollUp/Down "windowScroll" (flip), scroller masqué, molette + PGUP/PGDN, ESC ferme ; separator "windowLine" ; addField "logLine" ; addButton "menuButton" (resize smc) ; registerApp (cache cmdline, dock, log ; fs.lock).
- WinAppLog : titre hacker_log, boutons Réglages + Abandonner (confirm 2 clics), showLog : lignes inversées avec couleurs.
- WinAppMap : arbre du FS ("mapFolder" frames : 1 normal, 2 dossier AV (scan3+, jaune+glow), 3 fichier AV (MapAV), 4 pack (MapPack), 6 dossier locké), branches "mapBranch" (f1 coin, f2 ligne), bleep "vous êtes ici" sur curFolder, "???" si dossier locké (sauf chipset sscan) ; brouilleur → noms brouillés chars 33-82 (sauf sscan/scan42) ; stack droite X=320 : "Anti-virus détectés", entries "[?] key x N" + bubble desc (scan2+ ; pas en MapPack) ; scanLevel1 = juste key(??? en fait level1 n'affiche pas la liste : updateStack return si <=1).
- WinAppOptions : titre local_settings ; sensibilité molette 1-20 (< >) ; 10 raccourcis capture touche (keyNames FR) ; Reset ; save à la fermeture (cookie).

## Tutorial.hx — XML tutorials (t id=first/second/third, s id/txt/auto/y[-1 top75,1 bottom290,0 middle150]) ; pop "tutoPop" (title "Circé", htmlText, *xxx* → jaune) ; auto → mask cliquable pour next ; point() : "arrow" clignotant à x,y+rotation (déplace pop si gêne) ; play(t,step) avance si step précédente courante ; at/reached.
- Dialog.hx : mort (TD.dialogs commenté) — NE PAS PORTER (sauf getPhone si besoin).
- Live.hx : embeds vidéo YouTube/images Yahoo par API morte → à remplacer (stub : print ExternalError ou petit easter egg local).

## Data XML — formats
- TextXml (fsNames/texts/names, tabulaire "key\n\tvaleur") : %ref% récursif (autres xml via "xml_names:clé"), ¤→<img img_faces/N.gif> (rand 1-100), #→chiffre 1-9, µ→lettre a-z, *→espace, €→"", ::var:: (tvars), |→\n, groupes /\ pour liaisons FR (de+voyelle→d', du+le→du, à le→au, le→l', que→qu'), autoCaps (texts/names), _→espace (fsNames), __adult__ filtré si !adult, [PCT]→%.
- PatternXml : sysPatterns.xml tabulaire ; entrées "min:max:clé" (count = rand(max-min+1)+min, clamp 0), /xxx = dossier (récursif), "file.x" = fichier. Contenu complet copié plus haut dans ce journal (section sysPatterns).
- Lang : lang.client.fr.xml <t id>...</t>, |→\n, fmt ::var::.
- virus.xml : cat hidden (connec,cd,exit,target,extrac), specials (debug,fdebug,cust cc10 use1), damage, debuff, utils, combo — stats complètes lues (voir xml source). Antivirus : avslot/syslock/passwd (9999) + mine(2,p15,gl3), fantassin(2,p2,gl3), brouilleur(6,gl4), repurgator(5,p10,gl4), glue(3,gl4), couveuse(3,gl4), paladin(4,gl4), harmonie(2,gl4), sysdef(1,p15,gl5), oxy(4,p6,gl5), mask(5,gl6), shield(6,gl6), bigoxy(10,p10,gl7), eject(3,gl7), bomb(10,p10,gl8), tique(4,p1,gl8), inferno(25,p150,gl8).
- valuables : ximg5, xvideo10, soft25, serial50, mp3 75, soft2 100, pdata150(rare), source250(rare), secret500(rare).
- chipsets : turbo3500, regen7500 l5, thief7500 l5, brute15000 l7, mana12500 l5, smana20000 l6, combo7500 l6, unmask12500 l6, nox10000 l6, sscan5000 l6, scout7500 l6, storag2200, deciph11000 l7.

## Décisions de portage
- mt.Rand : réutiliser la classe Rand xorshift32 du portage Snake (déterminisme interne suffisant, pas besoin de compat MT).
- FastCrypt/Codec : inutiles — les XML seront servis en clair, le protocole start/end sera du JSON vers intrusion-server.
- ExternalInterface JsMain.print/printBriefing/printTip/embed* : recréés en DOM dans la page (panneau latéral + briefing sous le canvas, comme la page muxxu).
- Dialog.hx mort ; Live : APIs mortes → stub.
- Moteur : copier/adapter engine.js de Snake (display list, Rand, couleurs) + ajouter : filtres approximés (glow via shadowBlur/shadowColor, blur via ctx.filter), colorTransform Col.setPercentColor (teinte % vers couleur), TextField-like avec fontes pixel, DepthManager (z-order par profondeur), gestion 32fps logique (SECONDS=n*32, mt.Timer.tmod base 32fps).
- Assets : sprites ffdec exportés dans <sources Flash>/Intrusion_flash/tools/sprites (zoom2, par frame) ; il faudra un atlas.json avec offsets par frame extraits de tools/gfx.xml (comme RedRaid build_atlas.py) car les PNG ffdec perdent l'origine. Polices : Visitor TT1 BRK 10pt (principale terminal), Agency FB (12-18), Miriam Fixed, Cambria, BitDust Two → extraire en TTF/bitmap via pipeline snake-server (extract_swf_font.py) ou équivalents libres.
- Frames clip "node" : ordre enum NodeType (frame=idx+2 en refresh) ; "fileIcon" frames par label (unknown/misc/parent/disconnect/folder/doc/mp3/video/gardien/core/control/mail/lib/pack/index/pass/reseau/log/game/antivir) ; sicon labels smile/corrupt ; "effect" frames 1-19 ; "loading"/"arrow" labels loop.

## ÉTAT — portage terminé (v1)

Client : `web/` · Serveur : `server/` (port 4001)
Voir `README.md` pour le démarrage, l'API, la régénération des assets et les scripts de test.

- [x] Lecture intégrale du source Haxe (Manager, UserTerminal, GNetwork, GFileSystem, FSNode,
      VirusMan, AntivirMan, Dock, Progress, Tutorial, WinApp*, TD/Lang/TextXml/PatternXml, XML de données)
- [x] Pipeline assets `tools/build_assets.py` : atlas.png/atlas.json (frames + enfants nommés +
      textes + masques de calque + rotations), polices TTF
- [x] Moteur JS display-list (engine.js) + tous les modules de jeu portés
- [x] Pages du site : mission (index), boutique, decks, profil, classement, débriefing
- [x] Serveur Node + tables `mt_intrusion_*` (users commune avec Snake), mission seedée
      identique client/serveur (vérifié sur 8 couples niveau/seed)
- [x] Vérifications node-canvas : boot, réseau, FS, dossiers, ciblage, dégâts, scanner,
      tutoriel, dock ; niveaux 1→9 × 4 seeds sans erreur

## Administration + jetons partagés (2026-08-06)

**Les jetons ne sont pas propres à un jeu** : la colonne a été déplacée de
`mt_snake_players.tokens` vers **`users.tokens`** (défaut 400), source unique pour Snake,
Intrusion et Fever. Sauvegarde des anciennes valeurs :
`snake-server/archives/tokens_backup_20260806.csv`. Côté Snake, `ensurePlayer` fait
désormais la jointure (`PLAYER_SELECT`) et toutes les écritures visent `users`.

Page `admin.html` + `js/pages/admin.js` (uid 0, garde `adminOnly` côté serveur sur chaque
route — le masquage client n'est que cosmétique) :
- **Missions** : arrête la mission en cours non terminée (comptée ratée, `missions_failed++`)
  puis incrémente `mt_intrusion_players.offers_gen`. Ce compteur entre dans `offerSeed`
  (`uid|jour|slot|gen`, formule d'origine conservée à `gen=0` pour ne pas casser les seeds
  déjà en base) : les cinq contrats du jour sont donc entièrement redistribués.
- **Crédits** / **Jetons** : la valeur saisie remplace le total (bornée à ≥ 0).
- **Reset** : xp/niveau, missions réussies/ratées, kills et historique `mt_intrusion_missions`
  — confirmation détaillée avant validation. Argent, jetons, virus, decks, chipsets et
  fichiers du disque dur sont conservés.

Le bandeau porte le **badge de jetons du portage Snake** (`#tokens-badge`, même style, avec
le lien Administration pour l'uid 0), alimenté par `tokens` ajouté à `/me`.

## À FAIRE (état)
- [x] Lecture Manager/Boot/Data/Types/Protocol/MissionGen/UserTerminal
- [ ] Lecture GNetwork, GFileSystem, FSNode, VirusMan, AntivirMan, Dock, Dialog, Tutorial, WinApp*, Progress, Live, TD, Lang, Col, data/*.hx
- [ ] Lecture XML data (virus, antivirus, chipsets, valuables, sysPatterns, texts/names/fsNames)
- [ ] Inventaire _gfx.swf (agent en cours) → mapping linkage names
- [ ] Moteur JS (base Snake : twinoid-snake/web/js/game/engine.js) + adaptations (filtres glow/blur, TextField, depths)
- [ ] mt.Rand JS (PRNG identique Haxe mt.Rand — vérifier implémentation exacte, sinon compat sur nos propres seeds serveur)
- [ ] Client complet + page (panneau latéral briefing/print = partie HTML de la page muxxu à recréer)
- [ ] Serveur node : sessions, profil (xp→gl), decks, chipsets/bios (boutique ?), missions seedées, start/end, primes/argent, valuables, storage, classement. Tables mt_intrusion_*.
- [ ] Sons : Web Audio, mêmes fichiers/volumes/canaux (sfx/ambiant/beat = prefs).
