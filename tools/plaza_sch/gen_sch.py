"""전주 시내 학교 154곳(초·중·고·특수)과 둘레 동네를 3D 광장 조각(타일) 자료로 만듦
 자료
  - 학교 목록·자리: 청사 3D 지도(jbe-hq-3d-map)의 schools.js (교육행정자료 학교 목록 기준)
  - 학교 부지 경계·도로·땅 쓰임·운동장: © OpenStreetMap 기여자(ODbL)
  - 건물 외곽선·층수·용도·이름: VWorld GIS건물통합정보(LT_C_BLDGINFO)
 좌표: 도교육청 본관 중심 원점, x=동, y=북(m)
 출력
  - public/plaza_sch/<i>_<j>.json : 400m 칸마다 surround.json 과 같은 꼴(b, r, a, t, lines) + fence(울타리)
  - src/plaza/schools.json : 학교 목록(이름·종류·자리·바로 가기 자리) + 칸 목록
  - surround.json : 이미 있는 동네(도교육청·지원청) 안 학교 건물의 종류를 학교 건물로 바꿈
"""
import json, math, pickle, random, sys, os, collections
import numpy as np
from shapely.geometry import Polygon, Point, LineString, MultiLineString, box
from shapely.ops import unary_union
from shapely import affinity

OUT_TILES, OUT_INDEX, SUR = sys.argv[1:4]
O = (127.102486, 35.804403); KX = 90289; KY = 110950
P = lambda lo, la: ((lo - O[0]) * KX, (la - O[1]) * KY)
R = 300          # 학교 둘레 반지름(m)
TILE = 400
random.seed(5)

s = open('schools.js').read(); S = json.loads(s[s.index('['):s.rindex(']') + 1])
C = [P(*sc['c']) for sc in S]
sites = {o['i']: o for o in json.load(open('sites.json'))}
nodes, ways, rels = pickle.load(open('osm.pkl', 'rb'))
B = pickle.load(open('vw.pkl', 'rb'))

# 이미 그려 둔 동네(겹치지 않게 뺌)
#  - 도교육청 둘레: 건물은 본관에서 반지름 1,000m, 길은 1,200m, 나무는 700m까지 있음
#  - 지원청 둘레: VWorld 건물 사각 범위
JJBOX = box(2705, 2485, 3480, 3258)
EX = unary_union([Point(0, 0).buffer(1000, 64), JJBOX])
EX_ROAD = unary_union([Point(0, 0).buffer(1200, 64), JJBOX])
EX_TREE = unary_union([Point(0, 0).buffer(700, 64), JJBOX])
COV = unary_union([Point(c).buffer(R, 24) for c in C])
COVX = COV.difference(EX)
COVR = COV.difference(EX_ROAD)
def in_ex(x, y): return math.hypot(x, y) < 1000 or JJBOX.contains(Point(x, y))
def in_ex_tree(x, y): return math.hypot(x, y) < 700 or JJBOX.contains(Point(x, y))

# ── 학교 부지 ──
def obb(p):
    best = None
    for i in range(len(p)):
        a, b = p[i], p[(i + 1) % len(p)]
        L = math.dist(a, b)
        if L < 0.3: continue
        ux, uy = (b[0] - a[0]) / L, (b[1] - a[1]) / L
        us = [q[0] * ux + q[1] * uy for q in p]; vs = [-q[0] * uy + q[1] * ux for q in p]
        A = (max(us) - min(us)) * (max(vs) - min(vs))
        if best is None or A < best[0]: best = (A, ux, uy, min(us), max(us), min(vs), max(vs))
    if best is None:
        xs = [q[0] for q in p]; ys = [q[1] for q in p]
        return [(min(xs), min(ys)), (max(xs), min(ys)), (max(xs), max(ys)), (min(xs), max(ys))], (1.0, 0.0)
    _, ux, uy, u0, u1, v0, v1 = best
    Pt = lambda u, v: (u * ux - v * uy, u * uy + v * ux)
    return [Pt(u0, v0), Pt(u1, v0), Pt(u1, v1), Pt(u0, v1)], (ux, uy)

Bpoly = []
for b in B:
    try:
        pg = Polygon(b['pts'])
        if not pg.is_valid: pg = pg.buffer(0)
        Bpoly.append(pg)
    except Exception:
        Bpoly.append(None)
# 겹친 외곽선(한 건물이 여러 기록): 작은 쪽이 80% 넘게 겹치면 낮은 쪽을 버림
from shapely.strtree import STRtree
_ok = [k for k, g in enumerate(Bpoly) if g is not None and not g.is_empty]
_tree = STRtree([Bpoly[k] for k in _ok])
_drop = set()
for a_i, k in enumerate(_ok):
    if k in _drop: continue
    ga = Bpoly[k]
    for b_i in _tree.query(ga):
        k2 = _ok[b_i]
        if k2 == k or k2 in _drop: continue
        gb = Bpoly[k2]
        try: ov = ga.intersection(gb).area
        except Exception: continue
        if ov > 0.8 * min(ga.area, gb.area):
            ha = int(B[k]['p'].get('grnd_flr') or 0); hb = int(B[k2]['p'].get('grnd_flr') or 0)
            _drop.add(k2 if (ha, ga.area) >= (hb, gb.area) else k)
            if k in _drop: break
for k in _drop: Bpoly[k] = None
print('dup dropped', len(_drop))
# 공간 찾기용 칸
grid = collections.defaultdict(list)
for k, b in enumerate(B):
    grid[(int(b['c'][0] // 50), int(b['c'][1] // 50))].append(k)
def blds_near(x0, y0, x1, y1):
    out = []
    for i in range(int(x0 // 50) - 1, int(x1 // 50) + 2):
        for j in range(int(y0 // 50) - 1, int(y1 // 50) + 2):
            out += grid.get((i, j), [])
    return out

site_poly = {}
for i, sc in enumerate(S):
    if i in sites:
        pg = Polygon(sites[i]['poly'])
        if not pg.is_valid: pg = pg.buffer(0)
        site_poly[i] = pg
    else:
        # OSM 경계가 없으면: 가까운 교육연구시설 건물들을 감싼 꼴 + 30m
        x, y = C[i]
        ks = [k for k in blds_near(x - 150, y - 150, x + 150, y + 150)
              if math.dist(B[k]['c'], (x, y)) < 130 and (B[k]['p'].get('usability') == '10000' or sc['s'][:2] in (B[k]['p'].get('bld_nm') or ''))]
        if ks:
            site_poly[i] = unary_union([Bpoly[k] for k in ks if Bpoly[k]]).convex_hull.buffer(28, join_style=2)
        else:
            site_poly[i] = Point(x, y).buffer(70, 8)
# 여러 학교가 한 부지를 쓰면 한 번만
uniq = {}
for i, pg in site_poly.items():
    key = tuple(round(v) for v in pg.bounds)
    uniq.setdefault(key, []).append(i)
SITES = [(ids, site_poly[ids[0]]) for ids in uniq.values()]
print('sites', len(SITES))

# ── 학교 벽 색 ──
CREAM = ['#e6dcc8', '#e2ded4', '#e8dfcc', '#dcd7cc', '#e3d6bd']
ACC = ['#d9773a', '#3f7fbf', '#5a9a5a', '#c94b4b', '#d9a92e', '#6f5ea8', '#2f8f9a']
BRICK = ['#8f5a4a', '#94604e', '#86564a', '#9a6650']
ROOF_FLAT = ['#5f8f6e', '#6f9a80', '#7d9488', '#8f9499']
GYM_ROOF = ['#4f6f8f', '#6b7a86', '#4f7a5f', '#8a4a3e']

HOUSE = ['#e8e2d6', '#ddd3c2', '#cdbba2', '#f0efea', '#b99b80', '#9e6f5a', '#d8d4cc']
SHOP = ['#e8e8e4', '#d9d9d5', '#cfc7b9', '#ebe3d4', '#c9ced3', '#b7bcc2']
ROOF_TILE = ['#4f5a63', '#5d4a44', '#7a4a3e', '#56606a']

def rec_of(b, pg, school=None):
    """VWorld 건물 → [유형, 높이, 벽색, 지붕색, 지붕모양, 외곽선, 둘레사각형, 띠색]"""
    p = b['pts']; A = pg.area
    u = b['p'].get('usability') or ''
    nm = b['p'].get('bld_nm') or ''
    fl = int(b['p'].get('grnd_flr') or 0)
    hv = float(b['p'].get('height') or 0)
    flat = []
    for q in p: flat += [round(q[0], 2), round(q[1], 2)]
    ob = []
    for q in obb(p)[0]: ob += [round(q[0], 2), round(q[1], 2)]
    if school is not None:
        st = school
        if A < 70:   # 경비실·창고
            return ['other', 3.2 if fl <= 1 else fl * 3.1, '#e3ded2', '#8f9499', 'flat', flat, ob]
        # 강당·체육관: 이름·용도로, 아니면 1층짜리 480~2,200㎡ 큰 동
        gym = any(k in nm for k in ('강당', '체육관', '다목적')) or u == '13000' or (fl == 1 and 480 < A < 2200 and (hv > 7 or hv == 0) and '급식' not in nm)
        # 2,500㎡ 넘는 큰 동인데 층수가 없거나 1층이면 VWorld 층수 자료가 틀린 것(한들초·온빛초 등) → 학교 흔한 4층으로 어림
        if not gym and A > 2500 and fl <= 1: fl = 4
        if gym:
            h = max(8.5, min(hv, 14)) if hv > 6 else 10.5
            return ['gym', round(h, 1), st['wall'], st['groof'], 'barrel', flat, ob, '', st['acc']]
        if fl <= 0: fl = 3 if A > 300 else 1
        fl = min(fl, 7)
        return ['school', round(fl * 3.8 + 0.2, 1), st['wall'], st['roof'], 'flat', flat, ob, '', st['acc']]
    if A < 8: return None
    if fl <= 0: fl = 1 if A < 60 else 2
    if u == '01000': typ = 'house'
    elif u == '02000': typ = 'apt' if fl >= 5 else 'villa'
    elif u in ('03000', '04000', '14000', '15000', '05000', '06000', '11000', '07000', '09000'): typ = 'shop'
    else: typ = 'house' if A < 150 else 'other'
    if typ in ('other', 'house') and fl >= 6: typ = 'apt'
    h = fl * (2.9 if typ == 'apt' else 3.1) + (0.8 if typ == 'shop' and fl >= 2 else 0.4)
    wall = random.choice(HOUSE if typ in ('house', 'villa') else SHOP)
    if typ == 'apt': wall = random.choice(['#ecebe6', '#e6e1d6', '#f0eee8'])
    pitched = typ == 'house' and fl <= 2 and A < 260 and random.random() < 0.55
    roof = random.choice(ROOF_TILE) if pitched else random.choice(ROOF_FLAT)
    rt = random.choice(['hip', 'hip', 'gable']) if pitched else 'flat'
    return [typ, round(h, 1), wall, roof, rt, flat, ob]

# ── 운동장: 부지 안에서 건물을 피한 가장 큰 직사각형 ──
def playground(site, bl):
    ob, (ux, uy) = obb(list(site.exterior.coords)[:-1])
    ang = math.degrees(math.atan2(uy, ux))
    cx, cy = site.centroid.x, site.centroid.y
    rs = affinity.rotate(site, -ang, origin=(cx, cy))
    rb = [affinity.rotate(b, -ang, origin=(cx, cy)) for b in bl]
    inner = rs.buffer(-3)
    if inner.is_empty: return None
    x0, y0, x1, y1 = rs.bounds
    G = 2.0
    nx, ny = int((x1 - x0) / G) + 1, int((y1 - y0) / G) + 1
    if nx * ny > 60000: G = 3.0; nx, ny = int((x1 - x0) / G) + 1, int((y1 - y0) / G) + 1
    import shapely
    xs, ys = np.meshgrid(x0 + (np.arange(nx) + 0.5) * G, y0 + (np.arange(ny) + 0.5) * G)
    free = shapely.contains_xy(inner, xs, ys)
    if rb:
        bun = unary_union([b.buffer(5) for b in rb])
        free &= ~shapely.contains_xy(bun, xs, ys)
    best = None
    h = np.zeros(nx, int)
    for j in range(ny):
        h = np.where(free[j], h + 1, 0)
        st = []
        for i in range(nx + 1):
            cur = h[i] if i < nx else 0
            start = i
            while st and st[-1][1] >= cur:
                s0, hh = st.pop()
                w = (i - s0) * G; hgt = hh * G
                a, b2 = min(w, 2.0 * hgt), min(hgt, 2.0 * w)
                sc = a * b2
                if best is None or sc > best[0]:
                    # 가운데 맞춰 줄임
                    cxr = x0 + (s0 + (i - s0) / 2) * G; cyr = y0 + (j + 1 - hh / 2) * G
                    best = (sc, cxr, cyr, a, b2)
                start = s0
            st.append((start, cur))
    if not best or best[3] < 22 or best[4] < 22 or best[0] < 800: return None
    _, cxr, cyr, a, b2 = best
    rect = box(cxr - a / 2, cyr - b2 / 2, cxr + a / 2, cyr + b2 / 2)
    rect = affinity.rotate(rect, ang, origin=(cx, cy))
    return [(round(x, 2), round(y, 2)) for x, y in list(rect.exterior.coords)[:-1]]

def lines_of_(g):
    if g.is_empty: return []
    if g.geom_type == 'LineString': return [g]
    if hasattr(g, 'geoms'): return [x for gg in g.geoms for x in lines_of_(gg)]
    return []
def flatten(pts): return [v for q in pts for v in (round(q[0], 2), round(q[1], 2))]

tiles = collections.defaultdict(lambda: {'b': [], 'r': [], 'a': [], 't': [], 'lines': [], 'fence': [], 'signs': []})
def tkey(x, y): return f'{int(math.floor(x / TILE))}_{int(math.floor(y / TILE))}'

# ── 정문 찾기 ──
#  1) 도로명주소의 도로(주된 출입구가 접한 길): 교육행정자료 학교 주소 → VWorld 주소 좌표(addr_match.json)
#     부지 경계 중 그 길(OSM 이름)에 맞닿은 구간에서, VWorld 진출입시설(g)이 그 구간에 있으면 g, 없으면 주소 좌표에 가까운 곳
#  2) 길을 못 찾으면 VWorld 진출입시설 g(부지 경계 20m 안일 때)
#  3) 그래도 없으면 본관 정면에서 바깥으로 나가 부지 경계와 만나는 곳(아래에서)
import re
nodes_all, ways_all, _r = pickle.load(open('osm_all.pkl', 'rb'))
ROADS = {}
for w, (nd, t) in ways_all.items():
    if 'highway' in t and t.get('name'): ROADS.setdefault(t['name'], []).append(w)
ADDR = json.load(open('addr_match.json'))
gate_src = collections.Counter()
def find_gate(i, site):
    sc = S[i]
    ring = site.exterior
    g = P(*sc['g']) if sc.get('g') else None
    gq = None
    if g is not None:
        q = ring.interpolate(ring.project(Point(g)))
        if math.dist((q.x, q.y), g) < 20: gq = (q.x, q.y)
    a = ADDR.get(str(i))
    if a:
        mt = re.match(r'\S+구\s+(\S+?)\s+[\d-]+', a[1])
        road = mt.group(1) if mt else None
        A = P(a[2][1], a[2][2])
        ls = []
        for w in ROADS.get(road, []):
            pts = [P(*nodes_all[n][:2]) for n in ways_all[w][0] if n in nodes_all]
            if len(pts) >= 2:
                l = LineString(pts)
                if l.distance(site) < 80: ls.append(l)
        if ls:
            rl = unary_union(ls)
            dmin = ring.distance(rl)
            # 그 길에 맞닿은 경계 점들(2m 간격)
            front = []
            Lr = ring.length; k = 0.0
            while k < Lr:
                p = ring.interpolate(k); k += 2
                if p.distance(rl) <= dmin + 10: front.append((p.x, p.y))
            if front:
                if gq and Point(gq).distance(rl) <= dmin + 12:
                    gate_src['도로명+진출입'] += 1; return gq
                # 주소 좌표를 길에 비춘 자리에 가장 가까운 경계 점
                pa = rl.interpolate(rl.project(Point(A))) if rl.geom_type == 'LineString' else min((l.interpolate(l.project(Point(A))) for l in ls), key=lambda p: p.distance(Point(A)))
                gate_src['도로명'] += 1
                return min(front, key=lambda p: math.dist(p, (pa.x, pa.y)))
    if gq:
        gate_src['진출입'] += 1; return gq
    gate_src['정면 어림'] += 1
    return None

school_bidx = set()
sign_zones = []
index = []
nosign = []
sur = json.load(open(SUR))
# 이미 있는 동네 건물의 중심
def cen(f): return (sum(f[0::2]) / (len(f) // 2), sum(f[1::2]) / (len(f) // 2))
sur_c = [cen(r[5]) for r in sur['b']]
sur_has_pg = [Polygon(list(zip(f[0::2], f[1::2]))) for k, f in sur['a'] if k in ('f_sand', 'f_turf', 'pitch', 'f_track') and len(f) >= 6]
n_retag = 0

for ids, site in SITES:
    sc0 = S[ids[0]]
    old = [S[i] for i in ids]
    rng = random.Random(ids[0] * 7 + 3)
    brick = rng.random() < 0.3
    st = {'wall': rng.choice(BRICK) if brick else rng.choice(CREAM), 'acc': '#e8e0cc' if brick else rng.choice(ACC),
          'roof': rng.choice(ROOF_FLAT), 'groof': rng.choice(GYM_ROOF)}
    x0, y0, x1, y1 = site.bounds
    ks = [k for k in blds_near(x0, y0, x1, y1) if Bpoly[k] is not None and site.contains(Point(B[k]['c']))]
    sb = []
    for k in ks:
        school_bidx.add(k)
        r = rec_of(B[k], Bpoly[k], st)
        sb.append((k, r))
        cx, cy = B[k]['c']
        if not in_ex(cx, cy): tiles[tkey(cx, cy)]['b'].append(r)
    # 이미 있는 동네 안 학교: surround.json 건물 종류 바꾸기
    exsite = in_ex(site.centroid.x, site.centroid.y)
    if exsite:
        for bi, r in enumerate(sur['b']):
            if r[0] == 'gym' or (r[0] == 'school' and len(r) > 8): continue
            if site.contains(Point(sur_c[bi])):
                if r[0] == 'school':   # 청사 3D 지도에서 이미 학교로 표시된 건물: 높이는 그대로, 띠색만
                    f = r[5]; pg = Polygon(list(zip(f[0::2], f[1::2])))
                    tag = r[7] if len(r) > 7 else ''
                    if pg.area > 480 and r[1] <= 9 and pg.area < 3000:
                        sur['b'][bi] = ['gym', max(r[1], 9), r[2], st['groof'], 'barrel', f, r[6], tag, st['acc']]
                    else:
                        sur['b'][bi] = r[:7] + [tag, st['acc']]
                    n_retag += 1
                    continue
                f = r[5]; pg = Polygon(list(zip(f[0::2], f[1::2])))
                if pg.area < 70: continue
                fl = max(1, round(r[1] / 3.2))
                nm_gym = fl <= 2 and pg.area > 480 and r[1] > 7
                tag = r[7] if len(r) > 7 else ''
                if nm_gym: sur['b'][bi] = ['gym', min(max(r[1], 9), 14), st['wall'], st['groof'], 'barrel', f, r[6], tag, st['acc']]
                else: sur['b'][bi] = ['school', round(fl * 3.8 + 0.2, 1), st['wall'], st['roof'], 'flat', f, r[6], tag, st['acc']]
                n_retag += 1
    # 운동장(OSM 운동장이 있으면 그것)
    pg_rect = None; pg_kind = 'f_sand'
    for w, (nd, t) in ways.items():
        if t.get('leisure') in ('pitch', 'track') and nd[0] == nd[-1]:
            pts = [P(*nodes[n][:2]) for n in nd if n in nodes]
            if len(pts) < 4: continue
            pp = Polygon(pts)
            if not pp.is_valid or pp.area < 800: continue
            if site.contains(pp.centroid):
                if pg_rect is None or pp.area > Polygon(pg_rect).area:
                    pg_rect = [(round(a, 2), round(b, 2)) for a, b in obb(pts)[0]]
                    pg_kind = 'f_turf' if 'artificial' in (t.get('surface') or '') or t.get('surface') == 'grass' else 'f_sand'
    if pg_rect is None:
        pg_rect = playground(site, [Bpoly[k] for k in ks])
    already = exsite and any(p.intersects(site) for p in sur_has_pg)
    tk = tkey(site.centroid.x, site.centroid.y)
    if pg_rect and not already:
        tiles[tk]['a'].append([pg_kind, flatten(pg_rect)])
        tiles[tk]['lines'].append(flatten(pg_rect))
    # 바로 가기 자리: 운동장 가운데 → 가장 큰 학교 건물을 봄
    main = max(ks, key=lambda k: Bpoly[k].area) if ks else None
    if pg_rect:
        sx = sum(q[0] for q in pg_rect) / 4; sy = sum(q[1] for q in pg_rect) / 4
    else:
        sx, sy = site.centroid.x, site.centroid.y
        found = False
        for clear in (9, 6, 3.5):
            for rr in range(0, 90, 3):
                ok = None
                for a in range(0, 360, 20):
                    qx, qy = sx + rr * math.cos(math.radians(a)), sy + rr * math.sin(math.radians(a))
                    if site.buffer(-1.5).contains(Point(qx, qy)) and all(Bpoly[k].distance(Point(qx, qy)) > clear for k in ks): ok = (qx, qy); break
                if ok: sx, sy = ok; found = True; break
            if found: break
    if main is not None:
        mx, my = Bpoly[main].centroid.x, Bpoly[main].centroid.y
        # 운동장 쪽에서 건물 앞 22m 지점으로 당겨 섬
        dd = math.dist((sx, sy), (mx, my))
        if dd > 45:
            t = (dd - 40) / dd; sx2, sy2 = sx + (mx - sx) * t, sy + (my - sy) * t
            if all(Bpoly[k].distance(Point(sx2, sy2)) > 4 for k in ks): sx, sy = sx2, sy2
        yaw = math.atan2(mx - sx, -(my - sy))
    else:
        yaw = 0.0
    # ── 정문·본관 정면·학교 이름 간판 ──
    #  정문: 청사 3D 지도 schools.js 의 g(VWorld 진출입시설) → 부지 경계에 붙임
    #  본관: 화면에 그리는 학교 건물(강당 빼고) 중 크고 그 학교 자리에 가까운 동
    #  정면: 본관 벽 가운데 정문 쪽을 가장 잘 보는 면(정문 자료가 없으면 청사 3D 지도가 어림한 정면 f.n)
    if exsite:
        rend = [r for r in sur['b'] if r[0] == 'school' and site.contains(Point(cen(r[5])))]
    else:
        rend = [r for k, r in sb if r[0] == 'school']
    sign_ok = bool(rend)
    if not rend: rend = [r for k, r in sb if r[0] == 'school']
    used = set()
    gates_here = []
    for i in ids:
        sc = S[i]
        G = find_gate(i, site)
        fn_ = sc.get('f', {}).get('n') if sc.get('f') else None
        best = None
        cands = sorted(rend, key=lambda r: -Polygon(list(zip(r[5][0::2], r[5][1::2]))).area / (1 + math.dist(cen(r[5]), C[i]) / 60))[:3]
        for rank, r in enumerate(cands):
            f = r[5]; pts = list(zip(f[0::2], f[1::2]))
            if Polygon(pts).exterior.is_ccw is False: pts = pts[::-1]
            for e in range(len(pts)):
                a, b = pts[e], pts[(e + 1) % len(pts)]
                L = math.dist(a, b)
                if L < 8: continue
                nx, ny = (b[1] - a[1]) / L, -(b[0] - a[0]) / L
                mx, my = (a[0] + b[0]) / 2, (a[1] + b[1]) / 2
                if G is not None:
                    dx, dy = G[0] - mx, G[1] - my; d = math.hypot(dx, dy) or 1
                    sc_ = (nx * dx + ny * dy) / d
                elif fn_:
                    sc_ = nx * fn_[0] + ny * fn_[1]
                else:
                    sc_ = -ny
                score = sc_ * min(L, 40) * (1.0 if rank == 0 else 0.55)
                key = (tuple(f[:4]), e)
                if key in used: continue
                if best is None or score > best[0]: best = (score, r, a, b, (nx, ny), (mx, my), L, key)
        if best is None:
            index.append({'i': i, 'n': sc['n'], 's': sc['s'], 'k': sc['k'], 'x': round(C[i][0], 1), 'y': round(C[i][1], 1),
                          'sp': [round(sx, 1), round(sy, 1), round(yaw, 3)]})
            continue
        _, r, a, b, (nx, ny), (mx, my), L, key = best
        used.add(key)
        h = r[1]
        if G is None:
            # 정면에서 바깥으로 나가 부지 경계와 만나는 곳을 정문으로 어림
            ray = LineString([(mx + nx * 1, my + ny * 1), (mx + nx * 400, my + ny * 400)])
            hit = ray.intersection(site.exterior)
            pts_ = [hit] if hit.geom_type == 'Point' else list(getattr(hit, 'geoms', []))
            G = min(((p.x, p.y) for p in pts_), key=lambda p: math.dist(p, (mx, my)), default=(mx + nx * 30, my + ny * 30))
        # 걷기: 정문 바로 안쪽(막히면 옆으로, 그래도 막히면 정문 바로 바깥)에서 본관 정면을 봄
        ux, uy = mx - G[0], my - G[1]; d = math.hypot(ux, uy) or 1; ux /= d; uy /= d
        # 정문 자리의 부지 경계 방향(옆으로 비킬 때)
        pr = site.exterior.project(Point(G)); qa = site.exterior.interpolate(pr - 2); qb = site.exterior.interpolate(pr + 2)
        tx_, ty_ = qb.x - qa.x, qb.y - qa.y; tl = math.hypot(tx_, ty_) or 1; tx_ /= tl; ty_ /= tl
        inn = site.buffer(-0.5)
        wx, wy = G[0] + ux * 4, G[1] + uy * 4
        cand = [(4, 0), (3, 3), (3, -3), (3, 6), (3, -6), (6, 0), (-3, 0), (-3, 4), (-3, -4), (9, 0)]
        for fwd, side in cand:
            qx, qy = G[0] + ux * fwd + tx_ * side, G[1] + uy * fwd + ty_ * side
            if fwd > 0 and not inn.contains(Point(qx, qy)): continue
            if all(Bpoly[k].distance(Point(qx, qy)) > 2.2 for k in blds_near(qx - 10, qy - 10, qx + 10, qy + 10) if Bpoly[k] is not None):
                wx, wy = qx, qy; break
        wyaw = math.atan2(mx - wx, -(my - wy))
        # 드론: 정문 쪽 하늘에서 정면(간판)을 내려다봄 — 정면 바깥 방향과 정문 방향 사이, 간판이 가려지지 않게 정면 쪽으로 기울임
        gx_, gy_ = -ux, -uy                      # 정면 가운데 → 정문
        vx, vy = nx + gx_ * 0.7, ny + gy_ * 0.7
        vl = math.hypot(vx, vy) or 1; vx /= vl; vy /= vl
        if vx * nx + vy * ny < 0.6:
            vx, vy = nx * 0.8 + vx * 0.2, ny * 0.8 + vy * 0.2; vl = math.hypot(vx, vy) or 1; vx /= vl; vy /= vl
        Df = min(140, max(h * 2.6, 0.7 * len(sc['n']) * 2.4 * 1.6, 55))
        ox, oy = mx + vx * Df, my + vy * Df
        alt = round(max(28, h * 0.9 + 14), 1)
        ax, az = (mx - ox), -(my - oy); al = math.hypot(ax, az) or 1
        dyaw = math.atan2(-ax / al, -az / al)
        dpitch = math.atan2(alt - h * 0.55, Df)
        o = {'i': i, 'n': sc['n'], 's': sc['s'], 'k': sc['k'], 'x': round(C[i][0], 1), 'y': round(C[i][1], 1),
             'sp': [round(wx, 1), round(wy, 1), round(wyaw, 3)], 'dr': [round(ox, 1), round(oy, 1), alt, round(dyaw, 3), round(dpitch, 3)],
             'gate': [round(G[0], 1), round(G[1], 1)]}
        index.append(o)
        gates_here.append(G)
        # 간판: 본관 정면 꼭대기 아래, 글자만(남색 + 흰 테두리)
        if sign_ok:
            n = len(sc['n'])
            # 글자 높이 ≈ 판 높이의 0.62, 한 글자 너비 ≈ 글자 높이 → 판 너비 ≈ 0.7·글자 수·판 높이
            sh = max(1.3, min(2.8, (L * 0.8 - 0.3) / (0.7 * n)))
            sw = 0.7 * n * sh + 0.3
            dx_, dy_ = (b[0] - a[0]) / L, (b[1] - a[1]) / L
            off = 0.18
            p0 = [round(mx - dx_ * sw / 2 + nx * off, 2), round(my - dy_ * sw / 2 + ny * off, 2)]
            p1 = [round(mx + dx_ * sw / 2 + nx * off, 2), round(my + dy_ * sw / 2 + ny * off, 2)]
            # 높이: 교실 쪽 차양(층마다 3.05m 위 0.16m 두께, 0.6m 내밈)과 겹치지 않는 가장 높은 띠 가운데
            fl_ = max(1, round((h - 0.2) / 3.8))
            led = [f * 3.8 + 3.05 for f in range(fl_) if f * 3.8 + 3.05 + 0.16 <= h - 0.3]
            bands = []
            lo = 0.6
            for zb in led:
                bands.append((lo, zb)); lo = zb + 0.16
            bands.append((lo, h - 0.15))
            band = None
            for b0, b1 in sorted(bands, key=lambda q: -q[1]):
                if b1 - b0 >= min(sh, 2.0) + 0.3: band = (b0, b1); break
            if band is None: band = max(bands, key=lambda q: q[1] - q[0])
            sh2 = min(sh, band[1] - band[0] - 0.3)
            if sh2 < sh:
                sw = 0.7 * n * sh2 + 0.3
                p0 = [round(mx - dx_ * sw / 2 + nx * off, 2), round(my - dy_ * sw / 2 + ny * off, 2)]
                p1 = [round(mx + dx_ * sw / 2 + nx * off, 2), round(my + dy_ * sw / 2 + ny * off, 2)]
                sh = sh2
            z1 = (band[0] + band[1]) / 2 + sh / 2
            sign_zones.append((mx, my, nx, ny, dx_, dy_, sw / 2 + 6))
            tiles[tk].setdefault('signs', []).append({'p0': p0, 'p1': p1, 'z0': round(z1 - sh, 2), 'z1': round(z1, 2), 'n': [round(nx, 3), round(ny, 3)],
                                                      't': sc['n'], 'bg': '', 'fg': '#123a7a', 'stroke': '#ffffff', 'font': 900})
        else:
            nosign.append(sc['n'])
    # 부지 바닥·울타리
    ring = list(site.exterior.coords)
    if not exsite:
        tiles[tk]['a'].insert(0, ['sch', flatten(ring[:-1])])
    # 울타리: 정문 자리(양옆 5m)는 비움
    fl = LineString(ring)
    for gx_, gy_ in gates_here:
        fl = fl.difference(Point(gx_, gy_).buffer(5.0, 12))
    for part in (lines_of_(fl)):
        if part.length > 1: tiles[tk]['fence'].append(flatten(list(part.coords)))
    # 부지 가장자리 나무
    pgp = Polygon(pg_rect).buffer(3) if pg_rect else None
    inner = site.buffer(-3.5)
    if not inner.is_empty and inner.geom_type == 'Polygon':
        L = inner.exterior.length; n = 0; d = rng.uniform(0, 8)
        while d < L and n < 70:
            q = inner.exterior.interpolate(d); d += rng.uniform(8, 12)
            if pgp and pgp.contains(q): continue
            if any(Bpoly[k].distance(q) < 4 for k in ks): continue
            if in_ex_tree(q.x, q.y): continue
            if any(math.dist((q.x, q.y), g_) < 16 for g_ in gates_here): continue   # 정문 앞은 트임
            tiles[tk]['t'] += [round(q.x, 1), round(q.y, 1)]; n += 1

# ── 둘레 건물 ──
nb = 0
for k, b in enumerate(B):
    if k in school_bidx or Bpoly[k] is None: continue
    cx, cy = b['c']
    if in_ex(cx, cy): continue
    if min(math.dist((cx, cy), c) for c in C) > R: continue
    r = rec_of(b, Bpoly[k])
    if r: tiles[tkey(cx, cy)]['b'].append(r); nb += 1
print('no sign', nosign, 'gate source', dict(gate_src))
print('neighbour buildings', nb, 'school buildings', len(school_bidx), 'retag', n_retag)

# ── 도로 ──
HW = {'motorway': 'primary', 'trunk': 'primary', 'primary': 'primary', 'primary_link': 'secondary_link', 'trunk_link': 'secondary_link',
      'secondary': 'secondary', 'secondary_link': 'secondary_link', 'tertiary': 'tertiary', 'tertiary_link': 'tertiary_link',
      'unclassified': 'unclassified', 'residential': 'residential', 'living_street': 'living_street', 'service': 'service',
      'pedestrian': 'pedestrian', 'footway': 'footway', 'cycleway': 'cycleway', 'path': 'path'}
RW = {'primary': 24, 'secondary': 20, 'tertiary': 15}
TG = {}
def tile_box(key):
    i, j = map(int, key.split('_')); return box(i * TILE, j * TILE, (i + 1) * TILE, (j + 1) * TILE)
covx_prep = COVX
def lines_of(g):
    if g.is_empty: return []
    if g.geom_type == 'LineString': return [g]
    if hasattr(g, 'geoms'): return [x for gg in g.geoms for x in lines_of(gg)]
    return []
def polys_of(g):
    if g.is_empty: return []
    if g.geom_type == 'Polygon': return [g]
    if hasattr(g, 'geoms'): return [x for gg in g.geoms for x in polys_of(gg)]
    return []
street = []
nr = 0
for w, (nd, t) in ways.items():
    k = HW.get(t.get('highway'))
    if not k or t.get('area') == 'yes': continue
    pts = [P(*nodes[n][:2]) for n in nd if n in nodes]
    if len(pts) < 2: continue
    ls = LineString(pts)
    if not ls.intersects(COVR): continue
    for part in lines_of(ls.intersection(COVR)):
        if part.length < 3: continue
        mx, my = part.interpolate(0.5, normalized=True).coords[0]
        # 칸 경계로 자르기
        x0, y0, x1, y1 = part.bounds
        for i in range(int(math.floor(x0 / TILE)), int(math.floor(x1 / TILE)) + 1):
            for j in range(int(math.floor(y0 / TILE)), int(math.floor(y1 / TILE)) + 1):
                key = f'{i}_{j}'
                for seg in lines_of(part.intersection(tile_box(key))):
                    if seg.length < 1: continue
                    tiles[key]['r'].append([k, flatten(seg.simplify(0.3).coords)])
                    nr += 1
        if k in RW: street.append((part, RW[k]))
print('road parts', nr)

# ── 땅 쓰임 ──
LU = {'residential': 'res', 'commercial': 'com', 'retail': 'com', 'park': 'park', 'garden': 'park', 'grass': 'park', 'cemetery': 'park',
      'village_green': 'park', 'wood': 'wood', 'forest': 'wood', 'water': 'water', 'parking': 'parking', 'farmland': 'open', 'meadow': 'open',
      'orchard': 'open', 'allotments': 'open', 'scrub': 'wood', 'playground': 'park'}
na = 0
parks = []
for w, (nd, t) in ways.items():
    if nd[0] != nd[-1] or len(nd) < 4: continue
    k = LU.get(t.get('landuse')) or LU.get(t.get('leisure')) or LU.get(t.get('natural')) or (LU['parking'] if t.get('amenity') == 'parking' else None)
    if not k: continue
    pts = [P(*nodes[n][:2]) for n in nd if n in nodes]
    if len(pts) < 4: continue
    pg = Polygon(pts)
    if not pg.is_valid: pg = pg.buffer(0)
    if not pg.intersects(COVX): continue
    # 학교 부지 안의 놀이터·주차장은 빼고 부지 바닥색이 맡음
    cl = pg.intersection(COVX)
    for part in polys_of(cl):
        if part.area < 20: continue
        x0, y0, x1, y1 = part.bounds
        for i in range(int(math.floor(x0 / TILE)), int(math.floor(x1 / TILE)) + 1):
            for j in range(int(math.floor(y0 / TILE)), int(math.floor(y1 / TILE)) + 1):
                key = f'{i}_{j}'
                for pp in polys_of(part.intersection(tile_box(key))):
                    if pp.area < 20: continue
                    pp = pp.simplify(0.4)
                    if pp.is_empty or pp.geom_type != 'Polygon': continue
                    tiles[key]['a'].append([k, flatten(list(pp.exterior.coords)[:-1])])
                    na += 1
                    if k in ('park', 'wood'): parks.append((k, pp))
print('areas', na)

# ── 나무: 큰길 가로수 + 공원·숲 ──
def near_bld(x, y, d):
    for k in blds_near(x - d, y - d, x + d, y + d):
        if Bpoly[k] is not None and Bpoly[k].distance(Point(x, y)) < d: return True
    return False
nt = 0
for part, w in street:
    L = part.length; d = random.uniform(0, 10)
    while d < L:
        a = part.interpolate(d); b = part.interpolate(min(L, d + 1))
        dx, dy = b.x - a.x, b.y - a.y; l = math.hypot(dx, dy) or 1
        for sd in (-1, 1):
            x, y = a.x - dy / l * sd * (w / 2 + 1.8), a.y + dx / l * sd * (w / 2 + 1.8)
            if not COV.contains(Point(x, y)) or in_ex_tree(x, y) or near_bld(x, y, 2.5): continue
            tiles[tkey(x, y)]['t'] += [round(x, 1), round(y, 1)]; nt += 1
        d += random.uniform(9, 13)
for k, pp in parks:
    dens = 70 if k == 'wood' else 140
    n = min(int(pp.area / dens), 400)
    x0, y0, x1, y1 = pp.bounds
    for _ in range(n * 2):
        if n <= 0: break
        x, y = random.uniform(x0, x1), random.uniform(y0, y1)
        if not pp.contains(Point(x, y)) or near_bld(x, y, 3): continue
        tiles[tkey(x, y)]['t'] += [round(x, 1), round(y, 1)]; nt += 1; n -= 1
print('trees', nt)

# ── 간판 앞 35m 안 나무는 뺌(간판을 가리지 않게) ──
def blocks_sign(x, y):
    for mx, my, nx, ny, dx_, dy_, hw in sign_zones:
        px, py = x - mx, y - my
        f = px * nx + py * ny
        if 0 < f < 35 and abs(px * dx_ + py * dy_) < hw: return True
    return False
nt0 = 0
for d in tiles.values():
    t = d['t']; keep = []
    for k in range(0, len(t), 2):
        if blocks_sign(t[k], t[k + 1]): nt0 += 1; continue
        keep += [t[k], t[k + 1]]
    d['t'] = keep
t = sur['t']; keep = []
for k in range(0, len(t), 2):
    if blocks_sign(t[k], t[k + 1]): nt0 += 1; continue
    keep += [t[k], t[k + 1]]
sur['t'] = keep
print('trees removed in front of signs', nt0)

# ── 쓰기 ──
os.makedirs(OUT_TILES, exist_ok=True)
for f in os.listdir(OUT_TILES): os.remove(os.path.join(OUT_TILES, f))
tot = 0
for key, d in tiles.items():
    d = {k: v for k, v in d.items() if v}
    if not d: continue
    s2 = json.dumps(d, ensure_ascii=False, separators=(',', ':'))
    open(os.path.join(OUT_TILES, key + '.json'), 'w').write(s2); tot += len(s2)
index.sort(key=lambda o: o['i'])
json.dump({'R': R, 'tile': TILE, 'tiles': sorted(k for k, d in tiles.items() if any(d.values())), 's': index},
          open(OUT_INDEX, 'w'), ensure_ascii=False, separators=(',', ':'))
json.dump(sur, open(SUR, 'w'), ensure_ascii=False, separators=(',', ':'))
print('tiles', len(tiles), 'bytes', tot, 'schools', len(index))
