// FSNode.hx — fichiers/dossiers des systèmes
import { Data, DateTools } from './data.js';
import { random } from './engine.js';
import { TD, Lang } from './textdata.js';
import { AntivirusXml, ChipsetsXml, VirusXml } from './xmldata.js';
import { Manager } from './manager.js';
import { Tutorial } from './tutorial.js';
import { Live } from './live.js';
import { AV } from './antivirman.js';
import { VM } from './virusman.js';
import { MissionGen } from './missiongen.js';

export class FSNode {
  static ICON_BY_LINE = 5;
  static term = null;

  constructor(pterm, pfs, p, k) {
    this.fs = pfs;
    FSNode.term = pterm;
    this.parent = p;
    this.key = k;
    this.sortIndex = Data.UNIQ++;
    this.depth = p == null ? 0 : p.depth + 1;
    this.owner = null;
    this.name = null;
    this.content = null;
    this.econtent = null;
    this.embedData = null;
    this.av = null;
    this.id = 0;
    this.seed = 0;
    this.mc = null;
    this.mcIndex = 0;
    this.size = 1;
    this.allowMatrix = null;
    this.password = null;
    this.fl_folder = false;
    this.fl_target = false;
    this.fl_deleted = false;
    this.effects = [];
    this.emcList = [];
    this.generateName();

    if (this.key.indexOf('.antivir') >= 0)
      this.av = AntivirusXml.get.avslot;

    if (this.av == null) {
      if (this.key === 'file.guardian') this.setLife(AV.GUARDIAN_LIFE);
      else if (this.key === 'file.core') {
        if (MissionGen.isTutorial(FSNode.term.mdata)) this.setLife(AV.AV_LIFE);
        else this.setLife(AV.CORE_LIFE);
      }
      else if (this.key === 'file.control') this.setLife(AV.AV_LIFE);
      else this.setLife(1);
    } else {
      if (this.av.key === 'bomb') this.setLife(1);
      else this.setLife(AV.AV_LIFE);
    }
    this.freezeTimer = 0;
  }

  createCopy() {
    FSNode.term.playSound('bleep_06');
    const f = new FSNode(FSNode.term, this.fs, this.parent, this.key);
    this.copyData(f);
    return f;
  }

  copyData(f) {
    f.id = this.id;
    f.name = this.name;
    f.owner = this.getOwner();
    f.content = this.getContent();
    f.fl_target = this.fl_target;
    f.embedData = this.embedData;
  }

  updateInfos() {
    this.size = 1;
    if (this.fl_folder) this.size = 2;
    if (this.ext('video')) this.size = 5;
    if (this.ext('mp3')) this.size = 2;
    if (this.ext('doc')) this.size = 1;
    if (this.ext('pack')) this.size = 3;
    if (this.key === 'file.guardian') this.size = 1;
    if (this.key === 'file.core') this.size = 2;
    if (this.key === 'file.control') this.size = 1;
  }

  generateName() {
    if (this.av != null)
      this.name = this.av.key + TD.fsNames.get('ver') + '.' + TD.fsNames.get('antivirExt');
    else
      this.name = TD.fsNames.get(this.key);
  }

  setLife(n) { this.life = n; this.lifeTotal = n; }

  getName() {
    if (this.hasEffect('E_Masked')) {
      let str = '';
      if (FSNode.term.hasChipset(ChipsetsXml.get.unmask)) {
        for (let i = 0; i < this.name.length; i++)
          str += ((this.id + i) % 3 === 0) ? this.name.charAt(i) : '*';
      } else {
        str = '*'.repeat(this.name.length);
      }
      return str;
    }
    return this.name;
  }

  getOwner() {
    if (this.owner == null) this.owner = TD.texts.get('sysadmin');
    return this.owner;
  }
  setOwner(str) { if (str != null) this.owner = str; }

  getContent() {
    const old = TD.texts.rseed;
    TD.texts.rseed = Data.newRandSeed(this.seed);
    if (this.econtent == null) this.econtent = TD.texts.get('encoded');
    if (this.content == null) {
      TD.texts.set('owner', this.getOwner());
      if (this.ext('doc')) this.content = TD.texts.get('document');
      if (this.ext('mail')) this.content = TD.texts.get('mail');
      if (this.key === 'crime.data') this.content = TD.texts.get('crimeLog');
      if (this.av === AntivirusXml.get.passwd) {
        TD.texts.set('content', this.fs.mpass);
        this.content = TD.texts.get('fileSettings');
      }
      if (this.key === 'inv.game') this.content = TD.texts.get('inventory');
      if (this.key === 'money.game') this.content = TD.texts.get('gold');
      if (this.key === 'stats.game') this.content = TD.texts.get('stats');
      if (this.key === 'file.control') this.content = TD.texts.get('controlFile');
      // le source ne testait que la clé « file.* » : les mêmes fichiers rangés dans une
      // archive (clé « archive.video »…) ou les pistes audio restaient sans contenu, donc
      // invisibles dans « Mes fichiers » comme sur le disque dur une fois copiés.
      if (this.ext('video')) this.content = TD.texts.get('videoFile');
      if (this.ext('image')) this.content = TD.texts.get('imageFile');
      if (this.key === 'file.rar' || this.ext('mp3') || this.ext('archive'))
        this.content = TD.texts.get('rarFile');
    }
    TD.texts.rseed = old;
    if (this.ext('pack')) return null;
    if (this.hasEffect('E_Encoded')) return this.econtent;
    return this.content;
  }

  forceMail(from, str, fl_hasSubject = true) {
    this.key = 'file.mail';
    do {
      this.name = TD.fsNames.get(this.key);
    } while (!this.fs.checkUnicity(this));
    this.setOwner(from);
    TD.texts.set('from', from);
    TD.texts.set('mcontent', str);
    this.content = TD.texts.get(fl_hasSubject ? 'forcedMail' : 'forcedMailNoSubject');
  }

  getPathString() {
    const stack = [];
    let p = this.fl_folder ? this : this.parent;
    while (p != null) {
      if (p.parent != null) stack.unshift(p);
      p = p.parent;
    }
    let path = '/';
    for (const f of stack) path += f.name + '/';
    return path;
  }

  print() {
    return this.getPathString() + '/' + this.name + '(' + this.id + ')' + (this.fl_target ? ' TARGET' : '');
  }

  ext(str) {
    if (str == null) return false;
    if (str.indexOf('.') < 0) str = '.' + str;
    return this.name.toLowerCase().indexOf(str) >= 0;
  }

  hasKeyExt(str) {
    if (str == null) return false;
    if (str.indexOf('.') < 0) str = '.' + str;
    return this.key.toLowerCase().indexOf(str) >= 0;
  }

  detach() {
    for (const emc of this.emcList) emc.removeMovieClip();
    if (this.mc) this.mc.removeMovieClip();
  }

  static attach(dm, fl_anim, fnode, index = 0) {
    const term = FSNode.term;
    const mc = dm.attach('file', Data.DP_ITEM);
    mc.gotoAndStop(mc._totalframes);

    const x = index % FSNode.ICON_BY_LINE;
    const y = Math.floor(index / FSNode.ICON_BY_LINE);
    const hexWid = 170, hexHei = 85;
    mc._x = 5 + x * hexWid * 0.5 + y * hexWid * 0.5;
    mc._y = 200 + -x * hexHei * 0.5 + y * hexHei * 0.5;

    const name = fnode != null ? fnode.getName() : '';
    mc.field.text = name;
    mc.bar.field._visible = false;
    mc.bar._visible = false;

    if (fnode != null) {
      fnode.mcIndex = index;
      fnode.mc = mc;
      fnode.redraw();
    } else {
      mc.field._visible = false;
    }

    if (fl_anim) {
      const delay = -0.5 - 0.15 * index - random(150) / 100;
      const a = term.startAnim('A_FadeIn', mc, name, delay);
      a.spd *= 1.7;
      term.startAnim('A_Text', mc, name, delay);
      term.startAnim('A_PlayFrames', mc, name, delay);
      if (fnode)
        for (const emc of fnode.emcList) term.startAnim('A_FadeIn', emc, null, delay);
    } else {
      const a = term.startAnim('A_FadeIn', mc, null, -index * 0.06);
      a.spd *= 1.2;
    }
    return mc;
  }

  updateIcon() {
    const term = FSNode.term;
    const mc = this.mc;
    if (this.fl_folder) {
      mc.icon.gotoAndStop('folder');
      const str = TD.fsNames.exists(this.key + '_short') ? TD.fsNames.get(this.key + '_short') : '';
      mc.icon.field.text = this.hasEffect('E_Masked') ? '' : str;
      if (this.password != null || term.avman.folderContains(this, AntivirusXml.get.passwd)) {
        mc.icon.lockIcon._visible = true;
        mc.icon.field._visible = false;
      } else {
        mc.icon.lockIcon._visible = false;
        mc.icon.field._visible = true;
      }
    } else if (this.hasEffect('E_Masked')) {
      mc.icon.gotoAndStop('unknown');
    } else if (this.ext('antivir')) {
      mc.icon.gotoAndStop('antivir');
      mc.icon.field.text = this.av == null ? ':-)' : this.av.key.substr(0, 3).toUpperCase();
    } else {
      mc.icon.gotoAndStop('misc');
      const e = this.name.split('.')[1];
      if (this.key === 'file.core') mc.icon.gotoAndStop('core');
      else if (e != null) mc.icon.gotoAndStop(e);
    }
    mc.icon.stop();
    mc.icon2.gotoAndStop(mc.icon._currentframe);
  }

  damage(base, fl_canBeBoosted = true, fl_ignoreShield = false, fl_canSpread = true) {
    const term = FSNode.term;
    let dmg = base;
    if (term.hasChipset(ChipsetsXml.get.brute))
      dmg = Math.round(VM.BRUTE_DMG * dmg);
    let extra = '';

    if (this.key !== 'file.core' && Tutorial.at(Tutorial.get.first, 'core')) {
      term.popUp(Lang.get.NotNow);
      return 0;
    }

    if (term.hasChipset(ChipsetsXml.get.scout))
      if (this.key === 'file.guardian' || this.key === 'file.core') {
        dmg = 0;
        extra = Lang.get.Immune;
      }

    if (fl_canBeBoosted) {
      if (term.hasEffect('UE_DamageBurst')) {
        dmg += term.getEffectSource('UE_DamageBurst').power;
        term.vman.addEndEvent(() => term.removeEffect('UE_DamageBurst'));
      }
      if (term.hasEffect('UE_Charge')) {
        dmg *= term.countEffect('UE_Charge');
        term.vman.addEndEvent(() => term.clearEffect('UE_Charge'));
      }
    }

    if (this.hasEffect('E_Exploit'))
      dmg *= VM.EXPLOIT_MUL * this.countEffect('E_Exploit');

    if (!fl_ignoreShield) {
      if (this.hasEffect('E_Shield')) {
        const a = AV.SHIELD_ABSORB * this.countEffect('E_Shield');
        dmg = Math.max(0, dmg - a);
        extra = Lang.fmt.Shielded({ _n: a });
      }
      if (this.hasEffect('E_CShield')) {
        const a = AV.CSHIELD_ABSORB * this.countEffect('E_CShield');
        dmg = Math.max(0, dmg - a);
        extra = Lang.fmt.Shielded({ _n: a });
      }
    }

    if (this.hasEffect('E_Immune')) {
      dmg = 0;
      extra = Lang.get.Immune;
    }

    if (term.hasEffect('UE_Charge'))
      extra += ' [x' + term.countEffect('UE_Charge') + ']';

    const final = Math.floor(dmg);
    this.life = Math.max(0, this.life - final);

    if (fl_canSpread && final > 0 && this.hasEffect('E_Tag')) {
      const sdamage = Math.floor(base * this.countEffect('E_Tag') / 100);
      for (const neig of this.fs.getFilesByEffect('E_Tag'))
        if (neig !== this)
          term.vman.addEndEvent(() => neig.damage(sdamage, true, false, false));
    }

    if (this.mc && this.mc._name != null) {
      const pmc = term.popNumber(this.fs.sdm, null, -final, extra, this.mc._x + 36, this.mc._y + 15);
      pmc.field.textColor = 0xdb95c2;
      if (final > 0) term.addIconRain(this.fs.sdm, null, 75, this.mc);
      if (final < base) {
        term.playSound('shield');
        const sh = this.fs.sdm.attach('shield', Data.DP_ITEM);
        sh._x = this.mc._x;
        sh._y = this.mc._y - 10;
        term.startAnim('A_FadeRemove', sh);
      }
      this.redraw();
    }

    Tutorial.play(Tutorial.get.first, 'shield');

    if (this.life <= 0) {
      term.playSound('explode_04');
      if (this.mc && this.mc._name != null)
        term.log(Lang.fmt.Log_Death({ _name: this.name }));
      else
        term.log(Lang.fmt.Log_DistantDeath({ _name: this.name, _n: final }));

      if (this.hasEffect('E_Splash') && !this.fl_deleted) {
        const sdamage = Math.floor(dmg * this.countEffect('E_Splash') / 100);
        for (const neig of this.fs.getFolderFiles(this.parent))
          if (neig.key === 'file.core' || neig.key === 'file.guardian' || neig.av != null)
            if (neig !== this && !neig.fl_folder && !neig.fl_deleted)
              term.vman.addEndEvent(() => neig.damage(sdamage, true, false, true));
      }

      this.fs.delete(this);
      Tutorial.play(Tutorial.get.first, 'coreExposed');
    } else if (this.mc && this.mc._name != null) {
      if (final > 0) {
        term.playSound('hit_01');
        term.startAnim('A_Shake', this.mc);
        term.startAnim('A_Blink', this.mc);
      }
    } else if (final > 0) {
      term.log(Lang.fmt.Log_DistantDamage({ _name: this.name, _n: final }));
    }

    // le delete a pu faire planter le système (donc déconnecter) : dans ce cas il
    // n'y a plus de riposte à déclencher
    if (final > 0 && term.fs != null)
      term.avman.onDamageFile(final, this);

    return final;
  }

  decode() {
    const term = FSNode.term;
    while (this.hasEffect('E_Encoded')) this.removeEffect('E_Encoded');
    term.addIconRain(this.fs.sdm, ['fx_lock'], 75, this.mc);
    term.startAnim('A_Blink', this.mc);
    this.onTarget();
    term.playSound('bleep_06');
  }

  changeContent(str) {
    this.content = str;
    if (this.mc && this.mc._name != null)
      this.fs.onChangedContent(this);
  }

  disableAV() {
    const term = FSNode.term;
    this.addEffect('E_Disabled', 1, 1);
    term.avman.unregister(this);
    if (this.mc && this.mc._name != null) {
      term.startAnim('A_FadeIn', this.mc);
      term.addIconRain(this.fs.sdm, null, 75, this.mc);
      this.redraw();
    }
  }

  getAttackModified(av) {
    const term = FSNode.term;
    let dmg = av.power;
    if (term.hasChipset(ChipsetsXml.get.nox))
      if (av === AntivirusXml.get.oxy || av === AntivirusXml.get.bigoxy)
        dmg = Math.ceil(dmg * 0.5);
    if (this.hasEffect('E_Weaken'))
      dmg = Math.round(dmg / this.countEffect('E_Weaken'));
    const inferno = AntivirusXml.get.inferno;
    if (term.avman.systemContains(inferno))
      dmg = Math.floor(dmg * inferno.power / 100);
    return dmg;
  }

  extractBonus() {
    const term = FSNode.term;
    if (this.fl_deleted) return;
    const v = parseInt(this.content);
    if (v == null || isNaN(v)) return;

    let fxLink = 'fx_binary';
    if (this.hasEffect('E_PackMana')) {
      term.playSound('bonus_01');
      term.gainMana(v);
      fxLink = 'fx_mana';
      term.popNumber(this.fs.sdm, null, v, null, this.mc._x + 36, this.mc._y + 15);
      term.winGoal('eextra');
    }
    if (this.hasEffect('E_PackMoney')) {
      term.playSound('bonus_02');
      const vf = term.gainMoney(v);
      fxLink = 'fx_money';
      term.popString(this.fs.sdm, null, vf.name, Data.GREEN, this.mc._x + 36, this.mc._y + 15);
      term.winGoal('mextra');
    }
    const a = term.startAnim('A_FadeOut', this.mc);
    a.spd *= 0.6;
    a.cb = () => { this.mc._visible = false; };
    this.fs.delete(this, a, true);
    term.addIconRain(this.fs.sdm, [fxLink], 40, this.mc);
    for (let i = 0; i < 10; i++)
      term.addFx(this.fs.sdm, Data.DP_BG, 'AFX_PlayFrames', 'fx_glight', this.mc._x + 35, this.mc._y + 50);
  }

  canBeShielded() {
    return !this.fl_folder && (this.av != null || this.key === 'file.core' || this.key === 'file.guardian');
  }
  canBeExtracted() {
    return !this.fl_deleted && !this.fl_folder && this.ext('pack');
  }

  displayContent() {
    const term = FSNode.term;
    if (this.hasEffect('E_Masked')) return;
    const c = this.getContent();
    if (c != null) {
      term.printSide(this.name, c, this);
      this.fs.logEvent(Lang.fmt.TraceAccess({ _name: this.name }));
      if (this.ext('video')) Live.loadVideo(this);
      if (this.ext('image')) Live.loadImage(this);
    }
  }

  onTarget() {
    const term = FSNode.term;
    if (this.hasEffect('E_Masked')) return;
    this.displayContent();
    if (this.key === 'file.pack')
      term.showCMenu(this.fs.sdm, this.mc._x + 35, this.mc._y + 58, () => this.fs.clearTarget(), [
        { label: Lang.get.MenuExtract, cb: () => term.vman.exec(VirusXml.get.extrac, this, null) },
      ]);
    if (this.key === 'file.guardian')
      Tutorial.play(Tutorial.get.first, 'attackGuardian');
  }

  onLoseTarget() {
    FSNode.term.detachSide();
  }

  redraw() {
    const term = FSNode.term;
    const mc = this.mc;
    if (!mc || mc._name == null) return;
    this.updateIcon();
    this.displayEffects();

    const fl_crypted = this.hasEffect('E_Masked');
    mc.field.textColor = (fl_crypted || this.av == null) ? 0x999999 : 0xffffff;

    mc.bar._visible = (this.lifeTotal > 1 && (fl_crypted && this.life < this.lifeTotal || !fl_crypted));
    mc.bar.smc._xscale = 100 * this.life / this.lifeTotal;
    mc.field.text = this.getName();
    mc._visible = !this.fl_deleted;

    // Divergence assumée avec le source : celui-ci ne titre que les anti-virus, les
    // autres info-bulles n'affichant que leur explication. Le nom du fichier survolé
    // sert désormais de titre partout, et tout fichier en reçoit une.
    const tipName = this.getName();
    if (fl_crypted) {
      term.bubble(mc.hit, tipName, Lang.fmt.MaskedFile({ _v: AntivirusXml.get.mask.key.toUpperCase() }), -2);
    } else if (this.av != null) {
      term.bubble(mc.hit, tipName, this.av.key.toUpperCase() + '\n' + this.av.desc, -2);
    } else {
      const tip = this.canBeExtracted() ? Lang.get.Tooltip_Extract
        : this.key === 'file.guardian' ? Lang.get.Tooltip_Guardian
          : this.key === 'file.core' ? Lang.get.Tooltip_Core
            : this.key === 'file.control' ? Lang.get.Tooltip_Control
              : this.key === 'file.log' ? Lang.get.Tooltip_LogFile
                : null;
      term.bubble(mc.hit, tipName, tip || '', -1);
    }

    if (this.life <= 0 && this.lifeTotal > 0) {
      mc.field.textColor = Data.CORRUPT;
      mc.field.filters = [];
    }
  }

  hasEffect(et) {
    for (const e of this.effects) if (e.type === et) return true;
    return false;
  }
  countEffect(et) {
    for (const e of this.effects) if (e.type === et) return e.cpt;
    return 0;
  }
  addEffect(et, cpt = 1, max = 100) {
    if (cpt > max) cpt = max;
    for (const e of this.effects)
      if (e.type === et) {
        e.cpt += cpt;
        if (e.cpt > max) e.cpt = max;
        this.displayEffects();
        return;
      }
    this.effects.push({ type: et, cpt });
    this.displayEffects();
  }
  removeEffect(et) {
    if (this.effects.length === 0) return;
    for (const e of [...this.effects])
      if (e.type === et) {
        e.cpt--;
        if (e.cpt <= 0) this.effects.splice(this.effects.indexOf(e), 1);
      }
    this.displayEffects();
  }
  clearEffect(et) {
    while (this.hasEffect(et)) this.removeEffect(et);
  }

  getEffectDesc(et) {
    const term = FSNode.term;
    switch (et) {
      case 'E_SkipAction': return Lang.get.E_SkipAction;
      case 'E_Masked': return 'E_Masked';
      case 'E_Shield': return Lang.fmt.E_Shield({ _n: AV.SHIELD_ABSORB * this.countEffect('E_Shield') });
      case 'E_Gathered': return Lang.get.E_Gathered;
      case 'E_Disabled': return Lang.get.E_Disabled;
      case 'E_Immune': return Lang.get.E_Immune;
      case 'E_CShield': return Lang.fmt.E_CShield({ _n: AV.CSHIELD_ABSORB * this.countEffect('E_CShield') });
      case 'E_Counter': return Lang.fmt.E_Counter({ _n: this.countEffect('E_Counter'), _total: AV.BOMB_LIMIT });
      case 'E_PackMoney': return Lang.get.E_PackMoney;
      case 'E_PackMana': return Lang.get.E_PackMana;
      case 'E_PackLife': return Lang.get.E_PackLife;
      case 'E_Revenge': return Lang.get.E_Revenge;
      case 'E_Weaken': return Lang.fmt.E_Weaken({ _f: this.countEffect('E_Weaken') });
      case 'E_Encoded': return Lang.fmt.E_Encoded({ _n: this.countEffect('E_Encoded') });
      case 'E_Exploit': return Lang.fmt.E_Exploit({ _f: VM.EXPLOIT_MUL });
      case 'E_Copy': return Lang.get.E_Copy;
      case 'E_Corrupt': return Lang.get.E_Corrupt;
      case 'E_Dot': return Lang.fmt.E_Dot({ _n: this.countEffect('E_Dot') });
      case 'E_DotLength': return 'E_DotLength';
      case 'E_Splash': return Lang.fmt.E_Splash({ _n: this.countEffect('E_Splash') });
      case 'E_Tag': return Lang.fmt.E_Tag({ _n: this.countEffect('E_Tag') });
      case 'E_Mission': {
        const v = term.vman.getMissionVirus();
        if (v && v.name === Lang.get.CustUp) return Lang.get.UploadedFile;
        return v ? v.name : '';
      }
      case 'E_Target': return MissionGen.getMissionEffectName(term.mdata);
    }
    return et;
  }

  static EFFECT_FRAMES = {
    E_SkipAction: 1, E_Masked: null, E_Shield: 3, E_Gathered: null, E_Disabled: 19,
    E_Immune: 4, E_CShield: 8, E_Counter: 6, E_PackMoney: 11, E_PackMana: 12,
    E_PackLife: 13, E_Revenge: 16, E_Weaken: 18, E_Encoded: 10, E_Exploit: 7,
    E_Copy: 2, E_Mission: 15, E_Target: 17, E_Corrupt: 5, E_Dot: 14,
    E_Splash: 14, E_Tag: 9, E_DotLength: null,
  };

  displayEffects() {
    const term = FSNode.term;
    for (const emc of this.emcList) emc.removeMovieClip();
    this.emcList = [];
    if (!this.mc || this.mc._name == null || this.hasEffect('E_Masked')) return;
    for (const e of this.effects) {
      const frame = FSNode.EFFECT_FRAMES[e.type];
      if (frame == null) continue;
      const emc = this.mc.attachMovie('effect', 'effect_' + Data.UNIQ, Data.UNIQ++);
      emc.gotoAndStop(frame);
      emc._x = 18 * this.emcList.length;
      emc._y = 50;
      emc.field.text = '' + e.cpt;
      emc.field._visible = e.cpt > 1;
      const over = () => { emc.filters = [{ type: 'glow', color: 0xffffff, alpha: 1, blur: 3, strength: 2 }]; };
      const out = () => { emc.filters = []; };
      term.bubble(emc, this.getEffectDesc(e.type), null, 0, over, out);
      this.emcList.push(emc);
    }
  }
}
