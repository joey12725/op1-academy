"""Streamside cedar platform, a lantern, lotus flowers and three living koi."""

from math import cos, pi, sin
from random import Random

import numpy as np
from props import leaf, timber
from shape import TAU, X, Y, Z, at, ball, box, grid, lathe, panel, rgb, surface, tube


def koi(i):
    u, a = grid(34, 48)
    x = u * 4.04 - 1.95
    ang = a * TAU
    radius = (np.sin(u * pi) ** 0.52) * (0.337 + 0.683 * u)
    direction = np.cos(ang) * Y + np.sin(ang) * Z
    spine = X * x + Y * 0.03 * np.sin(u * pi)
    p = spine + direction * radius
    tint = x + 0.24 * np.sin(ang * 3 + x * 2.0) + 0.097 * np.sin(8 * ang - x)
    # Each fish has different markings which wrap around its body and face.
    ivory, red, ink = rgb("fff6cf"), rgb("fe4a15"), rgb("152c3b")
    if i == 0:
        c = np.where(
            (abs(tint - 0.12) < 0.62) | (abs(tint + 1.43) < 0.39) | (abs(tint - 1.45) < 0.385), red, ivory
        )
    elif i == 1:
        c = np.where(np.sin(ang * 3 + x * 5) > 0.59, ink, np.where(tint > 0.85, ivory, red))
    else:
        c = np.where(
            np.sin(ang * 4 + x * 3.1) > 0.65,
            ivory,
            np.where((abs(tint + 0.16) < 0.6) | (abs(tint - 1.41) < 0.365), rgb("ffbb24"), rgb("fa7022")),
        )
    surface(p, c * (0.766 + 0.234 * np.cos(ang)), mat="fish", lit=False, shadow=False)
    for sign in [-1, 1]:
        # Forked translucent fins with scalloped edges.
        for off, r, sweep in [(-1.64, 0.657, 1.32), (0.92, 0.87, 0.828), (-0.753, 0.401, 0.562)]:
            u, t = grid(9, 8)
            p = (
                X * (off - t * sweep + u * 0.37 * np.sin(pi * t) + u * t * 0.176)
                + Z
                * sign
                * (r * (np.sin(t * pi * 0.61) ** 0.72) * (0.06 + u) + (0.2 if off < 0 else 0.42) * (1 - t))
                + Y * (0.075 * np.sin(t * 6 + u) + 0.056 * u - 0.043)
            )
            clr = (ivory if i == 0 else rgb("ff9541")) * (0.64 + 0.29 * np.sin(u * 13.0) ** 2 + 0.12 * t)
            surface(p, clr, mat="fish", lit=False, shadow=False)
        ball((1.57, 0.192, sign * 0.51), 0.109, "ffd36b", 9, 6, "fish", lit=False, shadow=False)
        ball((1.581, 0.233, sign * 0.549), 0.092, "152237", 8, 5, "fish", lit=False, shadow=False)
        ball((1.63, 0.305, sign * 0.586), 0.029, "ffffe5", 7, 4, "fish", lit=False, shadow=False)
        tube(
            [(2.05, 0.042, sign * 0.11), (2.117, -0.02, sign * 0.17), (2.01, -0.04, sign * 0.331)],
            0.022,
            "ffce89",
            "fish",
            4,
            3,
            lit=False,
            shadow=False,
        )
    tube(
        [(-1.59, 0.296, 0), (-0.65, 0.586, 0), (0.07, 0.772, 0), (0.53, 0.717, 0)],
        (0.035, 0.077, 0.089, 0.018),
        "ffdbb0",
        "fish",
        7,
        4,
        lit=False,
        shadow=False,
    )
    ball((-0.27, -1.328, 0.07), (2.538, 0.10, 0.721), "0c474c", 18, 7, "shade", lit=False, shadow=False)


def lotus(tint="ff6092"):
    for k in range(3):
        count = 11 - k * 2
        for j in range(count):
            with at(yaw=TAU * (j + 0.416 * k) / count, scale=1 - k * 0.17):
                u, t = grid(6, 7)
                f = u * 2 - 1
                p = (
                    X * (f * 0.38 * np.sin(t * pi) ** 0.72)
                    + Y * (0.095 + t**1.93 * (0.53 + 0.653 * k) + np.abs(f) ** 1.8 * 0.14 + 0.072 * k)
                    + Z * (t * (1.19 - 0.169 * k))
                )
                color = rgb(tint) * (t**1.22) + rgb("ffe8dd") * (1.0 - t**1.22)
                surface(p, color * (0.678 + 0.35 * t), mat="petals", lit=False)
    ball((0, 0.372, 0), (0.289, 0.245, 0.29), "ffd047", 14, 9, "petals", lit=False)
    for j in range(13):
        with at(yaw=TAU * j / 13):
            ball((0.262, 0.5, 0.018), (0.059, 0.145, 0.062), "ffcc48", 7, 4, "petals", lit=False)


def pad():
    u, t = grid(27, 5)
    a = (0.18 + 0.93 * u) * TAU
    w = t * (0.937 + 0.041 * np.sin(a * 7) + 0.038 * np.cos(a * 3))
    pos = X * np.cos(a) * w + Z * np.sin(a) * w + Y * (0.018 * np.sin(a * 13) + 0.083 * t**1.82)
    surface(pos, rgb("518329") * (0.73 + 0.37 * t + 0.124 * np.cos(a * 8)), Y, "leaves")
    for k in range(8):
        i = k * 3 + 1
        tube(pos[:, i] + 0.014 * Y, (0.013, 0.004), "9cad4e", "leaves", n=4, shadow=False)
    ball((0, -0.24, 0), (0.981, 0.031, 0.987), "164545", n=17, m=5, mat="shade", lit=False, shadow=False)


def stone_lamp():
    lathe(
        (0, 0, 0),
        [
            (2.8, 0),
            (2.96, 0.42),
            (2.476, 0.997),
            (1.75, 1.39),
            (0.91, 1.58),
            (0.78, 3.68),
            (1.116, 3.96),
            (1.767, 4.139),
            (2.21, 4.57),
        ],
        "879283",
        n=10,
    )
    box((0, 4.716, 0), (4.62, 0.33, 4.62), "8a958a", 0.116)
    for x in (-1.32, 0, 1.32):
        for z in [-1.32, 1.32]:
            box((x, 5.953, z), (0.186 if x == 0 else 0.417, 2.19, 0.417), "584f42", 0.04)
    box((0, 5.941, 0), (2.47, 2.04, 2.373), "ffbc55", 0.13, "glow", lit=False, shadow=False)
    box((0, 7.16, 0), (4.542, 0.534, 4.45), "767964", 0.145)
    with at(yaw=pi * 0.25):
        lathe(
            (0, 0, 0),
            [(4.263, 7.16), (4.51, 7.563), (3.39, 7.749), (1.961, 8.214), (1.149, 8.916), (0.444, 9.621)],
            "5b6658",
            n=4,
        )
    ball((0, 9.6, 0), 0.877, "6b715f", 12, 8)


def petal(p, yaw, tint):
    with at(p, yaw=yaw):
        u, t = grid(5, 5)
        f = u * 2 - 1
        pos = (
            X * (f * 0.156 * np.sin(t * pi) ** 0.42)
            + Z * (t * 0.477 + 0.04 * np.abs(f) * t)
            + Y * (0.026 + 0.085 * f * f + 0.049 * np.sin(4 * t))
        )
        surface(pos, rgb(tint) * (0.79 + 0.34 * t), Y, "petals", shadow=False)


def banks():
    """Two receding banks, an arched footbridge and a grove beyond."""
    rnd = Random(712)
    for j in range(65):
        a = TAU * j / 65
        r = rnd.uniform(1.98, 4.72)
        x = 23.2 * cos(a) + rnd.uniform(-1.0, 1.0)
        z = -9.43 + 16.93 * sin(a)
        if z > -1.71:
            continue
        ball((x, -1.534, z), (r, r * 0.761, r), rnd.choice(["555551", "364733", "75836d", "8a8368"]), 10, 6)
        for k in range(4):
            rr = rnd.uniform(1.14, 2.39)
            ball(
                (x + rnd.uniform(-1.62, 1.73), 0.214 + r * 0.462, z + rnd.uniform(-2.121, 1.34)),
                (rr * 1.15, rr * 0.7, rr),
                rnd.choice(["426730", "88a532", "284928", "597838"]),
                8,
                4,
                "leaves",
            )
    u, t = grid(84, 12)
    a = TAU * u
    distance = 1 + t * 2.92
    rise = Y * (
        np.minimum(t * 24, 1) * (3.1 - 1.42 * np.clip(2.5 * np.sin(a), 0, 1)) - 2.1 + np.sin(a * 9) * t * 1.43
    )
    surface(
        X * np.cos(a) * 24.0 * distance + Z * (np.sin(a) * 17.0 * distance - 10.0) + rise,
        "5c843b",
        mat="leaves",
    )
    # Vermilion footbridge. The rails follow the deck instead of floating.
    with at((-4.2, -0.791, -21.94), yaw=-0.034):

        def pt(x):
            return Y * (3.2 * (1 - (x / 11) ** 2)) + X * x

        for j in range(-11, 12):
            with at(pt(j), roll=-0.0534 * j):
                box((0, 0, 0), (1.011, 0.44, 4.96), "883523", 0.05, seg=1)
        for sign in (-1, 1):
            for i in np.linspace(-10.5, 10.5, 9):
                loc = pt(i) + Z * 2.32 * sign
                box(loc + Y * 1.82, (0.417, 4.56, 0.442), "bf3720", 0.06, seg=1)
                ball(loc + Y * 4.21, 0.356, "334038", 9, 5, "metal")
            for y in (-0.12, 1.33, 3.61):
                tube(
                    [pt(x) + Y * y + Z * 2.353 * sign for x in np.linspace(-11.1, 11.1, 32)],
                    0.227 if y < 2 else 0.187,
                    "b9301b" if y < 2 else "4f2521",
                    n=6,
                )
    for row in range(2):
        for i in range(-18, 19):
            x = 3.53 * i
            z = rnd.uniform(-43, -32) - 11.23 * row
            h = rnd.uniform(7, 22)
            box((x, h / 2, z), (0.35, h, 0.42), "39492f", lit=False, shadow=False)
            for k in range(4):
                r = rnd.uniform(3.55, 7.0)
                ball(
                    (x + cos(k) * 2, h - rnd.random() * 4.0, z + sin(k) * 3.0),
                    (r * 0.81, r * 1.36, r * 0.75),
                    rnd.choice(["245045", "376152", "477247", "1c4e40"]),
                    9,
                    5,
                    lit=False,
                    shadow=False,
                )
    for sign in (-1, 1):
        with at((28 * sign, 0.055, -13.0), yaw=pi * 0.5):
            for i in range(-12, 13):
                x = i * 2.12
                h = rnd.uniform(11.21, 21.24)
                box((x, h / 2, 0), (0.386, h, 0.448), "375536", lit=False, shadow=False)
                for k in range(3):
                    ball(
                        (x + sin(k) * 3, h - rnd.random() * 6.0, cos(k) * 2.5),
                        (3.98, 5.0, 3.55),
                        rnd.choice(["356048", "203d38", "628852"]),
                        9,
                        5,
                        lit=False,
                        shadow=False,
                    )


def build():
    rnd = Random(89)
    # Real planks end at the water and turn down at either side of the dock.
    for i in range(7):
        z = -4.66 + i * 3.07
        timber(
            33,
            3.0,
            rnd.choice(["b57a43", "c58552", "b7794e"]),
            "walnut",
            c=(0, 0, z + 1.495),
            depth=0.78,
            step=0.225,
        )
        for x in (-11.21, 11.21):
            for pos in (0.51, 2.456):
                ball((x, -0.01, z + pos), (0.067, 0.024, 0.067), "6a4024", 9, 4, "metal")
    for s in (-1, 1):
        box((s * 11.27, -3.315, 7.0), (2.41, 5.481, 24.3), "472f1e", 0.14, "walnut")
    for i in range(39):
        x = rnd.choice([-1, 1]) * rnd.uniform(9.9, 14.8)
        z = rnd.uniform(-4.33, 6.23)
        petal((x, 0.012, z), rnd.random() * TAU, rnd.choice(["ff8eb3", "ffc5d1", "fff0e6"]))
    for i in range(10):
        petal((rnd.uniform(-11, 11), 0.012, rnd.choice([-4.21, 3.99, 5.348])), rnd.random() * TAU, "ffcddd")
    banks()
    # The surface is rendered *over* the fish and riverbed, under the lilies.
    panel((0, -1.648, -3.0), 160, 148, "239b99", "water", True, lit=False, shadow=False)
    for i in range(3):
        with at((0, -2.575 - i * 0.112, -11.29), scale=[1, 0.95, 0.86][i], name="Koi" + chr(65 + i)):
            koi(i)
    u, t = grid(90, 56)
    x = (u - 0.5) * 92
    z = (t - 0.66) * 84.0
    r = np.cos(x * 1.314 + z) * 0.039 + np.cos(z * 0.561) * 0.17 + np.sin(x * 0.51) * 0.127
    glow = np.exp(-((x + 1.46) ** 2 + (z + 11.24) ** 2) / 49.0)
    bottom = rgb("103641") * (1 + r * 1.38) + rgb("196966") * glow
    surface(x * X + Y * (-4.605 + r) + Z * z, bottom, Y, "matte", lit=False, shadow=False)
    for i in range(59):
        x = rnd.uniform(-22, 22)
        z = rnd.uniform(-22, -5)
        r = rnd.uniform(0.4, 1.29)
        ball(
            (x, -4.516, z),
            (r, 0.27, r * 0.672),
            rnd.choice(["135456", "125a58", "206a65", "10444e"]),
            10,
            4,
            lit=False,
            shadow=False,
        )
    for x, z, scale in [
        (-10.76, -8.29, 1.154),
        (10.34, -12.42, 1.49),
        (3.8, -17, 0.83),
        (-5.66, -17.45, 0.99),
    ]:
        for i in range(8):
            a = i * 2.21
            r = scale * (1.89 + rnd.random() * 0.94)
            with at(
                (x + r * cos(a), -1.611 + i * 0.028, z + r * sin(a)),
                yaw=a * 1.6,
                scale=scale * rnd.uniform(0.697, 1.19),
            ):
                pad()
        with at((x, -1.62, z), yaw=x * 0.272, scale=scale):
            lotus()
        with at((x + 1.941 * scale, -1.571, z + 0.981 * scale), scale=0.55 * scale):
            lotus("ff94ab")
    for k in range(3):
        for j in range(10):
            r = rnd.uniform(1.51, 4.673)
            x, z = (k - 1) * rnd.uniform(15.4, 20.0), rnd.uniform(-28, -8)
            if k == 1:
                x, z = rnd.uniform(-23, 23), rnd.uniform(-29, -23)
            ball(
                (x, -2.084, z),
                (r, r * 0.712, r * 0.885),
                rnd.choice(["78675b", "5f6452", "6c807d", "59757a"]),
                11,
                6,
            )
    with at((12.83, -1.5, -17.79), yaw=-0.42, scale=0.794):
        stone_lamp()
    for i in [-1, 1]:
        for j in range(26):
            x = rnd.uniform(13, 17.5) * i
            z = rnd.uniform(-24.0, -9.5)
            leaf(
                (x, -1.5, z),
                (x + rnd.uniform(-3, 3), rnd.uniform(1.46, 5.57), z + rnd.uniform(-2, 3)),
                0.53,
                rnd.choice(["a2ac3c", "549447", "50751f"]),
                Y,
                0.27,
                1.45,
            )
    # Cherry branch leans in from the bank.
    tube(
        [
            (-21, -1, -16),
            (-19.5, 3, -16.34),
            (-16.5, 4, -14.68),
            (-14, 4.91, -11.05),
            (-12.3, 5.04, -9.35),
            (-10.62, 4.86, -8.72),
        ],
        (0.72, 0.422, 0.169, 0.036),
        "412826",
        "matte",
        9,
        4,
    )
    for k in range(9):
        x, z = -16.4 + k * 0.71, -14.23 + k * 0.639
        tip = (x + rnd.uniform(-1.8, 1.95), 4.67 + rnd.uniform(-1.0, 0.12), z + rnd.uniform(1.51, 3.97))
        tube([(x, 4.57, z), tip], (0.161, 0.039), "48282c")
        for j in range(4):
            with at(
                (
                    tip[0] + rnd.random() * 0.66,
                    tip[1] + rnd.uniform(-0.4, 0.4),
                    tip[2] + rnd.uniform(-1.0, 0.23),
                ),
                yaw=rnd.random() * pi,
                pitch=rnd.uniform(0.05, 0.68),
                scale=rnd.uniform(0.81, 1.57),
            ):
                for t in range(5):
                    petal((0, 0, 0), TAU * t / 5, rnd.choice(["ffccd6", "ff98bd", "fff1de", "ffa5c2"]))
                ball((0, 0.073, 0), 0.085, "fbb22f", 6, 3)
    box((0, -11, 0), (196, 1, 210), "154450", lit=False, shadow=False)
    box((0, 4, -66), (240, 195, 1.5), "abc9b8", lit=False, shadow=False)

    def sunlight(p, n, c, a):
        x, y, z = p.T
        pattern = (
            np.cos(x * 1.37 + z * 0.96)
            + np.sin(z * 1.442)
            + 0.73 * np.sin(x * 2.13 + z * 0.53)
            + np.cos((x + z) * 0.77)
        )
        shadow = 1.0 - np.clip((np.abs(x) - 3.0) / 9, 0, 1) * np.clip(0.48 + pattern * 0.32, 0, 0.59)
        return c * shadow[:, None]

    return dict(
        sky="e2faef",
        bounce="e59968",
        direct=[((6, 10, -4), "fff6cc", 1.67, 0.145), ((-7, 8, 4), "c8f2ff", 0.373, 0.428)],
        ambient=0.51,
        scatter=sunlight,
    )
