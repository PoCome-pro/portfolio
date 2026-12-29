/* ═══════════════════════════════════════════════════════════════════
   LE VERROU
   Sans le bon code, cette page ne montre rien du portfolio.
   Avec le code, elle ouvre le coffre et installe le site à sa place.
   ═══════════════════════════════════════════════════════════════════ */

const Verrou = {
  code: null,
  fichiers: null,          // Map « chemin » -> octets, une fois le coffre ouvert
  adresses: {},            // « img/photo.jpg » -> adresse blob: de l'image déchiffrée

  /* Le navigateur se souvient du code : le lien ne sert qu'une fois par appareil. */
  codesConnus() {
    try { return (localStorage.getItem('portfolio') || '').split(' ').filter(Boolean); } catch { return []; }
  },
  retenir(...codes) {
    try { localStorage.setItem('portfolio', codes.join(' ')); } catch { /* mémoire refusée : le lien resservira */ }
  },
  /* L'appareil qui a déjà ouvert l'atelier garde un raccourci en bas du site. */
  atelierConnu() {
    try { return !!localStorage.getItem('atelier'); } catch { return false; }
  },
  oublier() {
    try { ['portfolio', 'atelier'].forEach(cle => localStorage.removeItem(cle)); } catch { /* rien à oublier */ }
    location.replace(location.pathname);
  },
};
window.Verrou = Verrou;    // le site et l'atelier s'en servent

(() => {
  const etat = nom => { document.documentElement.dataset.etat = nom; };
  const porte = document.querySelector('.porte'), champ = porte.querySelector('input'), message = porte.querySelector('.message');
  const lumiere = document.querySelector('.lumiere');

  /* ─────────────────────────── Les cordes ───────────────────────────
     Elles partent de la lumière et reviennent se nouer au champ,
     comme l'anse d'un cadenas.                                       */

  const cordes = [196, 220, 262, 294, 330].map(note => new Corde({ note, teinte: 'lumiere', brins: 7, ecart: 4.2 }));
  const harpe = new Harpe(document.querySelector('.verrou'), cordes, (l, h, pos) => {
    const p = pos(lumiere), f = pos(champ), haut = f.b - p.y, large = l - Math.max(p.x, f.d);
    return cordes.map((_, i) => {
      const k = i / 4, x = large * (0.7 + 0.56 * k);
      return [[p.x, p.y], [p.x + x, p.y - haut * (0.05 + 0.5 * k)], [f.d + x, f.b + haut * (0.02 + 0.42 * k)], [f.d, f.b - 0.5]];
    });
  }, { entree: true });
  harpe.entree = false;    // pendant l'ouverture, les cordes suivent le téléchargement
  const tendre = part => {
    if (CALME.matches) return;
    cordes.forEach(c => { c.avance = part; });
    harpe.dessiner(performance.now());
  };
  const vibrer = force => cordes.forEach((_, i) => setTimeout(() => harpe.pincer(i, { s: 0.3 + 0.1 * i, force: i % 2 ? -force : force }), i * 45));
  if (document.fonts) document.fonts.ready.then(() => harpe.mesurer());

  /* ─────────────────────────── Le coffre ─────────────────────────── */

  let octets = null;

  async function telecharger() {
    if (octets) return octets;
    const reponse = await fetch('coffre.bin', { cache: 'no-cache' });
    if (!reponse.ok) throw new Error('coffre absent');
    const total = Number(reponse.headers.get('content-length'));
    if (!reponse.body || !total) return (octets = new Uint8Array(await reponse.arrayBuffer()));
    const lecteur = reponse.body.getReader(), morceaux = [];
    for (let lu = 0; ;) {
      const { done, value } = await lecteur.read();
      if (done) break;
      morceaux.push(value);
      lu += value.length;
      tendre(Math.min(1, lu / total));
    }
    return (octets = new Uint8Array(await new Blob(morceaux).arrayBuffer()));
  }

  /* Essaie les codes l'un après l'autre. Renvoie celui qui ouvre, ou null. */
  async function essayer(codes) {
    const coffre = await telecharger();
    for (const code of codes) {
      try { Verrou.fichiers = await Coffre.ouvrir(code, coffre); return (Verrou.code = code); } catch { /* suivant */ }
    }
    return null;
  }

  /* ─────────────────────── Installer une page du coffre ─────────────────
     Les fichiers déchiffrés n'ont pas d'adresse sur le serveur : on leur en
     donne une, locale (blob:), et on remplace la page verrouillée.          */

  const TYPES = { js: 'text/javascript', css: 'text/css', svg: 'image/svg+xml', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif', woff: 'font/woff' };
  const noms = new Map();  // adresse blob: -> nom du fichier, pour situer une erreur

  async function installer(fichiers, nomPage) {
    const texte = nom => new TextDecoder().decode(fichiers.get(nom));
    const adresse = (nom, donnees) => {
      const url = URL.createObjectURL(new Blob([donnees], { type: TYPES[nom.split('.').pop().toLowerCase()] || '' }));
      noms.set(url, nom);
      return url;
    };
    for (const [nom, donnees] of fichiers) if (/^(img|polices)\//.test(nom)) Verrou.adresses[nom] = adresse(nom, donnees);

    const page = new DOMParser().parseFromString(texte(nomPage), 'text/html');
    page.querySelectorAll('noscript').forEach(n => n.remove());
    const charger = element => new Promise(fini => { element.onload = element.onerror = fini; document.head.append(element); });

    const styles = [...page.querySelectorAll('link[rel="stylesheet"]')].map(l => l.getAttribute('href')).filter(nom => fichiers.has(nom)).map(nom => {
      const css = texte(nom).replace(/url\(\.\.\/([^)]+)\)/g, (tout, f) => (Verrou.adresses[f] ? `url(${Verrou.adresses[f]})` : tout));
      return Object.assign(document.createElement('link'), { rel: 'stylesheet', media: 'not all', href: adresse(nom, css) });
    });
    await Promise.all(styles.map(charger));

    const remplacer = async () => {
      document.querySelector('link[href="verrou.css"]').remove();
      styles.forEach(s => { s.media = 'all'; });
      document.title = page.title;
      document.body.replaceChildren(...page.body.children);
      await Promise.all([...page.querySelectorAll('script[src]')].map(s => s.getAttribute('src'))
        .filter(nom => fichiers.has(nom) && !(nom === 'js/cordes.js'))      // les cordes sont déjà là
        .map(nom => charger(Object.assign(document.createElement('script'), { async: false, src: adresse(nom, fichiers.get(nom)) }))));
      window.demarrer();
    };
    if (!document.startViewTransition || CALME.matches || document.hidden || window.parent !== window) return remplacer();
    const fondu = document.startViewTransition(remplacer);
    [fondu.ready, fondu.finished].forEach(p => p.catch(() => {}));       // page masquée entre-temps : pas de fondu, tant pis
    return fondu.updateCallbackDone;
  }

  /* ─────────────────────────── L'ouverture ─────────────────────────── */

  const nomPage = () => (location.hash === '#atelier' ? 'atelier.html' : 'index.html');
  let pageOuverte = null;

  function fermer(texte = '') {
    etat('ferme');
    message.textContent = texte;
  }

  async function entrer(codes, suite = null) {
    try {
      if (!await essayer(codes)) return false;
    } catch {
      fermer('Le portfolio n’a pas pu être téléchargé. Vérifiez la connexion, puis réessayez.');
      tendre(1);
      return null;
    }
    const connus = Verrou.codesConnus();
    Verrou.retenir(...(connus.includes(Verrou.code) ? connus : [Verrou.code]));
    if (suite !== null) history.replaceState(null, '', location.pathname + (suite ? '#' + suite : ''));   // le code quitte la barre d'adresse
    pageOuverte = nomPage();
    await installer(Verrou.fichiers, pageOuverte);
    return true;
  }

  async function commencer() {
    /* Aperçu demandé par l'atelier : il fournit lui-même les fichiers modifiés. */
    const atelier = new URLSearchParams(location.search).has('apercu') && window.parent !== window && window.parent.Atelier;
    if (atelier) {
      let erreur = null;
      window.addEventListener('error', e => { erreur = erreur || { message: e.message, ligne: e.lineno, fichier: noms.get(e.filename) || '' }; });
      try { await installer(atelier.fichiers, 'index.html'); } catch (e) { erreur = erreur || { message: e.message, ligne: 0, fichier: '' }; }
      atelier.recevoir(window, { erreur, contenu: typeof CONTENU === 'undefined' ? null : CONTENU });
      return;
    }

    const lien = Coffre.lireCode(location.hash), connus = Verrou.codesConnus();
    const codes = [...new Set([lien, ...connus].filter(Boolean))];
    if (!codes.length) {
      const abime = /^#[a-z0-9]{1,4}(-|$)/i.test(location.hash);      // un code trop court ou trop long
      fermer(abime ? 'Ce lien est incomplet ou abîmé. Copiez-le en entier.' : '');
      harpe.entree = true;
      harpe.arriver();
      harpe.reveiller();
      return;
    }
    etat('ouverture');
    if (await entrer(codes, lien ? Coffre.lireSuite(location.hash) : null) === false) {
      fermer(lien ? 'Ce lien n’ouvre pas le portfolio. Il est peut-être incomplet, ou il a été changé.' : 'Le lien a changé. Demandez le nouveau à l’auteur du portfolio.');
      vibrer(0.9);
    }
  }

  porte.addEventListener('submit', async e => {
    e.preventDefault();
    const code = Coffre.lireCode(champ.value);
    if (!code) {
      message.textContent = champ.value.trim() ? 'Le code compte 20 lettres et chiffres. Vérifiez qu’il est entier.' : 'Collez ici le lien reçu, en entier.';
      vibrer(0.6);
      champ.focus();
      return;
    }
    message.textContent = 'Ouverture…';
    const suite = Coffre.lireSuite(champ.value) || (Coffre.lireCode(location.hash) ? '' : location.hash.slice(1));
    if (await entrer([code], suite) === false) {
      message.textContent = 'Ce code n’ouvre pas le portfolio.';
      vibrer(1);
      champ.select();
    }
  });
  champ.addEventListener('input', () => harpe.pincer(Math.floor(Math.random() * 5), { s: 0.9, force: 0.45 }));

  /* Un lien collé dans un onglet déjà ouvert, ou un passage par l'atelier. */
  window.addEventListener('hashchange', () => {
    if (Coffre.lireCode(location.hash) || (pageOuverte && nomPage() !== pageOuverte)) location.reload();
  });

  commencer();
})();
