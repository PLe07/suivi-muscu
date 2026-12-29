/* L'essayage, du vêtement ajouté au calque prêt à empiler.
   Le téléphone qui a l'appli ouverte s'en charge : il envoie la photo recadrée et la pièce au moteur, puis découpe le résultat. */
import * as S from "./store.js";
import { SOUS, CAT, sorte } from "./catalogue.js";
import { toile, enBlob, detourer, ecart } from "./image.js";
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
  try { const k = Math.min(1, 900 / Math.max(c.width, c.height)), p = toile(Math.round(c.width * k), Math.round(c.height * k)), x = p.getContext("2d"); x.fillStyle = "#fff"; x.fillRect(0, 0, p.width, p.height); x.drawImage(c, 0, 0, p.width, p.height);
    const r = await S.serveur("/regarder", { method: "POST", body: await enBlob(p, "image/jpeg", .88) }); return SOUS[r.type] || r.type === "etiquette" ? r : null; } catch { return null; }
}
/* Une photo de base doit montrer quelqu'un en pied et habillé. */
export const verifierPersonne = net => demander("base", { version: "essai-" + Date.now(), rvba: pixels(net) });

/* ---------- La photo de catalogue ---------- */
const lire = async (im, max) => { const i = await createImageBitmap(im), k = Math.min(1, max / Math.max(i.width, i.height)), c = toile(Math.max(1, Math.round(i.width * k)), Math.max(1, Math.round(i.height * k))), x = c.getContext("2d"); x.imageSmoothingQuality = "high"; x.drawImage(i, 0, 0, c.width, c.height); i.close(); return c; };
const surBlanc = c => { const b = toile(c.width, c.height), x = b.getContext("2d"); x.fillStyle = "#fff"; x.fillRect(0, 0, b.width, b.height); x.drawImage(c, 0, 0); return b; };
/* La pièce seule, défroissée, sur fond blanc. */
export async function cataloguer(c, sous, graine = 7) {
  const f = new FormData(); f.append("sous", sous); f.append("graine", String(graine)); f.append("piece", await enBlob(surBlanc(await lire(await enBlob(c), 496)), "image/jpeg", .95), "0.jpg");
  const j = await S.serveur("/cataloguer", { method: "POST", body: f, delai: 120000 }), t = j.image || (j.result && j.result.image); if (!t) throw new Error("rendu absent");
  return lire(new Blob([S.deb64(t)]), 1024);
}
const outils = { masqueEnLigne, affiner };
export const photoAttendue = v => { const p = S.belle(v.id), r = S.lire("profil"); return !!(v.photo && !v.net && !(r && r.brut) && (!p || p.v !== v.photo || !p.b && !p.refus)); };
async function embellir(v) {
  const cle = "p-" + v.id, o = await S.image(v.photo), dec = await S.image(v.decoupe), avant = S.lire(cle); if (!o || !dec) throw Object.assign(new Error("image"), { code: 0 });
  const vrai = await lire(o, 1400), piece = await lire(dec, 820); let g = avant && avant.v === v.photo && avant.g || 0;
  /* Deux essais : une photo dont la couleur s'éloigne de la vraie ne sert à rien. */
  for (let n = 0; ; n++, g++) {
    const r = await detourer(await cataloguer(vrai, v.sous, 7 + 14 * g), outils), sur = r.sur && ecart(piece, r.toile) < 24;
    if (sur && CAT[v.cat].prive) { const x = await reconnaitre(surBlanc(r.toile)); if (!x || x.porte) throw Object.assign(new Error("plat"), { quoi: "plat" }); }
    if (!sur && n < 1) continue;
    const w = S.lire(v.id); if (!w || w.photo !== v.photo) return;
    if (!sur) return S.ecrire(cle, { refus: "infidèle", v: v.photo, g });
    const b = await S.garderImage(await enBlob(r.toile)); S.ecrire(cle, { b, v: v.photo, de: "ia", g }); if (avant) S.jeterImages([avant.b]); return;
  }
}

/* ---------- La file ---------- */
export const dAbord = new Set();
const plusTard = new Map(); let enMarche = false, rappel = 0, eveil = null, gel = 0; /* gel : quota atteint, inutile de redemander avant cette heure */
const baseSure = () => { const b = S.lire("base"); return b && !b.refus && b.accord && b.accord.majeure && b.accord.essayage ? b : null; };
/* Pièce par pièce, la plus récente d'abord : sa belle photo, puis son essayage, fait avec elle : un vêtement froissé se lit mal. Ce qu'on vient de toucher passe devant. */
function attendus() {
  const t = Date.now(), b = baseSure();
  return S.lister("v-").flatMap(v => [photoAttendue(v) && { quoi: "photo", v, marque: "p" + v.photo }, b && sorte(v) && etatRendu(v) === "attente" && (!photoAttendue(v) || plusTard.has("p" + v.photo)) && { quoi: "essai", v, marque: v.id + v.version }]).filter(x => x && (plusTard.get(x.marque)?.t || 0) < t)
    .sort((x, y) => dAbord.has(y.v.id) - dAbord.has(x.v.id) || (x.v.envie ? 1 : 0) - (y.v.envie ? 1 : 0) || (y.v.ajout || 0) - (x.v.ajout || 0));
}
const encoreUtile = (v, b) => { const w = S.lire(v.id), c = S.lire("base"); return w && c && w.version === v.version && c.version === b.version; };
function revenir(ms) { clearTimeout(rappel); rappel = setTimeout(lancer, ms); }

async function calculer(v, b) {
  const s = sorte(v), [, essai] = v.version.split("~"), photo = await S.image(b.decoupe), piece = await S.image(S.montree(v));
  if (!photo || !piece) throw Object.assign(new Error("image"), { code: 0 });
  const base = await lire(photo, H); await demander("base", { version: b.version, rvba: pixels(base) });
  suivi.part = 0;
  const vet = await lire(piece, 620), blanc = surBlanc(await lire(piece, 496));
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
  enMarche = true; clearTimeout(rappel); suivi.fait = 0; suivi.pause = "";
  try {
    for (;;) {
      const b = baseSure(), l = attendus(); if (!l.length) break; const { quoi, v, marque } = l[0];
      if (document.visibilityState !== "visible" || !navigator.onLine) break;
      const cle = quoi === "photo" ? "p-" + v.id : S.cleEssai(v.id, b), echec = plusTard.get(marque)?.n || 0;
      Object.assign(suivi, { nom: v.nom, id: v.id, quoi, reste: l.length }); dire(); veiller(l.length > 1);
      try {
        const r = await S.serveur("/reserver", { method: "POST", body: JSON.stringify({ cle, qui: S.conf.appareil }) });
        if (!r.ok) { plusTard.set(marque, { t: Date.now() + 40000, n: echec }); revenir(41000); continue; } /* l'autre téléphone s'en occupe */
        if (quoi === "photo") await embellir(v); else { await calculer(v, b); dAbord.delete(v.id); } suivi.fait++; suivi.pause = ""; plusTard.delete(marque);
      } catch (e) {
        S.serveur("/reserver", { method: "POST", body: JSON.stringify({ cle, qui: S.conf.appareil, rendre: 1 }) }).catch(() => {});
        if (e.refus && ["personne introuvable", "photo non habillée"].includes(e.message)) { S.ecrire("base", { ...S.lire("base"), refus: e.message }); break; }
        if (quoi === "photo" && e.quoi === "plat") S.ecrire(cle, { refus: "plat", v: v.photo });
        else if (e.refus || e.quoi === "plat") noter(v, b, { refus: e.message, v: v.version });
        else if (e.quoi === "quota") { const d = new Date(), z = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1) - d + 60000, m = Math.min(z, 36e5); suivi.pause = "quota"; gel = Date.now() + m - 1000; revenir(m); break; }
        else { plusTard.set(marque, { t: Date.now() + Math.min(9e5, 15000 * 2 ** echec), n: echec + 1 }); suivi.pause = e.quoi === "sature" ? "sature" : echec > 1 ? "panne" : ""; suivi.detail = e.detail || e.message; revenir(16000); }
      }
    }
  } finally { enMarche = false; Object.assign(suivi, { nom: "", id: "", part: 0, reste: suivi.pause ? attendus().length : 0 }); veiller(false); dire(); }
}
let doux = 0; const bientot = () => { clearTimeout(doux); doux = setTimeout(lancer, 700); };
S.bus.addEventListener("change", bientot); addEventListener("online", bientot);
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") bientot(); });
