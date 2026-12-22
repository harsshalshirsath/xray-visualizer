"""Build the named 3D models and small scan volumes for the "CT and MRI" tab.

usage: python tools/build_scans.py ref  <folder with FJ*.obj> <isa_element_parts.txt> <public/scans>
       python tools/build_scans.py ct   <TotalSegmentator subject folder> <id> <public/scans> <part regex> [z0 z1]
       python tools/build_scans.py mri  <T1w.nii.gz> <id> <public/scans>

A model is <id>.json (parts: name, group, colour, note, where it sits in the .bin) and
<id>.bin (all vertices as uint16 inside the model's box, then all triangles as uint32).
Coordinates are millimetres, right-anterior-superior, the same frame as the scan.
"""
import json, re, sys
from pathlib import Path
import numpy as np

COL = dict(bone="#e6dcc2", rib="#ddd0b0", cart="#a9c3cf", lung="#d9a3a0", heart="#b8433f", artery="#d2473f", vein="#4d74b8",
           organ="#a8645a", muscle="#a5524c", airway="#8fb7c9", brain="#d8b3a4", tooth="#f3eee0", gum="#c9807c", nerve="#e8cf6a", fluid="#5fa3c4")


def write(out, mid, parts, extra):
    """parts: list of dict(name, group, color, v (n,3), f (m,3), ...)"""
    parts = [p for p in parts if len(p["f"]) > 20]
    allv = np.vstack([p["v"] for p in parts])
    lo, hi = allv.min(0), allv.max(0)
    q = np.round((allv - lo) / (hi - lo) * 65535).astype("<u2")
    if len(q) % 2: q = np.vstack([q, q[-1:]])
    idx, meta, vo, io = [], [], 0, 0
    for p in parts:
        v, f = p.pop("v"), p.pop("f")
        c = (v.min(0) + v.max(0)) / 2
        near = v[np.argmin(((v - c) ** 2).sum(1))]
        meta.append({**p, "v": [vo, len(v)], "f": [io, len(f)], "c": np.round(near if p.get("onSurface") else c, 1).tolist(), "size": np.round(v.max(0) - v.min(0)).astype(int).tolist()})
        idx.append(f.astype("<u4")); vo += len(v); io += len(f)
    out = Path(out); out.mkdir(parents=True, exist_ok=True)
    (out / f"{mid}.bin").write_bytes(q.tobytes() + np.vstack(idx).tobytes())
    (out / f"{mid}.json").write_text(json.dumps({**extra, "box": [np.round(lo, 3).tolist(), np.round(hi, 3).tolist()], "nv": len(q), "nf": io, "parts": meta}, separators=(",", ":")))
    print(mid, len(parts), "parts", vo, "vertices", io, "triangles", round((out / f"{mid}.bin").stat().st_size / 1e6, 2), "MB")


# ---------- reference models from BodyParts3D ----------

def cap(s): return s[0].upper() + s[1:]


BRAIN = [  # regex on the BodyParts3D name, group, colour
    (r"(frontal|precentral|orbital) gyrus$", "Frontal lobe", "#d99a86"), (r"(postcentral|supramarginal|angular) gyrus$|parietal lobule$", "Parietal lobe", "#d8b777"),
    (r"temporal gyrus$|fusiform gyrus$", "Temporal lobe", "#9dbf8c"), (r"occipital lobe$", "Occipital lobe", "#b495c9"),
    (r"cingulate gyrus$|parahippocampal gyrus$|insula$|hippocampus$|amygdala$|fornix of forebrain$", "Limbic system and insula", "#d5a4b8"),
    (r"caudate nucleus$|putamen$|globus pallidus$", "Basal ganglia", "#7fb3a8"), (r"thalamus$|hypothalamus$|pituitary gland$|geniculate body$", "Thalamus and hypothalamus", "#d98d5f"),
    (r"^corpus callosum$|internal capsule$", "White matter", "#ece6da"), (r"lateral ventricle$|^(third|fourth) ventricle$|^cerebral aqueduct$", "Ventricles", COL["fluid"]),
    (r"^cerebellum$", "Cerebellum", "#c98f6b"), (r"^(left|right) (inferior|superior) colliculus$|midbrain$|half of the", "Brainstem", "#bfa27d"), (r"optic (nerve|tract|chiasm)$", "Optic pathway", COL["nerve"]),
]
BRAIN_FJ = {"FJ1770": "left midbrain", "FJ1817": "right midbrain", "FJ1775": "left half of the pons", "FJ1822": "right half of the pons", "FJ1769": "left half of the medulla oblongata", "FJ1831": "right half of the medulla oblongata",
            "FJ1781": "left cerebellum", "FJ1830": "right cerebellum", "FJ1760": "left hypothalamus", "FJ1808": "right hypothalamus", "FJ1793": "left orbital gyrus", "FJ1794": "right orbital gyrus"}
HEART = [
    (r"^wall of (left|right) atrium$", "Chambers", "#b5524d"), (r"^wall of ventricle$", "Chambers", "#a83c39"), (r"^cavity of", "Blood inside the chambers", "#7d2a35"),
    (r"valve$", "Valves", "#ead9a8"), (r"papillary muscle", "Papillary muscles", "#c9726a"),
    (r"coronary artery|interventricular artery|interventricular branch", "Coronary arteries", "#e0483b"), (r"interventricular vein|coronary sinus|posterior vein of left", "Cardiac veins", "#5a80c4"),
    (r"^(ascending aorta|arch of aorta)$|^pulmonary arterial trunk$|^superior vena cava$|pulmonary (artery|vein)$", "Great vessels", "#c9554c"),
]
FDI = {"central secondary incisor": 1, "lateral secondary incisor": 2, "secondary canine": 3, "first secondary premolar": 4, "second secondary premolar": 5, "first secondary molar": 6, "second secondary molar": 7}


def names(txt):
    of, n = {}, {}
    for line in open(txt):
        a = line.rstrip("\n").split("\t")
        if a[0] == "concept id": continue
        n.setdefault(a[1], set()).add(a[2]); of.setdefault(a[2], set()).add(a[1])
    return {f: min(s, key=lambda k: (len(n[k]), -len(k))) for f, s in of.items()}


def obj(path, limit):
    import trimesh, fast_simplification
    m = trimesh.load(path, force="mesh", process=True); m.merge_vertices()
    v, f = np.asarray(m.vertices, np.float32), np.asarray(m.faces, np.int32)
    if len(f) > limit: v, f = fast_simplification.simplify(v, f, target_count=limit)
    return v * np.array([-1, -1, 1], np.float32), f  # left-posterior to right-anterior; two flips keep the winding


def ref(src, txt, out):
    N, files = names(txt), {p.stem: p for p in Path(src).rglob("FJ*.obj")}
    def pick(table, fix=None, limit=6000):
        groups = {}
        for f, n in N.items():
            n = (fix or {}).get(f, n)
            if f not in files or re.match(r"branch of|brachium|commissure", n): continue
            for i, (rx, g, c) in enumerate(table):
                if re.search(rx, n if f in (fix or {}) else n): groups.setdefault((i, n), []).append(f); break
        parts = []
        for (i, n), fs in sorted(groups.items()):
            vs, tri, o = [], [], 0
            for f in fs:
                v, t = obj(files[f], limit); vs.append(v); tri.append(t + o); o += len(v)
            parts.append(dict(name=cap(n), group=table[i][1], color=table[i][2], v=np.vstack(vs), f=np.vstack(tri)))
        return parts
    note = dict(source="BodyParts3D")
    brain = pick(BRAIN + [(r"cerebellum$", "Cerebellum", "#c98f6b"), (r"orbital gyrus$", "Frontal lobe", "#d99a86")], BRAIN_FJ)
    write(out, "brain", brain, note)
    heart = pick(HEART)
    for p in heart:
        if "vein" in p["name"].lower() or "vena" in p["name"].lower() or p["name"].startswith("Pulmonary art") : pass
        if "vena cava" in p["name"]: p["color"] = COL["vein"]
        if re.search(r"ulmonary art", p["name"]): p["color"] = "#5f86c9"
    write(out, "heart", heart, note)
    parts = []
    for f, n in N.items():
        if f not in files: continue
        m = re.match(r"(left|right) (upper|lower) (.*) tooth$", n)
        if m:
            q = {("right", "upper"): 1, ("left", "upper"): 2, ("left", "lower"): 3, ("right", "lower"): 4}[(m[1], m[2])]; k = FDI[m[3]]
            v, t = obj(files[f], 3000)
            parts.append(dict(name=cap(f"{m[2]} {m[1]} {m[3].replace('secondary ', '')}"), tag=f"{q}{k}", order=q * 10 + k, group=f"{cap(m[2])} teeth", color=COL["tooth"], v=v, f=t))
        elif n in ("mandible", "left maxilla", "right maxilla", "left palatine bone", "right palatine bone"):
            v, t = obj(files[f], 9000); parts.append(dict(name=cap(n), order=90, group="Jaw bones", color=COL["bone"], see=True, v=v, f=t))
        elif n.startswith("gingiva"):
            v, t = obj(files[f], 3000); parts.append(dict(name="Gum, " + ("upper" if "upper" in n else "lower") + " jaw", order=99, group="Gums", color=COL["gum"], off=True, v=v, f=t))
    parts.sort(key=lambda p: p.pop("order"))
    write(out, "teeth", parts, note)


# ---------- CT with TotalSegmentator labels ----------

def ct_name(k):
    m = re.match(r"vertebrae_([CTL]\d+|S1)$", k)
    if m: return f"{m[1]} vertebra", "Spine", COL["bone"]
    m = re.match(r"rib_(left|right)_(\d+)$", k)
    if m: return f"{cap(m[1])} rib {m[2]}", "Ribs and breastbone", COL["rib"]
    m = re.match(r"lung_(upper|middle|lower)_lobe_(left|right)$", k)
    if m: return f"{cap(m[2])} lung, {m[1]} lobe", "Lungs and airway", {"upper": "#dba5a0", "middle": "#c98f9d", "lower": "#c58a80"}[m[1]]
    fixed = dict(sternum=("Sternum (breastbone)", "Ribs and breastbone", COL["rib"]), costal_cartilages=("Costal cartilages", "Ribs and breastbone", COL["cart"]), sacrum=("Sacrum", "Spine", COL["bone"]), spinal_cord=("Spinal cord", "Spine", COL["nerve"]),
                 skull=("Skull", "Head", COL["bone"]), brain=("Brain", "Head", COL["brain"]), trachea=("Trachea (windpipe)", "Lungs and airway", COL["airway"]), esophagus=("Oesophagus", "Lungs and airway", "#b98a6f"), heart=("Heart", "Heart and vessels", COL["heart"]),
                 atrial_appendage_left=("Left atrial appendage", "Heart and vessels", "#cf6a5d"), pulmonary_vein=("Pulmonary veins", "Heart and vessels", "#d98379"), aorta=("Aorta", "Heart and vessels", COL["artery"]), superior_vena_cava=("Superior vena cava", "Heart and vessels", COL["vein"]), inferior_vena_cava=("Inferior vena cava", "Heart and vessels", COL["vein"]),
                 brachiocephalic_trunk=("Brachiocephalic trunk", "Heart and vessels", COL["artery"]), thyroid_gland=("Thyroid gland", "Organs", "#b5655d"), urinary_bladder=("Urinary bladder", "Organs", "#c9b06a"), liver=("Liver", "Organs", "#8f4a3c"), spleen=("Spleen", "Organs", "#84425a"), stomach=("Stomach", "Organs", "#c48a72"), pancreas=("Pancreas", "Organs", "#d3b07a"), gallbladder=("Gallbladder", "Organs", "#7f9a55"))
    if k in fixed: return fixed[k]
    m = re.match(r"(.+)_(left|right)$", k)
    base, side = (m[1], cap(m[2]) + " ") if m else (k, "")
    t = {"brachiocephalic_vein": "brachiocephalic vein", "common_carotid_artery": "common carotid artery", "subclavian_artery": "subclavian artery", "iliac_artery": "iliac artery", "iliac_vena": "iliac vein", "hip": "hip bone", "autochthon": "deep back muscles", "kidney": "kidney", "adrenal_gland": "adrenal gland", "gluteus_maximus": "gluteus maximus"}.get(base, base.replace("_", " "))
    bone = base in ("clavicula", "scapula", "humerus", "hip", "femur")
    if base == "clavicula": t = "clavicle (collarbone)"
    if base == "scapula": t = "scapula (shoulder blade)"
    g, c = ("Shoulder and hip", COL["bone"]) if bone else ("Heart and vessels", COL["vein"] if "ven" in base or "vein" in base else COL["artery"]) if re.search("arter|vein|vena", base) else ("Organs", COL["organ"])
    return cap((side + t).strip()), g, c


def ct(sub, mid, out, rx, z0=None, z1=None, vox=2.0):
    import nibabel as nib
    from scipy import ndimage as ndi
    from skimage.measure import marching_cubes
    import fast_simplification
    sub = Path(sub); im = nib.as_closest_canonical(nib.load(sub / "ct.nii.gz")); a = np.asarray(im.dataobj, np.float32)
    sp = np.array(im.header.get_zooms()[:3]); n = a.shape
    s = slice(int(float(z0) * n[2]) if z0 else 0, int(float(z1) * n[2]) if z1 else n[2])
    A = im.affine.copy(); A[:3, 3] += A[:3, 2] * s.start; a = a[:, :, s]
    parts, L, order = [], np.zeros(a.shape, np.uint8), []
    for p in sorted((sub / "segmentations").glob("*.nii.gz") if (sub / "segmentations").exists() else sub.glob("*.nii.gz")):
        k = p.name[:-7]
        if k == "ct" or not re.search(rx, k): continue
        m = np.asarray(nib.as_closest_canonical(nib.load(p)).dataobj)[:, :, s] > 0
        if m.sum() < 150: continue
        cut = bool(m[:, :, 0].any() or m[:, :, -1].any() or m[0].any() or m[-1].any() or m[:, 0].any() or m[:, -1].any())
        i = len(order) + 1; order.append(k); L[m] = i
        b = ndi.find_objects(m)[0]; pad = 3
        lo = np.array([q.start for q in b]) - pad; box = np.zeros([q.stop - q.start + 2 * pad for q in b], np.float32); box[pad:-pad, pad:-pad, pad:-pad] = m[b]
        thin = re.search("arter|vein|vena|rib|cord|trunk|appendage|esoph", k)
        g = ndi.gaussian_filter(box, 0.6 if thin else 0.9)
        v, f, _, _ = marching_cubes(g, 0.45 if thin else 0.5)
        want = int(np.clip(len(f) * 0.35, 1500, 16000)); v = v.astype(np.float32); f = f.astype(np.int32)
        if len(f) > want: v, f = fast_simplification.simplify(v, f, target_count=want)
        v = (v + lo) @ A[:3, :3].T + A[:3, 3]
        t = v[f]; vol = abs(np.einsum("ij,ij->i", t[:, 0], np.cross(t[:, 1], t[:, 2])).sum() / 6)
        if np.einsum("ij,ij->i", t[:, 0] - v.mean(0), np.cross(t[:, 1] - v.mean(0), t[:, 2] - v.mean(0))).sum() < 0: f = f[:, ::-1]
        name, grp, c = ct_name(k)
        parts.append(dict(name=name, group=grp, color=c, label=i, ml=round(float(m.sum() * sp.prod() / 1000), 1), cut=cut, v=v.astype(np.float32), f=f))
    f = sp / vox; sm = ndi.gaussian_filter(a, np.where(f < 1, 0.45 / f, 0))
    small = ndi.zoom(sm, f, order=1); lab = ndi.zoom(L, f, order=0)
    small = np.clip(np.round(small / 8) * 8, -1000, 2200).astype(np.int16)
    B = A.copy(); B[:3, :3] = A[:3, :3] @ np.diag(np.array(a.shape) / np.array(small.shape))
    B[:3, 3] = A[:3, 3] + A[:3, :3] @ (0.5 * np.array(a.shape) / np.array(small.shape) - 0.5)
    out = Path(out); out.mkdir(parents=True, exist_ok=True)
    nib.save(nib.Nifti1Image(small, B), out / f"{mid}.nii.gz"); nib.save(nib.Nifti1Image(lab, B), out / f"{mid}-parts.nii.gz")
    order_g = ["Head", "Spine", "Ribs and breastbone", "Shoulder and hip", "Lungs and airway", "Heart and vessels", "Organs"]
    key = lambda p: (order_g.index(p["group"]), 0 if p["group"] == "Spine" and p["name"][0] in "CTL" and p["name"][1].isdigit() else 1, "CTLS".find(p["name"][0]) if p["group"] == "Spine" else 0, [int(x) if x.isdigit() else x for x in re.split(r"(\d+)", p["name"])])
    write(out, mid, sorted(parts, key=key), dict(source="TotalSegmentator"))
    print(mid, small.shape, round((out / f"{mid}.nii.gz").stat().st_size / 1e6, 1), "MB scan")


def mri(src, mid, out):
    import nibabel as nib
    from scipy import ndimage as ndi
    im = nib.as_closest_canonical(nib.load(src)); a = np.squeeze(np.asarray(im.dataobj, np.float32)); sp = np.array(im.header.get_zooms()[:3]); f = sp / 1.2
    small = ndi.zoom(a, f, order=1); hi = np.percentile(a, 99.8); small = np.clip(small / hi * 255, 0, 255).astype(np.uint8)
    B = im.affine.copy(); B[:3, :3] = B[:3, :3] @ np.diag(np.array(a.shape) / np.array(small.shape))
    nib.save(nib.Nifti1Image(small, B), Path(out) / f"{mid}.nii.gz"); print(mid, a.shape, sp, small.shape)


if __name__ == "__main__":
    {"ref": ref, "ct": ct, "mri": mri}[sys.argv[1]](*sys.argv[2:])
