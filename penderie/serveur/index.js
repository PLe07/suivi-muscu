/* Penderie, côté Cloudflare (offre gratuite, aucun ordinateur à laisser allumé).
   Deux rôles :
   - un coffre : la base ne contient que des textes chiffrés par les téléphones, illisibles d'ici ;
   - l'essayage : la photo arrive en clair le temps d'un calcul, passe au moteur, et n'est écrite nulle part.
   Le premier téléphone qui se présente pose le code d'accès ; ensuite, sans lui, rien ne répond. */

import { DurableObject } from "cloudflare:workers";

const MOTEUR = "@cf/black-forest-labs/flux-2-klein-4b";
const YEUX = ["@cf/google/gemma-4-26b-a4b-it", "@cf/meta/llama-4-scout-17b-16e-instruct", "@cf/mistralai/mistral-small-3.1-24b-instruct"];
const COMMUNS = {
  "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "Authorization, Content-Type", "Access-Control-Allow-Methods": "GET, POST, PUT, OPTIONS",
  "Access-Control-Expose-Headers": "X-Sur, X-Adresse", "Access-Control-Max-Age": "86400", "Cache-Control": "no-store"
};

/* ---------- Consignes de l'essayage ---------- */
const CORPS = " Keep the same person, same face, same hair, same body shape, same pose, same hands, same background, same lighting and same framing as image 1. Photorealistic, natural fit, realistic folds.";
const IDEM = " Keep everything else in image 1 exactly identical: same person, same pose, same clothes, same background, same lighting, same framing. Photorealistic.";
const CONSIGNES = {
  haut: "Virtual try-on. Replace the top worn by the person in image 1 with an identical copy of the garment shown in image 2: same color, same knit or fabric texture, same pattern, same neckline, same front, same sleeve length, same loose or fitted cut, same details and nothing added. Keep the trousers and the shoes unchanged." + CORPS,
  manteau: "Virtual try-on. The person in image 1 now wears an identical copy of the coat, jacket or cardigan shown in image 2 over their clothes: same color and material, same length, same collar, same closure, same details and nothing added. Keep the trousers and the shoes unchanged." + CORPS,
  bas: "Virtual try-on. In image 1 the legs of the person are hidden behind a flat grey shape. Remove the grey shape completely and show the person wearing the exact trousers from image 2, from the waist down to the ankles. Follow the cut of image 2: same width at the thigh, knee and hem, same length, loose and straight wherever image 2 is loose and straight. Same color, pockets and material. The top is tucked into the trousers at the waist: the whole waistband is visible, with its button and belt loops if image 2 has them. The background is visible around and between the legs. Keep the shoes unchanged." + CORPS,
  jupe: "Virtual try-on. In image 1 the legs of the person are hidden behind a flat grey shape. Remove the grey shape completely and show the person wearing the exact skirt from image 2: one single skirt, same length compared with the body, same width, same pleats, color and material. The top is tucked into the skirt at the waist: the whole waistband is visible. Below the hem, bare natural legs down to the shoes, no leggings, no trousers. Keep the shoes unchanged." + CORPS,
  robe: "Virtual try-on. Replace the top and trousers worn by the person in image 1 with an identical copy of the dress shown in image 2: same color, material and pattern, same cut, neckline, sleeve length and hem length compared with the body, nothing added. Bare natural legs under the dress. Keep the shoes unchanged." + CORPS,
  chaussures: "Replace the shoes worn by the person in image 1 with the exact pair of shoes shown in image 2, worn on both feet, same model, color and material." + IDEM,
  sac: "The exact bag shown in image 2 hangs from the left shoulder of the person in image 1, strap over the shoulder, bag resting flat against the side of the hip. Both arms and hands stay in exactly the same place as in image 1: straight down along the body, hands empty, not touching the bag. Same bag model, color and material." + CORPS,
  echarpe: "The person in image 1 now wears the exact scarf shown in image 2 loosely wrapped around the neck, same color, material and pattern." + IDEM,
  bonnet: "The person in image 1 now wears the exact hat shown in image 2 on the head, same shape, color and material." + IDEM,
  lunettes: "The person in image 1 now wears the exact glasses shown in image 2 on the face, same shape and color." + IDEM
};

/* ---------- Photo de catalogue : la pièce seule, défroissée, bien éclairée ---------- */
/* La description lue sur la photo compte beaucoup : sans elle, une capuche froissée devient un col. */
const CATALOGUE = {
  vetement: ["garment", "front view, laid perfectly flat and symmetrical, sleeves and straps neatly arranged, freshly ironed, no creases", "same color, same fabric, same pattern, same print, same logo, same collar or hood, same pockets, same buttons, same hem, same cut, same length, same proportions"],
  chaussures: ["pair of shoes", "clean, both shoes side by side, three-quarter view, laces neatly tied", "same color, same material, same sole, same laces, same details"],
  accessoire: ["item", "neatly presented, front view", "same shape, same color, same material, same hardware, same details"]
};
const consigneCatalogue = (sous, detail) => { const [quoi, pose, pareil] = CATALOGUE[famille(sous)], Q = quoi[0].toUpperCase() + quoi.slice(1);
  return `Professional e-commerce catalogue photo of the exact ${quoi} shown in image 1${detail ? ": " + detail : ""}. ${Q} alone, ${pose}. Identical ${quoi}: ${pareil}, nothing added and nothing removed. Pure white background, soft even studio light, sharp texture, true colors, centered, the whole item visible with a small margin. No person, no body, no hand, no hanger, no mannequin, no text, no other object.`; };
const famille = s => ["baskets", "bottines", "bottes", "talons", "ballerines", "sandales"].includes(s) ? "chaussures" : ["sac", "ceinture", "echarpe", "bonnet", "lunettes", "bijou", "montre", "gants"].includes(s) ? "accessoire" : "vetement";

/* ---------- Reconnaissance d'un vêtement ---------- */
const SOUS = ["tshirt", "debardeur", "chemise", "polo", "pull", "sweat", "gilet", "jean", "pantalon", "jupe", "short", "legging", "jogging", "robe", "combinaison", "salopette", "manteau", "veste", "blazer", "doudoune", "trench",
  "baskets", "bottines", "bottes", "talons", "ballerines", "sandales", "soutiengorge", "brassiere", "culotte", "ensemble", "bodyl", "gainant", "chaussettes", "socquettes", "hautes", "collants",
  "sac", "ceinture", "echarpe", "bonnet", "lunettes", "bijou", "montre", "gants", "pyjama", "nuisette", "peignoir", "maillot"];
/* Jamais portés sur une vraie personne : ces pièces restent à plat, quoi que dise l'appli. */
const A_PLAT = new Set(["soutiengorge", "brassiere", "culotte", "ensemble", "bodyl", "gainant", "chaussettes", "socquettes", "hautes", "collants", "pyjama", "nuisette", "peignoir", "maillot"]);
const QUESTION = `You catalogue a wardrobe. Look at the single garment or accessory in the photo and answer with one JSON object only, no other text:
{"type": one of ${JSON.stringify(SOUS)}, "nom": short French name of 2 to 4 words such as "Chemise rayée bleue", "chaleur": 1 for light, 2 for mid-season, 3 for warm, "intime": true if it is underwear, lingerie, swimwear, sleepwear or a see-through garment, otherwise false, "porte": true if a person's body is wearing it in the photo, otherwise false, "marque": brand name only if it is clearly readable, otherwise null, "detail": precise English description in 10 to 30 words of what is visible: exact colors, pattern, fabric, neckline or collar or hood, sleeves or straps, closure, pockets, waist, hem, logo}
If the photo mainly shows a price tag, a hang tag, a care label or a receipt instead of a garment, answer only {"type": "etiquette", "marque": brand or null, "reference": the article, model or style number exactly as printed or null, "prix": the price in euros as a number or null, "taille": the size or null}
Meaning of some types: gilet = cardigan or waistcoat, debardeur = tank top or sleeveless top, veste = short jacket, trench = trench or raincoat, soutiengorge = bra, brassiere = sports bra, culotte = any underpants, bodyl = bodysuit underwear, gainant = camisole or shapewear, nuisette = nightgown, maillot = swimsuit or bikini, hautes = knee socks, collants = tights, ballerines = ballet flats or loafers, talons = heels, bonnet = any hat.`;

const texte = (t, code = 200, plus = {}) => new Response(t, { status: code, headers: { ...COMMUNS, "Content-Type": "text/plain; charset=utf-8", ...plus } });
const json = (o, code = 200) => new Response(JSON.stringify(o), { status: code, headers: { ...COMMUNS, "Content-Type": "application/json" } });
const non = (code, erreur) => json({ erreur }, code);
const empreinte = async s => Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s))), b => b.toString(16).padStart(2, "0")).join("");
const jour = () => new Date().toISOString().slice(0, 10);
const IDENT = /^[a-z0-9]{8,40}$/;

/* Le coffre : un objet durable avec sa petite base SQLite. Rien à créer ni à relier à la main au moment de l'installation. */
export class Coffre extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env); this.sql = ctx.storage.sql;
    this.sql.exec(`CREATE TABLE IF NOT EXISTS coffre (id INTEGER PRIMARY KEY CHECK (id = 1), acces TEXT NOT NULL, version INTEGER NOT NULL DEFAULT 0, docs TEXT);
      CREATE TABLE IF NOT EXISTS images (id TEXT NOT NULL, n INTEGER NOT NULL, sur INTEGER NOT NULL, contenu TEXT NOT NULL, maj INTEGER NOT NULL, PRIMARY KEY (id, n));
      CREATE TABLE IF NOT EXISTS reserves (cle TEXT PRIMARY KEY, qui TEXT NOT NULL, fin INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS compteur (jour TEXT PRIMARY KEY, essais INTEGER NOT NULL)`);
  }
  /* Une requête, sa première ligne ou rien. */
  un(requete, ...valeurs) { return this.sql.exec(requete, ...valeurs).toArray()[0] ?? null; }
}
const coffreDe = env => env.COFFRE.get(env.COFFRE.idFromName("coffre"));
/* L'erreur du moteur, traduite pour l'appli : quota du jour épuisé, saturation passagère, ou panne. */
function panne(e) {
  const m = String(e && e.message || e), c = e && (e.internalCode || e.code);
  if (c === 3036 || /3036|4006|daily free|neurons|account limited/i.test(m)) return non(429, "quota");
  if (c === 3040 || /3040|capacity|timeout|3007|3008/i.test(m)) return non(503, "sature");
  return json({ erreur: "moteur", detail: m.slice(0, 200) }, 502);
}

async function regarder(ai, image) {
  let derniere;
  for (const m of YEUX) {
    try {
      const r = await ai.run(m, { messages: [{ role: "user", content: [{ type: "text", text: QUESTION }, { type: "image_url", image_url: { url: image } }] }], max_tokens: 420, temperature: 0 });
      const t = typeof r === "string" ? r : r.response ?? r.choices?.[0]?.message?.content ?? "", o = typeof t === "object" ? t : JSON.parse(/\{[\s\S]*\}/.exec(t)[0]);
      const mot = (v, n) => v && v !== "null" ? String(v).slice(0, n) : "";
      if (o.type === "etiquette") return { type: "etiquette", intime: true, porte: false, marque: mot(o.marque, 40), reference: mot(o.reference, 40), prix: Number(o.prix) > 0 ? Number(o.prix) : null, taille: mot(o.taille, 12) };
      if (!SOUS.includes(o.type)) throw new Error("type inconnu");
      return { porte: o.porte !== false, marque: mot(o.marque, 40), detail: mot(o.detail, 260).replace(/[^\w,'%-]+/g, " ").trim(), type: o.type, nom: String(o.nom || "").slice(0, 40), chaleur: [1, 2, 3].includes(o.chaleur) ? o.chaleur : 2, intime: o.intime !== false || A_PLAT.has(o.type) };
    } catch (e) { derniere = e; if (panne(e).status === 429) throw e; }
  }
  throw derniere;
}
async function versDonnees(b) {
  const o = new Uint8Array(await b.arrayBuffer()); let s = ""; for (let i = 0; i < o.length; i += 0x8000) s += String.fromCharCode.apply(null, o.subarray(i, i + 0x8000));
  return "data:image/jpeg;base64," + btoa(s);
}
async function essayer(req, env) {
  const f = await req.formData(), sorte = f.get("sorte"), personne = f.get("personne"), vetement = f.get("vetement");
  if (!Object.hasOwn(CONSIGNES, sorte) || !(personne instanceof Blob) || !(vetement instanceof Blob) || personne.size > 1e6 || vetement.size > 1e6) return non(400, "demande");
  const cote = n => Math.min(1536, Math.max(256, (Number(f.get(n)) || 1024) >> 4 << 4));
  /* Dessous, bain, nuit et transparent ne sont jamais portés sur la photo, même mal rangés. Dans le doute, on s'arrête. */
  const v = await regarder(env.AI, await versDonnees(vetement));
  if (v.intime) return non(422, "plat");
  return peindre(env, CONSIGNES[sorte], [personne, vetement], cote("largeur"), cote("hauteur"), f.get("graine"));
}
async function peindre(env, consigne, images, largeur, hauteur, graine) {
  const g = new FormData();
  g.append("prompt", consigne); images.forEach((b, i) => g.append("input_image_" + i, b, i + ".jpg"));
  g.append("width", String(largeur)); g.append("height", String(hauteur)); g.append("seed", String(Number(graine) || 7));
  /* La réponse repart telle quelle, sans être lue ici : l'offre gratuite ne laisse que 10 ms de calcul par demande. */
  const corps = new Response(g), r = await env.AI.run(MOTEUR, { multipart: { body: corps.body, contentType: corps.headers.get("content-type") } }, { returnRawResponse: true });
  if (!r.ok) { const e = await r.json().catch(() => ({})), x = e.internalCode ? { internalCode: e.internalCode, message: e.description } : { internalCode: e.errors?.[0]?.code, message: e.errors?.[0]?.message || "réponse " + r.status }; return panne(x); }
  await coffreDe(env).un("INSERT INTO compteur (jour, essais) VALUES (?1, 1) ON CONFLICT (jour) DO UPDATE SET essais = essais + 1", jour());
  return new Response(r.body, { headers: { ...COMMUNS, "Content-Type": "application/json" } });
}
/* La pièce photographiée au téléphone devient une photo de catalogue. Un dessous ou un maillot porté par quelqu'un est refusé. */
async function cataloguer(req, env) {
  const f = await req.formData(), piece = f.get("piece"), sous = f.get("sous");
  if (!(piece instanceof Blob) || piece.size > 1e6 || !SOUS.includes(sous)) return non(400, "demande");
  const v = await regarder(env.AI, await versDonnees(piece));
  if (v.porte && (v.intime || A_PLAT.has(sous))) return non(422, "plat");
  return peindre(env, consigneCatalogue(sous, v.detail), [piece], 1024, 1024, f.get("graine"));
}
/* La page ou la photo d'une boutique, que le téléphone ne peut pas lire lui-même. Elle repart sans être lue ni gardée. */
async function ailleurs(adresse) {
  let u; try { u = new URL(adresse); } catch { return non(400, "lien"); }
  if (u.protocol !== "https:" || u.port || !u.hostname.includes(".") || /^[\d.]+$|^\[/.test(u.hostname)) return non(400, "lien");
  const r = await fetch(u, { headers: { "User-Agent": "Mozilla/5.0 (compatible; Penderie/1.0; apercu de lien)", "Accept-Language": "fr-FR,fr;q=0.9", "Accept": "text/html,image/webp,image/jpeg,image/png,*/*;q=0.5" }, signal: AbortSignal.timeout(15000) }).catch(() => null);
  if (!r || !r.ok) return non(424, "boutique");
  const t = r.headers.get("Content-Type") || "";
  if (!/^(text\/html|application\/xhtml|image\/(jpeg|png|webp))/i.test(t) || Number(r.headers.get("Content-Length")) > 12e6) return non(424, "boutique");
  return new Response(r.body, { headers: { ...COMMUNS, "Content-Type": t, "X-Adresse": r.url || u.href, "X-Content-Type-Options": "nosniff", "Content-Security-Policy": "sandbox" } });
}

async function repondre(req, env) {
  const u = new URL(req.url), [, zone = "", a, b, c] = u.pathname.split("/"), db = coffreDe(env), m = req.method;
  if (m === "OPTIONS") return new Response(null, { status: 204, headers: COMMUNS });
  if (!zone && m === "GET") {
    return json({ penderie: 1, pris: !!(await db.un("SELECT 1 FROM coffre")) });
  }
  const code = /^Bearer ([\w-]{40,100})$/.exec(req.headers.get("Authorization") || "")?.[1];
  if (!code) return non(401, "acces");
  const e = await empreinte(code);
  if (zone === "ouvrir" && m === "POST") {
    await db.un("INSERT INTO coffre (id, acces) VALUES (1, ?1) ON CONFLICT (id) DO NOTHING", e);
    const l = await db.un("SELECT acces, version FROM coffre");
    return l.acces === e ? json({ v: l.version }) : non(409, "pris");
  }
  const coffre = await db.un("SELECT acces, version FROM coffre");
  if (!coffre || coffre.acces !== e) return non(401, "acces");

  if (zone === "docs" && m === "GET") {
    if (Number(u.searchParams.get("v")) === coffre.version) return json({ v: coffre.version });
    const l = await db.un("SELECT version, docs FROM coffre");
    return json({ v: l.version, docs: l.docs });
  }
  if (zone === "docs" && m === "PUT") {
    const t = await req.text(); if (t.length > 1.9e6) return non(413, "plein");
    const r = await db.un("UPDATE coffre SET docs = ?1, version = version + 1 WHERE version = ?2 RETURNING version", t, Number(u.searchParams.get("v")));
    return r ? json({ v: r.version }) : non(409, "decale");
  }
  if (zone === "images" && IDENT.test(a || "") && /^\d{1,2}$/.test(b || "")) {
    if (m === "GET") { const l = await db.un("SELECT sur, contenu FROM images WHERE id = ?1 AND n = ?2", a, +b); return l ? texte(l.contenu, 200, { "X-Sur": String(l.sur) }) : non(404, "absente"); }
    if (m === "PUT" && /^\d{1,2}$/.test(c || "")) {
      const t = await req.text(); if (!t || t.length > 1.5e6) return non(413, "plein");
      await db.un("INSERT INTO images (id, n, sur, contenu, maj) VALUES (?1, ?2, ?3, ?4, ?5) ON CONFLICT (id, n) DO UPDATE SET sur = ?3, contenu = ?4, maj = ?5", a, +b, +c, t, Date.now());
      return json({ ok: 1 });
    }
  }
  if (zone === "menage" && m === "POST") {
    const o = await req.json();
    if (Array.isArray(o.jeter)) await db.un("DELETE FROM images WHERE id IN (SELECT value FROM json_each(?1))", JSON.stringify(o.jeter));
    /* Les orphelines : ce que plus rien ne cite, sauf ce qu'un téléphone vient peut-être de déposer. */
    if (Array.isArray(o.garder)) await db.un("DELETE FROM images WHERE maj < ?2 AND id NOT IN (SELECT value FROM json_each(?1))", JSON.stringify(o.garder), Date.now() - (o.tout ? 0 : 36e5));
    return json({ ok: 1 });
  }
  /* Un vêtement ne se calcule que sur un téléphone à la fois. */
  if (zone === "reserver" && m === "POST") {
    const o = await req.json(), t = Date.now();
    if (o.rendre) { await db.un("DELETE FROM reserves WHERE cle = ?1 AND qui = ?2", String(o.cle), String(o.qui)); return json({ ok: 1 }); }
    const r = await db.un("INSERT INTO reserves (cle, qui, fin) VALUES (?1, ?2, ?3) ON CONFLICT (cle) DO UPDATE SET qui = ?2, fin = ?3 WHERE fin < ?4 OR qui = ?2 RETURNING qui", String(o.cle), String(o.qui), t + 18e4, t);
    return json({ ok: r ? 1 : 0 });
  }
  if (zone === "jour" && m === "GET") return json({ essais: (await db.un("SELECT essais FROM compteur WHERE jour = ?1", jour()))?.essais || 0 });
  if (zone === "detourer" && m === "POST") {
    if (Number(req.headers.get("Content-Length")) > 5e6) return non(413, "plein");
    const r = (await env.IMAGES.input(req.body).transform({ width: 1024, height: 1024, fit: "scale-down", segment: "foreground" }).output({ format: "image/webp", quality: 60 })).response();
    return new Response(r.body, { status: r.status, headers: { ...COMMUNS, "Content-Type": r.headers.get("Content-Type") || "image/webp" } });
  }
  if (zone === "regarder" && m === "POST") return json(await regarder(env.AI, await versDonnees(await req.blob())));
  if (zone === "essayer" && m === "POST") return essayer(req, env);
  if (zone === "cataloguer" && m === "POST") return cataloguer(req, env);
  if (zone === "ailleurs" && m === "GET") return ailleurs(u.searchParams.get("u"));
  return non(404, "inconnu");
}

export default {
  async fetch(req, env) {
    try { return await repondre(req, env); } catch (e) { return panne(e); }
  }
};
