# Converts the OpenStreetMap download (data/osm.json) into public/ord-map.json:
# features in metres east/north of the O'Hare reference point, grouped by kind.
import json, math
LAT0, LON0 = 41.9786, -87.9048
KX = 111320 * math.cos(math.radians(LAT0)); KY = 110574
def P(n): return [round((n['lon'] - LON0) * KX, 1), round((n['lat'] - LAT0) * KY, 1)]
d = json.load(open('data/osm.json'))
out = {k: [] for k in ['water','green','apron','parking','terminal','hangar','building','runway','taxiway','road','major','rail','gate','label','stand']}
def kind(t, closed):
    a = t.get('aeroway'); b = t.get('building')
    if a == 'runway': return 'runway'
    if a in ('taxiway','taxilane'): return 'taxiway'
    if a == 'apron': return 'apron'
    if a == 'terminal' or b == 'terminal' : return 'terminal'
    if a == 'hangar' or b == 'hangar': return 'hangar'
    if a in ('gate','parking_position'): return 'stand'
    if b: return 'building'
    if t.get('natural') == 'water': return 'water'
    if t.get('landuse') in ('forest','grass','meadow'): return 'green'
    if t.get('amenity') == 'parking': return 'parking'
    h = t.get('highway')
    if h in ('motorway','trunk','motorway_link'): return 'major'
    if h: return 'road'
    if t.get('railway'): return 'rail'
    return None
def add(t, pts, closed):
    k = kind(t, closed)
    if not k or len(pts) < 2: return
    f = {'p': pts}
    for key in ('ref','name','width'):
        if t.get(key): f[key[0]] = t[key]
    if k == 'rail': f['t'] = t.get('railway'); f['n'] = t.get('name','')
    out[k].append(f)
for e in d['elements']:
    t = e.get('tags', {})
    if e['type'] == 'way' and 'geometry' in e:
        g = [x for x in e['geometry'] if x]
        add(t, [P(n) for n in g], g[0] == g[-1])
    elif e['type'] == 'relation':
        for m in e.get('members', []):
            if m.get('role') == 'outer' and 'geometry' in m:
                add(t, [P(n) for n in m['geometry'] if n], True)
    elif e['type'] == 'node' and t.get('aeroway') in ('gate','parking_position'):
        out['stand'].append({'p': [P(e)], 'r': t.get('ref','')})
json.dump(out, open('public/ord-map.json','w'), separators=(',',':'))
print({k: len(v) for k,v in out.items()})
print('runways', sorted({f.get('r','') for f in out['runway']}))
print('terminals', [f.get('n') for f in out['terminal']][:20])
print('rail', sorted({(f['t'], f['n']) for f in out['rail']}))

# ---- Derived data: ordered train tracks, stations, runway ends ----
import heapq
def chain(feats):
    key = lambda q: (round(q[0] / 6), round(q[1] / 6))
    adj, coord = {}, {}
    for f in feats:
        p = f['p']
        for a, b in zip(p, p[1:]):
            ka, kb = key(a), key(b)
            if ka == kb: continue
            coord[ka], coord[kb] = a, b
            w = math.dist(a, b)
            adj.setdefault(ka, {})[kb] = w; adj.setdefault(kb, {})[ka] = w
    def dijkstra(s):
        dist, prev, pq = {s: 0}, {}, [(0, s)]
        while pq:
            dd, u = heapq.heappop(pq)
            if dd > dist[u]: continue
            for v, w in adj[u].items():
                if dd + w < dist.get(v, 1e18): dist[v] = dd + w; prev[v] = u; heapq.heappush(pq, (dd + w, v))
        return dist, prev
    start = next(iter(adj))
    dist, _ = dijkstra(start); a = max(dist, key=dist.get)
    dist, prev = dijkstra(a); b = max(dist, key=dist.get)
    path = [b]
    while path[-1] != a: path.append(prev[path[-1]])
    return [coord[k] for k in path]

def proj(path, pt):
    best, along, acc = 1e18, 0, 0
    for a, b in zip(path, path[1:]):
        L = math.dist(a, b) or 1e-9
        t = max(0, min(1, ((pt[0]-a[0])*(b[0]-a[0]) + (pt[1]-a[1])*(b[1]-a[1])) / L / L))
        q = (a[0] + t*(b[0]-a[0]), a[1] + t*(b[1]-a[1])); dd = math.dist(q, pt)
        if dd < best: best, along = dd, acc + t*L
        acc += L
    return round(along, 1)

ats = chain([f for f in out['rail'] if 'Transit System' in f.get('n','')])
if ats[0][1] > ats[-1][1]: ats.reverse()            # start at Terminal 1 end
blue = chain([f for f in out['rail'] if f.get('n') == "O'Hare Branch"])
if blue[0][0] > blue[-1][0]: blue.reverse()         # start at O'Hare station (west)
def L(path): return sum(math.dist(a, b) for a, b in zip(path, path[1:]))
LL = lambda lat, lon: [(lon - LON0) * KX, (lat - LAT0) * KY]
ats_stops = [['Terminal 1', proj(ats, [-135, 31])], ['Terminal 2', proj(ats, [-14, -60])], ['Terminal 3', proj(ats, [311, -120])],
             ['Terminal 5', proj(ats, [1400, -420])], ['Multi-Modal Facility', round(L(ats), 1)]]
ats_stops[0][1] = 0
blue_stops = [["O'Hare", 0], ['Rosemont', proj(blue, LL(41.983507, -87.859388))]]

def bearing(a, b): return (math.degrees(math.atan2(b[0]-a[0], b[1]-a[1])) + 360) % 360
rwys = []
for f in out['runway']:
    p, ref = f['p'], f.get('r', '')
    if '/' not in ref: continue
    i1, i2 = ref.split('/')
    a, b = p[0], p[-1]
    h = bearing(a, b)
    h1 = int(i1[:2]) * 10 - 3.5
    if abs(((h - h1 + 540) % 360) - 180) > 90: a, b = b, a
    rwys.append({'ids': [i1, i2], 'a': a, 'b': b, 'w': float(f.get('w') or 45.72), 'hdg': round(bearing(a, b), 1)})

json.dump({'ats': ats, 'atsStops': ats_stops, 'blue': blue, 'blueStops': blue_stops, 'runways': rwys},
          open('public/ord-sim.json', 'w'), separators=(',', ':'))
print('ATS', round(L(ats)), ats_stops); print('Blue', round(L(blue)), blue_stops)
for r in rwys: print(r['ids'], r['hdg'], r['a'], r['b'])
