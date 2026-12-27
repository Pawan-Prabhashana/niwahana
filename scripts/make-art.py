"""Draws the three pictures that hang in the 3D rooms. Our own simple artwork: hills, a lotus and a moonstone."""
import math, random
import cairocffi as c
import numpy as np
from PIL import Image

OUT = __import__('pathlib').Path(__file__).parent.parent / 'public/house/t'
def paint(name, w, h, draw):
    s = c.ImageSurface(c.FORMAT_ARGB32, w, h); g = c.Context(s); draw(g, w, h)
    a = np.frombuffer(s.get_data(), np.uint8).reshape(h, w, 4)[..., 2::-1].astype(float)
    a += np.random.default_rng(3).normal(0, 3, (h, w, 1))
    Image.fromarray(a.clip(0, 255).astype('uint8')).save(OUT / f'{name}-c.webp', quality=88)
rgb = lambda x: [int(x[i:i + 2], 16) / 255 for i in (1, 3, 5)]
def hills(g, w, h):
    g.set_source_rgb(*rgb('#f3e3c8')); g.paint()
    g.set_source_rgb(*rgb('#e08a4a')); g.arc(w * .66, h * .36, h * .17, 0, 7); g.fill()
    r = random.Random(4)
    for i, k in enumerate(['#d9b98f', '#a9b59a', '#6f9088', '#3f6a6e', '#234a55']):
        y0 = h * (.42 + i * .12); g.move_to(0, h); g.line_to(0, y0)
        p = [r.random() * 6 for _ in range(3)]
        for x in range(0, w + 8, 8):
            t = x / w; g.line_to(x, y0 - h * (.09 - i * .008) * (math.sin(t * 5 + p[0]) + .5 * math.sin(t * 11 + p[1])) + h * .02)
        g.line_to(w, h); g.close_path(); g.set_source_rgb(*rgb(k)); g.fill()
def lotus(g, w, h):
    g.set_source_rgb(*rgb('#e9ede3')); g.paint()
    g.translate(w / 2, h * .62)
    for ring, (n, l, k, lift) in enumerate([(9, .43, '#c96f7f', 1), (7, .36, '#e29aa3', .9), (5, .28, '#f4c9cb', .8)]):
        for i in range(n):
            a = -math.pi * (.06 + .88 * i / (n - 1)); L = h * l
            g.save(); g.rotate(a + math.pi / 2); g.move_to(0, 0)
            g.curve_to(-L * .32, -L * .45, -L * .2, -L * .8, 0, -L); g.curve_to(L * .2, -L * .8, L * .32, -L * .45, 0, 0)
            g.set_source_rgb(*rgb(k)); g.fill_preserve(); g.set_source_rgba(1, 1, 1, .55); g.set_line_width(h * .004); g.stroke(); g.restore()
    g.set_source_rgb(*rgb('#3f6f5c'))
    for dx, s in ((-.24, 1.0), (.22, 1.15), (0, 1.35)):
        g.save(); g.translate(w * dx, h * .13); g.scale(1, .3); g.arc(0, 0, h * .16 * s, 0, 7); g.restore(); g.fill()
def moonstone(g, w, h):
    g.set_source_rgb(*rgb('#f2ecdf')); g.paint(); g.translate(w / 2, h * .9)
    R = min(w * .46, h * .78)
    for r0, r1, n, k in ((1, .84, 26, '#b4633f'), (.8, .66, 18, '#d9a441'), (.62, .46, 14, '#3d5f73'), (.42, .3, 10, '#b4633f')):
        for i in range(n):
            a = -math.pi * (i + .5) / n; m = R * (r0 + r1) / 2; q = math.pi * m / n * .8
            g.save(); g.rotate(a); g.translate(m, 0); g.scale(R * (r0 - r1) / 2, q / 2); g.arc(0, 0, 1, 0, 7); g.restore(); g.set_source_rgb(*rgb(k)); g.fill()
        for q in (r0 + .012, r1 - .012):
            g.arc_negative(0, 0, R * q, 0, -math.pi); g.set_source_rgb(*rgb('#5d5247')); g.set_line_width(R * .006); g.stroke()
    g.set_source_rgb(*rgb('#d9a441')); g.arc_negative(0, 0, R * .24, 0, -math.pi); g.fill()
paint('arta', 768, 500, hills); paint('artb', 512, 640, lotus); paint('artc', 512, 512, moonstone)
