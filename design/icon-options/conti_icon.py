import math, sys
from PIL import Image, ImageDraw, ImageFilter

S = 4  # 4배로 그린 뒤 줄인다
W = 1024 * S
def s(v): return int(round(v * S))

BG_TOP = (69, 69, 72); BG_BOT = (31, 31, 34)
PAPER = (249, 249, 249); INK = (87, 87, 86); LIGHT = (200, 200, 198)
ORANGE = (207, 102, 67)

def rot(pts, cx, cy, deg):
    a = math.radians(deg)
    return [(cx + (x - cx) * math.cos(a) - (y - cy) * math.sin(a), cy + (x - cx) * math.sin(a) + (y - cy) * math.cos(a)) for x, y in pts]

def shadow(mask, off, blur, alpha):
    sh = Image.new("RGBA", (W, W), (0, 0, 0, 0))
    a = mask.point(lambda v: int(v * alpha))
    sh.putalpha(a)
    sh = sh.transform(sh.size, Image.AFFINE, (1, 0, -s(off[0]), 0, 1, -s(off[1])))
    return sh.filter(ImageFilter.GaussianBlur(s(blur)))

img = Image.new("RGBA", (W, W), (0, 0, 0, 0))

# 1) 바탕: 둥근 네모 + 위→아래 그라데이션 + 그림자
bg_mask = Image.new("L", (W, W), 0)
ImageDraw.Draw(bg_mask).rounded_rectangle([s(100), s(100), s(924), s(924)], radius=s(185), fill=255)
img.alpha_composite(shadow(bg_mask, (0, 10), 18, 0.45))
grad = Image.new("RGBA", (W, W))
gd = ImageDraw.Draw(grad)
for y in range(W):
    t = min(1, max(0, (y - s(100)) / s(824)))
    c = tuple(int(BG_TOP[i] + (BG_BOT[i] - BG_TOP[i]) * t) for i in range(3))
    gd.line([(0, y), (W, y)], fill=c + (255,))
bg = Image.new("RGBA", (W, W), (0, 0, 0, 0)); bg.paste(grad, (0, 0), bg_mask)
img.alpha_composite(bg)

# 2) 종이: 살짝 기울인 흰 종이 위에 콘티 칸 세 줄 (프레임 + 설명줄)
ANG = -3.6
px0, py0, px1, py1 = 262, 238, 702, 806
cx, cy = (px0 + px1) / 2, (py0 + py1) / 2
layer = Image.new("RGBA", (W, W), (0, 0, 0, 0))
d = ImageDraw.Draw(layer)
def poly(pts, **kw): d.polygon([(s(x), s(y)) for x, y in rot(pts, cx, cy, ANG)], **kw)
def rect(x0, y0, x1, y1, fill): poly([(x0, y0), (x1, y0), (x1, y1), (x0, y1)], fill=fill)
def frame(x0, y0, x1, y1, t=7):
    rect(x0, y0, x1, y0 + t, INK); rect(x0, y1 - t, x1, y1, INK)
    rect(x0, y0, x0 + t, y1, INK); rect(x1 - t, y0, x1, y1, INK)
paper_pts = [(px0, py0), (px1, py0), (px1, py1), (px0, py1)]
pm = Image.new("L", (W, W), 0)
ImageDraw.Draw(pm).polygon([(s(x), s(y)) for x, y in rot(paper_pts, cx, cy, ANG)], fill=255)
img.alpha_composite(shadow(pm, (0, 8), 14, 0.5))
poly(paper_pts, fill=PAPER)
# 씬 머리줄
rect(300, 276, 664, 300, INK)
# 콘티 세 칸
rows = [330, 488, 646]
for i, y in enumerate(rows):
    fx0, fx1 = 300, 498
    fy0, fy1 = y, y + 122
    frame(fx0, fy0, fx1, fy1)
    # 프레임 안 간단한 그림 (지평선 · 인물)
    if i == 0:
        rect(fx0 + 18, fy1 - 40, fx1 - 18, fy1 - 33, LIGHT)
        poly([(fx0 + 120, fy1 - 33), (fx0 + 150, fy0 + 46), (fx0 + 180, fy1 - 33)], fill=LIGHT)
    elif i == 1:
        d.ellipse([s(v) for v in (0, 0, 0, 0)])
        circ = rot([(fx0 + 92, fy0 + 52)], cx, cy, ANG)[0]
        d.ellipse([s(circ[0] - 17), s(circ[1] - 17), s(circ[0] + 17), s(circ[1] + 17)], fill=LIGHT)
        poly([(fx0 + 62, fy1 - 14), (fx0 + 72, fy0 + 76), (fx0 + 112, fy0 + 76), (fx0 + 122, fy1 - 14)], fill=LIGHT)
    else:
        rect(fx0 + 30, fy0 + 30, fx0 + 86, fy1 - 30, LIGHT)
        rect(fx0 + 104, fy0 + 52, fx1 - 30, fy1 - 30, LIGHT)
    # 설명줄
    for k, (w, dy) in enumerate([(132, 8), (106, 36), (120, 64)]):
        rect(520, y + dy, 520 + w, y + dy + 14, INK if k == 0 else LIGHT)
img.alpha_composite(layer)

# 3) 주황 굵은 화살표 (카메라 무빙 기호): 종이 오른쪽 위를 덮고 바탕 밖으로 살짝
ax0, ay0, ax1, ay1 = 520, 520, 900, 170   # 꼬리 → 끝
L = math.hypot(ax1 - ax0, ay1 - ay0); ux, uy = (ax1 - ax0) / L, (ay1 - ay0) / L
t = 46; hl = 190; hw = 128
def ap(tt, n): return (ax0 + ux * tt - uy * n, ay0 + uy * tt + ux * n)
b = L - hl
arrow = [ap(0, -t), ap(b, -t), ap(b, -hw), ap(L, 0), ap(b, hw), ap(b, t), ap(0, t)]
am = Image.new("L", (W, W), 0)
ImageDraw.Draw(am).polygon([(s(x), s(y)) for x, y in arrow], fill=255)
img.alpha_composite(shadow(am, (0, 10), 16, 0.45))
al = Image.new("RGBA", (W, W), ORANGE + (0,)); al.putalpha(am)
img.alpha_composite(al)

out = img.resize((1024, 1024), Image.LANCZOS)
out.save(sys.argv[1])
