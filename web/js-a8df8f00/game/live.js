// Live.hx — le jeu d'origine cherchait une vraie vidéo (API YouTube) ou une vraie image
// (Yahoo Image Search) à partir du nom du fichier copié, et l'affichait dans le panneau
// latéral. Les deux services ont disparu ; le serveur interroge à leur place des API
// ouvertes (PeerTube ou YouTube si une clé est configurée, Openverse pour les images)
// via /api/media/search, qui met les résultats en cache.
import { JsMain } from './jsmain.js';

const API = 'api/media/search';
const cache = new Map();     // « genre|mots-clés » -> résultat, ou null si rien trouvé

// même règle que le source : le nom du fichier sans son extension
function keywords(f) {
  return String(f.name || '').split('.')[0].trim();
}

async function search(kind, kw) {
  const key = kind + '|' + kw.toLowerCase();
  if (cache.has(key)) return cache.get(key);
  let out = null;
  try {
    const r = await fetch(`${API}?kind=${kind}&q=${encodeURIComponent(kw)}`, { cache: 'no-store' });
    if (r.ok) {
      const d = await r.json();
      if (d && !d.error) out = d;
    }
  } catch (e) { /* hors ligne : le cadre d'attente reste affiché */ }
  cache.set(key, out);
  return out;
}

export const Live = {
  term: null,

  async loadVideo(f) {
    const kw = keywords(f);
    JsMain.embedVideo(f.name, kw, null);          // cadre d'attente immédiat
    const d = await search('video', kw);
    if (!d) return;
    // format d'origine étendu : « video|source|embed|page|titre »
    f.embedData = ['video', d.source, d.embed || '', d.page || '', d.title || kw].join('|');
    if (Live.term) Live.term.updateCopies(f);
    JsMain.embedVideo(f.name, kw, d);
  },

  async loadImage(f) {
    const kw = keywords(f);
    JsMain.embedImage(f.name, kw, null);
    const d = await search('image', kw);
    if (!d) return;
    // format d'origine étendu : « image|miniature|image|page|titre »
    f.embedData = ['image', d.thumb || '', d.full || '', d.page || '', d.title || kw].join('|');
    if (Live.term) Live.term.updateCopies(f);
    JsMain.embedImage(f.name, kw, d);
  },
};
