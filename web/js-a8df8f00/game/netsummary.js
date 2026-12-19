// Résumé canonique d'un réseau généré — la même fonction sert des deux côtés :
// injectée dans la page (via window.__term.net) et exécutée sur le serveur par
// netcheck.mjs. Deux réseaux identiques donnent le même JSON, au caractère près ;
// toute divergence de génération se voit donc immédiatement.
//
// Volontairement sans import : le fichier est aussi injecté tel quel dans un
// navigateur de test, où la fonction est extraite du texte du module.
export function summarizeNet(net) {
  // empreinte courte d'un contenu : suffit à comparer sans transporter le texte
  const H = (s) => {
    s = String(s);
    let h = 5381;
    for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) & 0xffffff;
    return h;
  };
  const nodes = [];
  for (const n of net.nodes) {
    const o = {
      id: n.id, ip: n.ip, x: n.x, y: n.y, type: n.type, dist: n.dist,
      users: (n.users || []).slice(), tgt: n.fl_target ? 1 : 0,
      links: n.links.map(l => l.node.id).sort((a, b) => a - b),
      sys: null,
    };
    const s = n.system;
    if (s && s.canConnect()) {
      const files = [];
      for (const f of s.rawTree) {
        const e = { key: f.key, n: f.name };
        if (f.fl_folder) e.d = 1;
        else {
          // getContent() matérialise le contenu depuis la graine du fichier :
          // déterministe, et sans effet sur la partie (lecture pure)
          const c = f.getContent();
          e.c = H(c == null ? '' : c);
          if (f.ext('pack')) e.pk = f.content == null ? null : String(f.content);
        }
        if (f.av) e.av = f.av.key;
        if (f.password != null) e.pw = f.password;
        if (f.effects && f.effects.length) e.fx = f.effects.map(x => x.type + ':' + x.cpt);
        if (f.fl_target) e.t = 1;
        files.push(e);
      }
      o.sys = { name: s.name, owner: s.owner, mpass: s.mpass, pat: s.patternName, files };
    }
    nodes.push(o);
  }
  return { baseIp: net.baseIp, seed: net.seed, n: nodes.length, nodes };
}
