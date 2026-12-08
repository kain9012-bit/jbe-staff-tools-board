"""전주교육지원청 둘레 아파트(우성아파트 101~120동, 동국해성·동양) — 블렌더 모델링
외곽선·층수: VWorld 건물정보(LT_C_BLDGINFO). 좌표는 지원청 부지 중심 기준(x=동, y=북, m)
1990년대 판상형 아파트 꼴:
  남쪽(동쪽 날개는 동쪽) 면 = 층마다 확장한 발코니(흰 난간 띠 + 유리 + 세대 사이 벽 날개)
  북쪽·서쪽 면 = 작은 창(복도·계단 쪽)
  옆면(박공벽) = 막힌 벽 + 세로 색 띠 + 동 번호(엔진이 글자판으로 붙임)
  옥상 = 난간 + 승강기 기계실 상자 + 물탱크
만든 뒤 용량 줄이기(필수): npx @gltf-transform/cli meshopt jjapt.glb src/plaza/jjapt.glb --level medium
"""
import bpy, bmesh, math, sys, json

OUT = sys.argv[sys.argv.index('--') + 1]
SRC = json.load(open(sys.argv[sys.argv.index('--') + 2]))['apts']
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
    'AWall': mat('AWall', '#e9e6de', 0.85), 'ABand': mat('ABand', '#f6f5f1', 0.7), 'AFin': mat('AFin', '#d9d6cd', 0.85),
    'AStripe': mat('AStripe', '#7d93ad', 0.7), 'AStripe2': mat('AStripe2', '#c7a77c', 0.75),
    'AGlass': mat('AGlass', '#ffffff', 0.08, 0.5),     # 발코니 유리(엔진이 창틀 무늬·밤 불빛을 입힘, UV = 칸 번호)
    'AGlassS': mat('AGlassS', '#ffffff', 0.08, 0.5),   # 뒤쪽 작은 창
    'ARoof': mat('ARoof', '#6f9a80', 0.9), 'ADark': mat('ADark', '#8d9196', 0.7), 'ATank': mat('ATank', '#d7dadd', 0.6, 0.2),
    'ABase': mat('ABase', '#b8ada0', 0.9),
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
    A.quad(v[1], v[3], v[7], v[5]); A.quad(v[4], v[5], v[7], v[6])
def ccw(p):
    p = [tuple(q) for q in p]
    a = sum(p[i][0] * p[(i + 1) % len(p)][1] - p[(i + 1) % len(p)][0] * p[i][1] for i in range(len(p)))
    return p if a > 0 else p[::-1]
def simplify(p, tol=0.6):
    """거의 일직선인 꼭짓점·아주 짧은 변 정리"""
    out = list(p)
    changed = True
    while changed and len(out) > 4:
        changed = False
        for i in range(len(out)):
            a, b, c = out[i - 1], out[i], out[(i + 1) % len(out)]
            ab = math.dist(a, b); bc = math.dist(b, c)
            cross = abs((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])) / max(1e-6, math.dist(a, c))
            if cross < tol * 0.3 or ab < 0.25:
                out.pop(i); changed = True; break
    return out
def inpoly(x, y, p):
    c = False; j = len(p) - 1
    for i in range(len(p)):
        a, b = p[i], p[j]
        if (a[1] > y) != (b[1] > y) and x < (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]) + a[0]: c = not c
        j = i
    return c

FH = 2.8
signs = []
for bi, rec in enumerate(SRC):
    p = ccw(simplify(rec['pts']))
    nfl = int(rec['p'].get('grnd_flr') or 15)
    H = nfl * FH + 0.6
    dong = (rec['p'].get('dong_nm') or '').replace('동', '')
    num = ''.join(ch for ch in dong if ch.isdigit())
    n = len(p)
    gables = []
    for i in range(n):
        a, b = p[i], p[(i + 1) % n]
        L = math.dist(a, b)
        if L < 0.05: continue
        ux, uy = (b[0] - a[0]) / L, (b[1] - a[1]) / L
        nx, ny = uy, -ux
        ang = math.atan2(uy, ux)
        P = lambda t, o, z: (a[0] + ux * t + nx * o, a[1] + uy * t + ny * o, z)
        # 벽
        ACC['AWall'].quad((*a, 0.6), (*b, 0.6), (*b, H), (*a, H), ((0, 0), (L, 0), (L, H), (0, H)))
        ACC['ABase'].quad((*a, 0), (*b, 0), (*b, 0.6), (*a, 0.6), ((0, 0), (L, 0), (L, 0.6), (0, 0.6)))
        # 면 종류
        if ny < -0.5 or (nx > 0.7 and L > 16):
            kind = 'front'
        elif ny > 0.5 or (nx < -0.7 and L > 16):
            kind = 'back'
        else:
            kind = 'gable'
        if kind == 'front' and L >= 3.0:
            D = 1.25
            nb = max(1, round(L / 3.4))
            for f in range(nfl):
                z0 = 0.6 + f * FH
                box('ABand', P(L / 2, D / 2, z0 + 0.12), (L - 0.1, D, 0.24), ang)                   # 발코니 바닥판
                box('ABand', P(L / 2, D, z0 + 0.62), (L - 0.1, 0.16, 0.76), ang)                    # 흰 난간 띠
                for k in range(nb):
                    t0, t1 = 0.05 + (L - 0.1) * k / nb, 0.05 + (L - 0.1) * (k + 1) / nb
                    ACC['AGlass'].quad(P(t0, D + 0.02, z0 + 1.0), P(t1, D + 0.02, z0 + 1.0), P(t1, D + 0.02, z0 + FH - 0.02), P(t0, D + 0.02, z0 + FH - 0.02),
                                       ((bi * 7 + k, f), (bi * 7 + k + 1, f), (bi * 7 + k + 1, f + 1), (bi * 7 + k, f + 1)))
            box('ABand', P(L / 2, D / 2, H - 0.1), (L, D, 0.3), ang)                                  # 맨 위 처마
            for t in (0.0, L):                                                                         # 발코니 양끝 벽
                box('AFin', P(t, D / 2, H / 2 + 0.3), (0.3, D + 0.15, H - 0.6), ang)
            if L > 14:                                                                                 # 세대 사이 벽 날개
                for k in range(1, int(L / 10.0) + 1):
                    t = L * k / (int(L / 10.0) + 1)
                    box('AFin', P(t, D / 2 + 0.1, H / 2 + 0.3), (0.35, D + 0.35, H - 0.6), ang)
        elif kind == 'back' and L >= 2.5:
            nw = max(1, int(L / 3.2))
            for f in range(nfl):
                z0 = 0.6 + f * FH
                for k in range(nw):
                    tc = L * (k + 0.5) / nw
                    w = 1.5 if k % 2 else 1.0
                    ACC['AGlassS'].quad(P(tc - w / 2, 0.03, z0 + 1.0), P(tc + w / 2, 0.03, z0 + 1.0), P(tc + w / 2, 0.03, z0 + 2.2), P(tc - w / 2, 0.03, z0 + 2.2),
                                        ((bi * 9 + k, f), (bi * 9 + k + 1, f), (bi * 9 + k + 1, f + 1), (bi * 9 + k, f + 1)))
                    box('ADark', P(tc, 0.25, z0 + 0.9), (w + 0.2, 0.5, 0.08), ang)                   # 창 아래 턱(실외기 받침)
        elif kind == 'gable' and L >= 6:
            gables.append((L, a, ux, uy, nx, ny, ang))
            # 세로 색 띠 두 줄(위쪽 2/3)
            for t, m in ((L * 0.3, 'AStripe'), (L * 0.36, 'AStripe2')):
                box(m, P(t, 0.06, H * 0.62), (0.7, 0.12, H * 0.7), ang)
    # 지붕 + 난간
    caps.append(('ARoof', p, H))
    for i in range(n):
        a, b = p[i], p[(i + 1) % n]
        ACC['ABand'].quad((*a, H), (*b, H), (*b, H + 1.1), (*a, H + 1.1), ((0, 0), (1, 0), (1, 1), (0, 1)))
        ACC['ABand'].quad((*b, H), (*a, H), (*a, H + 1.1), (*b, H + 1.1), ((0, 0), (1, 0), (1, 1), (0, 1)))
    # 옥상 기계실·물탱크: 폴리곤 안쪽을 20m 간격으로 훑어 넣음
    xs = [q[0] for q in p]; ys = [q[1] for q in p]
    cx, cy = sum(xs) / n, sum(ys) / n
    # 긴 축(공분산)
    sxx = sum((x - cx) ** 2 for x in xs); syy = sum((y - cy) ** 2 for y in ys); sxy = sum((x - cx) * (y - cy) for x, y in zip(xs, ys))
    th = 0.5 * math.atan2(2 * sxy, sxx - syy)
    ax, ay = math.cos(th), math.sin(th)
    ext = max(abs((x - cx) * ax + (y - cy) * ay) for x, y in zip(xs, ys))
    k = -ext + 8
    placed = 0
    while k < ext - 6:
        px, py = cx + ax * k, cy + ay * k
        # 그 축 위 점에서 수직으로 가운데 찾기
        best = None
        for off in [o * 0.5 for o in range(-30, 31)]:
            qx, qy = px - ay * off, py + ax * off
            if inpoly(qx, qy, p): best = (qx, qy) if best is None else best; last = (qx, qy)
        if best:
            mx, my = (best[0] + last[0]) / 2, (best[1] + last[1]) / 2
            box('AWall', (mx, my, H + 1.9), (4.4, 5.0, 3.8), th)
            box('ADark', (mx, my, H + 3.85), (4.8, 5.4, 0.15), th)
            if placed == 0:
                box('ATank', (mx, my, H + 5.1), (3.0, 3.0, 2.4), th)                     # 물탱크(첫 기계실 위)
            placed += 1
        k += 21
    # 동 번호(옆면 위쪽) — 상호가 아니라 동 표시
    if num:
        for (L, a, ux, uy, nx, ny, ang) in gables[:4]:
            if L < 9: continue
            t0, t1 = L * 0.5, L * 0.9
            f = lambda t: [round(a[0] + ux * t + nx * 0.12, 2), round(a[1] + uy * t + ny * 0.12, 2)]
            signs.append({'p0': f(t0), 'p1': f(t1), 'z0': round(H - 5.0, 2), 'z1': round(H - 1.2, 2), 'n': [round(nx, 4), round(ny, 4)], 't': num, 'bg': '', 'fg': '#4f6f93', 'font': 900, 'pub': True})

for name, A in ACC.items():
    if not A.f: continue
    me = bpy.data.meshes.new(name)
    me.from_pydata(A.v, [], A.f)
    uvl = me.uv_layers.new(name='UVMap')
    for pi, poly in enumerate(me.polygons):
        for j, li in enumerate(poly.loop_indices):
            uvl.data[li].uv = A.uv[pi][j]
    ob = bpy.data.objects.new('AP_' + name, me)
    ob.data.materials.append(M[name])
    bpy.context.scene.collection.objects.link(ob)
for m, poly, z in caps:
    bm = bmesh.new()
    vs = [bm.verts.new((q[0], q[1], z)) for q in poly]
    try:
        f = bm.faces.new(vs)
        bmesh.ops.triangulate(bm, faces=[f])
    except Exception:
        pass
    me = bpy.data.meshes.new('cap'); bm.to_mesh(me); bm.free()
    me.uv_layers.new(name='UVMap')
    ob = bpy.data.objects.new('APcap', me)
    ob.data.materials.append(M[m])
    bpy.context.scene.collection.objects.link(ob)
for ob in bpy.context.scene.objects:
    for pp in ob.data.polygons: pp.use_smooth = False
by = {}
for ob in bpy.context.scene.objects:
    by.setdefault(ob.data.materials[0].name, []).append(ob)
for name, obs in by.items():
    bpy.ops.object.select_all(action='DESELECT')
    for o in obs: o.select_set(True)
    bpy.context.view_layer.objects.active = obs[0]
    if len(obs) > 1: bpy.ops.object.join()
bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', export_yup=True)
json.dump(signs, open(OUT.replace('.glb', '_signs.json'), 'w'), ensure_ascii=False)
print('OK', OUT, sum(len(o.data.polygons) for o in bpy.context.scene.objects), 'signs', len(signs))
