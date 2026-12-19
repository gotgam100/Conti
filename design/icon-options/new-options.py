# 앱 아이콘 새 시안 6가지 (C 모양 제외). 모든 그림은 둥근 네모 안으로 잘라서 맥에서 꽉 차게 보인다.
# 쓰는 법: python3 new-options.py <1~6> <출력.png> [full]  (full = 아이패드용, 모서리까지 꽉 찬 네모)
import sys, os
K, OUT = int(sys.argv[1]), sys.argv[2]
src = open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "base.py")).read()
FULL = len(sys.argv) > 3 and sys.argv[3] == "full"
if FULL:
    old = 'ImageDraw.Draw(bg_mask).rounded_rectangle([s(100), s(100), s(924), s(924)], radius=s(185), fill=255)'
    assert old in src
    src = src.replace(old, 'ImageDraw.Draw(bg_mask).rectangle([0, 0, W, W], fill=255)')
exec(src.split("# 2) 종이")[0] if K == 6 else src)
from PIL import ImageChops
WHITE = PAPER; DARK = (48, 48, 50); DEEP = (168, 74, 44)

def pmask(*polys):
    m = Image.new("L", (W, W), 0); dd = ImageDraw.Draw(m)
    for p in polys: dd.polygon([(s(x), s(y)) for x, y in p], fill=255)
    return m
def box(x0, y0, x1, y1): return [(x0, y0), (x1, y0), (x1, y1), (x0, y1)]
def put(m, color, sh=False, alpha=255):
    m = ImageChops.multiply(m, bg_mask)
    if sh:
        z = shadow(m, (0, 10), 16, 0.45); z.putalpha(ImageChops.multiply(z.getchannel("A"), bg_mask)); img.alpha_composite(z)
    l = Image.new("RGBA", (W, W), color + (0,)); l.putalpha(m.point(lambda v: v * alpha // 255)); img.alpha_composite(l)
def circle(x, y, r):
    m = Image.new("L", (W, W), 0); ImageDraw.Draw(m).ellipse([s(x - r), s(y - r), s(x + r), s(y + r)], fill=255); return m

if K == 1:  # 슬레이트
    C = (672, 400); A = 4
    R = lambda p: rot(p, *C, A)
    body, low = R(box(490, 350, 856, 590)), R(box(490, 290, 856, 350))
    hinge = (490, 292)
    U = lambda p: R(rot(p, *hinge, -15))
    up = U(box(490, 232, 856, 292))
    put(pmask(body, low, up), ORANGE, True)
    for f, y0, y1, k in ((R, 290, 350, 34), (U, 232, 292, -34)):
        edge = pmask(f(box(490, y0, 856, y1)))
        st = pmask(*[f([(x + k, y0), (x + k + 46, y0), (x + 46, y1), (x, y1)]) for x in range(424, 900, 92)])
        put(ImageChops.multiply(edge, st), WHITE)
    put(pmask(R(box(490, 346, 856, 354))), DEEP)
    put(pmask(R(box(524, 400, 822, 416)), R(box(524, 470, 822, 486)), R(box(664, 486, 680, 560))), WHITE)
elif K == 2:  # 연필
    tip = (452, 590); A = -47
    R = lambda p: rot([(tip[0] + x, tip[1] + y) for x, y in p], *tip, A)
    h = 62
    put(pmask(R([(0, 0), (130, -h), (900, -h), (900, h), (130, h)])), ORANGE, True)
    put(pmask(R([(130, -h), (900, -h), (900, -h / 3), (130, -h / 3)])), (224, 130, 95))
    put(pmask(R([(130, h / 3), (900, h / 3), (900, h), (130, h)])), DEEP)
    put(pmask(R([(0, 0), (130, -h), (152, -h * .66), (130, -h / 3), (152, 0), (130, h / 3), (152, h * .66), (130, h)])), (240, 214, 180))
    put(pmask(R([(0, 0), (48, -h * 48 / 130), (48, h * 48 / 130)])), DARK)
elif K == 3:  # 뷰파인더
    x0, y0, x1, y1, t, L = 440, 196, 850, 500, 38, 118
    ps = []
    for (x, dx) in ((x0, 1), (x1, -1)):
        for (y, dy) in ((y0, 1), (y1, -1)):
            ps += [[(x, y), (x + dx * L, y), (x + dx * L, y + dy * t), (x, y + dy * t)], [(x, y), (x + dx * t, y), (x + dx * t, y + dy * L), (x, y + dy * L)]]
    m = ImageChops.lighter(pmask(*ps), circle(645, 348, 40))
    put(m, ORANGE, True)
elif K == 4:  # 튀어나온 한 컷
    C = (650, 400); R = lambda p: rot(p, *C, 6)
    put(pmask(R(box(440, 264, 860, 536))), WHITE, True)
    put(pmask(R(box(460, 284, 840, 516))), ORANGE)
    hd = R([(650, 366)])[0]
    inner = pmask(R(box(460, 284, 840, 516)))
    fig = ImageChops.lighter(circle(*hd, 44), pmask(R([(556, 516), (584, 428), (716, 428), (744, 516)])))
    put(ImageChops.multiply(fig, inner), WHITE)
elif K == 5:  # 플로어 플랜 카메라와 화각
    A = 135; C = (748, 270)
    R = lambda p: rot([(C[0] + x, C[1] + y) for x, y in p], *C, A)
    put(pmask(R([(70, 0), (470, -205), (470, 205)])), ORANGE, alpha=150)
    put(pmask(R(box(-120, -72, 50, 72)), R([(44, -26), (100, -58), (100, 58), (44, 26)])), ORANGE, True)
    for x in (-72, 2): put(circle(*R([(x, 0)])[0], 25), WHITE)
else:  # 종이 없이 큰 칸 세 개
    R = lambda p: rot(p, 512, 512, -3.6)
    a, b, c = box(246, 250, 778, 490), box(246, 526, 500, 774), box(536, 526, 778, 774)
    put(pmask(R(a), R(c)), WHITE, True); put(pmask(R(b)), ORANGE, True)
    put(pmask(R([(246, 490), (400, 330), (500, 430), (580, 360), (710, 490)])), INK)
    put(circle(*R([(680, 326)])[0], 34), ORANGE)
    put(circle(*R([(373, 616)])[0], 42), WHITE); put(pmask(R([(290, 774), (314, 678), (432, 678), (456, 774)])), WHITE)
    put(pmask(R(box(572, 574, 742, 596))), INK); put(pmask(R(box(572, 630, 742, 648)), R(box(572, 682, 690, 700))), LIGHT)
if FULL: img = img.crop((s(100), s(100), s(924), s(924))).convert("RGB")
img.resize((1024, 1024), Image.LANCZOS).save(OUT)
