"""Offline lighting and GLB writer. No path tracer or Python dependency in the app."""

import hashlib
import json
import os
import struct
import time
import urllib.request
from collections import defaultdict
from io import BytesIO
from pathlib import Path

import numpy as np
from embreex.mesh_construction import TriangleMesh
from embreex.rtcore_scene import EmbreeScene
from fontTools.ttLib import TTFont
from PIL import Image, ImageDraw, ImageFont
from shape import TAU, box, col, objects, pivots, textures, unit

ROOT = Path(__file__).resolve().parents[2]
CACHE = Path(os.getenv("ROOM_CACHE", ROOT / ".cache" / "rooms"))
OUT = ROOT / "public" / "places"

wood = {
    "walnut": ("walnut_veneer", "d8c971e403b185b5c350d1e6fa75c3e7fcc36130781c7686263f6bcd23ac4db1"),
    "pine": ("wood_table", "f81642ae141958feac6c5acac03e2aeb6cfe049dff301d0627e3c17f2dc5c7a5"),
}


def grain(name):
    asset, digest = wood[name]
    CACHE.mkdir(parents=True, exist_ok=True)
    path = CACHE / f"{asset}.jpg"
    if not path.is_file():
        url = f"https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/{asset}/{asset}_diff_1k.jpg"
        path.write_bytes(urllib.request.urlopen(url, timeout=30).read())
    data = path.read_bytes()
    if hashlib.sha256(data).hexdigest() != digest:
        raise ValueError(f"Unexpected texture {asset}")
    textures[name] = data


def font(size, mono=False):
    path = (
        "@fontsource/ibm-plex-mono/files/ibm-plex-mono-latin-400-normal.woff"
        if mono
        else "@fontsource-variable/dm-sans/files/dm-sans-latin-wght-normal.woff2"
    )
    tt = TTFont(ROOT / "node_modules" / path)
    tt.flavor = None
    io = BytesIO()
    tt.save(io)
    io.seek(0)
    f = ImageFont.truetype(io, size=size)
    if not mono:
        f.set_variation_by_axes([790])
    return f


def illustration(name, w, h, color, design):
    """Create small original printed labels and dial faces at export time."""
    sheet = Image.new("RGB", (w, h), "#" + color)
    design(ImageDraw.Draw(sheet))
    io = BytesIO()
    sheet.save(io, format="PNG", optimize=True)
    textures[name] = io.getvalue()
    return name


def pack(meshes, file):
    gltf = {
        "asset": {"version": "2.0", "generator": "OP-1 Academy · scripts/rooms"},
        "extensionsUsed": ["KHR_materials_unlit", "KHR_mesh_quantization"],
        "extensionsRequired": ["KHR_mesh_quantization"],
        "scene": 0,
        "scenes": [{"nodes": []}],
        "meshes": [],
        "nodes": [],
        "materials": [],
        "bufferViews": [],
        "accessors": [],
        "textures": [],
        "images": [],
    }
    buf = bytearray()

    def view(data):
        i = len(gltf["bufferViews"])
        gltf["bufferViews"].append({"buffer": 0, "byteOffset": len(buf), "byteLength": len(data)})
        buf.extend(data)
        buf.extend(b"\0" * (-len(buf) % 4))
        return i

    def accessor(data, dtype, normalized=False, bounds=False):
        data = np.ascontiguousarray(data, dtype=dtype)
        packed = data
        if data.ndim > 1 and data.strides[0] % 4:
            packed = np.pad(data, ((0, 0), (0, 1)))
        a = {
            "bufferView": view(packed.tobytes()),
            "componentType": {"f": 5126, "b": 5120, "B": 5121, "H": 5123, "I": 5125}[dtype],
            "count": len(data),
            "type": "SCALAR" if data.ndim == 1 else "VEC" + str(data.shape[1]),
        }
        gltf["bufferViews"][a["bufferView"]]["target"] = 34963 if data.ndim == 1 else 34962
        if normalized:
            a["normalized"] = True
        if packed is not data:
            gltf["bufferViews"][a["bufferView"]]["byteStride"] = packed.strides[0]
        if bounds:
            a["min"] = data.min(axis=0).tolist()
            a["max"] = data.max(axis=0).tolist()
        gltf["accessors"].append(a)
        return len(gltf["accessors"]) - 1

    materials = {}

    def material(name):
        if name in materials:
            return materials[name]
        item = {
            "name": name,
            "extensions": {"KHR_materials_unlit": {}},
            "doubleSided": name in ("leaves", "silk", "water", "petals", "fish", "sky"),
        }
        if name in wood:
            grain(name)
        if name in textures:
            data = textures[name]
            gltf["images"].append(
                {"bufferView": view(data), "mimeType": "image/jpeg" if data[0] == 255 else "image/png"}
            )
            gltf["textures"].append({"source": len(gltf["images"]) - 1})
            item["pbrMetallicRoughness"] = {"baseColorTexture": {"index": len(gltf["textures"]) - 1}}
        gltf["materials"].append(item)
        materials[name] = len(materials)
        return materials[name]

    for (tag, mat), chunks in meshes.items():
        pos, norm, shade, indices, uv = zip(*chunks)
        p = np.vstack(pos) - pivots[tag]
        normals = np.vstack(norm)
        lengths = np.linalg.norm(normals, axis=1)
        normals[lengths < 0.01] = [0, 1, 0]
        normals = unit(normals)
        # Split at real seams. Share vertices along the edges of fillets and caps.
        fields = [np.round(p, 5), np.round(normals * 127), np.round(np.vstack(shade) * 65535)]
        if any(u is not None for u in uv):
            fields.append(
                np.round(
                    np.vstack([u if u is not None else np.zeros((len(x), 2)) for x, u in zip(pos, uv)]), 5
                )
            )
        offsets = np.cumsum([0] + [len(a) for a in pos[:-1]])
        tris = np.vstack([a + i for i, a in zip(offsets, indices)])
        d, idx = np.unique(np.hstack(fields).astype("f"), axis=0, return_inverse=True)
        tris = idx.ravel()[tris]
        valid = (tris[:, 0] != tris[:, 1]) & (tris[:, 1] != tris[:, 2]) & (tris[:, 0] != tris[:, 2])
        tris = tris[valid]
        attr = {
            "POSITION": accessor(d[:, :3], "f", bounds=True),
            "NORMAL": accessor(d[:, 3:6], "b", True),
            "COLOR_0": accessor(d[:, 6:9], "H", True),
        }
        if d.shape[1] > 9:
            attr["TEXCOORD_0"] = accessor(d[:, 9:11], "f")
        tri = accessor(tris.ravel(), "H" if len(d) < 65535 else "I")
        name = tag + "_" + mat
        gltf["scenes"][0]["nodes"].append(len(gltf["nodes"]))
        gltf["nodes"].append(
            {
                "name": name,
                "translation": pivots[tag].tolist(),
                "mesh": len(gltf["meshes"]),
                "extras": {"motion": tag},
            }
        )
        gltf["meshes"].append(
            {"name": name, "primitives": [{"attributes": attr, "indices": tri, "material": material(mat)}]}
        )
    if not gltf["textures"]:
        del gltf["textures"], gltf["images"]
    gltf["buffers"] = [{"byteLength": len(buf)}]
    data = json.dumps(gltf, separators=(",", ":")).encode()
    data += b" " * (-len(data) % 4)
    raw = (
        struct.pack("<4sIIII", b"glTF", 2, 28 + len(data) + len(buf), len(data), 0x4E4F534A)
        + data
        + struct.pack("<II", len(buf), 0x004E4942)
        + buf
    )
    file.write_bytes(raw)
    print(f"{file.name}  {len(raw) / 1048576:.2f} MiB, {len(meshes)} draws")


def rays(n):
    i = np.arange(n)
    y = 1 - 2 * (i + 0.5) / n
    t = TAU * (0.61803398875 * i)
    r = np.sqrt(1 - y * y)
    return np.stack((r * np.cos(t), y, r * np.sin(t)), axis=1)


def bake(place, sky, bounce, direct, lamps=(), scatter=None, ambient=0.64, quality=1):
    """One visibility pass per set. Sky is hemispherical. Lamps use sphere
    samples and a finite radius. Direct sources specify ray direction,
    sRGB tint, intensity and angular radius. A proxy casts the OP-1 shadow.
    """
    start = time.time()
    nmesh = len(objects)
    box((0, 0.285, 0), (18.35, 0.555, 6.68), "999999", 0.15)
    scene = EmbreeScene()
    tris = np.vstack([p[tri] for tag, mat, p, n, c, tri, uv, lit, shadow in objects if shadow]).astype("f")
    _geometry = TriangleMesh(scene, tris)
    print(f"{place} · {len(tris):,} triangles · {sum(len(o[2]) for o in objects):,} samples", flush=True)
    del objects[nmesh:]
    points = np.vstack([o[2] for o in objects if o[-2]]).astype("f")
    normals = np.vstack([o[3] for o in objects if o[-2]]).astype("f")
    src = points + normals * 0.005
    ao = np.zeros(len(src))

    def cast(origin, direction):
        return scene.run(
            np.ascontiguousarray(origin, "f"),
            np.ascontiguousarray(np.broadcast_to(direction, origin.shape), "f"),
            query="DISTANCE",
        )

    for d in rays(max(8, round(68 * quality))):
        cos = normals @ d
        good = cos > 0.015
        length = cast(src[good], d)
        ao[good] += cos[good] * np.exp(-length * 0.64)
    ao = np.clip(1 - 3.82 * ao / max(8, round(68 * quality)), 0.07, 1)
    up = (normals[:, 1, None] + 1) * 0.5
    irradiance = (up * col(sky) + (1 - up) * col(bounce)) * (0.09 + 0.91 * ao[:, None]) * ambient
    for target, tint, strength, size, is_lamp in [(*light, False) for light in direct] + [
        (*lamp, True) for lamp in lamps
    ]:
        target = np.asarray(target) if is_lamp else unit(np.asarray(target))
        delta = target - src if is_lamp else np.broadcast_to(target, src.shape)
        dist = np.linalg.norm(delta, axis=1)
        good = (np.einsum("ij,ij->i", normals, delta) > -size) & (dist < 75)
        ids = src[good]
        n = normals[good]
        power = np.zeros(len(n))
        samples = rays(max(4, round(23 * quality)))
        for jitter in samples:
            d = delta[good] + jitter * size
            d = unit(d)
            dot = np.maximum(0, np.einsum("ij,ij->i", n, d))
            reach = dist[good] - size if is_lamp else 120.0
            power += dot * (cast(ids, d) >= reach)
        if is_lamp:
            power *= 1 / (dist[good] ** 2 + size**2 + 0.1)
        irradiance[good] += col(tint) * strength * power[:, None] / len(samples)
    if scatter:
        irradiance = scatter(points, normals, irradiance, ao[:, None])
    finished = defaultdict(list)
    i = 0
    for tag, mat, vs, ns, c, tri, uv, lit, shadow in objects:
        if lit:
            light = irradiance[i : i + len(vs)]
            i += len(vs)
            # Soft highlight shoulder, preserving the colours of dark woods.
            l = c * light
            knee = 0.54
            shade = np.minimum(l, knee) + (1 - knee) * (1 - np.exp(-np.maximum(l - knee, 0) / (1 - knee)))
        else:
            shade = c
        finished[(tag, mat)].append((vs, ns, np.clip(shade, 0, 1), tri, uv))
    pack(finished, OUT / (place + ".glb"))
    print(f"Baked in {time.time() - start:.1f}s")
