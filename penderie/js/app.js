import { CATEGORIES, CAT, SOUS, ajouterPiece, NEUTRES, cssCouleur, COULEURS, CHALEUR, accorder } from "./catalogue.js";
import * as S from "./store.js";
import * as Sc from "./scene.js";
import * as Im from "./image.js";
import * as Es from "./essayeur.js";
import { lirePrix, lienDe, presse, lireBoutique, photoDe, recherche } from "./boutique.js";
import { I } from "./icones.js";

/* ---------- Petits outils ---------- */
const $ = (q, r = document) => r.querySelector(q), $$ = (q, r = document) => [...r.querySelectorAll(q)];
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const p2 = n => String(n).padStart(2, "0"), cle = d => d.getFullYear() + "-" + p2(d.getMonth() + 1) + "-" + p2(d.getDate());
const plusJours = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n), deCle = k => { const [a, m, j] = k.split("-").map(Number); return new Date(a, m - 1, j); };
const auj = () => cle(new Date());
const maj = s => s.charAt(0).toUpperCase() + s.slice(1);
/* Le premier du mois s'écrit « 1er ». */
function dateFr(d, o) { return d.toLocaleDateString("fr-FR", o).replace(/(^|\s)1(?=\s+\p{L})/u, "$11er"); }
function nomJour(k) { const n = Math.round((deCle(k) - deCle(auj())) / 864e5); return n === 0 ? "Aujourd'hui" : n === 1 ? "Demain" : n === -1 ? "Hier" : maj(dateFr(deCle(k), { weekday: "long", day: "numeric", month: "long" })); }
const autre = r => r === "elle" ? "lui" : "elle";
const nom = r => { const p = S.lire("profil"); return (p && p.noms && p.noms[r]) || (r === "elle" ? "Elle" : "Lui"); };
let minAnnonce; function annoncer(t) { const a = $("#annonce"); a.textContent = t; try { a.hidePopover(); a.showPopover(); } catch { /* vieux Safari */ } a.getBoundingClientRect(); a.classList.add("la"); clearTimeout(minAnnonce); minAnnonce = setTimeout(() => { a.classList.remove("la"); setTimeout(() => { try { a.hidePopover(); } catch { /* rien */ } }, 350); }, 2600); }
const vetements = () => S.lister("v-").sort((a, b) => (b.ajout || 0) - (a.ajout || 0));
const jours = () => S.lister("j-"), looks = () => S.lister("t-").sort((a, b) => (b.ajout || 0) - (a.ajout || 0));
const decoupe = S.montree;
const portesLe = id => jours().filter(j => j.etat === "choisie" && j.date <= auj() && j.items.includes(id)).map(j => j.date).sort();

/* Les images se chargent quand elles approchent de l'écran. */
const guetteur = new IntersectionObserver(es => { for (const e of es) if (e.isIntersecting) { guetteur.unobserve(e.target); remplir(e.target); } }, { rootMargin: "300px" });
async function remplir(i) { const u = await S.adresse(i.dataset.img); if (u) { i.src = u; i.style.opacity = 1; } }
function images(r) { for (const i of $$("img[data-img]:not([src])", r)) { i.style.opacity = 0; guetteur.observe(i); } }
const img = (id, alt = "") => `<img data-img="${esc(id)}" alt="${esc(alt)}" draggable="false">`;

/* ---------- Feuilles ---------- */
function feuille(titre, html, { gauche = "", fermer } = {}) {
  const d = document.createElement("dialog"); d.setAttribute("aria-label", titre);
  d.innerHTML = `<div class="entete"><span>${gauche}</span><h2>${esc(titre)}</h2><button class="rond" data-f aria-label="Fermer">${I.croix}</button></div><div class="contenu">${html}</div>`;
  document.body.append(d);
  const clore = () => { if (!d.open) return; d.style.removeProperty("--tire"); d.classList.remove("tire"); d.close(); };
  d.addEventListener("close", () => { fermer && fermer(); setTimeout(() => d.remove(), 450); });
  d.addEventListener("click", e => { if (e.target === d || e.target.closest("[data-f]")) clore(); });
  const t = $(".entete", d); let y0 = null, dy = 0;
  t.addEventListener("pointerdown", e => { if (e.target.closest("button")) return; y0 = e.clientY; dy = 0; t.setPointerCapture(e.pointerId); d.classList.add("tire"); });
  t.addEventListener("pointermove", e => { if (y0 === null) return; dy = Math.max(0, e.clientY - y0); d.style.setProperty("--tire", dy + "px"); });
  const fin = () => { if (y0 === null) return; y0 = null; d.classList.remove("tire"); if (dy > 110) clore(); else d.style.setProperty("--tire", "0px"); };
  t.addEventListener("pointerup", fin); t.addEventListener("pointercancel", fin);
  d.showModal(); images(d); d.clore = clore; d.corps = $(".contenu", d);
  return d;
}
function confirmer(titre, texte, bouton) {
  return new Promise(ok => {
    let r = false;
    const d = feuille(titre, `<p class="doux">${esc(texte)}</p><button class="danger large" data-ok>${esc(bouton)}</button><button class="leger large" data-f>Annuler</button>`, { fermer: () => ok(r) });
    $("[data-ok]", d).onclick = () => { r = true; d.clore(); };
  });
}

/* ---------- Tenue en cours ---------- */
const T = { items: [], rentre: false, passe: [], cat: "hauts", dressing: "tout", jour: null, fixes: new Set() };
function changerTenue(items, rentre = T.rentre) {
  T.passe.push([T.items, T.rentre]); if (T.passe.length > 40) T.passe.shift();
  T.items = items; T.rentre = rentre; peindre(); majPieces();
}
const basculer = id => { const v = S.lire(id); if (!v) return; T.items.includes(id) ? T.fixes.delete(id) : T.fixes.add(id); if (Sc.etatRendu(v) === "attente") Es.dAbord.add(id); changerTenue(ajouterPiece(T.items, v, S.lire)); };

let tour = 0;
async function peindre() {
  const n = ++tour, corps = $(".scene .corps"); if (!corps) return;
  outils();
  const plat = Sc.aPlat(T.items), zone = $(".plat");
  zone.innerHTML = plat.length ? "<p>À plat</p>" + plat.map(v => `<button data-plat="${v.id}" class="${CAT[v.cat].prive && S.reglages.discret ? "flou" : ""}" aria-label="${esc(v.nom)}, présenté à plat">${img(decoupe(v))}${Sc.etatRendu(v) === "attente" ? '<span class="file"></span>' : ""}</button>`).join("") : "";
  images(zone);
  const toile = await Sc.composer(T.items, T.rentre); if (n !== tour) return;
  const vieux = $$("canvas", corps);
  if (toile) { toile.setAttribute("role", "img"); toile.setAttribute("aria-label", decrire(T.items)); toile.classList.add("sort"); corps.append(toile); toile.getBoundingClientRect(); toile.classList.remove("sort"); }
  setTimeout(() => vieux.forEach(c => c.remove()), toile ? 210 : 0);
  $(".vide-scene").hidden = !!S.lire("base");
}
const decrire = items => { const n = items.map(S.lire).filter(Boolean).map(v => v.nom); return n.length ? "Tenue : " + n.join(", ") : "Aucun vêtement choisi"; };
function outils() {
  const pl = T.items.map(S.lire).filter(Boolean).map(v => (SOUS[v.sous] || {}).place);
  $("[data-a=retour]").hidden = !T.passe.length; $("[data-a=vider]").hidden = !T.items.length; $("[data-a=proposer]").hidden = !T.items.length;
  const r = $("[data-a=rentrer]"); r.hidden = !(pl.includes("haut") && pl.includes("bas")); r.setAttribute("aria-pressed", T.rentre); r.textContent = T.rentre ? "Haut rentré" : "Rentrer le haut";
}

/* ---------- Écran Essayer ---------- */
function tuile(v, choisi) {
  const e = Sc.etatRendu(v);
  return `<button class="piece ${v.sale ? "sale" : ""}" data-v="${v.id}" ${choisi === undefined ? "" : `aria-pressed="${choisi}"`} aria-label="${esc(v.nom)}${v.sale ? ", au sale" : ""}"><span class="cadre">${img(decoupe(v))}${v.envie ? `<span class="envie" title="Envie">${I.coeur}</span>` : ""}</span>${choisi ? `<span class="badge">${I.coche}</span>` : ""}${e === "attente" ? '<span class="file" title="Essayage en préparation"></span>' : ""}<span class="nom">${esc(v.nom)}</span></button>`;
}
function bande() {
  const vs = vetements().filter(v => v.cat === T.cat), b = $("#essayer .bande"), c = CAT[T.cat];
  $("#essayer .puces").innerHTML = CATEGORIES.map(k => `<button class="puce" data-cat="${k.id}" aria-pressed="${k.id === T.cat}">${k.nom}</button>`).join("");
  b.innerHTML = vs.length ? vs.map(v => tuile(v, T.items.includes(v.id))).join("") : `<div class="rien" style="padding:18px 0"><span>Rien dans « ${c.nom} » pour l'instant.</span></div><button class="leger compact" data-a="ajouter" style="align-self:center">Ajouter</button>`;
  images(b); Sc.prechauffer(vs.slice(0, 14));
}
function majPieces() {
  for (const p of $$("#essayer .piece")) {
    const on = T.items.includes(p.dataset.v), avant = p.getAttribute("aria-pressed") === "true";
    if (on === avant) continue; p.setAttribute("aria-pressed", on);
    if (on) p.insertAdjacentHTML("beforeend", `<span class="badge">${I.coche}</span>`); else $(".badge", p)?.remove();
  }
}
function videScene() {
  const el = $(".vide-scene"), elle = S.role() === "elle", b = S.lire("base"), r = b && b.refus; el.hidden = !!b;
  if (r && T.refusVu !== b.version) { T.refusVu = b.version; annoncer(elle ? "Il faut une photo en pied, habillée. Change-la dans Réglages." : "La photo de base ne convient pas, " + nom("elle") + " doit la changer."); }
  el.innerHTML = `<span class="silhouette">${I.personne}</span><h2>${elle ? "Ajoute ta photo" : "Il manque la photo de " + esc(nom("elle"))}</h2><p class="doux">${elle ? "Les vêtements s'afficheront dessus. Toi seule peux l'ajouter, la changer ou l'effacer." : "C'est à " + esc(nom("elle")) + " de l'ajouter, depuis son téléphone. En attendant, compose à plat."}</p>${elle ? '<button class="plein compact" data-a="photo">Choisir une photo</button>' : ""}`;
}

/* ---------- Météo ---------- */
let temps = null;
async function meteo() {
  const v = S.reglages.ville, b = $("[data-a=meteo]"); if (!b) return;
  if (!v) { b.hidden = true; return; }
  try {
    if (!temps || temps.v !== v.nom || Date.now() - temps.t > 18e5) {
      const r = await (await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${v.lat}&longitude=${v.lon}&current=temperature_2m,weather_code&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max&timezone=auto&forecast_days=14`)).json();
      temps = { v: v.nom, t: Date.now(), deg: Math.round(r.current.temperature_2m), code: r.current.weather_code, j: r.daily };
    }
    const c = temps.code, ciel = c >= 95 ? "orage" : c >= 71 && c <= 77 || c === 85 || c === 86 ? "neige" : c >= 51 ? "pluie" : c >= 45 ? "brume" : c >= 2 ? "nuages" : "soleil";
    b.hidden = false; b.innerHTML = `${I.meteo}<span>${temps.deg}° ${ciel}</span>`;
  } catch { b.hidden = true; }
}
/* Le temps qu'il fera ce jour-là ; sans prévision, la saison. */
function climat(k = auj()) {
  const i = temps ? temps.j.time.indexOf(k) : -1;
  if (i >= 0) { const a = temps.j.temperature_2m_min[i], b = temps.j.temperature_2m_max[i]; if (b !== null) return { deg: Math.round(k === auj() ? Math.max(temps.deg, (a + b) / 2) : (a + 2 * b) / 3), pluie: (temps.j.precipitation_probability_max[i] || 0) >= 55, sur: true }; }
  return { deg: [5, 7, 11, 14, 18, 22, 24, 24, 20, 15, 10, 6][deCle(k).getMonth()], pluie: false, sur: false };
}

/* ---------- Au hasard, mais pas n'importe quoi ---------- */
/* Tire des tenues et garde la mieux notée : couleurs, chaleur, pluie, et ce qui n'a pas servi récemment.
   gardes : les pièces choisies à la main, qui restent. evite : ce qui est déjà prévu ces jours-là. */
function inventer({ jour = auj(), gardes = [], evite = new Map(), avant = [] } = {}) {
  const { deg, pluie } = climat(jour), voulu = deg < 11 ? 3 : deg < 20 ? 2 : 1, tenus = gardes.map(S.lire).filter(Boolean), pris = new Set(tenus.map(v => SOUS[v.sous].place));
  const par = {}; for (const v of vetements()) if (!v.sale && !v.envie && !CAT[v.cat].prive) (par[(SOUS[v.sous] || {}).place] ||= []).push(v);
  if (!tenus.length && !(par.haut && par.bas) && !par.robe) return null;
  const libre = p => pris.has(p) || !par[p] ? null : par[p][Math.random() * par[p].length | 0], robeOk = !pris.has("haut") && !pris.has("bas") && !pris.has("maille"); let mieux = null;
  for (let i = 0; i < 90; i++) {
    const c = [];
    if (pris.has("robe") || (robeOk && par.robe && (Math.random() < (deg > 16 ? .4 : .2) || !par.bas))) c.push(libre("robe")); else c.push(libre("haut"), libre("bas"), deg < 17 || !par.haut ? (Math.random() < (deg < 11 ? .8 : .4) ? libre("maille") : null) : null);
    if (deg < 15 || pluie) c.push(libre("manteau")); else if (deg < 20 && Math.random() < .4) c.push(libre("gilet"));
    c.push(libre("chaussures")); if (Math.random() < .5) c.push(libre("sac")); if (deg < 9) c.push(libre("echarpe"));
    const p = [...tenus, ...c.filter(Boolean)], vives = new Set(p.flatMap(v => (v.couleurs || []).slice(0, 1)).filter(k => !NEUTRES.has(k)));
    let n = Math.random() * 2 + p.length * .4 - Math.max(0, vives.size - 1) * 2.4 + (vives.size === 1 ? .8 : 0);
    for (const v of p) {
      if (v.chaleur) n -= Math.abs(v.chaleur - voulu) * (SOUS[v.sous].place === "haut" ? .25 : .9);
      const l = portesLe(v.id).pop(); if (l && (deCle(jour) - deCle(l)) / 864e5 < 4) n -= 1; if (!l) n += .25;
      const deja = evite.get(v.id); if (deja) n -= deja * (["haut", "maille", "robe"].includes(SOUS[v.sous].place) ? 2.6 : SOUS[v.sous].place === "bas" ? 1.3 : .25);
      if (pluie && ["sandales", "ballerines", "talons"].includes(v.sous)) n -= 2; if (pluie && v.sous === "trench") n += 1; if (deg < 12 && v.sous === "sandales") n -= 3;
      if (Sc.etatRendu(v) === "pret") n += .3;
    }
    const k = p.map(v => v.id); if (k.length === avant.length && k.every(x => avant.includes(x))) n -= 5;
    if (!mieux || n > mieux.n) mieux = { n, k };
  }
  return { items: mieux.k, rentre: Math.random() < .35 };
}
function hasard() {
  const gardes = T.items.filter(i => T.fixes.has(i)), t = inventer({ gardes, avant: T.items }); if (!t) return annoncer("Il faut d'abord un haut et un bas, ou une robe");
  if (gardes.length && !T.ditFixes) { T.ditFixes = true; annoncer(gardes.length > 1 ? "Je garde les pièces que tu as choisies" : "Je garde « " + S.lire(gardes[0]).nom + " »"); }
  changerTenue(t.items, t.rentre);
}

/* ---------- Proposer une tenue ---------- */
const vignettes = new Map();
async function vignette(items, rentre) {
  const b = Sc.imageBase(); if (!b || !Sc.portes(items, rentre).length) return null;
  const k = [b.id, rentre, ...Sc.portes(items, rentre).map(v => Sc.couche(v).b)].join();
  if (!vignettes.has(k)) vignettes.set(k, Sc.composer(items, rentre).then(c => c && Sc.versBlob(c, 600)).then(b => b && URL.createObjectURL(b)));
  return vignettes.get(k);
}
const zoneImage = o => `<div class="image" data-vign="${o.id || ""}"></div>`;
async function peindreVignettes(r, trouver) {
  for (const z of $$("[data-vign]", r)) {
    const o = trouver(z.dataset.vign); if (!o) continue;
    const u = await vignette(o.items, o.rentre);
    if (u) z.innerHTML = `<img src="${u}" alt="${esc(decrire(o.items))}">`;
    else { z.innerHTML = `<div class="collage">${o.items.map(S.lire).filter(v => v && !CAT[v.cat].prive).slice(0, 4).map(v => img(decoupe(v))).join("")}</div>`; images(z); }
  }
}
function proposer() {
  const moi = S.role(), jrs = [0, 1, 2].map(n => cle(plusJours(new Date(), n))); let jour = T.jour && T.jour >= auj() ? T.jour : jrs[new Date().getHours() >= 14 ? 1 : 0];
  const d = feuille(moi === "lui" ? "Proposer à " + nom("elle") : "Choisir cette tenue", `
    <div class="apercu studio"><div class="image" data-vign="x" style="position:absolute;inset:10px 0 0"></div></div>
    <div class="champ"><span class="legende">Pour quand ?</span><div class="choix" data-jours></div></div>
    <div class="champ"><label for="mot">Un mot ${moi === "lui" ? "avec" : "pour lui"}</label><textarea id="mot" maxlength="240" placeholder="Facultatif"></textarea></div>
    <p class="info" data-pris hidden></p>
    <button class="plein large" data-ok>${moi === "lui" ? "Proposer" : "Je la mets"}</button><button class="leger large" data-garder>${I.coeur}Garder dans nos tenues</button>`);
  const x = { items: T.items, rentre: T.rentre }; peindreVignettes(d, () => x).then(() => { const i = $(".apercu .image img", d); if (i && !i.closest(".collage")) i.style.cssText = "width:100%;height:100%;max-width:none;max-height:none;object-fit:contain"; });
  const maJours = () => {
    const l = jrs.includes(jour) ? jrs : [...jrs, jour];
    $("[data-jours]", d).innerHTML = l.map(j => `<button class="puce" data-j="${j}" aria-pressed="${j === jour}">${esc(nomJour(j))}</button>`).join("") + `<label class="puce" style="overflow:hidden">Autre jour<input type="date" min="${auj()}" aria-label="Autre jour" style="position:absolute;inset:0;opacity:0;min-height:0;width:100%"></label>`;
    const p = S.lire("j-" + jour), e = $("[data-pris]", d); e.hidden = !p; if (p) e.textContent = `Une tenue est déjà prévue ${nomJour(jour).toLowerCase()}. Celle-ci la remplacera.`;
  };
  maJours();
  d.addEventListener("click", e => { const b = e.target.closest("[data-j]"); if (b) { jour = b.dataset.j; maJours(); } });
  d.addEventListener("change", e => { if (e.target.type === "date" && e.target.value) { jour = e.target.value; maJours(); } });
  $("[data-ok]", d).onclick = () => {
    S.ecrire("j-" + jour, { date: jour, items: T.items, rentre: T.rentre, par: moi, mot: $("#mot", d).value.trim(), etat: moi === "elle" ? "choisie" : "proposee", ajout: Date.now() });
    d.clore(); T.jour = jour; aller("agenda");
    annoncer(moi === "lui" ? "Tenue proposée" : "C'est noté");
    if (moi === "lui" && navigator.share && S.conf.mode === "reel") setTimeout(() => prevenir(jour), 500);
  };
  $("[data-garder]", d).onclick = () => { d.clore(); garderLook(); };
}
function prevenir(jour) {
  const d = feuille("La prévenir ?", `<p class="doux">Elle verra la tenue en ouvrant Penderie. Tu peux aussi lui envoyer un message.</p><button class="plein large" data-ok>${I.partage}Envoyer un message</button><button class="leger large" data-f>Pas maintenant</button>`);
  $("[data-ok]", d).onclick = () => { navigator.share({ text: `Je t'ai choisi une tenue pour ${nomJour(jour).toLowerCase()}. Elle t'attend dans Penderie.`, url: location.href.split("#")[0] }).catch(() => {}); d.clore(); };
}
function garderLook() {
  const d = feuille("Garder cette tenue", `<div class="champ"><label for="nl">Son nom</label><input id="nl" maxlength="40" placeholder="Dimanche tranquille" autocomplete="off"></div><button class="plein large" data-ok>Garder</button>`);
  $("[data-ok]", d).onclick = () => { S.ecrire("t-" + S.nouvelId(), { nom: $("#nl", d).value.trim() || "Tenue du " + dateFr(new Date(), { day: "numeric", month: "long" }), items: T.items, rentre: T.rentre, par: S.role(), ajout: Date.now() }); d.clore(); annoncer("Tenue gardée"); };
}

/* ---------- Écran Dressing ---------- */
function dressing() {
  const tout = vetements(), envies = tout.filter(v => v.envie), lesEnvies = T.dressing === "envies", tous = lesEnvies ? envies : tout.filter(v => !v.envie), r = $("#dressing"), y = r.scrollTop;
  const cache = c => T.dressing === "tout" && c.prive && S.reglages.discret;
  const compte = id => tous.filter(v => v.cat === id).length;
  const vus = CATEGORIES.filter(c => T.dressing === "tout" || lesEnvies ? !cache(c) : c.id === T.dressing);
  let h = `<div class="titre"><h1>Dressing</h1>${tout.length ? `<button class="rond" data-a="bilan" aria-label="Bilan du dressing">${I.barres}</button>` : ""}<button class="rond" data-a="reglages" aria-label="Réglages">${I.personne}</button><button class="rond fort" data-a="ajouter" aria-label="Ajouter des vêtements">${I.plus}</button></div>
    <div class="collant"><div class="puces"><button class="puce" data-d="tout" aria-pressed="${T.dressing === "tout"}">Tout</button><button class="puce" data-d="envies" aria-pressed="${lesEnvies}">${I.coeur}Envies${envies.length ? ` <span style="opacity:.65">${envies.length}</span>` : ""}</button>${CATEGORIES.map(c => `<button class="puce" data-d="${c.id}" aria-pressed="${T.dressing === c.id}">${c.prive ? I.cadenas : ""}${c.nom}${compte(c.id) ? ` <span style="opacity:.65">${compte(c.id)}</span>` : ""}</button>`).join("")}</div></div>`;
  const la = T.dressing === "tout" || lesEnvies ? tous : tous.filter(v => v.cat === T.dressing), somme = total(la), sans = la.filter(v => v.prix == null).length;
  if (la.length) h += `<button class="somme" data-a="depenses"><span class="etire">${somme ? `<b>${exact(somme)}</b> ${lesEnvies ? "d'envies" : la.length > 1 ? "dépensés" : "dépensé"}` : "<b>Combien ça fait ?</b>"}<small>${la.length} pièce${la.length > 1 ? "s" : ""}${sans === la.length ? ", ajoute les prix" : sans ? `, ${sans} sans prix` : ""}</small></span>${I.chevron}</button>`;
  let vide = true;
  for (const c of vus) {
    const g = tous.filter(v => v.cat === c.id); if (!g.length) continue; vide = false;
    if (T.dressing === "tout" || lesEnvies) h += `<section class="groupe"><div><h2>${c.nom}</h2><span class="petit">${g.length}</span></div><div class="grille">${g.map(v => tuile(v)).join("")}</div></section>`;
    else for (const s of c.sous) { const l = g.filter(v => v.sous === s.id); if (l.length) h += `<section class="groupe"><div><h2>${s.nom}</h2><span class="petit">${l.length}</span></div><div class="grille">${l.map(v => tuile(v)).join("")}</div></section>`; }
  }
  if (vide) h += `<div class="accueil-vide" style="margin-top:8px">${I.cintre}<h2>${lesEnvies ? "Essayer avant d'acheter" : T.dressing === "tout" ? "Le dressing est vide" : "Rien ici pour l'instant"}</h2><p class="doux">${lesEnvies ? "Une capture d'écran d'une boutique suffit : la pièce s'essaie sur la photo, avec le reste du dressing." : "Pose chaque vêtement à plat sur un fond uni, prends-le en photo de face. Tu peux en ajouter plusieurs d'un coup."}</p><button class="plein" data-a="ajouter">${I.photo}Ajouter des photos</button></div>`;
  r.innerHTML = h; images(r); r.scrollTop = y;
}
const optionsSous = s => `<option value="" ${s ? "" : "selected"} disabled>Choisir la catégorie</option>` + CATEGORIES.map(c => `<optgroup label="${c.nom}">${c.sous.map(o => `<option value="${o.id}" ${o.id === s ? "selected" : ""}>${o.nom}</option>`).join("")}</optgroup>`).join("");
const pastilles = cs => (cs || []).map(c => `<span class="pastille" style="background:${cssCouleur(c)}" title="${c}"></span>`).join("");

function choisirPhotos(plusieurs, faire) { const i = document.createElement("input"); i.type = "file"; i.accept = "image/*"; i.multiple = plusieurs; i.hidden = true; i.onchange = () => { const f = [...i.files]; i.remove(); f.length && faire(f); }; i.oncancel = () => i.remove(); document.body.append(i); i.click(); }
function ajouter(cat) {
  if (S.conf.mode === "demo") return annoncer("La démo ne prend pas de photos");
  const d = feuille("Ajouter", `<div class="liste"><button class="ligne" data-photos>${I.photo}<span class="etire">Prendre ou choisir des photos<small>Bien en entier, à plat ou sur un cintre</small></span>${I.chevron}</button><button class="ligne" data-boutique>${I.sac}<span class="etire">Depuis une boutique<small>Colle la photo ou le lien du produit</small></span>${I.chevron}</button></div><p class="petit">Astuce : photographie aussi l'étiquette du prix, juste après le vêtement. La marque, la référence et le prix se remplissent tout seuls.</p>`);
  $("[data-photos]", d).onclick = () => { choisirPhotos(true, l => { d.clore(); ranger(cat, l.map(f => ({ f }))); }); };
  $("[data-boutique]", d).onclick = () => { d.clore(); depuisBoutique(x => ranger(cat, [{ f: x.photo, infos: x.infos, net: true }])); };
}
/* Coller une photo ou un lien copiés ailleurs. Une page de boutique donne aussi le nom, la marque, la référence et le prix. */
function depuisBoutique(faire, mots = []) {
  const chercher = mots.filter(Boolean).length ? `<a class="leger large" href="${esc(recherche(...mots))}" target="_blank" rel="noopener">Chercher « ${esc(mots.filter(Boolean).join(" "))} »</a>` : "";
  const d = feuille("Depuis une boutique", `<p class="doux">Sur le site de la marque, copie la photo où le vêtement est seul, ou le lien de la page. Puis reviens ici.</p>${chercher}<button class="plein large" data-coller>Coller</button><div class="champ"><label for="li">Ou colle le lien ici</label><input id="li" type="url" inputmode="url" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" placeholder="https://" enterkeyhint="go"></div><p class="alerte" hidden></p><div data-choix></div>`);
  const a = $(".alerte", d), b = $("[data-coller]", d), z = $("[data-choix]", d), liens = []; let tour = 0;
  const dire = t => { a.hidden = !t; a.textContent = t; }, occupe = t => { b.disabled = !!t; b.textContent = t || "Coller"; };
  const rendre = (photo, infos = {}) => { d.clore(); faire({ photo, infos }); };
  const ouvrir = async lien => {
    const moi = ++tour; dire(""); z.innerHTML = ""; occupe("Lecture de la page…");
    try {
      const { images: l, infos } = await lireBoutique(lien); if (moi !== tour) return; if (!l.length) throw new Error("vide");
      const vues = (await Promise.all(l.map(u => photoDe(u).catch(() => null)))).filter(x => x && x.type.startsWith("image/")); if (moi !== tour || !d.open) return; if (!vues.length) throw new Error("vide");
      if (vues.length === 1) return rendre(vues[0], infos);
      z.innerHTML = `<div class="champ"><span class="legende">${esc(infos.nom || "Le produit")}${infos.prix ? ", " + exact(infos.prix) : ""}</span><p class="petit">Touche la photo où le vêtement est seul.</p><div class="choixphotos">${vues.map((v, i) => { liens[i] = URL.createObjectURL(v); return `<button data-n="${i}" aria-label="Photo ${i + 1}"><img src="${liens[i]}" alt=""></button>`; }).join("")}</div></div>`;
      z.onclick = e => { const n = e.target.closest("[data-n]"); if (n) rendre(vues[n.dataset.n], infos); }; z.scrollIntoView({ block: "nearest", behavior: "smooth" });
    } catch (e) { if (moi === tour) dire(e.quoi === "acces" || !navigator.onLine ? "Pas de réseau. Réessaie." : "Cette boutique ne laisse pas lire sa page. Appuie longtemps sur la photo du produit, choisis « Copier », puis touche Coller."); }
    finally { if (moi === tour) occupe(""); }
  };
  b.onclick = async () => { dire(""); try { const p = await presse(); if (p.image) rendre(p.image); else if (p.lien) { $("#li", d).value = p.lien; ouvrir(p.lien); } else dire("Rien à coller : copie d'abord une photo ou un lien."); } catch { dire("Le téléphone refuse la lecture. Appuie longtemps dans la case du dessous, puis « Coller »."); $("#li", d).focus(); } };
  const li = $("#li", d); li.onpaste = e => { const f = [...e.clipboardData.files].find(f => f.type.startsWith("image/")), u = lienDe(e.clipboardData.getData("text")); if (f) { e.preventDefault(); rendre(f); } else if (u) { e.preventDefault(); li.value = u; ouvrir(u); } };
  li.onkeydown = e => { if (e.key === "Enter" && lienDe(li.value)) ouvrir(lienDe(li.value)); };
  d.addEventListener("close", () => { tour++; liens.forEach(u => URL.revokeObjectURL(u)); });
}
/* Ce que l'étiquette ou la boutique apprend, sans jamais écraser ce qui a été écrit à la main. */
const completer = (v, x = {}) => ({ prix: v.prix ?? x.prix ?? null, ou: v.ou || x.marque || "", ref: v.ref || x.reference || "", taille: v.taille || x.taille || "", lien: v.lien || x.lien || "" });
const resume = x => [x.ou, x.ref && "réf. " + x.ref, x.taille && "taille " + x.taille].filter(Boolean).join(", ");
function ranger(cat, entrees) {
  const defaut = CAT[cat] && CAT[cat].sous.length === 1 ? CAT[cat].sous[0].id : "";
  const lot = entrees.map((e, i) => ({ ...e, i, sous: defaut, infos: completer({}, e.infos), nom: e.infos && e.infos.nom || "" })); let ferme = false, envie = cat === "envies";
  const d = feuille(lot.length > 1 ? lot.length + " vêtements" : "Nouveau vêtement", `${lot.length > 1 ? `<div class="champ"><label for="tous">La même catégorie pour tous</label><select id="tous">${optionsSous("")}</select></div>` : ""}<div class="lot">${lot.map(l => `<div class="item" data-i="${l.i}"><div class="vign cours"></div><div class="saisie"><select aria-label="Catégorie">${optionsSous(l.sous)}</select><input data-prix inputmode="decimal" maxlength="9" autocomplete="off" placeholder="Prix, en euros" aria-label="Prix"><p class="petit" data-infos hidden></p><p class="avis" hidden></p></div><button class="rond" data-ote aria-label="Retirer">${I.croix}</button></div>`).join("")}</div><div class="liste"><button class="ligne" role="switch" aria-checked="${envie}" data-envie>${I.coeur}<span class="etire">Pas encore acheté<small>À essayer d'abord, dans tes envies</small></span><span class="inter"></span></button></div><button class="plein large" data-ok disabled>Ajouter</button>`, { fermer: () => { ferme = true; lot.forEach(l => l.u && URL.revokeObjectURL(l.u)); } });
  const reste = () => lot.filter(l => !l.ote), rangee = l => $(`[data-i="${l.i}"]`, d);
  const pret = () => { const a = reste(); $("[data-ok]", d).disabled = !a.length || a.some(l => !l.toile || !l.sous || l.attend); };
  const montrer = l => { const it = rangee(l); if (!it) return; const p = $("[data-prix]", it), t = $("[data-infos]", it), m = resume(l.infos); if (l.infos.prix != null && document.activeElement !== p) p.value = prixEcrit(l.infos.prix); t.hidden = !m; t.textContent = m; };
  const avis = (l, t) => { const it = rangee(l), a = it && $(".avis", it); if (a) { a.hidden = !t; a.textContent = t; } };
  const oter = l => { l.ote = true; rangee(l)?.remove(); $("h2", d).textContent = reste().length > 1 ? reste().length + " vêtements" : "Nouveau vêtement"; if (lot.every(x => x.ote)) d.clore(); pret(); };
  const poserVignette = async l => { const it = rangee(l); if (!it) return; l.u && URL.revokeObjectURL(l.u); l.u = URL.createObjectURL(await Im.enBlob(l.toile)); $(".vign", it).innerHTML = `<img src="${l.u}" alt="">`; };
  lot.forEach(montrer);
  d.addEventListener("change", e => {
    if (e.target.id === "tous") { lot.forEach(l => l.sous = e.target.value); $$(".lot select", d).forEach(s => s.value = e.target.value); return pret(); }
    const it = e.target.closest("[data-i]"), l = it && lot[it.dataset.i]; if (!l) return;
    if ("prix" in e.target.dataset) { l.infos.prix = lirePrix(e.target.value); e.target.value = l.infos.prix == null ? "" : prixEcrit(l.infos.prix); } else { l.sous = e.target.value; l.main = true; } pret();
  });
  d.addEventListener("click", e => { const b = e.target.closest("[data-ote]"); if (b) oter(lot[b.closest("[data-i]").dataset.i]); const v = e.target.closest("[data-envie]"); if (v) v.setAttribute("aria-checked", envie = !envie); });
  $("[data-ok]", d).onclick = async e => {
    document.activeElement?.blur(); const a = reste(); e.target.disabled = true; e.target.textContent = "Un instant…";
    try {
      for (const l of a) {
        const s = SOUS[l.sous], id = "v-" + S.nouvelId(), k = l.couleurs[0];
        const photo = await S.garderImage(await Im.enBlob(l.photo, "image/jpeg", .86)), dec = await S.garderImage(await Im.enBlob(l.toile));
        S.ecrire(id, { nom: l.nom || l.vu && l.vu.type === l.sous && l.vu.nom || s.nom.split(",")[0] + (k ? " " + accorder(k, s.g) : ""), cat: s.cat, sous: l.sous, couleurs: l.couleurs, photo, decoupe: dec, version: dec, chaleur: l.vu && l.vu.chaleur || (["manteaux"].includes(s.cat) || ["pull", "sweat"].includes(l.sous) ? 3 : 2), ...l.infos, ajout: Date.now(), par: S.role(), ...(l.net ? { net: true } : {}), ...(envie ? { envie: true } : {}) });
      }
      T.dressing = envie ? "envies" : a.length === 1 || new Set(a.map(l => SOUS[l.sous].cat)).size === 1 ? SOUS[a[0].sous].cat : "tout"; T.cat = SOUS[a[0].sous].cat;
      d.clore(); aller("dressing"); annoncer(a.length > 1 ? a.length + " vêtements ajoutés" : "Vêtement ajouté"); Es.lancer();
    } catch { e.target.disabled = false; e.target.textContent = "Réessayer"; annoncer("L'enregistrement a échoué"); }
  };
  /* Une photo d'étiquette rejoint le vêtement photographié juste avant, sinon le suivant. */
  const rattacher = (l, x) => {
    const c = lot.filter(o => !o.ote && o !== l && !o.etiquette), cible = c.filter(o => o.i < l.i).pop() || c[0]; l.etiquette = true;
    if (!cible) return avis(l, "C'est une étiquette : ajoute aussi la photo du vêtement.");
    cible.infos = completer(cible.infos, x); montrer(cible); oter(l);
  };
  /* Quelqu'un porte la pièce sur la photo : on la reproduit seule. Un dessous porté n'est jamais repris. */
  const isoler = async (l, x) => {
    if (x.intime) { l.toile = null; l.attend = true; avis(l, "Photographie cette pièce seule, à plat, sans personne."); return pret(); }
    l.attend = true; pret(); $(".vign", rangee(l))?.classList.add("cours");
    try { const r = await Im.detourer(await Es.cataloguer(l.photo, l.sous || x.type), Es); if (r.sur) { l.toile = r.toile; l.couleurs = Im.lireCouleurs(r.toile); l.net = true; await poserVignette(l); avis(l, ""); } else throw 0; }
    catch { avis(l, "Quelqu'un porte ce vêtement : une photo à plat donnera mieux."); }
    l.attend = false; $(".vign", rangee(l))?.classList.remove("cours"); pret();
  };
  (async () => {
    for (const l of lot) {
      if (ferme) return; if (l.ote || !rangee(l)) continue;
      try {
        l.photo = await Im.lirePhoto(l.f, 1400);
        const devine = Es.reconnaitre(l.photo), decoupage = (async () => {
          let r; try { r = await Im.detourer(l.photo, Es); } catch { r = { toile: l.photo, sur: false }; }
          if (r.part === 0) r = { toile: l.photo, sur: false };
          if (l.ote) return; l.toile = r.toile; l.couleurs = Im.lireCouleurs(r.toile); await poserVignette(l); if (!r.sur) avis(l, "Contour incertain : un fond uni aide."); else if (r.coupe && !l.net) avis(l, "Il en manque un bout : recule un peu pour le prendre en entier.");
        })();
        devine.then(async x => {
          if (!x || l.ote || ferme) return; if (x.type === "etiquette") return rattacher(l, x);
          l.vu = x; if (x.marque && !l.infos.ou) { l.infos.ou = x.marque; montrer(l); }
          if (!l.main) { l.sous = x.type; const q = $("select", rangee(l)); if (q) q.value = x.type; }
          if (x.porte) { l.attend = true; pret(); await decoupage.catch(() => {}); if (!l.ote && !ferme) await isoler(l, x); } else pret();
        });
        await decoupage;
      } catch { avis(l, "Photo illisible, retire-la."); }
      if (!l.attend) $(".vign", rangee(l) || d)?.classList.remove("cours"); pret();
    }
  })();
}
function fiche(id) {
  const v = S.lire(id); if (!v) return;
  const p = portesLe(id), e = Sc.etatRendu(v), demo = S.conf.mode === "demo";
  const rendu = { pret: "Se voit sur la photo", attente: "Essayage en préparation", plat: "Présenté à plat, à côté de la tenue", "sans-photo": "En attente de la photo de base" }[e];
  const d = feuille(v.nom, `
    <div class="apercu">${img(decoupe(v), v.nom)}</div>
    <div data-vues></div>
    <div class="champ"><label for="fn">Nom</label><input id="fn" maxlength="40" value="${esc(v.nom)}" autocomplete="off"></div>
    <div class="champ"><label for="fs">Catégorie</label><select id="fs">${optionsSous(v.sous)}</select></div>
    <div class="champ"><span class="legende">Couleurs</span><div class="choix" data-couleurs></div></div>
    <div class="deux"><div class="champ"><label for="fp">Prix</label><input id="fp" inputmode="decimal" maxlength="9" placeholder="En euros" autocomplete="off"></div><div class="champ"><label for="fo">Marque</label><input id="fo" maxlength="60" placeholder="Facultatif" autocomplete="off"></div><div class="champ"><label for="fr">Référence</label><input id="fr" maxlength="40" placeholder="Sur l'étiquette" autocomplete="off" autocapitalize="characters" autocorrect="off" spellcheck="false"></div><div class="champ"><label for="ft">Taille</label><input id="ft" maxlength="12" placeholder="Facultatif" autocomplete="off"></div></div>
    <div class="liste">${demo ? "" : `<button class="ligne" data-etiquette>${I.photo}<span class="etire">Lire l'étiquette<small>Marque, référence et prix se remplissent seuls</small></span>${I.chevron}</button><button class="ligne" data-site>${I.sac}<span class="etire">Mettre la photo de la boutique<small>Colle la photo ou le lien du produit</small></span>${I.chevron}</button>`}${/^https:/.test(v.lien || "") ? `<a class="ligne" href="${esc(v.lien)}" target="_blank" rel="noopener">${I.oeil}<span class="etire">Voir le produit en boutique</span>${I.chevron}</a>` : ""}</div>
    <div class="champ"><span class="legende">Chaleur</span><div class="segments">${CHALEUR.map((c, i) => `<button data-ch="${i + 1}" aria-pressed="${v.chaleur === i + 1}">${c}</button>`).join("")}</div></div>
    <div class="liste">${v.envie ? `<button class="ligne" data-achete>${I.coche}<span class="etire">Je l'ai acheté<small>Passe des envies au dressing</small></span></button>` : `<button class="ligne" role="switch" aria-checked="${!!v.sale}" data-sale>${I.goutte}<span class="etire">Au sale</span><span class="inter"></span></button>
      <div class="ligne">${I.calendrier}<span class="etire">${p.length ? `Porté ${p.length} fois${v.prix ? ", soit " + euros(v.prix / p.length) + " la fois" : ""}<small>Dernière fois : ${esc(nomJour(p[p.length - 1]).toLowerCase())}</small>` : "Jamais porté ici"}</span></div>`}
      <div class="ligne">${I.oeil}<span class="etire">${rendu}</span></div>
      ${!demo && e === "pret" ? `<button class="ligne" data-refaire>${I.hasard}<span class="etire">Refaire l'essayage<small>Si le rendu n'est pas fidèle</small></span></button>` : ""}
      ${demo ? "" : `<button class="ligne" data-retouche>${I.crayon}<span class="etire">Retoucher le détourage</span>${I.chevron}</button>`}</div>
    <button class="plein large" data-essai>Essayer</button><button class="danger large" data-suppr>${I.corbeille}Supprimer</button>`);
  const couleurs = () => { const c = S.lire(id).couleurs || []; $("[data-couleurs]", d).innerHTML = c.map(k => `<button class="puce" data-c="${k}" aria-label="Retirer ${k}"><span class="pastille" style="background:${cssCouleur(k)}"></span>${k}</button>`).join("") + `<label class="puce" style="overflow:hidden">${I.plus}Couleur<select aria-label="Ajouter une couleur" data-plusc style="position:absolute;inset:0;opacity:0;min-height:0"><option></option>${COULEURS.map(k => `<option>${k[0]}</option>`).join("")}</select></label>`; };
  couleurs(); const modif = o => S.ecrire(id, { ...S.lire(id), ...o });
  const champs = () => { const w = S.lire(id); for (const [q, t] of [["#fp", w.prix == null ? "" : prixEcrit(w.prix)], ["#fo", w.ou || ""], ["#fr", w.ref || ""], ["#ft", w.taille || ""]]) $(q, d).value = t; };
  /* La belle photo et la sienne, au choix. */
  const vues = () => {
    const w = S.lire(id), p = S.belle(id), z = $("[data-vues]", d); if (!w) return; const i = $(".apercu img", d), n = decoupe(w); if (i.dataset.img !== n) { i.dataset.img = n; i.removeAttribute("src"); images(d); }
    z.innerHTML = p && p.b ? `<div class="segments"><button data-vue="belle" aria-pressed="${w.vue !== "origine"}">${p.de === "site" ? "Boutique" : "Catalogue"}</button><button data-vue="origine" aria-pressed="${w.vue === "origine"}">Ma photo</button></div>${p.de === "ia" && w.vue !== "origine" ? '<button class="lien" data-rebelle>Pas fidèle ? Refaire cette photo</button>' : ""}` : !demo && Es.photoAttendue(w) ? '<p class="petit centre">La photo de catalogue se prépare.</p>' : "";
  };
  champs(); vues(); const suivre = () => { if (S.lire(id)) vues(); }; S.bus.addEventListener("change", suivre); d.addEventListener("close", () => S.bus.removeEventListener("change", suivre));
  d.addEventListener("click", async ev => {
    const b = ev.target.closest("button"); if (!b) return;
    if (b.dataset.ch) { modif({ chaleur: +b.dataset.ch }); $$("[data-ch]", d).forEach(x => x.setAttribute("aria-pressed", x === b)); }
    if (b.dataset.c) { modif({ couleurs: S.lire(id).couleurs.filter(k => k !== b.dataset.c) }); couleurs(); }
    if ("sale" in b.dataset) { const s = !S.lire(id).sale; modif({ sale: s }); b.setAttribute("aria-checked", s); }
    if ("essai" in b.dataset) { d.clore(); T.cat = S.lire(id).cat; if (!T.items.includes(id)) basculer(id); aller("essayer"); }
    if ("refaire" in b.dataset) { modif({ version: relance(S.lire(id)) }); d.clore(); Es.dAbord.add(id); annoncer("Nouvel essayage en préparation"); }
    if (b.dataset.vue) { modif({ vue: b.dataset.vue }); vues(); }
    if ("rebelle" in b.dataset) { const p = S.belle(id); S.ecrire("p-" + id, { v: p.v, g: (p.g || 0) + 1 }); S.jeterImages([p.b]); modif({ version: relance(S.lire(id)) }); Es.lancer(); vues(); annoncer("Nouvelle photo en préparation"); }
    if ("etiquette" in b.dataset) choisirPhotos(false, async ([f]) => { const t = $(".etire", b), avant = t.innerHTML; b.disabled = true; t.textContent = "Lecture…"; const x = await Im.lirePhoto(f, 1400).then(Es.reconnaitre).catch(() => null); b.disabled = false; t.innerHTML = avant; if (!S.lire(id)) return; if (x && x.type === "etiquette" && (x.prix || x.marque || x.reference || x.taille)) { modif(completer(S.lire(id), x)); champs(); annoncer("Étiquette lue"); } else annoncer("Étiquette illisible, essaie de plus près"); });
    if ("site" in b.dataset) { const w = S.lire(id); d.clore(); depuisBoutique(x => photoBoutique(id, x), [w.ou, w.ref || w.nom]); }
    if ("retouche" in b.dataset) { d.clore(); retoucher(id); }
    if ("achete" in b.dataset) { modif({ envie: false }); d.clore(); annoncer("Rangé dans le dressing"); }
    if ("suppr" in b.dataset && await confirmer("Supprimer ce vêtement ?", "Il disparaît du dressing, de vos deux téléphones et du coffre. Les tenues déjà prévues le perdent aussi.", "Supprimer")) {
      const w = S.lire(id);
      d.clore(); T.items = T.items.filter(i => i !== id); T.fixes.delete(id); S.effacer(id); S.jeterEssais(k => k.endsWith("|" + id)); const p = S.belle(id); S.effacer("p-" + id); S.jeterImages([w.photo, w.decoupe, p && p.b]); annoncer("Vêtement supprimé");
    }
  });
  d.addEventListener("change", ev => {
    if (ev.target.id === "fn" && ev.target.value.trim()) modif({ nom: ev.target.value.trim() });
    if (ev.target.id === "fp") { modif({ prix: lirePrix(ev.target.value) }); champs(); }
    if (ev.target.id === "fr") modif({ ref: ev.target.value.trim() }); if (ev.target.id === "ft") modif({ taille: ev.target.value.trim() });
    if (ev.target.id === "fo") modif({ ou: ev.target.value.trim() });
    if (ev.target.id === "fs") { const s = SOUS[ev.target.value]; modif({ sous: s.id, cat: s.cat, version: (S.lire(id).decoupe || "") + "." + s.id }); Es.lancer(); }
    if ("plusc" in ev.target.dataset && ev.target.value) { modif({ couleurs: [...new Set([...(S.lire(id).couleurs || []), ev.target.value])] }); couleurs(); }
  });
}
/* Changer la version d'une pièce fait recommencer son essayage. */
const relance = v => { const [r, n] = v.version.split("~"); return r + "~" + (+(n || 0) + 1); };
/* La photo officielle remplace celle qu'on montre et qu'on essaie ; la vraie reste gardée. */
async function photoBoutique(id, { photo, infos }) {
  annoncer("Photo en préparation…");
  try {
    const c = await Im.lirePhoto(photo, 1400), r = await Im.detourer(c, Es), v = S.lire(id); if (!v) return; if (r.part === 0) throw 0;
    const b = await S.garderImage(await Im.enBlob(r.toile)), p = S.belle(id); S.ecrire("p-" + id, { b, v: v.photo, de: "site" }); S.jeterImages([p && p.b]);
    S.ecrire(id, { ...v, ...completer(v, infos), vue: "belle", version: relance(v) }); Es.lancer(); annoncer("Photo de la boutique posée"); fiche(id);
  } catch { annoncer("Cette photo ne passe pas, essaies-en une autre"); }
}
/* Gommer ou rétablir le contour au doigt. */
async function retoucher(id) {
  const v = S.lire(id), b = await S.image(decoupe(v)); if (!b) return annoncer("Image pas encore reçue");
  const i = await createImageBitmap(b), c = Im.toile(i.width, i.height), x = c.getContext("2d"), pas = []; x.drawImage(i, 0, 0);
  const d = feuille("Retoucher", `<div class="apercu" style="height:52dvh"></div><div class="champ"><label for="ep">Taille de la gomme</label><input id="ep" type="range" min="8" max="90" value="34" style="padding:0;accent-color:var(--teinte)"></div><div class="deux"><button class="leger" data-an disabled>${I.retour}Annuler</button><button class="plein" data-ok>Enregistrer</button></div><p class="petit">Passe le doigt sur ce qui dépasse pour l'effacer.</p>`);
  const z = $(".apercu", d); z.append(c); let der = null;
  const pt = e => { const r = c.getBoundingClientRect(); return [(e.clientX - r.left) * c.width / r.width, (e.clientY - r.top) * c.height / r.height, c.width / r.width]; };
  const trait = e => { const q = pt(e), r = +$("#ep", d).value * q[2]; x.globalCompositeOperation = "destination-out"; x.lineCap = "round"; x.lineWidth = r; x.beginPath(); x.moveTo(...(der || q).slice(0, 2)); x.lineTo(q[0] + .01, q[1]); x.stroke(); x.globalCompositeOperation = "source-over"; der = q; };
  c.onpointerdown = e => { c.setPointerCapture(e.pointerId); pas.push(x.getImageData(0, 0, c.width, c.height)); if (pas.length > 12) pas.shift(); $("[data-an]", d).disabled = false; der = null; trait(e); };
  c.onpointermove = e => { if (der) trait(e); }; c.onpointerup = c.onpointercancel = () => { der = null; };
  $("[data-an]", d).onclick = e => { const p = pas.pop(); if (p) x.putImageData(p, 0, 0); e.currentTarget.disabled = !pas.length; };
  $("[data-ok]", d).onclick = async () => { const n = await S.garderImage(await Im.enBlob(Im.recadrer(c).toile)), w = S.lire(id); const p = S.belle(id); if (p && p.b && w.vue !== "origine") { S.ecrire("p-" + id, { ...p, b: n }); S.jeterImages([p.b]); } else { S.ecrire(id, { ...w, decoupe: n, version: n, retouche: true }); S.jeterImages([w.decoupe]); } d.clore(); annoncer("Détourage enregistré"); };
}

/* ---------- Écran Agenda ---------- */
function agenda() {
  const r = $("#agenda"), y = r.scrollTop, j = T.jour ||= auj(), lundi = plusJours(deCle(j), -((deCle(j).getDay() + 6) % 7)), o = S.lire("j-" + j), moi = S.role(), l = looks();
  let h = `<div class="titre"><h1>${esc(nomJour(j))}</h1><button class="rond" data-sem="-7" aria-label="Semaine précédente"><span style="transform:scaleX(-1)">${I.chevron}</span></button><button class="rond" data-sem="7" aria-label="Semaine suivante">${I.chevron}</button></div>
  <div class="semaine">${[0, 1, 2, 3, 4, 5, 6].map(n => { const d = plusJours(lundi, n), k = cle(d); return `<button data-jour="${k}" aria-pressed="${k === j}" class="${S.lire("j-" + k) ? "a" : ""}" aria-label="${esc(nomJour(k))}">${d.toLocaleDateString("fr-FR", { weekday: "short" }).slice(0, 3)}<b>${d.getDate()}</b><i></i></button>`; }).join("")}</div>`;
  if (o) {
    const recu = o.par !== moi, mien = o.par === moi;
    h += `<div class="jour"><button class="image" data-voir="j-${j}" data-vign="j-${j}" aria-label="Voir cette tenue en grand"></button><div class="texte">
      ${o.etat === "choisie" ? `<span class="etat oui">${I.coche}${moi === "elle" ? "Tu la mets" : esc(nom("elle")) + " la met"}</span>` : o.etat === "refusee" ? `<span class="etat non">${I.croix}Pas cette fois</span>` : `<span class="etat doux">${recu ? "Proposée par " + esc(nom(o.par)) : "En attente de la réponse de " + esc(nom("elle"))}</span>`}
      ${o.mot ? `<p class="mot ${mien ? "moi" : ""}">${esc(o.mot)}</p>` : ""}${o.reponse ? `<p class="mot ${moi === "elle" ? "moi" : ""}">${esc(o.reponse)}</p>` : ""}
      <div class="mini">${o.items.map(S.lire).filter(Boolean).map(v => CAT[v.cat].prive && S.reglages.discret ? `<span title="Dessous">${I.cadenas}</span>` : `<button data-fiche="${v.id}" aria-label="${esc(v.nom)}">${img(decoupe(v))}</button>`).join("")}</div>
      ${moi === "elle" && o.etat === "proposee" ? `<div class="deux"><button class="leger" data-rep="refusee">Pas cette fois</button><button class="plein" data-rep="choisie">Je la mets</button></div>` : ""}
      <div class="deux"><button class="leger compact" data-reprendre="j-${j}">Modifier</button><button class="leger compact" data-oter="j-${j}">Retirer</button></div></div></div>`;
  } else h += `<div class="accueil-vide">${I.cintre}<h2>Pas encore de tenue</h2><p class="doux">${j < auj() ? "Rien n'a été noté ce jour-là." : moi === "lui" ? "Compose-la pour " + esc(nom("elle")) + ", elle la recevra ici." : "Choisis la tienne, ou laisse " + esc(nom("lui")) + " proposer."}</p>${j < auj() ? "" : '<button class="plein" data-a="composer">Composer une tenue</button>'}</div>`;
  const vides = [0, 1, 2, 3, 4, 5, 6].map(n => cle(plusJours(lundi, n))).filter(k => k >= auj() && !S.lire("j-" + k)), va = S.lister("s-").sort((a, b) => (a.du || "").localeCompare(b.du || ""));
  if (vides.length > 1) h += `<button class="ligne seule" data-a="semaine">${I.hasard}<span class="etire">${moi === "lui" ? "Proposer la semaine" : "Préparer ma semaine"}<small>${vides.length} jours sans tenue, ${S.reglages.ville ? "selon la météo de " + esc(S.reglages.ville.nom) : "selon la saison"}</small></span>${I.chevron}</button>`;
  h += `<section class="groupe"><div><h2>Valises</h2><button class="lien" data-a="valise">Préparer</button></div>${va.length ? `<div class="liste">${va.map(s => { const q = s.items.filter(S.lire); return `<button class="ligne" data-valise="${s.id}">${I.valise}<span class="etire">${esc(s.nom)}<small>${esc(periode(s.du, s.au))}, ${q.filter(i => (s.faits || []).includes(i)).length} sur ${q.length} dans la valise</small></span>${I.chevron}</button>`; }).join("")}</div>` : '<p class="doux">Pour un voyage : les tenues prévues ces jours-là deviennent une liste à cocher.</p>'}</section>`;
  h += `<section class="groupe"><div><h2>Nos tenues</h2></div>${l.length ? `<div class="looks">${l.map(t => `<button class="look" data-voir="${t.id}">${zoneImage(t)}<span>${esc(t.nom)}</span></button>`).join("")}</div>` : '<p class="doux">Les tenues que vous gardez se rangent ici, prêtes à être reprises.</p>'}</section>`;
  r.innerHTML = h; images(r); r.scrollTop = y; peindreVignettes(r, S.lire);
}
function voirTenue(id) {
  const o = S.lire(id); if (!o) return;
  const d = feuille(o.nom || nomJour(o.date), `<div class="apercu studio" style="height:56dvh"><div data-vign="${id}" class="image" style="position:absolute;inset:8px 0 0"></div></div><button class="plein large" data-rep2>Reprendre cette tenue</button>${id.startsWith("t-") ? `<button class="danger large" data-suppr>Supprimer</button>` : ""}`);
  peindreVignettes(d, S.lire).then(() => { const i = $(".image>img", d); if (i) i.style.cssText = "width:100%;height:100%;max-width:none;max-height:none;object-fit:contain"; });
  $("[data-rep2]", d).onclick = () => { d.clore(); reprendre(id); };
  const s = $("[data-suppr]", d); if (s) s.onclick = () => { S.effacer(id); d.clore(); annoncer("Tenue supprimée"); };
}
const reprendre = id => { const o = S.lire(id); T.fixes.clear(); changerTenue(o.items.filter(S.lire), !!o.rentre); if (o.date >= auj()) T.jour = o.date; aller("essayer"); };
function repondre(etat) {
  const k = "j-" + T.jour, o = S.lire(k), envoyer = r => S.ecrire(k, { ...o, etat, reponse: r });
  if (etat === "choisie") { envoyer(""); return annoncer("C'est noté"); }
  const d = feuille("Pas cette fois", `<div class="champ"><label for="rp">Un mot pour ${esc(nom("lui"))}</label><textarea id="rp" maxlength="240" placeholder="Trop froid, en réunion, au sale…"></textarea></div><button class="plein large" data-ok>Envoyer</button>`);
  $("[data-ok]", d).onclick = () => { envoyer($("#rp", d).value.trim()); d.clore(); };
}

/* ---------- La semaine ---------- */
const periode = (a, b) => { const f = (k, m = true) => dateFr(deCle(k), { day: "numeric", ...(m ? { month: "long" } : {}) }).replace(/^1$/, "1er"); return !a ? "" : !b || a === b ? "le " + f(a) : "du " + f(a, a.slice(0, 7) !== b.slice(0, 7)) + " au " + f(b); };
const exact = n => { n = Math.round(n * 100) / 100; const d = Number.isInteger(n) ? 0 : 2; return n.toLocaleString("fr-FR", { style: "currency", currency: "EUR", minimumFractionDigits: d, maximumFractionDigits: d }); };
const prixEcrit = n => (Number.isInteger(n) ? String(n) : n.toFixed(2)).replace(".", ",");
const total = l => l.reduce((t, v) => t + (v.prix || 0), 0);
const euros = n => { const e = n >= 20 ? Math.round(n) : Math.round(n * 100) / 100, d = Number.isInteger(e) ? 0 : 2; return e.toLocaleString("fr-FR", { style: "currency", currency: "EUR", minimumFractionDigits: d, maximumFractionDigits: d }); };
async function preparerSemaine() {
  const lundi = plusJours(deCle(T.jour), -((deCle(T.jour).getDay() + 6) % 7)), js = [0, 1, 2, 3, 4, 5, 6].map(n => cle(plusJours(lundi, n))).filter(k => k >= auj() && !S.lire("j-" + k)), moi = S.role();
  await meteo(); const plan = {}, prises = saufJour => { const m = new Map(); for (const i of [...Object.entries(plan).filter(([k, t]) => t && k !== saufJour).flatMap(([, t]) => t.items), ...jours().filter(j => Math.abs(deCle(j.date) - deCle(js[0])) < 8 * 864e5).flatMap(j => j.items)]) m.set(i, (m.get(i) || 0) + 1); return m; };
  for (const k of js) { const t = inventer({ jour: k, evite: prises(k) }); if (!t) return annoncer("Il faut d'abord un haut et un bas, ou une robe"); plan[k] = t; }
  const d = feuille(moi === "lui" ? "Proposer la semaine" : "Ma semaine", `<div class="plan">${js.map(k => `<div class="jourplan" data-k="${k}"></div>`).join("")}</div><button class="plein large" data-ok></button>`);
  const peindre = k => { const z = $(`[data-k="${k}"]`, d), t = plan[k], c = climat(k); z.classList.toggle("sans", !t); z.innerHTML = `${t ? zoneImage({ id: k }) : '<div class="image"></div>'}<div class="etire"><strong>${esc(nomJour(k).replace(/ \p{L}+$/u, ""))}</strong>${c.sur ? `<small>${c.deg}°${c.pluie ? ", pluie" : ""}</small>` : ""}<span class="petit">${t ? esc(t.items.map(S.lire).filter(v => ["haut", "maille", "robe", "bas", "manteau"].includes(SOUS[v.sous].place)).map(v => v.nom).join(", ")) : "Pas de tenue ce jour-là"}</span></div><button class="rond" data-autre="${k}" aria-label="Une autre tenue">${I.hasard}</button><button class="rond" data-sans="${k}" aria-label="${t ? "Laisser ce jour libre" : "Remettre une tenue"}">${t ? I.croix : I.plus}</button>`; peindreVignettes(z, id => plan[id]); };
  const bouton = () => { const n = Object.values(plan).filter(Boolean).length, b = $("[data-ok]", d); b.disabled = !n; b.textContent = (moi === "lui" ? "Proposer " : "Noter ") + n + (n > 1 ? " tenues" : " tenue"); };
  js.forEach(peindre); bouton();
  d.addEventListener("click", e => { const b = e.target.closest("[data-autre],[data-sans]"); if (!b) return; const k = b.dataset.autre || b.dataset.sans; plan[k] = b.dataset.sans && plan[k] ? null : inventer({ jour: k, evite: prises(k), avant: plan[k] ? plan[k].items : [] }); peindre(k); bouton(); });
  $("[data-ok]", d).onclick = () => { for (const k of js) if (plan[k]) S.ecrire("j-" + k, { date: k, ...plan[k], par: moi, mot: "", etat: moi === "elle" ? "choisie" : "proposee", ajout: Date.now() }); d.clore(); annoncer(moi === "lui" ? "Semaine proposée" : "Semaine prête"); };
}

/* ---------- Valises ---------- */
function nouvelleValise() {
  const d = feuille("Préparer une valise", `<div class="champ"><label for="vn">Destination</label><input id="vn" maxlength="40" placeholder="Week-end à la mer" autocomplete="off"></div><div class="deux"><div class="champ"><label for="va">Du</label><input id="va" type="date" min="${auj()}" value="${cle(plusJours(new Date(), 1))}"></div><div class="champ"><label for="vb">Au</label><input id="vb" type="date" min="${auj()}" value="${cle(plusJours(new Date(), 3))}"></div></div><p class="petit">Les tenues déjà prévues ces jours-là y vont d'office. Les jours vides reçoivent une proposition.</p><button class="plein large" data-ok>Préparer</button>`);
  $("[data-ok]", d).onclick = async () => {
    const a = $("#va", d).value, b = $("#vb", d).value < a ? a : $("#vb", d).value; if (!a) return; await meteo();
    const s = new Set(); let k = a; for (let i = 0; i < 21 && k <= b; i++, k = cle(plusJours(deCle(a), i))) { const o = S.lire("j-" + k), t = o ? o : inventer({ jour: k, gardes: [...s].filter(x => ["chaussures", "manteau", "sac"].includes((SOUS[S.lire(x)?.sous] || {}).place)).slice(0, 3) }); if (t) t.items.filter(S.lire).forEach(x => s.add(x)); }
    const id = "s-" + S.nouvelId(); S.ecrire(id, { nom: $("#vn", d).value.trim() || "Voyage", du: a, au: b, items: [...s], faits: [], ajout: Date.now() }); d.clore(); setTimeout(() => ouvrirValise(id), 380);
  };
}
function ouvrirValise(id) {
  const s0 = S.lire(id); if (!s0) return;
  const d = feuille(s0.nom, `<p class="doux">${esc(maj(periode(s0.du, s0.au)))}</p><div data-l style="display:grid;gap:16px"></div><button class="leger large" data-plus>${I.plus}Ajouter une pièce</button><button class="danger large" data-suppr>Supprimer la valise</button>`);
  const peindre = () => { const s = S.lire(id), l = s.items.map(S.lire).filter(Boolean); $("[data-l]", d).innerHTML = CATEGORIES.map(c => { const g = l.filter(v => v.cat === c.id); return g.length ? `<div class="champ"><span class="legende">${c.nom}</span><div class="liste">${g.map(v => `<div class="ligne"><button class="cocher" role="checkbox" aria-checked="${s.faits.includes(v.id)}" data-fait="${v.id}"><span class="case">${I.coche}</span><span class="vignette">${CAT[v.cat].prive && S.reglages.discret ? I.cadenas : img(decoupe(v))}</span><span class="etire">${esc(v.nom)}</span></button><button class="rond" data-ote="${v.id}" aria-label="Retirer de la valise">${I.croix}</button></div>`).join("")}</div></div>` : ""; }).join("") || '<p class="doux">Cette valise est vide.</p>'; images(d); };
  peindre(); const modif = o => { S.ecrire(id, { ...S.lire(id), ...o }); peindre(); };
  d.addEventListener("click", e => {
    const b = e.target.closest("button"); if (!b) return; const s = S.lire(id), k = b.dataset;
    if (k.fait) modif({ faits: s.faits.includes(k.fait) ? s.faits.filter(x => x !== k.fait) : [...s.faits, k.fait] });
    if (k.ote) modif({ items: s.items.filter(x => x !== k.ote), faits: s.faits.filter(x => x !== k.ote) });
    if ("plus" in k) { const f = feuille("Ajouter à la valise", CATEGORIES.map(c => { const g = vetements().filter(v => v.cat === c.id && !v.envie && !S.lire(id).items.includes(v.id)); return g.length ? `<section class="groupe"><div><h2>${c.nom}</h2></div><div class="grille">${g.map(v => tuile(v)).join("")}</div></section>` : ""; }).join("") || '<p class="doux">Tout le dressing y est déjà.</p>'); f.addEventListener("click", e2 => { const t = e2.target.closest("[data-v]"); if (!t) return; modif({ items: [...S.lire(id).items, t.dataset.v] }); t.remove(); }); }
    if ("suppr" in k) { S.effacer(id); d.clore(); annoncer("Valise supprimée"); }
  });
}

/* ---------- Dépenses ---------- */
function depenses() {
  const secret = v => CAT[v.cat].prive && S.reglages.discret, d = feuille("Dépenses", `<div class="total" data-total></div><div data-parts></div><div data-prix></div>`);
  const chiffres = () => {
    const tout = vetements(), l = tout.filter(v => !v.envie), e = tout.filter(v => v.envie), somme = total(l), envies = total(e), gens = CATEGORIES.map(c => [c, total(l.filter(v => v.cat === c.id && !secret(v)))]).filter(([, t]) => t).sort((a, b) => b[1] - a[1]), cachees = total(l.filter(secret)), max = Math.max(1, cachees, ...gens.map(g => g[1]));
    const part = (n, t) => `<div class="part"><span>${n}</span><span>${exact(t)}</span><i><b style="width:${t / max * 100}%"></b></i></div>`;
    $("[data-total]", d).innerHTML = `<b>${exact(somme)}</b><span>${l.length} pièce${l.length > 1 ? "s" : ""} dans le dressing${envies ? `, et ${exact(envies)} d'envies pas encore achetées` : ""}</span>`;
    $("[data-parts]", d).innerHTML = gens.length || cachees ? `<div class="champ"><span class="legende">Par catégorie</span><div class="parts">${gens.map(([c, t]) => part(c.nom, t)).join("")}${cachees ? part("Le reste", cachees) : ""}</div></div>` : "";
  };
  chiffres();
  const sans = vetements().filter(v => v.prix == null && !secret(v)), chers = vetements().filter(v => v.prix && !v.envie && !secret(v)).sort((a, b) => b.prix - a.prix).slice(0, 5);
  $("[data-prix]", d).innerHTML = (sans.length ? `<div class="champ"><span class="legende">Il manque ${sans.length > 1 ? "ces prix" : "ce prix"}</span><div class="liste">${sans.map(v => `<label class="ligne"><span class="vignette">${img(decoupe(v))}</span><span class="etire">${esc(v.nom)}</span><input class="petitprix" data-v="${v.id}" inputmode="decimal" maxlength="9" placeholder="0 €" autocomplete="off" aria-label="Prix de ${esc(v.nom)}"></label>`).join("")}</div></div>` : "") + (chers.length > 2 ? `<div class="champ"><span class="legende">Les plus chers</span><div class="liste">${chers.map(v => `<button class="ligne" data-f2="${v.id}"><span class="vignette">${img(decoupe(v))}</span><span class="etire">${esc(v.nom)}</span><span class="valeur">${exact(v.prix)}</span></button>`).join("")}</div></div>` : "");
  images(d);
  d.addEventListener("change", e => { const v = e.target.dataset.v && S.lire(e.target.dataset.v); if (!v) return; const n = lirePrix(e.target.value); S.ecrire(v.id, { ...v, prix: n }); e.target.value = n == null ? "" : exact(n); chiffres(); });
  d.addEventListener("focusin", e => { if (e.target.matches(".petitprix")) e.target.value = e.target.value.replace(/[^\d,]/g, ""); });
  d.addEventListener("click", e => { const b = e.target.closest("[data-f2]"); if (b) { d.clore(); fiche(b.dataset.f2); } });
}

/* ---------- Bilan ---------- */
function bilan() {
  const l = vetements().filter(v => !v.envie), vus = l.filter(v => !(CAT[v.cat].prive && S.reglages.discret)), ports = new Map(vus.map(v => [v.id, portesLe(v.id).length])), portes = vus.filter(v => ports.get(v.id)), valeur = total(l);
  const top = [...portes].sort((a, b) => ports.get(b.id) - ports.get(a.id)).slice(0, 5), jamais = vus.filter(v => !ports.get(v.id)), rentables = portes.filter(v => v.prix).sort((a, b) => a.prix / ports.get(a.id) - b.prix / ports.get(b.id)).slice(0, 5);
  const tons = new Map(); for (const v of vus) { const k = (v.couleurs || [])[0]; if (k) tons.set(k, (tons.get(k) || 0) + 1); } const ts = [...tons].sort((a, b) => b[1] - a[1]), n = ts.reduce((t, [, q]) => t + q, 0);
  const rang = (titre, x, f, vide) => `<div class="champ"><span class="legende">${titre}</span>${x.length ? `<div class="liste">${x.map(v => `<button class="ligne" data-f2="${v.id}"><span class="vignette">${img(decoupe(v))}</span><span class="etire">${esc(v.nom)}<small>${f(v)}</small></span>${I.chevron}</button>`).join("")}</div>` : `<p class="doux">${vide}</p>`}</div>`;
  const d = feuille("Bilan", `<div class="chiffres"><div><b>${l.length}</b><span>pièce${l.length > 1 ? "s" : ""}</span></div><div><b>${vus.length ? Math.round(portes.length / vus.length * 100) : 0} %</b><span>déjà portées</span></div>${valeur ? `<div><b>${euros(Math.round(valeur))}</b><span>dépensés</span></div>` : ""}</div>
    ${n ? `<div class="champ"><span class="legende">Ses couleurs</span><div class="tons" role="img" aria-label="${esc(ts.slice(0, 5).map(([k, q]) => k + " " + Math.round(q / n * 100) + " %").join(", "))}">${ts.map(([k, q]) => `<i style="flex:${q};background:${cssCouleur(k)}"></i>`).join("")}</div><p class="petit">${ts.slice(0, 3).map(([k, q]) => `${maj(k)} ${Math.round(q / n * 100)} %`).join(", ")}</p></div>` : ""}
    ${rang("Les plus portés", top, v => `${ports.get(v.id)} fois${v.prix ? ", " + euros(v.prix / ports.get(v.id)) + " la fois" : ""}`, "Les tenues choisies dans l'agenda se comptent ici.")}
    ${rentables.length ? rang("Les mieux rentabilisés", rentables, v => euros(v.prix / ports.get(v.id)) + " la fois") : ""}
    ${jamais.length && portes.length ? rang("Pas encore portés", jamais.slice(0, 5), v => "Ajouté le " + dateFr(new Date(v.ajout || 0), { day: "numeric", month: "long" })) : ""}
    ${valeur ? "" : '<p class="petit">Ajoute un prix dans la fiche d\'une pièce pour connaître son coût à chaque port.</p>'}`);
  d.addEventListener("click", e => { const b = e.target.closest("[data-f2]"); if (b) { d.clore(); fiche(b.dataset.f2); } });
}

/* ---------- Photo de base ---------- */
function photoBase() {
  if (S.conf.mode === "demo") return annoncer("En démo, la photo est un mannequin fictif");
  if (S.role() !== "elle") return annoncer("Seule " + nom("elle") + " peut ajouter sa photo");
  const deja = S.lire("base"); let a = !!deja, b = !!deja;
  const d = feuille("Ta photo", `
    <ul style="margin:0;padding-left:1.2em;display:grid;gap:8px"><li>En pied, de face, tête et chaussures visibles, bras un peu écartés du corps.</li><li>Habillée, avec des vêtements simples et près du corps : un t-shirt et un legging, par exemple.</li><li>Lumière du jour, fond uni, téléphone à hauteur de taille.</li></ul>
    <p class="info">Ta photo est rangée chiffrée : vous seuls pouvez l'ouvrir. Pour chaque essayage, une copie réduite passe par votre espace Cloudflare, le temps du calcul. Tu peux l'effacer quand tu veux, essayages compris.</p>
    <div class="liste"><button class="ligne" role="checkbox" aria-checked="${a}" data-ma><span class="case">${I.coche}</span><span class="etire">J'ai 18 ans ou plus</span></button><button class="ligne" role="checkbox" aria-checked="${b}" data-ac><span class="case">${I.coche}</span><span class="etire">Je veux que ${esc(nom("lui"))} et moi puissions voir des vêtements essayés sur ma photo, avec un calcul en ligne</span></button></div>
    <button class="plein large" data-ok ${a && b ? "" : "disabled"}>${I.photo}${deja ? "Choisir une autre photo" : "Choisir la photo"}</button>${deja ? '<button class="danger large" data-suppr>Effacer ma photo et les essayages</button>' : ""}`);
  d.addEventListener("click", async e => {
    const t = e.target.closest("button"); if (!t) return;
    if ("ma" in t.dataset) t.setAttribute("aria-checked", a = !a); if ("ac" in t.dataset) t.setAttribute("aria-checked", b = !b); $("[data-ok]", d).disabled = !(a && b);
    if ("suppr" in t.dataset && await confirmer("Effacer ta photo ?", "La photo et tous les essayages disparaissent des deux téléphones et du coffre. Une sauvegarde chiffrée, illisible sans votre clé, s'efface seule au bout de 30 jours. Les vêtements restent.", "Effacer")) { d.clore(); await S.effacerPhotoBase(); Sc.videMemoire(); vignettes.clear(); toutPeindre(); annoncer("Photo effacée"); }
    if ("ok" in t.dataset) { choisirPhotos(false, ([f]) => { d.clore(); validerPhoto(f); }); }
  });
}
async function validerPhoto(f) {
  const d = feuille("Ta photo", `<div class="apercu studio" style="height:54dvh"><p class="doux">Préparation de la photo…</p></div><button class="plein large" data-ok disabled>Utiliser cette photo</button>`), z = $(".apercu", d);
  try {
    const p = await Im.lirePhoto(f, 2400), r = await Im.detourer(p, Es);
    if (!r.cadre || r.part < .02) throw new Error("personne");
    const plein = Im.cadrerPersonne(p, r.cadre, Sc.L, Sc.H);
    const net = Im.toile(Sc.L, Sc.H), x = net.getContext("2d"), k = Math.min(Sc.H * .91 / r.cadre.h, Sc.L * .94 / r.cadre.w), w = r.cadre.w * k, h = r.cadre.h * k;
    x.imageSmoothingQuality = "high"; x.drawImage(r.toile, (Sc.L - w) / 2, Sc.H * .955 - h, w, h);
    z.innerHTML = ""; z.append(net);
    if (r.cadre.h < p.height * .5 || r.cadre.h / r.cadre.w < 1.5) z.insertAdjacentHTML("afterend", '<p class="info">On ne te voit peut-être pas en entier. Une photo en pied donne un bien meilleur résultat.</p>');
    const ok = $("[data-ok]", d); ok.disabled = false; let vu = false;
    ok.onclick = async () => {
      ok.disabled = true; ok.textContent = "Vérification…";
      const pc = () => { if (Es.suivi.part > 0 && Es.suivi.part < 1) ok.textContent = `Première fois : ${Math.round(Es.suivi.part * 100)} % téléchargés`; else ok.textContent = "Vérification…"; }; S.bus.addEventListener("essai", pc);
      try { if (!vu) await Es.verifierPersonne(net); vu = true; }
      catch (e) { S.bus.removeEventListener("essai", pc); ok.disabled = false; ok.textContent = e.refus ? "Choisir une autre photo" : "Réessayer"; annoncer(e.refus ? "Il faut une photo en pied, habillée" : "La vérification n'a pas abouti"); if (e.refus) ok.onclick = () => choisirPhotos(false, ([f2]) => { d.clore(); validerPhoto(f2); }); return; }
      S.bus.removeEventListener("essai", pc); ok.textContent = "Un instant…";
      if (S.lire("base")) await S.effacerPhotoBase();
      const photo = await S.garderImage(await Im.enBlob(plein, "image/jpeg", .9)), dec = await S.garderImage(await Im.enBlob(net));
      S.ecrire("base", { photo, decoupe: dec, version: dec, accord: { majeure: true, essayage: true, t: Date.now() }, ajout: Date.now() });
      Sc.videMemoire(); d.clore(); aller("essayer"); annoncer("Photo ajoutée");
    };
  } catch { z.innerHTML = '<p class="doux" style="padding:24px;text-align:center">Je ne trouve pas de personne sur cette photo. Essaie avec un fond plus simple et plus de lumière.</p>'; }
}

/* ---------- Réglages ---------- */
function reglages() {
  const moi = S.role(), demo = S.conf.mode === "demo", e = S.etat;
  const syn = { ok: "À jour", cours: "Synchronisation…", "hors-ligne": "Hors ligne, tout partira au retour du réseau", refus: e.message, arret: "" }[e.synchro];
  const attente = vetements().filter(v => Sc.etatRendu(v) === "attente").length;
  const moteur = Es.suivi.pause === "quota" ? "Quota gratuit du jour atteint, la suite cette nuit" : Es.suivi.pause === "sature" ? "Moteur très demandé, nouvel essai dans un instant" : Es.suivi.pause === "panne" ? "Le moteur ne répond pas : " + Es.suivi.detail : attente ? attente + " en préparation, laisse l'appli ouverte" : "Tout est prêt";
  const d = feuille("Réglages", `
    ${demo ? `<div class="champ"><span class="legende">Voir la démo comme</span><div class="segments"><button data-role="elle" aria-pressed="${moi === "elle"}">${esc(nom("elle"))}</button><button data-role="lui" aria-pressed="${moi === "lui"}">${esc(nom("lui"))}</button></div></div>` : ""}
    <div class="liste">${moi === "elle" ? `<button class="ligne" data-photo>${I.personne}<span class="etire">Ma photo<small>${S.lire("base") ? (S.lire("base").refus ? "À refaire : en pied, de face et habillée" : "La changer ou l'effacer") : "Pas encore ajoutée"}</small></span>${I.chevron}</button>` : `<div class="ligne">${I.personne}<span class="etire">Photo de ${esc(nom("elle"))}<small>${S.lire("base") ? "Ajoutée. Elle seule peut la changer ou l'effacer" : "Elle l'ajoute depuis son téléphone"}</small></span></div>`}
      <button class="ligne" role="switch" aria-checked="${S.reglages.discret}" data-discret>${I.cadenas}<span class="etire">Discrétion<small>Dessous et nuit floutés, absents de « Tout »</small></span><span class="inter"></span></button>
      <button class="ligne" data-ville>${I.meteo}<span class="etire">Météo<small>${S.reglages.ville ? esc(S.reglages.ville.nom) : "Choisir une ville"}</small></span>${I.chevron}</button></div>
    ${demo ? `<button class="plein large" data-quitter>Créer notre dressing</button>` : `
    <div class="liste"><button class="ligne" data-inviter>${I.partage}<span class="etire">Inviter ${esc(nom(autre(moi)))}<small>Un code à coller sur son téléphone</small></span>${I.chevron}</button>
      <div class="ligne">${I.hasard}<span class="etire">Partage<small>${esc(syn)}</small></span></div>
      <button class="ligne" role="switch" aria-checked="${!(S.lire("profil") || {}).brut}" data-brut>${I.photo}<span class="etire">Photos de catalogue<small>Chaque pièce est défroissée et éclairée. L'originale reste gardée</small></span><span class="inter"></span></button>
      <div class="ligne">${I.cintre}<span class="etire">Essayage<small>${esc(moteur)}</small><small data-jour hidden></small></span></div></div>
    <div class="liste">${moi === "elle" ? `<button class="ligne rougit" data-tout>${I.corbeille}<span class="etire">Tout effacer pour nous deux</span></button>` : ""}<button class="ligne rougit" data-oublier>${I.croix}<span class="etire">Déconnecter ce téléphone</span></button></div>`}`);
  if (!demo) S.serveur("/jour").then(j => { const z = $("[data-jour]", d); z.hidden = false; z.textContent = j.essais ? `${j.essais} image${j.essais > 1 ? "s" : ""} calculée${j.essais > 1 ? "s" : ""} aujourd'hui` : "Gratuit : environ 25 pièces complètes par jour"; }).catch(() => {});
  d.addEventListener("click", async ev => {
    const b = ev.target.closest("button"); if (!b) return; const k = b.dataset;
    if (k.role) { S.changerRole(k.role); d.clore(); }
    if ("photo" in k) { d.clore(); photoBase(); }
    if ("discret" in k) { const v = !S.reglages.discret; S.regler({ discret: v }); b.setAttribute("aria-checked", v); }
    if ("brut" in k) { const p = S.lire("profil") || {}; S.ecrire("profil", { ...p, brut: !p.brut }); b.setAttribute("aria-checked", !!p.brut); if (p.brut) Es.lancer(); }
    if ("ville" in k) { d.clore(); ville(); }
    if ("inviter" in k) { d.clore(); inviter(); }
    if ("quitter" in k) { d.clore(); await S.quitterDemo(); T.items = []; T.passe = []; T.fixes.clear(); accueil("creer"); }
    if ("oublier" in k && await confirmer("Déconnecter ce téléphone ?", "Le dressing reste sur l'autre téléphone. Pour revenir ici, il faudra une nouvelle invitation.", "Déconnecter")) { await S.oublierAppareil(); location.reload(); }
    if ("tout" in k && await confirmer("Tout effacer ?", "Photo, essayages, vêtements et tenues disparaissent des deux téléphones et du coffre. C'est définitif.", "Tout effacer")) { d.clore(); await S.toutEffacer(); Sc.videMemoire(); vignettes.clear(); T.items = []; toutPeindre(); annoncer("Tout est effacé"); }
  });
}
function ville() {
  const d = feuille("Météo", `<div class="champ"><label for="vi">Ville</label><input id="vi" autocomplete="off" placeholder="Bordeaux" enterkeyhint="search"></div><div class="liste" data-l hidden></div>${S.reglages.ville ? '<button class="leger large" data-sans>Ne plus afficher la météo</button>' : ""}<p class="petit">Seul le nom de la ville est envoyé, au service gratuit Open-Meteo.</p>`); let m, l = [];
  $("#vi", d).oninput = e => { clearTimeout(m); m = setTimeout(async () => { const q = e.target.value.trim(); if (q.length < 2) return; try { l = (await (await fetch(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(q)}&count=5&language=fr`)).json()).results || []; } catch { l = []; } const z = $("[data-l]", d); z.hidden = false; z.innerHTML = l.length ? l.map((v, i) => `<button class="ligne" data-i="${i}"><span class="etire">${esc(v.name)}<small>${esc([v.admin1, v.country].filter(Boolean).join(", "))}</small></span></button>`).join("") : '<div class="ligne">Aucune ville trouvée</div>'; }, 350); };
  d.addEventListener("click", e => { const b = e.target.closest("[data-i],[data-sans]"); if (!b) return; const v = l[b.dataset.i]; S.regler({ ville: v ? { nom: v.name, lat: +v.latitude.toFixed(2), lon: +v.longitude.toFixed(2) } : null }); temps = null; meteo(); d.clore(); });
}
function inviter() {
  const code = S.invitation(), url = location.href.split("#")[0], q = nom(autre(S.role()));
  const d = feuille("Inviter " + q, `<ol class="etapes"><li>${esc(q)} ouvre <strong>${esc(url.replace("https://", ""))}</strong> dans Safari, puis Partager, « Sur l'écran d'accueil ».</li><li>Dans l'appli installée : « J'ai une invitation », puis coller ce code.</li></ol><div class="code">${esc(code)}</div><button class="plein large" data-ok>${I.partage}Envoyer le code</button><p class="alerte">Ce code ouvre tout le dressing, photo comprise. Envoie-le seulement à ${esc(q)}, puis supprimez le message.</p>`);
  $("[data-ok]", d).onclick = async () => { try { if (navigator.share) await navigator.share({ text: code }); else { await navigator.clipboard.writeText(code); annoncer("Code copié"); } } catch { /* partage annulé */ } };
}
/* ---------- Accueil ---------- */
const COFFRE = "https://deploy.workers.cloudflare.com/?url=https://github.com/PLe07/suivi-muscu/tree/main/penderie/serveur";
function accueil(aussi) {
  $("#app").innerHTML = `<div class="bienvenue"><div class="affiche"><img src="demo/affiche.webp" alt="Une tenue composée dans Penderie, portée par un mannequin fictif"></div><div class="mots"><h1>Son dressing, à vous deux</h1><p class="doux">Elle ajoute ses vêtements. Tu composes. Vous voyez la tenue portée, d'un geste.</p></div><div class="actions"><button class="plein large" data-b="creer">Créer notre dressing</button><button class="leger large" data-b="rejoindre">J'ai une invitation</button><button class="lien" data-b="demo">Essayer la démo</button></div></div>`;
  $(".bienvenue").onclick = async e => { const b = e.target.closest("[data-b]"); if (!b) return; if (b.dataset.b === "demo") { b.disabled = true; try { await S.lancerDemo(); T.items = demoDepart(); monter(); } catch { b.disabled = false; annoncer("La démo ne se charge pas, vérifie le réseau"); } } else if (b.dataset.b === "creer") creer(); else rejoindre(); };
  if (aussi === "creer") creer();
}
const demoDepart = () => { const d = S.lire("depart"); return d ? d.items : []; };
function creer() {
  let r = "lui";
  const d = feuille("Créer notre dressing", `<div class="deux"><div class="champ"><label for="ne">Qui les porte&nbsp;?</label><input id="ne" maxlength="24" autocomplete="off" placeholder="Son prénom"></div><div class="champ"><label for="nl">Qui compose&nbsp;?</label><input id="nl" maxlength="24" autocomplete="off" placeholder="Ton prénom"></div></div>
    <div class="champ"><span class="legende">Ce téléphone est celui de</span><div class="segments"><button data-r="elle" aria-pressed="false">Elle</button><button data-r="lui" aria-pressed="true">Lui</button></div></div>
    <div class="champ"><label for="ad">Votre coffre gratuit</label><ol class="etapes petit"><li>Ouvre un <a href="https://dash.cloudflare.com/sign-up" target="_blank" rel="noopener">compte Cloudflare gratuit</a>, sans carte bancaire. Déjà fait ? Passe à la suite.</li><li><a href="${COFFRE}" target="_blank" rel="noopener">Installe le coffre</a> : relie ton GitHub, garde tout tel quel, puis « Create and deploy ».</li><li>À la fin, copie l'adresse qui finit par <strong>.workers.dev</strong> et colle-la ici.</li></ol><input id="ad" inputmode="url" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" placeholder="penderie.exemple.workers.dev"></div>
    <p class="alerte" hidden></p><button class="plein large" data-ok>Créer</button>`);
  d.addEventListener("click", e => { const b = e.target.closest("[data-r]"); if (b) { r = b.dataset.r; $$("[data-r]", d).forEach(x => x.setAttribute("aria-pressed", x === b)); } });
  $("[data-ok]", d).onclick = async e => {
    const b = e.currentTarget, a = $(".alerte", d), ne = $("#ne", d).value.trim(), nl = $("#nl", d).value.trim(), j = $("#ad", d).value.trim(); a.hidden = true;
    if (!ne || !nl || !j) { a.hidden = false; a.textContent = "Il manque un prénom ou l'adresse du coffre."; return; }
    b.disabled = true; b.textContent = "Création…";
    try { await S.creer({ adresse: j, role: r, noms: { elle: ne, lui: nl } }); d.clore(); monter(); setTimeout(inviter, 500); }
    catch (x) { a.hidden = false; a.textContent = { deja: "Ce coffre sert déjà à un dressing. Demande une invitation depuis l'autre téléphone.", format: "Cette adresse n'est pas la bonne : elle finit par .workers.dev.", autre: "Cette adresse répond, mais ce n'est pas un coffre Penderie.", vide: "L'adresse répond, mais le coffre n'y est pas : Cloudflare a posé une page vide. Efface ce Worker chez Cloudflare, puis relance l'installation.", reseau: "Le coffre ne répond pas encore. Attends une minute après l'installation, puis réessaie." }[x.code] || "Quelque chose a coincé. Réessaie."; }
    b.disabled = false; b.textContent = "Créer";
  };
}
function rejoindre() {
  const d = feuille("J'ai une invitation", `<div class="champ"><label for="ci">Code reçu</label><textarea id="ci" placeholder="PEND2.…" autocapitalize="off" autocorrect="off" spellcheck="false"></textarea></div><p class="alerte" hidden></p><button class="plein large" data-ok>Rejoindre</button>`);
  $("[data-ok]", d).onclick = async e => { const b = e.currentTarget, a = $(".alerte", d); a.hidden = true; b.disabled = true; b.textContent = "Ouverture…"; try { await S.rejoindre($("#ci", d).value); d.clore(); monter(); } catch (x) { a.hidden = false; a.textContent = x.code === "format" ? "Ce code est incomplet. Copie-le en entier, il commence par PEND2." : x.code ? "Ce code ne fonctionne plus. Demande-en un nouveau." : "Pas de réseau, ou code abîmé. Réessaie."; } b.disabled = false; b.textContent = "Rejoindre"; };
}

/* ---------- Montage ---------- */
let vue = "essayer";
function monter() {
  $("#app").innerHTML = `
  <main><section class="vue" id="essayer" aria-label="Essayer"><div class="scene"><div class="corps"></div><div class="vide-scene" hidden></div><div class="plat"></div>
      <div class="haut"><button class="meteo verre" data-a="meteo" hidden></button><span class="ecart"></span><button class="rond verre" data-a="retour" aria-label="Annuler le dernier choix" hidden>${I.retour}</button><button class="rond verre" data-a="vider" aria-label="Tout enlever" hidden>${I.corbeille}</button><button class="rond verre" data-a="hasard" aria-label="Une tenue au hasard">${I.hasard}</button><button class="rond verre" data-a="reglages" aria-label="Réglages">${I.personne}</button></div>
      <button class="suivi verre" data-a="reglages" aria-label="Où en sont les essayages" hidden></button>
      <div class="pied"><button class="puce verre" data-a="rentrer" hidden></button><span></span><button class="plein compact" data-a="proposer" hidden></button></div></div>
    <div class="panneau"><button class="poignee" data-a="panneau" aria-label="Agrandir la liste" aria-expanded="false"></button><div class="puces"></div><div class="bande"></div></div></section>
  <section class="vue defile" id="dressing" aria-label="Dressing"></section><section class="vue defile" id="agenda" aria-label="Agenda"></section></main>
  <nav class="onglets" aria-label="Sections"><button data-v2="essayer">${I.personne}Essayer</button><button data-v2="dressing">${I.cintre}Dressing</button><button data-v2="agenda">${I.calendrier}Agenda</button></nav>`;
  gestes(); aller(vue); meteo(); peindreSuivi();
  if (!S.reglages.vuGlisse && S.lire("base") && vetements().length > 3) setTimeout(() => { if (vue !== "essayer") return; annoncer("Glisse sur la tenue pour en changer"); S.regler({ vuGlisse: true }); }, 1600);
}
function toutPeindre() {
  if (!$(".onglets")) return;
  T.items = T.items.filter(S.lire); const elle = S.role() === "elle";
  $("[data-a=proposer]").textContent = elle ? "Je la mets" : "Proposer";
  if (vue === "essayer") { videScene(); bande(); peindre(); } if (vue === "dressing") dressing(); if (vue === "agenda") agenda();
  const a = S.lire("j-" + auj()), dm = S.lire("j-" + cle(plusJours(new Date(), 1))), n = elle && [a, dm].some(o => o && o.etat === "proposee"), o = $("[data-v2=agenda]"); $(".point", o)?.remove(); if (n) o.insertAdjacentHTML("beforeend", '<span class="point"><span hidden>Nouvelle tenue</span></span>');
}
function aller(v) {
  if (vue !== v) $("#annonce").classList.remove("la");
  vue = v; for (const s of $$(".vue")) s.classList.toggle("la", s.id === v);
  for (const b of $$("[data-v2]")) b.dataset.v2 === v ? b.setAttribute("aria-current", "page") : b.removeAttribute("aria-current");
  toutPeindre();
}
function gestes() {
  const app = $("#app"), sc = $(".scene");
  app.onclick = e => {
    const b = e.target.closest("button"); if (!b || !app.contains(b)) return; const k = b.dataset;
    if (k.v2) { if (vue === k.v2 && k.v2 !== "essayer") $("#" + vue).scrollTo({ top: 0, behavior: "smooth" }); return aller(k.v2); }
    if (k.cat) { T.cat = k.cat; bande(); $(`#essayer .puce[data-cat=${k.cat}]`).scrollIntoView({ inline: "center", block: "nearest" }); $("#essayer .bande").scrollTo(0, 0); return; }
    if (k.d) { T.dressing = k.d; const x = $("#dressing .puces").scrollLeft; dressing(); const p = $("#dressing .puces"); p.scrollLeft = x; $("[aria-pressed=true]", p).scrollIntoView({ inline: "center", block: "nearest" }); return; }
    if (k.valise) return ouvrirValise(k.valise);
    if (k.v) return vue === "essayer" ? basculer(k.v) : fiche(k.v);
    if (k.plat || k.fiche) return fiche(k.plat || k.fiche);
    if (k.jour) { T.jour = k.jour; return agenda(); }
    if (k.sem) { T.jour = cle(plusJours(deCle(T.jour), +k.sem)); return agenda(); }
    if (k.rep) return repondre(k.rep); if (k.voir) return voirTenue(k.voir); if (k.reprendre) return reprendre(k.reprendre);
    if (k.oter) { S.effacer(k.oter); return annoncer("Tenue retirée"); }
    ({ reglages, hasard, proposer, bilan, depenses, semaine: preparerSemaine, valise: nouvelleValise, photo: photoBase, meteo: ville, ajouter: () => ajouter(vue === "essayer" ? T.cat : T.dressing), composer: () => aller("essayer"),
      vider: () => { T.fixes.clear(); changerTenue([]); }, rentrer: () => changerTenue(T.items, !T.rentre),
      retour: () => { const p = T.passe.pop(); if (p) { [T.items, T.rentre] = p; T.items = T.items.filter(S.lire); peindre(); majPieces(); } },
      panneau: () => { if (tire) return; const o = $("#essayer").classList.toggle("ouvert"); b.setAttribute("aria-expanded", o); } }[k.a] || (() => {}))();
  };
  /* Tirer la poignée ouvre ou ferme la liste. */
  const po = $(".poignee"); let py = null, tire = false;
  po.addEventListener("pointerdown", e => { py = e.clientY; po.setPointerCapture(e.pointerId); });
  po.addEventListener("pointerup", e => { const d = e.clientY - py; py = null; if (Math.abs(d) > 24) { tire = true; const o = d < 0; $("#essayer").classList.toggle("ouvert", o); po.setAttribute("aria-expanded", o); setTimeout(() => tire = false, 60); } });
  /* Glisser sur la silhouette change le haut ou le bas ; deux touches zooment. */
  let g = null, der = 0;
  sc.addEventListener("pointerdown", e => { if (e.target.closest("button")) return; g = { x: e.clientX, y: e.clientY, dx: parseFloat(sc.style.getPropertyValue("--dx")) || 0, dy: parseFloat(sc.style.getPropertyValue("--dy")) || 0 }; });
  sc.addEventListener("pointermove", e => { if (!g || !sc.classList.contains("zoom")) return; sc.classList.add("tire"); const r = sc.getBoundingClientRect(), b = (v, m) => Math.max(-m, Math.min(m, v)); sc.style.setProperty("--dx", b(g.dx + (e.clientX - g.x) / 2.3, r.width * .3) + "px"); sc.style.setProperty("--dy", b(g.dy + (e.clientY - g.y) / 2.3, r.height * .3) + "px"); });
  const fin = e => {
    sc.classList.remove("tire"); if (!g) return; const dx = e.clientX - g.x, dy = e.clientY - g.y, r = sc.getBoundingClientRect(), y = (g.y - r.top) / r.height; g = null;
    if (Math.abs(dx) < 8 && Math.abs(dy) < 8) { if (Date.now() - der < 320) { der = 0; const z = sc.classList.toggle("zoom"); sc.style.touchAction = z ? "none" : ""; sc.style.setProperty("--ox", (e.clientX - r.left) / r.width * 100 + "%"); sc.style.setProperty("--oy", y * 100 + "%"); sc.style.setProperty("--dx", "0px"); sc.style.setProperty("--dy", "0px"); } else der = Date.now(); return; }
    if (sc.classList.contains("zoom") || Math.abs(dx) < 44 || Math.abs(dx) < Math.abs(dy) * 1.4) return;
    suivant(y < .56 ? ["haut", "maille", "robe"] : ["bas", "robe"], dx < 0 ? 1 : -1);
  };
  sc.addEventListener("pointerup", fin); sc.addEventListener("pointercancel", () => { g = null; sc.classList.remove("tire"); });
}
function suivant(places, sens) {
  const la = T.items.map(S.lire).find(v => v && places.includes((SOUS[v.sous] || {}).place)), pl = la ? SOUS[la.sous].place : places[0];
  const l = vetements().filter(v => (SOUS[v.sous] || {}).place === pl && !v.sale); if (!l.length || la && l.length < 2) return;
  const i = la ? l.findIndex(v => v.id === la.id) : sens > 0 ? -1 : 0, v = l[(i + sens + l.length) % l.length];
  if (T.cat !== v.cat) { T.cat = v.cat; bande(); } changerTenue(ajouterPiece(T.items, v, S.lire));
  $(`#essayer .piece[data-v="${v.id}"]`)?.scrollIntoView({ inline: "center", block: "nearest", behavior: "smooth" });
}

let attenteRendu = 0;
S.bus.addEventListener("change", () => { cancelAnimationFrame(attenteRendu); attenteRendu = requestAnimationFrame(toutPeindre); });
/* « 3 sur 12 » pendant que les essayages se préparent. */
function peindreSuivi() {
  const z = $(".suivi"), s = Es.suivi; if (!z) return; const actif = !!s.nom, total = s.fait + s.reste;
  z.hidden = !(actif || s.pause && s.reste); if (z.hidden) return;
  z.innerHTML = actif ? `<i class="file"></i><span>${s.part > 0 && s.part < 1 ? `Moteur ${Math.round(s.part * 100)} %` : total > 1 ? `${s.fait + 1} sur ${total}` : s.quoi === "photo" ? "Photo" : "Essayage"}</span>` : `${I.calendrier}<span>${s.pause === "quota" ? `${s.reste} cette nuit` : "En pause"}</span>`;
}
S.bus.addEventListener("essai", peindreSuivi);
S.bus.addEventListener("synchro", () => { if (S.etat.synchro === "refus") annoncer(S.etat.message); });
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible" && $(".onglets")) meteo(); });
if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});
if (navigator.storage && navigator.storage.persist && S.conf.mode === "reel") navigator.storage.persist().catch(() => {});

await S.demarrer();
if (S.conf.mode) { if (S.conf.mode === "demo") T.items = demoDepart(); monter(); } else accueil();
if (S.conf.mode === "reel") Es.lancer();
window.__penderie = { T, S, Sc, Im, Es, aller, changerTenue, inventer };
