# Builds public/blue-schedule.json from CTA's published timetable (GTFS):
#   curl -L -o data/gtfs/cta.zip https://www.transitchicago.com/downloads/sch_data/google_transit.zip
#   (cd data/gtfs && unzip -o cta.zip stops.txt trips.txt stop_times.txt calendar.txt calendar_dates.txt shapes.txt)
# Keeps every Blue Line trip's times at O'Hare, Rosemont, Cumberland, Harlem and Jefferson Park, plus the track shape near the airport.
import csv, json, math, collections
G = 'data/gtfs/'
LAT0, LON0 = 41.9786, -87.9048
KX = 111320 * math.cos(math.radians(LAT0)); KY = 110574
P = lambda la, lo: [round((float(lo) - LON0) * KX, 1), round((float(la) - LAT0) * KY, 1)]
stops = {r['stop_id']: r for r in csv.DictReader(open(G + 'stops.txt'))}
trips = {r['trip_id']: r for r in csv.DictReader(open(G + 'trips.txt')) if r['route_id'] == 'Blue'}
ST = {'40890': 0, '40820': 1, '40230': 2, '40750': 3, '41280': 4}
def sec(s): h, m, x = map(int, s.split(':')); return h * 3600 + m * 60 + x
tt = collections.defaultdict(dict)
with open(G + 'stop_times.txt') as f:
    for r in csv.DictReader(f):
        if r['trip_id'] in trips:
            par = stops[r['stop_id']].get('parent_station')
            if par in ST: tt[r['trip_id']][ST[par]] = sec(r['departure_time'])
svc = collections.defaultdict(list)
for tid, d in tt.items():
    if 0 not in d and 1 not in d: continue
    known = sorted(d.items())                       # by station index, west to east
    inbound = known[0][1] > known[-1][1]            # reaches the western end last: heading to O'Hare
    svc[trips[tid]['service_id']].append([1 if inbound else 0] + [d.get(i, -1) for i in range(5)])
for k in svc: svc[k].sort(key=lambda r: max(r[1:]))
DAYS = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday']
cal = {r['service_id']: [int(r[d]) for d in DAYS] + [r['start_date'], r['end_date']] for r in csv.DictReader(open(G + 'calendar.txt')) if r['service_id'] in svc}
ex = [[r['service_id'], r['date'], int(r['exception_type'])] for r in csv.DictReader(open(G + 'calendar_dates.txt')) if r['service_id'] in svc]
shp = collections.defaultdict(list); sids = {t['shape_id'] for t in trips.values()}
for r in csv.DictReader(open(G + 'shapes.txt')):
    if r['shape_id'] in sids: shp[r['shape_id']].append((int(r['shape_pt_sequence']), r['shape_pt_lat'], r['shape_pt_lon']))
best = sorted(max(shp.values(), key=len))
pts = [P(la, lo) for _, la, lo in best]
if pts[0][0] > pts[-1][0]: pts.reverse()
path = [p for p in pts if math.hypot(p[0], p[1] + 60) < 3450 * 2.6]
stations = [P(stops[s]['stop_lat'], stops[s]['stop_lon']) for s in sorted(ST, key=ST.get)]
json.dump({'svc': svc, 'cal': cal, 'ex': ex, 'path': path, 'stations': stations, 'names': ["O'Hare", 'Rosemont', 'Cumberland', 'Harlem', 'Jefferson Park']},
          open('public/blue-schedule.json', 'w'), separators=(',', ':'))
print({k: len(v) for k, v in svc.items()}, len(path), 'track points')
