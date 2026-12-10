import sys, math, random
OUT = sys.argv[2]; V = sys.argv[1]
FULL = len(sys.argv) > 3 and sys.argv[3] == "full"
_b = open('/private/tmp/claude-501/s/747655251483/scratchpad/base.py').read()
if FULL:
    _b = _b.replace('ImageDraw.Draw(bg_mask).rounded_rectangle([s(100), s(100), s(924), s(924)], radius=s(185), fill=255)\nimg.alpha_composite(shadow(bg_mask, (0, 10), 18, 0.45))', 'ImageDraw.Draw(bg_mask).rectangle([0, 0, W, W], fill=255)')
exec(_b)
from PIL import ImageChops

def arc_path(cx, cy, R, a0, a1, n=400):
    # 각도는 도(화면 좌표: 0=오른쪽, 90=아래)
    return [(cx + R * math.cos(math.radians(a0 + (a1 - a0) * i / n)), cy + R * math.sin(math.radians(a0 + (a1 - a0) * i / n))) for i in range(n + 1)]

# C 모양: 위(오른쪽 위)에서 시작해 왼쪽으로 크게 돌아 오른쪽 아래로
if V == "a":
    path = arc_path(700, 380, 250, -40, -235 + 360 - 360 * 0 - 0, 400)  # placeholder
def bez(p0, p1, p2, n=400):
    return [((1-t)**2*p0[0]+2*(1-t)*t*p1[0]+t*t*p2[0], (1-t)**2*p0[1]+2*(1-t)*t*p1[1]+t*t*p2[1]) for t in [i/n for i in range(n+1)]]
# 위쪽 바깥에서 시작해 살짝 왼쪽으로 부풀며 오른쪽 변까지
# 위쪽 바깥에서 시작해 왼쪽으로 둥글게 돌아 오른쪽 변까지 (C처럼 굽은 호)
A = {
    "a": dict(cx=800, cy=330, R=290, a0=-112, a1=-287),
    "b": dict(cx=780, cy=340, R=300, a0=-115, a1=-280),
    "c": dict(cx=820, cy=320, R=275, a0=-108, a1=-292),
}[V]
path = arc_path(A["cx"], A["cy"], A["R"], A["a0"], A["a1"])
rr = random.Random(5)
m = Image.new("L", (W, W), 0)
n = len(path)
HALF = 9
SP = 8.6
for b in range(-HALF, HALF + 1):
    off = b * SP
    edge = abs(b) / HALF
    # 끝으로 갈수록 붓털이 갈라진다 (바깥 털이 먼저 끊김)
    stop = 1 - abs(rr.gauss(0, 0.05)) - edge * rr.uniform(0.05, 0.22)
    pts = []
    for i in range(0, int(n * stop)):
        x, y = path[i]
        j = min(n - 1, i + 1); k = max(0, j - 1)
        dx, dy = path[j][0] - path[k][0], path[j][1] - path[k][1]
        L = math.hypot(dx, dy) or 1
        t = i / n
        # 시작은 둥글게: 처음 6%에서 폭이 반원처럼 커진다
        g = min(1, math.sqrt(max(0, 1 - (1 - min(1, t / 0.06)) ** 2)))
        pts.append((x - dy / L * off * g, y + dx / L * off * g))
    base_w = rr.uniform(4.2, 6.2)
    dd = ImageDraw.Draw(m)
    gap_at = rr.uniform(0.55, 0.9)   # 마른 붓: 뒤쪽에서 잠깐 끊기는 털
    gap_len = rr.uniform(0.0, 0.06) if edge > 0.3 else 0
    for i, (x, y) in enumerate(pts):
        t = i / n
        if gap_at < t < gap_at + gap_len:
            continue
        w = base_w * (1 - 0.35 * max(0, (t - 0.7) / 0.3))
        dd.ellipse([s(x - w), s(y - w), s(x + w), s(y + w)], fill=255)
m = m.filter(ImageFilter.GaussianBlur(s(0.8))).point(lambda v: 255 if v > 128 else 0)
img.alpha_composite(shadow(m, (0, 10), 16, 0.45))
lay = Image.new("RGBA", (W, W), ORANGE + (0,)); lay.putalpha(m)
img.alpha_composite(lay)
if FULL:
    img = img.crop((s(100), s(100), s(924), s(924))).convert("RGB")
img.resize((1024, 1024), Image.LANCZOS).save(OUT)
