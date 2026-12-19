// Page de connexion, sur le modèle du portage Snake : un seul formulaire à la fois et
// un bouton pour passer de la connexion à l'inscription (table `users`).
import { api, esc, initHeader } from '../site.js';
import { t, langLinkHtml, wireLangLinks } from '../tidbar.js';

const root = document.getElementById('login-root');
// après une partie de démonstration, on ouvre directement le formulaire d'inscription
const PARAMS = new URLSearchParams(location.search);
let mode = PARAMS.has('demo') || PARAMS.get('mode') === 'register' ? 'register' : 'login';

const ERRORS = {
  missing: 'Tous les champs sont requis.',
  bad_credentials: 'Identifiant ou mot de passe incorrect.',
  bad_username: 'Identifiant invalide (3 à 20 caractères : lettres, chiffres, . _ -).',
  bad_email: 'Adresse e-mail invalide.',
  bad_password: 'Mot de passe trop court (8 caractères minimum).',
  exists: 'Cet identifiant ou cet e-mail est déjà utilisé.',
  server: 'Erreur du serveur, réessayez.',
};

async function submit() {
  const isReg = mode === 'register';
  const err = document.getElementById('lg-err');
  const btn = document.getElementById('lg-btn');
  err.textContent = '';
  btn.disabled = true;
  const body = {
    username: value('lg-user'),
    password: value('lg-pass'),
  };
  if (isReg) body.email = value('lg-mail');
  try {
    const r = await api(isReg ? '/register' : '/login', { method: 'POST', body: JSON.stringify(body) });
    if (r && r.success) { location.href = './'; return; }
    err.textContent = ERRORS[r && r.error] || (isReg ? 'Inscription impossible.' : 'Identifiants invalides.');
  } catch (e) {
    err.textContent = 'Serveur injoignable.';
  }
  btn.disabled = false;
}

function value(id) {
  const el = document.getElementById(id);
  return el ? el.value.trim() : '';
}

function render(profile) {
  if (profile && !profile.error) {
    root.innerHTML = `<div class="int-panel int-frame">
      <h2>${t('Déjà connecté')}</h2>
      <p>${t('Vous êtes identifié en tant que %1.', `<b>${esc(profile.login)}</b>`)}</p>
      <p style="margin-top:10px"><a class="int-btn" href="./">${t('Missions')}</a></p>
    </div>`;
    return;
  }

  const isReg = mode === 'register';
  let html = '';
  if (PARAMS.has('demo')) {
    html += `<div class="int-panel int-frame">
      <h2>Fin de la démonstration</h2>
      <p>Cette partie n'a pas été enregistrée : vous jouiez au tutoriel de démonstration.
      Créez un compte pour lancer de vraies missions, gagner des crédits et composer vos decks.</p>
    </div>`;
  }
  html += `<div class="int-panel int-frame" id="lg-box">
    <h2>${t(isReg ? 'Inscription' : 'Connexion')}</h2>
    <p>${t(isReg ? 'Créez votre compte pour jouer à Intrusion.'
    : 'Connectez-vous pour jouer à Intrusion.')}</p>
    <p style="margin-top:10px"><input class="int-input" id="lg-user" style="width:230px"
      placeholder="${t('Identifiant')}" autocomplete="username"></p>
    <p style="margin-top:6px"><input class="int-input" id="lg-pass" type="password" style="width:230px"
      placeholder="${t('Mot de passe')}" autocomplete="${isReg ? 'new-password' : 'current-password'}"></p>
    ${isReg ? `<p style="margin-top:6px"><input class="int-input" id="lg-mail" type="email" style="width:230px"
      placeholder="${t('Adresse e-mail')}" autocomplete="email"></p>` : ''}
    <p style="margin-top:12px"><button class="int-btn" id="lg-btn">${t(isReg ? "S'inscrire" : 'Entrer')}</button></p>
    <p><button class="int-btn lg-alt" id="lg-toggle">${t(isReg ? '← J\'ai déjà un compte' : 'Créer un compte')}</button></p>
    ${isReg ? '' : `<p><button class="int-btn lg-alt" id="lg-help">${t("C'est quoi Intrusion ?")}</button></p><p class="lg-lang">${langLinkHtml()}</p>`}
    <p class="err" id="lg-err" style="min-height:14px;color:#fed82a"></p>
  </div>`;
  root.innerHTML = html;
  const help = document.getElementById('lg-help');
  if (help) help.onclick = () => { location.href = 'aide'; };
  wireLangLinks(root);

  document.getElementById('lg-btn').onclick = submit;
  document.getElementById('lg-toggle').onclick = () => {
    mode = isReg ? 'login' : 'register';
    render(null);
  };
  root.querySelectorAll('input').forEach(i => {
    i.addEventListener('keydown', (e) => { if (e.key === 'Enter') submit(); });
  });
}

initHeader().then(render).catch((e) => {
  console.error(e);
  render(null);
});
