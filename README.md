# Intrusion — portage HTML5

🇫🇷 Français · [🇬🇧 English](README.en.md)

Portage HTML5/JavaScript du jeu Flash **Intrusion** de [Motion Twin](https://github.com/motion-twin/WebGamesArchives/tree/main/Muxxu) (Twinoid), avec son backend Node.js.
Jouable sur https://intrusion.kitsune.ovh

Autres portages Twinoid : [Snake](https://github.com/realKitsune/twinoid-snake), [Fever](https://github.com/realKitsune/twinoid-fever). Les trois jeux peuvent partager la même base
PostgreSQL (table `users` commune : comptes et jetons partagés).

## Structure

- `web/` : client statique (canvas + modules JS), à servir tel quel par le serveur web.
  Les dossiers `js-<hash>/` sont les copies publiées par `server/bust_cache.py` (contournement
  du cache CDN) ; `js/` contient les sources.
- `server/` : backend Node/Express, `schema.sql` (structure de la base) et outils.
- `deploy/` : exemples de configuration Apache et nginx.

## Installation

Prérequis : Node.js 18+, PostgreSQL.

```bash
cd server
cp .env.example .env        # renseigner au moins DATABASE_URL
npm install
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f schema.sql
./start.sh                  # ou : PORT=4001 node server.js
```

`schema.sql` peut être rejoué sans risque (`IF NOT EXISTS` partout) et s'applique dans la
même base que les autres portages : les tables communes `users` et `mt_sessions` ne sont
créées qu'une fois.

**Administrateur** : créez votre compte depuis le site, puis donnez-lui les droits :

```sql
UPDATE users SET rights = '{"global": true}' WHERE login = 'votre_login';
```

(`{"global": true}` = les trois jeux ; `{"intrusion": true}` = ce jeu seulement.)

Variables de `server/.env` :

| Variable | Défaut | Rôle |
|----------|--------|------|
| `DATABASE_URL` | (obligatoire) | connexion PostgreSQL |
| `PORT` | `4001` | port d'écoute du backend (127.0.0.1) |
| `AVATAR_DIR` | `../avatars` | dossier où sont enregistrés les avatars |
| `AVATAR_URL` | `/avatars` | URL publique de ce dossier |
| `COOKIE_DOMAIN` | (aucun) | ex. `.exemple.com` pour partager la session entre sous-domaines |
| `MAIL_SMTP_*` | (aucun) | envoi de mails (optionnel) |

## Serveur web

Le client est servi en statique depuis `web/`, et `/api/` est relayé vers le backend
(`http://127.0.0.1:4001/`, le préfixe `/api` est retiré). Les pages sont appelées sans
extension (`/page` sert `page.html`).

**Apache** — modèle complet : [`deploy/apache.conf.example`](deploy/apache.conf.example)

```apache
DocumentRoot /chemin/vers/twinoid-intrusion/web
ProxyPreserveHost On
ProxyPass        /api/ http://127.0.0.1:4001/
ProxyPassReverse /api/ http://127.0.0.1:4001/
```

**nginx** — modèle complet : [`deploy/nginx.conf.example`](deploy/nginx.conf.example)

```nginx
root /chemin/vers/twinoid-intrusion/web;
location /api/ {
    proxy_pass http://127.0.0.1:4001/;
    proxy_set_header Host            $host;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
}
location / {
    try_files $uri $uri.html $uri/ =404;
}
```

## Crédits

Jeu original : **[Motion Twin](https://github.com/motion-twin/WebGamesArchives/tree/main/Muxxu)**. Portage personnel et éducatif.

## Licence

Cette œuvre est mise à disposition selon les termes de la
[Licence Creative Commons Attribution - Pas d'Utilisation Commerciale - Partage dans les Mêmes Conditions 4.0 International](http://creativecommons.org/licenses/by-nc-sa/4.0/).
