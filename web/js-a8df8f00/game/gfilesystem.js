// GFileSystem.hx — systèmes de fichiers des machines du réseau
import { Data, DateTools } from './data.js';
import { Timer, Mouse, GlowFilter, DepthManager, random } from './engine.js';
import { TD, Lang, PatternXml } from './textdata.js';
import { AntivirusXml, VirusXml, ValuablesXml } from './xmldata.js';
import { Manager } from './manager.js';
import { Tutorial } from './tutorial.js';
import { FSNode } from './fsnode.js';
import { MissionGen } from './missiongen.js';

export class GFileSystem {
  static SCROLL_SPEED = 0.2;
  static MIN_DANGER_FOR_MUSIC = 15;

  constructor(t, nt, d) {
    this.baseDiff = d;
    this.term = t;
    this.rawTree = [];
    this.tree = new Map();
    this.index = new Map();
    this.fmcList = [];
    this.users = [];
    this.uniq = 0;
    this.speed = 1;
    this.zoom = 1;
    this.stimer = 0;
    this.localSounds = [];
    this.sy = 0;
    this.sty = null;
    this.smin = 0;
    this.smax = 0;
    this.fl_fresh = true;
    this.fl_lock = false;
    this.fl_crashed = false;
    this.fl_auth = false;
    this.fl_authRecent = false;
    this.nodeType = nt;
    this.patternName = null;
    this.owner = null;
    this.name = null;
    this.mpass = null;
    this.curFolder = null;
    this.target = null;
    this.tmc = null;
    this.scroller = null;
    this.sdm = null;
    this.bg = null;
    this.title = null;
    this.sub = null;
    this.wallL = null;
    this.wallR = null;
    this.wpaper = null;
    this.scrollPrev = null;
    this.scrollNext = null;
    this.exitIcon = null;
    this.ml = {};
    this.matrix = [];
    for (let x = 0; x < Data.MATRIX_WID; x++) this.matrix[x] = [];
  }

  toString() {
    return this.name + ' seed=' + this.seed + ' crash=' + this.fl_crashed + ' corrupt=' + this.fl_auth;
  }
  canConnect() { return this.patternName != null && this.patternName !== ''; }
  setSeed(s) { this.seed = s; }
  setUsers(list) { this.users = list; this.owner = list[0]; }
  lock() { this.fl_lock = true; }
  unlock() { this.fl_lock = false; }
  debug() { return this.name + ' (' + this.patternName + ')'; }

  // *** SONS
  startLocalLoop(id) {
    this.term.startLoop(id);
    this.localSounds.push(id);
  }
  stopLocalLoops() {
    for (const id of this.localSounds) this.term.stopLoop(id);
    this.localSounds = [];
  }
  getRythmes() {
    const list = [];
    for (const id of this.localSounds) {
      const s = this.term.findSound(id);
      if (s != null && s.channel === 2) list.push(s);
    }
    return list;
  }
  stopRythmes() {
    for (const id of [...this.localSounds]) {
      const s = this.term.findSound(id);
      if (s != null && s.channel === 2) {
        this.term.stopLoop(s.id);
        this.localSounds.splice(this.localSounds.indexOf(id), 1);
      }
    }
  }

  // *** GÉNÉRATION
  getSubClass(rseed, max) {
    const minLevel = 4;
    if (this.term.gameLevel <= minLevel) return 1;
    max = Math.floor(Math.min(this.term.gameLevel - minLevel + 1, max));
    return rseed.random(max) + 1;
  }

  generate(s) {
    if (this.uniq > 0) throw new Error('generate should be called once !');
    this.seed = s;
    this.initRand();
    const PATTERNS = {
      Terminal: () => '/sys_terminal_' + this.getSubClass(this.rseed, 5),
      TerminalMul: () => '/sys_multi_users',
      Printer: () => '/sys_printer',
      Gateway: () => '/sys_gate',
      Slower: () => '/sys_slower',
      Database: () => '/sys_db',
      Keypad: () => '/sys_keypad',
      Camera: () => '/sys_camera',
      CrimeDatabase: () => '/sys_crime_db',
      LockServer: () => '/sys_lock',
      LockServerLight: () => '/sys_lock_light',
      Alarm: () => '/sys_alarm',
      BigDisplay: () => '/sys_display',
      GameServer: () => '/sys_game',
      Ftp: () => '/sys_ftp',
      Tv: () => '/sys_tv',
      TutoTerm: () => '/sys_tuto',
      TutoFirewall: () => '/sys_tuto_firewall',
      Treasure: () => '/sys_treasure',
      Empty: () => null,
      TargetEmpty: () => null,
      Entrance: () => null,
    };
    this.patternName = PATTERNS[this.nodeType] ? PATTERNS[this.nodeType]() : null;
    if (!this.canConnect()) return;

    TD.setSeed(this.seed);
    TD.fsNames.set('owner', this.owner);
    this.mpass = TD.texts.get('password', this.rseed).toLowerCase();

    this.initRand();
    this.generateFolder(null, this.patternName);
    this.buildTree();
    this.name = this.getRoot().name;

    // antivirus
    this.initRand();
    this.term.avman.generate(this.rseed, this);
    this.term.avman.scan(this);

    // passwords
    if (this.term.gameLevel >= 5) {
      this.lockFoldersWithPasswords(this.rseed.random(10));
      this.initRand();
      this.hidePasswords();
    }

    // fichiers réservés aux hauts niveaux
    this.highLevelFiles('index', 2);
    this.highLevelFiles('log', 3);
    this.highLevelFiles('route', 4);
    this.buildTree();

    // packs
    this.initRand();
    if (this.nodeType === 'Treasure' || (this.rseed.random(100) < 75 && !MissionGen.isTutorial(this.term.mdata)))
      this.fillPackFiles('E_PackMana', this.rseed.random(30) + 20 * this.term.gameLevel);

    // cryptage
    this.initRand();
    this.encodeFiles('global.pass', this.rseed.random(2) + 1);
    if (this.term.gameLevel >= 6)
      this.encodeFiles('file.pass', this.rseed.random(3) + 1);
    else
      this.encodeFiles('file.pass', this.rseed.random(2));
    this.encodeFiles('antivir.index', 1 + this.rseed.random(2));
    this.encodeFiles('file.route', this.rseed.random(2));
    if (this.term.gameLevel >= 6)
      this.encodeFiles('file.control', this.rseed.random(3));
    else if (this.term.gameLevel >= 3)
      this.encodeFiles('file.control', this.rseed.random(2));
    const genc = this.rseed.random(3);
    this.encodeFiles('inv.game', genc);
    this.encodeFiles('stats.game', genc);
    this.encodeFiles('gold.game', genc);

    this.cleanUp();
    this.buildTree();
    this.applyNameUnicity();
    this.fillIndexes();
    this.initRand();

    // effets
    this.term.avman.applyEffects(this);
    const d = this.getFilesByKey('file.guardian').length;
    if (d > 0)
      for (const f of this.getFilesByKey('file.core'))
        f.addEffect('E_CShield', d, d);
  }

  cleanUp() {
    this.rawTree = this.rawTree.filter(f => f.av !== AntivirusXml.get.avslot)
      .filter(f => !(f.key === 'file.pass' && f.content == null));
  }

  initRand() { this.rseed = Data.newRandSeed(this.seed); }

  generateFolder(parent, pname, depth = 0) {
    if (pname === '/programs' && MissionGen.isTutorial(this.term.mdata)) return;
    const folder = this.generateFile(parent, pname);
    folder.fl_folder = true;
    folder.sortIndex = this.rseed.random(500);
    folder.updateInfos();
    let p = null;
    try { p = TD.patterns.getContent(pname); } catch (e) { p = null; }
    if (p != null) {
      for (const key of p.folders) {
        const n = PatternXml.getCount(this.rseed, key);
        for (let i = 0; i < n; i++)
          this.generateFolder(folder, PatternXml.cleanUpKey(key), depth + 1);
      }
      for (const key of p.files) {
        const n = PatternXml.getCount(this.rseed, key);
        for (let i = 0; i < n; i++)
          this.generateFile(folder, PatternXml.cleanUpKey(key));
      }
    }
    return folder;
  }

  generateFile(parent, key) {
    const file = new FSNode(this.term, this, parent, key);
    file.id = this.uniq;
    file.sortIndex = 1000 + this.rseed.random(500);
    file.seed = this.uniq + this.seed;
    if (file.key === 'crime.data') {
      file.setOwner(TD.names.get('username'));
      file.name = file.getOwner() + '.data';
    } else {
      file.setOwner(this.owner);
    }
    file.updateInfos();
    this.uniq++;
    this.rawTree.push(file);
    return file;
  }

  fillPackFiles(e, total) {
    if (total <= 0) return;
    let list = this.getFilesByExt(null, 'pack').filter(f => f.content == null);
    if (list.length === 0) return;
    let n = Math.floor(Math.min(3, this.rseed.random(list.length) + 2));
    if (total < 50 && n > 1) n = 1;
    if (total < 60 && n > 2) n = 2;
    const spreadList = Data.spread(this.seed, total, n, 0, 10, 25);
    while (spreadList.length > 0) {
      const sum = spreadList.splice(0, 1)[0];
      const pack = list.splice(this.rseed.random(list.length), 1)[0];
      if (!pack) break;
      pack.addEffect(e);
      pack.content = String(sum);
    }
  }

  spreadMoney(total) {
    if (!this.canConnect()) return;
    const list = this.getFilesByExt(null, 'pack').filter(f => f.content == null);
    if (list.length === 0) return;
    const spread = this.divideInBills(total, list.length, ValuablesXml.getValues());
    while (spread.length > list.length) spread.shift();
    for (const f of list) {
      if (spread.length === 0) break;
      f.addEffect('E_PackMoney');
      f.content = String(spread.pop());
    }
  }

  cleanUpPacks() {
    this.rawTree = this.rawTree.filter(f => !(f.key === 'file.pack' && f.content == null));
    this.buildTree();
  }

  divideInBills(total, piles, bills) {
    if (piles <= 0) return [];
    if (bills.length === 0) return [];
    bills.sort((a, b) => a - b);
    total = Math.floor(total / bills[0]) * bills[0];
    let list = [];
    let i = bills.length - 1;
    while (i >= 0 && total > 0) {
      if (bills[i] <= total) {
        total -= bills[i];
        list.push(bills[i]);
      } else i--;
    }
    list.sort((a, b) => a - b);
    if (piles > list.length) {
      const highest = list[list.length - 1];
      const newBills = bills.filter(n => n < highest);
      if (newBills.length > 0) {
        const broken = this.divideInBills(highest, piles - list.length + 1, newBills);
        if (broken.length > 0) {
          list.pop();
          list = broken.concat(list);
          list.sort((a, b) => a - b);
        }
      }
    }
    return list;
  }

  fillRouteFiles(neig) {
    if (!this.canConnect()) return;
    if (neig.length === 0) {
      for (const f of this.getFilesByKey('file.route'))
        f.content = TD.texts.get('noRoute');
    } else {
      const neigNames = [];
      for (const n of neig) {
        TD.texts.set('ip', n.ip);
        if (n.type === 'Entrance') TD.texts.set('sysName', Lang.get.EntranceName);
        else TD.texts.set('sysName', n.system.name);
        neigNames.push(TD.texts.get('routeEntry'));
      }
      TD.texts.set('route', neigNames.join('||'));
      for (const f of this.getFilesByKey('file.route'))
        f.content = TD.texts.get('route');
    }
  }

  fillIndexes() {
    const names = [];
    for (const [k, files] of this.term.avman.fast)
      for (const f of files)
        if (f.av !== AntivirusXml.get.avslot) {
          TD.texts.set('path', f.getPathString());
          TD.texts.set('name', f.name.toLowerCase());
          names.push(TD.texts.get('indexEntry'));
        }
    const c = names.join('\n');
    for (const f of this.getFilesByKey('antivir.index'))
      f.content = c;
  }

  highLevelFiles(ext, l) {
    if (this.term.gameLevel >= l) return;
    this.rawTree = this.rawTree.filter(f => !f.hasKeyExt(ext));
  }

  encodeFiles(k, l) {
    if (this.term.gameLevel <= 4) return;
    if (l === 0) return;
    for (const f of this.getFilesByKey(k))
      f.addEffect('E_Encoded', l);
  }

  hidePasswordInFile(pf) {
    TD.texts.set('pass', this.mpass);
    if (pf.ext('mail')) {
      pf.forceMail(TD.texts.get('SysAdmin'), TD.texts.get('passwordMail'));
    } else {
      const o = this.owner != null ? this.owner : TD.texts.get('sysadmin');
      TD.texts.set('user', o);
      pf.name = TD.fsNames.get('file.pass');
      pf.content = TD.texts.get('passwordDoc');
      pf.key = 'file.pass';
    }
  }

  canHostPassword(file, avFile) {
    if (file.fl_target) return false;
    let p = file.parent;
    while (p != null) {
      if (p.password != null) return false;
      p = p.parent;
    }
    return true;
  }

  lockFoldersWithPasswords(n) {
    if (MissionGen.isTutorial(this.term.mdata)) return;
    if (n <= 0) return;
    const pool = this.getFolders().filter(f => f.parent != null && f.key !== '/program');
    if (pool.length <= 3 && this.rseed.random(100) < 60) return;
    while (n > 0 && pool.length > 0) {
      const f = pool[this.rseed.random(pool.length)];
      f.password = this.mpass;
      n--;
    }
  }

  hidePasswordByKey(k, avFile) {
    const all = this.getFilesByKey(k);
    const pool = [];
    for (const f of all)
      if (this.canHostPassword(f, avFile)) pool.push(f);
    if (pool.length === 0) return false;
    const pf = pool[this.rseed.random(pool.length)];
    this.hidePasswordInFile(pf);
    return true;
  }

  hidePasswords() {
    const list = this.rawTree.filter(f => f.password != null);
    if (list.length <= 0) return;
    const n = this.rseed.random(list.length) + 1;
    for (let i = 0; i < n; i++) {
      const file = list.pop();
      TD.texts.set('content', this.mpass);
      const possibleKeys = (this.nodeType === 'TerminalMul' || this.term.gameLevel <= 4)
        ? ['file.pass', 'file.data']
        : ['file.doc', 'file.mail', 'file.pass', 'file.data'];
      let fl_done = false;
      while (!fl_done && possibleKeys.length > 0) {
        const key = possibleKeys.splice(this.rseed.random(possibleKeys.length), 1)[0];
        if (this.hidePasswordByKey(key, file)) fl_done = true;
      }
      if (!fl_done && possibleKeys.length === 0) {
        const root = this.getRoot();
        this.generateFolder(root, '/pass', root.depth);
        fl_done = this.hidePasswordByKey('file.pass', file);
        this.buildTree();
      }
      if (fl_done) break;
    }
  }

  buildTree() {
    this.tree = new Map();
    this.index = new Map();
    for (const f of this.rawTree) {
      const key = f.parent == null ? -1 : f.parent.id;
      if (!this.tree.has(key)) this.tree.set(key, []);
      this.tree.get(key).push(f);
      if (f.ext('log')) this.addIndex(f);
    }
  }

  addIndex(f) {
    const ext = f.name.split('.')[1];
    if (ext == null) throw new Error("can't index file " + f.name);
    if (!this.index.has(ext)) this.index.set(ext, []);
    this.index.get(ext).push(f);
  }

  getFolderFiles(parent) {
    return this.tree.get(parent == null ? -1 : parent.id) || [];
  }
  getFolders() { return this.rawTree.filter(f => f.fl_folder); }

  applyNameUnicity() {
    for (const f of this.rawTree)
      while (!this.checkUnicity(f))
        f.generateName();
  }

  // *** MISSIONS

  uploadFile(parent, key) {
    if (parent == null) parent = this.curFolder;
    let rep = null;
    for (let i = 0; i < this.rawTree.length; i++) {
      const f = this.rawTree[i];
      if (f.parent === parent && f.fl_deleted) {
        rep = f;
        f.detach();
        this.rawTree.splice(i, 1);
        break;
      }
    }
    const f = this.generateFile(parent, key);
    if (rep == null) f.sortIndex = 2000 + Data.UNIQ++;
    else f.sortIndex = rep.sortIndex;
    this.buildTree();
    this.attachFolder(this.curFolder, false);
    this.term.addIconRain(this.sdm, null, 75, f.mc);
    return f;
  }

  forceFolder(parentKey, parent, pname) {
    if (parent == null) parent = this.getRoot();
    if (parentKey != null) {
      const list = this.rawTree.filter(f => f.fl_folder && f.key === parentKey);
      if (list.length <= 0) throw new Error('forceFolder failed : ' + parentKey);
      parent = list[this.rseed.random(list.length)];
    }
    this.generateFolder(parent, pname, parent.depth);
    this.buildTree();
  }

  forceFiles(parentKey, parent, pname, n = 1) {
    if (n <= 0) return;
    if (parent == null) parent = this.getRoot();
    if (parentKey != null) {
      const list = this.rawTree.filter(f => f.fl_folder && f.key === parentKey);
      if (list.length <= 0) throw new Error('forceFiles failed : ' + parentKey);
      parent = list[this.rseed.random(list.length)];
    }
    for (let i = 0; i < n; i++)
      this.generateFile(parent, pname);
    this.buildTree();
  }

  getOneFolder(pname) {
    const list = this.rawTree.filter(f => f.fl_folder && f.key === pname);
    if (list.length <= 0) throw new Error("can't find folder : " + pname);
    return list[this.rseed.random(list.length)];
  }

  getOneFile(key) {
    const list = this.getFilesByKey(key);
    return list[this.rseed.random(list.length)];
  }

  replaceFile(fname, owner, fl_target = true) {
    const ext = fname.split('.')[1];
    const list = this.getFilesByExt(null, ext);
    const f = list[this.rseed.random(list.length)];
    f.name = fname;
    if (owner != null) f.setOwner(owner);
    if (fl_target) f.fl_target = true;
    f.updateInfos();
    return f;
  }

  replaceFileByKey(k, fname, owner, fl_target = true) {
    const list = this.getFilesByKey(k);
    const f = list[this.rseed.random(list.length)];
    f.name = fname;
    if (owner != null) f.setOwner(owner);
    if (fl_target) f.fl_target = true;
    f.updateInfos();
    return f;
  }

  forceRootName(name) {
    const root = this.getRoot();
    root.name = name;
    this.name = name;
  }

  getTargetFiles(ext, fl_alsoDeleted = false) {
    const list = [];
    for (const f of this.rawTree)
      if ((fl_alsoDeleted && f.fl_deleted) || !f.fl_deleted)
        if (f.fl_target && (ext == null || f.ext(ext))) list.push(f);
    return list;
  }

  getFilesByEffect(e) {
    return this.rawTree.filter(f => !f.fl_deleted && f.hasEffect(e));
  }
  countTargetFiles(ext) { return this.getTargetFiles(ext).length; }

  reboot() { this.term.disconnectFS(); }

  crash() {
    const term = this.term;
    if (!this.fl_auth) term.kills++;
    term.onNodeStatusChanged(term.net.curNode);
    term.playSound('explode_05');
    this.fl_crashed = true;
    const node = term.net.curNode;
    if (node && node.mc) {
      const n1 = random(15) + 10;
      for (let i = 0; i < n1; i++)
        term.addFx(term.net.sdm, null, 'AFX_Binary', 'fx_binary', node.mc._x, node.mc._y);
      const n2 = random(5) + 5;
      for (let i = 0; i < n2; i++)
        term.addFx(term.net.sdm, null, 'AFX_PlayFrames', 'fx_glight', node.mc._x, node.mc._y);
      term.addFx(term.net.sdm, null, 'AFX_PlayFrames', 'fx_explosion', node.mc._x, node.mc._y);
    }
    this.fl_authRecent = false;
    term.bigLog(Lang.get.Crashed);
    term.disconnectFS();
    Tutorial.play(Tutorial.get.first, 'crashed');
    Tutorial.play(Tutorial.get.third, 'bypassed');
    term.winGoal('crash');
  }

  corrupt() {
    const term = this.term;
    if (!this.fl_auth) term.kills++;
    term.onNodeStatusChanged(term.net.curNode);
    term.playSound('corrupt_02');
    this.fl_auth = true;
    this.fl_authRecent = true;
    if (this.sub) term.startAnim('A_Text', this.sub, TD.texts.get('gotcha'));
    term.bigLog(Lang.get.Corrupted);
    this.updateBg();
    term.winGoal('corrup');
  }

  // *** DIVERS

  requiresMusic() {
    if (MissionGen.isTutorial(this.term.mdata)) return false;
    if (this.term.avman.countDanger() <= GFileSystem.MIN_DANGER_FOR_MUSIC) return false;
    return ['Gateway', 'Slower', 'Database', 'CrimeDatabase', 'LockServer', 'TutoFirewall'].includes(this.nodeType);
  }

  checkUnicity(node) {
    for (const f of this.rawTree)
      if (f.parent === node.parent && f !== node && f.name === node.name)
        return false;
    return true;
  }

  countChilds(parent, fl_countDeleted = false) {
    let n = 0;
    for (const f of this.getFolderFiles(parent))
      if (fl_countDeleted || !f.fl_deleted) n++;
    return n;
  }

  getFolderSorted(parent) {
    const list = [...this.getFolderFiles(parent)];
    list.sort((a, b) => a.sortIndex - b.sortIndex);
    return list;
  }

  getRoot() { return this.getFolderFiles(null)[0]; }
  getNode() { return this.term.net.getNodeBySys(this); }

  setTarget(file) {
    const term = this.term;
    if (file.fl_deleted) return;
    // un fichier hors du dossier affiché n'a pas de clip : rien à cibler
    if (file.mc == null || file.mc._name == null) return;
    const old = this.target;
    Manager.stopTimers();
    if (this.target != null) this.target.onLoseTarget();
    this.target = file;
    if (this.target !== old) term.playSound('single_01');

    this.target.onTarget();
    if (this.tmc == null) {
      this.tmc = this.sdm.attach('target', Data.DP_BG);
      if (term.fl_lowq) {
        this.tmc.c2._visible = false;
        this.tmc.c3._visible = false;
      } else {
        this.tmc.blendMode = 'screen';
        this.tmc.filters = [GlowFilter(0xffffff, 0.7, 12, 12, 1)];
      }
    }
    this.tmc._x = this.target.mc._x + 35;
    this.tmc._y = this.target.mc._y + 58;

    if (old !== this.target) {
      if (!term.fl_lowq) this.tmc._xscale = 175;
      this.tmc._yscale = this.tmc._xscale * 0.5;
      if (this.target.allowMatrix != null)
        term.showCMenu(this.sdm, this.target.mc._x + 35, this.target.mc._y + 58, null, [
          { label: 'hack', cb: () => term.showSystemGame(this.target) },
        ]);
    }

    if (this.target.av != null && !this.target.hasEffect('E_Masked')) {
      this.tmc.setPercentColor(100, 0xff0000);
      this.tmc._alpha = 65;
    } else {
      this.tmc.setPercentColor(100, 0xffffff);
      this.tmc._alpha = 40;
    }
    this.focus(file.mcIndex);
  }

  onChangedContent(f) {
    if (this.target === f) f.onTarget();
  }

  onCorruptControl() {
    for (const f of this.rawTree)
      if (f.key === 'file.control' && !f.hasEffect('E_Corrupt')) {
        this.term.playSound('corrupt_01');
        return;
      }
    this.corrupt();
  }

  clearTarget() {
    Manager.stopTimers();
    this.term.detachCMenu();
    if (this.tmc) this.tmc.removeMovieClip();
    this.tmc = null;
    if (this.target != null) this.target.onLoseTarget();
    this.target = null;
  }

  getFilesSorted() {
    const files = this.filterFiles(false, null, f => !f.fl_folder && f.parent === this.curFolder);
    files.sort((a, b) => a.sortIndex - b.sortIndex);
    return files;
  }

  nextTarget() {
    const files = this.getFilesSorted();
    if (files.length === 0) return;
    if (this.target == null) {
      this.setTarget(files[0]);
    } else {
      files.push(files[0]);
      let fl_found = false;
      for (const f of files) {
        if (fl_found) {
          this.clearTarget();
          this.setTarget(f);
          break;
        }
        if (f.id === this.target.id) fl_found = true;
      }
    }
  }

  prevTarget() {
    const files = this.getFilesSorted();
    if (files.length === 0) return;
    if (this.target == null) {
      this.setTarget(files[files.length - 1]);
    } else {
      files.unshift(files[files.length - 1]);
      let fl_found = false;
      let i = files.length - 1;
      while (i >= 0) {
        const f = files[i];
        if (fl_found) {
          this.clearTarget();
          this.setTarget(f);
          break;
        }
        if (f.id === this.target.id) fl_found = true;
        i--;
      }
    }
  }

  getFilesByKey(k, parent) {
    k = k.toLowerCase();
    const files = parent != null ? this.getFolderFiles(parent) : this.rawTree;
    return files.filter(f => f.key === k && !f.fl_deleted);
  }

  getFile(name) {
    if (name == null) return null;
    name = name.toLowerCase();
    for (const f of this.getFolderFiles(this.curFolder))
      if (!f.fl_deleted && f.name.toLowerCase() === name) return f;
    return null;
  }

  delete(f, a, fl_stealth = false) {
    const term = this.term;
    f.fl_deleted = true;
    f.clearEffect('E_Dot');
    if (f.hasKeyExt('log')) {
      term.playSound('bonus_01');
      term.gainTime(30);
      term.winGoal('log');
    }
    if (f.hasKeyExt('antivir')) {
      term.winGoal('av');
      if (this.getRythmes().length > 0 && !this.requiresMusic()) {
        this.stopRythmes();
        this.startLocalLoop(term.getDrone(this.seed));
      }
    }
    this.logEvent(Lang.fmt.TraceDelete({ _name: f.name }));
    if (this.target === f) this.clearTarget();
    if (a == null) term.startAnim('A_Delete', f.mc);
    term.avman.onDeleteFile(f, fl_stealth);
    term.onDeleteFile(f);
    if (this.getFilesByKey('file.core').length <= 0)
      this.crash();
    Tutorial.play(Tutorial.get.first, 'fileDestroyed');
  }

  unmaskFolder() {
    for (const f of this.getFolderFiles(this.curFolder)) {
      if (f.fl_deleted || !f.hasEffect('E_Masked')) continue;
      const a = this.term.startAnim('A_Decrypt', f.mc, f.name, -random(100) / 100);
      a.cb = () => this.onUnmask(f);
    }
  }

  onUnmask(f) {
    f.redraw();
    if (this.target === f) this.setTarget(f);
  }

  disconnect() {
    this.curFolder = null;
    this.detach();
    if (this.localSounds.length > 0)
      this.term.inheritLoop(this.localSounds.pop());
    this.stopLocalLoops();
    for (const f of this.rawTree) {
      f.clearEffect('E_Dot');
      f.clearEffect('E_DotLength');
    }
    if (this.fl_authRecent) {
      this.fl_authRecent = false;
      const node = this.term.net.curNode;
      if (node && node.mc) {
        const n = random(15) + 10;
        for (let i = 0; i < n; i++)
          this.term.addFx(this.term.net.sdm, null, 'AFX_Binary',
            random(100) < 75 ? 'fx_corrupt' : 'fx_binary', node.mc._x, node.mc._y);
      }
    }
  }

  openFolder(f, fl_stealth = false) {
    if (!fl_stealth) this.term.avman.onOpenDir();
    else this.term.log(Lang.get.Log_Stealth);
    this.clearTarget();
    this.term.dock.clearPending();
    this.attachFolder(f);
    this.term.playSound('single_03');
  }

  searchExt(parent, str) {
    return this.getMatch(parent, '.' + str).length > 0;
  }

  getMatch(parent, str) {
    str = str.toLowerCase();
    const list = [];
    for (const f of this.getFolderFiles(parent))
      if (this.matchRec(f, str)) list.push(f);
    return list;
  }

  matchRec(file, str) {
    if (file.fl_deleted) return false;
    if (file.fl_folder) {
      for (const f of this.getFolderFiles(file))
        if (this.matchRec(f, str)) return true;
      return false;
    }
    return file.name.toLowerCase().indexOf(str) >= 0;
  }

  countFilesByExt(parent, ext, fl_alsoDeleted = false) {
    return this.getFilesByExt(parent, ext, fl_alsoDeleted).length;
  }

  getFilesByExt(parent, ext, fl_alsoDeleted = false) {
    ext = ext.toLowerCase();
    const files = parent == null ? this.rawTree : this.getFolderFiles(parent);
    return files.filter(f =>
      !f.fl_folder && ((!f.fl_deleted && !fl_alsoDeleted) || fl_alsoDeleted) && f.ext(ext));
  }

  getFilesByExtRec(parent, ext, fl_alsoDeleted = false) {
    ext = ext.toLowerCase();
    const files = parent == null ? this.rawTree : this.getFolderFiles(parent);
    let list = [];
    for (const f of files) {
      if (f.fl_folder) list = list.concat(this.getFilesByExtRec(f, ext, fl_alsoDeleted));
      else if (((!f.fl_deleted && !fl_alsoDeleted) || fl_alsoDeleted) && f.ext(ext)) list.push(f);
    }
    return list;
  }

  filterFiles(fl_alsoDeleted = false, parent, filter) {
    const files = parent == null ? this.rawTree : this.getFolderFiles(parent);
    return files.filter(f => ((!fl_alsoDeleted && !f.fl_deleted) || fl_alsoDeleted) && filter(f));
  }

  highlight(f) {
    for (const mc of this.fmcList)
      if (mc.field.text === f.name) {
        const a = mc._alpha;
        mc.setPercentColor(50, 0xffaa00);
        mc._alpha = a;
        return;
      }
  }

  recursiveAddEffect(parent, e, n = 1) {
    for (const f of this.getFolderFiles(parent)) {
      if (f.fl_folder) this.recursiveAddEffect(f, e, n);
      f.addEffect(e, n);
    }
  }

  recursiveRemoveEffect(parent, e) {
    for (const f of this.getFolderFiles(parent)) {
      if (f.fl_folder) this.recursiveRemoveEffect(f, e);
      f.removeEffect(e);
    }
  }

  getDiff() {
    let d = this.baseDiff;
    const node = this.getNode();
    if (node && node.type === 'Terminal')
      d = Math.floor(Math.min(15, d));
    return d;
  }

  logEvent(str) {
    if (this.term.hasEffect('UE_Furtivity')) return;
    if (!this.index.has('log')) return;
    if (this.curFolder == null) return;   // système quitté entre-temps
    TD.texts.set('time', DateTools.format(new Date(), '%H:%M'));
    TD.texts.set('event', str);
    str = '<p>' + TD.texts.get('forcedLog') + '</p>';
    TD.texts.set('pass', this.mpass);
    let base = null;
    for (const f of this.index.get('log')) {
      if (f.fl_deleted) continue;
      if (f.content == null) {
        if (base == null)
          base = TD.texts.get('log', Data.newRandSeed(this.seed));
        f.content = base;
      }
      f.content = str + f.content;
    }
  }

  // *** AFFICHAGE

  onGotoParent() {
    if (this.curFolder.parent == null) this.onDisconnectButton();
    else this.onReleaseFolder(this.curFolder.parent);
  }

  onReleaseFolder(file) {
    this.focus(file.mcIndex);
    this.term.vman.exec(VirusXml.get.cd, file);
  }

  onReleaseFile(file) {
    const prevTarget = this.target;
    this.clearTarget();
    if (this.term.dock.needTarget()) {
      if (this.termProgressRunning()) return;
      this.term.dock.giveTarget(file);
    } else if (file !== prevTarget) {
      this.setTarget(file);
    }
  }

  termProgressRunning() {
    // import circulaire évité : Progress est global via term
    return this.term.progressIsRunning();
  }

  focus(idx) {
    if (idx == null || isNaN(idx)) idx = 0;
    if (idx > 0) idx--;
    this.stimer = 0;
    this.sty = Math.floor(idx / FSNode.ICON_BY_LINE) * 75;
    if (this.sty < this.smin) this.sty = this.smin;
    if (this.sty > this.smax) this.sty = this.smax;
    this.blinkArrows(this.sty - this.sy);
    this.updateScrollPos();
  }

  blinkArrows(delta) {
    if (delta === 0) return;
    if (this.scrollPrev && this.scrollPrev._name != null && !this.term.fl_lowq) {
      if (delta > 0) {
        if (!this.term.hasAnim(this.scrollNext, 0.7))
          this.term.startAnim('A_Blink', this.scrollNext);
      } else {
        if (!this.term.hasAnim(this.scrollPrev, 0.7))
          this.term.startAnim('A_Blink', this.scrollPrev);
      }
    }
  }

  scroll(dirY) { this.onMouseWheel(-dirY * 16); }

  onMouseWheel(delta) {
    if (this.fl_lock) return;
    this.blinkArrows(-delta);
    let d = -delta;
    d *= this.term.ls.wheelSpeed / 5;
    if (d > 0 && this.sy + d > this.smax)
      d *= 1 - Math.min(1, Math.abs(this.smax - this.sy) / 50);
    if (d < 0 && this.sy + d < this.smin)
      d *= 1 - Math.min(1, Math.abs(this.smin - this.sy) / 25);
    if (this.sty == null) this.sty = this.sy;
    this.sty += Math.round(d * 6);
    this.stimer = 0;
    this.updateScrollPos();
    this.stimer = 2;
  }

  updateScrollPos() {
    if (this.sty != null) {
      let delta = (this.sty - this.sy) * 0.1;
      if (delta > -1 && delta < 0) delta = -1;
      if (delta > 0 && delta < 1) delta = 1;
      this.sy += Math.floor(delta);
      if (Math.abs(this.sy - this.sty) <= 1) {
        this.sy = this.sty;
        this.sty = null;
      }
    }
    if (this.stimer > 0) {
      this.stimer -= Timer.tmod;
    } else {
      if (this.sy < this.smin) {
        this.sy = Math.floor(this.sy + Timer.tmod * (this.smin - this.sy) * GFileSystem.SCROLL_SPEED);
        this.sty = null;
      }
      if (this.sy > this.smax) {
        this.sy = Math.floor(this.sy + Timer.tmod * (this.smax - this.sy) * GFileSystem.SCROLL_SPEED);
        this.sty = null;
      }
      if (this.scroller) {
        this.scroller._x = 10 - this.sy;
        this.scroller._y = Math.round((30 - this.sy) * 0.5);
      }
    }
  }

  onDisconnectButton() {
    if (this.termProgressRunning()) return;
    this.term.vman.exec(VirusXml.get.exit);
  }

  detach() {
    this.fl_lock = true;
    this.clearTarget();
    this.detachFolder();
    if (this.bg) this.bg.removeMovieClip();
    if (this.title) this.title.removeMovieClip();
    if (this.wallR) this.wallR.removeMovieClip();
    if (this.wallL) this.wallL.removeMovieClip();
    if (this.sub) this.sub.removeMovieClip();
    if (this.scrollPrev) this.scrollPrev.removeMovieClip();
    if (this.scrollNext) this.scrollNext.removeMovieClip();
    if (this.scroller) this.scroller.removeMovieClip();
    Mouse.removeListener(this.ml);
    if (this.sdm) this.sdm.destroy();
    this.term.detachBubble();
  }

  attach() {
    this.detach();
    const term = this.term;

    this.bg = Manager.DM.attach('bgFS', Data.DP_FS);
    this.bg.stop();
    this.bg.blendMode = 'layer';
    this.bg.useHandCursor = false;
    this.bg.onRelease = () => {};

    this.wallR = Manager.DM.attach('wallIso', Data.DP_FS);
    this.wallR._x = 250;
    this.wallR._y = 0;
    this.wallR._xscale *= -1;

    this.scroller = Manager.DM.empty(Data.DP_FS);
    this.scroller._x = 32;
    this.sdm = new DepthManager(this.scroller);

    this.title = this.sdm.attach('title', Data.DP_TOP);
    this.title._x = 0;
    this.title._y = 5;

    this.sub = this.sdm.attach('title', Data.DP_TOP);
    this.sub._x = 10;
    this.sub._y = 85;
    this.sub._xscale = 60;
    this.sub._yscale = 60;
    this.sub._alpha = 70;

    this.attachFolder(this.getRoot());

    this.wallL = this.sdm.attach('wallIso', Data.DP_BG_ITEM);
    this.wallL._x = 380;
    this.wallL._y = 50;
    this.wallR.setPercentColor(45, 0x0);
    this.zoom = 1;
    this.ml.onMouseWheel = (d) => this.onMouseWheel(d);
    Mouse.addListener(this.ml);
    this.updateBg();

    for (const f of this.rawTree) f.displayEffects();
    this.fl_lock = false;

    this.bg.setColor(term.mdata._color, -60);
    this.wallL.setColor(term.mdata._color, -30);
    this.wallR.setColor(term.mdata._color, -50);

    Tutorial.play(Tutorial.get.first, 'showDock');
    Tutorial.play(Tutorial.get.second, 'scanner');
    this.fl_fresh = false;
  }

  connect(spd) {
    const term = this.term;
    this.speed = spd;
    term.avman.scan(this);

    term.stopLocalLoops();
    term.stopSound('modem_03');
    term.playSound('bleep_01');
    if (this.requiresMusic()) {
      this.startLocalLoop(term.getElectro(this.seed));
      this.startLocalLoop(term.getRythm(this.seed));
    } else {
      if (random(2) === 0) {
        this.startLocalLoop(term.getDrone(this.seed));
        this.startLocalLoop(term.getElectro(this.seed));
      } else {
        this.startLocalLoop(term.getElectro(this.seed));
        this.startLocalLoop(term.getDrone(this.seed));
      }
    }

    this.attach();
    term.showCmdLine();
    Manager.stopLoading();
  }

  setWallpaper(link, frame) {
    if (this.wpaper) this.wpaper.removeMovieClip();
    this.wpaper = this.wallL.smc.attachMovie(link, 'mc_' + Data.UNIQ, Data.UNIQ++);
    this.wpaper._xscale = 300;
    this.wpaper._yscale = 300;
    this.wpaper.gotoAndStop(frame);
    this.wpaper.blendMode = 'screen';
    this.wpaper._x = -this.wpaper._width * 2;
    this.wpaper._y = -this.wpaper._height;
    this.wpaper._alpha = 30;
  }

  updateBg() {
    const f = this.fl_auth ? 2 : 1;
    if (this.bg) this.bg.gotoAndStop(f);
    if (this.wallL) this.wallL.smc.gotoAndStop(f);
    if (this.wallR) this.wallR.smc.gotoAndStop(f);
    if (this.fl_auth && this.wallL)
      this.setWallpaper('sicon', 'corrupt');
  }

  detachFolder() {
    this.sty = null;
    this.stimer = 0;
    for (const mc of this.fmcList) mc.removeMovieClip();
    this.fmcList = [];
    this.term.detachBubble();
  }

  attachFolder(parent, fl_anim) {
    const term = this.term;
    if (fl_anim == null)
      fl_anim = this.curFolder == null || parent !== this.curFolder.parent;
    this.detachFolder();

    const nodes = this.getFolderSorted(parent);

    const mc = FSNode.attach(this.sdm, false);
    term.startAnim('A_FadeIn', mc);
    mc.hit.onRelease = () => this.onGotoParent();
    mc.icon.gotoAndStop(parent.parent != null ? 'parent' : 'disconnect');
    mc.icon.stop();
    mc.icon2.gotoAndStop(mc.icon._currentframe);
    this.fmcList.push(mc);
    this.exitIcon = mc;

    let i = this.fmcList.length;
    for (const f of nodes) {
      const fmc = FSNode.attach(this.sdm, fl_anim, f, i);
      if (f.fl_folder) fmc.hit.onRelease = () => this.onReleaseFolder(f);
      else fmc.hit.onRelease = () => this.onReleaseFile(f);
      i++;
      this.fmcList.push(fmc);
    }

    this.smin = 0;
    this.smax = Math.floor(90 * Math.max(0, Math.ceil(this.fmcList.length / FSNode.ICON_BY_LINE) - 2));
    Data.zsort(this.sdm, this.fmcList);

    this.curFolder = parent;
    const spam = TD.texts.get(this.fl_auth ? 'hackerSpam' : 'corpoSpam');
    this.title.field.text = this.curFolder.name;
    this.sub.field.text = spam;
    if (!term.fl_lowq) {
      term.startAnim('A_Text', this.title, this.curFolder.name);
      term.startAnim('A_Text', this.sub, spam, -3);
    }
    this.focus(0);
    this.updateBg();

    if (this.scrollPrev) this.scrollPrev.removeMovieClip();
    if (this.scrollNext) this.scrollNext.removeMovieClip();
    this.scrollPrev = this.scrollNext = null;
    if (this.fmcList.length / FSNode.ICON_BY_LINE >= 2) {
      this.scrollPrev = Manager.DM.attach('scrollArrow', Data.DP_FX);
      this.scrollPrev._x = 510;
      this.scrollPrev._y = 50;
      this.scrollPrev.onRelease = () => this.scroll(-1);
      this.scrollNext = Manager.DM.attach('scrollArrow', Data.DP_FX);
      this.scrollNext._x = this.scrollPrev._x + 30;
      this.scrollNext._y = this.scrollPrev._y + 17;
      // le retournement porte sur le clip INTERNE : le calque du dessus applique
      // l'inclinaison isométrique, l'inverser retournerait aussi la perspective
      this.scrollNext.smc.smc._xscale *= -1;
      this.scrollNext.onRelease = () => this.scroll(1);
      term.startAnim('A_FadeIn', this.scrollPrev, null, -2);
      term.startAnim('A_FadeIn', this.scrollNext, null, -2.5);
    }
  }

  updateFolder() {
    for (const f of this.getFolderFiles(this.curFolder))
      if (f != null) f.redraw();
  }

  tutorialPoint(filter, x = 35, y = 20, ang) {
    for (const f of this.getFolderFiles(this.curFolder))
      if (filter(f))
        Tutorial.point(this.sdm, f.mc._x + x, f.mc._y + y, ang);
  }

  update() {
    if (this.fl_lock) return;
    this.updateScrollPos();

    if (this.tmc && this.tmc._name != null) {
      const spd = 4;
      this.tmc.c1._rotation += spd;
      if (!this.term.fl_lowq) {
        this.tmc.c2._rotation += -spd * 1.3;
        this.tmc.c3._rotation += spd * 0.5;
      }
      if (this.tmc._xscale !== 120) {
        this.tmc._xscale += (120 - this.tmc._xscale) * 0.4;
        this.tmc._yscale = this.tmc._xscale * 0.5;
      }
    }

    const T = Tutorial;
    if (T.at(T.get.first, 'askTarget'))
      this.tutorialPoint(f => f.ext('doc'));
    if (T.at(T.get.first, 'cd'))
      this.tutorialPoint(f => f.fl_folder);
    if (T.at(T.get.first, 'core') || T.at(T.get.first, 'coreExposed'))
      this.tutorialPoint(f => f.key === 'file.core');
    if (T.at(T.get.third, 'waitKillCore')) {
      this.tutorialPoint(f => f.key === 'file.core');
      this.tutorialPoint(f => f.key === 'file.guardian');
    }
    if (T.at(T.get.first, 'shield2'))
      this.tutorialPoint(f => f.key === 'file.core', 2, 53, -55);
    if (T.at(T.get.first, 'targetGuardian'))
      this.tutorialPoint(f => f.key === 'file.guardian');
    if (T.at(T.get.second, 'scannerDone'))
      T.point(Manager.DM, Data.WID - 70, 25, -90);
    if (T.at(T.get.second, 'userProfile'))
      this.tutorialPoint(f => f.key === '/usersingle');
    if (T.at(T.get.third, 'openSys') || T.at(T.get.third, 'waitOpenSys')) {
      this.tutorialPoint(f => f.fl_folder);
      this.tutorialPoint(f => f.av != null);
    }
    if (T.at(T.get.third, 'copyFile2'))
      this.tutorialPoint(f => f.fl_target);
    if (T.at(T.get.second, 'exit1') || T.at(T.get.second, 'exit2'))
      T.point(this.sdm, this.exitIcon._x + 35, this.exitIcon._y + 20);
  }
}
