#!/usr/bin/env python3
"""Atelier de Penderie : surveille le dressing privé et fabrique les essayages qui manquent.

  python atelier.py --relier     colle une fois le code d'invitation (gardé dans le trousseau du Mac)
  python atelier.py              reste à l'écoute
  python atelier.py --une-fois   fait ce qui attend, puis s'arrête
"""
import argparse, base64, getpass, io, json, os, re, secrets, subprocess, sys, time
import requests
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from PIL import Image

ICI = os.path.dirname(os.path.abspath(__file__))
MODELES = os.environ.get("PENDERIE_MODELES", os.path.join(ICI, "modeles"))
SERVICE = "penderie-atelier"
SORTES = {"hauts": "haut", "manteaux": "manteau", "bas": "bas", "robes": "robe", "chaussures": "chaussures"}
POSES = {"sac", "echarpe", "bonnet", "lunettes"}
SAIT = ["tops", "bottoms", "one-pieces", "shoes", "accessory"]  # ce que l'appli peut attendre ; le reste s'affiche à plat
API = os.environ.get("PENDERIE_API", "https://api.github.com") + "/repos/"
dire = lambda *a: print(time.strftime("%H:%M:%S"), *a, flush=True)


def trousseau_lire():
    if os.environ.get("PENDERIE_CODE"):
        return os.environ["PENDERIE_CODE"]
    r = subprocess.run(["security", "find-generic-password", "-s", SERVICE, "-w"], capture_output=True, text=True)
    return r.stdout.strip() if r.returncode == 0 else ""


def relier():
    code = getpass.getpass("Colle le code d'invitation (il ne s'affiche pas) : ").strip()
    Stockage(code).relire()
    # Le code passe par l'entrée standard : il n'apparaît pas dans la liste des programmes.
    subprocess.run(["security", "-i"], input=f'add-generic-password -U -a penderie -s {SERVICE} -w "{code}"\n', text=True, check=True, stdout=subprocess.DEVNULL)
    dire("Relié. Le code est dans le trousseau du Mac.")


class Stockage:
    def __init__(self, code):
        m = re.search(r"PEND1\.([\w-]+)", code or "")
        if not m:
            sys.exit("Code d'invitation absent ou incomplet : lance d'abord « python atelier.py --relier ».")
        i = json.loads(base64.urlsafe_b64decode(m[1] + "=" * (-len(m[1]) % 4)))
        self.url = API + i["d"]
        self.aes = AESGCM(base64.urlsafe_b64decode(i["c"] + "=" * (-len(i["c"]) % 4)))
        self.s = requests.Session()
        self.s.headers.update({"Authorization": "Bearer " + i["j"], "Accept": "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28"})
        self.tete = self.etag = None
        self.fichiers = {}

    def _r(self, methode, chemin, **k):
        r = self.s.request(methode, self.url + chemin, timeout=60, **k)
        if r.status_code != 304:
            r.raise_for_status()
        return r

    def relire(self):
        r = self._r("GET", "/git/ref/heads/main", headers={"If-None-Match": self.etag} if self.etag else {})
        if r.status_code == 304:
            return False
        tete = r.json()["object"]["sha"]
        if tete != self.tete:
            arbre = self._r("GET", f"/git/commits/{tete}").json()["tree"]["sha"]
            self.fichiers = {f["path"]: f["sha"] for f in self._r("GET", f"/git/trees/{arbre}?recursive=1").json()["tree"] if f["type"] == "blob"}
            self.arbre, self.tete = arbre, tete
        self.etag = r.headers.get("ETag")
        return True

    def ouvrir(self, chemin):
        sha = self.fichiers.get(chemin)
        if not sha:
            return None
        o = self._r("GET", f"/git/blobs/{sha}", headers={"Accept": "application/vnd.github.raw+json"}).content
        return self.aes.decrypt(o[:12], o[12:], None)

    def image(self, ident):
        o = self.ouvrir("b/" + ident)
        return Image.open(io.BytesIO(o)) if o else None

    def _blob(self, octets):
        iv = secrets.token_bytes(12)
        return self._r("POST", "/git/blobs", json={"content": base64.b64encode(iv + self.aes.encrypt(iv, octets, None)).decode(), "encoding": "base64"}).json()["sha"]

    def deposer(self, images, etat, encore_utile, perimees=()):
        """Ajoute des images et l'état de l'atelier, retire celles qu'elles remplacent. Si les téléphones ont écrit entre-temps, on relit et on recommence."""
        envoyes = [{"path": "b/" + k, "mode": "100644", "type": "blob", "sha": self._blob(v)} for k, v in images.items()]
        for _ in range(6):
            if not encore_utile():
                return False
            sha = self._blob(json.dumps(etat).encode())
            retraits = [{"path": "b/" + k, "mode": "100644", "type": "blob", "sha": None} for k in perimees if k and "b/" + k in self.fichiers]
            t = self._r("POST", "/git/trees", json={"base_tree": self.arbre, "tree": envoyes + retraits + [{"path": "atelier.enc", "mode": "100644", "type": "blob", "sha": sha}]}).json()["sha"]
            c = self._r("POST", "/git/commits", json={"message": "maj", "tree": t, "parents": [self.tete]}).json()["sha"]
            r = self.s.patch(self.url + "/git/refs/heads/main", json={"sha": c, "force": False}, timeout=60)
            if r.ok:
                self.etag = None
                self.relire()
                return True
            if r.status_code not in (409, 422):
                r.raise_for_status()
            self.etag = None
            self.relire()
        return False


def sorte(v):
    if v.get("sous") in ("gilet", "jupe"):
        return "manteau" if v["sous"] == "gilet" else "jupe"
    return SORTES.get(v["cat"]) or (v["sous"] if v["cat"] == "accessoires" and v.get("sous") in POSES else None)


def racine(version):
    """« Refaire l'essayage » ajoute ~1, ~2… à la version : même vêtement, autre tirage."""
    return (version or "").split("~")[0]


def webp(im, q=88):
    o = io.BytesIO()
    im.save(o, "WEBP", quality=q, alpha_quality=95, method=6)
    return o.getvalue()


class Atelier:
    def __init__(self, st):
        self.st, self.moteur, self.fait, self.base = st, None, 0, None

    def docs(self):
        o = self.st.ouvrir("donnees.enc")
        return {k: v for k, v in (json.loads(o)["docs"] if o else {}).items() if not v.get("_x")}

    def etat(self):
        o = self.st.ouvrir("atelier.enc")
        return {"couches": {}, "decoupes": {}, "bases": {}, "vu": 0, **(json.loads(o) if o else {})}

    def prochain(self):
        """Ce qui manque, dans l'ordre : la photo de base, puis les vêtements du plus récent au plus ancien."""
        d, e = self.docs(), self.etat()
        b = d.get("base")
        pret = b and (b.get("accord") or {}).get("majeure") and b["accord"].get("essayage")
        if pret and b["version"] not in e["bases"]:
            return "base", b, d, e
        for v in sorted((x for k, x in d.items() if k.startswith("v-")), key=lambda x: -x.get("ajout", 0)):
            if racine((e["decoupes"].get(v["id"]) or {}).get("v")) != racine(v["version"]) and not v.get("retouche"):
                return "decoupe", v, d, e
            c = e["couches"].get(f"{b['version']}|{v['id']}") if b else None
            if pret and sorte(v) and not e["bases"][b["version"]].get("refus") and (not c or c["v"] != v["version"]):
                return "calque", v, d, e
        return None, None, d, e

    def menage(self, d, e):
        b = d.get("base") or {}
        e["couches"] = {k: c for k, c in e["couches"].items() if k.split("|")[0] == b.get("version") and k.split("|")[1] in d}
        e["bases"] = {k: c for k, c in e["bases"].items() if k == b.get("version")}
        e["decoupes"] = {k: c for k, c in e["decoupes"].items() if k in d}

    def photo_base(self, b):
        if self.base and self.base[0] == b["version"]:
            return self.base[1]
        im = self.st.image(b["photo"])
        r = self.moteur.base(im)
        self.base = (b["version"], r)
        return r

    def tour(self):
        quoi, x, d, e = self.prochain()
        if not quoi:
            return False
        from moteur import Moteur, Refus, masque
        if self.moteur is None:
            dire("Chargement du moteur…")
            self.moteur = Moteur(MODELES)
        t, images, perimees, ident = time.time(), {}, [], lambda: secrets.token_hex(8)
        b = d.get("base")
        try:
            if quoi == "base":
                k = ident()
                images[k] = webp(self.photo_base(x)["image"], 92)
                e["bases"][x["version"]] = {"decoupe": k}
            elif quoi == "decoupe":
                k = ident()
                images[k] = webp(self.moteur.vetement(self.st.image(x["photo"])))
                e["decoupes"][x["id"]] = {"b": k, "v": x["version"]}
            else:
                dec = self.st.image((e["decoupes"].get(x["id"]) or {}).get("b") if not x.get("retouche") else x["decoupe"])
                self.moteur.verifier_vetement(dec.convert("RGB") if dec.mode != "RGBA" else Image.alpha_composite(Image.new("RGBA", dec.size, "white"), dec), x["cat"])
                base = self.photo_base(b)
                dec = dec.convert("RGBA")
                (im, cadre), gomme, raccord, coupe = self.moteur.calque(base, self.moteur.essayer(base, dec, sorte(x), int((x["version"].split("~") + ["0"])[1])), sorte(x), dec)
                c = {"b": ident(), **cadre, "v": x["version"]}
                images[c["b"]] = webp(im)
                if gomme is not None:
                    c.update(e=ident(), r={"b": ident(), **raccord[1]})
                    images.update({c["e"]: webp(masque(gomme)), c["r"]["b"]: webp(raccord[0])})
                if coupe is not None:
                    c["d"] = ident()
                    images[c["d"]] = webp(masque(coupe))
                a = e["couches"].get(f"{b['version']}|{x['id']}") or {}
                perimees = [a.get("b"), a.get("e"), a.get("d"), (a.get("r") or {}).get("b")]
                e["couches"][f"{b['version']}|{x['id']}"] = c
        except Refus as r:
            images = {}
            dire("À plat :", r)
            if quoi == "base":
                e["bases"][x["version"]] = {"refus": str(r)}
            elif quoi == "decoupe":
                e["decoupes"][x["id"]] = {"b": x["decoupe"], "v": x["version"]}
            else:
                e["couches"][f"{b['version']}|{x['id']}"] = {"refus": str(r), "v": x["version"]}
        self.menage(d, e)
        e.update(vu=int(time.time() * 1000), sait=SAIT)

        def encore_utile():
            # La photo ou le vêtement a pu être effacé pendant le calcul : dans ce cas on jette le résultat.
            n = self.docs()
            z = n.get(x["id"] if quoi != "base" else "base")
            return bool(z and z.get("version") == x["version"] and (quoi != "calque" or (n.get("base") or {}).get("version") == b["version"]))

        ok = self.st.deposer(images, e, encore_utile, perimees)
        self.fait = time.time()
        dire(f"{quoi} {'fait' if ok else 'abandonné'} en {time.time() - t:.0f} s")
        return True

    def saluer(self):
        d, e = self.docs(), self.etat()
        avant = json.dumps([e["couches"], e["bases"], e["decoupes"]])
        self.menage(d, e)
        if time.time() * 1000 - e["vu"] > 3600e3 or json.dumps([e["couches"], e["bases"], e["decoupes"]]) != avant:
            e.update(vu=int(time.time() * 1000), sait=SAIT)
            self.st.deposer({}, e, lambda: True)

    def reposer(self):
        if self.moteur and time.time() - self.fait > 240:
            self.moteur.liberer()
            self.moteur, self.base = None, None


def main():
    a = argparse.ArgumentParser()
    a.add_argument("--relier", action="store_true")
    a.add_argument("--une-fois", action="store_true")
    o = a.parse_args()
    if o.relier:
        return relier()
    at = Atelier(Stockage(trousseau_lire()))
    dire("Atelier ouvert.")
    while True:
        try:
            neuf = at.st.relire()
            while at.tour():
                pass
            if neuf:
                at.saluer()
            at.reposer()
        except requests.RequestException as x:
            dire("Réseau :", x.__class__.__name__)
            at.st.etag = None
        if o.une_fois:
            return
        time.sleep(25)


if __name__ == "__main__":
    main()
