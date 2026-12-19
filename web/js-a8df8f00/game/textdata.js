// TextXml / PatternXml / Lang / TD — parseurs de données texte
import { Rand } from './rand.js';
import { Data } from './data.js';

const GROUP_SEP = '/\\';
const EXTERNAL_SEP = ':';
const VAR_SEP = '::';
const VOYEL_LOWERS = 'àâäéèëêîïìôöòûüùÿ';
const VOYEL_UPPERS = 'ÀÂÄÉÈËÊÎÏÌÔÖÒÛÜÙŸ';
const CONS_LOWERS = 'çñ';
const CONS_UPPERS = 'ÇÑ';
const SPECIAL_LETTERS = VOYEL_LOWERS + VOYEL_UPPERS + CONS_LOWERS + CONS_UPPERS;

export class TextXml {
  constructor(seed, raw, xname, fl_adult = false) {
    this.xmlName = xname;
    if (!raw) throw new Error('no data for ' + xname);
    this.rseed = new Rand(0);
    this.rseed.initSeed(seed);
    this.otherTextXml = [];
    this.texts = new Map();
    this.tvars = new Map();
    this.fl_autoCaps = false;
    this.fl_underscoreRep = false;

    let key = null;
    for (const line of raw.split('\n')) {
      const trimmed = this._trim(line);
      if (trimmed.length === 0) continue;
      if (line.charAt(0) === ' ') throw new Error(xname + ': leading space near ' + key);
      if (line.charAt(0) !== '\t') key = trimmed.toLowerCase();
      else {
        if (key == null) throw new Error(xname + ': unexpected ' + line);
        if (!this.texts.has(key)) this.texts.set(key, []);
        let v = trimmed;
        if (v.includes('__adult__')) {
          if (!fl_adult) continue;
          v = v.split('__adult__').join('');
        }
        this.texts.get(key).push(v);
      }
    }
  }

  registerOtherXml(tx) { this.otherTextXml.push(tx); }
  getOtherXml(xname, key) {
    for (const tx of this.otherTextXml)
      if (tx.xmlName.toLowerCase() === xname.toLowerCase()) return tx.get(key);
    throw new Error(`external ref [${key}] not found in [${xname}]`);
  }
  exists(key) { return this.texts.has(key); }

  get(key, rs, fl_firstRecurs = true) {
    if (rs == null) rs = this.rseed;
    key = key.toLowerCase();
    if (key.includes(EXTERNAL_SEP)) {
      const a = key.split(EXTERNAL_SEP);
      return this.getOtherXml(a[0], a[1]);
    }
    const list = this.texts.get(key);
    if (!list || list.length === 0) throw new Error(`[${this.xmlName}] unknown reference ${key}`);
    let str = list[rs.random(list.length)];
    // %refs%
    let parts = str.split('%');
    if (parts.length > 1) {
      str = '';
      let i = 1;
      for (const v of parts) {
        if (i % 2 === 0) str += GROUP_SEP + this.get(v, rs, false) + GROUP_SEP;
        else str += v;
        i++;
      }
    }
    // faces ¤
    parts = str.split('¤');
    str = '';
    for (let i = 0; i < parts.length; i++) {
      str += parts[i];
      const fid = rs.random(100) + 1;
      if (i < parts.length - 1) str += `<img src='img_faces/${fid}.gif' alt='${fid}' class='face'/>`;
    }
    // chiffres #
    parts = str.split('#');
    str = '';
    for (let i = 0; i < parts.length; i++) {
      str += parts[i];
      if (i < parts.length - 1) str += String(rs.random(9) + 1);
    }
    // lettres µ
    parts = str.split('µ');
    str = '';
    for (let i = 0; i < parts.length; i++) {
      str += parts[i];
      if (i < parts.length - 1) str += String.fromCharCode(97 + rs.random(26));
    }
    str = str.split('*').join(' ');
    str = str.split('€').join('');
    str = this.replaceVars(str);
    if (fl_firstRecurs) {
      str = this.applyLang('fr', str);
      str = str.split(GROUP_SEP).join('');
      if (this.fl_autoCaps) str = this.capitalize(str);
      str = str.split(',.').join('.');
      str = str.split('""').join('"');
      str = str.split(', ?').join('?');
      str = str.split(', !').join('!');
      if (this.fl_underscoreRep) str = str.split('_').join(' ');
      str = this._trim(str);
      str = str.split('| ').join('|');
      str = str.split('|').join('\n');
      str = str.split('[PCT]').join('%');
    }
    return str;
  }

  set(key, value, fl_isName = false) {
    if (fl_isName) {
      const words = String(value).split('_');
      for (let i = 0; i < words.length; i++)
        words[i] = words[i].substr(0, 1).toUpperCase() + words[i].substr(1);
      value = words.join(' ');
    }
    this.tvars.set(key, String(value));
  }
  resetVars() { this.tvars = new Map(); }

  capitalize(str) {
    const chars = str.split('');
    if (chars.length) chars[0] = chars[0].toUpperCase();
    str = '';
    let fl_cap = true;
    for (let c of chars) {
      if (this.isLetter(c) && fl_cap) { c = this.superUpper(c); fl_cap = false; }
      if (!isNaN(parseInt(c))) fl_cap = false;
      str += c;
      if (c === '.' || c === '?' || c === '!' || c === '|') fl_cap = true;
    }
    return str;
  }

  isLetter(c) {
    const code = c.charCodeAt(0);
    return (code >= 65 && code <= 90) || (code >= 97 && code <= 122) || SPECIAL_LETTERS.includes(c);
  }
  isVoyel(c) {
    c = c.toLowerCase();
    return 'aeiouy'.includes(c) || VOYEL_LOWERS.includes(c) || VOYEL_UPPERS.includes(c);
  }
  superUpper(c) {
    const up = c.toUpperCase();
    if (up !== c) return up;
    const lowers = VOYEL_LOWERS + CONS_LOWERS, uppers = VOYEL_UPPERS + CONS_UPPERS;
    const idx = lowers.indexOf(c);
    if (idx >= 0) return uppers.substr(idx, 1);
    return c;
  }
  matchTransition(w1, w2, v1, v2) {
    if (w2 == null) return false;
    if (!w1.includes(GROUP_SEP) && !w2.includes(GROUP_SEP)) return false;
    w1 = w1.toLowerCase().split(GROUP_SEP).join('');
    w2 = w2.toLowerCase().split(GROUP_SEP).join('');
    return w1 === v1 && w2 === v2;
  }
  matchVoyelTransition(w1, w2, v1) {
    if (w2 == null) return false;
    if (!w1.includes(GROUP_SEP) && !w2.includes(GROUP_SEP)) return false;
    w1 = w1.toLowerCase().split(GROUP_SEP).join('');
    w2 = w2.split(GROUP_SEP).join('');
    return w1 === v1 && w2.length > 0 && this.isVoyel(w2.substr(0, 1));
  }
  applyLang(lang, str) {
    const words = str.split(' ');
    if (lang === 'fr') {
      str = '';
      for (let i = 0; i < words.length; i++) {
        const w = words[i].toLowerCase();
        if (this.matchVoyelTransition(w, words[i + 1], 'de')) str += "d'";
        else if (this.matchVoyelTransition(w, words[i + 1], 'que')) str += "qu'";
        else if (this.matchVoyelTransition(w, words[i + 1], 'du')) str += "de l'";
        else if (this.matchVoyelTransition(w, words[i + 1], 'le')) str += "l'";
        else if (this.matchTransition(w, words[i + 1], 'de', 'le')) { str += 'du'; words[i + 1] = ''; }
        else if (this.matchTransition(w, words[i + 1], 'à', 'le')) { str += 'au'; words[i + 1] = ''; }
        else str += words[i] + ' ';
      }
    }
    return str;
  }
  replaceVars(str) {
    if (!str || str.length <= 0) return str;
    const list = str.split(VAR_SEP);
    if (list.length === 1) return str;
    str = '';
    let i = 0;
    for (const key of list) {
      if (i++ % 2 === 0) { str += key; continue; }
      if (!this.tvars.has(key)) throw new Error(`[${this.xmlName}] unknown variable '${key}'`);
      str += this.tvars.get(key);
    }
    return str;
  }
  _trim(str) {
    while (str.charAt(0) === ' ' || str.charAt(0) === '\t') str = str.substr(1);
    while (str.charAt(str.length - 1) === ' ' || str.charAt(str.length - 1) === '\t'
      || str.charAt(str.length - 1) === '\r' || str.charAt(str.length - 1) === '\n')
      str = str.substr(0, str.length - 1);
    while (str.includes('  ')) str = str.split('  ').join(' ');
    str = str.split(' ,').join(',');
    str = str.split('\n').join('');
    str = str.split('\r').join('');
    return str;
  }
}

// ===== PatternXml =====
export class PatternXml {
  constructor(seed, raw) {
    this.rseed = Data.newRandSeed(seed);
    this.patterns = new Map();
    let key = null;
    for (let line of raw.split('\n')) {
      const isTab = line.charAt(0) === '\t';
      line = this._trim(line).toLowerCase();
      if (line.length > 0) {
        if (!isTab) {
          key = line;
          if (!this.patterns.has(key)) this.patterns.set(key, []);
        } else {
          if (key == null) throw new Error('PatternXml: unexpected ' + line);
          this.patterns.get(key).push(line);
        }
      }
    }
  }
  getContent(key) {
    const p = { folders: [], files: [] };
    key = key.toLowerCase();
    const list = this.patterns.get(key);
    if (!list) throw new Error('invalid pattern key ' + key);
    for (const k of list) {
      if (k.includes('/')) p.folders.push(k);
      else p.files.push(k);
    }
    return p;
  }
  static getCount(rseed, key) {
    key = key.toLowerCase();
    const a = key.split(':');
    if (a.length === 1) return 1;
    const min = parseInt(a[0]), max = parseInt(a[1]);
    if (min === max) return min;
    const n = rseed.random(max - min + 1) + min;
    return n <= 0 ? 0 : n;
  }
  static cleanUpKey(key) {
    key = key.toLowerCase().split('+').join('').split('"').join('');
    if (key.includes(':')) return key.substr(key.lastIndexOf(':') + 1);
    return key;
  }
  _trim(str) {
    while (str.charAt(0) === ' ' || str.charAt(0) === '\t') str = str.substr(1);
    while (' \t\r\n'.includes(str.charAt(str.length - 1)) && str.length) str = str.substr(0, str.length - 1);
    return str;
  }
}

// ===== Lang (lang.client.fr.xml) =====
export const Lang = {
  TEXTS: new Map(),
  init(raw) {
    const doc = new DOMParser().parseFromString(raw, 'text/xml');
    const rootEl = doc.documentElement;
    for (const x of rootEl.children) {
      const id = x.getAttribute('id');
      if (!id) throw new Error("Missing 'id' in lang xml");
      this.TEXTS.set(id, this.parse(x.textContent));
    }
    // Proxy façon AllTexts : Lang.get.Foo
    this.get = new Proxy({}, {
      get: (_, k) => {
        const v = this.TEXTS.get(k);
        if (v == null) throw new Error('Lang: invalid key ' + String(k));
        return v;
      },
    });
    this.fmt = new Proxy({}, {
      get: (_, k) => (data) => this.format(k, data),
    });
  },
  parse(str) {
    str = str.split('&quot;').join('"');
    str = str.split('&apos;').join("'");
    str = str.split('|').join('\n');
    return str;
  },
  format(k, data) {
    const str = this.TEXTS.get(k);
    if (str == null) throw new Error('Lang: invalid key ' + k);
    return this.replaceVars(str, data);
  },
  replaceVars(str, data) {
    for (const field of Object.keys(data || {}))
      str = str.split('::' + field.substr(1) + '::').join(String(data[field]));
    return str;
  },
  has(k) { return this.TEXTS.has(k); },
};

// ===== TD =====
export const TD = {
  fsNames: null, patterns: null, texts: null, names: null,
  init(raws, fl_adult) {
    this.patterns = new PatternXml(0, raws.sysPatterns);
    this.fsNames = new TextXml(0, raws.fsNames, 'xml_fsNames', fl_adult);
    this.fsNames.fl_underscoreRep = true;
    this.texts = new TextXml(0, raws.texts, 'xml_texts', fl_adult);
    this.texts.fl_autoCaps = true;
    this.names = new TextXml(0, raws.names, 'xml_names', fl_adult);
    this.names.fl_autoCaps = true;
    this.texts.registerOtherXml(this.names);
    this.fsNames.registerOtherXml(this.names);
  },
  setSeed(s) {
    this.patterns.rseed = Data.newRandSeed(s);
    this.fsNames.rseed = Data.newRandSeed(s);
    this.texts.rseed = Data.newRandSeed(s);
    this.names.rseed = Data.newRandSeed(s);
  },
};

// ===== Tutorials (tutorials.fr.xml) =====
export const Tutorials = {
  ALL: new Map(),
  DEFAULT_TOP: 75, DEFAULT_MIDDLE: 150, DEFAULT_BOTTOM: 290,
  init(raw) {
    const doc = new DOMParser().parseFromString(raw, 'text/xml');
    for (const node of doc.documentElement.children) {
      if (node.tagName !== 't') continue;
      const id = node.getAttribute('id');
      const data = { id, steps: [] };
      for (const snode of node.children) {
        if (snode.tagName !== 's') continue;
        let y = this.DEFAULT_MIDDLE;
        const ya = snode.getAttribute('y');
        if (ya === '-1') y = this.DEFAULT_TOP;
        else if (ya === '1') y = this.DEFAULT_BOTTOM;
        const txt = snode.textContent;
        data.steps.push({
          id: snode.getAttribute('id'),
          txt: txt !== '-' ? txt : '',
          y,
          fl_auto: snode.hasAttribute('auto'),
        });
      }
      this.ALL.set(id, data);
    }
    this.get = new Proxy({}, { get: (_, k) => this.ALL.get(k) });
  },
};
