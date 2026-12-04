# Builds public/city-map.json: the neighbourhoods around O'Hare (Rosemont, Des Plaines,
# Park Ridge, Schiller Park, Bensenville, Elk Grove, Norridge...) from OpenStreetMap tiles
# saved as data/city/tile_*.json. Simplified and rounded to whole metres to keep it small.
import json, math, glob, sys
LAT0, LON0 = 41.9786, -87.9048
KX = 111320 * math.cos(math.radians(LAT0)); KY = 110574
CX, CY = 0, -60
RMAX = 3450 * 2.75                      # a little past the cloud wall
OLD_BLD = (41.955, -87.935, 42.0, -87.87)   # buildings here already come from ord-map.json

def P(n): return ((n['lon'] - LON0) * KX, (n['lat'] - LAT0) * KY)

def dp(pts, tol):
    if len(pts) < 3: return pts
    keep = [False] * len(pts); keep[0] = keep[-1] = True; stack = [(0, len(pts) - 1)]
    while stack:
        a, b = stack.pop(); (ax, ay), (bx, by) = pts[a], pts[b]
        L = math.hypot(bx - ax, by - ay) or 1e-9; best, bi = -1, -1
        for i in range(a + 1, b):
            x, y = pts[i]
            d = abs((bx - ax) * (ay - y) - (ax - x) * (by - ay)) / L if L > 1e-6 else math.hypot(x - ax, y - ay)
            if d > best: best, bi = d, i
        if best > tol: keep[bi] = True; stack += [(a, bi), (bi, b)]
    return [p for p, k in zip(pts, keep) if k]

def area(p): return abs(sum(p[i][0] * p[i - 1][1] - p[i - 1][0] * p[i][1] for i in range(len(p)))) / 2

def kind(t):
    h, lu, le = t.get('highway'), t.get('landuse'), t.get('leisure')
    if t.get('building'): return 'bld'
    if h in ('motorway', 'trunk', 'motorway_link', 'trunk_link'): return 'major'
    if h in ('primary', 'secondary'): return 'art'
    if h in ('tertiary', 'residential', 'unclassified'): return 'road'
    if t.get('railway'): return 'rail'
    if t.get('natural') == 'water': return 'water'
    if t.get('waterway'): return 'river'
    if t.get('amenity') == 'parking': return 'parking'
    if le == 'golf_course': return 'golf'
    if lu == 'cemetery': return 'cem'
    if lu in ('forest',) or le == 'nature_reserve': return 'wood'
    if le in ('park', 'pitch') or lu in ('grass', 'meadow', 'recreation_ground'): return 'park'
    if lu == 'residential': return 'res'
    if lu in ('industrial', 'commercial', 'retail'): return 'ind'
    return None

TOL = {'bld': 1.5, 'major': 3, 'art': 3, 'road': 4, 'rail': 3, 'river': 4}
out = {k: [] for k in ('res', 'ind', 'park', 'wood', 'golf', 'cem', 'water', 'river', 'parking', 'road', 'art', 'major', 'rail', 'bld')}
seen = set()
src = sorted(glob.glob(sys.argv[1] if len(sys.argv) > 1 else 'data/city/tile_*.json'))
for f in src:
    for e in json.load(open(f))['elements']:
        key = (e['type'], e['id'])
        if key in seen: continue
        seen.add(key)
        t = e.get('tags', {}); k = kind(t)
        if not k: continue
        rings = []
        if e['type'] == 'way' and 'geometry' in e: rings = [[x for x in e['geometry'] if x]]
        elif e['type'] == 'relation': rings = [[x for x in m['geometry'] if x] for m in e.get('members', []) if m.get('role') == 'outer' and 'geometry' in m]
        for g in rings:
            if len(g) < 2: continue
            if k == 'bld':
                la = sum(n['lat'] for n in g) / len(g); lo = sum(n['lon'] for n in g) / len(g)
                if OLD_BLD[0] < la < OLD_BLD[2] and OLD_BLD[1] < lo < OLD_BLD[3]: continue
            pts = [P(n) for n in g]
            if min(math.hypot(x - CX, y - CY) for x, y in pts) > RMAX: continue
            closed = k not in ('road', 'art', 'major', 'rail', 'river')
            if closed and area(pts) < (250 if k == 'bld' else 400): continue
            pts = dp(pts, TOL.get(k, 2.5))
            q = []
            for x, y in pts:
                p = [round(x), round(y)]
                if not q or p != q[-1]: q.append(p)
            if len(q) < 2: continue
            flat = [v for p in q for v in p]
            if k == 'bld':
                lv = t.get('building:levels'); h = t.get('height')
                try: hh = float(h) if h else (float(lv) * 3.6 + 1 if lv else 0)
                except ValueError: hh = 0
                out[k].append([round(hh)] + flat)
            elif k == 'rail': out[k].append([1 if t.get('railway') == 'subway' or t.get('tunnel') else 0] + flat)
            else: out[k].append(flat)
json.dump(out, open('public/city-map.json', 'w'), separators=(',', ':'))
print({k: len(v) for k, v in out.items()})
