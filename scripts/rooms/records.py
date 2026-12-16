"""A listening booth with a direct-drive turntable and a Japanese-style hi-fi."""

from math import cos, pi, sin
from random import Random

import numpy as np
from bake import font, illustration
from props import timber
from shape import TAU, X, Y, Z, at, box, cylinder, grid, panel, ring, surface, tube


def print_label(d):
    d.ellipse((0, 0, 512, 512), fill="#e5a72a")
    d.pieslice((0, 0, 512, 512), start=0, end=180, fill="#e86739")
    d.ellipse((21, 21, 491, 491), outline="#84352a", width=3)
    d.text((256, 87), "STEREO", anchor="mm", font=font(28, True), fill="#63302d")
    d.text((256, 153), "Side A", anchor="mm", font=font(72), fill="#52202b")
    d.text((256, 351), "LAST TRAIN", anchor="mm", font=font(46), fill="#ffe897")
    for i in range(4):
        d.line((145, 395 + i * 12, 368, 395 + i * 12), fill="#83372d", width=4)
    d.text((86, 253), "45", anchor="mm", font=font(46), fill="#451420")


def record():
    cylinder((0, 0.02, 0), 5.148, 0.078, "110f1a", "polish", 0.025, 112)
    u, t = grid(122, 5)
    a = u * TAU
    r = 1.72 + t * 3.38
    p = X * np.cos(a) * r + Z * np.sin(a) * r + Y * 0.074
    surface(p, "232132", Y, "grooves")
    for r in (2.238, 2.376, 3.128, 3.192, 3.97, 4.029, 4.992, 5.096):
        ring((0, 0.075, 0), r, 0.0136, "302c37", "polish", 84, 4)
    name = illustration("Print", 512, 512, "ffaa5a", print_label)
    uv = np.concatenate((np.cos(a) * t, np.sin(a) * t), axis=2)
    surface(
        X * np.cos(a) * t * 1.87 + Z * np.sin(a) * t * 1.87 + Y * 0.079, "ffffff", Y, name, uv * 0.5 + 0.5
    )
    ring((0, 0.093, 0), 1.863, 0.021, "cf8a38", "matte", 60)
    cylinder((0, 0.143, 0), 0.338, 0.122, "2a1819", "metal", 0.024, 24)
    cylinder((0, 0.262, 0), 0.13, 0.323, "afaebb", "metal", 0.037, 18)


def turntable():
    with at((-5.65, 0, -10.139)):
        box((1.07, 0.655, -0.1), (14.82, 1.12, 11.95), "643926", 0.248, "walnut", 4, step=0.76)
        box((1.07, 1.157, -0.1), (14.68, 0.176, 11.86), "a99177", 0.073, "polish", 3, step=0.437)
        box((1.07, 0.44, -0.1), (14.841, 0.097, 11.952), "381a16", 0.045)
        for i in (-5.26, 7.39):
            for k in (-5.2, 4.97):
                cylinder((i, 0.133, k), 0.55, 0.252, "181318", bevel=0.052, n=12)
        cylinder((0, 1.316, 0), 5.55, 0.173, "231c22", n=84)
        cylinder((0, 1.529, 0), 5.44, 0.35, "594752", "metal", 0.025, 96)
        for i in (1.31, 1.433, 1.625):
            ring((0, i, 0), 5.419, 0.0453, "c8bfad", "metal", 104, 5)
        cylinder((0, 1.718, 0), 5.291, 0.115, "1c1621", "matte", 0.031, 96)
        with at((0, 1.806, 0), name="Spin"):
            record()
        # Gimbal, cueing lever and counterweight.
        for h, r, clr in [
            (1.294, 1.27, "2b2530"),
            (1.57, 1.06, "615857"),
            (1.77, 0.917, "231f27"),
            (1.97, 0.626, "af946b"),
            (2.162, 0.515, "4f4245"),
        ]:
            cylinder((6.63, h, -2.9), r, 0.227, clr, "metal", 0.059, 38)
        tube(
            [(7.33, 1.771, -2.55), (7.31, 2.136, -2.62), (7.45, 2.84, -2.36)], 0.072, "252633", "polish", 7, 2
        )
        with at((6.94, 2.54, -3.94), pitch=pi / 2, yaw=-0.26):
            cylinder((0, 0, 0), 0.45, 1.76, "302834", "polish", 0.056)
            for y in [-0.71, -0.49, 0.28, 0.52, 0.66]:
                ring((0, y, 0), 0.448, 0.035, "a6948e", "metal", 24)
        tube(
            [
                (6.99, 2.54, -4.14),
                (6.61, 2.52, -2.87),
                (5.146, 2.43, 1.88),
                (4.56, 2.409, 2.89),
                (3.551, 2.432, 3.269),
                (2.91, 2.43, 3.29),
            ],
            0.154,
            "dbcdc1",
            "metal",
            12,
            5,
        )
        with at((3.06, 2.425, 3.24), yaw=-0.13):
            box((0, 0, 0), (1.334, 0.242, 0.72), "25222a", 0.068, "polish")
            box((-0.143, -0.208, 0), (0.818, 0.278, 0.647), "bc361c", 0.081)
            box((-0.143, 0.135, 0), (0.812, 0.052, 0.23), "a69485", 0.026)
            tube([(-0.11, -0.31, 0), (-0.41, -0.5, 0)], 0.035, "351519", "metal")
            tube([(0.25, 0.027, 0.32), (0.33, 0.125, 0.67), (0.38, 0.413, 1.02)], 0.062, "f7ca87", "metal")
        # Start switch, speed selector and cue light.
        for i in (5.7, 6.99):
            cylinder((i, 1.292, 4.643), 0.559, 0.136, "463638", bevel=0.04)
            cylinder((i, 1.48, 4.643), 0.46, 0.27, "ddd2bd", "metal", 0.053)
        box((7.02, 1.254, 3.743), (1.01, 0.051, 0.178), "36191d", 0.024)
        box((7.283, 1.294, 3.743), (0.446, 0.041, 0.129), "ff5428", 0.019, lit=False)
        for i in range(12):
            box((7.255, 1.28, 2.941 - i * 0.24), (0.393 if i % 4 else 0.754, 0.057, 0.049), "493040")
        box((6.6, 1.31, 1.47), (0.17, 0.172, 3.09), "271923", 0.039)
        box((6.6, 1.51, 1.78), (0.759, 0.502, 0.416), "c3ad99", 0.064, "metal")


def meter(d):
    d.rectangle((0, 0, 512, 238), fill="#ffcf70")
    for k in range(-22, 23):
        a = k * 0.028
        tone = "#361a20" if k < 11 else "#c12a16"
        r0 = 324 - (35 if k % 5 == 0 else 16)
        d.line(
            (256 + r0 * sin(a), 368 - r0 * cos(a), 256 + 324 * sin(a), 368 - 324 * cos(a)), width=4, fill=tone
        )
    d.arc((-69, 43, 581, 693), 233, 306, fill="#6a3324", width=4)
    d.text((256, 143), "VU", font=font(54), fill="#311a27", anchor="mm")
    d.line((254, 238, 347, 46), fill="#401b18", width=5)


def hifi():
    box((0, 2.4, -3.6), (13.4, 4.65, 6.71), "714231", 0.156, "walnut", step=1.0)
    box((0, 2.39, -0.18), (12.95, 4.22, 0.61), "ba9161", 0.116, "polish", step=0.41)
    name = illustration("Meter", 512, 238, "ffe790", meter)
    for i in (-1, 1):
        x = i * 2.13
        box((x, 3.063, 0.184), (4.2, 2.24, 0.193), "301e1c", 0.09)
        panel((x, 3.07, 0.313), 3.876, 1.89, "ffffff", name, lit=False)
    for i in [-5.43, -4.04, -2.79, -1.53, 0.31, 2.614, 4.82]:
        with at((i, 1.072, 0.24), pitch=pi / 2):
            r = 0.412 if i < 0 else 0.658
            cylinder((0, 0.285, 0), r, 0.69, "966f4c", "metal", 0.048, 24)
            cylinder((0, 0.66, 0), r - 0.025, 0.107, "edc592", "metal", 0.047, 24)
            with at((0, 0.721, 0), yaw=i):
                box((0, 0, -r * 0.64), (0.06, 0.03, 0.157), "37211a")
    for i in range(5):
        box((-5.62, 2.24 + i * 0.338, 0.167), (1.081, 0.084, 0.082), "251c18")


def jackets():
    def cover(d):
        d.text((57, 50), "LAST TRAIN", font=font(93), fill="#ffdb98", anchor="lt")
        d.text((56, 175), "THE NIGHT QUARTET   /   SOUL  45", font=font(29, True), fill="#f4b070")
        for i, color in enumerate(["#dd5135", "#ff915a", "#fcc967", "#fcddaf"]):
            d.ellipse((130 + i * 53, 267 + i * 54, 642 - i * 53, 778 - i * 53), fill=color)
        for i in range(13):
            d.rectangle((0, 473 + i * 24, 768, 473 + i * 24 + 3 + i * 1.5), fill="#1a3038")
        d.rectangle((0, 724, 768, 768), fill="#e05835")
        for x, h in [(0, 370), (41, 271), (100, 467), (166, 533), (582, 536), (658, 422), (720, 326)]:
            d.rectangle((x, h, x + 52, 731), fill="#1a3038")

    art = illustration("Jacket", 768, 768, "1a3038", cover)
    for i, (color, angle) in enumerate((("db7754", -0.3), ("ead8b3", 0.064), ("1f3647", -0.145))):
        with at((8 + i * 0.167, 0.116 + i * 0.236, -8.89), yaw=angle):
            box((0, 0, 0), (8.06, 0.216, 8.06), color, 0.076, "matte", 2, step=1.0)
            if i == 2:
                panel((0, 0.112, 0), 7.98, 7.98, "ffffff", art, True, (31, 31))
            if i == 1:
                cylinder((2.91, 0.011, 0), 3.97, 0.12, "251e20", "polish", 0.04, 66)


def build():
    timber(44, 30, "86452b", c=(0, 0, -3.4), step=0.285)
    turntable()
    jackets()
    with at((9.31, 0.01, -14.85), yaw=-0.178):
        hifi()
    rnd = Random(12)
    for y in (0, 13.9):
        timber(71, 14, "663228", c=(0, y, -25), step=0.94)
        for i in range(114):
            x = i * 0.57 - 33
            h = rnd.uniform(10.6, 12.1)
            box(
                (x, h / 2 + y, -24.5 + rnd.uniform(-0.45, 0.45)),
                (0.486, h, 11.74),
                rnd.choice(
                    [
                        "6b2119",
                        "1d2f38",
                        "c9734d",
                        "a16037",
                        "ebb777",
                        "262f47",
                        "894731",
                        "693045",
                        "613738",
                        "be9a7a",
                    ]
                ),
                0.059,
                seg=1,
            )
    box((0, 14, -33), (120, 66, 2), "642c21")
    for sign in (-1, 1):
        box((sign * 34, 10, 0), (2, 62, 167), "6a3e25", 0.74, "walnut", step=4.0)
    box((0, -18, 1), (134, 1, 170), "392321")
    return dict(
        sky="ffd3aa",
        bounce="ee754e",
        direct=[((-7, 9, -3), "ffcd82", 1.26, 0.18), ((8, 9, 7), "7bcbe9", 0.46, 0.52)],
        lamps=[((5, 6, -8), "ffb343", 32, 1.84), ((-9, 7, -10), "ffd79f", 26, 1.23)],
        ambient=0.54,
    )
