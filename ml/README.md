# Training the two networks

Both use [ResPlan](https://github.com/m-agour/ResPlan) (Abouagour and Garyfallidis, 2025, CC BY 4.0). Download it yourself. It is not in this repository.
Homes are split by the lists that come with ResPlan, so no test home was ever used for training.

Needs Python 3.11 or newer with `numpy opencv-python shapely scikit-learn tensorflow`.

## Layout: how familiar is this room arrangement?

```bash
cd ml/layout
python features.py <ResPlan.pkl>        # measures every home
python train_layout.py <split.json>     # trains and writes arrangement.json, shares.json and report.json
cp arrangement.json shares.json ../../src/lib/ml/ && cp check.json ../../tests/unit/arrangement-check.json
```

`features.py` and `src/lib/ml/arrangement.ts` must stay the same. A unit test compares them.

## Reader: rooms from a picture

```bash
cd ml/reader
mkdir -p data
python render.py <ResPlan.pkl> <split.json> data    # draws the training pictures, with noise and tilted cameras
python train.py 110                                 # minutes. We used two processor cores and no graphics card
python train.py 60 more                             # second round, on much more varied pictures
python export.py ../../public/models ../../tests/unit
cd ../..
npx tsx ml/reader/evaluate.ts ml/reader/data test 800          # neat drawings
npx tsx ml/reader/evaluate.ts ml/reader/data test_varied 800   # messy ones. Both are measured with the code the website runs
```

`sample_plan.py` draws the sample picture on the site. That house is our own.
