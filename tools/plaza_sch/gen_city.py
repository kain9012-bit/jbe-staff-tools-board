"""전주 시내 전체 건물·도로·땅 쓰임을 3D 광장 「드론」용 칸(800m) 자료로 만듦
 - 이미 있는 곳은 뺌: 도교육청 둘레(건물 1,000m·길 1,200m), 지원청 둘레, 학교 154곳 둘레(300m — plaza_sch 칸)
 자료
  - 건물: VWorld GIS건물통합정보(LT_C_BLDGINFO) 외곽선·층수·용도
  - 도로·물·공원·숲: © OpenStreetMap 기여자(ODbL) — fetch_city.py 로 받은 전주 전체
 출력: public/plaza_city/<i>_<j>.json (surround.json 과 같은 꼴), src/plaza/city.json(칸 목록)
"""
import json, math, pickle, random, sys, os, glob, collections
from shapely.geometry import Polygon, Point, LineString, box
from shapely.ops import unary_union, linemerge
from shapely.strtree import STRtree

OUT_TILES, OUT_INDEX = sys.argv[1:3]
O = (127.102486, 35.804403); KX = 90289; KY = 110950
P = lambda lo, la: ((lo - O[0]) * KX, (la - O[1]) * KY)
TILE = 800
R = 300
random.seed(9)

s = open('schools.js').read(); S = json.loads(s[s.index('['):s.rindex(']') + 1])
C = [P(*sc['c']) for sc in S]
nodes, ways, rels = pickle.load(open('osm_all.pkl', 'rb'))

JJBOX = box(2705, 2485, 3480, 3258)
COV = unary_union([Point(c).buffer(R, 24) for c in C])
EX_B = unary_union([Point(0, 0).buffer(1000, 64), JJBOX, COV])
EX_R = unary_union([Point(0, 0).buffer(1200, 64), JJBOX, COV])
EX_T = unary_union([Point(0, 0).buffer(700, 64), JJBOX, COV])
cgrid = collections.defaultdict(list)
for k, c in enumerate(C): cgrid[(int(c[0] // 300), int(c[1] // 300))].append(c)
def near_school(x, y):
    i, j = int(x // 300), int(y // 300)
    for a in range(i - 1, i + 2):
        for b in range(j - 1, j + 2):
            for c in cgrid.get((a, b), []):
                if math.dist(c, (x, y)) <= R: return True
    return False
def ex_b(x, y): return math.hypot(x, y) < 1000 or JJBOX.contains(Point(x, y)) or near_school(x, y)

# ── 건물 ──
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
        return [(min(xs), min(ys)), (max(xs), min(ys)), (max(xs), max(ys)), (min(xs), max(ys))]
    _, ux, uy, u0, u1, v0, v1 = best
    Pt = lambda u, v: (u * ux - v * uy, u * uy + v * ux)
    return [Pt(u0, v0), Pt(u1, v0), Pt(u1, v1), Pt(u0, v1)]

HOUSE = ['#e8e2d6', '#ddd3c2', '#cdbba2', '#f0efea', '#b99b80', '#9e6f5a', '#d8d4cc']
SHOP = ['#e8e8e4', '#d9d9d5', '#cfc7b9', '#ebe3d4', '#c9ced3', '#b7bcc2']
ROOF_FLAT = ['#6f9a80', '#7aa38a', '#8f9499', '#9aa0a3']
ROOF_TILE = ['#4f5a63', '#5d4a44', '#7a4a3e', '#56606a']
IND = ['#c9cdd1', '#b9c1c8', '#d5d2c8', '#aab4bd']

seen = set(); B = []
for fn in glob.glob('data/raw_b/*.json'):
    for f in json.load(open(fn)):
        if f['id'] in seen: continue
        seen.add(f['id'])
        g = f['geometry']; polys = g['coordinates'] if g['type'] == 'MultiPolygon' else [g['coordinates']]
        for poly in polys:
            ring = [P(lo, la) for lo, la in poly[0]]
            if len(ring) > 1 and ring[0] == ring[-1]: ring = ring[:-1]
            if len(ring) < 3: continue
            cx = sum(p[0] for p in ring) / len(ring); cy = sum(p[1] for p in ring) / len(ring)
            if ex_b(cx, cy): continue
            try:
                pg = Polygon(ring)
                if not pg.is_valid: pg = pg.buffer(0)
            except Exception: continue
            if pg.is_empty or pg.area < 10: continue
            B.append((f['properties'], [(round(x, 1), round(y, 1)) for x, y in ring], (cx, cy), pg))
print('city buildings', len(B))
# 겹친 외곽선 정리
tree = STRtree([b[3] for b in B]); drop = set()
for k, b in enumerate(B):
    if k in drop: continue
    for k2 in tree.query(b[3]):
        k2 = int(k2)
        if k2 == k or k2 in drop: continue
        try: ov = b[3].intersection(B[k2][3]).area
        except Exception: continue
        if ov > 0.8 * min(b[3].area, B[k2][3].area):
            fa = int(b[0].get('grnd_flr') or 0); fb = int(B[k2][0].get('grnd_flr') or 0)
            if (fa, b[3].area) >= (fb, B[k2][3].area): drop.add(k2)
            else: drop.add(k); break
print('dup', len(drop))

tiles = collections.defaultdict(lambda: {'b': [], 'r': [], 'a': [], 't': []})
def tkey(x, y): return f'{int(math.floor(x / TILE))}_{int(math.floor(y / TILE))}'
for k, (pp, ring, (cx, cy), pg) in enumerate(B):
    if k in drop: continue
    A = pg.area
    u = pp.get('usability') or ''
    fl = int(pp.get('grnd_flr') or 0)
    if fl <= 0: fl = 1 if A < 60 else 2
    if u == '01000': typ = 'house'
    elif u == '02000': typ = 'apt' if fl >= 5 else 'villa'
    elif u in ('03000', '04000', '14000', '15000', '05000', '06000', '11000', '07000', '09000'): typ = 'shop'
    elif u == '10000': typ = 'school' if A > 300 and fl >= 2 else 'other'
    else: typ = 'house' if A < 150 else 'other'
    if typ in ('other', 'house') and fl >= 6: typ = 'apt'
    fl = min(fl, 60)
    h = fl * (2.9 if typ == 'apt' else 3.1) + (0.8 if typ == 'shop' and fl >= 2 else 0.4)
    if u in ('17000', '18000') and A > 400:   # 공장·창고
        wall = random.choice(IND); roof = random.choice(['#7f8a93', '#5f7f9a', '#8a8f95']); rt = 'flat'; typ = 'other'
        h = max(h, 7.5)
    else:
        wall = random.choice(HOUSE if typ in ('house', 'villa') else SHOP)
        if typ == 'apt': wall = random.choice(['#ecebe6', '#e6e1d6', '#f0eee8'])
        pitched = typ == 'house' and fl <= 2 and A < 260 and random.random() < 0.55
        roof = random.choice(ROOF_TILE) if pitched else random.choice(ROOF_FLAT)
        rt = random.choice(['hip', 'hip', 'gable']) if pitched else 'flat'
    flat = [v for q in ring for v in q]
    ob = [round(v, 1) for q in obb(ring) for v in q]
    rec = [typ, round(h, 1), wall, roof, rt, flat, ob]
    if typ == 'school':   # 학교 아닌 교육연구시설(대학 등): 학교 모양으로
        h2 = round(fl * 3.8 + 0.2, 1)
        rec = ['school', h2, random.choice(['#e2ded4', '#e6dcc8', '#d8d2c4']), random.choice(ROOF_FLAT), 'flat', flat, ob, '', random.choice(['#3f7fbf', '#5a9a5a', '#d9773a', '#c94b4b'])]
    tiles[tkey(cx, cy)]['b'].append(rec)

# ── 도로 ──
HW = {'motorway': 'primary', 'trunk': 'primary', 'primary': 'primary', 'motorway_link': 'secondary_link', 'primary_link': 'secondary_link', 'trunk_link': 'secondary_link',
      'secondary': 'secondary', 'secondary_link': 'secondary_link', 'tertiary': 'tertiary', 'tertiary_link': 'tertiary_link',
      'unclassified': 'unclassified', 'residential': 'residential', 'living_street': 'living_street', 'service': 'service',
      'pedestrian': 'pedestrian', 'footway': 'footway', 'cycleway': 'cycleway', 'path': 'path'}
RW = {'primary': 24, 'secondary': 20, 'tertiary': 15}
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
def tile_box(i, j): return box(i * TILE, j * TILE, (i + 1) * TILE, (j + 1) * TILE)
def split_tiles(geom, fn):
    x0, y0, x1, y1 = geom.bounds
    for i in range(int(math.floor(x0 / TILE)), int(math.floor(x1 / TILE)) + 1):
        for j in range(int(math.floor(y0 / TILE)), int(math.floor(y1 / TILE)) + 1):
            fn(f'{i}_{j}', geom.intersection(tile_box(i, j)))
WORLD = box(-7200, -4800, 8000, 10200)
street = []; nr = 0
for w, (nd, t) in ways.items():
    k = HW.get(t.get('highway'))
    if not k or t.get('area') == 'yes': continue
    pts = [P(*nodes[n][:2]) for n in nd if n in nodes]
    if len(pts) < 2: continue
    ls = LineString(pts)
    if not ls.intersects(WORLD): continue
    rest = ls.intersection(WORLD).difference(EX_R)
    for part in lines_of(rest):
        if part.length < 3: continue
        def put(key, g):
            global nr
            for seg in lines_of(g):
                if seg.length < 1: continue
                tiles[key]['r'].append([k, [round(v, 1) for q in seg.simplify(0.5).coords for v in q]]); nr += 1
        split_tiles(part, put)
        if k in RW: street.append((part, RW[k]))
print('roads', nr)

# ── 땅 쓰임(관계 다각형 포함: 전주천·삼천 등) ──
LU = {'residential': 'res', 'commercial': 'com', 'retail': 'com', 'industrial': 'com', 'park': 'park', 'garden': 'park', 'grass': 'park', 'cemetery': 'park',
      'village_green': 'park', 'grassland': 'park', 'wood': 'wood', 'forest': 'wood', 'water': 'water', 'reservoir': 'water', 'basin': 'water', 'riverbank': 'water',
      'parking': 'parking', 'farmland': 'open', 'meadow': 'open', 'orchard': 'open', 'allotments': 'open', 'scrub': 'wood', 'greenhouse_horticulture': 'open', 'wetland': 'reed'}
def kind_of(t):
    for key in ('landuse', 'leisure', 'natural', 'waterway', 'water'):
        v = t.get(key)
        if v and v in LU: return LU[v]
    if t.get('amenity') == 'parking': return 'parking'
    return None
def ring_pts(wid):
    nd, _ = ways[wid]; return [P(*nodes[n][:2]) for n in nd if n in nodes]
polys = []
for w, (nd, t) in ways.items():
    k = kind_of(t)
    if not k or nd[0] != nd[-1] or len(nd) < 4: continue
    pts = ring_pts(w)
    if len(pts) >= 4: polys.append((k, Polygon(pts)))
for r, (mem, t) in rels.items():
    k = kind_of(t)
    if not k or t.get('type') != 'multipolygon': continue
    outer = [LineString(ring_pts(m[1])) for m in mem if m[0] == 'way' and m[2] in ('outer', '') and m[1] in ways and len(ring_pts(m[1])) >= 2]
    inner = [LineString(ring_pts(m[1])) for m in mem if m[0] == 'way' and m[2] == 'inner' and m[1] in ways and len(ring_pts(m[1])) >= 2]
    if not outer: continue
    def rings(ls):
        m = linemerge(ls)
        out = []
        for g in lines_of(m):
            if g.is_ring or g.coords[0] == g.coords[-1]:
                if len(g.coords) >= 4: out.append(Polygon(g.coords))
        return out
    outs = rings(outer); ins = rings(inner) if inner else []
    for o in outs:
        try:
            pg = o.buffer(0)
            for i2 in ins:
                if pg.contains(i2.centroid): pg = pg.difference(i2.buffer(0))
            polys.append((k, pg))
        except Exception: pass
na = 0; parks = []
for k, pg in polys:
    if not pg.is_valid: pg = pg.buffer(0)
    if pg.is_empty or not pg.intersects(WORLD): continue
    rest = pg.intersection(WORLD).difference(EX_B)
    for part in polys_of(rest):
        if part.area < 30: continue
        def put(key, g):
            global na
            for pp in polys_of(g):
                if pp.area < 30: continue
                pp = pp.simplify(0.8)
                if pp.is_empty or pp.geom_type != 'Polygon': continue
                tiles[key]['a'].append([k, [round(v, 1) for q in list(pp.exterior.coords)[:-1] for v in q]]); na += 1
                if k in ('park', 'wood'): parks.append((key, k, pp))
        split_tiles(part, put)
print('areas', na)

# ── 나무(드론에서 보이는 정도로 성기게) ──
bt = STRtree([b[3] for k, b in enumerate(B) if k not in drop])
def near_bld(x, y, d):
    for _ in bt.query(Point(x, y).buffer(d)): return True
    return False
cnt = collections.Counter(); nt = 0
for key, k, pp in parks:
    n = min(int(pp.area / (420 if k == 'wood' else 650)), 130 - cnt[key])
    x0, y0, x1, y1 = pp.bounds
    for _ in range(n * 3):
        if n <= 0: break
        x, y = random.uniform(x0, x1), random.uniform(y0, y1)
        if not pp.contains(Point(x, y)) or EX_T.contains(Point(x, y)) or near_bld(x, y, 3): continue
        tiles[key]['t'] += [round(x, 1), round(y, 1)]; n -= 1; cnt[key] += 1; nt += 1
for part, w in street:
    L = part.length; d = random.uniform(0, 14)
    while d < L:
        a = part.interpolate(d); b2 = part.interpolate(min(L, d + 1))
        dx, dy = b2.x - a.x, b2.y - a.y; l = math.hypot(dx, dy) or 1
        for sd in (-1, 1):
            x, y = a.x - dy / l * sd * (w / 2 + 1.8), a.y + dx / l * sd * (w / 2 + 1.8)
            key = tkey(x, y)
            if cnt[key] > 260 or EX_T.contains(Point(x, y)) or near_bld(x, y, 2.5): continue
            tiles[key]['t'] += [round(x, 1), round(y, 1)]; cnt[key] += 1; nt += 1
        d += random.uniform(17, 22)
print('trees', nt)

os.makedirs(OUT_TILES, exist_ok=True)
for f in os.listdir(OUT_TILES): os.remove(os.path.join(OUT_TILES, f))
tot = 0; keys = []
for key, d in tiles.items():
    d = {k: v for k, v in d.items() if v}
    if not d: continue
    s2 = json.dumps(d, ensure_ascii=False, separators=(',', ':'))
    open(os.path.join(OUT_TILES, key + '.json'), 'w').write(s2); tot += len(s2); keys.append(key)
json.dump({'tile': TILE, 'tiles': sorted(keys)}, open(OUT_INDEX, 'w'), separators=(',', ':'))
print('tiles', len(keys), 'bytes', tot)
