/* Détourage sur le téléphone : la photo ne part nulle part pour ça. */
importScripts("../vendor/ort.wasm.min.js");
ort.env.wasm.wasmPaths = new URL("../vendor/", self.location.href).href;
ort.env.wasm.numThreads = 1;
let session = null;
const T = 320, M = [.485, .456, .406], E = [.229, .224, .225];
onmessage = async e => {
  const { n, px } = e.data;
  try {
    session ||= ort.InferenceSession.create("../modele/detourage.onnx", { executionProviders: ["wasm"] });
    const s = await session;
    if (!px) return postMessage({ n, pret: true });
    let max = 1; for (let i = 0; i < px.length; i += 4) max = Math.max(max, px[i], px[i + 1], px[i + 2]);
    const t = new Float32Array(3 * T * T);
    for (let i = 0; i < T * T; i++) for (let c = 0; c < 3; c++) t[c * T * T + i] = (px[i * 4 + c] / max - M[c]) / E[c];
    const r = await s.run({ [s.inputNames[0]]: new ort.Tensor("float32", t, [1, 3, T, T]) });
    const d = r[s.outputNames[0]].data.slice(0, T * T);
    let a = Infinity, b = -Infinity; for (const v of d) { if (v < a) a = v; if (v > b) b = v; }
    for (let i = 0; i < d.length; i++) d[i] = (d[i] - a) / (b - a || 1);
    postMessage({ n, masque: d }, [d.buffer]);
  } catch (err) { session = null; postMessage({ n, erreur: String(err && err.message || err) }); }
};
