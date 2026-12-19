// Intrusion — utilitaires site (auth, header, helpers)
// Racine du jeu : vide sur intrusion.kitsune.ovh, '/intrusion' sur l'ancienne
// adresse. Les deux fonctionnent tant que la redirection n'est pas posée.
const BASE = location.pathname.startsWith('/intrusion/') ? '/intrusion' : '';
const API = BASE + '/api';

export async function api(path, opts) {
  // toute écriture périme le profil mis en cache (crédits, xp, decks…)
  if (opts && opts.method && opts.method !== 'GET') mePromise = null;
  const r = await fetch(API + path, {
    headers: { 'Content-Type': 'application/json' },
    credentials: 'same-origin',
    ...opts,
  });
  if (r.status === 401) return { error: 'not_logged' };
  try { return await r.json(); } catch (e) { return { error: 'server' }; }
}

// /me est demandé par le bandeau et par la page : on mémorise la promesse pour
// n'appeler l'API qu'une fois par chargement (invalidable après une action)
let mePromise = null;
export function me(force = false) {
  if (force || mePromise == null) mePromise = api('/me');
  return mePromise;
}

export function esc(s) {
  return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

// header : le bandeau est construit par chrome.js ; ici on ne fait que le remplir
export async function initHeader(profile) {
  const { fillHeader } = await import('./chrome.js');
  return fillHeader(profile === undefined ? undefined : profile);
}

// Le formulaire de connexion a sa propre page (login et inscription séparés), comme
// sur le portage Snake : ici on s'y rend simplement.
export function showLogin() {
  location.href = 'connexion';
}

// URL d'une icône de virus. La version reprend celle du dossier js-<hash> publié :
// une icône ajoutée après coup n'est pas masquée par un 404 gardé en cache par le CDN.
export const ASSET_V = (import.meta.url.match(/js-([0-9a-f]+)/) || [])[1] || '';
export function iconUrl(id) {
  return 'dockIcons/' + encodeURIComponent(id) + '.png' + (ASSET_V ? '?v=' + ASSET_V : '');
}
