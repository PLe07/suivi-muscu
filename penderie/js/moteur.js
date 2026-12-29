/* Découpe des essayages, entièrement dans le téléphone.
   Le moteur en ligne rend une pièce portée sur la photo ; ici on en tire des calques que l'appli empile sans attendre :
   la pièce seule, ce qui apparaît là où l'ancien habit a disparu, et la zone où rien ne doit dépasser.
   Script classique : chargé par essai-worker.js, et par les tests. */
(function (monde) {
"use strict";
const L = 1080, H = 1620, l = 576, h = 864, N = L * H, n = l * h;
const FOND = [232, 233, 236];
const HAUT = 3, ROBE = 4, JUPE = 5, PANT = 6, CEINT = 7, SAC = 8, CHAPEAU = 9, ECHARPE = 10, LUNETTES = 11, BRAS = 12, MAINS = 13, PIEDS = 15, TORSE = 16;
const HABITS = [HAUT, ROBE, JUPE, PANT, CEINT, ECHARPE];
const CIBLES = { haut: [HAUT, ROBE, ECHARPE], manteau: [HAUT, ROBE, ECHARPE, CEINT], bas: [JUPE, PANT, CEINT], jupe: [JUPE, PANT, CEINT, ROBE], robe: [HAUT, ROBE, JUPE, PANT, CEINT],
  chaussures: [PIEDS], sac: [SAC], echarpe: [ECHARPE], bonnet: [CHAPEAU], lunettes: [LUNETTES] };
const VETEMENTS = ["haut", "manteau", "bas", "jupe", "robe"];
class Refus extends Error { constructor(m) { super(m); this.refus = true; } }

/* ---------- Outils d'image ---------- */
const borne = (v, a, b) => v < a ? a : v > b ? b : v;
const parmi = (p, codes) => { const t = new Uint8Array(32); for (const c of codes) t[c] = 1; const o = new Uint8Array(p.length); for (let i = 0; i < p.length; i++) o[i] = t[p[i]]; return o; };
const flottant = m => Float32Array.from(m);
const somme = m => { let s = 0; for (let i = 0; i < m.length; i++) s += m[i]; return s; };
const douce = (x, a, b) => { const t = borne((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

function lineaire(a, w, h, W, H) {
  const o = new Float32Array(W * H), X0 = new Int32Array(W), X1 = new Int32Array(W), FX = new Float32Array(W);
  const place = (x, k, w) => { let f = (x + .5) * k - .5, i = Math.floor(f), d = f - i; if (i < 0) { i = 0; d = 0; } if (i >= w - 1) { i = w - 1; d = 0; } return [i, d]; };
  for (let x = 0; x < W; x++) { const [i, d] = place(x, w / W, w); X0[x] = i; X1[x] = Math.min(i + 1, w - 1); FX[x] = d; }
  for (let y = 0; y < H; y++) {
    const [j, e] = place(y, h / H, h), a0 = j * w, a1 = Math.min(j + 1, h - 1) * w, s = y * W;
    for (let x = 0; x < W; x++) { const p = X0[x], q = X1[x], d = FX[x]; o[s + x] = (a[a0 + p] * (1 - d) + a[a0 + q] * d) * (1 - e) + (a[a1 + p] * (1 - d) + a[a1 + q] * d) * e; }
  }
  return o;
}
function plusProche(a, w, h, W, H) {
  const o = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) { const j = Math.min(h - 1, Math.floor(y * h / H)) * w; for (let x = 0; x < W; x++) o[y * W + x] = a[j + Math.min(w - 1, Math.floor(x * w / W))]; }
  return o;
}
function poids(w, W, sorte) {
  const k = w / W, r = [];
  for (let x = 0; x < W; x++) {
    if (sorte === "aire") {
      const a = x * k, b = Math.min(w, a + k), i0 = Math.floor(a), i1 = Math.min(w, Math.ceil(b)), p = [];
      for (let i = i0; i < i1; i++) p.push((Math.min(b, i + 1) - Math.max(a, i)) / (b - a));
      r.push([i0, p]);
    } else {
      const e = Math.max(1, k), s = 3 * e, c = (x + .5) * k, i0 = Math.max(0, Math.floor(c - s + .5)), i1 = Math.min(w, Math.floor(c + s + .5)), p = []; let t = 0;
      const sinc = v => v ? Math.sin(v * Math.PI) / (v * Math.PI) : 1;
      for (let i = i0; i < i1; i++) { const v = (i + .5 - c) / e, q = Math.abs(v) < 3 ? sinc(v) * sinc(v / 3) : 0; p.push(q); t += q; }
      r.push([i0, p.map(q => q / t)]);
    }
  }
  return r;
}
/* Redimensionne une image à c canaux entrelacés ; « lanczos » pour la netteté, « aire » pour réduire fidèlement. */
function redim(a, c, w, h, W, H, sorte = "lanczos") {
  if (w === W && h === H) return Float32Array.from(a);
  const px = poids(w, W, sorte), py = poids(h, H, sorte), t = new Float32Array(W * h * c), o = new Float32Array(W * H * c);
  for (let x = 0; x < W; x++) {
    const [i0, p] = px[x], m = p.length;
    for (let y = 0; y < h; y++) for (let k = 0; k < c; k++) { let s = 0, q = (y * w + i0) * c + k; for (let i = 0; i < m; i++, q += c) s += a[q] * p[i]; t[(y * W + x) * c + k] = s; }
  }
  const R = W * c;
  for (let y = 0; y < H; y++) {
    const [i0, p] = py[y], d = y * R;
    for (let i = 0; i < p.length; i++) { const v = p[i], q = (i0 + i) * R; for (let x = 0; x < R; x++) o[d + x] += t[q + x] * v; }
  }
  if (sorte !== "aire") for (let i = 0; i < o.length; i++) o[i] = borne(o[i], 0, 255);
  return o;
}
const miroir = (i, n) => { while (i < 0 || i >= n) i = i < 0 ? -i : 2 * n - 2 - i; return i; };
function flou(a, w, h, s) {
  const k = Math.round(s * 8 + 1) | 1, r = k >> 1, g = new Float32Array(k); let t = 0;
  for (let i = 0; i < k; i++) t += g[i] = Math.exp(-((i - r) ** 2) / (2 * s * s));
  for (let i = 0; i < k; i++) g[i] /= t;
  const m = new Float32Array(a.length), o = new Float32Array(a.length), b = new Float32Array(w + 2 * r);
  for (let y = 0; y < h; y++) {
    const d = y * w; for (let x = 0; x < b.length; x++) b[x] = a[d + miroir(x - r, w)];
    for (let x = 0; x < w; x++) { let s = b[x + r] * g[r]; for (let i = 1; i <= r; i++) s += (b[x + r - i] + b[x + r + i]) * g[r + i]; m[d + x] = s; }
  }
  for (let y = 0; y < h; y++) {
    const d = y * w;
    for (let i = -r; i <= r; i++) { const q = miroir(y + i, h) * w, v = g[i + r]; for (let x = 0; x < w; x++) o[d + x] += m[q + x] * v; }
  }
  return o;
}
function boite(a, w, h, k) {
  const r = k >> 1, m = new Float32Array(a.length), o = new Float32Array(a.length), c = new Float64Array(w);
  for (let y = 0; y < h; y++) {
    const d = y * w; let s = 0; for (let i = -r; i <= r; i++) s += a[d + miroir(i, w)];
    for (let x = 0; x < w; x++) { m[d + x] = s / k; s += a[d + (x + r + 1 < w ? x + r + 1 : miroir(x + r + 1, w))] - a[d + (x - r >= 0 ? x - r : miroir(x - r, w))]; }
  }
  for (let i = -r; i <= r; i++) { const q = miroir(i, h) * w; for (let x = 0; x < w; x++) c[x] += m[q + x]; }
  for (let y = 0; y < h; y++) {
    const d = y * w, p = miroir(y + r + 1, h) * w, q = miroir(y - r, h) * w;
    for (let x = 0; x < w; x++) { o[d + x] = c[x] / k; c[x] += m[p + x] - m[q + x]; }
  }
  return o;
}
/* Filtre guidé : le masque épouse les vrais bords de l'image. */
function guide(I, p, w, h, k, eps) {
  const t = new Float32Array(I.length), mI = boite(I, w, h, k), mp = boite(p, w, h, k);
  for (let i = 0; i < t.length; i++) t[i] = I[i] * p[i]; const cp = boite(t, w, h, k);
  for (let i = 0; i < t.length; i++) t[i] = I[i] * I[i]; const cI = boite(t, w, h, k);
  for (let i = 0; i < t.length; i++) { const a = (cp[i] - mI[i] * mp[i]) / (cI[i] - mI[i] * mI[i] + eps); cp[i] = a; cI[i] = mp[i] - a * mI[i]; }
  const a = boite(cp, w, h, k), b = boite(cI, w, h, k);
  for (let i = 0; i < t.length; i++) t[i] = borne(a[i] * I[i] + b[i], 0, 1);
  return t;
}
const rect = (kw, kh = kw) => Array.from({ length: kh }, (_, i) => [i - (kh >> 1), kw >> 1]);
const pair = v => { const e = Math.floor(v), d = v - e; return d > .5 || (d === .5 && e % 2) ? e + 1 : e; };
const ellipse = k => { const r = k >> 1; return Array.from({ length: k }, (_, i) => [i - r, pair(r * Math.sqrt((r * r - (i - r) ** 2) / (r * r)))]); };
function dilater(m, w, h, noyau) {
  const o = new Uint8Array(m.length), c = new Int32Array(w + 1);
  for (let y = 0; y < h; y++) {
    const d = y * w; let plein = 0; for (let x = 0; x < w; x++) { plein += m[d + x] ? 1 : 0; c[x + 1] = plein; }
    if (!plein) continue;
    for (const [dy, dx] of noyau) { const q = y + dy; if (q < 0 || q >= h) continue; const e = q * w; for (let x = 0; x < w; x++) if (c[x + dx + 1 > w ? w : x + dx + 1] > c[x < dx ? 0 : x - dx]) o[e + x] = 1; }
  }
  return o;
}
const inverse = m => { const o = new Uint8Array(m.length); for (let i = 0; i < m.length; i++) o[i] = m[i] ? 0 : 1; return o; };
const eroder = (m, w, h, noyau) => inverse(dilater(inverse(m), w, h, noyau));
function composantes(m, w, h) {
  const e = new Int32Array(m.length), aires = [0], pile = new Int32Array(m.length); let id = 0;
  for (let i = 0; i < m.length; i++) {
    if (!m[i] || e[i]) continue; let k = 0, t = 0; pile[k++] = i; e[i] = ++id;
    while (k) { const j = pile[--k], x = j % w, y = (j - x) / w; t++;
      for (let b = y ? -1 : 0; b <= (y < h - 1 ? 1 : 0); b++) for (let a = x ? -1 : 0; a <= (x < w - 1 ? 1 : 0); a++) { const v = j + b * w + a; if (m[v] && !e[v]) { e[v] = id; pile[k++] = v; } } }
    aires.push(t);
  }
  return { e, aires };
}
function sansMiettes(m, mini = 60) { const { e, aires } = composantes(m, l, h), o = new Uint8Array(m.length); for (let i = 0; i < m.length; i++) o[i] = m[i] && aires[e[i]] >= mini ? 1 : 0; return o; }
/* Distance au pixel plein le plus proche (exacte, en deux passes). */
function loin(m, w, h) {
  const inf = 1e7, g = new Float32Array(m.length), o = new Float32Array(m.length);
  for (let x = 0; x < w; x++) { let d = inf; for (let y = 0; y < h; y++) { d = m[y * w + x] ? 0 : d + 1; g[y * w + x] = d; } d = inf; for (let y = h - 1; y >= 0; y--) { d = m[y * w + x] ? 0 : d + 1; if (d < g[y * w + x]) g[y * w + x] = d; } }
  const v = new Int32Array(w), z = new Float64Array(w + 1);
  for (let y = 0; y < h; y++) {
    const f = x => Math.min(1e12, g[y * w + x] ** 2); let k = 0; v[0] = 0; z[0] = -Infinity; z[1] = Infinity;
    for (let q = 1; q < w; q++) { let s; do { const r = v[k]; s = (f(q) + q * q - f(r) - r * r) / (2 * q - 2 * r); } while (s <= z[k] && --k > -1); k++; v[k] = q; z[k] = s; z[k + 1] = Infinity; }
    k = 0; for (let q = 0; q < w; q++) { while (z[k + 1] < q) k++; o[y * w + q] = Math.sqrt((q - v[k]) ** 2 + f(v[k])); }
  }
  return o;
}
function enveloppe(m, w, h) {
  const p = []; for (let y = 0; y < h; y++) { let a = -1, b = -1; for (let x = 0; x < w; x++) if (m[y * w + x]) { if (a < 0) a = x; b = x; } if (a >= 0) { p.push([a, y]); if (b > a) p.push([b, y]); } }
  p.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const demi = q => { const r = []; for (const c of q) { while (r.length > 1) { const [a, b] = r.slice(-2); if ((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]) <= 0) r.pop(); else break; } r.push(c); } r.pop(); return r; };
  const c = [...demi(p), ...demi([...p].reverse())], o = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    let a = Infinity, b = -Infinity;
    for (let i = 0; i < c.length; i++) { const [x0, y0] = c[i], [x1, y1] = c[(i + 1) % c.length]; if (y < Math.min(y0, y1) || y > Math.max(y0, y1)) continue; if (y0 === y1) { a = Math.min(a, x0, x1); b = Math.max(b, x0, x1); } else { const x = x0 + (x1 - x0) * (y - y0) / (y1 - y0); a = Math.min(a, x); b = Math.max(b, x); } }
    for (let x = Math.round(a); x <= Math.round(b); x++) o[y * w + x] = 1;
  }
  return o;
}
const GAMMA = new Float32Array(4081); for (let i = 0; i < 4081; i++) { const v = i / 4080; GAMMA[i] = v > .04045 ? ((v + .055) / 1.055) ** 2.4 : v / 12.92; }
const fLab = t => t > .008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116;
/* Couleurs perçues (CIELAB), pour comparer deux teintes comme le fait l'œil. */
function lab(c) {
  const o = new Float32Array(c.length);
  for (let i = 0; i < c.length; i += 3) {
    const r = GAMMA[borne(c[i], 0, 255) * 16 | 0], g = GAMMA[borne(c[i + 1], 0, 255) * 16 | 0], b = GAMMA[borne(c[i + 2], 0, 255) * 16 | 0];
    const X = fLab((.412453 * r + .35758 * g + .180423 * b) / .950456), y = .212671 * r + .71516 * g + .072169 * b, Y = fLab(y), Z = fLab((.019334 * r + .119193 * g + .950227 * b) / 1.088754);
    o[i] = y > .008856 ? 116 * Y - 16 : 903.3 * y; o[i + 1] = 500 * (X - Y); o[i + 2] = 200 * (Y - Z);
  }
  return o;
}
function versRvb(L0, a, b) {
  const fy = (L0 + 16) / 116, inv = f => f > .206893 ? f * f * f : (f - 16 / 116) / 7.787, y = L0 > 7.9996 ? fy ** 3 : L0 / 903.3, x = inv(fy + a / 500) * .950456, z = inv(fy - b / 200) * 1.088754;
  const s = v => { v = borne(v, 0, 1); return 255 * (v > .0031308 ? 1.055 * v ** (1 / 2.4) - .055 : v * 12.92); };
  return [s(3.240479 * x - 1.53715 * y - .498535 * z), s(-.969256 * x + 1.875991 * y + .041556 * z), s(.055648 * x - .204043 * y + 1.057311 * z)];
}
/* Médiane de chaque canal, sur les pixels retenus. */
function medianes(x, garder) {
  const B = 6000, r = [];
  for (let c = 0; c < 3; c++) {
    const t = new Uint32Array(B); let k = 0; for (let i = 0, j = c; j < x.length; i++, j += 3) if (garder(i)) { t[borne((x[j] + 150) * 20 | 0, 0, B - 1)]++; k++; }
    if (!k) return null; let s = 0, i = 0; while ((s += t[i]) < k / 2) i++; r.push((i + .5) / 20 - 150);
  }
  return r;
}
const ecart = (x, j, m) => Math.sqrt((x[j] - m[0]) ** 2 + (x[j + 1] - m[1]) ** 2 + (x[j + 2] - m[2]) ** 2);
const gris = c => { const o = new Float32Array(c.length / 3); for (let i = 0, j = 0; i < o.length; i++, j += 3) o[i] = (.299 * c[j] + .587 * c[j + 1] + .114 * c[j + 2]) / 255; return o; };
const sansAlpha = d => { const o = new Float32Array(d.length / 4 * 3); for (let i = 0, j = 0; i < d.length; i += 4, j += 3) { o[j] = d[i]; o[j + 1] = d[i + 1]; o[j + 2] = d[i + 2]; } return o; };

/* Transparence du sujet, à la taille de l'image, depuis un masque grossier (0 à 1). */
function contour(c, masque, mw, mh, w, h) {
  const m = lineaire(masque, mw, mh, w, h), g = Math.max(w, h), a = guide(gris(c), m, w, h, Math.max(3, Math.floor(g / 200) | 1), 1e-4);
  const plein = new Uint8Array(m.length); for (let i = 0; i < m.length; i++) { a[i] = douce(a[i], .12, .88); plein[i] = m[i] > .5 ? 1 : 0; }
  /* Au cœur du sujet, tout est plein : les motifs (rayures, carreaux) ne doivent pas marquer le contour. */
  const r = Math.floor(g / 130) | 1, e = eroder(plein, w, h, ellipse(r)), b = r >> 1;
  for (let y = b; y < h - b; y++) for (let x = b; x < w - b; x++) if (e[y * w + x]) a[y * w + x] = 1;
  return a;
}
/* Les bords gardent la couleur du sujet, pas celle du fond. */
function degrisser(c, a, w, h) {
  const s = new Float32Array(a.length), o = Float32Array.from(c); let t = false;
  for (let i = 0; i < a.length; i++) s[i] = a[i] > .96 ? 1 : 0;
  const q = flou(s, w, h, 3), p = new Float32Array(a.length);
  for (let k = 0; k < 3; k++) {
    for (let i = 0; i < a.length; i++) p[i] = c[i * 3 + k] * s[i];
    const m = flou(p, w, h, 3);
    for (let i = 0; i < a.length; i++) if (q[i] > .02 && a[i] < .96) o[i * 3 + k] = borne(m[i] / q[i], 0, 255);
  }
  return o;
}

/* ---------- Photo de base ---------- */
/* La photo détourée suffit : fond uni, transparence et parties du corps s'en déduisent. */
function base(rgba) {
  const net = new Float32Array(N * 3), alpha = new Float32Array(N);
  for (let i = 0, j = 0, k = 0; i < N; i++, j += 4, k += 3) { const a = alpha[i] = rgba[j + 3] / 255; for (let c = 0; c < 3; c++) net[k + c] = Math.round(rgba[j + c] * a + FOND[c] * (1 - a)); }
  return { net, alpha, parties: null };
}
function verifierPersonne(p) {
  let t = 0; const c = new Uint32Array(18); for (let i = 0; i < p.length; i++) { c[p[i]]++; if (p[i]) t++; }
  if (t < p.length * .05) throw new Refus("personne introuvable");
  if ((c[HAUT] + c[ROBE]) / t < .08 || c[TORSE] / t > .07 || (c[JUPE] + c[PANT] + c[ROBE]) / t < .05) throw new Refus("photo non habillée");
}
const lignes = p => { let a = -1, b = -1; for (let y = 0; y < h; y++) for (let x = 0; x < l; x++) if (p[y * l + x]) { if (a < 0) a = y; b = y; break; } return a < 0 ? null : [a, b]; };

/* La zone à retoucher, en pixels de la photo. */
function cadre(p, sorte) {
  if (VETEMENTS.includes(sorte) || sorte === "sac") return { x: 0, y: 0, w: L, h: H };
  const m = parmi(p, sorte === "chaussures" ? [PIEDS] : [1, 2]); let x0 = l, x1 = -1, y0 = h, y1 = -1, t = 0;
  for (let i = 0; i < n; i++) if (m[i]) { const x = i % l, y = (i - x) / l; t++; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  if (t < 200) throw new Refus("zone introuvable");
  const k = L / l; x0 *= k; x1 = (x1 + 1) * k; y0 *= k; y1 = (y1 + 1) * k;
  let c = sorte === "chaussures" ? Math.max((x1 - x0) * 1.9, .38 * H) : sorte === "echarpe" ? .43 * H : .35 * H; c = Math.floor(Math.min(c, L));
  const y = sorte === "chaussures" ? y1 + .03 * H - c : sorte === "echarpe" ? y0 - .02 * H : y0 - .1 * H;
  return { x: Math.floor(borne((x0 + x1 - c) / 2, 0, L - c)), y: Math.floor(borne(y, 0, H - c)), w: c, h: c };
}
/* Pour un bas, on masque les jambes : sinon le rendu épouse l'ancien pantalon au lieu de suivre la vraie coupe. */
function cacher(b, sorte) {
  const p = b.parties; if (sorte !== "bas" && sorte !== "jupe") return b.net;
  const z = parmi(p, CIBLES.bas), corps = lignes(p); let taille = 0;
  if (corps) { taille = corps[0] + Math.floor(.415 * (corps[1] - corps[0])); for (let i = taille * l; i < n; i++) if (p[i] === HAUT || p[i] === ROBE) z[i] = 1; }
  if (somme(z) < 500) return b.net;
  const e = dilater(enveloppe(z, l, h), l, h, rect(31, 3));
  for (let i = 0; i < n; i++) if (p[i] === BRAS || p[i] === MAINS || p[i] === PIEDS || i < taille * l) e[i] = 0;
  const g = flou(lineaire(e, l, h, L, H), L, H, 2), o = new Float32Array(b.net.length);
  for (let i = 0, j = 0; i < N; i++) for (let k = 0; k < 3; k++, j++) o[j] = Math.round(b.net[j] * (1 - g[i]) + 150 * g[i]);
  return o;
}
const extraire = (c, w, z) => { const o = new Float32Array(z.w * z.h * 3); for (let y = 0; y < z.h; y++) o.set(c.subarray(((z.y + y) * w + z.x) * 3, ((z.y + y) * w + z.x + z.w) * 3), y * z.w * 3); return o; };
/* Taille envoyée au moteur (moins de 512 px de côté, sa limite) et taille demandée en retour. */
const formats = z => z.w === L && z.h === H ? { entree: [320, 480], sortie: [1024, 1536] } : { entree: [496, 496], sortie: [1024, 1024] };
function preparer(b, sorte) { const z = cadre(b.parties, sorte), f = formats(z); return { cadre: z, ...f, image: redim(extraire(cacher(b, sorte), L, z), 3, z.w, z.h, f.entree[0], f.entree[1]) }; }
/* Le rendu remis à sa place, à la taille de la photo. */
function replacer(b, z, r, w, h) {
  const m = redim(r, 3, w, h, z.w, z.h); if (z.w === L && z.h === H) return m;
  const o = Float32Array.from(b.net); for (let y = 0; y < z.h; y++) o.set(m.subarray(y * z.w * 3, (y + 1) * z.w * 3), ((z.y + y) * L + z.x) * 3); return o;
}

/* ---------- Le calque ---------- */
/* Haut à manches longues : sous la taille, sépare le bas du vêtement de ses manches. Rentré, ce pan-là disparaît, les manches restent.
   Le bord intérieur de la manche se lit là où un jour la sépare du corps, puis se prolonge vers le haut en suivant le bras. */
function pan(p, r, habit) {
  const corps = lignes(r); if (!corps) return null;
  const haut = corps[0] + Math.floor(.36 * (corps[1] - corps[0])), jambes = parmi(p, [JUPE, PANT, CEINT, HAUT, ROBE]), o = new Uint8Array(n); let total = 0;
  const milieu = y => { let a = -1, b = -1; for (let x = 0; x < l; x++) if (jambes[y * l + x]) { if (a < 0) a = x; b = x; } return a < 0 ? l / 2 : (a + b) / 2; };
  const bras = (y, m, s) => { let q = -1; for (let x = Math.round(m); x >= 0 && x < l; x += s) { const v = p[y * l + x]; if (v === BRAS || v === MAINS) { q = x; break; } } return q; };
  const mesures = { "-1": [], 1: [] }, rangs = [];
  for (let y = haut; y < h; y++) {
    const m = milieu(y), c = Math.round(m); let suite = -1; const runs = []; for (let x = 0; x <= l; x++) { const v = x < l && habit[y * l + x]; if (v && suite < 0) suite = x; if (!v && suite >= 0) { if (x - suite > 2) runs.push([suite, x - 1]); suite = -1; } }
    if (!runs.length) continue; rangs.push([y, m]);
    for (const s of [-1, 1]) { const b = bras(y, m, s); if (b < 0) continue; const q = runs.filter(([a, z]) => s < 0 ? z < c && a <= b + 3 : a > c && z >= b - 3); if (!q.length) continue; const [a, z] = q[s < 0 ? q.length - 1 : 0]; mesures[s].push([y, s < 0 ? z - b : b - a]); }
  }
  for (const s of [-1, 1]) {
    const k = mesures[s]; if (k.length < 5) continue;
    const t = k.slice(0, 26).map(q => q[1]).sort((a, b) => a - b), d = t[t.length >> 1] + 1; if (d < -12 || d > 40) continue;
    for (const [y, m] of rangs) { const b = bras(y, m, s); if (b < 0) continue; const fin = s < 0 ? b + d : b - d; for (let x = Math.round(m); s < 0 ? x > fin : x < fin; x += s) if (habit[y * l + x] && !o[y * l + x]) { o[y * l + x] = 1; total++; } }
  }
  return total > 300 ? o : null;
}
/* Retire les poussières : un éclat isolé attire l'œil bien plus qu'un manque. */
function depoussierer(a, mini = 260) {
  const m = new Uint8Array(N); for (let i = 0; i < N; i++) m[i] = a[i] > .02 ? 1 : 0;
  const { e, aires } = composantes(m, L, H); for (let i = 0; i < N; i++) if (e[i] && aires[e[i]] < mini) a[i] = 0; return a;
}
const demi = m => redim(m, 1, L, H, L / 2, H / 2, "aire");
function cadrer(c, a) {
  let x0 = L, x1 = -1, y0 = H, y1 = -1;
  for (let y = 0; y < H; y++) for (let x = 0; x < L; x++) if (a[y * L + x] > .01) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; y1 = y; }
  if (x1 < 0) throw new Refus("rendu vide");
  const w = x1 - x0 + 1, k = y1 - y0 + 1, d = new Uint8ClampedArray(w * k * 4);
  for (let y = 0; y < k; y++) for (let x = 0; x < w; x++) { const i = (y0 + y) * L + x0 + x, j = (y * w + x) * 4; d[j] = c[i * 3]; d[j + 1] = c[i * 3 + 1]; d[j + 2] = c[i * 3 + 2]; d[j + 3] = a[i] * 255; }
  return { x: x0, y: y0, w, h: k, rgba: d };
}
/* Manteau ouvert : le haut de la photo, resté visible dans l'encolure, n'appartient pas au manteau. */
function ouverture(P, G, p, r, habit) {
  const A = lab(redim(P, 3, L, H, l, h, "aire")), B = lab(redim(G, 3, L, H, l, h, "aire")), d = new Float32Array(n); let m = new Uint8Array(n);
  for (let i = 0; i < n; i++) { const j = i * 3; d[i] = Math.hypot(A[j] - B[j], A[j + 1] - B[j + 1], A[j + 2] - B[j + 2]); m[i] = d[i] < 13 && (p[i] === HAUT || p[i] === ROBE) && habit[i] ? 1 : 0; }
  m = dilater(eroder(m, l, h, rect(5)), l, h, rect(5));
  if (somme(m) > somme(habit) * .45) return new Uint8Array(n); /* manteau de la couleur du haut : on ne sait pas les distinguer */
  const bords = dilater(parmi(r, [1, 2, TORSE, PANT, JUPE, CEINT]), l, h, rect(9)), { e, aires } = composantes(m, l, h), touche = new Uint8Array(aires.length);
  for (let i = 0; i < n; i++) if (e[i] && bords[i]) touche[e[i]] = 1;
  for (let i = 0; i < n; i++) if (e[i] && (aires[e[i]] < 150 || !touche[e[i]])) m[i] = 0;
  /* La pointe de l'encolure, plus ombrée : on avance de proche en proche tant que la couleur reste celle du haut. */
  const t = medianes(B, i => habit[i] && !m[i]) || [0, 0, 0], ok = new Uint8Array(n);
  for (let i = 0; i < n; i++) ok[i] = habit[i] && d[i] < ecart(B, i * 3, t) * .8 ? 1 : 0;
  for (let q = 0; q < 14; q++) { const g = dilater(m, l, h, rect(3)); for (let i = 0; i < n; i++) g[i] = g[i] && (ok[i] || m[i]) ? 1 : 0; m = g; }
  m = eroder(dilater(m, l, h, rect(11)), l, h, rect(11));
  /* Sans trou : ce que le bord de l'image n'atteint pas est rempli. */
  const pile = [], vu = new Uint8Array(n); const pose = i => { if (!m[i] && !vu[i]) { vu[i] = 1; pile.push(i); } };
  for (let x = 0; x < l; x++) { pose(x); pose(n - l + x); } for (let y = 0; y < h; y++) { pose(y * l); pose(y * l + l - 1); }
  while (pile.length) { const i = pile.pop(), x = i % l; if (x) pose(i - 1); if (x < l - 1) pose(i + 1); if (i >= l) pose(i - l); if (i < n - l) pose(i + l); }
  for (let i = 0; i < n; i++) m[i] = vu[i] ? 0 : 1;
  return dilater(m, l, h, rect(3));
}
/* Le fond vu entre un bras et le corps, là où la photo de base le montrait déjà. */
function jours(G, alpha, r, sorte) {
  const x = lab(G), cible = plusProche(parmi(r, CIBLES[sorte]), l, h, L, H), vide = plusProche(eroder(parmi(r, [0]), l, h, rect(9)), l, h, L, H);
  const fond = medianes(x, i => vide[i]), piece = medianes(x, i => cible[i]);
  if (!fond || !piece || somme(cible) < 500 || Math.hypot(fond[0] - piece[0], fond[1] - piece[1], fond[2] - piece[2]) < 15) return null; /* pièce claire : on ne tranche pas */
  const v = new Uint8Array(N); for (let i = 0; i < N; i++) v[i] = alpha[i] < .5 ? 1 : 0;
  const ici = dilater(v, L, H, rect(9)), w = new Float32Array(N); for (let i = 0; i < N; i++) if (ici[i]) w[i] = douce(ecart(x, i * 3, fond), 11, 6);
  return flou(w, L, H, .8);
}
/* Rapproche la couleur rendue de celle du vêtement photographié, sans toucher aux plis ni aux ombres. */
function teinte(c, a, vet) {
  const x = lab(c), ici = medianes(x, i => a[i] > .9), v = medianes(lab(sansAlpha(vet)), i => vet[i * 4 + 3] > 240); if (!ici || !v) return c;
  const d = [borne((v[0] - ici[0]) * .7, -8, 8), borne((v[1] - ici[1]) * .7, -6, 6), borne((v[2] - ici[2]) * .7, -6, 6)], o = Float32Array.from(c);
  for (let i = 0, j = 0; i < N; i++, j += 3) {
    if (a[i] < .004) continue; const q = Math.exp(-((ecart(x, j, ici) / 28) ** 2)) * a[i]; if (q < .004) continue; /* boutons, ombres et motifs restent comme ils sont */
    const t = versRvb(x[j] + d[0] * q, x[j + 1] + d[1] * q, x[j + 2] + d[2] * q); o[j] = t[0]; o[j + 1] = t[1]; o[j + 2] = t[2];
  }
  return o;
}
/* b : photo de base ; grand : le rendu ; r : ses parties du corps ; masque : son contour (ou null) ; vet : la pièce détourée (rvba). */
function calque(b, grand, r, masque, sorte, vet) {
  const P = b.net, p = b.parties; let t = 0, torse = 0; for (let i = 0; i < n; i++) { if (r[i]) t++; if (r[i] === TORSE) torse++; }
  if (torse / Math.max(t, 1) > .10) throw new Refus("à plat");
  const habille = VETEMENTS.includes(sorte); let G = grand;
  /* Même lumière que la photo : on cale les couleurs sur ce qui n'a pas bougé (visage, bras, mains, cheveux). */
  if (habille) {
    const s = new Uint8Array(n); for (let i = 0; i < n; i++) s[i] = p[i] === r[i] && (p[i] === 1 || p[i] === 2 || p[i] === BRAS || p[i] === MAINS) ? 1 : 0;
    const st = plusProche(s, l, h, L, H), q = somme(st);
    if (q > 4000) { G = Float32Array.from(grand); for (let c = 0; c < 3; c++) { let e = 0; for (let i = 0; i < N; i++) if (st[i]) e += P[i * 3 + c] - G[i * 3 + c]; e = borne(e / q, -10, 10); for (let i = c; i < G.length; i += 3) G[i] = Math.round(borne(G[i] + e, 0, 255)); } }
  }
  const aR = masque ? contour(G, masque.m, masque.w, masque.h, L, H) : contour(G, flou(flottant(inverse(parmi(r, [0]))), l, h, 1.2), l, h, L, H);
  /* Les petits jours entre un bras et le corps : le contour les bouche parfois, les parties du corps les voient. */
  const vide = flou(lineaire(eroder(parmi(r, [0]), l, h, rect(3)), l, h, L, H), L, H, 1.2), jr = jours(G, b.alpha, r, sorte);
  for (let i = 0; i < N; i++) aR[i] *= (1 - vide[i]) * (jr ? 1 - jr[i] : 1);
  let c = degrisser(G, aR, L, H);
  const habit = sansMiettes(parmi(r, CIBLES[sorte]));
  if (somme(habit) < (sorte === "lunettes" ? 60 : habille ? 1500 : 500)) throw new Refus("rendu vide");
  const a = guide(gris(G), flou(lineaire(habit, l, h, L, H), L, H, 1.6), L, H, 9, 1e-3);
  for (let i = 0; i < N; i++) { a[i] = douce(a[i], .3, .7) * aR[i]; if (a[i] < .02) a[i] = 0; }
  let o = null;
  if (sorte === "manteau") { o = ouverture(P, G, p, r, habit); const f = flou(lineaire(o, l, h, L, H), L, H, 1.6); for (let i = 0; i < N; i++) a[i] *= 1 - f[i]; }
  if (vet) c = teinte(c, a, vet);
  const piece = cadrer(c, sorte === "lunettes" ? a : depoussierer(a));
  if (!habille && sorte !== "chaussures") return { piece }; /* rien à effacer dessous : l'accessoire se pose par-dessus */

  const avant = parmi(p, sorte === "robe" ? HABITS : CIBLES[sorte]), enBas = sorte === "bas" || sorte === "jupe";
  const largeurs = new Int32Array(h); for (let i = 0; i < n; i++) if (habit[i]) largeurs[i / l | 0]++;
  const ceinture = largeurs.findIndex(v => v > 20);
  if (enBas) { const g = dilater(parmi(p, [HAUT, ROBE]), l, h, ellipse(25)); for (let i = (ceinture + 4) * l; i < n; i++) if (g[i]) avant[i] = 1; } /* le bas de l'ancien haut disparaît aussi, sous la ceinture */
  const zone = dilater(avant, l, h, ellipse(sorte === "manteau" ? 21 : 9));
  if (o) for (let i = 0; i < n; i++) if (o[i]) zone[i] = 0; /* dans l'encolure, c'est le haut du dessous qu'on voit, avec sa propre peau autour */
  const tete = dilater(parmi(p, [1, 2]), l, h, rect(3)); for (let i = 0; i < n; i++) if (tete[i]) zone[i] = 0; /* visage et cheveux viennent toujours de la vraie photo */
  const m = flou(lineaire(zone, l, h, L, H), L, H, 3); for (let i = 0; i < N; i++) m[i] = borne(m[i] * 1.25 - .12, 0, 1);
  let coupe = null, bas = null;
  if (sorte === "haut" || sorte === "manteau") {
    let y = h - 1; while (!largeurs[y]) y--; const v = parmi(r, [0, BRAS, MAINS]); for (let i = (y - 4) * l; i < n; i++) v[i] = 0;
    coupe = demi(flou(lineaire(dilater(v, l, h, rect(5)), l, h, L, H), L, H, 2)); /* un peu sous le bord : rien ne dépasse d'un cheveu */
  }
  if (enBas) {
    /* Haut rentré : sous la ceinture, il ne dépasse pas des hanches. Les manches, plus proches des bras, restent. */
    const bras = new Uint8Array(n); for (let i = 0; i < n; i++) bras[i] = p[i] === BRAS || p[i] === MAINS || r[i] === BRAS || r[i] === MAINS ? 1 : 0;
    const dp = loin(habit, l, h), db = loin(bras, l, h), v = new Uint8Array(n), premier = new Int32Array(l).fill(-1), fin = ceinture + Math.floor(h / 50);
    for (let y = ceinture; y < fin; y++) for (let x = 0; x < l; x++) if (habit[y * l + x] && premier[x] < 0) { let q = 0; while (!habit[q * l + x]) q++; premier[x] = q; }
    for (let i = (ceinture + 4) * l; i < n; i++) v[i] = !habit[i] && dp[i] < db[i] && !(premier[i % l] >= 0 && (i / l | 0) < premier[i % l]) ? 1 : 0; /* au-dessus de la ceinture, le haut reste entier */
    coupe = demi(flou(lineaire(v, l, h, L, H), L, H, 1.6));
    /* Les deux bouts de la ceinture : c'est de là que le pan du haut rentré s'efface, vers l'extérieur. */
    let g = 0, dr = l - 1; while (g < l - 1 && premier[g] < 0) g++; while (dr > 0 && premier[dr] < 0) dr--;
    if (dr > g) piece.taille = [g, premier[g], dr, premier[dr]].map(q => Math.round((q + .5) * L / l));
  }
  if (sorte === "haut") {
    const corps = lignes(r), y = corps[0] + Math.floor(.415 * (corps[1] - corps[0])); let nb = 0, nm = 0; for (let i = y * l; i < n; i++) { if (r[i] === BRAS) nb++; if (r[i] === MAINS) nm++; }
    if (nb > .5 * nm) piece.court = 1; /* avant-bras nus : rentré, tout ce qui dépasse de la ceinture s'efface */
    else { const v = pan(p, r, habit); if (v) bas = demi(flou(lineaire(dilater(v, l, h, rect(3)), l, h, L, H), L, H, 1.6)); }
  }
  for (let i = 0; i < N; i++) aR[i] *= m[i];
  return { piece, gomme: demi(m), raccord: cadrer(c, depoussierer(aR)), coupe, pan: bas };
}

/* ---------- Parties du corps ---------- */
/* Prépare l'image pour le modèle, puis lit sa réponse à la taille de travail. */
function entreeParties(c, w, h) {
  const a = redim(redim(c, 3, w, h, l, 864, "lanczos"), 3, l, 864, 384, 576, "aire"), o = new Float32Array(3 * 576 * 384), M = [.485, .456, .406], E = [.229, .224, .225], q = 576 * 384;
  for (let i = 0; i < q; i++) for (let k = 0; k < 3; k++) o[k * q + i] = (a[i * 3 + k] / 255 - M[k]) / E[k]; return o;
}
function lireParties(y, C = 18, w = 96, k = 144) {
  const o = new Uint8Array(n), m = new Float32Array(n).fill(-Infinity);
  for (let c = 0; c < C; c++) { const g = lineaire(y.subarray(c * w * k, (c + 1) * w * k), w, k, l, h); for (let i = 0; i < n; i++) if (g[i] > m[i]) { m[i] = g[i]; o[i] = c; } }
  return o;
}
monde.Moteur = { L, H, l, h, FOND, CIBLES, VETEMENTS, Refus, redim, contour, degrisser, base, verifierPersonne, cadre, preparer, replacer, calque, entreeParties, lireParties, sansAlpha, cadrer };
})(typeof self !== "undefined" ? self : globalThis);
