"""전주교육지원청 둘레 건물(VWorld 건물정보 1,270동)을 3D 광장 건물 자료로 바꿈
 - surround.json 의 b 목록 뒤에 붙임(좌표는 도교육청 원점 기준으로 옮김) → 도교육청 둘레와 같은 방식으로 그려짐
 - jj.json 의 b 목록(부딪힘·나무 자리 피하기용)도 이 외곽선으로 바꿈
 - 아파트(5층 이상 공동주택)는 build_apts.py 블렌더 모델이 맡음
"""
import json, math, random, sys
SPLIT, SUR_IN, SUR_OUT, JJ = sys.argv[1:5]
OFF = (3092.5, 2871.1)
random.seed(11)
d = json.load(open(SPLIT))
sur = json.load(open(SUR_IN))
sur['b'] = [r for r in sur['b'] if not (len(r) > 7 and r[7] == 'jj')]   # 다시 돌려도 겹치지 않게
jj = json.load(open(JJ))
def area(p): return 0.5 * sum(p[i][0] * p[(i + 1) % len(p)][1] - p[(i + 1) % len(p)][0] * p[i][1] for i in range(len(p)))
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
    _, ux, uy, u0, u1, v0, v1 = best
    P = lambda u, v: (u * ux - v * uy, u * uy + v * ux)
    return [P(u0, v0), P(u1, v0), P(u1, v1), P(u0, v1)]
HOUSE = ['#e8e2d6', '#ddd3c2', '#cdbba2', '#f0efea', '#b99b80', '#9e6f5a', '#d8d4cc']
SHOP = ['#e8e8e4', '#d9d9d5', '#cfc7b9', '#ebe3d4', '#c9ced3', '#b7bcc2']
ROOF_FLAT = ['#6f9a80', '#7aa38a', '#8f9499', '#9aa0a3']
ROOF_TILE = ['#4f5a63', '#5d4a44', '#7a4a3e', '#56606a']
n = 0
for b in d['rest']:
    p = b['pts']
    if len(p) < 3: continue
    A = abs(area(p))
    if A < 6: continue
    u = b['p'].get('usability') or ''
    fl = int(b['p'].get('grnd_flr') or 0)
    if u in ('01000',): typ = 'house'
    elif u == '02000': typ = 'villa'
    elif u in ('03000', '04000', '14000', '15000', '05000', '06000', '11000'): typ = 'shop'
    elif u == '10000': typ = 'other'
    else: typ = 'house' if A < 150 else 'other'
    if fl <= 0: fl = 1 if A < 60 else 2
    h = fl * 3.1 + (0.8 if typ == 'shop' and fl >= 2 else 0.4)
    wall = random.choice(HOUSE if typ in ('house', 'villa') else SHOP)
    pitched = typ in ('house',) and fl <= 2 and A < 260 and random.random() < 0.55
    roof = random.choice(ROOF_TILE) if pitched else random.choice(ROOF_FLAT)
    rt = random.choice(['hip', 'hip', 'gable']) if pitched else 'flat'
    flat = []
    for q in p: flat += [round(q[0] + OFF[0], 2), round(q[1] + OFF[1], 2)]
    ob = []
    for q in obb(p): ob += [round(q[0] + OFF[0], 2), round(q[1] + OFF[1], 2)]
    sur['b'].append([typ, round(h, 1), wall, roof, rt, flat, ob, 'jj'])
    n += 1
# 부딪힘용 외곽(아파트 포함, 지원청 좌표)
jj['b'] = [[round(int(b['p'].get('grnd_flr') or 1) * 3.0, 1), b['pts'], 'b'] for b in d['rest'] + d['apts']]
json.dump(sur, open(SUR_OUT, 'w'), ensure_ascii=False, separators=(',', ':'))
json.dump(jj, open(JJ, 'w'), ensure_ascii=False, separators=(',', ':'))
print('added', n, 'jj collision', len(jj['b']))
