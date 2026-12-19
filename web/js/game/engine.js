// Intrusion — moteur display-list façon Flash 8 (AS2), rendu canvas.
// Logique 600×400 @32fps (SECONDS = n*32), rendu ×2 (1200×800).
// Les clips sont reconstruits depuis gfx/atlas.json (statiques aplatis +
// enfants nommés + champs texte), généré par tools/build_assets.py.

export const LOGIC_FPS = 32;
export const FRAME_MS = 1000 / LOGIC_FPS;
export const ZOOM = 2;

// ===== RNG seedé (mt.Rand) =====
export { Rand } from './rand.js';
import { Rand } from './rand.js';
// Std.random (non seedé)
export function random(n) { return n <= 0 ? 0 : Math.floor(Math.random() * n); }

export function mm(min, v, max) { return v < min ? min : (v > max ? max : v); }
export function colObj(c) { return { r: (c >> 16) & 0xFF, g: (c >> 8) & 0xFF, b: c & 0xFF }; }
export function cssCol(c, a = 1) {
  const o = colObj(c);
  return `rgba(${o.r},${o.g},${o.b},${a})`;
}

// ===== Timer global =====
export const Timer = {
  tmod: 1,          // 1 = un tick 32fps exact
  fps: () => LOGIC_FPS,
  now: 0,           // ticks écoulés
  update() { this.now++; },
};

// ===== Bibliothèque (atlas) =====
export class Library {
  constructor(atlasImg, data) {
    this.img = atlasImg;
    this.data = data;               // {zoom, exports:{name:id}, clips:{id:def}}
    this.exports = data.exports;
    this.clips = data.clips;
  }
  defOf(link) {
    const id = typeof link === 'number' ? link : this.exports[link];
    if (id == null) throw new Error('linkage inconnu : ' + link);
    return { id, def: this.clips[String(id)] };
  }
}

// ===== Filtres (approximation) =====
// GlowFilter(color, alpha, blurX, blurY, strength=1, quality=1, inner=false)
export function GlowFilter(color, alpha = 1, blurX = 4, blurY = 4, strength = 1, quality = 1, inner = false) {
  return { type: 'glow', color, alpha, blur: (blurX + blurY) / 2, strength, inner };
}
export function BlurFilter(bx = 4, by = 4) { return { type: 'blur', blur: (bx + by) / 2 }; }
export function DropShadowFilter(dist = 2, angle = 45, color = 0, alpha = 1, bx = 0, by = 0) {
  const rad = angle * Math.PI / 180;
  return { type: 'shadow', dx: Math.cos(rad) * dist, dy: Math.sin(rad) * dist, color, alpha, blur: (bx + by) / 2 };
}

let TINT_CANVAS = null;
function tintCanvas(w, h) {
  if (!TINT_CANVAS) {
    TINT_CANVAS = typeof document !== 'undefined'
      ? document.createElement('canvas')
      : new OffscreenCanvas(4, 4);
  }
  if (TINT_CANVAS.width < w) TINT_CANVAS.width = Math.ceil(w);
  if (TINT_CANVAS.height < h) TINT_CANVAS.height = Math.ceil(h);
  return TINT_CANVAS;
}

// ===== DObj : base display object, sémantique Flash =====
let UNIQ = 0;
export class DObj {
  constructor() {
    this._x = 0; this._y = 0;
    this._xscale = 100; this._yscale = 100;
    this._rotation = 0;
    this._alpha = 100;
    this._visible = true;
    this.children = [];
    this._parent = null;
    this._name = 'obj' + (UNIQ++);   // null après removeMovieClip (comme mc._name)
    this.blendMode = null;
    this.filters = [];
    this.tint = null;          // Col.setPercentColor
    this.colAdd = 0;           // Col.setColor
    this.cacheAsBitmap = false; // ignoré
    this.__mtx = null;          // matrice linéaire d'origine [a,b,c,d] (skew inclus)
    this.useHandCursor = true;
    // interactivité
    this.onRelease = null;
    this.onPress = null;
    this.onRollOver = null;
    this.onRollOut = null;
    this.onReleaseOutside = null;
    this.onEnterFrame = null;
    this.onChanged = null;
    this.hitW = 0; this.hitH = 0; // étendue cliquable additionnelle
  }
  addChild(c) {
    if (c._parent) c._parent.removeChild(c);
    c._parent = this;
    this.children.push(c);
    return c;
  }
  removeChild(c) {
    const i = this.children.indexOf(c);
    if (i >= 0) this.children.splice(i, 1);
    c._parent = null;
  }
  removeMovieClip() {
    if (this._parent) this._parent.removeChild(this);
    this._name = null;
    this.onRelease = this.onPress = this.onRollOver = this.onRollOut = this.onReleaseOutside = null;
    this.onEnterFrame = null;
  }
  // attachMovie : crée un clip depuis la bibliothèque comme enfant
  attachMovie(link, name, depth) {
    const mc = new Clip(Stage.lib, link);
    mc.__depth = depth ?? 0;
    this.addChild(mc);
    return mc;
  }
  createEmptyMovieClip(name, depth) {
    const mc = new DObj();
    mc.__depth = depth ?? 0;
    this.addChild(mc);
    return mc;
  }

  // bornes locales (sans transform propre) — surchargé
  localBounds() {
    let b = null;
    for (const c of this.children) {
      if (!c._visible) continue;
      const cb = c.localBounds();
      if (!cb) continue;
      const sx = c._xscale / 100, sy = c._yscale / 100;
      const rot = c._rotation * Math.PI / 180;
      const pts = [[cb.x, cb.y], [cb.x + cb.w, cb.y], [cb.x, cb.y + cb.h], [cb.x + cb.w, cb.y + cb.h]];
      for (const [px, py] of pts) {
        let nx = px * sx, ny = py * sy;
        if (rot) {
          const c0 = Math.cos(rot), s0 = Math.sin(rot);
          const tx = nx * c0 - ny * s0, ty = nx * s0 + ny * c0;
          nx = tx; ny = ty;
        }
        nx += c._x; ny += c._y;
        if (!b) b = { x0: nx, y0: ny, x1: nx, y1: ny };
        else {
          b.x0 = Math.min(b.x0, nx); b.y0 = Math.min(b.y0, ny);
          b.x1 = Math.max(b.x1, nx); b.y1 = Math.max(b.y1, ny);
        }
      }
    }
    return b ? { x: b.x0, y: b.y0, w: b.x1 - b.x0, h: b.y1 - b.y0 } : null;
  }
  get _width() {
    const b = this.localBounds();
    return b ? b.w * Math.abs(this._xscale) / 100 : 0;
  }
  set _width(w) {
    const b = this.localBounds();
    if (b && b.w > 0) this._xscale = 100 * w / b.w;
  }
  get _height() {
    const b = this.localBounds();
    return b ? b.h * Math.abs(this._yscale) / 100 : 0;
  }
  set _height(h) {
    const b = this.localBounds();
    if (b && b.h > 0) this._yscale = 100 * h / b.h;
  }

  render(ctx) {
    if (!this._visible || this._alpha <= 0 || this._name === null) return;
    ctx.save();
    ctx.translate(this._x, this._y);
    if (this._rotation) ctx.rotate(this._rotation * Math.PI / 180);
    if (this._xscale !== 100 || this._yscale !== 100) ctx.scale(this._xscale / 100, this._yscale / 100);
    // matrice du placement d'origine : conserve les cisaillements (titres en perspective)
    if (this.__mtx) ctx.transform(this.__mtx[0], this.__mtx[1], this.__mtx[2], this.__mtx[3], 0, 0);
    ctx.globalAlpha *= mm(0, this._alpha / 100, 1);
    const prevOp = ctx.globalCompositeOperation;
    if (this.blendMode === 'screen') ctx.globalCompositeOperation = 'screen';
    else if (this.blendMode === 'overlay') ctx.globalCompositeOperation = 'overlay';
    else if (this.blendMode === 'add') ctx.globalCompositeOperation = 'lighter';
    let shadowSet = false, filterSet = false;
    for (const f of (this.filters || [])) {
      if (f.type === 'glow' && !f.inner) {
        ctx.shadowColor = cssCol(f.color, mm(0, f.alpha * Math.min(f.strength, 2), 1));
        ctx.shadowBlur = f.blur * ZOOM;
        shadowSet = true;
      } else if (f.type === 'shadow') {
        ctx.shadowColor = cssCol(f.color, f.alpha ?? 1);
        ctx.shadowOffsetX = (f.dx ?? 2) * ZOOM;
        ctx.shadowOffsetY = (f.dy ?? 2) * ZOOM;
        ctx.shadowBlur = (f.blur ?? 0) * ZOOM;
        shadowSet = true;
      } else if (f.type === 'blur' && f.blur >= 1 && typeof ctx.filter === 'string') {
        ctx.filter = `blur(${Math.min(f.blur, 32) / 2}px)`;
        filterSet = true;
      }
    }
    if (!this.__noDraw) this.draw(ctx);
    if (this.drawLayersAfter) this.drawLayersAfter(ctx, 0);
    let drawn = 0;
    for (const c of this.children) {
      if (c.__clip) {
        ctx.save();
        ctx.beginPath();
        ctx.rect(c.__clip.x, c.__clip.y, c.__clip.w, c.__clip.h);
        ctx.clip();
        c.render(ctx);
        ctx.restore();
      } else {
        c.render(ctx);
      }
      drawn++;
      if (this.drawLayersAfter) this.drawLayersAfter(ctx, drawn);
    }
    if (shadowSet) { ctx.shadowColor = 'transparent'; ctx.shadowBlur = 0; ctx.shadowOffsetX = 0; ctx.shadowOffsetY = 0; }
    if (filterSet) ctx.filter = 'none';
    ctx.globalCompositeOperation = prevOp;
    ctx.restore();
  }
  draw(ctx) {}

  // — Col.* —
  setPercentColor(pct, color) { this.tint = pct > 0 ? { coef: pct / 100, color } : null; }
  setColor(color, add) { this.tint = { coef: 0.35, color }; this.colAdd = add; }

  globalPos() {
    let x = 0, y = 0, o = this;
    while (o) { x += o._x; y += o._y; o = o._parent; }
    return { x, y };
  }
  isInteractive() {
    return !!(this.onRelease || this.onPress || this.onRollOver || this.onReleaseOutside);
  }
}

// ===== Clip : reconstitution d'un sprite de la bibliothèque =====
export class Clip extends DObj {
  constructor(lib, link) {
    super();
    this.lib = lib;
    const { id, def } = lib.defOf(link);
    this.clipId = id;
    this.def = def;
    this.__frame = 1;              // 1-based comme Flash
    this.__playing = def.nframes > 1;
    this.__labels = def.labels || {};
    // couches de rendu aplati qui doivent passer AU-DESSUS de certains enfants
    // (zi = nombre d'enfants qu'elles recouvrent) — cf. tools/build_assets.py
    this.__layers = (def.layers || []).map(l => ({ zi: l.zi, frames: l.frames }));
    // enfants nommés
    for (const c of def.children) {
      const child = (this.lib.clips[String(c.char)])
        ? new Clip(lib, c.char)
        : new DObj();
      child._x = c.tx; child._y = c.ty;
      if (c.mtx && (c.mtx[0] !== 1 || c.mtx[1] || c.mtx[2] || c.mtx[3] !== 1))
        child.__mtx = c.mtx;
      child.__frames = c.frames;   // frames où l'enfant existe (0-based)
      // colorTransform d'origine (ex : reflet icon2 des fichiers)
      if (c.alphaMul != null && c.alphaMul !== 256)
        child._alpha = child._alpha * c.alphaMul / 256;
      if (c.alphaAdd)
        child._alpha = mm(0, child._alpha + c.alphaAdd / 256 * 100, 100);
      // zone de hit : cliquable mais jamais dessinée
      if (c.name === 'hit') child.__noDraw = true;
      // un sous-clip animé anonyme (avatar de Circé…) tourne en boucle comme en Flash
      if (c.auto && child instanceof Clip) child.__playing = child.def.nframes > 1;
      child.__depth = c.depth ?? 0;
      // masque de calque couvrant la profondeur de cet enfant (position animée)
      for (const mk of (def.masks || []))
        if (c.depth > mk.depth && c.depth <= mk.clipDepth)
          child.__mask = mk;
      // transformation animée dans la timeline du parent (position + alpha)
      if (c.tr) {
        child.__tr = c.tr;
        child.__baseX = c.tx;
        child.__baseY = c.ty;
      }
      this[c.name] = child;
      this.addChild(child);
    }
    // champs texte
    for (const t of def.texts) {
      const tf = new TextField();
      tf._x = t.x; tf._y = t.y;
      if (t.mtx && (t.mtx[0] !== 1 || t.mtx[1] || t.mtx[2] || t.mtx[3] !== 1))
        tf.__mtx = t.mtx;
      tf.__frames = t.frames;
      tf._width = t.w; tf._height = t.h;
      tf.size = t.size;
      tf.font = fontFamily(t.font);
      tf.textColor = t.color;
      tf.align = Number(t.align) || 0;   // 0 gauche, 1 droite, 2 centre
      tf.multiline = t.multiline;
      tf.wordWrap = t.wordWrap;
      this[t.name] = tf;
      this.addChild(tf);
    }
    this.__syncFrame();
  }
  get _totalframes() { return this.def.nframes; }
  get _currentframe() { return this.__frame; }
  __syncFrame() {
    const fi = this.__frame - 1;
    for (const c of this.children) {
      if (c.__frames) c.__present = c.__frames.includes(fi) || (c.__frames.length && this.def.nframes === 1);
      // rejoue le tween de la timeline (position/alpha) pour cette frame
      if (c.__tr) {
        const t = c.__tr[String(fi)];
        if (t) {
          c._x = t[0];
          c._y = t[1];
          c._alpha = mm(0, t[2] * 100 + t[3] * 100, 100);
          // la matrice fait partie du tween (rotation du sablier de chargement…)
          if (t.length >= 8)
            c.__mtx = (t[4] === 1 && !t[5] && !t[6] && t[7] === 1) ? null : [t[4], t[5], t[6], t[7]];
        }
      }
    }
  }
  resolveFrame(f) {
    if (typeof f === 'string') {
      for (const [idx, name] of Object.entries(this.__labels))
        if (name === f) return Number(idx) + 1;
      return this.__frame; // label inconnu : ne bouge pas
    }
    return mm(1, Math.round(f || 1), this.def.nframes);
  }
  gotoAndStop(f) { this.__frame = this.resolveFrame(f); this.__playing = false; this.__syncFrame(); }
  gotoAndPlay(f) { this.__frame = this.resolveFrame(f); this.__playing = true; this.__syncFrame(); }
  stop() { this.__playing = false; }
  play() { this.__playing = true; }
  nextFrame() { this.__frame = Math.min(this.def.nframes, this.__frame + 1); this.__playing = false; this.__syncFrame(); }
  prevFrame() { this.__frame = Math.max(1, this.__frame - 1); this.__playing = false; this.__syncFrame(); }
  advance() {
    if (this.__playing && this.def.nframes > 1) {
      this.__frame++;
      if (this.__frame > this.def.nframes) this.__frame = 1;
      this.__syncFrame();
    }
    for (const c of this.children) if (c instanceof Clip) c.advance();
  }
  frameRect() {
    const fr = this.def.frames[this.__frame - 1] || this.def.frames[0];
    return fr || null;
  }
  localBounds() {
    let b = null;
    const bb = this.def.bb;
    if (bb) {
      // boîte géométrique d'origine : Flash ignore les filtres dans getBounds, alors
      // que l'image exportée est élargie par l'ombre ou le halo
      b = { x: bb[0], y: bb[1], w: bb[2], h: bb[3] };
    } else {
      const fr = this.frameRect();
      if (fr) b = { x: fr.ox / ZOOM, y: fr.oy / ZOOM, w: fr.w / ZOOM, h: fr.h / ZOOM };
    }
    const cb = super.localBounds();
    if (!cb) return b;
    if (!b) return cb;
    const x0 = Math.min(b.x, cb.x), y0 = Math.min(b.y, cb.y);
    const x1 = Math.max(b.x + b.w, cb.x + cb.w), y1 = Math.max(b.y + b.h, cb.y + cb.h);
    return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
  }
  render(ctx) {
    // enfants absents de la frame courante : masqués pendant le render ;
    // enfants masqués (clipDepth) : rect de clip à la position de la frame
    for (const c of this.children) {
      if (c.__frames && c.__present === false) c.__skipRender = true;
      if (c.__mask) {
        const mk = c.__mask;
        const pos = mk.pos[Math.min(this.__frame - 1, mk.pos.length - 1)] || [0, 0];
        c.__clip = { x: pos[0] + mk.bx, y: pos[1] + mk.by, w: mk.w, h: mk.h };
      }
    }
    super.render(ctx);
    for (const c of this.children) c.__skipRender = false;
  }
  // dessine une frame de l'atlas (statique du clip ou couche)
  drawRect(ctx, fr) {
    if (!fr) return;
    const { img } = this.lib;
    const w = fr.w / ZOOM, h = fr.h / ZOOM;
    if ((this.tint && this.tint.coef > 0) || this.colAdd) {
      const tc = tintCanvas(fr.w, fr.h);
      const c2 = tc.getContext('2d');
      c2.clearRect(0, 0, fr.w, fr.h);
      c2.globalCompositeOperation = 'source-over';
      c2.drawImage(img, fr.x, fr.y, fr.w, fr.h, 0, 0, fr.w, fr.h);
      if (this.tint && this.tint.coef > 0) {
        c2.globalCompositeOperation = 'source-atop';
        c2.fillStyle = cssCol(this.tint.color, mm(0, this.tint.coef, 1));
        c2.fillRect(0, 0, fr.w, fr.h);
      }
      if (this.colAdd) {
        const n = Math.abs(this.colAdd);
        c2.globalCompositeOperation = 'source-atop';
        c2.fillStyle = this.colAdd > 0 ? `rgba(255,255,255,${mm(0, n / 255, 1)})` : `rgba(0,0,0,${mm(0, n / 255, 1)})`;
        c2.fillRect(0, 0, fr.w, fr.h);
      }
      c2.globalCompositeOperation = 'source-over';
      ctx.drawImage(tc, 0, 0, fr.w, fr.h, fr.ox / ZOOM, fr.oy / ZOOM, w, h);
    } else {
      ctx.drawImage(img, fr.x, fr.y, fr.w, fr.h, fr.ox / ZOOM, fr.oy / ZOOM, w, h);
    }
  }

  draw(ctx) { this.drawRect(ctx, this.frameRect()); }

  // couche à dessiner après les `n` premiers enfants
  drawLayersAfter(ctx, n) {
    for (const l of this.__layers) {
      if (l.zi !== n) continue;
      const fr = l.frames[Math.min(this.__frame - 1, l.frames.length - 1)] || l.frames[0];
      this.drawRect(ctx, fr);
    }
  }
}
// DObj enfants : sauter le render si absent de la frame
const dobjRender = DObj.prototype.render;
DObj.prototype.render = function (ctx) {
  if (this.__skipRender) return;
  dobjRender.call(this, ctx);
};

// ===== Polices =====
// familles définies dans le CSS via @font-face (fontes extraites du SWF)
export function fontFamily(swfName) {
  if (!swfName) return 'int-agency';
  const n = swfName.toLowerCase();
  if (n.includes('visitor')) return 'int-visitor';
  if (n.includes('miriam')) return 'int-miriam';
  if (n.includes('bitdust')) return 'int-bitdust';
  if (n.includes('cambria')) return 'int-cambria';
  if (n.includes('bold')) return 'int-agency-bold';
  return 'int-agency';
}

// ===== TextField =====
let MEASURE_CTX = null;
function measureCtx() {
  if (!MEASURE_CTX) {
    const c = typeof document !== 'undefined' ? document.createElement('canvas') : new OffscreenCanvas(4, 4);
    MEASURE_CTX = c.getContext('2d');
  }
  return MEASURE_CTX;
}
export class TextField extends DObj {
  constructor() {
    super();
    this.__text = '';
    this.__segments = null;  // pour htmlText
    this.textColor = 0xFFFFFF;
    this.size = 14;
    this.font = 'int-agency';
    this.align = 0;
    this.multiline = false;
    this.wordWrap = false;
    this.__w = 100; this.__h = 20;
    this.__input = false;      // champ de saisie (password input, cmdLine)
    this.password = false;
    this.embedFonts = true;
    this.selectable = false;
  }
  get text() { return this.__text; }
  set text(t) { this.__text = t == null ? '' : String(t); this.__segments = null; }
  set htmlText(t) {
    // sous-ensemble : <font color>, <del>, <p>, <br>, <b>. Comme Flash, une balise
    // tronquée (texte révélé caractère par caractère) n'affiche rien plutôt que son
    // code source, et une balise ouverte non refermée s'applique jusqu'à la fin.
    const raw = String(t == null ? '' : t);
    const segs = [];
    const stack = [{}];
    let buf = '';
    const flush = () => {
      if (!buf) return;
      const st = stack[stack.length - 1];
      const s = { text: buf };
      if (st.color != null) s.color = st.color;
      if (st.del) s.del = true;
      segs.push(s);
      buf = '';
    };
    let i = 0;
    while (i < raw.length) {
      const lt = raw.indexOf('<', i);
      if (lt < 0) { buf += raw.slice(i); break; }
      buf += raw.slice(i, lt);
      const gt = raw.indexOf('>', lt);
      if (gt < 0) break;                       // balise incomplète : ignorée
      const tag = raw.slice(lt + 1, gt).trim();
      i = gt + 1;
      const closing = tag.charAt(0) === '/';
      const m = (closing ? tag.slice(1) : tag).match(/^[a-zA-Z]+/);
      const nm = m ? m[0].toLowerCase() : '';
      if (nm === 'br') { buf += '\n'; continue; }
      if (nm === 'p') {
        if (!closing && (buf !== '' || segs.length)) buf += '\n';
        continue;
      }
      if (nm !== 'font' && nm !== 'del') continue;   // <b>, <i>… : sans effet ici
      flush();
      if (closing) { if (stack.length > 1) stack.pop(); continue; }
      const st = Object.assign({}, stack[stack.length - 1]);
      if (nm === 'del') st.del = true;
      else {
        const col = tag.match(/color\s*=\s*['"]?#?([0-9a-fA-F]{6})/);
        if (col) st.color = parseInt(col[1], 16);
      }
      stack.push(st);
      if (tag.endsWith('/')) stack.pop();
    }
    flush();
    this.__segments = segs;
    this.__text = segs.map(s => s.text).join('');
  }
  get htmlText() { return this.__text; }
  get _width() { return this.__w * this._xscale / 100; }
  set _width(w) { this.__w = w / (this._xscale / 100); }
  get _height() { return this.__h * this._yscale / 100; }
  set _height(h) { this.__h = h / (this._yscale / 100); }
  localBounds() { return { x: 0, y: 0, w: this.__w, h: this.__h }; }

  __font(ctx) { ctx.font = `${this.size}px "${this.font}", monospace`; }
  __displayText() {
    return this.password ? '*'.repeat(this.__text.length) : this.__text;
  }
  __lines() {
    const ctx = measureCtx();
    this.__font(ctx);
    const paras = this.__displayText().split('\n');
    if (!this.wordWrap) return paras;
    const lines = [];
    for (const para of paras) {
      let cur = '';
      for (const w of para.split(' ')) {
        const test = cur ? cur + ' ' + w : w;
        if (ctx.measureText(test).width > this.__w - 4 && cur) { lines.push(cur); cur = w; }
        else cur = test;
      }
      lines.push(cur);
    }
    return lines;
  }
  get textWidth() {
    const ctx = measureCtx();
    this.__font(ctx);
    let w = 0;
    for (const l of this.__lines()) w = Math.max(w, ctx.measureText(l).width);
    return Math.ceil(w);
  }
  get textHeight() { return Math.ceil(this.__lines().length * (this.size + 3)); }
  get length() { return this.__text.length; }

  draw(ctx) {
    if (!this.__text && !this.__input) return;
    // Flash clippe le contenu d'un TextField à ses bornes : sans cela les textes
    // longs débordent de leur cadre
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, this.__w, this.__h);
    ctx.clip();
    this.__drawText(ctx);
    ctx.restore();
  }

  __drawText(ctx) {
    this.__font(ctx);
    ctx.textBaseline = 'top';
    const lh = this.size + 3;
    const col = (this.tint && this.tint.coef >= 0.9) ? this.tint.color : this.textColor;
    let y = 1;
    const lines = this.__segments && !this.wordWrap ? null : this.__lines();
    if (this.__segments) {
      // rendu segmenté (couleurs / barré) avec retour à la ligne
      let x = 2, ly = 1;
      const alignShift = (line) => {
        if (this.align === 2) return (this.__w - ctx.measureText(line).width) / 2;
        if (this.align === 1) return this.__w - ctx.measureText(line).width - 2;
        return 2;
      };
      // découpe en lignes en gardant les styles
      let styledLines = [[]];
      for (const seg of this.__segments) {
        const parts = seg.text.split('\n');
        parts.forEach((p, i) => {
          if (i > 0) styledLines.push([]);
          if (p) styledLines[styledLines.length - 1].push({ ...seg, text: p });
        });
      }
      if (this.wordWrap) {
        const wrapped = [];
        for (const segs of styledLines) {
          let cur = [];
          let w = 2;
          for (const seg of segs) {
            let acc = '';
            for (const word of seg.text.split(/(\s+)/)) {
              const ww = ctx.measureText(word).width;
              if (w + ww > this.__w - 4 && (acc || cur.length)) {
                if (acc) cur.push({ ...seg, text: acc });
                wrapped.push(cur);
                cur = [];
                acc = word.replace(/^\s+/, '');
                w = 2 + ctx.measureText(acc).width;
              } else {
                acc += word;
                w += ww;
              }
            }
            if (acc) cur.push({ ...seg, text: acc });
          }
          wrapped.push(cur);
        }
        styledLines = wrapped;
      }
      for (const segs of styledLines) {
        const full = segs.map(s => s.text).join('');
        x = alignShift(full);
        for (const seg of segs) {
          ctx.fillStyle = cssCol(seg.color != null ? seg.color : col, 1);
          ctx.fillText(seg.text, x, ly);
          const w = ctx.measureText(seg.text).width;
          if (seg.del) {
            ctx.fillRect(x, ly + this.size * 0.5, w, 1);
          }
          x += w;
        }
        ly += lh;
      }
      return;
    }
    for (const line of lines) {
      let x = 2;
      if (this.align === 2) x = (this.__w - ctx.measureText(line).width) / 2;
      else if (this.align === 1) x = this.__w - ctx.measureText(line).width - 2;
      ctx.fillStyle = cssCol(col, 1);
      ctx.fillText(line, x, y);
      y += lh;
    }
    // caret de saisie
    if (this.__input && Selection.focus === this && (Timer.now % 20) < 12) {
      const upto = this.__displayText().slice(0, Selection.caret);
      let x = 2;
      if (this.align === 2) x = (this.__w - ctx.measureText(this.__displayText()).width) / 2;
      ctx.fillStyle = cssCol(col, 1);
      ctx.fillRect(x + ctx.measureText(upto).width + 1, 1, 1.5, this.size);
    }
  }
}

// ===== Selection (focus texte) =====
export const Selection = {
  focus: null,
  caret: 0,
  setFocus(tf) { this.focus = tf; if (tf) { tf.__input = true; this.caret = tf.text.length; } },
  getFocus() { return this.focus; },
  setSelection(a, b) { this.caret = mm(0, a, this.focus ? this.focus.text.length : 0); },
  getCaretIndex() { return this.caret; },
  typeChar(ch) {
    const tf = this.focus;
    if (!tf) return;
    tf.text = tf.text.slice(0, this.caret) + ch + tf.text.slice(this.caret);
    this.caret += ch.length;
    if (tf.onChanged) tf.onChanged(tf);
  },
  backspace() {
    const tf = this.focus;
    if (!tf || this.caret <= 0) return;
    tf.text = tf.text.slice(0, this.caret - 1) + tf.text.slice(this.caret);
    this.caret--;
    if (tf.onChanged) tf.onChanged(tf);
  },
  del() {
    const tf = this.focus;
    if (!tf || this.caret >= tf.text.length) return;
    tf.text = tf.text.slice(0, this.caret) + tf.text.slice(this.caret + 1);
    if (tf.onChanged) tf.onChanged(tf);
  },
  left() { if (this.caret > 0) this.caret--; },
  right() { if (this.focus && this.caret < this.focus.text.length) this.caret++; },
};

// ===== DepthManager (mt.DepthManager) =====
export class DepthManager {
  constructor(parent) {
    this.root = new DObj();
    parent.addChild(this.root);
    this.layers = [];
  }
  layer(d) {
    if (!this.layers[d]) {
      const l = new DObj();
      l.__depth = d;
      this.layers[d] = l;
      const kids = this.root.children;
      let at = kids.length;
      for (let i = 0; i < kids.length; i++)
        if ((kids[i].__depth ?? -1) > d) { at = i; break; }
      l._parent = this.root;
      kids.splice(at, 0, l);
    }
    return this.layers[d];
  }
  attach(link, d) {
    const mc = new Clip(Stage.lib, link);
    this.layer(d).addChild(mc);
    return mc;
  }
  empty(d) {
    const mc = new DObj();
    this.layer(d).addChild(mc);
    return mc;
  }
  over(mc) {
    if (mc && mc._parent) { const p = mc._parent; p.removeChild(mc); p.addChild(mc); }
  }
  under(mc) {
    if (mc && mc._parent) {
      const p = mc._parent;
      p.removeChild(mc);
      mc._parent = p;
      p.children.unshift(mc);
    }
  }
  destroy() {
    this.root.removeMovieClip();
    this.layers = [];
  }
}

// ===== Key (flash.Key) =====
export const Key = {
  BACKSPACE: 8, TAB: 9, ENTER: 13, SHIFT: 16, CONTROL: 17, ALT: 18,
  ESCAPE: 27, SPACE: 32, PGUP: 33, PGDN: 34, END: 35, HOME: 36,
  LEFT: 37, UP: 38, RIGHT: 39, DOWN: 40, DELETEKEY: 46,
  __down: new Set(),
  __lastCode: 0,
  __lastAscii: 0,
  listeners: [],
  addListener(l) { this.listeners.push(l); },
  removeListener(l) { this.listeners = this.listeners.filter(x => x !== l); },
  isDown(c) { return this.__down.has(c); },
  getCode() { return this.__lastCode; },
  getAscii() { return this.__lastAscii; },
};

// ===== Mouse (molette) =====
export const Mouse = {
  listeners: [],
  addListener(l) { this.listeners.push(l); },
  removeListener(l) { this.listeners = this.listeners.filter(x => x !== l); },
};

// ===== Stage : boucle + entrées =====
export const Stage = {
  lib: null,
  root: null,
  canvas: null,
  ctx: null,
  scale: ZOOM,
  _xmouse: 0,
  _ymouse: 0,
  quality: 'medium',
  hoverMc: null,
  pressMc: null,
  paused: false,
  onTick: null,

  init(canvas, lib) {
    this.canvas = canvas;
    this.lib = lib;
    this.ctx = canvas.getContext('2d');
    this.root = new DObj();
    this.root._name = '';           // racine
    this.bindInput();
    let acc = 0, last = performance.now();
    const loop = (t) => {
      requestAnimationFrame(loop);
      acc += t - last; last = t;
      if (acc > 200) acc = 200;
      let ticked = false;
      while (acc >= FRAME_MS) {
        acc -= FRAME_MS;
        if (!this.paused) this.tick();
        ticked = true;
      }
      if (ticked) this.render();
    };
    requestAnimationFrame(loop);
  },

  tick() {
    Timer.update();
    // avance les clips en lecture + onEnterFrame
    const walk = (o) => {
      if (o.onEnterFrame) o.onEnterFrame.call(o);
      for (const c of [...o.children]) walk(c);
    };
    walk(this.root);
    const adv = (o) => {
      if (o instanceof Clip && o.__playing) {
        o.__frame++;
        if (o.__frame > o.def.nframes) o.__frame = 1;
        o.__syncFrame();
      }
      for (const c of o.children) adv(c);
    };
    adv(this.root);
    if (this.onTick) this.onTick();
    this.updateHover();
  },

  render() {
    const ctx = this.ctx;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
    ctx.imageSmoothingEnabled = true;
    ctx.setTransform(this.scale, 0, 0, this.scale, 0, 0);
    this.root.render(ctx);
  },

  // --- interactivité ---
  mcAt(x, y) {
    // parcours en profondeur inverse (dessus d'abord) ; renvoie le 1er interactif
    const hit = (o, px, py) => {
      if (!o._visible || o._name === null || o.__skipRender) return null;
      // transform inverse
      let lx = px - o._x, ly = py - o._y;
      if (o._rotation) {
        const r = -o._rotation * Math.PI / 180;
        const c0 = Math.cos(r), s0 = Math.sin(r);
        const tx = lx * c0 - ly * s0, ty = lx * s0 + ly * c0;
        lx = tx; ly = ty;
      }
      lx /= o._xscale / 100; ly /= o._yscale / 100;
      for (let i = o.children.length - 1; i >= 0; i--) {
        const r = hit(o.children[i], lx, ly);
        if (r) return r;
      }
      if (o.isInteractive()) {
        const b = o.localBounds();
        if (b && lx >= b.x && lx <= b.x + b.w && ly >= b.y && ly <= b.y + b.h) return o;
      }
      return null;
    };
    return hit(this.root, x, y);
  },

  bindInput() {
    const cv = this.canvas;
    const pos = (e) => {
      const r = cv.getBoundingClientRect();
      return {
        x: (e.clientX - r.left) * (cv.width / r.width) / this.scale,
        y: (e.clientY - r.top) * (cv.height / r.height) / this.scale,
      };
    };
    cv.addEventListener('mousemove', (e) => {
      const p = pos(e);
      this._xmouse = p.x; this._ymouse = p.y;
    });
    cv.addEventListener('mousedown', (e) => {
      if (e.button !== 0) return;
      const p = pos(e);
      this._xmouse = p.x; this._ymouse = p.y;
      const mc = this.mcAt(p.x, p.y);
      this.pressMc = mc;
      if (mc && mc.onPress) mc.onPress.call(mc);
      e.preventDefault();
    });
    cv.addEventListener('mouseup', (e) => {
      if (e.button !== 0) return;
      const p = pos(e);
      const mc = this.mcAt(p.x, p.y);
      if (this.pressMc) {
        if (mc === this.pressMc && this.pressMc.onRelease) this.pressMc.onRelease.call(this.pressMc);
        else if (mc !== this.pressMc && this.pressMc.onReleaseOutside) this.pressMc.onReleaseOutside.call(this.pressMc);
      } else if (mc && mc.onRelease) {
        // press hors canvas
        mc.onRelease.call(mc);
      }
      this.pressMc = null;
    });
    cv.addEventListener('wheel', (e) => {
      e.preventDefault();
      const delta = e.deltaY > 0 ? -3 : 3;   // convention Flash : delta>0 = vers le haut
      for (const l of [...Mouse.listeners]) if (l.onMouseWheel) l.onMouseWheel(delta);
    }, { passive: false });
    window.addEventListener('keydown', (e) => {
      const code = e.keyCode;
      Key.__down.add(code);
      Key.__lastCode = code;
      Key.__lastAscii = (e.key && e.key.length === 1) ? e.key.charCodeAt(0) : 0;
      // saisie texte
      const tf = Selection.focus;
      if (tf) {
        if (e.key && e.key.length === 1 && !e.ctrlKey && !e.metaKey) {
          Selection.typeChar(e.key);
          e.preventDefault();
        // e.key d'abord : selon la disposition clavier et les couches logicielles,
        // keyCode peut arriver à 0 ou 229 et l'effacement resterait sans effet
        } else if (e.key === 'Backspace' || code === Key.BACKSPACE) { Selection.backspace(); e.preventDefault(); }
        else if (e.key === 'Delete' || code === Key.DELETEKEY) { Selection.del(); }
        else if ((e.key === 'ArrowLeft' || code === Key.LEFT) && !e.ctrlKey) { Selection.left(); }
        else if ((e.key === 'ArrowRight' || code === Key.RIGHT) && !e.ctrlKey) { Selection.right(); }
        else if (e.key === 'Home') { Selection.setSelection(0, 0); }
        else if (e.key === 'End') { Selection.setSelection(tf.text.length, tf.text.length); }
      }
      for (const l of [...Key.listeners]) if (l.onKeyDown) l.onKeyDown();
      if ([Key.TAB, Key.SPACE, Key.PGUP, Key.PGDN, Key.UP, Key.DOWN].includes(code)) e.preventDefault();
    });
    window.addEventListener('keyup', (e) => Key.__down.delete(e.keyCode));
    // collage : Flash gérait Ctrl+V nativement dans ses champs de saisie ; ici il faut
    // relayer l'événement au champ qui a le focus (mot de passe, ligne de commande)
    window.addEventListener('paste', (e) => {
      const tf = Selection.focus;
      if (!tf) return;
      const cb = e.clipboardData || (typeof window !== 'undefined' && window.clipboardData);
      const txt = cb ? cb.getData('text') : '';
      if (!txt) return;
      Selection.typeChar(txt.replace(/[\r\n\t]+/g, ' '));
      e.preventDefault();
    });
  },

  updateHover() {
    const mc = this.mcAt(this._xmouse, this._ymouse);
    if (mc !== this.hoverMc) {
      if (this.hoverMc && this.hoverMc.onRollOut && this.hoverMc._name !== null) this.hoverMc.onRollOut.call(this.hoverMc);
      this.hoverMc = mc;
      if (mc && mc.onRollOver) mc.onRollOver.call(mc);
    }
    if (this.canvas) this.canvas.style.cursor = (mc && mc.useHandCursor !== false) ? 'pointer' : 'default';
  },
};

// ===== Sons =====
export class Sound {
  // wrapper WebAudio compatible avec l'API flash.Sound utilisée par le jeu
  constructor(man) {
    this.man = man;
    this.buffer = null;
    this.src = null;
    this.gain = null;
    this.vol = 100;
    this.onLoad = null;
  }
  loadSound(url) {
    fetch(url).then(r => {
      if (!r.ok) throw new Error('http ' + r.status);
      return r.arrayBuffer();
    }).then(b => this.man.ctx.decodeAudioData(b))
      .then(buf => { this.buffer = buf; if (this.onLoad) this.onLoad(true); })
      .catch(() => { if (this.onLoad) this.onLoad(false); });
  }
  start(offset = 0, loops = 1) {
    if (!this.buffer || !this.man.ctx) return;
    this.stop();
    const ctx = this.man.ctx;
    this.src = ctx.createBufferSource();
    this.src.buffer = this.buffer;
    this.src.loop = loops > 1;
    this.gain = ctx.createGain();
    this.gain.gain.value = mm(0, this.vol / 100, 1);
    this.src.connect(this.gain).connect(this.man.master);
    try { this.src.start(0, offset); } catch (e) {}
  }
  stop() {
    if (this.src) { try { this.src.stop(); } catch (e) {} this.src = null; }
  }
  setVolume(v) {
    this.vol = v;
    if (this.gain) this.gain.gain.value = mm(0, v / 100, 1);
  }
  getVolume() { return this.vol; }
}
export class SoundMan {
  constructor() {
    this.ctx = null;
    this.master = null;
  }
  ensure() {
    if (!this.ctx && typeof AudioContext !== 'undefined') {
      this.ctx = new AudioContext();
      this.master = this.ctx.createGain();
      this.master.connect(this.ctx.destination);
      const resume = () => { if (this.ctx.state === 'suspended') this.ctx.resume(); };
      window.addEventListener('mousedown', resume);
      window.addEventListener('keydown', resume);
    }
    return this.ctx;
  }
  newSound() { this.ensure(); return new Sound(this); }
}

// ===== chargements =====
export function loadImage(src) {
  return new Promise((res, rej) => {
    const im = new Image();
    im.onload = () => res(im);
    im.onerror = rej;
    im.src = src;
  });
}
export function loadText(url) {
  return fetch(url).then(r => {
    if (!r.ok) throw new Error(url + ' → ' + r.status);
    return r.text();
  });
}
