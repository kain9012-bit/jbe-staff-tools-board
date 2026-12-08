"""도교육청 주변 건물 — 카카오 로드뷰(2026.02)를 보고 건물별로 다시 만든 블렌더 모델
좌표: 블렌더 X=동, Y=북, Z=높이(m), 원점 = 본관 중심(surround.json 과 같음)
외곽선: surround.json(청사 3D 지도 자료·VWorld) 의 건물 번호로 가져옴
  830 신협 건물(사거리 모서리 파란 유리 + 서쪽 흰 석재)
  873 주차 진입 건물(흰 화강석, 빨간 P)
  700 미르피아 여성병원(베이지 석재 8층, 노란 사암 돌출부, 흰 석재 계단실+파란 유리 띠, 자주색 현관, 1층 필로티, 동쪽 짙은 발코니)
  111 회색 5층(파란 창틀, 옆면 발코니, 모서리 유리, 1층 초록 차양)
"""
import bpy, bmesh, math, sys, json

OUT = sys.argv[sys.argv.index('--') + 1]
SUR = json.load(open(sys.argv[sys.argv.index('--') + 2]))
bpy.ops.wm.read_factory_settings(use_empty=True)

def srgb(h):
    h = h.lstrip('#')
    c = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return tuple((v / 12.92) if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4 for v in c)
def mat(name, hexc, rough, metal=0.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (*srgb(hexc), 1)
    b.inputs['Roughness'].default_value = rough
    b.inputs['Metallic'].default_value = metal
    return m
M = {
    'NGlass': mat('NGlass', '#3e5f78', 0.07, 0.7),        # 창 유리(밤 창불 UV)
    'NBlueGlass': mat('NBlueGlass', '#2f6fb0', 0.05, 0.75),
    'NFrameW': mat('NFrameW', '#eef0f1', 0.5, 0.2), 'NFrameB': mat('NFrameB', '#2f5fa8', 0.45, 0.3), 'NFrameG': mat('NFrameG', '#7d848b', 0.45, 0.4),
    'NLime': mat('NLime', '#dccbaa', 0.75), 'NSand': mat('NSand', '#d3b277', 0.8), 'NWStone': mat('NWStone', '#e9e8e4', 0.7),
    'NMaroon': mat('NMaroon', '#6e2f2c', 0.6), 'NDark': mat('NDark', '#2f3338', 0.6, 0.3), 'NGray': mat('NGray', '#a3a8ac', 0.8),
    'NGranite': mat('NGranite', '#d9d9d6', 0.7), 'NGreen': mat('NGreen', '#1f6e4e', 0.6), 'NRoof': mat('NRoof', '#8f9499', 0.9),
    'NLime2': mat('NLime2', '#e6d9bd', 0.75), 'NRail': mat('NRail', '#3a3f45', 0.5, 0.6), 'NGreenBand': mat('NGreenBand', '#8cc63e', 0.5),
    'NBeige': mat('NBeige', '#ddd2bf', 0.7), 'NGraniteD': mat('NGraniteD', '#4a4c4f', 0.55, 0.1), 'NBlack': mat('NBlack', '#2b2d30', 0.6, 0.3),
    'NLGray': mat('NLGray', '#d4d6d8', 0.7), 'NTileG': mat('NTileG', '#c4c7ca', 0.65), 'NWood': mat('NWood', '#9a6a3e', 0.7),
    'NMint': mat('NMint', '#7cc4a4', 0.6), 'NOrange': mat('NOrange', '#ef7a22', 0.6), 'NRed': mat('NRed', '#d23a2c', 0.6),
    'NYellowF': mat('NYellowF', '#f2c21b', 0.6), 'NBlueF': mat('NBlueF', '#2c63b8', 0.6), 'NGreenF': mat('NGreenF', '#2f6e4a', 0.6), 'NWhite': mat('NWhite', '#f4f4f2', 0.6),
    'NTeal': mat('NTeal', '#1b9a86', 0.55), 'NNavy': mat('NNavy', '#2a3a8a', 0.55),
}
class Acc:
    def __init__(s): s.v, s.f, s.uv = [], [], []
    def quad(s, a, b, c, d, uv=((0, 0), (1, 0), (1, 1), (0, 1))):
        i = len(s.v); s.v += [a, b, c, d]; s.f.append((i, i + 1, i + 2, i + 3)); s.uv.append(uv)
ACC = {k: Acc() for k in M}
caps = []
def box(m, c, size, ang=0.0):
    cx, cy, cz = c
    sx, sy, sz = size[0] / 2, size[1] / 2, size[2] / 2
    ca, sa = math.cos(ang), math.sin(ang)
    P = lambda x, y, z: (cx + x * ca - y * sa, cy + x * sa + y * ca, cz + z)
    v = [P(x, y, z) for z in (-sz, sz) for y in (-sy, sy) for x in (-sx, sx)]
    A = ACC[m]
    A.quad(v[0], v[1], v[5], v[4]); A.quad(v[3], v[2], v[6], v[7]); A.quad(v[2], v[0], v[4], v[6])
    A.quad(v[1], v[3], v[7], v[5]); A.quad(v[4], v[5], v[7], v[6]); A.quad(v[2], v[3], v[1], v[0])
def ccw(p):
    p = [tuple(q) for q in p]
    a = sum(p[i][0] * p[(i + 1) % len(p)][1] - p[(i + 1) % len(p)][0] * p[i][1] for i in range(len(p)))
    return p if a > 0 else p[::-1]
def hull(pts):
    pts = sorted(set(pts))
    if len(pts) < 3: return pts
    def cr(o, a, b): return (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0])
    lo, up = [], []
    for q in pts:
        while len(lo) >= 2 and cr(lo[-2], lo[-1], q) <= 0: lo.pop()
        lo.append(q)
    for q in reversed(pts):
        while len(up) >= 2 and cr(up[-2], up[-1], q) <= 0: up.pop()
        up.append(q)
    return lo[:-1] + up[:-1]
def poly_of(i, cut=None):
    """자료 외곽선의 잔 계단(톱니)은 사진과 달라 볼록 외곽으로 다듬음"""
    f = SUR['b'][i][5]
    pts = [(f[k], f[k + 1]) for k in range(0, len(f), 2)]
    if cut: pts = [q for q in pts if cut(q)]
    return ccw(hull(pts))
def edges(poly):
    for i in range(len(poly)):
        a, b = poly[i], poly[(i + 1) % len(poly)]
        L = math.dist(a, b)
        if L < 0.3: continue
        ux, uy = (b[0] - a[0]) / L, (b[1] - a[1]) / L
        yield i, a, b, L, ux, uy, uy, -ux, math.atan2(b[1] - a[1], b[0] - a[0])
def wall(m, a, b, z0, z1, o=0.0, nx=0, ny=0):
    L = math.dist(a, b)
    A_ = (a[0] + nx * o, a[1] + ny * o); B_ = (b[0] + nx * o, b[1] + ny * o)
    ACC[m].quad((*A_, z0), (*B_, z0), (*B_, z1), (*A_, z1), ((0, z0), (L, z0), (L, z1), (0, z1)))
def windows(a, ux, uy, nx, ny, ang, t0, t1, floors, FL, z0, ww, wh, frame, spacing, sill=1.0, glass='NGlass', panes=3):
    """t0~t1 구간에 층마다 창(유리 + 틀 + 가운데 살)"""
    span = t1 - t0
    n = max(1, int(span / spacing))
    st = span / n
    P = lambda t, o, z: (a[0] + ux * t + nx * o, a[1] + uy * t + ny * o, z)
    for f in range(floors):
        zb = z0 + f * FL + sill
        zt = zb + wh
        for k in range(n):
            tc = t0 + st * (k + 0.5)
            w0, w1 = tc - ww / 2, tc + ww / 2
            ACC[glass].quad(P(w0, 0.04, zb), P(w1, 0.04, zb), P(w1, 0.04, zt), P(w0, 0.04, zt), ((k, f), (k + 1, f), (k + 1, f + 1), (k, f + 1)))
            box(frame, P(tc, 0.09, zb), (ww + 0.16, 0.16, 0.12), ang)
            box(frame, P(tc, 0.09, zt), (ww + 0.16, 0.16, 0.1), ang)
            for q in range(panes + 1):
                box(frame, P(w0 + ww * q / panes, 0.09, (zb + zt) / 2), (0.07, 0.14, wh), ang)
def roof(poly, z, m='NRoof'):
    caps.append((m, poly, z))
def parapet(poly, z, h, m):
    for i, a, b, L, ux, uy, nx, ny, ang in edges(poly):
        wall(m, a, b, z, z + h)
        wall(m, a, b, z, z + h, -0.3, nx, ny)

# ───── 830 신협 건물: 사거리(동북) 쪽은 회색 틀 + 파란 유리, 나머지는 흰 석재 ─────
p = poly_of(830)
H = 22.2
corner = lambda nx, ny: nx * 0.62 + ny * 0.78 > 0.15  # 동북쪽(사거리)을 보는 면
for i, a, b, L, ux, uy, nx, ny, ang in edges(p):
    P = lambda t, o, z: (a[0] + ux * t + nx * o, a[1] + uy * t + ny * o, z)
    if corner(nx, ny):
        wall('NBlueGlass', a, b, 3.8, H - 2.8, -0.3, nx, ny)
        box('NFrameG', P(L / 2, 0.0, H - 1.4), (L + 0.3, 0.5, 2.8), ang)
        box('NWStone', P(L / 2, 0.0, 1.9), (L + 0.3, 0.4, 3.8), ang)
        z = 3.8 + 3.2
        while z < H - 2.8:
            box('NFrameG', P(L / 2, 0.05, z), (L + 0.2, 0.45, 0.45), ang); z += 3.2
        t = 0.0
        while t <= L:
            box('NFrameG', P(t, 0.05, 3.8 + (H - 3.8) / 2), (0.35, 0.5, H - 3.8), ang); t += 3.2
        box('NGreenBand', P(L / 2, 0.12, 3.8 + 3.2 * 3.7), (L, 0.5, 0.35), ang)
        # 1층 가게 유리
        ACC['NGlass'].quad(P(0.4, 0.22, 0.2), P(L - 0.4, 0.22, 0.2), P(L - 0.4, 0.22, 3.2), P(0.4, 0.22, 3.2), ((0, 0), (2, 0), (2, 1), (0, 1)))
    else:
        wall('NWStone', a, b, 0, H)
        if L > 4:
            windows(a, ux, uy, nx, ny, ang, 0.8, L - 0.8, 6, 3.2, 3.6, 1.6, 1.4, 'NFrameG', 3.0, sill=0.9, panes=2)
roof(p, H)
parapet(p, H, 0.9, 'NWStone')
E830c = max((e for e in edges(p) if corner(e[6], e[7])), key=lambda e: e[3])
E830w = max((e for e in edges(p) if not corner(e[6], e[7]) and e[6] < -0.3), key=lambda e: e[3])

# ───── 873 주차 진입 건물(2층 흰 화강석 + 옥상 난간) ─────
p = poly_of(873)
H = 7.0
for i, a, b, L, ux, uy, nx, ny, ang in edges(p):
    wall('NGranite', a, b, 0, H)
    P = lambda t, o, z: (a[0] + ux * t + nx * o, a[1] + uy * t + ny * o, z)
    # 옥상 난간(철제)
    box('NRail', P(L / 2, -0.1, H + 0.55), (L, 0.05, 0.05), ang)
    for t in [x * 1.2 for x in range(int(L / 1.2) + 1)]:
        box('NRail', P(t, -0.1, H + 0.3), (0.04, 0.04, 0.6), ang)
roof(p, H)
# 북쪽 면에 차량 진입구(어두운 들임)
p873 = p

# ───── 700 미르피아 여성병원(8층) ─────
p = poly_of(700, cut=lambda q: q[1] > -131.0)  # 남쪽 작은 꼬리 빼고
FL, NF = 4.0, 8
H = FL * NF + 0.5
north = lambda nx, ny: ny > 0.6          # 도로(소태정2길) 쪽
east = lambda nx, ny: nx > 0.6
for i, a, b, L, ux, uy, nx, ny, ang in edges(p):
    P = lambda t, o, z: (a[0] + ux * t + nx * o, a[1] + uy * t + ny * o, z)
    upper = 'NLime2'
    wall('NLime', a, b, FL, H)
    wall('NDark' if north(nx, ny) else 'NLime', a, b, 0, FL)       # 1층(필로티 안쪽 그늘)
    if L > 3.5:
        windows(a, ux, uy, nx, ny, ang, 0.9, L - 0.9, NF - 1, FL, FL, 2.4, 1.35, 'NFrameW', 3.4, sill=1.1, panes=3)
    if east(nx, ny) and L > 6:
        for f in range(1, NF):  # 짙은 철제 발코니
            box('NRail', P(L * 0.55, 0.75, f * FL + 0.5), (L * 0.5, 1.5, 0.18), ang)
            box('NRail', P(L * 0.55, 1.45, f * FL + 1.0), (L * 0.5, 0.06, 1.0), ang)
roof(p, H)
parapet(p, H, 1.0, 'NLime2')
# 북쪽(도로) 면에서 가장 긴 변 기준으로 돌출부·계단실·현관
best = max((e for e in edges(p) if north(e[6], e[7])), key=lambda e: e[3])
i, a, b, L, ux, uy, nx, ny, ang = best
P = lambda t, o, z: (a[0] + ux * t + nx * o, a[1] + uy * t + ny * o, z)
box('NSand', P(L * 0.68, 0.7, FL + FL), (L * 0.6, 1.4, FL * 2 - 0.2), ang)          # 노란 사암 돌출부(2~3층)
windows((a[0] + nx * 1.4, a[1] + ny * 1.4), ux, uy, nx, ny, ang, L * 0.4, L * 0.96, 2, FL, FL, 2.4, 1.3, 'NFrameW', 3.6, sill=1.2)
box('NWStone', P(L * 0.18, 0.5, H / 2 + 1.5), (4.2, 1.0, H + 3.0), ang)            # 흰 석재 계단실(옥상 위로 조금)
box('NBlueGlass', P(L * 0.18, 1.02, H / 2 + 3.0), (0.9, 0.08, H - 6.0), ang)        # 세로 파란 유리 띠
box('NBlueGlass', P(L * 0.08, 0.9, FL * 1.5), (3.6, 1.6, FL * 2.6), ang)             # 아래 파란 유리 상자(계단)
box('NMaroon', P(L * 0.3, 0.5, 4.9), (6.0, 1.0, 2.6), ang)                            # 자주색 현관 간판 판
ACC['NGlass'].quad(P(L * 0.3 - 2.0, 0.06, 0.1), P(L * 0.3 + 2.0, 0.06, 0.1), P(L * 0.3 + 2.0, 0.06, 3.5), P(L * 0.3 - 2.0, 0.06, 3.5), ((0, 0), (2, 0), (2, 1), (0, 1)))
for t in (L * 0.55, L * 0.75, L * 0.95):                                              # 필로티 기둥
    box('NLime', P(t, 0.3, FL / 2), (0.6, 0.6, FL), ang)
SIGN_700 = dict(a=a, ux=ux, uy=uy, nx=nx, ny=ny, L=L)

# ───── 111 유리 코너 상가(5층): 남서쪽 모서리를 깎은 유리 커튼월 + 층마다 회색 띠, 4층 연두 띠(J스쿨에듀학원) ─────
#        동쪽은 회색 벽 + 파란 창틀 + 발코니, 북쪽은 창 없는 회색 벽(학원 현수막)
p = poly_of(111)
FL, NF, G = 3.6, 5, 4.2
H = G + FL * (NF - 1) + 1.2
sw = lambda nx, ny: nx < -0.25 or ny < -0.45       # 길(서쪽 소태정2길·남쪽 쑥고개로) 쪽
for i, a, b, L, ux, uy, nx, ny, ang in edges(p):
    P = lambda t, o, z: (a[0] + ux * t + nx * o, a[1] + uy * t + ny * o, z)
    if sw(nx, ny):
        # 유리 커튼월(들임) + 층 띠 + 세로 멀리언
        nk = max(1, round(L / 1.5))
        for f in range(NF - 1):
            z0, z1 = G + f * FL + 0.55, G + (f + 1) * FL - 0.05
            for k in range(nk):
                t0, t1 = L * k / nk, L * (k + 1) / nk
                ACC['NGlass'].quad(P(t0, -0.25, z0), P(t1, -0.25, z0), P(t1, -0.25, z1), P(t0, -0.25, z1), ((k, f), (k + 1, f), (k + 1, f + 1), (k, f + 1)))
            box('NLGray', P(L / 2, 0.0, G + f * FL + 0.3), (L + 0.1, 0.5, 0.6), ang)
        for k in range(nk + 1):
            box('NFrameG', P(L * k / nk, -0.15, G + (H - G) / 2), (0.08, 0.2, H - G - 1.2), ang)
        box('NLGray', P(L / 2, 0.0, H - 0.6), (L + 0.1, 0.5, 1.2), ang)
        box('NGreenBand', P(L / 2, 0.05, G + 3 * FL + 0.3), (L + 0.12, 0.52, 0.65), ang)       # 4층 연두 띠
        # 1층: 가게 유리 + 흰 간판 띠 + 초록 차양
        wall('NLGray', a, b, 0, 0.3)
        ACC['NGlass'].quad(P(0.3, 0.02, 0.3), P(L - 0.3, 0.02, 0.3), P(L - 0.3, 0.02, 3.0), P(0.3, 0.02, 3.0), ((0, 0), (2, 0), (2, 1), (0, 1)))
        box('NWhite', P(L / 2, 0.05, 3.6), (L, 0.2, 1.2), ang)
        box('NTeal', P(L / 2, 0.9, 2.95), (L - 0.6, 1.8, 0.1), ang)
    elif ny > 0.5:
        wall('NTileG', a, b, 0, H)                       # 북쪽: 창 없는 벽
    else:
        wall('NTileG', a, b, 0, H)
        if L > 3:
            windows(a, ux, uy, nx, ny, ang, 0.6, L - 0.6, NF - 1, FL, G, 1.6, 1.5, 'NFrameB', 3.0, sill=1.0, panes=2)
        if L > 6:
            for f in range(NF - 1):
                box('NTileG', P(L / 2, 0.6, G + f * FL + 0.1), (L * 0.7, 1.2, 0.2), ang)
                box('NRail', P(L / 2, 1.18, G + f * FL + 0.65), (L * 0.7, 0.05, 1.0), ang)
roof(p, H)
parapet(p, H, 0.5, 'NLGray')
E111n = max((e for e in edges(p) if e[7] > 0.5), key=lambda e: e[3])
E111s = sorted((e for e in edges(p) if sw(e[6], e[7])), key=lambda e: -e[3])

# ───── 110 베이지 타일 7층(영언니어학원·모아폴댄스, 1층 카페) ─────
p = poly_of(110)
FL, NF, G = 3.5, 7, 4.5
H = G + FL * (NF - 1) + 0.6
for i, a, b, L, ux, uy, nx, ny, ang in edges(p):
    P = lambda t, o, z: (a[0] + ux * t + nx * o, a[1] + uy * t + ny * o, z)
    wall('NBeige', a, b, G, H)
    wall('NGraniteD', a, b, 0, G)
    if L > 4:
        windows(a, ux, uy, nx, ny, ang, 1.0, L - 1.0, NF - 1, FL, G, min(5.2, L / 2.6), 1.9, 'NFrameG', min(6.0, L / 2.2), sill=0.8, glass='NBlueGlass', panes=4)
        ACC['NGlass'].quad(P(1.0, 0.03, 0.3), P(L - 1.0, 0.03, 0.3), P(L - 1.0, 0.03, 3.4), P(1.0, 0.03, 3.4), ((0, 0), (3, 0), (3, 1), (0, 1)))
roof(p, H)
parapet(p, H, 0.8, 'NBeige')
E110n = max((e for e in edges(p) if e[7] > 0.4), key=lambda e: e[3])     # 우전로(북동) 쪽
E110e = max((e for e in edges(p) if e[6] > 0.4 and e[7] < 0.4), key=lambda e: e[3])   # 소태정2길(남동) 쪽
i, a, b, L, ux, uy, nx, ny, ang = E110n
P = lambda t, o, z: (a[0] + ux * t + nx * o, a[1] + uy * t + ny * o, z)
box('NWhite', P(L * 0.55, 1.6, 3.6), (L * 0.6, 3.2, 0.15), ang)            # 카페 흰 차양
i, a, b, L, ux, uy, nx, ny, ang = E110e
P = lambda t, o, z: (a[0] + ux * t + nx * o, a[1] + uy * t + ny * o, z)
for f in range(1, 5):                                                       # 짙은 회색 돌출 틀 + 발코니
    box('NBlack', P(L * 0.55, 0.9, G + f * FL), (L * 0.45, 1.8, 0.35), ang)
box('NBlack', P(L * 0.55 - L * 0.225, 0.9, G + 2.5 * FL), (0.35, 1.8, FL * 3.3), ang)
box('NBlack', P(L * 0.55 + L * 0.225, 0.9, G + 2.5 * FL), (0.35, 1.8, FL * 3.3), ang)
box('NRail', P(L * 0.55, 1.78, G + FL + 0.6), (L * 0.45, 0.05, 1.0), ang)

# ───── 106 효천한방병원(6층): 회색 타일 + 짙은 회색 돌출 상자 + 파란 세로 유리, 1층 카페 FIDENS ─────
p = poly_of(106)
FL, NF, G = 3.4, 6, 4.4
H = G + FL * (NF - 1) + 0.8
for i, a, b, L, ux, uy, nx, ny, ang in edges(p):
    P = lambda t, o, z: (a[0] + ux * t + nx * o, a[1] + uy * t + ny * o, z)
    wall('NTileG', a, b, 0, H)
    if L > 4:
        windows(a, ux, uy, nx, ny, ang, 1.0, L - 1.0, NF - 1, FL, G, 1.8, 1.6, 'NFrameG', 3.2, sill=0.9, glass='NBlueGlass', panes=2)
roof(p, H)
parapet(p, H, 0.8, 'NTileG')
E106 = max((e for e in edges(p) if e[6] * 0.5 + e[7] * 0.85 > 0.3), key=lambda e: e[3])     # 북쪽(쑥고개로·사거리) 쪽
i, a, b, L, ux, uy, nx, ny, ang = E106
P = lambda t, o, z: (a[0] + ux * t + nx * o, a[1] + uy * t + ny * o, z)
box('NBlack', P(L * 0.42, 0.7, G + 2.4 * FL), (L * 0.42, 1.4, FL * 3.6), ang)              # 짙은 돌출 상자
windows((a[0] + nx * 1.42, a[1] + ny * 1.42), ux, uy, nx, ny, ang, L * 0.24, L * 0.6, 4, FL, G + 0.6 * FL, 2.0, 1.6, 'NFrameG', 2.6, sill=0.7, glass='NBlueGlass', panes=2)
box('NBlueGlass', P(L * 0.86, 0.15, H / 2 + 0.6), (0.9, 0.3, H - 1.0), ang)              # 세로 파란 유리 띠
ACC['NGlass'].quad(P(0.6, 0.03, 0.3), P(L * 0.75, 0.03, 0.3), P(L * 0.75, 0.03, 3.2), P(0.6, 0.03, 3.2), ((0, 0), (3, 0), (3, 1), (0, 1)))
box('NNavy', P(L * 0.12, 0.12, 3.6), (L * 0.22, 0.2, 0.8), ang)

# ───── 121 식당 줄: 남쪽 양평해장국(1층, 빨간 간판 띠 + 주황 차양), 북쪽 두거리우신탕(2층 검은 상자) ─────
p = poly_of(121)
E121 = max((e for e in edges(p) if e[6] > 0.3), key=lambda e: e[3])   # 우전로(동쪽) 쪽
i, a, b, L, ux, uy, nx, ny, ang = E121
# 남쪽 끝을 a 로
if a[1] > b[1]:
    a, b = b, a; ux, uy = -ux, -uy
P = lambda t, o, z: (a[0] + ux * t + nx * o, a[1] + uy * t + ny * o, z)
depth = 15.0
cut = L * 0.68
def slab(t0, t1, z0, z1, m):
    c0, c1 = P(t0, 0, 0), P(t1, 0, 0)
    d0, d1 = (c0[0] - nx * depth, c0[1] - ny * depth), (c1[0] - nx * depth, c1[1] - ny * depth)
    q = ccw([c0[:2], c1[:2], d1, d0])
    for j in range(4):
        wall(m, q[j], q[(j + 1) % 4], z0, z1)
    caps.append(('NRoof', q, z1))
slab(0, cut, 0, 4.6, 'NLGray')
box('NRed', P(cut / 2, 0.25, 3.9), (cut, 0.3, 1.3), ang)                        # 빨간 간판 띠
box('NOrange', P(cut / 2, 0.9, 3.0), (cut, 1.6, 0.1), ang)                      # 주황 차양
ACC['NGlass'].quad(P(0.5, 0.03, 0.6), P(cut - 0.5, 0.03, 0.6), P(cut - 0.5, 0.03, 2.9), P(0.5, 0.03, 2.9), ((0, 0), (3, 0), (3, 1), (0, 1)))
box('NWhite', P(cut / 2, 0.06, 0.3), (cut, 0.12, 0.6), ang)
slab(cut + 0.2, L, 0, 7.4, 'NBlack')
ACC['NGlass'].quad(P(cut + 1.0, 0.03, 0.2), P(L - 0.6, 0.03, 0.2), P(L - 0.6, 0.03, 3.0), P(cut + 1.0, 0.03, 3.0), ((0, 0), (2, 0), (2, 1), (0, 1)))
SIGN121 = dict(a=a, ux=ux, uy=uy, nx=nx, ny=ny, cut=cut, L=L)

# ───── 119 회색 4층(창마다 색 다른 굵은 창틀, 1층 나무 문 + 초록 박공 현관, 옥상 난간) ─────
p = poly_of(119)
FL, NF = 3.4, 4
H = FL * NF + 0.4
cols = ['NGreenF', 'NBlueF', 'NWhite', 'NYellowF', 'NWhite', 'NRed', 'NWhite', 'NGreenF', 'NBlueF', 'NWhite']
ci = 0
for i, a, b, L, ux, uy, nx, ny, ang in edges(p):
    P = lambda t, o, z: (a[0] + ux * t + nx * o, a[1] + uy * t + ny * o, z)
    wall('NLGray', a, b, 0, H)
    n = max(1, int(L / 3.6))
    for f in range(1, NF):
        for k in range(n):
            if (k + f + i) % 3 == 2: continue                # 창 배치가 불규칙
            tc = L * (k + 0.5) / n + (0.5 if f % 2 else -0.4)
            w, h = (1.6, 1.2) if (k + f) % 2 else (1.1, 0.9)
            zb = f * FL + 1.0
            fm = cols[ci % len(cols)]; ci += 1
            ACC['NGlass'].quad(P(tc - w / 2, 0.04, zb), P(tc + w / 2, 0.04, zb), P(tc + w / 2, 0.04, zb + h), P(tc - w / 2, 0.04, zb + h), ((k, f), (k + 1, f), (k + 1, f + 1), (k, f + 1)))
            for (ox, oz, sx, sz) in ((0, -0.08, w + 0.36, 0.18), (0, h + 0.08, w + 0.36, 0.18), (-w / 2 - 0.09, h / 2, 0.18, h), (w / 2 + 0.09, h / 2, 0.18, h)):
                box(fm, P(tc + ox, 0.1, zb + oz), (sx, 0.2, sz), ang)
roof(p, H)
for i, a, b, L, ux, uy, nx, ny, ang in edges(p):
    P = lambda t, o, z: (a[0] + ux * t + nx * o, a[1] + uy * t + ny * o, z)
    box('NRail', P(L / 2, -0.1, H + 0.95), (L, 0.05, 0.05), ang)
    for t in [x * 1.2 for x in range(int(L / 1.2) + 1)]:
        box('NRail', P(t, -0.1, H + 0.5), (0.04, 0.04, 0.9), ang)
E119 = max((e for e in edges(p) if e[6] > 0.3), key=lambda e: e[3])          # 주차장(동쪽) 쪽 1층
i, a, b, L, ux, uy, nx, ny, ang = E119
P = lambda t, o, z: (a[0] + ux * t + nx * o, a[1] + uy * t + ny * o, z)
for t in (L * 0.5, L * 0.82):
    box('NWood', P(t, 0.06, 1.35), (2.2, 0.12, 2.7), ang)                       # 나무 문
    box('NBeige', P(t, 0.1, 1.45), (2.6, 0.1, 2.9), ang)
box('NMint', P(L * 0.66, 0.9, 1.7), (2.4, 1.8, 3.4), ang)                       # 초록 박공 현관
box('NMint', P(L * 0.66, 0.9, 3.65), (1.4, 1.8, 0.6), ang)
box('NBlueF', P(L * 0.2, 0.7, 2.7), (2.8, 1.4, 0.12), ang)                      # 파란 차양
box('NLGray', (sum(q[0] for q in p) / 4 - 2.5, sum(q[1] for q in p) / 4 + 3, H + 1.6), (3.0, 3.0, 3.2))   # 옥탑

# ───── 115 검은 금속판 2층 상가(세로 골 판넬, 우전로 쪽 유리) ─────
p = poly_of(115)
H = 7.6
for i, a, b, L, ux, uy, nx, ny, ang in edges(p):
    P = lambda t, o, z: (a[0] + ux * t + nx * o, a[1] + uy * t + ny * o, z)
    wall('NBlack', a, b, 0, H)
    for t in [x * 0.6 for x in range(int(L / 0.6) + 1)]:
        box('NDark', P(t, 0.04, H / 2), (0.08, 0.08, H), ang)                   # 세로 골
    if nx < -0.4 and L > 5:                                                    # 우전로(서쪽): 유리 가게
        nk = int(L / 2.0)
        for k in range(nk):
            t0, t1 = L * k / nk + 0.1, L * (k + 1) / nk - 0.1
            ACC['NGlass'].quad(P(t0, 0.06, 0.2), P(t1, 0.06, 0.2), P(t1, 0.06, 3.6), P(t0, 0.06, 3.6), ((k, 0), (k + 1, 0), (k + 1, 1), (k, 1)))
roof(p, H, 'NBlack')

# ───── 95 비전타워(8층): 짙은 화강석 기둥·띠 + 파란 격자 창, 모서리(북서) 사거리 ─────
p = poly_of(95)
FL, NF, G = 3.6, 8, 4.6
H = G + FL * (NF - 1) + 1.0
for i, a, b, L, ux, uy, nx, ny, ang in edges(p):
    P = lambda t, o, z: (a[0] + ux * t + nx * o, a[1] + uy * t + ny * o, z)
    wall('NGraniteD', a, b, 0, H)
    if L > 3:
        n = max(1, round(L / 4.2))
        for f in range(NF - 1):
            zb, zt = G + f * FL + 0.5, G + (f + 1) * FL - 0.35
            for k in range(n):
                t0, t1 = L * k / n + 0.45, L * (k + 1) / n - 0.45
                ACC['NBlueGlass'].quad(P(t0, 0.03, zb), P(t1, 0.03, zb), P(t1, 0.03, zt), P(t0, 0.03, zt), ((k, f), (k + 1, f), (k + 1, f + 1), (k, f + 1)))
                for q in range(4):
                    box('NFrameW', P(t0 + (t1 - t0) * q / 3, 0.07, (zb + zt) / 2), (0.06, 0.1, zt - zb), ang)
                box('NFrameW', P((t0 + t1) / 2, 0.07, zb + (zt - zb) * 0.62), (t1 - t0, 0.1, 0.06), ang)
        ACC['NGlass'].quad(P(0.5, 0.03, 0.2), P(L - 0.5, 0.03, 0.2), P(L - 0.5, 0.03, 3.8), P(0.5, 0.03, 3.8), ((0, 0), (3, 0), (3, 1), (0, 1)))
roof(p, H)
parapet(p, H, 0.8, 'NGraniteD')
E95w = max((e for e in edges(p) if e[6] < -0.5), key=lambda e: e[3])     # 효천서로(서쪽)
E95n = max((e for e in edges(p) if e[7] > 0.5), key=lambda e: e[3])      # 쑥고개로(북쪽)

# ───── 827 상가(7층): 베이지 석재 + 갈색 반사 유리 커튼월, 오른쪽 짙은 회색 탑(FIRST CLASS) ─────
p = poly_of(827)
FL, NF, G = 3.6, 7, 4.4
H = G + FL * (NF - 1) + 1.0
for i, a, b, L, ux, uy, nx, ny, ang in edges(p):
    P = lambda t, o, z: (a[0] + ux * t + nx * o, a[1] + uy * t + ny * o, z)
    wall('NLime2', a, b, 0, H)
    if L > 5:
        nk = max(1, round((L - 3) / 1.8))
        for f in range(NF - 1):
            z0, z1 = G + f * FL + 0.2, G + (f + 1) * FL - 0.2
            for k in range(nk):
                t0, t1 = 1.5 + (L - 3) * k / nk, 1.5 + (L - 3) * (k + 1) / nk
                ACC['NGlass'].quad(P(t0, 0.05, z0), P(t1, 0.05, z0), P(t1, 0.05, z1), P(t0, 0.05, z1), ((k, f), (k + 1, f), (k + 1, f + 1), (k, f + 1)))
            box('NFrameG', P(L / 2, 0.1, G + f * FL), (L - 3, 0.12, 0.25), ang)
        ACC['NGlass'].quad(P(0.6, 0.03, 0.2), P(L - 0.6, 0.03, 0.2), P(L - 0.6, 0.03, 3.6), P(0.6, 0.03, 3.6), ((0, 0), (3, 0), (3, 1), (0, 1)))
        box('NDark', P(L / 2, 0.05, 4.0), (L, 0.15, 0.6), ang)
roof(p, H)
parapet(p, H, 0.8, 'NLime2')
E827 = max((e for e in edges(p) if e[6] < -0.3), key=lambda e: e[3])      # 효천서로(서쪽)
i, a, b, L, ux, uy, nx, ny, ang = E827
P = lambda t, o, z: (a[0] + ux * t + nx * o, a[1] + uy * t + ny * o, z)
box('NGraniteD', P(L * 0.9, 0.5, H / 2 + 1.5), (L * 0.2, 1.0, H + 3.0), ang)    # 짙은 회색 탑
box('NRed', P(L * 0.55, 0.9, 3.0), (5.0, 1.8, 0.12), ang)                      # 소담 빨간 차양

# ───── 105 회색 6층 상가(바른정한의원·세븐일레븐): 회색 벽 + 모서리 짙은 유리 ─────
p = poly_of(105)
FL, NF, G = 3.4, 6, 4.2
H = G + FL * (NF - 1) + 0.8
for i, a, b, L, ux, uy, nx, ny, ang in edges(p):
    P = lambda t, o, z: (a[0] + ux * t + nx * o, a[1] + uy * t + ny * o, z)
    wall('NTileG', a, b, 0, H)
    if L > 4:
        windows(a, ux, uy, nx, ny, ang, 1.0, L - 1.0, NF - 1, FL, G, 1.3, 1.6, 'NFrameG', 3.2, sill=1.0, panes=1)
        wall('NBlack', (a[0] + nx * 0.03, a[1] + ny * 0.03), (b[0] + nx * 0.03, b[1] + ny * 0.03), 0.0, G)
        ACC['NGlass'].quad(P(0.8, 0.06, 0.3), P(L - 0.8, 0.06, 0.3), P(L - 0.8, 0.06, 3.3), P(0.8, 0.06, 3.3), ((0, 0), (3, 0), (3, 1), (0, 1)))
roof(p, H)
parapet(p, H, 0.8, 'NTileG')
E105 = max((e for e in edges(p) if e[6] > 0.3), key=lambda e: e[3])        # 효천서로(동쪽)

# ───── 메시 ─────
for name, A in ACC.items():
    if not A.f: continue
    me = bpy.data.meshes.new(name)
    me.from_pydata(A.v, [], A.f)
    uvl = me.uv_layers.new(name='UVMap')
    for pi, poly in enumerate(me.polygons):
        for j, li in enumerate(poly.loop_indices):
            uvl.data[li].uv = A.uv[pi][j]
    ob = bpy.data.objects.new('NB_' + name, me)
    ob.data.materials.append(M[name])
    bpy.context.scene.collection.objects.link(ob)
for m, poly, z in caps:
    bm = bmesh.new()
    vs = [bm.verts.new((q[0], q[1], z)) for q in poly]
    f = bm.faces.new(vs)
    bmesh.ops.triangulate(bm, faces=[f])
    me = bpy.data.meshes.new('cap'); bm.to_mesh(me); bm.free()
    me.uv_layers.new(name='UVMap')
    ob = bpy.data.objects.new('NBcap', me)
    ob.data.materials.append(M[m])
    bpy.context.scene.collection.objects.link(ob)
for ob in bpy.context.scene.objects:
    for pp in ob.data.polygons: pp.use_smooth = False
# 같은 재질끼리 합침(파일 크기·그리기 횟수 줄이기)
by = {}
for ob in bpy.context.scene.objects:
    by.setdefault(ob.data.materials[0].name, []).append(ob)
for name, obs in by.items():
    bpy.ops.object.select_all(action='DESELECT')
    for o in obs: o.select_set(True)
    bpy.context.view_layer.objects.active = obs[0]
    if len(obs) > 1: bpy.ops.object.join()
bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', export_yup=True, export_draco_mesh_compression_enable=True, export_draco_mesh_compression_level=7, export_draco_position_quantization=14, export_draco_texcoord_quantization=12)
# 간판 자리(엔진이 글자 판으로 붙임)
a, ux, uy, nx, ny, L = (SIGN_700[k] for k in ('a', 'ux', 'uy', 'nx', 'ny', 'L'))
def at(t, o): return [round(a[0] + ux * t + nx * o, 2), round(a[1] + uy * t + ny * o, 2)]
def sg(E, t0, t1, z0, z1, o, **kw):
    i, a2, b2, L2, ux2, uy2, nx2, ny2, ang2 = E
    f = lambda t: [round(a2[0] + ux2 * t + nx2 * o, 2), round(a2[1] + uy2 * t + ny2 * o, 2)]
    return {'p0': f(t0), 'p1': f(t1), 'z0': z0, 'z1': z1, 'n': [round(nx2, 4), round(ny2, 4)], **kw}
Lc, Lw = E830c[3], E830w[3]
signs = [
    sg(E830c, Lc * 0.5 - 3.5, Lc * 0.5 + 3.5, 22.2 - 2.4, 22.2 - 0.4, 0.3, t='신협', bg='', fg='#ffffff', stroke='#3a3f46', font=900),
    sg(E830c, Lc * 0.5 - 5.5, Lc * 0.5 + 5.5, 12.2, 13.3, 0.4, t='키수술·성장치료', bg='#d9dcdf', fg='#1f4f9c', font=900),
    sg(E830c, Lc * 0.5 - 3.5, Lc * 0.5 + 3.5, 3.0, 3.75, 0.3, t='HOLLYS', bg='#f4f4f2', fg='#2a2f38', font=900),
    sg(E830w, Lw * 0.5 - min(6, Lw * 0.45), Lw * 0.5 + min(6, Lw * 0.45), 16.5, 19.0, 0.08, t='박영삼 세이유외과 063)222-0325', bg='#1f3f8f', fg='#ffffff', font=900),
    sg(E111n, E111n[3] * 0.15, E111n[3] * 0.85, 11.0, 13.0, 0.1, t='J스쿨에듀학원', bg='#1d3f2e', fg='#d8f08a', font=900),
    sg(E111s[0], E111s[0][3] * 0.05, E111s[0][3] * 0.5, 3.1, 4.1, 0.2, t='해물나라 동태탕', bg='#ffffff', fg='#7a1f1f', font=900),
    sg(E111s[0], E111s[0][3] * 0.52, E111s[0][3] * 0.95, 3.1, 4.1, 0.2, t='해물나라 동태탕', bg='#ffffff', fg='#1f4f9c', font=900),
    sg(E111s[0], E111s[0][3] * 0.15, E111s[0][3] * 0.85, 0.5, 1.2, 0.35, t='물메기탕·갈치조림·동태탕', bg='#ffffff', fg='#c8202b', font=900),
    sg(E111s[0], E111s[0][3] * 0.25, E111s[0][3] * 0.75, 15.3, 16.3, 0.32, t='J스쿨에듀학원', bg='', fg='#e9ff9a', stroke='#1d3f2e', font=900),
    sg(E110n, E110n[3] * 0.4, E110n[3] * 0.85, 4.5 + 3.5 * 5 + 2.2, 4.5 + 3.5 * 5 + 3.3, 0.1, t='영언니어학원', bg='#ddd2bf', fg='#3a3f46', font=900),
    sg(E110n, E110n[3] * 0.32, E110n[3] * 0.85, 4.5 + 3.5 * 1 + 2.5, 4.5 + 3.5 * 1 + 3.4, 0.1, t='모아폴댄스', bg='#ffffff', fg='#2a2f38', font=900),
    sg(E110n, E110n[3] * 0.35, E110n[3] * 0.8, 3.75, 4.3, 0.1, t='CAFE RED BRICKS', bg='', fg='#a0412b', stroke='#ffffff', font=800),
    sg(E110e, E110e[3] * 0.4, E110e[3] * 0.7, 3.5, 4.3, 0.1, t='3225-0052', bg='#f2c21b', fg='#2a2f38', font=900),
    sg(E106, E106[3] * 0.02, E106[3] * 0.36, 7.4, 9.0, 0.3, t='365진료', bg='#f2c21b', fg='#1f3a8a', font=900),
    sg(E106, E106[3] * 0.36, E106[3] * 0.82, 7.4, 9.0, 0.3, t='효천한방병원', bg='#2a3a8a', fg='#ffd42a', font=900),
    sg(E106, E106[3] * 0.02, E106[3] * 0.82, 5.2, 7.3, 0.3, t='평일매일 야간진료', bg='#f2c21b', fg='#2a2f38', font=900),
    sg(E106, E106[3] * 0.3, E106[3] * 0.55, 3.4, 4.1, 0.2, t='FIDENS', bg='#ffffff', fg='#2a2f38', font=800),
    sg(E106, E106[3] * 0.4, E106[3] * 0.75, 22.2 - 1.0, 22.2 + 0.4, 0.1, t='효천한방병원', bg='', fg='#e0602a', stroke='#ffffff', font=900),
    sg(E106, E106[3] * 0.9, E106[3] * 1.0, 5.0, 19.0, 0.3, t='도수치료 운동재활 추나요법 자동차보험 수술후재활 효천한방병원 063-274-0365', bg='#ffffff', fg='#1f3a6a', vert=True, font=800),
    {'p0': at(L * 0.3 - 2.7, 1.02), 'p1': at(L * 0.3 + 2.7, 1.02), 'z0': 5.15, 'z1': 6.0, 'n': [round(nx, 4), round(ny, 4)], 't': '미르피아', 'bg': '', 'fg': '#ffffff', 'font': 900},
    {'p0': at(L * 0.3 - 2.5, 1.02), 'p1': at(L * 0.3 + 2.5, 1.02), 'z0': 4.25, 'z1': 4.75, 'n': [round(nx, 4), round(ny, 4)], 't': "Mirpia Women's Hospital", 'bg': '#8f949a', 'fg': '#ffffff', 'font': 700},
]
a, ux, uy, nx, ny, cut, L1 = (SIGN121[k] for k in ('a', 'ux', 'uy', 'nx', 'ny', 'cut', 'L'))
E121s = (0, a, (a[0] + ux * L1, a[1] + uy * L1), L1, ux, uy, nx, ny, 0)
signs += [
    sg(E121s, 0.3, cut - 0.3, 3.35, 4.45, 0.42, t='양평해장국&감자탕', bg='#d23a2c', fg='#ffffff', font=900),
    sg(E121s, cut + 0.8, L1 - 0.5, 4.2, 6.8, 0.06, t='두거리우신탕', bg='#2b2d30', fg='#ffffff', font=900),
]
# 도교육청 별관 서쪽 면 현수막(로드뷰: 파란 바탕 「3년 연속 최우수교육청 선정」)
QA, QD = (-46.0, -63.0), (-31.0, -101.0)
Lq = math.dist(QA, QD); uxq, uyq = (QD[0] - QA[0]) / Lq, (QD[1] - QA[1]) / Lq; nq = (-uyq, uxq)
if nq[0] > 0: nq = (-nq[0], -nq[1])
E_annex = (0, QA, QD, Lq, uxq, uyq, nq[0], nq[1], 0)
signs.append(sg(E_annex, Lq * 0.3, Lq * 0.62, 9.5, 17.5, 0.12, t='3년 연속 최우수교육청 선정', bg='#1f5fc0', fg='#ffffff', hl='#ffd42a', font=900, vert=False))
signs += [
    sg(E95n, E95n[3] * 0.05, E95n[3] * 0.85, 4.6 + 3.6 * 7 - 1.2, 4.6 + 3.6 * 7 + 0.4, 0.2, t='우주메디웰의원', bg='', fg='#ffffff', stroke='#1f3a6a', font=900),
    sg(E95n, E95n[3] * 0.05, E95n[3] * 0.85, 4.6 + 3.6 * 6 - 0.2, 4.6 + 3.6 * 6 + 0.6, 0.2, t='통증·혈관·비만·기능의학 클리닉', bg='', fg='#ffffff', stroke='#1f3a6a', font=800),
    sg(E95n, E95n[3] * 0.1, E95n[3] * 0.8, 4.6 + 3.6 * 5 - 0.2, 4.6 + 3.6 * 5 + 0.6, 0.2, t='우주메디웰의원 혈관클리닉', bg='', fg='#3fb36a', stroke='#ffffff', font=800),
    sg(E95w, E95w[3] * 0.45, E95w[3] * 0.95, 4.6 + 3.6 * 3 + 0.0, 4.6 + 3.6 * 3 + 0.8, 0.2, t='전주 진로 진학 센터', bg='', fg='#ffd42a', stroke='#c8202b', font=900),
    sg(E95w, E95w[3] * 0.55, E95w[3] * 0.8, 4.6 + 3.6 * 3 + 0.9, 4.6 + 3.6 * 3 + 1.6, 0.2, t='GoodRich', bg='#ef7a22', fg='#ffffff', font=900),
    sg(E95w, E95w[3] * 0.05, E95w[3] * 0.48, 4.6 + 3.6 * 2 + 0.4, 4.6 + 3.6 * 2 + 1.3, 0.2, t='비전타워 분양사무소 236-8859', bg='#ec4a8c', fg='#ffffff', font=900),
    sg(E95n, E95n[3] * 0.1, E95n[3] * 0.45, 4.6 + 3.6 * 2 + 0.2, 4.6 + 3.6 * 2 + 1.5, 0.2, t='병·의원 우대', bg='#d81f4a', fg='#ffffff', font=900),
    sg(E95w, E95w[3] * 0.5, E95w[3] * 0.85, 4.0, 4.7, 0.2, t='SIMMONS', bg='', fg='#ffffff', stroke='#2a2f38', font=800),
    sg(E95n, E95n[3] * 0.55, E95n[3] * 0.85, 4.0, 4.7, 0.2, t='SIMMONS', bg='', fg='#ffffff', stroke='#2a2f38', font=800),
    sg(E827, E827[3] * 0.08, E827[3] * 0.6, 4.4 + 3.6 * 4 + 0.4, 4.4 + 3.6 * 4 + 1.2, 0.12, t='세무회계', bg='', fg='#e0b040', stroke='#3a2a10', font=900),
    sg(E827, E827[3] * 0.05, E827[3] * 0.55, 4.4 + 3.6 * 1 + 0.6, 4.4 + 3.6 * 1 + 1.3, 0.15, t='오정훈헤어', bg='#2b2d30', fg='#ffffff', font=800),
    sg(E827, E827[3] * 0.03, E827[3] * 0.33, 4.25, 4.95, 0.15, t='리빙부동산', bg='#2b2d30', fg='#f2c21b', font=900),
    sg(E827, E827[3] * 0.45, E827[3] * 0.62, 3.95, 4.55, 0.95, t='소담', bg='', fg='#ffffff', stroke='#7a1f1f', font=900),
    sg(E827, E827[3] * 0.82, E827[3] * 0.98, 3.95, 4.6, 0.2, t='EDIYA', bg='#1f3a8a', fg='#ffffff', font=900),
    sg(E827, E827[3] * 0.82, E827[3] * 0.98, 4.4 + 3.6 * 3, 4.4 + 3.6 * 3 + 1.3, 1.05, t='FIRST CLASS', bg='', fg='#ffffff', stroke='#2a2f38', font=900),
    sg(E105, E105[3] * 0.15, E105[3] * 0.85, 4.2 + 3.4 * 1 + 0.3, 4.2 + 3.4 * 1 + 1.0, 0.1, t='바른정한의원', bg='#2b2d30', fg='#ffffff', font=900),
    sg(E105, E105[3] * 0.2, E105[3] * 0.5, 4.2 + 3.4 * 2 + 0.5, 4.2 + 3.4 * 2 + 1.2, 0.1, t='여성시대', bg='#f2c21b', fg='#2a2f38', font=900),
    sg(E105, E105[3] * 0.55, E105[3] * 0.95, 4.2 + 3.4 * 3 + 0.3, 4.2 + 3.4 * 3 + 1.6, 0.1, t='영어수학', bg='#e0483a', fg='#ffffff', font=900),
    sg(E105, E105[3] * 0.05, E105[3] * 0.14, 4.2 + 3.4 * 2, 4.2 + 3.4 * 4 + 1.0, 0.1, t='24 애완용품 할인매장', bg='#e0483a', fg='#ffffff', vert=True, font=900),
    sg(E105, E105[3] * 0.4, E105[3] * 0.8, 3.4, 4.0, 0.08, t='7-ELEVEN', bg='', fg='#ffffff', stroke='#1b8a5a', font=900),
    sg(E105, E105[3] * 0.1, E105[3] * 0.38, 2.4, 3.2, 0.08, t='복권판매점', bg='#c8202b', fg='#ffffff', font=900),
]
# 효천한방병원 남쪽 면: 남색 큰 광고판 + 옥상 cafe 글자(로드뷰)
E106s = max((e for e in edges(poly_of(106)) if e[7] < -0.4), key=lambda e: e[3])
signs += [
    sg(E106s, E106s[3] * 0.1, E106s[3] * 0.55, 10.0, 15.0, 0.15, t='허리 관절은 효천한방병원', bg='#1f2f6a', fg='#ffffff', font=900),
    sg(E106s, E106s[3] * 0.1, E106s[3] * 0.3, 22.2 + 0.9, 22.2 + 2.1, 0.1, t='cafe', bg='', fg='#ffffff', stroke='#3a3f46', font=700),
]
# 도교육청 본관 북쪽 면 서쪽 끝 세로 현수막(로드뷰: 파란 바탕 「3년 연속 최우수교육청 선정」)
QA2, QB2 = (-42.6, -17.7), (4.0, 8.1)
Lr = math.dist(QA2, QB2); uxr, uyr = (QB2[0] - QA2[0]) / Lr, (QB2[1] - QA2[1]) / Lr
nr = (-uyr, uxr)
if nr[1] < 0: nr = (-nr[0], -nr[1])
E_hqn = (0, QA2, QB2, Lr, uxr, uyr, nr[0], nr[1], 0)
for k, (txt, col) in enumerate([('3년 연속', '#ffd42a'), ('최우수', '#ffffff'), ('교육청', '#ffffff'), ('선정', '#ffffff')]):
    z1 = 32.5 - k * 4.4
    signs.append(sg(E_hqn, Lr * 0.03, Lr * 0.19, z1 - 4.4, z1, 0.75, t=txt, bg='#1f4fb0', fg=col, font=900))
# 글씨는 도교육청 현수막만 남기고, 상가·업체 간판은 글씨 없이 바탕 판만(상호·전화번호를 넣지 않음)
PUBLIC_T = ('3년 연속 최우수교육청 선정', '3년 연속', '최우수', '교육청', '선정')
for sg_ in signs:
    if sg_['t'] not in PUBLIC_T: sg_['t'] = ''
signs = [sg_ for sg_ in signs if sg_['t'] or sg_['bg']]
json.dump({'ids': [830, 873, 700, 111, 110, 106, 121, 119, 115, 95, 827, 105], 'signs': signs}, open(OUT.replace('.glb', '.json'), 'w'), ensure_ascii=False)
print('OK', OUT, sum(len(o.data.polygons) for o in bpy.context.scene.objects))
