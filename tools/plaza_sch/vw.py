import json, glob, pickle, math
O=(127.102486,35.804403); KX=90289; KY=110950
s=open('schools.js').read(); S=json.loads(s[s.index('['):s.rindex(']')+1])
C=[((sc['c'][0]-O[0])*KX,(sc['c'][1]-O[1])*KY) for sc in S]
R=340
seen=set(); B=[]
for fn in glob.glob('data/raw_b/*.json'):
    for f in json.load(open(fn)):
        if f['id'] in seen: continue
        seen.add(f['id'])
        g=f['geometry']; polys=g['coordinates'] if g['type']=='MultiPolygon' else [g['coordinates']]
        for poly in polys:
            ring=[((lo-O[0])*KX,(la-O[1])*KY) for lo,la in poly[0]]
            if len(ring)>1 and ring[0]==ring[-1]: ring=ring[:-1]
            if len(ring)<3: continue
            cx=sum(p[0] for p in ring)/len(ring); cy=sum(p[1] for p in ring)/len(ring)
            if min(math.hypot(cx-a,cy-b) for a,b in C)>R: continue
            B.append({'id':f['id'],'p':f['properties'],'pts':[(round(x,2),round(y,2)) for x,y in ring],'c':(cx,cy)})
pickle.dump(B,open('vw.pkl','wb'))
print('total feats',len(seen),'near schools',len(B))
