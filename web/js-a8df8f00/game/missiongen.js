// MissionGen.hx — génération de missions (isomorphe client/serveur).
// Le _type est représenté par {t:'MDelete', args:[...]} (équivalent enum Haxe).
import { Rand } from './rand.js';

export const XP_LEVELS = [0, 1, 2, 3, 10, 30, 90, 150, 250];
export const TRIES_REDUC = [0.90, 0.85, 0.80, 0.75, 0.70, 0.65, 0.60, 0.56, 0.53, 0.50];
export const CORP_COLORS = ['#14341F', '#132335', '#261B34', '#371606', '#2F380C', '#2E0C17'];

export function M(t, ...args) { return { t, args }; }

const seconds = (n) => n * 1000;
const minutes = (n) => n * 60000;
const hours = (n) => n * 3600000;

export class MissionGen {
  constructor(texts, fsNames, names) {
    this.texts = texts;
    this.fsNames = fsNames;
    this.names = names;
  }

  static getPrimeByLevel(gl, rseed) {
    let total = Math.floor(400 + Math.pow(gl, 1.45) * 400);
    if (rseed != null)
      total = Math.round(0.7 * total + rseed.random(30) / 100 * total);
    return {
      total,
      prime: Math.floor(total * 0.6 / 10) * 10,
      bonus: Math.floor(total * 0.4),
    };
  }

  generate(glevel, seed) {
    const rseed = new Rand(0);
    rseed.initSeed(seed);
    const list = this.getMissionList(rseed, glevel);
    const mtype = list[rseed.random(list.length)];
    const mprime = MissionGen.getPrimeByLevel(glevel, rseed);
    switch (mtype.t) {
      case 'MTutorial': mprime.prime = 500; mprime.bonus = 0; break;
      case 'MTutorialDelete': mprime.prime = 700; mprime.bonus = 0; break;
      case 'MTutorialBypass': mprime.prime = 800; mprime.bonus = 0; break;
    }
    const m = {
      _seed: seed,
      _color: this.getCorpColor(rseed),
      _prime: mprime.prime,
      _bonus: mprime.bonus,
      _corp: this.names.get('corp'),
      _short: '',
      _details: '',
      _type: mtype,
      _xp: 1,
      _gl: glevel,
      _cards: [],
    };
    this.fillObjective(m);
    return m;
  }

  drawOne(rseed, list) { return list[rseed.random(list.length)]; }

  getMissionList(rseed, glevel) {
    const names = this.names, fsNames = this.fsNames, texts = this.texts;
    let list = [];
    if (glevel === 1) list.push(M('MTutorial'));
    if (glevel === 2) list.push(M('MTutorialDelete', 'mail', 5));
    if (glevel === 3) list.push(M('MTutorialBypass', fsNames.get('tutorial_doc')));
    if (glevel >= 4 && glevel < 5)
      list.push(M('MDelete', names.get('musername'), fsNames.get('mission_doc')));
    if (glevel >= 4 && glevel < 6)
      list.push(
        M('MCleanTerminal', names.get('musername')),
        M('MCopy', names.get('musername'), fsNames.get('mission_doc')),
        M('MSteal', names.get('musername'), fsNames.get('mission_doc')),
      );
    if (glevel >= 4 && glevel < 7)
      list.push(M('MCopyMail', names.get('musername'), names.get('musername')));
    if (glevel >= 5) {
      const parentKey = this.drawOne(rseed, ['/doc', '/mail']);
      list.push(
        M('MSpy', names.get('musername')),
        M('MDeliverFile', parentKey, fsNames.get(parentKey), fsNames.get('secret.doc'), names.get('musername')),
      );
    }
    if (glevel >= 5 && glevel < 7)
      list.push(
        M('MGetVirus', names.get('virusname'), this.drawOne(rseed, ['lib', 'prog']), rseed.random(5) + 5),
        M('MCrashPrinter', fsNames.get('/sys_printer')),
        M('MCrashTerminal', names.get('musername')),
      );
    if (glevel >= 6)
      list.push(
        M('MCorruptDisplay', texts.get('place').toLowerCase()),
        M('MPasswords', fsNames.get('/sys_db')),
        M('MDeleteAll', names.get('musername'), 'mail'),
      );
    if (glevel >= 6 && glevel < 9)
      list.push(
        M('MDeleteAll', names.get('musername'), 'doc'),
        M('MModerate', names.get('musername')),
        M('MOverwriteFiles', names.get('musername'), 'doc'),
        M('MOverwriteFiles', names.get('musername'), 'mail'),
      );
    if (glevel >= 7)
      list.push(
        M('MFindMails', names.get('musername'), rseed.random(3) + 2),
        M('MCompromiseMail', names.get('musername')),
        M('MTV', names.get('hotTv'), names.get('badTv')),
        M('MTVTheft', names.get('tv'), names.get('tvProgTheft')),
        M('MTVTheft', names.get('hotTv'), names.get('hotProgTheft')),
        M('MTVCrash', names.get('tv')),
        M('MCrashDB', fsNames.get('/sys_db')),
      );
    if (glevel >= 8)
      list.push(
        M('MSpyCam'),
        M('MCleanSecurity'),
        M('MCamRec', fsNames.get('archive.video')),
        M('MGameHack', names.get('gameName'), names.get('gameServer'), names.get('gameChar')),
      );
    if (glevel >= 9)
      list.push(
        M('MCleanCriminal', names.get('musername')),
        M('MFalsifyCam', fsNames.get('roomMission')),
        M('MArrest', names.get('musername')),
      );
    return list;
  }

  getCorpColor(rseed) {
    const cstr = CORP_COLORS[rseed.random(CORP_COLORS.length)];
    return parseInt(cstr.replace('#', ''), 16);
  }

  static getMissionEffectName(mdata) {
    if (mdata._type.t === 'MGetVirus') return mdata._type.args[0];
    return null;
  }

  makeTextData(m) {
    const texts = this.texts;
    const a = m._type.args;
    switch (m._type.t) {
      case 'MModerate': texts.set('owner', a[0], true); break;
      case 'MDelete': texts.set('owner', a[0], true); texts.set('file', a[1]); break;
      case 'MDeleteAll': texts.set('owner', a[0], true); texts.set('ext', a[1]); break;
      case 'MCopy': texts.set('owner', a[0], true); texts.set('file', a[1]); break;
      case 'MSteal': texts.set('owner', a[0], true); texts.set('file', a[1]); break;
      case 'MCrashPrinter': texts.set('target', a[0]); break;
      case 'MCrashTerminal': texts.set('owner', a[0], true); break;
      case 'MCrashDB': texts.set('target', a[0]); break;
      case 'MCleanTerminal': texts.set('owner', a[0], true); break;
      case 'MCopyMail': texts.set('owner', a[0], true); texts.set('sender', a[1], true); break;
      case 'MFindMails': texts.set('owner', a[0], true); break;
      case 'MPasswords': texts.set('target', a[0]); break;
      case 'MCleanSecurity': break;
      case 'MCamRec': texts.set('file', a[0]); break;
      case 'MCleanCriminal': texts.set('name', a[0], true); break;
      case 'MSpy': texts.set('name', a[0], true); break;
      case 'MCompromiseMail': texts.set('name', a[0], true); break;
      case 'MFalsifyCam': texts.set('sector', a[0], true); break;
      case 'MSpyCam': break;
      case 'MArrest': texts.set('name', a[0]); break;
      case 'MCorruptDisplay': texts.set('place', a[0]); break;
      case 'MDeliverFile':
        texts.set('folder', a[1]); texts.set('file', a[2]); texts.set('name', a[3]); break;
      case 'MOverwriteFiles': texts.set('name', a[0]); texts.set('ext', a[1].toUpperCase()); break;
      case 'MGameHack':
        texts.set('game', a[0]); texts.set('server', a[1]); texts.set('char', a[2]); break;
      case 'MInfectNet': texts.set('vname', a[0]); break;
      case 'MGetVirus': texts.set('vname', a[0]); texts.set('ext', a[1].toUpperCase()); break;
      case 'MTutorial': break;
      case 'MTutorialDelete': texts.set('ext', a[0].toUpperCase()); texts.set('n', String(a[1])); break;
      case 'MTutorialBypass': texts.set('file', a[0]); break;
      case 'MTV': texts.set('tvFrom', a[0]); texts.set('tvTo', a[1]); break;
      case 'MTVTheft': texts.set('tv', a[0]); texts.set('program', a[1]); break;
      case 'MTVCrash': texts.set('tv', a[0]); break;
    }
    texts.set('corp', m._corp);
  }

  fillObjective(m) {
    this.makeTextData(m);
    const tkey = m._type.t;
    m._short = this.texts.get(tkey);
    const details = this.texts.get(tkey + '_details');
    if (m._type.t === 'MTutorialDelete') {
      m._details = details;
    } else {
      this.texts.set('briefing', details);
      if (MissionGen.isTutorial(m)) m._details = this.texts.get('briefing');
      else m._details = this.texts.get('missionDetails');
    }
  }

  static getTime(mdata, leetMode) {
    let t = 999 + (mdata._type.t === 'MTutorialDelete' ? hours(24) : minutes(2 + mdata._gl * 0.5));
    if (mdata._gl === 4) t += minutes(10);
    if (mdata._gl === 5) t += minutes(1);
    if (leetMode) t += seconds(40);
    return t;
  }

  static hasTimer(mdata) { return !MissionGen.isTutorial(mdata); }

  static getGameLevel(xp) {
    let gl = 0;
    for (const lxp of XP_LEVELS) if (xp >= lxp) gl++;
    return gl;
  }

  static getXp(gl) {
    if (gl <= 0) return 0;
    if (gl > XP_LEVELS.length) return 9999;
    return XP_LEVELS[gl - 1];
  }

  static getPrime(base, tries) {
    if (tries <= 0) return base;
    if (tries >= MissionGen.getMaxTries()) return 0;
    return Math.ceil(base * TRIES_REDUC[tries - 1]);
  }

  static getMaxTries() { return TRIES_REDUC.length; }

  static isType(mdata, t) { return mdata._type.t === t; }
  static isTutorial(mdata) { return mdata._gl <= 3; }
}
