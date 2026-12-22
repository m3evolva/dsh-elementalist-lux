#!/usr/bin/env python3
"""Export self-contained native runtime assets from original 1.2.2 sources.

Writes:
  native/assets/runtime/lux-atlas.bin     193 original VFX atlas tiles (RGBA8 + labels)
  native/assets/runtime/lux-vfx.bin       all original effect-data profiles/fx/emitters,
                                          mounts, bindings, curves, 24 SCBs + 2 particle SKNs
  native/assets/runtime/lux-<form>.bin    original GLB geometry/skinning/115-joint palette +
                                          every original animation channel/key + full-res PNG RGBA

No WebGL/2D preprojection data is produced. All transforms stay in original 3D
model/VFX local space for native D3D12 shaders.
"""
import hashlib
import io
import json
import math
import struct
import sys
from pathlib import Path

from PIL import Image
import numpy as np

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "native" / "assets" / "runtime"
FORMS = ["Light", "Magma", "Dark", "Nature", "Fire", "Mystic", "Storm", "Water", "Ice", "Air"]
LOOP_CLIPS = {
    "Idle1", "Idle2", "Idle3", "Idle4", "Run_Slow", "Run_Base", "Run_Haste",
    "Run_Homeguard_Loop", "Run_Homeguard_IN", "Run_Variation", "Dance_Loop",
    "Dance_Intro", "TurnL", "TurnR", "Run_Homeguard_Loop", "lux_skin07_run_homeguard.anm",
}

# Keep in sync with runtime/asset_format.h.
MPRIM_FMT = "<6I"
MNODE_FMT = "<iifff4f3fi"
MCLIP_FMT = "<IfIIIII"
MCHANNEL_FMT = "<IIIII"
MKEY_FMT = "<f4f"
MEVENT_FMT = "<fI"
MHEADER_FMT = "<4sI14I13Q"

VHEADER_FMT = "<4sI10I11Q"
VPROFILE_FMT = "<7I"
VFX_FMT = "<3I"
VEMIT_FMT = "<I4iiI4f3f4f3f3f3f3f2f2f2f2f2f2fIif4Ii"
VMOUNT_FMT = "<2I"
VBIND_FMT = "<I2i2I"
VMESH_FMT = "<4If"
VCURVE_FMT = "<2I"
VKEY_FMT = "<f4f"

MOTION_HEADER_FMT = "<4sI6I4Q"
MOTION_DESC_FMT = "<2I18f17I"
MOTION_CURVE_FMT = "<2I"
MOTION_KEY_FMT = "<f3f"

PROB_HEADER_FMT = "<4sI6I4Q"
PROB_DESC_FMT = "<2I33I"
PROB_FIELDS = [
    ("particleLifetime", 1), ("birthVelocity", 3), ("birthScale0", 3), ("birthColor", 4),
    ("birthRotation0", 3), ("birthRotationalVelocity0", 3), ("birthUvScrollRate", 2),
    ("birthOrbitalVelocity", 3), ("rate", 1), ("birthUVOffset", 2), ("worldAcceleration", 3),
    ("birthDrag", 3), ("uvScale", 2),
]

SHAPE_HEADER_FMT = "<4s9I7Q"
SHAPE_DESC_FMT = "<3I"
SHAPE_SPAWN_FMT = "<3I3f2f3f6I"
SHAPE_ANGLE_FMT = "<3f2I"
SHAPE_ORBITAL_FMT = "<3f4I"
SHAPE_UV_FMT = "<2fI"

TRAILKIND_HEADER_FMT = "<4s5I4Q"
TRAILKIND_REC_FMT = "<27f6I"

PALETTE_HEADER_FMT = "<4s6I2Q"
PALETTE_DESC_FMT = "<f2I"

KIND = {"sprite": 0, "ground": 1, "mesh": 2, "trail": 3, "beam": 4, "skin": 5}
EXTRA_SYSTEMS_PATH = ROOT / "native" / "assets" / "client-extra" / "extra-systems.json"


def load_effect_data():
    """Base 380-system profiles plus the 76 Skin7 systems found in the client and omitted by the old prefix filter."""
    data = json.loads((ROOT / "src" / "effect-data.json").read_text(encoding="utf-8"))
    if EXTRA_SYSTEMS_PATH.exists():
        extra = json.loads(EXTRA_SYSTEMS_PATH.read_text(encoding="utf-8"))
        for form, fx_map in extra.get("extra", {}).items():
            if form not in data["profiles"]:
                raise RuntimeError(f"extra system profile missing from base effect-data: {form}")
            for name, defs in fx_map.items():
                if name in data["profiles"][form]["fx"]:
                    raise RuntimeError(f"extra system collides with existing fx: {form}/{name}")
                data["profiles"][form]["fx"][name] = defs
    positions_path = ROOT / "native" / "assets" / "client-extra" / "emitter-positions-all.json"
    if positions_path.exists():
        positions = json.loads(positions_path.read_text(encoding="utf-8")).get("forms", {})
        for pn, p in data["profiles"].items():
            for fn, arr in p["fx"].items():
                pos_map = positions.get(pn, {}).get(fn, {})
                for idx, e in enumerate(arr):
                    pos = (pos_map.get(str(idx)) or {}).get("emitterPosition")
                    if not isinstance(pos, list):
                        continue
                    loc = e.get("location")
                    base = loc if isinstance(loc, list) and len(loc) >= 3 else [0.0, 0.0, 0.0]
                    e["location"] = [float(base[i]) + float(pos[i]) for i in range(3)]
    trail_kind_path = ROOT / "native" / "assets" / "client-extra" / "trail-kind-all.json"
    if trail_kind_path.exists():
        trail_records = json.loads(trail_kind_path.read_text(encoding="utf-8")).get("records", {})
        for form, systems_map in trail_records.items():
            for sys_name, emitters_map in systems_map.items():
                arr = data["profiles"].get(form, {}).get("fx", {}).get(sys_name)
                if not isinstance(arr, list):
                    continue
                by_name = {e.get("name"): e for e in arr if isinstance(e, dict)}
                for emitter_name in emitters_map:
                    e = by_name.get(emitter_name)
                    if e is not None and e.get("kind") is None:
                        # Client primitive 287851b9 shares the arbitrary-trail mTrail metadata;
                        # normalize it into the native ribbon pipeline (same decision as gl-compile).
                        e["kind"] = "trail"
    return data


def sha256(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


class Strings:
    def __init__(self):
        self.data = bytearray()
        self.map = {}

    def add(self, value: str) -> int:
        value = value or ""
        if value in self.map:
            return self.map[value]
        off = len(self.data)
        self.data.extend(value.encode("utf-8") + b"\0")
        self.map[value] = off
        return off


def gvec(v, n, default):
    if v is None:
        v = default
    return [float(v[i]) if i < len(v) and v[i] is not None else float(default[i]) for i in range(n)]


def curve4(spec, default, is_color=False):
    """Return ([(time, v4), ...]) preserving original key values and piecewise linear semantics."""
    if spec is None:
        v = list(default)
        return [(0.0, v)]
    if not isinstance(spec[0], list):
        v = [float(x) for x in spec]
        v = (v + list(default))[:4]
        return [(0.0, v)]
    times, values = spec[0], spec[1]
    out = []
    for i, t in enumerate(times):
        raw = values[i] if i < len(values) else default
        if is_color:
            v = [float(x) for x in raw]
            v = (v + [1.0, 1.0, 1.0, 1.0])[:4]
        else:
            v = [float(x) for x in raw]
            v = (v + [1.0, 1.0, 1.0, 0.0])[:4]
        out.append((float(t), v))
    if not out:
        out = [(0.0, list(default))]
    return out


def export_atlas():
    src = ROOT / "native" / "assets" / "vfx-atlas"
    manifest = json.loads((src / "manifest.json").read_text(encoding="utf-8"))
    # Sort numerically by t index (manifest already has insertion order, but be stable).
    keys = sorted(manifest.keys(), key=lambda k: int(k[1:]) if k[1:].isdigit() else k)
    strings = Strings()
    descs, pixels = [], bytearray()
    for key in keys:
        ent = manifest[key]
        raw = (src / ent["rgbaFile"]).read_bytes()
        w, h = ent["rect"][2], ent["rect"][3]
        if len(raw) != w * h * 4:
            raise RuntimeError(f"atlas tile {key}: rgba bytes {len(raw)} != {w*h*4}")
        descs.append((strings.add(key), strings.add(ent.get("name", "")), w, h, len(pixels), len(raw)))
        pixels.extend(raw)
    # Header: magic, version, tileCount, stringBytes, reserved, descriptorOffset, pixelOffset
    header_fmt = "<4sI3I2Q"
    header_size = struct.calcsize(header_fmt)
    pixel_offset = header_size + 24 * len(descs) + len(strings.data)
    header = struct.pack(header_fmt, b"LXAT", 1, len(descs), len(strings.data), 0,
                         header_size, pixel_offset)
    # Descriptor: keyOff,labelOff,w,h,pixelOffset,pixelBytes
    desc_bytes = b"".join(struct.pack("<6I", *d) for d in descs)
    # Convert string-relative pixel offsets to absolute file offsets.
    desc_bytes = b"".join(struct.pack("<6I", d[0], d[1], d[2], d[3], pixel_offset + d[4], d[5]) for d in descs)
    blob = header + desc_bytes + bytes(strings.data) + bytes(pixels)
    (OUT / "lux-atlas.bin").write_bytes(blob)
    return {"file": "lux-atlas.bin", "tiles": len(descs), "tileOrder": keys, "bytes": len(blob),
            "sha256": sha256(blob), "pixelBytes": len(pixels)}


def export_vfx():
    data = load_effect_data()
    atlas_manifest = json.loads((ROOT / "native" / "assets" / "vfx-atlas" / "manifest.json").read_text(encoding="utf-8"))
    atlas_keys = sorted(atlas_manifest.keys(), key=lambda k: int(k[1:]) if k[1:].isdigit() else k)
    atlas_index = {k: i for i, k in enumerate(atlas_keys)}
    mesh_manifest = json.loads((ROOT / "native" / "assets" / "vfx-meshes" / "manifest.json").read_text(encoding="utf-8"))["meshes"]
    geometry = json.loads((EXTRA_SYSTEMS_PATH.parent / "particle-geometry.json").read_text(encoding="utf-8"))
    material_overrides = json.loads((EXTRA_SYSTEMS_PATH.parent / "material-overrides.json").read_text(encoding="utf-8"))
    material_emitters = {int(rec["emitterIndex"]) for rec in material_overrides["records"]}
    extra_meshes = geometry["meshes"]
    for rec in geometry["overrides"]:
        emitter = data["profiles"][rec["form"]]["fx"][rec["system"]][rec["local"]]
        if emitter.get("name") != rec["name"]:
            raise ValueError(f"Emitter slot mismatch {rec}")
        if "model" in rec:
            emitter.update(kind="mesh", model=rec["model"])
        else:
            # Keep unknown hashes. Dropping them would widen the draw mask to the entire skin.
            emitter["targets"] = rec["draw"]
    mesh_names = sorted(mesh_manifest.keys()) + sorted(extra_meshes)
    mesh_index = {k: i for i, k in enumerate(mesh_names)}

    strings = Strings()
    profile_names = list(data["profiles"].keys())
    profile_index = {n: i for i, n in enumerate(profile_names)}
    profile_descs, fx_descs, emitters, mounts, bindings = [], [], [], [], []
    target_offsets, meshes, mesh_vertices = [], [], []
    curve_defs, curve_keys = [], []
    fx_lookup = {}  # (profile name, fx name) -> global fx index

    def add_curve(keys):
        start = len(curve_keys)
        for t, v in keys:
            curve_keys.append((t, v))
        curve_defs.append((len(keys), start))
        return len(curve_defs) - 1

    # Pre-register all fx names so bindings can point to existing targets.
    for pn in profile_names:
        for fn in data["profiles"][pn]["fx"].keys():
            fx_lookup[(pn, fn)] = -1

    for pn in profile_names:
        p = data["profiles"][pn]
        fx_start = len(fx_descs)
        # Mounts
        mount_start = len(mounts)
        for m in p.get("mounts", []):
            if isinstance(m, list) and len(m) >= 2:
                mounts.append((strings.add(m[0]), strings.add(m[1])))
        mount_count = len(mounts) - mount_start
        # Bindings
        binding_start = len(bindings)
        for key, target in p.get("bindings", {}).items():
            tf, fn = target[0], target[1]
            tidx = profile_index.get(tf, -1)
            fidx = fx_lookup.get((tf, fn), -1)
            bindings.append((strings.add(key), tidx, fidx, strings.add(tf), strings.add(fn)))
        binding_count = len(bindings) - binding_start
        # FX systems
        for fn, arr in p["fx"].items():
            emitter_start = len(emitters)
            for local_idx, e in enumerate(arr):
                name = e.get("name", "")
                tex = atlas_index.get(e.get("texture"), -1) if e.get("texture") else -1
                mask = atlas_index.get(e.get("mask"), -1) if e.get("mask") else -1
                kind = KIND.get(e.get("kind"), 2 if e.get("model") else 0)
                if len(emitters) in material_emitters:
                    kind = 6  # native character material animation (LXMA); no procedural particle quad
                model = mesh_index.get(e.get("model"), -1) if e.get("model") else -1
                if kind == 2 and model < 0:
                    raise ValueError(f"Missing particle mesh {pn}/{fn}/{local_idx}")
                blend = int(e.get("blend", 3))
                flags = 1 if e.get("once") else 0
                if e.get("wings") is True:
                    flags |= 2
                life = float(e.get("life", 3.0))
                rate = float(e.get("rate", 1.0))
                delay = float(e.get("delay", 0.0))
                until = float(e.get("until", 0.0))
                size = gvec(e.get("size"), 3, (1.0, 1.0, 1.0))
                birth = gvec(e.get("birth"), 4, (1.0, 1.0, 1.0, 1.0))
                vel = gvec(e.get("velocity"), 3, (0.0, 0.0, 0.0))
                loc = gvec(e.get("location"), 3, (0.0, 0.0, 0.0))
                ang = gvec(e.get("angle"), 3, (0.0, 0.0, 0.0))
                spin = gvec(e.get("spin"), 3, (0.0, 0.0, 0.0))
                scroll = gvec(e.get("scroll"), 2, (0.0, 0.0))
                offset = gvec(e.get("offset"), 2, (0.0, 0.0))
                scroll2 = gvec(e.get("scroll2"), 2, (0.0, 0.0))
                offset2 = gvec(e.get("offset2"), 2, (0.0, 0.0))
                scale = gvec(e.get("scale"), 2, (1.0, 1.0))
                scale2 = gvec(e.get("scale2"), 2, (1.0, 1.0))
                frames = int(e.get("frames", 1))
                first = int(e.get("first", 0))
                fps = float(e.get("fps", 0.0))
                sidx = add_curve(curve4(e.get("sizes"), (1.0, 1.0, 1.0, 0.0)))
                cidx = add_curve(curve4(e.get("colors"), (1.0, 1.0, 1.0, 1.0), True))
                tstart = len(target_offsets)
                for tgt in e.get("targets", []) or []:
                    target_offsets.append(int(tgt, 16))
                tcount = len(target_offsets) - tstart
                wings = -1 if "wings" not in e else (1 if e.get("wings") else 0)
                emitters.append(dict(name=name, texture=tex, mask=mask, kind=kind, model=model,
                    blend=blend, flags=flags, life=life, rate=rate, delay=delay, until=until,
                    size=size, birth=birth, vel=vel, loc=loc, ang=ang, spin=spin, scroll=scroll,
                    offset=offset, scroll2=scroll2, offset2=offset2, scale=scale, scale2=scale2,
                    frames=frames, first=first, fps=fps, sizes=sidx, colors=cidx,
                    targetStart=tstart, targetCount=tcount, wings=wings, nameOff=strings.add(name)))
            fx_idx = len(fx_descs)
            fx_lookup[(pn, fn)] = fx_idx
            fx_descs.append((strings.add(fn), emitter_start, len(emitters) - emitter_start))
        profile_descs.append((strings.add(pn), fx_start, len(fx_descs) - fx_start,
                              mount_start, mount_count, binding_start, binding_count))

    # Fix bindings whose target fx appeared later in export order.
    fixed_bindings = []
    resolved = 0
    for (ko, tidx, fidx, tpo, fno) in bindings:
        if fidx < 0 and tidx >= 0:
            tname = data["profiles"][profile_names[tidx]]
            # fn string not easily retrieved; decode from strings table.
            end = strings.data.index(0, fno)
            fn = strings.data[fno:end].decode("utf-8")
            fidx = fx_lookup.get((profile_names[tidx], fn), -1)
        if fidx >= 0:
            resolved += 1
        fixed_bindings.append((ko, tidx, fidx, tpo, fno))

    for mname in mesh_names:
        if mname in extra_meshes:
            src = extra_meshes[mname]
            assert len(src["expanded"]) == src["ni"] * src["frames"]
            meshes.append((strings.add(mname), len(mesh_vertices), src["ni"], src["frames"], src["dt"]))
            mesh_vertices.extend(src["expanded"])
            continue
        raw = (ROOT / "native" / "assets" / "vfx-meshes" / mesh_manifest[mname]["file"]).read_bytes()
        vals = np.frombuffer(raw, dtype="<f4").reshape(-1, 6)
        meshes.append((strings.add(mname), len(mesh_vertices), len(vals), 1, 0.0))
        mesh_vertices.extend(vals.tolist())

    str_bytes = bytes(strings.data)
    header_size = struct.calcsize(VHEADER_FMT)
    profile_blob = b"".join(struct.pack(VPROFILE_FMT, *d) for d in profile_descs)
    fx_blob = b"".join(struct.pack(VFX_FMT, *d) for d in fx_descs)
    emit_rows = []
    for e in emitters:
        emit_rows.append(struct.pack(VEMIT_FMT,
            e["nameOff"], e["texture"], e["mask"], e["kind"], e["model"], e["blend"], e["flags"],
            e["life"], e["rate"], e["delay"], e["until"],
            *e["size"], *e["birth"], *e["vel"], *e["loc"], *e["ang"], *e["spin"],
            *e["scroll"], *e["offset"], *e["scroll2"], *e["offset2"], *e["scale"], *e["scale2"],
            e["frames"], e["first"], e["fps"], e["sizes"], e["colors"],
            e["targetStart"], e["targetCount"], e["wings"]))
    emit_blob = b"".join(emit_rows)
    mount_blob = b"".join(struct.pack(VMOUNT_FMT, *d) for d in mounts)
    bind_blob = b"".join(struct.pack(VBIND_FMT, *d) for d in fixed_bindings)
    mesh_blob = b"".join(struct.pack(VMESH_FMT, *d) for d in meshes)
    meshvert_blob = np.asarray(mesh_vertices, dtype="<f4").tobytes()
    curve_blob = b"".join(struct.pack(VCURVE_FMT, *d) for d in curve_defs)
    curvekey_blob = b"".join(struct.pack(VKEY_FMT, t, *v) for t, v in curve_keys)
    target_blob = b"".join(struct.pack("<I", x) for x in target_offsets)

    sections = [profile_blob, fx_blob, emit_blob, mount_blob, bind_blob, mesh_blob,
                curve_blob, curvekey_blob, meshvert_blob, str_bytes, target_blob]
    offsets = []
    cur = header_size
    for s in sections:
        offsets.append(cur)
        cur += len(s)
    header = struct.pack(VHEADER_FMT, b"LXVF", 2, len(profile_descs), len(fx_descs), len(emitters),
                         len(mounts), len(fixed_bindings), len(meshes), len(curve_defs),
                         len(curve_keys), len(mesh_vertices), len(str_bytes),
                         offsets[0], offsets[1], offsets[2], offsets[3], offsets[4], offsets[5],
                         offsets[6], offsets[7], offsets[8], offsets[9], offsets[10])
    blob = header + b"".join(sections)
    (OUT / "lux-vfx.bin").write_bytes(blob)
    return {"file": "lux-vfx.bin", "bytes": len(blob), "sha256": sha256(blob),
            "profiles": len(profile_descs), "fxSystems": len(fx_descs), "emitters": len(emitters),
            "mounts": len(mounts), "bindings": len(fixed_bindings), "bindingsResolved": resolved,
            "meshes": len(meshes), "meshVertices": len(mesh_vertices), "curves": len(curve_defs),
            "curveKeys": len(curve_keys), "atlasTiles": len(atlas_keys)}


def accessor_array(j, blob, idx):
    a = j["accessors"][idx]
    bv = j["bufferViews"][a["bufferView"]]
    comps = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4, "MAT4": 16}[a["type"]]
    dtype = {5120: np.int8, 5121: np.uint8, 5122: "<i2", 5123: "<u2", 5125: "<u4", 5126: "<f4"}[a["componentType"]]
    off = (bv.get("byteOffset", 0) + a.get("byteOffset", 0))
    stride = bv.get("byteStride")
    count = a["count"]
    if stride and stride != np.dtype(dtype).itemsize * comps:
        arr = np.zeros((count, comps), dtype=dtype)
        for i in range(count):
            arr[i] = np.frombuffer(blob, dtype=dtype, count=comps, offset=off + i * stride)
        return arr.reshape(-1)
    return np.frombuffer(blob, dtype=dtype, count=count * comps, offset=off)


def quat_normalize(q):
    n = math.sqrt(sum(x * x for x in q))
    return [x / n for x in q] if n > 1e-12 else [0.0, 0.0, 0.0, 1.0]


def node_base_transform(n):
    if "matrix" in n and len(n["matrix"]) == 16:
        m = np.array(n["matrix"], dtype=float).reshape((4, 4), order="F")
        t = m[:3, 3].tolist()
        sx = np.linalg.norm(m[:3, 0]); sy = np.linalg.norm(m[:3, 1]); sz = np.linalg.norm(m[:3, 2])
        R = np.eye(3)
        if sx > 0: R[:, 0] = m[:3, 0] / sx
        if sy > 0: R[:, 1] = m[:3, 1] / sy
        if sz > 0: R[:, 2] = m[:3, 2] / sz
        if np.linalg.det(R) < 0:
            sx = -sx
            R[:, 0] *= -1
        # Matrix -> quaternion (x,y,z,w)
        tr = R[0, 0] + R[1, 1] + R[2, 2]
        if tr > 0:
            s = math.sqrt(tr + 1.0) * 2
            q = [(R[2, 1] - R[1, 2]) / s, (R[0, 2] - R[2, 0]) / s, (R[1, 0] - R[0, 1]) / s, 0.25 * s]
        elif R[0, 0] > R[1, 1] and R[0, 0] > R[2, 2]:
            s = math.sqrt(1.0 + R[0, 0] - R[1, 1] - R[2, 2]) * 2
            q = [0.25 * s, (R[0, 1] + R[1, 0]) / s, (R[0, 2] + R[2, 0]) / s, (R[2, 1] - R[1, 2]) / s]
        elif R[1, 1] > R[2, 2]:
            s = math.sqrt(1.0 + R[1, 1] - R[0, 0] - R[2, 2]) * 2
            q = [(R[0, 1] + R[1, 0]) / s, 0.25 * s, (R[1, 2] + R[2, 1]) / s, (R[0, 2] - R[2, 0]) / s]
        else:
            s = math.sqrt(1.0 + R[2, 2] - R[0, 0] - R[1, 1]) * 2
            q = [(R[0, 2] + R[2, 0]) / s, (R[1, 2] + R[2, 1]) / s, 0.25 * s, (R[1, 0] - R[0, 1]) / s]
        return t, quat_normalize(q), [float(sx), float(sy), float(sz)]
    return (list(map(float, n.get("translation", [0, 0, 0]))),
            quat_normalize(list(map(float, n.get("rotation", [0, 0, 0, 1])))),
            list(map(float, n.get("scale", [1, 1, 1]))))


def load_motion_data():
    """Base 380-system motion data plus raw-client motion extracted for the 76 recovered systems."""
    motion = json.loads((ROOT / "src" / "motion-data.json").read_text(encoding="utf-8"))
    extra_path = ROOT / "native" / "assets" / "client-extra" / "motion-extra.json"
    if extra_path.exists():
        extra = json.loads(extra_path.read_text(encoding="utf-8"))
        for form, fx_map in extra.get("forms", {}).items():
            motion.setdefault("forms", {}).setdefault(form, {}).update(fx_map)
    supplement_path = ROOT / "native" / "assets" / "client-extra" / "motion-supplement.json"
    if supplement_path.exists():
        supplement = json.loads(supplement_path.read_text(encoding="utf-8"))
        for form, fx_map in supplement.get("forms", {}).items():
            motion.setdefault("forms", {}).setdefault(form, {}).update(fx_map)
    return motion


def export_motion():
    """Export raw-audited motion data (motion-data.json) keyed by global emitter index."""
    data = load_effect_data()
    motion = load_motion_data()
    strings = Strings()
    descs, curves, keys = [], [], []
    motion_count = 0
    mapped_keys = set()
    U32MAX = 0xFFFFFFFF
    prob_fields = ["birthVelocity", "birthDrag", "birthAcceleration", "worldAcceleration"]
    vec_fields = ["birthVelocity", "birthDrag", "worldAcceleration", "birthAcceleration", "velocity", "constantVelocity"]
    dyn_fields = ["birthVelocityDynamics", "velocityDynamics", "birthDragDynamics", "worldAccelerationDynamics", "birthAccelerationDynamics"]

    def vec3(v):
        v = list(v or [])
        return [float(v[i]) if i < len(v) else 0.0 for i in range(3)]

    def add_curve(curve, scalar=False):
        if not isinstance(curve, dict):
            return U32MAX
        times = curve.get("times") or []
        values = curve.get("values") or []
        if not times or not values:
            return U32MAX
        if len(times) != len(values):
            raise RuntimeError("motion curve times/values length mismatch")
        start = len(keys)
        for t, v in zip(times, values):
            keys.append((float(t), [float(v), 0.0, 0.0] if scalar else vec3(v)))
        curves.append((len(times), start))
        return len(curves) - 1

    for pn, p in data["profiles"].items():
        pm = motion.get("forms", {}).get(pn, {})
        for fn, arr in p["fx"].items():
            ml = pm.get(fn, [])
            for idx, _e in enumerate(arr):
                m = ml[idx] if idx < len(ml) else None
                desc = [0, 0] + [0.0] * 18 + [U32MAX] * 17
                if isinstance(m, dict) and m:
                    motion_count += 1
                    mapped_keys.add((pn, fn, idx))
                    flags = 0
                    ref = strings.add(str(m.get("ref", f"{pn}/{fn}/{idx}")))
                    vecs = []
                    for fi, name in enumerate(vec_fields):
                        if name in m and m[name] is not None:
                            flags |= 1 << fi
                            vecs.extend(vec3(m[name]))
                        else:
                            vecs.extend([0.0, 0.0, 0.0])
                    if m.get("addVelocity"):
                        flags |= 1 << 6
                    dyn = [U32MAX] * 5
                    for j, name in enumerate(dyn_fields):
                        if name in m and m[name]:
                            cidx = add_curve(m[name])
                            dyn[j] = cidx
                            if cidx != U32MAX:
                                flags |= 1 << (7 + j)
                    probs = [U32MAX] * 12
                    pt = m.get("probabilityTables")
                    if isinstance(pt, dict):
                        flags |= 1 << 12
                        for fdi, fname in enumerate(prob_fields):
                            chs = pt.get(fname) or []
                            for ch in range(min(3, len(chs))):
                                probs[fdi * 3 + ch] = add_curve(chs[ch], scalar=True)
                    desc = [ref, flags] + vecs + dyn + probs
                descs.append(desc)

    total_source = 0
    unmapped = []
    for pn, systems in motion.get("forms", {}).items():
        for fn, arr in systems.items():
            for idx, m in enumerate(arr):
                if isinstance(m, dict) and m:
                    total_source += 1
                    if (pn, fn, idx) not in mapped_keys:
                        unmapped.append(f"{pn}/{fn}/{idx}")
    str_bytes = bytes(strings.data)
    motion_blob = b"".join(struct.pack(MOTION_DESC_FMT, *d) for d in descs)
    curve_blob = b"".join(struct.pack(MOTION_CURVE_FMT, *c) for c in curves)
    key_blob = b"".join(struct.pack(MOTION_KEY_FMT, t, *v) for t, v in keys)
    hsize = struct.calcsize(MOTION_HEADER_FMT)
    sections = [motion_blob, curve_blob, key_blob, str_bytes]
    offsets, cur = [], hsize
    for s in sections:
        offsets.append(cur)
        cur += len(s)
    header = struct.pack(MOTION_HEADER_FMT, b"LXMO", 1, len(descs), motion_count, len(curves),
                         len(keys), len(str_bytes), 0, *offsets)
    blob = header + b"".join(sections)
    (OUT / "lux-motion.bin").write_bytes(blob)
    return {"file": "lux-motion.bin", "bytes": len(blob), "sha256": sha256(blob),
            "emitterSlots": len(descs), "motions": motion_count, "sourceMotions": total_source,
            "mappedMotions": len(mapped_keys), "unmappedSourceMotions": unmapped,
            "curves": len(curves), "curveKeys": len(keys)}


def export_probability():
    """Export raw persistent-emitter probability tables keyed by global emitter index."""
    data = load_effect_data()
    prob = json.loads((ROOT / "src" / "persistent-probability-data.json").read_text(encoding="utf-8"))
    raw_prob_path = ROOT / "native" / "assets" / "client-extra" / "probabilities-all.json"
    raw_probs = json.loads(raw_prob_path.read_text(encoding="utf-8")).get("forms", {}) if raw_prob_path.exists() else {}
    strings, descs, curves, keys = Strings(), [], [], []
    U32MAX = 0xFFFFFFFF
    field_offsets, cur = {}, 0
    for name, n in PROB_FIELDS:
        field_offsets[name] = cur
        cur += n
    if cur != 33:
        raise RuntimeError("probability channel table must total 33")
    mapped = set()
    source_entries = 0
    source_with_fields = 0
    source_spawn_shapes = 0
    source_orbitals = 0
    source_uvscaleinfo = 0

    def add_scalar_curve(c):
        if not isinstance(c, dict):
            return U32MAX
        times = c.get("times") or []
        values = c.get("values") or []
        if not times or not values:
            return U32MAX
        if len(times) != len(values):
            raise RuntimeError("probability curve times/values length mismatch")
        start = len(keys)
        for t, v in zip(times, values):
            if isinstance(v, (list, tuple)):
                v = v[0] if v else 0.0
            keys.append((float(t), [float(v), 0.0, 0.0]))
        curves.append((len(times), start))
        return len(curves) - 1

    for pn, p in data["profiles"].items():
        for fn, arr in p["fx"].items():
            pm = prob.get("forms", {}).get(pn, {}).get(fn, {})
            if not isinstance(pm, dict):
                pm = {}
            for idx, _e in enumerate(arr):
                info = pm.get(str(idx)) if isinstance(pm, dict) else None
                raw_info = raw_probs.get(pn, {}).get(fn, {}).get(str(idx))
                if not isinstance(info, dict) or not info:
                    if isinstance(raw_info, dict):
                        info = raw_info
                elif isinstance(raw_info, dict) and raw_info.get("fields"):
                    # Legacy persistent extraction missed some raw channels (mostly birthUVScrollRate);
                    # fill only absent/null channels from the first-hand raw client tables.
                    merged_fields = {k: list(v) if isinstance(v, list) else v for k, v in (info.get("fields") or {}).items()}
                    for fname, raw_tables in raw_info["fields"].items():
                        if fname not in merged_fields:
                            merged_fields[fname] = raw_tables
                            continue
                        existing = list(merged_fields[fname])
                        for ch, raw_t in enumerate(raw_tables):
                            if raw_t is None:
                                continue
                            if ch >= len(existing):
                                existing.extend([None] * (ch + 1 - len(existing)))
                            if existing[ch] is None:
                                existing[ch] = raw_t
                        merged_fields[fname] = existing
                    info = dict(info)
                    info["fields"] = merged_fields
                desc = [strings.add(f"{pn}/{fn}/{idx}"), 0] + [U32MAX] * 33
                if isinstance(info, dict) and info:
                    mapped.add((pn, fn, idx))
                    ref = strings.add(str(info.get("ref", f"{pn}/{fn}/{idx}")))
                    flags = 0
                    fields = info.get("fields") or {}
                    for fi, (name, n) in enumerate(PROB_FIELDS):
                        chs = fields.get(name) or []
                        off = field_offsets[name]
                        for ch in range(min(n, len(chs))):
                            ci = add_scalar_curve(chs[ch])
                            if ci != U32MAX:
                                desc[2 + off + ch] = ci
                                flags |= 1 << fi
                    if info.get("spawnShape"):
                        source_spawn_shapes += 1
                    if info.get("orbital"):
                        source_orbitals += 1
                    if info.get("uvScaleInfo"):
                        source_uvscaleinfo += 1
                    desc = [ref, flags] + desc[2:]
                descs.append(desc)

    unmapped = []
    for pn, systems in prob.get("forms", {}).items():
        for fn, entries in systems.items():
            if not isinstance(entries, dict):
                continue
            for idx, info in entries.items():
                if isinstance(info, dict) and info:
                    source_entries += 1
                    if info.get("fields"):
                        source_with_fields += 1
                    if (pn, fn, int(idx)) not in mapped:
                        unmapped.append(f"{pn}/{fn}/{idx}")
    str_bytes = bytes(strings.data)
    header_size = struct.calcsize(PROB_HEADER_FMT)
    desc_blob = b"".join(struct.pack(PROB_DESC_FMT, *d) for d in descs)
    curve_blob = b"".join(struct.pack(MOTION_CURVE_FMT, *c) for c in curves)
    key_blob = b"".join(struct.pack(MOTION_KEY_FMT, t, *v) for t, v in keys)
    sections = [desc_blob, curve_blob, key_blob, str_bytes]
    offsets, off = [], header_size
    for s in sections:
        offsets.append(off)
        off += len(s)
    header = struct.pack(PROB_HEADER_FMT, b"LXPR", 1, len(descs), len(mapped), len(curves),
                         len(keys), len(str_bytes), 0, *offsets)
    blob = header + b"".join(sections)
    (OUT / "lux-probability.bin").write_bytes(blob)
    return {"file": "lux-probability.bin", "bytes": len(blob), "sha256": sha256(blob),
            "emitterSlots": len(descs), "entries": len(mapped), "sourceEntries": source_entries,
            "unmappedSourceEntries": unmapped, "curves": len(curves), "curveKeys": len(keys),
            "sourceWithFields": source_with_fields, "sourceSpawnShapes": source_spawn_shapes,
            "sourceOrbitals": source_orbitals, "sourceUvScaleInfo": source_uvscaleinfo}


def export_probability_shapes():
    """Export raw persistent spawnShape / orbital / uvScaleInfo records to a companion pack."""
    data = load_effect_data()
    prob = json.loads((ROOT / "src" / "persistent-probability-data.json").read_text(encoding="utf-8"))
    raw_shape_path = ROOT / "native" / "assets" / "client-extra" / "spawn-shapes-all.json"
    raw_shapes = json.loads(raw_shape_path.read_text(encoding="utf-8")).get("forms", {}) if raw_shape_path.exists() else {}
    raw_orbital_path = ROOT / "native" / "assets" / "client-extra" / "orbitals-all.json"
    raw_orbitals = json.loads(raw_orbital_path.read_text(encoding="utf-8")).get("forms", {}) if raw_orbital_path.exists() else {}
    raw_position_path = ROOT / "native" / "assets" / "client-extra" / "emitter-positions-all.json"
    raw_positions = json.loads(raw_position_path.read_text(encoding="utf-8")).get("forms", {}) if raw_position_path.exists() else {}
    U32MAX = 0xFFFFFFFF
    vec3 = lambda v: [float((v or [0, 0, 0])[i]) if i < len(v or []) else 0.0 for i in range(3)]
    curves, keys = [], []

    def add_vec_curve(times, values):
        times = times or []
        values = values or []
        n = min(len(times), len(values))
        if n == 0:
            return U32MAX
        start = len(keys)
        for i in range(n):
            keys.append((float(times[i]), vec3(values[i])))
        curves.append((n, start))
        return len(curves) - 1

    def add_scalar_curve(times, values):
        times = times or []
        values = values or []
        n = min(len(times), len(values))
        if n == 0:
            return U32MAX
        start = len(keys)
        for i in range(n):
            v = values[i]
            if isinstance(v, (list, tuple)):
                v = v[0] if v else 0.0
            keys.append((float(times[i]), [float(v), 0.0, 0.0]))
        curves.append((n, start))
        return len(curves) - 1

    def scalar_table_curve(c):
        if not isinstance(c, dict):
            return U32MAX
        return add_scalar_curve(c.get("times"), c.get("values"))

    descs, spawns, orbitals, uvs, angles = [], [], [], [], []
    spawn_types = {1: 0, 2: 0, 3: 0, 4: 0, 5: 0}
    entries = 0
    for pn, p in data["profiles"].items():
        for fn, arr in p["fx"].items():
            pm = prob.get("forms", {}).get(pn, {}).get(fn, {})
            if not isinstance(pm, dict):
                pm = {}
            for idx, _e in enumerate(arr):
                desc = [U32MAX, U32MAX, U32MAX]
                info = pm.get(str(idx))
                raw_info = raw_shapes.get(pn, {}).get(fn, {}).get(str(idx))
                if isinstance(raw_info, dict) and raw_info.get("spawnShape"):
                    info = dict(info) if isinstance(info, dict) else {}
                    sh = dict(raw_info["spawnShape"])
                    pos = (raw_positions.get(pn, {}).get(fn, {}).get(str(idx)) or {}).get("emitterPosition")
                    if isinstance(pos, list):
                        base = list(sh.get("base") or [0.0, 0.0, 0.0])
                        base += [0.0] * (3 - len(base))
                        sh["base"] = [float(base[i]) + float(pos[i]) for i in range(3)]
                    info["spawnShape"] = sh
                raw_orbital = raw_orbitals.get(pn, {}).get(fn, {}).get(str(idx))
                if isinstance(raw_orbital, dict) and raw_orbital.get("orbital"):
                    info = dict(info) if isinstance(info, dict) else {}
                    info["orbital"] = raw_orbital["orbital"]
                if isinstance(info, dict) and info:
                    s = info.get("spawnShape")
                    if isinstance(s, dict):
                        typ = {"point": 1, "sphere": 2, "cylinder": 3, "box": 4, "legacy": 5}.get(s.get("type"))
                        if typ:
                            base = [0.0, 0.0, 0.0]
                            has_base = 0
                            radius = float(s.get("radius") or 0.0)
                            height = float(s.get("height") or 0.0)
                            size = vec3(s.get("size"))
                            value_curve = U32MAX
                            table_curves = [U32MAX, U32MAX, U32MAX]
                            angle_start, angle_count = len(angles), 0
                            if s.get("base") is not None:
                                base = vec3(s.get("base")); has_base = 1
                            if typ == 1:
                                pass
                            elif typ == 5:
                                has_base = 1
                                base = vec3(s.get("base")) if s.get("base") is not None else [0.0, 0.0, 0.0]
                                values = s.get("values") or []
                                times = s.get("times") or []
                                if len(values) > 1 and len(times) > 1:
                                    value_curve = add_vec_curve(times, values)
                                elif values:
                                    base = vec3(values[0])
                                tables = s.get("tables") or []
                                for ch in range(min(3, len(tables))):
                                    table_curves[ch] = scalar_table_curve(tables[ch])
                                alist = s.get("angles") or []
                                axes = s.get("axes") or []
                                angle_count = len(alist)
                                for k, a in enumerate(alist):
                                    if not isinstance(a, dict):
                                        a = {}
                                    av = a.get("values") or []
                                    at = a.get("times") or []
                                    ci = U32MAX
                                    if av:
                                        if len(av) == 1:
                                            ci = add_scalar_curve([0.0], [av[0]])
                                        elif at:
                                            ci = add_scalar_curve(at, av)
                                        else:
                                            ci = add_scalar_curve([0.0], [av[0]])
                                    tables_a = a.get("tables") or []
                                    ti = scalar_table_curve(tables_a[0]) if tables_a else U32MAX
                                    axis = axes[k] if k < len(axes) and axes[k] is not None else [0.0, 1.0, 0.0]
                                    angles.append((float(axis[0]), float(axis[1]), float(axis[2]), ci, ti))
                            spawn_types[typ] += 1
                            desc[0] = len(spawns)
                            spawns.append((typ, int(s.get("flags") or 0), has_base, *base, radius, height, *size,
                                           value_curve, *table_curves, angle_start, angle_count))
                    o = info.get("orbital")
                    if isinstance(o, dict):
                        values = o.get("values") or []
                        times = o.get("times") or []
                        base = vec3(o.get("base")) if o.get("base") is not None else (vec3(values[0]) if values else [0.0, 0.0, 0.0])
                        vc = add_vec_curve(times, values) if len(values) > 1 and times else U32MAX
                        if len(values) == 1 and o.get("base") is None:
                            base = vec3(values[0])
                        orbital_tables = [U32MAX, U32MAX, U32MAX]
                        for ch in range(min(3, len(o.get("tables") or []))):
                            tc = o["tables"][ch]
                            if isinstance(tc, dict) and tc.get("times") and tc.get("values"):
                                orbital_tables[ch] = add_scalar_curve(tc.get("times"), tc.get("values"))
                        desc[1] = len(orbitals)
                        orbitals.append((*base, vc, *orbital_tables))
                    u = info.get("uvScaleInfo")
                    if isinstance(u, dict):
                        values = u.get("values") or []
                        times = u.get("times") or []
                        base = u.get("base") or (values[0] if values else [1.0, 1.0])
                        vc = add_vec_curve(times, values) if len(values) > 1 and times else U32MAX
                        desc[2] = len(uvs)
                        uvs.append((float(base[0]), float(base[1]) if len(base) > 1 else float(base[0]), vc))
                    if any(d != U32MAX for d in desc):
                        entries += 1
                descs.append(desc)

    desc_blob = b"".join(struct.pack(SHAPE_DESC_FMT, *d) for d in descs)
    spawn_blob = b"".join(struct.pack(SHAPE_SPAWN_FMT, *s) for s in spawns)
    angle_blob = b"".join(struct.pack(SHAPE_ANGLE_FMT, *a) for a in angles)
    orbital_blob = b"".join(struct.pack(SHAPE_ORBITAL_FMT, *o) for o in orbitals)
    uv_blob = b"".join(struct.pack(SHAPE_UV_FMT, *u) for u in uvs)
    curve_blob = b"".join(struct.pack(MOTION_CURVE_FMT, *c) for c in curves)
    key_blob = b"".join(struct.pack(MOTION_KEY_FMT, t, *v) for t, v in keys)
    header_size = struct.calcsize(SHAPE_HEADER_FMT)
    sections = [desc_blob, spawn_blob, orbital_blob, uv_blob, angle_blob, curve_blob, key_blob]
    offsets, off = [], header_size
    for s in sections:
        offsets.append(off)
        off += len(s)
    header = struct.pack(SHAPE_HEADER_FMT, b"LXPS", 1, len(descs), len(spawns), len(orbitals), len(uvs),
                         len(angles), len(curves), len(keys), entries, *offsets)
    blob = header + b"".join(sections)
    (OUT / "lux-probability-shapes.bin").write_bytes(blob)
    return {"file": "lux-probability-shapes.bin", "bytes": len(blob), "sha256": sha256(blob),
            "emitterSlots": len(descs), "entries": entries, "spawnShapes": len(spawns), "spawnTypes": spawn_types,
            "orbitals": len(orbitals), "uvScaleInfos": len(uvs), "angles": len(angles),
            "curves": len(curves), "curveKeys": len(keys)}


def export_trail_kind():
    """Export audited persistent VfxPrimitiveArbitraryTrail metadata keyed by global emitter index."""
    data = load_effect_data()
    td = json.loads((ROOT / "src" / "trail-kind-data.json").read_text(encoding="utf-8"))
    extra_tk_path = ROOT / "native" / "assets" / "client-extra" / "trail-kind-extra.json"
    if extra_tk_path.exists():
        extra_tk = json.loads(extra_tk_path.read_text(encoding="utf-8"))
        for form, systems_map in extra_tk.get("records", {}).items():
            for sys_name, emitters_map in systems_map.items():
                td.setdefault("records", {}).setdefault(form, {}).setdefault(sys_name, {}).update(emitters_map)
    all_tk_path = ROOT / "native" / "assets" / "client-extra" / "trail-kind-all.json"
    if all_tk_path.exists():
        all_tk = json.loads(all_tk_path.read_text(encoding="utf-8"))
        for form, systems_map in all_tk.get("records", {}).items():
            for sys_name, emitters_map in systems_map.items():
                td.setdefault("records", {}).setdefault(form, {}).setdefault(sys_name, {}).update(emitters_map)
    tk_position_path = ROOT / "native" / "assets" / "client-extra" / "emitter-positions-all.json"
    tk_positions = json.loads(tk_position_path.read_text(encoding="utf-8")).get("forms", {}) if tk_position_path.exists() else {}
    U32MAX = 0xFFFFFFFF
    curves, keys = [], []

    def v3(v, default=0.0):
        v = list(v or [])
        return [float(v[i]) if i < len(v) else float(default) for i in range(3)]

    def v4(v):
        v = list(v or [1.0, 1.0, 1.0, 1.0])
        return [float(v[i]) if i < len(v) else 1.0 for i in range(4)]

    def v2(v):
        v = list(v or [0.0, 0.0])
        return [float(v[i]) if i < len(v) else 0.0 for i in range(2)]

    def add_vec(times, values):
        times, values = times or [], values or []
        n = min(len(times), len(values))
        if n == 0:
            return U32MAX
        start = len(keys)
        for i in range(n):
            keys.append((float(times[i]), v3(values[i])))
        curves.append((n, start))
        return len(curves) - 1

    def add_scalar(times, values):
        times, values = times or [], values or []
        n = min(len(times), len(values))
        if n == 0:
            return U32MAX
        start = len(keys)
        for i in range(n):
            value = values[i]
            if isinstance(value, (list, tuple)):
                value = value[0] if value else 0.0
            keys.append((float(times[i]), [float(value), 0.0, 0.0]))
        curves.append((n, start))
        return len(curves) - 1

    total_slots = sum(len(arr) for p in data["profiles"].values() for arr in p["fx"].values())
    emap = [U32MAX] * total_slots
    recs, mapped_names = [], []
    src_records = td.get("records", {})
    idx = 0
    for pn, p in data["profiles"].items():
        for fn, arr in p["fx"].items():
            trees = src_records.get(pn, {}).get(fn, {})
            for local_idx, e in enumerate(arr):
                rec = trees.get(e.get("name"))
                if rec:
                    trail = rec.get("trail") or {}
                    tiling = trail.get("birthTilingSize") or [0, 0, 0]
                    valid = (((rec.get("primitiveHash") == "5705625a" and rec.get("primitive") == "VfxPrimitiveArbitraryTrail")
                              or (rec.get("primitiveHash") == "287851b9" and rec.get("primitive") == "ClientTrailPrimitive287851b9"))
                             and trail.get("hash") == "00c2a390" and trail.get("mode") == 1 and tiling[0] <= 0)
                    if valid:
                        vel = rec.get("velocity") or [[], []]
                        vc = add_vec(vel[0], vel[1]) if len(vel) >= 2 else U32MAX
                        sc = rec.get("scale0") or [[], []]
                        scc = add_vec(sc[0], sc[1]) if len(sc) >= 2 else U32MAX
                        col = rec.get("color") or [[], []]
                        rgbc = add_vec(col[0], [v[:3] for v in col[1]]) if len(col) >= 2 and col[1] else U32MAX
                        ac = add_scalar(col[0], [v[3] if len(v) > 3 else 1.0 for v in col[1]]) if len(col) >= 2 and col[1] else U32MAX
                        spawn = rec.get("spawnShape")
                        has_spawn = 1 if isinstance(spawn, dict) and spawn.get("offset") is not None else 0
                        spawn_off = v3(spawn.get("offset")) if has_spawn else [0.0, 0.0, 0.0]
                        emitter_pos = (tk_positions.get(pn, {}).get(fn, {}).get(str(local_idx)) or {}).get("emitterPosition")
                        if isinstance(emitter_pos, list):
                            spawn_off = [float(spawn_off[k]) + float(emitter_pos[k]) for k in range(3)]
                            if any(abs(float(emitter_pos[k])) > 1e-9 for k in range(3)):
                                has_spawn = 1
                        floats = [*v3(rec.get("birthVelocity")), *v3(rec.get("birthAcceleration")),
                                  *v3(rec.get("birthRotation0")), *v3(rec.get("birthScale0")), *v4(rec.get("birthColor")),
                                  *spawn_off, *v2(rec.get("birthUvScrollRate")), *v2(rec.get("emitterUvScrollRate")),
                                  *v2(rec.get("birthUVOffset")), float(rec.get("rate") or 1.0),
                                  float(rec.get("particleLifetime") or 1.0)]
                        blend = int(rec.get("blendMode") or 4)
                        recs.append((*floats, blend, has_spawn, vc, scc, rgbc, ac))
                        emap[idx] = len(recs) - 1
                        mapped_names.append(f"{pn}/{fn}/{e.get('name')}")
                idx += 1
    if idx != total_slots:
        raise RuntimeError(f"trail-kind emitter map expected {total_slots} slots, got {idx}")
    map_blob = b"".join(struct.pack("<I", x) for x in emap)
    rec_blob = b"".join(struct.pack(TRAILKIND_REC_FMT, *r) for r in recs)
    curve_blob = b"".join(struct.pack(MOTION_CURVE_FMT, *c) for c in curves)
    key_blob = b"".join(struct.pack(MOTION_KEY_FMT, t, *v) for t, v in keys)
    header_size = struct.calcsize(TRAILKIND_HEADER_FMT)
    sections = [map_blob, rec_blob, curve_blob, key_blob]
    offsets, off = [], header_size
    for s in sections:
        offsets.append(off); off += len(s)
    header = struct.pack(TRAILKIND_HEADER_FMT, b"LXTK", 1, len(emap), len(recs), len(curves), len(keys), *offsets)
    blob = header + b"".join(sections)
    (OUT / "lux-trail-kind.bin").write_bytes(blob)
    return {"file": "lux-trail-kind.bin", "bytes": len(blob), "sha256": sha256(blob),
            "emitterSlots": len(emap), "records": len(recs), "mappedRecords": mapped_names,
            "sourceRecords": sum(len(rr) for ss in src_records.values() for rr in ss.values()),
            "curves": len(curves), "curveKeys": len(keys)}


def export_palette():
    """Export original client gradient palettes + persistent emitter palette-row mapping."""
    import base64, io, re
    from PIL import Image
    js = (ROOT / "src" / "flame-trail-gradient.js").read_text(encoding="utf-8")
    palette_consts = [
        ("flame", "FLAME_TRAIL_GRADIENT"),
        ("darkform", "DARKFORM_GRADIENT"),
        ("storm", "STORM_TRAIL_GRADIENT"),
        ("water", "WATER_TRAIL_GRADIENT"),
    ]
    gradients = []
    palette_meta = []
    for name, const in palette_consts:
        m = re.search(r"export\s+const\s+" + const + r"\s*=\s*'([^']+)'", js)
        if not m:
            raise RuntimeError(f"cannot find embedded palette {const}")
        img = Image.open(io.BytesIO(base64.b64decode(m.group(1)))).convert("RGBA")
        if img.size != (256, 32):
            raise RuntimeError(f"unexpected palette dimensions for {name}: {img.size}")
        gradients.append(img)
        palette_meta.append({"name": name, "width": img.width, "height": img.height})
    combined = Image.new("RGBA", (256, 128))
    for i, img in enumerate(gradients):
        combined.paste(img, (0, i * 32))
    rgba = combined.tobytes()
    data = load_effect_data()
    cp = json.loads((ROOT / "src" / "client-emitter-palettes.json").read_text(encoding="utf-8"))
    pnames = {name: i for i, (name, _) in enumerate(palette_consts)}
    descs, names = [], []
    counts = {"flame": 0, "darkform": 0, "storm": 0, "water": 0}
    for pn, p in data["profiles"].items():
        for fn, arr in p["fx"].items():
            entries = cp.get("forms", {}).get(pn, {}).get(fn, {})
            for e in arr:
                info = entries.get(e.get("name"))
                desc = [0.0, 0xFFFFFFFF, 0]
                if isinstance(info, dict) and info.get("palette") in pnames:
                    pi = pnames[info["palette"]]
                    row = int(info.get("row") or 0)
                    desc = [float((pi * 32 + row + 0.5) / 128.0), pi, row]
                    counts[info["palette"]] += 1
                    names.append(f"{pn}/{fn}/{e.get('name')}")
                descs.append(desc)
    desc_blob = b"".join(struct.pack(PALETTE_DESC_FMT, *d) for d in descs)
    header_size = struct.calcsize(PALETTE_HEADER_FMT)
    desc_offset = header_size
    rgba_offset = desc_offset + len(desc_blob)
    header = struct.pack(PALETTE_HEADER_FMT, b"LXPA", 1, len(descs), len(names), 256, 128, 0, desc_offset, rgba_offset)
    blob = header + desc_blob + rgba
    (OUT / "lux-palette.bin").write_bytes(blob)
    return {"file": "lux-palette.bin", "bytes": len(blob), "sha256": sha256(blob),
            "emitterSlots": len(descs), "entries": len(names), "paletteCounts": counts,
            "embeddablePalettes": palette_meta, "width": 256, "height": 128,
            "sourceCountsDeclared": cp.get("counts"), "mappedRecords": names}


def export_form(form):
    original = (ROOT / "models" / f"{form}.glb").read_bytes()
    magic, ver, total = struct.unpack_from("<4sII", original, 0)
    if magic != b"glTF":
        raise RuntimeError(f"{form}: not GLB")
    jlen, jtype = struct.unpack_from("<II", original, 12)
    j = json.loads(original[20:20 + jlen].decode("utf-8"))
    bin_off = 20 + jlen
    blen, btype = struct.unpack_from("<II", original, bin_off)
    blob = original[bin_off + 8:bin_off + 8 + blen]

    strings = Strings()
    # ---- Geometry from all primitives of mesh 0 ----
    verts, skins, indices, prims = [], [], [], []
    material_names = [m.get("name", f"material{i}") for i, m in enumerate(j.get("materials", []))]
    for p in j["meshes"][0]["primitives"]:
        P = accessor_array(j, blob, p["attributes"]["POSITION"]).reshape(-1, 3)
        N = accessor_array(j, blob, p["attributes"]["NORMAL"]).reshape(-1, 3)
        U = accessor_array(j, blob, p["attributes"]["TEXCOORD_0"]).reshape(-1, 2)
        J = accessor_array(j, blob, p["attributes"]["JOINTS_0"]).reshape(-1, 4)
        W = accessor_array(j, blob, p["attributes"]["WEIGHTS_0"]).reshape(-1, 4).astype(np.float32)
        I = accessor_array(j, blob, p["indices"]).reshape(-1).astype(np.uint32)
        n = len(P)
        v = np.zeros((n, 8), dtype="<f4")
        v[:, 0:3] = P; v[:, 3:6] = N; v[:, 6:8] = U
        s = np.zeros(n, dtype=np.dtype([("j", "<u2", 4), ("w", "<f4", 4)]))
        s["j"] = J.astype(np.uint16); s["w"] = W
        vo, idx_off = len(verts), len(indices)
        verts.extend(v.tolist()); skins.append(s.tobytes()); indices.extend(I.tolist())
        prims.append((vo, n, idx_off, len(I), int(p.get("material", 0)), strings.add(p.get("extras", {}).get("name", material_names[p.get("material", 0)]))))

    # ---- Client SKN v4 extra strip absent from the supplied GLB: Water_FX_Mat ----
    # prepare.mjs already remapped the raw client SKN influences/indices into GLB joint space.
    extra_fx = load_effect_data().get("extras", {}).get(form)
    extra_primitive = None
    if isinstance(extra_fx, dict) and extra_fx.get("name") == "Water_FX_Mat":
        P = np.asarray(extra_fx["p"], dtype=np.float32).reshape(-1, 3)
        UV = np.asarray(extra_fx["uv"], dtype=np.float32).reshape(-1, 2)
        J = np.asarray(extra_fx["j"], dtype=np.uint16).reshape(-1, 4)
        W = np.asarray(extra_fx["w"], dtype=np.float32).reshape(-1, 4)
        I = np.asarray(extra_fx["idx"], dtype=np.uint32).reshape(-1)
        n = len(P)
        if len(UV) != n or len(J) != n or len(W) != n or len(I) % 3:
            raise RuntimeError(f"{form}: malformed Water_FX_Mat client extra strip")
        N = np.zeros_like(P)
        tris = I.reshape(-1, 3)
        for a, b, c in tris:
            fn = np.cross(P[b] - P[a], P[c] - P[a])
            N[a] += fn; N[b] += fn; N[c] += fn
        nlen = np.sqrt((N * N).sum(axis=1, keepdims=True))
        N = np.where(nlen > 1e-12, N / np.maximum(nlen, 1e-12), np.array([0.0, 1.0, 0.0], dtype=np.float32))
        v = np.zeros((n, 8), dtype="<f4")
        v[:, 0:3] = P; v[:, 3:6] = N; v[:, 6:8] = UV
        s = np.zeros(n, dtype=np.dtype([("j", "<u2", 4), ("w", "<f4", 4)]))
        s["j"] = J; s["w"] = W
        vo, idx_off = len(verts), len(indices)
        verts.extend(v.tolist()); skins.append(s.tobytes()); indices.extend(I.tolist())  # Primitive-local, like GLB. The GPU upload rebases every strip once.
        mat_index = len(material_names)
        material_names.append("Water_FX_Mat")
        prims.append((vo, n, idx_off, len(I), mat_index, strings.add("Water_FX_Mat")))
        extra_primitive = {"name": "Water_FX_Mat", "vertices": n, "indices": len(I), "triangles": len(I) // 3}

    # ---- Skin ----
    skin = j["skins"][0]
    joint_nodes = skin["joints"]
    node_joint = {node: i for i, node in enumerate(joint_nodes)}
    ibm = accessor_array(j, blob, skin["inverseBindMatrices"]).astype(np.float32).reshape(-1, 4, 4)
    # glTF matrices are column-major; pack row-major so C++ palette math is direct.
    ibm_row = np.transpose(ibm, (0, 2, 1)).copy()

    # ---- Nodes ----
    parent = [-1] * len(j["nodes"])
    for i, n in enumerate(j["nodes"]):
        for c in n.get("children", []):
            parent[c] = i
    nodes = []
    for i, n in enumerate(j["nodes"]):
        t, r, s = node_base_transform(n)
        nodes.append((parent[i], node_joint.get(i, -1), t, r, s, strings.add(n.get("name", f"node{i}"))))

    # ---- Animations ----
    clips, channels, keys, events = [], [], [], []
    event_names = ["clip_start", "clip_mid", "clip_end"]
    event_offs = [strings.add(x) for x in event_names]
    for anim in j["animations"]:
        name = anim.get("name", "clip")
        cstart = len(channels)
        duration = 0.0
        for ch in anim["channels"]:
            path = ch.get("target", {}).get("path")
            node = ch.get("target", {}).get("node")
            if node is None or path not in ("translation", "rotation", "scale"):
                continue
            sm = anim["samplers"][ch["sampler"]]
            inp = accessor_array(j, blob, sm["input"]).astype(np.float32).reshape(-1)
            outp = accessor_array(j, blob, sm["output"]).astype(np.float32)
            comps = 4 if path == "rotation" else 3
            outp = outp.reshape(-1, comps) if len(outp) == len(inp) * comps else np.repeat(outp.reshape(-1, comps), 1, axis=0)
            # glTF cubic spline outputs have 3x keys; not present in these GLBs, but make failure explicit.
            if outp.shape[0] != len(inp):
                raise RuntimeError(f"{form}/{name}: unsupported sampler output count {outp.shape[0]} for {len(inp)} keys")
            interp = 1 if sm.get("interpolation") == "STEP" else 0
            key_start = len(keys)
            for k in range(len(inp)):
                v = [float(x) for x in outp[k]]
                if path == "rotation":
                    v = quat_normalize(v)
                else:
                    v = v + [0.0]
                keys.append((float(inp[k]), v))
            channels.append((node, key_start, len(inp), {"translation": 0, "rotation": 1, "scale": 2}[path], interp))
            duration = max(duration, float(inp[-1]) if len(inp) else 0.0)
        # Runtime timeline markers (not claimed to be original game events).
        evstart = len(events)
        events.extend([(0.0, event_offs[0]), (duration * 0.5, event_offs[1]), (duration, event_offs[2])])
        loop = 1 if (name in LOOP_CLIPS or "Loop" in name) else 0
        clips.append((strings.add(name), duration, cstart, len(channels) - cstart, loop, evstart, 3))

    # ---- Original embedded texture PNG at native resolution ----
    image = j["images"][0]
    bv = j["bufferViews"][image["bufferView"]]
    img_off = bv.get("byteOffset", 0)
    png_bytes = blob[img_off:img_off + bv["byteLength"]]
    im = Image.open(io.BytesIO(png_bytes)).convert("RGBA")
    rgba = im.tobytes()
    png_path = OUT / f"lux-{form.lower()}-texture.png"
    png_path.write_bytes(png_bytes)
    (OUT / f"lux-{form.lower()}-texture.rgba").write_bytes(rgba)

    # ---- Pack ----
    primitive_blob = b"".join(struct.pack(MPRIM_FMT, *p) for p in prims)
    material_blob = b"".join(struct.pack("<I", strings.add(n)) for n in material_names)
    vertex_blob = np.asarray(verts, dtype="<f4").tobytes()
    skin_blob = b"".join(skins)
    index_blob = np.asarray(indices, dtype="<u4").tobytes()
    inv_blob = ibm_row.astype("<f4").tobytes()
    node_blob = b"".join(struct.pack(MNODE_FMT, par, joint, *t, *r, *s, noff) for par, joint, t, r, s, noff in nodes)
    clip_blob = b"".join(struct.pack(MCLIP_FMT, *c) for c in clips)
    channel_blob = b"".join(struct.pack(MCHANNEL_FMT, *c) for c in channels)
    key_blob = b"".join(struct.pack(MKEY_FMT, t, *v) for t, v in keys)
    event_blob = b"".join(struct.pack(MEVENT_FMT, t, o) for t, o in events)
    str_blob = bytes(strings.data)

    sections = [primitive_blob, material_blob, vertex_blob, skin_blob, index_blob, inv_blob,
                rgba, node_blob, clip_blob, channel_blob, key_blob, event_blob, str_blob]
    hsize = struct.calcsize(MHEADER_FMT)
    offsets, cur = [], hsize
    for s in sections:
        offsets.append(cur); cur += len(s)
    header = struct.pack(MHEADER_FMT, b"LXML", 1,
        len(verts), len(indices), len(prims), len(material_names), len(joint_nodes),
        len(nodes), len(clips), len(channels), len(keys), im.width, im.height,
        len(events), len(str_blob), 0, *offsets)
    pack = header + b"".join(sections)
    fn = f"lux-{form.lower()}.bin"
    (OUT / fn).write_bytes(pack)
    return {"form": form, "file": fn, "bytes": len(pack), "sha256": sha256(pack),
            "sourceGlbSha256": sha256(original), "vertices": len(verts), "indices": len(indices),
            "primitives": len(prims), "clientExtraPrimitive": extra_primitive, "joints": len(joint_nodes), "nodes": len(nodes),
            "clips": len(clips), "channels": len(channels), "keys": len(keys), "events": len(events),
            "texture": [im.width, im.height], "textureRgbaSha256": sha256(rgba)}


def export_material_overrides():
    src = EXTRA_SYSTEMS_PATH.parent / "material-overrides.json"
    data = json.loads(src.read_text(encoding="utf-8"))
    strings = Strings()
    assert strings.add("") == 0
    rows = []
    for rec in data["records"]:
        target_off = strings.add(rec.get("target") or "") if rec.get("target") else 0
        rows.append(struct.pack("<II", int(rec["emitterIndex"]), target_off) +
                    struct.pack("<iiii", int(rec["destTile"]), int(rec["blendTile"]),
                                1 if rec.get("directReplace") else 0,
                                int(rec["rawOrder"]) if rec.get("rawOrder") is not None else 0) +
                    struct.pack("<ffI", float(rec["rawStrength"]) if rec.get("rawStrength") is not None else 0.0,
                                float(rec["rawMode"]) if rec.get("rawMode") is not None else 0.0, 0))
    assert all(len(r) == 36 for r in rows)
    record_blob = b"".join(rows)
    str_blob = bytes(strings.data)
    header_size = struct.calcsize("<4sIIIIQQ")
    assert header_size == 36
    header = struct.pack("<4sIIIIQQ", b"LXMA", 1, len(rows), len(str_blob), 0, header_size, header_size + len(record_blob))
    blob = header + record_blob + str_blob
    (OUT / "lux-material.bin").write_bytes(blob)
    summary = data["summary"]
    return {"file": "lux-material.bin", "bytes": len(blob), "sha256": sha256(blob),
            "records": len(rows), "systems": summary["systems"], "emitters": summary["overrideEmitters"],
            "targeted": summary["targeted"], "global": summary["global"], "directReplace": summary["directReplace"],
            "transitionDestPlusBlend": summary["transitionDestPlusBlend"], "uniqueTextures": summary["uniqueTextures"],
            "sourceMaterialOverridesSha256": sha256(src.read_bytes())}


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    summary = {"schema": 1, "generator": "native/export-native-assets.py",
                         "source": {"materialOverridesSha256": sha256((EXTRA_SYSTEMS_PATH.parent / "material-overrides.json").read_bytes()), "particleGeometrySha256": sha256((EXTRA_SYSTEMS_PATH.parent / "particle-geometry.json").read_bytes()), "effectDataSha256": sha256((ROOT / "src" / "effect-data.json").read_bytes()),
                          "motionDataSha256": sha256((ROOT / "src" / "motion-data.json").read_bytes()),
                          "persistentProbabilitySha256": sha256((ROOT / "src" / "persistent-probability-data.json").read_bytes()),
                          "extraSystemsSha256": sha256(EXTRA_SYSTEMS_PATH.read_bytes()) if EXTRA_SYSTEMS_PATH.exists() else None,
                          "motionExtraSha256": sha256((ROOT / "native" / "assets" / "client-extra" / "motion-extra.json").read_bytes()) if (ROOT / "native" / "assets" / "client-extra" / "motion-extra.json").exists() else None,
                          "trailKindExtraSha256": sha256((ROOT / "native" / "assets" / "client-extra" / "trail-kind-extra.json").read_bytes()) if (ROOT / "native" / "assets" / "client-extra" / "trail-kind-extra.json").exists() else None,
                          "spawnShapesAllSha256": sha256((ROOT / "native" / "assets" / "client-extra" / "spawn-shapes-all.json").read_bytes()) if (ROOT / "native" / "assets" / "client-extra" / "spawn-shapes-all.json").exists() else None,
                          "orbitalsAllSha256": sha256((ROOT / "native" / "assets" / "client-extra" / "orbitals-all.json").read_bytes()) if (ROOT / "native" / "assets" / "client-extra" / "orbitals-all.json").exists() else None,
                          "probabilitiesAllSha256": sha256((ROOT / "native" / "assets" / "client-extra" / "probabilities-all.json").read_bytes()) if (ROOT / "native" / "assets" / "client-extra" / "probabilities-all.json").exists() else None,
                          "emitterPositionsAllSha256": sha256((ROOT / "native" / "assets" / "client-extra" / "emitter-positions-all.json").read_bytes()) if (ROOT / "native" / "assets" / "client-extra" / "emitter-positions-all.json").exists() else None,
                          "trailKindAllSha256": sha256((ROOT / "native" / "assets" / "client-extra" / "trail-kind-all.json").read_bytes()) if (ROOT / "native" / "assets" / "client-extra" / "trail-kind-all.json").exists() else None,
                          "motionSupplementSha256": sha256((ROOT / "native" / "assets" / "client-extra" / "motion-supplement.json").read_bytes()) if (ROOT / "native" / "assets" / "client-extra" / "motion-supplement.json").exists() else None},
               "atlas": export_atlas(), "vfx": export_vfx(), "motion": export_motion(),
               "probability": export_probability(), "probabilityShapes": export_probability_shapes(),
               "trailKind": export_trail_kind(), "palette": export_palette(), "materialOverrides": export_material_overrides(),
               "actions": json.loads((OUT / "manifest.json").read_text(encoding="utf-8")).get("actions") if (OUT / "manifest.json").exists() else None,
               "forms": {}}
    for form in FORMS:
        print(f"exporting {form}...", flush=True)
        summary["forms"][form] = export_form(form)
    out = OUT / "manifest.json"
    out.write_text(json.dumps(summary, ensure_ascii=False, indent=2), encoding="utf-8")
    # Keep the actions block owned by extract-client-relationships.mjs inside the exporter manifest.
    if summary.get("actions") is None: summary.pop("actions", None)
    print(json.dumps({"atlas": summary["atlas"]["tiles"], "vfxEmitters": summary["vfx"]["emitters"],
                      "motion": {k: summary["motion"][k] for k in ("motions", "mappedMotions", "curves", "curveKeys")},
                      "probability": {k: summary["probability"][k] for k in ("entries", "sourceEntries", "curves", "curveKeys", "sourceWithFields")},
                      "probabilityShapes": {k: summary["probabilityShapes"][k] for k in ("entries", "spawnShapes", "orbitals", "uvScaleInfos", "angles", "curves", "curveKeys")},
                      "trailKind": {k: summary["trailKind"][k] for k in ("records", "sourceRecords", "curves", "curveKeys")},
                      "palette": {k: summary["palette"][k] for k in ("entries", "paletteCounts", "width", "height")},
                      "forms": {k: {"clips": v["clips"], "keys": v["keys"], "texture": v["texture"]} for k, v in summary["forms"].items()}}, ensure_ascii=False))


if __name__ == "__main__":
    main()
