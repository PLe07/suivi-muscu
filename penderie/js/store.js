/* Données de Penderie.
   Tout ce qui part sur GitHub est chiffré dans le téléphone (AES-256-GCM) : le dépôt privé ne contient que des
   fichiers illisibles sans la clé, qui ne quitte jamais les deux téléphones et l'atelier. */
const API = "https://api.github.com/repos/";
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
export const reglages = Object.assign({ discret: true, ville: null }, json(lsGet(LS_REG), {}));
let docs = json(lsGet(conf.mode === "demo" ? LS_DEMO : LS_DOCS), {});
export let atelier = { couches: {}, decoupes: {}, bases: {}, vu: 0 };
let demo = null;
export const etat = { synchro: "arret", message: "" };

export const lire = id => { const d = docs[id]; return d && !d._x ? d : null; };
export const lister = prefixe => Object.keys(docs).filter(k => k.startsWith(prefixe) && !docs[k]._x).map(k => docs[k]);
export function ecrire(id, data) { docs[id] = { ...data, id, _t: Date.now() }; garder(); dire("change", id); planifier(); return docs[id]; }
export function effacer(id) { if (!docs[id]) return; docs[id] = { _x: 1, _t: Date.now() }; garder(); dire("change", id); planifier(); }
export const role = () => conf.role || "lui";
export function regler(r) { Object.assign(reglages, r); lsSet(LS_REG, JSON.stringify(reglages)); dire("change", "reglages"); }
function garder() { lsSet(conf.mode === "demo" ? LS_DEMO : LS_DOCS, JSON.stringify(docs)); }
function garderConf() { lsSet(LS_CONF, JSON.stringify(conf)); }

/* ---------- Chiffrement ---------- */
const b64 = o => { let s = ""; for (let i = 0; i < o.length; i += 0x8000) s += String.fromCharCode.apply(null, o.subarray(i, i + 0x8000)); return btoa(s); };
const deb64 = s => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), c => c.charCodeAt(0));
const b64url = o => b64(o).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
let cleCrypto = null;
async function cle() { return cleCrypto ||= await crypto.subtle.importKey("raw", deb64(conf.cle), "AES-GCM", false, ["encrypt", "decrypt"]); }
async function chiffrer(octets) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const c = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await cle(), octets));
  const r = new Uint8Array(12 + c.length); r.set(iv); r.set(c, 12); return r;
}
const dechiffrer = async o => new Uint8Array(await crypto.subtle.decrypt({ name: "AES-GCM", iv: o.subarray(0, 12) }, await cle(), o.subarray(12)));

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
    if (!distant.size) await synchro();
    const sha = distant.get("b/" + id);
    if (!sha) return null;
    const brut = await dechiffrer(await lireBlob(sha));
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
export async function garderImage(blob) {
  const id = nouvelId(), o = await blob.arrayBuffer();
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

/* ---------- GitHub ---------- */
let distant = new Map(), derniers = {}, tete = null, etag = null, vuDonnees = null, vuAtelier = null;
async function gh(chemin, opt = {}) {
  const r = await fetch(API + conf.depot + chemin, {
    method: opt.method || "GET", cache: "no-store",
    headers: { Authorization: "Bearer " + conf.jeton, Accept: opt.brut ? "application/vnd.github.raw+json" : "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28", ...(opt.body ? { "Content-Type": "application/json" } : {}), ...(opt.entetes || {}) },
    body: opt.body ? JSON.stringify(opt.body) : undefined
  });
  if (r.status === 304) return { inchange: true };
  if (!r.ok) {
    const attente = Number(r.headers.get("retry-after")) || 0;
    throw Object.assign(new Error("GitHub " + r.status), { code: r.status, attente });
  }
  if (opt.brut) return new Uint8Array(await r.arrayBuffer());
  const j = await r.json(); if (opt.etag) j._etag = r.headers.get("etag"); return j;
}
const lireBlob = sha => gh("/git/blobs/" + sha, { brut: true });
const creerBlob = async o => (await gh("/git/blobs", { method: "POST", body: { content: b64(o), encoding: "base64" } })).sha;

async function relire() {
  const ref = await gh("/git/ref/heads/main", { etag: true, entetes: etag ? { "If-None-Match": etag } : {} });
  if (ref.inchange) return false;
  if (ref.object.sha !== tete) {
    const c = await gh("/git/commits/" + ref.object.sha);
    const a = await gh("/git/trees/" + c.tree.sha + "?recursive=1");
    distant = new Map(a.tree.filter(f => f.type === "blob").map(f => [f.path, f.sha]));
    distant.arbre = c.tree.sha;
    tete = ref.object.sha;
  }
  let neuf = false;
  const sd = distant.get("donnees.enc");
  if (sd && sd !== vuDonnees) {
    derniers = JSON.parse(new TextDecoder().decode(await dechiffrer(await lireBlob(sd)))).docs;
    for (const id in derniers) if (!docs[id] || (derniers[id]._t || 0) > (docs[id]._t || 0)) { docs[id] = derniers[id]; neuf = true; }
    vuDonnees = sd; garder();
  }
  const sa = distant.get("atelier.enc");
  if (sa && sa !== vuAtelier) {
    atelier = Object.assign({ couches: {}, decoupes: {}, bases: {}, vu: 0 }, JSON.parse(new TextDecoder().decode(await dechiffrer(await lireBlob(sa)))));
    vuAtelier = sa; neuf = true;
  }
  etag = ref._etag;
  return neuf;
}
const enAvance = () => Object.keys(docs).some(id => !derniers[id] || (docs[id]._t || 0) > (derniers[id]._t || 0));

async function envoyer() {
  const cles = await idb("attente", "readonly", t => t.getAllKeys());
  const lot = [], supprimer = [];
  for (const id of cles) {
    const a = await idb("attente", "readonly", t => t.get(id));
    if (a.faire === "effacer") supprimer.push(id); else if (lot.length < 16) lot.push([id, a.o]);
  }
  if (!lot.length && !supprimer.length && !enAvance() && !conf.purger) return false;
  const reste = cles.length - lot.length - supprimer.length;
  dire("envoi", { reste: reste + lot.length });
  const arbre = [];
  for (let i = 0; i < lot.length; i += 3)
    await Promise.all(lot.slice(i, i + 3).map(async ([id, o]) => arbre.push({ path: "b/" + id, mode: "100644", type: "blob", sha: await creerBlob(await chiffrer(new Uint8Array(o))) })));
  for (const id of supprimer) if (distant.has("b/" + id)) arbre.push({ path: "b/" + id, mode: "100644", type: "blob", sha: null });
  if (conf.purger && distant.has("atelier.enc")) { arbre.push({ path: "atelier.enc", mode: "100644", type: "blob", sha: null }); vuAtelier = null; }
  const envoi = { docs: { ...docs } };
  const sha = await creerBlob(await chiffrer(new TextEncoder().encode(JSON.stringify(envoi))));
  arbre.push({ path: "donnees.enc", mode: "100644", type: "blob", sha });
  const t = await gh("/git/trees", { method: "POST", body: { base_tree: distant.arbre, tree: arbre } });
  /* Une suppression réécrit l'historique : le fichier effacé ne reste dans aucune ancienne version. */
  const purge = !!conf.purger || supprimer.length > 0;
  const c = await gh("/git/commits", { method: "POST", body: { message: "maj", tree: t.sha, parents: purge ? [] : [tete] } });
  if (purge) {
    const r = await gh("/git/ref/heads/main");
    if (r.object.sha !== tete) throw Object.assign(new Error("décalé"), { code: 422 });
  }
  await gh("/git/refs/heads/main", { method: "PATCH", body: { sha: c.sha, force: purge } });
  tete = c.sha; etag = null; vuDonnees = sha; derniers = envoi.docs; distant.arbre = t.sha;
  for (const a of arbre) a.sha ? distant.set(a.path, a.sha) : distant.delete(a.path);
  if (conf.purger) { delete conf.purger; garderConf(); }
  await idb("attente", "readwrite", s => { for (const [id] of lot) s.delete(id); for (const id of supprimer) s.delete(id); });
  dire("envoi", { reste });
  return reste > 0;
}

let minuterie = 0, enSynchro = null, encore = false;
function planifier(ms = 1200) { if (conf.mode !== "reel") return; clearTimeout(minuterie); minuterie = setTimeout(synchro, ms); }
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
        catch (e) { if ((e.code === 409 || e.code === 422) && essai < 5) { etag = null; continue; } throw e; }
      }
      etatSynchro("ok"); rapatrier();
    } catch (e) {
      if (e.code === 401 || e.code === 404) etatSynchro("refus", "GitHub refuse l'accès : le jeton a expiré ou a changé.");
      else if (e.name === "OperationError") etatSynchro("refus", "La clé de cet appareil n'ouvre pas ce dressing.");
      else { etatSynchro("hors-ligne"); planifier(Math.max(15000, (e.attente || 0) * 1000)); }
    } finally { enSynchro = null; if (encore) { encore = false; planifier(500); } }
  })();
  return enSynchro;
}
/* Une fois à jour, les images arrivent toutes seules : ensuite chaque essayage s'affiche sans attendre, même hors ligne. */
let enRapatriement = false;
async function rapatrier() {
  if (enRapatriement) return; enRapatriement = true;
  try {
    const la = new Set(await idb("images", "readonly", t => t.getAllKeys())), ids = [];
    const b = docs.base && !docs.base._x ? docs.base : null;
    if (b) ids.push(atelier.bases[b.version]?.decoupe || b.decoupe);
    for (const v of lister("v-")) { const c = b && atelier.couches[b.version + "|" + v.id]; ids.push(atelier.decoupes[v.id]?.b || v.decoupe, c?.b, c?.e, c?.r?.b, c?.d); }
    /* Ce qui a disparu du stockage disparaît aussi de ce téléphone : une photo effacée l'est partout. */
    const partir = new Set(await idb("attente", "readonly", t => t.getAllKeys()));
    if (tete) for (const id of la) if (!distant.has("b/" + id) && !partir.has(id)) {
      if (adresses.has(id)) { URL.revokeObjectURL(adresses.get(id)); adresses.delete(id); }
      enCours.delete(id); await idb("images", "readwrite", t => t.delete(id)); dire("oubli", id);
    }
    for (const id of ids) if (id && !la.has(id) && distant.has("b/" + id) && navigator.onLine) await image(id);
  } catch { /* on reprendra à la prochaine synchro */ }
  enRapatriement = false;
}
setInterval(() => { if (document.visibilityState === "visible") synchro(); }, 20000);
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") synchro(); });
addEventListener("online", () => synchro());

/* ---------- Créer, rejoindre, quitter ---------- */
export async function creer({ depot, jeton, role, noms }) {
  Object.assign(conf, { mode: "reel", depot, jeton, role, cle: b64url(crypto.getRandomValues(new Uint8Array(32))) });
  cleCrypto = null; docs = {};
  /* Un dépôt tout neuf est vide (GitHub répond 409) : on y pose un premier fichier. */
  const ref = await gh("/git/ref/heads/main").catch(async e => {
    if (e.code !== 409) throw e;
    await gh("/contents/LISEZMOI.md", { method: "PUT", body: { message: "maj", content: b64(new TextEncoder().encode("Stockage chiffré de Penderie. Ne rien modifier ici à la main.\n")), branch: "main" } });
    return gh("/git/ref/heads/main");
  });
  const c = await gh("/git/commits/" + ref.object.sha);
  const a = await gh("/git/trees/" + c.tree.sha);
  if (a.tree.some(f => f.path === "donnees.enc")) { conf.mode = null; throw Object.assign(new Error("déjà"), { code: "deja" }); }
  garderConf(); ecrire("profil", { noms }); await synchro();
}
/* L'invitation tient dans un seul code : l'adresse du dépôt, le jeton et la clé. Elle vaut un trousseau de clés. */
export const invitation = () => "PEND1." + b64url(new TextEncoder().encode(JSON.stringify({ d: conf.depot, j: conf.jeton, c: conf.cle, r: conf.role === "lui" ? "elle" : "lui" })));
export async function rejoindre(code) {
  const m = /PEND1\.([\w-]+)/.exec(code || "");
  if (!m) throw Object.assign(new Error("code"), { code: "format" });
  let i; try { i = JSON.parse(new TextDecoder().decode(deb64(m[1]))); } catch { throw Object.assign(new Error("code"), { code: "format" }); }
  const avant = { ...conf };
  Object.assign(conf, { mode: "reel", depot: i.d, jeton: i.j, cle: i.c, role: i.r }); cleCrypto = null; docs = {};
  tete = etag = vuDonnees = vuAtelier = null; derniers = {};
  try { await relire(); } catch (e) { for (const k in conf) delete conf[k]; Object.assign(conf, avant); cleCrypto = null; throw e; }
  garderConf(); garder(); dire("change", "*");
}
export async function changerJeton(j) { const avant = conf.jeton; conf.jeton = j; try { await gh("/git/ref/heads/main"); garderConf(); await synchro(); } catch (e) { conf.jeton = avant; throw e; } }
export async function oublierAppareil() {
  for (const k of [LS_CONF, LS_DOCS, LS_DEMO, LS_REG]) lsDel(k);
  await new Promise(ok => { ouvrirBase().then(b => { b.close(); const r = indexedDB.deleteDatabase("penderie"); r.onsuccess = r.onerror = r.onblocked = ok; }, ok); });
}
/* Efface la photo de base et tout ce qui la montre : la photo, les essayages et l'historique du dépôt. */
export async function effacerPhotoBase() {
  const p = lire("base"); const ids = p ? [p.photo, p.decoupe] : [];
  for (const k in atelier.bases) ids.push(atelier.bases[k].decoupe);
  for (const k in atelier.couches) ids.push(atelier.couches[k].b, atelier.couches[k].e, atelier.couches[k].r?.b, atelier.couches[k].d);
  /* Et les anciens essayages que plus rien ne cite : seules les photos de vêtements restent. */
  if (conf.mode === "reel") {
    await synchro();
    const garde = new Set([...lister("v-").flatMap(v => [v.photo, v.decoupe]), ...Object.values(atelier.decoupes).map(d => d.b)]);
    for (const k of distant.keys()) if (k.startsWith("b/") && !garde.has(k.slice(2))) ids.push(k.slice(2));
  }
  effacer("base"); atelier.couches = {}; atelier.bases = {};
  if (conf.mode === "reel") { conf.purger = true; garderConf(); }
  await jeterImages(ids); dire("change", "*"); await synchro();
}
export async function toutEffacer() {
  await synchro();
  const ids = [...distant.keys()].filter(k => k.startsWith("b/")).map(k => k.slice(2));
  const profil = docs.profil;
  for (const k of Object.keys(docs)) docs[k] = { _x: 1, _t: Date.now() };
  if (profil && !profil._x) docs.profil = { noms: profil.noms, id: "profil", _t: Date.now() };
  garder(); atelier = { couches: {}, decoupes: {}, bases: {}, vu: 0 };
  if (conf.mode === "reel") { conf.purger = true; garderConf(); }
  await jeterImages(ids); dire("change", "*"); await synchro();
}

/* ---------- Démonstration ---------- */
export async function lancerDemo() {
  conf.mode = "demo"; conf.role = conf.role || "lui"; garderConf();
  docs = json(lsGet(LS_DEMO), {}); await chargerDemo();
}
async function chargerDemo() {
  demo = await (await fetch("demo/demo.json")).json();
  atelier = demo.atelier;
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
