/* Données de Penderie.
   Le coffre (dossier serveur/, sur le compte Cloudflare gratuit du couple) ne reçoit que des textes chiffrés dans le
   téléphone (AES-256-GCM). La clé ne quitte jamais les deux téléphones. Seul l'essayage envoie une photo en clair, le
   temps d'un calcul ; rien n'en est gardé là-bas. */
const LS_CONF = "penderie.conf", LS_DOCS = "penderie.docs", LS_REG = "penderie.reglages", LS_DEMO = "penderie.demo";
const lsGet = k => { try { return localStorage.getItem(k); } catch { return null; } };
const lsSet = (k, v) => { try { localStorage.setItem(k, v); } catch { /* stockage plein ou bloqué */ } };
const lsDel = k => { try { localStorage.removeItem(k); } catch { /* rien */ } };
const json = (s, d) => { try { return JSON.parse(s) ?? d; } catch { return d; } };

export const bus = new EventTarget();
const dire = (type, detail) => bus.dispatchEvent(new CustomEvent(type, { detail }));
export const nouvelId = () => Array.from(crypto.getRandomValues(new Uint8Array(8)), b => b.toString(16).padStart(2, "0")).join("");

/* ---------- Base locale des images ---------- */
let base = null;
function ouvrirBase() {
  return base ||= new Promise((ok, ko) => {
    const r = indexedDB.open("penderie", 1);
    r.onupgradeneeded = () => { r.result.createObjectStore("images"); r.result.createObjectStore("attente"); };
    r.onsuccess = () => ok(r.result);
    r.onerror = () => { base = null; ko(r.error); };
  });
}
async function idb(table, mode, faire) {
  const b = await ouvrirBase();
  return new Promise((ok, ko) => {
    const t = b.transaction(table, mode), q = faire(t.objectStore(table));
    t.oncomplete = () => ok(q && q.result);
    t.onerror = t.onabort = () => ko(t.error);
  });
}

/* ---------- État ---------- */
export const conf = Object.assign({ mode: null }, json(lsGet(LS_CONF), {}));
if (conf.mode === "reel" && !conf.adresse) { for (const k in conf) delete conf[k]; conf.mode = null; } /* réglage d'une ancienne version */
export const reglages = Object.assign({ discret: true, ville: null }, json(lsGet(LS_REG), {}));
let docs = json(lsGet(conf.mode === "demo" ? LS_DEMO : LS_DOCS), {});
let demo = null;
export const etat = { synchro: "arret", message: "" };

export const lire = id => { const d = docs[id]; return d && !d._x ? d : null; };
export const lister = prefixe => Object.keys(docs).filter(k => k.startsWith(prefixe) && !docs[k]._x).map(k => docs[k]);
export function ecrire(id, data) { docs[id] = { ...data, id, _t: Date.now() }; citees({ [id]: docs[id] }).forEach(i => frais.delete(i)); garder(); dire("change", id); planifier(); return docs[id]; }
export function effacer(id) { if (!docs[id]) return; docs[id] = { _x: 1, _t: Date.now() }; garder(); dire("change", id); planifier(); }
/* L'essayage d'un vêtement sur la photo de base actuelle : { b, e, r, d, x, y, w, h, v } ou { refus, v }. */
export const cleEssai = (v, b = lire("base")) => b ? "c-" + b.version + "|" + v : "";
export const essai = v => { const k = cleEssai(v); return k ? lire(k) : null; };
export const pieces = c => c ? [c.b, c.e, c.r && c.r.b, c.d, c.p].filter(Boolean) : [];
export function jeterEssais(filtre) { const l = Object.keys(docs).filter(k => k.startsWith("c-") && !docs[k]._x && filtre(k)), ids = l.flatMap(k => pieces(docs[k])); l.forEach(effacer); return jeterImages(ids); }
/* La belle photo d'un vêtement, à côté de l'originale : { b, v, de, g } ou { refus, v }. v = la photo dont elle vient. */
export const belle = id => lire("p-" + id);
/* L'image à montrer, et à essayer : la belle, sauf si la vraie a été choisie. */
export const montree = v => { const p = belle(v.id); return p && p.b && v.vue !== "origine" ? p.b : v.decoupe; };
/* Toutes les images que le dressing cite encore. */
function citees(l = docs) {
  const s = new Set();
  for (const k in l) { const d = l[k]; if (d._x) continue; if (k === "base" || k.startsWith("v-")) { s.add(d.photo); s.add(d.decoupe); } else if (k.startsWith("p-")) s.add(d.b); else if (k.startsWith("c-")) pieces(d).forEach(i => s.add(i)); }
  s.delete(undefined); return s;
}
export const role = () => conf.role || "lui";
export function regler(r) { Object.assign(reglages, r); lsSet(LS_REG, JSON.stringify(reglages)); dire("change", "reglages"); }
function garder() { lsSet(conf.mode === "demo" ? LS_DEMO : LS_DOCS, JSON.stringify(docs)); }
function garderConf() { lsSet(LS_CONF, JSON.stringify(conf)); }

/* ---------- Chiffrement ---------- */
const b64 = o => { let s = ""; for (let i = 0; i < o.length; i += 0x8000) s += String.fromCharCode.apply(null, o.subarray(i, i + 0x8000)); return btoa(s); };
export const deb64 = s => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), c => c.charCodeAt(0));
const b64url = o => b64(o).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
let cleCrypto = null;
async function cle() { return cleCrypto ||= await crypto.subtle.importKey("raw", deb64(conf.cle), "AES-GCM", false, ["encrypt", "decrypt"]); }
async function chiffrer(octets) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const c = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await cle(), octets));
  const r = new Uint8Array(12 + c.length); r.set(iv); r.set(c, 12); return r;
}
const dechiffrer = async o => new Uint8Array(await crypto.subtle.decrypt({ name: "AES-GCM", iv: o.subarray(0, 12) }, await cle(), o.subarray(12)));

/* Ce que le coffre connaît de nous : un code tiré de la clé, qui ne permet pas de la retrouver. */
let code = null;
async function acces() {
  if (code && code.pour === conf.cle) return code.c;
  const k = await crypto.subtle.importKey("raw", deb64(conf.cle), "HKDF", false, ["deriveBits"]);
  code = { pour: conf.cle, c: b64url(new Uint8Array(await crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt: new Uint8Array(32), info: new TextEncoder().encode("penderie-acces") }, k, 256))) };
  return code.c;
}
async function tube(o, f) { return new Uint8Array(await new Response(new Blob([o]).stream().pipeThrough(f)).arrayBuffer()); }
async function fermer(o) { const t = new TextEncoder().encode(JSON.stringify(o)); return b64(await chiffrer(typeof CompressionStream === "undefined" ? t : await tube(t, new CompressionStream("gzip")))); }
async function ouvrir(t) { let o = await dechiffrer(deb64(t)); if (o[0] === 0x1f) o = await tube(o, new DecompressionStream("gzip")); return JSON.parse(new TextDecoder().decode(o)); }

/* ---------- Le coffre ---------- */
export async function serveur(chemin, { method = "GET", body, brut = false, delai = 45000, adresse = conf.adresse } = {}) {
  const r = await fetch("https://" + adresse + chemin, { method, body, cache: "no-store", signal: AbortSignal.timeout(delai), headers: conf.cle ? { Authorization: "Bearer " + await acces() } : {} });
  if (!r.ok) { const e = await r.json().catch(() => ({})); throw Object.assign(new Error(e.erreur || "serveur"), { code: r.status, quoi: e.erreur || "", detail: e.detail || "" }); }
  return brut ? r : r.json();
}
const PART = 900000;
/* Les découpes voyagent en deux morceaux, couleur en JPEG et transparence en PNG : dix fois plus léger, sans perte visible. */
const surToile = (w, h) => Object.assign(document.createElement("canvas"), { width: Math.max(1, Math.ceil(w)), height: Math.max(1, Math.ceil(h)) });
const octetsDe = (c, t, q) => new Promise((ok, ko) => c.toBlob(b => b ? b.arrayBuffer().then(a => ok(new Uint8Array(a)), ko) : ko(new Error("image")), t, q));
async function plier(o) {
  if (o[0] !== 0x89 || o.length < 40000) return o;
  const im = await createImageBitmap(new Blob([o], { type: "image/png" })), w = im.width, h = im.height, f = surToile(w, h), x = f.getContext("2d");
  for (const k of [64, 24, 8, 4]) { const t = surToile(w / k, h / k); t.getContext("2d").drawImage(im, 0, 0, t.width, t.height); for (let i = 0; i < 3; i++) x.drawImage(t, 0, 0, w, h); } /* la couleur déborde sous les bords : pas de liseré */
  x.drawImage(im, 0, 0); const c = await octetsDe(f, "image/jpeg", .92);
  x.clearRect(0, 0, w, h); x.drawImage(im, 0, 0); x.globalCompositeOperation = "source-in"; x.fillRect(0, 0, w, h); const a = await octetsDe(f, "image/png"); im.close();
  if (c.length + a.length > o.length * .8) return o;
  const r = new Uint8Array(8 + c.length + a.length); r.set([0x50, 0x44, 0x31, 0]); new DataView(r.buffer).setUint32(4, c.length); r.set(c, 8); r.set(a, 8 + c.length); return r;
}
async function deplier(o) {
  if (o[0] !== 0x50 || o[1] !== 0x44) return o;
  const n = new DataView(o.buffer, o.byteOffset).getUint32(4), [c, a] = await Promise.all([createImageBitmap(new Blob([o.subarray(8, 8 + n)], { type: "image/jpeg" })), createImageBitmap(new Blob([o.subarray(8 + n)], { type: "image/png" }))]);
  const f = surToile(c.width, c.height), x = f.getContext("2d"); x.drawImage(c, 0, 0); x.globalCompositeOperation = "destination-in"; x.drawImage(a, 0, 0); c.close(); a.close(); return octetsDe(f, "image/png");
}
async function deposer(id, o) {
  const t = b64(await chiffrer(await plier(o))), n = Math.ceil(t.length / PART);
  for (let i = 0; i < n; i++) await serveur(`/images/${id}/${i}/${n}`, { method: "PUT", body: t.slice(i * PART, (i + 1) * PART), delai: 90000 });
}
async function retirer(id) {
  const r = await serveur(`/images/${id}/0`, { brut: true, delai: 90000 }), n = +r.headers.get("X-Sur") || 1, t = [await r.text()];
  for (let i = 1; i < n; i++) t.push(await (await serveur(`/images/${id}/${i}`, { brut: true, delai: 90000 })).text());
  return deplier(await dechiffrer(deb64(t.join(""))));
}

/* ---------- Images ---------- */
const enCours = new Map();
export function image(id) {
  if (!id) return Promise.resolve(null);
  if (enCours.has(id)) return enCours.get(id);
  const p = (async () => {
    if (demo && demo.images[id]) { const r = await fetch("demo/" + demo.images[id]); return r.ok ? r.blob() : null; }
    const local = await idb("images", "readonly", t => t.get(id)).catch(() => null);
    if (local) return new Blob([local.o], { type: local.t });
    if (conf.mode !== "reel") return null;
    const brut = await retirer(id);
    const type = brut[0] === 0x89 ? "image/png" : brut[0] === 0xff ? "image/jpeg" : "image/webp";
    await idb("images", "readwrite", t => t.put({ o: brut.buffer, t: type }, id)).catch(() => {});
    return new Blob([brut], { type });
  })().catch(() => null).then(b => { if (!b) enCours.delete(id); return b; });
  enCours.set(id, p);
  p.then(() => setTimeout(() => enCours.delete(id), 4000));
  return p;
}
const adresses = new Map();
export async function adresse(id) {
  if (!id) return "";
  if (adresses.has(id)) return adresses.get(id);
  const b = await image(id);
  if (!b) return "";
  if (!adresses.has(id)) adresses.set(id, URL.createObjectURL(b));
  return adresses.get(id);
}
const frais = new Set(); /* déposées, pas encore citées */
export async function garderImage(blob) {
  const id = nouvelId(), o = await blob.arrayBuffer(); frais.add(id);
  await idb("images", "readwrite", t => t.put({ o, t: blob.type }, id));
  if (conf.mode === "reel") { await idb("attente", "readwrite", t => t.put({ o, faire: "envoyer" }, id)); planifier(); }
  return id;
}
export async function jeterImages(ids) {
  for (const id of ids.filter(Boolean)) {
    if (adresses.has(id)) { URL.revokeObjectURL(adresses.get(id)); adresses.delete(id); }
    enCours.delete(id);
    await idb("images", "readwrite", t => t.delete(id)).catch(() => {});
    if (conf.mode === "reel") await idb("attente", "readwrite", t => t.put({ faire: "effacer" }, id)).catch(() => {});
  }
  planifier();
}

/* ---------- Partage ---------- */
let derniers = {}, version = null;
async function relire() {
  const r = await serveur("/docs?v=" + (version ?? -1));
  if (r.v === version) return false;
  let neuf = false; derniers = r.docs ? (await ouvrir(r.docs)).docs : {};
  for (const id in derniers) if (!docs[id] || (derniers[id]._t || 0) > (docs[id]._t || 0)) { docs[id] = derniers[id]; neuf = true; }
  version = r.v; garder(); return neuf;
}
const enAvance = () => Object.keys(docs).some(id => !derniers[id] || (docs[id]._t || 0) > (derniers[id]._t || 0));
async function envoyer() {
  const cles = await idb("attente", "readonly", t => t.getAllKeys()), lot = [], jeter = [];
  for (const id of cles) { const a = await idb("attente", "readonly", t => t.get(id)); if (!a) continue; if (a.faire === "effacer") jeter.push(id); else if (lot.length < 9) lot.push([id, a.o]); }
  if (!lot.length && !jeter.length && !enAvance() && !conf.purger) return false;
  const reste = cles.length - lot.length - jeter.length; dire("envoi", { reste: reste + lot.length });
  for (let i = 0; i < lot.length; i += 3) await Promise.all(lot.slice(i, i + 3).map(([id, o]) => deposer(id, new Uint8Array(o))));
  if (enAvance()) { const envoi = { ...docs }; version = (await serveur("/docs?v=" + version, { method: "PUT", body: await fermer({ docs: envoi }) })).v; derniers = envoi; }
  if (jeter.length) await serveur("/menage", { method: "POST", body: JSON.stringify({ jeter }) });
  if (conf.purger) { await serveur("/menage", { method: "POST", body: JSON.stringify({ garder: [...citees(), ...cles], tout: conf.purger === "tout" }) }); delete conf.purger; garderConf(); }
  await idb("attente", "readwrite", s => { for (const [id] of lot) s.delete(id); for (const id of jeter) s.delete(id); });
  dire("envoi", { reste }); return reste > 0;
}

let minuterie = 0, enSynchro = null, encore = false;
function planifier(ms = 900) { if (conf.mode !== "reel") return; clearTimeout(minuterie); minuterie = setTimeout(synchro, ms); }
function etatSynchro(s, m = "") { if (etat.synchro !== s || etat.message !== m) { etat.synchro = s; etat.message = m; dire("synchro"); } }
export function synchro() {
  if (conf.mode !== "reel") return Promise.resolve();
  if (enSynchro) { encore = true; return enSynchro; }
  if (!navigator.onLine) { etatSynchro("hors-ligne"); return Promise.resolve(); }
  enSynchro = (async () => {
    etatSynchro("cours");
    try {
      for (let essai = 0; ; essai++) {
        try { if (await relire()) dire("change", "*"); if (!(await envoyer())) break; essai = 0; }
        catch (e) { if (e.code === 409 && essai < 6) continue; throw e; }
      }
      etatSynchro("ok"); rapatrier();
    } catch (e) {
      if (e.code === 401) etatSynchro("refus", "Le coffre ne reconnaît plus ce téléphone. Demande une nouvelle invitation.");
      else if (e.code === 413) etatSynchro("refus", "Le coffre est plein : supprime quelques vêtements.");
      else if (e.name === "OperationError") etatSynchro("refus", "La clé de ce téléphone n'ouvre pas ce dressing.");
      else { etatSynchro("hors-ligne"); planifier(15000); }
    } finally { enSynchro = null; if (encore) { encore = false; planifier(500); } }
  })();
  return enSynchro;
}
/* Une fois à jour, les images arrivent toutes seules : ensuite tout s'affiche sans attendre, même hors ligne.
   Celles que plus rien ne cite s'en vont : une photo effacée l'est sur les deux téléphones. */
let enRapatriement = false;
async function rapatrier() {
  if (enRapatriement) return; enRapatriement = true;
  try {
    const ids = citees(), la = new Set(await idb("images", "readonly", t => t.getAllKeys())), partir = new Set(await idb("attente", "readonly", t => t.getAllKeys()));
    for (const id of la) if (!ids.has(id) && !partir.has(id) && !frais.has(id) && !citees().has(id)) {
      if (adresses.has(id)) { URL.revokeObjectURL(adresses.get(id)); adresses.delete(id); }
      enCours.delete(id); await idb("images", "readwrite", t => t.delete(id)); dire("oubli", id);
    }
    for (const id of ids) if (!la.has(id) && !partir.has(id) && navigator.onLine) await image(id);
    if (Date.now() - (conf.menage || 0) > 3 * 864e5) { conf.menage = Date.now(); garderConf(); await serveur("/menage", { method: "POST", body: JSON.stringify({ garder: [...ids, ...partir, ...frais] }) }); }
  } catch { /* on reprendra à la prochaine synchro */ }
  enRapatriement = false;
}
setInterval(() => { if (document.visibilityState === "visible") synchro(); }, 20000);
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") synchro(); });
addEventListener("online", () => synchro());

/* ---------- Créer, rejoindre, quitter ---------- */
export const lireAdresse = t => (/([a-z0-9-]+(?:\.[a-z0-9-]+)+\.workers\.dev)/i.exec(t || "") || [])[1]?.toLowerCase() || "";
const erreur = code => Object.assign(new Error(code), { code });
export async function creer({ adresse, role, noms }) {
  const ici = lireAdresse(adresse); if (!ici) throw erreur("format");
  /* Cloudflare rate parfois l'installation et laisse une page vide : elle répond, mais sans nous autoriser à la lire. */
  const r = await serveur("/", { adresse: ici }).catch(async e => { throw erreur(e.code ? "autre" : await fetch("https://" + ici + "/", { mode: "no-cors", cache: "no-store", signal: AbortSignal.timeout(8000) }).then(() => "vide", () => "reseau")); });
  if (!r.penderie) throw erreur("autre"); if (r.pris) throw erreur("deja");
  Object.assign(conf, { mode: "reel", adresse: ici, role, appareil: nouvelId(), cle: b64url(crypto.getRandomValues(new Uint8Array(32))) });
  cleCrypto = null; docs = {}; derniers = {}; version = null;
  try { await serveur("/ouvrir", { method: "POST" }); } catch (e) { for (const k in conf) delete conf[k]; conf.mode = null; throw erreur(e.code === 409 ? "deja" : "reseau"); }
  garderConf(); ecrire("profil", { noms }); await synchro();
}
/* L'invitation tient dans un seul code : l'adresse du coffre et la clé. Elle vaut un trousseau de clés. */
export const invitation = () => "PEND2." + b64url(new TextEncoder().encode(JSON.stringify({ a: conf.adresse, c: conf.cle, r: conf.role === "lui" ? "elle" : "lui" })));
export async function rejoindre(texte) {
  const m = /PEND2\.([\w-]+)/.exec(texte || ""); if (!m) throw erreur("format");
  let i; try { i = JSON.parse(new TextDecoder().decode(deb64(m[1]))); } catch { throw erreur("format"); }
  if (lireAdresse(i.a) !== i.a || !i.c) throw erreur("format");
  const avant = { ...conf };
  Object.assign(conf, { mode: "reel", adresse: i.a, cle: i.c, role: i.r, appareil: nouvelId() }); cleCrypto = null; docs = {}; derniers = {}; version = null;
  try { await relire(); } catch (e) { for (const k in conf) delete conf[k]; Object.assign(conf, avant); cleCrypto = null; throw e; }
  garderConf(); garder(); dire("change", "*"); synchro();
}
export async function oublierAppareil() {
  for (const k of [LS_CONF, LS_DOCS, LS_DEMO, LS_REG]) lsDel(k);
  await new Promise(ok => { ouvrirBase().then(b => { b.close(); const r = indexedDB.deleteDatabase("penderie"); r.onsuccess = r.onerror = r.onblocked = ok; }, ok); });
}
/* Efface la photo de base et tout ce qui la montre. */
export async function effacerPhotoBase() {
  const p = lire("base"), ids = p ? [p.photo, p.decoupe] : [];
  effacer("base"); await jeterEssais(() => true);
  if (conf.mode === "reel") { conf.purger ||= "orphelines"; garderConf(); }
  await jeterImages(ids); dire("change", "*"); await synchro();
}
export async function toutEffacer() {
  await synchro(); const ids = [...citees()], profil = lire("profil");
  for (const k of Object.keys(docs)) docs[k] = { _x: 1, _t: Date.now() };
  if (profil) docs.profil = { noms: profil.noms, id: "profil", _t: Date.now() + 1 };
  garder(); if (conf.mode === "reel") { conf.purger = "tout"; garderConf(); }
  await jeterImages(ids); dire("change", "*"); await synchro();
}

/* ---------- Démonstration ---------- */
export async function lancerDemo() {
  conf.mode = "demo"; conf.role = conf.role || "lui"; garderConf();
  docs = json(lsGet(LS_DEMO), {}); await chargerDemo();
}
async function chargerDemo() {
  demo = await (await fetch("demo/demo.json")).json();
  const la = { ...demo.docs }, d = new Date();
  for (const j of demo.jours || []) { const x = new Date(d.getFullYear(), d.getMonth(), d.getDate() + j.dans), k = `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}-${String(x.getDate()).padStart(2, "0")}`; la["j-" + k] = { ...j, date: k }; }
  for (const id in la) if (!docs[id] || docs[id]._t === 1) docs[id] = { ...la[id], id, _t: 1 };
  for (const id in docs) if (docs[id]._t === 1 && !la[id]) delete docs[id];
  garder(); dire("change", "*");
}
export async function quitterDemo() { lsDel(LS_DEMO); lsDel(LS_CONF); demo = null; conf.mode = null; docs = json(lsGet(LS_DOCS), {}); dire("change", "*"); }
export function changerRole(r) { conf.role = r; garderConf(); dire("change", "*"); }
export async function demarrer() {
  if (conf.mode === "demo") await chargerDemo().catch(() => {});
  if (conf.mode === "reel") synchro();
}
