// main.js — amorçage : chargement des assets/données puis lancement du jeu.
import { Stage, Library, DObj, loadImage, loadText, random } from './engine.js';
import { LANG } from '../tidbar.js';
import { Data } from './data.js';
import { TD, Lang, Tutorials } from './textdata.js';
import { VirusXml, AntivirusXml, ChipsetsXml, ValuablesXml } from './xmldata.js';
import { Manager } from './manager.js';
import { Tutorial } from './tutorial.js';
import { MissionGen } from './missiongen.js';
import { UserTerminal } from './userterminal.js';
import { JsMain } from './jsmain.js';
import { V } from './version.js';

const BASE = '.';
const Q = '?v=' + V;   // contourne le cache Cloudflare (cf. bust_cache.py)
// langue des textes du jeu : les XML d'origine existent en fr et en en (cf. tidbar.js)
const L = LANG === 'en' ? 'en' : 'fr';

async function boot() {
  JsMain.init();

  const [atlasImg, atlasJson, xLang, xFs, xNames, xTexts, xTuto, xPat, xVirus, xAv, xChip, xVal] =
    await Promise.all([
      loadImage(BASE + '/gfx/atlas.png' + Q),
      fetch(BASE + '/gfx/atlas.json' + Q).then(r => r.json()),
      loadText(BASE + `/xml/lang.client.${L}.xml` + Q),
      loadText(BASE + `/xml/fsNames.${L}.xml` + Q),
      loadText(BASE + `/xml/names.${L}.xml` + Q),
      loadText(BASE + `/xml/texts.${L}.xml` + Q),
      loadText(BASE + `/xml/tutorials.${L}.xml` + Q),
      loadText(BASE + '/xml/sysPatterns.xml' + Q),
      loadText(BASE + (L === 'en' ? '/xml/virus.en.xml' : '/xml/virus.xml') + Q),
      loadText(BASE + (L === 'en' ? '/xml/antivirus.en.xml' : '/xml/antivirus.xml') + Q),
      loadText(BASE + (L === 'en' ? '/xml/chipsets.en.xml' : '/xml/chipsets.xml') + Q),
      loadText(BASE + (L === 'en' ? '/xml/valuables.en.xml' : '/xml/valuables.xml') + Q),
      // attend le chargement des polices embarquées pour mesurer les textes juste
      document.fonts ? document.fonts.ready : Promise.resolve(),
    ]);

  Lang.init(xLang);
  Tutorials.init(xTuto);
  VirusXml.init(xVirus);
  AntivirusXml.init(xAv);
  ChipsetsXml.init(xChip);
  ValuablesXml.init(xVal);

  // paramètres de mission : fournis par le serveur, sinon mode démo
  let params = null;
  let noMission = false;
  let demoReason = null;   // pourquoi on ne joue pas une vraie mission
  try {
    const r = await fetch('api/mission/init', { cache: 'no-store' });
    if (r.status === 401) demoReason = 'Vous n\'êtes pas connecté : cette partie ne sera pas enregistrée.';
    else if (!r.ok) demoReason = 'Le serveur de jeu a répondu ' + r.status + ' : cette partie ne sera pas enregistrée.';
    else {
      const d = await r.json();
      if (d && d._seed != null) params = d;
      else if (d && d._error === 'no_mission') noMission = true;
      else demoReason = 'Réponse inattendue du serveur : cette partie ne sera pas enregistrée.';
    }
  } catch (e) {
    demoReason = 'Serveur de jeu injoignable : cette partie ne sera pas enregistrée.';
  }

  // les tutoriels passés, le joueur doit d'abord retenir un contrat du jour
  if (noMission) {
    let adult = false;
    try {
      const me = await fetch('api/me', { cache: 'no-store' });
      if (me.ok) adult = !!(await me.json()).prefs.adult;
    } catch (e) { /* profil indisponible : contenu tout public */ }
    const { showOffers } = await import('../pages/offers.js');
    await showOffers({ sysPatterns: xPat, fsNames: xFs, texts: xTexts, names: xNames }, adult);
    return;
  }

  const fl_demo = params == null;
  if (fl_demo) {
    // sans le serveur on lance le tutoriel de démonstration : il faut le dire, sinon
    // le joueur croit avoir été renvoyé au début de sa progression
    params = makeDemoParams();
    showDemoBanner(demoReason);
  }

  TD.init({ sysPatterns: xPat, fsNames: xFs, texts: xTexts, names: xNames },
    params._profile._adult);

  // mission : générée côté serveur (les textes sont reconstruits localement avec le même seed)
  if (params._m == null) {
    TD.setSeed(params._seed);
    const mg = new MissionGen(TD.texts, TD.fsNames, TD.names);
    params._m = mg.generate(params._gl, params._seed);
    for (const cc of params._cards || [])
      params._m._cards.push(cc);
  }

  const canvas = document.getElementById('int-canvas');
  const lib = new Library(atlasImg, atlasJson);
  Stage.lib = lib;
  Stage.init(canvas, lib);

  const root = Stage.root.addChild(new DObj());
  root._name = 'mroot';
  Manager.init(root, params);

  const term = new UserTerminal();
  Manager.ME.term = term;
  window.__term = term;
  JsMain.onAnotherTip = () => UserTerminal.printTip();
  JsMain.onNextTuto = () => Tutorial.onAutoNext();

  Stage.onTick = () => {
    if (term) term.update();
  };
}

function showDemoBanner(reason) {
  const body = document.querySelector('.int-wbody');
  if (!body) return;
  const el = document.createElement('div');
  el.className = 'int-demo-banner int-full';
  el.innerHTML = '<b>Mode démonstration</b> — ' +
    (reason || 'partie non enregistrée') +
    ' Vous jouez le tutoriel de démonstration, votre progression n\'est pas concernée. ' +
    '<a href="./">Recharger</a> · <a href="connexion">Se connecter</a>';
  body.insertBefore(el, body.firstChild);
}

function makeDemoParams() {
  const seed = random(999999) * 1000;
  const d = [];
  for (const id of ['dmgm', 'dmgxl', 'corrup', 'shld2', 'scan3', 'exploi', 'dckswi', 'cchrge', 'copy', 'libxpl'])
    d.push(id);
  const d2 = ['dmgm', 'dec3', 'corrup', 'copy', 'rconv', 'mana3', 'dckswi'];
  return {
    _sfxVer: 1,
    _musicVer: 2,
    _startUrl: null,
    _endUrl: null,
    _errorUrl: '',
    _iconsUrl: 'dockIcons/',
    _iconsVer: 2,
    _sfxUrl: 'sfx/',
    _seed: seed,
    _gl: 1,        // démo : tutoriel 1
    _m: null,
    _decks: [
      { _name: 'principal', _content: d },
      { _name: 'toolset', _content: d2 },
    ],
    _chip: 'unmask',
    _c: false,
    _bios: 1,
    _cards: [],
    _profile: {
      _uname: 'Haxxor',
      _low: false,
      _adult: false,
      _ulevel: 4,
      _leet: false,
      _cfg: '',
      _sfx: true,
      _ambiant: true,
      _beat: true,
    },
  };
}

boot().catch(e => {
  console.error(e);
  const el = document.getElementById('int-error');
  if (el) { el.style.display = 'block'; el.textContent = 'Erreur de chargement : ' + e.message; }
});
