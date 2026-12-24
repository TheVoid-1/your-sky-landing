"""Milky Way layer: NASA SVS 4851 Deep Star Maps 2020 (the 4K Milky Way only EXR) to a small grey map.
Usage: python3 milkyway.py milkyway_2020_4k.exr"""
import os, sys
import numpy as np, OpenEXR
from PIL import Image, ImageFilter
ch = OpenEXR.File(sys.argv[1]).channels()
a = np.array(ch['RGB'].pixels if 'RGB' in ch else np.dstack([ch[c].pixels for c in 'RGB'])).astype('f4')
h, w, _ = a.shape
lum = a.reshape(h // 2, 2, w // 2, 2, 3).mean((1, 3)).mean(2)
v = np.clip(lum / np.percentile(lum, 99.7), 0, 1) ** .6
im = Image.fromarray((v * 255).astype('u1')).filter(ImageFilter.MedianFilter(5)).filter(ImageFilter.GaussianBlur(.8))
im.save(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'public', 'data', 'milkyway.webp'), quality=82, method=6)
