// Dock.hx — barre de virus (deck)
import { Data } from './data.js';
import { GlowFilter, loadImage } from './engine.js';
import { Lang } from './textdata.js';
import { VirusXml } from './xmldata.js';
import { Manager } from './manager.js';
import { Progress } from './progress.js';
import { Tutorial } from './tutorial.js';
import { MissionGen } from './missiongen.js';
import { DepthManager } from './engine.js';

export class Dock {
  static ICON_WIDTH = 39;

  constructor(t) {
    this.fl_lock = true;
    this.root = Manager.DM.empty(Data.DP_TOP);
    this.dm = new DepthManager(this.root);
    this.term = t;
    this.emcList = [];
    this.decks = [];
    this.currentDeck = 0;
    this.pending = null;
    this.swButton = null;
    this.fButton = null;
    this.baseFilters = [GlowFilter(0x0, 1, 3, 3, 2)];
    this.icons = new Map();  // virusId -> Image
  }

  detach() {
    for (const p of this.getCurrentDeck()) {
      if (!p.mc) continue;
      const a = this.term.startAnim('A_Move', p.mc);
      a.spd *= 0.5;
      a.ty -= 42;
      this.term.startAnim('A_FadeRemove', p.mc).spd *= 0.5;
      p.mc = null;
    }
  }

  isVirusAvailable(vp) {
    for (const ds of this.getCurrentDeck())
      if (ds.virus.id === vp.id) return true;
    return false;
  }

  switchDeck(n) {
    if (n === this.currentDeck) return;
    if (!this.swButton || !this.swButton._visible) return;
    if (n == null) n = this.currentDeck + 1;
    if (n >= this.decks.length) n = 0;
    this.detach();
    this.currentDeck = n;
    this.term.playSound('absorb_02');
    this.term.log(Lang.fmt.Log_ChangedDeck({ _name: this.decks[this.currentDeck].name }));
    this.attach();
    if (this.term.fs != null)
      this.swButton._visible = false;
  }

  registerDeck(name, list) {
    const content = [];
    for (const v of list) content.push({ mc: null, virus: v });
    this.decks.push({ name, content });
  }

  getCurrentDeck() { return this.decks[this.currentDeck].content; }
  getCurrentViruses() { return this.getCurrentDeck().map(ds => ds.virus); }

  attach() {
    const term = this.term;
    if (this.fButton == null) {
      this.fButton = Manager.DM.attach('menuButton', Data.DP_TOP);
      this.fButton._x = Data.WID - this.fButton._width - 4;
      this.fButton._y = 4;
      this.fButton.field.text = Lang.get.ButtonMyFiles;
      term.initStandardButton(this.fButton, () => this.onMyFiles());
      this.fButton._visible = term.storage.length > 0;
    }
    if (this.swButton == null && this.decks.length > 1) {
      this.swButton = Manager.DM.attach('menuButton', Data.DP_TOP);
      this.swButton._x = 4;
      this.swButton._y = 4;
      this.swButton.field.text = Lang.get.ButtonSwitchDeck;
      term.initStandardButton(this.swButton, () => this.onSwitch());
    }
    if (this.swButton == null) {
      // pas de multi-deck : stub invisible pour showSwitcher/hideSwitcher
      this.swButton = Manager.DM.empty(Data.DP_TOP);
      this.swButton._visible = false;
    }
    this.detach();
    let i = 0;
    const list = this.getCurrentDeck();
    for (const ds of list) {
      const mc = this.dm.attach('slot', 0);
      mc._x = Math.round(Data.WID * 0.5 - list.length * Dock.ICON_WIDTH * 0.5 + i * Dock.ICON_WIDTH);
      mc._y = 4;
      mc.gotoAndStop(1);
      mc.filters = this.baseFilters;
      if (term.fl_leet) {
        mc.field.text = '';
        mc.virusId.text = ds.virus.id.toUpperCase();
      } else {
        mc.onRelease = () => this.onClickSlot(ds);
        mc.field.text = '' + (i + 1);
        mc.virusId.text = '';
        mc.virusId._visible = false;
      }
      const a = term.startAnim('A_Move', mc);
      a.fl_killFilters = false;
      a.spd *= 0.5;
      a.y -= 42;
      ds.mc = mc;
      i++;
    }
    this.loadIcons();
    this.updateBubbles();
    for (const ds of list)
      if (ds.virus.uses === 0) ds.mc.smc._alpha = 0;
  }

  loadIcons() {
    for (const deck of this.decks)
      for (const ds of deck.content) {
        if (ds.virus == null) continue;
        const id = ds.virus.id;
        const setup = (img) => {
          if (!ds.mc) return;
          // équivalent de MovieClipLoader.loadClip : le contenu du smc est remplacé
          // par l'image chargée (32×32, à l'origine du slot)
          const smc = ds.mc.smc;
          smc.__noDraw = true;
          smc.draw = function (ctx) { ctx.drawImage(img, 0, 0, 32, 32); };
          smc.__noDraw = false;
          smc.localBounds = () => ({ x: 0, y: 0, w: 32, h: 32 });
        };
        if (this.icons.has(id)) { setup(this.icons.get(id)); continue; }
        loadImage(Manager.PARAMS._iconsUrl + id + '.png?v=' + Manager.PARAMS._iconsVer)
          .then(img => { this.icons.set(id, img); setup(img); })
          .catch(() => {});
      }
  }

  getDesc(v) {
    if (v.desc == null) return '';
    let d = VirusXml.getDesc(v, this.term.countEffect('UE_Combo'));
    let i = '';
    if (v.cc > 0) i += Lang.fmt.ManaCost({ _n: v.cc }) + '\n';
    if (v.uses != null) i += Lang.fmt.ChargeRemaining({ _n: v.uses }) + '\n';
    if (i.length > 0) d = d + '\n----------------\n' + i;
    return d;
  }

  lock() {
    this.clearPending();
    this.detachEffects();
    this.fl_lock = true;
    this.root.setPercentColor(65, 0x505336);
  }
  unlock() {
    this.displayEffects();
    this.fl_lock = false;
    this.root.setPercentColor(0, 0x505336);
  }

  hide() { this.root._visible = false; this.hideSwitcher(); }
  show() {
    if (this.term.fs == null) this.showSwitcher();
    this.root._visible = true;
  }
  showSwitcher() { if (this.swButton) this.swButton._visible = true; }
  hideSwitcher() {
    if (this.swButton) this.swButton._visible = false;
    this.term.detachCMenu();
  }

  setPending(p) {
    if (this.fl_lock) return;
    this.pending = p;
    p.mc.filters = [
      GlowFilter(Data.GREEN, 1, 2, 2, 2, 1, true),
      GlowFilter(Data.GREEN, 1, 32, 32, 1, 1),
    ];
  }

  clearPending() {
    if (this.pending && this.pending.mc) this.pending.mc.filters = this.baseFilters;
    this.pending = null;
  }

  needTarget() { return this.pending != null; }

  giveTarget(f) {
    if (this.fl_lock) return;
    if (Progress.isRunning()) return;
    if (this.pending == null) return;
    const p = this.pending;
    this.term.vman.exec(p.virus, f);
    this.onActivate(p);
    this.term.fs.setTarget(f);
    this.clearPending();
  }

  giveTargetNode(n) {
    if (this.fl_lock) return;
    if (this.pending == null) return;
    this.term.vman.exec(this.pending.virus, null, n);
    this.clearPending();
  }

  displayFile(f) {
    const c = f.getContent();
    if (c != null) {
      if (this.term.fs != null) this.term.fs.clearTarget();
      f.displayContent();
    }
  }

  onMyFiles() {
    if (!this.fButton._visible) return;
    const options = [];
    for (const f of this.term.storage)
      if (f.getContent() != null && f.getContent().length > 0)
        options.push({ label: f.name, cb: () => this.displayFile(f) });
    this.term.showCMenu(Manager.DM, this.fButton._x - 5, this.fButton._y + 12, null, options);
  }

  onSwitch() {
    if (!this.swButton._visible) return;
    const options = [];
    for (let i = 0; i < this.decks.length; i++) {
      const d = this.decks[i];
      let label = d.name;
      if (i === this.currentDeck) label = '* ' + label;
      const idx = i;
      options.push({ label, cb: () => this.switchDeck(idx) });
    }
    this.term.showCMenu(Manager.DM, this.swButton._x + 5, this.swButton._y + 12, null, options);
  }

  onClickSlot(ds) {
    if (this.fl_lock) return;
    if (this.pending === ds) { this.clearPending(); return; }
    if (this.pending != null) this.clearPending();
    if (Progress.isRunning()) return;
    if (ds.virus.target === '_none') {
      this.term.vman.exec(ds.virus);
      this.onActivate(ds);
    } else {
      this.setPending(ds);
      if (this.term.fs && this.term.fs.target != null)
        this.giveTarget(this.term.fs.target);
      else
        this.term.playSound('bleep_03');
    }
    if (ds.virus.id === 'dmgs')
      Tutorial.play(Tutorial.get.first, 'damageExp');
  }

  onShortcut(idx) {
    if (this.fl_lock) return;
    if (idx >= this.getCurrentDeck().length) return;
    this.onClickSlot(this.getCurrentDeck()[idx]);
  }

  onActivate(ds) {
    this.dm.over(ds.mc);
    if (this.pending != null) this.dm.over(this.pending.mc);
    const a = this.term.startAnim('A_Blink', ds.mc);
    a.cb = () => { if (ds.mc) ds.mc.filters = this.baseFilters; };
  }

  onRollOver(ds) {
    if (this.fl_lock) return;
    if (this.pending === ds) return;
    this.dm.over(ds.mc);
    if (this.pending != null) this.dm.over(this.pending.mc);
    ds.mc.filters = [GlowFilter(0xffffff, 1, 3, 3, 2)];
  }

  onRollOut(ds) {
    if (this.pending === ds) return;
    if (ds.mc) ds.mc.filters = this.baseFilters;
  }

  updateBubbles() {
    for (const ds of this.getCurrentDeck())
      this.term.bubble(ds.mc, ds.virus.name, this.getDesc(ds.virus), -1,
        () => this.onRollOver(ds), () => this.onRollOut(ds));
  }

  detachEffects() {
    for (const mc of this.emcList) mc.removeMovieClip();
    this.emcList = [];
  }

  displayEffects() {
    this.detachEffects();
    for (const e of this.term.ueffects)
      for (const ds of this.getCurrentDeck())
        if (e.source != null && ds.virus === e.source && ds.mc) {
          const emc = ds.mc.attachMovie('userEffect', 'effect_' + Data.UNIQ, Data.UNIQ++);
          emc._x = Math.round(ds.mc._width * 0.4);
          emc._y = Math.round(ds.mc._height * 0.8);
          emc.gotoAndStop(1);
          emc.field.text = String(e.cpt);
          this.emcList.push(emc);
        }
  }

  onStorageChange() { this.fButton._visible = true; }

  onDepleted(v) {
    for (const ds of this.getCurrentDeck())
      if (ds.virus === v)
        this.term.startAnim('A_FadeOut', ds.mc.smc).spd *= 0.3;
  }

  update() {
    if (MissionGen.isTutorial(this.term.mdata))
      for (const ds of this.getCurrentDeck()) {
        if (this.fl_lock || !ds.mc) continue;
        if (Tutorial.at(Tutorial.get.first, 'showDock'))
          Tutorial.point(Manager.DM, ds.mc._x + 16, ds.mc._y + 32, 180);
        if (ds.virus.id === 'dmgs') {
          if (Tutorial.at(Tutorial.get.first, 'showDmgVirus') ||
            Tutorial.at(Tutorial.get.first, 'attackGuardian') ||
            Tutorial.at(Tutorial.get.first, 'core'))
            Tutorial.point(Manager.DM, ds.mc._x + 16, ds.mc._y + 32, 180);
        }
        if (ds.virus.id === 'scan1' && Tutorial.at(Tutorial.get.second, 'scanner'))
          Tutorial.point(Manager.DM, ds.mc._x + 16, ds.mc._y + 32, 180);
        if (ds.virus.id === 'copy' && Tutorial.at(Tutorial.get.third, 'copyFile2'))
          Tutorial.point(Manager.DM, ds.mc._x + 16, ds.mc._y + 32, 180);
      }
  }
}
