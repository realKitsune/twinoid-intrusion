# Intrusion — HTML5 port

[🇫🇷 Français](README.md) · 🇬🇧 English

HTML5/JavaScript port of the Flash game **Intrusion** by [Motion Twin](https://github.com/motion-twin/WebGamesArchives/tree/main/Muxxu) (Twinoid), with its Node.js backend.
Play it at https://intrusion.kitsune.ovh (French and English).

Other Twinoid ports: [Snake](https://github.com/realKitsune/twinoid-snake), [Fever](https://github.com/realKitsune/twinoid-fever). All three games can share the same PostgreSQL
database (common `users` table: shared accounts and tokens).

## Layout

- `web/`: static client (canvas + JS modules), served as-is by the web server.
  The `js-<hash>/` folders are the published copies made by `server/bust_cache.py` (CDN cache
  busting); `js/` holds the sources.
- `server/`: Node/Express backend, `schema.sql` (database structure) and tools.
- `deploy/`: sample Apache and nginx configurations.

## Installation

Requirements: Node.js 18+, PostgreSQL.

```bash
cd server
cp .env.example .env        # set at least DATABASE_URL
npm install
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f schema.sql
./start.sh                  # or: PORT=4001 node server.js
```

`schema.sql` is safe to re-run (`IF NOT EXISTS` everywhere) and can be applied to the same
database as the other ports: the shared `users` and `mt_sessions` tables are only created once.

**Administrator**: sign up on the site, then grant your account the rights:

```sql
UPDATE users SET rights = '{"global": true}' WHERE login = 'your_login';
```

(`{"global": true}` = all three games; `{"intrusion": true}` = this game only.)

`server/.env` variables:

| Variable | Default | Purpose |
|----------|---------|---------|
| `DATABASE_URL` | (required) | PostgreSQL connection string |
| `PORT` | `4001` | backend listening port (127.0.0.1) |
| `AVATAR_DIR` | `../avatars` | folder where avatars are stored |
| `AVATAR_URL` | `/avatars` | public URL of that folder |
| `COOKIE_DOMAIN` | (none) | e.g. `.example.com` to share the session across subdomains |
| `MAIL_SMTP_*` | (none) | outgoing mail (optional) |

## Web server

The client is served statically from `web/`, and `/api/` is proxied to the backend
(`http://127.0.0.1:4001/`, the `/api` prefix is stripped). Pages are requested without
extension (`/page` serves `page.html`).

**Apache** — full template: [`deploy/apache.conf.example`](deploy/apache.conf.example)

```apache
DocumentRoot /path/to/twinoid-intrusion/web
ProxyPreserveHost On
ProxyPass        /api/ http://127.0.0.1:4001/
ProxyPassReverse /api/ http://127.0.0.1:4001/
```

**nginx** — full template: [`deploy/nginx.conf.example`](deploy/nginx.conf.example)

```nginx
root /path/to/twinoid-intrusion/web;
location /api/ {
    proxy_pass http://127.0.0.1:4001/;
    proxy_set_header Host            $host;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
}
location / {
    try_files $uri $uri.html $uri/ =404;
}
```

## Credits

Original game: **[Motion Twin](https://github.com/motion-twin/WebGamesArchives/tree/main/Muxxu)**. Personal, educational port.

## License

This work is licensed under a
[Creative Commons Attribution-NonCommercial-ShareAlike 4.0 International License](http://creativecommons.org/licenses/by-nc-sa/4.0/).
