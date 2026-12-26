"""Turn every ResPlan home into rooms with neighbours, then into numbers a model can learn from.
The same features are computed in the browser by src/lib/ml/arrangement.ts. Keep both in step."""
import json, pickle, sys
from multiprocessing import Pool
import numpy as np
from shapely import make_valid
KINDS = ['living', 'kitchen', 'bedroom', 'bathroom']
PL = None
def parts(g):
    if g is None or g.is_empty: return []
    return [p for p in (g.geoms if hasattr(g, 'geoms') else [g]) if p.geom_type == 'Polygon' and p.area > 40]
def rooms(i):
    """kind, x, y, area, share of wall that faces outside, neighbours (index, shared length)"""
    p = PL[i]; u = p['wall_depth']; rs = [(k, q if q.is_valid else make_valid(q)) for k in KINDS for q in parts(p.get(k))]
    if not 4 <= len(rs) <= 14 or not any(k == 'living' for k, _ in rs) or not any(k == 'bedroom' for k, _ in rs): return None
    fd = p.get('front_door'); 
    if fd is None or fd.is_empty: return None
    grown = [q.buffer(u * 1.25, join_style=2) for _, q in rs]; out = []
    for a, (k, q) in enumerate(rs):
        near = []; touch = 0.
        for b, (_, w) in enumerate(rs):
            if a == b: continue
            s = grown[a].intersection(w).area / (u * .25 + 1e-9) if grown[a].intersects(w) else 0.
            s = grown[b].boundary.intersection(q).length if s > 0 else 0.
            if s > u * 2: near.append((b, s)); touch += s
        c = q.centroid; out.append((k, c.x, c.y, q.area, max(0., 1 - touch / q.length), near))
    return out, (fd.centroid.x, fd.centroid.y), i
NAMES = []
def feats(rs, front, kinds=None):
    """All distances are divided by the size of the home, so the scale does not matter."""
    ks = kinds or [r[0] for r in rs]; n = len(rs); size = np.sqrt(sum(r[3] for r in rs)); f = {}
    idx = {k: [i for i in range(n) if ks[i] == k] for k in KINDS}; adj = [{b: s for b, s in r[5]} for r in rs]
    main = max(idx['living'], key=lambda i: rs[i][3])
    dist = lambda i, x, y: np.hypot(rs[i][1] - x, rs[i][2] - y) / size
    for k in KINDS:
        q = idx[k]
        f[f'{k}_front'] = np.mean([dist(i, *front) for i in q]) if q else 0
        f[f'{k}_outside'] = np.mean([rs[i][4] for i in q]) if q else 0
        f[f'{k}_neighbours'] = np.mean([len(adj[i]) for i in q]) / n if q else 0
        f[f'{k}_to_living'] = np.mean([dist(i, rs[main][1], rs[main][2]) for i in q]) if q else 0
        f[f'{k}_touch_living'] = np.mean([main in adj[i] for i in q]) if q else 0
    near = lambda a, b: np.mean([any(j in adj[i] for j in idx[b]) for i in idx[a]]) if idx[a] and idx[b] else 0
    f['bed_touch_bath'] = near('bedroom', 'bathroom'); f['bath_touch_kitchen'] = near('bathroom', 'kitchen'); f['bed_touch_bed'] = near('bedroom', 'bedroom'); f['bed_touch_kitchen'] = near('bedroom', 'kitchen')
    cx = sum(r[1] * r[3] for r in rs) / size**2; cy = sum(r[2] * r[3] for r in rs) / size**2
    f['living_centre'] = dist(main, cx, cy); f['has_kitchen'] = float(bool(idx['kitchen'])); f['rooms'] = n / 10
    return f
def init(path):
    global PL; PL = pickle.load(open(path, 'rb'))
if __name__ == '__main__':
    PL = pickle.load(open(sys.argv[1], 'rb'))
    with Pool(2) as p: R = [r for r in p.imap(rooms, range(len(PL)), chunksize=100) if r]
    pickle.dump([(r, f, PL[i]['id'], PL[i]['net_area'], PL[i]['area']) for r, f, i in R], open('rooms.pkl', 'wb')); print(len(R))
