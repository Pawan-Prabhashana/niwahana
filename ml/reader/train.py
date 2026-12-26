"""Train the small floor plan reader.
Usage: python train.py <minutes>              first round, on regular drawings
       python train.py <minutes> more         second round, mostly on varied drawings, starting from reader.keras"""
import os, sys, time, json
os.environ['TF_CPP_MIN_LOG_LEVEL'] = '3'
import numpy as np, tensorflow as tf
from tensorflow import keras
from keras import layers as L
S, C, B = 192, 9, 16
def conv(x, f, d=1):
    r = x
    for _ in range(2):
        x = L.SeparableConv2D(f, 3, padding='same', dilation_rate=d, use_bias=False)(x); x = L.BatchNormalization(momentum=.95)(x); x = L.ReLU()(x)
    if r.shape[-1] != f: r = L.Conv2D(f, 1, use_bias=False)(r)
    return L.Add()([x, r])
def net():
    i = L.Input((S, S, 1)); x = L.Conv2D(8, 3, strides=1, padding='same', activation='relu')(i); s0 = x
    x = L.Conv2D(32, 3, strides=2, padding='same', activation='relu')(x); x = conv(x, 32); s1 = x
    x = L.MaxPooling2D()(x); x = conv(x, 64); s2 = x
    x = L.MaxPooling2D()(x); x = conv(x, 112); s3 = x
    x = L.MaxPooling2D()(x); x = conv(x, 176); x = conv(x, 176, 2); x = conv(x, 176, 4)
    for s, f in ((s3, 112), (s2, 64), (s1, 32)): x = L.UpSampling2D(interpolation='bilinear')(x); x = L.Concatenate()([x, s]); x = conv(x, f)
    x = L.UpSampling2D(interpolation='bilinear')(x); x = L.Concatenate()([x, s0]); x = L.SeparableConv2D(24, 3, padding='same', activation='relu')(x)
    return keras.Model(i, L.Conv2D(C, 1)(x))
MORE = 'more' in sys.argv; load = lambda k: (np.load(f'data/{k}_x.npy', mmap_mode='r'), np.load(f'data/{k}_y.npy', mmap_mode='r'))
SETS = [load('train_varied'), load('train')] if MORE else [load('train')]
VX, VY = [v[:400] for v in load('val_varied' if MORE else 'val')]
def norm(x):  # same steps are repeated in the browser
    x = x.astype(np.float32); m = x.mean((1, 2), keepdims=True); s = x.std((1, 2), keepdims=True) + 1e-3; return ((x - m) / s)[..., None]
W = tf.constant([.5, 1.6, 3., 3., 1., 1., 1.4, 1.4, .8])
m = keras.models.load_model('reader.keras', compile=False) if MORE else net(); print('parameters', m.count_params(), flush=True)
secs = float(sys.argv[1]) * 60; bs = 16; t0 = time.time(); base = 1.5e-3 if MORE else 2.5e-3
opt = keras.optimizers.AdamW(base, weight_decay=1e-4)
@tf.function
def step(x, y):
    with tf.GradientTape() as t:
        o = m(x, training=True); w = tf.gather(W, y); ce = tf.nn.sparse_softmax_cross_entropy_with_logits(y, o); l = tf.reduce_sum(ce * w) / tf.reduce_sum(w)
        p = tf.nn.softmax(o); h = tf.one_hot(y, C); d = 1 - tf.reduce_mean((2 * tf.reduce_sum(p * h, (0, 1, 2)) + 1) / (tf.reduce_sum(p + h, (0, 1, 2)) + 1)); l = l + .5 * d
    g = t.gradient(l, m.trainable_variables); g, _ = tf.clip_by_global_norm(g, 2.); opt.apply_gradients(zip(g, m.trainable_variables)); return l
def iou(x, y):
    c = np.zeros((C, C), np.int64)
    for i in range(0, len(x), 32): p = m.predict_on_batch(norm(x[i:i + 32])).argmax(-1); c += np.bincount((y[i:i + 32].astype(int) * C + p).ravel(), minlength=C * C).reshape(C, C)
    return np.diag(c) / (c.sum(0) + c.sum(1) - np.diag(c) + 1e-9), np.trace(c) / c.sum()
r = np.random.default_rng(0); n = 0; best = 0; run = []
if MORE: u, a = iou(VX, VY); print(f'before: pixel {a:.3f} mean IoU {u.mean():.3f}', np.round(u, 2), flush=True)
while (e := time.time() - t0) < secs:
    lr = base * min(1, (n + 1) / 200) * .5 * (1 + np.cos(np.pi * e / secs)) + 1e-5; opt.learning_rate.assign(lr)
    X, Y = SETS[0 if len(SETS) == 1 or r.random() < .8 else 1]; i = np.sort(r.choice(len(X), bs, replace=False)); l = float(step(tf.constant(norm(X[i])), tf.constant(Y[i].astype(np.int32)))); run.append(l); n += 1
    if n % 400 == 0:
        u, a = iou(VX, VY); print(f'{e/60:.1f} min step {n} loss {np.mean(run[-200:]):.3f} pixel {a:.3f} mean IoU {u.mean():.3f}', np.round(u, 2), flush=True)
        if u.mean() > best: best = u.mean(); m.save('reader.keras')
u, a = iou(VX, VY); print('final', u.mean(), a, flush=True)
if u.mean() >= best: m.save('reader.keras')
print('DONE', n, flush=True)
