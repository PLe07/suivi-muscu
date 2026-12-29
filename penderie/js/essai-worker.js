/* Le calcul des essayages, à l'écart de l'écran pour que l'appli reste fluide. */
importScripts("moteur.js");
const M = self.Moteur; let session = null, base = null;
/* Le modèle qui reconnaît les parties du corps : 65 Mo, téléchargés une seule fois, puis gardés dans le téléphone. */
async function modele() {
  if (!self.ort) { importScripts("../vendor/ort.wasm.min.js"); ort.env.wasm.wasmPaths = new URL("../vendor/", self.location.href).href; ort.env.wasm.numThreads = 1; }
  return session ||= (async () => {
    const r = await fetch("../modele/parties.onnx"); if (!r.ok) throw new Error("modèle");
    const total = +r.headers.get("content-length") || 65273493, l = r.body.getReader(), o = new Uint8Array(65273493); let n = 0;
    for (;;) { const { done, value } = await l.read(); if (done) break; o.set(value, n); n += value.length; postMessage({ part: Math.min(1, n / total) }); }
    if (n !== o.length) throw new Error("modèle incomplet");
    return ort.InferenceSession.create(o, { executionProviders: ["wasm"] });
  })().catch(e => { session = null; throw e; });
}
async function parties(c) {
  const s = await modele(), r = await s.run({ x: new ort.Tensor("float32", M.entreeParties(c, M.L, M.H), [1, 3, 576, 384]) });
  return M.lireParties(r.y.data);
}
const versRvba = (c, w, h) => { const d = new Uint8ClampedArray(w * h * 4); for (let i = 0, j = 0; j < c.length; i += 4, j += 3) { d[i] = c[j]; d[i + 1] = c[j + 1]; d[i + 2] = c[j + 2]; d[i + 3] = 255; } return d; };
const voile = m => { const d = new Uint8ClampedArray(m.length * 4); for (let i = 0; i < m.length; i++) d[i * 4 + 3] = m[i] * 255; return d; };

const FAIRE = {
  /* Contour fin d'une photo, depuis un masque grossier. */
  affiner({ rvba, w, h, masque }) {
    const c = M.sansAlpha(rvba), a = M.contour(c, masque.m, masque.w, masque.h, w, h), d = versRvba(M.degrisser(c, a, w, h), w, h);
    for (let i = 0; i < a.length; i++) d[i * 4 + 3] = a[i] * 255; return { rvba: d };
  },
  async base({ version, rvba }) {
    if (base && base.version === version) return {};
    const b = M.base(rvba); b.parties = await parties(b.net); M.verifierPersonne(b.parties); b.version = version; base = b; return {};
  },
  preparer({ sorte }) { const p = M.preparer(base, sorte); base.cadre = p.cadre; return { cadre: p.cadre, entree: p.entree, sortie: p.sortie, rvba: versRvba(p.image, ...p.entree) }; },
  async calque({ rvba, w, h, masque, sorte, vet }) {
    const g = M.replacer(base, base.cadre, M.sansAlpha(rvba), w, h), r = await parties(g), c = M.calque(base, g, r, masque, sorte, vet), k = { largeur: M.L / 2, hauteur: M.H / 2, piece: c.piece, raccord: c.raccord };
    if (c.gomme) k.gomme = voile(c.gomme); if (c.coupe) k.coupe = voile(c.coupe); if (c.pan) k.pan = voile(c.pan); return k;
  }
};
let file = Promise.resolve();
onmessage = e => { const { n, quoi, d } = e.data; file = file.then(async () => { try { postMessage({ n, r: await FAIRE[quoi](d) }); } catch (x) { postMessage({ n, erreur: x.message, refus: !!x.refus }); } }); };
