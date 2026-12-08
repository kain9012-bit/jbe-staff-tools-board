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

# ───── 111 회색 5층(파란 창틀·발코니·모서리 유리·초록 차양) ─────
p = poly_of(111)
FL, NF = 3.4, 5
H = FL * NF + 1.6
for i, a, b, L, ux, uy, nx, ny, ang in edges(p):
    P = lambda t, o, z: (a[0] + ux * t + nx * o, a[1] + uy * t + ny * o, z)
    wall('NGray', a, b, 0, H)
    if L > 3:
        windows(a, ux, uy, nx, ny, ang, 0.6, L - 0.6, NF - 1, FL, FL, 1.6, 1.5, 'NFrameB', 3.0, sill=1.0, panes=2)
    if ny < -0.5 and L > 6:  # 남쪽 면 발코니
        for f in range(1, NF):
            box('NGray', P(L / 2, 0.6, f * FL + 0.1), (L * 0.7, 1.2, 0.2), ang)
            box('NRail', P(L / 2, 1.18, f * FL + 0.65), (L * 0.7, 0.05, 1.0), ang)
roof(p, H)
parapet(p, H, 0.6, 'NGray')
# 북동 모서리(도로 쪽) 2개층 유리 돌출창 + 1층 초록 차양
best = max(edges(p), key=lambda e: e[6] * 0.7 + e[7] * 0.7)
i, a, b, L, ux, uy, nx, ny, ang = best
P = lambda t, o, z: (a[0] + ux * t + nx * o, a[1] + uy * t + ny * o, z)
box('NDark', P(L * 0.25, 0.5, FL * 2.5), (3.2, 1.0, FL * 2 - 0.4), ang)
ACC['NGlass'].quad(P(L * 0.25 - 1.5, 1.02, FL * 1.6), P(L * 0.25 + 1.5, 1.02, FL * 1.6), P(L * 0.25 + 1.5, 1.02, FL * 3.4), P(L * 0.25 - 1.5, 1.02, FL * 3.4), ((0, 0), (2, 0), (2, 2), (0, 2)))
box('NGreen', P(L * 0.3, 1.0, 3.0), (5.0, 2.0, 0.12), ang)
ACC['NGlass'].quad(P(L * 0.3 - 2.3, 0.06, 0.1), P(L * 0.3 + 2.3, 0.06, 0.1), P(L * 0.3 + 2.3, 0.06, 2.9), P(L * 0.3 - 2.3, 0.06, 2.9), ((0, 0), (2, 0), (2, 1), (0, 1)))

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
bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', export_yup=True)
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
    {'p0': at(L * 0.3 - 2.7, 1.02), 'p1': at(L * 0.3 + 2.7, 1.02), 'z0': 5.15, 'z1': 6.0, 'n': [round(nx, 4), round(ny, 4)], 't': '미르피아', 'bg': '', 'fg': '#ffffff', 'font': 900},
    {'p0': at(L * 0.3 - 2.5, 1.02), 'p1': at(L * 0.3 + 2.5, 1.02), 'z0': 4.25, 'z1': 4.75, 'n': [round(nx, 4), round(ny, 4)], 't': "Mirpia Women's Hospital", 'bg': '#8f949a', 'fg': '#ffffff', 'font': 700},
]
json.dump({'ids': [830, 873, 700, 111], 'signs': signs}, open(OUT.replace('.glb', '.json'), 'w'), ensure_ascii=False)
print('OK', OUT, sum(len(o.data.polygons) for o in bpy.context.scene.objects))
