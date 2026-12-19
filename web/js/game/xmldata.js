// VirusXml / AntivirusXml / ChipsetsXml / ValuablesXml
function parseXml(raw) {
  return new DOMParser().parseFromString(raw, 'text/xml').documentElement;
}
function makeProxy(map, label) {
  return new Proxy({}, {
    get: (_, k) => {
      const v = map.get(String(k));
      if (v == null) throw new Error(label + ': inconnu ' + String(k));
      return v;
    },
  });
}

export const VirusXml = {
  HIDDEN: ['hidden', 'specials'],
  ALL: new Map(),
  get: null,
  init(raw) {
    const root = parseXml(raw);
    const h = new Map();
    for (const catnode of root.children) {
      if (catnode.tagName !== 'cat') continue;
      for (const vnode of catnode.children) {
        if (vnode.tagName !== 'v') continue;
        const id = vnode.getAttribute('id');
        if (h.has(id)) throw new Error('Duplicate virus ' + id);
        const has = (a) => vnode.hasAttribute(a);
        const att = (a) => vnode.getAttribute(a);
        h.set(id, {
          id,
          name: has('name') ? att('name') : id,
          desc: trim(vnode.textContent),
          target: has('t') ? att('t') : '_file',
          size: parseInt(att('size')),
          power: has('p') ? parseInt(att('p')) : 0,
          info: has('info') ? parseInt(att('info')) : 0,
          cc: has('cc') ? parseInt(att('cc')) : 0,
          uses: has('use') ? parseInt(att('use')) : null,
          price: has('pr') ? parseInt(att('pr')) : 9999,
          cat: catnode.getAttribute('id'),
          catName: catnode.getAttribute('name'),
          date: has('date') ? new Date(att('date').split('/').join('-') + 'T06:00:00') : null,
          level: has('l') ? parseInt(att('l')) : 1,
          recom: has('recom'),
          start: has('start'),
        });
      }
    }
    this.ALL = h;
    this.get = makeProxy(h, 'VirusXml');
  },
  getDesc(v, combo) {
    let str = v.desc;
    if (combo == null) {
      str = str.split(']').join('[');
      const list = str.split('[');
      str = '';
      for (let i = 0; i < list.length; i++) if (i % 2 === 0) str += list[i];
      combo = 1;
    } else {
      str = str.split('[').join('').split(']').join('');
    }
    return replaceVars(str, { _p: v.power, _s: v.size, _cc: v.cc, _info: v.info, _pcombo: v.power * combo });
  },
  getCategorized(gl, fl_alsoHidden = false) {
    const h = new Map();
    for (const v of this.ALL.values()) {
      if (!fl_alsoHidden && this.isHidden(v)) continue;
      if (!this.isUnlocked(v, gl)) continue;
      if (!h.has(v.cat)) h.set(v.cat, []);
      h.get(v.cat).push(v);
    }
    return h;
  },
  getCategory(cat, gl, fl_alsoHidden = false) {
    return this.getCategorized(gl, fl_alsoHidden).get(cat) || [];
  },
  getCategories(gl) {
    const h = new Map();
    for (const v of this.ALL.values())
      if (!this.isHidden(v) && this.isUnlocked(v, gl)) h.set(v.cat, v.catName);
    return h;
  },
  getStartingViruses() {
    return [...this.ALL.values()].filter(v => v.start);
  },
  isHidden(v) { return this.HIDDEN.includes(v.cat); },
  isUnlocked(v, gl) {
    return v.level <= gl && v.price > 0 && (v.date == null || v.date.getTime() <= Date.now());
  },
  createInstance(vkey) {
    const v = this.ALL.get(vkey);
    if (!v) throw new Error('createInstance : unknown virus ' + vkey);
    return { ...v };
  },
};

export const AntivirusXml = {
  ALL: new Map(),
  get: null,
  init(raw) {
    const root = parseXml(raw);
    const h = new Map();
    for (const x of root.children) {
      if (x.tagName !== 'v') continue;
      const k = x.getAttribute('id').toLowerCase();
      if (h.has(k)) throw new Error('Duplicate antivirus ' + k);
      h.set(k, {
        key: k,
        diff: parseInt(x.getAttribute('diff')),
        minLevel: parseInt(x.getAttribute('minLvl')),
        max: x.hasAttribute('max') ? parseInt(x.getAttribute('max')) : 9999,
        desc: x.textContent,
        power: x.hasAttribute('p') ? parseInt(x.getAttribute('p')) : 0,
      });
    }
    this.ALL = h;
    this.get = makeProxy(h, 'AntivirusXml');
  },
  check(Lang) {
    for (const av of this.ALL.values())
      if (av.power !== 0 && !Lang.has('AV_' + av.key))
        throw new Error('missing AV_' + av.key + ' in Lang');
  },
};

export const ChipsetsXml = {
  ALL: new Map(),
  get: null,
  init(raw) {
    const root = parseXml(raw);
    const h = new Map();
    for (const node of root.children) {
      if (node.tagName !== 'c') continue;
      const id = node.getAttribute('id').toLowerCase();
      h.set(id, {
        id,
        price: parseInt(node.getAttribute('pr')),
        name: node.getAttribute('name'),
        desc: node.textContent,
        level: node.hasAttribute('l') ? parseInt(node.getAttribute('l')) : 0,
      });
    }
    this.ALL = h;
    this.get = makeProxy(h, 'ChipsetsXml');
  },
  isAvailable(c, gameLevel) { return c.price > 0 && c.level <= gameLevel; },
};

export const ValuablesXml = {
  ALL: new Map(),
  get: null,
  init(raw) {
    const root = parseXml(raw);
    const h = new Map();
    for (const node of root.children) {
      if (node.tagName !== 'v') continue;
      const id = node.getAttribute('id').toLowerCase();
      h.set(id, {
        id,
        price: parseInt(node.getAttribute('v')),
        name: node.getAttribute('name'),
        fl_rare: node.getAttribute('rare') === '1',
      });
    }
    this.ALL = h;
    this.get = makeProxy(h, 'ValuablesXml');
  },
  getList() { return [...this.ALL.values()]; },
  getByValue(money) {
    for (const v of this.ALL.values()) if (v.price === money) return v;
    return null;
  },
  getValues() { return [...this.ALL.values()].map(v => v.price); },
};

function replaceVars(str, data) {
  for (const field of Object.keys(data))
    str = str.split('::' + field.substr(1) + '::').join(String(data[field]));
  return str;
}
function trim(str) {
  str = str.split('\n').join('');
  while (str.charAt(0) === ' ' || str.charAt(0) === '\t') str = str.substr(1);
  while (str.charAt(str.length - 1) === ' ' || str.charAt(str.length - 1) === '\t') str = str.substr(0, str.length - 1);
  return str;
}
