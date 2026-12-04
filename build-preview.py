# Packages a static, server-less preview of Tiny ORD into preview/dist/ (replays recorded traffic).
import json, glob, re, os, shutil, time, urllib.request
os.makedirs('preview/dist', exist_ok=True)
frames = []
for f in sorted(glob.glob('preview/frame_*.json')):
    try:
        d = json.load(open(f))
        if d.get('aircraft'): frames.append(d['aircraft'])
    except Exception: pass
weather = json.load(open('preview/weather.json')) if os.path.exists('preview/weather.json') else None
calls = sorted({a['flight'] for fr in frames for a in fr if a.get('flight')})
routes = {}
for c in calls:
    try:
        routes[c] = json.load(urllib.request.urlopen(f'http://localhost:8080/api/route/{c}', timeout=20))
    except Exception: routes[c] = None
    time.sleep(0.25)
# keep the tape small: round numbers
for fr in frames:
    for a in fr:
        for k in ('lat', 'lon'): a[k] = round(a[k], 5)
json.dump({'frames': frames, 'weather': weather, 'routes': routes}, open('preview/dist/replay.json', 'w'), separators=(',', ':'))
for f in ('app.js', 'sky.js', 'airlines.js', 'view3d.js', 'liveries3d.js', 'aircraft3d.js', 'ord-map.json', 'ord-sim.json', 'city-map.json', 'blue-schedule.json', 'favicon.svg'):
    shutil.copy('public/' + f, 'preview/dist/' + f)
h = open('public/index.html').read()
h = re.sub(r'<!-- GoatCounter.*?</script>\n', '', h, flags=re.S)   # the preview copy is not counted
h = re.sub(r'<!doctype html>\s*<html[^>]*>\s*<head>\s*', '', h)
h = h.replace('</head>', '').replace('<body>', '').replace('</body>', '').replace('</html>', '')
h = re.sub(r'<meta charset[^>]*>\s*', '', h)
h = re.sub(r'<meta name="viewport"[^>]*>\s*', '<meta name="claude:viewport-fit-sides" content="cover" />\n', h)
h = re.sub(r'<link rel="(icon|preload)"[^>]*>\s*', '', h)
h = h.replace('<script type="module" src="/app.js"></script>', '<script>window.TINYORD_PREVIEW = true</script>\n<script type="module" src="app.js"></script>')
open('preview/dist/index.html', 'w').write(h)
print(len(frames), 'frames,', len(calls), 'callsigns,', sum(1 for v in routes.values() if v), 'routes')
