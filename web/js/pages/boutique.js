import { api, esc, initHeader, iconUrl } from '../site.js';
import { t, LANG } from '../tidbar.js';

const root = document.getElementById('shop-root');

async function refresh() {
  const p = await initHeader();
  if (!p) {
    root.innerHTML = '<div class="int-panel int-frame"><p><a href="connexion">Connectez-vous</a> pour accéder à la boutique.</p></div>';
    return;
  }
  const shop = await api('/shop' + (LANG === 'en' ? '?lang=en' : ''));
  if (shop.error) { root.innerHTML = '<p>Erreur.</p>'; return; }

  const cats = new Map();
  for (const v of shop.viruses) {
    if (!cats.has(v.cat)) cats.set(v.cat, { name: v.catName, list: [] });
    cats.get(v.cat).list.push(v);
  }

  let html = `<div class="int-panel int-frame"><h2>${t('Boutique')}</h2>
    <p>${t('Crédits disponibles :')} <b style="color:#f4e76e">${shop.money} ¢</b> — ${t('niveau')} ${shop.gl}</p></div>`;

  // BIOS
  const nextBios = shop.bios + 1;
  html += `<div class="int-panel int-frame"><h2>${t('BIOS (accélérateur matériel)')}</h2>
    <p>${t('Niveau actuel :')} <b>${shop.bios}</b> / ${shop.biosPrices.length - 1}.
    ${t("Chaque niveau accélère l'exécution de vos virus.")}</p>`;
  if (nextBios < shop.biosPrices.length)
    html += `<p style="margin-top:8px"><button class="int-btn" data-buy="bios" data-id="up"
      ${shop.money < shop.biosPrices[nextBios] ? 'disabled' : ''}>
      ${t('Passer au BIOS %1', nextBios)} — ${shop.biosPrices[nextBios]} ¢</button></p>`;
  else
    html += `<p style="color:#8d8a6a">${t('BIOS au maximum.')}</p>`;
  html += '</div>';

  // Virus
  for (const [catId, cat] of cats) {
    cat.list.sort((a, b) => a.price - b.price);
    html += `<div class="int-panel int-frame"><h2>${t('Virus :')} ${esc(cat.name || catId)}</h2>
      <table class="int-table"><tr><th class="c-name">Virus</th><th>Description</th>
        <th class="c-lvl">${t('Niv.')}</th><th class="c-cost">${t('Coût')}</th><th></th></tr>`;
    for (const v of cat.list) {
      html += `<tr>
        <td class="c-name"><span class="c-wrap"><img src="${iconUrl(v.id)}" width="16" height="16"
             onerror="this.style.visibility='hidden'"><span class="c-txt"><b
             style="color:${v.owned ? '#f4e76e' : v.locked ? '#6a6a52' : '#ded8c4'}">${esc(v.name)}</b>
            <span style="color:#8d8a6a">(${esc(v.id)})</span></span></span></td>
        <td style="color:#b3ae94">${esc(v.desc)}</td>
        <td class="c-lvl">${v.level}</td>
        <td class="c-cost">${v.price} ¢</td>
        <td>${v.owned ? `<span style="color:#f4e76e">${t('Possédé')}</span>`
          : v.locked ? `<span style="color:#6a6a52">${t('Niveau %1 requis', v.level)}</span>`
          : `<button class="int-btn" data-buy="virus" data-id="${esc(v.id)}" ${v.buyable ? '' : 'disabled'}>${t('Acheter')}</button>`}</td>
      </tr>`;
    }
    html += '</table></div>';
  }

  // Chipsets
  html += `<div class="int-panel int-frame"><h2>${t('Chipsets (un seul équipé à la fois)')}</h2>
    <table class="int-table"><tr><th class="c-name">Chipset</th><th>Description</th>
      <th class="c-lvl">${t('Niv.')}</th><th class="c-cost">${t('Coût')}</th><th></th></tr>`;
  for (const c of shop.chipsets.sort((a, b) => a.price - b.price)) {
    html += `<tr>
      <td class="c-name"><b style="color:${c.owned ? '#f4e76e' : c.locked ? '#6a6a52' : '#ded8c4'}">${esc(c.name)}</b>
          <span style="color:#8d8a6a">(${esc(c.id)})</span></td>
      <td style="color:#b3ae94">${esc(c.desc)}</td>
      <td class="c-lvl">${c.level}</td>
      <td class="c-cost">${c.price} ¢</td>
      <td>${c.equipped ? `<span style="color:#f4e76e">${t('Équipé')}</span> <button class="int-btn" data-equip="">${t('Retirer')}</button>`
        : c.owned ? `<button class="int-btn" data-equip="${esc(c.id)}">${t('Équiper')}</button>`
        : c.locked ? `<span style="color:#6a6a52">${t('Niveau %1 requis', c.level)}</span>`
        : `<button class="int-btn" data-buy="chipset" data-id="${esc(c.id)}" ${c.buyable ? '' : 'disabled'}>${t('Acheter')}</button>`}</td>
    </tr>`;
  }
  html += '</table></div>';

  root.innerHTML = html;
  root.querySelectorAll('[data-buy]').forEach(b => {
    b.onclick = async () => {
      const r = await api('/shop/buy', {
        method: 'POST',
        body: JSON.stringify({ type: b.dataset.buy, id: b.dataset.id }),
      });
      if (r.error) alert(t('Achat impossible :') + ' ' + r.error);
      refresh();
    };
  });
  root.querySelectorAll('[data-equip]').forEach(b => {
    b.onclick = async () => {
      await api('/chipset/equip', { method: 'POST', body: JSON.stringify({ id: b.dataset.equip }) });
      refresh();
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
