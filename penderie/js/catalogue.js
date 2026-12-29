/* Le catalogue : toutes les catégories, et la façon dont chacune se montre.
   rendu : catégorie passée au moteur d'essayage. Absent = toujours présenté à plat.
   z     : ordre d'empilement sur la photo.
   place : une seule pièce par place dans une tenue. */
export const CATEGORIES = [
  { id: "hauts", nom: "Hauts", un: "haut", sous: [
    { id: "tshirt", nom: "T-shirt", rendu: "tops", z: 20, place: "haut" },
    { id: "debardeur", nom: "Débardeur, top", rendu: "tops", z: 20, place: "haut" },
    { id: "chemise", g: "f", nom: "Chemise, blouse", rendu: "tops", z: 20, place: "haut" },
    { id: "polo", nom: "Polo", rendu: "tops", z: 20, place: "haut" },
    { id: "pull", nom: "Pull", rendu: "tops", z: 24, place: "maille" },
    { id: "sweat", nom: "Sweat", rendu: "tops", z: 24, place: "maille" },
    { id: "gilet", nom: "Gilet", rendu: "tops", z: 30, place: "gilet" }
  ] },
  { id: "bas", nom: "Bas", un: "bas", sous: [
    { id: "jean", nom: "Jean", rendu: "bottoms", z: 12, place: "bas" },
    { id: "pantalon", nom: "Pantalon", rendu: "bottoms", z: 12, place: "bas" },
    { id: "jupe", g: "f", nom: "Jupe", rendu: "bottoms", z: 12, place: "bas" },
    { id: "short", nom: "Short", rendu: "bottoms", z: 12, place: "bas" },
    { id: "legging", nom: "Legging", rendu: "bottoms", z: 12, place: "bas" },
    { id: "jogging", nom: "Jogging", rendu: "bottoms", z: 12, place: "bas" }
  ] },
  { id: "robes", nom: "Robes", un: "robe", sous: [
    { id: "robe", g: "f", nom: "Robe", rendu: "one-pieces", z: 18, place: "robe" },
    { id: "combinaison", g: "f", nom: "Combinaison", rendu: "one-pieces", z: 18, place: "robe" },
    { id: "salopette", g: "f", nom: "Salopette", rendu: "one-pieces", z: 22, place: "robe" }
  ] },
  { id: "manteaux", nom: "Manteaux", un: "manteau", sous: [
    { id: "manteau", nom: "Manteau", rendu: "tops", z: 40, place: "manteau" },
    { id: "veste", g: "f", nom: "Veste", rendu: "tops", z: 40, place: "manteau" },
    { id: "blazer", nom: "Blazer", rendu: "tops", z: 40, place: "manteau" },
    { id: "doudoune", g: "f", nom: "Doudoune", rendu: "tops", z: 40, place: "manteau" },
    { id: "trench", nom: "Trench, imper", rendu: "tops", z: 40, place: "manteau" }
  ] },
  { id: "chaussures", nom: "Chaussures", un: "paire", sous: [
    { id: "baskets", g: "fp", nom: "Baskets", rendu: "shoes", z: 8, place: "chaussures" },
    { id: "bottines", g: "fp", nom: "Bottines", rendu: "shoes", z: 8, place: "chaussures" },
    { id: "bottes", g: "fp", nom: "Bottes", rendu: "shoes", z: 14, place: "chaussures" },
    { id: "talons", g: "mp", nom: "Talons", rendu: "shoes", z: 8, place: "chaussures" },
    { id: "ballerines", g: "fp", nom: "Ballerines, mocassins", rendu: "shoes", z: 8, place: "chaussures" },
    { id: "sandales", g: "fp", nom: "Sandales", rendu: "shoes", z: 8, place: "chaussures" }
  ] },
  { id: "dessous", nom: "Dessous", un: "dessous", prive: true, sous: [
    { id: "soutiengorge", nom: "Soutien-gorge", place: "soutien" },
    { id: "brassiere", g: "f", nom: "Brassière", place: "soutien" },
    { id: "culotte", g: "f", nom: "Culotte", place: "culotte" },
    { id: "ensemble", nom: "Ensemble", place: "ensemble" },
    { id: "bodyl", nom: "Body", place: "ensemble" },
    { id: "gainant", nom: "Caraco, gainant", place: "caraco" }
  ] },
  { id: "chaussettes", nom: "Chaussettes", un: "paire", sous: [
    { id: "chaussettes", g: "fp", nom: "Chaussettes", place: "chaussettes" },
    { id: "socquettes", g: "fp", nom: "Socquettes", place: "chaussettes" },
    { id: "hautes", g: "fp", nom: "Chaussettes hautes", place: "chaussettes" },
    { id: "collants", g: "mp", nom: "Collants", place: "collants" }
  ] },
  { id: "accessoires", nom: "Accessoires", un: "accessoire", sous: [
    { id: "sac", nom: "Sac", rendu: "accessory", z: 60, place: "sac" },
    { id: "ceinture", g: "f", nom: "Ceinture", place: "ceinture" },
    { id: "echarpe", g: "f", nom: "Écharpe, foulard", rendu: "accessory", z: 50, place: "echarpe" },
    { id: "bonnet", nom: "Bonnet, chapeau", rendu: "accessory", z: 55, place: "tete" },
    { id: "lunettes", g: "fp", nom: "Lunettes", rendu: "accessory", z: 54, place: "lunettes" },
    { id: "bijou", nom: "Bijou", place: "bijou", plusieurs: true },
    { id: "montre", g: "f", nom: "Montre", place: "montre" },
    { id: "gants", g: "mp", nom: "Gants", place: "gants" }
  ] },
  { id: "nuit", nom: "Nuit et bain", un: "tenue", prive: true, sous: [
    { id: "pyjama", nom: "Pyjama", place: "nuit" },
    { id: "nuisette", g: "f", nom: "Chemise de nuit", place: "nuit" },
    { id: "peignoir", nom: "Peignoir", place: "peignoir" },
    { id: "maillot", nom: "Maillot de bain", place: "maillot" }
  ] }
];

export const SOUS = {};
export const CAT = {};
for (const c of CATEGORIES) { CAT[c.id] = c; for (const s of c.sous) SOUS[s.id] = Object.assign({ cat: c.id }, s); }

/* Une robe remplace le haut et le bas, un ensemble remplace soutien-gorge et culotte. */
const CONFLITS = {
  robe: ["haut", "maille", "bas"], haut: ["robe"], bas: ["robe"],
  ensemble: ["soutien", "culotte"], soutien: ["ensemble"], culotte: ["ensemble"]
};
export function ajouterPiece(items, v, lire) {
  if (items.includes(v.id)) return items.filter(i => i !== v.id);
  const s = SOUS[v.sous] || {};
  const dehors = new Set(CONFLITS[s.place] || []);
  if (!s.plusieurs) dehors.add(s.place);
  if (v.sous === "salopette") { dehors.delete("haut"); dehors.delete("maille"); }
  const reste = items.filter(i => { const o = lire(i); return o && !dehors.has((SOUS[o.sous] || {}).place); });
  return reste.concat(v.id);
}

/* Couleurs nommées, pour décrire, filtrer et accorder. */
export const COULEURS = [
  ["noir", 25, 25, 27], ["gris", 135, 136, 140], ["blanc", 243, 243, 242], ["crème", 232, 220, 198],
  ["beige", 201, 178, 145], ["camel", 176, 124, 72], ["marron", 92, 62, 45], ["rouge", 190, 38, 42],
  ["bordeaux", 108, 27, 42], ["rose", 232, 156, 178], ["fuchsia", 208, 40, 122], ["orange", 226, 118, 44],
  ["jaune", 236, 200, 70], ["kaki", 104, 104, 70], ["vert", 48, 118, 76], ["menthe", 160, 208, 184],
  ["turquoise", 46, 156, 164], ["bleu ciel", 150, 190, 226], ["bleu", 44, 92, 178], ["jean", 86, 112, 146],
  ["marine", 28, 38, 68], ["violet", 106, 66, 148], ["lilas", 190, 168, 214]
];
export const NEUTRES = new Set(["noir", "gris", "blanc", "crème", "beige", "camel", "marron", "marine", "jean"]);
export const cssCouleur = n => { const c = COULEURS.find(x => x[0] === n); return c ? `rgb(${c[1]} ${c[2]} ${c[3]})` : "transparent"; };
export const CHALEUR = ["Léger", "Mi-saison", "Chaud"];

const FEM = { noir: "noire", gris: "grise", blanc: "blanche", vert: "verte", bleu: "bleue", violet: "violette" };
const PLUR = { noir: "noirs", blanc: "blancs", beige: "beiges", rouge: "rouges", rose: "roses", jaune: "jaunes", vert: "verts", bleu: "bleus", violet: "violets", turquoise: "turquoise" };
export function accorder(k, g = "m") {
  if (g === "f") return FEM[k] || k;
  if (g === "mp") return PLUR[k] || k;
  if (g === "fp") return FEM[k] ? FEM[k] + "s" : PLUR[k] || k;
  return k;
}
/* La façon de rendre une pièce sur la photo ; rien pour ce qui reste à plat. */
const SORTES = { hauts: "haut", manteaux: "manteau", bas: "bas", robes: "robe", chaussures: "chaussures" }, POSES = ["sac", "echarpe", "bonnet", "lunettes"];
export const sorte = v => v.sous === "gilet" ? "manteau" : v.sous === "jupe" ? "jupe" : SORTES[v.cat] || (v.cat === "accessoires" && POSES.includes(v.sous) ? v.sous : null);
