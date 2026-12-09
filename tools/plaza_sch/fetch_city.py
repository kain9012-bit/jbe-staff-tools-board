"""전주 전체(VWorld 건물 자료 범위)를 OSM API로 받음 — 노드가 많아 거절되면 4등분"""
import os, time, urllib.request, urllib.error
X0, Y0, X1, Y1 = 127.025, 35.763, 127.190, 35.895
N = 0.02
def get(x0, y0, x1, y1, depth=0):
    fn = f'osmc/{x0:.5f}_{y0:.5f}_{x1:.5f}_{y1:.5f}.osm'
    if os.path.exists(fn) and os.path.getsize(fn) > 200: return
    url = f'https://api.openstreetmap.org/api/0.6/map?bbox={x0:.6f},{y0:.6f},{x1:.6f},{y1:.6f}'
    for t in range(4):
        try:
            d = urllib.request.urlopen(url, timeout=120).read()
            open(fn, 'wb').write(d); time.sleep(0.4); return
        except urllib.error.HTTPError as e:
            if e.code == 400 and depth < 4:
                mx, my = (x0 + x1) / 2, (y0 + y1) / 2
                for a in ((x0, y0, mx, my), (mx, y0, x1, my), (x0, my, mx, y1), (mx, my, x1, y1)): get(*a, depth + 1)
                return
            print('http', e.code, fn); time.sleep(5)
        except Exception as e:
            print('err', e); time.sleep(5)
x = X0
while x < X1 - 1e-9:
    y = Y0
    while y < Y1 - 1e-9:
        get(x, y, min(x + N, X1), min(y + N, Y1)); y += N
    x += N
print('done', len(os.listdir('osmc')))
