import json, pickle, math
nodes,ways,rels=pickle.load(open('osm.pkl','rb'))
O=(127.102486,35.804403); KX=90289; KY=110950
P=lambda lo,la:((lo-O[0])*KX,(la-O[1])*KY)
s=open('schools.js').read(); S=json.loads(s[s.index('['):s.rindex(']')+1])
def wpts(w):
    nd,_=ways[w]; return [P(*nodes[n][:2]) for n in nd if n in nodes]
def area(p): return abs(0.5*sum(p[i][0]*p[(i+1)%len(p)][1]-p[(i+1)%len(p)][0]*p[i][1] for i in range(len(p))))
def inpoly(x,y,p):
    c=False; j=len(p)-1
    for i in range(len(p)):
        a,b=p[i],p[j]
        if (a[1]>y)!=(b[1]>y) and x<(b[0]-a[0])*(y-a[1])/(b[1]-a[1])+a[0]: c=not c
        j=i
    return c
cands=[]
for w,(nd,t) in ways.items():
    if t.get('amenity')=='school' and nd[0]==nd[-1]:
        p=wpts(w)
        if len(p)>3: cands.append(('w'+w,t.get('name',''),p))
for r,(mem,t) in rels.items():
    if t.get('amenity')=='school':
        outers=[m[1] for m in mem if m[0]=='way' and m[2]=='outer' and m[1] in ways]
        # 단순: 가장 큰 outer(닫힌 것)
        best=None
        for w in outers:
            p=wpts(w)
            if len(p)>3 and (best is None or area(p)>area(best)): best=p
        if best: cands.append(('r'+r,t.get('name',''),best))
print('cands',len(cands))
out=[];miss=[]
for i,sc in enumerate(S):
    x,y=P(*sc['c'])
    hit=[c for c in cands if inpoly(x,y,c[2])]
    if not hit:
        gx,gy=P(*sc.get('g',sc['c'])); hit=[c for c in cands if inpoly(gx,gy,c[2])]
    # 이름이 같으면 우선
    nm=[c for c in hit if c[1] and (sc['s'][:-1] in c[1] or c[1] in sc['n'])]
    pick=(nm or sorted(hit,key=lambda c:area(c[2])))[:1]
    if pick: out.append({'i':i,'n':sc['n'],'osm':pick[0][0],'on':pick[0][1],'A':round(area(pick[0][2])),'poly':[[round(a,1),round(b,1)] for a,b in pick[0][2]]})
    else: miss.append((i,sc['n'],round(x),round(y)))
json.dump(out,open('sites.json','w'),ensure_ascii=False)
print('matched',len(out),'miss',len(miss))
for m in miss: print(m)
# 여러 학교가 한 부지를 나눠 쓰는 경우
import collections
c=collections.Counter(o['osm'] for o in out)
print([(o['n'],o['on'],o['A']) for o in out if c[o['osm']]>1])
