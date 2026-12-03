"""Makes the small living motions from one finished illustration: panting, and a tail that sways from its root.
Each frame is a smooth warp of the whole picture (no cut lines), so the art stays hers.
Usage: python3 tools/warp_frames.py   (writes web/assets/<pose>_<set><NN>.webp and web/assets/anims.json)"""
import json, os, numpy as np, cv2
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); A = os.path.join(ROOT, 'web', 'assets')
def gauss(X, Y, c, s): return np.exp(-((X - c[0]) ** 2 + (Y - c[1]) ** 2) / (2 * s * s))
def seg_dist(X, Y, a, b):
    ax, ay = a; bx, by = b; vx, vy = bx - ax, by - ay; L2 = vx * vx + vy * vy
    t = np.clip(((X - ax) * vx + (Y - ay) * vy) / L2, 0, 1); return np.hypot(X - (ax + t * vx), Y - (ay + t * vy)), t
def pant_field(X, Y, p, sway, P):
    DX = np.zeros_like(X); DY = np.zeros_like(X)
    g = gauss(X, Y, P['jaw'], P['jaw_s']) * np.clip((Y - P['mouth_y']) / 14, 0, 1); DY += P.get('jaw_drop', 5.5) * p * g
    r, tip = np.array(P['tongue'][0], float), np.array(P['tongue'][1], float); ax = tip - r; L = np.linalg.norm(ax); ax /= L
    d, t = seg_dist(X, Y, r, r + ax * L * 1.25); gt = np.exp(-(d ** 2) / (2 * P['tongue_s'] ** 2)) * np.clip((Y - P['mouth_y']) / 10, 0, 1)
    stretch = P.get('tongue_len', 12) * p * t; DX += (ax[0] * stretch + -ax[1] * sway * 2.2 * t) * gt; DY += (ax[1] * stretch + ax[0] * sway * 2.2 * t) * gt
    gc = gauss(X, Y, P['chest'], P['chest_s']); DX += (X - P['chest'][0]) * .034 * p * gc; DY += (Y - P['chest'][1]) * .018 * p * gc
    DY += P.get('bob', 2.2) * p * gauss(X, Y, P['head'], P['head_s'])
    return DX, DY
def tail_field(X, Y, ph, T, mask):
    rx, ry = T['root']; d = np.hypot(X - rx, Y - ry); along = np.clip(d / T['len'], 0, 1)
    wave = (1 - np.cos(ph - 1.2 * along)) / 2 if T.get('one_sided') else np.sin(ph - 1.5 * along)
    th = np.radians(T['deg']) * wave * (along ** 1.15) * mask
    c, s = np.cos(th), np.sin(th); x, y = X - rx, Y - ry
    return (c * x - s * y) - x, (s * x + c * y) - y
def render(name, sets):
    im = cv2.imread(os.path.join(A, name + '.png'), cv2.IMREAD_UNCHANGED).astype(np.float32); h, w = im.shape[:2]
    pre = im.copy(); pre[..., :3] *= pre[..., 3:4] / 255
    Y, X = np.mgrid[0:h, 0:w].astype(np.float32); out = {}
    for sname, S in sets.items():
        mask = None
        if 'tail' in S:
            m = np.zeros((h, w), np.uint8); cv2.fillPoly(m, [np.array(S['tail']['poly'], np.int32)], 255); mask = cv2.GaussianBlur(m, (0, 0), S['tail'].get('soft', 9)).astype(np.float32) / 255
        n = S['n']
        for i in range(n):
            u = i / n; DX = np.zeros_like(X); DY = np.zeros_like(X)
            if 'pant' in S:
                ph = 2 * np.pi * u * S['pant_cycles']; a, b = pant_field(X, Y, (1 - np.cos(ph)) / 2, np.sin(ph * .5), S['pant']); DX += a; DY += b
            if 'tail' in S:
                a, b = tail_field(X, Y, 2 * np.pi * u * S.get('wag_cycles', 1), S['tail'], mask); DX += a; DY += b
            fr = cv2.remap(pre, X - DX, Y - DY, cv2.INTER_LINEAR, borderMode=cv2.BORDER_CONSTANT, borderValue=0)
            al = np.clip(fr[..., 3:4], 0, 255); rgb = np.where(al > 0, fr[..., :3] * 255 / np.maximum(al, 1), 0)
            cv2.imwrite(os.path.join(A, '%s_%s%02d.webp' % (name, sname, i)), np.dstack([rgb, al]).clip(0, 255).astype(np.uint8), [cv2.IMWRITE_WEBP_QUALITY, 92])
        out[sname] = n
    return out
SIT_TAIL = {'root': (165, 545), 'len': 150, 'deg': 7, 'poly': [(165, 480), (60, 450), (0, 515), (5, 612), (150, 612), (185, 555)]}
LIE_TAIL = {'root': (512, 235), 'len': 230, 'deg': 13, 'poly': [(478, 195), (428, 105), (440, 15), (520, 0), (612, 55), (612, 235), (562, 305), (520, 268)], 'soft': 10}
SIDE_TAIL = {'root': (78, 188), 'len': 175, 'deg': 13, 'one_sided': True, 'poly': [(62, 168), (97, 200), (84, 255), (72, 300), (58, 368), (0, 365), (8, 270), (34, 205)], 'soft': 7}
SIT_PANT = {'jaw': (300, 186), 'jaw_s': 36, 'mouth_y': 150, 'tongue': [(318, 152), (356, 224)], 'tongue_s': 20, 'chest': (310, 330), 'chest_s': 85, 'head': (290, 115), 'head_s': 150}
LIE_PANT = {'jaw': (122, 182), 'jaw_s': 30, 'mouth_y': 160, 'tongue': [(108, 168), (112, 190)], 'tongue_s': 16, 'tongue_len': 4, 'chest': (265, 270), 'chest_s': 90, 'head': (135, 130), 'head_s': 105, 'jaw_drop': 3}
BOW_TAIL = {'root': (88, 192), 'len': 200, 'deg': 15, 'poly': [(62, 202), (12, 150), (18, 60), (90, 0), (215, 28), (215, 112), (150, 152), (112, 186)], 'soft': 8}
BRACE_TAIL = {'root': (116, 132), 'len': 145, 'deg': 14, 'poly': [(96, 152), (18, 122), (0, 40), (60, 0), (142, 8), (152, 92), (136, 126)], 'soft': 8}
anims = {
  'sit_goofy': render('sit_goofy', {'pant': {'n': 24, 'pant': SIT_PANT, 'pant_cycles': 3, 'tail': SIT_TAIL, 'wag_cycles': 2}, 'wag': {'n': 12, 'tail': SIT_TAIL}}),
  'lie_wag': render('lie_wag', {'pant': {'n': 24, 'pant': LIE_PANT, 'pant_cycles': 3, 'tail': LIE_TAIL, 'wag_cycles': 2}, 'wag': {'n': 12, 'tail': LIE_TAIL}}),
  'turn_side': render('turn_side', {'wag': {'n': 12, 'tail': SIDE_TAIL}}),
  'playbow': render('playbow', {'wag': {'n': 12, 'tail': BOW_TAIL}}),
  'brace': render('brace', {'wag': {'n': 12, 'tail': BRACE_TAIL}}),
  'brace_ball': render('brace_ball', {'wag': {'n': 12, 'tail': BRACE_TAIL}}),
}
open(os.path.join(A, 'anims.js'), 'w').write('window.RIO_ANIMS = ' + json.dumps(anims) + ';\n'); print(anims)
