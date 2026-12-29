/* L'essayage, du vêtement ajouté au calque prêt à empiler.
   Le téléphone qui a l'appli ouverte s'en charge : il envoie la photo recadrée et la pièce au moteur, puis découpe le résultat. */
import * as S from "./store.js";
import { SOUS, sorte } from "./catalogue.js";
import { toile, enBlob } from "./image.js";
import { L, H, etatRendu } from "./scene.js";

export const suivi = { nom: "", id: "", fait: 0, reste: 0, pause: "", part: 0 };
const dire = () => S.bus.dispatchEvent(new CustomEvent("essai"));

/* ---------- Le calcul, dans un second fil ---------- */
let ouvrier = null, n = 0, repos = 0; const attentes = new Map();
function demander(quoi, d) {
  clearTimeout(repos);
  if (!ouvrier) {
    ouvrier = new Worker("js/essai-worker.js");
    ouvrier.onmessage = e => { if ("part" in e.data) { suivi.part = e.data.part; return dire(); } const a = attentes.get(e.data.n); attentes.delete(e.data.n); if (!a) return; e.data.erreur ? a.ko(Object.assign(new Error(e.data.erreur), { refus: e.data.refus })) : a.ok(e.data.r); };
    ouvrier.onerror = () => { fermer(); };
  }
  return new Promise((ok, ko) => { attentes.set(++n, { ok, ko }); ouvrier.postMessage({ n, quoi, d }); }).finally(() => { if (!attentes.size) { clearTimeout(repos); repos = setTimeout(fermer, 45000); } });
}
/* Rend la mémoire du téléphone dès que la file est vide. */
function fermer() { if (ouvrier) ouvrier.terminate(); ouvrier = null; for (const a of attentes.values()) a.ko(new Error("arrêt")); attentes.clear(); }
const pixels = c => c.getContext("2d").getImageData(0, 0, c.width, c.height).data;
function poser(d, w, h) { const c = toile(w, h); c.getContext("2d").putImageData(new ImageData(d, w, h), 0, 0); return c; }

/* ---------- Ce que le serveur sait faire ---------- */
const enLigne = () => S.conf.mode === "reel" && navigator.onLine;
/* Détourage fin en ligne : rend la transparence, de 0 à 1, ou rien si le service ne répond pas. */
export async function masqueEnLigne(c) {
  if (!enLigne()) return null;
  try {
    const k = Math.min(1, 1400 / Math.max(c.width, c.height)), p = toile(Math.round(c.width * k), Math.round(c.height * k)), x = p.getContext("2d"); x.fillStyle = "#fff"; x.fillRect(0, 0, p.width, p.height); x.drawImage(c, 0, 0, p.width, p.height);
    const r = await S.serveur("/detourer", { method: "POST", body: await enBlob(p, "image/jpeg", .9), brut: true, delai: 40000 }), i = await createImageBitmap(await r.blob());
    const m = toile(i.width, i.height); m.getContext("2d").drawImage(i, 0, 0); i.close();
    const d = pixels(m), a = new Float32Array(d.length / 4); let t = 0; for (let j = 0; j < a.length; j++) t += a[j] = d[j * 4 + 3] / 255;
    return t > a.length * .01 && t < a.length * .985 ? { m: a, w: m.width, h: m.height } : null;
  } catch { return null; }
}
export async function affiner(c, masque) { const r = await demander("affiner", { rvba: pixels(c), w: c.width, h: c.height, masque }); return poser(r.rvba, c.width, c.height); }
/* Nom, catégorie et chaleur proposés d'après la photo. */
export async function reconnaitre(c) {
  if (!enLigne()) return null;
  try { const k = 512 / Math.max(c.width, c.height), p = toile(Math.round(c.width * k), Math.round(c.height * k)), x = p.getContext("2d"); x.fillStyle = "#fff"; x.fillRect(0, 0, p.width, p.height); x.drawImage(c, 0, 0, p.width, p.height);
    const r = await S.serveur("/regarder", { method: "POST", body: await enBlob(p, "image/jpeg", .88) }); return SOUS[r.type] ? r : null; } catch { return null; }
}
/* Une photo de base doit montrer quelqu'un en pied et habillé. */
export const verifierPersonne = net => demander("base", { version: "essai-" + Date.now(), rvba: pixels(net) });

/* ---------- La file ---------- */
export const dAbord = new Set();
const plusTard = new Map(); let enMarche = false, rappel = 0, eveil = null, gel = 0; /* gel : quota atteint, inutile de redemander avant cette heure */
function attendus() {
  const t = Date.now(); return S.lister("v-").filter(v => sorte(v) && etatRendu(v) === "attente" && (plusTard.get(v.id + v.version)?.t || 0) < t)
    .sort((a, b) => dAbord.has(b.id) - dAbord.has(a.id) || (a.envie ? 1 : 0) - (b.envie ? 1 : 0) || (b.ajout || 0) - (a.ajout || 0));
}
const encoreUtile = (v, b) => { const w = S.lire(v.id), c = S.lire("base"); return w && c && w.version === v.version && c.version === b.version; };
function revenir(ms) { clearTimeout(rappel); rappel = setTimeout(lancer, ms); }

async function calculer(v, b) {
  const s = sorte(v), [, essai] = v.version.split("~"), photo = await S.image(b.decoupe), piece = await S.image(v.decoupe);
  if (!photo || !piece) throw Object.assign(new Error("image"), { code: 0 });
  const lire = async (im, max) => { const i = await createImageBitmap(im), k = Math.min(1, max / Math.max(i.width, i.height)), c = toile(Math.max(1, Math.round(i.width * k)), Math.max(1, Math.round(i.height * k))), x = c.getContext("2d"); x.imageSmoothingQuality = "high"; x.drawImage(i, 0, 0, c.width, c.height); i.close(); return c; };
  const base = await lire(photo, H); await demander("base", { version: b.version, rvba: pixels(base) });
  suivi.part = 0;
  const vet = await lire(piece, 620), petit = await lire(piece, 496), blanc = toile(petit.width, petit.height), xb = blanc.getContext("2d"); xb.fillStyle = "#fff"; xb.fillRect(0, 0, blanc.width, blanc.height); xb.drawImage(petit, 0, 0);
  const p = await demander("preparer", { sorte: s }), f = new FormData();
  f.append("sorte", s); f.append("graine", String(7 + 14 * (+essai || 0))); f.append("largeur", String(p.sortie[0])); f.append("hauteur", String(p.sortie[1]));
  f.append("personne", await enBlob(poser(p.rvba, ...p.entree), "image/jpeg", .95), "0.jpg"); f.append("vetement", await enBlob(blanc, "image/jpeg", .95), "1.jpg");
  const j = await S.serveur("/essayer", { method: "POST", body: f, delai: 150000 }), t = j.image || (j.result && j.result.image); if (!t) throw new Error("rendu absent");
  const i = await createImageBitmap(new Blob([S.deb64(t)])), rendu = toile(i.width, i.height); rendu.getContext("2d").drawImage(i, 0, 0); i.close();
  const grand = toile(683, 1024), x = grand.getContext("2d"), k = 1024 / H; x.imageSmoothingQuality = "high"; x.fillStyle = "rgb(232 233 236)"; x.fillRect(0, 0, 683, 1024); x.drawImage(base, 0, 0, 683, 1024); x.drawImage(rendu, p.cadre.x * k, p.cadre.y * k, p.cadre.w * k, p.cadre.h * k);
  const c = await demander("calque", { rvba: pixels(rendu), w: rendu.width, h: rendu.height, masque: await masqueEnLigne(grand), sorte: s, vet: pixels(vet) });
  if (!encoreUtile(v, b)) return;
  const garder = async (d, w, h) => S.garderImage(await enBlob(poser(d, w, h))), o = { x: c.piece.x, y: c.piece.y, w: c.piece.w, h: c.piece.h, v: v.version };
  o.b = await garder(c.piece.rgba, o.w, o.h); if (c.piece.court) o.court = 1;
  if (c.gomme) { o.e = await garder(c.gomme, c.largeur, c.hauteur); const r = c.raccord; o.r = { b: await garder(r.rgba, r.w, r.h), x: r.x, y: r.y, w: r.w, h: r.h }; }
  if (c.coupe) o.d = await garder(c.coupe, c.largeur, c.hauteur); if (c.pan) o.p = await garder(c.pan, c.largeur, c.hauteur); if (c.piece.taille) o.t = c.piece.taille;
  noter(v, b, o);
}
/* Le nouvel essayage remplace l'ancien d'un coup ; si la photo ou la pièce a changé entre-temps, il est jeté. */
function noter(v, b, o) {
  const cle = S.cleEssai(v.id, b), avant = S.lire(cle), ids = S.pieces;
  if (!encoreUtile(v, b)) return S.jeterImages(ids(o));
  S.ecrire(cle, o); S.jeterImages(ids(avant));
}
async function veiller(oui) { try { if (oui && !eveil && navigator.wakeLock) eveil = await navigator.wakeLock.request("screen"); else if (!oui && eveil) { eveil.release(); eveil = null; } } catch { eveil = null; } }

export async function lancer(force) {
  if (force === true) gel = 0;
  if (!enMarche && Date.now() < gel) { suivi.reste = attendus().length; return dire(); }
  if (enMarche || !enLigne() || document.visibilityState !== "visible") return;
  const b0 = S.lire("base"); if (!b0 || b0.refus || !(b0.accord && b0.accord.majeure && b0.accord.essayage)) return;
  enMarche = true; clearTimeout(rappel); suivi.fait = 0; suivi.pause = "";
  try {
    for (;;) {
      const b = S.lire("base"), l = attendus(), v = l[0]; if (!b || !v) break;
      if (document.visibilityState !== "visible" || !navigator.onLine) break;
      const cle = S.cleEssai(v.id, b), marque = v.id + v.version, echec = plusTard.get(marque)?.n || 0;
      Object.assign(suivi, { nom: v.nom, id: v.id, reste: l.length }); dire(); veiller(l.length > 1);
      try {
        const r = await S.serveur("/reserver", { method: "POST", body: JSON.stringify({ cle, qui: S.conf.appareil }) });
        if (!r.ok) { plusTard.set(marque, { t: Date.now() + 40000, n: echec }); revenir(41000); continue; } /* l'autre téléphone s'en occupe */
        await calculer(v, b); suivi.fait++; suivi.pause = ""; dAbord.delete(v.id); plusTard.delete(marque);
      } catch (e) {
        S.serveur("/reserver", { method: "POST", body: JSON.stringify({ cle, qui: S.conf.appareil, rendre: 1 }) }).catch(() => {});
        if (e.refus && ["personne introuvable", "photo non habillée"].includes(e.message)) { S.ecrire("base", { ...S.lire("base"), refus: e.message }); break; }
        if (e.refus || e.quoi === "plat") noter(v, b, { refus: e.message, v: v.version });
        else if (e.quoi === "quota") { const d = new Date(), z = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1) - d + 60000, m = Math.min(z, 36e5); suivi.pause = "quota"; gel = Date.now() + m - 1000; revenir(m); break; }
        else { plusTard.set(marque, { t: Date.now() + Math.min(9e5, 15000 * 2 ** echec), n: echec + 1 }); suivi.pause = e.quoi === "sature" ? "sature" : echec > 1 ? "panne" : ""; suivi.detail = e.detail || e.message; revenir(16000); }
      }
    }
  } finally { enMarche = false; Object.assign(suivi, { nom: "", id: "", part: 0, reste: suivi.pause ? attendus().length : 0 }); veiller(false); dire(); }
}
let doux = 0; const bientot = () => { clearTimeout(doux); doux = setTimeout(lancer, 700); };
S.bus.addEventListener("change", bientot); addEventListener("online", bientot);
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") bientot(); });
