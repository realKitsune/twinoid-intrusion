import { t } from '../tidbar.js';
// JsMain — équivalent du pont ExternalInterface de la page muxxu :
// panneau latéral (contenus de fichiers, astuces) + briefing sous le jeu.
export const JsMain = {
  el: {
    side: null,      // panneau latéral
    briefShort: null,
    briefFull: null,
  },
  onNextTuto: null,  // _Com._nextTutoStep
  onAnotherTip: null,

  init() {
    this.el.side = document.getElementById('int-side');
    this.el.briefShort = document.getElementById('int-brief-short');
    this.el.briefFull = document.getElementById('int-brief-full');
    this.clear();
  },

  initCnx() {},
  lockBar() {},

  print(title, html) {
    const side = this.el.side;
    if (!side) return;
    if (!title && !stripHtml(html)) { this.clear(); return; }
    side.innerHTML = block('file', escapeHtml(title), html);
  },

  // panneau vide : message d'invite (l'original laisse la place au bloc « conseil »)
  clear() {
    const side = this.el.side;
    if (!side) return;
    side.innerHTML = '<div class="int-block file"><div class="int-block-body">' +
      `<span class="empty">${t('Cliquez sur un fichier en jeu pour afficher son contenu ici.')}</span>` +
      '</div></div>';
  },

  printBriefing(short, full) {
    if (this.el.briefShort) this.el.briefShort.textContent = short;
    if (this.el.briefFull) this.el.briefFull.textContent = full;
  },

  printTip(title, html) {
    const side = this.el.side;
    if (!side) return;
    side.innerHTML = block('tip', escapeHtml(title), html,
      '<a href="#" id="int-another-tip">MASQUER</a>');
    const a = document.getElementById('int-another-tip');
    if (a) a.onclick = (e) => {
      e.preventDefault();
      this.clear();
    };
  },

  // `data` vient de /api/media/search ; tant qu'il est nul on montre le cadre d'attente
  embedVideo(name, keywords, data) {
    this.__embed('▶', name, data, 'lecture de « ' + keywords + ' »…');
  },

  embedImage(name, keywords, data) {
    this.__embed('◙', name, data, 'image « ' + keywords + ' »');
  },

  __embed(glyph, name, data, sub) {
    const side = this.el.side;
    if (!side) return;
    const html = mediaHtml(glyph, data, sub);
    const body = side.querySelector('.int-block-body');
    const prev = side.querySelector('.embed');
    if (prev) prev.outerHTML = html;              // remplace le cadre d'attente
    else if (body) body.insertAdjacentHTML('beforeend', html);
    else side.innerHTML = block('file', escapeHtml(name), html);
    bindEmbed(side);
  },
};

// Rendu d'un média trouvé par /api/media/search. La vidéo n'est pas chargée d'emblée :
// on affiche la vignette, et l'iframe ne remplace la façade qu'au clic — une iframe
// tierce voudrait sinon le focus clavier en pleine partie.
function mediaHtml(glyph, data, sub) {
  if (!data) {
    return `<div class="embed"><div class="screen"><span>${glyph}</span></div>
      <p class="sub">${escapeHtml(sub)}</p></div>`;
  }
  const title = escapeHtml(data.title || '');
  const page = data.page ? `<a class="src" href="${escapeHtml(data.page)}" target="_blank" rel="noopener">source</a>` : '';
  if (data.kind === 'image') {
    const full = escapeHtml(data.full || data.thumb || '');
    return `<div class="embed"><a class="shot" href="${full}" target="_blank" rel="noopener">
      <img src="${escapeHtml(data.thumb || data.full || '')}" alt="${title}" loading="lazy"></a>
      <p class="sub">${title} ${page}</p></div>`;
  }
  const thumb = data.thumb ? `<img src="${escapeHtml(data.thumb)}" alt="${title}" loading="lazy">` : '';
  return `<div class="embed"><div class="shot play" data-embed="${escapeHtml(data.embed || '')}">
      ${thumb}<span class="tri">▶</span></div>
    <p class="sub">${title} ${page}</p></div>`;
}

function bindEmbed(root) {
  root.querySelectorAll('.shot.play[data-embed]').forEach(el => {
    el.onclick = () => {
      const url = el.dataset.embed;
      if (!url) return;
      el.outerHTML = `<iframe class="shot" src="${url}" frameborder="0" allowfullscreen
        allow="autoplay; fullscreen; picture-in-picture"></iframe>`;
    };
  });
}

// bloc du panneau latéral, façon fenêtre du site d'origine (titre + lien à droite)
function block(kind, title, html, right = '') {
  return `<div class="int-block ${kind}">` +
    (title ? `<div class="int-block-title">${title}${right}</div>` : '') +
    `<div class="int-block-body">${html}</div></div>`;
}

function escapeHtml(s) {
  return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}
function stripHtml(s) {
  return String(s == null ? '' : s).replace(/<[^>]*>/g, '').trim();
}
