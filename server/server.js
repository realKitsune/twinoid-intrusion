// Intrusion (muxxu) — serveur de jeu
// Port 4001, relayé par le serveur web sous /api/
// Table users COMMUNE avec Snake ; tables spécifiques préfixées mt_intrusion_.
import express from 'express';
import pg from 'pg';
import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import { rateLimit, clientIp } from './ratelimit.js';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

import { MissionGen } from '../web/js/game/missiongen.js';
import { missionIndex, checkReportNet } from './netcheck.mjs';
import { Rand } from '../web/js/game/rand.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// ===== .env (même convention que snake-server) =====
(function loadEnv() {
  try {
    const p = path.join(__dirname, '.env');
    if (!fs.existsSync(p)) return;
    for (const line of fs.readFileSync(p, 'utf8').split('\n')) {
      const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
      if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
    }
  } catch (e) { /* pas de .env */ }
})();
const DATABASE_URL = process.env.DATABASE_URL;
// Avatars partagés entre les jeux : dossier sur disque + URL publique qui le sert.
const AVATAR_DIR = process.env.AVATAR_DIR || path.join(__dirname, '..', 'avatars');
const AVATAR_URL = (process.env.AVATAR_URL || '/avatars').replace(/\/$/, '');
if (!DATABASE_URL) {
  console.error('DATABASE_URL manquant : copiez le .env du snake-server.');
  process.exit(1);
}
const pool = new pg.Pool({ connectionString: DATABASE_URL });

// ===== Données de jeu (virus/chipsets/valuables depuis les XML du client) =====
const XML_DIR = path.join(__dirname, '..', 'web', 'xml');

function parseTags(xml, tag) {
  // parseur minimal <v attr="..">texte</v> ou <c ...>...</c> (les XML du jeu sont simples)
  const re = new RegExp(`<${tag}\\b([^>]*?)(?:/>|>([\\s\\S]*?)</${tag}>)`, 'g');
  const out = [];
  let m;
  while ((m = re.exec(xml))) {
    const attrs = {};
    const are = /([a-zA-Z0-9_]+)\s*=\s*"([^"]*)"/g;
    let a;
    while ((a = are.exec(m[1]))) attrs[a[1]] = a[2];
    out.push({ attrs, text: (m[2] || '').trim() });
  }
  return out;
}

// Résout la description d'un virus comme le fait `VirusXml.getDesc` en jeu : les
// segments entre crochets ne concernent que le combo (absent hors partie) et les
// variables ::p:: ::s:: ::cc:: ::info:: ::pcombo:: portent les valeurs du virus.
// Sans cela la boutique affichait « inflige ? dégâts ».
function virusDesc(text, a) {
  const num = (k) => (a[k] != null ? parseInt(a[k]) || 0 : 0);
  const out = text.split(']').join('[').split('[').filter((_, i) => i % 2 === 0).join('');
  const vars = { p: num('p'), s: num('size'), cc: num('cc'), info: num('info'), pcombo: num('p') };
  return out.replace(/::(\w+)::/g, (m, k) => (k in vars ? String(vars[k]) : m));
}

// Même lecture pour les deux langues (virus.xml / virus.en.xml, chipsets.xml /
// chipsets.en.xml) : la boutique renvoie noms et descriptions selon ?lang=en.
function loadViruses(file) {
  const virusXmlRaw = fs.readFileSync(path.join(XML_DIR, file), 'utf8');
  const VIRUSES = new Map();   // id -> {id, name, price, level, cat, start, date}
  // catégories : on retrouve la cat de chaque <v> par position
  const catRe = /<cat\b([^>]*)>([\s\S]*?)<\/cat>/g;
  let m;
  while ((m = catRe.exec(virusXmlRaw))) {
    const catAttrs = {};
    const are = /([a-zA-Z0-9_]+)\s*=\s*"([^"]*)"/g;
    let a;
    while ((a = are.exec(m[1]))) catAttrs[a[1]] = a[2];
    for (const v of parseTags(m[2], 'v')) {
      VIRUSES.set(v.attrs.id, {
        id: v.attrs.id,
        name: v.attrs.name || v.attrs.id,
        price: v.attrs.pr != null ? parseInt(v.attrs.pr) : 9999,
        level: v.attrs.l != null ? parseInt(v.attrs.l) : 1,
        cat: catAttrs.id,
        catName: catAttrs.name,
        start: v.attrs.start != null,
        date: v.attrs.date || null,
        desc: virusDesc(v.text.replace(/\s+/g, ' '), v.attrs),
        cc: v.attrs.cc != null ? parseInt(v.attrs.cc) : 0,
        uses: v.attrs.use != null ? parseInt(v.attrs.use) : null,
      });
    }
  }
  return VIRUSES;
}
function loadChipsets(file) {
  const CHIPSETS = new Map();
  for (const c of parseTags(fs.readFileSync(path.join(XML_DIR, file), 'utf8'), 'c'))
    CHIPSETS.set(c.attrs.id, {
      id: c.attrs.id,
      name: c.attrs.name,
      price: parseInt(c.attrs.pr),
      level: c.attrs.l != null ? parseInt(c.attrs.l) : 0,
      desc: c.text.replace(/\s+/g, ' '),
    });
  return CHIPSETS;
}
const VIRUSES = loadViruses('virus.xml');
const CHIPSETS = loadChipsets('chipsets.xml');
let VIRUSES_EN = VIRUSES, CHIPSETS_EN = CHIPSETS;
try { VIRUSES_EN = loadViruses('virus.en.xml'); CHIPSETS_EN = loadChipsets('chipsets.en.xml'); }
catch (e) { console.warn('[intrusion] XML anglais absents, boutique en français seulement'); }
const VALUABLES = new Map();
for (const v of parseTags(fs.readFileSync(path.join(XML_DIR, 'valuables.xml'), 'utf8'), 'v'))
  VALUABLES.set(v.attrs.id, { id: v.attrs.id, price: parseInt(v.attrs.v), name: v.attrs.name });

const HIDDEN_CATS = new Set(['hidden', 'specials']);
function virusBuyable(v, gl) {
  if (HIDDEN_CATS.has(v.cat)) return false;
  if (v.price <= 0) return false;
  if (v.level > gl) return false;
  if (v.date != null && new Date(v.date.split('/').join('-') + 'T06:00:00') > new Date()) return false;
  return true;
}
const START_VIRUSES = [...VIRUSES.values()].filter(v => v.start).map(v => v.id);

// MissionGen serveur : les textes ne sont pas nécessaires (seed partagé avec le client),
// mais getMissionList consomme le rseed de mission -> stub textes sans aléa propre.
const stubText = {
  get: () => 'x',
  set: () => {},
  exists: () => false,
};
const missionGen = new MissionGen(stubText, stubText, stubText);
function missionInfo(gl, seed) {
  const m = missionGen.generate(gl, seed);
  return { type: m._type.t, prime: m._prime, bonus: m._bonus, gl, tokens: missionTokens(gl, seed) };
}
// Jetons offerts à la réussite d'une mission : de SET.missionTokensMin à Max par
// niveau (réglable en administration), fixés par le seed (la liste du jour et la
// mission en base affichent la même valeur) et, contrairement à la prime en crédits,
// PAS réduits par les tentatives précédentes.
function missionTokens(gl, seed) {
  const span = Math.max(1, SET.missionTokensMax - SET.missionTokensMin + 1);
  return (SET.missionTokensMin + (Number(seed) % span)) * gl;
}

// ===== Score =====
// Principe : ce qui a été dépensé en équipement compte pour sa valeur d'achat,
// crédit pour point ; ce qui dort en caisse ne rapporte qu'un point pour dix
// crédits. S'équiper fait donc monter le score, thésauriser beaucoup moins. S'y
// ajoute ce qui ne s'achète pas : missions, systèmes neutralisés, packs, niveau
// et fichiers conservés.
// Les coefficients EFFECTIFS se règlent en administration (SET.score*) ; SCORE ne
// sert plus que d'unité de STOCKAGE des colonnes pts_missions/pts_packs (accumulées
// aux valeurs d'origine, converties au barème du moment dans computeScore — un
// changement de barème est donc rétroactif et exact). Les systèmes crashés et
// corrompus ont leurs propres colonnes pts_crashed/pts_corrupted, stockées en
// unités de base (niveau × systèmes), multipliées par le barème au calcul.
const SCORE = {
  MISSION: 200,   // × niveau de la mission, à la réussite
  KILL: 10,       // (héritage : ne sert plus qu'au rattrapage backfillScores)
  PACK: 5,        // × niveau de la mission, par fichier PACK ouvert
};
// un pack ouvert nourrit l'un de ces deux objectifs (ressources ou valeur)
const PACK_GOALS = new Set(['eextra', 'mextra']);
function goalCount(goals, gid) {
  let n = 0;
  for (const g of (goals || [])) if (g._gid === gid) n += Number(g._n) || 0;
  return n;
}
function packsOf(goals) {
  let n = 0;
  for (const g of (goals || [])) if (PACK_GOALS.has(g._gid)) n += Number(g._n) || 0;
  return n;
}

// ===== Contrôle du rapport de fin de mission =====
// Le déroulement d'une mission dépend des actions du joueur : le serveur ne peut
// pas la rejouer. Il vérifie ce qui l'est sans simulation — que la mission a
// réellement été lancée, que le temps écoulé permet ce qui est déclaré, et que le
// rapport est cohérent avec lui-même et avec le type d'objectif.
// Confrontation du rapport au réseau régénéré (netcheck.mjs). L'identité
// navigateur/serveur est prouvée par tools/net_identity_check.mjs ; malgré cela,
// la sanction reste désarmée par défaut — leçon du rejeu Snake : on observe le
// trafic réel dans mt_intrusion_anomalies avant de refuser quoi que ce soit.
const NETCHECK_ENFORCE = process.env.INTRUSION_NETCHECK_ENFORCE === '1';

const MIN_SECONDS = 8;        // aucune mission n'est jouable en moins de temps
const SECONDS_PER_KILL = 2;   // temps minimal pour neutraliser un système
const SECONDS_PER_PACK = 1;   // temps minimal pour ouvrir un pack
const LATE_MARGIN = 20;       // tolérance sur la limite de temps (latence, horloge)

// missions dont la réussite passe forcément par un système planté : le drapeau
// n'est levé que dans GFileSystem.crash(), qui inscrit toujours l'objectif « crash »
const CRASH_MISSIONS = new Set(['MCrashPrinter', 'MCrashTerminal', 'MCrashDB',
  'MCleanSecurity', 'MTVCrash', 'MTutorial']);

function checkReport(mtype, gl, elapsed, limit, report) {
  const notes = [];
  // les compteurs déclarés ne peuvent pas être négatifs : un _n négatif dans un
  // objectif est du bruit forgé, jamais un état de jeu réel
  const crashed = Math.max(0, goalCount(report.goals, 'crash'));
  const corrupted = Math.max(0, goalCount(report.goals, 'corrup'));
  let success = report.success;
  let kills = Math.max(0, report.kills);
  let packs = Math.max(0, packsOf(report.goals));

  // Temps réellement JOUABLE : une mission ne progresse plus une fois son délai
  // écoulé. Borner par le temps de jeu, et non par le temps calendaire depuis le
  // lancement (une mission laissée ouverte des heures ne « produit » rien de plus) :
  // sans cela, un elapsed illimité laissait forger kills et packs sans borne.
  const active = limit != null ? Math.min(elapsed, limit + LATE_MARGIN) : elapsed;

  if (success && elapsed < MIN_SECONDS) {
    notes.push('réussite annoncée après ' + elapsed + ' s');
    success = false;
  }
  if (success && limit != null && elapsed > limit + LATE_MARGIN) {
    notes.push('réussite annoncée hors délai (' + elapsed + ' s > ' + limit + ' s)');
    success = false;
  }
  if (success && CRASH_MISSIONS.has(mtype) && crashed < 1) {
    notes.push(mtype + ' réussie sans aucun système planté');
    success = false;
  }
  // on ne plante ni ne corrompt un système plus vite que le jeu ne le permet
  const maxTouched = Math.floor(active / SECONDS_PER_KILL);
  let crashedC = crashed, corruptedC = corrupted;
  if (crashedC + corruptedC > maxTouched) {
    notes.push('systèmes touchés ' + (crashedC + corruptedC) + ' impossibles en ' + active + ' s de jeu');
    crashedC = Math.min(crashedC, maxTouched);
    corruptedC = Math.max(0, maxTouched - crashedC);
  }
  // un « kill » est compté au plantage ou à la corruption d'un système non authentifié
  if (kills > crashedC + corruptedC) {
    notes.push('kills ' + kills + ' > systèmes touchés ' + (crashedC + corruptedC));
    kills = crashedC + corruptedC;
  }
  const maxPacks = Math.floor(active / SECONDS_PER_PACK);
  if (packs > maxPacks) {
    notes.push('packs ' + packs + ' impossibles en ' + active + ' s de jeu');
    packs = maxPacks;
  }
  return { success, kills, packs, crashed: crashedC, corrupted: corruptedC, notes };
}

// journal des anomalies : borné en volume par ligne et en nombre par joueur, pour
// qu'un client hostile ne puisse pas gonfler la table (le corps de requête peut
// atteindre la limite express de 2 Mo ; on n'en garde qu'un extrait)
const ANOMALY_KEEP = 200;        // dernières anomalies conservées par joueur
async function logAnomaly(uid, mid, notes, report) {
  if (!notes.length) return;
  console.warn('[intrusion] rapport suspect uid=' + uid + ' mission=' + mid + ' : ' + notes.join(' | '));
  let extrait = null;
  if (report != null) {
    // on retient de quoi comprendre, pas le bourrage : compteurs et têtes de listes
    extrait = {
      _success: report._success, _kills: report._kills, _rt: report._rt,
      _goals: Array.isArray(report._goals) ? report._goals.slice(0, 20) : report._goals,
      _valuables: Array.isArray(report._valuables) ? report._valuables.slice(0, 20) : report._valuables,
      _storage: Array.isArray(report._storage)
        ? report._storage.slice(0, 20).map(f => ({ _name: String(f && f._name).slice(0, 120) })) : null,
    };
  }
  await pool.query(
    'INSERT INTO mt_intrusion_anomalies (uid, mission, reasons, report) VALUES ($1,$2,$3,$4)',
    [uid, mid, notes.join(' | ').slice(0, 2000), extrait]).catch(() => {});
  // on ne garde que les plus récentes de ce joueur
  await pool.query(
    `DELETE FROM mt_intrusion_anomalies WHERE uid=$1 AND id NOT IN
     (SELECT id FROM mt_intrusion_anomalies WHERE uid=$1 ORDER BY id DESC LIMIT $2)`,
    [uid, ANOMALY_KEEP]).catch(() => {});
}

// paliers BIOS (accélérateurs, achat unique par niveau)
const BIOS_PRICES = [0, 5000, 20000, 60000];
const MAX_DECKS = 4;
const MAX_DECK_SIZE = 10;
// Tailles et tarifs des decks. La capture du jeu d'origine donne deux valeurs : un deck
// supplémentaire coûte 2500 ¢, et agrandir un deck de 6 emplacements en coûte 14000.
// La progression au-delà n'est pas documentée : elle double à chaque palier.
const DECK_START_SIZE = 6;
const DECK_PRICE = 2500;
const DECK_GROW_BASE = 14000;
function deckGrowPrice(size) { return DECK_GROW_BASE * Math.pow(2, Math.max(0, size - DECK_START_SIZE)); }
const START_MONEY = 0;

// ===== App =====

const app = express();
app.set('trust proxy', 'loopback');   // derrière Apache (127.0.0.1)
app.use(express.json({ limit: '2mb' }));
app.use((req, res, next) => { if (!req.body || typeof req.body !== 'object') req.body = {}; next(); });
// limites de débit : anti force brute (login par IP et par compte), anti fermes de comptes
const limitLogin = rateLimit({ name: 'login', windowMs: 15 * 60000, max: 20 });
const limitLoginUser = rateLimit({ name: 'login-user', windowMs: 15 * 60000, max: 10,
  key: (req) => String((req.body || {}).username || '').trim().toLowerCase() });
const limitRegister = rateLimit({ name: 'register', windowMs: 60 * 60000, max: 5 });
const limitAccount = rateLimit({ name: 'account', windowMs: 15 * 60000, max: 30 });
const limitPassword = rateLimit({ name: 'password', windowMs: 15 * 60000, max: 5 });
const limitMission = rateLimit({ name: 'mission', windowMs: 60000, max: 20 });
const limitMedia = rateLimit({ name: 'media', windowMs: 60000, max: 30, key: (req) => 'u' + req.uid });
app.use((req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });

function parseCookies(req) {
  const h = req.headers.cookie || '';
  const out = {};
  h.split(';').forEach(p => {
    const i = p.indexOf('=');
    if (i > 0) out[p.slice(0, i).trim()] = decodeURIComponent(p.slice(i + 1).trim());
  });
  return out;
}

// ===== Session commune aux jeux (Snake, Intrusion, Fever) =====
// Un seul cookie, posé sur le domaine parent, et une seule table `mt_sessions` :
// se connecter à un jeu ouvre la session sur les trois, se déconnecter la ferme
// partout. L'ancien cookie propre au jeu reste accepté le temps que les sessions
// déjà ouvertes s'éteignent.
const SESSION_COOKIE = 'mt_token';
const LEGACY_COOKIE = 'mt_intrusion_token';
const COOKIE_DOMAIN = process.env.COOKIE_DOMAIN || '';   // ex. .exemple.com pour partager la session entre sous-domaines
const SESSION_DAYS = 30;

function sessionCookie(token) {
  return `${SESSION_COOKIE}=${token}; ${COOKIE_DOMAIN ? `Domain=${COOKIE_DOMAIN}; ` : ''}Path=/; HttpOnly; Secure;`
    + ` SameSite=Lax; Max-Age=${SESSION_DAYS * 86400}`;
}
// on efface aussi l'ancien cookie, sans quoi il ressusciterait la session
function clearSessionCookies() {
  return [`${SESSION_COOKIE}=; ${COOKIE_DOMAIN ? `Domain=${COOKIE_DOMAIN}; ` : ''}Path=/; Max-Age=0`,
    `${LEGACY_COOKIE}=; Path=/; Max-Age=0`];
}
function sessionToken(req) {
  const c = parseCookies(req);
  return c[SESSION_COOKIE] || c[LEGACY_COOKIE] || null;
}
// Mots de passe : les comptes importés de Motion Twin ($2y$) étaient comparés en
// MAJUSCULES. On accepte toujours ces hashes, mais tout nouveau hash conserve la casse
// (coût bcrypt 10) et un ancien hash est re-haché à la première connexion réussie.
// Même logique sur les trois serveurs (la table users est commune).
const BCRYPT_COST = 10;
const DUMMY_HASH = bcrypt.hashSync('kitsune-dummy-password', BCRYPT_COST);
async function checkPassword(uid, password, hashed) {
  const hash = (hashed || '').replace(/^\$2y\$/, '$2b$');
  if (!hash) return false;
  const pw = String(password).trim();
  if (await bcrypt.compare(pw, hash)) return true;
  if (pw !== pw.toUpperCase() && await bcrypt.compare(pw.toUpperCase(), hash)) {
    const nh = await bcrypt.hash(pw, BCRYPT_COST);
    await pool.query('UPDATE users SET hashed_secret=$2 WHERE uid=$1', [uid, nh]).catch(() => {});
    return true;
  }
  return false;
}
async function newSession(uid) {
  const token = crypto.randomBytes(32).toString('hex');
  await pool.query('INSERT INTO mt_sessions (token, uid) VALUES ($1,$2)', [token, uid]);
  await pool.query('DELETE FROM mt_sessions WHERE expires < now()');
  return token;
}

async function auth(req, res, next) {
  try {
    const tok = sessionToken(req);
    if (!tok) return res.status(401).json({ error: 'not_logged' });
    const r = await pool.query(
      `SELECT s.uid, c.login, c.rights FROM mt_sessions s JOIN users c ON c.uid = s.uid
       WHERE s.token = $1 AND s.expires > now() AND NOT c.disabled`, [tok]);
    if (r.rowCount === 0) return res.status(401).json({ error: 'not_logged' });
    // session ouverte avant la fusion : on pose le cookie commun au passage
    if (!parseCookies(req)[SESSION_COOKIE]) res.append('Set-Cookie', sessionCookie(tok));
    req.uid = r.rows[0].uid;
    req.userName = r.rows[0].login;
    req.rights = r.rows[0].rights || {};
    next();
  } catch (e) { next(e); }
}

async function ensurePlayer(uid) {
  const r = await pool.query('SELECT * FROM mt_intrusion_players WHERE uid=$1', [uid]);
  if (r.rowCount > 0) return r.rows[0];
  const ins = await pool.query(
    `INSERT INTO mt_intrusion_players (uid, money) VALUES ($1,$2)
     ON CONFLICT DO NOTHING RETURNING *`, [uid, START_MONEY]);
  for (const id of START_VIRUSES)
    await pool.query('INSERT INTO mt_intrusion_viruses (uid, virus) VALUES ($1,$2)', [uid, id]);
  await pool.query(
    `INSERT INTO mt_intrusion_decks (uid, name, content) VALUES ($1,$2,$3)`,
    [uid, 'principal', JSON.stringify(START_VIRUSES)]);
  if (ins.rowCount > 0) return ins.rows[0];
  return (await pool.query('SELECT * FROM mt_intrusion_players WHERE uid=$1', [uid])).rows[0];
}

function gameLevel(xp) { return MissionGen.getGameLevel(xp); }

// Score d'un joueur, avec son détail (le profil et le classement l'affichent).
// Le patrimoine est recalculé depuis ce que le joueur possède : pas de compteur à
// tenir à jour, et le barème suit automatiquement les prix du jeu.
async function computeScore(uid) {
  const p = await ensurePlayer(uid);
  const gl = gameLevel(p.xp);

  const vr = await pool.query(
    'SELECT virus FROM mt_intrusion_viruses WHERE uid=$1', [uid]);
  let virus = 0;
  for (const row of vr.rows) {
    const v = VIRUSES.get(row.virus);
    if (v && v.price > 0) virus += v.price;
  }
  const cr = await pool.query(
    'SELECT chip FROM mt_intrusion_chipsets WHERE uid=$1', [uid]);
  let chipsets = 0;
  for (const row of cr.rows) {
    const c = CHIPSETS.get(row.chip);
    if (c && c.price > 0) chipsets += c.price;
  }
  let bios = 0;
  for (let i = 1; i <= (p.bios || 0); i++) bios += BIOS_PRICES[i] || 0;

  const dk = await pool.query('SELECT size FROM mt_intrusion_decks WHERE uid=$1', [uid]);
  let decks = Math.max(0, dk.rowCount - 1) * DECK_PRICE;
  for (const row of dk.rows)
    for (let sz = DECK_START_SIZE; sz < (row.size || DECK_START_SIZE); sz++)
      decks += deckGrowPrice(sz);

  const nf = await pool.query(
    'SELECT count(*)::int AS n FROM mt_intrusion_files WHERE uid=$1', [uid]);
  const files = (nf.rows[0].n || 0) * SET.scoreFile;

  // pts_missions/pts_packs sont stockés aux coefficients d'origine (SCORE.*) et
  // convertis au barème réglé ; crash/corrupt sont en unités de base (niveau ×
  // systèmes), multipliées directement — le barème s'applique donc à tout
  // l'historique, pas seulement aux missions à venir
  const detail = {
    virus, chipsets, bios, decks,
    money: Math.floor((p.money || 0) / Math.max(1, SET.scoreCredit)),
    missions: Math.round((p.pts_missions || 0) / SCORE.MISSION * SET.scoreMission),
    crashed: (p.pts_crashed || 0) * SET.scoreCrash,
    corrupted: (p.pts_corrupted || 0) * SET.scoreCorrupt,
    packs: Math.round((p.pts_packs || 0) / SCORE.PACK * SET.scorePack),
    level: gl * SET.scoreLevel,
    files,
  };
  const total = Object.values(detail).reduce((a, b) => a + b, 0);
  return { total, detail };
}

// recalcule et enregistre le score (appelé après tout ce qui le fait bouger)
async function saveScore(uid) {
  const { total } = await computeScore(uid);
  await pool.query('UPDATE mt_intrusion_players SET score=$2 WHERE uid=$1', [uid, total]);
  return total;
}

async function getOwnedViruses(uid) {
  const r = await pool.query('SELECT virus FROM mt_intrusion_viruses WHERE uid=$1', [uid]);
  return r.rows.map(x => x.virus);
}
async function getOwnedChipsets(uid) {
  const r = await pool.query('SELECT chip FROM mt_intrusion_chipsets WHERE uid=$1', [uid]);
  return r.rows.map(x => x.chip);
}
async function getDecks(uid) {
  const r = await pool.query(
    'SELECT id, name, content, size, favorite FROM mt_intrusion_decks WHERE uid=$1 ORDER BY id', [uid]);
  return r.rows.map(x => ({
    id: x.id, name: x.name, content: x.content,
    // un deck plus rempli que sa taille (données antérieures aux tailles) garde ses virus
    size: Math.max(x.size, (x.content || []).length, DECK_START_SIZE),
    favorite: x.favorite,
  }));
}

// ===== Missions du jour =====
// Les trois premiers niveaux sont les tutoriels : ils s'enchaînent sans choix.
// Au-delà, le joueur retient lui-même sa mission dans la liste du jour.
const TUTORIAL_MAX_GL = 3;
const OFFERS_PER_DAY = 5;

// jour courant à Paris, sous forme « AAAA-MM-JJ » : la liste se renouvelle à minuit
function today() {
  return new Date().toLocaleDateString('fr-CA', { timeZone: 'Europe/Paris' });
}

// seed reproductible : la même liste tant que le jour et le joueur ne changent pas.
// `gen` est le compteur de redistributions (admin) : à 0 la formule est celle d'origine,
// pour que les missions déjà en base gardent leur seed.
function offerSeed(uid, day, slot, gen = 0) {
  const key = gen ? `${uid}|${day}|${slot}|${gen}` : `${uid}|${day}|${slot}`;
  const h = crypto.createHash('sha1').update(key).digest();
  return (h.readUInt32BE(0) % (2 ** 31 - 2)) + 1;
}

// niveau le plus élevé du jeu (dernier palier de XP_LEVELS)
const MAX_GL = MissionGen.getGameLevel(999999);

// niveaux proposés autour de celui du joueur ; le dernier reste hors de portée, sauf
// au niveau maximum où plus rien n'est à débloquer
function offerLevels(gl) {
  const easy = Math.max(TUTORIAL_MAX_GL + 1, gl - 1);
  return [easy, gl, gl, gl + 1, gl + 2].map(l => Math.min(l, MAX_GL));
}

function difficultyOf(mgl, gl) {
  if (mgl > gl + 1) return 'locked';
  if (mgl > gl) return 'hard';
  if (mgl < gl) return 'easy';
  return 'medium';
}

function randomCards() {
  const n = crypto.randomInt(0, 3);
  const cards = [];
  const grp = () => 1000 + crypto.randomInt(0, 9000);
  for (let i = 0; i < n; i++) cards.push(`${grp()} ${grp()} ${grp()} ${grp()}`);
  return cards;
}

async function insertMission(uid, seed, mgl) {
  const info = missionInfo(mgl, seed);
  const r = await pool.query(
    `INSERT INTO mt_intrusion_missions (uid, seed, gl, mtype, prime, bonus, cards)
     VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *`,
    [uid, seed, mgl, info.type, info.prime, info.bonus, JSON.stringify(randomCards())]);
  return r.rows[0];
}

// mission en cours ; pendant les tutoriels elle est créée d'office, ensuite le joueur
// doit l'avoir choisie dans la liste du jour (renvoie null tant qu'il ne l'a pas fait)
async function currentMission(uid, gl) {
  const r = await pool.query(
    'SELECT * FROM mt_intrusion_missions WHERE uid=$1 AND finished IS NULL ORDER BY id DESC LIMIT 1', [uid]);
  if (r.rowCount > 0) return r.rows[0];
  if (gl > TUTORIAL_MAX_GL) return null;
  return insertMission(uid, crypto.randomInt(1, 2 ** 31 - 1), gl);
}

// les cinq missions du jour, avec leur état pour ce joueur
async function dailyOffers(uid, gl, gen = 0) {
  const day = today();
  const seeds = offerLevels(gl).map((mgl, slot) => ({ slot, mgl, seed: offerSeed(uid, day, slot, gen) }));
  const rows = await pool.query(
    `SELECT seed, gl, success, tries, finished, started FROM mt_intrusion_missions
     WHERE uid=$1 AND seed = ANY($2::bigint[])`,
    [uid, seeds.map(s => s.seed)]);
  // clé (seed, niveau) : le seed du jour ne dépend pas du niveau du joueur, or celui-ci
  // peut changer dans la journée — une partie jouée au niveau 5 ne doit pas être
  // rattachée à l'offre du même emplacement passée au niveau 10
  const bySeed = new Map();
  for (const r of rows.rows) bySeed.set(Number(r.seed) + ':' + r.gl, r);

  return {
    day,
    // le briefing (corpo, résumé, détails) est reconstruit par le client à partir du
    // couple seed/niveau, comme il le fait déjà pour la mission jouée : les textes
    // dépendent du profil (contenu adulte) et le serveur n'en charge pas les données
    offers: seeds.map(({ slot, mgl, seed }) => {
      const info = missionInfo(mgl, seed);
      const played = bySeed.get(seed + ':' + mgl);
      const tries = played ? played.tries : 0;
      // pour une partie en cours, `tries` compte déjà celle-ci : la prime annoncée
      // reste celle de la tentative courante
      const primeTries = played && played.finished === null && played.started != null
        ? Math.max(0, tries - 1) : tries;
      return {
        slot, seed, gl: mgl,
        difficulty: difficultyOf(mgl, gl),
        mtype: info.type,
        prime: info.prime,
        tries,
        maxTries: MissionGen.getMaxTries(),
        currentPrime: MissionGen.getPrime(info.prime, primeTries),
        tokens: info.tokens,
        done: !!(played && played.success),
        running: !!(played && played.finished === null),
      };
    }),
  };
}

// ===== Schéma =====
async function initDb() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS mt_sessions (
      token text PRIMARY KEY,
      uid int NOT NULL,
      expires timestamptz NOT NULL DEFAULT now() + interval '30 days'
    );
    CREATE TABLE IF NOT EXISTS mt_intrusion_sessions (
      token text PRIMARY KEY,
      uid int NOT NULL,
      expires timestamptz NOT NULL DEFAULT now() + interval '30 days'
    );
    CREATE TABLE IF NOT EXISTS mt_intrusion_players (
      uid int PRIMARY KEY,
      xp int NOT NULL DEFAULT 0,
      money int NOT NULL DEFAULT 0,
      chip text NOT NULL DEFAULT '',
      bios int NOT NULL DEFAULT 0,
      missions_done int NOT NULL DEFAULT 0,
      missions_failed int NOT NULL DEFAULT 0,
      kills int NOT NULL DEFAULT 0,
      sfx boolean NOT NULL DEFAULT true,
      ambiant boolean NOT NULL DEFAULT true,
      beat boolean NOT NULL DEFAULT true,
      low boolean NOT NULL DEFAULT false,
      leet boolean NOT NULL DEFAULT false,
      adult boolean NOT NULL DEFAULT false,
      cfg text NOT NULL DEFAULT '',
      created timestamptz NOT NULL DEFAULT now()
    );
    -- génération de la liste de missions du jour : l'incrémenter change tous les seeds
    -- du jour, donc redistribue entièrement les contrats proposés (admin)
    ALTER TABLE mt_intrusion_players ADD COLUMN IF NOT EXISTS offers_gen int NOT NULL DEFAULT 0;
    -- jetons partagés par tous les jeux
    -- langue choisie dans les Paramètres (fr/en), null = détection du navigateur
    ALTER TABLE users ADD COLUMN IF NOT EXISTS lang text;
    ALTER TABLE users ADD COLUMN IF NOT EXISTS tokens int NOT NULL DEFAULT 400;
    CREATE TABLE IF NOT EXISTS mt_intrusion_viruses (
      id serial PRIMARY KEY,
      uid int NOT NULL,
      virus text NOT NULL,
      bought timestamptz NOT NULL DEFAULT now()
    );
    CREATE TABLE IF NOT EXISTS mt_intrusion_chipsets (
      id serial PRIMARY KEY,
      uid int NOT NULL,
      chip text NOT NULL,
      bought timestamptz NOT NULL DEFAULT now()
    );
    CREATE TABLE IF NOT EXISTS mt_intrusion_decks (
      id serial PRIMARY KEY,
      uid int NOT NULL,
      name text NOT NULL,
      content jsonb NOT NULL DEFAULT '[]'
    );
    ALTER TABLE mt_intrusion_decks ADD COLUMN IF NOT EXISTS size int NOT NULL DEFAULT 6;
    ALTER TABLE mt_intrusion_decks ADD COLUMN IF NOT EXISTS favorite boolean NOT NULL DEFAULT false;
    -- rapports de fin de mission incohérents : gardés pour examen
    CREATE TABLE IF NOT EXISTS mt_intrusion_anomalies (
      id serial PRIMARY KEY,
      uid int NOT NULL,
      mission int,
      seen timestamptz NOT NULL DEFAULT now(),
      reasons text NOT NULL,
      report jsonb
    );
    CREATE TABLE IF NOT EXISTS mt_intrusion_missions (
      id serial PRIMARY KEY,
      uid int NOT NULL,
      seed bigint NOT NULL,
      gl int NOT NULL,
      mtype text NOT NULL DEFAULT '',
      prime int NOT NULL DEFAULT 0,
      bonus int NOT NULL DEFAULT 0,
      cards jsonb NOT NULL DEFAULT '[]',
      tries int NOT NULL DEFAULT 0,
      success boolean,
      kills int NOT NULL DEFAULT 0,
      rt int NOT NULL DEFAULT 0,
      earned int NOT NULL DEFAULT 0,
      valuables jsonb NOT NULL DEFAULT '[]',
      goals jsonb NOT NULL DEFAULT '[]',
      created timestamptz NOT NULL DEFAULT now(),
      finished timestamptz
    );
    ALTER TABLE mt_intrusion_missions ADD COLUMN IF NOT EXISTS started timestamptz;
    -- jetons crédités à la réussite (0 tant que la mission n'est pas accomplie)
    ALTER TABLE mt_intrusion_missions ADD COLUMN IF NOT EXISTS tokens int NOT NULL DEFAULT 0;
    -- bonus quotidiens (page Bonus) : jetons offerts et coffre, une ligne par jour et
    -- par joueur ; la clé primaire est ce qui interdit de réclamer deux fois
    CREATE TABLE IF NOT EXISTS mt_intrusion_daily_bonus (
      day date NOT NULL,
      uid int NOT NULL,
      amount int NOT NULL,
      claimed timestamptz NOT NULL DEFAULT now(),
      PRIMARY KEY (day, uid)
    );
    CREATE TABLE IF NOT EXISTS mt_intrusion_daily_box (
      day date NOT NULL,
      uid int NOT NULL,
      kind text NOT NULL,
      amount int NOT NULL,
      claimed timestamptz NOT NULL DEFAULT now(),
      PRIMARY KEY (day, uid)
    );
    -- réglages ajustables depuis la page d'administration (une seule ligne jsonb)
    CREATE TABLE IF NOT EXISTS mt_intrusion_settings (
      id int PRIMARY KEY,
      data jsonb NOT NULL
    );
    -- droits d'administration par compte : { global, snake, intrusion, fever }
    -- (l'uid 0 reste administrateur permanent, sans passer par cette colonne)
    ALTER TABLE users ADD COLUMN IF NOT EXISTS rights jsonb NOT NULL DEFAULT '{}';
    -- compteurs de score : cumulés à chaque fin de partie, car les colonnes de la
    -- mission (kills, goals) sont écrasées à la tentative suivante
    ALTER TABLE mt_intrusion_players ADD COLUMN IF NOT EXISTS pts_missions int NOT NULL DEFAULT 0;
    ALTER TABLE mt_intrusion_players ADD COLUMN IF NOT EXISTS pts_kills int NOT NULL DEFAULT 0;
    ALTER TABLE mt_intrusion_players ADD COLUMN IF NOT EXISTS pts_packs int NOT NULL DEFAULT 0;
    -- systèmes crashés / corrompus, en unités de base (niveau × systèmes) : le
    -- barème (SET.scoreCrash / scoreCorrupt) s'applique au calcul, pas au stockage
    ALTER TABLE mt_intrusion_players ADD COLUMN IF NOT EXISTS pts_crashed int NOT NULL DEFAULT 0;
    ALTER TABLE mt_intrusion_players ADD COLUMN IF NOT EXISTS pts_corrupted int NOT NULL DEFAULT 0;
    ALTER TABLE mt_intrusion_players ADD COLUMN IF NOT EXISTS score int NOT NULL DEFAULT 0;
    -- la colonne kills mélange les deux façons de neutraliser un système : on les
    -- compte aussi séparément (crash = hors service, corruption = passé sous contrôle)
    ALTER TABLE mt_intrusion_players ADD COLUMN IF NOT EXISTS sys_crashed int NOT NULL DEFAULT 0;
    ALTER TABLE mt_intrusion_players ADD COLUMN IF NOT EXISTS sys_corrupted int NOT NULL DEFAULT 0;
    -- avatar : commun aux trois jeux, comme les jetons (l'interface viendra plus tard)
    ALTER TABLE users ADD COLUMN IF NOT EXISTS avatar text;
    -- personne n'est déconnecté par la fusion : les sessions en cours sont reprises
    INSERT INTO mt_sessions (token, uid, expires)
      SELECT token, uid, expires FROM mt_intrusion_sessions ON CONFLICT (token) DO NOTHING;
    CREATE TABLE IF NOT EXISTS mt_intrusion_media (
      kind text NOT NULL,
      q text NOT NULL,
      payload jsonb NOT NULL,
      created timestamptz NOT NULL DEFAULT now(),
      PRIMARY KEY (kind, q)
    );
    CREATE TABLE IF NOT EXISTS mt_intrusion_files (
      id serial PRIMARY KEY,
      uid int NOT NULL,
      name text NOT NULL,
      content text NOT NULL DEFAULT '',
      embed text,
      created timestamptz NOT NULL DEFAULT now()
    );
    CREATE INDEX IF NOT EXISTS mt_intrusion_missions_uid ON mt_intrusion_missions (uid);
    CREATE INDEX IF NOT EXISTS mt_intrusion_viruses_uid ON mt_intrusion_viruses (uid);
    CREATE INDEX IF NOT EXISTS mt_intrusion_files_uid ON mt_intrusion_files (uid);
  `);
}

// ===== Auth (mêmes conventions que snake-server, table users partagée) =====
app.post('/login', limitLogin, limitLoginUser, async (req, res) => {
  try {
    const { username, password } = req.body || {};
    if (typeof username !== 'string' || typeof password !== 'string' || !username || !password)
      return res.status(400).json({ error: 'missing' });
    // login insensible à la casse : les deux côtés sont comparés en minuscules
    const r = await pool.query('SELECT uid, hashed_secret, disabled FROM users WHERE lower(login)=lower($1)', [username.trim()]);
    // compte inconnu : comparaison factice pour ne pas révéler l'existence par le temps de réponse
    if (r.rowCount !== 1 || r.rows[0].disabled) {
      await bcrypt.compare(password, DUMMY_HASH);
      return res.status(401).json({ error: 'bad_credentials' });
    }
    const ok = await checkPassword(r.rows[0].uid, password, r.rows[0].hashed_secret);
    if (!ok) return res.status(401).json({ error: 'bad_credentials' });
    const uid = r.rows[0].uid;
    const token = await newSession(uid);
    await ensurePlayer(uid);
    res.setHeader('Set-Cookie', sessionCookie(token));
    res.json({ success: true });
  } catch (e) { console.error(e); res.status(500).json({ error: 'server' }); }
});

app.post('/register', limitRegister, async (req, res) => {
  try {
    let { username, password, email } = req.body || {};
    username = String(username || '').trim();
    email = String(email || '').trim();
    password = String(password || '').trim();
    if (!username || !password || !email) return res.status(400).json({ error: 'missing' });
    if (!/^[a-zA-Z0-9._-]{3,20}$/.test(username)) return res.status(400).json({ error: 'bad_username' });
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return res.status(400).json({ error: 'bad_email' });
    if (password.length < 8 || password.length > 72) return res.status(400).json({ error: 'bad_password' });
    if (email.length > 254) return res.status(400).json({ error: 'bad_email' });
    const login = username;          // casse conservée ; l'unicité est vérifiée sans la casse
    const dup = await pool.query('SELECT 1 FROM users WHERE lower(login)=lower($1) OR lower(email)=lower($2)', [login, email]);
    if (dup.rowCount > 0) return res.status(409).json({ error: 'exists' });
    const hash = await bcrypt.hash(password, BCRYPT_COST);
    const ins = await pool.query(
      `INSERT INTO users (uid, login, email, hashed_secret, disabled)
       VALUES (nextval('users_uid_seq'), $1, $2, $3, false) RETURNING uid`,
      [login, email, hash]);
    const uid = ins.rows[0].uid;
    await ensurePlayer(uid);
    const token = await newSession(uid);
    res.setHeader('Set-Cookie', sessionCookie(token));
    res.json({ success: true });
  } catch (e) { console.error(e); res.status(500).json({ error: 'server' }); }
});

// ===== Compte (modale « Paramètres » de la barre Twinoid) =====
// Routes identiques sur les trois serveurs (le compte `users` est commun) : le modal
// appelle l'API du site courant. Suppression : toutes les tables de la base qui
// portent une colonne uid sont purgées (les trois jeux + sessions), puis `users`.
const ACCOUNT_DELETE_PHRASE = 'SUPPRIMER MON COMPTE';
// phrase de confirmation selon la langue du site ; le client affiche celle de sa langue,
// la suppression accepte l'une ou l'autre
const ACCOUNT_DELETE_PHRASES = { fr: ACCOUNT_DELETE_PHRASE, en: 'DELETE MY ACCOUNT' };
app.get('/account', auth, async (req, res) => {
  try {
    const r = await pool.query('SELECT login, email, avatar, created_at FROM users WHERE uid=$1', [req.uid]);
    if (!r.rowCount) return res.status(404).json({ error: 'unknown' });
    const u = r.rows[0];
    res.json({ uid: req.uid, login: u.login, email: u.email || '',
      avatar: u.avatar || null,
      created: u.created_at, admin: req.uid === 0, deletePhrase: ACCOUNT_DELETE_PHRASE, deletePhrases: ACCOUNT_DELETE_PHRASES });
  } catch (e) { console.error(e); res.status(500).json({ error: 'server' }); }
});
app.post('/account/login', auth, limitAccount, async (req, res) => {
  try {
    const username = String((req.body || {}).username || '').trim();
    if (!/^[a-zA-Z0-9._-]{3,20}$/.test(username)) return res.status(400).json({ error: 'bad_username' });
    const login = username;          // casse conservée ; unicité vérifiée sans la casse
    const dup = await pool.query('SELECT 1 FROM users WHERE lower(login)=lower($1) AND uid<>$2', [login, req.uid]);
    if (dup.rowCount) return res.status(400).json({ error: 'exists' });
    await pool.query('UPDATE users SET login=$2 WHERE uid=$1', [req.uid, login]);
    res.json({ login });
  } catch (e) { console.error(e); res.status(500).json({ error: 'server' }); }
});
app.post('/account/email', auth, limitAccount, async (req, res) => {
  try {
    const email = String((req.body || {}).email || '').trim();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return res.status(400).json({ error: 'bad_email' });
    const dup = await pool.query('SELECT 1 FROM users WHERE email=$1 AND uid<>$2', [email, req.uid]);
    if (dup.rowCount) return res.status(400).json({ error: 'exists' });
    await pool.query('UPDATE users SET email=$2 WHERE uid=$1', [req.uid, email]);
    res.json({ email });
  } catch (e) { console.error(e); res.status(500).json({ error: 'server' }); }
});
app.post('/account/password', auth, limitPassword, async (req, res) => {
  try {
    const cur = String((req.body || {}).current || '');
    const pw = String((req.body || {}).password || '');
    if (pw.length < 8 || pw.length > 72) return res.status(400).json({ error: 'bad_password' });
    const r = await pool.query('SELECT hashed_secret FROM users WHERE uid=$1', [req.uid]);
    if (!r.rowCount) return res.status(404).json({ error: 'unknown' });
    const ok = await checkPassword(req.uid, cur, r.rows[0].hashed_secret);
    if (!ok) return res.status(400).json({ error: 'bad_current' });
    const nh = await bcrypt.hash(pw, BCRYPT_COST);
    await pool.query('UPDATE users SET hashed_secret=$2 WHERE uid=$1', [req.uid, nh]);
    // les autres sessions (autres appareils, cookie volé) sont fermées ; celle-ci reste ouverte
    await pool.query('DELETE FROM mt_sessions WHERE uid=$1 AND token<>$2', [req.uid, sessionToken(req)]);
    res.json({ changed: true });
  } catch (e) { console.error(e); res.status(500).json({ error: 'server' }); }
});
// ===== Langue du compte (fr / en ; null = détection navigateur) =====
app.post('/account/lang', auth, async (req, res) => {
  try {
    let lang = (req.body || {}).lang;
    lang = lang === 'fr' || lang === 'en' ? lang : null;
    await pool.query('UPDATE users SET lang=$2 WHERE uid=$1', [req.uid, lang]);
    res.json({ lang });
  } catch (e) { console.error(e); res.status(500).json({ error: 'server' }); }
});
app.post('/account/avatar', auth, limitAccount, async (req, res) => {
  try {
    let avatar = (req.body || {}).avatar;
    const dir = AVATAR_DIR;                                   // dossier servi publiquement sous AVATAR_URL
    const exts = ['png', 'gif', 'jpg', 'webp'];
    const wipe = () => { for (const e of exts) { try { fs.unlinkSync(`${dir}/${req.uid}.${e}`); } catch (_) { /* absent */ } } };
    if (avatar == null || avatar === '') {
      wipe();
      await pool.query('UPDATE users SET avatar=NULL WHERE uid=$1', [req.uid]);
      return res.json({ avatar: null });
    }
    // data URL -> octets ; le type est lu dans les octets eux-mêmes (signature), pas
    // dans l'en-tête. PNG (transparence conservée) et GIF (animations conservées) sont
    // stockés tels quels, JPEG/WebP aussi ; 512 Ko max.
    const m = /^data:image\/[a-z+]+;base64,([A-Za-z0-9+/=]+)$/.exec(String(avatar));
    if (!m) return res.status(400).json({ error: 'bad_avatar' });
    const buf = Buffer.from(m[1], 'base64');
    if (buf.length < 8 || buf.length > 512 * 1024) return res.status(400).json({ error: 'bad_avatar' });
    let ext = null;
    if (buf.slice(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) ext = 'png';
    else if (buf.slice(0, 6).toString('latin1') === 'GIF89a' || buf.slice(0, 6).toString('latin1') === 'GIF87a') ext = 'gif';
    else if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) ext = 'jpg';
    else if (buf.slice(0, 4).toString('latin1') === 'RIFF' && buf.slice(8, 12).toString('latin1') === 'WEBP') ext = 'webp';
    if (!ext) return res.status(400).json({ error: 'bad_avatar' });
    fs.mkdirSync(dir, { recursive: true });
    wipe();
    fs.writeFileSync(`${dir}/${req.uid}.${ext}`, buf);
    // ?v= : l'URL change à chaque envoi, sinon le CDN/navigateur resservirait l'ancienne image
    const url = `${AVATAR_URL}/${req.uid}.${ext}?v=${Date.now().toString(36)}`;
    await pool.query('UPDATE users SET avatar=$2 WHERE uid=$1', [req.uid, url]);
    res.json({ avatar: url });
  } catch (e) { console.error(e); res.status(500).json({ error: 'server' }); }
});
app.post('/account/delete', auth, limitAccount, async (req, res) => {
  try {
    if (req.uid === 0) return res.status(403).json({ error: 'admin' });
    const phrase = String((req.body || {}).phrase || '').trim().toUpperCase();
    if (!Object.values(ACCOUNT_DELETE_PHRASES).includes(phrase)) return res.status(400).json({ error: 'bad_phrase' });
    const tables = await pool.query(
      `SELECT table_name FROM information_schema.columns
       WHERE table_schema='public' AND column_name='uid' AND table_name<>'users' ORDER BY 1`);
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      for (const t of tables.rows) await client.query(`DELETE FROM "${t.table_name}" WHERE uid=$1`, [req.uid]);
      await client.query('DELETE FROM users WHERE uid=$1', [req.uid]);
      await client.query('COMMIT');
    } catch (e) { await client.query('ROLLBACK'); throw e; } finally { client.release(); }
    console.log('[compte] suppression uid=' + req.uid + ' (' + tables.rowCount + ' tables)');
    res.json({ deleted: true });
  } catch (e) { console.error(e); res.status(500).json({ error: 'server' }); }
});

app.post('/logout', auth, async (req, res) => {
  try {
    const tok = sessionToken(req);
    await pool.query('DELETE FROM mt_sessions WHERE token=$1', [tok]);
    res.setHeader('Set-Cookie', clearSessionCookies());
    res.json({ success: true });
  } catch (e) { console.error(e); res.status(500).json({ error: 'server' }); }
});

// ===== Profil =====
app.get('/me', auth, async (req, res) => {
  try {
    const p = await ensurePlayer(req.uid);
    const gl = gameLevel(p.xp);
    const mission = await currentMission(req.uid, gl);
    const files = await pool.query(
      'SELECT id, name, content, embed, created FROM mt_intrusion_files WHERE uid=$1 ORDER BY id DESC LIMIT 100', [req.uid]);
    const scoreDetail = await computeScore(req.uid);
    const hist = await pool.query(
      `SELECT seed, gl, mtype, success, earned, tokens, kills, tries, finished
       FROM mt_intrusion_missions WHERE uid=$1 AND finished IS NOT NULL ORDER BY id DESC LIMIT 15`, [req.uid]);
    const tok = await pool.query('SELECT tokens, avatar, lang FROM users WHERE uid=$1', [req.uid]);
    res.json({
      login: req.userName,
      uid: req.uid,
      // admin = gestion de CE jeu ; siteAdmin = panneau Administration de la barre
      admin: gameAdmin(req),
      siteAdmin: siteAdmin(req),
      xp: p.xp,
      gl,
      nextXp: MissionGen.getXp(gl + 1),
      money: p.money,
      // jetons : monnaie commune à tous les jeux (users.tokens), pas propre à Intrusion
      tokens: tok.rowCount ? tok.rows[0].tokens : 0,
      avatar: tok.rowCount ? tok.rows[0].avatar : null,
      lang: tok.rowCount ? tok.rows[0].lang : null,
      chip: p.chip,
      bios: p.bios,
      missionsDone: p.missions_done,
      missionsFailed: p.missions_failed,
      kills: p.kills,
      crashed: p.sys_crashed,
      corrupted: p.sys_corrupted,
      score: scoreDetail.total,
      scoreDetail: scoreDetail.detail,
      // barème des crédits en caisse (réglable) : la modale du détail l'affiche
      scoreCredit: SET.scoreCredit,
      prefs: { sfx: p.sfx, ambiant: p.ambiant, beat: p.beat, low: p.low, leet: p.leet, adult: p.adult, cfg: p.cfg },
      viruses: await getOwnedViruses(req.uid),
      chipsets: await getOwnedChipsets(req.uid),
      decks: await getDecks(req.uid),
      deckRules: { maxDecks: MAX_DECKS, maxSize: MAX_DECK_SIZE, startSize: DECK_START_SIZE,
        price: DECK_PRICE, growPrices: Array.from({ length: MAX_DECK_SIZE - DECK_START_SIZE },
          (_, i) => deckGrowPrice(DECK_START_SIZE + i)) },
      // null tant que le joueur n'a pas retenu de mission dans la liste du jour
      mission: mission ? {
        seed: Number(mission.seed),
        gl: mission.gl,
        type: mission.mtype,
        prime: mission.prime,
        bonus: mission.bonus,
        tries: mission.tries,
        currentPrime: MissionGen.getPrime(mission.prime,
          mission.finished === null && mission.started != null ? Math.max(0, mission.tries - 1) : mission.tries),
        maxTries: MissionGen.getMaxTries(),
        tokens: missionTokens(mission.gl, mission.seed),
      } : null,
      files: files.rows,
      history: hist.rows,
    });
  } catch (e) { console.error(e); res.status(500).json({ error: 'server' }); }
});

// libérer de la place sur le disque dur (sa capacité borne les copies en mission)
app.post('/files/delete', auth, async (req, res) => {
  try {
    const id = parseInt((req.body || {}).id);
    if (!Number.isInteger(id)) return res.json({ error: 'bad_id' });
    await pool.query('DELETE FROM mt_intrusion_files WHERE uid=$1 AND id=$2', [req.uid, id]);
    res.json({ success: true });
  } catch (e) { console.error(e); res.status(500).json({ error: 'server' }); }
});

app.post('/prefs', auth, async (req, res) => {
  try {
    const b = req.body || {};
    const p = await ensurePlayer(req.uid);
    const val = (k, cur) => (typeof b[k] === 'boolean' ? b[k] : cur);
    await pool.query(
      `UPDATE mt_intrusion_players SET sfx=$2, ambiant=$3, beat=$4, low=$5, leet=$6, adult=$7, cfg=$8 WHERE uid=$1`,
      [req.uid, val('sfx', p.sfx), val('ambiant', p.ambiant), val('beat', p.beat),
        val('low', p.low), val('leet', p.leet), val('adult', p.adult),
        typeof b.cfg === 'string' ? b.cfg.slice(0, 2000) : p.cfg]);
    res.json({ success: true });
  } catch (e) { console.error(e); res.status(500).json({ error: 'server' }); }
});

// ===== Mission =====
// PInit pour le client jeu
app.get('/mission/init', auth, async (req, res) => {
  try {
    const p = await ensurePlayer(req.uid);
    const gl = gameLevel(p.xp);
    const m = await currentMission(req.uid, gl);
    if (!m) return res.json({ _error: 'no_mission' });
    const decks = await getDecks(req.uid);
    const owned = new Set(await getOwnedViruses(req.uid));
    const cleanDecks = decks
      .slice()
      .sort((a, b) => (b.favorite ? 1 : 0) - (a.favorite ? 1 : 0))   // le favori d'abord
      .map(d => ({ _name: d.name, _content: (d.content || []).filter(id => owned.has(id)).slice(0, d.size) }))
      .filter(d => d._content.length > 0);
    // fichiers déjà sur le disque dur : sa capacité est globale, une partie ne
    // repart pas d'un compteur à zéro
    const nfiles = Number((await pool.query(
      'SELECT count(*)::int AS n FROM mt_intrusion_files WHERE uid=$1', [req.uid])).rows[0].n) || 0;
    res.json({
      _seed: Number(m.seed),
      _gl: m.gl,         // niveau de la mission choisie, pas celui du joueur
      _m: null,          // reconstruite côté client avec le même seed
      _cards: m.cards,
      _decks: cleanDecks,
      _chip: p.chip || null,
      _c: false,
      _bios: p.bios,
      _startUrl: 'api/mission/start',
      _endUrl: 'api/mission/end',
      _errorUrl: './',
      _iconsUrl: 'dockIcons/',
      _iconsVer: 2,
      _sfxUrl: 'sfx/',
      _sfxVer: 1,
      _musicVer: 2,
      _profile: {
        _uname: req.userName,
        _ulevel: gl,
        _files: nfiles,
        _low: p.low,
        _adult: p.adult,
        _leet: p.leet,
        _cfg: p.cfg,
        _sfx: p.sfx,
        _ambiant: p.ambiant,
        _beat: p.beat,
      },
    });
  } catch (e) { console.error(e); res.status(500).json({ error: 'server' }); }
});

app.post('/mission/start', auth, async (req, res) => {
  try {
    const { seed, gl } = req.body || {};
    const p = await ensurePlayer(req.uid);
    const m = await currentMission(req.uid, gameLevel(p.xp));
    if (!m || Number(m.seed) !== Number(seed) || m.gl !== Number(gl))
      return res.json({ _error: 'Mission désynchronisée : rechargez la page.' });
    // la tentative est consommée dès le lancement ; `started` évite qu'un simple
    // rechargement de la page en consomme une seconde sur la même partie
    let started = m.started;
    if (started == null) {
      // la tentative est prise de façon atomique : deux lancements simultanés n'en
      // consomment qu'une, et une mission dont les essais sont épuisés ne se relance pas
      const r = await pool.query(
        `UPDATE mt_intrusion_missions SET tries = tries + 1, started = now()
         WHERE id=$1 AND started IS NULL AND finished IS NULL AND tries < $2 RETURNING started`,
        [m.id, MissionGen.getMaxTries()]);
      if (r.rowCount === 0) {
        const again = await pool.query('SELECT started, finished FROM mt_intrusion_missions WHERE id=$1', [m.id]);
        if (!again.rowCount || again.rows[0].finished || !again.rows[0].started)
          return res.json({ _error: 'Mission terminée : plus aucune tentative possible.' });
        started = again.rows[0].started;
      } else started = r.rows[0].started;
    }
    // le chronomètre de la mission court depuis ce lancement : recharger la page ne
    // le remet pas à zéro, le temps continue de s'écouler même hors du jeu
    const elapsed = Math.max(0, Math.floor((Date.now() - new Date(started).getTime()) / 1000));
    res.json({ _error: null, _init: { _seed: Number(m.seed), _gl: m.gl, _elapsed: elapsed } });
    // le réseau se régénère pendant que la partie se joue : la vérification de fin
    // ne paiera pas la première construction (~30-100 ms)
    setImmediate(() => {
      try { missionIndex(Number(m.seed), m.gl, { adult: !!p.adult, cards: m.cards || [] }); }
      catch (e) { console.warn('[intrusion] préchauffage réseau impossible : ' + e.message); }
    });
  } catch (e) { console.error(e); res.status(500).json({ error: 'server' }); }
});

app.post('/mission/end', auth, limitMission, async (req, res) => {
  // Toute la clôture se fait dans UNE transaction, la mission verrouillée (FOR UPDATE) :
  // deux rapports simultanés ne peuvent pas être crédités deux fois, et une erreur en
  // cours de route annule tout (pas de points déjà versés sur une mission restée ouverte).
  const client = await pool.connect();
  let inTx = false;
  try {
    const b = req.body || {};
    const p = await ensurePlayer(req.uid);
    const m0 = await currentMission(req.uid, gameLevel(p.xp));
    if (!m0 || Number(m0.seed) !== Number(b._seed)) {
      client.release();
      return res.json({ _ok: false, _url: 'profil' });
    }
    await client.query('BEGIN'); inTx = true;
    // une mission non lancée (ou déjà rendue par une requête concurrente) ne peut pas
    // être rendue : sans cela, un simple appel à cette route suffirait à empocher la prime
    const lock = await client.query(
      'SELECT * FROM mt_intrusion_missions WHERE id=$1 AND started IS NOT NULL AND finished IS NULL FOR UPDATE', [m0.id]);
    if (lock.rowCount === 0) {
      await client.query('ROLLBACK'); inTx = false; client.release();
      await logAnomaly(req.uid, m0.id, ['rapport sans lancement de mission (ou rapport en double)'], b);
      return res.json({ _ok: false, _url: 'profil' });
    }
    const m = lock.rows[0];
    const elapsed = Math.max(0, Math.floor((Date.now() - new Date(m.started).getTime()) / 1000));
    const mdata = missionGen.generate(m.gl, Number(m.seed));
    const limit = MissionGen.hasTimer(mdata)
      ? Math.floor(MissionGen.getTime(mdata, !!p.leet) / 1000) : null;

    const rawGoals = Array.isArray(b._goals) ? b._goals.slice(0, 20) : [];
    const chk = checkReport(mdata._type.t, m.gl, elapsed, limit, {
      success: b._success === true,
      kills: Math.max(0, Math.min(200, parseInt(b._kills) || 0)),
      goals: rawGoals,
    });
    await logAnomaly(req.uid, m.id, chk.notes, b);

    // Le réseau régénéré dit ce que cette mission pouvait réellement donner :
    // fichiers existants, billets présents, nombre de machines et de packs. Tutoriels
    // compris — leur réseau trivial (aucun pack) borne d'autant mieux les objectifs
    // forgés, et le préchauffage de /mission/start le tient prêt dans le cache.
    let netIdx = null;
    try {
      const rapport = {
        // capacité du disque : 10 fichiers, 20 avec le chipset Stockage équipé
        maxStorage: p.chip === 'storag' ? 20 : 10,
        storage: Array.isArray(b._storage) ? b._storage.slice(0, 20) : [],
        valuables: Array.isArray(b._valuables) ? b._valuables.slice(0, 50) : [],
        kills: Math.max(0, parseInt(b._kills) || 0),
        crashed: goalCount(rawGoals, 'crash'),
        corrupted: goalCount(rawGoals, 'corrup'),
        packs: packsOf(rawGoals),
      };
      netIdx = missionIndex(Number(m.seed), m.gl, { adult: !!p.adult, cards: m.cards || [] });
      let netChk = checkReportNet(netIdx, rapport);
      // Le drapeau « contenu adulte » change les listes de textes, donc les noms
      // tirés : si le joueur l'a basculé depuis le début de la mission, le réseau
      // vérifié n'est pas celui qu'il a joué. On ne retente l'autre variante que
      // si l'écart porte sur un nom/billet (seuls sensibles au drapeau) — sinon
      // ce serait une seconde génération offerte à tout rapport volontairement mauvais.
      if (netChk.bad.some(x => /objet de valeur|fichier|copié/.test(x))) {
        const autre = missionIndex(Number(m.seed), m.gl, { adult: !p.adult, cards: m.cards || [] });
        const chk2 = checkReportNet(autre, rapport);
        if (chk2.bad.length < netChk.bad.length) { netIdx = autre; netChk = chk2; }
      }
      if (netChk.bad.length || netChk.warn.length)
        await logAnomaly(req.uid, m.id,
          netChk.bad.map(x => 'réseau : ' + x).concat(netChk.warn.map(x => 'réseau (?) : ' + x)), b);
    } catch (e) {
      console.warn('[intrusion] régénération du réseau impossible mission=' + m.id + ' : ' + e.message);
      await logAnomaly(req.uid, m.id, ['réseau : régénération impossible (' + e.message + ')'], null);
    }

    const success = chk.success;
    // Plafond physique, appliqué TOUJOURS (ce n'est pas une sanction : un joueur
    // honnête ne peut ni neutraliser plus de machines qu'il n'en existe, ni ouvrir
    // plus de packs que le réseau n'en contient). C'est ce qui referme le crédit de
    // score forgé via un temps de mission arbitrairement long.
    if (netIdx) {
      chk.kills = Math.max(0, Math.min(chk.kills, netIdx.systems));
      chk.crashed = Math.max(0, Math.min(chk.crashed, netIdx.systems));
      chk.corrupted = Math.max(0, Math.min(chk.corrupted, netIdx.systems));
      chk.packs = Math.max(0, Math.min(chk.packs, netIdx.packs));
    }
    const kills = chk.kills;
    // temps restant déclaré : borné (un entier hors plage ferait échouer l'écriture)
    const rt = Math.max(0, Math.min(limit != null ? limit + LATE_MARGIN : 86400, parseInt(b._rt) || 0));

    // valuables -> crédits. Le total reste plafonné par le bonus caché de la
    // mission (= l'argent réellement réparti sur le réseau) : deux billets de même
    // valeur comptent donc bien deux fois, sans qu'un id répété puisse déborder.
    let valuablesGain = 0;
    let vlist = Array.isArray(b._valuables) ? b._valuables.slice(0, 50) : [];
    if (NETCHECK_ENFORCE && netIdx) {
      // sanction : seuls les billets réellement posés sur ce réseau comptent,
      // chacun autant de fois qu'il y figure
      const left = new Map(netIdx.valuables);
      vlist = vlist.filter(id => {
        const k = String(id).toLowerCase();
        const n = left.get(k) || 0;
        if (n <= 0) return false;
        left.set(k, n - 1);
        return true;
      });
    }
    for (const id of vlist) {
      const v = VALUABLES.get(String(id));
      if (v) valuablesGain += v.price;
    }
    // plafond par MISSION, tentatives cumulées : ce qui a déjà été versé sur cette
    // mission (échecs précédents, colonne earned) réduit ce qu'il reste à gagner
    valuablesGain = Math.max(0, Math.min(valuablesGain, m.bonus + 100 - (m.earned || 0)));

    // `tries` inclut déjà la partie en cours (comptée au lancement) : la prime est
    // celle de cette tentative-ci, donc réduite par les précédentes seulement
    const prime = success ? MissionGen.getPrime(m.prime, Math.max(0, m.tries - 1)) : 0;
    const gained = prime + valuablesGain;

    // fichiers copiés
    let storage = Array.isArray(b._storage) ? b._storage.slice(0, 20) : [];
    if (NETCHECK_ENFORCE && netIdx) {
      // seuls les fichiers existants comptent, chacun autant de fois qu'il existe,
      // dans la limite de la capacité du disque
      const leftN = new Map();
      storage = storage.filter(f => {
        if (!f || typeof f._name !== 'string' || !netIdx.fileNames.has(f._name)) return false;
        const left = leftN.has(f._name) ? leftN.get(f._name) : netIdx.fileNames.get(f._name).length;
        if (left <= 0) return false;
        leftN.set(f._name, left - 1);
        return true;
      }).slice(0, p.chip === 'storag' ? 20 : 10);
    }
    for (const f of storage) {
      if (!f || typeof f._name !== 'string') continue;
      await client.query(
        'INSERT INTO mt_intrusion_files (uid, name, content, embed) VALUES ($1,$2,$3,$4)',
        [req.uid, f._name.slice(0, 120), String(f._content || '').slice(0, 20000),
          f._embed != null ? String(f._embed).slice(0, 500) : null]);
    }
    // garde les 100 derniers fichiers
    await client.query(
      `DELETE FROM mt_intrusion_files WHERE uid=$1 AND id NOT IN
       (SELECT id FROM mt_intrusion_files WHERE uid=$1 ORDER BY id DESC LIMIT 100)`, [req.uid]);

    // objectifs normalisés avant stockage : pas de JSON arbitraire en base
    const goals = rawGoals.map(g => ({ _gid: String(g && g._gid || '').slice(0, 20), _n: Math.max(0, Math.min(999, parseInt(g && g._n) || 0)) }));
    vlist = vlist.map(id => String(id).slice(0, 40));

    // points de la partie : les missions, les systèmes touchés et les packs
    // ouverts valent d'autant plus que la mission est d'un niveau élevé.
    // Crash et corruption sont stockés en unités de base (niveau × systèmes) :
    // le barème réglable s'applique au calcul du score, pas ici.
    const pts = {
      missions: success ? SCORE.MISSION * m.gl : 0,
      crashed: m.gl * chk.crashed,
      corrupted: m.gl * chk.corrupted,
      packs: SCORE.PACK * m.gl * chk.packs,
    };
    await client.query(
      `UPDATE mt_intrusion_players SET pts_missions = pts_missions + $2,
       pts_crashed = pts_crashed + $3, pts_corrupted = pts_corrupted + $4,
       pts_packs = pts_packs + $5,
       sys_crashed = sys_crashed + $6, sys_corrupted = sys_corrupted + $7 WHERE uid=$1`,
      [req.uid, pts.missions, pts.crashed, pts.corrupted, pts.packs,
        chk.crashed, chk.corrupted]);

    if (success) {
      const tokens = missionTokens(m.gl, m.seed);
      await client.query(
        `UPDATE mt_intrusion_missions SET finished=now(), success=true, kills=$2, rt=$3,
         earned=$4, valuables=$5, goals=$6, tokens=$7 WHERE id=$1`,
        [m.id, kills, rt, gained, JSON.stringify(vlist), JSON.stringify(goals), tokens]);
      await client.query(
        `UPDATE mt_intrusion_players SET xp = xp + 1, money = money + $2,
         missions_done = missions_done + 1, kills = kills + $3 WHERE uid=$1`,
        [req.uid, gained, kills]);
      // jetons : monnaie commune du compte, pleine valeur quel que soit le nombre d'essais
      await client.query('UPDATE users SET tokens = tokens + $2 WHERE uid=$1', [req.uid, tokens]);
    } else {
      // échec : la mission reste en cours (essais consommés), mais on crédite les valuables trouvés
      await client.query(
        `UPDATE mt_intrusion_missions SET kills=$2, valuables=$5, goals=$6, rt=$3,
         earned = earned + $4, started = NULL, success = false WHERE id=$1`,
        [m.id, kills, rt, valuablesGain, JSON.stringify(vlist), JSON.stringify(goals)]);
      await client.query(
        `UPDATE mt_intrusion_players SET money = money + $2, kills = kills + $3 WHERE uid=$1`,
        [req.uid, valuablesGain, kills]);
      // plus d'essais possibles -> mission ratée définitivement
      if (m.tries >= MissionGen.getMaxTries()) {
        await client.query('UPDATE mt_intrusion_missions SET finished=now(), success=false WHERE id=$1', [m.id]);
        await client.query('UPDATE mt_intrusion_players SET missions_failed = missions_failed + 1 WHERE uid=$1', [req.uid]);
      }
    }
    await client.query('COMMIT'); inTx = false; client.release();
    await saveScore(req.uid);
    res.json({ _ok: true, _url: 'debrief?m=' + m.id });
  } catch (e) {
    if (inTx) await client.query('ROLLBACK').catch(() => {});
    client.release();
    console.error(e); res.status(500).json({ error: 'server' });
  }
});

// abandonner la mission courante (comptée comme ratée) ; pendant les tutoriels une
// nouvelle est aussitôt créée, ensuite le joueur repasse par la liste du jour
app.post('/mission/reroll', auth, async (req, res) => {
  try {
    const p = await ensurePlayer(req.uid);
    const m = await currentMission(req.uid, gameLevel(p.xp));
    if (!m) return res.json({ success: true });
    await pool.query('UPDATE mt_intrusion_missions SET finished=now(), success=false WHERE id=$1', [m.id]);
    await pool.query('UPDATE mt_intrusion_players SET missions_failed = missions_failed + 1 WHERE uid=$1', [req.uid]);
    res.json({ success: true });
  } catch (e) { console.error(e); res.status(500).json({ error: 'server' }); }
});

// liste des missions du jour
app.get('/mission/offers', auth, async (req, res) => {
  try {
    const p = await ensurePlayer(req.uid);
    const gl = gameLevel(p.xp);
    const cur = await currentMission(req.uid, gl);
    const { day, offers } = await dailyOffers(req.uid, gl, p.offers_gen);
    res.json({
      day, gl, tutorial: gl <= TUTORIAL_MAX_GL, offers,
      current: cur ? { seed: Number(cur.seed), gl: cur.gl, mtype: cur.mtype,
        prime: cur.prime, tries: cur.tries,
        currentPrime: MissionGen.getPrime(cur.prime,
          cur.started != null ? Math.max(0, cur.tries - 1) : cur.tries) } : null,
    });
  } catch (e) { console.error(e); res.status(500).json({ error: 'server' }); }
});

// accepter une mission de la liste du jour
app.post('/mission/choose', auth, async (req, res) => {
  try {
    const p = await ensurePlayer(req.uid);
    const gl = gameLevel(p.xp);
    if (gl <= TUTORIAL_MAX_GL) return res.json({ error: 'tutorial' });
    const cur = await currentMission(req.uid, gl);
    if (cur) return res.json({ error: 'busy' });

    const slot = Number((req.body || {}).slot);
    const levels = offerLevels(gl);
    if (!Number.isInteger(slot) || slot < 0 || slot >= OFFERS_PER_DAY)
      return res.json({ error: 'bad_slot' });
    const mgl = levels[slot];
    if (difficultyOf(mgl, gl) === 'locked') return res.json({ error: 'locked' });

    const seed = offerSeed(req.uid, today(), slot, p.offers_gen);
    const old = await pool.query(
      'SELECT * FROM mt_intrusion_missions WHERE uid=$1 AND seed=$2 AND gl=$3 ORDER BY id DESC LIMIT 1',
      [req.uid, seed, mgl]);
    if (old.rowCount > 0) {
      const m = old.rows[0];
      if (m.success) return res.json({ error: 'done' });   // déjà accomplie : plus rejouable
      // ratée définitivement (essais épuisés, mission close) : plus rejouable non plus
      if (m.finished || m.tries >= MissionGen.getMaxTries()) return res.json({ error: 'exhausted' });
      // ratée mais encore des essais : on la reprend, les tentatives déjà consommées réduisent la prime
      await pool.query('UPDATE mt_intrusion_missions SET finished=NULL, success=NULL, started=NULL WHERE id=$1', [m.id]);
      return res.json({ success: true, seed, gl: mgl });
    }
    await insertMission(req.uid, seed, mgl);
    res.json({ success: true, seed, gl: mgl });
  } catch (e) { console.error(e); res.status(500).json({ error: 'server' }); }
});

app.get('/mission/debrief/:id', auth, async (req, res) => {
  try {
    const r = await pool.query('SELECT * FROM mt_intrusion_missions WHERE id=$1 AND uid=$2',
      [parseInt(req.params.id), req.uid]);
    if (r.rowCount === 0) return res.status(404).json({ error: 'not_found' });
    const m = r.rows[0];
    // données revendues : regroupées par type, avec leur nom et leur valeur unitaire
    const vcount = new Map();
    for (const id of (m.valuables || [])) vcount.set(String(id), (vcount.get(String(id)) || 0) + 1);
    const valuables = [...vcount].map(([id, n]) => {
      const v = VALUABLES.get(id);
      return { id, n, name: v ? v.name : id, price: v ? v.price : 0 };
    }).sort((a, b) => b.price * b.n - a.price * a.n);
    res.json({
      gl: m.gl, mtype: m.mtype, success: m.success, earned: m.earned,
      tokens: m.tokens, tokensOffered: missionTokens(m.gl, m.seed),
      kills: m.kills, rt: m.rt, tries: m.tries,
      valuables, goals: m.goals, finished: m.finished,
      // encore des tentatives : la mission reste reprenable malgré cet échec
      retriable: m.success === false && m.finished === null,
      maxTries: MissionGen.getMaxTries(),
    });
  } catch (e) { console.error(e); res.status(500).json({ error: 'server' }); }
});

// ===== Bonus quotidiens (page Bonus) =====
// Jetons offerts : toute valeur de min à max possible (uniforme sur min..max-1), max
// garde ~5,5 % de chances — mêmes règles que Fever/Snake. Les bornes, le coffre, le
// prix du renouvellement et les jetons de mission se règlent en administration (SET).
const BONUS_MAX_P = 0.055;
function drawBonusAmount() {
  if (Math.random() < BONUS_MAX_P) return SET.bonusMax;
  return SET.bonusMin + Math.floor(Math.random() * (SET.bonusMax - SET.bonusMin));
}
// Coffre du jour : moitié jetons, moitié crédits (par pas de 100).
// Le lot est tiré PAR LE SERVEUR ; le défilement côté client n'est qu'une mise en scène.
const BOX_MONEY_STEP = 100;
function drawBoxReward() {
  if (Math.random() < 0.5) {
    return { kind: 'tokens', amount: SET.boxTokensMin + Math.floor(Math.random() * (SET.boxTokensMax - SET.boxTokensMin + 1)) };
  }
  const steps = Math.floor((SET.boxMoneyMax - SET.boxMoneyMin) / BOX_MONEY_STEP) + 1;
  return { kind: 'money', amount: SET.boxMoneyMin + Math.floor(Math.random() * steps) * BOX_MONEY_STEP };
}
// vitrine du défilement : lots représentatifs répartis entre les bornes réglées, sans
// révéler le tirage
function boxDisplayPool() {
  const t = (f) => Math.round(SET.boxTokensMin + (SET.boxTokensMax - SET.boxTokensMin) * f);
  const m = (f) => Math.round((SET.boxMoneyMin + (SET.boxMoneyMax - SET.boxMoneyMin) * f) / BOX_MONEY_STEP) * BOX_MONEY_STEP;
  return [
    { kind: 'tokens', amount: t(0) }, { kind: 'money', amount: m(0) },
    { kind: 'tokens', amount: t(1 / 3) }, { kind: 'money', amount: m(1 / 3) },
    { kind: 'tokens', amount: t(2 / 3) }, { kind: 'money', amount: m(2 / 3) },
    { kind: 'tokens', amount: t(1) }, { kind: 'money', amount: m(1) },
    { kind: 'tokens', amount: t(1 / 6) }, { kind: 'money', amount: m(3 / 5) },
  ];
}

// ===== Réglages ajustables (page d'administration) =====
// Une seule ligne jsonb en base, recopiée en mémoire au démarrage : le code lit SET.*
// partout, et /admin/settings modifie les deux à la fois. Tout champ absent de la base
// retombe sur sa valeur d'origine.
const SET_DEFAULTS = {
  bonusMin: 20, bonusMax: 200,                // bonus quotidien de jetons
  boxTokensMin: 20, boxTokensMax: 50,         // coffre du jour : lot en jetons
  boxMoneyMin: 500, boxMoneyMax: 2000,        // coffre du jour : lot en crédits
  rerollCost: 200,                            // renouvellement de la liste de missions
  missionTokensMin: 8, missionTokensMax: 10,  // jetons par niveau à la réussite
  // barème du score (rétroactif : les scores sont recalculés à chaque changement)
  scoreMission: 200,   // × niveau, par mission réussie
  scoreCrash: 10,      // × niveau, par système crashé (mis hors service)
  scoreCorrupt: 10,    // × niveau, par système corrompu (passé sous contrôle)
  scorePack: 5,        // × niveau, par fichier PACK ouvert
  scoreLevel: 1000,    // × niveau du joueur
  scoreFile: 100,      // par fichier gardé sur le disque dur
  scoreCredit: 10,     // crédits en caisse pour 1 point (minimum 1)
};
const SET = JSON.parse(JSON.stringify(SET_DEFAULTS));

/* Applique un objet partiel (venant de la base ou de /admin/settings) après
   validation : renvoie null si tout est bon, sinon le nom de l'erreur — et dans ce
   cas SET n'est pas modifié. */
function applySettings(d) {
  if (!d || typeof d !== 'object') return 'bad_params';
  const out = { ...SET };
  for (const k of Object.keys(SET_DEFAULTS)) {
    if (d[k] === undefined) continue;
    const v = parseInt(d[k]);
    if (!Number.isInteger(v) || v < 0 || v > 1000000) return 'bad_' + k;
    out[k] = v;
  }
  if (out.bonusMin > out.bonusMax) return 'bad_bonus_range';
  if (out.boxTokensMin > out.boxTokensMax) return 'bad_box_tokens_range';
  if (out.boxMoneyMin > out.boxMoneyMax) return 'bad_box_money_range';
  if (out.missionTokensMin > out.missionTokensMax) return 'bad_mission_range';
  if (out.scoreCredit < 1) return 'bad_scoreCredit';   // diviseur : jamais zéro
  Object.assign(SET, out);
  return null;
}
async function loadSettings() {
  const r = await pool.query('SELECT data FROM mt_intrusion_settings WHERE id=1');
  if (r.rowCount) applySettings(r.rows[0].data);
}
async function saveSettings() {
  await pool.query(
    `INSERT INTO mt_intrusion_settings (id, data) VALUES (1, $1)
     ON CONFLICT (id) DO UPDATE SET data = $1`, [JSON.stringify(SET)]);
}
function msUntilTomorrowParis() {
  const now = new Date();
  const paris = new Date(now.toLocaleString('en-US', { timeZone: 'Europe/Paris' }));
  const next = new Date(paris.getFullYear(), paris.getMonth(), paris.getDate() + 1, 0, 0, 0, 0);
  return next - paris;
}
async function tokensOf(uid) {
  const r = await pool.query('SELECT tokens FROM users WHERE uid=$1', [uid]);
  return r.rowCount ? r.rows[0].tokens : 0;
}
async function bonusState(uid) {
  const t = today();
  const p = await ensurePlayer(uid);
  const b = await pool.query('SELECT amount FROM mt_intrusion_daily_bonus WHERE day=$1 AND uid=$2', [t, uid]);
  const x = await pool.query('SELECT kind, amount FROM mt_intrusion_daily_box WHERE day=$1 AND uid=$2', [t, uid]);
  const running = await pool.query(
    'SELECT 1 FROM mt_intrusion_missions WHERE uid=$1 AND finished IS NULL AND started IS NOT NULL', [uid]);
  return {
    tokens: await tokensOf(uid),
    money: p.money,
    nextIn: Math.round(msUntilTomorrowParis() / 1000),
    bonus: { claimed: b.rowCount > 0, amount: b.rowCount ? b.rows[0].amount : null, min: SET.bonusMin, max: SET.bonusMax },
    box: { claimed: x.rowCount > 0, reward: x.rowCount ? x.rows[0] : null,
      tokens: [SET.boxTokensMin, SET.boxTokensMax], money: [SET.boxMoneyMin, SET.boxMoneyMax], pool: boxDisplayPool() },
    reroll: { cost: SET.rerollCost, gen: p.offers_gen,
      tutorial: gameLevel(p.xp) <= TUTORIAL_MAX_GL, running: running.rowCount > 0 },
  };
}
app.get('/bonus', auth, async (req, res) => {
  try { res.json(await bonusState(req.uid)); }
  catch (e) { console.error(e); res.status(500).json({ error: 'server' }); }
});
app.post('/bonus/claim', auth, async (req, res) => {
  try {
    const t = today();
    const amount = drawBonusAmount();
    // deux onglets : seule l'insertion qui passe crédite
    const ins = await pool.query(
      `INSERT INTO mt_intrusion_daily_bonus (day, uid, amount) VALUES ($1,$2,$3)
       ON CONFLICT (day, uid) DO NOTHING RETURNING amount`, [t, req.uid, amount]);
    if (ins.rowCount === 0) {
      const cur = await pool.query('SELECT amount FROM mt_intrusion_daily_bonus WHERE day=$1 AND uid=$2', [t, req.uid]);
      return res.status(400).json({ error: 'already', amount: cur.rowCount ? cur.rows[0].amount : null,
        tokens: await tokensOf(req.uid) });
    }
    const u = await pool.query('UPDATE users SET tokens = tokens + $2 WHERE uid=$1 RETURNING tokens', [req.uid, amount]);
    res.json({ amount, tokens: u.rows[0].tokens, nextIn: Math.round(msUntilTomorrowParis() / 1000) });
  } catch (e) { console.error(e); res.status(500).json({ error: 'server' }); }
});
app.post('/bonus/box', auth, async (req, res) => {
  try {
    const t = today();
    await ensurePlayer(req.uid);
    const rw = drawBoxReward();
    const ins = await pool.query(
      `INSERT INTO mt_intrusion_daily_box (day, uid, kind, amount) VALUES ($1,$2,$3,$4)
       ON CONFLICT (day, uid) DO NOTHING RETURNING kind`, [t, req.uid, rw.kind, rw.amount]);
    if (ins.rowCount === 0) {
      const cur = await pool.query('SELECT kind, amount FROM mt_intrusion_daily_box WHERE day=$1 AND uid=$2', [t, req.uid]);
      return res.status(400).json({ error: 'already', reward: cur.rowCount ? cur.rows[0] : null });
    }
    let tokens, money;
    if (rw.kind === 'tokens') {
      const u = await pool.query('UPDATE users SET tokens = tokens + $2 WHERE uid=$1 RETURNING tokens', [req.uid, rw.amount]);
      tokens = u.rows[0].tokens;
      money = (await ensurePlayer(req.uid)).money;
    } else {
      const u = await pool.query('UPDATE mt_intrusion_players SET money = money + $2 WHERE uid=$1 RETURNING money', [req.uid, rw.amount]);
      money = u.rows[0].money;
      tokens = await tokensOf(req.uid);
    }
    await saveScore(req.uid);
    res.json({ reward: rw, tokens, money, nextIn: Math.round(msUntilTomorrowParis() / 1000) });
  } catch (e) { console.error(e); res.status(500).json({ error: 'server' }); }
});
// Renouvelle la liste des cinq missions du jour contre SET.rerollCost jetons : même
// mécanique que l'admin (offers_gen++ -> nouveaux seeds), mais sans abandonner une
// partie en cours — on refuse tant qu'une mission est lancée.
app.post('/bonus/reroll', auth, async (req, res) => {
  try {
    const p = await ensurePlayer(req.uid);
    if (gameLevel(p.xp) <= TUTORIAL_MAX_GL) return res.status(400).json({ error: 'tutorial' });
    const running = await pool.query(
      'SELECT 1 FROM mt_intrusion_missions WHERE uid=$1 AND finished IS NULL AND started IS NOT NULL', [req.uid]);
    if (running.rowCount) return res.status(400).json({ error: 'running' });
    // la garde tokens >= cost est rejouée par la base : pas de double dépense entre onglets
    const u = await pool.query(
      'UPDATE users SET tokens = tokens - $2 WHERE uid=$1 AND tokens >= $2 RETURNING tokens', [req.uid, SET.rerollCost]);
    if (u.rowCount === 0) return res.status(400).json({ error: 'no_tokens', tokens: await tokensOf(req.uid), cost: SET.rerollCost });
    const g = await pool.query(
      'UPDATE mt_intrusion_players SET offers_gen = offers_gen + 1 WHERE uid=$1 RETURNING offers_gen', [req.uid]);
    // une mission retenue mais non lancée n'a plus de sens hors de la nouvelle liste :
    // close ; si elle avait déjà été tentée (reprise après échec), elle compte ratée
    const closed = await pool.query(
      `UPDATE mt_intrusion_missions SET finished=now(), success=false
       WHERE uid=$1 AND finished IS NULL AND started IS NULL RETURNING tries`, [req.uid]);
    const failed = closed.rows.filter(r => r.tries > 0).length;
    if (failed) {
      await pool.query('UPDATE mt_intrusion_players SET missions_failed = missions_failed + $2 WHERE uid=$1', [req.uid, failed]);
    }
    await saveScore(req.uid);
    res.json({ tokens: u.rows[0].tokens, gen: g.rows[0].offers_gen, cost: SET.rerollCost });
  } catch (e) { console.error(e); res.status(500).json({ error: 'server' }); }
});

// ===== Boutique =====
app.get('/shop', auth, async (req, res) => {
  try {
    const p = await ensurePlayer(req.uid);
    const gl = gameLevel(p.xp);
    const owned = new Set(await getOwnedViruses(req.uid));
    const ownedChips = new Set(await getOwnedChipsets(req.uid));
    const en = req.query.lang === 'en';
    const viruses = [...(en ? VIRUSES_EN : VIRUSES).values()]
      .filter(v => !HIDDEN_CATS.has(v.cat) && v.price > 0)
      .map(v => ({
        ...v,
        owned: owned.has(v.id),
        buyable: virusBuyable(v, gl) && !owned.has(v.id) && p.money >= v.price,
        locked: v.level > gl,
      }));
    const chipsets = [...(en ? CHIPSETS_EN : CHIPSETS).values()].map(c => ({
      ...c,
      owned: ownedChips.has(c.id),
      equipped: p.chip === c.id,
      buyable: c.price > 0 && c.level <= gl && !ownedChips.has(c.id) && p.money >= c.price,
      locked: c.level > gl,
    }));
    res.json({
      money: p.money, gl, bios: p.bios,
      biosPrices: BIOS_PRICES,
      viruses, chipsets,
    });
  } catch (e) { console.error(e); res.status(500).json({ error: 'server' }); }
});

app.post('/shop/buy', auth, async (req, res) => {
  try {
    const { type, id } = req.body || {};
    const p = await ensurePlayer(req.uid);
    const gl = gameLevel(p.xp);
    if (type === 'virus') {
      const v = VIRUSES.get(String(id));
      if (!v || !virusBuyable(v, gl)) return res.status(400).json({ error: 'not_buyable' });
      const owned = new Set(await getOwnedViruses(req.uid));
      if (owned.has(v.id)) return res.status(400).json({ error: 'owned' });
      // débit atomique (solde vérifié dans l'UPDATE) et possession unique (index unique)
      const deb = await pool.query('UPDATE mt_intrusion_players SET money = money - $2 WHERE uid=$1 AND money >= $2 RETURNING money', [req.uid, v.price]);
      if (deb.rowCount === 0) return res.status(400).json({ error: 'no_money' });
      const ins = await pool.query('INSERT INTO mt_intrusion_viruses (uid, virus) VALUES ($1,$2) ON CONFLICT DO NOTHING RETURNING uid', [req.uid, v.id]);
      if (ins.rowCount === 0) {   // acheté en parallèle : on rembourse
        await pool.query('UPDATE mt_intrusion_players SET money = money + $2 WHERE uid=$1', [req.uid, v.price]);
        return res.status(400).json({ error: 'owned' });
      }
      return res.json({ success: true });
    }
    if (type === 'chipset') {
      const c = CHIPSETS.get(String(id));
      if (!c || c.price <= 0 || c.level > gl) return res.status(400).json({ error: 'not_buyable' });
      const owned = new Set(await getOwnedChipsets(req.uid));
      if (owned.has(c.id)) return res.status(400).json({ error: 'owned' });
      const deb = await pool.query('UPDATE mt_intrusion_players SET money = money - $2 WHERE uid=$1 AND money >= $2 RETURNING money', [req.uid, c.price]);
      if (deb.rowCount === 0) return res.status(400).json({ error: 'no_money' });
      const ins = await pool.query('INSERT INTO mt_intrusion_chipsets (uid, chip) VALUES ($1,$2) ON CONFLICT DO NOTHING RETURNING uid', [req.uid, c.id]);
      if (ins.rowCount === 0) {
        await pool.query('UPDATE mt_intrusion_players SET money = money + $2 WHERE uid=$1', [req.uid, c.price]);
        return res.status(400).json({ error: 'owned' });
      }
      return res.json({ success: true });
    }
    if (type === 'bios') {
      const next = p.bios + 1;
      if (next >= BIOS_PRICES.length) return res.status(400).json({ error: 'max' });
      const deb = await pool.query(
        'UPDATE mt_intrusion_players SET money = money - $2, bios = $3 WHERE uid=$1 AND money >= $2 AND bios = $4 RETURNING money',
        [req.uid, BIOS_PRICES[next], next, p.bios]);
      if (deb.rowCount === 0) return res.status(400).json({ error: 'no_money' });
      return res.json({ success: true });
    }
    res.status(400).json({ error: 'bad_type' });
  } catch (e) { console.error(e); res.status(500).json({ error: 'server' }); }
});

app.post('/chipset/equip', auth, async (req, res) => {
  try {
    const { id } = req.body || {};
    const p = await ensurePlayer(req.uid);
    if (id === '' || id == null) {
      await pool.query("UPDATE mt_intrusion_players SET chip='' WHERE uid=$1", [req.uid]);
      return res.json({ success: true });
    }
    const owned = new Set(await getOwnedChipsets(req.uid));
    if (!owned.has(String(id))) return res.status(400).json({ error: 'not_owned' });
    await pool.query('UPDATE mt_intrusion_players SET chip=$2 WHERE uid=$1', [req.uid, String(id)]);
    res.json({ success: true });
  } catch (e) { console.error(e); res.status(500).json({ error: 'server' }); }
});

// ===== Decks =====
// enregistre le contenu d'UN deck (le glisser-déposer de la page ne touche qu'un deck)
app.post('/decks/save', auth, async (req, res) => {
  try {
    const b = req.body || {};
    const owned = new Set(await getOwnedViruses(req.uid));
    const decks = await getDecks(req.uid);
    const d = decks.find(x => x.id === Number(b.id));
    if (!d) return res.json({ error: 'unknown_deck' });
    const content = Array.isArray(b.content)
      ? [...new Set(b.content.map(String))].filter(id => owned.has(id)).slice(0, d.size)
      : [];
    await pool.query('UPDATE mt_intrusion_decks SET content=$2 WHERE id=$1 AND uid=$3',
      [d.id, JSON.stringify(content), req.uid]);
    res.json({ success: true, decks: await getDecks(req.uid) });
  } catch (e) { console.error(e); res.status(500).json({ error: 'server' }); }
});

app.post('/decks/rename', auth, async (req, res) => {
  try {
    const b = req.body || {};
    const name = String(b.name || '').trim().slice(0, 30);
    if (!name) return res.json({ error: 'empty_name' });
    const r = await pool.query('UPDATE mt_intrusion_decks SET name=$2 WHERE id=$1 AND uid=$3',
      [Number(b.id), name, req.uid]);
    if (r.rowCount === 0) return res.json({ error: 'unknown_deck' });
    res.json({ success: true, decks: await getDecks(req.uid) });
  } catch (e) { console.error(e); res.status(500).json({ error: 'server' }); }
});

// achat d'un deck supplémentaire
app.post('/decks/create', auth, async (req, res) => {
  try {
    const p = await ensurePlayer(req.uid);
    const decks = await getDecks(req.uid);
    if (decks.length >= MAX_DECKS) return res.json({ error: 'max_decks' });
    const deb = await pool.query('UPDATE mt_intrusion_players SET money = money - $2 WHERE uid=$1 AND money >= $2 RETURNING money',
      [req.uid, DECK_PRICE]);
    if (deb.rowCount === 0) return res.json({ error: 'no_money' });
    const r = await pool.query(
      'INSERT INTO mt_intrusion_decks (uid, name, content, size) VALUES ($1,$2,$3,$4) RETURNING id',
      [req.uid, 'Nouveau deck', '[]', DECK_START_SIZE]);
    await saveScore(req.uid);
    res.json({ success: true, id: r.rows[0].id, decks: await getDecks(req.uid) });
  } catch (e) { console.error(e); res.status(500).json({ error: 'server' }); }
});

// achat d'un emplacement supplémentaire sur un deck
app.post('/decks/grow', auth, async (req, res) => {
  try {
    const p = await ensurePlayer(req.uid);
    const decks = await getDecks(req.uid);
    const d = decks.find(x => x.id === Number((req.body || {}).id));
    if (!d) return res.json({ error: 'unknown_deck' });
    if (d.size >= MAX_DECK_SIZE) return res.json({ error: 'max_size' });
    const price = deckGrowPrice(d.size);
    const deb = await pool.query('UPDATE mt_intrusion_players SET money = money - $2 WHERE uid=$1 AND money >= $2 RETURNING money', [req.uid, price]);
    if (deb.rowCount === 0) return res.json({ error: 'no_money' });
    await pool.query('UPDATE mt_intrusion_decks SET size = size + 1 WHERE id=$1 AND uid=$2 AND size < $3',
      [d.id, req.uid, MAX_DECK_SIZE]);
    await saveScore(req.uid);
    res.json({ success: true, decks: await getDecks(req.uid) });
  } catch (e) { console.error(e); res.status(500).json({ error: 'server' }); }
});

// deck présélectionné au début d'une connexion
app.post('/decks/favorite', auth, async (req, res) => {
  try {
    const id = Number((req.body || {}).id);
    const decks = await getDecks(req.uid);
    if (!decks.some(x => x.id === id)) return res.json({ error: 'unknown_deck' });
    await pool.query('UPDATE mt_intrusion_decks SET favorite = (id = $2) WHERE uid=$1', [req.uid, id]);
    res.json({ success: true, decks: await getDecks(req.uid) });
  } catch (e) { console.error(e); res.status(500).json({ error: 'server' }); }
});

app.post('/decks/delete', auth, async (req, res) => {
  try {
    const id = Number((req.body || {}).id);
    const decks = await getDecks(req.uid);
    if (decks.length <= 1) return res.json({ error: 'last_deck' });
    if (!decks.some(x => x.id === id)) return res.json({ error: 'unknown_deck' });
    await pool.query('DELETE FROM mt_intrusion_decks WHERE id=$1 AND uid=$2', [id, req.uid]);
    // le favori ne doit pas disparaître avec le deck supprimé
    const left = await getDecks(req.uid);
    if (left.length && !left.some(x => x.favorite))
      await pool.query('UPDATE mt_intrusion_decks SET favorite=true WHERE id=$1', [left[0].id]);
    await saveScore(req.uid);
    res.json({ success: true, decks: await getDecks(req.uid) });
  } catch (e) { console.error(e); res.status(500).json({ error: 'server' }); }
});

// ===== Médias (remplace les API YouTube / Yahoo Images du jeu d'origine) =====
// `Live.hx` cherchait une vraie vidéo ou une vraie image à partir du nom du fichier
// copié ; les deux services sont morts. On interroge à la place des API ouvertes :
// PeerTube (SepiaSearch) ou YouTube si une clé est fournie, et Openverse pour les
// images. Les réponses sont mises en cache : les noms de fichiers se répètent
// beaucoup d'une mission à l'autre.
const MEDIA_TTL_DAYS = 30;
const YT_KEY = process.env.YOUTUBE_API_KEY || null;

async function fetchJson(url, ms = 6000) {
  const ac = new AbortController();
  const t = setTimeout(() => ac.abort(), ms);
  try {
    const r = await fetch(url, { signal: ac.signal, headers: { 'User-Agent': 'intrusion-kitsune/1.0' } });
    if (!r.ok) return null;
    return await r.json();
  } catch (e) { return null; } finally { clearTimeout(t); }
}

async function searchVideo(q) {
  if (YT_KEY) {
    const u = 'https://www.googleapis.com/youtube/v3/search?part=snippet&type=video&maxResults=1'
      + '&safeSearch=strict&videoEmbeddable=true&q=' + encodeURIComponent(q) + '&key=' + YT_KEY;
    const d = await fetchJson(u);
    const it = d && d.items && d.items[0];
    if (it) return {
      kind: 'video', source: 'youtube', title: it.snippet.title,
      embed: 'https://www.youtube-nocookie.com/embed/' + it.id.videoId,
      page: 'https://www.youtube.com/watch?v=' + it.id.videoId,
      thumb: (((it.snippet.thumbnails || {}).medium) || {}).url || null,
    };
  }
  const d = await fetchJson('https://sepiasearch.org/api/v1/search/videos?count=1&nsfw=false&search='
    + encodeURIComponent(q));
  const v = d && d.data && d.data[0];
  if (!v) return null;
  return {
    kind: 'video', source: 'peertube', title: v.name,
    embed: v.embedUrl || null, page: v.url || null, thumb: v.thumbnailUrl || null,
  };
}

async function searchImage(q) {
  const d = await fetchJson('https://api.openverse.org/v1/images/?page_size=1&mature=false&q='
    + encodeURIComponent(q));
  const im = d && d.results && d.results[0];
  if (!im) return null;
  return {
    kind: 'image', source: 'openverse', title: im.title || q,
    full: im.url || null, thumb: im.thumbnail || im.url || null,
    page: im.foreign_landing_url || null, license: im.license || null,
  };
}

app.get('/media/search', auth, limitMedia, async (req, res) => {
  try {
    const kind = req.query.kind === 'image' ? 'image' : 'video';
    // requête normalisée (lettres, chiffres, espaces) : moins de variantes en cache
    const q = String(req.query.q || '').toLowerCase().replace(/[^\p{L}\p{N} ]+/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, 60);
    if (!q) return res.json({ error: 'empty' });

    const hit = await pool.query(
      `SELECT payload FROM mt_intrusion_media
       WHERE kind=$1 AND q=$2 AND created > now() - interval '${MEDIA_TTL_DAYS} days'`, [kind, q]);
    if (hit.rowCount > 0) return res.json(hit.rows[0].payload || { error: 'none' });

    const found = kind === 'image' ? await searchImage(q) : await searchVideo(q);
    const payload = found || { error: 'none' };
    // on mémorise aussi les recherches infructueuses : inutile de réinterroger
    await pool.query(
      `INSERT INTO mt_intrusion_media (kind, q, payload) VALUES ($1,$2,$3)
       ON CONFLICT (kind, q) DO UPDATE SET payload=$3, created=now()`,
      [kind, q, JSON.stringify(payload)]);
    res.json(payload);
  } catch (e) { console.error(e); res.status(500).json({ error: 'server' }); }
});

// ===== Administration =====
// Comme sur Snake : masquer le lien côté client ne protège rien, la vérification est
// refaite ici sur chaque route.
// L'uid 0 est l'administrateur permanent (admin partout, intouchable) ; les autres
// comptes portent leurs droits dans users.rights : { global, snake, intrusion,
// fever }. « global » donne l'administration de tous les jeux ET du site (panneau
// Administration de la barre) ; un droit de jeu n'ouvre que la gestion de ce jeu.
const ADMIN_UID = 0;
const GAME_KEY = 'intrusion';
const gameAdmin = (req) => req.uid === ADMIN_UID || !!(req.rights && (req.rights.global || req.rights[GAME_KEY]));
const siteAdmin = (req) => req.uid === ADMIN_UID || !!(req.rights && req.rights.global);
function adminOnly(req, res, next) {
  if (!gameAdmin(req)) return res.status(403).json({ error: 'forbidden' });
  next();
}
function siteAdminOnly(req, res, next) {
  if (!siteAdmin(req)) return res.status(403).json({ error: 'forbidden' });
  next();
}

// ---- comptes du site (modale « Administration » de la barre Twinoid) ----
// Routes identiques sur les trois serveurs (la table users est commune), réservées
// aux administrateurs globaux. L'uid 0 est intouchable d'ici : ni pseudo, ni
// e-mail, ni droits, ni suppression.
const RIGHT_KEYS = ['global', 'snake', 'intrusion', 'fever'];
app.get('/admin/site/users', auth, siteAdminOnly, async (req, res) => {
  try {
    const r = await pool.query(
      'SELECT uid, login, email, rights, disabled FROM users ORDER BY lower(login)');
    res.json({
      // permanentAdmin : le panneau ne propose le retrait du droit global qu'à lui
      permanentAdmin: req.uid === ADMIN_UID,
      users: r.rows.map(u => ({
        uid: u.uid, login: u.login, email: u.email || '',
        rights: u.rights || {}, disabled: u.disabled,
        protected: u.uid === ADMIN_UID,
      })),
    });
  } catch (e) { console.error(e); res.status(500).json({ error: 'server' }); }
});
/* Cible d'une action : uid valide, existant, et jamais l'administrateur permanent.
   Répond soi-même en cas de refus et renvoie null. */
async function siteTarget(req, res) {
  const uid = parseInt((req.body || {}).uid);
  if (!Number.isInteger(uid)) { res.status(400).json({ error: 'bad_params' }); return null; }
  if (uid === ADMIN_UID) { res.status(403).json({ error: 'protected' }); return null; }
  const r = await pool.query('SELECT uid FROM users WHERE uid=$1', [uid]);
  if (!r.rowCount) { res.status(404).json({ error: 'unknown_player' }); return null; }
  return uid;
}
app.post('/admin/site/login', auth, siteAdminOnly, async (req, res) => {
  try {
    const uid = await siteTarget(req, res);
    if (uid == null) return;
    const username = String((req.body || {}).username || '').trim();
    if (!/^[a-zA-Z0-9._-]{3,20}$/.test(username)) return res.status(400).json({ error: 'bad_username' });
    const dup = await pool.query('SELECT 1 FROM users WHERE lower(login)=lower($1) AND uid<>$2', [username, uid]);
    if (dup.rowCount) return res.status(400).json({ error: 'exists' });
    await pool.query('UPDATE users SET login=$2 WHERE uid=$1', [uid, username]);
    res.json({ login: username });
  } catch (e) { console.error(e); res.status(500).json({ error: 'server' }); }
});
app.post('/admin/site/email', auth, siteAdminOnly, async (req, res) => {
  try {
    const uid = await siteTarget(req, res);
    if (uid == null) return;
    const email = String((req.body || {}).email || '').trim();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return res.status(400).json({ error: 'bad_email' });
    const dup = await pool.query('SELECT 1 FROM users WHERE email=$1 AND uid<>$2', [email, uid]);
    if (dup.rowCount) return res.status(400).json({ error: 'exists' });
    await pool.query('UPDATE users SET email=$2 WHERE uid=$1', [uid, email]);
    res.json({ email });
  } catch (e) { console.error(e); res.status(500).json({ error: 'server' }); }
});
app.post('/admin/site/rights', auth, siteAdminOnly, async (req, res) => {
  try {
    const uid = await siteTarget(req, res);
    if (uid == null) return;
    const b = (req.body || {}).rights;
    if (!b || typeof b !== 'object') return res.status(400).json({ error: 'bad_params' });
    const rights = {};
    for (const k of RIGHT_KEYS) if (b[k]) rights[k] = true;
    // le droit global ne se retire pas d'ici, sauf par l'administrateur permanent :
    // un admin global ne peut dégrader ni un autre admin global, ni lui-même
    if (!rights.global && req.uid !== ADMIN_UID) {
      const cur = await pool.query('SELECT rights FROM users WHERE uid=$1', [uid]);
      if (cur.rowCount && (cur.rows[0].rights || {}).global) {
        return res.status(403).json({ error: 'global_locked' });
      }
    }
    await pool.query('UPDATE users SET rights=$2 WHERE uid=$1', [uid, JSON.stringify(rights)]);
    res.json({ rights });
  } catch (e) { console.error(e); res.status(500).json({ error: 'server' }); }
});
// même purge que la suppression de compte par son propriétaire : toutes les tables
// portant une colonne uid (les trois jeux + sessions), puis users
app.post('/admin/site/delete', auth, siteAdminOnly, async (req, res) => {
  try {
    const uid = await siteTarget(req, res);
    if (uid == null) return;
    const tables = await pool.query(
      `SELECT table_name FROM information_schema.columns
       WHERE table_schema='public' AND column_name='uid' AND table_name<>'users' ORDER BY 1`);
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      for (const t of tables.rows) await client.query(`DELETE FROM "${t.table_name}" WHERE uid=$1`, [uid]);
      await client.query('DELETE FROM users WHERE uid=$1', [uid]);
      await client.query('COMMIT');
    } catch (e) { await client.query('ROLLBACK'); throw e; } finally { client.release(); }
    console.log('[admin] suppression du compte uid=' + uid + ' par uid=' + req.uid);
    res.json({ deleted: true });
  } catch (e) { console.error(e); res.status(500).json({ error: 'server' }); }
});

// entier positif borné, commun aux réglages d'argent et de jetons
function amount(v, max = 99999999) {
  const n = parseInt(v);
  if (!Number.isFinite(n)) return null;
  return Math.max(0, Math.min(max, n));
}

app.get('/admin/players', auth, adminOnly, async (req, res) => {
  try {
    const r = await pool.query(
      `SELECT p.uid, c.login, c.tokens, p.xp, p.money, p.missions_done, p.missions_failed,
              p.kills, p.sys_crashed, p.sys_corrupted, p.score, p.bios, p.offers_gen,
              (SELECT COUNT(*) FROM mt_intrusion_missions m WHERE m.uid = p.uid) AS missions,
              (SELECT COUNT(*) FROM mt_intrusion_viruses v WHERE v.uid = p.uid) AS viruses
       FROM mt_intrusion_players p JOIN users c ON c.uid = p.uid
       ORDER BY p.xp DESC, c.login`);
    // mission en cours de chacun (une seule requête, la table est petite)
    const cur = await pool.query(
      `SELECT DISTINCT ON (uid) uid, gl, mtype, tries, started
       FROM mt_intrusion_missions WHERE finished IS NULL ORDER BY uid, id DESC`);
    const byUid = new Map(cur.rows.map(m => [m.uid, m]));
    res.json({
      players: r.rows.map(p => {
        const m = byUid.get(p.uid);
        return {
          uid: p.uid, login: p.login, tokens: p.tokens, xp: p.xp, gl: gameLevel(p.xp),
          money: p.money, missionsDone: p.missions_done, missionsFailed: p.missions_failed,
          kills: p.kills, sys_crashed: p.sys_crashed, sys_corrupted: p.sys_corrupted,
          score: p.score, bios: p.bios, missions: Number(p.missions), viruses: Number(p.viruses),
          current: m ? { gl: m.gl, mtype: m.mtype, tries: m.tries, started: m.started != null } : null,
        };
      }),
    });
  } catch (e) { console.error(e); res.status(500).json({ error: 'server' }); }
});

// crédits (argent du jeu) — la valeur saisie remplace le total
app.post('/admin/money', auth, adminOnly, async (req, res) => {
  try {
    const uid = parseInt((req.body || {}).uid);
    const value = amount((req.body || {}).value);
    if (!Number.isFinite(uid) || value === null) return res.status(400).json({ error: 'bad_params' });
    const r = await pool.query(
      'UPDATE mt_intrusion_players SET money=$2 WHERE uid=$1 RETURNING money', [uid, value]);
    if (!r.rowCount) return res.status(404).json({ error: 'unknown_player' });
    res.json({ money: r.rows[0].money });
  } catch (e) { console.error(e); res.status(500).json({ error: 'server' }); }
});

// jetons : colonne partagée users.tokens (Snake, Intrusion, Fever)
app.post('/admin/tokens', auth, adminOnly, async (req, res) => {
  try {
    const uid = parseInt((req.body || {}).uid);
    const value = amount((req.body || {}).value);
    if (!Number.isFinite(uid) || value === null) return res.status(400).json({ error: 'bad_params' });
    const r = await pool.query('UPDATE users SET tokens=$2 WHERE uid=$1 RETURNING tokens', [uid, value]);
    if (!r.rowCount) return res.status(404).json({ error: 'unknown_player' });
    res.json({ tokens: r.rows[0].tokens });
  } catch (e) { console.error(e); res.status(500).json({ error: 'server' }); }
});

// nouvelle liste de missions du jour : la mission en cours non terminée est arrêtée et
// comptée comme ratée, puis `offers_gen` est incrémenté — tous les seeds du jour
// changent, donc les cinq contrats proposés sont entièrement redistribués.
app.post('/admin/missions', auth, adminOnly, async (req, res) => {
  try {
    const uid = parseInt((req.body || {}).uid);
    if (!Number.isFinite(uid)) return res.status(400).json({ error: 'bad_params' });
    const p = await pool.query('SELECT xp FROM mt_intrusion_players WHERE uid=$1', [uid]);
    if (!p.rowCount) return res.status(404).json({ error: 'unknown_player' });

    const aborted = await pool.query(
      `UPDATE mt_intrusion_missions SET finished=now(), success=false
       WHERE uid=$1 AND finished IS NULL RETURNING id`, [uid]);
    if (aborted.rowCount) {
      await pool.query(
        'UPDATE mt_intrusion_players SET missions_failed = missions_failed + $2 WHERE uid=$1',
        [uid, aborted.rowCount]);
    }
    const g = await pool.query(
      'UPDATE mt_intrusion_players SET offers_gen = offers_gen + 1 WHERE uid=$1 RETURNING offers_gen', [uid]);

    const gl = gameLevel(p.rows[0].xp);
    const { offers } = await dailyOffers(uid, gl, g.rows[0].offers_gen);
    res.json({
      aborted: aborted.rowCount,
      gen: g.rows[0].offers_gen,
      // pendant les tutoriels la liste du jour n'est pas utilisée : la prochaine mission
      // est créée d'office au prochain /me
      tutorial: gl <= TUTORIAL_MAX_GL,
      offers: offers.map(o => ({ slot: o.slot, gl: o.gl, mtype: o.mtype, prime: o.prime })),
    });
  } catch (e) { console.error(e); res.status(500).json({ error: 'server' }); }
});

// remise à zéro des statistiques : xp/niveau, missions réussies/ratées, systèmes
// neutralisés et historique des missions. Argent, jetons, virus, decks, chipsets et
// fichiers du disque dur ne sont PAS touchés.
// Recalcule le score de tous les joueurs. À lancer après toute modification du
// barème (SCORE) : les scores sont stockés, ils ne se mettent à jour que sur les
// événements qui les font bouger.
// réglages du jeu : bonus quotidien, coffre du jour, renouvellement des missions,
// jetons de mission — voir SET_DEFAULTS pour la liste des champs
app.get('/admin/settings', auth, adminOnly, (req, res) => {
  res.json({ settings: SET, defaults: SET_DEFAULTS });
});
app.post('/admin/settings', auth, adminOnly, async (req, res) => {
  try {
    // le barème du score s'applique rétroactivement : si un coefficient change,
    // les scores stockés de tous les joueurs sont recalculés dans la foulée
    const SCORE_KEYS = ['scoreMission', 'scoreCrash', 'scoreCorrupt', 'scorePack',
      'scoreLevel', 'scoreFile', 'scoreCredit'];
    const before = SCORE_KEYS.map(k => SET[k]).join('|');
    const err = applySettings(req.body || {});
    if (err) return res.status(400).json({ error: err });
    await saveSettings();
    let rescored = 0;
    if (SCORE_KEYS.map(k => SET[k]).join('|') !== before) rescored = await rescoreAll();
    res.json({ settings: SET, rescored });
  } catch (e) { console.error(e); res.status(500).json({ error: 'server' }); }
});

app.post('/admin/rescore', auth, adminOnly, async (req, res) => {
  try {
    const r = await pool.query('SELECT uid FROM mt_intrusion_players ORDER BY uid');
    const out = [];
    for (const row of r.rows) out.push({ uid: row.uid, score: await saveScore(row.uid) });
    res.json({ ok: true, players: out });
  } catch (e) { console.error(e); res.status(500).json({ error: 'server' }); }
});

app.post('/admin/reset', auth, adminOnly, async (req, res) => {
  try {
    const uid = parseInt((req.body || {}).uid);
    if (!Number.isFinite(uid)) return res.status(400).json({ error: 'bad_params' });
    const del = await pool.query('DELETE FROM mt_intrusion_missions WHERE uid=$1 RETURNING id', [uid]);
    const r = await pool.query(
      `UPDATE mt_intrusion_players SET xp=0, missions_done=0, missions_failed=0, kills=0
       WHERE uid=$1 RETURNING uid`, [uid]);
    if (!r.rowCount) return res.status(404).json({ error: 'unknown_player' });
    res.json({ ok: true, missionsDeleted: del.rowCount });
  } catch (e) { console.error(e); res.status(500).json({ error: 'server' }); }
});

// ===== Classement =====
app.get('/ranking', async (req, res) => {
  try {
    const r = await pool.query(
      `SELECT c.login, c.avatar, p.xp, p.money, p.missions_done, p.kills, p.score,
              p.sys_crashed, p.sys_corrupted,
              (SELECT COUNT(*) FROM mt_intrusion_viruses v WHERE v.uid = p.uid)::int AS viruses
       FROM mt_intrusion_players p JOIN users c ON c.uid = p.uid
       WHERE p.uid <> 0                       -- le compte d'administration n'est jamais classé
       ORDER BY p.score DESC, p.xp DESC LIMIT 50`);
    res.json({
      players: r.rows.map((x, i) => ({
        rank: i + 1, login: x.login, avatar: x.avatar || null, gl: gameLevel(x.xp),
        xp: x.xp, money: x.money, missions: x.missions_done, kills: x.kills,
        crashed: x.sys_crashed, corrupted: x.sys_corrupted, viruses: x.viruses,
        score: x.score,
      })),
    });
  } catch (e) { console.error(e); res.status(500).json({ error: 'server' }); }
});

app.use((err, req, res, next) => {
  console.error(err);
  res.status(500).json({ error: 'server' });
});

const PORT = process.env.PORT || 4001;
// Reprise des comptes existants : les points sont reconstitués depuis les missions
// déjà jouées. Les colonnes d'une mission ne gardant que la dernière tentative, le
// total est approché par le bas pour les missions rejouées.
async function backfillScores() {
  const done = await pool.query(
    `SELECT count(*)::int AS n FROM mt_intrusion_players
     WHERE sys_crashed > 0 OR sys_corrupted > 0`);
  if (done.rows[0].n > 0) return;                 // déjà fait
  const ms = await pool.query(
    'SELECT uid, gl, kills, success, goals FROM mt_intrusion_missions');
  const acc = new Map();
  for (const m of ms.rows) {
    const a = acc.get(m.uid) || { missions: 0, kills: 0, packs: 0, crashed: 0, corrupted: 0 };
    if (m.success) a.missions += SCORE.MISSION * m.gl;
    a.kills += SCORE.KILL * m.gl * (m.kills || 0);
    a.packs += SCORE.PACK * m.gl * packsOf(m.goals);
    a.crashed += goalCount(m.goals, 'crash');
    a.corrupted += goalCount(m.goals, 'corrup');
    acc.set(m.uid, a);
  }
  for (const [uid, a] of acc)
    await pool.query(
      `UPDATE mt_intrusion_players SET pts_missions=$2, pts_kills=$3, pts_packs=$4,
       sys_crashed=$5, sys_corrupted=$6 WHERE uid=$1`,
      [uid, a.missions, a.kills, a.packs, a.crashed, a.corrupted]);
  const all = await pool.query('SELECT uid FROM mt_intrusion_players');
  // (les compteurs sont réécrits, pas incrémentés : rejouer ce rattrapage est sans risque)
  for (const row of all.rows) await saveScore(row.uid);
  console.log('scores initialisés pour ' + all.rowCount + ' joueur(s)');
}

// Reprise des colonnes pts_crashed/pts_corrupted (unités de base niveau × systèmes),
// reconstituées depuis les objectifs des missions déjà jouées — même approximation
// par le bas que backfillScores pour les missions rejouées.
async function backfillCrashCorrupt() {
  const done = await pool.query(
    `SELECT count(*)::int AS n FROM mt_intrusion_players
     WHERE pts_crashed > 0 OR pts_corrupted > 0`);
  if (done.rows[0].n > 0) return;                 // déjà fait
  const ms = await pool.query('SELECT uid, gl, goals FROM mt_intrusion_missions');
  const acc = new Map();
  for (const m of ms.rows) {
    const a = acc.get(m.uid) || { crashed: 0, corrupted: 0 };
    a.crashed += m.gl * goalCount(m.goals, 'crash');
    a.corrupted += m.gl * goalCount(m.goals, 'corrup');
    acc.set(m.uid, a);
  }
  for (const [uid, a] of acc)
    await pool.query(
      'UPDATE mt_intrusion_players SET pts_crashed=$2, pts_corrupted=$3 WHERE uid=$1',
      [uid, a.crashed, a.corrupted]);
  const n = await rescoreAll();
  console.log('crash/corrupt repris pour ' + acc.size + ' joueur(s), ' + n + ' score(s) recalculé(s)');
}

// recalcule le score stocké de tous les joueurs (barème modifié)
async function rescoreAll() {
  const all = await pool.query('SELECT uid FROM mt_intrusion_players');
  for (const row of all.rows) await saveScore(row.uid);
  return all.rowCount;
}

initDb().then(loadSettings).then(backfillScores).then(backfillCrashCorrupt).then(() => {
  app.listen(PORT, '127.0.0.1', () => console.log('intrusion-server sur 127.0.0.1:' + PORT));
}).catch(e => {
  console.error('initDb failed', e);
  process.exit(1);
});
