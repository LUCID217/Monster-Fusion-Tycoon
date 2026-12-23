"""Spare limbs trimmed by hand (Eugene, 23 Dec 2026): each outline runs along the edge of the limb in front, on the 1024 px master.
Every one of the 625 creatures was looked at that day; these are the ones with a third wing. Runs after clean_white_holes.py.
Usage: python tools/art/trim_limbs.py [--dir DIR]   (default: the masters, in place)
"""
import json, os, sys
import cv2, numpy as np

W = [(900, 700), (900, 440), (760, 470)]  # the open side: right of the wing, up past its tip
TRIM = {
    '_final_art/creatures/avian/avian_seer_baby.png': [(640, 560), (606, 590), (606, 616), (625, 668), (655, 708), (682, 742), (698, 756), (720, 732), (790, 727)] + W,
    'avian_seer_baby_frost.png': [(655, 545), (618, 582), (614, 610), (650, 676), (680, 716), (705, 750), (725, 730), (790, 724)] + W,
    'avian_seer_baby_tide.png': [(655, 560), (622, 598), (622, 616), (648, 650), (672, 698), (692, 732), (706, 748), (724, 736), (780, 706), (815, 690), (850, 650), (980, 600), (980, 420), (760, 440)],
    'avian_seer_baby_stone.png': [(650, 548), (614, 590), (618, 612), (665, 678), (692, 718), (713, 750), (736, 738), (800, 716), (850, 690)] + W[1:],
    'avian_seer_baby_grove.png': [(660, 545), (622, 588), (628, 616), (656, 658), (686, 710), (706, 742), (740, 729), (800, 722), (860, 700)] + W[1:],
    'avian_trickster_frost_teen.png': [(598, 462), (645, 478), (682, 503), (710, 524), (740, 548), (766, 572), (835, 560), (900, 500), (900, 240), (780, 240), (640, 400)],
}


def main():
    here = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, here)
    import build_creature_art as B
    paths = {}
    for _, d in B.sources():
        for f in os.listdir(d): paths.setdefault(f, os.path.join(d, f))
    out = sys.argv[sys.argv.index('--dir') + 1] if '--dir' in sys.argv else None
    for name, poly in TRIM.items():
        f = os.path.basename(name); p = os.path.join(out, f) if out else paths[f]
        im = cv2.imread(p, cv2.IMREAD_UNCHANGED)
        m = np.zeros(im.shape[:2], np.uint8); cv2.fillPoly(m, [np.array(poly, np.int32)], 255, cv2.LINE_AA)
        m = cv2.GaussianBlur(m, (0, 0), 1.1).astype(np.float32) / 255
        im[:, :, 3] = (im[:, :, 3] * (1 - m)).round().astype(np.uint8)
        n, lab, st, _ = cv2.connectedComponentsWithStats((im[:, :, 3] > 8).astype(np.uint8))  # crumbs the outline left behind
        near = cv2.dilate((m > .2).astype(np.uint8), np.ones((9, 9), np.uint8)) > 0
        for i in range(1, n):
            if st[i][4] < 900 and near[lab == i].any(): im[:, :, 3][lab == i] = 0
        cv2.imwrite(p, im); print('trimmed', f)


if __name__ == '__main__':
    main()
