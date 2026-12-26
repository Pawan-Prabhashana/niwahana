"""Draws the sample floor plan photo used on the site. The house is our own. Usage: python ml/reader/sample_plan.py public/sample-floor-plan.jpg"""
import sys
import cv2, numpy as np
r = np.random.default_rng(4); K = 86; O = (150, 170); W, H = 1200, 1050
im = np.full((H, W), 246, np.uint8); ink = 38
P = lambda x, y: (int(O[0] + x * K), int(O[1] + y * K))
ROOMS = [('LIVING ROOM', 3.4, 3.2, 4.4, 4.4), ('KITCHEN', 0, 5.0, 3.4, 2.6), ('BEDROOM 1', 0, 0, 3.4, 3.4), ('BATH', 0, 3.4, 3.4, 1.6), ('BEDROOM 2', 3.4, 0, 3.6, 3.2), ('BEDROOM 3', 7.8, 3.2, 2.6, 4.4), ('BATH', 7.0, 0, 3.4, 3.2)]
ROOMS[-1] = ('BATH', 7.0, 1.2, 2.2, 2.0)
for n, x, y, w, d in ROOMS: cv2.rectangle(im, P(x, y), P(x + w, y + d), ink, 17)
def gap(x, y, w, horizontal, door):
    a, b = (P(x, y), P(x + w, y)) if horizontal else (P(x, y), P(x, y + w)); t = 9
    cv2.rectangle(im, (a[0] - (0 if horizontal else t), a[1] - (t if horizontal else 0)), (b[0] + (0 if horizontal else t), b[1] + (t if horizontal else 0)), 246, -1)
    if door:
        L = int(w * K); s = door
        c = a; e = (a[0], a[1] + s * L) if horizontal else (a[0] + s * L, a[1]); cv2.line(im, c, e, ink, 3, cv2.LINE_AA)
        ang = ((0, 90) if s > 0 else (270, 360)) if horizontal else ((0, 90) if s > 0 else (90, 180)); cv2.ellipse(im, c, (L, L), 0, *ang, ink, 2, cv2.LINE_AA)
    else:
        for k in (-8, 0, 8): cv2.line(im, (a[0] + (0 if horizontal else k), a[1] + (k if horizontal else 0)), (b[0] + (0 if horizontal else k), b[1] + (k if horizontal else 0)), ink, 2, cv2.LINE_AA)
for g in [(5.0, 7.6, 1.0, True, -1), (3.4, 5.6, .9, False, -1), (3.4, 3.9, .8, False, -1), (4.0, 3.2, .9, True, -1), (3.4, 2.1, .9, False, -1), (7.8, 5.0, .9, False, 1), (8.0, 3.2, .8, True, -1)]: gap(*g)
for g in [(.8, 0, 1.6, True, 0), (4.4, 0, 1.6, True, 0), (0, 1, 1.4, False, 0), (0, 5.7, 1.2, False, 0), (10.4, 4.4, 1.6, False, 0), (6.5, 7.6, 1.0, True, 0), (3.7, 7.6, 1.0, True, 0), (0, 3.9, .6, False, 0), (9.2, 1.8, .7, False, 0), (8.5, 7.6, 1.3, True, 0)]: gap(*g)
def rect(x, y, w, d): cv2.rectangle(im, P(x, y), P(x + w, y + d), 95, 2, cv2.LINE_AA)
rect(.25, .25, 1.5, 1.9); rect(.35, .3, .6, .35); rect(1.05, .3, .6, .35); rect(5.2, .25, 1.5, 1.9); rect(5.3, .3, .6, .35); rect(6.0, .3, .6, .35); rect(8.65, 5.5, 1.5, 1.85); rect(8.75, 6.95, .6, .35); rect(9.45, 6.95, .6, .35)
rect(.2, 7.0, 2.4, .5); [cv2.circle(im, P(.6 + .4 * i, 7.25), 13, 95, 2, cv2.LINE_AA) for i in (0, 1)]; rect(7.0, 3.7, .7, 1.1); rect(5.0, 4.6, 1.1, .7)
for x, y in ((.7, 4.2), (7.6, 1.8)): cv2.ellipse(im, P(x, y), (17, 25), 0, 0, 360, 95, 2, cv2.LINE_AA); rect(x + .8, y - .45, .5, .45)
for n, x, y, w, d in ROOMS:
    s = .62; (tw, _), _ = cv2.getTextSize(n, cv2.FONT_HERSHEY_SIMPLEX, s, 2); c = P(x + w / 2, y + d / 2); cv2.putText(im, n, (c[0] - tw // 2, c[1] + 26), cv2.FONT_HERSHEY_SIMPLEX, s, 60, 2, cv2.LINE_AA)
S = np.float32([[0, 0], [W, 0], [W, H], [0, H]]); M = cv2.getPerspectiveTransform(S, np.float32([[14, 26], [W - 30, 8], [W - 6, H - 14], [26, H - 30]])); im = cv2.warpPerspective(im, M, (W, H), borderValue=238)
light = cv2.resize(np.float32([[1.0, .97, .86], [.98, .93, .8], [.9, .84, .74]]), (W, H), interpolation=cv2.INTER_CUBIC)
rgb = np.stack([im * light * c for c in (.955, .985, 1.0)], -1) + r.normal(0, 2.2, (H, W, 1)); rgb = cv2.GaussianBlur(np.clip(rgb, 0, 255).astype(np.uint8), (0, 0), .8)
cv2.imwrite(sys.argv[1], rgb, [cv2.IMWRITE_JPEG_QUALITY, 82])
