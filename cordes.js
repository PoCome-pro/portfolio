/* ═══════════════════════════════════════════════════════════════════
   LES CORDES
   Corde : une courbe faite de plusieurs brins, qui vibre quand on la pince.
   Harpe : un groupe de cordes dessiné sur une toile (canvas).
   Rien ne tourne quand rien ne bouge.
   ═══════════════════════════════════════════════════════════════════ */

const CALME = window.matchMedia('(prefers-reduced-motion: reduce)');

const POINTS = 60;       // points par brin
const MODES = 5;         // harmoniques affichées
const SINUS = Array.from({ length: MODES }, (_, m) =>
  Float32Array.from({ length: POINTS + 1 }, (_, i) => Math.sin((m + 1) * Math.PI * i / POINTS)));

class Corde {
  constructor({ note = 196, brins = 5, ecart = 5, ampleur = 1, teinte = 'or' } = {}) {
    Object.assign(this, { note, brins, ecart, ampleur, teinte });
    this.pincements = [];
    this.avance = 1;     // part de la corde déjà dessinée, de 0 à 1
    this.courbes = [];
  }

  /* Quatre points [x, y] : départ, deux points d'appui, arrivée. */
  placer([p0, a, b, p1], contexte) {
    const dx = p1[0] - p0[0], dy = p1[1] - p0[1], d = Math.hypot(dx, dy) || 1;
    const nx = -dy / d, ny = dx / d, milieu = (this.brins - 1) / 2;
    this.longueur = d;
    this.courbes = Array.from({ length: this.brins }, (_, n) => {
      const k = (n - milieu) * this.ecart;
      const u = [a[0] + nx * k * 2.2, a[1] + ny * k * 2.2], v = [b[0] + nx * k, b[1] + ny * k];
      const pts = new Float32Array((POINTS + 1) * 4);
      for (let i = 0; i <= POINTS; i++) {
        const t = i / POINTS, r = 1 - t;
        const f0 = r * r * r, f1 = 3 * r * r * t, f2 = 3 * r * t * t, f3 = t * t * t;
        const g0 = -r * r, g1 = r * r - 2 * r * t, g2 = 2 * r * t - t * t, g3 = t * t;
        const tx = g0 * p0[0] + g1 * u[0] + g2 * v[0] + g3 * p1[0];
        const ty = g0 * p0[1] + g1 * u[1] + g2 * v[1] + g3 * p1[1];
        const q = Math.hypot(tx, ty) || 1;
        pts.set([f0 * p0[0] + f1 * u[0] + f2 * v[0] + f3 * p1[0],
                 f0 * p0[1] + f1 * u[1] + f2 * v[1] + f3 * p1[1], -ty / q, tx / q], i * 4);
      }
      return pts;
    });
    const couleurs = Corde.teintes[this.teinte];
    this.trait = contexte.createLinearGradient(p0[0], p0[1], p1[0], p1[1]);
    couleurs.forEach((c, i) => this.trait.addColorStop(i / (couleurs.length - 1), c));
  }

  /* s : endroit du pincement (0 à 1), force : 0 à 1, signée. */
  pincer(s, force, quand) {
    s = Math.max(0.08, Math.min(0.92, s));
    const h = force * this.ampleur * Math.min(30, 8 + this.longueur * 0.045);
    const modes = Array.from({ length: MODES }, (_, m) =>
      2 * h * Math.sin((m + 1) * Math.PI * s) / ((m + 1) ** 2 * Math.PI ** 2 * s * (1 - s)));
    this.pincements.push({ quand, modes, force: Math.abs(force) });
    if (this.pincements.length > 3) this.pincements.shift();
  }

  energie(t) {
    this.pincements = this.pincements.filter(p => (t - p.quand) < 4200);
    return this.pincements.reduce((e, p) => e + p.force * Math.exp(-(t - p.quand) / 1000), 0);
  }

  dessiner(c, t) {
    const energie = this.energie(t);
    const vitesse = 2 * Math.PI * (4.6 + this.note / 60);
    const fin = this.avance * POINTS, milieu = (this.brins - 1) / 2;
    c.strokeStyle = this.trait;

    this.courbes.forEach((pts, n) => {
      const facteurs = new Array(MODES).fill(0);
      for (const p of this.pincements) {
        const age = Math.max(0, (t - p.quand) / 1000);
        for (let m = 0; m < MODES; m++) {
          facteurs[m] += p.modes[m] * Math.cos(vitesse * (m + 1) * age - n * 0.32) * Math.exp(-(1 + 0.35 * (m + 1) ** 2) * age);
        }
      }
      const recul = milieu ? Math.abs(n - milieu) / milieu : 0;
      c.globalAlpha = Math.min(1, 0.92 - 0.42 * recul + 0.35 * Math.min(1, energie));
      c.lineWidth = 1.5 - 0.6 * recul;
      c.beginPath();
      for (let i = 0; i <= POINTS && i <= fin; i++) {
        const o = i * 4;
        let z = 0;
        if (energie > 0.004) for (let m = 0; m < MODES; m++) z += facteurs[m] * SINUS[m][i];
        const x = pts[o] + pts[o + 2] * z, y = pts[o + 1] + pts[o + 3] * z;
        if (i) c.lineTo(x, y); else c.moveTo(x, y);
      }
      c.stroke();
    });
    c.globalAlpha = 1;
    return energie;
  }

  /* Où le trajet a -> b coupe-t-il la corde ? Renvoie s, ou null. */
  croisement(a, b) {
    const pts = this.courbes[this.brins >> 1];
    if (!pts) return null;
    for (let i = 0; i < POINTS; i++) {
      const o = i * 4, x = pts[o], y = pts[o + 1];
      const rx = pts[o + 4] - x, ry = pts[o + 5] - y, sx = b[0] - a[0], sy = b[1] - a[1];
      const det = rx * sy - ry * sx;
      if (!det) continue;
      const u = ((a[0] - x) * sy - (a[1] - y) * sx) / det;
      const v = ((a[0] - x) * ry - (a[1] - y) * rx) / det;
      if (u >= 0 && u <= 1 && v >= 0 && v <= 1) return { s: (i + u) / POINTS, sens: Math.sign(det) || 1 };
    }
    return null;
  }
}

Corde.teintes = {
  or: ['#D0A856', '#D0A856'],
  lumiere: ['#FFF3D6', '#E3BF72', '#C79D4A'],
  retour: ['#8C713B', '#D0A856', '#FFF3D6'],
  encre: ['#6E5016', '#6E5016'],
};

class Harpe {
  /* zone : l'élément qui contient la toile et reçoit la souris.
     geometrie(l, h, position) : renvoie, pour chaque corde, ses quatre points. */
  constructor(zone, cordes, geometrie, { entree = false, doux = false } = {}) {
    Object.assign(this, { zone, cordes, geometrie, entree, doux });
    this.toile = document.createElement('canvas');
    this.toile.className = 'cordes';
    this.toile.setAttribute('aria-hidden', 'true');
    zone.prepend(this.toile);
    this.c = this.toile.getContext('2d');
    this.image = 0;
    this.visible = false;
    this.dernier = new Map();

    if (entree && !CALME.matches) cordes.forEach(k => { k.avance = 0; });
    new ResizeObserver(() => this.mesurer()).observe(zone);
    new IntersectionObserver(([e]) => {
      this.visible = e.isIntersecting;
      if (this.visible) { this.arriver(); this.reveiller(); }
    }, { threshold: 0.05 }).observe(zone);

    zone.addEventListener('pointermove', e => this.passer(e));
    zone.addEventListener('pointerleave', () => { this.avant = null; });
    zone.addEventListener('pointerdown', e => { this.avant = null; if (e.pointerType !== 'mouse') this.toucher(e); });
  }

  /* Position d'un élément de la page dans la toile. */
  position(element) {
    const z = this.zone.getBoundingClientRect(), r = element.getBoundingClientRect();
    return { g: r.left - z.left, d: r.right - z.left, h: r.top - z.top, b: r.bottom - z.top,
             x: (r.left + r.right) / 2 - z.left, y: (r.top + r.bottom) / 2 - z.top };
  }

  mesurer() {
    const l = this.zone.clientWidth, h = this.zone.clientHeight;
    if (!l || !h) return;
    const p = Math.min(2, window.devicePixelRatio || 1);
    if (this.l !== l || this.h !== h || this.p !== p) {
      this.toile.width = Math.round(l * p);
      this.toile.height = Math.round(h * p);
      Object.assign(this, { l, h, p });
    }
    const traces = this.geometrie(l, h, e => this.position(e));
    this.cordes.forEach((k, i) => { if (traces[i]) k.placer(traces[i], this.c); });
    this.dessiner(performance.now());
  }

  /* Première apparition : les cordes se tendent l'une après l'autre. */
  arriver() {
    if (this.debut || !this.entree || CALME.matches) return;
    this.debut = performance.now() + 250;
  }

  reveiller() {
    if (!this.image && this.visible) this.image = requestAnimationFrame(t => this.boucle(t));
  }

  boucle(t) {
    this.image = 0;
    let actif = false;
    if (this.debut) {
      this.cordes.forEach((k, i) => {
        if (k.avance >= 1) return;
        const u = Math.max(0, Math.min(1, (t - this.debut - i * 110) / 1300));
        k.avance = 1 - (1 - u) ** 3;
        if (u >= 1) k.pincer(0.8, 0.35, t);
        actif = true;
      });
    }
    if (this.dessiner(t) > 0.004) actif = true;
    if (actif) this.reveiller();
  }

  dessiner(t) {
    const { c, p } = this;
    c.setTransform(p, 0, 0, p, 0, 0);
    c.clearRect(0, 0, this.l, this.h);
    c.lineCap = c.lineJoin = 'round';
    let energie = 0;
    for (const k of this.cordes) if (k.courbes.length) energie += k.dessiner(c, t);
    if (this.apres) this.apres(c, energie);
    return energie;
  }

  pincer(i, { s = 0.7, force = 0.6, muet = false } = {}) {
    const t = performance.now(), k = this.cordes[i];
    if (!k || t - (this.dernier.get(i) || 0) < 70) return;
    this.dernier.set(i, t);
    if (!CALME.matches) { k.pincer(s, force, t); this.reveiller(); }
    if (!muet && typeof Son === 'object' && Son.actif) Son.jouer(k.note, { force: 0.25 + Math.abs(force) * 0.6 });
  }

  passer(e) {
    const z = this.zone.getBoundingClientRect(), ici = [e.clientX - z.left, e.clientY - z.top], avant = this.avant;
    this.avant = ici;
    if (!avant) return;
    const elan = Math.min(1, 0.3 + Math.hypot(ici[0] - avant[0], ici[1] - avant[1]) / 90);
    this.cordes.forEach((k, i) => {
      const x = k.croisement(avant, ici);
      if (x) this.pincer(i, { s: x.s, force: elan * x.sens * (this.doux ? 0.7 : 1) });
    });
  }

  /* Au doigt : on pince la corde la plus proche. */
  toucher(e) {
    if (e.target.closest('a, button, input')) return;
    const z = this.zone.getBoundingClientRect(), x = e.clientX - z.left, y = e.clientY - z.top;
    let mieux = null;
    this.cordes.forEach((k, i) => {
      const pts = k.courbes[k.brins >> 1];
      for (let n = 0; pts && n <= POINTS; n++) {
        const d = Math.hypot(pts[n * 4] - x, pts[n * 4 + 1] - y);
        if (d < 34 && (!mieux || d < mieux.d)) mieux = { d, i, s: n / POINTS };
      }
    });
    if (mieux) this.pincer(mieux.i, { s: mieux.s, force: 0.8 });
  }
}
