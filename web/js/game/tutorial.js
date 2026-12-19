// Tutorial.hx — tutoriels guidés (Circé)
import { Data } from './data.js';
import { Tutorials, Lang } from './textdata.js';
import { Manager } from './manager.js';

export const Tutorial = {
  term: null,
  current: null,
  currentStep: null,
  cmc: null,
  indicators: [],
  pop: null,

  get get() { return Tutorials.get; },

  init(ut) {
    this.term = ut;
    this.indicators = [];
  },

  start(t) {
    this.end();
    this.current = t;
    this.play(this.current, this.current.steps[0].id);
  },

  end() {
    if (this.cmc) this.cmc.removeMovieClip();
    this.current = null;
    this.currentStep = null;
    for (const mc of this.indicators) mc.removeMovieClip();
    this.indicators = [];
    this.print();
  },

  play(t, s) {
    if (s == null) this.end();
    if (this.current == null) return false;
    if (t == null || t.id !== this.current.id) return false;

    const sid = this.getStepId(s);
    if (this.current.steps[sid - 1] != null && this.current.steps[sid - 1] !== this.currentStep)
      return false;

    this.currentStep = this.current.steps[sid];
    for (const mc of this.indicators) mc.removeMovieClip();
    this.indicators = [];

    if (this.cmc && this.cmc._name != null)
      this.term.startAnim('A_FadeRemove', this.cmc);

    if (this.currentStep.fl_auto) {
      this.term.attachMask(() => this.onAutoNext(), Data.DP_TOPTOP);
      this.print(this.currentStep.txt, this.currentStep.y);
    } else {
      this.print(this.currentStep.txt, this.currentStep.y, true);
    }
    return true;
  },

  getStepId(s) {
    let sid = 0;
    for (const step of this.current.steps) {
      if (step.id === s) break;
      sid++;
    }
    if (sid >= this.current.steps.length)
      Manager.fatal('tutorial : unknown step ' + s);
    return sid;
  },

  onAutoNext() {
    this.term.detachMask();
    const next = this.getStepId(this.currentStep.id) + 1;
    if (next >= this.current.steps.length) this.end();
    else this.play(this.current, this.current.steps[next].id);
  },

  point(dm, x, y, rotat = 0) {
    for (const mc of this.indicators)
      if (Math.abs(mc._x - x) <= 16 && Math.abs(mc._y - y) <= 16) return;
    const mc = dm.attach('arrow', Data.DP_TOPTOP);
    mc._x = x; mc._y = y;
    mc._rotation = rotat;
    mc.gotoAndPlay(1);

    if (this.pop && this.pop._name != null) {
      let yAvg = mc._y, n = 1;
      for (const ind of this.indicators)
        if (ind._name !== mc._name) { yAvg += ind._y; n++; }
      yAvg = Math.round(yAvg / n);
      const global = Data.localToGlobal(mc._parent, 0, yAvg);
      if (Math.abs((this.pop._y + this.pop._height * 0.5) - global.y) <= 150)
        this.pop._y = Tutorials.DEFAULT_TOP;
      if (Math.abs((this.pop._y + this.pop._height * 0.5) - global.y) <= 150)
        this.pop._y = Tutorials.DEFAULT_BOTTOM;
    }
    this.indicators.push(mc);
  },

  focus(dm, x, y) {
    for (const mc of this.indicators)
      if (Math.abs(mc._x - x) <= 16 && Math.abs(mc._y - y) <= 16) return;
    const mc = dm.attach('mapBleep', Data.DP_TOPTOP);
    mc._x = x; mc._y = y;
    this.indicators.push(mc);
  },

  at(t, step) {
    if (this.current == null || this.current !== t) return false;
    return step === this.currentStep.id;
  },

  reached(t, step) {
    if (this.current == null || this.current !== t) return true;
    for (const s of this.current.steps) {
      if (s.id === step) return true;
      if (s === this.currentStep) return false;
    }
    return false;
  },

  print(str, y, fl_blockClick = false) {
    if (str == null || str === '') {
      if (this.pop) this.pop.removeMovieClip();
      this.pop = null;
    } else {
      str = str.split('::name::').join(this.term.username);
      const list = str.split('*');
      str = '';
      for (let i = 0; i < list.length; i++) {
        if (i % 2 !== 0) str += "<font color='#FFFF00'>" + list[i] + '</font>';
        else str += list[i];
      }
      if (this.pop) this.term.startAnim('A_FadeRemove', this.pop);
      this.pop = Manager.DM.attach('tutoPop', Data.DP_TOPTOP);
      this.pop.gotoAndStop(1);
      this.pop._y = y;
      this.pop.title.text = Lang.get.TutorialTitle;
      this.pop.field.htmlText = str;
      this.pop.field._height = this.pop.field.textHeight + 10;
      this.pop.bg._height = Math.max(81, this.pop.field._y + this.pop.field.textHeight + 10);
      if (fl_blockClick) this.pop.bg.onRelease = () => {};
      this.term.startAnim('A_FadeIn', this.pop).spd *= 2;
      this.term.startAnim('A_HtmlText', this.pop, str);
    }
  },
};
