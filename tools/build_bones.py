"""Turn BodyParts3D OBJ files into the compact bone set the app loads.

usage: python tools/build_bones.py <folder with FJ*.obj> <output folder>

Every bone is written in its own local frame, flattened so that its long axis lies
in the film plane: +Y distal (toward the fingertip or foot), +Z toward the viewer of
a view from the back of the hand (dorsal) or front of the leg, X to the right.
Units are millimetres. bones.json also holds each bone's outline on the film plane.
"""
import json, sys
from pathlib import Path
import cv2
import numpy as np
import trimesh

SRC, OUT = Path(sys.argv[1]), Path(sys.argv[2])
FINGERS = [("1", "thumb"), ("2", "index"), ("3", "middle"), ("4", "ring"), ("5", "little")]
HAND = {
    "radius": "FJ3349", "ulna": "FJ3391",
    "scaphoid": "FJ3383", "lunate": "FJ3374", "triquetrum": "FJ3390", "pisiform": "FJ3382",
    "trapezium": "FJ3388", "trapezoid": "FJ3389", "capitate": "FJ3361", "hamate": "FJ3367",
    "mc1": "FJ3350", "mc2": "FJ3352", "mc3": "FJ3354", "mc4": "FJ3356", "mc5": "FJ3358",
    "pp1": "FJ3327", "pp2": "FJ3322", "pp3": "FJ3325", "pp4": "FJ3326", "pp5": "FJ3323",
    "mp2": "FJ3303", "mp3": "FJ3306", "mp4": "FJ3292", "mp5": "FJ3304",
    "dp1": "FJ3198", "dp2": "FJ3193", "dp3": "FJ3196", "dp4": "FJ3197", "dp5": "FJ3194",
}
LEG = {"tibia": "FJ3387", "fibula": "FJ3366", "femur": "FJ3365", "patella": "FJ3381"}
ARM = {"humerus": "FJ3368"}
FOOT = {
    "talus": "FJ3385", "calcaneus": "FJ3360", "navicular": "FJ3308", "cuboid": "FJ3364", "mcun": "FJ3377", "icun": "FJ3370", "lcun": "FJ3373",
    "mt1": "FJ3351", "mt2": "FJ3353", "mt3": "FJ3355", "mt4": "FJ3357", "mt5": "FJ3359",
    "fp1": "FJ3310", "fp2": "FJ3319", "fp3": "FJ3320", "fp4": "FJ3321", "fp5": "FJ3324",
    "fm2": "FJ3300", "fm3": "FJ3301", "fm4": "FJ3302", "fm5": "FJ3305",
    "fd1": "FJ3192", "fd2": "FJ3189", "fd3": "FJ3190", "fd4": "FJ3191", "fd5": "FJ3195",
}
ROLLS = [-20, 0, 20, 40, 90]  # degrees the foot is turned about its length; 90 is seen from the little toe side


def load(fj):
    path = next(SRC.rglob(fj + ".obj"))
    m = trimesh.load(path, force="mesh", process=True)
    m.merge_vertices()
    return max(m.split(only_watertight=False), key=lambda c: len(c.faces))  # drop stray slivers


def unit(v):
    return v / np.linalg.norm(v)


def rot_between(a, b):
    a, b = unit(a), unit(b)
    v, c = np.cross(a, b), float(a @ b)
    k = np.array([[0, -v[2], v[1]], [v[2], 0, -v[0]], [-v[1], v[0], 0]])
    return np.eye(3) + k + k @ k / (1 + c)


def ends(v, axis, frac=0.06):
    t = v @ axis
    lo, hi = t.min(), t.max()
    band = (hi - lo) * frac
    return v[t < lo + band].mean(0), v[t > hi - band].mean(0)


def long_axis(v, toward):
    c = v - v.mean(0)
    a = np.linalg.svd(c, full_matrices=False)[2][0]
    a = a if a @ toward > 0 else -a
    for _ in range(4):
        p, d = ends(v, a)
        a = unit(d - p)
    return a


def refine(m, target=0.8):
    """Smooth the source facets away without shrinking the bone."""
    m = m.copy()
    while m.edges_unique_length.mean() > target and len(m.faces) < 9000:
        m = m.subdivide_loop(iterations=1)
    trimesh.smoothing.filter_taubin(m, lamb=0.5, nu=0.53, iterations=8)
    return m


def outline(v, f):
    """Largest contour of the bone's shadow on the XY plane, counter-clockwise."""
    s, pad = 8.0, 6
    lo = v[:, :2].min(0)
    p = ((v[:, :2] - lo) * s + pad)
    w, h = np.ceil(p.max(0)).astype(int) + pad
    img = np.zeros((h, w), np.uint8)
    for t in np.round(p[f] * 16).astype(np.int32):
        cv2.fillConvexPoly(img, t, 255, shift=4)
    cs = cv2.findContours(img, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE)[0]
    c = max(cs, key=cv2.contourArea)[:, 0].astype(float)
    c = (c - pad) / s + lo
    seg = np.r_[0, np.cumsum(np.linalg.norm(np.diff(np.r_[c, c[:1]], axis=0), axis=1))]
    n = int(np.clip(seg[-1] / 1.6, 28, 150))
    q = np.linspace(0, seg[-1], n, endpoint=False)
    cc = np.r_[c, c[:1]]
    o = np.c_[np.interp(q, seg, cc[:, 0]), np.interp(q, seg, cc[:, 1])]
    area = np.sum(o[:, 0] * np.roll(o[:, 1], -1) - np.roll(o[:, 0], -1) * o[:, 1])
    return o if area > 0 else o[::-1]


bones, blobs, offset = {}, [], 0


def add(key, region, mesh, group_pos, axis, ref=None):
    """mesh is in the region frame; flatten its axis into the film plane and store it."""
    global offset
    if axis is not None:
        flat = unit(np.array([axis[0], axis[1], 0.0]))
        M = np.eye(4); M[:3, :3] = rot_between(flat, np.array([0, 1.0, 0])) @ rot_between(axis, flat)
        mesh.apply_transform(M)
    mesh.apply_translation(-mesh.bounds.mean(0))
    v = mesh.vertices
    y = np.array([0, 1.0, 0])
    p, d = ends(v, y)
    p, d = np.array([p[0], v[:, 1].min(), 0]), np.array([d[0], v[:, 1].max(), 0])
    if axis is None:  # short bones: handles straight above/below the centre
        p[0] = d[0] = (v[:, 0].min() + v[:, 0].max()) / 2
    if ref:
        end, dist = ref
        t = v[:, 1]
        at = d[1] - dist if end == "d" else p[1] + dist
        band = v[np.abs(t - at) < 2.5]
        q = np.array([(band[:, 0].min() + band[:, 0].max()) / 2, at, 0])
        if end == "d": p = q
        else: d = q
    m = mesh
    # int16 hundredths of a millimetre, int16 normals, uint16 indices
    pos = np.round(m.vertices * 100).astype("<i2"); nor = np.round(m.vertex_normals * 32767).astype("<i2")
    assert len(pos) < 65536
    idx = m.faces.astype("<u2")
    e = {"region": region, "v": len(pos), "t": len(idx), "o": offset,
         "p": np.round(p[:2], 3).tolist(), "d": np.round(d[:2], 3).tolist(),
         "rest": group_pos, "bounds": np.round(m.bounds, 2).tolist(),
         "outline": np.round(outline(m.vertices, m.faces), 2).tolist()}
    for a in (pos, nor, idx):
        b = a.tobytes(); b += b"\0" * (-len(b) % 4); blobs.append(b); offset += len(b)
    bones[key] = e
    print(f"{key:11s} {len(idx):6d} tris  length {d[1]-p[1]:6.1f} mm  watertight {m.is_watertight}")


# ---- hand and wrist -------------------------------------------------------
raw = {k: load(f) for k, f in HAND.items()}
mc = [raw[f"mc{i}"].vertices for i in range(2, 6)]
down = raw["mc3"].centroid - raw["capitate"].centroid
axes = [long_axis(v, down) for v in mc]
Y = unit(np.mean(axes, 0))
heads = [ends(v, a)[1] for v, a in zip(mc, axes)]
X = heads[3] - heads[0]
X = unit(X - (X @ Y) * Y)
Z = np.cross(X, Y)
origin = raw["capitate"].centroid
F = np.eye(4); F[:3, :3] = np.array([X, Y, Z]); F[:3, 3] = -F[:3, :3] @ origin
for m in raw.values():
    m.apply_transform(F)
print("finger flexion toward palm (must be negative):", round(raw["dp3"].centroid[2] - raw["mc3"].centroid[2], 1))

for k in HAND:
    m = refine(raw[k])
    v = m.vertices
    n = k[2:]
    if k[:2] in ("mc", "pp", "mp", "dp") and n.isdigit():
        nxt = {"mc": "pp", "pp": "mp", "mp": "dp"}.get(k[:2])
        if k == "pp1": nxt = "dp"
        toward = (raw[nxt + n].centroid - raw[k].centroid) if nxt else raw[k].centroid - raw[("pp" if n == "1" else "mp") + n].centroid
        a = long_axis(v, toward)
        p, d = ends(v, a)
        rest = [np.round(p, 2).tolist(), np.round(d, 2).tolist()]
        add(k, "hand", m, rest, a)
    else:
        c = m.bounds.mean(0)
        if k in ("radius", "ulna"):
            a = long_axis(v[v[:, 1] > v[:, 1].max() - 110], np.array([0, 1.0, 0]))
            p, d = ends(v, a)
            add(k, "hand", m, [np.round(p, 2).tolist(), np.round(d, 2).tolist()], a, ref=("d", 70))
        else:
            add(k, "hand", m, [np.round(c, 2).tolist()] * 2, None)
    # where the flattened bone's handles sit in the resting hand, for the first guess
    bones[k]["frame0"] = np.round(c if k not in ("radius", "ulna") and not (k[:2] in ("mc", "pp", "mp", "dp") and n.isdigit()) else rest[0] if k[:2] in ("mc", "pp", "mp", "dp") else d, 2).tolist()

# ---- leg ------------------------------------------------------------------
leg = {k: load(f) for k, f in LEG.items()}
# BodyParts3D: x toward the body's left, y toward the back, z up. Front view, distal down -> +Y distal.
L = np.eye(4); L[:3, :3] = np.array([[-1, 0, 0], [0, 0, -1], [0, -1, 0]])
for k, m in leg.items():
    m.apply_transform(L)
    print(k, "det", round(np.linalg.det(L[:3, :3])), m.bounds.round(0).tolist())
for k in ("tibia", "fibula", "femur"):
    m = refine(leg[k], 2.0)
    c = m.centroid
    a = long_axis(m.vertices, np.array([0, 1.0, 0]))
    p, d = ends(m.vertices, a)
    add(k, "leg" if k != "femur" else "thigh", m, [np.round(p, 2).tolist(), np.round(d, 2).tolist()], a)
    bones[k]["frame0"] = np.round(p, 2).tolist()

# ---- upper arm --------------------------------------------------------------
# Seen from the front with the palm forward, in the same frame as the leg. Kept last, so the other bones do not move in the file.
for k, f in ARM.items():
    m = load(f); m.apply_transform(L); m = refine(m, 2.0)
    a = long_axis(m.vertices, np.array([0, 1.0, 0])); p, d = ends(m.vertices, a)
    add(k, "upper", m, [np.round(p, 2).tolist(), np.round(d, 2).tolist()], a)
    bones[k]["frame0"] = np.round(p, 2).tolist()

# ---- foot -------------------------------------------------------------------
# The bones keep their places in one frame: x to the little toe, y to the toes, z up out of the back of the foot.
foot = {k: load(f) for k, f in FOOT.items()}
h = foot["calcaneus"].vertices; h = h[h[:, 1] > h[:, 1].max() - 6].mean(0)
t = foot["mt2"].vertices; t = t[t[:, 1] < t[:, 1].min() + 6].mean(0)
low = [foot[k].vertices[foot[k].vertices[:, 2].argmin()] for k in ("calcaneus", "mt1", "mt5")]
Z = unit(np.cross(low[1] - low[0], low[2] - low[0])); Z = Z if Z[2] > 0 else -Z
Y = unit((t - h) - ((t - h) @ Z) * Z); X = np.cross(Y, Z); origin = foot["navicular"].centroid
F = np.eye(4); F[:3, :3] = np.array([X, Y, Z]); F[:3, 3] = -F[:3, :3] @ origin
for k, m in foot.items():
    m.apply_transform(F); m = refine(m, 2.2); v = m.vertices
    pos = np.round(v * 100).astype("<i2"); nor = np.round(m.vertex_normals * 32767).astype("<i2"); idx = m.faces.astype("<u2")
    views = {}
    for r in ROLLS:
        c, s = np.cos(np.radians(r)), np.sin(np.radians(r)); q = np.c_[c * v[:, 0] - s * v[:, 2], v[:, 1], s * v[:, 0] + c * v[:, 2]]
        p, d = ends(q, np.array([0, 1.0, 0]))
        views[str(r)] = {"p": [round(p[0], 2), round(q[:, 1].min(), 2)], "d": [round(d[0], 2), round(q[:, 1].max(), 2)], "bounds": [q.min(0).round(2).tolist(), q.max(0).round(2).tolist()], "outline": np.round(outline(q, m.faces), 1).tolist()}
    bones[k] = {"region": "foot", "v": len(pos), "t": len(idx), "o": offset, "rest": [[0, 0, 0], [0, 0, 0]], **views["0"], "views": {k2: x for k2, x in views.items() if k2 != "0"}}
    for a in (pos, nor, idx):
        b = a.tobytes(); b += b"\0" * (-len(b) % 4); blobs.append(b); offset += len(b)
    print(f"{k:11s} {len(idx):6d} tris")

OUT.mkdir(parents=True, exist_ok=True)
(OUT / "bones.bin").write_bytes(b"".join(blobs))
(OUT / "bones.json").write_text(json.dumps(bones, separators=(",", ":")))
print("bin MB", round(offset / 1e6, 2))
