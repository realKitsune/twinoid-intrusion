// WinApp.hx / WinAppLog / WinAppMap / WinAppOptions — fenêtres applicatives
import { Data } from './data.js';
import { Key, Mouse, Timer, GlowFilter, DepthManager, random } from './engine.js';
import { Lang } from './textdata.js';
import { AntivirusXml, ChipsetsXml } from './xmldata.js';
import { Manager } from './manager.js';
import { Tutorial } from './tutorial.js';

export class WinApp {
  static SCROLL_SPEED = 10;

  constructor(t) {
    this.term = t;
    this.scrollX = 0;
    this.scrollY = 0;
    this.title = 'foo';
    this.ml = {};
    this.kl = {};
    this.win = null;
  }

  setTitle(t) {
    if (t != null) this.title = t;
    if (this.win && this.win.field != null)
      this.win.field.text = this.title.toUpperCase() + '.PRG';
  }

  start() {
    const term = this.term;
    term.playSound('bleep_07');
    this.bg = Manager.DM.attach('mask', Data.DP_APP);
    this.bg._alpha = 70;
    this.bg.onRelease = () => {};
    this.bg.useHandCursor = false;

    this.win = Manager.DM.attach('window', Data.DP_APP);
    this.win._x = Math.round(Data.WID * 0.5 - this.win._width * 0.5);
    this.win._y = Math.round(Data.HEI * 0.5 - this.win._height * 0.5);
    this.setTitle();
    this.win.close.onRelease = () => this.onClose();
    this.win.close.onRollOver = () => this.onOver(this.win.close);
    this.win.close.onRollOut = () => this.onOut(this.win.close);

    this.wid = Math.floor(this.win.mask._width);
    this.hei = Math.floor(this.win.mask._height);

    this.dm = new DepthManager(this.win);

    this.scrollUp = this.dm.attach('windowScroll', Data.DP_APP);
    this.scrollUp._x = this.win._width - this.scrollUp._width;
    this.scrollUp._y = 35;
    this.scrollUp._yscale *= -1;
    this.scrollUp.onPress = () => this.onScrollUp();
    this.scrollUp.onRelease = () => this.onStopScroll();
    this.scrollUp.onReleaseOutside = () => this.onStopScroll();
    this.scrollUp.onRollOver = () => this.onOver(this.scrollUp);
    this.scrollUp.onRollOut = () => this.onOut(this.scrollUp);

    this.scrollDown = this.dm.attach('windowScroll', Data.DP_APP);
    this.scrollDown._x = this.win._width - this.scrollDown._width;
    this.scrollDown._y = this.win._height - this.scrollDown._height;
    this.scrollDown.onPress = () => this.onScrollDown();
    this.scrollDown.onRelease = () => this.onStopScroll();
    this.scrollDown.onReleaseOutside = () => this.onStopScroll();
    this.scrollDown.onRollOver = () => this.onOver(this.scrollDown);
    this.scrollDown.onRollOut = () => this.onOut(this.scrollDown);

    this.scroller = this.dm.empty(Data.DP_ITEM);
    this.scroller._x = this.win.mask._x;
    this.scroller._y = this.win.mask._y;
    this.win.mask._visible = false;
    this.sdm = new DepthManager(this.scroller);

    term.registerApp(this);
    if (term.fs != null) {
      term.fs.lock();
      term.dock.lock();
    }
    term.dock.hide();
    term.hideLog();

    if (!term.fl_lowq)
      term.startAnim('A_FadeIn', this.win).spd *= 2;

    this.ml.onMouseWheel = (d) => this.onMouseWheel(d);
    Mouse.addListener(this.ml);
    this.kl.onKeyDown = () => this.onKeyEvent();
    Key.addListener(this.kl);
  }

  stop() {
    this.win.removeMovieClip();
    this.bg.removeMovieClip();
    this.sdm.destroy();
    this.dm.destroy();
    this.term.unregisterApp(this);
    if (this.term.fs != null) {
      this.term.fs.unlock();
      this.term.dock.unlock();
    }
    this.term.dock.show();
    this.term.showLog();
    Key.removeListener(this.kl);
    Mouse.removeListener(this.ml);
  }

  separator(x) {
    const mc = this.dm.attach('windowLine', Data.DP_TOP);
    mc._x = Math.round(x + this.win.mask._x);
    mc._y = Math.round(this.win.mask._y - 5);
    mc._alpha = 50;
    return mc;
  }

  addField(fdm, x, y, s, fl_anim = true, animDelay = 0.0) {
    if (fdm == null) fdm = this.dm;
    const mc = fdm.attach('logLine', Data.DP_TOP);
    mc.field.text = s;
    mc.field._width = mc.field.textWidth + 10;
    mc._x = x;
    mc._y = y;
    if (fl_anim)
      this.term.startAnim('A_Text', mc, s, animDelay);
    return mc;
  }

  addButton(fdm, x, y, label, cb, fl_resize = true) {
    if (fdm == null) fdm = this.dm;
    const mc = fdm.attach('menuButton', Data.DP_TOP);
    mc._x = x;
    mc._y = y;
    mc.field.text = label;
    mc.field._width = mc.field.textWidth + 10;
    if (fl_resize) mc.smc._width = mc.field.textWidth + 10;
    mc.onRelease = () => {
      this.term.playSound('single_01');
      cb();
    };
    mc.onRollOver = () => this.onOver(mc);
    mc.onRollOut = () => this.onOut(mc);
    mc.onReleaseOutside = mc.onRollOut;
    return mc;
  }

  onScrollDown() { this.scrollY = Math.floor(WinApp.SCROLL_SPEED * Timer.tmod); }
  onScrollUp() { this.scrollY = Math.floor(-WinApp.SCROLL_SPEED * Timer.tmod); }
  onStopScroll() { this.scrollX = 0; this.scrollY = 0; }

  onKeyEvent() { this.onKey(Key.getCode()); }
  onKey(c) {
    if (c === Key.ESCAPE) this.onClose();
  }

  onMouseWheel(delta) {
    this.scroll(0, Math.floor(-delta * WinApp.SCROLL_SPEED * Timer.tmod));
  }

  onOver(mc) { mc.filters = [GlowFilter(Data.GREEN, 0.8, 4, 4)]; }
  onOut(mc) { mc.filters = []; }

  scroll(dx, dy) {
    const mask = this.win.mask;
    if (this.scroller._width < mask._width) dx = 0;
    if (this.scroller._height < mask._height) dy = 0;
    if (dx !== 0) {
      this.scroller._x -= dx;
      this.scroller._x = Math.min(mask._x, this.scroller._x);
      this.scroller._x = Math.max(-this.scroller._width + this.wid, this.scroller._x);
    }
    if (dy !== 0) {
      this.scroller._y -= dy;
      this.scroller._y = Math.min(mask._y, this.scroller._y);
      this.scroller._y = Math.max(-this.scroller._height + this.hei, this.scroller._y);
    }
    this.scroller._x = Math.round(this.scroller._x);
    this.scroller._y = Math.round(this.scroller._y);
  }

  onClose() {
    this.term.playSound('bleep_07');
    this.stop();
  }

  update() {
    if (this.scrollX !== 0 || this.scrollY !== 0)
      this.scroll(this.scrollX, this.scrollY);
  }
}

// ===== WinAppLog =====
export class WinAppLog extends WinApp {
  constructor(t) {
    super(t);
    this.setTitle('hacker_log');
  }

  start() {
    super.start();
    this.term.hideLog();
    if (this.term.fs != null) this.term.fs.lock();
    this.scrollUp._visible = false;
    this.scrollDown._visible = false;
    this.addButton(this.sdm, this.wid - 100, 5, Lang.get.OptSettings, () => this.onOptions(), false);
    this.abandon = this.addButton(this.sdm, this.wid - 100, 30, Lang.get.OptAbandon, () => this.onAbandonFirst(), false);
    Tutorial.play(Tutorial.get.second, 'showLog3');
  }

  stop() {
    super.stop();
    if (this.term.fs != null) this.term.fs.unlock();
    this.term.showLog();
    Tutorial.play(Tutorial.get.second, 'showLog4');
  }

  onOptions() {
    this.stop();
    const a = new WinAppOptions(this.term);
    a.start();
  }

  onAbandon() {
    this.stop();
    this.term.abandon();
  }

  onAbandonFirst() {
    this.term.startAnim('A_Blink', this.abandon);
    this.term.startAnim('A_Text', this.abandon, Lang.get.OptConfirm);
    this.abandon.field.text = Lang.get.OptConfirm;
    this.abandon.onRelease = () => this.onAbandon();
  }

  showLog(h) {
    const history = [...h].reverse();
    let y = 0;
    for (const l of history) {
      const mc = this.sdm.attach('logLine', Data.DP_TOP);
      mc.field.text = l.str;
      mc.field.textColor = l.col;
      mc.field._y = y;
      mc._y = y;
      y += Math.round(mc.field.textHeight);
    }
  }

  update() {
    super.update();
    if (Tutorial.at(Tutorial.get.second, 'showLog3'))
      Tutorial.point(this.dm, this.win.close._x + 10, this.win.close._y + 30, 180);
  }
}

// ===== WinAppMap =====
export class WinAppMap extends WinApp {
  static X_STACK = 320;
  static Y_STACK = 40;
  static LINE_HEIGHT = 15;
  static X_OFFSET = 22;

  constructor(t) {
    super(t);
    this.avList = [];
    this.mode = null;
    this.fl_ignoreScrambler = false;
  }

  stop() {
    this.detachStack();
    super.stop();
  }

  showMap(pfs, lvl, mm) {
    this.fs = pfs;
    this.scanLevel = lvl;
    this.mode = mm || null;
    this.separator(WinAppMap.X_STACK);
    this.scrollUp._x = WinAppMap.X_STACK - 10;
    this.scrollDown._x = WinAppMap.X_STACK - 10;
    this.attachNode(this.fs.getRoot(), 0, 0);
    this.updateStack();
  }

  isScrambled() {
    if (this.fl_ignoreScrambler || this.term.hasChipset(ChipsetsXml.get.sscan))
      return false;
    return this.term.avman.systemContains(AntivirusXml.get.brouilleur);
  }

  junkName(f) {
    const len = Math.floor(Math.min(4, this.fs.name.length));
    let str = '';
    for (let i = 0; i < len; i++)
      str += String.fromCharCode(33 + random(50));
    return str;
  }

  attachNode(parent, level = 0, y = 0) {
    const LH = WinAppMap.LINE_HEIGHT;
    if (this.term.fs.curFolder === parent) {
      const me = this.sdm.attach('mapBleep', Data.DP_FX);
      me.gotoAndPlay(1);
      me._x = level * WinAppMap.X_OFFSET + 3;
      me._y = y + 5;
      this.term.bubble(me, Lang.get.MapYouAreHere);
    }

    const fl_scrambled = this.isScrambled();
    const fl_superScan = this.term.hasChipset(ChipsetsXml.get.sscan);

    if (parent.password != null && !fl_superScan) {
      const mc = this.sdm.attach('mapFolder', Data.DP_ITEM);
      mc._x = 20 + level * WinAppMap.X_OFFSET;
      mc._y = 15 + y;
      mc.smc._visible = false;
      mc.field._x = 0;
      mc.field.text = '???';
      this.addBranch(mc._x - 10, mc._y, 1);
      return y + LH;
    }

    let list = [...this.fs.getFolderFiles(parent)];
    list.sort((a, b) => (a.fl_folder ? 1 : -1));
    list = list.filter((f) => {
      if (f.fl_deleted) return false;
      if (!f.fl_folder) {
        if (this.mode == null) return false;
        if (this.mode === 'MapAV' && f.av == null) return false;
        if (this.mode === 'MapPack' && f.key !== 'file.pack') return false;
      }
      return true;
    });

    let i = 0;
    let oldY = 9999;
    for (const f of list) {
      const mc = this.sdm.attach('mapFolder', Data.DP_ITEM);
      mc._x = 20 + level * WinAppMap.X_OFFSET;
      mc._y = 15 + y;
      mc.smc.gotoAndStop(1);
      mc.field.text = fl_scrambled ? this.junkName(f) : f.name;

      if (i < list.length) {
        oldY += LH * 2;
        while (oldY <= y) {
          this.addBranch(mc._x - 10, oldY, 2);
          oldY += LH;
        }
      }
      oldY = y;

      if (f.fl_folder) {
        if (this.scanLevel >= 3 && this.term.avman.folderContainsAny(f)) {
          this.tip(mc, Lang.get.MapAV);
          mc.field.textColor = 0xffff00;
          mc.field.filters = [GlowFilter(0xffbb00, 0.5, 5, 5)];
          mc.smc.gotoAndStop(2);
        }
        if (f.password != null) {
          mc.smc.gotoAndStop(6);
          this.tip(mc, Lang.get.MapLocked);
        }
        y = this.attachNode(f, level + 1, y + LH);
      } else {
        switch (this.mode) {
          case 'MapAV':
            mc.smc.gotoAndStop(3);
            this.tip(mc, f.av.key.toUpperCase(), f.av.desc);
            break;
          case 'MapPack':
            mc.smc.gotoAndStop(4);
            this.tip(mc, Lang.get.Tooltip_Extract);
            break;
        }
        y += LH;
      }

      if (parent != null)
        this.addBranch(mc._x - 10, mc._y, 1);
      i++;
    }
    return y;
  }

  addBranch(x, y, frame) {
    const branch = this.sdm.attach('mapBranch', Data.DP_BG_ITEM);
    branch._x = x;
    branch._y = y;
    branch.gotoAndStop(frame);
    return branch;
  }

  tip(mc, title, txt) {
    this.term.bubble(mc, title, txt, 0, () => this.onOver(mc), () => this.onOut(mc));
  }

  detachStack() {
    for (const mc of this.avList) mc.removeMovieClip();
    this.avList = [];
  }

  updateStack() {
    this.detachStack();
    if (this.scanLevel <= 1) return;
    if (this.term.fs == null) return;
    if (this.mode === 'MapPack') return;

    this.addField(null, WinAppMap.X_STACK + 20, WinAppMap.Y_STACK, Lang.get.MapAVList);

    for (const [k, list] of this.term.avman.fast) {
      if (list.length === 0) continue;
      const av = AntivirusXml.ALL.get(k);
      let text = list.length === 1 ? k : k + ' x ' + list.length;
      text = '[?] ' + text;
      const mc = this.addField(null, WinAppMap.X_STACK + 20,
        Math.round(WinAppMap.Y_STACK + 25 + 16 * this.avList.length), text, true, -random(15) / 10);
      const onOver = () => { mc.field.textColor = 0xffffff; };
      const onOut = () => { mc.field.textColor = Data.GREEN; };
      this.term.bubble(mc, k.toUpperCase(), av.desc, 0, onOver, onOut);
      this.avList.push(mc);
    }
  }

  onClose() {
    super.onClose();
    Tutorial.play(Tutorial.get.second, 'mapAfter');
  }

  update() {
    super.update();
    if (Tutorial.at(Tutorial.get.second, 'mapDone'))
      Tutorial.point(this.dm, this.win.close._x + 10, this.win.close._y + 30, 180);
  }
}

// ===== WinAppOptions =====
export class WinAppOptions extends WinApp {
  constructor(t) {
    super(t);
    this.shortcutButtons = [];
    this.capture = null;
    this.setTitle('local_settings');
  }

  start() {
    super.start();
    this.ls = this.term.ls;
    this.scrollUp._visible = false;
    this.scrollDown._visible = false;

    this.addField(this.sdm, 10, 10, Lang.get.OptSensitivity);
    this.addButton(this.sdm, 10, 30, '<', () => this.sensitivy(-1));
    this.sensField = this.addField(this.sdm, 40, 30, '??', false);
    this.addButton(this.sdm, 70, 30, '>', () => this.sensitivy(1));

    this.capField = this.addField(this.sdm, 10, 200, Lang.get.OptCapture, false);
    this.capField.field.multiline = true;
    this.capField.field.wordWrap = true;
    this.capField.field._width = this.wid - 20;
    this.capField.field._height = 70;

    this.addField(this.sdm, 10, 70, Lang.get.OptShortcuts);
    let i = 0, x = 0, y = 0;
    for (const s of this.ls.shortcuts) {
      this.addField(this.sdm, 30 + x * 75, 90 + y * 55, 'Virus ' + (i + 1), false);
      const idx = i;
      const mc = this.addButton(this.sdm, 30 + x * 75, 110 + y * 55, 'NUMPAD 5', () => this.onShortcut(idx));
      mc.smc._width = mc.field._width + 5;
      this.shortcutButtons.push(mc);
      x++;
      if (x >= 5) { x = 0; y++; }
      i++;
    }
    this.addButton(this.sdm, 10, this.hei - 30, Lang.get.OptReset, () => this.onReset());
    this.updateView();
  }

  stop() {
    this.term.saveSettings(this.ls);
    super.stop();
  }

  sensitivy(delta) {
    if (delta < 0 && this.ls.wheelSpeed <= 1) return;
    if (delta > 0 && this.ls.wheelSpeed >= 20) return;
    this.ls.wheelSpeed += delta;
    this.term.startAnim('A_Blink', this.sensField);
    this.updateView();
  }

  onReset() {
    this.term.saveSettings(null, false);
    this.ls = this.term.loadSettings();
    this.capture = null;
    this.updateView();
  }

  onShortcut(i) {
    this.capture = i;
    this.updateView();
  }

  onKey(c) {
    if (this.capture != null) {
      if (c !== Key.ESCAPE)
        this.ls.shortcuts[this.capture] = c;
      this.term.startAnim('A_Blink', this.shortcutButtons[this.capture].smc);
      this.capture = null;
      this.updateView();
    } else {
      super.onKey(c);
    }
  }

  updateView() {
    this.sensField.field.text = Data.leadingZeros(this.ls.wheelSpeed);
    this.capField._visible = this.capture != null;
    const keyNames = getKeyNames();
    for (let i = 0; i < this.shortcutButtons.length; i++)
      this.shortcutButtons[i].field.text = keyNames[this.ls.shortcuts[i]] || '?';
  }
}

function getKeyNames() {
  const k = [];
  for (let i = 0; i < 256; i++) k[i] = '?';
  for (let i = 65; i <= 90; i++) k[i] = String.fromCharCode(i);
  for (let i = 48; i <= 57; i++) k[i] = String.fromCharCode(i);
  for (let i = 96; i <= 105; i++) k[i] = 'PavNum ' + (i - 96);
  k[106] = 'PavNum *'; k[107] = 'PavNum +'; k[108] = 'PavNum Entrée';
  k[109] = 'PavNum -'; k[110] = 'PavNum Suppr'; k[111] = 'PavNum /';
  for (let i = 112; i <= 123; i++) k[i] = 'F ' + (i - 111);
  k[1] = 'Souris gauche'; k[2] = 'Souris droite'; k[4] = 'Souris milieu';
  k[8] = 'Retour'; k[9] = 'TAB'; k[12] = 'Supprimer'; k[13] = 'Entrée';
  k[16] = 'Majuscule'; k[17] = 'Controle'; k[18] = 'Alt'; k[20] = 'Verr.Maj.';
  k[27] = 'Echappe'; k[32] = 'Espace'; k[33] = 'Page préc.'; k[34] = 'Page suiv.';
  k[35] = 'Fin'; k[36] = 'Début'; k[37] = 'Gauche'; k[38] = 'Haut';
  k[39] = 'Droite'; k[40] = 'Bas'; k[45] = 'Insérer'; k[46] = 'Supprimer';
  k[47] = 'Aide'; k[144] = 'VerrNum'; k[186] = '$ £'; k[187] = '= +';
  k[189] = '- _'; k[191] = ': /'; k[192] = 'ù %'; k[219] = '° )';
  k[220] = '* µ'; k[221] = '^ ¨'; k[222] = '²';
  return k;
}
