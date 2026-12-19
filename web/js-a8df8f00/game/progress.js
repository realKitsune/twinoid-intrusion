// Progress.hx — barres de progression des virus
import { Data } from './data.js';
import { random } from './engine.js';
import { Manager } from './manager.js';

export const Progress = {
  list: [],
  kills: [],

  start(d, cb, label, anim) {
    if (label == null) label = 'Chargement...';
    if (anim == null) anim = 'BA_Normal';
    d /= Manager.ME.term.getSpeed();

    if (d < 0.1) { cb(); return; }
    if (d >= 0.5) Manager.ME.term.startLoop('progress_01');

    const mc = Manager.DM.attach('bar', Data.DP_TOP);
    mc._x = Data.WID - mc._width - 10;
    mc._y = Data.HEI - 50;
    mc.field.text = label;
    mc.smc._xscale = 0;
    mc.onRelease = () => Progress.cancel();
    this.list.push({ mc, t: 0.0, target: 0.0, total: d * 32, cb, anim });
  },

  cancel() {
    if (this.list.length === 0) return;
    Manager.ME.term.playSound('single_04');
    Manager.ME.term.stopLoop('progress_01', false);
    Manager.stopLoading();
    this.destroy(this.list[0]);
    this.list.splice(0, 1);
  },

  update() {
    let i = 0;
    while (i < this.list.length) {
      const b = this.list[i];
      b.t += 1;
      const real = Math.round(100 * b.t / b.total);
      switch (b.anim) {
        case 'BA_Normal': b.target = real; break;
        case 'BA_Chaotic': b.target = (random(100) <= 94 && real >= 10 && real <= 85) ? b.target : real; break;
        case 'BA_Slow': b.target = (random(100) <= 92 && real <= 85) ? b.target + (real - b.target) * 0.01 : real; break;
      }
      if (b.mc.smc._xscale < b.target) {
        if (b.anim === 'BA_Normal')
          b.mc.smc._xscale += (b.target - b.mc.smc._xscale) * (0.1 + random(20) / 100);
        else
          b.mc.smc._xscale += (b.target - b.mc.smc._xscale) * (0.3 + random(20) / 100);
      }
      if (b.t >= b.total) {
        Manager.ME.term.stopLoop('progress_01', false);
        b.mc.smc._xscale = 100;
        b.cb();
        this.kills.push(b);
        this.list.splice(i, 1);
        i--;
      }
      i++;
    }
    i = 0;
    while (i < this.kills.length) {
      const b = this.kills[i];
      b.mc._alpha -= 10;
      if (b.mc._alpha <= 0) {
        this.destroy(b);
        this.kills.splice(i, 1);
        i--;
      }
      i++;
    }
  },

  get() { return this.list.length > 0 ? this.list[0].t / this.list[0].total : 1; },
  destroy(b) { b.mc.removeMovieClip(); },
  clear() { for (const b of this.list) this.destroy(b); this.list = []; },
  isRunning() { return this.list.length > 0; },
};
