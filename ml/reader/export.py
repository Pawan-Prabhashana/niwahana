"""Write the trained network as a step list and 16 bit weights for src/lib/ml/infer.ts, with one check case."""
import json, os, sys
os.environ['TF_CPP_MIN_LOG_LEVEL'] = '3'
import numpy as np
from tensorflow import keras
m = keras.models.load_model('reader.keras', compile=False); out = sys.argv[1]; test = sys.argv[2]
W, steps, at, pos = [], [], {}, 0
def put(a):
    global pos; a = np.asarray(a, np.float32).ravel(); W.append(a); r = [pos, len(a)]; pos += len(a); return r
for l in m.layers:
    n = l.__class__.__name__
    if n == 'InputLayer': at[l.name] = -1; continue
    src = l.input if isinstance(l.input, (list, tuple)) else [l.input]
    fr = [at[t._keras_history.operation.name] for t in src]; w = l.get_weights(); c = l.get_config()
    if n == 'Conv2D': s = dict(op='conv', k=c['kernel_size'][0], stride=c['strides'][0], out=c['filters'], w=[put(x) for x in w])
    elif n == 'SeparableConv2D': s = dict(op='sep', k=c['kernel_size'][0], dilation=c['dilation_rate'][0], out=c['filters'], w=[put(x) for x in w])
    elif n == 'BatchNormalization':
        g, b, mu, var = w; k = g / np.sqrt(var + c['epsilon']); s = dict(op='bn', w=[put(k), put(b - mu * k)])
    elif n == 'ReLU': s = dict(op='relu')
    elif n == 'MaxPooling2D': s = dict(op='pool')
    elif n == 'UpSampling2D': s = dict(op='up')
    elif n == 'Concatenate': s = dict(op='concat')
    elif n == 'Add': s = dict(op='add')
    else: raise SystemExit(n)
    if c.get('activation') == 'relu': s['relu'] = True
    s['from'] = fr; at[l.name] = len(steps); steps.append(s)
w = np.concatenate(W); w.astype('<f2').tofile(f'{out}/plan-reader.bin'); json.dump({'size': 192, 'steps': steps}, open(f'{out}/plan-reader.json', 'w'), separators=(',', ':'))
x = np.load('data/test_x.npy', mmap_mode='r')[7]; z = x.astype(np.float32); z = (z - z.mean()) / (z.std() + 1e-3)
import base64
p = m.predict(z[None, ..., None], verbose=0)[0]
json.dump({'image': base64.b64encode(x.tobytes()).decode(), 'labels': base64.b64encode(p.argmax(-1).astype(np.uint8).tobytes()).decode(), 'sample': [round(float(v), 3) for v in p[96, 60]], 'truth': base64.b64encode(np.load('data/test_y.npy', mmap_mode='r')[7].tobytes()).decode()}, open(f'{test}/reader-check.json', 'w'))
print(len(w), 'weights', os.path.getsize(f'{out}/plan-reader.bin'), 'bytes')
