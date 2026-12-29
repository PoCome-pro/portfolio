/* ═══════════════════════════════════════════════════════════════════
   LE COFFRE
   Tout le site tient dans un seul fichier chiffré : coffre.bin.
   La clé vient du code qui se trouve à la fin du lien. Ce code reste
   dans le navigateur : il n'est ni envoyé au serveur, ni écrit ici.

   coffre.bin    version (1 octet), sel (16), vecteur (12), chiffré
   une fois clair   taille de la liste (4), liste JSON, fichiers
   chiffrement   AES-256-GCM, clé tirée du code par PBKDF2-SHA-256
   ═══════════════════════════════════════════════════════════════════ */

const Coffre = {

  /* 31 signes : sans i, l, o, 0 ni 1, trop faciles à confondre. */
  SIGNES: 'abcdefghjkmnpqrstuvwxyz23456789',

  /* 20 signes au hasard : 31 puissance 20 possibilités, soit 99 bits. */
  nouveauCode() {
    let code = '';
    while (code.length < 20) {
      const [n] = crypto.getRandomValues(new Uint8Array(1));
      if (n < 248) code += this.SIGNES[n % 31];      // 248 = 8 × 31 : chaque signe a la même chance
    }
    return code.match(/.{4}/g).join('-');
  },

  /* Retrouve le code dans un lien complet ou dans un texte collé. */
  lireCode(texte) {
    const signes = texte.split('#').pop().split('/')[0].toLowerCase().replace(/[^a-z0-9]/g, '');
    return signes.length === 20 && [...signes].every(s => this.SIGNES.includes(s)) ? signes.match(/.{4}/g).join('-') : null;
  },

  /* Ce qui suit le code dans le lien : …#code/projets -> projets */
  lireSuite(texte) {
    return texte.split('#').pop().split('/').slice(1).join('/');
  },

  async cle(code, sel, usage) {
    const depart = await crypto.subtle.importKey('raw', new TextEncoder().encode(code.replace(/-/g, '')), 'PBKDF2', false, ['deriveKey']);
    return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt: sel, iterations: 200000 },
      depart, { name: 'AES-GCM', length: 256 }, false, [usage]);
  },

  /* fichiers : Map « chemin » -> octets. Renvoie les octets de coffre.bin. */
  async fermer(code, fichiers) {
    const liste = new TextEncoder().encode(JSON.stringify([...fichiers].map(([nom, octets]) => [nom, octets.length])));
    const taille = new Uint8Array(4);
    new DataView(taille.buffer).setUint32(0, liste.length);
    const clair = await new Blob([taille, liste, ...fichiers.values()]).arrayBuffer();

    const entete = crypto.getRandomValues(new Uint8Array(29));
    entete[0] = 1;
    const cle = await this.cle(code, entete.slice(1, 17), 'encrypt');
    const chiffre = await crypto.subtle.encrypt({ name: 'AES-GCM', iv: entete.slice(17), additionalData: entete }, cle, clair);
    return new Uint8Array(await new Blob([entete, chiffre]).arrayBuffer());
  },

  /* Renvoie la Map des fichiers. Échoue si le code n'est pas le bon. */
  async ouvrir(code, octets) {
    const entete = octets.slice(0, 29);
    const cle = await this.cle(code, entete.slice(1, 17), 'decrypt');
    const clair = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: entete.slice(17), additionalData: entete }, cle, octets.subarray(29)));

    let debut = 4 + new DataView(clair.buffer).getUint32(0);
    const liste = JSON.parse(new TextDecoder().decode(clair.subarray(4, debut)));
    return new Map(liste.map(([nom, taille]) => [nom, clair.subarray(debut, debut += taille)]));
  },
};
