"""Window seat at golden hour. The port side is perpendicular to the seat."""

from math import cos, pi, sin
from random import Random

import numpy as np
from bake import font, illustration
from shape import X, Y, Z, at, ball, box, cylinder, grid, panel, rgb, surface, tube, v


def window():
    # Successive radii of the compound-curved inner shell, shade and gasket.
    def profile(w, h, r, z):
        pts = []
        for i, (u, t) in enumerate([(1, 1), (-1, 1), (-1, -1), (1, -1)]):
            for a in np.linspace(i * pi / 2, (i + 1) * pi / 2, 18):
                pts.append(((w * 0.5 - r) * u + cos(a) * r, (h * 0.5 - r) * t + sin(a) * r, z))
        return pts + [pts[0]]

    def rim(color, *shapes, mat="matte"):
        p = np.array([profile(*s) for s in shapes])
        surface(p, color, mat=mat)

    rim(
        "beb2b6",
        (150, 140, 24, -0.33),
        (42, 42, 10, -0.19),
        (25, 27, 8, -0.02),
        (19.8, 24.1, 6.62, 0.09),
        (18.5, 22.9, 6.36, 0.18),
    )
    rim("524651", (18.51, 22.92, 6.36, 0.18), (18.4, 22.8, 6.28, 0.13), (18.1, 22.6, 6.25, 0.13))
    rim(
        "ebdadd",
        (18.2, 22.63, 6.25, 0.16),
        (17.94, 22.4, 6.06, 0.246),
        (17.45, 21.9, 5.82, 0.296),
        (16.92, 21.34, 5.58, 0.29),
        (16.15, 20.5, 5.21, 0.163),
        (15.44, 19.82, 5, 0.008),
        (14.8, 19.18, 4.8, -0.39),
        (14.35, 18.73, 4.6, -0.85),
        (13.92, 18.24, 4.5, -1.39),
        (13.76, 18.11, 4.44, -1.75),
        mat="polish",
    )
    rim("483843", (13.76, 18.11, 4.44, -1.75), (13.4, 17.78, 4.28, -1.8), (13.2, 17.4, 4.20, -1.86))
    rim("d6bebe", (13.22, 17.45, 4.25, -1.86), (12.97, 17.14, 4.13, -1.92), (12.86, 17.08, 4.04, -2.04))
    tube(profile(14.48, 18.8, 4.67, -0.72), 0.063, "e49468", "polish")
    tube(profile(17.81, 22.21, 5.94, 0.264), 0.042, "fce6d3", "ceramic")
    for x in [-14, 15]:
        box((x, 0, -0.08), (0.085, 66, 0.14), "796f79")


def pocket():
    box((0, 1.3, -9.79), (23.35, 10.1, 1.83), "22213e", 0.88, "felt", 5, step=0.56)
    with at((0, 5.14, -9.36), roll=-0.052, pitch=-0.107):
        box((0, 0, 0), (12.09, 8.13, 0.118), "fcac54", 0.048, "matte", step=0.94)

        def design(d):
            d.rectangle((0, 0, 720, 113), fill="#ffa642")
            d.rectangle((0, 115, 720, 172), fill="#285176")
            d.text((93, 49), "SAFETY ON BOARD", font=font(38), fill="#272644", anchor="lm")
            d.text((689, 50), "A 320", font=font(34, True), fill="#282340", anchor="rm")
            d.polygon(
                [
                    (16, 62),
                    (16, 53),
                    (39, 44),
                    (43, 12),
                    (49, 12),
                    (54, 43),
                    (80, 54),
                    (80, 64),
                    (54, 58),
                    (49, 78),
                    (56, 83),
                    (56, 90),
                    (34, 90),
                    (34, 83),
                    (41, 77),
                    (38, 58),
                ],
                fill="#242742",
            )
            for i in range(4):
                d.rounded_rectangle((23 + i * 174, 193, 176 + i * 174, 390), 14, fill="#cedee0")

        card = illustration("Card", 720, 480, "fbede1", design)
        panel((0, 0, 0.063), 12, 8.04, "ffffff", card, False, (22, 12))
    with at((1.76, 4.3, -9.02), roll=0.048, pitch=-0.099):
        box((0, 0, 0), (14.06, 7.88, 0.2), "f4ead9", 0.076, "matte", step=0.94)
        box((0, 0.04, 0.11), (14.07, 7.86, 0.04), "4d668c", 0.014, "polish", step=0.94)
        box((-6.65, 0.04, 0.15), (0.54, 7.85, 0.09), "77afbe", 0.024, "polish", step=0.94)
        box((0, 3.56, 0.15), (14.08, 0.085, 0.055), "f4ce86", 0.016, "polish")
    u, b = grid(74, 20)
    x = (u - 0.5) * 21.88
    z = -8.82 + 0.89 * np.sin(u * pi) ** 0.54 + 0.24 * b
    y = 1.84 + 5.5 * b - 0.62 * np.sin(u * pi) * b
    p = X * x + Y * y + Z * z
    surface(p, "3e486d", mat="twill")
    tube(p[-1], 0.159, "323956", "twill", 10)
    for line in [p[-1], p[-2]]:
        for k in range(1, len(line) - 1):
            start = line[k] + Z * 0.153 - Y * 0.091
            tube([start, start + (line[k + 1] - line[k]) * 0.54], 0.014, "776b87", n=4, shadow=False)
    box((0, 0.1, -8.04), (23.98, 6.34, 1.47), "464762", 0.68, "matte", 5, step=0.58)
    box((0, 0.184, -7.87), (22.39, 5.58, 1.52), "83829b", 0.71, "matte", 5, step=0.63)
    box((0, 0.426, -7.15), (21.03, 4.05, 0.48), "37364e", 0.235, "polish", step=0.78)
    for side in [-1, 1]:
        x = 11.83 * side
        box((x, 2.76, -9.92), (1.15, 16, 1.9), "636585", 0.55, "matte", 4, step=1.33)
        box((x - side * 0.73, 6.72, -9.33), (1.78, 10.6, 1.78), "363655", 0.8, "felt", 4, step=1.37)
    box((0, 16.43, -10.69), (24.73, 14.71, 1.72), "635e75", 0.78, "matte", step=1.69)


def tray():
    for s in (-1, 1):
        x = s * 10.24
        box((x, -0.42, -6.78), (0.97, 0.48, 3.76), "a8a2af", 0.125, "metal")
        with at((x, -0.39, -5.92), roll=pi / 2):
            cylinder((0, 0, 0), 0.381, 1.93, "7b7485", "metal", 0.081)
            for y in [-0.76, 0.76]:
                cylinder((0, y, 0), 0.408, 0.345, "d3c6c1", "polish", 0.044)
        box((s * 12.18, -1.38, 6.9), (1.84, 2.23, 23.15), "333656", 0.86, "felt", 5, step=1.5)
        box((s * 12.18, -0.32, 5.78), (1.82, 0.28, 20.66), "9390a4", 0.127, "metal", 4, step=1.65)
        box((s * 12.18, -0.064, 7.88), (1.76, 0.52, 15.63), "46455b", 0.249, "polish", 4, step=1.22)
        for z in [-2.39, -1.24]:
            cylinder((s * 12.08, -0.188, z), 0.24, 0.125, "27243b", n=20)
            cylinder((s * 12.08, -0.103, z), 0.157, 0.081, "c8c1b1", "metal", 0.03, 20)
    box((0, -0.471, 0.942), (22.51, 0.679, 13.07), "837e9b", 0.31, "polish", 4, step=1.13)
    box((0, -0.224, 0.954), (22.78, 0.4, 13.26), "e2d6cd", 0.192, "matte", 4, step=1.02)
    box((0, -0.068, 0.956), (22.1, 0.098, 12.68), "8d8594", 0.045, "metal")
    # Single high resolution light receiving surface on the tray.
    panel((0, 0, 0.953), 21.977, 12.557, "d5c9c3", "polish", True, (146, 83))
    box((0, -3.52, 9.6), (24.25, 2.1, 25.53), "353856", 0.93, "felt", 4, step=1.46)


def outside():
    # The swept port wing is below and ahead of the window. Panel lines
    # follow the changing chord. The upturned winglet catches the last light.
    u, t = grid(14, 18)

    def airfoil(s, chord):
        return (
            X * (-14.0 - s * 12.4)
            + Y * (-6.15 + 1.42 * s + 0.22 * np.sin(chord * pi))
            + Z * (-18.2 + s * 4.3 + (6.9 - 4.98 * s) * chord)
        )

    p = airfoil(u, t)
    surface(p, rgb("f7b48a") * (1 - 0.3 * t) + rgb("423977") * (t + 0.3), Y, "silk", lit=False, shadow=False)
    for k in (0.051, 0.59, 0.85, 0.97):
        tube(airfoil(np.linspace(0.03, 1, 15)[:, None], k), 0.022, "a35e6d", n=4, lit=False, shadow=False)
    for k in (0.36, 0.67, 0.88):
        tube(airfoil(k, np.linspace(0.57, 0.98, 6)[:, None]), 0.014, "9b6d83", n=4, lit=False, shadow=False)
    tip = airfoil(1, u) + Y * t**1.44 * 1.98 + X * (-0.9 * t) + Z * (t**1.3) * (1.45 - 1.225 * u)
    surface(tip, rgb("c95962") * (0.62 + 0.38 * t), mat="silk", lit=False, shadow=False)
    tube(tip[:, 0], 0.037, "ffc890", n=5, lit=False, shadow=False)
    # Actual layered cloud shapes. A distant gradient surrounds the fuselage.
    u, t = grid(98, 156)
    h = t * 140 - 89
    z = (u - 0.5) * 182.0
    s = h - 0.48 * z + 1.05
    fade = np.clip((s + 1.8) / 12.0, 0, 1)
    sky = rgb("ff7063") * (1 - fade) + rgb("745bb0") * fade
    sky += rgb("ffbc4d") * np.exp(-(((s - 0.8) / 3.2) ** 2))
    sky += rgb("ffed77") * 0.8 * np.exp(-((s - 1.64) ** 2 + (z + 26) ** 2) / 17.0)
    p = X * -36 + Z * z + Y * h
    surface(p, sky, X, "sky", lit=False, shadow=False)
    rnd = Random(4211)
    for x, shift in [(-33, 0.1), (-29, -0.7), (-26, -2.4), (-23, -4.2)]:
        for j in range(21):
            z = j * 2.74 - 42
            for k in range(4):
                r = rnd.uniform(0.62, 1.86)
                f = z + rnd.uniform(-1.3, 1.24)
                h = 0.48 * f + (x + 36) * 0.13 + shift - 1.8
                c = (x + rnd.random(), h + rnd.uniform(-0.7, 0.7) + 0.87 * sin(z * 0.56), f)
                u, t = grid(10, 6)
                a = u * 2 * pi
                d = (X * np.cos(a) + Z * np.sin(a)) * np.sin(t * pi) + Y * np.cos(t * pi)
                rim = np.clip(d[:, :, 1:2] * 0.71 - d[:, :, 2:3] * 0.4 + 0.29, 0, 1) ** 2
                tint = rgb("674783") if shift < -1.0 else rgb("bc5973")
                color = tint * (1 - rim) + rgb("ffb14b") * rim + rgb("ff4329") * 0.068
                surface(c + d * v(r * 1.17, r * 0.54, r * 1.62), color, d, "sky", lit=False, shadow=False)
    box((-32, -42.9, 0), (90, 1, 175), "4b3875", lit=False, shadow=False)
    ball((-33.1, -9.66, -22.8), (1.55, 1.55, 1.55), "fff6bc", 32, lit=False, shadow=False)


def build():
    tray()
    with at((0, -1.89, 0.26), scale=(1, 0.731, 1)):
        pocket()
    box((20.75, 2, -14.7), (67, 53, 8.68), "2e304b", 0.72, "felt", step=3.0)
    with at((-12.95, 9.61, -2.38), yaw=pi / 2, scale=(1, 1, 0.683)):
        window()
    outside()
    box((28, -9.48, 0), (82, 1.29, 152), "2f2940")
    box((29, 3, 0), (2, 68, 164), "29233c", 0.35, "felt", step=5.0)
    box((22.14, 2.36, -10.1), (19, 30, 3.8), "383454", 0.76, "twill", step=2.5)
    box((29, -0.74, 7), (26, 8, 26), "282a46", 0.76, "felt", step=3.4)

    def warm(p, n, c, ao):
        x, y, z = p.T
        beam = np.exp(-((x + 12.1 - 0.9 * y) ** 2 / 62.0 + (z + 3.55 - 0.076 * x) ** 2 / 54.0))[:, None]
        return c + rgb("ff823a") * (
            beam * 2.07 + np.exp(-((x + 8.6 + 0.81 * y + 0.32 * z) ** 2 / 5.1))[:, None] * 0.7
        ) * (0.13 + 0.87 * ao)

    return dict(
        sky="c4c0ff",
        bounce="e27a89",
        direct=[((-13, 8, -3), "ff9b43", 2.78, 0.073), ((6, 13, -5), "716fae", 0.44, 0.34)],
        ambient=0.793,
        scatter=warm,
    )
