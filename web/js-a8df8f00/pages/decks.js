// Page « Decks » : reprise de l'écran du jeu d'origine — onglets (un par deck, plus
// « Ajouter un deck »), panneau CONTENU DU DECK avec ses emplacements numérotés, et
// panneau RÉSERVE. Les virus se déplacent d'un panneau à l'autre au glisser-déposer.
import { api, esc, initHeader, iconUrl } from '../site.js';
import { t, LANG } from '../tidbar.js';

const root = document.getElementById('decks-root');
const MONEY = '<img class="int-coin" src="img/site/icons/money.png" width="16" height="16" alt="¢">';

let p = null;          // profil complet (/me)
let decks = [];
let owned = [];
let rules = { maxDecks: 4, maxSize: 10, startSize: 6, price: 2500, growPrices: [] };
let current = 0;       // onglet actif
let drag = null;       // { id, from: 'deck'|'reserve', slot }

function growPrice(size) {
  const i = size - rules.startSize;
  return rules.growPrices[i] != null ? rules.growPrices[i] : null;
}

function virusIcon(id, label) {
  return `<img src="${iconUrl(id)}" width="32" height="32" alt="${esc(label || id)}"
    onerror="this.src='img/site/design/pixel.gif'">`;
}

function render() {
  const d = decks[current];
  const slots = d ? d.size : rules.startSize;
  const price = growPrice(slots);

  // ---- onglets
  let html = '<div class="dk-tabs">';
  decks.forEach((x, i) => {
    html += `<a href="#" class="dk-tab${i === current ? ' on' : ''}" data-tab="${i}">${esc(x.name)}${x.favorite ? '*' : ''}</a>`;
  });
  if (decks.length < rules.maxDecks)
    html += `<a href="#" class="dk-tab add" id="dk-add">${t('Ajouter un deck')} ( <span class="dk-cost">${rules.price} ${MONEY}</span> )</a>`;
  html += '</div>';

  if (!d) { root.innerHTML = html + `<div class="dk-panel"><div class="dk-body"><p>${t('Aucun deck.')}</p></div></div>`; return; }

  // ---- contenu du deck
  html += `<div class="dk-panel"><div class="dk-panel-title"><span>${t('CONTENU DU DECK')}</span><i class="dk-x"></i></div>
    <div class="dk-body">
      <div class="dk-help">
        <p>${t('Grâce à votre souris, <b>faites glisser les icônes</b> depuis votre réserve vers un emplacement de votre deck.')}</p>
      </div>
      <div class="dk-slots">`;
  for (let i = 0; i < slots; i++) {
    const id = d.content[i];
    html += `<div class="dk-slot"><div class="dk-cell" data-slot="${i}"${id ? ` draggable="true" data-id="${esc(id)}"` : ''}>${
      id ? virusIcon(id, virusName(id)) : ''}</div><span>${i + 1}</span></div>`;
  }
  html += `</div>
      <div class="dk-actions">
        <div class="dk-left">
          <input class="int-input dk-name" id="dk-name" value="${esc(d.name)}" maxlength="30">
          <button class="dk-btn" id="dk-rename">${t('Renommer')}</button>
          ${decks.length > 1 ? `<button class="dk-btn" id="dk-del">${t('Supprimer ce deck')}</button>` : ''}
        </div>
        <div class="dk-right">
          <button class="dk-btn" id="dk-reset">${t('Ré-initialiser')}</button>
          ${price != null
    ? `<button class="dk-btn dk-grow" id="dk-grow">${t('Agrandir ce deck')}<br>( <span class="dk-cost">${price} ${MONEY}</span> )</button>`
    : `<span class="dk-btn off">${t('Deck au maximum (%1)', rules.maxSize)}</span>`}
          ${d.favorite
    ? `<span class="dk-btn off">${t('Définir comme favori')}</span>`
    : `<button class="dk-btn" id="dk-fav">${t('Définir comme favori')}</button>`}
        </div>
      </div>
    </div></div>`;

  // ---- réserve : les virus possédés qui ne sont pas dans ce deck
  const reserve = owned.filter(v => !d.content.includes(v));
  html += `<div class="dk-panel"><div class="dk-panel-title"><span>${t('RÉSERVE')}</span><i class="dk-x"></i></div>
    <div class="dk-body dk-reserve" id="dk-reserve">`;
  // (pas d'attribut title : l'info-bulle maison montre nom, commande, effet et coût)
  for (const id of reserve)
    html += `<div class="dk-cell" draggable="true" data-id="${esc(id)}">${virusIcon(id, virusName(id))}</div>`;
  if (reserve.length === 0) html += `<p class="dk-empty">${t('Votre réserve est vide.')}</p>`;
  html += '</div></div><p id="dk-msg" class="dk-msg"></p>';

  hideTip();          // le survol en cours ne survit pas au re-rendu
  root.innerHTML = html;
  bind();
}

let VINFO = {};       // id -> virus complet (/shop) : nom, desc, cc…
function virusName(id) { return (VINFO[id] || {}).name || id; }

// ---- info-bulle des virus (deck et réserve) : nom, commande, effet, coût ----
let tipEl = null;
function showTip(cell, id) {
  hideTip();
  const v = VINFO[id] || {};
  tipEl = document.createElement('div');
  tipEl.className = 'dk-tip';
  tipEl.innerHTML = `<b>${esc(v.name || id)}</b>
    <span>${t('Commande')} : <code>${esc(id)}</code></span>
    ${v.desc ? `<span>${esc(v.desc)}</span>` : ''}
    <span class="dk-tip-cc">${t('Coût')} : ${v.cc != null ? v.cc : 0} ${t('ressources')}</span>`;
  document.body.appendChild(tipEl);
  // centrée sous la case, ramenée dans la fenêtre si elle déborde
  const r = cell.getBoundingClientRect();
  const w = tipEl.offsetWidth;
  let x = r.left + r.width / 2 - w / 2 + window.scrollX;
  x = Math.max(6, Math.min(x, window.scrollX + document.documentElement.clientWidth - w - 6));
  tipEl.style.left = x + 'px';
  tipEl.style.top = (r.bottom + 6 + window.scrollY) + 'px';
}
function hideTip() { if (tipEl) { tipEl.remove(); tipEl = null; } }

function bind() {
  root.querySelectorAll('[data-tab]').forEach(a => {
    a.onclick = (e) => { e.preventDefault(); current = +a.dataset.tab; render(); };
  });
  const add = document.getElementById('dk-add');
  if (add) add.onclick = (e) => { e.preventDefault(); act('/decks/create', {}, t('Deck ajouté.')); };

  const on = (id, fn) => { const el = document.getElementById(id); if (el) el.onclick = fn; };
  on('dk-rename', () => act('/decks/rename', { id: decks[current].id, name: document.getElementById('dk-name').value }, t('Deck renommé.')));
  on('dk-grow', () => act('/decks/grow', { id: decks[current].id }, t('Emplacement ajouté.')));
  on('dk-fav', () => act('/decks/favorite', { id: decks[current].id }, t('Deck favori.')));
  on('dk-del', () => { if (confirm(t('Supprimer ce deck ?'))) act('/decks/delete', { id: decks[current].id }, t('Deck supprimé.')); });
  on('dk-reset', () => save([]));

  // info-bulle au survol des virus, dans le deck comme en réserve
  root.querySelectorAll('.dk-cell[data-id]').forEach(el => {
    el.onmouseenter = () => showTip(el, el.dataset.id);
    el.onmouseleave = hideTip;
  });

  // glisser-déposer entre la réserve et les emplacements
  root.querySelectorAll('.dk-cell[draggable]').forEach(el => {
    el.ondragstart = (e) => {
      drag = { id: el.dataset.id, slot: el.dataset.slot != null ? +el.dataset.slot : null };
      hideTip();          // la bulle gênerait le glisser-déposer
      el.classList.add('dragging');
      e.dataTransfer.effectAllowed = 'move';
      e.dataTransfer.setData('text/plain', el.dataset.id);
    };
    el.ondragend = () => { el.classList.remove('dragging'); drag = null; };
  });
  root.querySelectorAll('.dk-cell[data-slot]').forEach(el => {
    el.ondragover = (e) => { e.preventDefault(); el.classList.add('over'); };
    el.ondragleave = () => el.classList.remove('over');
    el.ondrop = (e) => { e.preventDefault(); el.classList.remove('over'); dropOnSlot(+el.dataset.slot); };
    el.onclick = () => { if (el.dataset.id) removeAt(+el.dataset.slot); };
  });
  const res = document.getElementById('dk-reserve');
  if (res) {
    res.ondragover = (e) => { e.preventDefault(); res.classList.add('over'); };
    res.ondragleave = () => res.classList.remove('over');
    res.ondrop = (e) => {
      e.preventDefault(); res.classList.remove('over');
      if (drag && drag.slot != null) removeAt(drag.slot);
    };
  }
  // un clic sur la réserve pose le virus dans le premier emplacement libre
  root.querySelectorAll('#dk-reserve .dk-cell').forEach(el => {
    el.onclick = () => {
      const d = decks[current];
      const free = firstFree(d);
      if (free < 0) { msg(t('Ce deck est complet.')); return; }
      const c = [...d.content];
      c[free] = el.dataset.id;
      save(c);
    };
  });
}

function firstFree(d) {
  for (let i = 0; i < d.size; i++) if (!d.content[i]) return i;
  return -1;
}

function dropOnSlot(slot) {
  if (!drag) return;
  const d = decks[current];
  const c = [...d.content];
  while (c.length < d.size) c.push(undefined);
  if (drag.slot != null) {            // déplacement interne : échange
    const tmp = c[slot];
    c[slot] = c[drag.slot];
    c[drag.slot] = tmp;
  } else {
    if (c.includes(drag.id)) { msg(t('Ce virus est déjà dans le deck.')); return; }
    c[slot] = drag.id;
  }
  save(c);
}

function removeAt(slot) {
  const d = decks[current];
  const c = [...d.content];
  c[slot] = undefined;
  save(c);
}

function msg(t) {
  const el = document.getElementById('dk-msg');
  if (el) el.textContent = t;
}

// le serveur range les virus sans trou : on conserve l'ordre des emplacements
async function save(content) {
  const d = decks[current];
  const clean = content.filter(x => x != null);
  const r = await api('/decks/save', { method: 'POST', body: JSON.stringify({ id: d.id, content: clean }) });
  if (r && r.decks) { decks = r.decks; render(); msg(''); }
  else msg(t('Enregistrement impossible.'));
}

async function act(url, body, okMsg) {
  const r = await api(url, { method: 'POST', body: JSON.stringify(body) });
  if (r && r.success) {
    decks = r.decks || decks;
    if (current >= decks.length) current = decks.length - 1;
    p = await initHeader();           // crédits et decks à jour dans le bandeau
    owned = (p.viruses || []).slice().sort();
    render();
    msg(okMsg);
  } else {
    msg(t({ no_money: 'Crédits insuffisants.', max_decks: 'Nombre de decks maximum atteint.',
      max_size: 'Ce deck est déjà au maximum.', last_deck: 'Impossible de supprimer le dernier deck.',
      empty_name: 'Le nom ne peut pas être vide.' }[r && r.error] || 'Action impossible.'));
  }
}

(async () => {
  p = await initHeader();
  if (!p) {
    root.innerHTML = '<div class="int-panel int-frame"><p><a href="connexion">Connectez-vous</a> pour composer vos decks.</p></div>';
    return;
  }
  owned = (p.viruses || []).slice().sort();
  decks = p.decks || [];
  if (p.deckRules) rules = Object.assign(rules, p.deckRules);
  const shop = await api('/shop' + (LANG === 'en' ? '?lang=en' : ''));       // fiches des virus pour les info-bulles
  if (shop && Array.isArray(shop.viruses))
    for (const v of shop.viruses) VINFO[v.id] = v;   // nom/effet dans la langue du site (?lang)
  const fav = decks.findIndex(x => x.favorite);
  current = fav >= 0 ? fav : 0;
  render();
})().catch((e) => {
  // sans ce garde-fou la page reste indéfiniment sur « Chargement… »
  console.error(e);
  root.innerHTML = '<div class="int-panel int-frame"><h2>Erreur</h2>' +
    '<p>Impossible d\'afficher cette page : ' + esc(e.message) + '</p>' +
    '<p><a class="int-btn" href="./">Réessayer</a></p></div>';
});
