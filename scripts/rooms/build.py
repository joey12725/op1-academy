"""Run from the checkout root. One process per room keeps bakes independent."""

import argparse
import importlib
import subprocess
import sys

parser = argparse.ArgumentParser()
rooms = ["cafe", "flight", "garden", "cabin", "records", "desk"]
parser.add_argument("place", choices=["all", *rooms])
parser.add_argument("--quality", type=float, default=1.0)
options = parser.parse_args()
if options.place == "all":
    for room in rooms:
        subprocess.run([sys.executable, __file__, room, "--quality", str(options.quality)], check=True)
else:
    from bake import bake

    bake(options.place, quality=options.quality, **importlib.import_module(options.place).build())
