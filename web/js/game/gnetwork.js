// GNetwork.hx — le réseau (carte iso des machines)
import { Data } from './data.js';
import { Timer, GlowFilter, DropShadowFilter, DepthManager, random } from './engine.js';
import { TD, Lang } from './textdata.js';
import { VirusXml } from './xmldata.js';
import { Manager } from './manager.js';
import { Progress } from './progress.js';
import { Tutorial } from './tutorial.js';
import { GFileSystem } from './gfilesystem.js';
import { MissionGen } from './missiongen.js';

// ordre de l'enum NodeType (frames du clip "node" : enumIndex+2 au refresh)
export const NODE_TYPES = ['Empty', 'TargetEmpty', 'Entrance', 'Terminal', 'Gateway',
  'Printer', 'Slower', 'TerminalMul', 'Database', 'Keypad', 'Camera', 'CrimeDatabase',
  'LockServer', 'BigDisplay', 'GameServer', 'Ftp', 'Tv', 'TutoTerm', 'TutoFirewall',
  'LockServerLight', 'Alarm', 'Treasure'];
export function typeIndex(t) { return NODE_TYPES.indexOf(t); }

const MAX_TRIES = 200;
const SCROLL_SPEED = 0.15;
const HEXWID = 128;
const HEXHEI = 64;
const MAX_SCROLLING_SPAMS = 3;

export class GNetwork {
  constructor(t) {
    this.term = t;
    this.seed = t.mdata._seed;
    this.uniq = 0;
    this.wid = 11;
    this.stx = 0;
    this.sty = 0;
    this.genTries = 0;
    this.dotLines = [];
    this.spamCpt = Data.SECONDS(7);
    this.gspamList = [];
    this.scrollSpeed = t.fl_lowq ? SCROLL_SPEED * 2 : SCROLL_SPEED;
    this.fl_spamDir = true;
    this.fl_generated = false;
    this.fl_lock = false;
    this.nodes = null;
    this.map = null;
    this.users = [];
    this.owner = null;
    this.tmc = null;
    this.groundField = null;
    this.curNode = null;
    this.hintArrow = null;      // flèche d'aide du niveau 4
    this.hintNode = null;
    this.passList = [];
    this.initRand();
    this.baseIp = TD.texts.get('baseIp');
    this.scroller = Manager.DM.empty(Data.DP_ITEM);
    this.sx = 0;
    this.sy = 0;
    this.sdm = new DepthManager(this.scroller);
  }

  // *** GÉNÉRATION

  updateGenerate() {
    if (this.nodes == null) {
      this.initMap();
      try {
        this.generateStructure();
        this.generateDetails();
        this.dispatchUsers();
        this.createMissionNode();
      } catch (e) {
        if (e instanceof Error && !e.__genError) throw e;
        this.genTries++;
        this.seed++;
        this.nodes = null;
        if (this.genTries > MAX_TRIES)
          Manager.fatal("can't generate");
        return;
      }
      this.computePath(this.getOne('Entrance'), []);
      return;
    } else {
      for (const node of this.nodes)
        if (!node.fl_generated) {
          this.generateFS(node);
          return;
        }
      // système protégé par les micro-verrous
      for (const lock of this.getNodes('LockServerLight')) {
        const list = [];
        for (const node of this.getNodes()) {
          if (node === lock || node.type === 'Empty') continue;
          if (this.isLinkedTo(node, 'LockServerLight') && node.dist === lock.dist)
            list.push(node);
        }
        lock.sibling = list[this.rseed.random(list.length)];
      }
      this.updateMissionSystems();
      for (const node of this.nodes)
        if (node.type !== 'Empty')
          node.system.fillRouteFiles(this.getNeighbours(node));
      this.storeMasterPasswords();
      this.dispatchMoney(this.term.mdata._bonus);
      this.dispatchCards(this.term.mdata._cards);
    }
    this.initRand();
    this.onGenerate();
  }

  genThrow(msg) {
    const e = new Error(msg);
    e.__genError = true;
    throw e;
  }

  generateStructure() {
    let useful = 1;
    const gl = this.term.gameLevel;
    switch (gl) {
      case 1: useful = 1; break;
      case 2: useful = 3; break;
      case 3: useful = 3; break;
      case 4: useful = 4; break;
      case 5: useful = 5; break;
      case 6: useful = 6; break;
      case 7: useful = 7; break;
      case 8: useful = 7; break;
      default: useful = 8 + (gl - 8);
    }
    if (gl >= 3) useful += this.rseed.random(2);
    if (gl >= 8) useful += this.rseed.random(2);

    if (this.rseed.random(100) < 66)
      this.genEmpty = this.rseed.random(5);
    else
      this.genEmpty = this.rseed.random(8) + 4;

    if (MissionGen.isType(this.term.mdata, 'MTutorial')) { useful = 1; this.genEmpty = 1; }
    if (MissionGen.isType(this.term.mdata, 'MTutorialDelete')) { useful = 3; this.genEmpty = 2; }
    if (MissionGen.isType(this.term.mdata, 'MTutorialBypass')) { useful = 1; this.genEmpty = 1; }

    this.initRand();
    const x = Math.floor(this.wid * 0.5);
    const y = Math.floor(this.wid * 0.5);
    this.initMap();
    const remain = this.generateNode(x, y, useful);
    if (remain > 0) this.genThrow('tree failed');
    this.nodes = [...this.getNodes()];
    this.makeAllLinks();
  }

  generateDetails() {
    const gl = this.term.gameLevel;
    let gw = 0;
    switch (gl) {
      case 1: case 2: case 3: case 4: break;
      case 5: gw = 1; break;
      case 6: gw = 1 + this.rseed.random(2); break;
      case 7: gw = 2; break;
      default: gw = 3;
    }
    if (MissionGen.isType(this.term.mdata, 'MTutorialBypass')) gw = 1;
    this.addGateways(this.getOne('Entrance'), gw);
    this.computeDist();

    // serveurs VERROU
    if (gl >= 5 && this.count('Terminal') >= 3 && this.rseed.random(100) < 60) {
      if (gl >= 7 && this.rseed.random(100) < 75)
        this.addReactiveNodes('LockServer', 1);
      else
        this.addReactiveNodes('LockServerLight', 1);
    }
    this.computeDist();

    // serveurs ALARM
    if (gl >= 5 && this.count('Terminal') >= 3) {
      const na = gl === 5 ? this.rseed.random(2)
        : gl === 6 ? 1
        : gl <= 8 ? this.rseed.random(2) + 1
        : this.rseed.random(2) + 2;
      this.addReactiveNodes('Alarm', na, 1);
    }
    this.computeDist();

    // serveurs TRESOR
    if (gl >= 7 && this.count('Terminal') >= 2 && this.rseed.random(100) < 60)
      this.transform(1, 'Terminal', 'Treasure', 0, 5);
    this.computeDist();

    // nodes diverses
    if (!MissionGen.isTutorial(this.term.mdata)) {
      if (this.count('Terminal') >= 3 && this.rseed.random(100) < 50)
        this.transform(1, 'Terminal', 'Printer', 0, 999, 1, 1);
      if (this.count('Terminal') >= 3 && this.rseed.random(100) < 50)
        this.transform(1, 'Terminal', 'Database', 0, 999, 1, 1);
    }
    this.computeDist();

    // node cible de mission
    const tn = this.getHardNode('Terminal', 3);
    if (tn == null) this.genThrow('no target node !');
    tn.type = 'TargetEmpty';
    if (tn.dist <= 1 && gl >= 5) this.genThrow('too easy...');
    if (tn.dist > 5 && gl <= 5) this.genThrow('too hard...');
    if (tn.dist > 2 && gl === 4) this.genThrow('too hard...');
    if (MissionGen.isType(this.term.mdata, 'MTutorialDelete'))
      for (const n of this.nodes)
        if (n.dist > 1) this.genThrow('too hard for tutorial');
  }

  generateFS(node) {
    node.fl_generated = true;
    node.system = new GFileSystem(this.term, node.type, this.term.gameDiff);
    node.system.setUsers(node.users);
    node.system.generate(this.seed + node.id);
    if (node.type === 'Entrance')
      node.system.fl_auth = true;
  }

  storeMasterPasswords() {
    const list = [];
    for (const n of this.nodes)
      if (n.system.canConnect())
        list.push({ u: n.system.owner != null ? n.system.owner : n.system.name, p: n.system.mpass });
    if (list.length === 0) return;
    let content = '';
    for (const e of list) content += e.u + ' : ' + e.p + '\n';
    for (const n of this.nodes) {
      if (!n.system.canConnect()) continue;
      const gpList = n.system.getFilesByKey('global.pass');
      for (const f of gpList) {
        let str = TD.texts.get('globalPassHeader');
        str += content;
        str += TD.texts.get('globalPassFooter');
        f.content = str;
      }
    }
  }

  initRand() { this.rseed = Data.newRandSeed(this.seed); }

  initMap() {
    this.passList = [];
    this.uniq = 0;
    this.map = [];
    for (let i = 0; i < this.wid; i++) this.map[i] = [];
  }

  generateNode(x, y, remain, dist = 0) {
    const node = {
      mc: null,
      id: this.uniq,
      ip: this.baseIp + this.uniq,
      x, y,
      type: this.uniq === 0 ? 'Entrance' : 'Terminal',
      links: [],
      users: [],
      dist: -1,
      path: null,
      system: null,
      sibling: null,
      fl_target: false,
      fl_visible: false,
      fl_generated: false,
    };
    this.uniq++;

    if (node.type === 'Terminal') {
      if (dist < 5 && this.genEmpty > 0 && this.rseed.random(100) < 80) {
        node.type = 'Empty';
        this.genEmpty--;
      } else {
        remain--;
      }
    }
    this.map[x][y] = node;

    while (remain > 0) {
      const list = [];
      if (y > 0 && this.map[x][y - 1] == null) list.push({ x, y: y - 1 });
      if (y < this.wid - 1 && this.map[x][y + 1] == null) list.push({ x, y: y + 1 });
      if (x > 0 && this.map[x - 1][y] == null) list.push({ x: x - 1, y });
      if (x < this.wid - 1 && this.map[x + 1][y] == null) list.push({ x: x + 1, y });
      if (list.length === 0) break;
      const next = list[this.rseed.random(list.length)];
      let branch = Math.round((this.rseed.random(100) / 100) * remain);
      if (branch > 0) {
        if (node.type === 'Entrance' || list.length === 1) branch = remain;
        remain -= branch;
        const notAdded = this.generateNode(next.x, next.y, branch, dist + 1);
        if (notAdded !== branch)
          node.links.push({ mc: null, node: this.map[next.x][next.y] });
        if (notAdded > 0 && node.type === 'Entrance') return 1;
        remain += notAdded;
      }
    }
    return remain;
  }

  makeAllLinks() {
    for (const node of this.nodes)
      for (const link of node.links) {
        let fl_found = false;
        for (const link2 of link.node.links)
          if (link2.node === node) { fl_found = true; break; }
        if (!fl_found)
          this.map[link.node.x][link.node.y].links.push({ mc: null, node });
      }
  }

  deleteNode(node) {
    this.map[node.x][node.y] = null;
    const i = this.nodes.indexOf(node);
    if (i >= 0) this.nodes.splice(i, 1);
  }

  addGateways(node, n) {
    if (n <= 0) return;
    const pool = [];
    for (const nd of this.nodes)
      if (nd.type === 'Empty') pool.push(nd);
    if (n > pool.length) this.genThrow('no room for ' + n + ' gateways');
    while (n > 0 && pool.length > 0) {
      const i = this.rseed.random(pool.length);
      pool[i].type = 'Gateway';
      pool.splice(i, 1);
      n--;
    }
  }

  addReactiveNodes(nt, count, minNeighbours = 2) {
    const pool = [];
    for (const node of this.nodes)
      if (node.type === 'Terminal') pool.push(node);
    if (count > pool.length)
      this.genThrow('no room for ' + count + ' reactiveNodes (' + nt + ')');
    while (count > 0 && pool.length > 0) {
      const node = pool.splice(this.rseed.random(pool.length), 1)[0];
      let neig = [...this.getByDist(node.dist)].filter(n => n.type !== 'Empty');
      if (neig.length === 0) continue;
      neig = neig.filter(n => this.isNeighbour(n, node));
      if (neig.length >= minNeighbours) {
        node.type = nt;
        for (const n2 of neig) {
          const i = pool.indexOf(n2);
          if (i >= 0) pool.splice(i, 1);
        }
        count--;
      }
    }
    if (count > 0) this.genThrow('addReactiveNodes failed remain=' + count);
  }

  transform(n = 1, from, to, minDist = 0, maxDist = 999, minLinks = 1, maxLinks = 999) {
    const list = [];
    for (const node of this.nodes)
      if (node.type === from && node.dist >= minDist && node.dist <= maxDist
        && node.links.length >= minLinks && node.links.length <= maxLinks)
        list.push(node);
    if (list.length < n)
      this.genThrow('transform failed : found ' + list.length);
    const changed = [];
    while (n > 0) {
      const i = this.rseed.random(list.length);
      list[i].type = to;
      changed.push(list[i]);
      list.splice(i, 1);
      n--;
    }
    return changed;
  }

  computePath(node, path) {
    if (node == null) node = this.getOne('Entrance');
    if (node.path != null) return;
    if (path == null) path = [];
    path.push(node);
    node.path = [...path];
    for (const link of node.links)
      this.computePath(link.node, [...path]);
  }

  computeDist() {
    for (const n of this.nodes) n.dist = -1;
    this.computeDistRec(null, 0);
  }

  computeDistRec(node, dist = 0) {
    if (node == null) node = this.getOne('Entrance');
    if (node.dist !== -1) return;
    node.dist = dist;
    for (const link of node.links) {
      let value = 1;
      switch (node.type) {
        case 'Empty': value = 0; break;
        case 'Gateway': value = 4; break;
        case 'Slower': value = 2; break;
      }
      this.computeDistRec(this.map[link.node.x][link.node.y], dist + value);
    }
  }

  generateUserPool(n) {
    const list = [];
    const hashUniq = new Set();
    for (let i = 0; i < n; i++) {
      let name = '';
      do {
        name = TD.names.get('username');
      } while (hashUniq.has(name));
      hashUniq.add(name);
      list.push(name);
    }
    Data.shuffle(this.seed, list);
    return list;
  }

  dispatchCards(cards) {
    const pool = [];
    for (const n of this.nodes)
      if ((n.type !== 'Empty' && n.system.countFilesByExt(null, 'mail') > 0)
        || n.system.countFilesByExt(null, 'doc') > 0)
        pool.push(n);
    if (pool.length <= 0) return;

    for (const cc of cards) {
      const node = pool[this.rseed.random(pool.length)];
      let files = this.rseed.random(2) === 0
        ? node.system.getFilesByKey('file.mail')
        : node.system.getFilesByKey('file.doc');
      files = files.filter(f => !f.fl_target);
      const f = files[this.rseed.random(files.length)];
      if (!f) continue;
      TD.texts.set('card', cc);
      if (f.ext('mail')) {
        f.forceMail(TD.texts.get('sellerMail'), TD.texts.get('creditCardMail'), false);
      } else {
        f.content = TD.texts.get('creditCardDoc');
        f.name = TD.fsNames.get('creditCard.doc');
      }
    }
  }

  dispatchMoney(total) {
    const pool = [];
    for (const n of this.nodes)
      if (n.type !== 'Empty' && n.type !== 'Treasure' && n.system.countFilesByExt(null, 'pack') > 0)
        pool.push(n);

    let empty = pool.length >= 6 ? this.rseed.random(3) + 1
      : pool.length >= 4 ? this.rseed.random(2) + 1 : 0;
    while (empty > 0) {
      pool.splice(this.rseed.random(pool.length), 1);
      empty--;
    }

    const spread = Data.spread(this.seed, total, pool.length, 5, 20, 25);
    for (const n of pool) {
      const m = spread.pop();
      n.system.spreadMoney(m);
    }
    for (const n of this.nodes)
      if (n.type !== 'Empty')
        n.system.cleanUpPacks();
  }

  dispatchUsers() {
    const all = [...this.getNodes()].filter(n => n.type !== 'Empty' && n.type !== 'Entrance');
    const max = all.length * 10;
    this.initRand();
    this.users = [];
    const list = this.generateUserPool(max);
    for (const node of this.nodes) {
      if (node.type === 'Terminal')
        node.users = list.splice(0, 1);
      if (node.users.length > 0)
        this.users = this.users.concat(node.users);
    }
  }

  onGenerate() {
    this.fl_generated = true;
    this.attach();
    this.owner = this.term.mdata._corp;
    this.term.onGenerate();
  }

  onReleaseNode(node) {
    const term = this.term;
    term.detachCMenu();
    if (Progress.isRunning()) return;
    const old = this.curNode;
    if (!MissionGen.isTutorial(term.mdata))
      this.scrollTo(node.mc._x + this.scroller._x * 0.33, node.mc._y + this.scroller._y * 0.33);
    this.curNode = node;

    if (this.tmc == null) {
      this.tmc = this.sdm.attach('target', Data.DP_BG);
      this.tmc.filters = [GlowFilter(0xffffff, 0.7, 12, 12, 1)];
    }
    if (this.canReach(node)) this.tmc.setPercentColor(100, Data.GREEN);
    else this.tmc.setPercentColor(100, Data.RED);
    this.tmc._alpha = 50;

    if (old !== this.curNode) {
      this.tmc._xscale = 175;
      this.tmc._yscale = this.tmc._xscale * 0.5;
      this.tmc._x = this.curNode.mc._x;
      this.tmc._y = this.curNode.mc._y - 12;
    }

    if (this.canReach(node)) {
      const n = random(5) + 5;
      for (let i = 0; i < n; i++)
        term.addFx(this.sdm, Data.DP_BG, 'AFX_PlayFrames', 'fx_glight', node.mc._x, node.mc._y - 15);
    }

    if (node.type === 'Entrance') {
      if (Tutorial.at(Tutorial.get.second, 'nowExit'))
        Tutorial.print();
      term.showCMenu(this.sdm, node.mc._x, node.mc._y - 20, null, [
        { label: Lang.get.MenuLogout, cb: () => this.startConnect(node) },
      ]);
    } else {
      this.startConnect(node);
    }
    this.refresh();
  }

  onMouseDown() {
    if (MissionGen.isTutorial(this.term.mdata)) return;
    const Stage = this.term.stage;
    this.stx = Math.floor(this.sx + Data.WID * 0.5 - Stage._xmouse);
    this.sty = Math.floor(this.sy + Data.HEI * 0.5 - Stage._ymouse);
  }

  scrollTo(x, y) {
    this.stx = Math.floor(-x + Data.WID * 0.5);
    this.sty = Math.floor(-y + Data.HEI * 0.5);
  }

  getFreeLine() {
    let x = Math.ceil(this.wid * 0.5);
    let free = null;
    while (free == null) {
      free = x;
      for (let y = 0; y < this.wid; y++)
        if (this.map[x] && this.map[x][y] != null) free = null;
      x++;
      if (x >= this.wid) return x;
    }
    return free;
  }

  // *** MISSIONS

  createMissionNode() {
    this.initRand();
    const node = this.getOne('TargetEmpty');
    node.fl_target = true;
    const m = this.term.mdata._type;
    const a = m.args;
    switch (m.t) {
      case 'MModerate': node.type = 'TerminalMul'; break;
      case 'MDelete': node.type = 'Terminal'; node.users[0] = a[0]; break;
      case 'MDeleteAll': node.type = 'Terminal'; node.users[0] = a[0]; break;
      case 'MCopy': node.type = 'Terminal'; node.users[0] = a[0]; break;
      case 'MSteal': node.type = 'Terminal'; node.users[0] = a[0]; break;
      case 'MCrashTerminal': node.type = 'Terminal'; node.users[0] = a[0]; break;
      case 'MCrashPrinter': node.type = 'Printer'; break;
      case 'MCrashDB': node.type = 'Database'; break;
      case 'MCleanTerminal': node.type = 'Terminal'; node.users[0] = a[0]; break;
      case 'MCopyMail': node.type = 'Terminal'; node.users[0] = a[0]; break;
      case 'MFindMails': node.type = 'Terminal'; node.users[0] = a[0]; break;
      case 'MPasswords': node.type = 'Database'; break;
      case 'MCleanSecurity': {
        let n = this.rseed.random(2) + 1;
        const sDevice = ['Camera', 'Keypad'];
        const list = [];
        n = Math.min(this.count('Terminal'), n);
        for (let i = 0; i < Math.floor(n); i++)
          list.push(this.transform(1, 'Terminal', sDevice[this.rseed.random(sDevice.length)])[0]);
        for (const cn of list) cn.fl_target = true;
        node.type = sDevice[this.rseed.random(sDevice.length)];
        break;
      }
      case 'MCamRec': {
        const n = Math.min(this.count('Terminal'), this.rseed.random(3) + 1);
        let list = [];
        if (n > 0) list = this.transform(Math.floor(n), 'Terminal', 'Camera');
        node.type = 'Camera';
        list.push(node);
        for (const nn of list) nn.fl_target = false;
        list[this.rseed.random(list.length)].fl_target = true;
        break;
      }
      case 'MCleanCriminal': node.type = 'CrimeDatabase'; break;
      case 'MSpy': node.type = 'Terminal'; node.users[0] = a[0]; break;
      case 'MCompromiseMail': node.type = 'Terminal'; node.users[0] = a[0]; break;
      case 'MFalsifyCam': node.type = 'Camera'; break;
      case 'MSpyCam': {
        const n = Math.min(this.count('Terminal'), this.rseed.random(2) + 1);
        for (let i = 0; i < Math.floor(n); i++) {
          const list = this.transform(1, 'Terminal', 'Camera');
          for (const tm of list) tm.fl_target = true;
        }
        node.type = 'Camera';
        break;
      }
      case 'MArrest': node.type = 'CrimeDatabase'; break;
      case 'MCorruptDisplay': node.type = 'BigDisplay'; break;
      case 'MDeliverFile': node.type = 'Terminal'; node.users[0] = a[3]; break;
      case 'MOverwriteFiles':
        node.type = 'Terminal'; node.users[0] = a[0];
        for (const n of this.getNodes('Printer')) n.fl_target = true;
        break;
      case 'MGameHack':
        for (const n of this.getNodes('Terminal')) n.type = 'GameServer';
        node.type = 'GameServer';
        break;
      case 'MInfectNet':
        for (const n of this.getNodes('Terminal')) n.fl_target = true;
        node.type = 'Terminal';
        node.users[0] = TD.names.get('username');
        break;
      case 'MGetVirus': {
        node.type = 'Terminal';
        node.users[0] = TD.names.get('username');
        node.fl_target = false;
        const newTarget = this.getOne('Terminal');
        newTarget.fl_target = true;
        break;
      }
      case 'MTutorial': node.type = 'TutoTerm'; node.fl_target = true; break;
      case 'MTutorialDelete':
        for (const n of this.getNodes('Terminal')) n.fl_target = true;
        node.type = 'Terminal';
        node.users[0] = TD.names.get('username');
        break;
      case 'MTutorialBypass': {
        const fw = this.getOne('Gateway');
        fw.type = 'TutoFirewall';
        node.type = 'TutoTerm';
        node.fl_target = true;
        break;
      }
      case 'MTV': case 'MTVTheft': case 'MTVCrash': {
        node.type = 'Tv';
        const list = [...this.getNodes('Terminal')];
        let max = Math.floor(Math.min(3, list.length));
        while (max > 0) {
          list.splice(this.rseed.random(list.length), 1)[0].type = 'Tv';
          max--;
        }
        break;
      }
    }
  }

  updateMissionSystems() {
    this.initRand();
    const mnodes = this.getTargetNodes();
    const fn = mnodes[0];
    const m = this.term.mdata._type;
    const a = m.args;
    switch (m.t) {
      case 'MModerate': {
        const parent = fn.system.getOneFolder('/user');
        parent.name = a[0];
        if (this.rseed.random(100) < 50)
          fn.system.forceFolder(null, parent, '/junk');
        else
          fn.system.forceFolder(null, parent, '/music');
        fn.system.forceFiles(null, parent, 'file.video', this.rseed.random(2));
        fn.system.forceFiles(null, parent, 'file.music', this.rseed.random(6) + 1);
        break;
      }
      case 'MDelete': {
        const f = fn.system.replaceFile(a[1]);
        f.addEffect('E_Encoded', this.rseed.random(4) + 6);
        break;
      }
      case 'MDeleteAll': break;
      case 'MCopy': {
        const p = this.getOne('Printer');
        if (p != null && this.rseed.random(100) < 40 && this.term.gameLevel >= 5) {
          fn.fl_target = false;
          p.fl_target = true;
          p.system.replaceFile(a[1], a[0]);
        } else {
          fn.system.replaceFile(a[1]);
        }
        break;
      }
      case 'MSteal': fn.system.replaceFile(a[1]); break;
      case 'MCrashTerminal': break;
      case 'MCrashPrinter': fn.system.forceRootName(a[0]); break;
      case 'MCrashDB': fn.system.forceRootName(a[0]); break;
      case 'MCleanTerminal': fn.system.forceRootName(a[0]); break;
      case 'MCopyMail': {
        const list = fn.system.getFilesByExt(null, 'mail');
        const mail = list[this.rseed.random(list.length)];
        mail.fl_target = true;
        mail.forceMail(a[1], TD.texts.get('dangerousMail'));
        break;
      }
      case 'MFindMails': {
        const list = fn.system.getFilesByExt(null, 'mail');
        if (list.length < a[1])
          Manager.fatal('not enough file for mission _MFindMails');
        for (let i = 0; i < a[1]; i++) {
          const mail = list.splice(this.rseed.random(list.length), 1)[0];
          mail.forceMail(TD.texts.get('unknownSender'), TD.texts.get('dangerousMail'));
          mail.fl_target = true;
        }
        break;
      }
      case 'MPasswords':
        fn.system.forceRootName(a[0]);
        for (const f of fn.system.getFilesByKey('global.pass'))
          f.fl_target = true;
        break;
      case 'MCleanSecurity': break;
      case 'MCamRec': fn.system.replaceFileByKey('archive.video', a[0], null, true); break;
      case 'MCleanCriminal': {
        const list = fn.system.getFilesByKey('crime.data');
        const f = list[this.rseed.random(list.length)];
        f.name = a[0] + '.data';
        TD.texts.set('owner', a[0]);
        f.content = TD.texts.get('crimeLog');
        f.fl_target = true;
        break;
      }
      case 'MSpy': break;
      case 'MCompromiseMail': break;
      case 'MFalsifyCam':
        fn.system.forceRootName(TD.fsNames.get('camName') + ' ' + a[0]);
        for (const f of fn.system.getFilesByKey('archive.video'))
          f.fl_target = true;
        break;
      case 'MSpyCam': break;
      case 'MArrest': break;
      case 'MCorruptDisplay': break;
      case 'MDeliverFile': {
        const dir = fn.system.getOneFolder(a[0]);
        dir.name = a[1];
        break;
      }
      case 'MOverwriteFiles':
        for (const n of mnodes)
          for (const f of n.system.getFilesByExt(null, a[1]))
            f.fl_target = true;
        break;
      case 'MGameHack': {
        fn.system.forceRootName(a[1]);
        const dir = fn.system.getOneFolder('/char');
        dir.name = a[2];
        for (const f of fn.system.getFolderFiles(dir))
          if (!f.fl_deleted && f.hasKeyExt('game'))
            f.fl_target = true;
        break;
      }
      case 'MInfectNet':
        for (const n of mnodes)
          for (const f of n.system.getFilesByKey('file.control'))
            f.fl_target = true;
        break;
      case 'MGetVirus':
        for (const n of mnodes) {
          const list = n.system.getFilesByExt(null, a[1]);
          for (const f of list) {
            f.fl_target = true;
            f.addEffect('E_Target');
          }
          if (list.length < a[2])
            this.term.missionCpt = a[2] - list.length;
        }
        break;
      case 'MTutorial': break;
      case 'MTutorialDelete':
        for (const f of fn.system.getFilesByExt(null, a[0]))
          f.fl_target = true;
        break;
      case 'MTutorialBypass': {
        const f = fn.system.getOneFile('file.doc');
        f.name = a[0];
        f.fl_target = true;
        break;
      }
      case 'MTV': {
        fn.system.forceRootName(a[1]);
        const list = [...this.getNodes('Tv')].filter(n => !n.fl_target);
        const source = list.splice(this.rseed.random(list.length), 1)[0];
        source.system.forceRootName(a[0]);
        for (const f of source.system.getFilesByKey('tvprog.data')) {
          f.name = TD.names.get('hotProg');
          f.setOwner('mission');
        }
        break;
      }
      case 'MTVTheft': {
        for (const ntv of this.getNodes('Tv'))
          ntv.system.name = a[0] + ' ' + TD.texts.get('roman') + '-' + (this.rseed.random(9) + 1);
        const f = fn.system.getOneFile('tvprog.data');
        f.name = a[1];
        f.fl_target = true;
        f.addEffect('E_Encoded', this.rseed.random(4));
        break;
      }
      case 'MTVCrash': fn.system.forceRootName(a[0]); break;
    }
  }

  // *** OUTILS

  getNeighbours(node) {
    if (node.type === 'Empty') return [];
    const list = [];
    for (const n of this.nodes)
      if (n.type !== 'Empty' && n !== node && this.isInPath(node, n.path))
        list.push(n);
    return list;
  }

  getByDist(d, type) {
    const list = [];
    for (const n of this.nodes)
      if (n.dist === d && (type == null || type === n.type))
        list.push(n);
    return list;
  }

  getNodes(type) {
    const list = [];
    for (const col of this.map)
      for (const node of col)
        if (node != null && (node.type === type || type == null))
          list.push(node);
    return list;
  }

  getTargetNodes(type) {
    const list = [];
    for (const node of this.nodes)
      if (node.fl_target && (node.type === type || type == null))
        list.push(node);
    if (list.length === 0) this.genThrow('no target found !');
    return list;
  }

  getNodeByIp(ip) {
    ip = ip.toLowerCase();
    for (const node of this.nodes)
      if (node.ip.toLowerCase() === ip) return node;
    return null;
  }

  getNodeBySys(fs) {
    if (fs == null) return null;
    for (const node of this.nodes)
      if (node.system === fs) return node;
    return null;
  }

  getOne(type) {
    const list = this.getNodes(type);
    return list[this.rseed.random(list.length)];
  }

  count(type) {
    let n = 0;
    for (const node of this.nodes)
      if (node.type === type) n++;
    return n;
  }

  isNeighbour(node1, node2, mark) {
    if (mark == null) mark = new Set();
    mark.add(node1.id);
    let result = false;
    for (const link of node1.links)
      if (!mark.has(link.node.id)) {
        if (link.node === node2) return true;
        else if (link.node.type === 'Empty')
          result = result || this.isNeighbour(link.node, node2, mark);
      }
    return result;
  }

  getLinked(node, t, mark) {
    if (mark == null) mark = new Set();
    mark.add(node.id);
    for (const link of node.links)
      if (!mark.has(link.node.id)) {
        if (link.node.type === 'Empty') {
          const r = this.getLinked(link.node, t, mark);
          if (r != null) return r;
        } else if (link.node.type === t && this.isUp(link.node)) {
          return link.node;
        }
      }
    return null;
  }

  isLinkedTo(node, t) { return this.getLinked(node, t) != null; }

  isInPath(node, path) {
    for (const n of path) if (node === n) return true;
    return false;
  }

  canGoThrough(node) {
    return node.type === 'Entrance' || node.type === 'Empty' || !this.isUp(node);
  }

  canReach(node) {
    for (const p of node.path)
      if (node !== p && !this.canGoThrough(p)) return false;
    return true;
  }

  getHardNode(t, dmin) {
    if (dmin <= 0) return null;
    const pool = [];
    for (const n of this.nodes)
      if (n.type === t && n.dist >= dmin) pool.push(n);
    if (pool.length === 0) return this.getHardNode(t, dmin - 1);
    return pool[this.rseed.random(pool.length)];
  }

  startConnect(node) {
    if (Tutorial.at(Tutorial.get.third, 'showTargetTerm2') && node.type !== 'TutoTerm') {
      this.term.popUp(Lang.get.NotNow);
      return;
    }
    if (Tutorial.play(Tutorial.get.third, 'unreachable')) return;
    this.term.vman.exec(VirusXml.get.connec, null, node);
  }

  connect(node) {
    const term = this.term;
    if (!node.system.canConnect()) return;
    term.disconnectFS();
    this.curNode = node;
    this.refresh();

    if (node.system.fl_crashed) {
      term.popUp(Lang.get.SystemIsCrashed);
      return;
    }

    const fl_slower = this.isLinkedTo(node, 'Slower');
    const speed = fl_slower ? 0.4 : 1;
    if (speed < 1) term.popUp(Lang.get.SystemSlowedDown);
    else term.dock.unlock();
    term.dock.hideSwitcher();
    term.fs = node.system;
    term.fs.connect(speed);
    this.lock();
    term.log(Lang.fmt.Log_ConnectedNode({ _name: term.fs.curFolder.name.toUpperCase() }));
  }

  lock() {
    this.fl_lock = true;
    this.setVisibility(false);
  }

  unlock() {
    this.fl_lock = false;
    this.setVisibility(true);
  }

  setVisibility(fl) {
    for (const node of this.nodes) {
      if (node.type === 'Empty') continue;
      if (node.mc) node.mc._visible = fl;
      for (const ln of node.links)
        if (ln.mc) ln.mc._visible = fl;
    }
    for (const mc of this.dotLines) mc._visible = fl;
    for (const gs of this.gspamList) gs.mc._visible = fl;
    if (this.groundField) this.groundField._visible = fl;
    if (this.tmc) this.tmc._visible = fl;
    if (this.bgCont) this.bgCont._visible = fl;
  }

  isUp(node) {
    const s = node.system;
    return s == null || (!s.fl_crashed && !s.fl_auth);
  }

  tutorialPoint(tuto, step, nt) {
    if (Tutorial.at(tuto, step)) {
      const node = this.getOne(nt);
      if (node && node.mc)
        Tutorial.point(this.sdm, node.mc._x, node.mc._y - 50);
    }
  }

  // *** AFFICHAGE

  bleep(node) {
    if (this.fl_lock) return;
    const mc = this.sdm.attach('mapBleep', Data.DP_TOPTOP);
    mc.gotoAndPlay(1);
    mc._x = node.mc._x;
    mc._y = node.mc._y - 24;
    mc.onEnterFrame = function () {
      if (this._currentframe === this._totalframes - 1)
        this.removeMovieClip();
    };
  }

  updateVisibility(fl_anim = true) {
    for (const n of this.nodes) {
      for (const l of n.links)
        if (l.mc && this.canReach(n) && this.canReach(l.node)) {
          if (l.mc._currentframe !== 1 && fl_anim)
            this.term.startAnim('A_FadeIn', l.mc).spd *= 0.5;
          l.mc.gotoAndStop(1);
        }
      if (n.type !== 'Empty' && !n.fl_visible && (n.dist <= 1 || this.canReach(n))) {
        if (fl_anim) {
          const a2 = this.term.startAnim('A_FadeOut', n.mc, null, -random(100) / 100);
          a2.cb = () => {
            n.fl_visible = true;
            this.term.startAnim('A_FadeIn', n.mc).spd *= 0.5;
            const a3 = this.term.startAnim('A_Move', n.mc);
            a3.spd *= 0.5;
            a3.y -= random(30) + 10;
            this.refresh();
            n.mc.setPercentColor(0, 0);
            n.mc._alpha = 0;
          };
        } else {
          n.fl_visible = true;
          n.mc.setPercentColor(0, 0);
        }
      }
    }
  }

  drawSubPath(from, to) {
    const line = this.sdm.attach('link', Data.DP_BG_ITEM);
    line.gotoAndStop(2);
    line._x = from.mc._x + (to.mc._x - from.mc._x) * 0.5;
    line._y = from.mc._y + (to.mc._y - from.mc._y) * 0.5;
    if (to.mc._x > from.mc._x && to.mc._y > from.mc._y) line._xscale *= -1;
    if (to.mc._x < from.mc._x && to.mc._y < from.mc._y) line._xscale *= -1;
    if (!this.canReach(to)) {
      to.mc.filters = [GlowFilter(Data.RED, 1, 8, 8, 2, 1)];
      line.setPercentColor(75, Data.RED);
    }
    this.dotLines.push(line);
  }

  detachPath() {
    for (const mc of this.dotLines) mc.removeMovieClip();
    this.dotLines = [];
  }

  drawPath(node) {
    let i = 0;
    while (i < node.path.length - 1) {
      this.drawSubPath(node.path[i], node.path[i + 1]);
      i++;
    }
  }

  attach() {
    if (!this.fl_generated) return;
    const term = this.term;

    // fond
    this.bgCont = this.sdm.empty(Data.DP_BG);
    const bg = this.sdm.attach('bgNet', Data.DP_BG);
    bg._x = -15 - 300;
    bg._y = 140;
    bg.blendMode = 'overlay';
    this.bgCont.addChild(bg);

    this.groundField = this.sdm.attach('groundField', Data.DP_TOP);
    const fx = this.getFreeLine() + 0.5;
    const fy = this.wid * 0.4;
    this.groundField._alpha = 70;
    this.groundField.field.text = TD.texts.get('corpWelcome');
    this.groundField._x = -350 + fx * HEXWID * 0.5 + fy * HEXWID * 0.5;
    this.groundField._y = 350 + -fx * HEXHEI * 0.5 + fy * HEXHEI * 0.5;
    term.startAnim('A_Text', this.groundField, this.groundField.field.text, -2).spd *= term.fl_lowq ? 2 : 0.5;

    const mcList = [];
    const ambSpots = [];
    for (let y = 0; y < this.wid; y++)
      for (let x = 0; x < this.wid; x++) {
        const node = this.map[x][y];
        const px = -350 + x * HEXWID * 0.5 + y * HEXWID * 0.5;
        const py = 350 + -x * HEXHEI * 0.5 + y * HEXHEI * 0.5;
        if (node == null) {
          ambSpots.push({ x: px, y: py });
          continue;
        }
        const mcNode = this.sdm.attach('node', Data.DP_ITEM);
        mcNode._x = px;
        mcNode._y = py;
        mcNode.sicon._visible = false;
        mcNode.sicon.stop();
        mcNode.shield._visible = false;
        mcNode.setPercentColor(75, term.mdata._color);
        mcNode.gotoAndStop(typeIndex(node.type) + 1);
        if (node.type === 'Empty') {
          mcNode._visible = false;
        } else {
          mcNode.onRelease = () => this.onReleaseNode(node);
          mcNode.onReleaseOutside = mcNode.onRelease;
        }
        for (const link of node.links) {
          const mc = this.sdm.attach('link', Data.DP_BG_ITEM);
          mc.gotoAndStop(1);
          mc._x = mcNode._x;
          mc._y = mcNode._y;
          const lx = link.node.x, ly = link.node.y;
          if (ly !== y) mc._xscale *= -1;
          const f = 0.25;
          if (lx < x) { mc._x -= HEXWID * f; mc._y += HEXHEI * f; }
          if (lx > x) { mc._x += HEXWID * f; mc._y -= HEXHEI * f; mc._visible = false; }
          if (ly < y) { mc._x -= HEXWID * f; mc._y -= HEXHEI * f; }
          if (ly > y) { mc._x += HEXWID * f; mc._y += HEXHEI * f; mc._visible = false; }
          mc.gotoAndStop(3);
          mc.filters = [
            DropShadowFilter(2, 90, 0x333333, 1, 0, 0),
            DropShadowFilter(15, 90, 0x0, 0.25, 0, 0),
          ];
          link.mc = mc;
          mcList.push({ d: node.path.length, mc });
        }
        node.mc = mcNode;
        if (node.fl_target && term.gameLevel === 4) {
          const amc = this.sdm.attach('arrow', Data.DP_ITEM);
          amc.gotoAndPlay(1);
          amc._x = node.mc._x;
          amc._y = node.mc._y - 45;
          this.hintArrow = amc;
        }
        if (node.type !== 'Empty') {
          if (node.type === 'Entrance') {
            term.startAnim('A_Blink', node.mc, null, -1).spd *= 0.5;
            this.scrollTo(node.mc._x + this.scroller._x, node.mc._y + this.scroller._y);
          } else {
            mcList.push({ d: node.path.length, mc: node.mc });
          }
        }
      }

    // décors d'ambiance
    const cx = -350 + (this.wid * 0.5) * HEXWID * 0.5 + (this.wid * 0.5) * HEXWID * 0.5;
    const cy = 350 + -(this.wid * 0.5) * HEXHEI * 0.5 + (this.wid * 0.5) * HEXHEI * 0.5;
    const namb = this.rseed.random(40) + 10;
    for (let i = 0; i < namb && ambSpots.length > 0; i++) {
      const idx = this.rseed.random(ambSpots.length);
      const c = ambSpots[idx];
      ambSpots.splice(idx, 1);
      const mc = this.sdm.attach('node', Data.DP_BG);
      mc._x = c.x;
      mc._y = c.y;
      mc.gotoAndStop(30 + this.rseed.random(mc._totalframes - 30 + 1));
      mc.sicon._visible = false;
      mc.shield._visible = false;
      const dist = Math.sqrt(Math.pow(c.x - cx, 2) + Math.pow(c.y - cy, 2));
      mc._alpha = Math.floor(5 + Math.min(1, dist / 600) * 60);
      this.bgCont.addChild(mc);
    }

    this.updateVisibility(false);
    const base = mcList.length > 40 ? 100 : 20;
    this.refresh();
    for (const e of mcList)
      term.startAnim('A_BlurIn', e.mc, null, -(random(Math.floor(base * 0.5)) + e.d * base) / 100);
    term.bg.onRelease = () => this.onMouseDown();
  }

  isShielded(node) {
    if (node == null || !this.isUp(node) || node.type === 'Entrance'
      || node.type === 'LockServer' || node.type === 'LockServerLight')
      return false;
    const lock = this.getLinked(node, 'LockServer');
    const lockLight = this.getLinked(node, 'LockServerLight');
    return (lock != null && lock.dist === node.dist)
      || (lockLight != null && lockLight.dist === node.dist && lockLight.sibling === node);
  }

  getLinkedAlarm(node) {
    if (node == null || !this.isUp(node)) return null;
    return this.getLinked(node, 'Alarm');
  }

  getNodeDescription(node, fl_shield) {
    let base = '';
    switch (node.type) {
      case 'LockServer': base = Lang.get.NDescLock; break;
      case 'LockServerLight': base = Lang.get.NDescLockLight; break;
      case 'Alarm': base = Lang.get.NDescAlarm; break;
    }
    if (node.system.fl_crashed || node.system.fl_auth) base = '';
    const extra = node.system.fl_crashed ? Lang.get.NodeCrashed
      : node.system.fl_auth ? Lang.get.NodeAuth
      : fl_shield ? Lang.get.NodeShielded
      : '';
    if (base === '') return extra;
    if (extra === '') return base;
    return base + '\n' + extra;
  }

  refresh() {
    const term = this.term;
    for (const node of this.nodes) {
      if (node.type === 'Empty' || node.mc == null) continue;
      const fl_shield = this.isShielded(node);
      node.mc.shield._visible = fl_shield;
      node.mc.gotoAndStop(typeIndex(node.type) + 2);
      if (node.fl_visible) {
        if (node.type === 'Entrance')
          term.bubble(node.mc, Lang.get.EntranceName);
        else
          term.bubble(node.mc, node.system.name, this.getNodeDescription(node, fl_shield));
      } else {
        term.bubble(node.mc, Lang.get.HiddenNode);
      }
      node.mc.filters = [];
      if (node.system && node.system.canConnect() && (node.system.fl_crashed || node.system.fl_auth)) {
        node.mc.sicon._visible = true;
        if (node.system.fl_auth) node.mc.sicon.gotoAndStop('smile');
        if (node.system.fl_crashed) {
          node.mc.sicon.gotoAndStop('corrupt');
          node.mc.setPercentColor(30, 0xaa2244);
        }
      }
    }
    this.detachPath();
    if (this.curNode != null)
      this.drawPath(this.curNode);
    this.updateHintArrow();
  }

  // la flèche d'aide (niveau 4) désigne la machine cible ; une fois les objectifs
  // remplis il ne reste qu'à ressortir, elle passe donc sur le point d'entrée
  updateHintArrow() {
    if (this.hintArrow == null || this.hintArrow._name == null) return;
    if (!this.term.fl_success) return;
    let ent = null;
    for (const n of this.nodes)
      if (n.type === 'Entrance' && n.mc != null) { ent = n; break; }
    if (ent == null || this.hintNode === ent) return;
    this.hintNode = ent;
    this.hintArrow._x = ent.mc._x;
    this.hintArrow._y = ent.mc._y - 45;
  }

  update() {
    if (!this.fl_generated) {
      this.updateGenerate();
      return;
    }
    if (this.fl_lock) return;
    this.updateHintArrow();
    const term = this.term;

    if (this.tmc && this.tmc._name != null) {
      const spd = 4;
      this.tmc.c1._rotation += spd;
      this.tmc.c2._rotation += -spd * 1.3;
      this.tmc.c3._rotation += spd * 0.5;
      if (this.tmc._xscale !== 90) {
        this.tmc._xscale += (90 - this.tmc._xscale) * 0.4;
        this.tmc._yscale = this.tmc._xscale * 0.5;
      }
    }

    // fx aléatoires
    if (!term.fl_lowq && term.countFx() <= 10 && random(100) < 15)
      term.addFx(this.sdm, Data.DP_BG, 'AFX_PlayFrames', 'fx_glight', random(1000), random(1000)).mc._alpha = random(30) + 10;

    // ground spam
    if (!MissionGen.isTutorial(term.mdata)) {
      if (!term.hasAnim(this.groundField)) {
        if (this.groundField.field.text.length === 0) {
          const a = term.startAnim('A_Text', this.groundField, TD.texts.get('shortCorpoSpam'));
          a.spd *= term.fl_lowq ? 3 : 1.5;
        } else if (this.spamCpt <= 0) {
          this.spamCpt = random(Math.floor(Data.SECONDS(5))) + Data.SECONDS(5);
          term.startAnim('A_EraseText', this.groundField).spd *= 1.5;
        }
        this.spamCpt -= Timer.tmod * Timer.tmod;
      }

      // scrolling spam (création)
      const max = term.fl_lowq ? 1 : MAX_SCROLLING_SPAMS;
      if (this.gspamList.length < max && random(100) < 3) {
        const cont = this.sdm.empty(Data.DP_BG);
        cont._alpha = 25;
        cont._x = 850;
        const mc = cont.attachMovie('groundFieldV', 'uniq_' + this.uniq, this.uniq++);
        if (this.fl_spamDir) {
          mc.gotoAndStop(2);
          cont._y = -500 + random(600);
        } else {
          mc.gotoAndStop(1);
          cont._y = 250 + random(500);
        }
        let str = '';
        do {
          str = TD.texts.get('corpoSpam');
        } while (str.length > 70);
        mc.field.text = str;
        mc.field._width = mc.field.textWidth + 5;
        mc.field.filters = [GlowFilter(0xffffff, 0.7, 10, 10, 1)];
        if (this.fl_spamDir)
          mc.field._y = mc.field._height - 45;
        mc.shadow.text = mc.field.text;
        mc.shadow._width = mc.shadow.textWidth + 5;
        mc.shadow._y = mc.field._y + 22;
        mc.shadow.filters = [{ type: 'blur', blur: 4 }];
        const delta = random(30) + 10;
        mc.shadow._x -= delta * 0.2;
        mc.shadow._y += delta;
        const spd = random(20) / 10 + 1;
        this.gspamList.push({
          mc: cont,
          dx: spd,
          dy: this.fl_spamDir ? -spd * 0.5 : spd * 0.5,
        });
        this.fl_spamDir = !this.fl_spamDir;
      }

      // scrolling spam (anim)
      for (const gs of [...this.gspamList]) {
        const mc = gs.mc;
        mc._x -= Timer.tmod * gs.dx;
        mc._y -= Timer.tmod * gs.dy;
        if (mc._x + mc._width * 2 < 0 || mc._y + mc._height < 0 || mc._y > 700) {
          this.gspamList.splice(this.gspamList.indexOf(gs), 1);
          mc.removeMovieClip();
        }
      }
    }

    // scroll
    if (this.sx !== this.stx || this.sy !== this.sty) {
      let delta = Math.round(this.stx - this.sx);
      if (delta > 0 && delta < 1) delta = 1;
      if (delta > -1 && delta < 0) delta = -1;
      this.sx = this.sx + delta * this.scrollSpeed;
      if (Math.abs(this.stx - this.sx) < 1) this.sx = this.stx;
      this.sy = this.sy + (this.sty - this.sy) * this.scrollSpeed;
      if (Math.abs(this.sty - this.sy) < 1) this.sy = this.sty;
    }
    this.sx = Math.max(-260, Math.min(260, this.sx));
    this.sy = Math.max(-260, Math.min(0, this.sy));
    this.scroller._x = Math.round(this.sx);
    this.scroller._y = Math.round(this.sy);

    this.tutorialPoint(Tutorial.get.first, 'connect', 'TutoTerm');
    this.tutorialPoint(Tutorial.get.first, 'entrance', 'Entrance');
    this.tutorialPoint(Tutorial.get.first, 'crashed', 'Entrance');
    this.tutorialPoint(Tutorial.get.second, 'waitConnect', 'Terminal');
    this.tutorialPoint(Tutorial.get.second, 'nowExit', 'Entrance');
    this.tutorialPoint(Tutorial.get.third, 'showTargetTerm', 'TutoTerm');
    this.tutorialPoint(Tutorial.get.third, 'showFirewall', 'TutoFirewall');
    this.tutorialPoint(Tutorial.get.third, 'showTargetTerm2', 'TutoTerm');
    this.tutorialPoint(Tutorial.get.third, 'needBypass', 'TutoFirewall');
    this.tutorialPoint(Tutorial.get.third, 'connectFirewall', 'TutoFirewall');
    this.tutorialPoint(Tutorial.get.third, 'copyFile', 'TutoTerm');
    this.tutorialPoint(Tutorial.get.third, 'copied', 'Entrance');
  }
}
