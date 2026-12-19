// Disque dur : les fichiers dupliqués en mission avec le virus Copie.
import { api, esc, initHeader } from '../site.js';
// Le contenu des fichiers est du HTML produit par le jeu (Data.htmlize) et stocké tel quel :
// on retire ce qui pourrait exécuter du script (balises script/iframe/object, gestionnaires
// on*, adresses javascript:) avant de l'injecter.
function safeHtml(h) {
  return String(h || '')
    .replace(/<\/?(script|iframe|object|embed|style|link|meta|form)\b[^>]*>/gi, '')
    .replace(/\son\w+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/(href|src)\s*=\s*("|')?\s*javascript:[^"'>\s]*/gi, '$1=$2#');
}
import { t, LANG } from '../tidbar.js';

const root = document.getElementById('disque-root');

// embedData enregistré par le jeu :
//   « video|source|urlEmbed|page|titre »  ou  « image|miniature|image|page|titre »
// (l'ancien format « video|mots-clés » reste toléré : il n'a pas d'URL, on ne montre
// alors que le nom de la recherche)
function embedHtml(embed) {
  if (!embed) return '';
  const p = String(embed).split('|');
  const kind = p[0];
  if (kind !== 'video' && kind !== 'image') return '';
  if (p.length < 5) {
    return `<div class="int-block-body"><div class="embed">
      <div class="screen"><span>${kind === 'video' ? '▶' : '◙'}</span></div>
      <p class="sub">${esc(t(kind === 'video' ? 'recherche « %1 »' : 'image « %1 »', p.slice(1).join('|')))}</p></div></div>`;
  }
  const title = esc(p[4] || '');
  const page = p[3] ? ` <a class="src" href="${esc(p[3])}" target="_blank" rel="noopener">${t('source')}</a>` : '';
  if (kind === 'image') {
    const thumb = esc(p[1] || p[2]);
    const full = esc(p[2] || p[1]);
    return `<div class="int-block-body"><div class="embed">
      <a class="shot" href="${full}" target="_blank" rel="noopener"><img src="${thumb}" alt="${title}" loading="lazy"></a>
      <p class="sub">${title}${page}</p></div></div>`;
  }
  // seules les adresses https embarquables sont acceptées (pas de javascript: ni data:)
  const src = /^https:\/\/[\w.-]+\//i.test(String(p[2] || '')) ? esc(p[2]) : '';
  return `<div class="int-block-body"><div class="embed">
    ${src ? `<iframe class="shot" src="${src}" frameborder="0" allowfullscreen
      allow="fullscreen; picture-in-picture"></iframe>` : ''}
    <p class="sub">${title}${page}</p></div></div>`;
}

function fileType(name) {
  const ext = String(name).split('.').pop().toLowerCase();
  return t({ doc: 'document', mail: 'courriel', video: 'vidéo', image: 'image',
    mp3: 'audio', rar: 'archive', archive: 'archive', control: 'système',
    reseau: 'réseau', pass: 'mots de passe', data: 'données', log: 'registre' }[ext] || ext);
}

async function refresh() {
  const p = await initHeader();
  if (!p) {
    root.innerHTML = `<div class="int-panel int-frame"><p>${t('<a href="connexion">Connectez-vous</a> pour accéder à votre disque dur.')}</p></div>`;
    return;
  }

  // capacité du disque : 10 fichiers, doublés par le chipset « Stockage »
  const max = p.chip === 'storag' ? 20 : 10;
  const full = p.files.length >= max;
  let html = `<div class="int-panel int-frame">
    <h2>${t('Disque dur')} (${p.files.length} / ${max})</h2>`;
  if (full)
    html += `<p style="color:#e07a55">${t('Disque plein : supprimez des fichiers pour pouvoir en copier de nouveaux en mission.')}</p>`;
  if (p.files.length === 0) {
    html += `<p style="color:#8d8a6a">${t('Votre disque est vide.')}</p>
      <p style="color:#8d8a6a;margin-top:6px">${t("Seuls les fichiers dupliqués en mission avec le virus <b>Copie</b> sont conservés ici. Le butin extrait des fichiers PACK (vidéos X, warez, MP3…) est revendu et converti en crédits, et le fichier objectif d'une mission de vol est remis au commanditaire.")}</p>`;
  } else {
    html += `<table class="int-table"><tr><th>${t('Fichier')}</th><th>Type</th><th>${t('Récupéré le')}</th><th></th></tr>`;
    for (const f of p.files)
      html += `<tr><td><a href="#" data-file="${f.id}">${esc(f.name)}</a></td>
        <td style="color:#8d8a6a">${esc(fileType(f.name))}</td>
        <td style="color:#8d8a6a">${new Date(f.created).toLocaleString(LANG === 'en' ? 'en-GB' : 'fr-FR')}</td>
        <td><a href="#" data-del="${f.id}" style="color:#e07a55">${t('supprimer')}</a></td></tr>`;
    html += '</table>';
  }
  html += '</div><div id="file-view"></div>';
  root.innerHTML = html;

  root.querySelectorAll('[data-del]').forEach(a => {
    a.onclick = async (e) => {
      e.preventDefault();
      const f = p.files.find(x => x.id === +a.dataset.del);
      if (!confirm(t('Supprimer « %1 » du disque dur ?', f ? f.name : ''))) return;
      await api('/files/delete', { method: 'POST', body: JSON.stringify({ id: +a.dataset.del }) });
      refresh();
    };
  });

  const view = document.getElementById('file-view');
  root.querySelectorAll('[data-file]').forEach(a => {
    a.onclick = (e) => {
      e.preventDefault();
      const f = p.files.find(x => x.id === +a.dataset.file);
      if (!f) return;
      view.innerHTML = `<div class="int-panel int-frame">
        <h2>${esc(f.name)}</h2>
        <div style="background:#211f10;border:1px solid #4a4f26;padding:10px">${safeHtml(f.content)}</div>
        ${embedHtml(f.embed)}</div>`;
      view.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    };
  });
}
refresh().catch((e) => {
  // sans ce garde-fou la page reste indéfiniment sur « Chargement… »
  console.error(e);
  if (root) root.innerHTML = '<div class="int-panel int-frame"><h2>Erreur</h2>' +
    '<p>Impossible d\'afficher cette page : ' + esc(e.message) + '</p>' +
    '<p><a class="int-btn" href="./">Réessayer</a></p></div>';
});
