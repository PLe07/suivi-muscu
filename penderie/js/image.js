/* Photos : lecture, détourage, couleurs. Tout se fait dans le téléphone. */
import { COULEURS } from "./catalogue.js";
const T = 320;
let ouvrier = null, n = 0; const attentes = new Map();
function demander(px) {
  if (!ouvrier) {
    ouvrier = new Worker("js/decoupe-worker.js");
    ouvrier.onmessage = e => { const a = attentes.get(e.data.n); attentes.delete(e.data.n); a && (e.data.erreur ? a.ko(new Error(e.data.erreur)) : a.ok(e.data.masque)); };
    ouvrier.onerror = () => { for (const a of attentes.values()) a.ko(new Error("détourage")); attentes.clear(); ouvrier = null; };
  }
  return new Promise((ok, ko) => { attentes.set(++n, { ok, ko }); ouvrier.postMessage({ n, px }, px ? [px.buffer] : []); });
}
export const preparerDetourage = () => demander(null).catch(() => {});

export async function lirePhoto(fichier, max = 1600) {
  let b;
  try { b = await createImageBitmap(fichier, { imageOrientation: "from-image" }); }
  catch {
    const u = URL.createObjectURL(fichier);
    try { b = await new Promise((ok, ko) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => ko(new Error("photo")); i.src = u; }); }
    finally { setTimeout(() => URL.revokeObjectURL(u), 5000); }
  }
  const k = Math.min(1, max / Math.max(b.width, b.height));
  const c = toile(Math.round(b.width * k), Math.round(b.height * k));
  c.getContext("2d").drawImage(b, 0, 0, c.width, c.height);
  return c;
}
export const toile = (w, h) => { const c = document.createElement("canvas"); c.width = w; c.height = h; return c; };
export const enBlob = (c, type = "image/png", q = .9) => new Promise((ok, ko) => c.toBlob(b => b ? ok(b) : ko(new Error("image")), type, q));

/* Une image déjà détourée (copiée depuis Photos, par exemple) garde son propre contour. */
function dejaDetouree(c) {
  const p = c.getContext("2d").getImageData(0, 0, c.width, c.height).data; let v = 0;
  for (let i = 3; i < p.length; i += 40) if (p[i] < 30) v++;
  return v > p.length / 40 * .05;
}
/* Le contour fin vient du service en ligne ; hors ligne, le petit modèle du téléphone prend le relais. */
export async function detourer(c, enLigne) {
  if (dejaDetouree(c)) return { ...recadrer(c), sur: true };
  let net = null;
  try { const m = enLigne && await enLigne.masqueEnLigne(c); if (m) net = await enLigne.affiner(c, m); } catch { net = null; }
  if (!net) {
    const p = toile(T, T); p.getContext("2d").drawImage(c, 0, 0, T, T);
    const px = p.getContext("2d").getImageData(0, 0, T, T).data;
    net = affiner(c, await demander(new Uint8ClampedArray(px)));
  }
  const r = recadrer(net);
  return { ...r, sur: r.part > .02 && r.part < .97, coupe: touche(net) };
}
/* La pièce sort-elle du cadre ? Une part nette d'un bord de la photo est alors couverte. */
function touche(c) {
  const w = c.width, h = c.height, x = c.getContext("2d"), part = (a, b, l, H) => { const d = x.getImageData(a, b, l, H).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 128) n++; return n * 4 / d.length; };
  return Math.max(part(0, 1, w, 1), part(0, h - 2, w, 1), part(1, 0, 1, h), part(w - 2, 0, 1, h)) > .07;
}
/* Filtre guidé : le masque 320 px épouse les vrais bords de la photo. */
function affiner(c, masque) {
  const k = Math.min(1, 640 / Math.max(c.width, c.height)), w = Math.round(c.width * k), h = Math.round(c.height * k), N = w * h;
  const g = toile(w, h); g.getContext("2d").drawImage(c, 0, 0, w, h);
  const px = g.getContext("2d").getImageData(0, 0, w, h).data;
  const I = new Float32Array(N), P = new Float32Array(N);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x;
    I[i] = (px[i * 4] * .3 + px[i * 4 + 1] * .59 + px[i * 4 + 2] * .11) / 255;
    const fx = Math.min(T - 1.001, x / w * T), fy = Math.min(T - 1.001, y / h * T), x0 = fx | 0, y0 = fy | 0, dx = fx - x0, dy = fy - y0;
    P[i] = (masque[y0 * T + x0] * (1 - dx) + masque[y0 * T + x0 + 1] * dx) * (1 - dy) + (masque[(y0 + 1) * T + x0] * (1 - dx) + masque[(y0 + 1) * T + x0 + 1] * dx) * dy;
  }
  const R = Math.max(3, Math.round(Math.max(w, h) / 110)), B = a => flou(a, w, h, R), mul = (a, b) => a.map((v, i) => v * b[i]);
  const mI = B(I), mP = B(P), cIP = B(mul(I, P)), cII = B(mul(I, I)), a = new Float32Array(N), b = new Float32Array(N);
  for (let i = 0; i < N; i++) { a[i] = (cIP[i] - mI[i] * mP[i]) / (cII[i] - mI[i] * mI[i] + 1e-4); b[i] = mP[i] - a[i] * mI[i]; }
  const mA = B(a), mB = B(b), al = new Float32Array(N);
  for (let i = 0; i < N; i++) { let v = mA[i] * I[i] + mB[i]; if (P[i] > .97) v = 1; if (P[i] < .03) v = 0; v = (v - .32) / .4; al[i] = v < 0 ? 0 : v > 1 ? 1 : v; }
  nettoyer(al, w, h);
  const m = g.getContext("2d").createImageData(w, h);
  for (let i = 0; i < N; i++) m.data[i * 4 + 3] = al[i] * 255;
  g.getContext("2d").putImageData(m, 0, 0);
  const s = toile(c.width, c.height), x = s.getContext("2d");
  x.imageSmoothingQuality = "high"; x.drawImage(g, 0, 0, s.width, s.height);
  x.globalCompositeOperation = "source-in"; x.drawImage(c, 0, 0);
  return s;
}
function flou(a, w, h, r) {
  const t = new Float32Array(a.length), o = new Float32Array(a.length);
  for (let y = 0; y < h; y++) { let s = 0, k = 0; for (let x = -r; x < w; x++) { if (x + r < w) { s += a[y * w + x + r]; k++; } if (x - r - 1 >= 0) { s -= a[y * w + x - r - 1]; k--; } if (x >= 0) t[y * w + x] = s / k; } }
  for (let x = 0; x < w; x++) { let s = 0, k = 0; for (let y = -r; y < h; y++) { if (y + r < h) { s += t[(y + r) * w + x]; k++; } if (y - r - 1 >= 0) { s -= t[(y - r - 1) * w + x]; k--; } if (y >= 0) o[y * w + x] = s / k; } }
  return o;
}
/* Retire les miettes : tout îlot plus petit que 4 % du plus grand morceau (une paire de chaussures en garde deux). */
function nettoyer(al, w, h) {
  const e = new Int32Array(al.length), tailles = [0], pile = new Int32Array(al.length); let id = 0;
  for (let i = 0; i < al.length; i++) {
    if (al[i] < .5 || e[i]) continue;
    let n = 0, t = 0; pile[n++] = i; e[i] = ++id;
    while (n) { const j = pile[--n], x = j % w; t++; for (const v of [x > 0 ? j - 1 : -1, x < w - 1 ? j + 1 : -1, j - w, j + w]) if (v >= 0 && v < al.length && !e[v] && al[v] >= .5) { e[v] = id; pile[n++] = v; } }
    tailles.push(t);
  }
  const seuil = Math.max(...tailles) * .04;
  const garde = new Uint8Array(al.length);
  for (let i = 0; i < al.length; i++) if (e[i] && tailles[e[i]] >= seuil) { const x = i % w, y = i / w | 0; for (let b = Math.max(0, y - 3); b <= Math.min(h - 1, y + 3); b += 3) for (let a = Math.max(0, x - 3); a <= Math.min(w - 1, x + 3); a += 3) garde[b * w + a] = 1; garde[i] = 1; }
  for (let i = 0; i < al.length; i++) if (!garde[i]) al[i] = 0;
  /* Bouche les petits trous au milieu du tissu (rayures claires, reflets) ; une anse de sac, plus grande, reste ouverte. */
  const vu = new Uint8Array(al.length), max = Math.max(...tailles) * .015;
  for (let i = 0; i < al.length; i++) {
    if (al[i] >= .5 || vu[i]) continue;
    let n = 0, t = 0, bord = false; pile[n++] = i; vu[i] = 1; const trou = [];
    while (n) { const j = pile[--n], x = j % w; t++; if (t <= max) trou.push(j); if (!x || x === w - 1 || j < w || j >= al.length - w) bord = true; for (const v of [x > 0 ? j - 1 : -1, x < w - 1 ? j + 1 : -1, j - w, j + w]) if (v >= 0 && v < al.length && !vu[v] && al[v] < .5) { vu[v] = 1; pile[n++] = v; } }
    if (!bord && t <= max) for (const j of trou) al[j] = 1;
  }
}
export function recadrer(c, max = 820) {
  const w = c.width, h = c.height, p = c.getContext("2d").getImageData(0, 0, w, h).data;
  let x0 = w, y0 = h, x1 = 0, y1 = 0, n = 0;
  for (let y = 0; y < h; y += 2) for (let x = 0; x < w; x += 2) if (p[(y * w + x) * 4 + 3] > 40) { n++; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  if (!n) return { toile: c, part: 0 };
  const m = Math.round(Math.max(x1 - x0, y1 - y0) * .02) + 2;
  x0 = Math.max(0, x0 - m); y0 = Math.max(0, y0 - m); x1 = Math.min(w, x1 + m); y1 = Math.min(h, y1 + m);
  const k = Math.min(1, max / Math.max(x1 - x0, y1 - y0)), r = toile(Math.max(1, Math.round((x1 - x0) * k)), Math.max(1, Math.round((y1 - y0) * k)));
  const x = r.getContext("2d"); x.imageSmoothingQuality = "high"; x.drawImage(c, x0, y0, x1 - x0, y1 - y0, 0, 0, r.width, r.height);
  return { toile: r, part: n * 4 / (w * h), cadre: { x: x0, y: y0, w: x1 - x0, h: y1 - y0 } };
}
/* Photo d'elle, posée dans le cadre 2:3 de la scène. */
export function cadrerPersonne(photo, cadre, L, H) {
  const c = toile(L, H), x = c.getContext("2d"), marge = .045;
  const k = Math.min(H * (1 - marge * 2) / cadre.h, L * .94 / cadre.w);
  const w = cadre.w * k, h = cadre.h * k;
  x.imageSmoothingQuality = "high";
  x.drawImage(photo, (L - w) / 2 - cadre.x * k, H * (1 - marge) - h - cadre.y * k, photo.width * k, photo.height * k);
  return c;
}
export function lireCouleurs(c) {
  const p = toile(48, 48), x = p.getContext("2d", { willReadFrequently: true }); x.drawImage(c, 0, 0, 48, 48);
  const d = x.getImageData(0, 0, 48, 48).data, votes = new Map(); let n = 0;
  const lab = COULEURS.map(k => versLab(k[1], k[2], k[3]));
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3] < 200) continue; n++;
    const q = versLab(d[i], d[i + 1], d[i + 2]); let m = 0, best = Infinity;
    lab.forEach((l, j) => { const e = (q[0] - l[0]) ** 2 * .55 + (q[1] - l[1]) ** 2 * 1.5 + (q[2] - l[2]) ** 2 * 1.5; if (e < best) { best = e; m = j; } });
    votes.set(m, (votes.get(m) || 0) + 1);
  }
  return [...votes].sort((a, b) => b[1] - a[1]).filter(([, v], i) => i === 0 || v > n * .2).slice(0, 3).map(([m]) => COULEURS[m][0]);
}
function versLab(r, g, b) {
  const f = v => { v /= 255; return v > .04045 ? ((v + .055) / 1.055) ** 2.4 : v / 12.92; };
  r = f(r); g = f(g); b = f(b);
  const t = v => v > .008856 ? Math.cbrt(v) : 7.787 * v + 16 / 116;
  const X = t((.4124 * r + .3576 * g + .1805 * b) / .95047), Y = t(.2126 * r + .7152 * g + .0722 * b), Z = t((.0193 * r + .1192 * g + .9505 * b) / 1.08883);
  return [116 * Y - 16, 500 * (X - Y), 200 * (Y - Z)];
}
/* Distance entre les couleurs moyennes de deux pièces détourées. Le jaune d'une lampe compte peu : une photo de catalogue le corrige. */
export function ecart(a, b) {
  const m = c => { const p = toile(40, 40), x = p.getContext("2d", { willReadFrequently: true }); x.drawImage(c, 0, 0, 40, 40); const d = x.getImageData(0, 0, 40, 40).data, s = [0, 0, 0]; let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 200) { const l = versLab(d[i], d[i + 1], d[i + 2]); s[0] += l[0]; s[1] += l[1]; s[2] += l[2]; n++; } return s.map(v => v / (n || 1)); };
  const p = m(a), q = m(b); return Math.hypot((p[0] - q[0]) * .6, p[1] - q[1], (p[2] - q[2]) * .8);
}
