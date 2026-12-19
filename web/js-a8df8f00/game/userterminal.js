// UserTerminal.hx — cœur du jeu
import { Data, DateTools, getTimer } from './data.js';
import { Timer, Key, Stage, Selection, GlowFilter, BlurFilter, SoundMan, random, mm } from './engine.js';
import { TD, Lang, Tutorials } from './textdata.js';
import { VirusXml, AntivirusXml, ChipsetsXml, ValuablesXml } from './xmldata.js';
import { Manager } from './manager.js';
import { Progress } from './progress.js';
import { Tutorial } from './tutorial.js';
import { MissionGen } from './missiongen.js';
import { GNetwork } from './gnetwork.js';
import { VirusMan } from './virusman.js';
import { AntivirMan } from './antivirman.js';
import { Dock } from './dock.js';
import { FSNode } from './fsnode.js';
import { WinAppLog } from './winapp.js';
import { Live } from './live.js';
import { JsMain } from './jsmain.js';

const MAX_LOG_LENGTH = 18;
const MAX_STORAGE = 10;
const COOKIE_VERSION = 3;
const ALARM_DURATION = 60;

export class UserTerminal {
  constructor() {
    this.stage = Stage;
    this.soundMan = new SoundMan();
    this.ls = this.loadSettings();

    Tutorial.init(this);
    Live.term = this;
    this.fl_generated = false;
    this.fl_success = false;
    this.fl_busted = false;
    this.fl_end = false;
    this.storage = [];
    this.storedFiles = 0;      // fichiers déjà sur le disque dur avant cette partie
    this.animList = [];
    this.fxList = [];
    this.cineList = [];
    this.sysGameList = [];
    this.logLines = [];
    this.logHistory = [];
    this.nextStack = [];
    this.maxCombo = 0;
    this.lifeTotal = 0;
    this.kills = 0;
    this.life = 0;
    this.manaTotal = 0;
    this.missionCpt = 0;
    this.mana = 0;
    this.moneyFiles = [];
    this.ueffects = [];
    this.timerLimit = DateTools.minutes(1);
    this.tick = -1;
    this.fpsAvg = 32;
    this.apps = [];
    this.cmdHistory = [];
    this.historyPos = 0;
    this.forcedCaret = null;
    this.compCycle = null;        // propositions en cours de parcours (TAB répété)
    this.caretIdx = 0;
    this.aliases = new Map();
    this.goals = new Map();
    this.unlockedPass = new Map();
    this.loadingSteps = 1;
    this.soundAnims = [];
    this.localSounds = [];
    this.rythmes = [];
    this.drones = [];
    this.electro = [];
    this.fs = null;
    this.popMC = null;
    this.pwin = null;
    this.passFile = null;
    this.mask = null;
    this.bmc = null;
    this.cmdLine = null;
    this.cmenu = null;
    this.compList = [];
    this.comboMc = null;
    this.gtimer = 0;
    this.startElapsed = 0;      // secondes déjà consommées sur cette tentative
    this.lastTimer = { seconds: -1, minutes: -1 };
    this.alarmTimer = null;
    this.alarmOrigin = null;
    this.ffield = null;
    this.chipset = null;
    this.bootCooldown = 0;

    this.seed = Manager.PARAMS._seed;
    this.gameLevel = Manager.PARAMS._gl;
    this.mdata = Manager.PARAMS._m;
    this.username = Manager.PARAMS._profile._uname;
    this.fl_lowq = Manager.PARAMS._profile._low;
    this.fl_leet = Manager.PARAMS._profile._leet;
    this.storedFiles = Number(Manager.PARAMS._profile._files) || 0;
    this.channelPrefs = [
      Manager.PARAMS._profile._sfx,
      Manager.PARAMS._profile._ambiant,
      Manager.PARAMS._profile._beat,
    ];
    if (Manager.PARAMS._chip != null) {
      this.chipset = ChipsetsXml.ALL.get(Manager.PARAMS._chip);
      if (this.chipset == null) Manager.fatal('unknown chipset');
    }

    this.sfxBank = new Map();
    // loops
    this.declareSfx('drone_01s', 1, 30, this.drones);
    this.declareSfx('drone_02', 1, 30, this.drones);
    this.declareSfx('drone_03', 1, 30, this.drones);
    this.declareSfx('electro_01', 1, 10, this.electro);
    this.declareSfx('electro_02', 1, 25, this.electro);
    this.declareSfx('electro_03', 1, 25, this.electro);
    this.declareSfx('electro_04', 1, 25, this.electro);
    this.declareSfx('electro_05', 1, 25, this.electro);
    this.declareSfx('electro_06', 1, 25, this.electro);
    this.declareSfx('rythme_01', 2, 25, this.rythmes);
    this.declareSfx('rythme_02', 2, 25, this.rythmes);
    this.declareSfx('rythme_03', 2, 30, this.rythmes);
    // sfx
    this.declareSfx('absorb_02', 0, 15);
    this.declareSfx('bleep_01', 0, 9);
    this.declareSfx('bleep_02', 0, 15);
    this.declareSfx('bleep_03', 0, 15);
    this.declareSfx('bleep_04', 0, 15);
    this.declareSfx('bleep_05', 0, 15);
    this.declareSfx('bleep_06', 0, 15);
    this.declareSfx('bleep_07', 0, 15);
    this.declareSfx('corrupt_01', 0, 30);
    this.declareSfx('corrupt_02', 0, 50);
    this.declareSfx('explode_01', 0, 25);
    this.declareSfx('explode_02', 0, 25);
    this.declareSfx('explode_03', 0, 15);
    this.declareSfx('explode_04', 0, 15);
    this.declareSfx('explode_05', 0, 15);
    this.declareSfx('single_01', 0, 15);
    this.declareSfx('single_02', 0, 15);
    this.declareSfx('single_03', 0, 5);
    this.declareSfx('single_04', 0, 7);
    this.declareSfx('hit_01', 0, 15);
    this.declareSfx('hit_02', 0, 15);
    this.declareSfx('hit_03', 0, 15);
    this.declareSfx('hit_04', 0, 15);
    this.declareSfx('bonus_01', 0, 15);
    this.declareSfx('bonus_02', 0, 15);
    this.declareSfx('shield', 0, 12);
    this.declareSfx('modem_03', 0, 20);
    this.declareSfx('progress_01', 0, 10);
    this.declareSfx('alarm_01', 0, 15);
    this.declareSfx('alarm_02', 0, 15);

    if (this.gameLevel < 6)
      this.undeclareSfx(this.rythmes, 'rythme_03');
    else
      this.undeclareSfx(this.rythmes, 'rythme_01');
    const rseed = Data.newRandSeed(this.seed);
    this.restrictSfxList(rseed, this.drones, 2);
    this.restrictSfxList(rseed, this.electro, 2);
    this.restrictSfxList(rseed, this.rythmes, 2);
    this.declareSfx('menu', 2, 30);

    this.startSfxLoading();

    this.speed = this.hasChipset(ChipsetsXml.get.turbo) ? 1.5 : 1;
    this.dspeed = this.hasChipset(ChipsetsXml.get.turbo) ? 1.5 : 1;
    if (Manager.PARAMS._bios < 4) {
      this.speed += Manager.PARAMS._bios;
      this.dspeed += Manager.PARAMS._bios * 0.6;
    }

    switch (this.gameLevel) {
      case 1: this.gameDiff = 10; break;
      case 2: this.gameDiff = 10; break;
      case 3: this.gameDiff = 10; break;
      case 4: this.gameDiff = 20; break;
      case 5: this.gameDiff = 30; break;
      case 6: this.gameDiff = 40; break;
      case 7: this.gameDiff = 55; break;
      case 8: this.gameDiff = 70; break;
      case 9: this.gameDiff = 90; break;
      default: this.gameDiff = this.gameLevel * this.gameLevel;
    }

    // boot screen
    this.totalSteps = this.loadingSteps;
    this.bootCooldown = 0;
    this.boot = Manager.DM.attach('bootScreen', Data.DP_TOPTOP);
    this.startAnim('A_FadeIn', this.boot).spd *= 0.6;
    this.boot.field.text = 'revision v6.05.74b\nSYSTEM READY.\nWAITING FOR INSTRUCTIONS...';
    this.startAnim('A_Text', this.boot, this.boot.field.text, -0.8).cb = () => this.onBootReady();
    this.boot.field2.text = '';

    if (this.fl_leet)
      this.parseConfig(Manager.PARAMS._profile._cfg);
  }

  // *** DÉMARRAGE

  onBootReady() { this.onLoadingStep(); }

  onLoadingStep() {
    this.loadingSteps--;
    this.boot.field2.text = 'Loading system : ' + Math.floor((1 - this.loadingSteps / this.totalSteps) * 100) + '%';
    if (this.loadingSteps <= 0)
      this.onLoading();
  }

  onLoading() {
    if (this.__loaded) return;
    this.__loaded = true;
    this.boot.field2.text += ' -- Core system loaded.\nReading data :';
    this.playSound('single_04');
    if (this.channelPrefs[2] && !MissionGen.isTutorial(this.mdata))
      this.startLocalLoop('menu', false);
    else if (this.seed % 2 === 0)
      this.startLocalLoop(this.getDrone(this.seed), false);
    else
      this.startLocalLoop(this.getElectro(this.seed), false);
    this.nextStack.push(() => this.initGenerate());
  }

  initGenerate() {
    TD.setSeed(this.seed);

    // bordure
    const b1 = Manager.DM.attach('border', Data.DP_TOP);
    b1._y = -11;

    // lien historique
    this.moreLog = Manager.DM.attach('more', Data.DP_TOP);
    this.moreLog.stop();
    this.moreLog._x = 1;
    this.moreLog._y = Data.HEI - this.moreLog._height + 2;
    this.moreLog.onRelease = () => this.showLogHistory();
    const cbOver = () => this.moreLog.gotoAndStop(2);
    const cbOut = () => this.moreLog.gotoAndStop(1);
    this.bubble(this.moreLog, Lang.get.Tooltip_History, null, 0, cbOver, cbOut);

    if (MissionGen.isTutorial(this.mdata) && this.fl_leet)
      this.fl_leet = false;

    if (!MissionGen.isTutorial(this.mdata))
      UserTerminal.printTip();

    // structures
    this.vman = new VirusMan(this);
    this.avman = new AntivirMan(this);
    AntivirusXml.check(Lang);
    this.net = new GNetwork(this);

    // decks
    this.dock = new Dock(this);
    this.virList = [];
    if (MissionGen.isTutorial(this.mdata)) {
      for (const v of VirusXml.getStartingViruses())
        this.virList.push(VirusXml.createInstance(v.id));
      this.dock.registerDeck('Tutorial', this.virList);
    } else {
      const missionVirus = this.vman.getMissionVirus();
      if (missionVirus != null) this.virList.push(missionVirus);
      for (const deck of Manager.PARAMS._decks) {
        const dvList = [];
        for (const id of deck._content) {
          const v = VirusXml.createInstance(id);
          dvList.push(v);
          this.virList.push(v);
        }
        if (missionVirus != null) dvList.push(missionVirus);
        this.dock.registerDeck(deck._name, dvList);
      }
    }
    for (const v of VirusXml.getCategory('hidden', this.gameLevel, true))
      this.virList.push(v);

    this.dock.attach();
    this.dock.lock();
    this.dock.hide();

    this.timerLimit = MissionGen.getTime(this.mdata, this.fl_leet);
    TD.texts.set('corp', this.mdata._corp);
    TD.texts.set('hacker', this.username);

    this.printBriefing(this.mdata._short, this.mdata._details);
    this.briefing = 'OBJECTIF : ' + this.mdata._short + '\n\nDETAILS : ' + this.mdata._details;

    // interface
    this.bg = Manager.DM.attach('bg', 0);
    this.bg.setPercentColor(100, this.mdata._color);
    this.lifeBar = Manager.DM.attach('barTerm', Data.DP_TOP);
    this.lifeBar._x = Math.round(Data.WID - this.lifeBar._width - 2);
    this.lifeBar._y = Math.round(Data.HEI - 36);
    this.lifeBar.flash._alpha = 0;

    this.manaBar = Manager.DM.attach('barTerm', Data.DP_TOP);
    this.manaBar._x = this.lifeBar._x;
    this.manaBar._y = this.lifeBar._y + this.lifeBar._height - 2;
    this.manaBar.flash._alpha = 0;
    this.manaBar.smc.setPercentColor(55, 0x0000ff);

    this.gtimerMC = Manager.DM.attach('timer', Data.DP_TOP);
    this.gtimerMC._x = Math.round(this.lifeBar._x + this.lifeBar._width * 0.5);
    this.gtimerMC._y = this.lifeBar._y;
    this.gtimerMC.field.text = '';

    this.updateBars();

    if (this.fl_leet)
      this.attachCmdLine();

    this.logMC = Manager.DM.empty(Data.DP_TOP);
  }

  onGenerate() {
    this.fl_generated = true;
    Manager.stopLoading();
    TD.names.set('corp', this.net.owner);
    this.startGame();
  }

  async startGame() {
    if (!Manager.PARAMS._startUrl) {   // mode standalone/démo
      this.onStartGame();
      return;
    }
    try {
      const r = await fetch(Manager.PARAMS._startUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ seed: this.seed, gl: this.gameLevel }),
      });
      const d = await r.json();
      this.onStartData(d);
    } catch (e) {
      Manager.fatal('startGame : ' + e);
    }
  }

  onStartData(d) {
    if (d._error != null) {
      Manager.fatal(d._error);
    } else if (d == null || d._init == null) {
      Manager.fatal('onStartData d=' + d);
    } else if (d._init._seed !== this.seed || d._init._gl !== this.gameLevel) {
      Manager.fatal('onStartData : DATA MISMATCH');
    } else {
      // temps déjà écoulé sur cette tentative (rechargement, retour depuis une
      // autre page) : le chronomètre reprend où il en était
      this.startElapsed = Number(d._init._elapsed) || 0;
      this.onStartGame();
    }
  }

  onStartGame() {
    this.startAnim('A_FadeRemove', this.boot, null, -0.5).spd *= 0.5;
    this.boot.field2.text += ' ' + TD.texts.get('bootResult');
    this.gtimer = getTimer() - (this.startElapsed || 0) * 1000;
    this.dock.show();
    this.updateStats();

    this.kl = { onKeyDown: () => this.onKey() };
    Key.addListener(this.kl);
    this.playSound('single_04');

    this.log(Lang.get.Log_ConnectedGlobal);
    if (this.chipset != null)
      this.log(Lang.fmt.Log_Chipset({ _c: this.chipset.name.toUpperCase(), _id: this.chipset.id.toLowerCase() }));

    Manager.delay(() => this.onStartGameDelayed(), DateTools.seconds(1));
  }

  onStartGameDelayed() {
    this.bigLog(Lang.get.BigConnected);
    const t = getTutorial(this.mdata);
    if (t != null) Tutorial.start(t);
  }

  abandon() {
    if (this.fs != null)
      this.disconnectFS(true);
    this.logout(true);
  }

  async endGame(fl_abandon = false) {
    if (this.fl_end) return;
    const vfList = this.moneyFiles.map(vf => vf.id);
    const slist = this.saveStorage();
    const glist = [];
    for (const wg of this.goals.values())
      glist.push({ _gid: wg.g, _n: wg.n });

    const data = {
      _seed: this.seed,
      _gl: this.gameLevel,
      _success: !fl_abandon && this.checkMissionStatus(),
      _kills: this.kills,
      _rt: Math.floor(this.getRemainingTime() / 1000),
      _valuables: vfList,
      _storage: slist,
      _goals: glist,
      _fps: Math.floor(this.fpsAvg),
    };

    this.fl_end = true;
    this.bigLog(Lang.get.BigEnd, true, 0, true);

    if (!Manager.PARAMS._endUrl) {   // mode standalone/démo
      Manager.stopLoading();
      // la partie n'est pas enregistrée : on renvoie vers la page de connexion plutôt
      // que de laisser le joueur devant un écran figé
      this.popUp((data._success ? 'MISSION REUSSIE !' : 'MISSION RATEE...')
        + '__Cette partie de démonstration n\'a pas été enregistrée.\nCréez un compte pour jouer les vraies missions.',
      () => { location.href = 'connexion?demo=1'; });
      return;
    }
    try {
      const r = await fetch(Manager.PARAMS._endUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data),
      });
      const m = await r.json();
      this.onEndData(m);
    } catch (e) {
      Manager.fatal('endGame : ' + e);
    }
  }

  onEndData(m) {
    if (m._ok) location.href = m._url;
    else location.href = m._url || '';
  }

  updateStats() {
    this.maxCombo = this.hasChipset(ChipsetsXml.get.combo) ? 5 : 3;
    this.lifeTotal = 100;
    this.life = this.lifeTotal;
    this.manaTotal = 250;
    if (this.hasChipset(ChipsetsXml.get.mana)) this.manaTotal = 350;
    if (this.hasChipset(ChipsetsXml.get.smana)) this.manaTotal = 500;
    this.mana = this.manaTotal;
    this.updateBars();
  }

  registerApp(a) {
    this.apps.push(a);
    if (this.apps.length > 0) this.hideCmdLine();
  }

  unregisterApp(a) {
    const i = this.apps.indexOf(a);
    if (i >= 0) this.apps.splice(i, 1);
    if (this.apps.length === 0) this.showCmdLine();
  }

  progressIsRunning() { return Progress.isRunning(); }

  parseConfig(cfg) {
    this.aliases = new Map();
    for (let line of (cfg || '').split('\n')) {
      line = line.split('\t').join(' ');
      line = line.split('\r').join('');
      line = Data.trim(line, ' ');
      while (line.indexOf('  ') >= 0)
        line = line.split('  ').join(' ');
      if (line.length === 0) continue;
      const original = line;
      if (line.indexOf('#') >= 0)
        line = line.substr(0, line.indexOf('#'));
      if (line.length === 0) continue;
      const command = line.split(' ')[0].toLowerCase();
      const params = line.substr(command.length + 1);
      if (command === 'alias') {
        const from = Data.trimSpaces(params.split('=')[0] || '');
        const to = Data.trimSpaces(params.split('=')[1] || '');
        if (from && to) this.aliases.set(from, to);
      } else {
        Manager.fatal(Lang.get.InvalidConfigFile + '\n' + original);
      }
    }
  }

  loadSettings() {
    let s = null;
    try {
      s = JSON.parse(localStorage.getItem('intrusionSettings'));
    } catch (e) { s = null; }
    if (s == null || s.version !== COOKIE_VERSION) {
      s = { version: COOKIE_VERSION, wheelSpeed: 5, shortcuts: [] };
      for (let i = 0; i < 9; i++) s.shortcuts[i] = 49 + i;
      s.shortcuts[9] = 48;
    }
    this.saveSettings(s, false);
    return s;
  }

  saveSettings(s, fl_verbose = true) {
    if (s == null) {
      localStorage.removeItem('intrusionSettings');
      return;
    }
    localStorage.setItem('intrusionSettings', JSON.stringify(s));
    if (fl_verbose) this.log(Lang.get.OptSaved);
    this.ls = s;
  }

  // *** SONS

  declareSfx(id, channel, v, list) {
    if (this.channelPrefs[channel] !== true || v <= 0) return;
    const url = Manager.PARAMS._sfxUrl + id + '.wav.mp3';
    const fs = this.soundMan.newSound();
    id = id.toLowerCase();
    const sdata = {
      id, url, data: fs, channel,
      vol: Math.max(0, Math.min(100, channel === 0 ? v : v * 2)),
    };
    fs.onLoad = (success) => this.onLoadSfx(success, sdata);
    this.sfxBank.set(id, sdata);
    if (list != null) list.push(sdata);
    this.loadingSteps++;
  }

  undeclareSfx(list, id) {
    const s = this.findSound(id);
    if (s != null) {
      const i = list.indexOf(s);
      if (i >= 0) list.splice(i, 1);
      this.sfxBank.delete(s.id);
      this.loadingSteps--;
    }
  }

  restrictSfxList(rseed, list, max) {
    while (list.length > max)
      this.undeclareSfx(list, list[rseed.random(list.length)].id);
  }

  startSfxLoading() {
    for (const s of this.sfxBank.values())
      s.data.loadSound(s.url, false);
  }

  onLoadSfx(fl_ok, s) {
    // un mp3 qui ne charge pas ne bloque pas la partie (contrairement au Flash d'origine)
    this.onLoadingStep();
  }

  playSound(id, offset = 0.0) {
    const s = this.findSound(id);
    if (s != null) {
      s.data.stop();
      s.data.setVolume(s.vol);
      s.data.start(offset, 1);
    }
  }

  stopSound(id, fl_fade = false) {
    const s = this.findSound(id);
    if (s != null) {
      if (fl_fade) {
        const sa = this.startSoundAnim(s, s.data.getVolume(), 0);
        sa.dir *= 2;
      } else {
        s.data.stop();
      }
    }
  }

  startLoop(id, fl_fade = true) {
    const s = this.findSound(id);
    if (s != null) {
      s.data.stop();
      s.data.start(0, 9999);
      if (fl_fade) this.startSoundAnim(s, 0, s.vol);
      else s.data.setVolume(s.vol);
    }
  }

  stopLoop(id, fl_fade = true) {
    const s = this.findSound(id);
    if (s != null) {
      if (fl_fade) this.startSoundAnim(s, Math.floor(s.data.getVolume()), 0);
      else s.data.stop();
    }
  }

  startSoundAnim(s, from, to) {
    for (const sa of [...this.soundAnims])
      if (sa.s.id === s.id) {
        from = sa.s.data.getVolume();
        this.soundAnims.splice(this.soundAnims.indexOf(sa), 1);
      }
    s.data.setVolume(from);
    const sa = { s, current: from, target: to, dir: from < to ? 0.5 : -0.5 };
    this.soundAnims.push(sa);
    return sa;
  }

  stopSoundAnim(sanim, fl_stop = false) {
    if (sanim.target <= 0 || fl_stop)
      sanim.s.data.stop();
    const i = this.soundAnims.indexOf(sanim);
    if (i >= 0) this.soundAnims.splice(i, 1);
  }

  findSound(id) { return this.sfxBank.get(id.toLowerCase()) || null; }

  startLocalLoop(id, fl_fade = true) {
    this.startLoop(id, fl_fade);
    this.localSounds.push(id);
  }

  stopLocalLoops() {
    for (const id of this.localSounds) this.stopLoop(id);
    this.localSounds = [];
  }

  inheritLoop(id) { this.localSounds.push(id); }

  getDrone(seed) {
    if (this.drones.length === 0) return 'drone_02';
    const rseed = Data.newRandSeed(seed);
    return this.drones[rseed.random(this.drones.length)].id;
  }
  getElectro(seed) {
    if (this.electro.length === 0) return 'electro_02';
    const rseed = Data.newRandSeed(seed);
    return this.electro[rseed.random(this.electro.length)].id;
  }
  getRythm(seed) {
    if (this.rythmes.length === 0) return 'rythme_02';
    const rseed = Data.newRandSeed(seed);
    return this.rythmes[rseed.random(this.rythmes.length)].id;
  }

  // *** MISSIONS

  checkMission() {
    if (this.fl_busted) this.fl_success = false;
    if (!this.fl_success) {
      this.fl_success = this.checkMissionStatus();
      if (this.fl_success) {
        this.bigLog(Lang.get.MissionComplete, true, 30);
        this.log(Lang.get.Log_MissionComplete, Data.BLUE);
      }
    }
    return this.fl_success;
  }

  checkMissionStatus() {
    if (this.fl_busted) return false;
    if (this.hasChipset(ChipsetsXml.get.scout)) return false;
    const mnodes = this.net.getTargetNodes();
    const n = mnodes[0];
    const m = this.mdata._type;
    const a = m.args;
    switch (m.t) {
      case 'MModerate':
        return !n.system.fl_crashed && n.system.countFilesByExt(null, 'mp3') + n.system.countFilesByExt(null, 'video') === 0;
      case 'MDelete': return n.system.countTargetFiles() === 0;
      case 'MDeleteAll': return n.system.countFilesByExt(null, a[1]) === 0;
      case 'MCopy': return this.hasFileByName(a[1], a[0]);
      case 'MSteal': return this.hasFileByName(a[1], a[0]) && n.system.countTargetFiles() === 0;
      case 'MCrashPrinter': return n.system.fl_crashed;
      case 'MCrashTerminal': return n.system.fl_crashed;
      case 'MCrashDB': return n.system.fl_crashed;
      case 'MCleanTerminal':
        return !n.system.fl_crashed && n.system.getFilesByExt(null, 'antivir').length === 0;
      case 'MCopyMail': return this.hasFileByExt('mail', a[1]);
      case 'MFindMails': return this.hasTargetFiles(a[1]);
      case 'MPasswords': return this.hasTargetFiles(1);
      case 'MCleanSecurity':
        for (const mn of mnodes)
          if (!mn.system.fl_crashed) return false;
        return true;
      case 'MCamRec': return this.hasTargetFiles(1);
      case 'MCleanCriminal': return !n.system.fl_crashed && n.system.countTargetFiles() === 0;
      case 'MSpy':
        if (n.system.fl_crashed) return false;
        for (const f of n.system.getFilesByKey('file.core'))
          if (!f.hasEffect('E_Mission')) return false;
        return true;
      case 'MCompromiseMail':
        if (n.system.fl_crashed) return false;
        for (const f of n.system.getFilesByExt(null, 'mail'))
          if (f.hasEffect('E_Mission') && f.parent.key === '/mail') return true;
        return false;
      case 'MFalsifyCam':
        if (n.system.fl_crashed) return false;
        for (const f of n.system.getFilesByKey('archive.video'))
          if (!f.hasEffect('E_Mission')) return false;
        return true;
      case 'MSpyCam':
        for (const mn of mnodes) {
          if (mn.system.fl_crashed) return false;
          for (const f of mn.system.getFilesByKey('file.core'))
            if (!f.hasEffect('E_Mission')) return false;
        }
        return true;
      case 'MArrest':
        if (n.system.fl_crashed) return false;
        if (n.system.countFilesByExt(null, 'log') > 0) return false;
        for (const f of n.system.getFilesByExt(null, 'data'))
          if (f.hasEffect('E_Mission') && f.parent.key === '/subcrimedata') return true;
        return false;
      case 'MCorruptDisplay': {
        if (n.system.fl_crashed) return false;
        const parent = n.system.getFilesByKey('/playlist')[0];
        const list = n.system.getFolderFiles(parent).filter(f => !f.fl_deleted);
        if (list.length === 0) return false;
        for (const f of list)
          if (!f.hasEffect('E_Mission')) return false;
        return true;
      }
      case 'MDeliverFile':
        if (n.system.fl_crashed) return false;
        for (const f of n.system.getFilesByExt(null, 'doc'))
          if (f.hasEffect('E_Mission') && f.parent.key === a[0]) return true;
        return false;
      case 'MOverwriteFiles':
        for (const nn of mnodes)
          for (const f of nn.system.getTargetFiles())
            if (f.ext(a[1]) && !f.hasEffect('E_Mission') && !f.fl_deleted) return false;
        return true;
      case 'MGameHack':
        if (n.system.fl_crashed) return false;
        for (const f of n.system.getTargetFiles())
          if (!f.hasEffect('E_Mission')) return false;
        return true;
      case 'MInfectNet':
        for (const nn of mnodes)
          for (const f of nn.system.getTargetFiles(null, true))
            if (f.fl_deleted || !f.hasEffect('E_Mission')) return false;
        return true;
      case 'MGetVirus': return this.missionCpt >= a[2];
      case 'MTutorial': return n.system.fl_crashed;
      case 'MTutorialDelete':
        if (this.missionCpt >= a[1])
          Tutorial.play(Tutorial.get.second, 'deletedAll');
        return this.missionCpt >= a[1];
      case 'MTutorialBypass': return this.hasTargetFiles(1);
      case 'MTV': {
        const list = n.system.getFilesByKey('tvprog.data');
        if (list.length === 0) return false;
        for (const f of list)
          if (f.fl_deleted || !f.hasEffect('E_Mission')) return false;
        return true;
      }
      case 'MTVTheft': return this.hasTargetFiles(1);
      case 'MTVCrash':
        for (const ntv of this.net.getNodes('Tv'))
          if (ntv !== n && ntv.system.fl_crashed) return false;
        return n.system.fl_crashed;
    }
    return false;
  }

  getRemainingTime() {
    return this.timerLimit - (getTimer() - this.gtimer);
  }

  onDeleteFile(f) {
    if (this.mdata._type.t === 'MTutorialDelete') {
      const [ext, total] = this.mdata._type.args;
      if (this.missionCpt >= total || !f.ext(ext)) return;
      this.missionCpt++;
      if (Tutorial.play(Tutorial.get.second, 'showLog'))
        Tutorial.point(Manager.DM, 70, Data.HEI - 30);
      this.log(Lang.fmt.Log_MissionRemaining({ _n: this.missionCpt, _total: total }));
    }
  }

  // *** OUTILS

  winGoal(ngId, delta = 1) {
    if (!this.goals.has(ngId))
      this.goals.set(ngId, { g: ngId, n: delta });
    else
      this.goals.set(ngId, { g: ngId, n: this.goals.get(ngId).n + delta });
  }

  copyFile(f) {
    if (this.hasFile(f)) return;
    this.storage.push(f.createCopy());
    this.dock.onStorageChange();
  }

  updateCopies(uf) {
    for (const f of this.storage)
      if (f.id === uf.id) uf.copyData(f);
  }

  getMaxStorage() {
    return this.hasChipset(ChipsetsXml.get.storag) ? MAX_STORAGE * 2 : MAX_STORAGE;
  }

  // place occupée sur le disque dur : les fichiers des missions précédentes comptent
  // au même titre que ceux copiés dans cette partie
  getStorageCount() {
    return this.storedFiles + this.storage.length;
  }

  hasFile(file) {
    for (const f of this.storage)
      if (file.name === f.name && file.id === f.id) return true;
    return false;
  }

  hasFileByName(fname, owner) {
    for (const f of this.storage)
      if (f.name === fname && f.getOwner() === owner) return true;
    return false;
  }

  hasFileByExt(ext, owner) {
    ext = ext.toLowerCase();
    for (const f of this.storage)
      if (f.name.indexOf('.' + ext) >= 0 && f.getOwner() === owner) return true;
    return false;
  }

  hasFileByOwner(owner) {
    owner = owner.toLowerCase();
    for (const f of this.storage)
      if (f.getOwner().toLowerCase() === owner) return true;
    return false;
  }

  hasTargetFiles(n) {
    let cpt = 0;
    for (const f of this.storage)
      if (f.fl_target) cpt++;
    return cpt >= n;
  }

  hasChipset(c) {
    return this.chipset != null && this.chipset.id === c.id;
  }

  saveStorage() {
    const list = [];
    for (const f of this.storage)
      // les fichiers cibles et ceux créés en cours de mission (E_Mission : uploads
      // du virus de mission — leur nom est tiré en jeu, absent du réseau d'origine)
      // ne sont pas des données trouvées : ils ne rejoignent pas le disque dur
      if (f.getContent() != null && !f.fl_target && !f.hasEffect('E_Mission'))
        list.push({
          _name: f.name,
          _content: Data.htmlize(f.getContent()),
          _embed: f.embedData,
        });
    return list;
  }

  disconnectFS(fl_stealth = false) {
    if (this.fs == null) return;
    if (!fl_stealth)
      this.avman.onDisconnect();
    this.log(Lang.get.Disconnected);
    if (fl_stealth && this.life > 0)
      this.log(Lang.get.Log_Stealth);
    this.detachSystemGame();
    this.detachPass();
    this.hideCmdLine();
    this.dock.lock();
    this.dock.showSwitcher();
    this.fs.disconnect();
    this.fs = null;
    this.net.updateVisibility();
    this.net.unlock();
    this.net.refresh();
    this.clearEffect('UE_Furtivity');
    this.clearEffect('UE_MoveFurtivity');
    this.bigLog(Lang.get.BigDisconnected, false, -30);
  }

  logout(fl_abandon = false) {
    Manager.loading(Lang.get.LP_Logout);
    this.stopLocalLoops();
    Tutorial.print();
    this.dock.hide();
    this.endGame(fl_abandon);
  }

  getSpeed() {
    let s = this.speed;
    if (this.fs != null) s *= this.fs.speed;
    return s;
  }

  // *** FOCUS TEXTE

  focus(cidx) {
    if (this.popMC != null) return;
    Selection.setFocus(this.ffield);
    if (cidx != null) {
      if (cidx < 0) this.caretIdx = this.ffield.text.length;
      else this.caretIdx = cidx;
    }
    Selection.setSelection(this.caretIdx, this.caretIdx);
  }

  unfocus() { Selection.setFocus(null); }

  setFocus(f) {
    this.ffield = f;
    this.caretIdx = 0;
    Selection.setFocus(f);
  }

  // *** STATS

  damage(n, fl_canBeBlocked = true) {
    if (n <= 0) return;
    let real = n;
    if (fl_canBeBlocked)
      while (real > 0 && this.hasEffect('UE_Shield')) {
        this.removeEffect('UE_Shield');
        real--;
      }

    if (real > 0) {
      this.life -= real;
      if (this.life < 0) this.life = 0;
      this.startAnim('A_Shake', this.lifeBar);
      this.popNumber(null, null, -real, null, this.lifeBar._x + this.lifeBar._width * 0.5, this.lifeBar._y - 20);
      if (this.lifeBar.flash._alpha <= 50)
        this.lifeBar.flash._xscale = this.lifeBar.smc._xscale;
      this.lifeBar.flash._alpha = 100;
      this.startAnim('A_FadeOut', this.lifeBar.flash).spd *= 0.2;
      this.playSound('hit_03');
    } else {
      this.playSound('shield');
    }
    if (real < n)
      this.log(Lang.fmt.Log_Shield({ _n: n - real }));
    this.updateBars();
  }

  loseMana(n) {
    if (n <= 0) return;
    if (this.mana < n)
      Manager.fatal("can't lose " + n + ' mana');
    if (this.manaBar.flash._alpha <= 30)
      this.manaBar.flash._xscale = this.manaBar.smc._xscale;
    this.manaBar.flash.setPercentColor(100, 0xffffff);
    this.manaBar.flash._alpha = 100;
    this.startAnim('A_FadeOut', this.manaBar.flash).spd *= 0.6;
    this.mana -= n;
    if (this.mana <= 0 && this.fs != null) {
      this.log(Lang.get.Log_OOM);
      this.disconnectFS();
    }
    this.updateBars();
  }

  gainMoney(money) {
    const vf = ValuablesXml.getByValue(money);
    if (vf == null) Manager.fatal('unknown valuable ' + money);
    this.moneyFiles.push(vf);
    this.log(Lang.fmt.Log_FoundValuable({ _name: vf.name }), Data.BLUE);
    return vf;
  }

  gainTime(s) {
    if (this.fl_busted || Manager.PARAMS._c) return;
    this.timerLimit += DateTools.seconds(s);
    this.lastTimer = { seconds: -1, minutes: -1 };
    this.updateTimer();
    this.log(Lang.fmt.Log_GainedTime({ _n: s }), Data.BLUE);
    this.popNumber(null, null, s, ' secondes', this.manaBar._x + this.manaBar._width * 0.5, this.manaBar._y - 20);
  }

  gainLife(n) {
    this.life += n;
    this.popNumber(null, null, n, null, this.lifeBar._x + this.lifeBar._width * 0.5, this.lifeBar._y - 20);
    if (this.life > this.lifeTotal) this.life = this.lifeTotal;
    this.startAnim('A_StrongBlink', this.lifeBar);
    this.log(Lang.fmt.Log_GainedLife({ _n: n }), Data.BLUE);
    this.updateBars();
  }

  gainMana(n, fl_silent = false) {
    if (n <= 0) return;
    this.manaBar.flash._alpha = 0;
    this.mana += n;
    if (this.mana > this.manaTotal) this.mana = this.manaTotal;
    if (!fl_silent) {
      this.popNumber(null, null, n, null, this.manaBar._x + this.manaBar._width * 0.5, this.manaBar._y - 20);
      this.log(Lang.fmt.Log_GainedMana({ _n: n }), Data.BLUE);
    }
    this.startAnim('A_StrongBlink', this.manaBar);
    this.updateBars();
  }

  // *** EFFETS

  hasEffect(et) {
    for (const e of this.ueffects)
      if (e.type === et) return true;
    return false;
  }

  countEffect(et) {
    for (const e of this.ueffects)
      if (e.type === et) return e.cpt;
    return 0;
  }

  gainCombo(n = 1) {
    this.addEffect(null, 'UE_Combo', n);
    this.updateBars();
    if (this.comboMc) this.startAnim('A_Shake', this.comboMc);
  }

  loseCombo() {
    this.clearEffect('UE_Combo');
    this.updateBars();
  }

  addEffect(source, et, cpt = 1, max = 9999) {
    if (et === 'UE_Shield') this.playSound('shield');
    if (et === 'UE_Combo') max = this.maxCombo;
    if (cpt > max) cpt = max;
    for (const e of this.ueffects)
      if (e.type === et) {
        e.cpt += cpt;
        if (e.cpt > max) e.cpt = max;
        this.dock.displayEffects();
        return;
      }
    this.ueffects.push({ source, type: et, cpt });
    this.dock.displayEffects();
  }

  removeEffect(et, fl_update = true) {
    for (const e of [...this.ueffects])
      if (e.type === et) {
        e.cpt--;
        if (e.cpt <= 0)
          this.ueffects.splice(this.ueffects.indexOf(e), 1);
      }
    this.dock.displayEffects();
    if (fl_update) this.updateBars();
  }

  getEffectSource(et) {
    for (const e of this.ueffects)
      if (e.type === et) return e.source;
    return null;
  }

  clearEffect(et) {
    while (this.hasEffect(et))
      this.removeEffect(et, false);
    this.updateBars();
  }

  // *** ANIMS

  startAnim(type, mc, str, delay = 0.0, fl_linkToProgress = false) {
    let spd = 0.06;
    for (const a of [...this.animList])
      if (a.type === type && a.mc === mc)
        this.endAnim(a, true);
    let data = null;
    let tx = Math.floor(mc._x);
    let ty = Math.floor(mc._y);

    switch (type) {
      case 'A_PlayFrames':
        mc.gotoAndStop(1);
        break;
      case 'A_Text':
        mc.field.text = '';
        break;
      case 'A_HtmlText':
        mc.field.htmlText = '';
        break;
      case 'A_EraseText':
        str = mc.field.text;
        break;
      case 'A_Decrypt':
        spd *= 0.6;
        break;
      case 'A_FadeIn':
        mc._alpha = 0;
        break;
      case 'A_FadeOut':
        break;
      case 'A_BlurIn':
        mc.filters = [BlurFilter(16, 16)];
        mc._alpha = 0;
        break;
      case 'A_FadeRemove':
        break;
      case 'A_Delete':
        spd *= 0.7;
        break;
      case 'A_Shake':
        break;
      case 'A_Blink':
        spd *= 2;
        break;
      case 'A_StrongBlink':
        break;
      case 'A_Connect': {
        mc._x = 50;
        mc._y = 60;
        mc.bg.blendMode = 'screen';
        mc.field.text = 'Connecting ' + str + '...\n';
        mc.bg._width = 230;
        mc.bg._height = 150;
        spd += random(500) / 1000;
        break;
      }
      case 'A_Auth': {
        spd *= 0.25;
        mc._x = random(300) + 50;
        mc._y = random(300) + 30;
        mc.bg.blendMode = 'screen';
        mc.field.text = '';
        mc.bg._width = 230;
        mc.bg._height = 150;
        break;
      }
      case 'A_BubbleIn':
        spd *= 4.5;
        mc._visible = false;
        mc._yscale = 5;
        mc._alpha = 0;
        break;
      case 'A_Move':
        break;
      case 'A_Bump':
        data = -6;
        spd = 0;
        ty = Math.floor(mc._y);
        mc._y--;
        break;
      case 'A_MenuIn':
        tx = Math.floor(mc._x);
        mc._x -= 30;
        mc._alpha = 0;
        break;
    }
    const a = {
      mc, spd,
      x: Math.floor(mc._x),
      y: Math.floor(mc._y),
      tx, ty,
      txt: str,
      t: fl_linkToProgress ? null : delay,
      kill: false,
      type, data,
      cb: null,
      fl_killFilters: true,
    };
    this.animList.push(a);
    return a;
  }

  endAnim(a, fl_noSplice = false) {
    a.kill = true;
    if (a.fl_killFilters) a.mc.filters = [];
    if (a.cb != null) a.cb();
    switch (a.type) {
      case 'A_Shake':
        a.mc._x = a.tx;
        a.mc._y = a.ty;
        break;
      case 'A_Move':
        a.mc._x = a.tx;
        a.mc._y = a.ty;
        break;
      case 'A_Bump':
        a.mc._y = a.ty;
        break;
      case 'A_MenuIn':
        a.mc._x = a.tx;
        break;
    }
    if (fl_noSplice) {
      const i = this.animList.indexOf(a);
      if (i >= 0) this.animList.splice(i, 1);
    }
  }

  hasAnim(mc, minProgress = 1.0) {
    for (const a of this.animList)
      if ((a.mc === mc || a.mc === mc._parent) && a.t != null && a.t <= minProgress)
        return true;
    return false;
  }

  countFx() {
    const n = this.fxList.length;
    if (this.fl_lowq)
      return n > 5 ? 9999 : n;
    return n;
  }

  addIconRain(dm, links, chance = 75, mc) {
    if (links == null || links.length === 0)
      links = ['fx_binary'];
    const n = this.fl_lowq ? random(5) + 5 : random(15) + 20;
    for (let i = 0; i < n; i++)
      this.addFx(dm, null, 'AFX_Binary',
        random(100) < chance ? links[random(links.length)] : 'fx_binary',
        mc._x + 35, mc._y + 50);
  }

  addSpark(dm) {
    this.addFx(dm, null, 'AFX_Spark', 'fx_spark', 0, 0);
  }

  addFx(dm, depth, type, link = 'fx', x, y) {
    if (depth == null) depth = Data.DP_FX;
    if (dm == null) dm = Manager.DM;
    const mc = dm.attach(link, depth);
    mc.gotoAndStop(random(mc._totalframes) + 1);
    mc._x = x;
    mc._y = y;
    const fx = { type, mc, dx: 0.0, dy: 0.0, gx: 0.0, gy: 0.0, timer: 0.0, data: 0.0 };

    switch (fx.type) {
      case 'AFX_PopUp':
        fx.dy = -1;
        break;
      case 'AFX_Binary':
        mc._x += random(28) * (random(2) * 2 - 1);
        mc._y += random(10);
        mc._alpha = random(70) + 30;
        fx.dy = -random(20) / 10 - 0.3;
        fx.data = random(314) / 100;
        break;
      case 'AFX_PlayFrames':
        mc.gotoAndStop(random(mc._totalframes));
        if (mc.smc) mc.smc.stop();
        if (link === 'fx_glight') {
          const s = random(70) + 30;
          mc._xscale = (random(2) * 2 - 1) * s;
          mc._yscale = (random(2) * 2 - 1) * s;
          mc._alpha = random(60) + 40;
          mc.filters = [GlowFilter(0xffffff, 0.7, 8, 8, 3)];
        }
        break;
      case 'AFX_Spark':
        fx.dx = random(30) + 30;
        fx.dy = fx.dx * 0.5;
        mc._xscale = 50 + random(30);
        mc._yscale = mc._xscale;
        switch (random(2)) {
          case 0:
            mc._x = -650 + random(50);
            mc._y = 800;
            fx.dy *= -1;
            break;
          case 1:
            mc._x = 550 + random(50);
            mc._y = 200;
            fx.dx *= -1;
            break;
        }
        if (fx.dx > 0 && fx.dy > 0) { mc._xscale *= -1; mc._yscale *= -1; }
        if (fx.dx > 0 && fx.dy < 0) mc._xscale *= -1;
        if (fx.dx < 0 && fx.dy > 0) mc._yscale *= -1;
        mc._alpha = random(35) + 15;
        break;
    }
    this.fxList.push(fx);
    return fx;
  }

  popNumber(dm, icon, n, extra, x, y) {
    extra = extra == null ? '' : ' ' + extra;
    const str = (n > 0 ? '+' : '') + n + extra;
    const col = n < 0 ? Data.CORRUPT : Data.GREEN;
    return this.popString(dm, icon, str, col, x, y);
  }

  popString(dm, icon, str, col, x, y) {
    if (dm == null) dm = Manager.DM;
    const fx = this.addFx(dm, Data.DP_TOP, 'AFX_PopUp', 'fx_pop', x, y);
    const mc = fx.mc;
    let wid = 0.0;

    if (icon != null) {
      const mcIcon = mc.attachMovie('sicon', 'sicon_' + Data.UNIQ, Data.UNIQ++);
      mcIcon.gotoAndStop(icon);
      mcIcon._y += 6;
      mc.field._x = mcIcon._width + 3;
      wid += mcIcon._width;
    }
    mc.field.text = str;
    mc.field.textColor = col;
    mc.field._width = mc.field.textWidth + 5;
    wid += mc.field.textWidth;
    mc._x = Math.round(mc._x - wid * 0.5);

    if (str.length < 5) {
      const list = [];
      for (const f of this.fxList)
        if (f.type === 'AFX_PopUp') list.push(f.mc);
      this.disoverlap(mc, list);
    }

    if (str.length > 3) {
      const a = this.startAnim('A_Text', mc, str);
      a.spd *= 2;
      a.tx = null;
      a.ty = null;
    }
    return mc;
  }

  disoverlap(mc, list, recur = 0) {
    if (recur >= 150) return;
    for (const mc2 of list)
      if (mc !== mc2 && this.overlap(mc, mc2)) {
        mc._x += (random(2) * 2 - 1) * mc2._width;
        this.disoverlap(mc, list, recur + 1);
        return;
      }
  }

  overlap(a, b) {
    return a._name !== b._name &&
      b._x < a._x + a._width && b._x + b._width > a._x &&
      b._y < a._y + a._height && b._y + b._height > a._y;
  }

  // cinematic() : jamais appelé dans le jeu d'origine livré (feature abandonnée)
  cinematic(link) {}

  // *** POPUPS / MASQUES

  detachPop() {
    this.detachMask();
    if (this.popMC) {
      if (this.fl_generated)
        this.startAnim('A_FadeRemove', this.popMC).spd *= 2;
      else
        this.popMC.removeMovieClip();
    }
    this.popMC = null;
    if (this.fs != null)
      this.dock.unlock();
    this.dock.show();
  }

  popUp(str, cb) {
    this.detachPop();
    this.dock.lock();
    this.dock.hide();

    str = String(str).split('__').join('\n----------------------------------------------\n');

    if (cb == null) {
      this.attachMask(() => this.detachPop());
    } else {
      this.attachMask(() => {
        this.detachPop();
        cb();
      });
    }
    this.popMC = Manager.DM.attach('pop', Data.DP_TOP);
    this.popMC.field.text = str;
    this.popMC.bg._width = this.popMC.field.textWidth + 13;
    this.popMC.bg._height = this.popMC.field.textHeight + 10;
    this.popMC._x = Data.WID * 0.5 - this.popMC.bg._width * 0.5;
    this.popMC._y = Data.HEI * 0.5 - this.popMC.bg._height * 0.5;
    if (this.fl_generated)
      this.startAnim('A_Text', this.popMC, str);
  }

  printSide(title, str, f) {
    str = Data.htmlize(str);
    if (f != null) {
      const name = f.name;
      str = "<div class='file_" + name.substr(name.lastIndexOf('.') + 1) + "'>" + str + '</div>';
    }
    JsMain.print(title, str);
  }

  printBriefing(short, full) {
    JsMain.printBriefing(short, full);
  }

  detachSide() { this.printSide('', ''); }

  bubble(mc, title, str, delay = 0.0, cbOver, cbOut) {
    if (delay === 0) delay = -0.6;
    if (str == null) {
      str = title;
      title = null;
    }
    mc.onRollOver = () => {
      this.attachBubble(mc, str, title, delay);
      if (cbOver) cbOver();
    };
    mc.onRollOut = () => {
      this.detachBubble();
      if (cbOut) cbOut();
    };
    mc.onReleaseOutside = mc.onRollOut;
  }

  attachBubble(mc, str, title, d) {
    if (this.hasAnim(mc, 0.2)) return;
    this.detachBubble();
    const bmc = this.bmc = Manager.DM.attach('bubble', Data.DP_TOP);
    // Le source concatène volontiers un « \n » final (getDesc ajoute le coût en mana et
    // les charges ligne à ligne) : Flash l'ignorait, notre TextField compte une ligne
    // de plus et la bulle réserve une bande vide.
    const trim = (t) => String(t == null ? '' : t).replace(/^[\r\n]+|[\r\n]+$/g, '');
    bmc.title.text = trim(title);
    bmc.field.text = trim(str);
    str = bmc.field.text;
    // Un champ vide ne doit pas réserver la hauteur d'une ligne : ni le corps (fichier
    // sans explication, seul son nom titre la bulle), ni le titre (bulles à texte seul —
    // point d'entrée du réseau, système inconnu, jauges de vie et de ressources).
    const fieldHei = bmc.field.text === '' ? 0 : bmc.field.textHeight;
    const titleHei = bmc.title.text === '' ? 0 : bmc.title.textHeight;
    const maxWid = Math.max(bmc.field.textWidth, bmc.title.textWidth);
    const totHei = fieldHei + titleHei;
    bmc.title._y = -Math.round(totHei * 0.5);
    bmc.field._y = bmc.title._y + titleHei;
    bmc.bg._width = 10 + maxWid;
    bmc.bg._height = 10 + totHei;
    bmc.l._height = bmc.bg._height + 6;
    bmc.r._height = bmc.l._height;
    bmc.r._x = bmc.bg._width + 5;
    bmc.field._width = bmc.field.textWidth + 5;
    bmc.field._height = bmc.field.textHeight + 5;
    bmc.title._width = bmc.title.textWidth + 5;
    bmc.title._height = titleHei + 5;
    this.updateBubble();
    if (!this.fl_lowq)
      this.startAnim('A_BubbleIn', bmc, null, d);
  }

  detachBubble() {
    if (this.bmc == null) return;
    if (this.bmc._visible && this.bmc._name != null) {
      if (this.fl_lowq) this.bmc.removeMovieClip();
      else this.startAnim('A_FadeRemove', this.bmc).spd *= 2.5;
    } else {
      this.bmc.removeMovieClip();
    }
    this.bmc = null;
  }

  detachMask(fl_anim = false) {
    if (this.mask == null) return;
    if (fl_anim) {
      this.startAnim('A_FadeRemove', this.mask);
      this.mask = null;
    } else {
      this.mask.removeMovieClip();
      this.mask = null;
    }
  }

  attachMask(cb, dp) {
    if (dp == null) dp = Data.DP_FS;
    this.mask = Manager.DM.attach('mask', dp);
    this.mask._alpha = 50;
    if (cb != null) this.mask.onRelease = cb;
    else this.mask.onRelease = () => {};
  }

  askPass(f) {
    this.detachPass();
    this.hideCmdLine();
    this.attachMask(() => this.detachPass());

    this.passFile = f;
    this.pwin = Manager.DM.attach('password', Data.DP_TOP);
    this.pwin.field.text = Lang.fmt.AskPass({ _f: this.passFile.name });
    this.pwin._x = Math.floor(Data.WID * 0.5 - this.pwin._width * 0.5);
    this.pwin._y = Math.floor(Data.HEI * 0.5 - this.pwin._height * 0.5);
    this.pwin.input.text = '';
    this.pwin.input.onChanged = (tf) => {
      this.startAnim('A_Blink', tf).spd *= 1.5;
    };
    const pw = this.pwin;
    pw.onKeyValidate = () => this.validatePass(pw.input.text, this.passFile);
    this.startAnim('A_Text', this.pwin, this.pwin.field.text);
    this.startAnim('A_BubbleIn', this.pwin);
    this.setFocus(this.pwin.input);
    this.playSound('bleep_07');
  }

  detachPass() {
    if (this.pwin == null) return;
    this.ffield = null;
    Selection.setFocus(null);
    this.pwin.removeMovieClip();
    this.pwin = null;
    this.detachMask();
    this.showCmdLine();
  }

  validatePass(str, pf) {
    if (this.ffield == null) return;
    this.detachPass();
    if (Data.trimSpaces(str) === Data.trimSpaces(this.fs.mpass)) {
      for (const f of this.fs.getFolderFiles(pf))
        if (f.av === AntivirusXml.get.passwd)
          f.disableAV();
      pf.password = null;
      this.log(Lang.get.LoginSuccess);
      if (!this.unlockedPass.has(this.fs.mpass))
        this.winGoal('passwd');
      this.unlockedPass.set(this.fs.mpass, true);
      pf.redraw();
      this.addIconRain(this.fs.sdm, ['fx_lock'], 75, pf.mc);
      this.playSound('bleep_06');
    } else {
      this.popUp(Lang.get.LoginFailed);
    }
  }

  hideCompletion() {
    for (const mc of this.compList)
      this.startAnim('A_FadeRemove', mc).spd *= 1.5;
    this.compList = [];
  }

  showCompletion(list) {
    this.hideCompletion();
    for (const m of list) {
      const mc = Manager.DM.attach('compSuggest', Data.DP_TOPTOP);
      mc.field.text = m;
      mc._x = this.cmdLine._x + 50;
      mc._y = this.cmdLine._y - this.compList.length * 17;
      // le jeu d'origine se contentait de les afficher ; on les rend cliquables
      mc.onRelease = () => this.applyCompletion(m);
      this.startAnim('A_Text', mc, mc.field.text).spd *= 2;
      this.compList.push(mc);
    }
  }

  // pose une proposition dans la ligne de commande (clic, ou parcours au TAB)
  applyCompletion(word) {
    if (this.cmdLine == null) return;
    const line = this.cmdLine.field.text;
    const sp = line.indexOf(' ');
    this.cmdLine.field.text = (sp < 0 ? '' : line.substr(0, sp + 1)) + word + ' ';
    this.hideCompletion();
    this.compCycle = null;
    this.focus(-1);
  }

  // TAB répété : on parcourt les propositions au lieu de rester sur le préfixe commun
  cycleCompletion() {
    const c = this.compCycle;
    if (c == null || c.all.length === 0) return false;
    if (this.cmdLine.field.text !== c.text) return false;
    c.idx = (c.idx + 1) % c.all.length;
    const t = c.prefix + c.all[c.idx];
    this.cmdLine.field.text = t;
    c.text = t;
    this.showCompletion(c.all);
    for (let i = 0; i < this.compList.length; i++)
      this.compList[i]._alpha = i === c.idx ? 100 : 45;
    this.compCycle = c;
    return true;
  }

  attachCmdLine() {
    if (!this.fl_leet) return;
    if (this.cmdLine) this.cmdLine.removeMovieClip();
    this.cmdLine = Manager.DM.attach('cmdLine', Data.DP_TOPTOP);
    this.cmdLine._x = 16;
    this.cmdLine._y = Data.HEI - this.cmdLine._height + 2;
    this.cmdLine.field.text = '';
    this.cmdLine._alpha = 90;
    this.hideCmdLine();
  }

  showCmdLine() {
    if (!this.fl_leet || this.fs == null) return;
    this.cmdLine._visible = true;
    this.cmdLine.field.text = '';
    this.setFocus(this.cmdLine.field);
  }

  hideCmdLine() {
    if (!this.fl_leet) return;
    if (this.cmdLine == null) return;
    this.cmdLine._visible = false;
    this.cmdLine.field.text = '';
    this.ffield = null;
    Selection.setFocus(null);
  }

  autoComplete(parent, str) {
    this.hideCompletion();
    const original = str;
    str = Data.trimSpaces(str);
    while (str.indexOf('  ') >= 0)
      str = str.split('  ').join(' ');
    let end = str.indexOf(' ');
    if (end < 0) end = 999;
    const virusId = str.substr(0, end).toLowerCase();
    const target = str.substr(end + 1).toLowerCase();

    const clist = [];
    if (target == null || target.length === 0) {
      for (const v of this.dock.getCurrentViruses())
        if (v.id.toLowerCase().indexOf(virusId) === 0 && v.target !== '_net' && (v.uses == null || v.uses > 0))
          clist.push(v.id);
      for (const v of VirusXml.getCategory('hidden', this.gameLevel, true))
        if (v.id.toLowerCase().indexOf(virusId) === 0 && v.target !== '_net')
          clist.push(v.id);
    } else {
      for (const f of this.fs.getFolderFiles(parent))
        if (!f.fl_deleted && !f.hasEffect('E_Masked') && f.name.toLowerCase().indexOf(target) === 0)
          clist.push(f.name);
    }
    for (const from of this.aliases.keys())
      clist.push(from);

    // doublons
    const uniq = [...new Set(clist)];

    this.compCycle = null;
    if (uniq.length === 0) return original;
    if (target.length > 0) {
      const comp = this.getCompletion(target, uniq);
      if (comp.isBest) return virusId + ' ' + comp.result + ' ';
      this.showCompletion(comp.all);
      const res = virusId + ' ' + comp.result;
      this.compCycle = { all: comp.all, idx: -1, prefix: virusId + ' ', text: res };
      return res;
    }
    const comp = this.getCompletion(virusId, uniq);
    if (comp.isBest) return comp.result + ' ';
    this.showCompletion(comp.all);
    this.compCycle = { all: comp.all, idx: -1, prefix: '', text: comp.result };
    return comp.result;
  }

  getCompletion(str, list) {
    const matches = [];
    for (const w of list)
      if (w.toLowerCase().indexOf(str.toLowerCase()) === 0)
        matches.push(w);

    if (matches.length === 0)
      return { isBest: false, all: matches, result: str };
    if (matches.length === 1)
      return { isBest: true, all: matches, result: matches[0] };

    let common = '';
    let i = 0;
    while (i < matches[0].length) {
      const c = matches[0].charAt(i).toLowerCase();
      if (c == null || c.length === 0) break;
      let fl_match = true;
      for (const m of matches)
        if (m.toLowerCase().charAt(i) !== c) fl_match = false;
      if (!fl_match) break;
      common += c;
      i++;
    }
    return { isBest: false, all: matches, result: common };
  }

  // *** MINI-JEU MATRIX

  showSystemGame(file) {
    this.detachSystemGame();
    this.dock.lock();
    this.dock.hide();
    this.attachMask(() => this.detachSystemGame(true));
    for (let y = 0; y < Data.MATRIX_WID; y++)
      for (let x = 0; x < Data.MATRIX_WID; x++) {
        const mc = Manager.DM.attach('sysGameCube', Data.DP_TOP);
        const w = mc._width + 1;
        mc._x = 100 + x * w;
        mc._y = 50 + y * w;
        mc.smc.stop();
        if (file.allowMatrix[x][y]) {
          mc.onRelease = () => this.onActivateMatrix(file, mc, x, y);
          mc.smc.filters = [GlowFilter(Data.GREEN, 1, 10, 10, 3, 1, true)];
        }
        mc.smc.gotoAndStop(this.fs.matrix[x][y] ? 2 : 1);
        this.sysGameList.push(mc);
        if (random(2) === 0)
          this.startAnim('A_BubbleIn', mc, null, -random(120) / 100);
        else
          this.startAnim('A_FadeIn', mc, null, -random(120) / 100).spd *= 1.5;
      }
    Data.zsort(Manager.DM, this.sysGameList);
  }

  onActivateMatrix(file, mc, x, y) {
    if (this.fs.fl_auth) return;
    if (this.fs.matrix[x][y]) {
      this.fs.matrix[x][y] = false;
    } else {
      const max = Data.MATRIX_WID - 1;
      let n = 0;
      for (let xx = 0; xx < Data.MATRIX_WID; xx++)
        for (let yy = 0; yy < Data.MATRIX_WID; yy++)
          if (this.fs.matrix[xx][yy] && file.allowMatrix[xx][yy]) n++;
      if (n >= max) {
        this.popUp("can't tag more than " + max + ' slots');
        return;
      }
      this.fs.matrix[x][y] = true;
    }
    if (Data.hasLine(this.fs.matrix)) {
      this.fs.corrupt();
      this.detachSystemGame(true);
    }
    mc.smc.gotoAndStop(this.fs.matrix[x][y] ? 2 : 1);
  }

  detachSystemGame(fl_unlock = false) {
    this.detachMask();
    for (const mc of this.sysGameList)
      this.startAnim('A_FadeRemove', mc, null, -random(50) / 100).spd *= 2;
    this.sysGameList = [];
    if (fl_unlock) {
      this.dock.unlock();
      this.fs.clearTarget();
    }
    this.dock.show();
  }

  // *** MENUS CONTEXTUELS

  detachCMenu() {
    if (this.cmenu == null) return;
    this.startAnim('A_FadeRemove', this.cmenu).spd *= 3;
    this.cmenu.onRelease = () => {};
    this.cmenu = null;
  }

  showCMenu(dm, x, y, cancel, blist) {
    if (this.fl_end) return;
    if (dm == null) dm = Manager.DM;
    this.detachCMenu();
    if (blist == null || blist.length <= 0) return;
    this.playSound('bleep_07');
    blist.push({ label: Lang.get.MenuCancel, cb: () => this.onMenuItem(cancel) });
    this.cmenu = dm.empty(Data.DP_TOP);
    let i = 0;
    for (const b of blist) {
      const mc = this.cmenu.attachMovie('menuButton', 'menu_' + Data.UNIQ, Data.UNIQ++);
      mc._y = i * (mc.smc._height + 2);
      mc.field.text = b.label;
      this.initStandardButton(mc, b.cb);
      this.startAnim('A_MenuIn', mc, null, -i * 0.2).spd *= 2;
      i++;
    }
    this.cmenu._x = Math.round(x);
    this.cmenu._y = Math.round(y + 10);
  }

  initStandardButton(mc, cb) {
    mc.onRelease = () => this.onMenuItem(cb);
    mc.onRollOver = () => this.onMenuOver(mc);
    mc.onRollOut = () => this.onMenuOut(mc);
    mc.onReleaseOutside = () => this.onMenuOut(mc);
  }

  onMenuOver(mc) {
    mc.smc.filters = [GlowFilter(0xffffff, 1, 3, 3, 2)];
  }
  onMenuOut(mc) {
    mc.smc.filters = [];
  }
  onMenuItem(cb) {
    this.detachCMenu();
    this.playSound('bleep_07');
    if (cb != null) cb();
  }

  // *** LOG

  decayLog() {
    if (this.logLines.length === 0) return;
    const now = Date.now();
    const last = this.logLines[0];
    if (now - last.t >= 200)
      for (const l of this.logLines) {
        if (l.mc._alpha === 100) l.ta = 45;
        else l.ta -= 20;
      }
  }

  log(str, color) {
    if (color == null) color = Data.GREEN;
    this.decayLog();

    const mc = Manager.DM.attach('logLine', Data.DP_TOP);
    mc.field.text = str;
    mc.field.textColor = color;
    if (color !== Data.GREEN)
      mc.field.filters = [GlowFilter(color, 1, 8, 8, 1)];

    this.startAnim('A_Blink', mc);
    this.logHistory.push({ col: color, str });
    this.logLines.push({ ta: 100, t: Date.now(), mc });

    if (this.logHistory.length > MAX_LOG_LENGTH)
      this.logHistory.splice(0, this.logHistory.length - MAX_LOG_LENGTH);

    if (this.moreLog) Manager.DM.over(this.moreLog);
    this.updateLog();
  }

  hideLog() {
    for (const l of this.logLines) l.mc._visible = false;
    if (this.moreLog) this.moreLog._visible = false;
  }

  showLog() {
    for (const l of this.logLines) l.mc._visible = true;
    if (this.moreLog) this.moreLog._visible = true;
  }

  showLogHistory() {
    if (this.fl_end) return;
    const app = new WinAppLog(this);
    app.start();
    app.showLog(this.logHistory);
  }

  bigLog(str, fl_long = false, ydelta = 0, fl_permanent = false) {
    const mc = Manager.DM.attach('bigField', Data.DP_TOP);
    mc.field.text = str;
    // le champ du clip est déjà centré sur son origine (x = -244 dans le SWF)
    mc._x = Math.floor(Data.WID * 0.5);
    mc._y = Math.floor(Data.HEI * 0.3) + ydelta;
    const a = this.startAnim('A_Text', mc, str);
    a.spd *= 1.5;
    if (!fl_permanent) {
      a.cb = () => {
        const a2 = this.startAnim('A_FadeRemove', mc, str, -2.5);
        a2.spd *= fl_long ? 0.2 : 1;
      };
    }
    return a;
  }

  static printTip() {
    const tips = [];
    for (let i = 0; i < 40; i++)
      tips.push(TD.texts.get('tips'));
    JsMain.printTip(Lang.get.TipTitle, Data.htmlize(tips[random(tips.length)]));
  }

  // *** CLAVIER

  onKey() {
    if (this.apps.length > 0) return;
    const c = Key.getCode();
    switch (c) {
      case Key.ESCAPE:
        this.hideCompletion();
        if (this.popMC != null) this.detachPop();
        else if (this.pwin != null) this.detachPass();
        else if (Progress.isRunning()) {
          Progress.cancel();
          this.log(Lang.get.Log_Cancelled);
        } else if (this.fl_leet && this.cmdLine) {
          this.cmdLine.field.text = '';
        }
        break;
      case Key.TAB:
        if (this.cmdLine != null && this.fs != null) {
          if (!this.cycleCompletion())
            this.cmdLine.field.text = this.autoComplete(this.fs.curFolder, this.cmdLine.field.text);
          this.focus(-1);
        } else if (this.fs != null && this.pwin == null) {
          this.fs.nextTarget();
        }
        break;
      case Key.RIGHT:
        if (Key.isDown(Key.CONTROL) && this.fs != null && this.pwin == null)
          this.fs.nextTarget();
        break;
      case Key.LEFT:
        if (Key.isDown(Key.CONTROL) && this.fs != null && this.pwin == null)
          this.fs.prevTarget();
        break;
      case Key.UP:
        if (this.fl_leet && this.fs != null && this.popMC == null && this.pwin == null) {
          if (this.historyPos > 0) {
            this.historyPos--;
            this.cmdLine.field.text = this.cmdHistory[this.historyPos];
            this.forcedCaret = -1;
          }
        }
        break;
      case Key.DOWN:
        if (this.fl_leet && this.fs != null && this.popMC == null && this.pwin == null) {
          if (this.historyPos < this.cmdHistory.length - 1) {
            this.historyPos++;
            this.cmdLine.field.text = this.cmdHistory[this.historyPos];
            this.forcedCaret = -1;
          }
        }
        break;
      case Key.ENTER:
        this.hideCompletion();
        if (this.popMC != null) {
          this.detachPop();
        } else if (this.pwin != null) {
          this.validatePass(this.pwin.input.text, this.passFile);
        } else if (this.fl_leet && this.fs != null) {
          const cmd = this.cmdLine.field.text;
          try {
            this.vman.commandLine(cmd);
          } catch (e) {
            if (e instanceof Error) throw e;
            if (e != null && e !== '') this.log(String(e));
          }
          this.cmdHistory.push(cmd);
          while (this.cmdHistory.length > 20)
            this.cmdHistory.splice(0, 1);
          this.historyPos = this.cmdHistory.length;
          this.cmdLine.field.text = '';
        }
        break;
      case Key.SPACE:
        if (this.popMC == null && this.pwin == null && this.fs != null && !this.fl_leet)
          this.fs.onGotoParent();
        break;
    }

    if (this.pwin == null) {
      switch (c) {
        case Key.PGUP:
          if (this.fs != null) {
            this.fs.scroll(-1);
            this.forcedCaret = this.caretIdx;
          }
          break;
        case Key.PGDN:
          if (this.fs != null) {
            this.fs.scroll(1);
            this.forcedCaret = this.caretIdx;
          }
          break;
      }
    }

    if (this.popMC == null && this.pwin == null) {
      const char = String.fromCharCode(Key.getAscii()).toLowerCase();
      switch (char) {
        case 'c':
          if (this.fs == null && !this.fl_leet)
            this.dock.switchDeck();
          break;
        case 'd':
          if (Key.isDown(Key.CONTROL) && this.fs != null)
            this.fs.clearTarget();
          break;
      }

      if (this.cmdLine == null || !this.cmdLine._visible)
        for (let i = 0; i < this.ls.shortcuts.length; i++)
          if (c === this.ls.shortcuts[i]) {
            this.dock.onShortcut(i);
            break;
          }
    }
  }

  // *** ALARME / FIN

  stopGame() {
    this.fl_busted = true;
    for (const a of [...this.apps]) a.stop();
    this.disconnectFS(true);
    Progress.cancel();
  }

  onNodeStatusChanged(node) {
    if (node === this.alarmOrigin)
      this.stopAlarm();
    const alarm = this.net.getLinkedAlarm(node);
    if (alarm != null)
      this.startAlarm(alarm);
  }

  startAlarm(node) {
    if (this.alarmTimer != null) return;
    let d = ALARM_DURATION;
    if (this.net.isShielded(node)) d += ALARM_DURATION;
    if (this.gameLevel >= 9) d += Math.floor(ALARM_DURATION * 0.5);
    this.alarmOrigin = node;
    this.alarmTimer = d + 1;
  }

  stopAlarm() {
    this.playSound('alarm_01');
    Manager.delay(() => this.bigLog(Lang.get.AlarmStop, true, 60), DateTools.seconds(1));
    this.alarmOrigin = null;
    this.alarmTimer = null;
  }

  onAlarmEnd() {
    this.stopGame();
    this.playSound('alarm_02');
    this.playSound('corrupt_02');
    this.popUp(Lang.get.AlarmEnd);
  }

  onTimeOut() {
    this.stopGame();
    this.popUp(Lang.get.TimeOut);
  }

  onDeath() {
    this.disconnectFS(true);
    Progress.cancel();
    this.popUp(Lang.get.YouAreDead);
  }

  onTick() {
    this.tick++;
    this.vman.onTick(this.tick);
    if (this.tick % 5 === 0 && this.hasChipset(ChipsetsXml.get.regen))
      if (this.mana < this.manaTotal) {
        this.mana++;
        this.updateBars();
      }
    if (this.tick % 4 === 0 && this.hasChipset(ChipsetsXml.get.smana))
      this.damage(1, false);
    if (this.alarmTimer != null && !this.fl_busted) {
      if (this.alarmTimer % 10 === 0) {
        this.bigLog(Lang.fmt.AlarmStatus({ _n: this.alarmTimer }), false, 60);
        if (this.alarmTimer === ALARM_DURATION)
          this.playSound('alarm_01');
        this.playSound('alarm_02');
      }
      this.net.bleep(this.alarmOrigin);
      this.alarmTimer--;
      if (this.alarmTimer <= 0)
        this.onAlarmEnd();
    }
  }

  isDisabled() {
    return this.fl_end || this.fl_busted || this.life <= 0 || this.mana <= 0;
  }

  getDisableReason() {
    if (this.fl_busted) return Lang.get.CantConnectWhenBusted;
    if (this.life <= 0) return Lang.get.CantConnectWhenDead;
    if (this.mana <= 0) return Lang.get.CantConnectWhenOOM;
    return '';
  }

  stripLines(str, n) {
    const lines = str.split('\n');
    while (lines.length > n) lines.shift();
    return lines.join('\n');
  }

  binary(n) {
    let str = '';
    for (let i = 0; i < n; i++) str += '' + random(10);
    return str;
  }

  normFact(f, max) { return Math.min(1, f / max); }
  factBetween(f, a, b) { return Math.min(1, Math.max(0, f - a) / (b - a)); }

  // *** UPDATES

  updateAnims() {
    for (const a of this.animList) {
      if (a.mc._name == null) {
        a.kill = true;
        continue;
      }
      let cpt;
      if (a.t == null) {
        cpt = Progress.get();
      } else {
        a.t += a.spd * this.dspeed;
        if (a.t > 1) a.t = 1;
        cpt = a.t;
      }
      if (!a.kill && cpt >= 0) {
        switch (a.type) {
          case 'A_PlayFrames':
            a.mc.gotoAndStop(Math.floor(cpt * a.mc._totalframes));
            break;
          case 'A_FadeIn':
            a.mc._alpha = 100 * cpt;
            break;
          case 'A_FadeOut':
            a.mc._alpha = 100 * (1 - cpt);
            break;
          case 'A_BlurIn':
            a.mc._alpha = 100 * this.normFact(cpt, 0.4);
            a.mc.filters = [BlurFilter(16 * (1 - cpt), 16 * (1 - cpt))];
            break;
          case 'A_FadeRemove':
            a.mc._alpha = 100 * (1 - cpt);
            if (cpt >= 1) a.mc.removeMovieClip();
            break;
          case 'A_Text':
            a.mc.field.text = a.txt.substr(0, Math.floor(a.txt.length * cpt));
            if (cpt < 1) a.mc.field.text += '_';
            break;
          case 'A_HtmlText':
            a.mc.field.htmlText = a.txt.substr(0, Math.floor(a.txt.length * cpt));
            if (cpt < 1) a.mc.field.htmlText += '_';
            break;
          case 'A_EraseText':
            a.mc.field.text = a.txt.substr(0, Math.floor(a.txt.length * (1 - cpt)));
            if (cpt < 1) a.mc.field.text += '_';
            else a.mc.field.text = '';
            break;
          case 'A_Decrypt': {
            const str = a.mc.field.text;
            if (str.indexOf('*') >= 0 && random(100) < 65) {
              let n = -1;
              do { n = random(str.length); } while (str.charAt(n) !== '*');
              a.mc.field.text = str.substr(0, n) + a.txt.charAt(n) + str.substr(n + 1);
            }
            if (a.mc.field.text.indexOf('*') < 0) cpt = 1;
            if (cpt >= 1) {
              this.startAnim('A_Blink', a.mc);
              a.mc.field.text = a.txt;
            }
            break;
          }
          case 'A_Shake': {
            const cpt2 = this.normFact(cpt, 0.2);
            if (cpt2 < 1) {
              a.mc._x = a.tx + (1 - cpt2) * (2 + random(2)) * (random(2) * 2 - 1);
              a.mc._y = a.ty + (1 - cpt2) * (2 + random(2)) * (random(2) * 2 - 1);
            } else {
              a.kill = true;
            }
            break;
          }
          case 'A_Move':
            if (a.tx != null)
              a.mc._x = Math.floor(a.tx + (1 - this.normFact(cpt, 0.2)) * (a.x - a.tx));
            if (a.ty != null)
              a.mc._y = Math.floor(a.ty + (1 - this.normFact(cpt, 0.2)) * (a.y - a.ty));
            break;
          case 'A_Delete': {
            a.mc.gotoAndStop(Math.floor((1 - this.normFact(cpt, 0.8)) * a.mc._totalframes));
            const cpt2 = this.factBetween(cpt, 0.7, 1);
            a.mc.filters = [BlurFilter(cpt2 * 64, cpt2 * 8)];
            a.mc._alpha = 100 * (1 - this.factBetween(cpt, 0.8, 1));
            if (cpt >= 1) a.mc._visible = false;
            break;
          }
          case 'A_Blink':
            a.mc.filters = [GlowFilter(0xffffff, 1 - this.factBetween(cpt, 0.5, 1), (1 - cpt) * 7, (1 - cpt) * 7, 1, 1, true)];
            break;
          case 'A_StrongBlink':
            a.mc.filters = [GlowFilter(0xffffff, 1 - this.factBetween(cpt, 0.3, 1), 3, 3, 10)];
            break;
          case 'A_Auth': {
            if (random(2) === 0)
              a.mc.field.text += this.binary(30) + '\n';
            if (cpt >= 1) {
              a.mc.field.text += '_________________\nACCESS GRANTED :-)\n';
              this.startAnim('A_FadeRemove', a.mc, null, -2);
              TD.texts.set('user', this.fs.owner);
              this.popUp(TD.texts.get('welcome'));
            }
            a.mc.field.text = this.stripLines(a.mc.field.text, 8);
            break;
          }
          case 'A_Connect': {
            if (cpt >= 0.4 && random(7) === 0) {
              if (a.data === -1) {
                a.mc.field.text += TD.texts.get('error') + '\n';
              } else {
                TD.texts.set('file', TD.fsNames.get('file.lib'));
                a.mc.field.text += TD.texts.get('connecting') + '\n';
              }
            }
            if (cpt >= 1) {
              a.mc.field.text += 'Connected !\n';
              this.startAnim('A_FadeRemove', a.mc);
            }
            a.mc.field.text = this.stripLines(a.mc.field.text, 8);
            break;
          }
          case 'A_BubbleIn': {
            if (!a.mc._visible) a.mc._visible = true;
            a.mc._alpha = this.normFact(cpt, 0.2) * 100;
            a.mc._yscale = 5 + this.factBetween(cpt, 0.2, 0.6) * 95;
            const cpt2 = 1 - this.factBetween(cpt, 0.4, 1);
            a.mc.filters = [BlurFilter(32 * cpt2, 2 * cpt2)];
            break;
          }
          case 'A_Bump':
            a.mc._y += a.data;
            a.data += 3.5;
            if (a.mc._y >= a.ty) a.kill = true;
            break;
          case 'A_MenuIn':
            a.mc._alpha = 100 * cpt;
            if (a.mc._x < a.tx)
              a.mc._x = Math.floor(a.tx + (1 - this.normFact(cpt, 0.6)) * (a.x - a.tx));
            break;
        }
        if (cpt >= 1) a.kill = true;
      }
    }

    let i = 0;
    while (i < this.animList.length) {
      if (this.animList[i].kill) {
        this.endAnim(this.animList[i]);
        this.animList.splice(i, 1);
      } else {
        i++;
      }
    }
  }

  updateFx() {
    let i = 0;
    while (i < this.fxList.length) {
      const fx = this.fxList[i];
      fx.mc._x = fx.mc._x + fx.dx * Timer.tmod;
      fx.mc._y = fx.mc._y + fx.dy * Timer.tmod;
      fx.dx += fx.gx * Timer.tmod;
      fx.dy += fx.gy * Timer.tmod;
      fx.timer += Timer.tmod;

      let fl_kill = false;
      switch (fx.type) {
        case 'AFX_PopUp':
          if (fx.timer >= Data.SECONDS(1)) fx.mc._alpha -= Timer.tmod * 4;
          fl_kill = fx.mc._alpha <= 0;
          break;
        case 'AFX_Binary':
          fx.data += 0.2;
          fx.mc._xscale = Math.cos(fx.data) * 100;
          if (fx.timer >= Data.SECONDS(1)) fx.mc._alpha -= Timer.tmod * 4;
          fl_kill = fx.mc._alpha <= 0;
          break;
        case 'AFX_PlayFrames':
          if (fx.mc.smc) {
            fl_kill = fx.mc.smc._currentframe === fx.mc.smc._totalframes;
            fx.mc.smc.nextFrame();
          } else {
            fl_kill = fx.mc._currentframe === fx.mc._totalframes;
            fx.mc.nextFrame();
          }
          break;
        case 'AFX_Spark':
          if (fx.timer >= Data.SECONDS(2)) fx.mc._alpha -= Timer.tmod * 4;
          fl_kill = fx.mc._alpha <= 0;
          break;
      }
      if (fl_kill) {
        fx.mc.removeMovieClip();
        this.fxList.splice(i, 1);
      } else {
        i++;
      }
    }
  }

  updateCinematics() {
    for (const mc of [...this.cineList]) {
      if (mc._currentframe === 1 && mc._alpha < 100) {
        mc._alpha += Timer.tmod * 6;
        if (mc._alpha > 100) mc._alpha = 100;
        continue;
      }
      mc.nextFrame();
      if (mc._currentframe === mc._totalframes) {
        mc._alpha -= Timer.tmod * 3;
        if (mc._alpha <= 0) {
          mc.removeMovieClip();
          this.cineList.splice(this.cineList.indexOf(mc), 1);
        }
      }
    }
  }

  updateLog() {
    this.logMC._x = random(20);
    if (this.logMC._y > 0) this.logMC._y--;
    let n = 0;
    for (const l of [...this.logLines].reverse()) {
      l.mc._x = 16;
      l.mc._y = Data.HEI - 20 - n * 16;
      if (this.fl_leet) l.mc._y -= 20;
      if (l.mc._alpha > l.ta) {
        l.mc._alpha -= Timer.tmod * 2;
        if (l.mc._alpha < l.ta) l.mc._alpha = l.ta;
      }
      if (l.mc._alpha <= 0) {
        l.mc.removeMovieClip();
        this.logLines.splice(this.logLines.indexOf(l), 1);
      }
      n++;
    }
  }

  updateBubble() {
    const bmc = this.bmc;
    const xoff = 5, yoff = -10;
    const xm = Stage._xmouse;
    const ym = Stage._ymouse;
    const rwid = bmc._width * (1 / (bmc._xscale / 100));
    const rhei = bmc._height * (1 / (bmc._yscale / 100));

    bmc._x = Math.floor(xm - rwid * 0.5) + xoff;
    bmc._y = Math.floor(ym - 5 - rhei * 0.5) + yoff;

    if (bmc._x + rwid >= Data.WID - 30) bmc._x = Data.WID - rwid - 30;
    if (bmc._x <= 10) bmc._x = 10;
    if (ym <= 50 && bmc._y - rhei * 0.5 <= 50) bmc._y = 48 + rhei * 0.5;
    if (bmc._y - rhei * 0.5 <= 0) bmc._y = rhei * 0.5;
    bmc._x = Math.floor(bmc._x);
    bmc._y = Math.floor(bmc._y);
  }

  updateTimer() {
    if (!MissionGen.hasTimer(this.mdata)) return;
    this.gtimerMC._alpha = Progress.isRunning() ? 30 : 100;

    if (this.fl_end) {
      this.gtimerMC.field.text = '--:--';
      return;
    }

    let t = this.getRemainingTime();
    if (t < 0) {
      if (!this.fl_busted) this.onTimeOut();
      t = 0;
    }
    const tdata = DateTools.parse(t);
    if (this.lastTimer.seconds !== tdata.seconds) {
      this.onTick();
      const str = tdata.minutes + ':' + Data.leadingZeros(tdata.seconds);
      this.gtimerMC.field.text = str;
      if (this.lastTimer.minutes !== tdata.minutes) {
        this.startAnim('A_Blink', this.gtimerMC).spd *= 0.6;
        const a = this.startAnim('A_EraseText', this.gtimerMC);
        a.spd *= 4;
        a.cb = () => { this.startAnim('A_Text', this.gtimerMC, str).spd *= 4; };
      }
      this.lastTimer = tdata;
    }
  }

  updateBars() {
    if (!this.lifeBar) return;
    this.lifeBar.smc._xscale = 100 * this.life / this.lifeTotal;
    this.manaBar.smc._xscale = 100 * this.mana / this.manaTotal;
    if (this.comboMc) this.comboMc.removeMovieClip();
    this.comboMc = Manager.DM.empty(Data.DP_TOP);
    this.bubble(this.lifeBar, Lang.fmt.Tooltip_Life({ _n: this.life, _total: this.lifeTotal }), null, -1.5);
    this.bubble(this.manaBar, Lang.fmt.Tooltip_Mana({ _n: this.mana, _total: this.manaTotal }), null, -1.5);

    if (this.hasEffect('UE_Combo')) {
      const n = this.countEffect('UE_Combo');
      for (let i = 0; i < n; i++) {
        const mc = this.comboMc.attachMovie('combo', 'combo_' + Data.UNIQ, Data.UNIQ++);
        mc._x = this.lifeBar._x - 7;
        mc._y = this.lifeBar._y + 2 + 6 * i;
      }
      this.comboMc.filters = [GlowFilter(0x444d5d, 1, 4, 4, 10)];
      this.bubble(this.comboMc, Lang.fmt.Tooltip_Combo({ _n: n, _total: this.maxCombo }), null, -1.5);
    }
  }

  updateSoundAnims() {
    for (const sa of [...this.soundAnims]) {
      const sound = sa.s.data;
      const v = sa.current + sa.dir;
      let fl_done = false;
      if (sa.dir < 0 && v <= sa.target) fl_done = true;
      if (sa.dir > 0 && v >= sa.target) fl_done = true;
      sa.current = v;
      sound.setVolume(v);
      if (fl_done) this.stopSoundAnim(sa);
    }
  }

  update() {
    this.fpsAvg = (this.fpsAvg + Timer.fps()) * 0.5;
    const stack = this.nextStack;
    this.nextStack = [];
    for (const fn of stack) fn();

    this.updateSoundAnims();

    if (this.forcedCaret != null && this.ffield != null) {
      this.focus(this.forcedCaret);
      this.forcedCaret = null;
    }

    Progress.update();

    if (this.fl_generated) {
      if (this.fs != null) this.fs.update();
      this.updateLog();
      this.updateTimer();
    }
    for (const a of [...this.apps]) a.update();
    if (this.net) this.net.update();
    if (this.dock) this.dock.update();

    if (this.vman) this.vman.onEndTurn();
    if (this.avman) this.avman.onEndTurn();

    // Flood de l'écran de boot. Il tire ses lignes avec un générateur À LUI :
    // tiré du flux partagé de TD, il décalait aléatoirement (random non semé +
    // nombre de frames) les tirages de la génération du réseau en cours — les
    // contenus écrits depuis ce flux (global.pass, cible de mission, routes)
    // devenaient irreproductibles côté serveur. Visuellement rien ne change.
    if (this.bootRand == null) this.bootRand = Data.newRandSeed(this.seed + 777);
    if (this.bootCooldown > 0) this.bootCooldown--;
    if (this.loadingSteps <= 0 && this.boot._name != null && !this.hasAnim(this.boot)
      && random(100) < 80 && this.bootCooldown <= 0 && TD.texts) {
      let str = this.boot.field2.text;
      str += ' ' + TD.texts.get('bootResult', this.bootRand) + '\n' + TD.texts.get('bootLine', this.bootRand);
      str = this.stripLines(str, 11);
      this.boot.field2.text = str;
      this.playSound('single_04');
      this.bootCooldown = 4;
    }

    this.updateAnims();
    this.updateFx();
    this.updateCinematics();

    if (this.bmc && this.bmc._name != null)
      this.updateBubble();

    if (this.ffield != null) {
      if (Selection.getFocus() !== this.ffield)
        this.focus();
      this.caretIdx = Selection.getCaretIndex();
    }

    if (this.fs != null && this.life === 0)
      this.onDeath();
    if (Tutorial.at(Tutorial.get.first, 'mana'))
      Tutorial.point(Manager.DM, this.manaBar._x + this.manaBar._width * 0.5 - 50, this.manaBar._y, -30);
    if (Tutorial.at(Tutorial.get.second, 'life'))
      Tutorial.point(Manager.DM, this.lifeBar._x + this.lifeBar._width * 0.5 - 50, this.lifeBar._y, -50);
    if (Tutorial.at(Tutorial.get.first, 'briefing'))
      Tutorial.point(Manager.DM, Data.WID * 0.5, Data.HEI);
    if (Tutorial.at(Tutorial.get.second, 'showLog2'))
      Tutorial.point(Manager.DM, this.moreLog._x + 16, this.moreLog._y, 30);
  }
}

function getTutorial(mdata) {
  switch (mdata._type.t) {
    case 'MTutorial': return Tutorial.get.first;
    case 'MTutorialDelete': return Tutorial.get.second;
    case 'MTutorialBypass': return Tutorial.get.third;
    default: return null;
  }
}
