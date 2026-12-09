import json, xml.etree.ElementTree as ET, glob, pickle
nodes={}; ways={}; rels={}
for fn in glob.glob('osm/*.osm')+glob.glob('osmc/*.osm'):
    r=ET.parse(fn).getroot()
    for e in r:
        tags={t.get('k'):t.get('v') for t in e.findall('tag')}
        if e.tag=='node': nodes[e.get('id')]=(float(e.get('lon')),float(e.get('lat')),tags)
        elif e.tag=='way': ways[e.get('id')]=([n.get('ref') for n in e.findall('nd')],tags)
        elif e.tag=='relation': rels[e.get('id')]=([(m.get('type'),m.get('ref'),m.get('role')) for m in e.findall('member')],tags)
pickle.dump((nodes,ways,rels),open('osm_all.pkl','wb'))
print(len(nodes),len(ways),len(rels))
import collections
c=collections.Counter()
for w,(nd,t) in ways.items():
    for k in ('highway','landuse','leisure','amenity','natural'):
        if k in t: c[k+'='+t[k]]+=1
print(c.most_common(60))
