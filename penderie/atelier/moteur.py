"""Moteur d'essayage de Penderie. Tout tourne sur la machine : aucune photo n'est envoyée à un service.

Chaque pièce est rendue une seule fois sur la photo de base par FLUX.2 klein 4B (licence Apache 2.0, 4 bits, puce Apple),
puis découpée en calque. L'appli empile ensuite les calques, donc une tenue s'affiche sans attendre.
"""
import os, sys, tempfile
import cv2
import numpy as np
import onnxruntime as ort
import torch
import torch.nn as nn
import torch.nn.functional as F
from PIL import Image

L, H, l, h = 1080, 1620, 576, 864
FOND = (232, 233, 236)
HAUT, ROBE, JUPE, PANT, CEINT, ECHARPE = 3, 4, 5, 6, 7, 10
SAC, CHAPEAU, LUNETTES = 8, 9, 11
BRAS, MAINS, JAMBES, PIEDS, TORSE = 12, 13, 14, 15, 16
HABITS = [HAUT, ROBE, JUPE, PANT, CEINT, ECHARPE]
# Ce qu'on garde du rendu, par sorte de pièce.
CIBLES = {"haut": [HAUT, ROBE, ECHARPE], "manteau": [HAUT, ROBE, ECHARPE, CEINT], "bas": [JUPE, PANT, CEINT], "jupe": [JUPE, PANT, CEINT, ROBE], "robe": [HAUT, ROBE, JUPE, PANT, CEINT],
          "chaussures": [PIEDS], "sac": [SAC], "echarpe": [ECHARPE], "bonnet": [CHAPEAU], "lunettes": [LUNETTES]}
VETEMENTS = ("haut", "manteau", "bas", "jupe", "robe")
TAILLE = (832, 1248)
CORPS = " Keep the same person, same face, same hair, same body shape, same pose, same hands, same background, same lighting and same framing as image 1. Photorealistic, natural fit, realistic folds."
IDEM = " Keep everything else in image 1 exactly identical: same person, same pose, same clothes, same background, same lighting, same framing. Photorealistic."
CONSIGNES = {
    "haut": "Virtual try-on. Replace the top worn by the person in image 1 with an identical copy of the garment shown in image 2: same color, same knit or fabric texture, same pattern, same neckline, same front, same sleeve length, same loose or fitted cut, same details and nothing added. Keep the trousers and the shoes unchanged." + CORPS,
    "manteau": "Virtual try-on. The person in image 1 now wears an identical copy of the coat, jacket or cardigan shown in image 2 over their clothes: same color and material, same length, same collar, same closure, same details and nothing added. Keep the trousers and the shoes unchanged." + CORPS,
    "bas": "Virtual try-on. In image 1 the legs of the person are hidden behind a flat grey shape. Remove the grey shape completely and show the person wearing the exact trousers from image 2, from the waist down to the ankles. Follow the cut of image 2: same width at the thigh, knee and hem, same length, loose and straight wherever image 2 is loose and straight. Same color, pockets and material. The top is tucked into the trousers at the waist: the whole waistband is visible, with its button and belt loops if image 2 has them. The background is visible around and between the legs. Keep the shoes unchanged." + CORPS,
    "jupe": "Virtual try-on. In image 1 the legs of the person are hidden behind a flat grey shape. Remove the grey shape completely and show the person wearing the exact skirt from image 2: one single skirt, same length compared with the body, same width, same pleats, color and material. The top is tucked into the skirt at the waist: the whole waistband is visible. Below the hem, bare natural legs down to the shoes, no leggings, no trousers. Keep the shoes unchanged." + CORPS,
    "robe": "Virtual try-on. Replace the top and trousers worn by the person in image 1 with an identical copy of the dress shown in image 2: same color, material and pattern, same cut, neckline, sleeve length and hem length compared with the body, nothing added. Bare natural legs under the dress. Keep the shoes unchanged." + CORPS,
    "chaussures": "Replace the shoes worn by the person in image 1 with the exact pair of shoes shown in image 2, worn on both feet, same model, color and material." + IDEM,
    "sac": "The exact bag shown in image 2 hangs from the left shoulder of the person in image 1, strap over the shoulder, bag resting flat against the side of the hip. Both arms and hands stay in exactly the same place as in image 1: straight down along the body, hands empty, not touching the bag. Same bag model, color and material." + CORPS,
    "echarpe": "The person in image 1 now wears the exact scarf shown in image 2 loosely wrapped around the neck, same color, material and pattern." + IDEM,
    "bonnet": "The person in image 1 now wears the exact hat shown in image 2 on the head, same shape, color and material." + IDEM,
    "lunettes": "The person in image 1 now wears the exact glasses shown in image 2 on the face, same shape and color." + IDEM,
}
# Seules ces catégories se rendent sur la photo. Dessous, chaussettes, nuit et bain restent toujours à plat.
CATEGORIES = {"hauts", "bas", "robes", "manteaux", "chaussures", "accessoires"}


class Refus(Exception):
    """Le rendu est refusé ; l'appli présente alors la pièce à plat."""


class Agrandisseur(nn.Module):
    def __init__(self, n=64, k=32, e=4):
        super().__init__()
        c = [nn.Conv2d(3, n, 3, 1, 1), nn.PReLU(n)]
        for _ in range(k):
            c += [nn.Conv2d(n, n, 3, 1, 1), nn.PReLU(n)]
        c.append(nn.Conv2d(n, 3 * e * e, 3, 1, 1))
        self.body, self.up, self.e = nn.ModuleList(c), nn.PixelShuffle(e), e

    def forward(self, x):
        o = x
        for m in self.body:
            o = m(o)
        return self.up(o) + F.interpolate(x, scale_factor=self.e, mode="nearest")


def guide(I, p, r, eps=1e-4):
    b = lambda a: cv2.boxFilter(a, -1, (r, r))
    mI, mp = b(I), b(p)
    a = (b(I * p) - mI * mp) / (b(I * I) - mI * mI + eps)
    return np.clip(b(a) * I + b(mp - a * mI), 0, 1)


def adoucir(x, a, b):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


class Moteur:
    def __init__(self, modeles):
        self.dir = modeles
        self._d = self._a = self._c = self._k = self._h = None

    # ---------- Modèles, chargés seulement quand on s'en sert ----------
    def liberer(self):
        self.ranger_klein()
        self._d = self._a = self._c = self._h = None

    def ranger_klein(self):
        self._k = None
        if "mlx.core" in sys.modules:
            sys.modules["mlx.core"].clear_cache()

    def parties(self, im):
        if self._h is None:
            from fashn_human_parser import FashnHumanParser
            self._h = FashnHumanParser(device="cpu")
        return self._h.predict(np.asarray(im))

    def contour(self, im):
        """Transparence du sujet principal, de 0 à 1, à la taille de l'image (BiRefNet)."""
        self.ranger_klein()  # les deux ensemble rempliraient la mémoire d'un Mac de 16 Go
        if self._d is None:
            o = ort.SessionOptions()
            o.enable_cpu_mem_arena = o.enable_mem_pattern = False
            self._d = ort.InferenceSession(os.path.join(self.dir, "birefnet-lite.onnx"), o, providers=["CPUExecutionProvider"])
        a = np.asarray(im.convert("RGB").resize((1024, 1024), Image.LANCZOS), np.float32) / 255
        a = ((a - [.485, .456, .406]) / [.229, .224, .225]).astype(np.float32).transpose(2, 0, 1)[None]
        m = 1 / (1 + np.exp(-self._d.run(None, {self._d.get_inputs()[0].name: a})[-1][0, 0]))
        m = cv2.resize(m.astype(np.float32), im.size, interpolation=cv2.INTER_CUBIC)
        g = cv2.cvtColor(np.asarray(im.convert("RGB")), cv2.COLOR_RGB2GRAY).astype(np.float32) / 255
        a = adoucir(guide(g, m, max(3, max(im.size) // 200 | 1)), .12, .88)
        # Au cœur du sujet, tout est plein : les motifs (rayures, carreaux) ne doivent pas marquer le contour.
        r = max(im.size) // 130 | 1
        a[cv2.erode((m > .5).astype(np.uint8), cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (r, r)), borderValue=0) > 0] = 1
        return a

    def agrandir(self, im, taille):
        if self._a is None:
            self._a = Agrandisseur()
            self._a.load_state_dict(torch.load(os.path.join(self.dir, "realesr-general-x4v3.pth"), map_location="cpu", weights_only=True)["params"])
            self._a.eval()
        x = torch.from_numpy(np.array(im, np.float32) / 255).permute(2, 0, 1)[None]
        with torch.inference_mode():
            y = self._a(x)[0].clamp(0, 1).permute(1, 2, 0).numpy()
        y = np.asarray(Image.fromarray((y * 255).round().astype(np.uint8)).resize(taille, Image.LANCZOS), np.float32)
        return Image.fromarray(np.clip(self.grain(y, np.asarray(im.resize(taille, Image.LANCZOS), np.float32)), 0, 255).round().astype(np.uint8))

    @staticmethod
    def grain(net, brut):
        """L'agrandisseur lisse les tissus (denim, maille) : on leur rend leur grain d'origine, sauf sur les bords, où il est net."""
        g = lambda x, s: cv2.GaussianBlur(x, (0, 0), s)
        fin = lambda x: x.mean(2) - g(x.mean(2), 2.2)
        gris = g(net.mean(2), 1.2)
        bord = np.hypot(cv2.Sobel(gris, cv2.CV_32F, 1, 0), cv2.Sobel(gris, cv2.CV_32F, 0, 1))
        calme = np.clip(1.2 - g(bord, 2) / 40, 0, 1)
        return net + ((fin(brut) - fin(net) * .4).clip(-22, 22) * calme * 1.15)[..., None]

    # ---------- Garde-fous ----------
    def verifier_personne(self, parties):
        n = (parties > 0).sum()
        if n < parties.size * .05:
            raise Refus("personne introuvable")
        part = lambda c: np.isin(parties, c).sum() / n
        if part([HAUT, ROBE]) < .08 or part([TORSE]) > .07 or part([JUPE, PANT, ROBE]) < .05:
            raise Refus("photo non habillée")

    def verifier_vetement(self, im, categorie):
        """Une pièce mal rangée (un soutien-gorge dans « Hauts ») reste à plat."""
        if categorie not in CATEGORIES:
            raise Refus("à plat")
        from transformers import CLIPModel, CLIPProcessor
        if self._c is None:
            d = os.path.join(self.dir, "fashion-clip")
            self._c = (CLIPModel.from_pretrained(d).eval(), CLIPProcessor.from_pretrained(d))
        m, pr = self._c
        plat = ["a bra", "women's underwear, panties", "lingerie", "a bikini or swimsuit", "a sheer nightgown", "a corset"]
        ok = ["a t-shirt or top", "a shirt or blouse", "a sweater or sweatshirt", "a cardigan", "trousers or jeans", "leggings", "a skirt", "shorts",
              "a dress", "a jumpsuit", "a coat", "a jacket or blazer", "a puffer jacket", "shoes or boots", "a handbag", "a scarf", "a hat or beanie", "glasses"]
        with torch.inference_mode():
            s = m(**pr(text=[f"a photo of {t}" for t in plat + ok], images=im.convert("RGB"), return_tensors="pt", padding=True)).logits_per_image[0].softmax(0)
        if s[:len(plat)].sum() > .5:
            raise Refus("à plat")

    # ---------- Photo de base ----------
    def base(self, photo):
        photo = photo.convert("RGB").resize((L, H), Image.LANCZOS)
        a = self.contour(photo)
        c = np.asarray(photo, np.float32)
        net = Image.fromarray((c * a[..., None] + np.array(FOND, np.float32) * (1 - a[..., None])).round().astype(np.uint8))
        petit = net.resize((l, h), Image.LANCZOS)
        parties = self.parties(petit)
        self.verifier_personne(parties)
        rgba = np.dstack([self.degrisser(c, a), (a * 255).round()]).astype(np.uint8)
        return {"net": net, "petit": petit, "alpha": a, "parties": parties, "image": Image.fromarray(rgba, "RGBA")}

    @staticmethod
    def degrisser(c, a, fond=None):
        """Les bords gardent la couleur du sujet, pas celle du fond."""
        sur = (a > .96).astype(np.float32)
        k = (0, 0)
        n = cv2.GaussianBlur(sur, k, 3)
        m = cv2.GaussianBlur(c * sur[..., None], k, 3) / np.maximum(n, 1e-3)[..., None]
        t = np.where((n > .02) & (a < .96), 1.0, 0.0)[..., None]
        return np.clip(c * (1 - t) + m * t, 0, 255)

    # ---------- Vêtement ----------
    def vetement(self, photo):
        photo = photo.convert("RGB")
        a = self.contour(photo)
        ys, xs = np.where(a > .2)
        if len(ys) < a.size * .01:
            raise Refus("vêtement introuvable")
        m = int(max(np.ptp(xs), np.ptp(ys)) * .02) + 2
        x0, x1, y0, y1 = max(0, xs.min() - m), xs.max() + m, max(0, ys.min() - m), ys.max() + m
        c = np.asarray(photo, np.float32)
        rgba = Image.fromarray(np.dstack([self.degrisser(c, a), (a * 255).round()]).astype(np.uint8), "RGBA").crop((x0, y0, x1, y1))
        rgba.thumbnail((900, 900), Image.LANCZOS)
        return rgba

    # ---------- Essayage ----------
    @staticmethod
    def cadre(parties, sorte):
        """La zone à retoucher, en pixels de la photo : (x, y, largeur, hauteur)."""
        if sorte in VETEMENTS or sorte == "sac":
            return 0, 0, L, H
        ys, xs = np.where(np.isin(parties, [PIEDS] if sorte == "chaussures" else [1, 2]))
        if len(ys) < 200:
            raise Refus("zone introuvable")
        k = L / l
        x0, x1, y0, y1 = xs.min() * k, (xs.max() + 1) * k, ys.min() * k, (ys.max() + 1) * k
        c = {"chaussures": max((x1 - x0) * 1.9, .38 * H), "echarpe": .43 * H}.get(sorte, .35 * H)
        c = int(min(c, L))
        haut = {"chaussures": y1 + .03 * H - c, "echarpe": y0 - .02 * H}.get(sorte, y0 - .1 * H)
        return int(np.clip((x0 + x1 - c) / 2, 0, L - c)), int(np.clip(haut, 0, H - c)), c, c

    def retoucher(self, consigne, images, taille, essai=0):
        """FLUX.2 klein en 4 bits (MLX, puce Apple) : environ 4 Go de mémoire."""
        from mflux.models.common.config import ModelConfig
        from mflux.models.flux2.variants import Flux2KleinEdit
        if self._k is None:
            self._k = Flux2KleinEdit(model_config=ModelConfig.flux2_klein_4b(), model_path=os.path.join(self.dir, "klein"))
        with tempfile.TemporaryDirectory() as d:
            chemins = []
            for i, im in enumerate(images):
                chemins.append(os.path.join(d, f"{i}.png"))
                im.save(chemins[-1])
            r = self._k.generate_image(seed=7 + 14 * essai, prompt=consigne, num_inference_steps=4, width=taille[0], height=taille[1], image_paths=chemins)
            sortie = os.path.join(d, "r.png")
            r.save(sortie)
            return Image.open(sortie).convert("RGB")

    @staticmethod
    def cacher(base, sorte):
        """Pour un bas, on masque les jambes : sinon le rendu épouse l'ancien pantalon au lieu de suivre la vraie coupe."""
        p = base["parties"]
        if sorte not in ("bas", "jupe"):
            return base["net"]
        z = np.isin(p, CIBLES["bas"]).astype(np.uint8)
        # Un haut porté par-dessus cache la ceinture : on masque aussi jusqu'à la taille, pour pouvoir « rentrer le haut ».
        corps = np.where((p > 0).any(1))[0]
        if len(corps):
            taille = corps[0] + int(.415 * (corps[-1] - corps[0]))
            z[taille:][np.isin(p[taille:], [HAUT, ROBE])] = 1
        ys, xs = np.where(z)
        if len(ys) < 500:
            return base["net"]
        env = np.zeros_like(z)
        cv2.fillConvexPoly(env, cv2.convexHull(np.stack([xs, ys], 1).astype(np.int32)), 1)
        env = cv2.dilate(env, np.ones((3, 31), np.uint8))
        env[np.isin(p, [BRAS, MAINS, PIEDS])] = 0
        if len(corps):
            env[:taille] = 0
        env = cv2.GaussianBlur(cv2.resize(env.astype(np.float32), (L, H), interpolation=cv2.INTER_LINEAR), (0, 0), 2)[..., None]
        return Image.fromarray((np.asarray(base["net"], np.float32) * (1 - env) + 150 * env).round().astype(np.uint8))

    def essayer(self, base, vet, sorte, essai=0):
        x, y, c, k = self.cadre(base["parties"], sorte)
        taille = TAILLE if c == L and k == H else (768, 768)
        v = Image.new("RGB", vet.size, (255, 255, 255))
        v.paste(vet, (0, 0), vet)
        v.thumbnail((640, 640), Image.LANCZOS)
        r = self.retoucher(CONSIGNES[sorte], [self.cacher(base, sorte).crop((x, y, x + c, y + k)).resize(taille, Image.LANCZOS), v], taille, essai)
        e = base["net"].copy()
        e.paste(r.resize((c, k), Image.LANCZOS) if c <= taille[0] * 1.35 else self.agrandir(r, (c, k)), (x, y))
        return e

    def calque(self, base, grand, sorte, vet=None):
        """Découpe le rendu en trois : la pièce seule (calque), ce qui apparaît là où l'ancien habit a disparu
        (gomme + raccord : peau, bas du corps, fond) et, pour ce qui se porte par-dessus, la zone où rien ne doit
        dépasser (coupe). L'appli pose les raccords d'abord, puis les pièces du dessous au dessus."""
        P, p = np.asarray(base["net"], np.float32), base["parties"]
        r = self.parties(grand.resize((l, h), Image.LANCZOS))
        if (r == TORSE).sum() / max((r > 0).sum(), 1) > .10:
            raise Refus("à plat")
        # Même lumière que la photo : on cale les couleurs sur ce qui n'a pas bougé (visage, bras, mains, cheveux).
        if sorte in VETEMENTS:
            G = np.asarray(grand, np.float32).copy()
            stable = cv2.resize(((p == r) & np.isin(p, [1, 2, BRAS, MAINS])).astype(np.uint8), (L, H), interpolation=cv2.INTER_NEAREST) > 0
            if stable.sum() > 4000:
                for i in range(3):
                    G[..., i] = np.clip(G[..., i] + np.clip(P[..., i][stable].mean() - G[..., i][stable].mean(), -10, 10), 0, 255)
            grand = Image.fromarray(G.round().astype(np.uint8))
        aR = self.contour(grand)
        # Les petits jours entre un bras et le corps : le contour les bouche parfois, les parties du corps les voient.
        vide = cv2.erode((r == 0).astype(np.uint8), np.ones((3, 3), np.uint8)).astype(np.float32)
        aR = aR * (1 - cv2.GaussianBlur(cv2.resize(vide, (L, H), interpolation=cv2.INTER_LINEAR), (0, 0), 1.2))
        aR = aR * (1 - self.jours(np.asarray(grand, np.float32), base["alpha"], r, sorte))
        c = self.degrisser(np.asarray(grand, np.float32), aR)
        gris = cv2.cvtColor(np.asarray(grand), cv2.COLOR_RGB2GRAY).astype(np.float32) / 255

        habit = self.sans_miettes(np.isin(r, CIBLES[sorte]))
        if habit.sum() < (60 if sorte == "lunettes" else 1500 if sorte in VETEMENTS else 500):
            raise Refus("rendu vide")
        doux = cv2.GaussianBlur(cv2.resize(habit.astype(np.float32), (L, H), interpolation=cv2.INTER_LINEAR), (0, 0), 1.6)
        a = adoucir(guide(gris, doux, 9, 1e-3), .3, .7) * aR
        a[a < .02] = 0

        if sorte == "manteau":
            o = self.ouverture(P, np.asarray(grand, np.float32), p, r, habit)
            a = a * (1 - cv2.GaussianBlur(cv2.resize(o.astype(np.float32), (L, H), interpolation=cv2.INTER_LINEAR), (0, 0), 1.6))
        if vet is not None:
            c = self.teinte(c, a, vet)
        if sorte not in VETEMENTS and sorte != "chaussures":  # rien à effacer dessous : l'accessoire se pose par-dessus
            return self.cadrer(c, a), None, None, None
        avant = np.isin(p, HABITS if sorte == "robe" else CIBLES[sorte])
        if sorte in ("bas", "jupe"):  # le bas de l'ancien haut disparaît aussi, sous la ceinture
            sous = np.arange(h)[:, None] > np.where((habit > 0).sum(1) > 20)[0].min() + 3
            large = cv2.dilate(np.isin(p, [HAUT, ROBE]).astype(np.uint8), cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (25, 25)))
            avant |= (large > 0) & sous
        zone = cv2.dilate(avant.astype(np.uint8), cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (21, 21) if sorte == "manteau" else (9, 9)))
        if sorte == "manteau":  # dans l'encolure, c'est le haut du dessous qu'on voit, avec sa propre peau autour
            zone[o > 0] = 0
        # Le visage et les cheveux viennent toujours de la vraie photo.
        zone[cv2.dilate(np.isin(p, [1, 2]).astype(np.uint8), np.ones((3, 3), np.uint8)) > 0] = 0
        m = np.clip(cv2.GaussianBlur(cv2.resize(zone.astype(np.float32), (L, H), interpolation=cv2.INTER_LINEAR), (0, 0), 3) * 1.25 - .12, 0, 1)
        coupe = None
        if sorte in ("haut", "manteau"):
            bas = np.where(habit.any(1))[0].max()
            v = np.isin(r, [0, BRAS, MAINS]) & (np.arange(h)[:, None] < bas - 4)
            v = cv2.dilate(v.astype(np.uint8), np.ones((5, 5), np.uint8))  # un peu sous le bord : rien ne dépasse d'un cheveu
            coupe = self.demi(cv2.GaussianBlur(cv2.resize(v.astype(np.float32), (L, H), interpolation=cv2.INTER_LINEAR), (0, 0), 2))
        if sorte in ("bas", "jupe"):
            # Haut rentré : sous la ceinture, il ne dépasse pas des hanches. Les manches, plus proches des bras, restent.
            piece = habit > 0
            loin = lambda z: cv2.distanceTransform((~z).astype(np.uint8), cv2.DIST_L2, 5)
            ceinture = np.where(piece.sum(1) > 20)[0].min()
            v = ~piece & (loin(piece) < loin(np.isin(p, [BRAS, MAINS]) | np.isin(r, [BRAS, MAINS]))) & (np.arange(h)[:, None] > ceinture + 3)
            taille = piece[ceinture:ceinture + h // 50].any(0)  # au-dessus de la ceinture, le haut reste entier
            v &= ~(taille[None] & (np.arange(h)[:, None] < np.argmax(piece, 0)[None]))
            coupe = self.demi(cv2.GaussianBlur(cv2.resize(v.astype(np.float32), (L, H), interpolation=cv2.INTER_LINEAR), (0, 0), 1.6))
        im, cadre = self.cadrer(c, a)
        if sorte == "haut":
            corps = np.where((r > 0).any(1))[0]
            sous = r[corps[0] + int(.415 * (corps[-1] - corps[0])):]
            if (sous == BRAS).sum() > .5 * (sous == MAINS).sum():
                cadre["court"] = 1  # avant-bras nus : rentré, tout ce qui dépasse de la ceinture s'efface
        return (im, cadre), self.demi(m), self.cadrer(c, m * aR), coupe

    @staticmethod
    def demi(m):
        return Image.fromarray((np.clip(m, 0, 1) * 255).round().astype(np.uint8)).resize((L // 2, H // 2), Image.LANCZOS)

    @staticmethod
    def ouverture(P, G, p, r, habit):
        """Manteau ouvert : le haut de la photo, resté visible dans l'encolure, n'appartient pas au manteau."""
        lab = lambda x: cv2.cvtColor(cv2.resize(x / 255, (l, h), interpolation=cv2.INTER_AREA).astype(np.float32), cv2.COLOR_RGB2LAB)
        habit = habit > 0
        d = np.linalg.norm(lab(P) - lab(G), axis=2)
        m = cv2.morphologyEx(((d < 13) & np.isin(p, [HAUT, ROBE]) & habit).astype(np.uint8), cv2.MORPH_OPEN, np.ones((5, 5), np.uint8))
        if m.sum() > habit.sum() * .45:  # manteau de la couleur du haut : on ne sait pas les distinguer
            return np.zeros_like(m)
        bords = cv2.dilate(np.isin(r, [1, 2, TORSE, PANT, JUPE, CEINT]).astype(np.uint8), np.ones((9, 9), np.uint8))
        nb, e, st, _ = cv2.connectedComponentsWithStats(m)
        for i in range(1, nb):
            if st[i, cv2.CC_STAT_AREA] < 150 or not bords[e == i].any():
                m[e == i] = 0
        # La pointe de l'encolure, plus ombrée : on avance de proche en proche tant que la couleur reste celle du haut.
        G, tissu = lab(G), lab(G)[habit & (m == 0)]
        haut = (d < np.linalg.norm(G - np.median(tissu, 0), axis=2) * .8) & habit
        for _ in range(14):
            m = cv2.dilate(m, np.ones((3, 3), np.uint8)) * (haut | (m > 0)).astype(np.uint8)
        m = cv2.morphologyEx(m, cv2.MORPH_CLOSE, np.ones((11, 11), np.uint8))
        cv2.drawContours(m, cv2.findContours(m, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE)[0], -1, 1, -1)  # sans trou
        return cv2.dilate(m, np.ones((3, 3), np.uint8))

    @staticmethod
    def jours(G, alpha, r, sorte):
        """Le fond vu entre un bras et le corps, là où la photo de base le montrait déjà."""
        x = cv2.cvtColor((G / 255).astype(np.float32), cv2.COLOR_RGB2LAB)
        grand = lambda m: cv2.resize(m.astype(np.uint8), (L, H), interpolation=cv2.INTER_NEAREST) > 0
        fond, piece = np.median(x[grand(cv2.erode((r == 0).astype(np.uint8), np.ones((9, 9), np.uint8)))], 0), x[grand(np.isin(r, CIBLES[sorte]))]
        if len(piece) < 500 or np.linalg.norm(np.median(piece, 0) - fond) < 15:  # pièce claire : on ne tranche pas
            return np.zeros((H, L), np.float32)
        w = adoucir(np.linalg.norm(x - fond, axis=2), 11, 6)
        ici = cv2.dilate((alpha < .5).astype(np.uint8), np.ones((9, 9), np.uint8)).astype(np.float32)
        return cv2.GaussianBlur((w * ici).astype(np.float32), (0, 0), .8)

    @staticmethod
    def teinte(c, a, vet):
        """Rapproche la couleur rendue de celle du vêtement photographié, sans toucher aux plis ni aux ombres."""
        lab = lambda x: cv2.cvtColor((np.clip(x, 0, 255) / 255).astype(np.float32), cv2.COLOR_RGB2LAB)
        v = np.asarray(vet.convert("RGBA"), np.float32)
        x = lab(c)
        ici = np.median(x[a > .9], 0)
        d = np.clip((np.median(lab(v[..., :3])[v[..., 3] > 240], 0) - ici) * .7, [-8, -6, -6], [8, 6, 6])
        proche = np.exp(-(np.linalg.norm(x - ici, axis=2) / 28) ** 2) * a  # boutons, ombres et motifs restent comme ils sont
        x += (d * proche[..., None]).astype(np.float32)
        return np.clip(cv2.cvtColor(x, cv2.COLOR_LAB2RGB) * 255, 0, 255)

    @staticmethod
    def sans_miettes(m):
        m = m.astype(np.uint8)
        nb, e, st, _ = cv2.connectedComponentsWithStats(m)
        for i in range(1, nb):
            if st[i, cv2.CC_STAT_AREA] < 60:
                m[e == i] = 0
        return m

    @staticmethod
    def cadrer(c, a):
        ys, xs = np.where(a > .01)
        x0, x1, y0, y1 = int(xs.min()), int(xs.max()) + 1, int(ys.min()), int(ys.max()) + 1
        im = Image.fromarray(np.dstack([c, a * 255]).round().astype(np.uint8), "RGBA").crop((x0, y0, x1, y1))
        return im, {"x": x0, "y": y0, "w": x1 - x0, "h": y1 - y0}


def masque(m):
    z = Image.new("RGBA", m.size, (0, 0, 0, 0))
    z.putalpha(m)
    return z


def assembler(fond, calques):
    """La même recette que l'appli, pour contrôler un rendu : raccords d'abord, vêtements ensuite."""
    x = np.asarray(fond.convert("RGBA"), np.float32) / 255
    x[..., :3] *= x[..., 3:]
    for _, m, rac, _ in calques:
        if m is None:
            continue
        im, k = rac
        x *= 1 - np.asarray(m.resize((L, H), Image.BILINEAR), np.float32)[..., None] / 255
        r = np.asarray(im, np.float32) / 255
        x[k["y"]:k["y"] + k["h"], k["x"]:k["x"] + k["w"]] += np.dstack([r[..., :3] * r[..., 3:], r[..., 3]])
    x = np.clip(x, 0, 1)
    coupes = [q[3] for q in calques]
    for i, ((im, k), _, _, _) in enumerate(calques):
        r = np.array(im, np.float32) / 255
        for z in coupes[i + 1:] if coupes[i] is not None else []:
            if z is not None:
                r[..., 3] *= 1 - np.asarray(z.resize((L, H), Image.BILINEAR), np.float32)[k["y"]:k["y"] + k["h"], k["x"]:k["x"] + k["w"]] / 255
        s = np.s_[k["y"]:k["y"] + k["h"], k["x"]:k["x"] + k["w"]]
        x[s] = np.dstack([r[..., :3] * r[..., 3:], r[..., 3]]) + x[s] * (1 - r[..., 3:])
    x[..., :3] /= np.maximum(x[..., 3:], 1e-4)
    return Image.fromarray((np.clip(x, 0, 1) * 255).round().astype(np.uint8), "RGBA")
