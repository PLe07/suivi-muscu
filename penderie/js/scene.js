/* La scène : la photo de base et les vêtements déjà rendus sur elle, empilés dans le bon ordre.
   Chaque vêtement est rendu UNE fois sur la photo ; ensuite n'importe quelle tenue s'assemble ici, en une image. */
import { SOUS } from "./catalogue.js";
import { image, essai, lire, bus } from "./store.js";

export const L = 1080, H = 1620;
const memoire = new Map();
async function bitmap(id) {
  if (!id) return null;
  if (memoire.has(id)) { const v = memoire.get(id); memoire.delete(id); memoire.set(id, v); return v; }
  const p = image(id).then(b => b ? createImageBitmap(b) : null).catch(() => null);
  memoire.set(id, p);
  p.then(b => { if (!b) memoire.delete(id); });
  if (memoire.size > 60) { const [k, v] = memoire.entries().next().value; memoire.delete(k); v.then(b => b && b.close && b.close()); }
  return p;
}
bus.addEventListener("oubli", e => { const v = memoire.get(e.detail); if (v) { memoire.delete(e.detail); v.then(b => b && b.close && b.close()); } });
export const videMemoire = () => { for (const v of memoire.values()) v.then(b => b && b.close && b.close()); memoire.clear(); };

export function imageBase() { const b = lire("base"); return b ? { id: b.decoupe, version: b.version } : null; }
const racine = v => (v || "").split("~")[0]; /* « Refaire l'essayage » ajoute ~1, ~2… : l'ancien rendu reste visible en attendant */
export function couche(v) { const c = v && (SOUS[v.sous] || {}).rendu ? essai(v.id) : null; return c && c.b && racine(c.v) === racine(v.version) ? c : null; }
/* prêt : se voit sur elle. attente : l'essayage va se faire. plat : toujours présenté à côté. */
export function etatRendu(v) {
  if (!(SOUS[v.sous] || {}).rendu) return "plat";
  const b = lire("base"); if (!b || b.refus) return "sans-photo";
  const c = essai(v.id); return c && c.v === v.version ? (c.b ? "pret" : "plat") : "attente";
}
const hauteur = (v, rentre) => { const s = SOUS[v.sous]; return rentre && s.place === "haut" ? 11 : s.z; };
export const portes = (items, rentre) => items.map(lire).filter(v => v && couche(v)).sort((a, b) => hauteur(a, rentre) - hauteur(b, rentre));
export const aPlat = items => items.map(lire).filter(v => v && !couche(v));

export async function prechauffer(vs) { for (const v of vs) { const c = couche(v); if (c) { await bitmap(c.b); await bitmap(c.e); await bitmap(c.r && c.r.b); await bitmap(c.d); await bitmap(c.p); } } }

export async function composer(items, rentre) {
  const c = document.createElement("canvas"); c.width = L; c.height = H;
  const x = c.getContext("2d"); x.imageSmoothingQuality = "high";
  const b = imageBase(); if (!b) return null;
  const vs = portes(items, rentre), liste = vs.map(v => couche(v));
  const [fond, ...im] = await Promise.all([bitmap(b.id), ...liste.flatMap(k => [bitmap(k.b), bitmap(k.e), bitmap(k.r && k.r.b), bitmap(k.d), bitmap(k.p)])]);
  if (!fond) return null;
  x.drawImage(fond, 0, 0, L, H);
  /* D'abord les raccords : l'ancien habit s'efface, ce qu'il cachait apparaît. Ensuite les pièces, du dessous au dessus. */
  liste.forEach((k, i) => {
    const [, gomme, raccord] = im.slice(i * 5, i * 5 + 5); if (!gomme || !raccord) return;
    x.globalCompositeOperation = "destination-out"; x.drawImage(gomme, 0, 0, L, H);
    x.globalCompositeOperation = "lighter"; x.drawImage(raccord, k.r.x, k.r.y, k.r.w, k.r.h);
  });
  x.globalCompositeOperation = "source-over";
  const buste = vs.map(v => ["haut", "maille", "gilet", "robe", "manteau"].includes(SOUS[v.sous].place));
  let essai = null;
  liste.forEach((k, i) => {
    const m = im[i * 5]; if (!m) return;
    /* Sous un manteau, la chemise ne dépasse ni des manches ni des côtés ; rentrée, elle ne dépasse pas des hanches. */
    const coupes = buste[i] ? liste.map((c, n) => ({ c, d: im[n * 5 + 3], bas: SOUS[vs[n].sous].place === "bas", n })).filter(q => q.d && q.n > i) : [];
    if (!coupes.length) return x.drawImage(m, k.x, k.y, k.w, k.h);
    essai ||= Object.assign(document.createElement("canvas"), { width: L, height: H });
    const t = essai.getContext("2d"); t.globalCompositeOperation = "source-over"; t.clearRect(0, 0, L, H); t.drawImage(m, k.x, k.y, k.w, k.h);
    t.globalCompositeOperation = "destination-out";
    for (const { c, d, bas } of coupes) {
      t.drawImage(d, 0, 0, L, H);
      /* Haut à manches longues rentré : de part et d'autre de la ceinture, le pan disparaît et les manches restent. */
      const pan = im[i * 5 + 4];
      if (bas && pan && c.t) { const [g, yg, dr, yd] = c.t; t.save(); t.beginPath(); t.rect(0, yg + 4, g + 4, H); t.rect(dr - 4, yd + 4, L, H); t.clip(); t.drawImage(pan, 0, 0, L, H); t.restore(); }
      /* Haut à manches courtes rentré : on efface jusqu'aux bras, qui sont nus, en élargissant la zone vers l'extérieur. */
      if (bas && k.court) { const cx = c.x + c.w / 2, sx = cx * d.width / L; for (let e = 3; e <= 45; e += 3) { t.drawImage(d, 0, 0, sx, d.height, -e, 0, cx, H); t.drawImage(d, sx, 0, d.width - sx, d.height, cx + e, 0, L - cx, H); } }
    }
    x.drawImage(essai, 0, 0);
  });
  return c;
}
export function versBlob(canvas, largeur, fondCouleur) {
  const k = largeur / canvas.width, c = document.createElement("canvas");
  c.width = largeur; c.height = Math.round(canvas.height * k);
  const x = c.getContext("2d"); x.imageSmoothingQuality = "high";
  if (fondCouleur) { x.fillStyle = fondCouleur; x.fillRect(0, 0, c.width, c.height); }
  x.drawImage(canvas, 0, 0, c.width, c.height);
  return new Promise(ok => c.toBlob(ok, fondCouleur ? "image/jpeg" : "image/png", .88));
}
