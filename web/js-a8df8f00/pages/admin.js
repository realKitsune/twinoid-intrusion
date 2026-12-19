// Page d'administration (uid 0). Le masquage côté client n'est que cosmétique :
// toutes les routes /admin/* revérifient l'identité côté serveur.
import { api, esc, me, initHeader } from '../site.js';
import { t } from '../tidbar.js';

const root = document.getElementById('admin-root');
const MSG_HOLD = 4000;

const MTYPE_LABELS = {
  MTutorial: 'Tutoriel : premier pas', MTutorialDelete: 'Tutoriel : nettoyage',
  MTutorialBypass: 'Tutoriel : firewall', MDelete: 'Effacement de fichier', MDeliverFile: 'Dépôt de fichier',
  MDeleteAll: 'Purge de fichiers', MCopy: 'Copie de fichier', MSteal: 'Vol de fichier',
  MCrashPrinter: 'Crash imprimante', MCrashTerminal: 'Crash terminal', MCrashDB: 'Crash base de données',
  MCleanTerminal: 'Nettoyage de terminal', MCopyMail: 'Copie de mail', MFindMails: 'Recherche de mails',
  MPasswords: 'Vol de mots de passe', MCleanSecurity: 'Sabotage sécurité', MCamRec: 'Vol de vidéo',
  MCleanCriminal: 'Casier judiciaire', MSpy: 'Espionnage', MCompromiseMail: 'Mail compromettant',
  MFalsifyCam: 'Falsification caméra', MSpyCam: 'Mouchards caméras', MArrest: 'Fausse arrestation',
  MCorruptDisplay: 'Piratage d\'affichage', MModerate: 'Modération musclée',
  MOverwriteFiles: 'Vandalisme de fichiers', MGameHack: 'Triche en ligne', MInfectNet: 'Infection réseau',
  MGetVirus: 'Récolte de virus', MTV: 'Piratage TV', MTVTheft: 'Vol d\'émission', MTVCrash: 'Crash TV',
};
const mtype = (x) => t(MTYPE_LABELS[x] || x);
const fmt = (n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');

// disquettes de la liste des contrats : verte = mission remplie, rouge = échouée
const disk = (f, alt) =>
  `<img class="adm-disk" src="img/site/design/${f}.png" width="16" height="16" alt="${alt}">`;
const DISK_OK = disk('mission_done', 'réussies');
const DISK_KO = disk('mission_blocked', 'ratées');
// icônes d'état des machines, reprises du sicon des nœuds réseau : dans le SWF, le
// label « corrupt » désigne la machine crashée et « smile » celle passée sous contrôle
const SYS_CRASHED = `<img class="adm-disk" src="img/site/icons/sys_crashed.png" width="16" height="16" alt="crashés">`;
const SYS_CORRUPTED = `<img class="adm-disk" src="img/site/icons/sys_corrupted.png" width="16" height="16" alt="corrompus">`;
// même jeton que le badge du bandeau, collé à la valeur dans la colonne
const TOKEN_ICON = '<img class="tok-ico" src="img/site/icons/token.png" width="12" height="12" alt="">';

// la liste tient sur 15 lignes ; au-delà, une pagination apparaît sous le tableau
const PAGE_SIZE = 15;
let page = 0;
let filter = '';
let players = [];

// recherche insensible à la casse et aux accents
const norm = (t) => String(t).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
let msgText = '', msgErr = false, msgTimer = null;

/* Le message vit hors du DOM : render() le recrée à chaque rafraîchissement. */
function paintMsg() {
  const el = document.getElementById('adm-msg');
  if (!el) return;
  el.textContent = msgText;
  el.classList.toggle('on', !!msgText);
  el.classList.toggle('err', msgErr);
}
function msg(text, isErr = false) {
  msgText = text; msgErr = isErr;
  paintMsg();
  clearTimeout(msgTimer);
  msgTimer = setTimeout(() => { msgText = ''; paintMsg(); }, MSG_HOLD);
}

// ---- boîtes de dialogue ------------------------------------------------------
function modal(inner, wire) {
  const el = document.createElement('div');
  el.className = 'int-modal';
  el.innerHTML = `<div class="int-modal-box int-panel adm-box">${inner}</div>`;
  document.body.appendChild(el);
  return new Promise(resolve => {
    const close = (v) => { document.removeEventListener('keydown', onKey); el.remove(); resolve(v); };
    function onKey(e) { if (e.key === 'Escape') close(null); else if (e.key === 'Enter') wire.accept(el, close); }
    el.addEventListener('mousedown', e => { if (e.target === el) close(null); });
    document.addEventListener('keydown', onKey);
    wire.init(el, close);
  });
}

/* Saisie d'un nombre, pré-remplie avec la valeur actuelle : ce qui est saisi
   remplace le total (pas d'incrément). */
function askNumber(title, sub, current, unit) {
  return modal(`
    <h2>${esc(title)}</h2>
    <p class="adm-cur">${sub}</p>
    <input type="number" class="adm-input" id="adm-v" value="${current}" min="0" step="1">
    <p class="adm-cur">${t('la valeur saisie remplace le total (%1)', esc(unit))}</p>
    <div class="adm-acts">
      <button class="int-btn adm-btn" id="adm-ok">${t('valider')}</button>
      <button class="int-btn adm-btn" id="adm-no">${t('annuler')}</button>
    </div>`, {
    accept(el, close) {
      const input = el.querySelector('#adm-v');
      const v = parseInt(input.value);
      if (!Number.isFinite(v) || v < 0) { input.classList.add('bad'); input.focus(); return; }
      close(v);
    },
    init(el, close) {
      const input = el.querySelector('#adm-v');
      el.querySelector('#adm-ok').onclick = () => this.accept(el, close);
      el.querySelector('#adm-no').onclick = () => close(null);
      input.oninput = () => input.classList.remove('bad');
      input.focus(); input.select();
    },
  });
}

/* Confirmation : liste ce qui va être fait avant de valider. */
function askConfirm(title, bodyHtml, okLabel) {
  return modal(`
    <h2>${esc(title)}</h2>
    ${bodyHtml}
    <div class="adm-acts">
      <button class="int-btn adm-btn" id="adm-ok">${esc(okLabel)}</button>
      <button class="int-btn adm-btn" id="adm-no">${t('annuler')}</button>
    </div>`, {
    accept(el, close) { close(true); },
    init(el, close) {
      el.querySelector('#adm-ok').onclick = () => close(true);
      el.querySelector('#adm-no').onclick = () => close(null);
      el.querySelector('#adm-no').focus();
    },
  });
}

// ---- actions -----------------------------------------------------------------
async function post(path, body) {
  const r = await api(path, { method: 'POST', body: JSON.stringify(body) });
  return r || { error: 'server' };
}

const ACTIONS = {
  async money(p) {
    const v = await askNumber(t('Crédits'), t('%1 — actuellement <b>%2</b>', esc(p.login), fmt(p.money) + ' ¢'), p.money, t('crédits'));
    if (v === null) return false;
    if (v === p.money) { msg(t('crédits inchangés')); return false; }
    const r = await post('/admin/money', { uid: p.uid, value: v });
    if (r.error) { msg(t('erreur : %1', r.error), true); return false; }
    msg(t('crédits de %1 : %2', p.login, fmt(r.money) + ' ¢'));
    return true;
  },

  async tokens(p) {
    const v = await askNumber(t('Jetons'), t('%1 — actuellement <b>%2</b>', esc(p.login), fmt(p.tokens)),
      p.tokens, t('jetons'));
    if (v === null) return false;
    if (v === p.tokens) { msg(t('jetons inchangés')); return false; }
    const r = await post('/admin/tokens', { uid: p.uid, value: v });
    if (r.error) { msg(t('erreur : %1', r.error), true); return false; }
    msg(t('jetons de %1 : %2', p.login, fmt(r.tokens)));
    return true;
  },

  async missions(p) {
    const cur = p.current
      ? `<p class="adm-warn">${t('La mission en cours (%1, niveau %2) sera arrêtée et comptée comme <b>ratée</b>.', esc(mtype(p.current.mtype)), p.current.gl)}</p>`
      : `<p class="adm-cur">${t('Aucune mission en cours.')}</p>`;
    const ok = await askConfirm(t('Nouvelle liste de missions'),
      `<p>${t('%1 : les cinq contrats du jour seront entièrement redistribués.', esc(p.login))}</p>${cur}`,
      t('redistribuer'));
    if (!ok) return false;
    const r = await post('/admin/missions', { uid: p.uid });
    if (r.error) { msg(t('erreur : %1', r.error), true); return false; }
    const list = r.offers.map(o => t('niv.%1 %2', o.gl, mtype(o.mtype))).join(', ');
    msg((r.aborted ? t('mission en cours ratée — ') : '')
      + (r.tutorial ? t("joueur en tutoriel : la prochaine mission est créée d'office")
        : t('nouvelle liste : %1', list)));
    return true;
  },

  async reset(p) {
    const ok = await askConfirm(t('Remise à zéro des statistiques'),
      `<p>${t('Pour <b>%1</b>, seront remis à zéro :', esc(p.login))}</p>
       <ul>
         <li>${t('expérience (%1 xp, niveau %2) → niveau 1', p.xp, p.gl)}</li>
         <li>${t('missions réussies (%1) et ratées (%2)', p.missionsDone, p.missionsFailed)}</li>
         <li>${t('systèmes neutralisés (%1 — %2 %3 %4 %5)', p.kills, p.sys_crashed || 0, SYS_CRASHED, p.sys_corrupted || 0, SYS_CORRUPTED)}</li>
         <li>${t('historique des missions (%1 enregistrée(s)), mission en cours comprise', p.missions)}</li>
       </ul>
       <p class="adm-cur">${t('Conservés : crédits, jetons, virus, decks, chipsets et disque dur.')}</p>
       <p class="adm-warn">${t('Cette action est irréversible.')}</p>`,
      t('remettre à zéro'));
    if (!ok) return false;
    const r = await post('/admin/reset', { uid: p.uid });
    if (r.error) { msg(t('erreur : %1', r.error), true); return false; }
    msg(t('statistiques de %1 remises à zéro (%2 mission(s) effacée(s))', p.login, r.missionsDeleted));
    return true;
  },
};

// ---- réglages du jeu ---------------------------------------------------------
// Panneau persistant : render() recrée tout le contenu à chaque frappe dans la
// recherche, on garde donc le même nœud DOM (les valeurs saisies survivent) et on
// le raccroche au passage.
let setBox = null;
const SET_ERRS = {
  bad_bonus_range: 'bonus : min > max',
  bad_box_tokens_range: 'coffre (jetons) : min > max',
  bad_box_money_range: 'coffre (crédits) : min > max',
  bad_mission_range: 'jetons de mission : min > max',
  bad_scoreCredit: 'crédits pour 1 point : minimum 1',
};
function buildSettings(s) {
  setBox = document.createElement('div');
  setBox.innerHTML = `<div class="int-panel int-frame adm-settings">
    <h2>${t('Réglages du jeu')}</h2>
    <div class="adm-set-grid">
      <fieldset><legend>${t('Bonus jetons du jour')}</legend>
        <label>min <input type="number" class="adm-input" id="set-bonusMin" value="${s.bonusMin}" min="0" step="1"></label>
        <label>max <input type="number" class="adm-input" id="set-bonusMax" value="${s.bonusMax}" min="0" step="1"></label>
      </fieldset>
      <fieldset><legend>${t('Coffre du jour : jetons')}</legend>
        <label>min <input type="number" class="adm-input" id="set-boxTokensMin" value="${s.boxTokensMin}" min="0" step="1"></label>
        <label>max <input type="number" class="adm-input" id="set-boxTokensMax" value="${s.boxTokensMax}" min="0" step="1"></label>
      </fieldset>
      <fieldset><legend>${t('Coffre du jour : crédits')}</legend>
        <label>min <input type="number" class="adm-input" id="set-boxMoneyMin" value="${s.boxMoneyMin}" min="0" step="100"></label>
        <label>max <input type="number" class="adm-input" id="set-boxMoneyMax" value="${s.boxMoneyMax}" min="0" step="100"></label>
      </fieldset>
      <fieldset><legend>${t('Missions')}</legend>
        <label>${t('prix du renouvellement (jetons)')}
          <input type="number" class="adm-input" id="set-rerollCost" value="${s.rerollCost}" min="0" step="1"></label>
        <label>${t('jetons par niveau, min')}
          <input type="number" class="adm-input" id="set-missionTokensMin" value="${s.missionTokensMin}" min="0" step="1"></label>
        <label>${t('jetons par niveau, max')}
          <input type="number" class="adm-input" id="set-missionTokensMax" value="${s.missionTokensMax}" min="0" step="1"></label>
      </fieldset>
      <fieldset class="adm-set-wide"><legend>${t('Barème du score')}</legend>
        <div class="adm-set-cols">
          <label><span>${t('mission réussie (× niveau)')}</span>
            <input type="number" class="adm-input" id="set-scoreMission" value="${s.scoreMission}" min="0" step="1"></label>
          <label><span>${t('système crashé %1 (× niveau)', SYS_CRASHED)}</span>
            <input type="number" class="adm-input" id="set-scoreCrash" value="${s.scoreCrash}" min="0" step="1"></label>
          <label><span>${t('système corrompu %1 (× niveau)', SYS_CORRUPTED)}</span>
            <input type="number" class="adm-input" id="set-scoreCorrupt" value="${s.scoreCorrupt}" min="0" step="1"></label>
          <label><span>${t('pack ouvert (× niveau)')}</span>
            <input type="number" class="adm-input" id="set-scorePack" value="${s.scorePack}" min="0" step="1"></label>
          <label><span>${t('niveau du joueur (×)')}</span>
            <input type="number" class="adm-input" id="set-scoreLevel" value="${s.scoreLevel}" min="0" step="1"></label>
          <label><span>${t('fichier gardé sur le disque')}</span>
            <input type="number" class="adm-input" id="set-scoreFile" value="${s.scoreFile}" min="0" step="1"></label>
          <label><span>${t('crédits en caisse pour 1 point')}</span>
            <input type="number" class="adm-input" id="set-scoreCredit" value="${s.scoreCredit}" min="1" step="1"></label>
        </div>
        <p class="adm-cur">${t('appliqué rétroactivement : les scores sont recalculés')}</p>
      </fieldset>
    </div>
    <p class="adm-set-act"><button type="button" class="int-btn adm-btn" id="set-save">${t('enregistrer')}</button>
      <span class="adm-msg" id="set-msg"></span></p>
  </div>`;
  setBox.querySelector('#set-save').onclick = saveSettings;
}
// le retour d'enregistrement s'affiche à côté du bouton, pas dans le message de la
// liste des joueurs (le panneau persiste, l'élément n'est jamais recréé)
let setMsgTimer = null;
function setMsg(text, isErr = false) {
  const el = setBox.querySelector('#set-msg');
  el.textContent = text;
  el.classList.toggle('err', isErr);
  el.classList.add('on');
  clearTimeout(setMsgTimer);
  setMsgTimer = setTimeout(() => el.classList.remove('on'), MSG_HOLD);
}
async function saveSettings() {
  const btn = setBox.querySelector('#set-save');
  const num = (id) => parseInt(setBox.querySelector('#' + id).value);
  const body = {
    bonusMin: num('set-bonusMin'), bonusMax: num('set-bonusMax'),
    boxTokensMin: num('set-boxTokensMin'), boxTokensMax: num('set-boxTokensMax'),
    boxMoneyMin: num('set-boxMoneyMin'), boxMoneyMax: num('set-boxMoneyMax'),
    rerollCost: num('set-rerollCost'),
    missionTokensMin: num('set-missionTokensMin'), missionTokensMax: num('set-missionTokensMax'),
    scoreMission: num('set-scoreMission'), scoreCrash: num('set-scoreCrash'),
    scoreCorrupt: num('set-scoreCorrupt'), scorePack: num('set-scorePack'),
    scoreLevel: num('set-scoreLevel'), scoreFile: num('set-scoreFile'),
    scoreCredit: num('set-scoreCredit'),
  };
  btn.disabled = true;
  try {
    const r = await post('/admin/settings', body);
    setMsg(r.error ? t('erreur : %1', SET_ERRS[r.error] ? t(SET_ERRS[r.error]) : r.error)
      : t('réglages enregistrés') + (r.rescored ? t(' — %1 score(s) recalculé(s)', r.rescored) : ''), !!r.error);
    // le barème a pu changer : la colonne Score de la liste est rafraîchie
    if (!r.error && r.rescored) await load();
  } finally { btn.disabled = false; }
}

// ---- rendu -------------------------------------------------------------------
function render() {
  const q = norm(filter.trim());
  const found = players.map((p, i) => [p, i]).filter(([p]) => !q || norm(p.login).includes(q));
  const pageCount = Math.max(1, Math.ceil(found.length / PAGE_SIZE));
  if (page >= pageCount) page = pageCount - 1;         // la liste a pu raccourcir
  const rows = found.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE).map(([p, i]) => {
    const cur = p.current
      ? `${esc(mtype(p.current.mtype))} <span class="adm-cur">${t('niv.')}${p.current.gl},
         ${t('%1 essai(s)', p.current.tries)}${p.current.started ? t(', lancée') : ''}</span>`
      : '<span class="adm-cur">—</span>';
    return `<tr data-i="${i}">
      <td>${esc(p.login)}</td>
      <td class="adm-num">${p.gl} <span class="adm-cur">(${p.xp} xp)</span></td>
      <td class="adm-num">${fmt(p.money)} ¢</td>
      <td>${cur}</td>
      <td class="adm-num">${p.missionsDone} / ${p.missionsFailed}</td>
      <td class="adm-num">${p.sys_crashed || 0}</td>
      <td class="adm-num">${p.sys_corrupted || 0}</td>
      <td class="adm-num">${p.score || 0}</td>
      <td class="adm-num tok">${fmt(p.tokens)}${TOKEN_ICON}</td>
      <td class="adm-act">
        <span class="adm-dd">
          <button type="button" class="int-btn adm-btn adm-toggle">${t('Actions')} ▾</button>
          <span class="adm-menu">
            <button type="button" class="int-btn" data-a="missions"
              title="${t('Redistribue les cinq contrats du jour')}">${t('Nouvelles missions')}</button>
            <button type="button" class="int-btn" data-a="money">${t('Modifier crédits')}</button>
            <button type="button" class="int-btn" data-a="tokens">${t('Modifier jetons')}</button>
            <button type="button" class="int-btn" data-a="reset"
              title="${t('Remet les statistiques à zéro')}">${t('Reset progression')}</button>
          </span>
        </span>
      </td></tr>`;
  }).join('');

  root.innerHTML = `<div class="int-panel int-frame">
    <h2>${t('Liste des joueurs')}</h2>
    <p class="adm-search">
      <input type="search" id="adm-q" class="adm-input" placeholder="${t('rechercher un agent')}"
        value="${esc(filter)}" autocomplete="off">
      ${q ? `<span class="adm-cur">${t('%1 résultat(s) sur %2', found.length, players.length)}</span>` : ''}
    </p>
    <table class="int-table">
      <tr><th>${t('Agent')}</th><th class="adm-num">${t('Niveau')}</th><th class="adm-num">${t('Crédits')}</th>
        <th>${t('Mission en cours')}</th>
        <th class="adm-num" title="${t('missions réussies / ratées')}">${DISK_OK}/${DISK_KO}</th>
        <th class="adm-num" title="${t('systèmes crashés (mis hors service)')}">${SYS_CRASHED}</th>
        <th class="adm-num" title="${t('systèmes corrompus (passés sous contrôle)')}">${SYS_CORRUPTED}</th>
        <th class="adm-num">${t('Score')}</th>
        <th class="adm-num">${t('Jetons')}</th><th>${t('Actions')}</th></tr>
      ${rows || `<tr><td colspan="8" class="adm-cur">${t('aucun agent ne correspond')}</td></tr>`}
    </table>
    ${pageCount > 1 ? `<div class="adm-pager">
      <button type="button" class="int-btn adm-btn" data-p="prev"${page === 0 ? ' disabled' : ''}>‹</button>
      <span class="adm-cur">${t('page %1 / %2 — %3 agents', page + 1, pageCount, found.length)}</span>
      <button type="button" class="int-btn adm-btn" data-p="next"${page >= pageCount - 1 ? ' disabled' : ''}>›</button>
    </div>` : ''}
    <div class="adm-msg" id="adm-msg"></div>
  </div>
  <div id="adm-set-slot"></div>`;

  // le panneau des réglages est un nœud persistant : on le raccroche tel quel
  if (setBox) root.querySelector('#adm-set-slot').appendChild(setBox);

  root.querySelectorAll('button[data-a]').forEach(b => {
    b.onclick = async () => {
      const p = players[parseInt(b.closest('tr').dataset.i)];
      closeMenus();
      b.disabled = true;
      try {
        const changed = await ACTIONS[b.dataset.a](p);
        if (changed) await load();
      } finally { b.disabled = false; }
    };
  });

  // le champ est recréé à chaque rendu : on lui rend le focus et le curseur
  const qEl = document.getElementById('adm-q');
  if (qEl) {
    qEl.oninput = () => { filter = qEl.value; page = 0; render(); };
    if (filter) { qEl.focus(); qEl.setSelectionRange(qEl.value.length, qEl.value.length); }
  }

  root.querySelectorAll('button[data-p]').forEach(b => {
    b.onclick = (e) => { e.stopPropagation(); page += b.dataset.p === 'next' ? 1 : -1; render(); };
  });

  // dropdown « Actions » : ouvre celui de la ligne, referme les autres
  root.querySelectorAll('.adm-toggle').forEach(t => {
    t.onclick = (e) => {
      e.stopPropagation();
      const dd = t.closest('.adm-dd');
      const open = dd.classList.contains('open');
      closeMenus();
      if (!open) dd.classList.add('open');
    };
  });
  paintMsg();
}

function closeMenus() {
  root.querySelectorAll('.adm-dd.open').forEach(d => d.classList.remove('open'));
}
// clic ailleurs (ou Échap) : on referme (posé une seule fois, hors de render)
document.addEventListener('click', closeMenus);
document.addEventListener('keydown', e => { if (e.key === 'Escape') closeMenus(); });

async function load() {
  const r = await api('/admin/players');
  if (!r || r.error) {
    root.innerHTML = `<div class="int-panel int-frame"><h2>Administration</h2>
      <p class="adm-denied">${t('Chargement impossible (%1).', esc((r && r.error) || 'erreur'))}</p></div>`;
    return;
  }
  players = r.players || [];
  render();
  // le badge de jetons du bandeau suit les modifications faites ici
  initHeader(await me(true));
}

async function main() {
  const p = await me();
  if (!p || p.error) {
    root.innerHTML = '<div class="int-panel int-frame"><h2>Administration</h2>'
      + `<p>${t('<a href="connexion">Connectez-vous</a> pour accéder à cette page.')}</p></div>`;
    return;
  }
  if (!p.admin) {
    root.innerHTML = '<div class="int-panel int-frame"><h2>Administration</h2>'
      + `<p class="adm-denied">${t("Cette page est réservée à l'administrateur.")}</p></div>`;
    return;
  }
  const sr = await api('/admin/settings');
  if (sr && sr.settings) buildSettings(sr.settings);
  await load();
}

main().catch(e => {
  console.error(e);
  root.innerHTML = '<div class="int-panel int-frame"><h2>Erreur</h2><p>'
    + esc(e.message) + '</p></div>';
});
