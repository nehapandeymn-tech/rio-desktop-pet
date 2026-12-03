"""Cuts the 8-frame gallop and walk sheets (art-src/gen) into frames that share one ground line,
and measures where the harness is in each so the body can be held steady while the legs cycle.
Usage: python3 tools/prep_cycles.py   (writes web/assets/<set><n>.webp and web/assets/cycles.js)"""
import json, os, numpy as np, cv2
from scipy import ndimage as ndi
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); G = os.path.join(ROOT, 'art-src', 'gen'); A = os.path.join(ROOT, 'web', 'assets')
REF_HARNESS = 2070.0      # navy pixels in the full-size 'brace' sprite: used to match scale
out = {}
for name, key in [('run8', 'run8_'), ('run8_ball', 'runb_')]:      # the drawn walk did not match the rest and is not used
    im = cv2.imread(os.path.join(G, name + '.png'), cv2.IMREAD_UNCHANGED); frames = []; bottoms = []; counts = []
    for i in range(8):
        r, c = divmod(i, 4); cell = im[r * 512:(r + 1) * 512, c * 512:(c + 1) * 512].copy()
        a = cell[..., 3] > 128; lab, n = ndi.label(a); sizes = ndi.sum(a, lab, range(1, n + 1)); keep = np.isin(lab, [k + 1 for k in range(n) if sizes[k] > 150])
        cell[..., 3] = np.where(ndi.binary_dilation(keep, iterations=2), cell[..., 3], 0)
        b, g, rr = cell[..., 0].astype(int), cell[..., 1].astype(int), cell[..., 2].astype(int); nav = (cell[..., 3] > 200) & (b > rr + 25) & (b > g + 10) & (rr < 110)
        ys, xs = np.where(nav); ay, ax = np.where(cell[..., 3] > 128)
        frames.append({'hx': float(xs.mean()), 'hy': float(ys.mean())}); bottoms.append(int(ay.max())); counts.append(int(nav.sum()))
        cv2.imwrite(os.path.join(A, '%s%d.webp' % (key, i)), cell, [cv2.IMWRITE_WEBP_QUALITY, 94])
    out[key] = {'ground': int(np.percentile(bottoms, 80)), 'k': {'run8_': 1.36, 'runb_': 1.34, 'walk_': 1.37}[key],      # by standing height; harness size is not a reliable measure
      'frames': [{'hx': round(f['hx'], 1), 'hy': round(f['hy'], 1)} for f in frames], 'bottoms': bottoms}
    print(key, out[key]['ground'], out[key]['k'], bottoms, [round(f['hx']) for f in frames], [round(f['hy']) for f in frames])
open(os.path.join(A, 'cycles.js'), 'w').write('window.RIO_CYCLES = ' + json.dumps(out) + ';\n')
