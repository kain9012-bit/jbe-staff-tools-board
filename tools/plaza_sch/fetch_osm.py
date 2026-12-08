import json, os, re, time, urllib.request, math
s=open('schools.js').read(); S=json.loads(s[s.index('['):s.rindex(']')+1])
os.makedirs('osm',exist_ok=True)
R=330
for i,sc in enumerate(S):
    fn=f'osm/{i}.osm'
    if os.path.exists(fn) and os.path.getsize(fn)>1000: continue
    lo,la=sc['c']; dl=R/110950; dx=R/90289
    bb=f'{lo-dx:.6f},{la-dl:.6f},{lo+dx:.6f},{la+dl:.6f}'
    for t in range(4):
        try:
            d=urllib.request.urlopen('https://api.openstreetmap.org/api/0.6/map?bbox='+bb,timeout=90).read()
            open(fn,'wb').write(d); break
        except Exception as e:
            print(i,'err',e); time.sleep(5)
    time.sleep(0.5)
print('done')
