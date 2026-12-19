// Barre Twinoid « à l'ancienne », commune aux trois jeux (copie identique dans
// snake/js, intrusion/js et fever/js — modifier les trois ensemble).
// À gauche : menu « Les jeux » (le jeu courant est marqué) ; à droite : jetons,
// avatar et pseudo avec menu (paramètres, déconnexion), ou « Connexion ».
const GAMES = [
  { id: 'snake', label: 'Snake', href: 'https://snake.kitsune.ovh/' },
  { id: 'intrusion', label: 'Intrusion', href: 'https://intrusion.kitsune.ovh/' },
  { id: 'fever', label: 'Fever', href: 'https://fever.kitsune.ovh/' },
];
// icônes propres à chaque site (chemins relatifs à la racine du jeu)
const ICONS = {
  snake: { token: 'img/ui_token.png', avatar: 'img/tid_question.png' },
  intrusion: { token: 'img/site/icons/token.png', avatar: 'img/site/icons/tid_question.png' },
  fever: { token: 'img/site/token.png', avatar: 'img/site/tid_question.png' },
};
import { EN as GAME_EN } from './i18n_en.js';

// ===== Langue =====
// 'fr' ou 'en'. Choix mémorisé (localStorage tid_lang), sinon détection du navigateur :
// francophone -> fr, sinon en. Le compte peut aussi porter sa langue (users.lang) :
// fillTidBar la réapplique à la connexion sur un autre appareil.
function detectLang() {
  try { const v = localStorage.getItem('tid_lang'); if (v === 'fr' || v === 'en') return v; } catch (e) { /* - */ }
  // (module aussi chargé par les serveurs Node via data.js : pas de navigator là-bas)
  const nav = ((typeof navigator !== 'undefined' && navigator.language) || 'fr').toLowerCase();
  return nav.startsWith('fr') ? 'fr' : 'en';
}
export const LANG = detectLang();
// (DOM complet seulement : verify_replay.mjs du serveur Snake charge data.js avec un document factice)
const HAS_DOM = typeof document !== 'undefined' && !!document.documentElement;
if (HAS_DOM) document.documentElement.lang = LANG;

// Titre de l'onglet : « Jeu — Page » dans les HTML (en français) ; la partie « Page » est
// traduite ici, au chargement, pour ne pas dupliquer les <title>.
const TITLES_EN = {
  'Arène': 'Arena', 'Cartes': 'Cards', 'Quêtes': 'Quests', 'Encyclopéfruit': 'Encyclopefruit',
  'Classement': 'Leaderboard', 'Bonus': 'Bonus', 'Aide': 'Help', 'Tournoi': 'Tournament',
  'Administration': 'Administration', 'Connexion': 'Log in', 'Missions': 'Missions', 'Decks': 'Decks',
  'HackStore': 'HackStore', 'Profil': 'Profile', 'Débriefing': 'Debriefing', 'Disque dur': 'Hard drive',
  'Jouer': 'Play', 'Ma fiche': 'My profile', 'Liste des mini-jeux': 'Mini-game list',
};
if (HAS_DOM && LANG === 'en') {
  const m = /^(\w+) — (.+)$/.exec(document.title || '');
  if (m && TITLES_EN[m[2]]) document.title = `${m[1]} — ${TITLES_EN[m[2]]}`;
}
// chaînes communes à la barre ; le dictionnaire du jeu (i18n_en.js) complète
const COMMON_EN = {
  'Les jeux': 'Games', 'Connexion': 'Log in', 'Paramètres': 'Settings', 'Déconnexion': 'Log out',
  'Paramètres du compte': 'Account settings', 'Un instant…': 'One moment…',
  'Connecte-toi pour gérer ton compte.': 'Log in to manage your account.',
  'Avatar': 'Avatar', 'Changer': 'Change', 'Retirer': 'Remove', 'Pseudo': 'Username', 'E-mail': 'E-mail',
  'Mot de passe': 'Password', 'Modifier': 'Edit', 'Enregistrer': 'Save', 'Annuler': 'Cancel', 'Langue': 'Language',
  'non renseigné': 'not set', 'Français': 'French', 'Anglais': 'English',
  'Mot de passe actuel': 'Current password', 'Nouveau mot de passe (8 caractères min.)': 'New password (8 characters min.)',
  'Confirmer le nouveau mot de passe': 'Confirm the new password',
  'Supprimer le compte': 'Delete account',
  'Toutes les données de ton compte et des jeux auxquels tu as joué seront effacées, sans retour possible.':
    'All data from your account and the games you played will be erased, with no way back.',
  'Supprimer mon compte…': 'Delete my account…', 'Pour confirmer, recopie la phrase :': 'To confirm, type the sentence:',
  'Supprimer définitivement': 'Delete permanently', 'Compte supprimé': 'Account deleted',
  'Ton compte et ses données ont été effacés. À bientôt peut-être !': 'Your account and its data have been erased. See you, maybe!',
  'Pseudo modifié.': 'Username changed.', 'E-mail modifié.': 'E-mail changed.', 'Avatar modifié.': 'Avatar changed.',
  'Avatar retiré.': 'Avatar removed.', 'Mot de passe modifié.': 'Password changed.', 'Langue modifiée.': 'Language changed.',
  'Image illisible.': 'Unreadable image.', 'GIF trop lourd (512 Ko max).': 'GIF too large (512 KB max).',
  'Les deux saisies du nouveau mot de passe diffèrent.': 'The two new password entries differ.',
  "Pseudo invalide (3 à 20 caractères : lettres, chiffres, . _ -).": 'Invalid username (3 to 20 characters: letters, digits, . _ -).',
  'Adresse e-mail invalide.': 'Invalid e-mail address.', 'Déjà utilisé par un autre compte.': 'Already used by another account.',
  'La phrase ne correspond pas.': 'The sentence does not match.', 'Le compte administrateur ne peut pas être supprimé.': 'The administrator account cannot be deleted.',
  'Erreur serveur, réessaie.': 'Server error, try again.', 'Mot de passe trop court (8 caractères minimum).': 'Password too short (8 characters minimum).',
  'Mot de passe actuel incorrect.': 'Current password is incorrect.', 'Image refusée (PNG, GIF, JPEG ou WebP, 512 Ko max).': 'Image rejected (PNG, GIF, JPEG or WebP, 512 KB max).',
  'Bientôt': 'Soon',
  // modale « Administration » (admins globaux)
  'Administration': 'Administration', 'Comptes du site': 'Site accounts',
  'rechercher un compte': 'search accounts', 'Droits': 'Rights', 'Supprimer': 'Delete',
  'administrateur permanent': 'permanent administrator',
  'Site (admin global)': 'Site (global admin)',
  'Le compte sera supprimé avec toutes ses données de jeu, sans retour possible.':
    'The account will be deleted with all its game data, with no way back.',
  'Droits enregistrés.': 'Rights saved.', 'Compte supprimé.': 'Account deleted.',
  'Ce compte est protégé.': 'This account is protected.',
  "Seul l'administrateur permanent peut retirer le droit global.":
    'Only the permanent administrator can remove the global right.',
  'aucun compte ne correspond': 'no account matches',
  'des droits sont définis sur ce compte': 'this account has rights set',
  'Réservé aux administrateurs du site.': 'Restricted to site administrators.',
};
// t('chaîne FR') -> traduction si LANG === 'en', sinon la chaîne telle quelle.
// %1, %2… sont remplacés par les arguments suivants.
export function t(s, ...args) {
  let out = LANG === 'en' ? (GAME_EN[s] ?? COMMON_EN[s] ?? s) : s;
  args.forEach((a, i) => { out = out.split('%' + (i + 1)).join(String(a)); });
  return out;
}
// change de langue : mémorisée, envoyée au compte si connecté, puis page rechargée
export async function setLang(l) {
  try { localStorage.setItem('tid_lang', l); } catch (e) { /* - */ }
  try { await fetch('api/account/lang', { method: 'POST', credentials: 'same-origin', cache: 'no-store',
    headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ lang: l }) }); } catch (e) { /* déconnecté */ }
  location.reload();
}
// lien « in english please » / « en français stp » (cartes de connexion)
export function langLinkHtml() {
  // (attribut data-to, pas data-lang : data-lang sert aux blocs masqués par langue en CSS)
  return LANG === 'en' ? `<a href="#" class="tid-langlink" data-to="fr">en français stp</a>`
    : `<a href="#" class="tid-langlink" data-to="en">in english please</a>`;
}
export function wireLangLinks(root = document) {
  root.querySelectorAll('.tid-langlink').forEach(a => {
    a.onclick = (e) => { e.preventDefault(); setLang(a.dataset.to); };
  });
}

const fmt = (n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

let current = null;

// Profil mémorisé (localStorage, par site) : la barre est reconstruite à chaque page
// (sites multi-pages), mais elle s'affiche AUSSITÔT dans son dernier état — jetons,
// avatar, pseudo — sans attendre la réponse de /me, qui ne fait ensuite que la
// rafraîchir. Effacé à la déconnexion ou quand /me répond « non connecté ».
const CACHE_KEY = 'tid_profile';
function readCache() {
  try { return JSON.parse(localStorage.getItem(CACHE_KEY) || 'null'); } catch (e) { return null; }
}
function writeCache(v) {
  try { v ? localStorage.setItem(CACHE_KEY, JSON.stringify(v)) : localStorage.removeItem(CACHE_KEY); } catch (e) { /* pas de storage */ }
}
// déconnexion générique (avant que la page n'ait fourni la sienne) : l'API des trois
// sites répond sous api/ à la racine du sous-domaine
const genericLogout = async () => {
  try { await fetch('api/logout', { method: 'POST', credentials: 'same-origin', cache: 'no-store' }); } catch (e) { /* - */ }
  writeCache(null);
  location.reload();
};

export function buildTidBar(game) {
  if (document.getElementById('tidbar')) return;
  current = game;
  const bar = document.createElement('div');
  bar.id = 'tidbar';
  bar.innerHTML = `
    <div class="tid-in">
      <div class="tid-left">
        <div class="tid-menu tid-games">
          <a class="tid-btn" href="#"><span>${t('Les jeux')}</span><i class="caret"></i></a>
          <div class="tid-drop">${GAMES.map(g => {
            const ico = `<img src="${g.href}favicon.ico" width="16" height="16" alt="">`;
            // le jeu courant n'est pas un lien : on y est déjà
            return g.id === game ? `<span class="on">${ico}${g.label}</span>` : `<a href="${g.href}">${ico}${g.label}</a>`;
          }).join('')}</div>
        </div>
        <a class="tid-btn tid-admin" id="tid-admin" href="#" hidden><span>${t('Administration')}</span></a>
      </div>
      <div class="tid-right">
        <span class="tid-tokens" id="tid-tokens" hidden><img src="${ICONS[game].token}" alt="jetons"><b id="tid-tokens-value">—</b></span>
        <div class="tid-menu tid-user" id="tid-user" hidden>
          <a class="tid-btn" href="#"><img class="tid-avatar" id="tid-avatar" src="${ICONS[game].avatar}" alt=""><span id="tid-login"></span><i class="caret"></i></a>
          <div class="tid-drop"><a id="tid-settings" href="#">${t('Paramètres')}</a><a id="tid-logout" href="#">${t('Déconnexion')}</a></div>
        </div>
        <a class="tid-btn tid-login" id="tid-connect" href="#" hidden>${t('Connexion')}</a>
      </div>
    </div>`;
  document.body.insertBefore(bar, document.body.firstChild);

  // menus déroulants : clic pour ouvrir, clic ailleurs (ou Échap) pour fermer
  const menus = bar.querySelectorAll('.tid-menu');
  const closeAll = () => menus.forEach(m => m.classList.remove('open'));
  menus.forEach(m => {
    m.querySelector('.tid-btn').addEventListener('click', (e) => {
      e.preventDefault();
      const open = m.classList.contains('open');
      closeAll();
      if (!open) m.classList.add('open');
    });
  });
  document.addEventListener('click', (e) => { if (!bar.contains(e.target)) closeAll(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeAll(); });

  // état mémorisé affiché tout de suite (sera confirmé ou corrigé par /me)
  const cached = readCache();
  if (cached && cached.login) {
    fillTidBar(cached, { settingsHref: cached.settingsHref || null, onLogout: genericLogout, fromCache: true });
  }
}

// Met à jour la zone de droite. `profile` null = déconnecté (lien « Connexion »).
//   { login, tokens, avatar, settingsHref, loginHref, onLogout }
export function fillTidBar(profile, opts = {}) {
  const bar = document.getElementById('tidbar');
  if (!bar) return;
  const tokens = document.getElementById('tid-tokens');
  const user = document.getElementById('tid-user');
  const connect = document.getElementById('tid-connect');
  if (!profile) {
    writeCache(null);
    tokens.hidden = true; user.hidden = true;
    const admBtn = document.getElementById('tid-admin');
    if (admBtn) admBtn.hidden = true;
    connect.hidden = false;
    connect.href = opts.loginHref || './';
    if (opts.onLogin) connect.onclick = (e) => { e.preventDefault(); opts.onLogin(); };
    return;
  }
  if (!opts.fromCache) {
    writeCache({ login: profile.login, tokens: profile.tokens, avatar: profile.avatar || null,
      siteAdmin: !!profile.siteAdmin, settingsHref: opts.settingsHref || null });
  }
  connect.hidden = true;
  // bouton « Administration » (admins globaux) : masquage cosmétique, les routes
  // /admin/site/* revérifient l'identité côté serveur
  const admBtn = document.getElementById('tid-admin');
  if (admBtn) {
    admBtn.hidden = !profile.siteAdmin;
    admBtn.onclick = (e) => { e.preventDefault(); openAdminModal(); };
  }
  // langue du compte différente de celle de l'appareil : on l'applique une fois
  if (!opts.fromCache && (profile.lang === 'fr' || profile.lang === 'en') && profile.lang !== LANG) {
    try { localStorage.setItem('tid_lang', profile.lang); } catch (e) { /* - */ }
    location.reload();
    return;
  }
  setTidTokens(profile.tokens);
  document.getElementById('tid-login').textContent = profile.login || '';
  document.getElementById('tid-avatar').src = profile.avatar || ICONS[current].avatar;
  const settings = document.getElementById('tid-settings');
  settings.href = '#';
  settings.onclick = (e) => { e.preventDefault(); openAccountModal(); };
  const logout = document.getElementById('tid-logout');
  logout.onclick = (e) => { e.preventDefault(); writeCache(null); (opts.onLogout || genericLogout)(); };
  user.hidden = false;
}

export function setTidTokens(n) {
  const tokens = document.getElementById('tid-tokens');
  const v = document.getElementById('tid-tokens-value');
  if (!tokens || !v || n == null) return;
  v.textContent = fmt(n);
  tokens.hidden = false;
  const c = readCache();
  if (c && c.tokens !== n) { c.tokens = n; writeCache(c); }
}

// ===== Modale « Paramètres » : pseudo, e-mail, suppression du compte =====
// L'API du site courant répond sous api/ (routes /account* identiques sur les trois).
async function acc(path, body) {
  const r = await fetch('api/account' + path, {
    method: body ? 'POST' : 'GET', credentials: 'same-origin', cache: 'no-store',
    headers: { 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined,
  });
  let j = null; try { j = await r.json(); } catch (e) { j = { error: 'server' }; }
  if (!r.ok && !j.error) j.error = 'server';
  return j;
}
const ERR = {
  bad_username: "Pseudo invalide (3 à 20 caractères : lettres, chiffres, . _ -).",
  bad_email: 'Adresse e-mail invalide.', exists: 'Déjà utilisé par un autre compte.',
  bad_password: 'Mot de passe trop court (8 caractères minimum).', bad_current: 'Mot de passe actuel incorrect.',
  bad_phrase: 'La phrase ne correspond pas.', bad_avatar: 'Image refusée (PNG, GIF, JPEG ou WebP, 512 Ko max).', admin: 'Le compte administrateur ne peut pas être supprimé.',
  server: 'Erreur serveur, réessaie.',
};
// phrase de confirmation de suppression dans la langue du site (le serveur accepte FR et EN)
const delPhrase = (a) => (a.deletePhrases && a.deletePhrases[LANG]) || a.deletePhrase;

function openAccountModal() {
  if (document.getElementById('tid-modal')) return;
  const back = document.createElement('div');
  back.id = 'tid-modal';
  back.innerHTML = `<div class="tid-box"><a class="tid-x" href="#" title="fermer">✕</a><h2>${t('Paramètres du compte')}</h2><p class="tid-wait">${t('Un instant…')}</p></div>`;
  document.body.appendChild(back);
  // (ne pas nommer ce gestionnaire `esc` : il masquerait la fonction d'échappement HTML)
  const close = () => { back.remove(); document.removeEventListener('keydown', onEsc); };
  const onEsc = (e) => { if (e.key === 'Escape') close(); };
  document.addEventListener('keydown', onEsc);
  back.addEventListener('click', (e) => { if (e.target === back) close(); });
  // Les jeux écoutent le clavier sur window (espace et flèches avec preventDefault) : les
  // frappes dans la modale ne doivent pas leur parvenir, sinon impossible de taper la phrase
  // « SUPPRIMER MON COMPTE » (l'espace est avalée) sur une page de jeu.
  for (const ev of ['keydown', 'keyup', 'keypress'])
    back.addEventListener(ev, (e) => { if (ev === 'keydown' && e.key === 'Escape') close(); e.stopPropagation(); });
  const box = back.firstElementChild;
  const wire = () => { box.querySelector('.tid-x').onclick = (e) => { e.preventDefault(); close(); }; };
  wire();
  acc('').then(a => {
    if (a.error) { box.querySelector('.tid-wait').textContent = a.error === 'server' ? ERR.server : t('Connecte-toi pour gérer ton compte.'); return; }
    const render = (msg) => {
      box.innerHTML = `<a class="tid-x" href="#" title="fermer">✕</a><h2>${t('Paramètres du compte')}</h2>
        <div class="tid-row tid-avrow"><label>${t('Avatar')}</label>
          <img class="tid-avbig" id="acc-av" src="${a.avatar || ICONS[current].avatar}" alt="">
          <span class="tid-avbtns"><button class="tid-b" id="acc-av-change">${t('Changer')}</button>
          ${a.avatar ? `<button class="tid-b alt" id="acc-av-remove">${t('Retirer')}</button>` : ''}
          <input type="file" id="acc-av-file" accept="image/*" hidden></span></div>
        <div class="tid-row"><label>${t('Pseudo')}</label><span class="tid-val" id="acc-login">${esc(a.login)}</span><button class="tid-b" data-edit="login">${t('Modifier')}</button></div>
        <div class="tid-edit" id="edit-login" hidden><input type="text" id="in-login" maxlength="20" value="${esc(a.login)}"><button class="tid-b" data-save="login">${t('Enregistrer')}</button><button class="tid-b alt" data-cancel="login">${t('Annuler')}</button></div>
        <div class="tid-row"><label>${t('E-mail')}</label><span class="tid-val" id="acc-email">${esc(a.email) || `<i>${t('non renseigné')}</i>`}</span><button class="tid-b" data-edit="email">${t('Modifier')}</button></div>
        <div class="tid-edit" id="edit-email" hidden><input type="email" id="in-email" value="${esc(a.email)}"><button class="tid-b" data-save="email">${t('Enregistrer')}</button><button class="tid-b alt" data-cancel="email">${t('Annuler')}</button></div>
        <div class="tid-row"><label>${t('Mot de passe')}</label><span class="tid-val">••••••••</span><button class="tid-b" data-edit="pw">${t('Modifier')}</button></div>
        <div class="tid-edit tid-edit-pw" id="edit-pw" hidden>
          <input type="password" id="in-pw-cur" placeholder="${t('Mot de passe actuel')}" autocomplete="current-password">
          <input type="password" id="in-pw-new" placeholder="${t('Nouveau mot de passe (8 caractères min.)')}" autocomplete="new-password">
          <input type="password" id="in-pw-conf" placeholder="${t('Confirmer le nouveau mot de passe')}" autocomplete="new-password">
          <span><button class="tid-b" id="pw-save">${t('Enregistrer')}</button><button class="tid-b alt" data-cancel="pw">${t('Annuler')}</button></span>
        </div>
        <div class="tid-row"><label>${t('Langue')}</label><span class="tid-val" id="acc-lang">${LANG === 'en' ? t('Anglais') : t('Français')}</span><button class="tid-b" data-edit="lang">${t('Modifier')}</button></div>
        <div class="tid-edit" id="edit-lang" hidden><select id="in-lang"><option value="fr"${LANG === 'fr' ? ' selected' : ''}>${t('Français')}</option><option value="en"${LANG === 'en' ? ' selected' : ''}>${t('Anglais')}</option></select><button class="tid-b" id="lang-save">${t('Enregistrer')}</button><button class="tid-b alt" data-cancel="lang">${t('Annuler')}</button></div>
        <p class="tid-msg" id="acc-msg">${msg || ''}</p>
        ${a.admin ? '' : `<div class="tid-danger">
          <h3>${t('Supprimer le compte')}</h3>
          <p>${t('Toutes les données de ton compte et des jeux auxquels tu as joué seront effacées, sans retour possible.')}</p>
          <button class="tid-b danger" id="acc-del">${t('Supprimer mon compte…')}</button>
          <div id="del-confirm" hidden>
            <p>${t('Pour confirmer, recopie la phrase :')} <b>${esc(delPhrase(a))}</b></p>
            <input type="text" id="in-phrase" autocomplete="off" placeholder="${esc(delPhrase(a))}">
            <button class="tid-b danger" id="acc-del-go" disabled>${t('Supprimer définitivement')}</button>
            <button class="tid-b alt" id="acc-del-no">${t('Annuler')}</button>
          </div></div>`}`;
      wire();
      const msgEl = box.querySelector('#acc-msg');
      box.querySelectorAll('[data-edit]').forEach(b => b.onclick = () => {
        const k = b.dataset.edit; box.querySelector('#edit-' + k).hidden = false; box.querySelector('#in-' + k).focus();
      });
      box.querySelectorAll('[data-cancel]').forEach(b => b.onclick = () => { box.querySelector('#edit-' + b.dataset.cancel).hidden = true; });
      box.querySelectorAll('[data-save]').forEach(b => b.onclick = async () => {
        const k = b.dataset.save; const v = box.querySelector('#in-' + k).value.trim();
        b.disabled = true;
        const r = await acc('/' + k, k === 'login' ? { username: v } : { email: v });
        b.disabled = false;
        if (r.error) { msgEl.textContent = t(ERR[r.error] || ERR.server); msgEl.classList.add('err'); return; }
        if (k === 'login') { a.login = r.login;
          const c = readCache(); if (c) { c.login = r.login; writeCache(c); }
          const l = document.getElementById('tid-login'); if (l) l.textContent = r.login; }
        else a.email = r.email;
        render(t(k === 'login' ? 'Pseudo modifié.' : 'E-mail modifié.'));
      });
      // avatar : image redimensionnée en 48x48 (recadrage centré) dans le navigateur,
      // envoyée en data URL PNG — stockée dans users.avatar, commune aux trois jeux
      const avFile = box.querySelector('#acc-av-file');
      box.querySelector('#acc-av-change').onclick = () => avFile.click();
      avFile.onchange = () => {
        const f = avFile.files && avFile.files[0];
        if (!f) return;
        const MAX = 512 * 1024;
        const send = async (data) => {
          const r = await acc('/avatar', { avatar: data });
          if (r.error) { msgEl.textContent = t(ERR[r.error] || ERR.server); msgEl.classList.add('err'); return; }
          applyAvatar(r.avatar); render(t('Avatar modifié.'));
        };
        // fichier envoyé TEL QUEL (PNG avec transparence, GIF animé, JPEG, WebP) ; au-delà
        // de 512 Ko, une image fixe est réduite à 96 px dans le navigateur (PNG), un GIF
        // trop lourd est refusé (le réduire casserait l'animation)
        if (f.size <= MAX) {
          const rd = new FileReader();
          rd.onload = () => send(rd.result);
          rd.onerror = () => { msgEl.textContent = t('Image illisible.'); msgEl.classList.add('err'); };
          rd.readAsDataURL(f);
          return;
        }
        if (f.type === 'image/gif') { msgEl.textContent = t('GIF trop lourd (512 Ko max).'); msgEl.classList.add('err'); return; }
        const url = URL.createObjectURL(f);
        const im = new Image();
        im.onload = () => {
          URL.revokeObjectURL(url);
          const cv = document.createElement('canvas'); cv.width = cv.height = 96;
          const c = cv.getContext('2d');
          const sc = Math.max(96 / im.width, 96 / im.height);
          const w = im.width * sc, h = im.height * sc;
          c.drawImage(im, (96 - w) / 2, (96 - h) / 2, w, h);
          send(cv.toDataURL('image/png'));
        };
        im.onerror = () => { msgEl.textContent = t('Image illisible.'); msgEl.classList.add('err'); };
        im.src = url;
      };
      const avRm = box.querySelector('#acc-av-remove');
      if (avRm) avRm.onclick = async () => {
        const r = await acc('/avatar', { avatar: null });
        if (r.error) { msgEl.textContent = t(ERR[r.error] || ERR.server); msgEl.classList.add('err'); return; }
        applyAvatar(null); render(t('Avatar retiré.'));
      };
      const applyAvatar = (v) => {
        a.avatar = v || null;
        const c = readCache(); if (c) { c.avatar = a.avatar; writeCache(c); }
        const el = document.getElementById('tid-avatar'); if (el) el.src = a.avatar || ICONS[current].avatar;
      };
      // mot de passe : ancien vérifié côté serveur, nouveau saisi deux fois
      box.querySelector('#pw-save').onclick = async (e) => {
        const cur = box.querySelector('#in-pw-cur').value, nw = box.querySelector('#in-pw-new').value, cf = box.querySelector('#in-pw-conf').value;
        msgEl.classList.remove('err');
        if (nw.length < 8) { msgEl.textContent = t(ERR.bad_password); msgEl.classList.add('err'); return; }
        if (nw !== cf) { msgEl.textContent = t('Les deux saisies du nouveau mot de passe diffèrent.'); msgEl.classList.add('err'); return; }
        e.target.disabled = true;
        const r = await acc('/password', { current: cur, password: nw });
        e.target.disabled = false;
        if (r.error) { msgEl.textContent = t(ERR[r.error] || ERR.server); msgEl.classList.add('err'); return; }
        render(t('Mot de passe modifié.'));
      };
      box.querySelector('#lang-save').onclick = () => setLang(box.querySelector('#in-lang').value);
      const del = box.querySelector('#acc-del');
      if (del) {
        const conf = box.querySelector('#del-confirm'), go = box.querySelector('#acc-del-go'), inp = box.querySelector('#in-phrase');
        del.onclick = () => { conf.hidden = false; del.hidden = true; inp.focus(); };
        box.querySelector('#acc-del-no').onclick = () => { conf.hidden = true; del.hidden = false; inp.value = ''; go.disabled = true; };
        inp.oninput = () => { go.disabled = inp.value.trim().toUpperCase() !== delPhrase(a); };
        go.onclick = async () => {
          go.disabled = true;
          const r = await acc('/delete', { phrase: inp.value });
          if (r.error) { msgEl.textContent = t(ERR[r.error] || ERR.server); msgEl.classList.add('err'); go.disabled = false; return; }
          writeCache(null);
          box.innerHTML = `<h2>${t('Compte supprimé')}</h2><p>${t('Ton compte et ses données ont été effacés. À bientôt peut-être !')}</p>`;
          setTimeout(() => location.reload(), 2500);
        };
      }
    };
    render('');
  });
}

// ===== Modale « Administration » : comptes du site et droits =====
// Réservée aux administrateurs globaux (routes /admin/site/* identiques sur les
// trois serveurs, la table users étant commune). L'administrateur permanent (uid 0)
// est intouchable : le serveur refuse, la modale ne propose même pas les actions.
async function adm(path, body) {
  const r = await fetch('api/admin/site' + path, {
    method: body ? 'POST' : 'GET', credentials: 'same-origin', cache: 'no-store',
    headers: { 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined,
  });
  let j = null; try { j = await r.json(); } catch (e) { j = { error: 'server' }; }
  if (!r.ok && !j.error) j.error = 'server';
  return j;
}
const ADM_ERR = {
  forbidden: 'Réservé aux administrateurs du site.', protected: 'Ce compte est protégé.',
  unknown_player: 'Compte inconnu.',
  global_locked: "Seul l'administrateur permanent peut retirer le droit global.",
};
// droits proposés : admin global (site + tous les jeux) et admin par jeu
const RIGHT_DEFS = [
  ['global', 'Site (admin global)'], ['snake', 'Snake'], ['intrusion', 'Intrusion'], ['fever', 'Fever'],
];
// un compte porte-t-il au moins un droit ? le bouton « Droits » passe alors en doré
const hasRights = (u) => RIGHT_DEFS.some(([k]) => u.rights[k]);

function openAdminModal() {
  if (document.getElementById('tid-modal')) return;
  const back = document.createElement('div');
  back.id = 'tid-modal';
  back.innerHTML = `<div class="tid-box tid-adm-box"><a class="tid-x" href="#" title="fermer">✕</a><h2>${t('Administration')}</h2><p class="tid-wait">${t('Un instant…')}</p></div>`;
  document.body.appendChild(back);
  const close = () => { back.remove(); document.removeEventListener('keydown', onEsc); };
  const onEsc = (e) => { if (e.key === 'Escape') close(); };
  document.addEventListener('keydown', onEsc);
  back.addEventListener('click', (e) => { if (e.target === back) close(); });
  // comme la modale Paramètres : les frappes ne doivent pas atteindre le jeu
  for (const ev of ['keydown', 'keyup', 'keypress'])
    back.addEventListener(ev, (e) => { if (ev === 'keydown' && e.key === 'Escape') close(); e.stopPropagation(); });
  const box = back.firstElementChild;
  const wire = () => { box.querySelector('.tid-x').onclick = (e) => { e.preventDefault(); close(); }; };
  wire();

  let users = [];
  let filter = '';
  let permAdmin = false;        // vrai seulement pour l'administrateur permanent (uid 0)
  let openEdit = null;          // { uid, kind } : panneau ouvert (pseudo/email/droits/suppr)
  const norm = (s) => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

  async function load(msg) {
    const r = await adm('/users');
    if (r.error) {
      box.innerHTML = `<a class="tid-x" href="#" title="fermer">✕</a><h2>${t('Administration')}</h2>
        <p class="tid-msg err">${t(ADM_ERR[r.error] || 'Erreur serveur, réessaie.')}</p>`;
      wire();
      return;
    }
    users = r.users || [];
    permAdmin = !!r.permanentAdmin;
    render(msg || '');
  }

  function editHtml(u) {
    if (!openEdit || openEdit.uid !== u.uid) return '';
    const k = openEdit.kind;
    if (k === 'login') {
      return `<div class="tid-adm-edit"><input type="text" id="adm-in" maxlength="20" value="${esc(u.login)}">
        <button class="tid-b" data-go="login">${t('Enregistrer')}</button>
        <button class="tid-b alt" data-go="cancel">${t('Annuler')}</button></div>`;
    }
    if (k === 'email') {
      return `<div class="tid-adm-edit"><input type="email" id="adm-in" value="${esc(u.email)}">
        <button class="tid-b" data-go="email">${t('Enregistrer')}</button>
        <button class="tid-b alt" data-go="cancel">${t('Annuler')}</button></div>`;
    }
    if (k === 'rights') {
      // le global implique tous les jeux : cases cochées en lecture seule ; et seul
      // l'administrateur permanent peut décocher le global d'un compte qui l'a
      const lockGlobal = !!u.rights.global && !permAdmin;
      return `<div class="tid-adm-edit tid-adm-rights">
        ${RIGHT_DEFS.map(([key, label]) => {
    const isGlobal = key === 'global';
    const checked = isGlobal ? !!u.rights.global : !!(u.rights.global || u.rights[key]);
    const dis = isGlobal ? lockGlobal : !!u.rights.global;
    const title = isGlobal && lockGlobal ? ` title="${t("Seul l'administrateur permanent peut retirer le droit global.")}"` : '';
    return `<label${title}><input type="checkbox" data-right="${key}"${checked ? ' checked' : ''}${dis ? ' disabled' : ''}> ${t(label)}</label>`;
  }).join('')}
        <span><button class="tid-b" data-go="rights">${t('Enregistrer')}</button>
        <button class="tid-b alt" data-go="cancel">${t('Annuler')}</button></span></div>`;
    }
    return `<div class="tid-adm-edit tid-adm-del">
      <p>${t('Le compte sera supprimé avec toutes ses données de jeu, sans retour possible.')}</p>
      <button class="tid-b danger" data-go="delete">${t('Supprimer définitivement')}</button>
      <button class="tid-b alt" data-go="cancel">${t('Annuler')}</button></div>`;
  }

  function render(msg) {
    const q = norm(filter.trim());
    const shown = users.filter(u => !q || norm(u.login).includes(q) || norm(u.email).includes(q));
    box.innerHTML = `<a class="tid-x" href="#" title="fermer">✕</a><h2>${t('Administration')}</h2>
      <div class="tid-adm-top"><h3>${t('Comptes du site')}</h3>
        <input type="search" id="adm-q" placeholder="${t('rechercher un compte')}" value="${esc(filter)}" autocomplete="off">
        ${q ? `<span class="tid-adm-count">${shown.length}/${users.length}</span>` : ''}</div>
      <div class="tid-adm-list">
        ${shown.map(u => `
        <div class="tid-adm-row" data-uid="${u.uid}">
          <span class="tid-adm-login">${esc(u.login)}${u.protected ? ' <i title="' + t('administrateur permanent') + '">★</i>' : ''}</span>
          <span class="tid-adm-email">${esc(u.email) || `<i>${t('non renseigné')}</i>`}</span>
          <span class="tid-adm-acts">${u.protected
    ? `<i class="tid-adm-perma">${t('administrateur permanent')}</i>`
    : `<button class="tid-b" data-a="login">${t('Pseudo')}</button>
       <button class="tid-b" data-a="email">${t('E-mail')}</button>
       <button class="tid-b${hasRights(u) ? ' gold' : ''}"${hasRights(u) ? ' title="' + t('des droits sont définis sur ce compte') + '"' : ''} data-a="rights">${t('Droits')}</button>
       <button class="tid-b danger" data-a="delete">${t('Supprimer')}</button>`}</span>
        </div>${editHtml(u)}`).join('') || `<p class="tid-adm-none">${t('aucun compte ne correspond')}</p>`}
      </div>
      <p class="tid-msg" id="adm-msg">${msg || ''}</p>`;
    wire();
    const msgEl = box.querySelector('#adm-msg');
    const say = (text, isErr) => { msgEl.textContent = text; msgEl.classList.toggle('err', !!isErr); };

    const qEl = box.querySelector('#adm-q');
    qEl.oninput = () => { filter = qEl.value; render(); };
    if (filter) { qEl.focus(); qEl.setSelectionRange(qEl.value.length, qEl.value.length); }

    box.querySelectorAll('[data-a]').forEach(b => {
      b.onclick = () => {
        const uid = parseInt(b.closest('.tid-adm-row').dataset.uid);
        const kind = b.dataset.a;
        openEdit = (openEdit && openEdit.uid === uid && openEdit.kind === kind) ? null : { uid, kind };
        render();
        const inp = box.querySelector('#adm-in');
        if (inp) { inp.focus(); inp.select(); }
      };
    });

    box.querySelectorAll('[data-go]').forEach(b => {
      b.onclick = async () => {
        if (b.dataset.go === 'cancel') { openEdit = null; render(); return; }
        const u = users.find(x => x.uid === openEdit.uid);
        b.disabled = true;
        let r, done = '';
        if (b.dataset.go === 'login') {
          r = await adm('/login', { uid: u.uid, username: box.querySelector('#adm-in').value.trim() });
          done = t('Pseudo modifié.');
        } else if (b.dataset.go === 'email') {
          r = await adm('/email', { uid: u.uid, email: box.querySelector('#adm-in').value.trim() });
          done = t('E-mail modifié.');
        } else if (b.dataset.go === 'rights') {
          const rights = {};
          box.querySelectorAll('[data-right]').forEach(c => { if (c.checked) rights[c.dataset.right] = true; });
          r = await adm('/rights', { uid: u.uid, rights });
          done = t('Droits enregistrés.');
        } else {
          r = await adm('/delete', { uid: u.uid });
          done = t('Compte supprimé.');
        }
        b.disabled = false;
        if (r.error) { say(t(ADM_ERR[r.error] || ERR[r.error] || ERR.server), true); return; }
        openEdit = null;
        await load(done);
      };
    });

    // case « Site (admin global) » : la cocher force les cases des jeux (lecture
    // seule) ; la décocher rend leurs valeurs propres et la main
    const g = box.querySelector('[data-right="global"]');
    if (g) {
      const u = openEdit ? users.find(x => x.uid === openEdit.uid) : null;
      g.onchange = () => {
        box.querySelectorAll('[data-right]').forEach(c => {
          const k = c.dataset.right;
          if (k === 'global') return;
          if (g.checked) { c.checked = true; c.disabled = true; }
          else { c.checked = !!(u && u.rights[k]); c.disabled = false; }
        });
      };
    }
  }

  load();
}
