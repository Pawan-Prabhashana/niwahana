import json, pickle, sys
import numpy as np
from sklearn.neural_network import MLPClassifier
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import roc_auc_score
from features import feats, KINDS
D = pickle.load(open('rooms.pkl', 'rb')); sp = json.load(open(sys.argv[1])); part = {int(x): k for k in ('train', 'val', 'test') for x in sp[k]}
r = np.random.default_rng(1); X = {k: [] for k in ('train', 'val', 'test')}; Y = {k: [] for k in X}; P = []; PAIR = {k: [] for k in X}; HARD = {k: [] for k in X}
for rs, front, pid, net, tot in D:
    k = part.get(pid)
    if not k: continue
    real = [q[0] for q in rs]; f = feats(rs, front); names = list(f)
    X[k].append(list(f.values())); Y[k].append(1); g = len(X[k]) - 1
    # The same home with its room names mixed up: same walls, wrong use.
    for t in range(3):
        s = list(real)
        for _ in range(20):
            if t == 0: s = list(r.permutation(real))
            else:  # harder: only two rooms swap, and the living room stays where it is
                s = list(real); q = [i for i in range(len(real)) if real[i] != 'living']; a, b = r.choice(q, 2, replace=False) if len(q) > 1 else (0, 0); s[a], s[b] = s[b], s[a]
            if s != real: break
        if s == real: continue
        HARD[k].append(t > 0)
        X[k].append(list(feats(rs, front, s).values())); Y[k].append(0); PAIR[k].append((g, len(X[k]) - 1))
X = {k: np.array(v, np.float32) for k, v in X.items()}; Y = {k: np.array(v) for k, v in Y.items()}
m, s = X['train'].mean(0), X['train'].std(0) + 1e-4; Z = {k: (v - m) / s for k, v in X.items()}
lr = LogisticRegression(max_iter=2000).fit(Z['train'], Y['train'])
nn = MLPClassifier((24, 12), activation='relu', alpha=1e-3, early_stopping=True, max_iter=200, random_state=0, batch_size=256).fit(Z['train'], Y['train'])
out = {}
for n, q in (('logistic', lr), ('network', nn)):
    p = q.predict_proba(Z['test'])[:, 1]; out[n] = {'auc': round(float(roc_auc_score(Y['test'], p)), 4), 'all_mixed': round(float(np.mean([p[a] > p[b] for (a, b), h in zip(PAIR['test'], HARD['test']) if not h])), 4), 'two_swapped': round(float(np.mean([p[a] > p[b] for (a, b), h in zip(PAIR['test'], HARD['test']) if h])), 4)}
print(json.dumps(out), {k: len(v) for k, v in X.items()})
val = nn.predict_proba(Z['val'])[:, 1][Y['val'] == 1]
json.dump({'features': names, 'mean': [round(float(v), 5) for v in m], 'std': [round(float(v), 5) for v in s], 'weights': [[[round(float(x), 4) for x in row] for row in w] for w in nn.coefs_], 'bias': [[round(float(x), 4) for x in b] for b in nn.intercepts_],
  'realScores': [round(float(np.quantile(val, q)), 4) for q in np.linspace(0, 1, 21)]}, open('arrangement.json', 'w'), separators=(',', ':'))
# What share of the home each kind of room usually takes, by number of bedrooms
share = {}
for beds in range(1, 6):
    share[beds] = {}
    for k in KINDS:
        v = [q[3] / sum(z[3] for z in rs) for rs, *_ in D if sum(z[0] == 'bedroom' for z in rs) == beds for q in rs if q[0] == k]
        if len(v) > 100: share[beds][k] = [round(float(np.quantile(v, q)), 4) for q in np.linspace(0, 1, 21)]
json.dump(share, open('shares.json', 'w'), separators=(',', ':')); json.dump({'test': out, 'homes': len(D), 'testHomes': int((Y['test'] == 1).sum())}, open('report.json', 'w'))
# Reference values so the browser code can be tested against this file
rs, front, *_ = D[0]; json.dump({'rooms': [[q[0], q[1], q[2], q[3], q[4], [[b, sh] for b, sh in q[5]]] for q in rs], 'front': front, 'features': feats(rs, front), 'score': float(nn.predict_proba((np.array([list(feats(rs, front).values())]) - m) / s)[0, 1])}, open('check.json', 'w'))
