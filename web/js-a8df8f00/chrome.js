// chrome.js — reconstruit l'habillage du site d'origine (bandeau + navigation +
// fenêtre « INTRUSION.PRG ») pour toutes les pages, à partir des assets muxxu.
import { api, esc, me } from './site.js';
import { buildTidBar, fillTidBar, setTidTokens, t } from './tidbar.js';

// nav d'origine : icône 16×16 + libellé, séparés par « | »
const NAV = [
  { id: 'mission', label: 'Missions', icon: 'disk.png', href: './' },
  { id: 'decks', label: 'Decks', icon: 'deck.png', href: 'decks' },
  { id: 'shop', label: 'HackStore', icon: 'uc.png', href: 'boutique' },
  // « Disque dur » n'est plus dans le bandeau : la page /disque reste accessible
  // depuis le Profil (et s'affiche avec « Profil » actif)
  { id: 'profil', label: 'Profil', icon: 'id.png', href: 'profil' },
  { id: 'rank', label: 'Classement', icon: 'cup16.png', href: 'classement' },
  { id: 'bonus', label: 'Bonus', icon: 'storage.png', href: 'bonus' },
  { id: 'help', label: 'Aide', icon: 'help.png', href: 'aide' },
];

export function buildHeader(current) {
  buildTidBar('intrusion');           // barre Twinoid, tout en haut de la page
  const host = document.getElementById('int-header');
  if (!host) return;
  const items = NAV.map(n =>
    `<a href="${n.href}"${n.id === current ? ' class="on"' : ''}>` +
    `<img src="img/site/icons/${n.icon}" width="16" height="16" alt="">${t(n.label)}</a>`
  ).join('<i class="sep">|</i>');

  host.innerHTML = `
    <h1><a href="./">Intrusion</a></h1>
    <div id="tokens-badge" hidden>
      <a id="admin-link" href="gestion">${t('Gestion')}</a>
    </div>
    <div class="int-level" id="int-level">&nbsp;</div>
    <nav>${items}
      <span class="int-credits" id="int-credits" title="Crédits">&nbsp;</span>
    </nav>`;

  // le bandeau de pied vit hors de la colonne de 906 px : il court d'un bord à
  // l'autre de la fenêtre, comme sur le site d'origine
  const foot = document.getElementById('int-footer');
  if (foot && foot.parentElement !== document.body) document.body.appendChild(foot);
}

// Badge de jetons, identique à celui du portage Snake : les jetons ne sont pas propres
// à un jeu, c'est la monnaie commune du compte (users.tokens).
function fillTokens(profile) {
  const badge = document.getElementById('tokens-badge');
  const admin = document.getElementById('admin-link');
  if (!badge) return;
  if (!profile || profile.error || profile.tokens == null) { badge.hidden = true; return; }
  setTidTokens(profile.tokens);       // le compteur vit dans la barre Twinoid
  // le badge ne porte plus que le lien d'administration : admin seulement
  // (masquage cosmétique : les routes /admin/* revérifient l'identité)
  badge.hidden = !profile.admin;
  if (admin) admin.classList.toggle('on', /\/gestion(\.html)?$/.test(location.pathname));
}

// jauge d'xp de l'encart « Niveau N » (progression vers le niveau suivant)
function xpBar(profile) {
  // au niveau maximum il n'y a plus de palier suivant (getXp renvoie 9999) : la jauge
  // resterait vide alors que la progression est terminée
  const maxed = profile.gl >= XP_LEVELS.length;
  const from = xpOf(profile.gl);
  const to = profile.nextXp;
  const pct = maxed ? 1 : (to > from ? Math.max(0, Math.min(1, (profile.xp - from) / (to - from))) : 1);
  return `<span class="xp" style="width:${Math.round(pct * 100)}%"></span>`;
}
// seuils XP du jeu (MissionGen.XP_LEVELS)
const XP_LEVELS = [0, 1, 2, 3, 10, 30, 90, 150, 250];
function xpOf(gl) {
  if (gl <= 0) return 0;
  if (gl > XP_LEVELS.length) return 9999;
  return XP_LEVELS[gl - 1];
}

// remplit « Niveau N » et le compteur de crédits ; renvoie le profil (ou null)
export async function fillHeader(profile) {
  if (profile === undefined) profile = await me();
  const lvl = document.getElementById('int-level');
  const cred = document.getElementById('int-credits');
  fillTokens(profile);
  if (profile && !profile.error) {
    // #glevel span : c'est lui qui porte le retrait à droite, pas l'encart — sinon la
    // jauge, positionnée dans la boîte de padding, n'occupe plus toute la largeur
    // pas de croix ici : l'encart « Niveau » du site d'origine ne porte aucun lien,
    // la déconnexion est en pied de page
    if (lvl) lvl.innerHTML = `<span class="lv">${t('Niveau')} ${profile.gl}</span>` + xpBar(profile);
    if (cred) cred.innerHTML = `${profile.money} <img src="img/site/icons/money.png" width="16" height="16" alt="¢">`;
    const logout = async (e) => {
      if (e) e.preventDefault();
      await api('/logout', { method: 'POST' });
      location.reload();
    };
    fillTidBar({ login: profile.login, tokens: profile.tokens, avatar: profile.avatar, siteAdmin: !!profile.siteAdmin },
      { settingsHref: 'profil', onLogout: logout });
    // (la déconnexion est dans la barre du haut ; plus de lien en pied de page)
    const sep = document.getElementById('int-logout-sep');
    if (sep) sep.hidden = false;
    const foot = document.getElementById('int-logout-foot');
    if (foot) foot.onclick = logout;
    return profile;
  }
  const sep = document.getElementById('int-logout-sep');
  if (sep) sep.hidden = true;
  fillTidBar(null, { loginHref: 'connexion' });
  if (lvl) lvl.innerHTML = `<a href="#" id="int-login-link">${t('Connexion')}</a>`;
  if (cred) cred.innerHTML = `— <img src="img/site/icons/money.png" width="16" height="16" alt="¢">`;
  const lg = document.getElementById('int-login-link');
  if (lg) lg.onclick = (e) => { e.preventDefault(); import('./site.js').then(m => m.showLogin()); };
  return null;
}

// barre de titre de la fenêtre : « INTRUSION.PRG —CONNECT=<id> » + croix
export function buildWindowTitle(prg = 'INTRUSION.PRG', connect) {
  const el = document.getElementById('int-wtitle');
  if (!el) return;
  if (connect == null) {
    // identifiant de session affiché par le jeu d'origine (purement décoratif)
    connect = Math.floor(1e7 + Math.random() * 9e7);
  }
  // motif hachuré à gauche, titre sur fond uni, hachures jusqu'à la croix
  el.innerHTML = '<i class="hatch pre"></i>' +
    `<span class="txt">${esc(prg)} &mdash;CONNECT=${connect}</span>` +
    '<i class="hatch grow"></i>' +
    '<a class="close" href="profil" title="Fermer"></a>';
}

export async function initChrome(current, prg) {
  buildHeader(current);
  buildWindowTitle(prg);
  return fillHeader();
}
