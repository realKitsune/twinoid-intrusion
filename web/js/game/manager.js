// Manager.hx — état global, pop-ups fatals, loading
import { Data } from './data.js';
import { DepthManager, Stage } from './engine.js';
import { Lang } from './textdata.js';

export const Manager = {
  LANG: 'fr',
  ROOT: null,     // DObj racine du jeu
  ME: null,       // {term}
  DM: null,
  PARAMS: null,
  mcLoading: null,
  timers: [],

  init(root, params) {
    this.ROOT = root;
    this.PARAMS = params;
    this.DM = new DepthManager(root);
    this.ME = { term: null };
  },

  fatal(str) {
    console.error('FATAL : ' + str, new Error().stack);
    try {
      const mc = this.DM.attach('pop', Data.DP_TOPTOP);
      mc.field.text = (Lang.TEXTS.size ? Lang.get.Fatal : 'ERREUR') + '\n\n' + str;
      mc.bg._width = mc.field.textWidth + 13;
      mc.bg._height = mc.field.textHeight + 10;
      mc._x = Data.WID * 0.5 - mc.bg._width * 0.5;
      mc._y = Data.HEI * 0.5 - mc.bg._height * 0.5;
      mc.onRelease = () => { location.href = this.PARAMS._errorUrl || ''; };
      this.ROOT.setPercentColor(25, 0xff0000);
    } catch (e) { /* l'affichage d'erreur ne doit jamais boucler */ }
    Stage.paused = false;
    throw new Error(str);
  },

  loading(str) {
    if (this.mcLoading == null) {
      this.mcLoading = this.DM.attach('loading', Data.DP_TOPTOP);
      this.mcLoading.gotoAndPlay(1);
      this.mcLoading._x = Math.round(Data.WID * 0.5);
      this.mcLoading._y = Math.round(Data.HEI * 0.5);
    }
    if (str !== this.mcLoading.field.text) {
      this.mcLoading.field.text = str || '';
      this.mcLoading.field._visible = str != null;
    }
  },

  stopLoading() {
    if (this.mcLoading == null) return;
    if (this.ME.term) {
      this.ME.term.startAnim('A_FadeRemove', this.mcLoading).spd *= 0.5;
      this.mcLoading.smc._visible = false;
    } else {
      this.mcLoading.removeMovieClip();
    }
    this.mcLoading = null;
  },

  delay(cb, d) {
    this.timers.push(setTimeout(cb, Math.floor(d)));
  },

  stopTimers() {
    for (const t of this.timers) clearTimeout(t);
    this.timers = [];
  },
};
