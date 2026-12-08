"""전주교육지원청 일대(전주 덕진구 태진로 100) — 블렌더 모델링
좌표: 블렌더 X=동, Y=북, Z=높이(m), 원점 = 지원청 부지 중심(35.83028, 127.13674)
외곽선: OpenStreetMap(© OSM 기여자) — own.json
  128 전주교육지원청 본관(4층) · 125+126 전주교육청영재교육원(3층)
  120 전주전일초 본관(4층) · 121 강당 · 122 급식소 · 123·127 부속동
  468408835 전주학생교육문화관 본관(4층) · 472831266 공연장 · 472822119 예능관 · 472822130 전주컨벤션홀(5층)
외관: 언론·블로그 사진 어림
  지원청: 층마다 회색 층띠 + 황토색 벽에 창 한 줄, 양 끝 회색 판, 가운데 현관(회색 차양 + 세로 유리), 옥상 국기봉, 초록 간판
  전일초: 크림색 벽 + 붉은 벽돌 띠, 가운데 현관탑 위 초록 돔
  교육문화관: 크림색 석재 + 띠창, 파란 글자 간판 / 공연장: 짙은 갈색 벽돌 + 큰 '공연장' 글자 + 1층 유리 로비
만든 뒤 용량 줄이기(필수): npx @gltf-transform/cli meshopt 입력.glb src/plaza/출력.glb --level medium
"""
import bpy, bmesh, math, random, sys, json

OUT = sys.argv[sys.argv.index('--') + 1] if '--' in sys.argv else '/tmp/jj/jj.glb'
OWN = json.load(open(sys.argv[sys.argv.index('--') + 2] if len(sys.argv) > sys.argv.index('--') + 2 else '/tmp/jj/own.json'))
random.seed(3)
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
    'JWall': mat('JWall', '#d4a65a', 0.85), 'JBand': mat('JBand', '#d9dcdf', 0.6, 0.1), 'JPanel': mat('JPanel', '#a9afb6', 0.45, 0.5),
    'JGlass': mat('JGlass', '#3c4f5c', 0.08, 0.7), 'JFrame': mat('JFrame', '#6b7178', 0.5, 0.4), 'JWhite': mat('JWhite', '#ecebe6', 0.75),
    'JRoof': mat('JRoof', '#8f9499', 0.9), 'JRed': mat('JRed', '#c8473d', 0.6), 'JDark': mat('JDark', '#3a3f46', 0.7),
    'JSteel': mat('JSteel', '#d8dbde', 0.35, 0.8), 'GBand': mat('GBand', '#7f93aa', 0.5, 0.2),
    'SCream': mat('SCream', '#eadcc3', 0.85), 'SBrick': mat('SBrick', '#9a4a36', 0.9), 'SDome': mat('SDome', '#4f8f6a', 0.5, 0.3),
    'CStone': mat('CStone', '#e4ddcd', 0.75), 'CBand': mat('CBand', '#c9c1af', 0.7), 'CBrick': mat('CBrick', '#5b3e32', 0.9),
    'HGlass': mat('HGlass', '#5f7d92', 0.1, 0.6), 'Sand': mat('Sand', '#c9b083', 1.0),
    'JYellow': mat('JYellow', '#f2c21b', 0.6), 'JBlue': mat('JBlue', '#1f6fd0', 0.5), 'JWhite2': mat('JWhite2', '#f3f3f0', 0.6),
    'RBrick': mat('RBrick', '#9b5643', 0.9), 'PTile': mat('PTile', '#e9cfc8', 0.6), 'PBlue': mat('PBlue', '#3e6fb0', 0.5),
    # 간판(엔진에서 글자 그림으로 바꿈)
    'JSign': mat('JSign', '#1f7a4a', 0.5), 'GSign': mat('GSign', '#ffffff', 0.5), 'SSign': mat('SSign', '#ffffff', 0.5),
    'CSign': mat('CSign', '#ffffff', 0.5), 'PSign': mat('PSign', '#ffffff', 0.5), 'VSign': mat('VSign', '#ffffff', 0.5),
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
def walls(m, poly, z0, z1):
    n = len(poly)
    for i in range(n):
        a, b = poly[i], poly[(i + 1) % n]
        L = math.dist(a, b)
        ACC[m].quad((a[0], a[1], z0), (b[0], b[1], z0), (b[0], b[1], z1), (a[0], a[1], z1), ((0, z0), (L, z0), (L, z1), (0, z1)))
def frame(a, b):
    dx, dy = b[0] - a[0], b[1] - a[1]
    L = math.hypot(dx, dy)
    return L, dx / L, dy / L, dy / L, -dx / L, math.atan2(dy, dx)
def nearest_edge(poly, pt):
    """pt(바깥 쪽 한 점)에 가장 가까운 변 번호 — 긴 변을 조금 더 쳐줌"""
    best, bi = 1e9, 0
    for i in range(len(poly)):
        a, b = poly[i], poly[(i + 1) % len(poly)]
        mx, my = (a[0] + b[0]) / 2, (a[1] + b[1]) / 2
        d = math.hypot(mx - pt[0], my - pt[1]) - math.dist(a, b) * 0.15
        if d < best: best, bi = d, i
    return bi
def sign_quad(m, P, t0, t1, z0, z1, o=0.25):
    ACC[m].quad(P(t0, o, z0), P(t1, o, z0), P(t1, o, z1), P(t0, o, z1), ((0, 0), (1, 0), (1, 1), (0, 1)))

def block(poly, floors, FL=3.7, wall='JWall', band='JBand', end='JPanel', end_w=4.0, win_w=2.1, win_h=1.75, strip=False,
          parapet=1.1, roof='JRoof', entrance=None, sign=None, spandrel=None, coping=None, pilaster=None):
    """사무·학교형 건물: 층띠 + 창 줄. entrance=(바깥 점, t, 종류) sign=(재질, 폭, 높이, 위치 t, 높이 z)"""
    poly = ccw(poly)
    H = floors * FL
    walls(wall, poly, 0, H)
    walls(band, poly, H, H + parapet)
    if coping: walls(coping, poly, H + parapet, H + parapet + 0.25)
    caps.append((roof, poly, H + 0.15))
    ent_i = nearest_edge(poly, entrance[0]) if entrance else -1
    n = len(poly)
    for i in range(n):
        a, b = poly[i], poly[(i + 1) % n]
        L, ux, uy, nx, ny, ang = frame(a, b)
        if L < 2.5: continue
        P = lambda t, o, z, a=a, ux=ux, uy=uy, nx=nx, ny=ny: (a[0] + ux * t + nx * o, a[1] + uy * t + ny * o, z)
        for f in range(1, floors + 1):
            box(band, P(L / 2, 0.12, f * FL - 0.45), (L + 0.24, 0.3, 0.9), ang)
        box(band, P(L / 2, 0.12, 0.35), (L + 0.24, 0.3, 0.7), ang)
        if end and L > 12:
            for t0 in (end_w / 2, L - end_w / 2):
                box(end, P(t0, 0.06, H / 2), (end_w, 0.14, H), ang)
        x0, x1 = (end_w + 0.6, L - end_w - 0.6) if (end and L > 12) else (0.8, L - 0.8)
        tc = L * entrance[1] if i == ent_i else -99
        if x1 - x0 >= 1.2:
            for f in range(floors):
                zb = f * FL + 0.9 + 0.3
                zt = zb + win_h
                if strip:  # 띠창
                    segs = [(x0, tc - 3.6), (tc + 3.6, x1)] if i == ent_i else [(x0, x1)]
                    for s0, s1 in segs:
                        if s1 - s0 < 1: continue
                        nk = max(1, round((s1 - s0) / 1.6))
                        for k in range(nk):
                            t0, t1 = s0 + (s1 - s0) * k / nk, s0 + (s1 - s0) * (k + 1) / nk
                            ACC['JGlass'].quad(P(t0, 0.03, zb), P(t1, 0.03, zb), P(t1, 0.03, zt), P(t0, 0.03, zt), ((k, f), (k + 1, f), (k + 1, f + 1), (k, f + 1)))
                            box('JFrame', P(t0, 0.08, (zb + zt) / 2), (0.08, 0.12, zt - zb), ang)
                        box('JFrame', P((s0 + s1) / 2, 0.08, zb), (s1 - s0, 0.14, 0.12), ang)
                        box('JFrame', P((s0 + s1) / 2, 0.08, zt), (s1 - s0, 0.14, 0.12), ang)
                    continue
                nw = max(1, int((x1 - x0) / win_w))
                step = (x1 - x0) / nw
                for k in range(nw):
                    if abs((x0 + step * (k + 0.5)) - tc) < 3.6: continue
                    pad = 0.45 if pilaster else 0.15
                    t0, t1 = x0 + step * k + pad, x0 + step * (k + 1) - pad
                    ACC['JGlass'].quad(P(t0, 0.03, zb), P(t1, 0.03, zb), P(t1, 0.03, zt), P(t0, 0.03, zt), ((k, f), (k + 1, f), (k + 1, f + 1), (k, f + 1)))
                    if spandrel:  # 창 아래 색 판(노란 판넬)
                        box(spandrel, P((t0 + t1) / 2, 0.05, (f * FL + 0.1 + zb - 0.05) / 2), (t1 - t0, 0.1, zb - 0.05 - f * FL - 0.1), ang)
                    if pilaster:  # 칸 사이 흰 기둥띠
                        box(pilaster, P(x0 + step * k, 0.15, H / 2), (0.8, 0.3, H), ang)
                    tm = (t0 + t1) / 2
                    box('JFrame', P(tm, 0.08, zb), (t1 - t0 + 0.12, 0.12, 0.1), ang)
                    box('JFrame', P(tm, 0.08, zt), (t1 - t0 + 0.12, 0.12, 0.1), ang)
                    for tt in (t0, t1, tm):
                        box('JFrame', P(tt, 0.08, (zb + zt) / 2), (0.08, 0.12, zt - zb), ang)
        if i == ent_i:
            kind = entrance[2]
            if kind in ('office', 'culture'):
                for f in range(floors):
                    zb, zt = f * FL + 0.1, (f + 1) * FL - 0.1
                    for k in range(3):
                        t0, t1 = tc - 2.4 + k * 1.6, tc - 2.4 + (k + 1) * 1.6
                        ACC['JGlass'].quad(P(t0, 0.32, zb), P(t1, 0.32, zb), P(t1, 0.32, zt), P(t0, 0.32, zt), ((k, f), (k + 1, f), (k + 1, f + 1), (k, f + 1)))
                for k in range(4):
                    box('JSteel', P(tc - 2.4 + k * 1.6, 0.4, H / 2), (0.1, 0.16, H), ang)
                for f in range(1, floors + 1):
                    box('JSteel', P(tc, 0.4, f * FL), (4.9, 0.16, 0.12), ang)
                side = 'JPanel' if kind == 'office' else 'CBand'
                for sd in (-1, 1):
                    box(side, P(tc + sd * 3.1, 0.3, H / 2 + 0.3), (1.2, 0.6, H + 0.6), ang)
                box(side, P(tc, 2.2, 4.0), (8.5, 4.6, 0.6), ang)
                box('JBand', P(tc, 4.45, 4.0), (8.6, 0.15, 0.9), ang)
                for sd in (-1, 1):
                    box(side, P(tc + sd * 3.8, 4.0, 1.85), (0.5, 0.5, 3.7), ang)
                box('JDark', P(tc, 0.06, 1.4), (3.2, 0.1, 2.6), ang)
                ACC['JGlass'].quad(P(tc - 1.5, 0.1, 0.1), P(tc + 1.5, 0.1, 0.1), P(tc + 1.5, 0.1, 2.6), P(tc - 1.5, 0.1, 2.6), ((0, 0), (2, 0), (2, 1), (0, 1)))
                for s in range(3):
                    box('JBand', P(tc, 0.6 + s * 0.35 + 0.2, 0.08 + s * 0.15), (7.0 - s * 0.6, 1.4 - s * 0.35, 0.16 + s * 0.3), ang)
            elif kind == 'school':
                tw, td = 7.0, 3.0
                box(wall, P(tc, td / 2, (H + 4) / 2), (tw, td, H + 4), ang)
                for f in range(floors):
                    zb, zt = f * FL + 0.3, (f + 1) * FL - 0.3
                    ACC['JGlass'].quad(P(tc - 1.8, td + 0.02, zb), P(tc + 1.8, td + 0.02, zb), P(tc + 1.8, td + 0.02, zt), P(tc - 1.8, td + 0.02, zt), ((0, f), (2, f), (2, f + 1), (0, f + 1)))
                for f in range(1, floors + 1):
                    box('SBrick', P(tc, td + 0.1, f * FL - 0.3), (tw + 0.2, 0.25, 0.6), ang)
                cx, cy, cz = P(tc, td / 2, H + 4)
                for k in range(7):
                    a0 = k / 7 * math.pi / 2
                    r = 3.0 * math.cos(a0)
                    seg = [(cx + r * math.cos(q * math.pi / 8), cy + r * math.sin(q * math.pi / 8)) for q in range(16)]
                    walls('SDome', seg, cz + 3.0 * math.sin(a0), cz + 3.0 * math.sin((k + 1) / 7 * math.pi / 2))
                box('JSteel', (cx, cy, cz + 3.6), (0.12, 0.12, 1.6))
            if sign:
                m, sw, sh, st, sz = sign
                ts = L * st
                sign_quad(m, P, ts - sw / 2, ts + sw / 2, sz, sz + sh, 0.35 if kind != 'school' else 3.2)
    return poly, H

# ───── 전주교육지원청 본관(4층) — 현관은 남쪽 안마당(영재교육원 쪽) ─────
p128, H128 = block(OWN['472822128'], 4, wall='JWhite2', band='JWhite2', end=None, win_w=4.4, win_h=1.6, spandrel='JYellow', pilaster='JWhite2',
                   coping='JYellow', entrance=((-46.0, 20.0), 0.5, 'office'))
# 현관 왼쪽 큰 파란 벽면(현수막 판) — 로드뷰: 2~3층 높이
_e = nearest_edge(ccw(OWN['472822128']), (-46.0, 20.0))
_pc = ccw(OWN['472822128'])
_a, _b = _pc[_e], _pc[(_e + 1) % len(_pc)]
_L, _ux, _uy, _nx, _ny, _ang = frame(_a, _b)
_P = lambda t, o, z: (_a[0] + _ux * t + _nx * o, _a[1] + _uy * t + _ny * o, z)
box('JBlue', _P(_L * 0.5 - 7.5, 0.35, 8.2), (6.5, 0.2, 5.6), _ang)
box('JYellow', _P(_L * 0.5 - 7.5, 0.47, 6.0), (6.5, 0.05, 0.35), _ang)
box('JYellow', _P(_L * 0.5 + 0.0, 2.2 + 2.3, 4.35), (8.6, 0.2, 0.35), _ang)   # 차양 노란 테
for k in range(3):
    box('JSteel', (-6 + k * 2.4, 24.5 + k * 0.38, H128 + 3.0), (0.09, 0.09, 6.0))
box('JRed', (-38.3, 35.4, H128 + 0.4), (3.0, 0.25, 1.6), math.atan2(2.4, 17.1))
box('JDark', (-27, 22, H128 + 1.0), (6, 5, 2.0), math.atan2(2.4, 17.1))
# 동쪽 주차 차양 두 줄
for y in (13.0, 24.0):
    box('JSteel', (31.0, y, 2.6), (20.0, 5.0, 0.15), math.atan2(4.7, 30.6))
    for x in (22.5, 31.0, 39.5):
        box('JSteel', (x, y - 1.8, 1.3), (0.15, 0.15, 2.6))
# ───── 영재교육원(3층) — 현관은 북쪽 안마당 쪽 ─────
block(OWN['472822126'], 3, wall='JWhite', band='GBand', end='GBand', end_w=2.5)
block(OWN['472822125'], 3, wall='JWhite', band='GBand', end='GBand', end_w=2.5, entrance=((28.0, 4.0), 0.3, 'office'), sign=('GSign', 9.0, 1.0, 0.7, 2 * 3.7 + 0.5))
# ───── 전주전일초 ─────
block(OWN['472822120'], 4, FL=3.5, wall='SCream', band='SBrick', end='SBrick', end_w=2.0, win_w=2.6, win_h=1.8,
      entrance=((10.0, -60.0), 0.5, 'school'), sign=('SSign', 10.0, 1.1, 0.75, 3 * 3.5 + 0.4))
block(OWN['472822121'], 2, FL=5.0, wall='SCream', band='SBrick', end=None, win_w=3.2, win_h=2.4, roof='SDome')
block(OWN['472822122'], 2, wall='SCream', band='SBrick', end=None)
block(OWN['472822123'], 2, wall='SCream', band='SBrick', end=None)
block(OWN['472822127'], 4, FL=3.4, wall='RBrick', band='RBrick', end=None, win_w=2.4, win_h=1.6, coping='JWhite2', parapet=1.0)
ACC['Sand'].quad((112, -52, 0.03), (168, -60, 0.03), (176, 0, 0.03), (120, 8, 0.03), ((0, 0), (1, 0), (1, 1), (0, 1)))
# ───── 전주학생교육문화관 본관(4층) · 예능관(3층) · 공연장 ─────
block(OWN['468408835'], 4, FL=3.8, wall='CStone', band='CBand', end='CBand', end_w=3.0, strip=True, win_h=1.6,
      entrance=((60, -100.0), 0.5, 'culture'), sign=('CSign', 13.0, 1.4, 0.5, 4 * 3.8 - 1.2))
block(OWN['472822119'], 3, FL=3.8, wall='CStone', band='CBand', end=None, strip=True)
pp = ccw(OWN['472831266'])
walls('CBrick', pp, 4.2, 14.0)
walls('CBrick', pp, 14.0, 15.0)
caps.append(('JRoof', pp, 14.6))
cxp = sum(q[0] for q in pp) / len(pp)
cyp = sum(q[1] for q in pp) / len(pp)
pin = [(cxp + (q[0] - cxp) * 0.96, cyp + (q[1] - cyp) * 0.96) for q in pp]
cap_under = pp
caps.append(('CBrick', pp, 4.2))
for i in range(len(pin)):
    a, b = pin[i], pin[(i + 1) % len(pin)]
    L, ux, uy, nx, ny, ang = frame(a, b)
    nk = max(1, round(L / 1.8))
    for k in range(nk):
        t0, t1 = L * k / nk, L * (k + 1) / nk
        P0 = lambda t, z, a=a, ux=ux, uy=uy: (a[0] + ux * t, a[1] + uy * t, z)
        ACC['JGlass'].quad(P0(t0, 0.1), P0(t1, 0.1), P0(t1, 4.1), P0(t0, 4.1), ((k, 0), (k + 1, 0), (k + 1, 1), (k, 1)))
        box('JFrame', (a[0] + ux * t0, a[1] + uy * t0, 2.1), (0.1, 0.1, 4.0), ang)
for q in pp[::2]:
    box('CBrick', (q[0], q[1], 2.1), (0.6, 0.6, 4.2))
ei = nearest_edge(pp, (110, -95))
a, b = pp[ei], pp[(ei + 1) % len(pp)]
L, ux, uy, nx, ny, ang = frame(a, b)
P = lambda t, o, z: (a[0] + ux * t + nx * o, a[1] + uy * t + ny * o, z)
sign_quad('PSign', P, L * 0.15, L * 0.85, 6.5, 11.0, 0.08)
# ───── 전주컨벤션홀(5층, 태진로 건너편) ─────
# 우성아파트 상가(분홍 타일 + 파란 줄, 1층 가게) — 로드뷰
pv, Hv = block(OWN['472822130'], 5, FL=3.4, wall='PTile', band='PTile', end='PBlue', end_w=1.6, win_w=3.0, win_h=1.4, parapet=0.8)
for i in range(len(pv)):
    a, b = pv[i], pv[(i + 1) % len(pv)]
    L, ux, uy, nx, ny, ang = frame(a, b)
    for z in (4.2, 7.6, 11.0, 14.4):
        box('PBlue', (a[0] + ux * L / 2 + nx * 0.16, a[1] + uy * L / 2 + ny * 0.16, z), (L * 0.9, 0.06, 0.3), ang)
    # 1층 가게 유리
    nk = max(1, int(L / 4.0))
    for k in range(nk):
        t0, t1 = L * k / nk + 0.3, L * (k + 1) / nk - 0.3
        ACC['JGlass'].quad((a[0] + ux * t0 + nx * 0.06, a[1] + uy * t0 + ny * 0.06, 0.4), (a[0] + ux * t1 + nx * 0.06, a[1] + uy * t1 + ny * 0.06, 0.4),
                           (a[0] + ux * t1 + nx * 0.06, a[1] + uy * t1 + ny * 0.06, 2.9), (a[0] + ux * t0 + nx * 0.06, a[1] + uy * t0 + ny * 0.06, 2.9), ((k, 0), (k + 1, 0), (k + 1, 1), (k, 1)))

# ───── 태진로·벚꽃로 남서 모서리(로드뷰 2026.02, 외곽은 지도 보고 어림) ─────
# SKT 대리점: 흰 2층 / 그 서쪽 식당 건물: 베이지 3층(2층 유리 + 갈색 간판 띠) / 더 서쪽 흰 6층
block(OWN['skt'], 2, FL=3.9, wall='JWhite2', band='JWhite2', end=None, win_w=3.0, win_h=1.5, parapet=0.9)
block(OWN['rest'], 3, FL=3.5, wall='CStone', band='CBand', end=None, strip=True, win_h=1.6, parapet=0.8)
block(OWN['dmb'], 6, FL=3.4, wall='JWhite2', band='JWhite2', end='JPanel', end_w=2.0, win_w=2.2, win_h=1.6)
# ───── 메시 ─────
for name, A in ACC.items():
    if not A.f: continue
    me = bpy.data.meshes.new(name)
    me.from_pydata(A.v, [], A.f)
    uvl = me.uv_layers.new(name='UVMap')
    for pi, poly in enumerate(me.polygons):
        for j, li in enumerate(poly.loop_indices):
            uvl.data[li].uv = A.uv[pi][j]
    ob = bpy.data.objects.new('JJ_' + name, me)
    ob.data.materials.append(M[name])
    bpy.context.scene.collection.objects.link(ob)
for m, poly, z in caps:
    bm = bmesh.new()
    vs = [bm.verts.new((q[0], q[1], z)) for q in poly]
    f = bm.faces.new(vs)
    bmesh.ops.triangulate(bm, faces=[f])
    me = bpy.data.meshes.new('cap'); bm.to_mesh(me); bm.free()
    me.uv_layers.new(name='UVMap')
    ob = bpy.data.objects.new('JJcap_' + m, me)
    ob.data.materials.append(M[m])
    bpy.context.scene.collection.objects.link(ob)
for ob in bpy.context.scene.objects:
    for pp_ in ob.data.polygons: pp_.use_smooth = False
bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', export_yup=True)
print('OK', OUT, sum(len(o.data.polygons) for o in bpy.context.scene.objects))
