// Limiteur de débit en mémoire (aucune dépendance), par clé (IP du client par défaut)
// et par route. Derrière Apache + Cloudflare, l'IP réelle est dans CF-Connecting-IP
// (sinon le premier élément de X-Forwarded-For) : req.ip ne verrait que le relais.
// Réponse 429 {error:'rate_limited'} avec Retry-After. Même fichier sur les trois serveurs.
const buckets = new Map();

function clientIp(req) {
  const cf = req.get('cf-connecting-ip');
  if (cf) return cf.trim();
  const xff = (req.get('x-forwarded-for') || '').split(',')[0].trim();
  return xff || req.ip || req.socket.remoteAddress || '?';
}

// opts : windowMs (fenêtre), max (requêtes par fenêtre), key (fonction optionnelle → chaîne)
function rateLimit({ windowMs, max, key, name }) {
  const tag = name || String(Math.random());
  return (req, res, next) => {
    const now = Date.now();
    const k = tag + '|' + (key ? key(req) : clientIp(req));
    let b = buckets.get(k);
    if (!b || now - b.start > windowMs) { b = { start: now, n: 0 }; buckets.set(k, b); }
    if (++b.n > max) {
      res.set('Retry-After', String(Math.ceil((b.start + windowMs - now) / 1000)));
      return res.status(429).json({ error: 'rate_limited' });
    }
    next();
  };
}

// purge des compteurs inactifs
setInterval(() => {
  const now = Date.now();
  for (const [k, b] of buckets) if (now - b.start > 3600000) buckets.delete(k);
}, 600000).unref();

export { rateLimit, clientIp };
