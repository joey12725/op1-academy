"""Winter studio. A writing ledge over a snowy valley, at blue hour."""

from math import cos, pi, sin
from random import Random

import numpy as np
from props import timber
from shape import (
    TAU,
    X,
    Y,
    Z,
    at,
    ball,
    box,
    cylinder,
    grid,
    lathe,
    rgb,
    ring,
    surface,
    tube,
)


def cocoa():
    red = "c2372d"
    lathe(
        (0, 0, 0),
        [
            (0, 0),
            (1.64, 0),
            (1.76, 0.03),
            (1.84, 0.2),
            (1.9, 0.5),
            (1.91, 2),
            (1.92, 3.72),
            (1.846, 3.8),
            (1.77, 3.73),
            (1.73, 3.2),
            (1.65, 0.4),
        ],
        red,
        "ceramic",
        54,
    )
    ring((0, 3.769, 0), 1.85, 0.119, "fff5d8", "ceramic", 60)
    for y in (0.65, 0.79, 2.93, 3.07):
        ring((0, y, 0), 1.91, 0.031, "ffe6b2", "ceramic", 60, 5)
    for i in range(8):
        with at(yaw=i * pi / 4):
            for j in range(6):
                with at((0, 1.89, 1.897), roll=j * pi / 3):
                    tube([(0, 0, 0.014), (0, 0.677, 0)], 0.035, "fbe7c6", n=5, shadow=False)
                    tube(
                        [(-0.155, 0.52, 0.01), (0, 0.35, 0.016), (0.155, 0.52, 0.01)],
                        0.034,
                        "fbe7c6",
                        n=5,
                        shadow=False,
                    )
    tube(
        [
            (1.844, 3.11, 0),
            (2.45, 3.16, 0),
            (3.15, 2.824, 0),
            (3.24, 1.964, 0),
            (3.03, 1.21, 0),
            (2.57, 0.857, 0),
            (1.84, 0.81, 0),
        ],
        0.237,
        red,
        "ceramic",
        12,
        4,
    )
    cylinder((0, 3.404, 0), 1.798, 0.181, "59302a", "polish", n=48)
    ring((0, 3.496, 0), 1.692, 0.074, "995d3f", "polish", 48)
    for i, (x, z) in enumerate(
        [
            (-0.926, -0.57),
            (-0.91, 0.43),
            (-0.472, 0.99),
            (0.224, -0.18),
            (0.93, 0.71),
            (0.96, -0.47),
            (-0.05, -1.166),
            (0.176, 0.824),
            (-0.378, 0.129),
        ]
    ):
        with at((x, 3.523 + i * 0.026, z), yaw=i * 2.1, roll=i * 0.44):
            cylinder((0, 0, 0), 0.456, 0.74, "ffe8c6", "wool", 0.14, 14)
    with at((-0.9, 3.647, -0.6), pitch=-0.5, roll=0.663):
        cylinder((0, 0.598, 0), 0.25, 2.3, "8f4624", bevel=0.025, n=18)
        ring((0, 1.712, 0), 0.217, 0.045, "bd6530", "matte", 18)
        cylinder((0, 1.754, 0), 0.126, 0.01, "431623", n=14)
    rnd = Random(429)
    for i in range(12):
        a = rnd.random() * TAU
        ball((1.56 * cos(a), 3.52, 1.56 * sin(a)), 0.054, "d39764", 7, 4)


def lantern():
    # A brass storm lantern with an open protective wire cage.
    lathe(
        (0, 0, 0),
        [
            (1.57, 0),
            (1.74, 0.094),
            (1.74, 0.31),
            (1.62, 0.39),
            (1.49, 0.91),
            (1.41, 1.04),
            (1.03, 1.14),
            (0.761, 1.185),
            (0.72, 1.47),
            (0.03, 1.5),
        ],
        "9c5428",
        "metal",
        46,
    )
    for y, r in ((0.26, 1.67), (0.84, 1.5), (1.34, 0.754), (1.45, 1.091)):
        ring((0, y, 0), r, 0.08, "efac5a", "metal")
    for s in [-1, 1]:
        tube(
            [
                (s * 1.134, 0.81, 0),
                (s * 1.73, 1.43, 0),
                (s * 1.779, 2.275, 0),
                (s * 1.547, 4.381, 0),
                (s * 1.307, 5.14, 0),
                (s * 0.59, 5.47, 0),
            ],
            0.167,
            "793720",
            "metal",
            10,
            4,
        )
    lathe(
        (0, 0, 0),
        [
            (0.11, 1.52),
            (0.79, 1.57),
            (1.023, 1.73),
            (1.175, 2.133),
            (1.174, 2.89),
            (0.902, 4.356),
            (0.675, 4.451),
            (0.04, 4.45),
        ],
        "ffb432",
        "glow",
        46,
        lit=False,
        shadow=False,
    )
    for i in range(10):
        with at(yaw=i * pi / 5):
            tube(
                [(0, 1.385, 0.873), (0, 1.68, 1.28), (0, 2.41, 1.341), (0, 4.432, 1.061)],
                0.041,
                "793d1f",
                "metal",
                6,
                4,
                shadow=False,
            )
    for y, r in [(1.61, 1.28), (3.83, 1.177), (4.26, 1.128)]:
        ring((0, y, 0), r, 0.048, "7f461c", "metal")
    lathe(
        (0, 0, 0),
        [
            (0.903, 4.31),
            (1.29, 4.33),
            (1.38, 4.482),
            (1.26, 4.552),
            (1.221, 4.624),
            (0.891, 5.141),
            (0.941, 5.284),
            (1.101, 5.39),
            (1.111, 5.513),
            (0.72, 5.648),
            (0.31, 5.861),
            (0.012, 5.866),
        ],
        "8d391f",
        "metal",
        40,
    )
    ring((0, 5.901, 0), 0.49, 0.059, "744829", "metal", 26)
    wire = [(1.62 * cos(a), 4.88 + 2.23 * sin(a), -0.56 * sin(a)) for a in np.linspace(0, pi, 24)]
    tube(wire, 0.064, "e89757", "metal", 7)


def evergreens():
    rnd = Random(782)
    forest = []

    def pine(x, y, z, h):
        forest.append((x, z, h))
        c = (x, y, z)
        with at(c, yaw=rnd.random() * pi):
            cylinder((0, h * 0.207, 0), h * 0.031, h * 0.7, "443145", n=6, lit=False, shadow=False)
            for j in range(5):
                radius = h * (0.214 - 0.025 * j)
                u, t = grid(17, 3)
                a = u * TAU
                branches = 0.921 + 0.12 * np.cos(a * 7 + j) + 0.071 * np.sin(a * 3 + j)
                base = 0.111 + j * 0.148
                d = X * np.cos(a) + Z * np.sin(a)
                for is_snow in [0, 1]:
                    r = (1.0 - t) ** 1.26 * radius * branches * (1 - is_snow * 0.062)
                    height = (
                        base
                        + t * (0.344 - j * 0.021)
                        + is_snow * 0.042
                        + (0.023 + 0.026 * (1.0 - t)) * np.sin(7 * a + j) * (1.0 - t)
                    ) * h
                    cool = (
                        rgb("6092c3") * (0.31 + t * 1.23) + rgb("dfbcee") * (0.179 + 0.158 * np.sin(a))
                        if is_snow
                        else rgb("153651") * (0.83 + t)
                    )
                    surface(d * r + Y * height, cool, mat="leaves", lit=False, shadow=False)

    u, t = grid(144, 53)
    x = (u - 0.5) * 68
    z = -8.0 - t * 36

    def hill(x, z):
        return (
            -7.55
            + 0.96 * np.sin(x * 0.24 + z * 0.173)
            + np.cos(z * 0.27)
            + 0.23 * np.sin(x * 1.21 + z * 0.32)
            + 2.6 * np.exp(-((x + 1.28) ** 2 + (z + 18.67) ** 2) / 29.0)
        )

    groundX, groundZ = x, z
    height = hill(x, z)
    snow = rgb("7299d9") * (0.69 + np.cos(x * 0.471 - z * 0.188) * 0.18 + np.sin(z * 0.876) * 0.1)
    # A near pine frames each side. The clearing opens toward a distant ridge.
    for k in range(57):
        z = rnd.uniform(-36.1, -21.48)
        x = rnd.uniform(-34, 34)
        pine(x, hill(x, z) - 0.43, z, rnd.uniform(4.1, 13.23))
    for x, y, z, h in [
        (-6, -10, -12.9, 8.84),
        (5.83, -9.2, -14.94, 8.164),
        (2.54, -9, -15.13, 5.1),
        (-4.87, -9.12, -17.64, 6.88),
        (-9.14, -9, -12.39, 8.15),
        (10, -8.641, -10.6, 5.671),
    ]:
        pine(x, hill(x, z) - 0.73, z, h)
    x, z = groundX, groundZ
    for px, pz, h in forest:
        shadow = np.exp(-((x - px) ** 2 + (z - pz) ** 2) / (0.044 * h * h))
        snow *= 1 - 0.57 * shadow
    snow += rgb("ffab58") * 0.83 * np.exp(-((x + 1.29) ** 2 + (z + 16.82) ** 2) / 4.4)
    surface(x * X + Y * height + Z * z, snow, Y, "sky", lit=False, shadow=False)
    # A tiny lodge with snow-capped roof and warm windows below the ledge.
    with at((-1.27, -6.74, -18.61), yaw=0.365, scale=1.135):
        box((0, 0.536, 0), (4.11, 5.01, 2.72), "543544", lit=False, shadow=False)
        for i in [-1, 0, 1]:
            box((1.36 * i, 1.47, 1.376), (0.672, 1.018, 0.083), "ffbd63", lit=False, shadow=False)
            box((1.36 * i, 1.47, 1.44), (0.672, 0.05, 0.082), "482437", lit=False, shadow=False)
            box((1.36 * i, 1.47, 1.44), (0.05, 1.038, 0.082), "482437", lit=False, shadow=False)
        for side in (-1, 1):
            with at((0, 3.05, side * 0.892), pitch=side * 0.538):
                box((0, 0, 0), (4.56, 0.21, 2.117), "392039", lit=False, shadow=False)
                box((0, 0.178, 0), (4.593, 0.34, 2.172), "b7d7ff", 0.138, "matte", 2, lit=False, shadow=False)
        for i in range(9):
            box((0, 0.42 + i * 0.284, 1.374), (4.145, 0.033, 0.027), "352235", lit=False, shadow=False)
        box((1.17, 3.92, 0), (0.537, 1.276, 0.626), "67414c", lit=False, shadow=False)
    for x in range(-51, 52, 7):
        with at((x, -7, -46 + rnd.random() * 3), yaw=rnd.random() * pi):
            h = rnd.uniform(12, 21)
            lathe((0, 0, 0), [(15, 0), (6, h * 0.63), (0, h)], "485583", "sky", 8, lit=False, shadow=False)
            lathe((0, 0, 0), [(7.3, h * 0.59), (0, h + 0.4)], "c8c7fa", "sky", 8, lit=False, shadow=False)
    box((0, 3, -71), (265, 222, 2), "797aaa", lit=False, shadow=False)


def build():
    timber(52, 24, "a06940", "pine", c=(0, 0, 4.936), step=0.24)
    box((0, -1.335, -7.29), (61, 1.236, 0.68), "593029", 0.107, "walnut", step=0.97)
    box((0, -5.764, -7.877), (60, 9.97, 0.71), "422931", 0.17, "matte")
    for sign in (-1, 1):
        box((sign * 18, 2, -5.9), (8.2, 51, 3.71), "703821", 0.33, "pine", step=1.97)
        box((sign * 14.663, 4, -6.27), (5.531, 42, 2.14), "ab7041", 0.229, "walnut", step=1.35)
        for z in (-7.72, -8.79):
            box((sign * 6.419, 12.47, z), (0.39, 26.625, 0.51), "775037", 0.054, "walnut", step=0.73)
        box((sign * 28, 0, 0), (2, 81, 115), "422436", lit=False, shadow=False)
    box((0, -8, 9), (82, 1.2, 38), "342134")
    with at((-9.34, 0.029, -5.528), yaw=-0.314, scale=0.915):
        cocoa()
    with at((8.89, 0.01, -5.49), scale=0.968):
        lantern()
    evergreens()

    def glow(p, n, c, a):
        x, y, z = p.T
        lamp = np.exp(-((x - 8.54) ** 2 + (z + 5.35) ** 2) / 19.0)
        return c * 0.63 + rgb("ff952e") * 0.46 * lamp[:, None]

    return dict(
        sky="a1b3ff",
        bounce="db6d35",
        direct=[((-2, 9, -11), "8baaff", 1.011, 0.38), ((-10, 6, 1), "ff8e3d", 1.56, 0.32)],
        lamps=[((8.54, 3.13, -5.31), "ff9629", 61, 0.84)],
        scatter=glow,
        ambient=0.55,
    )
