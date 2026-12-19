// Régénération du réseau d'une mission côté serveur, pour confronter les rapports
// de fin de mission à ce que le réseau contenait réellement.
//
// Le générateur du jeu (GNetwork + GFileSystem) tourne tel quel sous Node : tout
// son aléa vient de graines que le serveur possède (seed de la mission), et les
// textes viennent des mêmes fichiers de données que le client. La séquence de
// tirages est reproduite à l'identique — voir generateNetwork(), chaque étape y
// est commentée avec sa contrepartie côté client.
//
// La preuve d'identité navigateur/serveur est faite par tools/net_identity_check.mjs
// (résumé canonique netsummary.js comparé au caractère près). Tant que cette preuve
// n'accompagne pas un changement du générateur, les contrôles restent en mode
// observation : ils journalisent dans mt_intrusion_anomalies sans rien refuser.
import fs from 'fs';
import path from 'path';

const GAME = decodeURIComponent(new URL('../web/js/game', import.meta.url).pathname);
const XMLDIR = decodeURIComponent(new URL('../web/xml', import.meta.url).pathname);

// ===== DOMParser minimal =====
// Les fichiers de données du jeu sont du XML machine simple : éléments imbriqués,
// attributs entre guillemets doubles, ni CDATA ni namespaces. Lang.init et
// xmldata.js n'utilisent que documentElement / children / tagName / getAttribute /
// hasAttribute / textContent : ce shim couvre exactement cela.
function parseXmlLite(raw) {
  raw = raw.replace(/^﻿/, '').replace(/<\?[\s\S]*?\?>/g, '').replace(/<!--[\s\S]*?-->/g, '');
  const unent = (s) => s.replace(/&quot;/g, '"').replace(/&apos;/g, "'")
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
  const mk = (tag, attrs) => ({
    tagName: tag, _a: attrs, children: [], _t: '',
    getAttribute(k) { return Object.prototype.hasOwnProperty.call(this._a, k) ? this._a[k] : null; },
    hasAttribute(k) { return Object.prototype.hasOwnProperty.call(this._a, k); },
    get textContent() { return this._t + this.children.map(c => c.textContent).join(''); },
  });
  const root = mk('#doc', {});
  const stack = [root];
  const re = /<(\/?)([\w:-]+)((?:\s+[\w:-]+\s*=\s*"[^"]*")*)\s*(\/?)>|([^<]+)/g;
  let m;
  while ((m = re.exec(raw)) !== null) {
    if (m[5] != null) { stack[stack.length - 1]._t += unent(m[5]); continue; }
    if (m[1]) { stack.pop(); continue; }
    const attrs = {};
    const ar = /([\w:-]+)\s*=\s*"([^"]*)"/g;
    let am;
    while ((am = ar.exec(m[3])) !== null) attrs[am[1]] = unent(am[2]);
    const el = mk(m[2], attrs);
    stack[stack.length - 1].children.push(el);
    if (!m[4]) stack.push(el);
  }
  return { documentElement: root.children[0] };
}
if (globalThis.DOMParser == null)
  globalThis.DOMParser = class { parseFromString(raw) { return parseXmlLite(raw); } };

// ===== Modules du jeu =====
// L'import déclenche du code de module inoffensif hors navigateur (vérifié : le
// moteur ne touche au DOM qu'à Stage.init, jamais appelé ici).
const { TD, Lang } = await import(path.join(GAME, 'textdata.js'));
const { VirusXml, AntivirusXml, ChipsetsXml, ValuablesXml } = await import(path.join(GAME, 'xmldata.js'));
const { MissionGen } = await import(path.join(GAME, 'missiongen.js'));
const { GNetwork } = await import(path.join(GAME, 'gnetwork.js'));
const { AntivirMan } = await import(path.join(GAME, 'antivirman.js'));
const { Manager } = await import(path.join(GAME, 'manager.js'));
const { DObj } = await import(path.join(GAME, 'engine.js'));
const { Data } = await import(path.join(GAME, 'data.js'));
export { summarizeNet } from '../web/js/game/netsummary.js';

const read = (f) => fs.readFileSync(path.join(XMLDIR, f), 'utf8');
const RAWS = {
  sysPatterns: read('sysPatterns.xml'),
  fsNames: read('fsNames.fr.xml'),
  texts: read('texts.fr.xml'),
  names: read('names.fr.xml'),
};
Lang.init(read('lang.client.fr.xml'));
VirusXml.init(read('virus.xml'));
AntivirusXml.init(read('antivirus.xml'));
ChipsetsXml.init(read('chipsets.xml'));
ValuablesXml.init(read('valuables.xml'));
// DepthManager réel sur un DObj réel : de purs arbres d'objets, sans rendu
Manager.init(new DObj(), { _errorUrl: '' });

// UserTerminal.js, lignes 173-184 : la difficulté des systèmes selon le niveau
function gameDiffOf(gl) {
  switch (gl) {
    case 1: case 2: case 3: return 10;
    case 4: return 20;
    case 5: return 30;
    case 6: return 40;
    case 7: return 55;
    case 8: return 70;
    case 9: return 90;
    default: return gl * gl;
  }
}

// Le strict nécessaire de UserTerminal pour la génération. Les appels d'affichage
// jettent : si le générateur en fait un, la vérification échoue bruyamment au lieu
// de diverger en silence.
function makeTerm(seed, gl, mdata) {
  const term = {
    seed,
    gameLevel: gl,
    gameDiff: gameDiffOf(gl),
    mdata,
    fl_lowq: true,
    fs: null,
    hasChipset: () => false,
    hasEffect: () => false,
    playSound() {}, startLoop() {}, stopLoop() {}, findSound() { return null; },
    log() {}, bigLog() {}, winGoal() {}, gainCombo() {},
    onGenerate() {},
    detachCMenu() {},
    addFx() { throw new Error('addFx appelé pendant la génération'); },
    startAnim() { throw new Error('startAnim appelé pendant la génération'); },
  };
  term.avman = new AntivirMan(term);
  return term;
}

// ===== Génération =====
// Reproduit, tirage pour tirage, ce que fait le client :
//   main.js       : TD.init(raws, adult) ; TD.setSeed(seed) ; mdata = MissionGen.generate(gl, seed)
//                   puis mdata._cards.push(...cards serveur)
//   initGenerate  : TD.setSeed(seed) ; printTip() consomme 40 tirages de « tips »
//                   (hors tutoriel) ; new GNetwork(term) — baseIp est tiré là ;
//   update        : updateGenerate() en boucle jusqu'à fl_generated.
// onGenerate() attache l'affichage : net.attach est neutralisé, le reste de
// onGenerate (fl_generated, owner) s'exécute normalement.
// initialise TD seul — pour les outils qui balaient les types de mission
export function initTD(adult = false) { TD.init(RAWS, adult); }

export function generateNetwork(seed, gl, { adult = false, cards = [] } = {}) {
  TD.init(RAWS, adult);
  TD.setSeed(seed);
  const mg = new MissionGen(TD.texts, TD.fsNames, TD.names);
  const mdata = mg.generate(gl, seed);
  for (const cc of cards || []) mdata._cards.push(cc);

  const term = makeTerm(seed, gl, mdata);
  TD.setSeed(seed);
  if (!MissionGen.isTutorial(mdata))
    for (let i = 0; i < 40; i++) TD.texts.get('tips');

  const net = new GNetwork(term);
  term.net = net;                 // initGenerate : this.net = new GNetwork(this)
  net.attach = () => {};
  let guard = 0;
  while (!net.fl_generated && guard++ < 5000) net.updateGenerate();
  if (!net.fl_generated) throw new Error('génération inaboutie (garde-fou atteint)');
  return { net, mdata, term };
}

// ===== Index de vérification =====
// Ce que le réseau peut réellement donner, sous une forme comparable au rapport
// de fin de mission. On ne garde pas le réseau vivant : l'index seul suffit.
function buildIndex(net) {
  const idx = {
    seed: net.seed,
    fileNames: new Map(),      // nom -> [contenus htmlisés possibles, tels que copiés]
    valuables: new Map(),      // id de catalogue -> nombre de billets sur le réseau
    systems: 0,                // machines connectables (plantables / corruptibles)
    moneyPacks: 0,
    manaPacks: 0,
  };
  idx.packs = 0;               // total des packs = plafond des objectifs eextra/mextra
  for (const n of net.nodes) {
    const s = n.system;
    if (!s || !s.canConnect()) continue;
    idx.systems++;
    for (const f of s.rawTree) {
      if (f.fl_folder) continue;
      const isMoney = f.effects.some(e => e.type === 'E_PackMoney');
      const isMana = f.effects.some(e => e.type === 'E_PackMana');
      if (isMoney) {
        idx.moneyPacks++; idx.packs++;
        const v = ValuablesXml.getByValue(parseInt(f.content));
        if (v) idx.valuables.set(v.id, (idx.valuables.get(v.id) || 0) + 1);
        continue;                                    // un pack ne se copie pas
      }
      if (isMana) { idx.manaPacks++; idx.packs++; continue; }
      // Le contenu copié est le contenu DÉCHIFFRÉ : le jeu interdit de copier un
      // fichier E_Encoded (virusman : CantCopyCrypted), le joueur le décode avant,
      // et la copie emporte alors this.content, pas l'econtent affiché. On indexe
      // donc le contenu sans l'effet — en tolérant aussi la forme chiffrée pour un
      // fichier qui resterait tel quel.
      const encoded = f.effects.filter(e => e.type === 'E_Encoded');
      const shown = f.getContent();                  // remplit this.content au passage
      let content = shown;
      if (encoded.length) {
        f.effects = f.effects.filter(e => e.type !== 'E_Encoded');
        content = f.getContent();
        f.effects.push(...encoded);
      }
      if (content == null) continue;                 // rien à copier
      if (!idx.fileNames.has(f.name)) idx.fileNames.set(f.name, []);
      const forms = idx.fileNames.get(f.name);
      forms.push(Data.htmlize(content));
      if (encoded.length) forms.push(Data.htmlize(shown));
    }
  }
  return idx;
}

// cache : l'index par mission (seed, niveau, contenu adulte, cartes)
const CACHE = new Map();
const CACHE_MAX = 50;
export function missionIndex(seed, gl, opts = {}) {
  const key = seed + ':' + gl + ':' + (opts.adult ? 1 : 0) + ':' + JSON.stringify(opts.cards || []);
  if (CACHE.has(key)) {
    const v = CACHE.get(key);
    CACHE.delete(key); CACHE.set(key, v);            // remis en tête (LRU)
    return v;
  }
  const { net } = generateNetwork(seed, gl, opts);
  const idx = buildIndex(net);
  CACHE.set(key, idx);
  if (CACHE.size > CACHE_MAX) CACHE.delete(CACHE.keys().next().value);
  return idx;
}

// ===== Confrontation d'un rapport =====
// `bad` : impossible sur ce réseau. `warn` : douteux mais explicable (contenu
// modifié par le jeu, décalage de préférence adulte...). En mode observation les
// deux ne font que se journaliser.
export function checkReportNet(idx, { storage = [], valuables = [], kills = 0, crashed = 0, corrupted = 0, packs = 0, maxStorage = 20 } = {}) {
  const bad = [], warn = [];

  // packs ouverts : un objectif eextra/mextra par pack, jamais plus que le réseau
  // n'en contient (money + mana). Sans cette borne, un temps de mission long laisse
  // forger des points de score à volonté.
  if (packs > idx.packs) bad.push('packs ouverts ' + packs + ' > packs du réseau ' + idx.packs);

  // le disque n'accepte pas plus que sa capacité (10, 20 avec le chipset Stockage)
  if (storage.length > maxStorage)
    bad.push('fichiers déclarés ' + storage.length + ' > capacité du disque ' + maxStorage);

  // chaque nom se consomme : copier vingt fois le même fichier n'en fait pas vingt
  const namesLeft = new Map();
  for (const [n, cs] of idx.fileNames) namesLeft.set(n, cs.length);
  for (const f of storage) {
    if (!f || typeof f._name !== 'string') continue;
    const contents = idx.fileNames.get(f._name);
    if (!contents) { bad.push('fichier « ' + f._name + ' » absent du réseau'); continue; }
    const left = namesLeft.get(f._name);
    if (left <= 0) { bad.push('« ' + f._name + ' » copié plus de fois qu\'il n\'existe'); continue; }
    namesLeft.set(f._name, left - 1);
    const c = typeof f._content === 'string' ? f._content : '';
    if (!contents.some(x => x === c || x.slice(0, 20000) === c))
      warn.push('contenu inattendu pour « ' + f._name + ' »');
  }

  const left = new Map(idx.valuables);
  for (const id of valuables) {
    const k = String(id).toLowerCase();
    const n = left.get(k) || 0;
    if (n <= 0) { bad.push('objet de valeur « ' + k + ' » absent du réseau (ou déjà compté)'); continue; }
    left.set(k, n - 1);
  }

  if (crashed > idx.systems) bad.push('systèmes plantés ' + crashed + ' > machines ' + idx.systems);
  if (corrupted > idx.systems) bad.push('systèmes corrompus ' + corrupted + ' > machines ' + idx.systems);
  if (kills > idx.systems) bad.push('kills ' + kills + ' > machines ' + idx.systems);

  return { bad, warn };
}
