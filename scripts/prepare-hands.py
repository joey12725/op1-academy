"""Prepare just the two hands and forearms from Blender Studio Human Base Meshes v1.4.1.

Source (CC0) at https://www.blender.org/download/demo-files/#assets
Run with a Python environment containing bpy and numpy, passing the .blend file.
Output is two GLB skins with original finger rigs. The viewer mirrors them for the right hand.
"""
from pathlib import Path
import sys
import json
import struct

import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

SOURCE = Path(sys.argv[-1]).resolve()
DEST = Path(__file__).resolve().parents[1] / "public/hands"
NAMES = ["thumb", "index", "middle", "ring", "little"]
# Proximal, intermediate, distal and fingertip landmarks, in the aligned hand frame (mm).
LANDMARKS = {
    "male": [
        [[12, -9, 20], [42, -28, 61], [56, -36, 88], [64, -39, 110]],
        [[24, 3, 96], [30, 4, 135], [31, -3, 159], [31, -11, 174]],
        [[1, 9, 97], [2, 13, 140], [1, 6, 168], [0, -1, 189]],
        [[-23, 9, 94], [-26, 13, 136], [-29, 5, 160], [-31, -3, 179]],
        [[-43, 6, 86], [-56, 9, 121], [-65, 6, 139], [-71, 4, 151]],
    ],
    "female": [
        [[13, -9, 20], [45, -24, 61], [61, -32, 90], [70, -34, 109]],
        [[24, 3, 97], [30, 3, 138], [34, -2, 163], [34, -10, 181]],
        [[0, 8, 98], [2, 11, 140], [1, 3, 169], [-1, -2, 192]],
        [[-22, 8, 94], [-25, 11, 134], [-29, 4, 160], [-30, -5, 180]],
        [[-43, 5, 85], [-55, 8, 119], [-62, 3, 137], [-66, 1, 148]],
    ],
}


def normalize(v):
    return v / np.linalg.norm(v)


def smooth(x):
    a = np.clip(x, 0, 1)
    return a*a*(3-2*a)


def hand_mesh(kind):
    with bpy.data.libraries.load(str(SOURCE), link=False) as (_, objects):
        objects.objects = ["GEO-body_" + kind + "_realistic"]
    obj = objects.objects[0]
    bpy.context.scene.collection.objects.link(obj)
    obj.modifiers[0].levels = 2
    evaluated = obj.evaluated_get(bpy.context.evaluated_depsgraph_get())
    mesh = evaluated.to_mesh()
    mesh.calc_loop_triangles()
    pts = np.empty(len(mesh.vertices) * 3, dtype=np.float32)
    normals = np.empty_like(pts)
    triangles = np.empty(len(mesh.loop_triangles) * 3, dtype=np.int32)
    mesh.vertices.foreach_get("co", pts)
    mesh.vertices.foreach_get("normal", normals)
    mesh.loop_triangles.foreach_get("vertices", triangles)
    evaluated.to_mesh_clear()
    bpy.data.objects.remove(obj, do_unlink=True)
    origin = [373, -64, 884] if kind == "male" else [342, -26, 862]
    axis = normalize(np.array([.32, -.42, -.85]))
    across = normalize(np.cross(axis, [1, 0, 0]))
    up = np.cross(across, axis)
    if kind == "female":
        angle = .09
        up, axis = (up*np.cos(angle) - axis*np.sin(angle),
                    axis*np.cos(angle) + up*np.sin(angle))
    basis = np.array([across, up, axis]).T
    v = (pts.reshape(-1, 3)*1000 - origin) @ basis
    n = normals.reshape(-1, 3) @ basis
    inside = (v[:, 2] > -137) & (v[:, 2] < 212) & (np.abs(v[:, 0]) < 100) & (np.abs(v[:, 1]) < 100)
    tri = triangles.reshape(-1, 3)
    tri = tri[inside[tri].all(axis=1)]
    ids, inverse = np.unique(tri, return_inverse=True)
    return v[ids], n[ids], inverse.reshape(-1, 3)


def weight_skin(v, n, landmarks):
    # Skin regions blend through the palm. At distal joints each finger moves independently.
    joint_weights = np.zeros((len(v), 22))
    forward = v[:, 2]
    palm = smooth((forward+29)/51)
    joint_weights[:, 0] = 1-palm
    joint_weights[:, 1] = palm
    distances = []
    nail = np.zeros(len(v))
    for i, chain in enumerate(landmarks):
        distance = np.full(len(v), np.inf)
        for a, b in zip(chain[:-1], chain[1:]):
            axis = b-a
            t = np.clip((v-a) @ axis / (axis @ axis), 0, 1)
            s = (v-a)-t[:, None]*axis
            distance = np.minimum(distance, np.sum(s*s, axis=1))
        distances.append(distance)
        # Dorsal highlight over the naturally sculpted nail beds.
        axis = normalize(chain[3]-chain[2])
        normal = normalize(np.array([.7, .68, .13]) if i == 0 else np.array([0., 1., .13]))
        side = normalize(np.cross(normal, axis))
        center = chain[3] - axis*(5 if i != 4 else 4)
        radial = ((v-center) @ axis/7.6)**2 + ((v-center) @ side/(6.6 if i < 4 else 5.2))**2
        nail = np.maximum(nail, smooth((1.22-radial)/.33)*smooth((n @ normal-.17)/.44)*smooth(((v-center)@normal-3)/2))
    distance = np.asarray(distances).T
    blend = np.clip((128-forward)*2.5, 1, 88)
    weights = np.exp(-(distance - np.min(distance, axis=1)[:, None])/blend[:, None])
    weights /= np.sum(weights, axis=1)[:, None]
    for i, chain in enumerate(landmarks):
        a, b, c, d = chain
        active = smooth((forward-a[2]+18)/34)*weights[:, i]*palm
        if i == 0:
            active *= smooth((v[:, 0]-4)/25)*smooth((-v[:, 1]+7)/17)
        joint_weights[:, 1] -= active
        j = i*4+2
        mid = smooth(((v-b) @ normalize(c-a)+11)/22)
        end = smooth(((v-c) @ normalize(d-b)+8)/16)
        joint_weights[:, j] = active*(1-mid)
        joint_weights[:, j+1] = active*mid*(1-end)
        joint_weights[:, j+2] = active*mid*end
    top = np.argsort(-joint_weights, axis=1)[:, :4]
    val = np.take_along_axis(joint_weights, top, axis=1)
    return top, val/val.sum(axis=1)[:, None], nail


def local_shadow(v, normals, tri):
    # Cosine-weighted ambient occlusion from nearby surfaces. A small
    # radius keeps fingers free to move independently after baking.
    bvh = BVHTree.FromPolygons(v.tolist(), tri.tolist(), all_triangles=True)
    t = np.arange(168)
    phi = t*np.pi*(3-np.sqrt(5))
    z = (t+.5)*2/len(t)-1
    r = np.sqrt(1-z*z)
    sphere = np.column_stack((np.cos(phi)*r, np.sin(phi)*r, z))
    rays = [Vector(direction) for direction in sphere]
    amount = np.zeros(len(v))
    for i, (point, normal) in enumerate(zip(v, normals)):
        base = Vector(point+normal*.12)
        dots = sphere @ normal
        weight = 0
        for k in np.flatnonzero(dots > 0):
            distance = bvh.ray_cast(base, rays[k], 19)[3]
            if distance is not None:
                weight += dots[k]*(1-distance/19)**2
        amount[i] = min(1, weight*4/len(t))
    # Smooth ray noise across directly connected vertices.
    edges = np.vstack((tri[:, [0, 1]], tri[:, [1, 2]], tri[:, [2, 0]]))
    adjacent = np.bincount(edges[:, 0], weights=amount[edges[:, 1]], minlength=len(v))
    valence = np.bincount(edges[:, 0], minlength=len(v))
    return .6*amount+.4*adjacent/np.maximum(1, valence)


def build(kind):
    v, normals, tri = hand_mesh(kind)
    chains = np.array(LANDMARKS[kind], dtype=float)
    joints, weights, nail = weight_skin(v, normals, chains)
    shadow = local_shadow(v, normals, tri)
    axes = np.array([.001, .001, -.001])
    points = np.vstack([np.zeros((2, 3)), chains.reshape(-1, 3)]) * axes
    nodes = [{"name": "forearm", "children": [1]}, {"name": "wrist", "children": []}]
    for i, title in enumerate(NAMES):
        for k in range(4):
            idx = i*4+k+2
            parent = idx-1 if k else 1
            nodes[parent]["children"].append(idx)
            nodes.append({"name": title+str(k+1), "translation": (points[idx]-points[parent]).tolist(), "children": []})
    for node in nodes:
        if not node["children"]:
            del node["children"]
    nodes.append({"name": kind+"Hand", "skin": 0, "mesh": 0})
    buffers, views, accessors = bytearray(), [], []

    def add(values, dtype, shape, bounds=False):
        while len(buffers) % 4:
            buffers.append(0)
        data = np.ascontiguousarray(values, dtype=dtype)
        view = {"buffer": 0, "byteOffset": len(buffers), "byteLength": data.nbytes}
        accessor = {"bufferView": len(views), "componentType": {"<f4": 5126, "<u2": 5123, "u1": 5121}[dtype],
                    "type": shape, "count": len(data)}
        if bounds:
            accessor.update(min=data.min(axis=0).tolist(), max=data.max(axis=0).tolist())
        buffers.extend(data.tobytes())
        accessors.append(accessor)
        views.append(view)
        return len(views)-1

    inv = np.tile(np.eye(4), (len(points), 1, 1))
    inv[:, 3, :3] = -points
    ibm = add(inv, "<f4", "MAT4")
    attributes = {
        "POSITION": add(v*axes, "<f4", "VEC3", True),
        "NORMAL": add(normals*np.array([1, 1, -1]), "<f4", "VEC3"),
        "JOINTS_0": add(joints, "u1", "VEC4"),
        "WEIGHTS_0": add(weights, "<f4", "VEC4"),
        "TEXCOORD_0": add(np.column_stack((nail, shadow)), "<f4", "VEC2"),
    }
    indices = add(tri.flatten(), "<u2", "SCALAR")
    doc = {"asset": {"version": "2.0", "generator": "OP1 Academy", "copyright": "Blender Studio CC0 mesh, OP1 Academy finger rig"},
           "scene": 0, "scenes": [{"nodes": [0, 22]}], "nodes": nodes, "buffers": [{"byteLength": len(buffers)}],
           "bufferViews": views, "accessors": accessors, "skins": [{"inverseBindMatrices": ibm, "joints": list(range(22)), "skeleton": 0}],
           "meshes": [{"primitives": [{"indices": indices, "attributes": attributes}]}]}
    head = json.dumps(doc, separators=(",", ":")).encode()
    head += b' ' * (-len(head) % 4)
    buffers.extend(bytes(-len(buffers) % 4))
    glb = struct.pack('<4sII', b'glTF', 2, 28+len(head)+len(buffers))
    glb += struct.pack('<I4s', len(head), b'JSON') + head + struct.pack('<I4s', len(buffers), b'BIN\0') + buffers
    (DEST/(kind+'.glb')).write_bytes(glb)
    print(kind, len(v), "vertices", len(tri), "faces", len(glb), "bytes")


DEST.mkdir(parents=True, exist_ok=True)
for form in LANDMARKS:
    build(form)
