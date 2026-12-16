from math import cos, pi, sin
from random import Random

import numpy as np
from shape import (
    TAU,
    X,
    Y,
    Z,
    at,
    box,
    cylinder,
    grid,
    lathe,
    panel,
    rgb,
    ring,
    surface,
    tube,
    unit,
)


def timber(w, h, color, mat="walnut", c=(0, 0, 0), depth=1, step=0.27):
    with at(c):
        box((0, -depth * 0.5 - 0.008, 0), (w, depth, h), color, 0.12, mat, step=2)
        panel(
            (0, 0, 0),
            w - 0.2,
            h - 0.2,
            color,
            mat,
            True,
            (int(w / step), int(h / step)),
            (0.04, 0.08, 0.04 + h / 25, 0.08 + w / 25) if mat == "walnut" else (0, 0, w / 36, h / 36),
        )
        # Walnut runs lengthwise across the desk.
        if mat == "walnut":
            from shape import objects

            objects[-1][6][:] = objects[-1][6][:, ::-1].copy()


def cup(dark=False, handle=True):
    glaze = "067574" if dark else "fbf1dd"
    lathe(
        (0, 0, 0),
        [
            (0.002, 0.05),
            (1.41, 0.05),
            (1.5, 0.1),
            (1.53, 0.25),
            (1.81, 0.45),
            (2.15, 0.85),
            (2.46, 1.45),
            (2.64, 2.1),
            (2.73, 2.7),
            (2.75, 3.3),
            (2.724, 3.37),
            (2.66, 3.40),
            (2.61, 3.35),
            (2.59, 3.1),
            (2.54, 2.6),
            (2.3, 1.52),
            (1.32, 0.34),
        ],
        glaze,
        "ceramic",
        64,
    )
    ring((0, 3.366, 0), 2.68, 0.057, "fcf5e9", "ceramic", 64)
    if dark:
        ring((0, 3.20, 0), 2.75, 0.033, "efb971", "metal", 64)
    if handle:
        tube(
            [
                (2.68, 2.81, 0),
                (3.13, 2.91, 0),
                (3.74, 2.89, 0),
                (4.05, 2.57, 0),
                (4.12, 2.09, 0),
                (3.93, 1.58, 0),
                (3.48, 1.15, 0),
                (2.96, 0.88, 0),
                (2.12, 0.86, 0),
            ],
            [0.3, 0.223, 0.21, 0.24, 0.33],
            glaze,
            "ceramic",
            12,
            4,
        )


def saucer(clr="e6d6ba"):
    lathe(
        (0, 0, 0),
        [
            (0, 0),
            (2.65, 0),
            (2.88, 0.07),
            (3.9, 0.3),
            (4.37, 0.49),
            (4.49, 0.61),
            (4.46, 0.69),
            (4.35, 0.73),
            (4, 0.67),
            (3.6, 0.53),
            (2.72, 0.31),
            (2, 0.23),
            (1.6, 0.22),
            (0.9, 0.22),
            (0, 0.22),
        ],
        clr,
        "ceramic",
        72,
    )
    ring((0, 0.692, 0), 4.395, 0.042, "bc762a", "polish", 72)
    ring((0, 0.235, 0), 1.63, 0.03, "a7987e", "ceramic", 60)


def spoon():
    with at((0, 0.36, 0), pitch=0, roll=0.038):
        tube(
            [
                (1.77, 0.13, 0),
                (1.6, 0.15, 0),
                (0.92, 0.12, 0),
                (-0.3, 0.10, 0),
                (-1.8, 0.23, 0),
                (-2.05, 0.26, 0),
            ],
            [0.1, 0.12, 0.096, 0.055, 0.126, 0.034],
            "cec6c5",
            "metal",
            8,
            3,
        )
        u, b = grid(30, 10)
        a = u * TAU
        p = Z * np.cos(a) * b * 0.52 + X * (np.sin(a) * b * 0.82 + 2.28) + Y * (b * b * 0.207 - 0.098)
        surface(p, "e9ddd0", mat="metal", flip=True)
        surface(p - Y * 0.026, "888182", mat="metal")
        path = [(2.28 + sin(t) * 0.82, 0.105, cos(t) * 0.52) for t in np.linspace(0, TAU, 37)]
        tube(path, 0.029, "f5efe3", "metal", 5)


def leaf(start, end, width, shade, axis, fold=0.2, droop=0.26, segments=8, vein=False):
    start, end = np.asarray(start), np.asarray(end)
    d = end - start
    side = unit(np.cross(d, axis))
    mid = unit(np.cross(side, d))
    u, t = grid(4, segments)
    f = u * 2 - 1
    wave = np.sin(t * pi)
    blade = (wave**0.77) * (1.28 - t * 0.58)
    line = start + d * t + mid * wave * droop
    p = line + width * blade * (side * f + mid * fold * abs(f) ** 1.1)
    colors = rgb(shade) * (0.72 + t * 0.35 + (0.16 * f) + wave * 0.1)
    surface(p, colors, mat="leaves", flip=True)
    if vein:
        tube(line[:, 0], (0.026, 0.008), rgb(shade) * 1.36, "leaves", 4, shadow=False)


def sprig(start, end, scale=1, turn=0):
    start = np.asarray(start)
    d = np.asarray(end) - start
    width = unit(np.cross(d, Y))
    tube(
        [start, start + d * 0.35 + Y * 0.14, start + d],
        [0.067 * scale, 0.019 * scale],
        "616332",
        "matte",
        6,
        4,
    )
    for i in range(6):
        for sign in [-1, 1]:
            p = start + d * (0.18 + i * 0.126 + sign * 0.038)
            target = p + d * 0.2 + width * (scale * sign * (1.12 - i * 0.078)) + Y * (0.33 + turn * sign)
            leaf(
                p,
                target,
                scale * (0.58 - i * 0.043),
                ["47854f", "77a64f", "71a761", "3c7651"][(2 * i + sign) % 4],
                Y,
                0.24,
                0.23,
                7,
                True,
            )


def planter(height=3.9, base=2.08, color="c25f42"):
    lathe(
        (0, 0, 0),
        [
            (0.01, 0),
            (0.78 * base, 0),
            (0.83 * base, 0.16),
            (0.93 * base, 0.63 * height),
            (0.99 * base, 0.83 * height),
            (base * 1.05, 0.84 * height),
            (base * 1.06, height * 0.978),
            (base * 1.01, height),
            (0.91 * base, height),
            (0.86 * base, height * 0.93),
            (0.84 * base, 0.5 * height),
        ],
        color,
        "ceramic",
    )
    cylinder((0, height * 0.90, 0), 0.91 * base, 0.05, "372635", n=20)
    return height * 0.95


def leafy_pot(seed=1):
    rnd = Random(seed)
    h = planter()
    for i in range(18):
        a = i * 2.4
        r = rnd.uniform(2.6, 5.35) if i < 12 else rnd.uniform(1.32, 2.75)
        d = X * sin(a) + Z * cos(a)
        p = Y * h + d * r * 0.16
        elev = 9.38 - r * 1.3
        toward = unit(Y * 0.9 + d)
        leaf(
            p,
            p + d * r + Y * (elev - h),
            rnd.uniform(0.5, 1.23),
            rnd.choice(["326650", "679540", "276049", "688437", "438954"]),
            toward,
            0.37,
            1.47,
            9,
            True,
        )


def paperback(size, cover, spine="fff7df"):
    w, h, d = size
    box((0, h * 0.5, 0), (w - 0.14, h - 0.085, d - 0.19), spine, 0.036)
    for y in (0.035, h - 0.035):
        box((0, y, 0), (w, 0.069, d), cover, 0.03)
    box((-w * 0.5, h * 0.5, 0), (0.18, h, d), cover, 0.08)
    for i in range(5):
        box((0, (0.16 + i * 0.14) * h, (d - 0.189) * 0.5), (w - 0.18, 0.009, 0.006), "c1a588")
    return h
