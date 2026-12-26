"""Draw ResPlan homes as many styles of floor plan picture, with a matching label map.
Usage: python render.py <ResPlan.pkl> <split.json> <out_dir> [set names]"""
import json, pickle, sys
from multiprocessing import Pool
import cv2, numpy as np
S = 192
CLASSES = ['outside', 'wall', 'door', 'window', 'living', 'bedroom', 'bathroom', 'kitchen', 'balcony']
ROOMS = {'living': 4, 'bedroom': 5, 'bathroom': 6, 'kitchen': 7, 'balcony': 8}
WORDS = {'living': ['LIVING', 'HALL', 'Living', 'LIVING ROOM', 'DINING'], 'bedroom': ['BED', 'BED ROOM', 'Bedroom', 'B.R', 'BED 1', 'BED 2'],
         'bathroom': ['BATH', 'WC', 'Toilet', 'T&B'], 'kitchen': ['KITCHEN', 'Kitchen', 'KIT', 'PANTRY'], 'balcony': ['BAL', 'VERANDA', 'Balcony']}
def polys(g):
    if g is None or g.is_empty: return []
    gs = g.geoms if hasattr(g, 'geoms') else [g]
    return [p for p in gs if p.geom_type == 'Polygon' and p.area > 1]
def draw(plan, r, fixtures=None, warp=True):
    big = 2 * S
    walls = polys(plan['wall']); rooms = [(k, p) for k in ROOMS for p in polys(plan.get(k))]
    if not walls or not rooms: return None
    b = np.array([p.bounds for p in walls] + [p.bounds for _, p in rooms]); x0, y0, x1, y1 = b[:, 0].min(), b[:, 1].min(), b[:, 2].max(), b[:, 3].max()
    m = r.uniform(.05, .16) * big; sc = (big - 2 * m) / max(x1 - x0, y1 - y0)
    ox, oy = (big - sc * (x1 - x0)) / 2, (big - sc * (y1 - y0)) / 2
    flip, rot = r.random() < .5, int(r.integers(4))
    def pt(c):
        c = np.asarray(c)[:, :2]; q = np.stack([(c[:, 0] - x0) * sc + ox, (c[:, 1] - y0) * sc + oy], 1)
        if flip: q[:, 0] = big - q[:, 0]
        for _ in range(rot): q = np.stack([big - q[:, 1], q[:, 0]], 1)
        return q
    def rings(p): return [np.round(pt(p.exterior.coords)).astype(np.int32)] + [np.round(pt(i.coords)).astype(np.int32) for i in p.interiors]
    paper = int(r.integers(205, 256)); ink = int(r.integers(0, 95)); im = np.full((big, big), paper, np.uint8); lab = np.zeros((big, big), np.uint8)
    tint = r.random() < .25
    for k, p in rooms:
        cv2.fillPoly(lab, rings(p), ROOMS[k])
        if tint: cv2.fillPoly(im, rings(p), int(r.integers(max(ink + 90, 165), 254)))
    th = int(r.integers(1, 4)); style = r.choice(3, p=[.55, .3, .15])  # solid walls, outlined walls, grey walls with outline
    for p in walls:
        q = rings(p); cv2.fillPoly(lab, q, 1)
        if style == 0: cv2.fillPoly(im, q, ink)
        else:
            if style == 2: cv2.fillPoly(im, q, int((ink + paper) / 2))
            else: cv2.fillPoly(im, q, paper)
            cv2.polylines(im, q, True, ink, th, cv2.LINE_AA)
    for k, c in (('door', 2), ('front_door', 2), ('window', 3)):
        for p in polys(plan.get(k)):
            q = rings(p); cv2.fillPoly(lab, q, c); cv2.fillPoly(im, q, paper)
            box = cv2.minAreaRect(q[0].astype(np.float32)); pts = cv2.boxPoints(box); w, h = box[1]
            if c == 3:
                cv2.polylines(im, q, True, ink, 1, cv2.LINE_AA)
                a, bb = ((pts[0] + pts[1]) / 2, (pts[2] + pts[3]) / 2) if np.linalg.norm(pts[0] - pts[1]) < np.linalg.norm(pts[1] - pts[2]) else ((pts[1] + pts[2]) / 2, (pts[3] + pts[0]) / 2)
                cv2.line(im, tuple(int(v) for v in a), tuple(int(v) for v in bb), ink, 1, cv2.LINE_AA)
            elif r.random() < .75:  # a swinging door
                L = max(w, h); hinge = pts[int(r.integers(4))]; a0 = int(r.integers(4)) * 90
                cv2.ellipse(im, tuple(int(v) for v in hinge), (int(L), int(L)), 0, a0, a0 + 90, ink, 1, cv2.LINE_AA)
    show = (r.random() < .8) if fixtures is None else fixtures
    words = (r.random() < .65) if fixtures is None else fixtures
    for k, p in rooms:
        q = rings(p)[0]; x, y, w, h = cv2.boundingRect(q); c = p.representative_point(); cx, cy = pt([(c.x, c.y)])[0]; u = sc * plan['wall_depth']
        if show and w > 5 * u and h > 5 * u:
            g = int(min(255, ink + r.integers(0, 60)))
            def rect(ax, ay, bw, bh): cv2.rectangle(im, (int(ax), int(ay)), (int(ax + bw), int(ay + bh)), g, 1, cv2.LINE_AA)
            sx, sy = x + 1.5 * u, y + 1.5 * u
            if k == 'bedroom': rect(sx, sy, w * .45, h * .5); rect(sx + w * .04, sy + h * .04, w * .15, h * .1); rect(sx + w * .25, sy + h * .04, w * .15, h * .1)
            elif k == 'bathroom':
                cv2.ellipse(im, (int(x + w * .3), int(y + h * .35)), (max(2, int(w * .1)), max(2, int(h * .15))), 0, 0, 360, g, 1, cv2.LINE_AA); rect(x + w * .6, y + h * .15, w * .22, h * .2); cv2.circle(im, (int(x + w * .71), int(y + h * .25)), max(1, int(min(w, h) * .06)), g, 1, cv2.LINE_AA)
            elif k == 'kitchen':
                rect(sx, sy, w * .75, h * .22)
                for i in (0, 1): cv2.circle(im, (int(sx + w * (.12 + .14 * i)), int(sy + h * .11)), max(1, int(min(w, h) * .05)), g, 1, cv2.LINE_AA)
            elif k == 'living': rect(sx, y + h * .4, w * .14, h * .35); rect(x + w * .4, y + h * .45, w * .2, h * .15)
        if words and w > 6 * u: cv2.putText(im, str(r.choice(WORDS[k])), (int(cx - w * .25), int(cy + 4)), cv2.FONT_HERSHEY_SIMPLEX, float(r.uniform(.3, .5)), ink, 1, cv2.LINE_AA)
    if r.random() < .3:  # a dimension line outside the walls
        y = int(big * r.uniform(.01, .04)); cv2.line(im, (int(m), y), (int(big - m), y), ink, 1)
    if warp:
        j = big * r.uniform(0, .05); src = np.float32([[0, 0], [big, 0], [big, big], [0, big]]); dst = src + r.uniform(-j, j, (4, 2)).astype(np.float32)
        A = cv2.getRotationMatrix2D((big / 2, big / 2), float(r.normal(0, 2)), float(r.uniform(.88, 1.02))); H = np.vstack([A, [0, 0, 1]]) @ cv2.getPerspectiveTransform(src, dst)
        im = cv2.warpPerspective(im, H, (big, big), borderValue=paper); lab = cv2.warpPerspective(lab, H, (big, big), flags=cv2.INTER_NEAREST, borderValue=0)
        if r.random() < .45:  # hand wobble
            n = 7; dx, dy = [cv2.resize(r.normal(0, 1, (n, n)).astype(np.float32), (big, big), interpolation=cv2.INTER_CUBIC) * r.uniform(.5, 2.5) for _ in 'xy']
            gx, gy = np.meshgrid(np.arange(big, dtype=np.float32), np.arange(big, dtype=np.float32))
            im = cv2.remap(im, gx + dx, gy + dy, cv2.INTER_LINEAR, borderValue=paper); lab = cv2.remap(lab, gx + dx, gy + dy, cv2.INTER_NEAREST, borderValue=0)
        if r.random() < .55:  # uneven light and camera noise
            g = cv2.resize(r.uniform(.68, 1.05, (3, 3)).astype(np.float32), (big, big), interpolation=cv2.INTER_CUBIC); im = np.clip(im * g + r.normal(0, r.uniform(1, 9), im.shape), 0, 255).astype(np.uint8)
        if r.random() < .4: im = cv2.GaussianBlur(im, (0, 0), float(r.uniform(.4, 1.5)))
    im = cv2.resize(im, (S, S), interpolation=cv2.INTER_AREA)
    # keep thin walls, doors and windows when shrinking the label map
    lo = lab[::2, ::2].copy()
    for dy, dx in ((0, 1), (1, 0), (1, 1)):
        t = lab[dy::2, dx::2]; keep = (t >= 1) & (t <= 3) & ~((lo >= 1) & (lo <= 3)); lo[keep] = t[keep]
    return im, lo
FONTS = [cv2.FONT_HERSHEY_SIMPLEX, cv2.FONT_HERSHEY_DUPLEX, cv2.FONT_HERSHEY_COMPLEX, cv2.FONT_HERSHEY_TRIPLEX, cv2.FONT_HERSHEY_COMPLEX_SMALL]
def draw_varied(plan, r):
    """Much less regular pictures: small houses on a page, furniture anywhere, real door swings, desk around the paper, strong shadows."""
    big = 2 * S
    walls = polys(plan['wall']); rooms = [(k, p) for k in ROOMS for p in polys(plan.get(k))]
    if not walls or not rooms: return None
    b = np.array([p.bounds for p in walls] + [p.bounds for _, p in rooms]); x0, y0, x1, y1 = b[:, 0].min(), b[:, 1].min(), b[:, 2].max(), b[:, 3].max()
    m = r.uniform(.03, .24) * big; sc = (big - 2 * m) / max(x1 - x0, y1 - y0)
    fx, fy = big - 2 * m - sc * (x1 - x0), big - 2 * m - sc * (y1 - y0); ox, oy = m + fx * r.uniform(.2, .8) + r.uniform(-.4, .4) * m, m + fy * r.uniform(.2, .8) + r.uniform(-.4, .4) * m
    flip, rot = r.random() < .5, int(r.integers(4))
    def pt(c):
        c = np.asarray(c)[:, :2]; q = np.stack([(c[:, 0] - x0) * sc + ox, (c[:, 1] - y0) * sc + oy], 1)
        if flip: q[:, 0] = big - q[:, 0]
        for _ in range(rot): q = np.stack([big - q[:, 1], q[:, 0]], 1)
        return q
    def rings(p): return [np.round(pt(p.exterior.coords)).astype(np.int32)] + [np.round(pt(i.coords)).astype(np.int32) for i in p.interiors]
    I = lambda v: tuple(int(round(float(q))) for q in v)
    paper = int(r.integers(190, 256)); ink = int(r.integers(0, 110)); im = np.full((big, big), paper, np.uint8); lab = np.zeros((big, big), np.uint8)
    tint = r.random() < .3; lw = int(r.integers(1, 3)); u = sc * plan['wall_depth']
    for k, p in rooms:
        q = rings(p); cv2.fillPoly(lab, q, ROOMS[k])
        if tint: cv2.fillPoly(im, q, int(r.integers(max(ink + 80, 150), 256)))
        if r.random() < .08:  # tiles
            t = np.full_like(im, 255); g = int(r.integers(8, 18)); t[::g] = 170; t[:, ::g] = 170; mask = np.zeros_like(im); cv2.fillPoly(mask, q, 1); im = np.where((mask > 0) & (t < 255), np.minimum(im, t), im).astype(np.uint8)
    style = r.choice(3, p=[.65, .22, .13]); th = int(r.integers(1, 4))
    for p in walls:
        q = rings(p); cv2.fillPoly(lab, q, 1); cv2.fillPoly(im, q, [ink, paper, int((ink + paper) / 2)][style])
        if style: cv2.polylines(im, q, True, ink, th, cv2.LINE_AA)
    leaf, arc, lines = r.random() < .75, r.random() < .8, int(r.integers(1, 4)); dg = int(min(170, ink + r.integers(0, 70)))
    for k, c in (('door', 2), ('front_door', 2), ('window', 3)):
        for p in polys(plan.get(k)):
            q = rings(p); cv2.fillPoly(lab, q, c); cv2.fillPoly(im, q, paper)
            pts = cv2.boxPoints(cv2.minAreaRect(q[0].astype(np.float32))); e = [pts[1] - pts[0], pts[2] - pts[1]]
            if np.linalg.norm(e[0]) >= np.linalg.norm(e[1]): along, across, base = e[0], e[1], pts[0]
            else: along, across, base = e[1], e[0], pts[1]
            if c == 3:
                for v in np.linspace(0, 1, lines + 1 if lines > 1 else 3): cv2.line(im, I(base + across * v * (1 if np.array_equal(base, pts[0]) else -1)), I(base + across * v * (1 if np.array_equal(base, pts[0]) else -1) + along), ink, 1, cv2.LINE_AA)
            elif r.random() < .9:
                L = float(np.linalg.norm(along)); mid = pts.mean(0); d = along / (L + 1e-6); n = np.array([-d[1], d[0]]) * r.choice([-1, 1]); s = r.choice([-1, 1]); h = mid - d * s * L / 2
                if leaf: cv2.line(im, I(h), I(h + n * L), dg, lw, cv2.LINE_AA)
                if arc: a = np.linspace(0, np.pi / 2, 9); cv2.polylines(im, [np.round(h + L * (np.cos(a)[:, None] * d * s + np.sin(a)[:, None] * n)).astype(np.int32)], False, dg, 1, cv2.LINE_AA)
    amount = r.choice([0, .5, .9], p=[.2, .3, .5]); words = r.random() < .7; font = FONTS[int(r.integers(len(FONTS)))]; fs = float(r.uniform(.25, .5)) * (big - 2 * m) / big * 1.2; dims = r.random() < .25
    for k, p in rooms:
        x, y, w, h = cv2.boundingRect(rings(p)[0]); g = int(min(200, ink + r.integers(0, 90))); mask = None
        if w < 4 * u or h < 4 * u: continue
        def box(bw, bh, corner=True):
            """A rectangle against a random wall or corner, or anywhere, kept inside the room."""
            bw, bh = min(bw, w * .8), min(bh, h * .8); px = [x + u, x + w - u - bw, x + r.uniform(.1, .9) * (w - bw)][int(r.integers(3))]; py = [y + u, y + h - u - bh, y + r.uniform(.1, .9) * (h - bh)][int(r.integers(3))]
            if not corner: px, py = x + r.uniform(.3, .7) * (w - bw), y + r.uniform(.3, .7) * (h - bh)
            cv2.rectangle(im, I((px, py)), I((px + bw, py + bh)), g, 1, cv2.LINE_AA); return px, py, bw, bh
        if r.random() < amount:
            z = min(w, h)
            if k == 'bedroom':
                a, bb = z * r.uniform(.35, .6), z * r.uniform(.45, .7); side = r.random() < .5; px, py, bw, bh = box(bb if side else a, a if side else bb); end = r.random() < .5
                for i in range(int(r.integers(1, 3))):
                    if side: cv2.rectangle(im, I((px + (bw * .78 if end else bw * .04), py + bh * (.08 + .47 * i))), I((px + (bw * .96 if end else bw * .22), py + bh * (.45 + .47 * i))), g, 1, cv2.LINE_AA)
                    else: cv2.rectangle(im, I((px + bw * (.08 + .47 * i), py + (bh * .78 if end else bh * .04))), I((px + bw * (.45 + .47 * i), py + (bh * .96 if end else bh * .22))), g, 1, cv2.LINE_AA)
                if r.random() < .4: box(z * .15, z * .5)
            elif k == 'bathroom':
                cx, cy = x + r.uniform(.2, .8) * w, y + r.uniform(.2, .8) * h; ax = z * r.uniform(.1, .17); cv2.ellipse(im, I((cx, cy)), I((max(2, ax), max(2, ax * r.uniform(1, 1.5)))), float(r.choice([0, 90])), 0, 360, g, 1, cv2.LINE_AA)
                if r.random() < .7: q = box(z * .28, z * .24); r.random() < .5 and cv2.circle(im, I((q[0] + q[2] / 2, q[1] + q[3] / 2)), max(1, int(z * .07)), g, 1, cv2.LINE_AA)
                if r.random() < .3: box(w * .7, z * .3)
            elif k == 'kitchen':
                side = r.random() < .5; q = box(z * .22 if side else w * r.uniform(.4, .95), h * r.uniform(.4, .95) if side else z * .22)
                for i in range(int(r.integers(0, 5))): cv2.circle(im, I((q[0] + (q[2] * (.3 + .4 * (i // 2)) if side else q[2] * (.1 + .13 * i)), q[1] + (q[3] * (.1 + .13 * i) if side else q[3] * .5))), max(1, int(z * .06)), g, 1, cv2.LINE_AA)
                if r.random() < .3: box(z * .25, z * .25)
            elif k == 'living':
                for _ in range(int(r.integers(1, 5))): box(w * r.uniform(.08, .35), h * r.uniform(.08, .35), r.random() < .6)
                if r.random() < .3: cv2.circle(im, I((x + r.uniform(.25, .75) * w, y + r.uniform(.25, .75) * h)), int(z * r.uniform(.06, .15)), g, 1, cv2.LINE_AA)
            elif r.random() < .3: box(z * .3, z * .3)
        if words and r.random() < .92:
            text = str(r.choice(WORDS[k])); (tw, thh), _ = cv2.getTextSize(text, font, fs, 1); c = p.representative_point(); cx, cy = pt([(c.x, c.y)])[0]; cy += r.uniform(-.25, .3) * h
            cv2.putText(im, text, I((cx - tw / 2, cy + thh / 2)), font, fs, ink, 1, cv2.LINE_AA)
            if dims: cv2.putText(im, f"{r.uniform(2, 6):.1f} x {r.uniform(2, 6):.1f}", I((cx - tw / 2, cy + thh * 2.2)), font, fs * .8, ink, 1, cv2.LINE_AA)
    if r.random() < .3:  # dimension lines and a title around the house
        for _ in range(int(r.integers(1, 4))):
            v = int(big * r.choice([r.uniform(.01, .05), r.uniform(.95, .99)])); a, e = I((m, big - m)); up = r.random() < .5; cv2.line(im, (v, a) if up else (a, v), (v, e) if up else (e, v), dg, 1)
        if m > 30: cv2.putText(im, str(r.choice(['GROUND FLOOR PLAN', 'Floor plan', 'SCALE 1:100', 'Proposed house'])), I((m, big - m * .4)), font, .45, ink, 1, cv2.LINE_AA)
    if r.random() < .35:  # paper lying on a desk
        e = r.uniform(0, max(2, m * .55), 4); desk = np.full_like(im, int(r.integers(20, 235))); a, c = I((e[0], e[1])), I((big - e[2], big - e[3])); desk[a[1]:c[1], a[0]:c[0]] = im[a[1]:c[1], a[0]:c[0]]; im = desk
    j = big * r.uniform(0, .05); src = np.float32([[0, 0], [big, 0], [big, big], [0, big]]); dst = src + r.uniform(-j, j, (4, 2)).astype(np.float32)
    A = cv2.getRotationMatrix2D((big / 2, big / 2), float(r.normal(0, 2.5)), float(r.uniform(.9, 1.0))); H = np.vstack([A, [0, 0, 1]]) @ cv2.getPerspectiveTransform(src, dst); edge = int(im[2, 2]) if r.random() < .7 else int(r.integers(0, 256))
    im = cv2.warpPerspective(im, H, (big, big), borderValue=edge); lab = cv2.warpPerspective(lab, H, (big, big), flags=cv2.INTER_NEAREST, borderValue=0)
    if r.random() < .35:
        n = 7; dx, dy = [cv2.resize(r.normal(0, 1, (n, n)).astype(np.float32), (big, big), interpolation=cv2.INTER_CUBIC) * r.uniform(.5, 2.5) for _ in 'xy']; gx, gy = np.meshgrid(np.arange(big, dtype=np.float32), np.arange(big, dtype=np.float32))
        im = cv2.remap(im, gx + dx, gy + dy, cv2.INTER_LINEAR, borderValue=edge); lab = cv2.remap(lab, gx + dx, gy + dy, cv2.INTER_NEAREST, borderValue=0)
    f = im.astype(np.float32)
    if r.random() < .65: f *= cv2.resize(r.uniform(.5, 1.1, (3, 3)).astype(np.float32), (big, big), interpolation=cv2.INTER_CUBIC)
    if r.random() < .5: f = 255 * (np.clip(f, 0, 255) / 255) ** r.uniform(.6, 1.7)
    if r.random() < .5: f += r.normal(0, r.uniform(1, 9), f.shape)
    im = np.clip(f, 0, 255).astype(np.uint8)
    if r.random() < .4: im = cv2.GaussianBlur(im, (0, 0), float(r.uniform(.4, 1.6)))
    im = cv2.resize(im, (S, S), interpolation=[cv2.INTER_AREA, cv2.INTER_LINEAR][int(r.integers(2))]); lo = lab[::2, ::2].copy()
    for dy, dx in ((0, 1), (1, 0), (1, 1)):
        t = lab[dy::2, dx::2]; keep = (t >= 1) & (t <= 3) & ~((lo >= 1) & (lo <= 3)); lo[keep] = t[keep]
    return im, lo
PL = None
def one(a):
    i, seed, kw = a; r = np.random.default_rng(seed); return draw_varied(PL[i], r) if kw.get('varied') else draw(PL[i], r, **kw)
if __name__ == '__main__':
    PL = pickle.load(open(sys.argv[1], 'rb')); sp = json.load(open(sys.argv[2])); at = {p['id']: i for i, p in enumerate(PL)}
    idx = lambda k: [at[int(x)] for x in sp[k] if int(x) in at]
    jobs = {'train': [(i, 7 * n + 1, {}) for n, i in enumerate(idx('train') + idx('train')[:9000])], 'val': [(i, 10**6 + n, {}) for n, i in enumerate(idx('val')[:800])],
            'test': [(i, 2 * 10**6 + n, {}) for n, i in enumerate(idx('test'))], 'test_plain': [(i, 3 * 10**6 + n, {'fixtures': False}) for n, i in enumerate(idx('test')[:800])],
            'train_varied': [(i, 11 * n + 5 * 10**6, {'varied': True}) for n, i in enumerate(idx('train') * 2)], 'val_varied': [(i, 8 * 10**6 + n, {'varied': True}) for n, i in enumerate(idx('val')[:800])],
            'test_varied': [(i, 9 * 10**6 + n, {'varied': True}) for n, i in enumerate(idx('test'))]}
    for k, js in jobs.items():
        if len(sys.argv) > 4 and k not in sys.argv[4:]: continue
        with Pool(2) as p: out = [o for o in p.imap(one, js, chunksize=50) if o]
        np.save(f'{sys.argv[3]}/{k}_x.npy', np.stack([o[0] for o in out])); np.save(f'{sys.argv[3]}/{k}_y.npy', np.stack([o[1] for o in out])); print(k, len(out), flush=True)
