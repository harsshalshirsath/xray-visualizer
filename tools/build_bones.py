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

# ---- shoulder girdle, pelvis, bent elbow ---------------------------------------
# These bones keep their places in one frame each, seen from the front as the leg is (x to the body's right, y down,
# z to the viewer), and are stored turned to several views. Besides the outer outline each view lists every edge
# that an X-ray would graze ("c": x, y and the outward direction), such as the rim of the socket.
def turn(a, b):
    """a: degrees turned about the body's long axis; b: degrees tipped forward."""
    a, b = np.radians(a), np.radians(b); ca, sa, cb, sb = np.cos(a), np.sin(a), np.cos(b), np.sin(b)
    return np.array([[1, 0, 0], [0, cb, -sb], [0, sb, cb]]) @ np.array([[ca, 0, sa], [0, 1, 0], [-sa, 0, ca]])


def grazed(m, R, least=9.0, step=2.0):
    v, n = m.vertices @ R.T, m.vertex_normals @ R.T
    f = m.faces; z = n[:, 2]; segs = []
    for i, j, k in f[(np.sign(z[f]).min(1) < 0) & (np.sign(z[f]).max(1) > 0)]:
        q = []
        for p, r in ((i, j), (j, k), (k, i)):
            if (z[p] < 0) != (z[r] < 0):
                t = z[p] / (z[p] - z[r]); q.append((min(p, r), max(p, r), v[p] + t * (v[r] - v[p]), n[p] + t * (n[r] - n[p])))
        if len(q) == 2: segs.append(q)
    at = {}
    for s, q in enumerate(segs):
        for e in q: at.setdefault(e[:2], []).append(s)
    seen, out = set(), []
    for s0 in range(len(segs)):
        if s0 in seen: continue
        group, stack = [], [s0]; seen.add(s0)
        while stack:
            s = stack.pop(); group.append(s)
            for e in segs[s]:
                for o in at[e[:2]]:
                    if o not in seen: seen.add(o); stack.append(o)
        size = sum(np.linalg.norm(segs[s][0][2][:2] - segs[s][1][2][:2]) for s in group)
        if size < least: continue
        kept = []
        for s in group:
            p = (segs[s][0][2] + segs[s][1][2])[:2] / 2; u = (segs[s][0][3] + segs[s][1][3])[:2]; l = np.linalg.norm(u)
            if l < 1e-6 or any(abs(p[0] - q[0]) + abs(p[1] - q[1]) < step for q in kept): continue
            kept.append((p[0], p[1], u[0] / l, u[1] / l))
        out += kept
    return [round(float(x), 2) for q in out for x in q]


def sphere(v):
    A = np.c_[2 * v, np.ones(len(v))]; c = np.linalg.lstsq(A, (v ** 2).sum(1), rcond=None)[0]
    return c[:3], float(np.sqrt(c[3] + c[:3] @ c[:3]))


def ball(v, guess, r0=24.0):
    """Centre and radius of the round head of a bone, near a guessed centre."""
    c, r = np.array(guess, float), r0
    for _ in range(30):
        d = np.linalg.norm(v - c, axis=1); q = v[np.abs(d - r) < 2.0]; c, r = sphere(q)
    return c, r


def add_group(region, files, origin, views, joint, target=2.6):
    global offset
    for k, fj in files.items():
        m = load(fj); m.apply_transform(L); m.apply_translation(-origin); m = refine(m, target)
        pos = np.round(m.vertices * 100).astype("<i2"); nor = np.round(m.vertex_normals * 32767).astype("<i2"); idx = m.faces.astype("<u2"); V = {}
        for a, b in views:
            R = turn(a, b); q = m.vertices @ R.T; p, d = ends(q, np.array([0, 1.0, 0]))
            V[f"{a},{b}"] = {"p": [round(p[0], 2), round(q[:, 1].min(), 2)], "d": [round(d[0], 2), round(q[:, 1].max(), 2)], "bounds": [q.min(0).round(2).tolist(), q.max(0).round(2).tolist()], "outline": np.round(outline(q, m.faces), 1).tolist(), "c": grazed(m, R), "at": np.round(R @ (joint - origin), 2).tolist()}
        first = {q: x for q, x in V[f"{views[0][0]},{views[0][1]}"].items() if q not in ("c", "at")}
        bones[k] = {"region": region, "v": len(pos), "t": len(idx), "o": offset, "rest": [[0, 0, 0], [0, 0, 0]], **first, "views": V}
        for a in (pos, nor, idx):
            b = a.tobytes(); b += b"\0" * (-len(b) % 4); blobs.append(b); offset += len(b)
        print(f"{k:11s} {len(idx):6d} tris, edges {[len(x['c']) // 4 for x in V.values()]}")


hum = load(ARM["humerus"]); hum.apply_transform(L); hv = hum.vertices
top = hv[hv[:, 1] < hv[:, 1].min() + 45]
head, r = ball(hv, [top[:, 0].min() + 24, top[:, 1].min() + 24, top[:, 2].mean()]); print("humeral head", head.round(1), "radius", round(r, 1))
add_group("girdle", {"scapula": "FJ3384", "clavicle": "FJ3362"}, head, [(a, b) for a in (0, 15, 30, 45, -15) for b in (0, 15)], head)
hips = [load(f) for f in ("FJ3152", "FJ3288")]
for m in hips: m.apply_transform(L)
fem = load(LEG["femur"]); fem.apply_transform(L); fv = fem.vertices; top = fv[fv[:, 1] < fv[:, 1].min() + 48]
hip, r = ball(top, [top[:, 0].min() + 24, top[:, 1].min() + 24, top[top[:, 0] < top[:, 0].min() + 30][:, 2].mean()]); print("femoral head", hip.round(1), "radius", round(r, 1))
mid = (hips[0].bounds.mean(0) + hips[1].bounds.mean(0)) / 2
add_group("pelvis", {"hipR": "FJ3152", "hipL": "FJ3288", "sacrum": "FJ3393"}, mid, [(0, b) for b in (0, -20, -10, 10, 20)] + [(a, b) for a in (-15, 15) for b in (0, -10)], hip)

# The round heads of the upper arm and thigh bone, in each bone's own frame: they tie the bones of a joint together.
for k in ("humerus", "femur"):
    i = list(bones).index(k); v = np.frombuffer(blobs[3 * i][:bones[k]["v"] * 6], "<i2").reshape(-1, 3) / 100; t = v[v[:, 1] < v[:, 1].min() + 48]
    c, r = ball(t, [t[:, 0].min() + 24, t[:, 1].min() + 24, t[t[:, 0] < t[:, 0].min() + 30][:, 2].mean()]); bones[k]["head"] = [round(float(x), 2) for x in (*c, r)]; print(k, "head", bones[k]["head"])

# ---- bent elbow, seen from the side --------------------------------------------
# The elbow is a hinge. Its axis is fitted to the joint surfaces of the upper arm bone that lie against the ulna and the
# radius. Each bone gets, for several small turns, the matrix that carries its stored shape into a frame with the hinge
# at 0, x to the front of the arm and y down the bone. The radius is also turned about the ulna, as the hand turns.
from scipy.optimize import least_squares
from scipy.spatial import cKDTree
arm = {"humerus": load(ARM["humerus"]), "radius": load(HAND["radius"]), "ulna": load(HAND["ulna"])}
for m in arm.values(): m.apply_transform(L)
dense = {k: trimesh.sample.sample_surface(m, 60000, seed=1)[0] for k, m in arm.items()}
low = dense["humerus"]; low = low[low[:, 1] > low[:, 1].max() - 45]; mid = low.mean(0)
def touching(k):
    d = cKDTree(dense[k]).query(low)[0]; return low[d < max(d.min() + 2, 3.5)]
tu, tr = touching("ulna"), touching("radius")
def hinge_error(p):
    a = unit(np.array([1, p[0], p[1]])); c = np.array([mid[0], p[2], p[3]]); d = lambda q: np.linalg.norm(np.cross(q - c, a), axis=1)
    return np.r_[(d(tu) - p[4]) / np.sqrt(len(tu)), (d(tr) - p[5]) / np.sqrt(len(tr)), 0.5 * p[0], 0.5 * p[1]]
p = least_squares(hinge_error, [0, 0, mid[1] + 5, mid[2], 10, 11], loss="soft_l1").x
axis, hinge = unit(np.array([1, p[0], p[1]])), np.array([mid[0], p[2], p[3]]); print("elbow hinge", axis.round(3), hinge.round(1))
def side_frame(v):
    y = np.linalg.svd(v - v.mean(0), full_matrices=False)[2][0]; y = y * np.sign(y[1]); y = unit(y - (y @ axis) * axis); x = np.cross(y, axis); x = x if x[2] > 0 else -x; return np.array([x, y, np.cross(x, y)])
def about(w, t):
    k = np.array([[0, -w[2], w[1]], [w[2], 0, -w[0]], [-w[1], w[0], 0]]); return np.eye(3) + np.sin(t) * k + (1 - np.cos(t)) * k @ k
def yaw(t): t = np.radians(t); return np.array([[np.cos(t), 0, np.sin(t)], [0, 1, 0], [-np.sin(t), 0, np.cos(t)]])
Rh, Rf = side_frame(arm["humerus"].vertices), side_frame(arm["ulna"].vertices)
r, u = (arm["radius"].vertices - hinge) @ Rf.T, (arm["ulna"].vertices - hinge) @ Rf.T
top, low = r[r[:, 1] < r[:, 1].min() + 8].mean(0), u[u[:, 1] > u[:, 1].max() - 10].mean(0); w = unit(low - top)
def side(k, name, R, t):
    """R, t carry the body frame into the side view."""
    i = list(bones).index(k); b = bones[k]; own = np.frombuffer(blobs[3 * i][:b["v"] * 6], "<i2").reshape(-1, 3) / 100; faces = np.frombuffer(blobs[3 * i + 2][:b["t"] * 6], "<u2").reshape(-1, 3)
    A = own_to_body[k]; M = R @ A[0]; o = R @ A[1] + t; q = own @ M.T + o; m = trimesh.Trimesh(q, faces, process=False)
    b.setdefault("side", {})[name] = {"m": [round(float(x), 5) for x in np.c_[M, o].ravel()], "outline": np.round(outline(q, faces), 1).tolist(), "c": [round(x, 1) if j % 4 < 2 else x for j, x in enumerate(grazed(m, np.eye(3), 5.0, 1.6))]}
own_to_body = {}
for k in arm:
    i = list(bones).index(k); own = np.frombuffer(blobs[3 * i][:bones[k]["v"] * 6], "<i2").reshape(-1, 3) / 100; A, best = None, 9
    near = cKDTree(dense[k]); pa, pb = own - own.mean(0), arm[k].vertices - dense[k].mean(0); ea, eb = np.linalg.svd(pa, full_matrices=False)[2], np.linalg.svd(dense[k] - dense[k].mean(0), full_matrices=False)[2]
    for s1 in (1, -1):
        for s2 in (1, -1):
            E = np.array([s1 * ea[0], s2 * ea[1], np.cross(s1 * ea[0], s2 * ea[1])]); F = np.array([eb[0], eb[1], np.cross(eb[0], eb[1])]); R = F.T @ E; t = dense[k].mean(0) - R @ own.mean(0)
            for _ in range(40):
                q = own @ R.T + t; z = dense[k][near.query(q)[1]]; U, _, Vt = np.linalg.svd((own - own.mean(0)).T @ (z - z.mean(0))); D = np.diag([1, 1, np.sign(np.linalg.det(Vt.T @ U.T))]); R = Vt.T @ D @ U.T; t = z.mean(0) - R @ own.mean(0)
            e = near.query(own @ R.T + t)[0].mean()
            if e < best: best, A = e, (R, t)
    own_to_body[k] = A; print(k, "back in the body, mean error", round(best, 2), "mm")
for t in (-20, -10, 0, 10, 20): R = yaw(t) @ Rh; side("humerus", str(t), R, -R @ hinge)
for pro in (0, -45, -90, -135):
    for t in (-15, 0, 15):
        R = yaw(t) @ Rf; side("ulna", f"{pro},{t}", R, -R @ hinge); Q = about(w, np.radians(pro)); R2 = yaw(t) @ Q @ Rf; side("radius", f"{pro},{t}", R2, -R2 @ hinge + yaw(t) @ (top - Q @ top))

# ---- kneecap -----------------------------------------------------------------
# It lies in front of the lower end of the thigh bone and hardly shows on a front view, so it is not matched to the film.
# "on" is its middle in the thigh bone's own stored frame: it is carried along with that bone.
def seated(k, dense):
    """Rotation and shift that carry the stored shape of a bone back into the body."""
    i = list(bones).index(k); own = np.frombuffer(blobs[3 * i][:bones[k]["v"] * 6], "<i2").reshape(-1, 3) / 100; near = cKDTree(dense); R, t = np.eye(3), dense.mean(0) - own.mean(0)
    for _ in range(80):
        z = dense[near.query(own @ R.T + t)[1]]; U, _, Vt = np.linalg.svd((own - own.mean(0)).T @ (z - z.mean(0))); R = Vt.T @ np.diag([1, 1, np.sign(np.linalg.det(Vt.T @ U.T))]) @ U.T; t = z.mean(0) - R @ own.mean(0)
    return R, t, near.query(own @ R.T + t)[0].mean()
thigh = load(LEG["femur"]); thigh.apply_transform(L); R, t, off = seated("femur", trimesh.sample.sample_surface(thigh, 60000, seed=1)[0]); print("femur back in the body, mean error", round(off, 2), "mm")
m = load(LEG["patella"]); m.apply_transform(L); m = refine(m, 1.6); m.vertices = (m.vertices - t) @ R; at = m.bounds.mean(0)
add("patella", "knee", m, [[0, 0, 0], [0, 0, 0]], None); bones["patella"]["on"] = np.round(at, 2).tolist(); print("kneecap on the femur", bones["patella"]["on"])

OUT.mkdir(parents=True, exist_ok=True)
(OUT / "bones.bin").write_bytes(b"".join(blobs))
(OUT / "bones.json").write_text(json.dumps(bones, separators=(",", ":")))
print("bin MB", round(offset / 1e6, 2))
