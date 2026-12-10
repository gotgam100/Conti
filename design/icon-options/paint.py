import sys, math, random
FULL = len(sys.argv) > 3 and sys.argv[3] == "full"
_b = open('/private/tmp/claude-501/s/747655251483/scratchpad/base.py').read()
if FULL:
    _b = _b.replace('ImageDraw.Draw(bg_mask).rounded_rectangle([s(100), s(100), s(924), s(924)], radius=s(185), fill=255)\nimg.alpha_composite(shadow(bg_mask, (0, 10), 18, 0.45))', 'ImageDraw.Draw(bg_mask).rectangle([0, 0, W, W], fill=255)')
    assert 'rectangle([0, 0, W, W]' in _b
exec(_b)
from PIL import ImageChops
variant = sys.argv[1]
OUT = sys.argv[2]
rnd = random.Random(7)

def blob(cx, cy, r, n=14, jit=0.18, seed=1):
    rr = random.Random(seed)
    pts = []
    for k in range(n * 6):
        a = 2 * math.pi * k / (n * 6)
        w = 1 + sum(rr.uniform(-jit, jit) * 0 for _ in range(1))
        pts.append(a)
    # 부드러운 불규칙 둘레: 몇 개의 사인파 합
    ph = [rr.uniform(0, 6.28) for _ in range(5)]
    amp = [rr.uniform(0.03, jit) for _ in range(5)]
    out = []
    for a in pts:
        k = 1 + sum(amp[m] * math.sin((m + 2) * a + ph[m]) for m in range(5))
        out.append((cx + r * k * math.cos(a), cy + r * k * math.sin(a)))
    return out

def mask_poly(polys):
    m = Image.new("L", (W, W), 0); dd = ImageDraw.Draw(m)
    for p in polys: dd.polygon([(s(x), s(y)) for x, y in p], fill=255)
    return m

def ell(m, cx, cy, r):
    ImageDraw.Draw(m).ellipse([s(cx - r), s(cy - r), s(cx + r), s(cy + r)], fill=255)

def stroke_mask(path, widths):
    """굵기가 바뀌는 둥근 획"""
    m = Image.new("L", (W, W), 0); dd = ImageDraw.Draw(m)
    for (x, y), w in zip(path, widths):
        dd.ellipse([s(x - w), s(y - w), s(x + w), s(y + w)], fill=255)
    return m

def bez(p0, p1, p2, n=200):
    return [((1-t)**2*p0[0]+2*(1-t)*t*p1[0]+t*t*p2[0], (1-t)**2*p0[1]+2*(1-t)*t*p1[1]+t*t*p2[1]) for t in [i/n for i in range(n+1)]]

def paint(m, smooth=1.2):
    m = m.filter(ImageFilter.GaussianBlur(s(smooth))).point(lambda v: 255 if v > 128 else 0)
    img.alpha_composite(shadow(m, (0, 10), 16, 0.45))
    lay = Image.new("RGBA", (W, W), ORANGE + (0,)); lay.putalpha(m)
    img.alpha_composite(lay)
    return m

if variant == "splat":
    # 물감 방울이 탁 튄 자국 (오른쪽 위, 드롭킥 충격파 자리)
    m = mask_poly([blob(690, 330, 150, jit=0.16, seed=3)])
    rr = random.Random(11)
    for k in range(11):
        a = rr.uniform(0, 2 * math.pi); L = rr.uniform(150, 255); w = rr.uniform(14, 30)
        x0, y0 = 690 + 110 * math.cos(a), 330 + 110 * math.sin(a)
        x1, y1 = 690 + L * math.cos(a), 330 + L * math.sin(a)
        dd = ImageDraw.Draw(m); dd.line([s(x0), s(y0), s(x1), s(y1)], fill=255, width=s(w))
        ell(m, x1, y1, w * 0.85)
        if rr.random() < 0.7: ell(m, 690 + (L + 40) * math.cos(a), 330 + (L + 40) * math.sin(a), w * 0.45)
    paint(m)
elif variant == "swipe":
    # 넓은 붓으로 한 번 쓱 바른 물감 (끝이 갈라짐) — 오른쪽 위
    m = Image.new("L", (W, W), 0)
    rr = random.Random(5)
    path = bez((470, 470), (640, 130), (900, 170))
    for b in range(-9, 10):
        off = b * 11
        stop = 1 - abs(rr.gauss(0, 0.09)) - (0.18 if abs(b) > 6 and rr.random() < .6 else 0)
        start = abs(rr.gauss(0, 0.04))
        n = len(path)
        pts = []
        for i in range(int(n * start), int(n * stop)):
            x, y = path[i]
            x2, y2 = path[min(n - 1, i + 1)]
            dx, dy = x2 - x, y2 - y; L = math.hypot(dx, dy) or 1
            pts.append((x - dy / L * off, y + dx / L * off))
        wd = [8 if abs(b) < 8 else 6 for _ in pts]
        sm = stroke_mask(pts, wd); m = ImageChops.lighter(m, sm)
    ell(m, 470, 470, 0)
    paint(m, 0.8)
elif variant == "dab":
    # 손가락으로 꾹 찍고 살짝 끈 물감 + 흘러내림 (오른쪽 위)
    m = mask_poly([blob(680, 300, 165, jit=0.12, seed=21)])
    # 흘러내리는 줄
    for x, L, w in [(600, 230, 22), (700, 300, 26), (770, 180, 18)]:
        dd = ImageDraw.Draw(m); dd.rectangle([s(x - w), s(300), s(x + w), s(300 + L)], fill=255); ell(m, x, 300 + L, w * 1.15)
    paint(m)
elif variant == "smear":
    # 왼쪽 위에서 종이로 바른 두툼한 물감 덩어리 (끝이 물감 방울)
    path = bez((150, 170), (330, 90), (480, 230), 300)
    wd = [70 * (0.55 + 0.45 * math.sin(math.pi * min(1, t / 300 * 1.1))) for t in range(301)]
    m = stroke_mask(path, wd)
    m = ImageChops.lighter(m, mask_poly([blob(150, 175, 82, jit=0.14, seed=4)]))
    for (x, y, r) in [(560, 300, 22), (600, 345, 13), (110, 300, 18), (250, 300, 12)]:
        ell(m, x, y, r)
    paint(m)

if FULL:
    img = img.crop((s(100), s(100), s(924), s(924))).convert("RGB")
out = img.resize((1024, 1024), Image.LANCZOS)
out.save(OUT)
