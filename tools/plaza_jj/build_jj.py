"""전주교육지원청(전주 덕진구 태진로 100) — 블렌더 모델링
좌표: 블렌더 X=동, Y=북, Z=높이(m), 원점 = 지원청 부지 중심(35.83028, 127.13674)
외곽선: OpenStreetMap(© OSM 기여자) way 472822125·126(본관), 128(ㄱ자 별동), 127(부속동)
외관: 언론 사진 어림 — 4층, 층마다 회색 층띠 + 황토색 벽에 창 한 줄, 양 끝 회색 판, 가운데 현관(차양 + 세로 유리)
"""
import bpy, bmesh, math, random, sys

OUT = sys.argv[sys.argv.index('--') + 1] if '--' in sys.argv else '/tmp/jj/jj.glb'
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
    'JWall': mat('JWall', '#d4a65a', 0.85),        # 황토색 벽
    'JBand': mat('JBand', '#d9dcdf', 0.6, 0.1),     # 회색 층띠
    'JPanel': mat('JPanel', '#a9afb6', 0.45, 0.5),  # 양 끝 회색 판
    'JGlass': mat('JGlass', '#3c4f5c', 0.08, 0.7),  # 창 유리
    'JFrame': mat('JFrame', '#6b7178', 0.5, 0.4),   # 창틀
    'JWhite': mat('JWhite', '#eeeeea', 0.75),       # 별동 흰 벽
    'JRoof': mat('JRoof', '#8f9499', 0.9),
    'JRed': mat('JRed', '#c8473d', 0.6),
    'JDark': mat('JDark', '#3a3f46', 0.7),
    'JSign': mat('JSign', '#1f7a4a', 0.5),         # 간판(엔진에서 글자 그림으로 바꿈)
    'JSteel': mat('JSteel', '#d8dbde', 0.35, 0.8),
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
    a = sum(p[i][0] * p[(i + 1) % len(p)][1] - p[(i + 1) % len(p)][0] * p[i][1] for i in range(len(p)))
    return p if a > 0 else p[::-1]

def walls(m, poly, z0, z1):
    n = len(poly)
    for i in range(n):
        a, b = poly[i], poly[(i + 1) % n]
        L = math.dist(a, b)
        ACC[m].quad((a[0], a[1], z0), (b[0], b[1], z0), (b[0], b[1], z1), (a[0], a[1], z1), ((0, z0), (L, z0), (L, z1), (0, z1)))

def edge_frame(a, b):
    dx, dy = b[0] - a[0], b[1] - a[1]
    L = math.hypot(dx, dy)
    return L, dx / L, dy / L, dy / L, -dx / L, math.atan2(dy, dx)

FL = 3.7
def office_block(poly, floors, wall='JWall', end_panel=4.0, entrance_edge=None, entrance_t=0.5):
    poly = ccw(poly)
    H = floors * FL
    walls(wall, poly, 0, H)
    walls('JBand', poly, H, H + 1.1)                        # 난간
    caps.append(('JRoof', poly, H + 0.15))
    n = len(poly)
    for i in range(n):
        a, b = poly[i], poly[(i + 1) % n]
        L, ux, uy, nx, ny, ang = edge_frame(a, b)
        if L < 2: continue
        P = lambda t, o, z: (a[0] + ux * t + nx * o, a[1] + uy * t + ny * o, z)
        # 층띠(각 층 바닥 높이 아래 0.9m, 살짝 튀어나옴)
        for f in range(1, floors + 1):
            z = f * FL
            c = P(L / 2, 0.12, z - 0.45)
            box('JBand', c, (L + 0.24, 0.3, 0.9), ang)
        box('JBand', P(L / 2, 0.12, 0.35), (L + 0.24, 0.3, 0.7), ang)  # 기단
        # 양 끝 회색 판
        if L > 12:
            for t0 in (end_panel / 2, L - end_panel / 2):
                box('JPanel', P(t0, 0.06, H / 2), (end_panel, 0.14, H), ang)
        # 창: 층마다 한 줄
        x0, x1 = (end_panel + 0.6, L - end_panel - 0.6) if L > 12 else (0.8, L - 0.8)
        if x1 - x0 < 1.2: continue
        nw = max(1, int((x1 - x0) / 2.1))
        step = (x1 - x0) / nw
        for f in range(floors):
            zb = f * FL + 0.9 + 0.35
            zt = zb + 1.75
            for k in range(nw):
                if entrance_edge == i and abs((x0 + step * (k + 0.5)) - L * entrance_t) < 3.6:
                    continue
                t0, t1 = x0 + step * k + 0.15, x0 + step * (k + 1) - 0.15
                ACC['JGlass'].quad(P(t0, 0.03, zb), P(t1, 0.03, zb), P(t1, 0.03, zt), P(t0, 0.03, zt), ((k, f), (k + 1, f), (k + 1, f + 1), (k, f + 1)))
                # 창틀(위·아래·양옆·가운데)
                tm = (t0 + t1) / 2
                box('JFrame', P(tm, 0.08, zb), (t1 - t0 + 0.12, 0.12, 0.1), ang)
                box('JFrame', P(tm, 0.08, zt), (t1 - t0 + 0.12, 0.12, 0.1), ang)
                for tt in (t0, t1, tm):
                    box('JFrame', P(tt, 0.08, (zb + zt) / 2), (0.08, 0.12, zt - zb), ang)
        # 현관
        if entrance_edge == i:
            tc = L * entrance_t
            # 세로 유리(1층~옥상)
            for f in range(floors):
                zb, zt = f * FL + 0.1, (f + 1) * FL - 0.1
                for k in range(3):
                    t0, t1 = tc - 2.4 + k * 1.6, tc - 2.4 + (k + 1) * 1.6
                    ACC['JGlass'].quad(P(t0, 0.32, zb), P(t1, 0.32, zb), P(t1, 0.32, zt), P(t0, 0.32, zt), ((k, f), (k + 1, f), (k + 1, f + 1), (k, f + 1)))
            for k in range(4):
                box('JSteel', P(tc - 2.4 + k * 1.6, 0.4, H / 2), (0.1, 0.16, H), ang)
            for f in range(1, floors + 1):
                box('JSteel', P(tc, 0.4, f * FL), (4.9, 0.16, 0.12), ang)
            for sd in (-1, 1):
                box('JPanel', P(tc + sd * 3.1, 0.3, H / 2 + 0.3), (1.2, 0.6, H + 0.6), ang)
            # 차양(회색 상자) + 기둥 둘
            box('JPanel', P(tc, 2.2, 4.0), (8.5, 4.6, 0.6), ang)
            box('JBand', P(tc, 4.45, 4.0), (8.6, 0.15, 0.9), ang)
            for sd in (-1, 1):
                box('JPanel', P(tc + sd * 3.8, 4.0, 1.85), (0.5, 0.5, 3.7), ang)
            box('JDark', P(tc, 0.06, 1.4), (3.2, 0.1, 2.6), ang)     # 문 그늘
            ACC['JGlass'].quad(P(tc - 1.5, 0.1, 0.1), P(tc + 1.5, 0.1, 0.1), P(tc + 1.5, 0.1, 2.6), P(tc - 1.5, 0.1, 2.6), ((0, 0), (2, 0), (2, 1), (0, 1)))
            # 간판(3층 높이, 초록) — 엔진이 글자를 그림
            sc = P(tc + 9.0, 0.2, 2 * FL + 1.0)
            ACC['JSign'].quad(P(tc + 5.5, 0.2, 2 * FL + 0.45), P(tc + 12.5, 0.2, 2 * FL + 0.45), P(tc + 12.5, 0.2, 2 * FL + 1.55), P(tc + 5.5, 0.2, 2 * FL + 1.55), ((0, 0), (1, 0), (1, 1), (0, 1)))
    return poly, H

# ───── 본관(4층): OSM 125 + 126 ─────
B126 = [(-12.4, -23.3), (-14.9, -8.7), (15.9, -3.6), (18.3, -18.3)]
B125 = [(20.1, -18.0), (17.6, -2.9), (41.3, 1.1), (43.9, -14.1)]
p126, H = office_block(B126, 4, entrance_edge=None)
# 126의 북쪽 변(-14.9,-8.7)→(15.9,-3.6) 이 ccw 순서에서 몇 번째인지 찾아 현관
def edge_index(poly, a, b):
    for i in range(len(poly)):
        q, r = poly[i], poly[(i + 1) % len(poly)]
        if {q, r} == {a, b}: return i
p125 = ccw(B125)
office_block(B125, 4, entrance_edge=edge_index(p125, (17.6, -2.9), (41.3, 1.1)), entrance_t=0.18)
# 모서리 붉은 띠(사진: 옥상 모서리 붉은 판)
box('JRed', (43.6, -13.6, H + 0.4), (0.25, 3.0, 1.6), math.atan2(15.2, 2.6))
box('JRed', (-14.6, -9.3, H + 0.4), (0.25, 3.0, 1.6), math.atan2(14.6, 2.5))
# 옥상 국기봉 3개 + 설비
for k in range(3):
    x, y = 30 + k * 2.5, -1.5 + k * 0.42
    box('JSteel', (x, y, H + 3.0), (0.09, 0.09, 6.0))
for c, s in [((0, -13, H + 1.0), (8, 5, 2.0)), ((30, -8, H + 0.8), (5, 4, 1.6))]:
    box('JDark', c, s, math.atan2(5.1, 30.8))

# ───── ㄱ자 별동(2층): OSM 128 ─────
B128 = [(-18.5, 15.8), (-17.3, 7.4), (-34.5, 5.0), (-38.8, 35.8), (-21.7, 38.2), (-21.2, 34.4), (-15.3, 35.4), (-14.4, 29.5), (16.2, 34.2), (17.1, 28.0), (12.2, 27.3), (13.3, 21.1)]
office_block(B128, 2, wall='JWhite', end_panel=3.0)
# ───── 부속동(1층): OSM 127 ─────
B127 = [(-47.3, -22.7), (-15.1, -17.6), (-14.1, -23.6), (-46.3, -28.7)]
p = ccw(B127)
walls('JPanel', p, 0, 4.0)
caps.append(('JRoof', p, 4.0))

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
    uvl = me.uv_layers.new(name='UVMap')
    ob = bpy.data.objects.new('JJcap_' + m, me)
    ob.data.materials.append(M[m])
    bpy.context.scene.collection.objects.link(ob)
for ob in bpy.context.scene.objects:
    for pp in ob.data.polygons: pp.use_smooth = False
bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', export_yup=True)
print('OK', OUT, sum(len(o.data.polygons) for o in bpy.context.scene.objects))
