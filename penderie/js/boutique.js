/* Retrouver un produit : le lien ou la photo copiés sur le site d'une marque. */
import { serveur } from "./store.js";

export const lirePrix = t => { const s = String(t ?? "").replace(/\s/g, "").replace(/[^\d.,]/g, ""), d = Math.max(s.lastIndexOf(","), s.lastIndexOf(".")), fin = d >= 0 && s.length - d <= 3 ? d : s.length, n = parseFloat(s.slice(0, fin).replace(/[.,]/g, "") + "." + s.slice(fin + 1)); return n >= 0 && n < 1e6 ? Math.round(n * 100) / 100 : null; };
export const lienDe = t => (/https:\/\/[^\s<>"']+/.exec(t || "") || [""])[0];

/* Ce qui attend dans le presse-papiers : une image d'abord, sinon un lien. */
export async function presse() {
  const l = await navigator.clipboard.read();
  for (const i of l) { const t = i.types.find(t => t.startsWith("image/")); if (t) return { image: await i.getType(t) }; }
  for (const t of ["text/uri-list", "text/plain"]) for (const i of l) if (i.types.includes(t)) { const u = lienDe(await (await i.getType(t)).text()); if (u) return { lien: u }; }
  return {};
}
const ailleurs = u => serveur("/ailleurs?u=" + encodeURIComponent(u), { brut: true, delai: 25000 });
export const photoDe = async u => (await ailleurs(u)).blob();

/* La page est lue sans être affichée : aucun script ne tourne, aucune image ne se charge. */
export async function lireBoutique(lien) {
  const r = await ailleurs(lien), ou = r.headers.get("X-Adresse") || lien;
  if ((r.headers.get("Content-Type") || "").startsWith("image/")) return { images: [lien], infos: {} };
  return lirePage(await r.text(), ou);
}
export function lirePage(html, adresse) {
  const p = new DOMParser().parseFromString(html, "text/html"), metas = n => [...p.querySelectorAll(`meta[property="${n}"],meta[name="${n}"]`)].map(m => m.content.trim()).filter(Boolean);
  let produit = null; const plat = v => v == null ? [] : Array.isArray(v) ? v.flatMap(plat) : [v];
  const chercher = (o, n = 0) => {
    if (!o || typeof o !== "object" || n > 6 || produit) return;
    if (Array.isArray(o)) return o.forEach(x => chercher(x, n + 1));
    if (plat(o["@type"]).some(t => /^(https?:\/\/schema\.org\/)?(Product|ProductGroup|IndividualProduct)$/.test(t))) { produit = o; return; }
    for (const k of ["@graph", "mainEntity", "itemListElement", "item"]) chercher(o[k], n + 1);
  };
  for (const s of p.querySelectorAll('script[type="application/ld+json"]')) try { chercher(JSON.parse(s.textContent)); } catch { /* fiche abîmée */ }
  const q = produit || {}, choix = plat(q.hasVariant)[0] || {}, offre = plat(q.offers || choix.offers)[0] || {}, detail = plat(offre.priceSpecification)[0] || {};
  const devise = offre.priceCurrency || detail.priceCurrency || metas("product:price:currency")[0] || metas("og:price:currency")[0] || "EUR";
  const prix = devise === "EUR" ? lirePrix(offre.price ?? offre.lowPrice ?? detail.price ?? metas("product:price:amount")[0] ?? metas("og:price:amount")[0]) : null;
  const vues = new Map(), images = [...plat(q.image), ...plat(choix.image), ...metas("og:image"), ...metas("og:image:secure_url"), ...metas("twitter:image")].map(i => typeof i === "string" ? i : i.contentUrl || i.url || "").filter(Boolean);
  for (const i of images) try { const u = new URL(i, adresse); if (u.protocol === "http:") u.protocol = "https:"; if (u.protocol === "https:" && !/\.svg$|logo/i.test(u.pathname)) vues.has(u.host + u.pathname) || vues.set(u.host + u.pathname, u.href); } catch { /* adresse abîmée */ }
  const marque = typeof q.brand === "string" ? q.brand : q.brand && q.brand.name || metas("product:brand")[0] || metas("og:site_name")[0] || new URL(adresse).hostname.replace(/^www\.|\.[a-z.]+$/g, "");
  const nom = String(q.name || metas("og:title")[0] || p.title || "").split(/\s+[|–—]\s+|\s+-\s+(?=[^-]*$)/)[0].trim();
  return { images: [...vues.values()].slice(0, 9), infos: { nom: decoder(nom).slice(0, 40), marque: decoder(String(marque)).slice(0, 40), reference: String(q.mpn || q.sku || q.productGroupID || q.productID || choix.sku || metas("product:retailer_item_id")[0] || "").slice(0, 40), prix, lien: adresse } };
}
const decoder = t => { const a = document.createElement("textarea"); a.innerHTML = t; return a.value; };
/* Sans lien : la recherche d'images, avec la marque et la référence de l'étiquette. */
export const recherche = (...mots) => "https://www.google.com/search?udm=2&q=" + encodeURIComponent(mots.filter(Boolean).join(" "));
