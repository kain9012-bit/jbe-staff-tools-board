"""전북교육청 청사(본관·전면동·게이트타워) — 블렌더 모델링 스크립트
좌표: 블렌더 X=동, Y=북, Z=높이(m), 원점 = 본관 중심 → glTF(+Y 위)로 내보내면 three (x, h, -y)
드론 사진(2024-05-10) 기준 어림: 본관 8층 커튼월(로비 2개층 5.5m + 업무 6개층 4m),
전면 저층동(회색 금속 틀 + 기운 유리), 게이트타워(흰 격자 틀 + 유리 + 날개 지붕).
만든 뒤 용량 줄이기(필수): npx @gltf-transform/cli meshopt 입력.glb src/plaza/출력.glb --level medium
"""
import bpy, bmesh, math, random, sys
from mathutils import Vector

OUT = sys.argv[sys.argv.index('--') + 1] if '--' in sys.argv else '/tmp/hqb/hq.glb'
random.seed(7)
bpy.ops.wm.read_factory_settings(use_empty=True)

# ───────── 재질 ─────────
def mat(name, col, rough, metal=0.0, alpha=1.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (*col, 1)
    b.inputs['Roughness'].default_value = rough
    b.inputs['Metallic'].default_value = metal
    if alpha < 1:
        b.inputs['Alpha'].default_value = alpha
    # 꼭짓점 색(유리 판마다 살짝 다른 빛깔)을 곱함
    if name.startswith('Glass'):
        vc = m.node_tree.nodes.new('ShaderNodeVertexColor')
        vc.layer_name = 'Col'
        mix = m.node_tree.nodes.new('ShaderNodeMix')
        mix.data_type = 'RGBA'
        mix.blend_type = 'MULTIPLY'
        mix.inputs['Factor'].default_value = 1.0
        mix.inputs[6].default_value = (*col, 1)
        m.node_tree.links.new(vc.outputs['Color'], mix.inputs[7])
        m.node_tree.links.new(mix.outputs[2], b.inputs['Base Color'])
    return m

def srgb(h):
    h = h.lstrip('#')
    c = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return tuple((v / 12.92) if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4 for v in c)

M = {
    'Glass': mat('Glass', srgb('#3f6f86'), 0.06, 0.85),          # 업무층 커튼월(청록빛 반사 유리)
    'GlassLobby': mat('GlassLobby', srgb('#4d7184'), 0.05, 0.6),  # 로비 유리(조금 투명한 빛)
    'GlassTower': mat('GlassTower', srgb('#2f4a5e'), 0.08, 0.7),
    'Alu': mat('Alu', srgb('#c9ced3'), 0.35, 0.8),                # 멀리언·창틀
    'Band': mat('Band', srgb('#e4e7ea'), 0.45, 0.35),             # 층마다 흰 띠(스팬드럴)
    'Panel': mat('Panel', srgb('#8f969e'), 0.42, 0.55),           # 전면동 회색 금속 패널
    'Concrete': mat('Concrete', srgb('#e9e9e6'), 0.8, 0.0),       # 게이트타워 흰 틀
    'Roof': mat('Roof', srgb('#9a9fa3'), 0.9, 0.0),
    'Dark': mat('Dark', srgb('#2b3038'), 0.6, 0.2),
    'Steel': mat('Steel', srgb('#d7dadd'), 0.4, 0.7),
    'Tile': mat('Tile', srgb('#c8a37f'), 0.85, 0.0),             # 별관 베이지 타일
    'TileDark': mat('TileDark', srgb('#a9855f'), 0.9, 0.0),       # 타일 벽 세로 홈
    'Solar': mat('Solar', srgb('#1b2a47'), 0.22, 0.55),           # 태양광 판
    'Garden': mat('Garden', srgb('#4f7234'), 0.95, 0.0),          # 옥상 정원
}

# 재질별로 꼭짓점·면을 모아 한 덩어리로
class Acc:
    def __init__(self):
        self.v, self.f, self.uv, self.col = [], [], [], []
    def quad(self, a, b, c, d, uv=((0, 0), (1, 0), (1, 1), (0, 1)), col=(1, 1, 1)):
        i = len(self.v)
        self.v += [a, b, c, d]
        self.f.append((i, i + 1, i + 2, i + 3))
        self.uv.append(uv)
        self.col.append(col)
ACC = {k: Acc() for k in M}

def box(m, c, size, ang=0.0, col=(1, 1, 1)):
    """중심 c(x,y,z), 크기(sx 길이방향, sy 깊이, sz 높이), Z축 회전 ang"""
    cx, cy, cz = c
    sx, sy, sz = size[0] / 2, size[1] / 2, size[2] / 2
    ca, sa = math.cos(ang), math.sin(ang)
    P = lambda x, y, z: (cx + x * ca - y * sa, cy + x * sa + y * ca, cz + z)
    v = [P(x, y, z) for z in (-sz, sz) for y in (-sy, sy) for x in (-sx, sx)]
    # 0:(-,-,-) 1:(+,-,-) 2:(-,+,-) 3:(+,+,-) 4..7 위
    A = ACC[m]
    U = lambda w, h: ((0, 0), (w, 0), (w, h), (0, h))
    A.quad(v[0], v[1], v[5], v[4], U(size[0], size[2]), col)  # 앞(-y)
    A.quad(v[3], v[2], v[6], v[7], U(size[0], size[2]), col)  # 뒤
    A.quad(v[2], v[0], v[4], v[6], U(size[1], size[2]), col)
    A.quad(v[1], v[3], v[7], v[5], U(size[1], size[2]), col)
    A.quad(v[4], v[5], v[7], v[6], U(size[0], size[1]), col)  # 위
    A.quad(v[2], v[3], v[1], v[0], U(size[0], size[1]), col)  # 아래

def prism(m, poly, z0, z1, top=True, bottom=False):
    """다각형 기둥(옆면 + 윗면)"""
    A = ACC[m]
    n = len(poly)
    for i in range(n):
        a, b = poly[i], poly[(i + 1) % n]
        L = math.dist(a, b)
        A.quad((a[0], a[1], z0), (b[0], b[1], z0), (b[0], b[1], z1), (a[0], a[1], z1), ((0, 0), (L, 0), (L, z1 - z0), (0, z1 - z0)))
    if top or bottom:
        # 윗면은 bmesh 로 삼각분할(오목 다각형)
        cap.append((m, poly, z1 if top else z0, top))
cap = []

def offset(poly, d):
    """CCW 다각형을 바깥으로 d(m) 밀기(모서리 이등분)"""
    n = len(poly)
    out = []
    for i in range(n):
        p0, p1, p2 = poly[i - 1], poly[i], poly[(i + 1) % n]
        def nrm(a, b):
            dx, dy = b[0] - a[0], b[1] - a[1]
            L = math.hypot(dx, dy)
            return (dy / L, -dx / L)
        n1, n2 = nrm(p0, p1), nrm(p1, p2)
        bx, by = n1[0] + n2[0], n1[1] + n2[1]
        bl = math.hypot(bx, by) or 1
        bx, by = bx / bl, by / bl
        k = d / max(0.35, (bx * n1[0] + by * n1[1]))
        out.append((p1[0] + bx * k, p1[1] + by * k))
    return out

def smooth_front(poly, fr, to, bow, steps):
    out = poly[:fr + 1]
    a, b = poly[fr], poly[to]
    dx, dy = b[0] - a[0], b[1] - a[1]
    L = math.hypot(dx, dy)
    nx, ny = dy / L, -dx / L
    cx, cy = (a[0] + b[0]) / 2 + nx * bow * 2, (a[1] + b[1]) / 2 + ny * bow * 2
    for s in range(1, steps):
        t = s / steps
        u = 1 - t
        out.append((u * u * a[0] + 2 * u * t * cx + t * t * b[0], u * u * a[1] + 2 * u * t * cy + t * t * b[1]))
    return out + poly[to:]

# ───────── 본관 ─────────
MAIN = smooth_front([(-42.6, -17.7), (-34.1, -33.0), (7.2, -10.1), (34.8, 10.7), (43.1, 21.2), (18.6, 23.0), (11.6, 15.0), (4.0, 8.1)], 1, 4, 5.0, 22)
MH = 35.0
LOBBY = [0.0, 5.5, 11.0]
OFFICE = [11.0 + 4 * k for k in range(7)]  # 11~35
BAY = 1.6
REC = 0.32   # 유리가 띠보다 들어간 깊이

def tint():
    k = 0.88 + random.random() * 0.22
    return (k * (0.97 + random.random() * 0.06), k, k * (0.97 + random.random() * 0.06))

def facade(poly, levels, glass, bay, floor_band, band_h, mull_d, z_top, cells_off=0):
    """다각형 둘레에 커튼월: 들인 유리면 + 층 띠 + 세로 멀리언"""
    n = len(poly)
    run = cells_off
    inner = offset(poly, -REC)
    for i in range(n):
        a, b = poly[i], poly[(i + 1) % n]
        ai, bi = inner[i], inner[(i + 1) % n]
        dx, dy = b[0] - a[0], b[1] - a[1]
        L = math.hypot(dx, dy)
        if L < 0.2:
            continue
        ux, uy = dx / L, dy / L
        nx, ny = uy, -ux
        ang = math.atan2(dy, dx)
        nb = max(1, round(L / bay))
        # 유리: 칸마다 한 장(UV = 칸 번호 → 밤 창불 무늬)
        for f in range(len(levels) - 1):
            z0, z1 = levels[f], levels[f + 1]
            for k in range(nb):
                t0, t1 = k / nb, (k + 1) / nb
                p0 = (ai[0] + (bi[0] - ai[0]) * t0, ai[1] + (bi[1] - ai[1]) * t0)
                p1 = (ai[0] + (bi[0] - ai[0]) * t1, ai[1] + (bi[1] - ai[1]) * t1)
                u0 = run + k
                ACC[glass].quad((p0[0], p0[1], z0), (p1[0], p1[1], z0), (p1[0], p1[1], z1), (p0[0], p0[1], z1),
                                ((u0, f), (u0 + 1, f), (u0 + 1, f + 1), (u0, f + 1)), tint())
        run += nb
        # 세로 멀리언(유리면에서 바깥으로)
        for k in range(nb + 1):
            t = k / nb
            px, py = a[0] + dx * t - nx * REC * 0.5, a[1] + dy * t - ny * REC * 0.5
            heavy = k % 2 == 0
            w = 0.12 if heavy else 0.07
            box('Alu', (px + nx * mull_d * 0.5, py + ny * mull_d * 0.5, (levels[0] + z_top) / 2), (w, REC + mull_d, z_top - levels[0]), ang)
        # 층 띠(스팬드럴)
        for z in levels[1:]:
            box('Band', ((a[0] + b[0]) / 2 + nx * 0.12, (a[1] + b[1]) / 2 + ny * 0.12, z - band_h / 2 + 0.05), (L + 0.25, REC + 0.55, band_h), ang)
            # 띠 아래 얇은 차양(그림자 선)
            box('Alu', ((a[0] + b[0]) / 2 + nx * 0.45, (a[1] + b[1]) / 2 + ny * 0.45, z - band_h - 0.02), (L + 0.2, 0.5, 0.06), ang)
    return run

run = facade(MAIN, LOBBY, 'GlassLobby', BAY * 2, True, 0.7, 0.18, 11.0)
facade(MAIN, OFFICE, 'Glass', BAY, True, 0.55, 0.12, MH)
# 본관 북쪽 면(로드뷰 2026.02): 서쪽 끝·가운데 계단실은 회색 판넬 + 작은 네모 창, 나머지는 가로 띠 유리
def gray_panel(a, b, t0, t1):
    dx, dy = b[0] - a[0], b[1] - a[1]
    L = math.hypot(dx, dy)
    ux, uy = dx / L, dy / L
    nx, ny = uy, -ux
    ang = math.atan2(dy, dx)
    s0, s1 = L * t0, L * t1
    P = lambda t, o, z: (a[0] + ux * t + nx * o, a[1] + uy * t + ny * o, z)
    box('Band', P((s0 + s1) / 2, 0.25, (0.5 + MH) / 2), (s1 - s0, 0.4, MH - 0.5), ang)
    for z in OFFICE[1:]:
        box('Alu', P((s0 + s1) / 2, 0.48, z - 0.05), (s1 - s0, 0.1, 0.12), ang)   # 판넬 줄눈
    n = max(1, int((s1 - s0) / 2.4))
    for f in range(len(OFFICE) - 1):
        for k in range(n):
            tc = s0 + (s1 - s0) * (k + 0.5) / n
            zc = OFFICE[f] + 2.0
            ACC['Glass'].quad(P(tc - 0.55, 0.47, zc - 0.55), P(tc + 0.55, 0.47, zc - 0.55), P(tc + 0.55, 0.47, zc + 0.55), P(tc - 0.55, 0.47, zc + 0.55), ((k, f), (k + 1, f), (k + 1, f + 1), (k, f + 1)), tint())
            box('Alu', P(tc, 0.5, zc - 0.62), (1.3, 0.12, 0.12), ang)
NA, NB = MAIN[-1], MAIN[0]          # 북서쪽 긴 변: (4,8.1) → (-42.6,-17.7)
gray_panel(NA, NB, 0.80, 1.0)       # 서쪽 끝(현수막 자리)
gray_panel(NA, NB, 0.0, 0.12)       # 가운데 계단실
# 지붕 끝 곡선 처마(얇은 판이 바깥으로 1.2m)
prism('Band', offset(MAIN, 1.2), MH + 1.6, MH + 2.0, top=False)
cap.append(('Band', offset(MAIN, 1.2), MH + 2.0, True))

# 옥상 난간(흰 띠) + 지붕판 + 옥상 설비
prism('Band', offset(MAIN, 0.25), MH, MH + 1.6, top=False)
prism('Band', offset(MAIN, -0.1), MH, MH + 1.6, top=False)  # 안쪽 면
cap.append(('Roof', offset(MAIN, -0.05), MH + 0.2, True))
for c, s, ang, mtl in [((-2, -1, MH + 2.6), (30, 9, 5.0), 0.57, 'Concrete'), ((16, 15, MH + 3.6), (8, 6, 7.0), 0.62, 'Concrete'),
                       ((-22, -12, MH + 1.4), (6, 4, 2.4), 0.5, 'Dark'), ((-15, -14, MH + 1.4), (5, 3.5, 2.0), 0.5, 'Dark'),
                       ((25, 15, MH + 1.2), (7, 3.5, 2.0), 0.62, 'Dark')]:
    box(mtl, c, s, ang)
# 기계실 둘레 루버
for k in range(14):
    box('Alu', (-2 + math.cos(0.57) * (-14 + k * 2.15) + math.sin(0.57) * 4.7, -1 + math.sin(0.57) * (-14 + k * 2.15) - math.cos(0.57) * 4.7, MH + 2.6), (0.1, 0.25, 5.0), 0.57)
# 1층 바닥 둘레 화강석 띠
prism('Panel', offset(MAIN, 0.4), 0.0, 0.5, top=True)

# ───────── 전면 저층동 ─────────
SE = [(7.2, -10.1), (9.5, -19.5), (19.5, -19.5), (52.0, -1.2), (44.0, 9.5), (34.8, 10.7)]
Y0, Y1 = 4.4, 11.6
FR = 1.1  # 금속 틀 두께
# 박스 몸통(틀): 윗판 + 옆판 + 아랫판
prism('Panel', SE, Y1 - 0.9, Y1, top=True)
cap.append(('Panel', SE, Y0, False))
prism('Panel', offset(SE, -0.05), Y0, Y0 + 0.9, top=False)
a, b = SE[2], SE[3]
dx, dy = b[0] - a[0], b[1] - a[1]
L = math.hypot(dx, dy)
ux, uy = dx / L, dy / L
nx, ny = uy, -ux
ang = math.atan2(dy, dx)
# 정면: 위로 갈수록 바깥으로 기운 유리(1.2m) + 격자
TILT = 1.2
nb = round((L - 2 * FR) / 1.6)
for k in range(nb):
    t0, t1 = FR / L + (L - 2 * FR) / L * k / nb, FR / L + (L - 2 * FR) / L * (k + 1) / nb
    for f, (z0, z1) in enumerate([(Y0 + 0.9, (Y0 + Y1) / 2), ((Y0 + Y1) / 2, Y1 - 0.9)]):
        o0, o1 = -1.6 + TILT * (z0 - Y0) / (Y1 - Y0), -1.6 + TILT * (z1 - Y0) / (Y1 - Y0)
        P = lambda t, o, z: (a[0] + dx * t + nx * o, a[1] + dy * t + ny * o, z)
        ACC['GlassLobby'].quad(P(t0, o0, z0), P(t1, o0, z0), P(t1, o1, z1), P(t0, o1, z1), ((k, f), (k + 1, f), (k + 1, f + 1), (k, f + 1)), tint())
for k in range(nb + 1):
    t = FR / L + (L - 2 * FR) / L * k / nb
    zc = (Y0 + Y1) / 2
    o = -1.6 + TILT * 0.5 + 0.08
    box('Alu', (a[0] + dx * t + nx * o, a[1] + dy * t + ny * o, zc), (0.1, 0.18, Y1 - Y0 - 1.8), ang)
box('Alu', ((a[0] + b[0]) / 2 + nx * (-1.0), (a[1] + b[1]) / 2 + ny * (-1.0), (Y0 + Y1) / 2), (L - 2 * FR, 0.2, 0.12), ang)
# 틀 앞 테두리(두껍게 앞으로 나온 회색 액자)
for t_, w_ in [(FR / 2 / L, FR), (1 - FR / 2 / L, FR)]:
    box('Panel', (a[0] + dx * t_ + nx * 0.1, a[1] + dy * t_ + ny * 0.1, (Y0 + Y1) / 2), (w_, 1.2, Y1 - Y0), ang)
box('Panel', ((a[0] + b[0]) / 2 + nx * 0.1, (a[1] + b[1]) / 2 + ny * 0.1, Y1 - 0.45), (L, 1.2, 0.9), ang)
box('Panel', ((a[0] + b[0]) / 2 + nx * 0.1, (a[1] + b[1]) / 2 + ny * 0.1, Y0 + 0.45), (L, 1.2, 0.9), ang)
# 필로티 아래: 로비 유리(들인 면) + 기둥
for k in range(int((L * 0.8) / 1.8)):
    t0 = 0.1 + 0.8 * k / int((L * 0.8) / 1.8)
    t1 = 0.1 + 0.8 * (k + 1) / int((L * 0.8) / 1.8)
    P = lambda t, z: (a[0] + dx * t - nx * 7, a[1] + dy * t - ny * 7, z)
    ACC['GlassLobby'].quad(P(t0, 0.3), P(t1, 0.3), P(t1, Y0 - 0.1), P(t0, Y0 - 0.1), ((k, 0), (k + 1, 0), (k + 1, 1), (k, 1)), tint())
    box('Alu', (a[0] + dx * t0 - nx * 6.95, a[1] + dy * t0 - ny * 6.95, Y0 / 2), (0.1, 0.15, Y0), ang)
for p in range(6):
    t = 0.12 + p * 0.16
    cx, cy = a[0] + dx * t - nx * 2.5, a[1] + dy * t - ny * 2.5
    bpy_cyl = (cx, cy)
    # 둥근 기둥 = 16각 기둥
    r = 0.5
    poly = [(cx + r * math.cos(q * math.pi / 8), cy + r * math.sin(q * math.pi / 8)) for q in range(16)]
    prism('Concrete', poly, 0, Y0, top=False)

# ───────── 게이트타워 ─────────
TH = math.atan2(-1.2 - (-19.5), 52.0 - 19.5)
TC = (47.5, 9.5)
GW, GD, GH = 19.0, 15.0, 42.0
def T(lx, lz, h):
    """타워 로컬(lx: 정면 길이방향, lz: 정면 쪽(+), h) → 사이트"""
    return (TC[0] + lx * math.cos(TH) + lz * math.sin(TH), TC[1] + lx * math.sin(TH) - lz * math.cos(TH), h)
def tbox(m, lx, lz, h, sx, sz, sh):
    c = T(lx, lz, h)
    box(m, c, (sx, sz, sh), TH)
# 유리 코어
core = [T(x, z, 0)[:2] for x, z in [(-GW / 2 + 1.2, -GD / 2 + 1.2), (GW / 2 - 1.2, -GD / 2 + 1.2), (GW / 2 - 1.2, GD / 2 - 1.2), (-GW / 2 + 1.2, GD / 2 - 1.2)]]
core = core[::-1] if (core[1][0] - core[0][0]) * (core[2][1] - core[0][1]) - (core[1][1] - core[0][1]) * (core[2][0] - core[0][0]) < 0 else core
# 코어 유리(층·칸마다 한 장)
for i in range(4):
    p, q = core[i], core[(i + 1) % 4]
    Lc = math.dist(p, q)
    nbx = max(1, round(Lc / 1.6))
    for f in range(10):
        z0, z1 = 0.5 + f * 4, 0.5 + (f + 1) * 4
        for k in range(nbx):
            t0, t1 = k / nbx, (k + 1) / nbx
            A_ = (p[0] + (q[0] - p[0]) * t0, p[1] + (q[1] - p[1]) * t0)
            B_ = (p[0] + (q[0] - p[0]) * t1, p[1] + (q[1] - p[1]) * t1)
            ACC['GlassTower'].quad((*A_, z0), (*B_, z0), (*B_, z1), (*A_, z1), ((k, f), (k + 1, f), (k + 1, f + 1), (k, f + 1)), tint())
cap.append(('Roof', core, GH - 1, True))
# 층 슬래브(흰 판, 바깥으로 0.3 나옴)
for f in range(1, 11):
    tbox('Concrete', 0, 0, f * 4 + 0.5, GW + 0.6, GD + 0.4, 0.9)
# 흰 기둥 격자(깊은 그림자)
for x in [-GW / 2, -GW / 6, GW / 6, GW / 2]:
    for z in [-GD / 2, GD / 2]:
        tbox('Concrete', x, z, GH / 2, 1.3, 1.3, GH)
for z in [-GD / 6, GD / 6]:
    for x in [-GW / 2, GW / 2]:
        tbox('Concrete', x, z, GH / 2, 1.3, 1.3, GH)
# 창 안쪽 가로 멀리언(층 중간)
for f in range(10):
    tbox('Alu', 0, GD / 2 - 1.15, f * 4 + 2.6, GW - 2.4, 0.08, 0.08)
    tbox('Alu', GW / 2 - 1.15, 0, f * 4 + 2.6, 0.08, GD - 2.4, 0.08)
# 꼭대기: 날개 지붕을 받치는 흰 기둥 둘 + 경사 날개(루버)
for s in (-1, 1):
    tbox('Concrete', s * 6.5, GD / 2 - 1, GH + 3.5, 1.0, 1.0, 7)
    tbox('Concrete', s * 6.5, -GD / 2 + 1, GH + 2.5, 1.0, 1.0, 5)
# 날개: 로컬 x 방향으로 기울어진 판(왼쪽 = 본관 쪽이 낮음)
WING_C = (-7.0, 1.0, GH + 5.2)
tilt = 0.2
def wing_pt(lx, lz, dh=0.0):
    return T(WING_C[0] + lx * math.cos(tilt), WING_C[1] + lz, WING_C[2] + lx * math.sin(tilt) + dh)
# 가장자리 틀
for lz in (-10, 10):
    for k in range(18):
        x0, x1 = -18 + k * 2, -16 + k * 2
        p0, p1 = wing_pt(x0, lz), wing_pt(x1, lz)
        box('Steel', ((p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2, (p0[2] + p1[2]) / 2), (2.05, 0.5, 0.7), TH)
# 루버 날(앞뒤 방향으로 줄지어)
for i in range(24):
    lz = -9.5 + i * 0.83
    for k in range(9):
        x0, x1 = -18 + k * 4, -14 + k * 4
        p0, p1 = wing_pt(x0, lz, -0.2), wing_pt(x1, lz, -0.2)
        box('Steel', ((p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2, (p0[2] + p1[2]) / 2), (4.02, 0.12, 0.55), TH)
# 날개 아래 보(가로)
for lx in (-17, -6, 5, 17):
    p = wing_pt(lx, 0, -0.6)
    box('Steel', p, (0.5, 20.5, 0.5), TH)
# 본관-타워 사이 유리 계단실
box('GlassTower', (41.5, 13.5, (MH + 2) / 2), (5, 6, MH + 2), TH)
for f in range(1, 10):
    box('Band', (41.5, 13.5, f * 4 + 3), (5.3, 6.3, 0.4), TH)


# ───────── 본관-별관 연결복도(2층) ─────────
# 사진(0298·0313): 아래층은 기둥만 선 열린 통로 / 위층은 유리 띠 / 흰 평지붕
CX, CY0, CY1, CW = -20.0, -24.0, -51.5, 5.6
F1, F2, TOPZ = 4.4, 4.9, 8.6
def cglass(m, x, y0, y1, z0, z1, side, cells0=0):
    nb = max(1, round(abs(y1 - y0) / 1.6))
    for k in range(nb):
        a_ = y0 + (y1 - y0) * k / nb
        b_ = y0 + (y1 - y0) * (k + 1) / nb
        q = [(x, a_, z0), (x, b_, z0), (x, b_, z1), (x, a_, z1)]
        if side < 0:
            q = [q[1], q[0], q[3], q[2]]
        ACC[m].quad(*q, ((cells0 + k, 0), (cells0 + k + 1, 0), (cells0 + k + 1, 1), (cells0 + k, 1)), tint())
        box('Alu', (x + side * 0.06, a_, (z0 + z1) / 2), (0.1, 0.1, z1 - z0), 0)
# 바닥판(2층 바닥)·지붕판
box('Band', (CX, (CY0 + CY1) / 2, F1 + 0.25), (CW + 0.3, abs(CY1 - CY0), 0.6), math.pi / 2 * 0)
box('Band', (CX, (CY0 + CY1) / 2, TOPZ + 0.3), (CW + 0.8, abs(CY1 - CY0) + 0.6, 0.6), 0)
# 위층 유리 띠(양쪽)
for sd in (-1, 1):
    cglass('GlassLobby', CX + sd * CW / 2, CY0, CY1, F2, TOPZ, sd)
    box('Band', (CX + sd * (CW / 2 + 0.05), (CY0 + CY1) / 2, F2 + 0.05), (0.25, abs(CY1 - CY0), 0.3), 0)
# 아래층: 기둥(4.5m 간격)
yy = CY0 - 2.0
while yy > CY1 + 0.5:
    for sd in (-1, 1):
        box('Concrete', (CX + sd * (CW / 2 - 0.3), yy, F1 / 2), (0.45, 0.45, F1), 0)
    yy -= 4.5
# 아래층은 기둥만(열린 통로)


# ───────── 별관 ─────────
# 사진(0337·0339): 베이지 타일 상자 + 남·동쪽 아래 2개층 청색 유리 / 서쪽 1층 필로티 주차 / 2층 흰 띠에 세로 창
# 옥상 거의 전부 태양광 판, 본관 쪽(북)은 낮은 동(옥상 정원·설비) + 짙은 유리 계단창
QA, QB, QC, QD = (-46.0, -63.0), (-17.0, -50.0), (0.0, -87.0), (-31.0, -101.0)  # 북서, 북동, 남동, 남서
def Q(u, v):
    """u: 서→동(북쪽 변 따라), v: 북→남"""
    n_ = (QA[0] + (QB[0] - QA[0]) * u, QA[1] + (QB[1] - QA[1]) * u)
    s_ = (QD[0] + (QC[0] - QD[0]) * u, QD[1] + (QC[1] - QD[1]) * u)
    return (n_[0] + (s_[0] - n_[0]) * v, n_[1] + (s_[1] - n_[1]) * v)
def ccw(poly):
    a = sum(poly[i][0] * poly[(i + 1) % len(poly)][1] - poly[(i + 1) % len(poly)][0] * poly[i][1] for i in range(len(poly)))
    return poly if a > 0 else poly[::-1]
def edge_face(m, a, b, z0, z1, out=0.04, cells=None, row=0):
    """변 a→b(바깥 법선 쪽으로 out 띄워) 위 z0~z1 면 — cells 주면 칸마다 한 장(밤 창불 UV)"""
    dx, dy = b[0] - a[0], b[1] - a[1]
    L = math.hypot(dx, dy)
    nx, ny = dy / L, -dx / L
    nb = cells or 1
    for k in range(nb):
        t0, t1 = k / nb, (k + 1) / nb
        p0 = (a[0] + dx * t0 + nx * out, a[1] + dy * t0 + ny * out)
        p1 = (a[0] + dx * t1 + nx * out, a[1] + dy * t1 + ny * out)
        uv = ((k, row), (k + 1, row), (k + 1, row + 1), (k, row + 1)) if cells else ((L * t0, z0), (L * t1, z0), (L * t1, z1), (L * t0, z1))
        ACC[m].quad((*p0, z0), (*p1, z0), (*p1, z1), (*p0, z1), uv, tint() if cells else (1, 1, 1))
    return L, (nx, ny), math.atan2(dy, dx)

V0 = 0.27       # 북쪽 낮은 동 / 본동 경계
AH = 20.0       # 본동 높이
LH = 13.0       # 낮은 동 높이
main_q = ccw([Q(0, V0), Q(1, V0), Q(1, 1), Q(0, 1)])
low_q = ccw([Q(0, 0), Q(1, 0), Q(1, V0), Q(0, V0)])
# 본동: 9m 위는 타일, 4.2~9는 흰 띠(세로 창), 0~4.2 회색 기단/필로티
prism('Tile', main_q, 9.0, AH, top=False)
prism('Band', offset(main_q, -0.02), 4.2, 9.0, top=False)
prism('Panel', offset(main_q, -2.2), 0.0, 4.2, top=False)      # 1층은 안으로 들인 벽(필로티)
cap.append(('Band', main_q, 4.2, False))                       # 필로티 천장
n = len(main_q)
for i in range(n):
    a, b = main_q[i], main_q[(i + 1) % n]
    L, (nx, ny), ang = edge_face('TileDark', a, b, 0, 0, 0)  # 길이만
    # 세로 홈(4.5m 간격)
    k = 1
    while k * 4.5 < L - 1:
        t = k * 4.5 / L
        box('TileDark', (a[0] + (b[0] - a[0]) * t + nx * 0.02, a[1] + (b[1] - a[1]) * t + ny * 0.02, (9 + AH) / 2), (0.18, 0.08, AH - 9), ang)
        k += 1
    # 2층 흰 띠의 세로 창(1.8m 간격)
    nb = int(L / 1.8)
    for k in range(1, nb):
        t = k / nb
        c = (a[0] + (b[0] - a[0]) * t + nx * 0.05, a[1] + (b[1] - a[1]) * t + ny * 0.05)
        ACC['GlassLobby'].quad(
            (c[0] - (b[0] - a[0]) / L * 0.35, c[1] - (b[1] - a[1]) / L * 0.35, 5.0),
            (c[0] + (b[0] - a[0]) / L * 0.35, c[1] + (b[1] - a[1]) / L * 0.35, 5.0),
            (c[0] + (b[0] - a[0]) / L * 0.35, c[1] + (b[1] - a[1]) / L * 0.35, 8.4),
            (c[0] - (b[0] - a[0]) / L * 0.35, c[1] - (b[1] - a[1]) / L * 0.35, 8.4), ((k, 0), (k + 1, 0), (k + 1, 1), (k, 1)), tint())
    # 필로티 기둥(바깥 줄)
    nb = max(1, int(L / 7.5))
    for k in range(nb + 1):
        t = k / nb
        box('Concrete', (a[0] + (b[0] - a[0]) * t - nx * 0.5, a[1] + (b[1] - a[1]) * t - ny * 0.5, 2.1), (0.7, 0.7, 4.2), ang)
# 동쪽 면(북동→남동) 아래: 청색 유리 커튼월 2개층(0~9) — 사진처럼 대각으로 이어짐
east = [Q(1, V0), Q(1, 1)]
L, (nx, ny), ang = edge_face('Glass', east[0], east[1], 0.6, 4.6, 0.25, cells=int(math.dist(*east) / 1.6), row=0)
edge_face('Glass', east[0], east[1], 4.6, 9.0, 0.25, cells=int(math.dist(*east) / 1.6), row=1)
nbm = int(L / 1.6)
for k in range(nbm + 1):
    t = k / nbm
    box('Alu', (east[0][0] + (east[1][0] - east[0][0]) * t + nx * 0.32, east[0][1] + (east[1][1] - east[0][1]) * t + ny * 0.32, 4.8), (0.1, 0.14, 8.4), ang)
for z in (0.6, 4.6, 9.0):
    box('Band', ((east[0][0] + east[1][0]) / 2 + nx * 0.3, (east[0][1] + east[1][1]) / 2 + ny * 0.3, z), (L, 0.35, 0.35), ang)
# 남쪽 면 아래도 유리(동쪽 절반)
south = [Q(1, 1), Q(0.45, 1)]
edge_face('Glass', south[0], south[1], 4.6, 9.0, 0.25, cells=int(math.dist(*south) / 1.6), row=1)
# 옥상: 난간 + 태양광 판 배열(살짝 기울임)
prism('Tile', offset(main_q, 0.0), AH, AH + 1.2, top=False)
prism('Tile', offset(main_q, -0.3), AH, AH + 1.2, top=False)
cap.append(('Roof', main_q, AH + 0.05, True))
rows = 9
for r_ in range(rows):
    v = V0 + 0.06 + (1 - V0 - 0.12) * (r_ + 0.5) / rows
    a, b = Q(0.08, v), Q(0.92, v)
    dx, dy = b[0] - a[0], b[1] - a[1]
    Lr = math.hypot(dx, dy)
    ang = math.atan2(dy, dx)
    nseg = int(Lr / 2.0)
    for k in range(nseg):
        t = (k + 0.5) / nseg
        c = (a[0] + dx * t, a[1] + dy * t)
        # 남쪽으로 12° 기운 판(높이 차로 표현)
        box('Solar', (c[0], c[1], AH + 0.9), (Lr / nseg - 0.06, 2.3, 0.08), ang)
        box('Steel', (c[0], c[1], AH + 0.5), (0.08, 1.6, 0.8), ang)
# 낮은 동(북쪽): 타일 + 서쪽 짙은 유리 계단창 + 옥상 정원·설비
prism('Tile', low_q, 4.2, LH, top=False)
prism('Panel', offset(low_q, -1.2), 0.0, 4.2, top=False)
cap.append(('Band', low_q, 4.2, False))
prism('Tile', offset(low_q, 0.0), LH, LH + 1.0, top=False)
cap.append(('Garden', offset(low_q, -0.4), LH + 0.25, True))
wa, wb = Q(0, V0), Q(0, 0)    # 서쪽 면
L, (nx, ny), ang = edge_face('GlassTower', (wa[0] + (wb[0] - wa[0]) * 0.2, wa[1] + (wb[1] - wa[1]) * 0.2), (wa[0] + (wb[0] - wa[0]) * 0.8, wa[1] + (wb[1] - wa[1]) * 0.8), 4.6, 12.4, 0.12, cells=3, row=0)
for z in (4.6, 8.5, 12.4):
    box('Band', ((wa[0] + wb[0]) / 2 + nx * 0.2, (wa[1] + wb[1]) / 2 + ny * 0.2, z), (L + 0.4, 0.4, 0.3), ang)
for (u, v, sx, sy, h) in [(0.55, 0.12, 5, 3, 2.2), (0.75, 0.1, 3, 3, 1.6), (0.35, 0.15, 3.5, 2, 1.8)]:
    c = Q(u, v)
    box('Dark', (c[0], c[1], LH + 0.25 + h / 2), (sx, sy, h), math.atan2(QB[1] - QA[1], QB[0] - QA[0]))

# ───────── 메시 만들기 ─────────
for name, A in ACC.items():
    if not A.f:
        continue
    me = bpy.data.meshes.new(name)
    me.from_pydata(A.v, [], A.f)
    me.update()
    uvl = me.uv_layers.new(name='UVMap')
    col = me.color_attributes.new(name='Col', type='BYTE_COLOR', domain='CORNER')
    for pi, poly in enumerate(me.polygons):
        for j, li in enumerate(poly.loop_indices):
            uvl.data[li].uv = A.uv[pi][j]
            c = A.col[pi]
            col.data[li].color = (c[0], c[1], c[2], 1)
    ob = bpy.data.objects.new('HQ_' + name, me)
    ob.data.materials.append(M[name])
    bpy.context.scene.collection.objects.link(ob)

for m, poly, z, up in cap:
    bm = bmesh.new()
    vs = [bm.verts.new((p[0], p[1], z)) for p in poly]
    f = bm.faces.new(vs if up else vs[::-1])
    bmesh.ops.triangulate(bm, faces=[f])
    me = bpy.data.meshes.new('cap')
    bm.to_mesh(me)
    bm.free()
    uvl = me.uv_layers.new(name='UVMap')
    col = me.color_attributes.new(name='Col', type='BYTE_COLOR', domain='CORNER')
    for p in me.polygons:
        for li in p.loop_indices:
            v = me.vertices[me.loops[li].vertex_index].co
            uvl.data[li].uv = (v.x / 4, v.y / 4)
            col.data[li].color = (1, 1, 1, 1)
    ob = bpy.data.objects.new('HQ_cap_' + m, me)
    ob.data.materials.append(M[m])
    bpy.context.scene.collection.objects.link(ob)

# 같은 재질끼리 합침
bpy.ops.object.select_all(action='DESELECT')
by = {}
for ob in bpy.context.scene.objects:
    by.setdefault(ob.data.materials[0].name, []).append(ob)
for name, obs in by.items():
    bpy.ops.object.select_all(action='DESELECT')
    for o in obs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = obs[0]
    if len(obs) > 1:
        bpy.ops.object.join()
    bpy.context.active_object.name = 'HQ_' + name
# 납작 음영(각진 건물)
for ob in bpy.context.scene.objects:
    for p in ob.data.polygons:
        p.use_smooth = False

bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', export_yup=True, export_apply=True,
                          export_vertex_color='ACTIVE', export_all_vertex_colors=False)
tri = sum(len(o.data.polygons) for o in bpy.context.scene.objects)
print('OK', OUT, 'faces', tri)
