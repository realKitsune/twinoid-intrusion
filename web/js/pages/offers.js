// Liste des missions du jour : le joueur retient son contrat avant de lancer le jeu.
// Les briefings sont reconstruits ici à partir du couple seed/niveau fourni par le
// serveur, exactement comme le jeu reconstruit la mission qu'il va lancer.
import { TD } from '../game/textdata.js';
import { t, LANG } from '../tidbar.js';
import { MissionGen } from '../game/missiongen.js';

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

const DIFF = {
  easy: { icon: 'mission_easy.png', label: t('facile') },
  medium: { icon: 'mission_medium.png', label: t('moyenne') },
  hard: { icon: 'mission_hard.png', label: t('difficile') },
  locked: { icon: 'mission_blocked.png', label: t('hors de portée') },
};

function esc(s) {
  return String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
}

export async function showOffers(raws, adult) {
  // le jeu n'est pas lancé : on remplace le canvas et ses annexes par la liste
  for (const id of ['int-gamecol', 'int-side', 'int-briefing']) {
    const el = document.getElementById(id);
    if (el) el.style.display = 'none';
  }
  const body = document.querySelector('.int-wbody');
  if (!body) return;
  const host = document.createElement('div');
  host.id = 'int-offers';
  host.innerHTML = `<div class="int-panel int-frame"><p>${t('Chargement des contrats…')}</p></div>`;
  body.appendChild(host);

  let data;
  try {
    const r = await fetch('api/mission/offers', { cache: 'no-store' });
    if (!r.ok) throw new Error(r.status === 401 ? t('non connecté') : t('erreur') + ' ' + r.status);
    data = await r.json();
  } catch (e) {
    host.innerHTML = `<div class="int-panel int-frame"><h2>${t('Missions')}</h2>
      <p>${t('Impossible de récupérer les contrats du jour (%1).', esc(e.message))}</p></div>`;
    return;
  }

  TD.init(raws, adult);
  const mg = new MissionGen(TD.texts, TD.fsNames, TD.names);

  // la clé de la liste est en AAAA-MM-JJ ; à l'affichage on met le jour en tête
  const [yy, mm, dd] = String(data.day).split('-');
  let html = `<div class="int-panel int-frame"><h2>${t('Contrats du %1', esc(`${dd}-${mm}-${yy}`))}</h2>
    <p>${t("Un nouveau lot de propositions vous parvient chaque jour. Retenez-en une : elle devient votre mission en cours, et vous pourrez la retenter jusqu'à %1 fois — la prime baissant à chaque essai (les jetons, eux, restent entiers). La liste peut être renouvelée depuis la page <a href=\"bonus\">Bonus</a>.", data.offers[0] ? data.offers[0].maxTries : 10)}</p></div>
    <div class="int-mission-list">`;

  for (const o of data.offers) {
    TD.setSeed(o.seed);
    const m = mg.generate(o.gl, o.seed);
    const d = DIFF[o.difficulty] || DIFF.medium;
    const state = o.done ? 'done' : o.difficulty;
    const icon = o.done ? 'mission_done.png' : d.icon;

    let action;
    if (o.done)
      action = `<span class="int-mission-state">${t('contrat rempli')}</span>`;
    else if (o.difficulty === 'locked')
      action = `<span class="int-mission-state">${t('niveau %1 requis', o.gl)}</span>`;
    else
      action = `<button class="int-btn" data-slot="${o.slot}">${t(o.tries > 0 ? 'Reprendre' : 'Accepter')}</button>`;

    html += `<div class="int-mission int-frame ${state}">
      <img class="int-mission-icon" src="img/site/design/${icon}" alt="${esc(d.label)}" width="32" height="32">
      <div class="int-mission-txt">
        <h3>${esc(m._short)}</h3>
        <p class="int-mission-meta">${esc(t(MTYPE_LABELS[o.mtype] || o.mtype))} ·
          ${t('difficulté')} <b>${esc(d.label)}</b> · ${t('niveau')} ${o.gl} ·
          ${t('commanditaire')} ${esc(m._corp)}</p>
        <p class="int-mission-details">${esc(m._details)}</p>
        <p class="int-mission-meta">${t('Prime :')}
          <b style="color:#f4e76e">${o.currentPrime} ¢</b>${o.tries > 0
            ? ' ' + t(o.tries > 1 ? '(base %1 ¢, %2 tentatives sur %3)' : '(base %1 ¢, %2 tentative sur %3)', o.prime, o.tries, o.maxTries) : ''}${
            o.tokens ? ` · <b style="color:#f4e76e">${o.tokens}</b> <img src="img/site/icons/token.png" width="9" height="9" alt="jetons" style="vertical-align:-1px"> ${t('jetons à la réussite')}` : ''}</p>
      </div>
      <div class="int-mission-act">${action}</div>
    </div>`;
  }
  html += '</div>';
  host.innerHTML = html;

  host.querySelectorAll('[data-slot]').forEach(b => {
    b.onclick = async () => {
      host.querySelectorAll('[data-slot]').forEach(x => { x.disabled = true; });
      try {
        const r = await fetch('api/mission/choose', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ slot: Number(b.dataset.slot) }),
        });
        const d2 = await r.json();
        if (d2 && d2.success) { location.reload(); return; }
        alert(t('Contrat indisponible') + (d2 && d2.error ? ' (' + d2.error + ')' : '') + '.');
      } catch (e) {
        alert(t('Erreur réseau :') + ' ' + e.message);
      }
      host.querySelectorAll('[data-slot]').forEach(x => { x.disabled = false; });
    };
  });
}
