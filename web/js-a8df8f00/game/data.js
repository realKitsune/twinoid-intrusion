// Data.hx — constantes + utilitaires
import { Rand } from './rand.js';

export const Data = {
  WID: 600,
  HEI: 400,
  MATRIX_WID: 3,
  UNIQ: 0,

  GREEN: 0xa5f231,
  CORRUPT: 0xFF2709,
  RED: 0xDE2929,
  WARNING: 0xFFDF00,
  BLUE: 0x73BBF7,

  // profondeurs
  DP_BG: 0, DP_BG_ITEM: 1, DP_ITEM: 2, DP_FS: 3,
  DP_FX: 4, DP_APP: 5, DP_TOP: 6, DP_TOPTOP: 7,

  SECONDS(n = 1.0) { return n * 32; },

  newRandSeed(s) { const r = new Rand(0); r.initSeed(s); return r; },

  spread(seed, total, n, min, moves = 10, movePct = 10) {
    if (n <= 0) return [];    // (le Flash s'en sortait par un NaN accidentel)
    if (n === 1) return [total];
    const rseed = this.newRandSeed(seed);
    const list = [];
    let sum = 0;
    for (let i = 0; i < n; i++) { list[i] = Math.floor(total / n); sum += list[i]; }
    while (total > sum) { list[rseed.random(list.length)]++; sum++; }
    const nm = rseed.random(moves) + 1;
    for (let i = 0; i < nm; i++) {
      const from = rseed.random(list.length);
      let to = null;
      do { to = rseed.random(list.length); } while (to === from);
      const val = Math.ceil(rseed.random(movePct) / 100 * list[from]);
      if (list[from] - val >= min) { list[from] -= val; list[to] += val; }
    }
    return list;
  },

  shuffle(seed, list) {
    if (!list || list.length <= 1) return list;
    const rseed = new Rand(seed);
    const n = Math.ceil(Math.min(list.length, 500));
    for (let i = 0; i < n; i++) {
      const from = rseed.random(list.length);
      let to = rseed.random(list.length);
      while (to === from) to = rseed.random(list.length);
      const tmp = list[from]; list[from] = list[to]; list[to] = tmp;
    }
    return list;
  },

  localToGlobal(parent, x, y) {
    const pt = { x, y };
    while (parent != null) {
      pt.x += parent._x; pt.y += parent._y;
      parent = parent._parent;
    }
    return pt;
  },

  compareStrings(a, b) {
    const la = a.toLowerCase(), lb = b.toLowerCase();
    if (la < lb) return -1;
    if (la > lb) return 1;
    return 0;
  },

  htmlize(str) { return '<p>' + String(str).split('\n').join('</p><p>') + '</p>'; },
  trimSpaces(str) { return this.trim(str, ' '); },
  trim(str, c) {
    while (str.charAt(0) === c) str = str.substr(1);
    while (str.charAt(str.length - 1) === c) str = str.substr(0, str.length - 1);
    return str;
  },
  leadingZeros(n, l = 2) {
    let s = String(n);
    while (s.length < l) s = '0' + s;
    return s;
  },
  toIso(x, y, hexWid) {
    const hexHei = hexWid * 0.5;
    return { x: x * hexWid * 0.5 + y * hexWid * 0.5, y: -x * hexHei * 0.5 + y * hexHei * 0.5 };
  },
  zsort(dm, mcList) {
    mcList.sort((a, b) => a._y - b._y);
    for (const mc of mcList) dm.over(mc);
  },
  hasLine(matrix) {
    const wid = matrix.length;
    for (let x = 0; x < wid; x++) {
      if (isFullCol(matrix, x)) return true;
      for (let y = 0; y < wid; y++)
        if (isFullRow(matrix, y)) return true;
    }
    return false;
  },
};

function isFullRow(matrix, y) {
  for (let i = 0; i < matrix.length; i++)
    if (matrix[i][y] !== true) return false;
  return true;
}
function isFullCol(matrix, x) {
  for (let i = 0; i < matrix.length; i++)
    if (matrix[x][i] !== true) return false;
  return true;
}

// équivalent de flash.Lib.getTimer() : millisecondes écoulées depuis le chargement.
// Indispensable là où le source compare une date à un compteur initialisé à zéro :
// avec Date.now() la différence vaudrait l'âge de l'epoch.
const T0 = Date.now();
export function getTimer() { return Date.now() - T0; }

// DateTools
export const DateTools = {
  seconds: (n) => n * 1000,
  minutes: (n) => n * 60000,
  hours: (n) => n * 3600000,
  parse(t) {
    return {
      ms: t % 1000,
      seconds: Math.floor(t / 1000) % 60,
      minutes: Math.floor(t / 60000) % 60,
      hours: Math.floor(t / 3600000) % 24,
      days: Math.floor(t / (24 * 3600000)),
    };
  },
  format(d, fmt) {
    return fmt.replace('%H', Data.leadingZeros(d.getHours())).replace('%M', Data.leadingZeros(d.getMinutes()));
  },
};

// types d'énums (représentés par des chaînes pour la lisibilité des logs)
export const EffectType = {};
for (const k of ['E_SkipAction', 'E_Masked', 'E_Shield', 'E_Immune', 'E_Gathered', 'E_Disabled',
  'E_CShield', 'E_Counter', 'E_Revenge', 'E_Weaken', 'E_Encoded', 'E_Exploit', 'E_Copy',
  'E_Corrupt', 'E_Dot', 'E_DotLength', 'E_Splash', 'E_Tag',
  'E_PackMoney', 'E_PackMana', 'E_PackLife', 'E_Mission', 'E_Target']) EffectType[k] = k;

export const UserEffectType = {};
for (const k of ['UE_MoveFurtivity', 'UE_Furtivity', 'UE_Charge', 'UE_Shield', 'UE_Combo',
  'UE_SilentDeath', 'UE_SwitchDeck', 'UE_DamageBurst']) UserEffectType[k] = k;
