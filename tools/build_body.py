"""Build the labelled whole skeleton used by the Whole body tab.

usage: python tools/build_body.py <human-atlas/public folder> <public folder of this app>

The first folder comes from https://github.com/ashemag/human-atlas, a simplified copy of
BodyParts3D 4.0 (CC BY 4.0). Output: body/body.bin and body/body.json, in the same layout
as the files in scans/, in millimetres with x to the patient's right, y to the front, z up.

Bones that the X-ray tab can place also get "fit": the 3 x 4 matrix that carries a point
in that bone's own frame (bones/bones.json) to the whole skeleton. A break traced on a film
is drawn on the skeleton through it. The matrices are found by matching the two meshes.
"""
import json, re, sys
from collections import OrderedDict
from pathlib import Path
import fast_simplification
import numpy as np
from scipy.ndimage import binary_closing, binary_fill_holes, gaussian_filter
from scipy.spatial import cKDTree
from skimage.measure import marching_cubes

SRC, APP = Path(sys.argv[1]), Path(sys.argv[2])
atlas = json.loads((SRC / "models/atlas.json").read_text())
chunks = [(SRC / c["url"].lstrip("/")).read_bytes() for c in atlas["chunks"]]
by_id = {p["id"]: p for p in atlas["parts"]}
ORD = "first second third fourth fifth sixth seventh eighth ninth tenth eleventh twelfth".split()
DIGIT = {"thumb": 1, "index": 2, "middle": 3, "ring": 4, "little": 5}


def mesh(p):
    b = chunks[p["chunk"]]
    v = np.frombuffer(b, "<f4", p["vertexCount"] * 3, p["positions"]).reshape(-1, 3).astype(float) * 1000
    f = np.frombuffer(b, "<u4", p["indexCount"], p["indices"]).reshape(-1, 3).astype(int)
    v = np.c_[v[:, 0], v[:, 2], v[:, 1]]          # x to the left, y front, z up
    v[:, 0] *= -1                                  # x to the right: two flips, so faces keep their winding
    return v, f


FOOT = {"talus": "talus", "calcaneus": "calcaneus", "navicular bone of foot": "navicular", "cuboid bone": "cuboid", "medial cuneiform bone": "mcun", "intermediate cuneiform bone": "icun", "lateral cuneiform bone": "lcun"}


def label(raw):
    """(name, group, tag, key, side) for one skeletal part, or None to leave it out."""
    n = raw.strip(); low = n.lower()
    side = "L" if re.search(r"\bleft\b", low) else "R" if re.search(r"\bright\b", low) else ""
    word = {"L": "Left", "R": "Right", "": ""}[side]
    base = re.sub(r"\s+", " ", re.sub(r"\b(left|right)\b", "", low)).strip()
    if "secondary" in base:
        row = "Upper" if "upper" in base else "Lower"
        kind = re.search(r"(central|lateral) secondary incisor|canine|(first|second) secondary (premolar|molar)", base)[0]
        kind = kind.replace("secondary ", "")
        k = {"central incisor": 1, "lateral incisor": 2, "canine": 3, "first premolar": 4, "second premolar": 5, "first molar": 6, "second molar": 7}[kind]
        q = {("Upper", "R"): 1, ("Upper", "L"): 2, ("Lower", "L"): 3, ("Lower", "R"): 4}[row, side]
        return f"{row} {word.lower()} {kind}", "Teeth", f"{q}{k}", None, side
    m = re.match(r"(\w+) (cervical|thoracic|lumbar) vertebra$", base)
    if m or base in ("atlas", "axis"):
        c = f"{m[2][0].upper()}{ORD.index(m[1]) + 1}" if m else {"atlas": "C1", "axis": "C2"}[base]
        return f"{c} vertebra" + ({"C1": " (atlas)", "C2": " (axis)"}.get(c, "")), "Spine", c, None, ""
    m = re.match(r"(\w+) (rib|costal cartilage)$", base)
    if m:
        i = ORD.index(m[1]) + 1
        return (f"{word} rib {i}", "Ribs and breastbone", f"Rib {i}", None, side) if m[2] == "rib" else (f"{word} costal cartilage {i}", "Rib cartilage", None, None, side)
    m = re.match(r"(\w+) (metacarpal|metatarsal) bone$", base)
    if m:
        i = ORD.index(m[1]) + 1; hand = m[2] == "metacarpal"
        nth = ["", "1st", "2nd", "3rd", "4th", "5th"][i]
        return f"{word} {nth} {m[2]}", f"{word} {'hand and wrist' if hand else 'foot and ankle'}", f"{m[2].capitalize()} {i}", f"{'mc' if hand else 'mt'}{i}", side
    m = re.match(r"(proximal|middle|distal) phalanx of (.+)$", base)
    if m:
        toe = "toe" in m[2]; d = m[2].replace(" finger", "").replace(" toe", "").strip()
        i = ({"big": 1, "second": 2, "third": 3, "fourth": 4, "little": 5} if toe else DIGIT)[d]
        what = m[2] if toe or d == "thumb" else f"{d} finger"
        return f"{m[1].capitalize()} phalanx of the {word.lower()} {what}", f"{word} {'foot and ankle' if toe else 'hand and wrist'}", f"{m[1].capitalize()} phalanx {i}", (("f" + m[1][0]) if toe else m[1][0] + "p") + str(i), side
    simple = {
        "scaphoid": "hand", "lunate": "hand", "triquetral": "hand", "pisiform": "hand", "trapezium": "hand", "trapezoid": "hand", "capitate": "hand", "hamate": "hand",
        "radius": "arm", "ulna": "arm", "humerus": "arm", "clavicle": "arm", "scapula": "arm", "femur": "leg", "tibia": "leg", "fibula": "leg", "patella": "leg",
        "talus": "foot", "calcaneus": "foot", "navicular bone of foot": "foot", "cuboid bone": "foot", "medial cuneiform bone": "foot", "intermediate cuneiform bone": "foot", "lateral cuneiform bone": "foot", "sesamoid bone of foot": "foot"}
    if base in simple:
        g = {"hand": "hand and wrist", "arm": "shoulder and arm", "leg": "leg", "foot": "foot and ankle"}[simple[base]]
        nice = {"triquetral": "triquetrum", "navicular bone of foot": "navicular", "sesamoid bone of foot": "sesamoid bone of the foot"}.get(base, base.removesuffix(" bone"))
        extra = {"clavicle": " (collarbone)", "scapula": " (shoulder blade)", "femur": " (thigh bone)", "tibia": " (shin bone)", "patella": " (kneecap)", "calcaneus": " (heel bone)"}.get(base, "")
        key = nice if simple[base] == "hand" or base in ("radius", "ulna", "clavicle", "humerus", "femur", "tibia", "fibula") else FOOT.get(base)
        return f"{word} {nice}{extra}", f"{word} {g}", nice.capitalize(), key, side
    if base == "hip bone": return f"{word} hip bone", "Pelvis", "Hip bone", None, side
    if base == "sacrum": return "Sacrum", "Pelvis", "Sacrum", None, ""
    if base in ("manubrium", "body of sternum", "xiphoid process"): return {"manubrium": "Manubrium of the sternum", "body of sternum": "Body of the sternum", "xiphoid process": "Xiphoid process"}[base], "Ribs and breastbone", base.capitalize(), None, ""
    if base == "hyoid bone": return "Hyoid bone", "Skull and jaw", "Hyoid", None, ""
    if base in ("ethmoid", "frontal bone", "occipital bone", "sphenoid bone", "vomer", "mandible", "maxilla", "nasal bone", "palatine bone", "parietal bone", "temporal bone", "zygomatic bone", "lacrimal bone", "inferior nasal concha"):
        nm = base + {"mandible": " (lower jaw)", "maxilla": " (upper jaw)", "zygomatic bone": " (cheekbone)"}.get(base, "")
        return (f"{word} {nm}" if side else nm.capitalize()), "Skull and jaw", base.removesuffix(" bone").capitalize(), None, side
    return None


def surface(v, f, n=5000):
    """Points spread evenly over a surface, so vertex density does not pull the match."""
    a, b, c = v[f[:, 0]], v[f[:, 1]], v[f[:, 2]]; area = np.linalg.norm(np.cross(b - a, c - a), axis=1)
    r = np.random.default_rng(1); t = r.choice(len(f), n, p=area / area.sum()); u = np.sqrt(r.random(n)); w = r.random(n)
    return a[t] * (1 - u)[:, None] + b[t] * (u * (1 - w))[:, None] + c[t] * (u * w)[:, None]


def shell(v, f, step=2.0):
    """One closed outer surface around a set of parts."""
    p = surface(v, f, 400000); o = p.min(0) - 6 * step; g = np.zeros(np.ceil((p.max(0) - o) / step).astype(int) + 7, bool)
    g[tuple(np.floor((p - o) / step).astype(int).T)] = True
    g = binary_fill_holes(binary_closing(g, iterations=2))
    a, b, _, _ = marching_cubes(gaussian_filter(g.astype(np.float32), 0.8), 0.5, gradient_direction="ascent")
    a = (a + 0.5) * step + o; e = a[b]
    if np.einsum("ij,ij->i", e[:, 0], np.cross(e[:, 1], e[:, 2])).sum() < 0: b = b[:, ::-1]
    return a, b


COLOR = {"Teeth": "#f3eee0", "Rib cartilage": "#a9b9bd"}
ORGANS = [("Brain", ["brain"], "#d8a7a0", 14000), ("Heart", ["heart"], "#b5524d", 7000), ("Left lung", ["left lung"], "#c79a9a", 7000), ("Right lung", ["right lung"], "#c79a9a", 7000),
          ("Liver", ["liver"], "#8d4a3c", 6000), ("Spleen", ["spleen"], "#7c4157", 1500), ("Left kidney", ["left kidney"], "#96503f", 1500), ("Right kidney", ["right kidney"], "#96503f", 1500), ("Urinary bladder", ["urinary bladder"], "#c9a45f", 500)]

parts, seen = [], set()
for p in atlas["parts"]:
    if p["system"] not in ("skeletal", "sensory", "respiratory"): continue
    got = label(p["name"])
    if not got or (p["system"] != "skeletal" and got[2] not in ("Lacrimal", "Inferior nasal concha")): continue
    v, f = mesh(p); mark = (got[0], tuple(v.mean(0).round(0)))
    if mark in seen: continue
    seen.add(mark); parts.append((got, v, f))

# Bodies are mirror twins, so a wrong side in the source names would show here.
for (name, group, tag, key, side), v, f in parts:
    if side: assert (v[:, 0].mean() > 0) == (side == "R"), name

concepts = {c["name"].lower(): c["elements"] for c in atlas["concepts"]}
for name, wanted, color, tris in ORGANS:
    ids = [i for w in wanted for i in concepts.get(w, [])] or [p["id"] for p in atlas["parts"] if p["name"].lower() in wanted]
    ids = [i for i in ids if by_id[i]["system"] not in ("arterial", "venous", "sensory")]
    assert ids, name
    vs, fs, n = [], [], 0
    for i in ids:
        v, f = mesh(by_id[i]); vs.append(v); fs.append(f + n); n += len(v)
    v, f = np.vstack(vs), np.vstack(fs)
    if len(ids) > 1: v, f = shell(v, f)            # many inner parts become one outer surface
    if len(f) > tris:
        a, b = fast_simplification.simplify(v.astype(np.float32), f.astype(np.int32), target_count=tris)
        v, f = np.asarray(a, float), np.asarray(b, int)
    print(name, len(ids), "source parts", len(f), "triangles", v.min(0).round(), v.max(0).round())
    parts.append(((name, "Organs", name, None, ""), v, f)); COLOR[name] = color


# ---------- where each film bone sits in the skeleton ----------
meta = json.loads((APP / "bones/bones.json").read_text()); blob = (APP / "bones/bones.bin").read_bytes()


def local(key):
    b = meta[key]; v = np.frombuffer(blob, "<i2", b["v"] * 3, b["o"]).reshape(-1, 3) / 100
    pad = lambda n: -(-n // 4) * 4
    i = np.frombuffer(blob, "<u2", b["t"] * 3, b["o"] + 2 * pad(b["v"] * 6)).reshape(-1, 3)
    return surface(v, i.astype(int))


def match(X, Y, mirrored):
    """Rigid match of X onto Y (with one reflection if mirrored), tried from every axis pairing."""
    tree, best, want = cKDTree(Y), None, -1 if mirrored else 1
    ax = lambda P: np.linalg.svd(P - P.mean(0), full_matrices=False)[2].T
    U, V = ax(X), ax(Y); few = X[:1200]

    def refine(P, R, t, steps):
        for _ in range(steps):
            Q = Y[tree.query(P @ R.T + t)[1]]; mx, mq = P.mean(0), Q.mean(0)
            a, _, c = np.linalg.svd((Q - mq).T @ (P - mx)); R = a @ np.diag([1, 1, np.sign(np.linalg.det(a @ c)) * want]) @ c; t = mq - R @ mx
        return tree.query(P @ R.T + t)[0], R, t

    for s in [(a, b, c) for a in (1, -1) for b in (1, -1) for c in (1, -1)]:
        R = V @ np.diag(s) @ U.T
        if np.sign(np.linalg.det(R)) != want: continue
        e, R, t = refine(few, R, Y.mean(0) - R @ X.mean(0), 25)
        if best is None or e.mean() < best[0]: best = (e.mean(), R, t)
    e, R, t = refine(X, best[1], best[2], 12)
    return e.mean(), np.quantile(e, .95), R, t


group_order = ["Skull and jaw", "Teeth", "Spine", "Ribs and breastbone", "Rib cartilage", "Pelvis"] + [f"{s} {g}" for g in ("shoulder and arm", "hand and wrist", "leg", "foot and ankle") for s in ("Right", "Left")] + ["Organs"]
parts.sort(key=lambda p: group_order.index(p[0][1]))
allv = np.vstack([v for _, v, _ in parts]); lo, hi = allv.min(0), allv.max(0)
out, nv, nf, V, F = [], 0, 0, [], []
for (name, group, tag, key, side), v, f in parts:
    c = (v.min(0) + v.max(0)) / 2
    e = OrderedDict(name=name, tag=tag or name, group=group, color=COLOR.get(name) or COLOR.get(group, "#e6dcc2"), v=[nv, len(v)], f=[nf, len(f)], c=c.round(1).tolist(), size=np.ptp(v, axis=0).round().astype(int).tolist())
    if side: e["side"] = side
    if key:
        X, Y = local(key), surface(v, f); tries = [(m, match(X, Y, m)) for m in (False, True)]
        # the film bones come from one side of the body; the other side is their mirror image
        e["key"] = key; e["_try"] = tries
    V.append(np.round((v - lo) / (hi - lo) * 65535).astype("<u2")); F.append(f.astype("<u4")); nv += len(v); nf += len(f); out.append(e)
for side in "LR":
    es = [e for e in out if e.get("side") == side and "_try" in e]
    votes = sum(e["_try"][0][1][0] < e["_try"][1][1][0] for e in es); mirrored = votes < len(es) / 2
    print("side", side, "mirrored" if mirrored else "same as film bones", f"{max(votes, len(es) - votes)}/{len(es)} bones agree")
    for e in es:
        m = e.pop("_try")[int(mirrored)][1]; e["fit"] = np.c_[m[2], m[3]].round(5).tolist(); print(f"  {e['name']:44s} mean {m[0]:.2f} mm, 95% under {m[1]:.2f} mm")
# The kneecap is nearly the same on both halves, so it goes where the thigh bone carries it.
for e in out:
    if e["name"].endswith("patella (kneecap)"):
        q = next(x["fit"] for x in out if x.get("key") == "femur" and x["side"] == e["side"]); on = meta["patella"]["on"]; e["key"] = "patella"; e["fit"] = [[*r[:3], round(r[3] + sum(a * b for a, b in zip(r, on)), 5)] for r in q]
head = b"".join(x.tobytes() for x in V); head += b"\0" * (nv * 6 - len(head))
if len(head) % 4: head += b"\0\0"  # keep the index block aligned
dst = APP / "body"; dst.mkdir(exist_ok=True)
(dst / "body.bin").write_bytes(head + b"".join(x.tobytes() for x in F))
(dst / "body.json").write_text(json.dumps({"source": "BodyParts3D", "box": [lo.round(3).tolist(), hi.round(3).tolist()], "nv": nv + nv % 2, "nf": nf, "parts": out}, separators=(",", ":")))
print(len(out), "parts,", sum(e["group"] not in ("Organs", "Teeth", "Rib cartilage") for e in out), "bones,", nf, "triangles,", (dst / "body.bin").stat().st_size / 1e6, "MB")
