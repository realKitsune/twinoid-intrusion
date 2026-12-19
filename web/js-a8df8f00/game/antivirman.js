// AntivirMan.hx — gestion des anti-virus
import { Lang } from './textdata.js';
import { Data } from './data.js';
import { AntivirusXml, VirusXml } from './xmldata.js';

// constantes exportées séparément (utilisées par FSNode sans cycle)
export const AV = {
  BOMB_LIMIT: 10,
  DEFENDER_ABSORB: 15,
  SHIELD_ABSORB: 4,
  CSHIELD_ABSORB: 5,
  AV_LIFE: 15,
  CORE_LIFE: 30,
  GUARDIAN_LIFE: 10,
};

export class AntivirMan {
  constructor(t) {
    this.term = t;
    this.fast = new Map();     // avKey -> [FSNode]
    this.endTurn = [];
  }

  scan(fs) {
    this.fast = new Map();
    for (const f of fs.rawTree)
      if (f.av != null) this.register(f);
  }

  fastGet(key) { return this.fast.get(key) || []; }

  applyEffects(fs) {
    if (this.systemContains(AntivirusXml.get.mask)) {
      for (const f of this.fastGet(AntivirusXml.get.mask.key))
        fs.recursiveAddEffect(f.parent, 'E_Masked');
    }
    if (this.systemContains(AntivirusXml.get.shield)) {
      const n = this.fastGet(AntivirusXml.get.shield.key).length;
      for (const f of fs.rawTree)
        if (f.canBeShielded()) f.addEffect('E_Shield', n, n);
    }
    if (this.systemContains(AntivirusXml.get.paladin))
      for (const f of fs.rawTree)
        if (!f.fl_folder && f.av == null) f.addEffect('E_Immune', 1, 1);
  }

  register(f) {
    if (f.hasEffect('E_Disabled')) return;
    if (!this.fast.has(f.av.key)) this.fast.set(f.av.key, []);
    this.fast.get(f.av.key).push(f);
  }

  generate(rseed, fs) {
    let diff = fs.getDiff();
    const pool = fs.rawTree.filter(f => f.av === AntivirusXml.get.avslot);
    const avList = [];
    for (const av of AntivirusXml.ALL.values())
      if (av.minLevel <= this.term.gameLevel) avList.push(av);
    if (avList.length <= 0) return;

    while (diff > 0 && pool.length > 0) {
      let av = null, tries = 0;
      do {
        av = avList[rseed.random(avList.length)];
        tries++;
      } while (av.diff > diff && tries < 200);
      if (tries >= 200) break;
      const n = rseed.random(pool.length);
      if (av === AntivirusXml.get.passwd && pool[n].parent.parent == null) continue;
      const file = pool[n];
      file.av = av;
      file.generateName();
      pool.splice(n, 1);
      diff -= av.diff;
    }
  }

  unregister(file) {
    if (file.av == null) return;
    const old = file.av;
    const fs = this.term.fs;

    if (file.av === AntivirusXml.get.shield && fs != null)
      for (const f of fs.rawTree) f.removeEffect('E_Shield');

    const list = this.fast.get(file.av.key);
    if (list) {
      const i = list.indexOf(file);
      if (i >= 0) list.splice(i, 1);
    }
    file.av = null;

    if (old === AntivirusXml.get.mask && fs != null && fs.curFolder != null) {
      if (!this.parentContains(fs.curFolder, old))
        fs.unmaskFolder();
      fs.recursiveRemoveEffect(fs.curFolder, 'E_Masked');
    }

    if (!this.systemContains(old))
      this.onUnregisterLast(old);
  }

  onUnregisterLast(av) {
    if (this.term.fs == null) return;
    if (av === AntivirusXml.get.paladin)
      for (const f of this.term.fs.rawTree) f.removeEffect('E_Immune');
  }

  queueAttackAll(av, fl_local = false) {
    this.endTurn.push(() => this.attackAll(av, fl_local));
  }

  attackAll(av, fl_local = false) {
    const term = this.term;
    if (term.fs == null) return;      // déconnecté entre-temps : plus rien à riposter
    for (const f of [...this.fastGet(av.key)]) {
      if (!fl_local || (fl_local && f.parent === term.fs.curFolder)) {
        if (f.hasEffect('E_SkipAction')) {
          f.removeEffect('E_SkipAction');
          term.log(Lang.fmt.AntivirusBlocked({ _name: f.name, _av: f.av.key.toUpperCase() }));
          continue;
        }
        if (term.hasEffect('UE_Furtivity')) { this.logDodge(f); continue; }
        if (term.hasEffect('UE_MoveFurtivity'))
          if (av === AntivirusXml.get.oxy || av === AntivirusXml.get.bigoxy || av === AntivirusXml.get.mine) {
            this.logDodge(f); continue;
          }
        if (term.hasEffect('UE_SilentDeath'))
          if (av === AntivirusXml.get.repurgator || av === AntivirusXml.get.sysdef) {
            this.logDodge(f); continue;
          }
        const dmg = f.getAttackModified(av);
        if (dmg > 0) {
          this.endTurn.push(() => this.onAttackSuccessful(f));
          this.logDamage(f.name, f.av, dmg);
          term.damage(dmg);
        }
      }
    }
  }

  logDodge(f) {
    this.term.log(Lang.fmt.AntivirusDodged({ _name: f.name, _av: f.av.key.toUpperCase() }));
  }

  logDamage(fname, av, n) {
    this.term.log(
      '[' + av.key.toUpperCase() + '] ' +
      Lang.format('AV_' + av.key, { _name: fname }) +
      ' : ' + Lang.fmt.AntivirusDamage({ _n: n }) + '.',
      Data.WARNING,
    );
  }

  getAllByFolder(dir, av) {
    const result = [];
    if (av == null) {
      for (const list of this.fast.values())
        for (const f of list)
          if (f.parent === dir) result.push(f);
    } else {
      for (const f of this.fastGet(av.key))
        if (f.parent === dir) result.push(f);
    }
    return result;
  }

  folderContains(dir, av) {
    for (const f of this.fastGet(av.key))
      if (f.parent === dir) return true;
    return false;
  }

  folderContainsAny(dir) {
    for (const list of this.fast.values())
      for (const f of list)
        if (f.parent === dir) return true;
    return false;
  }

  parentContains(dir, av) {
    const plist = [];
    while (dir != null) { plist.push(dir); dir = dir.parent; }
    for (const f of this.fastGet(av.key))
      if (plist.includes(f.parent)) return true;
    return false;
  }

  systemContains(av) {
    return this.fastGet(av.key).length > 0;
  }

  countDanger() {
    let d = 0;
    for (const [avk, list] of this.fast)
      d += AntivirusXml.ALL.get(avk).diff * list.length;
    return d;
  }

  // *** LISTENERS

  onDeleteFile(f, fl_stealth = false) {
    if (f.av != null) {
      this.endTurn.push(() => this.term.gainCombo());
      this.unregister(f);
    }
    if (f.key === 'file.guardian' && f.fs != null)
      for (const f2 of f.fs.getFilesByKey('file.core'))
        f2.removeEffect('E_CShield');
    if (!fl_stealth) {
      this.endTurn.push(() => this.attackAll(AntivirusXml.get.repurgator, false));
      if (f.key === 'file.core' || f.key === 'file.guardian' || f.key === 'file.control')
        if (this.systemContains(AntivirusXml.get.sysdef))
          this.endTurn.push(() => this.attackAll(AntivirusXml.get.sysdef, false));
    }
  }

  onOpenDir() {
    if (this.term.fs == null) return;
    this.attackAll(AntivirusXml.get.mine, true);
    this.attackAll(AntivirusXml.get.oxy);
    this.attackAll(AntivirusXml.get.bigoxy);
  }

  onDisconnect() {
    this.attackAll(AntivirusXml.get.mine, true);
    this.attackAll(AntivirusXml.get.oxy);
    this.attackAll(AntivirusXml.get.bigoxy);
  }

  onVirusRun(v) {
    const term = this.term;
    if (v === VirusXml.get.cd || v === VirusXml.get.connec || v === VirusXml.get.extrac || v === VirusXml.get.target)
      return;
    if (term.fs == null) return;      // le virus a déconnecté (crash, panique…)

    if (this.folderContains(term.fs.curFolder, AntivirusXml.get.fantassin))
      this.queueAttackAll(AntivirusXml.get.fantassin, true);

    const bomb = AntivirusXml.get.bomb;
    for (const f of this.fastGet(bomb.key)) {
      if (term.hasEffect('UE_Furtivity')) {
        term.log(Lang.fmt.AntivirusDodged({ _name: f.name, _av: f.av.key.toUpperCase() }));
        continue;
      }
      f.addEffect('E_Counter');
      const n = f.countEffect('E_Counter');
      if (n <= AV.BOMB_LIMIT) {
        if (n === AV.BOMB_LIMIT) term.log(Lang.get.Log_BombLast);
        else term.log(Lang.fmt.Log_Bomb({ _n: n, _max: AV.BOMB_LIMIT }));
      } else {
        this.endTurn.push(() => this.onExplodeBomb(f));
      }
    }
  }

  onDamageFile(dmg, f) {
    if (this.term.fs == null) return; // le fichier détruit a fait planter le système
    if (this.folderContains(this.term.fs.curFolder, AntivirusXml.get.eject))
      for (const fe of this.getAllByFolder(this.term.fs.curFolder, AntivirusXml.get.eject))
        this.endTurn.push(() => this.onEject(fe));
    this.queueAttackAll(AntivirusXml.get.tique);
  }

  onExplodeBomb(f) {
    if (f.life <= 0) return;
    if (f.hasEffect('E_SkipAction')) {
      f.removeEffect('E_SkipAction');
      this.term.log(Lang.fmt.AntivirusBlocked({ _name: f.name, _av: f.av.key.toUpperCase() }));
      return;
    }
    const bomb = AntivirusXml.get.bomb;
    const dmg = f.getAttackModified(bomb);
    if (dmg > 0) {
      this.logDamage(f.name, f.av, dmg);
      this.term.damage(dmg);
    }
    f.clearEffect('E_Counter');
  }

  onEject(f) {
    if (f.life <= 0 || this.term.fs == null) return;
    if (f.hasEffect('E_SkipAction')) {
      f.removeEffect('E_SkipAction');
      this.term.log(Lang.fmt.AntivirusBlocked({ _name: f.name, _av: f.av.key.toUpperCase() }));
      return;
    }
    this.term.log(Lang.fmt.Ejected({ _name: f.name, _av: f.av.key.toUpperCase() }));
    this.term.disconnectFS();
  }

  onAttackSuccessful(f) {
    if (f.hasEffect('E_Revenge')) {
      f.removeEffect('E_Revenge');
      const p = VirusXml.get.reveng.power;
      this.term.log(Lang.fmt.RevengeEffect({ _av: f.av.key, _v: VirusXml.get.reveng.name, _p: p }));
      f.damage(p, false);
    }
  }

  onEndTurn() {
    while (this.endTurn.length > 0) {
      const tmp = this.endTurn;
      this.endTurn = [];
      for (const fn of tmp) fn();
    }
    this.term.clearEffect('UE_SilentDeath');
  }
}
