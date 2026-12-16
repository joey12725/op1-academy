"""Late-night writing desk. Original CRT pixel art and individually lit city windows."""

from math import pi, sin
from random import Random

import numpy as np
from bake import font, illustration
from props import leafy_pot, paperback, timber
from shape import (
    X,
    Y,
    Z,
    at,
    ball,
    box,
    cylinder,
    grid,
    lathe,
    panel,
    rgb,
    ribbon,
    ring,
    surface,
    tube,
)


def tv():
    box((0, 2.95, -2.28), (6.77, 5.4, 4.1), "c991a6", 0.54, "polish", 4, step=0.55)
    box((0, 2.95, -0.43), (7.2, 5.75, 1.24), "f8d7b9", 0.48, "polish", 5, step=0.29)
    for x in [-2.49, 2.49]:
        box((x, 0.133, -1.54), (0.66, 0.28, 2.64), "443347", 0.107)
    box((-0.56, 3.0, 0.11), (5.41, 4.57, 0.31), "2d1939", 0.15, "polish", 3)
    ribbon((-0.56, 3.0, 0.298), 5.21, 4.38, 0.46, 0.113, "3d2c43")
    u, t = grid(32, 24)
    x = u * 2 - 1
    y = t * 2 - 1
    p = (
        X * (-0.56 + 2.48 * x * (1 - 0.072 * y**8))
        + Y * (3 - 2.071 * y * (1 - 0.088 * x**8))
        + Z * (0.276 + 0.286 * (1 - x * x) * (1 - y * y))
    )

    def design(d):
        rnd = Random(7210)
        for k in range(448):
            d.line((0, k, 540, k), fill=(17 + int(49 * k / 448), 12 + int(k / 24), 39 + int(k / 8.3)))
        for i in range(48):
            x, y = rnd.randrange(55, 480), rnd.randrange(50, 394)
            if 106 < x < 435 and 97 < y < 360:
                continue
            shade = rnd.choice(["#ffa77f", "#ffdb92", "#be89ed"])
            d.rectangle((x - 3, y - 3, x + 3, y + 3), fill=shade)
            if rnd.random() < 0.35:
                d.rectangle((x - 9, y - 1, x + 9, y + 1), fill=shade)
                d.rectangle((x - 1, y - 10, x + 1, y + 10), fill=shade)
        pattern = [
            "  a           a  ",
            "  aa         aa  ",
            "  apa       apa  ",
            "  appaaaaaaappa  ",
            " aaaaaaaaaaaaaaa ",
            " aaaaddaaaaaddaa ",
            "aaaddaadaaadaddaa",
            "apppaaaaadaaaappa",
            "aaaaaaadadadaaaaa",
            " aaaaaaadaaaaaaa ",
            "  aaaaaaaaaaaaa  ",
        ]
        for j, line in enumerate(pattern):
            for i, c in enumerate(line):
                if c == " ":
                    continue
                l, r = 114 + i * 18, 121 + j * 18
                d.rectangle((l, r, l + 17, r + 17), fill={"p": "#ff8f89", "a": "#ffc780", "d": "#5d254d"}[c])
        d.text((270, 356), "after hours", font=font(32, True), anchor="mm", fill="#fba6c6")
        for y in range(0, 448, 6):
            d.line((0, y, 540, y), fill="#401741", width=1)

    screen = illustration("NightChannel", 540, 448, "170d29", design)
    surface(p, "ffffff", mat=screen, uv=np.concatenate((u, t), axis=-1), flip=True, lit=False)
    for i in range(10):
        box((2.6, 1.02 + 0.131 * i, 0.196), (0.74, 0.063, 0.094), "361a3e", 0.03)
    for y in (3.11, 4.31):
        with at((2.6, y, 0.237), pitch=pi / 2):
            cylinder((0, 0, 0), 0.49, 0.24, "2a1e37", "matte", 0.064)
            cylinder((0, 0.17, 0), 0.376, 0.286, "945e75", "polish", 0.053)
            with at((0, 0.315, 0), yaw=y):
                box((0, 0, 0), (0.655, 0.079, 0.106), "ffe4c3", 0.035)
    ball((2.57, 2.52, 0.255), 0.088, "ff6562", 10, lit=False)
    for i in range(12):
        box((-2.47 + 0.387 * i, 5.656, -2.7), (0.157, 0.045, 1.38), "4f3349", 0.02)
    for x in [-1, 1]:
        tube(
            [(0, 5.5, -3.5), (x * 2.12, 7.05, -3.9), (x * 3.45, 8.4, -4.4)],
            (0.058, 0.033),
            "b2a5ae",
            "metal",
            7,
        )
        ball((x * 3.45, 8.4, -4.4), 0.12, "f6a197", 8)


def tape():
    # A transparent window between the printed label and two toothed hubs.
    box((0, 0.295, 0), (5.86, 0.59, 3.673), "f6ab8e", 0.129, "polish", 3, step=0.51)
    box((0, 0.27, 0), (5.9, 0.087, 3.71), "b44951", 0.04, "polish")
    for x in (-2.65, 2.65):
        for z in (-1.55, 1.55):
            cylinder((x, 0.597, z), 0.089, 0.024, "674453", "metal", n=10)
            box((x, 0.616, z), (0.127, 0.021, 0.016), "ffe1c6")
    box((0, 0.59, -0.186), (4.971, 0.052, 2.694), "ffd996", 0.025, "matte", step=0.58)
    for j, tint in enumerate(("ec4a53", "964769", "4b2a54")):
        box((0, 0.62, 0.384 + j * 0.19), (4.98, 0.022, 0.184), tint)
    box((0, 0.623, -0.014), (4.07, 0.068, 1.34), "4c3143", 0.032)
    box((0, 0.66, -0.025), (1.2, 0.025, 0.71), "a66366")

    def label(d):
        d.text((34, 38), "A", font=font(46), fill="#fff3ca", anchor="mm")
        d.text((93, 41), "NIGHT BUS", font=font(38, True), fill="#642940", anchor="lm")
        d.text((614, 41), "C 60", font=font(37), fill="#642940", anchor="rm")

    name = illustration(
        "Bside", 640, 74, "ffd594", lambda d: (d.rectangle((0, 0, 74, 74), fill="#8a2442"), label(d))
    )
    panel((0, 0.626, -1.116), 4.86, 0.55, "fff6ea", name, True, (12, 3))
    for x in [-1.3, 1.3]:
        cylinder((x, 0.673, 0), 0.548, 0.03, "171623", "polish")
        ring((x, 0.7, 0), 0.388, 0.089, "f1dbb5", "polish", 28)
        for a in range(6):
            with at((x, 0.71, 0), yaw=a * pi / 3):
                box((0.31, 0, 0), (0.136, 0.04, 0.099), "ffebcb")
    for x in [-1.6, -0.9, 0.9, 1.6]:
        cylinder((x, 0.59, 1.49), 0.11, 0.034, "311c31", n=10)


def lamp():
    cylinder((0, 0.124, 0), 1.64, 0.22, "8d3822", "metal", 0.092, 44)
    lathe(
        (0, 0, 0),
        [
            (1.55, 0.14),
            (1.6, 0.26),
            (1.56, 0.41),
            (1.42, 0.55),
            (0.58, 0.69),
            (0.42, 0.88),
            (0.31, 1.92),
            (0.32, 2.34),
            (0.61, 2.5),
        ],
        "db662e",
        "polish",
        50,
    )
    ring((0, 0.85, 0), 0.432, 0.072, "ffc166", "metal")
    ball((0, 2.66, 0), (0.84, 0.842, 0.84), "fff3bc", 25, lit=False, shadow=False)
    lathe(
        (0, 0, 0),
        [(0.03, 2.77), (1.16, 2.78), (2.08, 2.78), (2.46, 2.86), (2.47, 2.95)],
        "ffde91",
        "glow",
        64,
        lit=False,
        shadow=False,
    )
    lathe(
        (0, 0, 0),
        [
            (2.445, 2.924),
            (2.477, 3.075),
            (2.385, 3.637),
            (2.143, 4.19),
            (1.717, 4.709),
            (1.119, 5.05),
            (0.57, 5.206),
            (0.05, 5.24),
        ],
        "f77434",
        "polish",
        64,
    )
    ring((0, 3.04, 0), 2.437, 0.081, "ffac50", "metal", 64)
    tube([(0.8, 2.8, 0.98), (0.8, 1.16, 0.98)], 0.023, "d78453", "metal")
    ball((0.8, 1.16, 0.98), 0.158, "ffaf49", mat="metal")


def skyline():
    rnd = Random(22)
    box((0, -12.32, -12.75), (104, 24, 1.27), "42254b")
    box((0, -0.93, -11.98), (98, 1.11, 1.9), "634369", 0.087, "walnut")
    for x in (-21, -5.6, 6.2, 22):
        box((x, 10, -12.6), (0.51, 25, 0.79), "3c2252", 0.062, "polish")
        box((x + 0.22, 10, -12.33), (0.095, 25, 0.51), "8165a4", 0.043, "polish")
    for i in range(2):
        for k in range(-8, 9):
            x = k * 4.917 + rnd.random()
            top = rnd.uniform(-5, 6) + i * 3.7
            depth = -18.3 - i * 8.37 + rnd.random() * 1.82
            w = rnd.uniform(3.35, 5.29)
            with at((x, top, depth)):
                box(
                    (0, -11, 0),
                    (w, 22, w * 0.711),
                    rnd.choice(["201d42", "341d49", "1e1c39", "573470"]),
                    lit=False,
                    shadow=False,
                )
                front = w * 0.356 + 0.01
                for j in range(9):
                    for k in range(4):
                        if rnd.random() < 0.44:
                            panel(
                                ((k - 1.5) * w * 0.21, -0.83 - j * 1.09, front),
                                w * 0.12,
                                0.476,
                                rnd.choice(["ffb974", "da658a", "96508f", "645092", "eb627c", "b888cf"]),
                                "glow",
                                lit=False,
                                shadow=False,
                            )
                if rnd.random() < 0.33:
                    tube([(0, 0, 0), (0, 3.4, 0)], 0.067, "4d3175", n=4, lit=False, shadow=False)
                    ball((0, 3.4, 0), 0.136, "ff4267", 8, 5, lit=False, shadow=False)
    # Twisted cord along the sill, with a single glowing bulb at each loop.
    x = np.linspace(-24, 24, 75)
    line = [(xi, 0.921 + 0.022 * (xi % 12 - 6) ** 2, -11.305 + 0.095 * sin(xi * 0.73)) for xi in x]
    tube(line, 0.035, "22122e", n=5)
    for i, p in enumerate(line):
        if i % 3 == 0:
            ball(p, 0.195, "ffc179", 12, 8, "glow", lit=False, shadow=False)
    box((0, 0, -46), (186, 182, 3), "5f408e", mat="sky", lit=False, shadow=False)
    for sign in [-1, 1]:
        box((sign * 42, 2, -8), (2, 80, 94), "40205e")
    box((0, -11, 1), (134, 1, 122), "281c4a")


def build():
    timber(52, 27, "794266", c=(0, 0, 1.8), step=0.263)
    skyline()
    with at((-7.94, 0.17, -6.07), yaw=0.192, pitch=-0.087, scale=0.92):
        tv()
    with at((7.68, 0.033, -7.99), yaw=-0.226):
        paperback((7.35, 0.83, 4.78), "534578")
    with at((7.71, 0.86, -7.96), yaw=-0.135):
        paperback((6.96, 0.742, 4.7), "c57667")
        with at((0.255, 0.745, 0.317), scale=0.827):
            lamp()
        for x in [-2.81, -2.65]:
            box((x, 0.759, 0.024), (0.094, 0.038, 4.68), "ffa264", 0.011, "metal")
    with at((-1.336, 0.029, -6.93), yaw=0.182):
        tape()
    with at((2.96, 0.177, -7.37), yaw=-0.19, scale=0.938):
        with at(pitch=pi / 2):
            cylinder((0, 0, 0), 0.185, 5.05, "f18634", n=6)
            cylinder((0, -2.53, 0), 0.194, 0.583, "f8c386", "metal", 0.037, 16)
            cylinder((0, -3.04, 0), 0.172, 0.498, "ec8e94", "polish", 0.061, 16)
            for i in range(4):
                ring((0, -2.36 - 0.123 * i, 0), 0.197, 0.019, "ae6744", "metal", 20, 4)
            lathe((0, 2.51, 0), [(0.187, 0), (0.049, 0.57), (0.011, 0.685)], "f4c977", n=6)
            lathe((0, 2.51, 0), [(0.067, 0.51), (0.012, 0.706)], "34253b", n=8)
    with at((14.22, 0.02, -7.68), scale=1.23):
        leafy_pot(57)
    with at((-15.33, 0.02, -3.63), scale=1.1):
        leafy_pot(43)
    tube(
        [
            (8.31, 0.17, -8.34),
            (5.29, 0.135, -9.9),
            (4.975, 0.134, -8.19),
            (3.4, 0.124, -9.7),
            (-1.57, 0.144, -10.24),
            (-4.89, 0.385, -9.72),
        ],
        0.066,
        "1e1838",
        n=8,
        smooth=6,
    )

    def glow(p, n, c, a):
        x, y, z = p.T
        light = np.exp(-((x - 7.73) ** 2 + (z + 7.16) ** 2) / 17.0)
        monitor = np.exp(-((x + 7.48) ** 2 + (z + 6.04) ** 2) / 7.0)
        pool = 0.64 * rgb("ff9329") * light[:, None] + 0.38 * rgb("ff5ad4") * monitor[:, None]
        return c * 0.73 + pool * (0.47 + a * 0.53)

    return dict(
        sky="aaa4ff",
        bounce="f66e97",
        direct=[((-9, 6, -8), "9689ff", 0.91, 0.31), ((4, 9, 2), "ffa18a", 0.38, 0.47)],
        lamps=[
            ((7.92, 3.87, -6.99), "ffad58", 52, 1.3),
            ((-7.46, 2.73, -4.54), "ff82ae", 8, 0.73),
            ((0.5, 3.0, -11.41), "ff987e", 19, 1.1),
        ],
        scatter=glow,
        ambient=0.66,
    )
