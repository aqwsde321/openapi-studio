#!/usr/bin/env python3
"""Joins numbered PNG frames and a durations.json (milliseconds per frame) into one optimized GIF."""
import json, sys
from pathlib import Path
from PIL import Image

frames_dir, target = Path(sys.argv[1]), Path(sys.argv[2])
durations = json.loads((frames_dir / "durations.json").read_text())
files = sorted(frames_dir.glob("*.png"))
images = [Image.open(f).convert("RGB") for f in files]
palette = images[len(images) // 2].quantize(colors=200, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE)
frames = [im.quantize(palette=palette, dither=Image.Dither.NONE) for im in images]
frames[0].save(target, save_all=True, append_images=frames[1:], duration=durations, loop=0, optimize=True, disposal=1)
print(f"{target.name}: {len(frames)} frames, {target.stat().st_size // 1024} KB")
