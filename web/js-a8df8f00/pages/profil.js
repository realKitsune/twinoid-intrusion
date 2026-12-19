import { api, esc, initHeader } from '../site.js';
import { t, LANG } from '../tidbar.js';

const root = document.getElementById('profil-root');
const nb = (n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, '\u202f');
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

async function refresh() {
  const p = await initHeader();
  if (!p) {
    root.innerHTML = `<div class="int-panel int-frame"><p>${t('<a href="connexion">Connectez-vous</a> pour voir votre profil.')}</p></div>`;
    return;
  }
  const m = p.mission;
  let html = `<div class="int-panel int-frame"><h2>${t('Agent')} ${esc(p.login)}</h2>
    <table class="int-table">
      <tr><td>${t('Niveau')}</td><td><b style="color:#f4e76e">${p.gl}</b> (${p.xp} xp —
        ${p.nextXp >= 9999 ? t('niveau maximum') : t('prochain niveau à %1 xp', p.nextXp)})</td></tr>
      <tr><td>${t('Crédits')}</td><td>${p.money} ¢</td></tr>
      <tr><td>${t('Chipset équipé')}</td><td>${p.chip ? esc(p.chip) : '—'}</td></tr>
      <tr><td>BIOS</td><td>${p.bios}</td></tr>
      <tr><td>${t('Missions réussies / ratées')}</td><td>${p.missionsDone} / ${p.missionsFailed}</td></tr>
      <tr><td>${t('Systèmes neutralisés')}</td><td>${p.kills}</td></tr>
      <tr><td>${t('— crashés')}</td><td>${p.crashed || 0}</td></tr>
      <tr><td>${t('— corrompus')}</td><td>${p.corrupted || 0}</td></tr>
      <tr><td>Score</td><td><b style="color:#f4e76e">${nb(p.score || 0)}</b> pts
        (<a href="#" id="score-help" class="int-link">${t('détails score')}</a>)</td></tr>
    </table></div>`;

  if (m) {
    html += `<div class="int-panel int-frame"><h2>${t('Mission en cours')}</h2>
      <p><b>${esc(t(MTYPE_LABELS[m.type] || m.type))}</b> — ${t('niveau')} ${m.gl}</p>
      <p>${t('Prime actuelle :')} <b style="color:#f4e76e">${m.currentPrime} ¢</b>
        ${t('(base %1 ¢, %2 tentative(s) sur %3)', m.prime, m.tries, m.maxTries)}</p>
      <p style="margin-top:8px">
        <a class="int-btn" href="./">${t('Lancer la mission')}</a>
        <button class="int-btn" id="reroll">${t('Abandonner la mission')}</button></p></div>`;
  } else {
    html += `<div class="int-panel int-frame"><h2>${t('Aucune mission en cours')}</h2>
      <p>${t('Retenez votre prochain contrat dans la liste du jour.')}</p>
      <p style="margin-top:8px"><a class="int-btn" href="./">${t('Voir les missions du jour')}</a></p></div>`;
  }

  // préférences
  const pr = p.prefs;
  const chk = (k, v, label) =>
    `<label style="margin-right:14px"><input type="checkbox" data-pref="${k}" ${v ? 'checked' : ''}> ${label}</label>`;
  html += `<div class="int-panel int-frame"><h2>${t('Préférences')}</h2><p>
    ${chk('sfx', pr.sfx, t('Effets sonores'))}
    ${chk('ambiant', pr.ambiant, t('Ambiances'))}
    ${chk('beat', pr.beat, t('Musiques'))}
    ${chk('low', pr.low, t('Qualité réduite'))}
    ${chk('leet', pr.leet, t('Mode 1337 (ligne de commande)'))}
    ${chk('adult', pr.adult, t('Contenu adulte'))}</p>
    <p style="margin-top:8px;color:#8d8a6a">${t('Fichier de config (mode 1337, ex : <code>alias d=avdmg1</code>) :')}</p>
    <p><textarea class="int-input" id="pref-cfg" rows="4" style="width:100%">${esc(pr.cfg)}</textarea></p>
    <p><button class="int-btn" id="pref-save">${t('Enregistrer')}</button>
      <a href="#" id="cmd-help" class="int-link">${t('Aide mode commande')}</a>
      <span id="pref-msg" style="color:#f4e76e"></span></p></div>`;

  // les fichiers copiés ont leur propre page, comme dans le bandeau d'origine
  html += `<div class="int-panel int-frame"><h2>${t('Disque dur')}</h2>
    <p>${t(p.files.length > 1 ? '%1 fichiers récupérés' : '%1 fichier récupéré', p.files.length)} —
    <a href="disque">${t('ouvrir le disque dur')}</a></p></div>`;

  // historique
  html += `<div class="int-panel int-frame"><h2>${t('Dernières missions')}</h2><table class="int-table">
    <tr><th>Mission</th><th>${t('Niv.')}</th><th>${t('Résultat')}</th><th>${t('Gain')}</th><th>${t('Jetons')}</th><th>Kills</th></tr>`;
  for (const h of p.history)
    html += `<tr><td>${esc(t(MTYPE_LABELS[h.mtype] || h.mtype))}</td><td>${h.gl}</td>
      <td>${h.success ? `<span style="color:#f4e76e">${t('réussie')}</span>` : `<span style="color:#e07a55">${t('ratée')}</span>`}</td>
      <td>${h.earned} ¢</td><td>${h.tokens ? '+' + h.tokens : '—'}</td><td>${h.kills}</td></tr>`;
  html += '</table></div>';

  root.innerHTML = html;

  const sh = document.getElementById('score-help');
  if (sh) sh.onclick = (e) => { e.preventDefault(); showScoreDetail(p); };

  const help = document.getElementById('cmd-help');
  if (help) help.onclick = (e) => { e.preventDefault(); showCmdHelp(); };

  const reroll = document.getElementById('reroll');
  if (reroll) reroll.onclick = async () => {
    if (!confirm(t('Abandonner la mission en cours ? (comptée comme ratée)'))) return;
    await api('/mission/reroll', { method: 'POST' });
    refresh();
  };
  document.getElementById('pref-save').onclick = async () => {
    const body = { cfg: document.getElementById('pref-cfg').value };
    root.querySelectorAll('[data-pref]').forEach(c => { body[c.dataset.pref] = c.checked; });
    const r = await api('/prefs', { method: 'POST', body: JSON.stringify(body) });
    document.getElementById('pref-msg').textContent = r.success ? 'Enregistré.' : 'Erreur.';
  };
}
refresh().catch((e) => {
  // sans ce garde-fou la page reste indéfiniment sur « Chargement… »
  console.error(e);
  if (root) root.innerHTML = '<div class="int-panel int-frame"><h2>Erreur</h2>' +
    '<p>Impossible d\'afficher cette page : ' + esc(e.message) + '</p>' +
    '<p><a class="int-btn" href="./">Réessayer</a></p></div>';
});

// Aide du mode 1337 : la ligne de commande prend un virus puis sa cible, plus les
// touches d'édition ; les alias viennent du fichier de configuration.
const CMD_ROWS = [
  ['<code>virus fichier</code>', 'Lance le virus sur ce fichier du dossier courant (<code>dmgm rapport.doc</code>).'],
  ['<code>virus</code>', 'Lance le virus sur la cible sélectionnée à l\'écran.'],
  ['<code>virus ..</code>', 'Lance le virus sur le dossier parent (virus de type dossier).'],
  ['<b>Tab</b>', 'Complète le nom du virus ou du fichier ; répété, il parcourt les propositions (cliquables).'],
  ['<b>↑</b> / <b>↓</b>', 'Rappelle les commandes précédentes ; <b>Échap</b> vide la ligne.'],
];

// fenêtre modale : fermeture par le bouton, par Échap ou en cliquant à côté
function openModal(inner) {
  const old = document.getElementById('int-modal');
  if (old) old.remove();
  const el = document.createElement('div');
  el.id = 'int-modal';
  el.className = 'int-modal';
  el.innerHTML = `<div class="int-modal-box int-panel int-frame">${inner}
      <p style="margin-top:10px"><button class="int-btn" id="int-modal-close">${t('Fermer')}</button></p>
    </div>`;
  document.body.appendChild(el);
  const close = () => el.remove();
  el.querySelector('#int-modal-close').onclick = close;
  el.onclick = (e) => { if (e.target === el) close(); };
  document.addEventListener('keydown', function esc(e) {
    if (e.key === 'Escape') { close(); document.removeEventListener('keydown', esc); }
  });
}

// Détail du score : ce qui a été investi en équipement d'un côté, ce qui a été
// accompli de l'autre. L'équipement compte pour son prix d'achat, crédit pour
// point ; les crédits gardés en caisse ne valent qu'un point pour dix.
function showScoreDetail(p) {
  const d = p.scoreDetail || {};
  const row = (label, v) => (v ? `<tr><td>${label}</td><td class="sc-v">${nb(v)}</td></tr>` : '');
  const bloc = (titre, lignes) => (lignes ? `<tr><th colspan="2">${titre}</th></tr>${lignes}` : '');
  openModal(`<h2>${t('Détail du score')}</h2>
    <table class="int-table">
      ${bloc(t('Équipement'), row(t('Virus achetés'), d.virus) + row('Chipsets', d.chipsets)
        + row('BIOS', d.bios) + row('Decks', d.decks))}
      ${bloc(t('Trésorerie'), row(t('Crédits en caisse <i>(%1 pour 1)</i>', p.scoreCredit || 10), d.money))}
      ${bloc(t('Accomplissements'), row(t('Missions réussies'), d.missions)
        + row(t('Systèmes crashés'), d.crashed) + row(t('Systèmes corrompus'), d.corrupted)
        + row(t('Packs ouverts'), d.packs)
        + row(t('Niveau'), d.level) + row(t('Disque dur'), d.files))}
      <tr><td><b>Total</b></td><td class="sc-v"><b style="color:#f4e76e">${nb(p.score || 0)}</b></td></tr>
    </table>
    <p style="margin-top:8px;color:#8d8a6a">${t("Un crédit dépensé en équipement vaut un point ; laissé en caisse, il en faut %1 pour un point. S'équiper rapporte donc, thésauriser beaucoup moins.", p.scoreCredit || 10)}</p>`);
}

function showCmdHelp() {
  const rows = CMD_ROWS.map(([c, d]) => `<tr><td>${c}</td><td>${t(d)}</td></tr>`).join('');
  openModal(`<h2>${t('Mode 1337 — ligne de commande')}</h2>
      <p>${t('Une fois connecté à une machine, la ligne de commande remplace les clics : on tape le nom court du virus, puis celui du fichier visé.')}</p>
      <table class="int-table"><tr><th>${t('Commande')}</th><th>${t('Effet')}</th></tr>${rows}</table>
      <h2 style="margin-top:12px">Alias</h2>
      <p>${t("Le fichier de configuration ne connaît qu'une instruction, <code>alias</code>, qui donne un raccourci à un nom de virus. Une déclaration par ligne, <code>#</code> commençant un commentaire :")}</p>
      <p><code>alias d = avdmg1<br>alias k = kill&nbsp;&nbsp;&nbsp;# le virus tueur</code></p>
      <p>${t('Ensuite <code>d rapport.doc</code> revient à écrire <code>avdmg1 rapport.doc</code>.')}
      Les alias sont aussi proposés par la complétion.</p>`);
}
