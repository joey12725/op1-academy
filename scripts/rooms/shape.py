"""Geometry source for the six playing spaces. Coordinates match the OP-1
in Three.js: Y up, -Z away, one white key is one unit, desk at Y = 0.
All transforms are applied before lighting. The player only loads the GLB.
"""

from contextlib import contextmanager
from functools import lru_cache
from math import ceil, cos, pi, sin

import numpy as np

TAU = 2 * pi
I = np.eye(3)
X, Y, Z = I


def v(*xyz):
    return np.array(xyz, dtype=float)


def unit(a):
    return a / np.maximum(np.linalg.norm(a, axis=-1, keepdims=True), 1e-9)


def linear(c):
    c = np.asarray(c)
    return np.where(c < 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


@lru_cache(None)
def rgb(color):
    return linear(v(*bytes.fromhex(color.lstrip("#"))) / 255)


def col(c):
    return rgb(c) if isinstance(c, str) else np.asarray(c)


def rotate(axis, a):
    x, y, z = unit(np.asarray(axis, dtype=float))
    K = np.array([[0, -z, y], [z, 0, -x], [-y, x, 0]])
    return I + sin(a) * K + (1 - cos(a)) * (K @ K)


matrix = I
origin = v(0, 0, 0)
objects = []
textures = {}
tag = "Static"
pivots = {tag: origin}


def point(p):
    return np.asarray(p) @ matrix.T + origin


@contextmanager
def at(c=(0, 0, 0), yaw=0, pitch=0, roll=0, scale=1, basis=None, name=None):
    global matrix, origin, tag
    m0, o0, t0 = matrix, origin, tag
    origin = point(c)
    matrix = (
        matrix @ (basis if basis is not None else rotate(Y, yaw) @ rotate(X, pitch) @ rotate(Z, roll)) * scale
    )
    if name:
        tag = name
        pivots[tag] = origin
    try:
        yield
    finally:
        matrix, origin, tag = m0, o0, t0


@lru_cache(None)
def faces(width, height):
    k = (np.arange(height - 1)[:, None] * width + np.arange(width - 1)).reshape(-1, 1, 1)
    return (k + np.array([[0, 1, width], [width, 1, width + 1]])).reshape(-1, 3)


def surface(xyz, color, norm=None, mat="matte", uv=None, flip=False, lit=True, shadow=True):
    xyz = np.asarray(xyz, dtype=float)
    h, w, _ = xyz.shape
    vs = point(xyz.reshape(-1, 3))
    if norm is None:
        norm = np.cross(np.gradient(xyz, axis=1), np.gradient(xyz, axis=0))
        if flip:
            norm = -norm
        # At folded tips several vertices coincide. Use the adjacent row's
        # normal instead of normalizing an arbitrarily short cross product.
        for j, k in ((0, 1), (-1, -2)):
            bad = np.linalg.norm(norm[j], axis=1) < 1.0e-7
            norm[j, bad] = norm[k, bad]
    else:
        norm = np.broadcast_to(norm, xyz.shape)
        flip = np.sum(np.cross(np.diff(xyz, axis=1)[:-1], np.diff(xyz, axis=0)[:, :-1]) * norm[:-1, :-1]) < 0
    ns = unit(norm.reshape(-1, 3) @ np.linalg.inv(matrix))
    cs = np.broadcast_to(col(color), xyz.shape).reshape(-1, 3)
    tri = faces(w, h)
    if flip != (np.linalg.det(matrix) < 0):
        tri = tri[:, ::-1]
    if uv is None and mat in ("walnut", "pine", "felt", "twill"):
        raw = xyz.reshape(-1, 3)
        ax = np.argmax(np.mean(np.abs(norm.reshape(-1, 3)), axis=0))
        uv = raw[:, (2, 0) if ax == 1 else (1, 0) if ax == 2 else (1, 2)] / 21
        if mat != "walnut":
            uv = uv[:, ::-1]
    objects.append(
        (tag, mat, vs, ns, cs, tri, None if uv is None else np.asarray(uv).reshape(-1, 2), lit, shadow)
    )


def axes(n):
    n = unit(np.asarray(n, dtype=float))
    x = unit(np.cross(X if abs(n[0]) < 0.7 else Z, n))
    return np.stack((x, n, np.cross(x, n)), axis=1)


def grid(n, m):
    return [u[..., None] for u in np.meshgrid(np.linspace(0, 1, n + 1), np.linspace(0, 1, m + 1))]


def panel(c, w, h, color, mat="matte", up=False, div=(1, 1), uvbox=(0, 0, 1, 1), **kw):
    a, b = grid(*div)
    p = c + (a - 0.5) * w * X + (b - 0.5) * h * (Z if up else -Y)
    u, v0, u1, v1 = uvbox
    uv = np.concatenate((u + (u1 - u) * a, v0 + (v1 - v0) * b), axis=-1)
    surface(p, color, Y if up else Z, mat, uv, **kw)


def box(c, size, color, r=0, mat="matte", seg=2, step=0, **kw):
    half = np.asarray(size) * 0.5
    r = min(r, min(half) * 0.999)
    core = half - r

    def coord(a):
        L = core[a]
        ticks = np.linspace(-L, L, max(2, ceil(2 * L / step) + 1) if step else 2)
        if not r:
            return ticks
        t = np.tan(np.linspace(0, pi / 4, seg + 1)[1:]) * r
        return np.r_[-L - t[::-1], ticks, L + t]

    for i in range(3):
        a, b = (i + 1) % 3, (i + 2) % 3
        u, w = [q[..., None] for q in np.meshgrid(coord(a), coord(b))]
        for side in [-1, 1]:
            p = I[i] * half[i] * side + u * I[a] + w * I[b]
            n = I[i] * side
            if r:
                near = np.clip(p, -core, core)
                n = unit(p - near)
                p = near + n * r
            surface(p + c, color, n, mat, **kw)


def ball(c, r, color, n=16, m=None, mat="matte", warp=None, **kw):
    u, b = grid(n, m or max(6, n // 2))
    a, b = u * TAU, (b - 0.5) * pi
    d = (np.cos(a) * X + np.sin(a) * Z) * np.cos(b) + np.sin(b) * Y
    p = c + d * r
    if warp:
        p = warp(p, d)
    surface(p, color, None if warp else d / r, mat, flip=True, **kw)


def lathe(c, profile, color, mat="matte", n=40, arc=(0, TAU), warp=None, **kw):
    """Profile runs upwards on the outside, down the inside."""
    theta = np.linspace(*arc, n + 1)[None, :, None]
    radial = np.cos(theta) * X + np.sin(theta) * Z
    prof = np.asarray(profile, dtype=float)
    p = radial * prof[:, 0, None, None] + Y * prof[:, 1, None, None]
    tang = unit(np.diff(prof, axis=0))
    tang = np.vstack((tang[0], unit(tang[1:] + tang[:-1]), tang[-1]))
    norm = radial * tang[:, 1, None, None] - Y * tang[:, 0, None, None]
    if warp:
        p = warp(p, theta)
    surface(p + c, color, None if warp else norm, mat, flip=True, **kw)


def cylinder(c, r, h, color, mat="matte", bevel=0, n=32, **kw):
    r2 = r - min(h / 2, r, bevel)
    b = r - r2
    a = h * 0.5
    prof = [(0, -a), (r2 * 0.999, -a), (r2, -a)]
    if b > 0:
        prof.extend([(r2 + b * 0.707, -a + b * 0.293), (r, -a + b)])
    prof.extend([(r, -a + b + 0.0001), (r, a - b - 0.0001)])
    if b > 0:
        prof.extend([(r, a - b), (r2 + b * 0.707, a - b * 0.293)])
    prof.extend([(r2, a), (r2 * 0.999, a), (0, a)])
    lathe(c, prof, color, mat, n, **kw)


def ring(c, r, t, color, mat="matte", n=36, m=7, **kw):
    lathe(c, [(r + t * cos(u), t * sin(u)) for u in np.linspace(-pi, pi, m + 1)], color, mat, n, **kw)


def curve(points, density=5):
    """Catmull-Rom spline, including both endpoints."""
    pts = np.asarray(points, dtype=float)
    p = np.vstack((pts[0], pts, pts[-1]))
    t = np.arange(density)[None, :, None] / density
    a, b, c, d = (p[i : i + len(pts) - 1, None, :] for i in range(4))
    path = b + 0.5 * t * ((c - a) + t * ((2 * a - 5 * b + 4 * c - d) + t * (3 * (b - c) + d - a)))
    return np.vstack((path.reshape(-1, 3), pts[-1]))


def tube(line, radius, color, mat="matte", n=7, smooth=0, **kw):
    pts = curve(line, smooth) if smooth else np.asarray(line)
    tangents = unit(np.gradient(pts, axis=0))
    e = axes(tangents[0])[:, 0]
    along = []
    for t in tangents:
        e = unit(e - np.dot(e, t) * t)
        along.append(e)
    x = np.asarray(along)
    side = np.cross(tangents, x)
    theta = np.linspace(0, TAU, n + 1)[None, :, None]
    d = x[:, None, :] * np.cos(theta) + side[:, None, :] * np.sin(theta)
    radii = np.interp(np.linspace(0, 1, len(pts)), np.linspace(0, 1, np.size(radius)), np.ravel(radius))
    surface(pts[:, None, :] + radii[:, None, None] * d, color, d, mat, **kw)


def ribbon(c, w, h, r, thick, color, mat="matte", n=8, **kw):
    """Raised rounded rectangle moulding in the XY plane."""
    path = []
    for i, (dx, dy) in enumerate(((1, 1), (-1, 1), (-1, -1), (1, -1))):
        for a in np.linspace(i * pi / 2, (i + 1) * pi / 2, n):
            path.append(c + X * (dx * (w / 2 - r) + r * cos(a)) + Y * (dy * (h / 2 - r) + r * sin(a)))
    tube(path + [path[0]], thick, color, mat, **kw)
