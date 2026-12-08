"""로드뷰(카카오 2026.02)에서 읽은 간판을 jj.json 에 자리와 함께 넣음"""
import json, math
OWN = json.load(open('/tmp/jj/own.json'))
D = json.load(open('/tmp/jj/jj.json'))
def ccw(p):
    p = [tuple(q) for q in p]
    a = sum(p[i][0] * p[(i + 1) % len(p)][1] - p[(i + 1) % len(p)][0] * p[i][1] for i in range(len(p)))
    return p if a > 0 else p[::-1]
def nearest_edge(poly, pt):
    best, bi = 1e9, 0
    for i in range(len(poly)):
        a, b = poly[i], poly[(i + 1) % len(poly)]
        d = math.hypot((a[0] + b[0]) / 2 - pt[0], (a[1] + b[1]) / 2 - pt[1]) - math.dist(a, b) * 0.15
        if d < best: best, bi = d, i
    return bi
signs = []
def on_edge(pid, pt, items, from_south=False, out=0.32):
    poly = ccw(OWN[pid]); i = nearest_edge(poly, pt)
    a, b = poly[i], poly[(i + 1) % len(poly)]
    L = math.dist(a, b)
    if from_south and a[1] > b[1]: a, b = b, a   # a 를 남쪽 끝으로
    ux, uy = (b[0] - a[0]) / L, (b[1] - a[1]) / L
    # 바깥 법선: 다각형 중심 반대쪽
    cx = sum(q[0] for q in poly) / len(poly); cy = sum(q[1] for q in poly) / len(poly)
    nx, ny = uy, -ux
    if (a[0] + b[0]) / 2 * 0 + ((a[0] + b[0]) / 2 - cx) * nx + ((a[1] + b[1]) / 2 - cy) * ny < 0: nx, ny = -nx, -ny
    for it in items:
        s0, s1, z0, z1 = it['s']
        if s0 < 1: s0, s1 = s0 * L, s1 * L   # 비율로 주면 길이로
        p0 = [a[0] + ux * s0 + nx * out, a[1] + uy * s0 + ny * out]
        p1 = [a[0] + ux * s1 + nx * out, a[1] + uy * s1 + ny * out]
        signs.append({'p0': [round(v, 2) for v in p0], 'p1': [round(v, 2) for v in p1], 'z0': z0, 'z1': z1, 'n': [round(nx, 4), round(ny, 4)],
                      **{k: v for k, v in it.items() if k != 's'}})
# 전주교육지원청 본관(정문 = 서쪽, 태진로 쪽)
H = 4 * 3.7
on_edge('472822128', (-46, 20), [
    {'s': (0.52, 0.97, H + 1.45, H + 2.6), 't': '전북특별자치도전주교육지원청', 'bg': '', 'fg': '#ffffff', 'stroke': '#24324a', 'font': 800},
    {'s': (0.36, 0.64, 4.75, 5.6), 't': '실력과 바른 인성을 키우는 전주교육', 'bg': '#ffffff', 'fg': '#1f4f9c', 'font': 800},
    {'s': (0.68, 0.92, 7.9, 9.0), 't': '4년 연속 최우수교육청 선정', 'bg': '#1f6fd0', 'fg': '#ffffff', 'hl': '#ffd42a', 'font': 800},
], out=0.62)
# 우성아파트 상가 동쪽(태진로) 1층 간판 — 남쪽부터
on_edge('472822130', (-58, -57), [
    {'s': (1.0, 2.2, 3.4, 10.5), 't': '점핑고GO', 'bg': '#ffd21f', 'fg': '#d6262b', 'vert': True, 'font': 900},
    {'s': (4.0, 11.0, 3.0, 4.1), 't': 'G9 Coffee', 'bg': '#4a3426', 'fg': '#ffffff', 'font': 800},
    {'s': (12.5, 18.5, 3.0, 4.0), 't': '새현 공인중개사', 'bg': '#ffffff', 'fg': '#c62c2c', 'font': 800},
    {'s': (19.0, 23.5, 3.0, 3.9), 't': '금정사', 'bg': '#f4d23c', 'fg': '#3a2a10', 'font': 900},
    {'s': (25.5, 34.0, 3.0, 4.1), 't': '우성 공인중개사', 'bg': '#1d8a5b', 'fg': '#ffffff', 'font': 800},
    {'s': (34.6, 35.8, 4.0, 11.5), 't': '우성대중사우나', 'bg': '#c8202b', 'fg': '#ffffff', 'vert': True, 'font': 900},
], from_south=True, out=0.36)
# 학교·문화관 이름판(벽 글자)
on_edge('472831266', (110, -95), [{'s': (0.15, 0.85, 6.5, 11.0), 't': '공 연 장', 'bg': '', 'fg': '#efe6d6', 'font': 900}], out=0.12)
# SKT 대리점(동쪽 태진로·북쪽 벚꽃로 모서리)
on_edge('skt', (-70, -137), [
    {'s': (0.0, 0.08, 1.0, 7.4), 't': 'SK telecom', 'bg': '#e1251b', 'fg': '#ffffff', 'vert': True, 'font': 900},
    {'s': (0.1, 0.6, 4.6, 7.0), 't': 'SKT 동방통신 진북대리점', 'bg': '#ffffff', 'fg': '#1f3a8a', 'font': 900},
    {'s': (0.62, 0.95, 4.6, 7.0), 't': '11월 OPEN', 'bg': '#ffffff', 'fg': '#e07a10', 'font': 900},
], out=0.2)
on_edge('skt', (-90, -118), [
    {'s': (0.1, 0.9, 4.6, 7.0), 't': 'SKT 동방통신 진북대리점', 'bg': '#ffffff', 'fg': '#1f3a8a', 'font': 900},
], out=0.2)
# 글씨는 공공기관(지원청·교육문화관 등)만 남기고, 상가·업체 간판은 글씨 없이 바탕 판만
PUBLIC_T = ('전북특별자치도전주교육지원청', '실력과 바른 인성을 키우는 전주교육', '4년 연속 최우수교육청 선정', '공 연 장')
for sg_ in signs:
    if sg_['t'] in PUBLIC_T: sg_['pub'] = True
    else: sg_['t'] = ''
signs = [sg_ for sg_ in signs if sg_['t'] or sg_['bg']]
# 아파트 동 번호(build_apts.py 가 만든 것)
signs += json.load(open('/tmp/jj/jjapt_raw_signs.json'))
D['signs'] = signs
# 지원청 진입로 문주(태진로에서 들어가는 길) + 파란 지붕 주차 차양
D.pop('gate', None)  # 대문 없음(로드뷰의 것은 인도 옆 현수막 게시대)
D['carport'] = [{'x': -47.0, 'y': 3.5, 'ang': math.atan2(30.8, -4.3), 'l': 13.0, 'w': 6.0}]
D['own'] = [OWN[k] for k in OWN]
json.dump(D, open('/tmp/jj/jj.json', 'w'), ensure_ascii=False, separators=(',', ':'))
print(len(signs), 'signs')
