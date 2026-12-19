// VirusMan.hx — exécution des virus
import { Data } from './data.js';
import { random } from './engine.js';
import { Lang, TD } from './textdata.js';
import { VirusXml, AntivirusXml, ChipsetsXml } from './xmldata.js';
import { Manager } from './manager.js';
import { Progress } from './progress.js';
import { Tutorial } from './tutorial.js';
import { MissionGen } from './missiongen.js';
import { WinAppMap } from './winapp.js';

export const VM = {
  EXPLOIT_MUL: 1.5,
  BRUTE_CC: 1.3,
  BRUTE_DMG: 1.5,
};

export class VirusMan {
  constructor(t) {
    this.term = t;
    this.virus = null;
    this.endTurn = [];
  }

  exec(v, f, n) {
    if (Progress.isRunning()) return;
    if (v == null) return;
    const term = this.term;
    this.virus = v;
    if (this.virus.target !== '_net' && term.isDisabled()) return;

    const method = this['_' + this.virus.id];
    try {
      if (method == null) throw new Error('Virus not implemented : ' + v.id);
      if (this.virus.target === '_none') { f = null; n = null; }
      if (v.uses === 0) throw Lang.get.NoCharge;
      let cc = v.cc;
      if (v.cat === 'damage' && term.hasChipset(ChipsetsXml.get.brute))
        cc = Math.round(VM.BRUTE_CC * cc);
      if (term.mana < cc) throw Lang.get.NotEnoughMana;
      if (this.virus === VirusXml.get.cd && term.fs != null)
        term.fs.logEvent(Lang.fmt.TraceCD({ _name: f.name }));
      else if (term.fs != null)
        term.fs.logEvent(Lang.fmt.TraceVirus({ _name: this.virus.name, _id: this.virus.id }));
      if (this.virus.target === '_none') {
        method.call(this);
      } else {
        if (f != null) {
          if (f.fl_deleted) throw Lang.get.InvalidTarget;
          if (this.virus.target === '_file' && f.fl_folder) throw Lang.get.InvalidTarget;
          if (this.virus.target === '_folder' && !f.fl_folder) throw Lang.get.InvalidTarget;
          method.call(this, f);
          return;
        }
        if (n != null) {
          if (this.virus.target !== '_net') throw Lang.get.InvalidTarget;
          if (!term.net.canReach(n)) throw '';
          method.call(this, n);
          return;
        }
      }
    } catch (e) {
      if (e instanceof Error) throw e;
      if (e !== '' && e != null) term.popUp(String(e));
    }
  }

  commandLine(str) {
    const term = this.term;
    if (term.fs == null) throw 'illegal call';
    if (str == null) throw null;

    str = Data.trimSpaces(str);
    str = str.split('\t').join(' ');
    while (str.length > 0 && str.indexOf('  ') >= 0)
      str = str.split('  ').join(' ');
    if (str.length === 0) throw null;

    const words = str.split(' ');
    for (const from of term.aliases.keys())
      for (let i = 0; i < words.length; i++)
        if (words[i].toLowerCase() === from) words[i] = term.aliases.get(from);
    str = words.join(' ');

    let v = null;
    let end = str.indexOf(' ');
    if (end < 0) end = 999;
    const virusId = str.substr(0, end).toLowerCase();
    for (const v2 of term.dock.getCurrentViruses())
      if (v2.id === virusId && (v2.uses == null || v2.uses > 0)) { v = v2; break; }
    if (v == null) {
      for (const v2 of term.virList)
        if (v2.id === virusId && VirusXml.isHidden(v2)) { v = v2; break; }
      if (v == null) throw Lang.get.UnknownVirus;
    }

    const fname = str.substr(end + 1);
    let f = null;
    if (fname.length === 0) {
      f = term.fs.target;
    } else if (fname === '..') {
      f = term.fs.curFolder.parent;
      if (f == null || v.target !== '_folder') throw Lang.get.InvalidTarget;
    } else {
      f = term.fs.getFile(fname);
      if (f == null) throw Lang.get.FileNotFound;
    }
    if (f == null) throw Lang.get.InvalidTarget;

    term.fs.focus(f.mcIndex);
    this.exec(v, f);
  }

  getCT(f) {
    let ct = 1.0 / this.term.getSpeed();
    if (f != null) ct *= f.size;
    return ct;
  }

  start(ct, cb) {
    const me = this;
    const term = this.term;
    const virus = this.virus;
    if (ct == null) ct = this.getCT();
    if (term.fl_leet && virus.target !== '_net') ct = 0.1;

    switch (virus.target) {
      case '_net':
        term.playSound('bleep_05');
        term.playSound('modem_03', random(200) / 100);
        break;
      case '_folder':
        term.playSound('bleep_04');
        break;
      default:
        term.playSound('bleep_01');
    }

    Progress.start(ct, () => {
      if (virus.uses != null) {
        virus.uses--;
        if (virus.uses === 0) term.dock.onDepleted(virus);
      }
      cb(term, virus);

      term.checkMission();
      term.avman.onVirusRun(virus);   // ne fait rien si on a été déconnecté
      term.decayLog();
      term.hideCompletion();
      term.dock.updateBubbles();

      if (term.hasEffect('UE_Furtivity'))
        term.avman.endTurn.push(() => {
          term.removeEffect('UE_Furtivity');
          term.log(Lang.fmt.RemainingFurtivity({ _n: term.countEffect('UE_Furtivity') }));
        });

      if (virus.cat === 'damage' && term.hasChipset(ChipsetsXml.get.brute))
        term.loseMana(Math.round(virus.cc * VM.BRUTE_CC));
      else
        term.loseMana(virus.cc);
    }, virus.name, ct >= 3 ? 'BA_Slow' : 'BA_Normal');
    term.detachBubble();
  }

  canBeDamaged(f) {
    if (this.term.hasChipset(ChipsetsXml.get.scout))
      if (f.key === 'file.core' || f.key === 'file.guardian')
        throw Lang.get.NotInScoutMode;
    return !f.fl_deleted && f.life > 0 && !f.fl_folder;
  }

  onEndTurn() {
    while (this.endTurn.length > 0) {
      const tmp = this.endTurn;
      this.endTurn = [];
      for (const fn of tmp) fn();
    }
  }

  onTick(t) {
    if (this.term.fs == null) return;
    if (t % 5 === 0)
      for (const f of this.term.fs.rawTree)
        if (f.hasEffect('E_Dot')) {
          f.damage(f.countEffect('E_Dot'));
          f.removeEffect('E_DotLength');
          if (!f.hasEffect('E_DotLength')) f.clearEffect('E_Dot');
        }
  }

  addEndEvent(cb) { this.endTurn.push(cb); }

  // *** MISSIONS ***
  getMissionVirus() {
    const term = this.term;
    if (term.mdata == null) {
      Manager.fatal('getMissionVirus : NO MISSION');
      return null;
    }
    if (this.__missionVirus !== undefined) return this.__missionVirus;
    let v = VirusXml.createInstance('cust');
    switch (term.mdata._type.t) {
      case 'MSpy':
        v.name = Lang.get.CustSpy; v.desc = Lang.get.CustSpyDesc; v.uses = null; break;
      case 'MCompromiseMail':
        v.target = '_none'; v.name = Lang.get.CustUp; v.desc = Lang.get.CustUpDesc; break;
      case 'MFalsifyCam':
        v.target = '_none'; v.name = Lang.get.CustVideo; v.desc = Lang.get.CustVideoDesc; v.uses = null; break;
      case 'MSpyCam':
        v.name = Lang.get.CustSpy; v.desc = Lang.get.CustSpyDesc; v.uses = null; break;
      case 'MArrest':
        v.target = '_none'; v.name = Lang.get.CustUp; v.desc = Lang.get.CustUpDesc; break;
      case 'MCorruptDisplay':
        v.target = '_none'; v.name = Lang.get.CustUp; v.desc = Lang.get.CustUpDesc; break;
      case 'MDeliverFile':
        v.target = '_none'; v.name = Lang.get.CustUp; v.desc = Lang.get.CustUpDesc; break;
      case 'MOverwriteFiles':
        v.target = '_none'; v.name = Lang.get.CustOverwrite;
        v.desc = Lang.fmt.CustOverwriteDesc({ _ext: term.mdata._type.args[1].toUpperCase() });
        v.uses = null; break;
      case 'MGameHack':
        v.name = Lang.get.CustGame; v.desc = Lang.get.CustGameDesc; v.uses = null; break;
      case 'MInfectNet':
        v.name = term.mdata._type.args[0]; v.desc = Lang.get.CustVirusDesc; v.uses = null; break;
      case 'MGetVirus':
        v.name = Lang.get.CustVExtract;
        v.desc = Lang.fmt.CustVExtractDesc({ _ext: term.mdata._type.args[1].toUpperCase() });
        v.uses = null; break;
      case 'MTV':
        v.name = Lang.get.CustRep; v.desc = Lang.get.CustRepDesc; v.uses = null; break;
      default:
        v = null;
    }
    this.__missionVirus = v;
    return v;
  }

  _cust(f) {
    const term = this.term;
    if (this.getMissionVirus() == null) throw Lang.get.InvalidTarget;
    if (term.avman.systemContains(AntivirusXml.get.couveuse)) throw Lang.get.Couveuse;
    if (f != null && (f.hasEffect('E_Encoded') || f.hasEffect('E_Masked'))) throw Lang.get.Crypted;

    let len = 2.0;
    const a = term.mdata._type.args;
    switch (term.mdata._type.t) {
      case 'MFalsifyCam': {
        const n = term.fs.countFilesByExt(term.fs.curFolder, 'video');
        if (n <= 0) throw Lang.fmt.NeedInFolder({ _ext: 'VIDEO' });
        len = n * 0.75;
        break;
      }
      case 'MOverwriteFiles': {
        const n = term.fs.countFilesByExt(term.fs.curFolder, a[1]);
        if (n <= 0) throw Lang.fmt.NeedInFolder({ _ext: a[1] });
        len = n * 0.50;
        break;
      }
      case 'MCorruptDisplay':
        len = 4;
        break;
      case 'MGameHack':
        if (!f.ext('game')) throw Lang.fmt.NeedExt({ _ext: 'GAME' });
        if (f.hasEffect('E_Mission')) throw Lang.get.AlreadyDone;
        break;
      case 'MInfectNet':
        if (!f.ext('control')) throw Lang.fmt.NeedExt({ _ext: 'CONTROL' });
        break;
      case 'MSpy':
        if (!f.ext('coeur')) throw Lang.fmt.NeedExt({ _ext: 'COEUR' });
        if (f.hasEffect('E_CShield')) throw Lang.get.CoreProtected;
        break;
      case 'MSpyCam':
        if (!f.ext('coeur')) throw Lang.fmt.NeedExt({ _ext: 'COEUR' });
        break;
      case 'MGetVirus':
        if (!f.hasEffect('E_Target')) throw Lang.fmt.NotInfected({ _vname: a[0] });
        break;
      case 'MTV':
        if (f.key !== 'tvprog.data') throw Lang.get.NeedTvProg;
        if (!term.hasFileByOwner('mission')) throw Lang.fmt.NeedTvCopy({ _from: a[0] });
        len *= 0.6;
        break;
      case 'MDeliverFile':
        if (term.fs.owner !== a[3] || term.fs.curFolder.key !== a[0]) throw Lang.get.NotThisFolder;
        break;
    }

    this.start(this.getCT(f) * len, (t, v) => {
      t.playSound('bleep_06');
      const ar = t.mdata._type.args;
      switch (t.mdata._type.t) {
        case 'MCompromiseMail': {
          f = t.fs.uploadFile(null, 'file.mail');
          TD.texts.set('from', TD.texts.get('unknownSender'));
          TD.texts.set('mcontent', TD.texts.get('dangerousMail'));
          f.changeContent(TD.texts.get('forcedMail'));
          break;
        }
        case 'MFalsifyCam':
          for (const fv of t.fs.getFilesByExt(t.fs.curFolder, 'video'))
            fv.addEffect('E_Mission');
          break;
        case 'MArrest': {
          f = t.fs.uploadFile(null, 'crime.data');
          f.setOwner(ar[0]);
          f.name = f.getOwner() + '.data';
          TD.texts.set('owner', f.getOwner());
          f.changeContent(TD.texts.get('crimeLog'));
          break;
        }
        case 'MCorruptDisplay': {
          const n = random(7) + 5;
          for (let i = 0; i < n; i++) {
            const pf = t.fs.uploadFile(null, 'playlist.subversive.data');
            pf.addEffect('E_Mission');
          }
          break;
        }
        case 'MDeliverFile': {
          f = t.fs.uploadFile(null, 'secret.doc');
          f.addEffect('E_Encoded', 6 + random(4));
          break;
        }
        case 'MOverwriteFiles':
          for (const fo of t.fs.getFilesByExt(t.fs.curFolder, ar[1]))
            if (!fo.hasEffect('E_Mission')) {
              fo.addEffect('E_Mission');
              fo.changeContent(TD.texts.get('hackerSpam'));
            }
          break;
        case 'MGetVirus': {
          f.removeEffect('E_Target');
          t.missionCpt++;
          const pct = Math.floor(Math.min(t.missionCpt / ar[2], 1) * 100);
          t.log(Lang.fmt.ExtractedVirus({ _pct: pct, _vname: ar[0] }));
          f = null;
          break;
        }
        case 'MGameHack':
          if (f.key === 'inv.game') f.changeContent(TD.texts.get('bigInventory'));
          if (f.key === 'money.game') f.changeContent(TD.texts.get('lotsGold'));
          if (f.key === 'stats.game') f.changeContent(TD.texts.get('bigStats'));
          break;
        case 'MTV': {
          let name = '';
          for (const sf of t.storage)
            if (sf.getOwner() === 'mission') name = sf.name;
          f.name = name + ' [' + random(9999) + ']';
          f.redraw();
          break;
        }
      }
      if (f != null) {
        f.addEffect('E_Mission');
        t.addIconRain(t.fs.sdm, null, 75, f.mc);
      }
    });
  }

  // *** NETWORK

  _connec(n) {
    const term = this.term;
    if (n.type === 'Entrance') {
      term.logout();
      return;
    }
    if (term.isDisabled()) throw term.getDisableReason();
    if (!n.system.canConnect()) throw Lang.get.InvalidTarget;
    if (term.net.isShielded(n)) throw Lang.get.SystemLocked;

    const mc = Manager.DM.attach('pop', Data.DP_FX);
    Manager.loading(Lang.fmt.ConnectingPopUp({ _ip: n.ip }));
    const anim = term.startAnim('A_Connect', mc, n.ip, 0, true);
    if (n.system.fl_crashed) anim.data = -1;
    term.log(Lang.get.Log_Connecting);

    this.start(this.getCT() * 2, (t, v) => {
      t.net.connect(n);
      t.fs.logEvent(Lang.fmt.TraceConnect({ _name: t.username }));
      Tutorial.play(Tutorial.get.third, 'openSys');
      Tutorial.play(Tutorial.get.third, 'copyFile2');
    });
  }

  // *** FILE

  _exit() {
    const term = this.term;
    if (term.fs.curFolder.parent != null) throw Lang.get.OnlyInRoot;
    if (!Tutorial.reached(Tutorial.get.first, 'end')) { term.popUp(Lang.get.NotNow); throw ''; }
    if (!Tutorial.reached(Tutorial.get.second, 'userProfile')) { term.popUp(Lang.get.NotNow); throw ''; }
    if (term.avman.folderContains(term.fs.curFolder, AntivirusXml.get.glue))
      if (!term.hasEffect('UE_Furtivity') && !term.hasEffect('UE_MoveFurtivity')) {
        term.popUp(Lang.get.CantGetOut);
        throw '';
      }
    this.start(0.1, (t, v) => {
      Tutorial.play(Tutorial.get.second, 'nowExit');
      t.fs.focus(0);
      t.disconnectFS();
    });
  }

  _target(f) {
    this.start(0.1, (t, v) => { t.fs.setTarget(f); });
  }

  _cd(f) {
    const term = this.term;
    if (!f.fl_folder) throw Lang.get.NeedFolder;
    if (f.password != null || term.avman.folderContains(f, AntivirusXml.get.passwd)) {
      term.askPass(f);
      throw '';
    }
    if (!Tutorial.reached(Tutorial.get.second, 'userProfile')) throw Lang.get.NotNow;
    if (Tutorial.reached(Tutorial.get.third, 'killCore') && !Tutorial.reached(Tutorial.get.third, 'bypassed'))
      throw Lang.get.NotNow;
    if (!Tutorial.reached(Tutorial.get.first, 'cd')) throw Lang.get.NotNow;
    if (f === term.fs.curFolder.parent && !Tutorial.reached(Tutorial.get.first, 'end'))
      throw Lang.get.NotNow;
    if (term.avman.folderContains(term.fs.curFolder, AntivirusXml.get.glue))
      if (!term.hasEffect('UE_Furtivity') && !term.hasEffect('UE_MoveFurtivity'))
        throw Lang.get.CantGetOut;
    // le dossier parent n'a pas de FSNode dans la liste courante (c'est l'icône de
    // sortie) : AS2 tolérait le déréférencement null, pas JS
    if (f.mc) term.startAnim('A_StrongBlink', f.mc.icon);

    let t = this.getCT() * 0.6;
    if (f === term.fs.curFolder.parent || MissionGen.isTutorial(term.mdata)) t *= 0.5;

    this.start(t, (t2, v) => {
      t2.fs.openFolder(f);
      if (f.parent == null) Tutorial.play(Tutorial.get.second, 'exit2');
      Tutorial.play(Tutorial.get.first, 'core');
      Tutorial.play(Tutorial.get.second, 'waitDelete');
      Tutorial.play(Tutorial.get.third, 'killCore');
      if (t2.hasEffect('UE_MoveFurtivity')) {
        t2.removeEffect('UE_MoveFurtivity');
        t2.log(Lang.fmt.RemainingMoveFurtivity({ _n: t2.countEffect('UE_MoveFurtivity') }));
      }
    });
  }

  _reboo1(f) {
    if (this.term.avman.systemContains(AntivirusXml.get.sysdef)) throw Lang.get.RebootBlocked;
    this.start(this.getCT(f), (t, v) => {
      for (const list of t.avman.fast.values())
        for (const file of list)
          file.addEffect('E_SkipAction', 3, 3);
      t.fs.reboot();
    });
  }

  _reboo2(f) {
    if (this.term.avman.systemContains(AntivirusXml.get.sysdef)) throw Lang.get.RebootBlocked;
    this.start(this.getCT(f), (t, v) => {
      for (const list of t.avman.fast.values())
        for (const file of list) {
          file.addEffect('E_SkipAction', 3, 3);
          file.addEffect('E_Exploit', 1, 1);
        }
      t.fs.reboot();
    });
  }

  _dmgs(f) {
    if (!this.canBeDamaged(f)) throw Lang.get.InvalidTarget;
    this.start(this.getCT(f) * 0.2, (t, v) => { f.damage(v.power); });
  }
  _dmgm(f) {
    if (!this.canBeDamaged(f)) throw Lang.get.InvalidTarget;
    this.start(this.getCT(f) * 0.35, (t, v) => { f.damage(v.power); });
  }
  _dmgl(f) {
    if (!this.canBeDamaged(f)) throw Lang.get.InvalidTarget;
    this.start(this.getCT(f) * 0.7, (t, v) => { f.damage(v.power); });
  }
  _dmgxl(f) {
    if (!this.canBeDamaged(f)) throw Lang.get.InvalidTarget;
    this.start(this.getCT(f), (t, v) => { f.damage(v.power); });
  }
  _zone() {
    const list = this.term.avman.getAllByFolder(this.term.fs.curFolder);
    if (list.length === 0) throw Lang.get.NoAntivirusInFolder;
    this.start(this.getCT() * 0.6, (t, v) => {
      for (const f2 of list) f2.damage(v.power);
    });
  }
  _dshld(f) {
    if (!this.canBeDamaged(f)) throw Lang.get.InvalidTarget;
    this.start(this.getCT(f) * 0.3, (t, v) => { f.damage(v.power, true, true); });
  }
  _clone(f) {
    if (!this.canBeDamaged(f)) throw Lang.get.InvalidTarget;
    if (f.hasEffect('E_Masked')) throw Lang.get.UnknownType;
    if (f.av == null) throw Lang.get.NeedAV;
    const list = this.term.avman.getAllByFolder(this.term.fs.curFolder, f.av);
    this.start(this.getCT(f) * 0.6, (t, v) => {
      for (const f2 of list) f2.damage(v.power);
    });
  }
  _avdmg1(f) {
    if (!this.canBeDamaged(f)) throw Lang.get.InvalidTarget;
    if (f.hasEffect('E_Masked')) throw Lang.get.UnknownType;
    if (f.av == null) throw Lang.get.NeedAV;
    this.start(this.getCT(f) * 0.3, (t, v) => { f.damage(v.power); });
  }
  _avdmg2(f) {
    if (!this.canBeDamaged(f)) throw Lang.get.InvalidTarget;
    if (f.hasEffect('E_Masked')) throw Lang.get.UnknownType;
    if (f.av == null) throw Lang.get.NeedAV;
    this.start(this.getCT(f) * 0.3, (t, v) => { f.damage(v.power); });
  }
  _fdmg(f) {
    if (!this.canBeDamaged(f)) throw Lang.get.InvalidTarget;
    if (f.hasEffect('E_Masked')) throw Lang.get.UnknownType;
    if (f.av != null) throw Lang.get.NoAV;
    this.start(this.getCT(f) * 0.15, (t, v) => { f.damage(v.power); });
  }
  _dsilen(f) {
    if (!this.canBeDamaged(f)) throw Lang.get.InvalidTarget;
    this.start(this.getCT(f), (t, v) => {
      t.addEffect(null, 'UE_SilentDeath');
      f.damage(v.power);
    });
  }
  _dsile2(f) {
    if (!this.canBeDamaged(f)) throw Lang.get.InvalidTarget;
    this.start(this.getCT(f), (t, v) => {
      t.addEffect(null, 'UE_SilentDeath');
      t.addEffect(null, 'UE_Furtivity');
      f.damage(v.power);
    });
  }
  _dot1(f) { this.__dot(f); }
  _dot2(f) { this.__dot(f); }
  __dot(f) {
    if (!this.canBeDamaged(f)) throw Lang.get.InvalidTarget;
    if (f.hasEffect('E_Masked')) throw Lang.get.UnknownType;
    if (f.av == null) throw Lang.get.NeedAV;
    this.start(this.getCT(f) * 0.1, (t, v) => {
      f.addEffect('E_Dot', v.power);
      f.addEffect('E_DotLength', v.info);
    });
  }
  _stun1(f) { this.__stun(f); }
  _stun2(f) { this.__stun(f); }
  __stun(f) {
    if (f.hasEffect('E_Masked')) throw Lang.get.UnknownType;
    if (f.av == null) throw Lang.get.NeedAV;
    this.start(this.getCT(f), (t, v) => { f.addEffect('E_SkipAction', v.power); });
  }
  _debug() { throw 'error'; }
  _fdebug() { throw 'error'; }

  _copy(f) {
    const term = this.term;
    if (term.avman.systemContains(AntivirusXml.get.couveuse)) throw Lang.get.Couveuse;
    if (f.fl_folder || f.av != null) throw Lang.get.InvalidTarget;
    if (!this.canBeDamaged(f)) throw Lang.get.InvalidTarget;
    if (f.hasEffect('E_Masked') || f.hasEffect('E_Encoded')) throw Lang.get.CantCopyCrypted;
    if (f.key === 'file.pack') throw Lang.get.CantCopyPack;
    if (f.key === 'file.log') throw Lang.get.CantCopyLog;
    if (f.hasEffect('E_Copy')) throw Lang.get.Useless;
    if (term.getStorageCount() >= term.getMaxStorage())
      throw Lang.fmt.DiskFull({ _max: term.getMaxStorage() });

    this.start(this.getCT(f), (t, v) => {
      t.copyFile(f);
      f.addEffect('E_Copy');
      t.log(Lang.fmt.Log_Copied({ _name: f.name, _n: t.getStorageCount(), _max: t.getMaxStorage() }));
      if (f.fl_target) Tutorial.play(Tutorial.get.third, 'copied');
    });
  }

  _unmask(f) {
    if (!f.hasEffect('E_Masked')) throw Lang.get.Useless;
    this.start(this.getCT(f) * 0.3, (t, v) => {
      if (t.hasChipset(ChipsetsXml.get.deciph))
        t.gainMana(Math.floor(v.cc * 0.5), true);
      while (f.hasEffect('E_Masked')) f.removeEffect('E_Masked');
      const a = t.startAnim('A_Decrypt', f.mc, f.name);
      a.cb = () => t.fs.onUnmask(f);
    });
  }

  __scan(mul, lvl, mode, ignoreScrambler = false) {
    this.start(this.getCT() * mul, (t, v) => {
      const a = new WinAppMap(t);
      if (ignoreScrambler) a.fl_ignoreScrambler = true;
      a.setTitle(v.name);
      a.start();
      a.showMap(t.fs, lvl, mode);
      if (lvl === 1 && mode == null) Tutorial.play(Tutorial.get.second, 'scannerDone');
    });
  }
  _scan1() { this.__scan(0.4, 1, null); }
  _scan2() { this.__scan(0.5, 2, null); }
  _scan3() { this.__scan(0.6, 3, null); }
  _scan4() { this.__scan(1, 3, 'MapAV'); }
  _scan42() { this.__scan(1, 3, null, true); }
  _hunt() { this.__scan(0.5, 1, 'MapPack'); }

  _panic1() {
    this.start(this.getCT() * 0.5, (t, v) => {
      if (t.hasEffect('UE_MoveFurtivity')) {
        t.removeEffect('UE_MoveFurtivity');
        t.log(Lang.fmt.RemainingMoveFurtivity({ _n: t.countEffect('UE_MoveFurtivity') }));
      }
      t.disconnectFS();
    });
  }
  _panic2() {
    this.start(this.getCT() * 1.5, (t, v) => {
      t.disconnectFS(true);
    });
  }

  _extrac(f) {
    if (f.hasEffect('E_Gathered')) throw Lang.get.AlreadyDone;
    if (!f.canBeExtracted()) throw Lang.get.CantExtractThat;
    if (this.term.avman.systemContains(AntivirusXml.get.couveuse)) throw Lang.get.Couveuse;
    this.start(this.getCT(f) * 0.4, (t, v) => {
      f.addEffect('E_Gathered', 1, 1);
      f.extractBonus();
    });
  }

  _disabl(f) { this.__disable(f); }
  _disab2(f) { this.__disable(f); }
  __disable(f) {
    if (f.hasEffect('E_Masked')) throw Lang.get.UnknownType;
    if (f.av == null) throw Lang.get.NeedAV;
    if (f.hasEffect('E_Disabled')) throw Lang.get.OnlyOnce;
    this.start(this.getCT(f), (t, v) => { f.disableAV(); });
  }

  _rolbck() {
    if (this.term.fs.curFolder.parent == null) throw Lang.get.NotInRoot;
    this.start(this.getCT() * 0.5, (t, v) => {
      t.fs.openFolder(t.fs.curFolder.parent, true);
      if (t.hasEffect('UE_MoveFurtivity')) {
        t.removeEffect('UE_MoveFurtivity');
        t.log(Lang.fmt.RemainingMoveFurtivity({ _n: t.countEffect('UE_MoveFurtivity') }));
      }
    });
  }

  _heal1() { this.__heal(); }
  _heal2() { this.__heal(); }
  __heal() {
    if (this.term.life >= this.term.lifeTotal) throw Lang.get.Useless;
    this.start(this.getCT() * 1.5, (t, v) => { t.gainLife(v.power); });
  }
  _mana1() { this.__mana(); }
  _mana2() { this.__mana(); }
  _mana3() { this.__mana(); }
  __mana() {
    if (this.term.mana >= this.term.manaTotal) throw Lang.get.Useless;
    this.start(this.getCT() * 1.5, (t, v) => { t.gainMana(v.power); });
  }

  _fmove1() {
    this.start(this.getCT() * 1.5, (t, v) => {
      if (t.hasChipset(ChipsetsXml.get.thief)) t.gainMana(Math.floor(v.cc * 0.3), true);
      t.addEffect(v, 'UE_MoveFurtivity', v.power);
    });
  }
  _fmove2() {
    this.start(this.getCT() * 1.5, (t, v) => {
      if (t.hasChipset(ChipsetsXml.get.thief)) t.gainMana(Math.floor(v.cc * 0.4), true);
      t.addEffect(v, 'UE_MoveFurtivity', v.power);
    });
  }
  _invis() {
    this.start(this.getCT() * 1.5, (t, v) => {
      if (t.hasChipset(ChipsetsXml.get.thief)) t.gainMana(Math.floor(v.cc * 0.6), true);
      t.addEffect(v, 'UE_Furtivity', v.power + 1);
    });
  }

  checkCorrupt(f) {
    if (f.hasEffect('E_Masked')) throw Lang.get.UnknownType;
    if (f.hasEffect('E_Encoded')) throw Lang.get.Crypted;
    if (this.term.hasChipset(ChipsetsXml.get.scout)) throw Lang.get.NotInScoutMode;
    if (f.key !== 'file.control') throw Lang.fmt.NeedExt({ _ext: 'CONTROL' });
    if (f.hasEffect('E_Corrupt')) throw Lang.get.AlreadyDone;
    if (this.term.avman.systemContains(AntivirusXml.get.harmonie)) throw Lang.get.CorruptBlocked;
  }

  __corruptContent(f, t) {
    f.addEffect('E_Corrupt');
    const lines = (f.content || '').split('\n');
    let str = '';
    for (const l of lines) {
      if (l.indexOf('//') >= 0) str += l + '\n';
      else str += '<del>' + l + '</del>\n';
    }
    f.changeContent(str + '\n' + TD.texts.get('cfLineHacker'));
    t.addIconRain(t.fs.sdm, ['fx_corrupt'], 75, f.mc);
  }

  _corrup(f) {
    this.checkCorrupt(f);
    this.start(this.getCT(f) * 0.25, (t, v) => {
      f.getContent();
      this.__corruptContent(f, t);
      t.fs.onCorruptControl();
    });
  }
  _corru2(f) {
    this.checkCorrupt(f);
    this.start(this.getCT(f) * 0.25, (t, v) => {
      f.getContent();
      this.__corruptContent(f, t);
      const list = t.fs.getFilesByExt(null, 'control');
      let n = 0;
      for (const fc of list) if (!fc.hasEffect('E_Corrupt')) n++;
      t.log(Lang.fmt.Log_CorruptRemain({ _n: n }));
      t.fs.onCorruptControl();
    });
  }

  _reveng(f) {
    if (f.hasEffect('E_Masked')) throw Lang.get.UnknownType;
    if (f.av == null) throw Lang.get.NeedAV;
    if (f.hasEffect('E_Revenge')) throw Lang.get.InvalidTarget;
    this.start(this.getCT(f) * 0.5, (t, v) => { f.addEffect('E_Revenge'); });
  }

  _pbomb() {
    if (this.term.hasChipset(ChipsetsXml.get.scout)) throw Lang.get.NotInScoutMode;
    this.start(this.getCT() * 6, (t, v) => {
      const list = t.fs.getFilesByKey('file.core');
      for (const f2 of list) f2.fl_deleted = true;
      t.fs.crash();
    });
  }
  _cbomb() {
    if (this.term.hasChipset(ChipsetsXml.get.scout)) throw Lang.get.NotInScoutMode;
    if (this.term.fs.fl_auth) throw Lang.get.Useless;
    this.start(this.getCT() * 4.5, (t, v) => { t.fs.corrupt(); });
  }

  _weak1(f) { this.__weak(f); }
  _weak2(f) { this.__weak(f); }
  __weak(f) {
    if (f.hasEffect('E_Masked')) throw Lang.get.UnknownType;
    if (f.av == null) throw Lang.get.NeedAV;
    if (f.hasEffect('E_Weaken')) throw Lang.get.OnlyOnce;
    this.start(this.getCT(f) * 0.7, (t, v) => { f.addEffect('E_Weaken', v.power); });
  }

  _exploi(f) {
    if (!this.canBeDamaged(f)) throw Lang.get.InvalidTarget;
    if (f.hasEffect('E_Exploit')) throw Lang.get.OnlyOnce;
    this.start(this.getCT(f), (t, v) => { f.addEffect('E_Exploit'); });
  }

  _unshld(f) {
    if (!f.hasEffect('E_Shield')) throw Lang.get.NeedShield;
    this.start(this.getCT(f), (t, v) => {
      f.removeEffect('E_Shield');
      t.addIconRain(t.fs.sdm, ['fx_corrupt', 'fx_binary'], 75, f.mc);
    });
  }

  _dec1(f) { this.__dec(f, 0.5, false); }
  _dec2(f) { this.__dec(f, 0.6, false); }
  _dec3(f) { this.__dec(f, 0.6, true); }
  __dec(f, refund, fl_v3) {
    if (!f.hasEffect('E_Encoded')) throw Lang.get.Useless;
    const n = f.countEffect('E_Encoded');
    if (n > this.virus.power) throw Lang.fmt.EncodingTooStrong({ _n: n });
    const mul = fl_v3 ? n * 1.3 : n + 1;
    this.start(this.getCT(f) * mul, (t, v) => {
      if (t.hasChipset(ChipsetsXml.get.deciph))
        t.gainMana(Math.floor(v.cc * refund), true);
      f.decode();
    });
  }

  _chrge2() {
    this.start(this.getCT() * 0.7, (t, v) => { t.addEffect(v, 'UE_Charge', 2); });
  }
  _chrge3() {
    this.start(this.getCT() * 0.7, (t, v) => { t.addEffect(v, 'UE_Charge', 3); });
  }
  _shld1() { this.__shld(); }
  _shld2() { this.__shld(); }
  __shld() {
    this.start(this.getCT() * 0.7, (t, v) => { t.addEffect(v, 'UE_Shield', v.power, v.power); });
  }

  _rconv() {
    if (this.term.life <= this.virus.info) throw Lang.get.WouldKillYou;
    this.start(this.getCT() * 0.1, (t, v) => {
      t.damage(v.info, false);
      t.gainMana(v.power);
    });
  }

  _libxpl(f) {
    if (f.hasEffect('E_Masked')) throw Lang.get.UnknownType;
    if (!f.ext('lib')) throw Lang.fmt.NeedExt({ _ext: 'LIB' });
    if (f.hasEffect('E_Splash')) throw Lang.get.OnlyOnce;
    this.start(this.getCT(f) * 0.5, (t, v) => { f.addEffect('E_Splash', v.power); });
  }

  _tag1(f) { this.__tag(f); }
  _tag2(f) { this.__tag(f); }
  _tag3(f) { this.__tag(f); }
  __tag(f) {
    if (f.hasEffect('E_Tag')) throw Lang.get.OnlyOnce;
    this.start(this.getCT(f) * 0.3, (t, v) => { f.addEffect('E_Tag', v.power); });
  }

  _cevi() {
    if (!this.term.hasEffect('UE_Combo')) throw Lang.get.NeedCombo;
    this.start(this.getCT() * 0.5, (t, v) => {
      t.addEffect(v, 'UE_DamageBurst', t.countEffect('UE_Combo'));
      t.loseCombo();
    });
  }
  _cstun(f) {
    if (!this.term.hasEffect('UE_Combo')) throw Lang.get.NeedCombo;
    if (f.hasEffect('E_Masked')) throw Lang.get.UnknownType;
    if (f.av == null) throw Lang.get.NeedAV;
    this.start(this.getCT(f) * 0.5, (t, v) => {
      f.addEffect('E_SkipAction', t.countEffect('UE_Combo'));
      t.loseCombo();
    });
  }
  _cshld() { this.__cshld(); }
  _cshld2() { this.__cshld(); }
  _cshld3() { this.__cshld(); }
  __cshld() {
    if (!this.term.hasEffect('UE_Combo')) throw Lang.get.NeedCombo;
    this.start(this.getCT() * 0.5, (t, v) => {
      t.addEffect(v, 'UE_Shield', v.power * t.countEffect('UE_Combo'), v.power * t.countEffect('UE_Combo'));
      t.loseCombo();
    });
  }
  _cchrge() {
    if (!this.term.hasEffect('UE_Combo')) throw Lang.get.NeedCombo;
    this.start(this.getCT(), (t, v) => {
      t.addEffect(v, 'UE_Charge', t.countEffect('UE_Combo'));
      t.loseCombo();
    });
  }

  _dckswi() {
    this.start(this.getCT(), (t, v) => { t.dock.showSwitcher(); });
  }
  _dcksw2() {
    this.start(this.getCT(), (t, v) => { t.dock.showSwitcher(); });
  }
}
