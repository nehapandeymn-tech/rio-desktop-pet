"""Cuts the supplied sheets into clean, tightly cropped sprites.
Usage: python3 tools/prep_assets.py   (reads art-src/, writes web/assets/ and web/assets/sprites.json)"""
import json, os, numpy as np
from PIL import Image
from scipy import ndimage as ndi
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC, OUT = os.path.join(ROOT, 'art-src'), os.path.join(ROOT, 'web', 'assets')
SHEETS = {
  'Golden retriever run cycle with tennis ball.png': (2, 2, ['run_leap', 'run_gather', 'pickup_ball', 'run_gather_ball']),
  'Four golden retriever gallop keyframes.png': (2, 2, ['brace', 'run_extend', 'brace_ball', 'run_extend_ball']),
  'Playful golden retriever sprite sheet.png': (2, 2, ['sit_goofy', None, 'run_leap_ball', 'lie_wag']),
  'Mischievous golden retriever action sprites.png': (2, 2, ['pillow_bite', 'pillow_pull', 'stand_up', 'tug_back']),
  'Ivory golden retriever pose sheet.png': (2, 2, ['sleep', 'hop', 'leash_sit', 'playbow']),
  'Ivory Retriever Six-View Turnaround.png': (2, 3, ['turn_front', 'turn_qfront', 'turn_side', 'turn_qback', 'turn_back', 'turn_side_l']),
}
def clean(im):
    a = np.array(im.convert('RGBA')).astype(np.float32)
    al = np.clip((a[..., 3] - 60) / (240 - 60), 0, 1)
    solid = al > 0.5
    lab, n = ndi.label(solid)
    if n:
        sizes = ndi.sum(solid, lab, range(1, n + 1))
        keep = np.zeros(n + 1, bool); keep[1:] = sizes >= 120
        al = al * keep[lab] + al * 0  # specks out
        near = ndi.binary_dilation(keep[lab], iterations=3)
        al = np.where(near, np.clip((a[..., 3] - 60) / (240 - 60), 0, 1), 0)
    # pull edge colour from the nearest solid pixel so no coloured fringe is left
    core = al > 0.9
    idx = ndi.distance_transform_edt(~core, return_distances=False, return_indices=True)
    rgb = a[..., :3][idx[0], idx[1]]
    rgb = np.where(core[..., None], a[..., :3], rgb)
    return np.dstack([rgb, al * 255]).astype(np.uint8)
meta = {}
os.makedirs(OUT, exist_ok=True)
for fn, (rows, cols, names) in SHEETS.items():
    a = clean(Image.open(os.path.join(SRC, fn)))
    H, W = a.shape[:2]; ch, cw = H // rows, W // cols
    lab, n = ndi.label(a[..., 3] > 128)
    objs = ndi.find_objects(lab)
    sizes = ndi.sum(a[..., 3] > 128, lab, range(1, n + 1))
    cents = ndi.center_of_mass(a[..., 3] > 128, lab, range(1, n + 1))
    for i, name in enumerate(names):
        if not name: continue
        r, c = divmod(i, cols)
        ids = [k for k in range(n) if int(cents[k][0] // ch) == r and int(cents[k][1] // cw) == c] if rows * cols > 1 else list(range(n))
        if not ids: continue
        main = max(ids, key=lambda k: sizes[k])
        mb = objs[main]
        group, extra = [main], []
        for k in ids:
            if k == main: continue
            b = objs[k]
            gap = max(mb[1].start - b[1].stop, b[1].start - mb[1].stop, mb[0].start - b[0].stop, b[0].start - mb[0].stop)
            (extra if (name == 'hop' and sizes[k] > 300) else group).append(k)
        def crop(ks, nm):
            mask = np.isin(lab, [k + 1 for k in ks])
            mask = ndi.binary_dilation(mask, iterations=4)
            ys, xs = np.where(mask); y0, y1, x0, x1 = ys.min(), ys.max() + 1, xs.min(), xs.max() + 1
            out = a[y0:y1, x0:x1].copy(); out[..., 3] = np.where(mask[y0:y1, x0:x1], out[..., 3], 0)
            Image.fromarray(out).save(os.path.join(OUT, nm + '.png'), optimize=True)
            meta[nm] = {'w': int(x1 - x0), 'h': int(y1 - y0)}
        crop(group, name)
        if extra: crop(extra, 'butterfly')
json.dump(meta, open(os.path.join(OUT, 'sprites.json'), 'w'), indent=1)
print(json.dumps(meta))
