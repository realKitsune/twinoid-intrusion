// Page Bonus : jetons offerts du jour, coffre du jour (jetons ou crédits) et
// renouvellement de la liste des missions. Même principe que sur Fever/Snake : le
// serveur tire, le client met en scène (défilement de caisse qui s'arrête sur le lot).
import { api, initHeader } from '../site.js';
import { t } from '../tidbar.js';

const root = document.getElementById('bonus-root');
const fmt = (n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
function countdown(sec) {
  sec = Math.max(0, sec | 0);
  const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60);
  return h > 0 ? `${h} h ${String(m).padStart(2, '0')}` : `${m} min`;
}
const IMG = {};
function img(src) {
  if (!IMG[src]) IMG[src] = new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = src; });
  return IMG[src];
}
const TOKEN = '<img src="img/site/icons/token.png" width="9" height="9" alt="jetons">';
const MONEY = '<img src="img/site/icons/money.png" width="16" height="16" alt="¢" style="vertical-align:middle">';

// défilement de la caisse (coffre), en coordonnées CSS (canvas rendu x2)
const CW = 560, CH = 96, REEL_Y = 14, ITEM_W = 60, REEL_H = 52, ITEM_PITCH = 66;
const SPIN_MS = 2600, SPIN_JITTER = 1000, FILLERS = 26;

async function main() {
  const data = await api('/bonus');
  if (data.error) {
    root.innerHTML = `<div class="int-panel int-frame"><h2>Bonus</h2>
      <p>${data.error === 'not_logged' ? t('Connectez-vous pour profiter des bonus quotidiens.') : t('Serveur indisponible.')}</p></div>`;
    return;
  }
  let tokens = data.tokens, money = data.money;

  root.innerHTML = `
    <div class="int-panel int-frame" id="bn-tokens"></div>
    <div class="int-panel int-frame" id="bn-box">
      <h2>${t('Coffre du jour')}</h2>
      <p id="bx-hint"></p>
      <div class="int-reel-wrap"><canvas id="bx-cv" width="${CW * 2}" height="${CH * 2}" style="width:${CW}px;height:${CH}px"></canvas></div>
      <p class="int-bonus-act"><button class="int-btn" id="bx-open">${t('Ouvrir le coffre')}</button>
        <span id="bx-msg" class="int-bonus-msg"></span></p>
    </div>
    <div class="int-panel int-frame" id="bn-reroll">
      <h2>${t('Contrats du jour')}</h2>
      <p>${t('Les cinq missions proposées ne vous plaisent pas ? Pour %1 jetons, une nouvelle liste est tirée sur-le-champ (elle reste valable jusqu\'à minuit, comme l\'actuelle). Impossible pendant une mission lancée : terminez-la ou abandonnez-la d\'abord.', `<b style="color:#f4e76e">${fmt(data.reroll.cost)}</b> ${TOKEN}`)}</p>
      <p class="int-bonus-act"><button class="int-btn" id="rr-btn">${t('Renouveler la liste (%1 jetons)', fmt(data.reroll.cost))}</button>
        <span id="rr-msg" class="int-bonus-msg"></span></p>
    </div>
    <p class="int-bonus-foot" id="bn-foot"></p>`;
  const foot = document.getElementById('bn-foot');
  const refoot = () => { foot.innerHTML = t('Vous avez %1 jetons et %2 crédits.', `<b>${fmt(tokens)}</b> ${TOKEN}`, `<b>${fmt(money)}</b> ${MONEY}`); };
  refoot();
  // le bandeau (jetons, crédits) suit les gains
  const refreshHeader = () => initHeader();

  // ---------------------------------------------------------------- jetons offerts
  const tk = document.getElementById('bn-tokens');
  const renderTokens = (st) => {
    tk.innerHTML = `<h2>${t('Jetons offerts')}</h2>` + (!st.claimed
      ? `<p>${t('Un lot de jetons vous attend <b>chaque jour</b> : de <b>%1</b> à <b>%2</b> jetons, n\'importe quelle valeur — et le gros lot n\'est pas si rare.', data.bonus.min, data.bonus.max)}</p>
         <p class="int-bonus-big"><img src="img/site/icons/token.png" width="36" height="36" alt="jeton"></p>
         <p class="int-bonus-act"><button class="int-btn" id="bn-claim">${t('Réclamer')}</button> <span id="bn-msg" class="int-bonus-msg"></span></p>`
      : `<p>${t(st.fresh ? 'Bonus du jour réclamé.' : 'Bonus du jour déjà réclamé.')}</p>
         <p class="int-bonus-gain${st.fresh ? ' pop' : ''}">+${fmt(st.amount)} <img src="img/site/icons/token.png" width="18" height="18" alt="jetons"></p>
         <p class="int-bonus-sub">${t('Prochain bonus dans %1.', countdown(st.nextIn))}${st.msg ? ' ' + st.msg : ''}</p>`);
    const btn = tk.querySelector('#bn-claim');
    if (btn) btn.onclick = async () => {
      btn.disabled = true; btn.textContent = t('patientez');
      const r = await api('/bonus/claim', { method: 'POST' });
      if (r.error && r.error !== 'already') { btn.disabled = false; btn.textContent = t('Réclamer'); tk.querySelector('#bn-msg').textContent = t('Erreur serveur, réessayez.'); return; }
      if (r.tokens != null) tokens = r.tokens;
      refoot(); refreshHeader();
      renderTokens({ claimed: true, amount: r.amount, nextIn: r.nextIn != null ? r.nextIn : st.nextIn, fresh: !r.error,
        msg: r.error === 'already' ? t('(déjà réclamé dans un autre onglet)') : null });
    };
  };
  renderTokens({ claimed: data.bonus.claimed, amount: data.bonus.amount, nextIn: data.nextIn });

  // ---------------------------------------------------------------- coffre
  const [icoT, icoM] = await Promise.all([img('img/site/icons/token.png'), img('img/site/icons/money.png')]);
  const cv = document.getElementById('bx-cv'), ctx = cv.getContext('2d');
  const hint = document.getElementById('bx-hint'), msg = document.getElementById('bx-msg');
  const openBtn = document.getElementById('bx-open');
  const pool = data.box.pool;
  const RA = data.box.claimed;
  let phase = RA ? 'done' : 'idle';       // idle | spin | done
  let reel = [], reelStop = 0, t0 = 0, spinMs = SPIN_MS, reward = RA ? data.box.reward : null, nextIn = data.nextIn;
  function buildReel(win) {
    reel = [];
    const start = Math.floor(Math.random() * pool.length);
    for (let i = 0; i < FILLERS; i++) reel.push(pool[(start + i) % pool.length]);
    reelStop = reel.length;
    reel.push(win);
    for (let i = 1; i <= 5; i++) reel.push(pool[(start + FILLERS + i) % pool.length]);
  }
  function drawItem(v, x, y, hot) {
    ctx.save();
    ctx.translate(Math.round(x), Math.round(y));
    ctx.beginPath(); ctx.roundRect(0, 0, ITEM_W, REEL_H, 4);
    const g = ctx.createLinearGradient(0, 0, 0, REEL_H);
    if (v.kind === 'tokens') { g.addColorStop(0, '#7c7f56'); g.addColorStop(1, '#4a4d31'); }
    else { g.addColorStop(0, '#8a7a3a'); g.addColorStop(1, '#5a4e22'); }
    ctx.fillStyle = g; ctx.fill();
    ctx.lineWidth = 2; ctx.strokeStyle = hot ? '#fed82a' : '#2b2f16'; ctx.stroke();
    ctx.imageSmoothingEnabled = false;
    if (v.kind === 'tokens') ctx.drawImage(icoT, ITEM_W / 2 - 8, 6, 16, 16);
    else ctx.drawImage(icoM, ITEM_W / 2 - 8, 6, 16, 16);
    ctx.imageSmoothingEnabled = true;
    ctx.fillStyle = hot ? '#fed82a' : '#ded8c4'; ctx.font = 'bold 12px Arial, sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(v.kind === 'tokens' ? t('%1 jetons', v.amount) : `${fmt(v.amount)} ¢`, ITEM_W / 2, 36);
    ctx.restore();
  }
  function render() {
    ctx.setTransform(2, 0, 0, 2, 0, 0);
    ctx.clearRect(0, 0, CW, CH);
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.beginPath(); ctx.roundRect(0, REEL_Y - 6, CW, REEL_H + 12, 6); ctx.fill();
    const tt = phase === 'spin' ? Math.min(1, (performance.now() - t0) / spinMs) : 1;
    const ease = 1 - Math.pow(1 - tt, 3);
    const centre = CW / 2 - ITEM_W / 2;
    ctx.save(); ctx.beginPath(); ctx.rect(0, REEL_Y - 4, CW, REEL_H + 8); ctx.clip();
    if (phase === 'idle') {
      const off = ((performance.now() / 40) % (pool.length * ITEM_PITCH));
      for (let i = -1; i < pool.length + CW / ITEM_PITCH + 1; i++) {
        const x = i * ITEM_PITCH - off;
        if (x > -ITEM_PITCH && x < CW) drawItem(pool[((i % pool.length) + pool.length) % pool.length], x, REEL_Y, false);
      }
    } else {
      const off = ease * reelStop * ITEM_PITCH;
      for (let i = 0; i < reel.length; i++) {
        const x = centre + i * ITEM_PITCH - off;
        if (x > -ITEM_PITCH && x < CW) drawItem(reel[i], x, REEL_Y, phase === 'done' && i === reelStop);
      }
    }
    const bg = '89,92,60';
    const gl = ctx.createLinearGradient(0, 0, 40, 0); gl.addColorStop(0, `rgba(${bg},1)`); gl.addColorStop(1, `rgba(${bg},0)`);
    ctx.fillStyle = gl; ctx.fillRect(0, REEL_Y - 6, 40, REEL_H + 12);
    const gr = ctx.createLinearGradient(CW - 40, 0, CW, 0); gr.addColorStop(0, `rgba(${bg},0)`); gr.addColorStop(1, `rgba(${bg},1)`);
    ctx.fillStyle = gr; ctx.fillRect(CW - 40, REEL_Y - 6, 40, REEL_H + 12);
    ctx.restore();
    if (phase !== 'idle') {
      ctx.fillStyle = '#fed82a';
      ctx.beginPath(); ctx.moveTo(CW / 2 - 6, REEL_Y - 6); ctx.lineTo(CW / 2 + 6, REEL_Y - 6); ctx.lineTo(CW / 2, REEL_Y); ctx.fill();
      ctx.beginPath(); ctx.moveTo(CW / 2 - 6, REEL_Y + REEL_H + 6); ctx.lineTo(CW / 2 + 6, REEL_Y + REEL_H + 6); ctx.lineTo(CW / 2, REEL_Y + REEL_H); ctx.fill();
    }
    ctx.fillStyle = '#fed82a'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    let label = '';
    if (phase === 'idle') label = t('Jetons ou crédits : un tirage par jour, la caisse s\'arrête sur votre lot.');
    else if (phase === 'done' && reward) {
      label = (reward.kind === 'tokens' ? t('+%1 jetons !', reward.amount) : t('+%1 crédits !', fmt(reward.amount)))
        + '  ' + t('Prochain coffre dans %1', countdown(nextIn));
    }
    ctx.font = 'bold 11px Arial, sans-serif';
    ctx.fillText(label, CW / 2, CH - 8);
  }
  function loop() {
    if (!cv.isConnected) return;
    if (phase === 'spin' && performance.now() - t0 >= spinMs) {
      phase = 'done';
      refoot(); refreshHeader();
    }
    render();
    if (phase !== 'done') requestAnimationFrame(loop);
  }
  if (RA) {
    buildReel(reward);
    openBtn.disabled = true; openBtn.textContent = t('Coffre déjà ouvert');
  }
  openBtn.onclick = async () => {
    if (phase !== 'idle') return;
    openBtn.disabled = true; openBtn.textContent = t('patientez');
    const r = await api('/bonus/box', { method: 'POST' });
    if (r.error && r.error !== 'already') {
      msg.textContent = t('Erreur serveur, réessayez.');
      openBtn.disabled = false; openBtn.textContent = t('Ouvrir le coffre');
      return;
    }
    if (r.error === 'already') msg.textContent = t('Coffre déjà ouvert aujourd\'hui (autre onglet ?).');
    reward = r.reward;
    if (r.tokens != null) tokens = r.tokens;
    if (r.money != null) money = r.money;
    if (r.nextIn != null) nextIn = r.nextIn;
    openBtn.textContent = t('Coffre ouvert');
    buildReel(reward);
    spinMs = SPIN_MS + Math.random() * SPIN_JITTER;
    phase = 'spin'; t0 = performance.now();
    requestAnimationFrame(loop);
  };
  hint.innerHTML = RA ? t('Vous avez déjà ouvert votre coffre du jour.')
    : t('Une fois par jour : de <b>%1</b> à <b>%2</b> jetons, ou de <b>%3</b> à <b>%4</b> ¢. La caisse défile et s\'arrête sur votre lot.',
      data.box.tokens[0], data.box.tokens[1], fmt(data.box.money[0]), fmt(data.box.money[1]));
  requestAnimationFrame(loop);

  // ---------------------------------------------------------------- renouvellement
  const rrBtn = document.getElementById('rr-btn'), rrMsg = document.getElementById('rr-msg');
  const rrState = (st) => {
    if (st.tutorial) { rrBtn.disabled = true; rrMsg.textContent = t('Pendant les tutoriels, les missions sont imposées.'); }
    else if (st.running) { rrBtn.disabled = true; rrMsg.textContent = t('Une mission est en cours.'); }
    else { rrBtn.disabled = false; }
  };
  rrState(data.reroll);
  rrBtn.onclick = async () => {
    if (!confirm(t('Renouveler la liste des missions pour %1 jetons ?', fmt(data.reroll.cost)))) return;
    rrBtn.disabled = true; rrMsg.textContent = '';
    const r = await api('/bonus/reroll', { method: 'POST' });
    if (r.error) {
      rrMsg.textContent = r.error === 'no_tokens' ? t('Pas assez de jetons (il en faut %1).', fmt(r.cost))
        : r.error === 'running' ? t('Une mission est en cours.')
        : r.error === 'tutorial' ? t('Pendant les tutoriels, les missions sont imposées.') : t('Erreur serveur, réessayez.');
      if (r.error !== 'running' && r.error !== 'tutorial') rrBtn.disabled = false;
      return;
    }
    tokens = r.tokens; refoot(); refreshHeader();
    rrBtn.disabled = false;
    rrMsg.innerHTML = `${t('Nouvelle liste tirée !')} <a href="./">${t('Voir les contrats')}</a>`;
  };
}
main();
