"""Window seat. Porcelain service, a hand-poured rosetta, pastry and ticket."""

from math import cos, pi, sin
from random import Random

import numpy as np
from bake import font, illustration
from props import cup, leafy_pot, saucer, spoon, timber
from shape import TAU, X, Y, Z, at, ball, box, grid, panel, rgb, surface, tube


def latte():
    rnd = Random(40)
    # Each lobe is pulled through the espresso toward the centreline.
    u, s = grid(92, 20)
    a = u * TAU
    r = s * 2.61
    crema = rgb("873106") * (
        0.9 + 0.21 * np.cos(3 * a + np.sin(r * 8)) + 0.18 * np.sin(r * 9 + np.cos(a * 4))
    )
    crema += rgb("f9953f") * (0.17 + 0.45 * s**6 + 0.17 * np.sin(a * 3) * s)
    surface(X * np.cos(a) * r + Y * (3.147 + 0.044 * s**15) + Z * np.sin(a) * r, crema, Y, "polish")
    u, t = grid(5, 22)
    for i in range(8):
        w = 2.1 - 0.155 * i - 0.043 * (i - 3) ** 2
        for sign in (-1, 1):
            # tapered, curved milk petals
            x = sign * (0.01 + w * np.sin(t * pi * 0.55))
            z = 1.30 - i * 0.286 - t * t * (1.81 - i * 0.135) - 0.15 * np.sin(pi * t)
            z += 0.017 * np.cos(24 * t + i)
            thickness = (0.035 + 0.27 * np.sin(t * pi) ** 0.4) * (0.9 + 0.29 * np.sin(t * TAU))
            surface(
                X * x + Y * (3.165 + i * 0.001) + Z * (z - u * thickness), "fff4d3", Y, "polish", shadow=False
            )
    tube(
        [(0, 3.18, 1.88), (0.03, 3.182, 1.34), (-0.04, 3.20, 0.04), (0.002, 3.206, -1.07)],
        (0.005, 0.04, 0.055, 0.087),
        "ffffed",
        "polish",
        7,
        6,
        shadow=False,
    )
    for sgn in [-1, 1]:
        with at((sgn * 0.246, 3.18, -1.37), yaw=0.64 * sgn):
            ball((0, 0, 0), (0.36, 0.042, 0.588), "fff0d0", 24, mat="polish", shadow=False)
    for i in range(41):
        a = rnd.uniform(0, TAU)
        r = rnd.uniform(2.14, 2.5)
        b = rnd.uniform(0.013, 0.054)
        ball(
            (r * cos(a), 3.177, r * sin(a)),
            (b, 0.009, b),
            rnd.choice(["ffdc96", "ffca76", "753308"]),
            6,
            4,
            "polish",
            shadow=False,
        )


def croissant():
    # Overlapping folds follow an arc. Butter-browned raised edges, pale crumb
    # and a little noise in the silhouette, including the two tapered ends.
    rnd = Random(163)

    def band(t, angle, radius):
        a = t * 1.28
        main = np.maximum(0, np.cos(t * pi * 0.5)) ** 0.52
        main *= 1 + 0.09 * np.cos(t * 14) + 0.08 * np.sin(t * 11)
        tube = radius * (0.008 + 1.25 * main)
        p = X * 2.69 * np.sin(a) + Y * (0.236 + main * 0.95) + Z * (-2.35 * np.cos(a) + 0.97)
        p += (X * np.sin(a) - Z * np.cos(a)) * np.cos(angle) * tube * 1.174 + Y * np.sin(angle) * tube * 0.94
        return p

    angle, length = grid(32, 36)
    # The soft centre is visible under the last folded edge.
    surface(band(length * 2 - 1, angle * TAU, 0.89), "d58425", mat="pastry")
    for j in range(-4, 5):
        u, f = grid(54, 16)
        a = u * TAU
        t = (j / 4.55) + (f - 0.5) * 0.297
        t = np.clip(
            t
            + 0.015 * np.cos(a * 5 + j)
            - 0.022 * np.sin(a * 3 + j)
            - 0.096 * np.cos(a)
            + 0.027 * j * np.sin(a * 2.0),
            -1,
            1,
        )
        shape = (
            1
            - 0.165 * (np.abs(f - 0.5) * 2) ** 4
            + 0.023 * np.sin(a * 9 + t * 42)
            - 0.028 * (np.sin(f * 29 + a * 2) ** 8)
            + 0.009 * np.sin(a * 17 + t * 97)
        )
        p = band(t, a, shape)
        tone = (0.5 + 0.5 * np.cos((f - 0.56) * TAU)) ** 0.33
        c = (rgb("c15713") * tone + rgb("ffd999") * (1 - tone)) * (
            0.91
            + 0.19 * np.cos(a * 5 + j * 0.27)
            + 0.17 * np.sin(f * 29 + a * 2)
            + 0.091 * np.sin(a * 29 + f * 69)
        )
        surface(p, c, mat="pastry")
        # Add crisp irregular raised seams above the laminated pastry.
        for row in (2, 13):
            tube(p[row], 0.015, rnd.choice(["ad440c", "df741f", "ffb747"]), "pastry", 4, shadow=False)
    for i in range(60):
        a = rnd.random() * TAU
        r = rnd.uniform(2.32, 3.55)
        b = rnd.uniform(0.027, 0.095)
        ball(
            (r * cos(a), 0.02 + max(0, r - 2.3) * 0.28, r * sin(a)),
            (b, b * 0.83, b * 0.72),
            rnd.choice(["ea992a", "d4781e", "ffc259"]),
            6,
            4,
        )


def docket():
    def design(d):
        ink = "#542d14"

        def line(y, t, s=20):
            d.text((142, y), t, font=font(s, True), fill=ink, anchor="mm")

        d.rounded_rectangle((62, 27, 222, 73), 23, fill=ink)
        d.text((142, 50), "SIDE B", font=font(34), fill="#fff4de", anchor="mm")
        line(105, "espresso bar", 19)
        line(138, "- - - - - - - - -", 17)
        line(180, "1  FLAT WHITE  4.0", 20)
        line(216, "1  CROISSANT   3.0", 20)
        line(261, "- - - - - - - - -", 17)
        line(314, "#027     08:42", 21)
        line(372, "thank you!", 17)

    name = illustration("Ticket", 284, 420, "ffefd9", design)
    panel((0, 0.027, 0), 3.94, 5.82, "ffffff", name, True, (16, 22))
    box((0, 0.012, 0), (3.94, 0.02, 5.82), "e7cc98")


def build():
    timber(45, 28, "955534", "walnut", (0, 0, -2.9), 1.8, 0.216)
    # Leather banquette and oak trim behind the table.
    box((0, -12, -25), (110, 3, 68), "9f6338", 0.45, "walnut", step=6)
    box((0, -10, 12), (150, 1, 115), "452a24", 0.2, "matte")
    box((0, -2.8, -21), (85, 2.2, 10), "114239", 0.85, "felt", step=2.3)
    for i in range(-6, 7):
        box((i * 4.2, 2, -23.5), (4.17, 17, 3.4), "22584b", 1.46, "felt", 3, step=2.7)
    box((0, 9, -24), (90, 1.48, 2.55), "a76d30", 0.27, "walnut", 3)
    box((0, 13, -27), (98, 27, 3.1), "a5643f", 0.7, "walnut", 3)
    for dir in (-1, 1):
        box((dir * 43, 4, -4), (2, 46, 100), "ab704e", 0.4, "walnut", step=4)
        for z in (-7, 9):
            with at((dir * 29, -4, z), yaw=dir * 0.4):
                box((0, 0, 0), (10, 1.6, 10), "976339", 0.62, "walnut", step=1)
                box((0, 4, -5), (10, 9, 1.72), "236053", 0.77, "felt", step=2.8)
        for x in (17, 34):
            with at((x * dir, 9.25, -20.9)):
                leafy_pot(x)
    # Signature pair, set far enough back for access from either side.
    with at((-8.27, 0.012, -7.47), yaw=-0.33, scale=0.829):
        saucer("0e5b55")
        with at((0, 0.21, 0), yaw=0.82):
            cup()
            latte()
        with at((-0.61, 0.283, 2.69), yaw=0.354):
            spoon()
    with at((8.97, 0.04, -8.1), yaw=-0.23):
        box((0, 0, 0), (8.43, 0.08, 7.5), "cd9474", 0.035, "twill")

        def weave(d):
            for i in range(0, 512, 48):
                d.rectangle((0, i, 512, i + 24), fill="#c7a197")
                for j in range(0, 512, 48):
                    if not i:
                        d.rectangle((j, 0, j + 24, 512), fill="#c99789")
                    d.rectangle((j, i, j + 24, i + 24), fill="#a45446")

        napkin = illustration("Napkin", 480, 480, "eee4cd", weave)
        panel((0, 0.043, 0), 8.35, 7.46, "ffffff", napkin, True, (40, 36))
        for x in (4.01, -4.01):
            tube([(x, 0.052, -3.68), (x, 0.052, 3.68)], 0.024, "e1af9b", n=5)
    with at((7.78, 0.116, -7.9), yaw=0.34, scale=0.924):
        with at(scale=1.02):
            saucer("dedad1")
        with at((0.04, 0.337, 0.17), yaw=-0.83, scale=1.05):
            croissant()
    with at((-0.4, 0.015, -8.08), yaw=0.235, scale=0.891):
        docket()
    with at((14.45, 0.02, -5.46)):
        leafy_pot()
    with at((-15.61, 0.015, -9.28), yaw=0.1):
        leafy_pot(43)
    for x, z, a in [
        (2.15, -4.81, 0.29),
        (2.94, -5.17, 1.26),
        (-3.31, -6.6, -0.38),
        (-3.95, -5.66, 1.6),
        (13, -0.137, 0.82),
        (-13, 0.44, 0.14),
    ]:
        with at((x, 0.125, z), yaw=a):
            ball((0, 0, 0), (0.18, 0.146, 0.307), "5b301e", 10, 6, "polish")
            tube(
                [(0, 0.035, -0.28), (0.034, 0.135, -0.127), (0, 0.142, 0.024), (-0.037, 0.095, 0.233)],
                0.022,
                "291918",
                n=5,
                smooth=4,
            )

    # A sunlit window and a little leaf shade outside the field of view.
    def sun(p, n, c, a):
        x, y, z = p.T
        window = x + 0.9 * y + 0.61 * z + 2.1
        lit = 0.55 + 0.45 * np.clip((np.abs((window + 1.7) % 12 - 6) - 0.1) * 1.6, 0, 1)
        return c * lit[:, None]

    return dict(
        sky="ffe6d0",
        bounce="fbc38b",
        direct=[((-8, 10, -5), "fff2d8", 1.42, 0.142), ((7, 11, 4), "d3e8ff", 0.245, 0.38)],
        ambient=0.53,
        scatter=sun,
    )
