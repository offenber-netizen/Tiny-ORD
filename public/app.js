import { sun, darkness, nextSunEvents, ORD } from './sky.js'
import { icaoOfIata, PARENTS, TYPE_NAMES, AIRLINES, GENERIC, airlineOf, liveryOf, iataToIcao, spoken, flightNumber, shapeOf, drawAircraft, RARE_TYPES } from './airlines.js'

// ---------------------------------------------------------------------------
// Setup
// ---------------------------------------------------------------------------
const $ = id => document.getElementById(id)
const canvas = $('map')
let ctx = canvas.getContext('2d')
const actors = document.createElement('canvas'), actx = actors.getContext('2d')
const params = new URLSearchParams(location.search)
const KX = 111320 * Math.cos(ORD.lat * Math.PI / 180), KY = 110574
const toXY = (lat, lon) => [(lon - ORD.lon) * KX, (lat - ORD.lat) * KY]
const CENTER = [0, -60]          // middle of the airfield in metres from the reference point
const R = 3450                   // radius of the airfield detail
const RC = R * 2.35              // radius of the surrounding city before the clouds take over
const FT = 0.3048, KT = 0.514444
const clamp = (v, a, b) => Math.max(a, Math.min(b, v))
const lerp = (a, b, t) => a + (b - a) * t
const angDiff = (a, b) => ((a - b + 540) % 360) - 180
const chicago = (ms, o) => new Date(ms).toLocaleString('en-US', { timeZone: 'America/Chicago', ...o })
const fmtTime = ms => chicago(ms, { hour: 'numeric', minute: '2-digit' })
const nm = m => m / 1852
// Data access. Normally the little server relays live feeds; in preview mode (a static copy with no server)
// the page replays a recorded few minutes of real O'Hare traffic instead.
const PREVIEW = !!window.TINYORD_PREVIEW
// ?prof=1 records how long the main pieces of work take (read from window.tinyordProf)
const PROF = new URLSearchParams(location.search).has('prof') ? (window.tinyordProf = {}) : null
const prof = (name, fn) => { if (!PROF) return fn(); const s = performance.now(); try { return fn() } finally { const d = performance.now() - s, e = PROF[name] ||= { n: 0, total: 0, max: 0 }; e.n++; e.total += d; e.max = Math.max(e.max, d) } }
window.tinyordProfWrap = prof
let replay = null
async function api(path) {
  if (!PREVIEW) { const r = await fetch(path, { cache: 'no-store' }); return r.json() }
  if (!replay) replay = await fetch('replay.json').then(r => r.json())
  if (path === '/api/live') {
    const i = Math.floor(Date.now() / 3000) % replay.frames.length
    if (i < replay.last) { for (const k of [...planes.keys()]) planes.delete(k); if (selected) deselect() }   // the tape loops
    replay.last = i
    return { now: Date.now(), aircraft: replay.frames[i] }
  }
  if (path === '/api/weather') return replay.weather
  let m
  if ((m = path.match(/^\/api\/route\/(.+)$/))) return replay.routes[decodeURIComponent(m[1])] || null
  return null
}
const store = {
  get(k, d) { try { const v = localStorage.getItem('tinyord.' + k); return v ? JSON.parse(v) : d } catch { return d } },
  set(k, v) { try { localStorage.setItem('tinyord.' + k, JSON.stringify(v)) } catch {} },
}

let W = 0, H = 0, DPR = 1
let mode3d = true, v3 = null, zs = 0.1   // 3D view state
const cam = { x: CENTER[0], y: CENTER[1], s: 0.1 }
const goal = { x: CENTER[0], y: CENTER[1], s: 0.1 }
let fitScale = 0.1
function resize() {
  DPR = Math.min(window.devicePixelRatio || 1, 2)
  W = innerWidth; H = innerHeight
  for (const c of [canvas, actors]) { c.width = Math.round(W * DPR); c.height = Math.round(H * DPR) }
  const prevFit = fitScale
  fitScale = Math.min(W, H) * 0.5 / (R * 1.02)
  if (W < 640) fitScale = Math.min(W, H * 0.62) * 0.5 / (R * 0.9)
  if (!started || Math.abs(cam.s - prevFit) < 1e-6) { cam.s = goal.s = fitScale }
  if (v3) v3.resize(W, H)
}
let started = false
addEventListener('resize', resize)
resize()

// world → screen
const sx = x => W / 2 + (x - cam.x) * cam.s
const sy = y => H / 2 - (y - cam.y) * cam.s
const wx = px => cam.x + (px - W / 2) / cam.s
const wy = py => cam.y - (py - H / 2) / cam.s
function worldTransform(c = ctx) { c.setTransform(cam.s * DPR, 0, 0, -cam.s * DPR, (W / 2 - cam.x * cam.s) * DPR, (H / 2 + cam.y * cam.s) * DPR) }
// local frame at world point, rotated to a compass bearing; -y points along the bearing, units are metres
function localTransform(x, y, bearingDeg, scale = 1, c = ctx) {
  const t = bearingDeg * Math.PI / 180, k = cam.s * scale * DPR
  c.setTransform(Math.cos(t) * k, Math.sin(t) * k, -Math.sin(t) * k, Math.cos(t) * k, sx(x) * DPR, sy(y) * DPR)
}
function screenTransform(c = ctx) { c.setTransform(DPR, 0, 0, DPR, 0, 0) }

// ---------------------------------------------------------------------------
// Data
// ---------------------------------------------------------------------------
let MAP = null, SIM = null, paths = {}, lights = {}, rwys = [], CITY = null, cpaths = null
let weather = null, wxState = { snow: 0, rain: 0, fog: 0, cover: 0.3, ceiling: 99999, windDir: 270, windKt: 8, gust: 0, temp: 10, desc: '', groundSnow: false }
const planes = new Map()
let clockSkew = 0
const now = () => Date.now() + clockSkew

const season = (() => {
  const m = new Date().getMonth()
  return m === 11 || m <= 1 ? 'winter' : m <= 4 ? 'spring' : m <= 7 ? 'summer' : 'fall'
})()
const PALETTE = {
  // rich diorama colours (after Tiny SFO): deep greens, warm mauve-brown ground and concrete, slate pavement
  winter: { land: '#6f645e', grass: '#56693e', tree: '#3e5131', field: '#61703f' },
  spring: { land: '#6a6656', grass: '#4f7438', tree: '#355a29', field: '#5b7b3b' },
  summer: { land: '#6a6655', grass: '#4b7033', tree: '#32562a', field: '#587838' },
  fall:   { land: '#71645a', grass: '#5d6c37', tree: '#7a5a30', field: '#6c7138' },
}
const SNOW = { land: '#e9edf0', grass: '#e3e8ec', tree: '#c9d1d6', field: '#edf1f3' }

// grass texture: worn dirt patches, darker clumps and speckle, tiled in world space (1 px = 0.8 m)
const grassPats = new WeakMap()
let grassTile = null
function grassPattern(c) {
  if (!grassTile) {
    const N = 512, cv = document.createElement('canvas'); cv.width = cv.height = N
    const g = cv.getContext('2d'), r = rnd(11)
    const wrap = (x, y, f) => { for (const dx of [-N, 0, N]) for (const dy of [-N, 0, N]) f(x + dx, y + dy) }
    for (let i = 0; i < 900; i++) {   // fine speckle: lighter and darker blades
      const x = r() * N, y = r() * N, l = r() < .5
      g.fillStyle = l ? 'rgba(170,190,110,.16)' : 'rgba(20,40,15,.18)'; g.fillRect(x, y, 1 + r() * 2, 1 + r() * 2)
    }
    for (let i = 0; i < 40; i++) {    // darker clumps
      const x = r() * N, y = r() * N, rad = 8 + r() * 26
      wrap(x, y, (X, Y) => { const gr = g.createRadialGradient(X, Y, 0, X, Y, rad); gr.addColorStop(0, 'rgba(25,45,18,.28)'); gr.addColorStop(1, 'rgba(25,45,18,0)'); g.fillStyle = gr; g.beginPath(); g.arc(X, Y, rad, 0, 7); g.fill() })
    }
    for (let i = 0; i < 14; i++) {    // worn dirt patches: clusters of irregular blobs
      const cx = r() * N, cy = r() * N, k = 6 + r() * 14 | 0
      for (let j = 0; j < k; j++) {
        const x = cx + (r() - .5) * 60, y = cy + (r() - .5) * 40, rx = 3 + r() * 11, ry = 2 + r() * 7
        wrap(x, y, (X, Y) => { g.fillStyle = `rgba(${122 + r() * 16 | 0},${106 + r() * 12 | 0},${80 + r() * 10 | 0},${.22 + r() * .25})`; g.beginPath(); g.ellipse(X, Y, rx, ry, r() * 3, 0, 7); g.fill() })
      }
    }
    grassTile = cv
  }
  let pat = grassPats.get(c)
  if (!pat) { pat = c.createPattern(grassTile, 'repeat'); pat.setTransform(new DOMMatrix([.8, 0, 0, .8, 0, 0])); grassPats.set(c, pat) }
  return pat
}

// leafy suburban canopy: clumps of tree crowns with a lit side, tiled in world space (1 px = 1 m)
const treePats = new WeakMap()
let treeTiles = {}
function treePattern(c, col) {
  if (!treeTiles[col]) {
    const N = 256, cv = document.createElement('canvas'); cv.width = cv.height = N
    const g = cv.getContext('2d'), r = rnd(23)
    const wrap = (x, y, f) => { for (const dx of [-N, 0, N]) for (const dy of [-N, 0, N]) f(x + dx, y + dy) }
    for (let i = 0; i < 260; i++) {
      const x = r() * N, y = r() * N, rad = 2.5 + r() * 5
      wrap(x, y, (X, Y) => {
        g.fillStyle = 'rgba(15,25,10,.35)'; g.beginPath(); g.arc(X + rad * .35, Y + rad * .35, rad, 0, 7); g.fill()
        g.fillStyle = col; g.beginPath(); g.arc(X, Y, rad, 0, 7); g.fill()
        g.fillStyle = 'rgba(190,210,140,.14)'; g.beginPath(); g.arc(X - rad * .3, Y - rad * .3, rad * .55, 0, 7); g.fill()
      })
    }
    treeTiles[col] = cv
  }
  const key = col; let m = treePats.get(c); if (!m) treePats.set(c, m = {})
  if (!m[key]) { m[key] = c.createPattern(treeTiles[col], 'repeat') }
  return m[key]
}
function poly(p) { const q = new Path2D(); q.moveTo(p[0][0], p[0][1]); for (let i = 1; i < p.length; i++) q.lineTo(p[i][0], p[i][1]); return q }
// The neighbourhoods around the airport (city-map.json, flat [x,y,x,y...] arrays), loaded after the airfield
function cpoly(a, o = 0, close) { const q = new Path2D(); q.moveTo(a[o], a[o + 1]); for (let i = o + 2; i < a.length; i += 2) q.lineTo(a[i], a[i + 1]); if (close) q.closePath(); return q }
function buildCity() {
  const C = CITY, P = (k, close) => { const p = new Path2D(); for (const a of C[k]) p.addPath(cpoly(a, 0, close)); return p }
  cpaths = {}
  for (const k of ['res', 'ind', 'park', 'wood', 'golf', 'cem', 'water', 'parking']) cpaths[k] = P(k, true)
  for (const k of ['road', 'art', 'major', 'river']) cpaths[k] = P(k)
  cpaths.rail = new Path2D(); for (const a of C.rail) if (!a[0]) cpaths.rail.addPath(cpoly(a, 1))
  cpaths.bld = new Path2D(); cpaths.bigBld = new Path2D()
  for (const a of C.bld) cpaths.bld.addPath(cpoly(a, 1, true))
  // street lights: denser on the arterials, skipping roads the airfield map already lights
  const r = rnd(31), far = (x, y) => (x - CENTER[0]) ** 2 + (y - CENTER[1]) ** 2 > (R * 1.3) ** 2
  const L = lights.city = []
  const walk = (a, o, step, f) => { let acc = step * r(); for (let i = o + 2; i < a.length; i += 2) { const x1 = a[i - 2], y1 = a[i - 1], dx = a[i] - x1, dy = a[i + 1] - y1, l = Math.hypot(dx, dy); for (; acc < l; acc += step) f(x1 + dx * acc / l, y1 + dy * acc / l); acc -= l } }
  for (const a of C.major) walk(a, 0, 75, (x, y) => far(x, y) && L.push([x, y, 1]))
  for (const a of C.art) walk(a, 0, 70, (x, y) => L.push([x, y, 1]))
  for (const a of C.road) walk(a, 0, 110, (x, y) => L.push([x, y, 0]))
  for (const a of C.parking) walk(a, 0, 120, (x, y) => L.push([x, y, 1]))
  for (const a of C.bld) if (r() < .5) { const i = 1 + 2 * ((r() * (a.length - 1) / 2) | 0); L.push([a[i], a[i + 1], 2]) }
  // more traffic on the expressways out in the suburbs
  for (const a of C.major) {
    const p = []; for (let i = 0; i < a.length; i += 2) p.push([a[i], a[i + 1]])
    if (p.every(([x, y]) => !far(x, y))) continue
    let len = 0; for (let i = 1; i < p.length; i++) len += Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1])
    if (len < 300) continue
    for (let i = 0, n = Math.round(len / 160); i < n; i++) cars.push({ p, L: len, s0: r() * len, v: 24 + r() * 10, c: ['#c8ccd0', '#2f3338', '#8e1b1b', '#e5e7e9', '#3b4f6b', '#6b6f73'][(r() * 6) | 0] })
  }
}
function buildPaths() {
  const P = k => { const p = new Path2D(); for (const f of MAP[k]) p.addPath(poly(f.p)); return p }
  const closed = k => { const p = new Path2D(); for (const f of MAP[k]) { const q = poly(f.p); q.closePath(); p.addPath(q) } return p }
  paths.water = closed('water'); paths.green = closed('green'); paths.apron = closed('apron'); paths.parking = closed('parking')
  paths.terminal = closed('terminal'); paths.hangar = closed('hangar'); paths.building = closed('building')
  paths.road = P('road'); paths.major = P('major')
  paths.rail = new Path2D(); paths.tunnel = new Path2D(); paths.atsTrack = new Path2D()
  for (const f of MAP.rail) (f.t === 'light_rail' ? paths.atsTrack : f.t === 'subway' ? paths.tunnel : paths.rail).addPath(poly(f.p))
  // taxiways grouped by width so each group is one stroke
  paths.taxi = {}
  for (const f of MAP.taxiway) { const w = Math.round(clamp(parseFloat(f.w) || 22, 8, 40)); (paths.taxi[w] ||= new Path2D()).addPath(poly(f.p)) }
  paths.taxiLine = P('taxiway')
  paths.stand = P('stand')
  // runways from the derived data (straight centrelines)
  rwys = SIM.runways.map(r => {
    const dx = r.b[0] - r.a[0], dy = r.b[1] - r.a[1], len = Math.hypot(dx, dy)
    return { ...r, len, ux: dx / len, uy: dy / len, name: r.ids.join('/') }
  })
  terminals = MAP.terminal.filter(f => f.n).map(f => {
    let x = 0, y = 0; for (const q of f.p) { x += q[0]; y += q[1] } x /= f.p.length; y /= f.p.length
    const n = f.n.replace(/\s*\(Building #\d+\)/, '').replace(' - International', '').replace(' & Concourse E/F Link', '')
    return { x, y, name: n }
  })
  buildLights()
  buildSnap()
}
let terminals = []

// ---- Keeping ground traffic on the pavement ----
// Every taxiway, taxilane, runway and gate-stand centreline goes into a 100 m grid so a plane on the ground
// can be pinned to the line it is actually rolling along.
const CELL = 100
let snapGrid = new Map()
function buildSnap() {
  snapGrid = new Map()
  const add = (a, b, kind) => {
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]); if (L < 1) return
    const seg = { ax: a[0], ay: a[1], bx: b[0], by: b[1], L, ux: (b[0] - a[0]) / L, uy: (b[1] - a[1]) / L, kind,
      brg: (Math.atan2(b[0] - a[0], b[1] - a[1]) * 180 / Math.PI + 360) % 360 }
    const x0 = Math.floor(Math.min(a[0], b[0]) / CELL), x1 = Math.floor(Math.max(a[0], b[0]) / CELL)
    const y0 = Math.floor(Math.min(a[1], b[1]) / CELL), y1 = Math.floor(Math.max(a[1], b[1]) / CELL)
    for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) { const k = x + ',' + y; (snapGrid.get(k) || snapGrid.set(k, []).get(k)).push(seg) }
  }
  for (const f of MAP.taxiway) for (let i = 1; i < f.p.length; i++) add(f.p[i - 1], f.p[i], 'taxi')
  for (const f of MAP.stand) for (let i = 1; i < f.p.length; i++) add(f.p[i - 1], f.p[i], 'stand')
  for (const r of rwys) add(r.a, r.b, 'rwy')
}
// Best centreline near (x, y): close, and (when moving) running the same way as the plane's track.
function snapPoint(x, y, track, moving, prev) {
  const cx = Math.floor(x / CELL), cy = Math.floor(y / CELL)
  let best = null, bestScore = Infinity
  for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
    const list = snapGrid.get((cx + i) + ',' + (cy + j)); if (!list) continue
    for (const s of list) {
      if (!moving && s.kind === 'rwy') continue
      const t = clamp((x - s.ax) * s.ux + (y - s.ay) * s.uy, 0, s.L)
      const qx = s.ax + s.ux * t, qy = s.ay + s.uy * t, d = Math.hypot(x - qx, y - qy)
      const max = s.kind === 'rwy' ? 55 : s.kind === 'stand' ? 30 : 45
      if (d > max) continue
      let score = d
      if (moving && track != null) { const off = Math.abs(angDiff(track, s.brg)); score += Math.min(off, 180 - off) * .6 }
      if (!moving && s.kind === 'stand') score -= 10          // parked jets belong on their stand line
      if (s === prev) score -= 8                              // don't flicker between parallel lines
      if (score < bestScore) { bestScore = score; best = { x: qx, y: qy, seg: s } }
    }
  }
  return best
}

function along(points, step, fn) {
  for (let i = 0; i < points.length - 1; i++) {
    const [x1, y1] = points[i], [x2, y2] = points[i + 1], L = Math.hypot(x2 - x1, y2 - y1)
    for (let d = (i ? 0 : step / 2); d < L; d += step) fn(x1 + (x2 - x1) * d / L, y1 + (y2 - y1) * d / L, (x2 - x1) / L, (y2 - y1) / L)
  }
}
function rnd(seed) { let s = seed >>> 0 || 1; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296) }
function buildLights() {
  const L = lights = { edge: [], thr: [], end: [], center: [], taxi: [], flood: [], window: [], road: [], beacon: [] }
  for (const r of rwys) {
    const nx = -r.uy, ny = r.ux, h = r.w / 2 + 3
    for (let d = 0; d <= r.len; d += 60) for (const s of [-1, 1]) L.edge.push([r.a[0] + r.ux * d + nx * h * s, r.a[1] + r.uy * d + ny * h * s, d > r.len - 600 || d < 600 ? 1 : 0])
    for (let d = 8; d < r.len; d += 15) L.center.push([r.a[0] + r.ux * d, r.a[1] + r.uy * d, d < 300 || d > r.len - 300 ? 1 : 0])
    for (let k = -h; k <= h; k += 4) {
      L.thr.push([r.a[0] - r.ux * 2 + nx * k, r.a[1] - r.uy * 2 + ny * k]); L.thr.push([r.b[0] + r.ux * 2 + nx * k, r.b[1] + r.uy * 2 + ny * k])
      L.end.push([r.a[0] + r.ux * 3 + nx * k, r.a[1] + r.uy * 3 + ny * k]); L.end.push([r.b[0] - r.ux * 3 + nx * k, r.b[1] - r.uy * 3 + ny * k])
    }
  }
  for (const f of MAP.taxiway) along(f.p, 32, (x, y) => L.taxi.push([x, y]))
  const r = rnd(7)
  for (const f of MAP.apron) along(f.p, 230, (x, y) => L.flood.push([x, y]))
  for (const f of MAP.terminal) along(f.p, 14, (x, y) => { if (r() < .7) L.window.push([x, y, r()]) })
  for (const f of MAP.building) if (r() < .3) { const q = f.p[(r() * f.p.length) | 0]; L.window.push([q[0], q[1], r()]) }
  for (const f of MAP.major) along(f.p, 70, (x, y) => L.road.push([x, y]))
  for (const f of MAP.parking) along(f.p, 90, (x, y) => L.road.push([x, y]))
  // tall-structure beacons on hangars and terminals
  for (const f of MAP.hangar) L.beacon.push(f.p[0])
}

// ---------------------------------------------------------------------------
// Sprites
// ---------------------------------------------------------------------------
const spriteCache = {}
function glow(color, core = '#fff') {
  if (spriteCache[color + core]) return spriteCache[color + core]
  const c = document.createElement('canvas'); c.width = c.height = 64
  const g = c.getContext('2d'), gr = g.createRadialGradient(32, 32, 0, 32, 32, 32)
  gr.addColorStop(0, core); gr.addColorStop(.12, color); gr.addColorStop(.4, color.replace(/[\d.]+\)$/, '0.25)')); gr.addColorStop(1, color.replace(/[\d.]+\)$/, '0)'))
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64)
  return spriteCache[color + core] = c
}
const GL = {
  white: glow('rgba(255,250,235,1)'), yellow: glow('rgba(255,205,90,1)', '#fff6d8'), green: glow('rgba(60,255,140,1)', '#e6fff0'),
  red: glow('rgba(255,40,40,1)', '#ffd6d6'), blue: glow('rgba(70,130,255,1)', '#e0eaff'), sodium: glow('rgba(255,150,50,1)', '#ffe2b8'),
  warm: glow('rgba(255,190,110,1)', '#fff1d6'), cool: glow('rgba(180,215,255,1)', '#ffffff'), amber: glow('rgba(255,160,0,1)', '#fff0c0'),
  xmasR: glow('rgba(255,60,60,1)', '#ffe0e0'), xmasG: glow('rgba(60,230,110,1)', '#e0ffe8'),
}
function dot(img, x, y, px) { ctx.drawImage(img, sx(x) - px / 2, sy(y) - px / 2, px, px) }

// ---------------------------------------------------------------------------
// Clouds
// ---------------------------------------------------------------------------
let cloudCanvas = null, cloudKey = ''
const R2 = RC * 1.7
function buildClouds() {
  const key = Math.round(wxState.cover * 4) + ':' + (wxState.fog > .3)
  if (key === cloudKey) return
  cloudKey = key
  const N = 1400, c = document.createElement('canvas'); c.width = c.height = N
  const g = c.getContext('2d'), k = N / (2 * R2)
  const inner = RC * (1.0 - wxState.cover * .08 - (wxState.fog > .3 ? .06 : 0))
  g.translate(N / 2, N / 2)
  const r = rnd(42)
  const blob = (x, y, rad, col) => { const gr = g.createRadialGradient(x, y, 0, x, y, rad); gr.addColorStop(0, col); gr.addColorStop(1, col.replace(/[\d.]+\)$/, '0)')); g.fillStyle = gr; g.beginPath(); g.arc(x, y, rad, 0, 7); g.fill() }
  // soft outer wall
  const wall = g.createRadialGradient(0, 0, inner * k * 1.05, 0, 0, R2 * k)
  wall.addColorStop(0, 'rgba(226,231,235,0)'); wall.addColorStop(.1, 'rgba(226,231,235,.75)'); wall.addColorStop(.25, 'rgba(226,231,235,.97)'); wall.addColorStop(1, 'rgba(226,231,235,1)')
  g.fillStyle = wall; g.fillRect(-N / 2, -N / 2, N, N)
  for (let i = 0; i < 1600; i++) {
    const a = r() * Math.PI * 2, t = Math.pow(r(), .8), d = inner * (0.9 + t * 0.7)
    const x = Math.cos(a) * d * k, y = Math.sin(a) * d * k, rad = (300 + r() * 700) * k * (0.6 + t)
    blob(x + rad * .2, y + rad * .25, rad * 1.05, 'rgba(130,142,154,0.22)')
    blob(x, y, rad, `rgba(${238 + r() * 14 | 0},${241 + r() * 12 | 0},${244 + r() * 10 | 0},${0.5 + t * 0.45})`)
  }
  cloudCanvas = c
}
let topsPattern = null
function drawCloudTops() {
  if (!topsPattern) {
    const N = 512, c = document.createElement('canvas'); c.width = c.height = N
    const g = c.getContext('2d'), r = rnd(5)
    for (let i = 0; i < 160; i++) {
      const x = r() * N, y = r() * N, rad = 20 + r() * 70
      for (const [dx, dy] of [[0, 0], [N, 0], [-N, 0], [0, N], [0, -N]]) {
        const gr = g.createRadialGradient(x + dx, y + dy, 0, x + dx, y + dy, rad)
        const sh = r() < .5
        gr.addColorStop(0, sh ? 'rgba(170,180,190,.18)' : 'rgba(255,255,255,.5)'); gr.addColorStop(1, 'rgba(255,255,255,0)')
        g.fillStyle = gr; g.beginPath(); g.arc(x + dx, y + dy, rad, 0, 7); g.fill()
      }
    }
    topsPattern = ctx.createPattern(c, 'repeat')
  }
  const k = cam.s * 8 * DPR  // one pattern pixel = 8 m
  topsPattern.setTransform(new DOMMatrix([k, 0, 0, k, (W / 2 - cam.x * cam.s) * DPR, (H / 2 + cam.y * cam.s) * DPR]))
  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.fillStyle = topsPattern; ctx.fillRect(0, 0, canvas.width, canvas.height); screenTransform()
}
function drawClouds(t) {
  if (!cloudCanvas) return
  const N = cloudCanvas.width, scale = (2 * R2) / N
  const drift = Math.sin(t / 90000) * 0.01
  const k = cam.s * scale * DPR, a = drift
  ctx.setTransform(Math.cos(a) * k, Math.sin(a) * k, -Math.sin(a) * k, Math.cos(a) * k, sx(CENTER[0]) * DPR, sy(CENTER[1]) * DPR)
  ctx.drawImage(cloudCanvas, -N / 2, -N / 2)
  screenTransform()
}

// ---------------------------------------------------------------------------
// Map drawing
// ---------------------------------------------------------------------------
function drawMap(t, night, flat) {
  const pal = wxState.groundSnow ? SNOW : PALETTE[season]
  const s = cam.s
  worldTransform()
  ctx.save()
  ctx.beginPath(); ctx.arc(CENTER[0], CENTER[1], RC * 1.05, 0, 7); ctx.clip()
  ctx.fillStyle = pal.land; ctx.fillRect(-RC * 1.2, -RC * 1.2, RC * 2.4, RC * 2.4)
  if (cpaths) drawCity(s, pal, flat)
  ctx.fillStyle = pal.grass; ctx.fill(paths.green)
  if (!wxState.groundSnow) { ctx.fillStyle = grassPattern(ctx); ctx.fill(paths.green) }
  if (s > .25 && !wxState.groundSnow) {        // mowing stripes, running east-west like the runways
    ctx.save(); ctx.clip(paths.green); ctx.fillStyle = 'rgb(200 230 150 / .035)'
    const x0 = cam.x - W / s, x1 = cam.x + W / s, y0 = cam.y - H / s, y1 = cam.y + H / s
    for (let y = Math.floor(y0 / 24) * 24; y < y1; y += 24) ctx.fillRect(x0, y, x1 - x0, 12)
    ctx.restore()
  }
  ctx.fillStyle = wxState.groundSnow ? '#cfdbe3' : '#24485f'; ctx.fill(paths.water)
  ctx.fillStyle = wxState.groundSnow ? '#d5dadd' : '#5d5560'; ctx.fill(paths.parking)
  // roads
  ctx.lineCap = 'round'; ctx.lineJoin = 'round'
  ctx.strokeStyle = wxState.groundSnow ? '#c7ccd0' : '#4c4652'; ctx.lineWidth = Math.max(7, 1.2 / s); ctx.stroke(paths.road)
  ctx.strokeStyle = '#2e2a33'; ctx.lineWidth = Math.max(16, 2.4 / s); ctx.stroke(paths.major)
  ctx.strokeStyle = wxState.groundSnow ? '#d9dde0' : '#4a4450'; ctx.lineWidth = Math.max(12, 1.6 / s); ctx.stroke(paths.major)
  // rail
  ctx.strokeStyle = '#7d8187'; ctx.lineWidth = Math.max(3, 1 / s); ctx.setLineDash([]); ctx.stroke(paths.rail)
  ctx.strokeStyle = 'rgb(60 100 160 / .25)'; ctx.lineWidth = Math.max(6, 1 / s); ctx.stroke(paths.tunnel)
  ctx.strokeStyle = '#9097a0'; ctx.lineWidth = Math.max(4, 1 / s); ctx.stroke(paths.atsTrack)
  // airside pavement
  ctx.fillStyle = wxState.groundSnow ? '#b9bfc4' : '#86766f'; ctx.fill(paths.apron)
  ctx.strokeStyle = wxState.groundSnow ? '#a9afb5' : '#34374a'; ctx.lineCap = 'round'
  for (const w in paths.taxi) { ctx.lineWidth = +w; ctx.stroke(paths.taxi[w]) }
  if (s > 0.35) { ctx.strokeStyle = 'rgb(240 196 40 / .85)'; ctx.lineWidth = Math.max(0.35, 0.8 / s); ctx.stroke(paths.taxiLine) }
  if (s > 0.8) {   // concrete joints on the aprons
    ctx.save(); ctx.clip(paths.apron); ctx.strokeStyle = 'rgb(50 38 36 / .28)'; ctx.lineWidth = .3
    const x0 = cam.x - W / s, x1 = cam.x + W / s, y0 = cam.y - H / s, y1 = cam.y + H / s
    ctx.beginPath(); for (let x = Math.floor(x0 / 7.5) * 7.5; x < x1; x += 7.5) { ctx.moveTo(x, y0); ctx.lineTo(x, y1) } for (let y = Math.floor(y0 / 7.5) * 7.5; y < y1; y += 7.5) { ctx.moveTo(x0, y); ctx.lineTo(x1, y) } ctx.stroke()
    ctx.restore()
  }
  if (s > 0.6) { ctx.strokeStyle = 'rgb(240 196 40 / .7)'; ctx.lineWidth = Math.max(0.3, 0.7 / s); ctx.stroke(paths.stand) }
  // runways
  ctx.lineCap = 'butt'
  for (const r of rwys) {
    ctx.strokeStyle = wxState.groundSnow ? '#8f949a' : '#7b6b66'; ctx.lineWidth = r.w + 22   // paved shoulders
    ctx.beginPath(); ctx.moveTo(r.a[0] - r.ux * 60, r.a[1] - r.uy * 60); ctx.lineTo(r.b[0] + r.ux * 60, r.b[1] + r.uy * 60); ctx.stroke()
    if (!wxState.groundSnow) {   // teal blast pads beyond each end
      ctx.strokeStyle = '#1f7a63'; ctx.lineWidth = r.w
      for (const [p, sg] of [[r.a, -1], [r.b, 1]]) { ctx.beginPath(); ctx.moveTo(p[0] + r.ux * sg * 6, p[1] + r.uy * sg * 6); ctx.lineTo(p[0] + r.ux * sg * 58, p[1] + r.uy * sg * 58); ctx.stroke() }
    }
    ctx.strokeStyle = wxState.groundSnow ? '#4e5359' : '#2c2f3f'; ctx.lineWidth = r.w + 7
    ctx.beginPath(); ctx.moveTo(r.a[0] - r.ux * 30, r.a[1] - r.uy * 30); ctx.lineTo(r.b[0] + r.ux * 30, r.b[1] + r.uy * 30); ctx.stroke()
  }
  if (s > 0.09) drawRunwayMarkings(s)
  worldTransform()
  // shadows then buildings (the 3D view raises its own)
  if (flat) { ctx.restore(); return }
  const sh = shadowVec(14)
  if (sh) {
    ctx.save(); ctx.translate(sh[0], sh[1]); ctx.fillStyle = `rgb(40 50 60 / ${0.22 * (1 - night)})`
    ctx.fill(paths.building); ctx.fill(paths.hangar); ctx.fill(paths.terminal); ctx.restore()
  }
  ctx.fillStyle = wxState.groundSnow ? '#f4f6f8' : '#b9afa9'; ctx.fill(paths.building)
  ctx.fillStyle = wxState.groundSnow ? '#f1f4f6' : '#a8b2ba'; ctx.fill(paths.hangar)
  ctx.fillStyle = wxState.groundSnow ? '#f7f9fa' : '#eef0f1'; ctx.fill(paths.terminal)
  ctx.strokeStyle = 'rgb(70 80 90 / .35)'; ctx.lineWidth = Math.max(0.6, 0.9 / s); ctx.stroke(paths.terminal)
  ctx.restore()
}
function drawCity(s, pal, flat) {
  const snow = wxState.groundSnow, C = cpaths
  if (snow) { ctx.fillStyle = 'rgb(255 255 255 / .35)'; ctx.fill(C.res) }
  else { ctx.fillStyle = pal.grass; ctx.globalAlpha = .55; ctx.fill(C.res); ctx.globalAlpha = 1; ctx.fillStyle = treePattern(ctx, pal.tree); ctx.fill(C.res) }   // leafy suburbs
  ctx.fillStyle = snow ? 'rgb(200 205 212 / .4)' : 'rgb(118 114 128 / .55)'; ctx.fill(C.ind)       // warehouses and offices
  ctx.fillStyle = pal.grass; ctx.fill(C.park); ctx.fill(C.golf)
  ctx.fillStyle = pal.field; ctx.fill(C.cem)
  if (!snow) { ctx.fillStyle = grassPattern(ctx); ctx.fill(C.park); ctx.fill(C.golf); ctx.fill(C.cem) }
  ctx.fillStyle = pal.tree; ctx.fill(C.wood); if (!snow) { ctx.fillStyle = treePattern(ctx, pal.tree); ctx.fill(C.wood) }
  if (!snow) { ctx.fillStyle = 'rgb(20 40 15 / .25)'; ctx.fill(C.cem) }
  ctx.fillStyle = snow ? '#cfdbe3' : '#24485f'; ctx.fill(C.water)
  ctx.lineCap = 'round'; ctx.lineJoin = 'round'
  ctx.strokeStyle = snow ? '#b9c9d4' : '#24485f'; ctx.lineWidth = Math.max(14, 1.4 / s); ctx.stroke(C.river)
  ctx.fillStyle = snow ? '#d5dadd' : '#5d5560'; ctx.fill(C.parking)
  ctx.fillStyle = snow ? '#eef1f3' : '#a99f9a'; ctx.fill(C.bld)      // flat roofs; tall ones are raised in 3D
  if (!flat) {
    const sh = shadowVec(8)
    if (sh && s > .12) { ctx.save(); ctx.translate(sh[0], sh[1]); ctx.fillStyle = 'rgb(40 50 60 / .18)'; ctx.fill(C.bld); ctx.restore(); ctx.fillStyle = snow ? '#eef1f3' : '#a99f9a'; ctx.fill(C.bld) }
  }
  ctx.strokeStyle = snow ? '#c7ccd0' : '#4c4652'; ctx.lineWidth = Math.max(8, .9 / s); ctx.stroke(C.road)
  ctx.lineWidth = Math.max(13, 1.3 / s); ctx.stroke(C.art)
  ctx.strokeStyle = '#2e2a33'; ctx.lineWidth = Math.max(18, 2.4 / s); ctx.stroke(C.major)
  ctx.strokeStyle = snow ? '#d9dde0' : '#4a4450'; ctx.lineWidth = Math.max(13, 1.6 / s); ctx.stroke(C.major)
  ctx.strokeStyle = '#7d8187'; ctx.lineWidth = Math.max(3, 1 / s); ctx.stroke(C.rail)
  if (BLUE) {      // the Blue Line in the expressway median, east of the airport
    if (!C.blue) { C.blue = new Path2D(); const P0 = BLUE.path; pathAt(P0, 0); let on = false; P0.forEach((p, i) => { if (P0._cum[i] < BLUE.s[1] - 300) return; on ? C.blue.lineTo(p[0], p[1]) : C.blue.moveTo(p[0], p[1]); on = true }) }
    ctx.strokeStyle = '#7d8187'; ctx.lineWidth = Math.max(9, 1.4 / s); ctx.stroke(C.blue)
  }
}
function drawRunwayMarkings(s) {
  for (const r of rwys) {
    const ends = [[r.a, r.hdg, r.ids[0]], [r.b, (r.hdg + 180) % 360, r.ids[1]]]
    for (const [p, hdg, id] of ends) {
      // local frame at threshold, looking down the runway
      localTransform(p[0], p[1], hdg)
      ctx.fillStyle = 'rgb(244 246 248 / .92)'
      const half = r.w / 2 - 3, n = r.w > 50 ? 16 : 12, gap = (half * 2) / n
      for (let i = 0; i < n; i++) { const x = -half + i * gap + gap * .2; if (Math.abs(x + gap * .3) < 2) continue; ctx.fillRect(x, -51, gap * .6, 45) }
      ctx.font = '700 20px "JetBrains Mono", monospace'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'
      ctx.fillText(id, 0, -88)
      // touchdown zone bars
      for (const d of [150, 300, 450]) for (const sgn of [-1, 1]) ctx.fillRect(sgn * half * .55 - 3, -d - 22, 6, 22)
      ctx.fillRect(-half * .55 - 5, -330 - 45, 10, 45); ctx.fillRect(half * .55 - 5, -330 - 45, 10, 45)
    }
    localTransform(r.a[0], r.a[1], r.hdg)
    const hw = r.w / 2
    // concrete panel joints
    if (s > .3) { ctx.fillStyle = 'rgb(30 34 38 / .18)'; for (let d = 0; d < r.len; d += 6) ctx.fillRect(-hw, -d, r.w, .18); for (let k = -hw; k <= hw; k += 7.6) ctx.fillRect(k, -r.len, .18, r.len) }
    // rubber deposits from touchdowns at both ends
    for (const [from, dir] of [[0, 1], [r.len, -1]]) for (let i = 0; i < 140; i++) {
      const rr = (Math.sin(i * 12.9898 + r.len) * 43758.5453) % 1, rr2 = (Math.sin(i * 78.233 + r.w) * 12543.13) % 1
      const d = from + dir * (300 + Math.abs(rr) * 650), x = (rr2 * 2 - 1) * 7.5
      ctx.fillStyle = `rgb(18 20 22 / ${.05 + Math.abs(rr2) * .07})`; ctx.fillRect(x - .9, -d - 18, 1.8, 36)
    }
    ctx.fillStyle = 'rgb(244 246 248 / .85)'
    for (let d = 130; d < r.len - 130; d += 60) ctx.fillRect(-0.45, -d - 36, 0.9, 36)
    // side stripes along both edges
    ctx.fillRect(-hw + 1, -r.len, .9, r.len); ctx.fillRect(hw - 1.9, -r.len, .9, r.len)
  }
  screenTransform()
}
function shadowVec(h) {
  const sp = sun(now())
  if (sp.elev < 2) return null
  const len = h / Math.tan(Math.max(sp.elev, 10) * Math.PI / 180)
  const a = (sp.az + 180) * Math.PI / 180
  return [Math.sin(a) * len, Math.cos(a) * len]
}

// Paints the flat airfield (no buildings) into a canvas for the 3D view's ground texture.
// mode: true = close-up detail patch, 'city' = the wide low-resolution layer under everything
function paintGround(c, cx, cy, E, detail) { return prof(detail === true ? 'paintDetail' : 'paintGround', () => paintGround_(c, cx, cy, E, detail)) }
function paintGround_(c, cx, cy, E, detail) {
  const save = { ctx, W, H, DPR, x: cam.x, y: cam.y, s: cam.s }
  ctx = c.getContext('2d'); W = H = c.width; DPR = 1; cam.x = cx; cam.y = cy; cam.s = c.width / (2 * E)
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  ctx.fillStyle = (wxState.groundSnow ? SNOW : PALETTE[season]).land; ctx.fillRect(0, 0, W, H)
  drawMap(now(), 0, true)
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  if (detail !== true) {
    // fade the outer edge to transparent: the airfield layer melts into the city layer, the city into the clouds
    const r0 = detail === 'city' ? RC * .97 : R * 1.22, r1 = detail === 'city' ? E * .99 : E * .97
    const g = ctx.createRadialGradient(W / 2, H / 2, W / 2 * (r0 / E), W / 2, H / 2, W / 2 * (r1 / E))
    g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,1)')
    ctx.globalCompositeOperation = 'destination-out'; ctx.fillStyle = g; ctx.fillRect(0, 0, W, H); ctx.globalCompositeOperation = 'source-over'
  }
  ctx = save.ctx; W = save.W; H = save.H; DPR = save.DPR; cam.x = save.x; cam.y = save.y; cam.s = save.s
}
// 2D/3D-agnostic screen projection
const P = (x, y, h = 0) => mode3d && v3 ? v3.project(x, y, h) : [sx(x), sy(y), true]
const projPlane = p => P(p.dx, p.dy, mode3d && v3 ? v3.altOf(p) : 0)
const ground = (px, py) => mode3d && v3 ? (v3.unproject(px, py) || [0, 0]) : [wx(px), wy(py)]

// Night lights layer (additive)
function drawLights(t, night, active) {
  if (night < 0.05 && wxState.fog < 0.3) return
  const k = Math.max(night, wxState.fog * .7)
  ctx.globalCompositeOperation = 'lighter'
  ctx.globalAlpha = clamp(k * 1.2, 0, 1)
  const s = cam.s, z = clamp(s * 9, 1.6, 7)
  const vis = (x, y) => { const X = sx(x), Y = sy(y); return X > -20 && Y > -20 && X < W + 20 && Y < H + 20 }
  const xmas = new Date().getMonth() === 11
  const base = ctx.globalAlpha
  ctx.globalAlpha = base * .45
  for (const [x, y, a] of lights.window) if (vis(x, y)) dot(xmas && a < .35 ? (a < .17 ? GL.xmasR : GL.xmasG) : (a < .7 ? GL.warm : GL.cool), x, y, Math.min(z, 4.5) * (.7 + a * .5))
  for (const [x, y] of lights.road) if (vis(x, y)) dot(GL.sodium, x, y, z * 1.6)
  if (lights.city) { const st = s < .05 ? 3 : s < .1 ? 2 : 1; const cl = lights.city; for (let i = 0; i < cl.length; i += st) { const [x, y, k] = cl[i]; if (vis(x, y)) dot(k === 2 ? GL.warm : GL.sodium, x, y, z * (k === 1 ? 1.4 : 1.1)) } }
  ctx.globalAlpha = base * .35
  for (const [x, y] of lights.flood) if (vis(x, y)) dot(GL.sodium, x, y, clamp(s * 70, 5, 34))
  ctx.globalAlpha = base
  if (s > 0.08) for (const [x, y] of lights.taxi) if (vis(x, y)) dot(GL.green, x, y, z * .9)
  for (const [x, y, y2] of lights.edge) if (vis(x, y)) dot(y2 ? GL.yellow : GL.white, x, y, z * 1.25)
  if (s > 0.12) for (const [x, y, red] of lights.center) if (vis(x, y)) dot(red ? GL.red : GL.white, x, y, z * .8)
  for (const [x, y] of lights.thr) if (vis(x, y)) dot(GL.green, x, y, z * 1.2)
  for (const [x, y] of lights.end) if (vis(x, y)) dot(GL.red, x, y, z * 1.1)
  // approach lights + sequenced flashers ("the rabbit") on runways in use for landing
  for (const end of active.arr) {
    const r = end.r, sgn = end.atA ? -1 : 1, p = end.atA ? r.a : r.b
    const nx = -r.uy, ny = r.ux
    for (let d = 60; d <= 900; d += 30) {
      const x = p[0] + r.ux * d * sgn, y = p[1] + r.uy * d * sgn
      dot(GL.white, x, y, z * 1.4)
      if (d % 300 === 0) for (let q = -15; q <= 15; q += 5) dot(GL.white, x + nx * q, y + ny * q, z * 1.1)
    }
    const phase = (t / 500) % 1, d = 900 - phase * 840
    const x = p[0] + r.ux * d * sgn, y = p[1] + r.uy * d * sgn
    dot(GL.cool, x, y, z * 5)
  }
  for (const [x, y] of lights.beacon) if ((t / 1000 + x) % 1.5 < .2) dot(GL.red, x, y, z * 2.5)
  ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over'
}

// Easter egg: the neon tunnel between Concourses B and C, and the Brachiosaurus in Terminal 1
const NEON = [[-176, 96], [-262, 82], [-352, 70]]
const DINO = [-120, 150]
function drawEggs(t, night) {
  if (cam.s < 0.55) return
  worldTransform()
  ctx.save()
  ctx.lineCap = 'round'; ctx.lineWidth = 6
  const a = 0.25 + night * 0.75
  ctx.globalCompositeOperation = night > .3 ? 'lighter' : 'source-over'
  for (let i = 0; i < 6; i++) {
    ctx.strokeStyle = `hsla(${(t / 20 + i * 60) % 360}, 100%, 60%, ${a * .55})`
    ctx.setLineDash([14, 70]); ctx.lineDashOffset = -t / 30 - i * 14
    ctx.beginPath(); ctx.moveTo(...NEON[0]); for (const p of NEON.slice(1)) ctx.lineTo(...p); ctx.stroke()
  }
  ctx.restore()
  if (cam.s > 1.4) {
    localTransform(DINO[0], DINO[1], 300, 1)
    ctx.fillStyle = 'rgb(120 98 70 / .9)'; ctx.font = '700 20px Figtree'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'
    ctx.fillText('🦕', 0, 0)
    screenTransform()
  }
}

// Wind socks beside the busiest thresholds
let socks = []
function placeSocks() {
  socks = []
  for (const r of rwys.slice(0, 5)) { const nx = -r.uy, ny = r.ux; socks.push([r.a[0] + r.ux * 300 + nx * (r.w / 2 + 90), r.a[1] + r.uy * 300 + ny * (r.w / 2 + 90)]) }
}
function drawSocks(t) {
  if (cam.s < 0.3) return
  const to = (wxState.windDir + 180) % 360, kt = wxState.windKt + Math.sin(t / 700) * (wxState.gust ? 3 : .6)
  const ext = clamp(kt / 15, .25, 1)
  for (const [x, y] of socks) {
    localTransform(x, y, to + Math.sin(t / 900 + x) * 6)
    ctx.fillStyle = '#555'; ctx.beginPath(); ctx.arc(0, 0, 1, 0, 7); ctx.fill()
    for (let i = 0; i < 5; i++) {
      const y0 = -i * 3.2 * ext, y1 = -(i + 1) * 3.2 * ext, w0 = 1.6 - i * .2, w1 = 1.6 - (i + 1) * .2
      ctx.fillStyle = i % 2 ? '#f7f7f7' : '#ff6a13'
      ctx.beginPath(); ctx.moveTo(-w0, y0); ctx.lineTo(w0, y0); ctx.lineTo(w1, y1); ctx.lineTo(-w1, y1); ctx.fill()
    }
  }
  screenTransform()
}

// ---------------------------------------------------------------------------
// Trains: CTA Blue Line (O'Hare branch) and the airport's ATS people mover
// ---------------------------------------------------------------------------
function pathAt(path, s) {
  if (!path._cum) { path._cum = [0]; for (let i = 1; i < path.length; i++) path._cum.push(path._cum[i - 1] + Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1])); path._len = path._cum.at(-1) }
  s = clamp(s, 0, path._len)
  let lo = 0, hi = path.length - 1
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (path._cum[m] <= s) lo = m; else hi = m }
  const a = path[lo], b = path[hi], L = path._cum[hi] - path._cum[lo] || 1, f = (s - path._cum[lo]) / L
  return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, Math.atan2(b[0] - a[0], b[1] - a[1]) * 180 / Math.PI]
}
// distance covered after e seconds on a D-metre hop with a trapezoid speed profile
function hop(e, D, v = 16, a = 0.9) {
  const ta = v / a, da = v * ta / 2
  if (2 * da > D) { const tp = Math.sqrt(D / a); return e < tp ? a * e * e / 2 : e < 2 * tp ? D - a * (2 * tp - e) ** 2 / 2 : D }
  const tc = (D - 2 * da) / v
  if (e < ta) return a * e * e / 2
  if (e < ta + tc) return da + v * (e - ta)
  if (e < 2 * ta + tc) { const r = 2 * ta + tc - e; return D - a * r * r / 2 }
  return D
}
function hopTime(D, v = 16, a = 0.9) { const ta = v / a, da = v * ta / 2; return 2 * da > D ? 2 * Math.sqrt(D / a) : 2 * ta + (D - 2 * da) / v }
function blueHeadway(ms) {
  const h = +chicago(ms, { hour: 'numeric', hour12: false }) % 24
  return (h >= 6 && h < 9) || (h >= 15 && h < 19) ? 7 * 60 : h >= 9 && h < 15 ? 9 * 60 : h >= 19 ? 12 * 60 : h >= 1 && h < 5 ? 20 * 60 : 15 * 60
}
let ctaLive = null
function projectOnto(path, x, y) {
  pathAt(path, 0)
  let best = 1e18, s = 0
  for (let i = 0; i < path.length - 1; i++) {
    const [ax, ay] = path[i], [bx, by] = path[i + 1], L = path._cum[i + 1] - path._cum[i] || 1e-9
    const f = clamp(((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / L / L, 0, 1)
    const d = Math.hypot(ax + (bx - ax) * f - x, ay + (by - ay) * f - y)
    if (d < best) { best = d; s = path._cum[i] + f * L }
  }
  return { s, d: best }
}
// With a CTA Train Tracker key on the server, real Blue Line positions replace the timetable estimate.
async function pollCTA() {
  try {
    const c = await api('/api/cta')
    const list = c?.ctatt?.route?.[0]?.train
    if (!list) return
    ctaLive = []
    for (const t of [].concat(list)) {
      const [x, y] = toXY(+t.lat, +t.lon), pr = projectOnto(SIM.blue, x, y)
      if (pr.d > 300) continue
      const hd = +t.heading, east = hd > 20 && hd < 160
      ctaLive.push({ s: pr.s, dir: east ? 1 : -1, id: 'cta' + t.rn, dest: t.destNm, next: t.nextStaNm, live: true })
    }
    $('cta-live').textContent = ' (Blue Line positions are live from CTA Train Tracker)'
    setTimeout(pollCTA, 15000)
  } catch {}
}
// CTA's published Blue Line timetable (blue-schedule.json): every trip's times at O'Hare, Rosemont,
// Cumberland, Harlem and Jefferson Park. Trains run along the real track between those times.
let BLUE = null
async function loadBlue() {
  try {
    const b = await fetch('blue-schedule.json').then(r => r.json())
    const path = b.path; pathAt(path, 0)
    const Lp = path._len, end = path[path.length - 1]
    b.s = b.stations.map((p, i) => { const pr = projectOnto(path, p[0], p[1]); return pr.d < 400 ? pr.s : Lp + Math.hypot(p[0] - end[0], p[1] - end[1]) })
    b.s[0] = 0
    BLUE = b; SIM.blue = path; SIM.blueStops = b.names.slice(0, 2).map((n, i) => [n, b.s[i]])
  } catch (e) { console.warn('blue line timetable', e) }
}
function blueServices(ymd, dow) {      // dow: 0 = Monday
  const on = new Set()
  for (const [id, c] of Object.entries(BLUE.cal)) if (c[dow] && ymd >= c[7] && ymd <= c[8]) on.add(id)
  for (const [id, d, k] of BLUE.ex) if (d === ymd) k === 1 ? on.add(id) : on.delete(id)
  if (!on.size) {                      // timetable out of date: reuse the latest one for this weekday
    const last = Math.max(...Object.values(BLUE.cal).map(c => +c[8]))
    for (const [id, c] of Object.entries(BLUE.cal)) if (c[dow] && +c[8] === last) on.add(id)
  }
  return on
}
function scheduledBlue(ms) {
  const out = [], v = 17, names = BLUE.names, S = BLUE.s
  for (const back of [0, 1]) {         // trips after midnight belong to the previous service day
    const d = new Date(ms - back * 86400e3)
    const parts = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: 'America/Chicago', year: 'numeric', month: '2-digit', day: '2-digit', weekday: 'short' }).formatToParts(d).map(x => [x.type, x.value]))
    const ymd = parts.year + parts.month + parts.day, dow = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].indexOf(parts.weekday)
    const hms = chicago(ms, { hour: 'numeric', minute: 'numeric', second: 'numeric', hourCycle: 'h23' }).split(':').map(Number)
    const t = hms[0] * 3600 + hms[1] * 60 + hms[2] + (ms % 1000) / 1000 + back * 86400
    for (const id of blueServices(ymd, dow)) for (const [k, row] of BLUE.svc[id].entries()) {
      const inb = row[0], stops = []
      for (let i = 1; i <= 5; i++) if (row[i] >= 0) stops.push([S[i - 1], row[i], i - 1])
      if (inb) stops.reverse()          // in travel order
      const t0 = stops[0][1], t1 = stops[stops.length - 1][1]
      if (t < t0 - (inb ? 600 : 300) || t > t1 + (inb ? 150 : 600)) continue
      let s, next
      if (t <= t0) { s = inb ? stops[0][0] + (t0 - t) * v * .9 : 0; next = names[stops[0][2]] }   // still out in the city, or waiting at O'Hare
      else if (t >= t1) { s = inb ? 0 : stops.at(-1)[0] + (t - t1) * v * .9; next = names[stops.at(-1)[2]] }
      else for (let j = 0; j < stops.length - 1; j++) {
        const [sa, ta] = stops[j], [sb, tb, ib] = stops[j + 1]
        if (t < ta || t >= tb) continue
        const D = Math.abs(sb - sa), dwell = Math.min(25, (tb - ta) * .2), run = Math.max(1, tb - ta - dwell)
        const e = t - ta, vv = Math.max(v, D / run * 1.25)
        s = e >= run ? sb : sa + Math.sign(sb - sa) * Math.min(D, hop(e / run * hopTime(D, vv), D, vv))
        next = names[ib]; break
      }
      if (s == null || s > path_len() + 150) continue
      out.push({ s, dir: inb ? -1 : 1, id: 'g' + id + k, dest: inb ? "O'Hare" : 'Forest Park', next, sched: true })
    }
  }
  return out
}
const path_len = () => (pathAt(SIM.blue, 0), SIM.blue._len)
function blueTrains(ms) {
  if (BLUE) return scheduledBlue(ms)
  const path = SIM.blue; pathAt(path, 0)
  const ros = SIM.blueStops[1][1], Lp = path._len
  const out = [], hw = blueHeadway(ms) * 1000
  const v = 17
  const t1 = hopTime(ros, v), dwell = 25
  for (let dir of [0, 1]) {
    const offset = dir ? hw * .45 : 0
    const base = Math.floor((ms - offset) / hw)
    for (let k = base - 3; k <= base; k++) {
      const e = (ms - offset - k * hw) / 1000
      let s
      if (dir === 0) { // leaving O'Hare eastbound to the Loop
        if (e < 40) s = 0
        else if (e < 40 + t1) s = hop(e - 40, ros, v)
        else if (e < 40 + t1 + dwell) s = ros
        else s = ros + Math.min(v * (e - 40 - t1 - dwell) * .9, Lp - ros + 400)
        if (s > Lp + 200) continue
        out.push({ s, dir: 1, id: 'b' + k, dest: 'Forest Park', next: s < ros ? 'Rosemont' : 'Cumberland' })
      } else {       // arriving from the city, terminating at O'Hare
        const tin = (Lp - ros) / (v * .9)
        if (e < tin) s = Lp + 200 - v * .9 * e
        else if (e < tin + dwell) s = ros
        else if (e < tin + dwell + t1) s = ros - hop(e - tin - dwell, ros, v)
        else if (e < tin + dwell + t1 + 90) s = 0
        else continue
        if (s > Lp + 100) continue
        out.push({ s: Math.max(0, s), dir: -1, id: 'i' + k, dest: "O'Hare", next: s > ros ? 'Rosemont' : "O'Hare" })
      }
    }
  }
  return out
}
let atsPlan = null
function atsTrains(ms) {
  const path = SIM.ats; pathAt(path, 0)
  if (!atsPlan) {
    const stops = SIM.atsStops.map(s => s[1]), legs = []
    const seq = [...stops, ...stops.slice(0, -1).reverse()]
    let T = 0
    for (let i = 0; i < seq.length; i++) {
      const dw = i === 0 || i === stops.length - 1 ? 60 : 32
      legs.push({ t0: T, t1: T + dw, s: seq[i], dir: i < stops.length - 1 ? 1 : -1, stop: SIM.atsStops[stops.indexOf(seq[i])][0] }); T += dw
      if (i < seq.length - 1) { const D = Math.abs(seq[i + 1] - seq[i]), dt = hopTime(D, 13, 1); legs.push({ t0: T, t1: T + dt, from: seq[i], to: seq[i + 1], dir: seq[i + 1] > seq[i] ? 1 : -1 }); T += dt }
      else { const D = seq[0] - seq[i]; if (D) { const dt = hopTime(Math.abs(D), 13, 1); legs.push({ t0: T, t1: T + dt, from: seq[i], to: seq[0], dir: -1 }); T += dt } }
    }
    atsPlan = { legs, T }
  }
  const out = [], n = 3
  for (let i = 0; i < n; i++) {
    const e = ((ms / 1000 + i * atsPlan.T / n) % atsPlan.T)
    const leg = atsPlan.legs.find(l => e >= l.t0 && e < l.t1) || atsPlan.legs[0]
    const s = leg.s ?? leg.from + Math.sign(leg.to - leg.from) * hop(e - leg.t0, Math.abs(leg.to - leg.from), 13, 1)
    out.push({ s, dir: leg.dir, id: 'ats' + i, stop: leg.stop })
  }
  return out
}
let trainsNow = []
function drawTrains(ms, night) {
  trainsNow = []
  const draw = (path, list, cars, carLen, colour, stripe, line, w) => {
    for (const tr of list) {
      const head = pathAt(path, tr.s)
      trainsNow.push({ ...tr, x: head[0], y: head[1], line })
      if (cam.s < 0.12) { worldTransform(); ctx.fillStyle = stripe; ctx.beginPath(); ctx.arc(head[0], head[1], 3 / cam.s, 0, 7); ctx.fill(); continue }
      for (let c = 0; c < cars; c++) {
        const s = tr.s - tr.dir * (c * (carLen + 1) + carLen / 2)
        const [x, y, b] = pathAt(path, s)
        const off = tr.dir > 0 ? w * .9 : -w * .9
        localTransform(x, y, b)
        ctx.fillStyle = colour; ctx.beginPath(); ctx.roundRect(-w / 2 + off, -carLen / 2, w, carLen, .8); ctx.fill()
        ctx.fillStyle = stripe; ctx.fillRect(-w / 2 + off, -carLen / 2 + 1, w, carLen - 2 > 0 ? .9 : 0); ctx.fillRect(-w / 2 + off, carLen / 2 - 1.9, w, .9)
        if (night > .2) { ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = `rgb(255 230 170 / ${.5 * night})`; ctx.fillRect(-w / 2 + off + .3, -carLen / 2 + 2, w - .6, carLen - 4); ctx.globalCompositeOperation = 'source-over' }
      }
    }
    screenTransform()
  }
  draw(SIM.blue, ctaLive || blueTrains(ms), 8, 14.6, '#d9dee3', '#00a1de', 'blue', 3.1)
  draw(SIM.ats, atsTrains(ms), 4, 12, '#f4f5f6', '#1b6fd1', 'ats', 2.8)
}

function trainCars(ms) {
  const out = []; trainsNow = []
  const go = (path, list, cars, carLen, line, w) => {
    for (const tr of list) {
      const head = pathAt(path, tr.s)
      trainsNow.push({ ...tr, x: head[0], y: head[1], line })
      for (let c = 0; c < cars; c++) {
        const s = tr.s - tr.dir * (c * (carLen + 1) + carLen / 2)
        const [x, y, b] = pathAt(path, s), off = tr.dir > 0 ? w * .9 : -w * .9, br = b * Math.PI / 180
        out.push({ line, x: x + Math.cos(br) * off, y: y - Math.sin(br) * off, b, tunnel: line === 'blue' && s < 550 })
      }
    }
  }
  go(SIM.blue, ctaLive || blueTrains(ms), 8, 14.6, 'blue', 3.1)
  go(SIM.ats, atsTrains(ms), 4, 12, 'ats', 2.8)
  return out
}
function carList(ms) {
  const out = [], h = +chicago(ms, { hour: 'numeric', hour12: false }) % 24
  const busy = h >= 6 && h < 21 ? 1 : h >= 22 || h < 5 ? .3 : .6
  for (let i = 0; i < cars.length; i++) {
    if ((i % 10) / 10 >= busy) continue
    const c = cars[i], [x, y, b] = pathAt(c.p, (c.s0 + c.v * ms / 1000) % c.L)
    if ((x - CENTER[0]) ** 2 + (y - CENTER[1]) ** 2 > RC ** 2) continue
    out.push({ x, y, b, c: c.c })
  }
  return out
}

// Road traffic: little cars on the expressways that ring the airport
let cars = []
function buildCars() {
  const r = rnd(99)
  for (const f of MAP.major) {
    let L = 0; for (let i = 1; i < f.p.length; i++) L += Math.hypot(f.p[i][0] - f.p[i - 1][0], f.p[i][1] - f.p[i - 1][1])
    if (L < 250) continue
    f.p._cum = null
    const n = Math.round(L / 140)
    for (let i = 0; i < n; i++) cars.push({ p: f.p, L, s0: r() * L, v: 22 + r() * 10, c: ['#c8ccd0', '#2f3338', '#8e1b1b', '#e5e7e9', '#3b4f6b', '#6b6f73'][(r() * 6) | 0] })
  }
}
function drawCars(ms, night) {
  if (cam.s < 0.15) return
  const h = +chicago(ms, { hour: 'numeric', hour12: false }) % 24
  const busy = h >= 6 && h < 21 ? 1 : h >= 22 || h < 5 ? .3 : .6
  for (let i = 0; i < cars.length; i++) {
    if ((i % 10) / 10 >= busy) continue
    const c = cars[i], s = (c.s0 + c.v * ms / 1000) % c.L
    const [x, y, b] = pathAt(c.p, s)
    if ((x - CENTER[0]) ** 2 + (y - CENTER[1]) ** 2 > RC ** 2) continue
    const X = sx(x), Y = sy(y); if (X < -20 || Y < -20 || X > W + 20 || Y > H + 20) continue
    localTransform(x, y, b)
    ctx.fillStyle = c.c; ctx.fillRect(1.2, -2.3, 1.8, 4.6)
    if (night > .2) {
      ctx.globalCompositeOperation = 'lighter'
      ctx.fillStyle = `rgb(255 250 220 / ${.7 * night})`; ctx.beginPath(); ctx.moveTo(1.5, -2.3); ctx.lineTo(-.5, -14); ctx.lineTo(5, -14); ctx.lineTo(2.7, -2.3); ctx.fill()
      ctx.fillStyle = `rgb(255 30 30 / ${.9 * night})`; ctx.fillRect(1.2, 2, 1.8, .6)
      ctx.globalCompositeOperation = 'source-over'
    }
  }
  screenTransform()
}

// ---------------------------------------------------------------------------
// Aircraft
// ---------------------------------------------------------------------------
const towerLog = []            // global re-enacted ATC
const runwayEvents = []        // {t, id, kind:'arr'|'dep'}
const routes = new Map()       // callsign -> route | null
const routeQueue = []
let selected = null, following = false

function onRunway(x, y, pad = 20) {
  for (const r of rwys) {
    const dx = x - r.a[0], dy = y - r.a[1]
    const al = dx * r.ux + dy * r.uy, cr = -dx * r.uy + dy * r.ux
    if (al > -60 && al < r.len + 60 && Math.abs(cr) < r.w / 2 + pad) return { r, al }
  }
  return null
}
// runway end a plane is lined up with on approach (behind the threshold, aligned)
function finalFor(p) {
  let best = null
  for (const r of rwys) for (const atA of [true, false]) {
    const hdg = atA ? r.hdg : (r.hdg + 180) % 360
    if (Math.abs(angDiff(p.track, hdg)) > 22) continue
    const thr = atA ? r.a : r.b, ux = atA ? r.ux : -r.ux, uy = atA ? r.uy : -r.uy
    const dx = p.x - thr[0], dy = p.y - thr[1]
    const al = dx * ux + dy * uy, cr = Math.abs(-dx * uy + dy * ux)
    if (al > 200 || al < -22000) continue
    if (cr > 250 + Math.abs(al) * 0.06) continue
    const gsAlt = Math.abs(al) * Math.tan(3 * Math.PI / 180) / FT
    if (p.alt > gsAlt + 1800) continue
    if (!best || cr < best.cr) best = { r, atA, id: atA ? r.ids[0] : r.ids[1], dist: -al, cr }
  }
  return best
}
function departureFor(p) {
  for (const r of rwys) for (const atA of [true, false]) {
    const hdg = atA ? r.hdg : (r.hdg + 180) % 360
    if (Math.abs(angDiff(p.track, hdg)) > 25) continue
    const thr = atA ? r.a : r.b, ux = atA ? r.ux : -r.ux, uy = atA ? r.uy : -r.uy
    const dx = p.x - thr[0], dy = p.y - thr[1], al = dx * ux + dy * uy, cr = Math.abs(-dx * uy + dy * ux)
    if (al > 0 && al < r.len + 9000 && cr < 300 + Math.max(0, al - r.len) * .12) return { r, id: atA ? r.ids[0] : r.ids[1] }
  }
  return null
}
function nearestTerminal(x, y, max = 320) {
  let best = null, bd = max
  for (const t of terminals) { const d = Math.hypot(t.x - x, t.y - y); if (d < bd) { bd = d; best = t } }
  return best
}
function compass(x, y) {
  const b = (Math.atan2(x - CENTER[0], y - CENTER[1]) * 180 / Math.PI + 360) % 360
  return ['north', 'northeast', 'east', 'southeast', 'south', 'southwest', 'west', 'northwest'][Math.round(b / 45) % 8]
}
const ft = v => Math.round(v).toLocaleString('en-US')

function say(p, who, text, global = true) {
  const e = { t: now(), who, text, hex: p.hex }
  p.log.unshift(e); if (p.log.length > 30) p.log.pop()
  if (global) { towerLog.unshift(e); if (towerLog.length > 200) towerLog.pop(); renderTower() }
}
// pilot side of the conversation, labelled with the flight number
function pilot(p, text) { say(p, flightNumber(p.flight) || p.reg || p.hex.toUpperCase(), text) }
const PHON = ['Alfa', 'Bravo', 'Charlie', 'Delta', 'Echo', 'Foxtrot', 'Golf', 'Hotel', 'India', 'Juliett', 'Kilo', 'Lima', 'Mike', 'November', 'Oscar', 'Papa', 'Quebec', 'Romeo', 'Sierra', 'Tango', 'Uniform', 'Victor', 'Whiskey', 'X-ray', 'Yankee', 'Zulu']
const atis = () => PHON[new Date(now()).getUTCHours() % 26]
const altWords = a => a >= 18000 ? `flight level ${Math.round(a / 100)}` : `${ft(a)}`
const windWords = () => wxState.windDir === 'VRB' ? 'wind variable' : wxState.windDir == null ? '' : `wind ${String(Math.round(wxState.windDir / 10) * 10 || 360).padStart(3, '0')} at ${wxState.windKt}`
// runway end with id, for vectoring arrivals onto its extended centreline
function rwyEnd(id) {
  for (const r of rwys) { const k = r.ids.indexOf(id); if (k < 0) continue
    return { thr: k ? r.b : r.a, ux: k ? -r.ux : r.ux, uy: k ? -r.uy : r.uy, hdg: k ? (r.hdg + 180) % 360 : r.hdg } }
  return null
}
// Approach and Tower calls for an arrival, written from where it is now
function arrivalCalls(p, ph, fin, dist) {
  const call = (p.flight && spoken(p.flight)) || p.reg
  if (!call || p.ground || !p.airline || p.shape?.mount === 'rotor') return   // airline arrivals only
  const exp = busiest('arr') || (fin && fin.id)
  if (!p.apr && (ph === 'descent' || ph === 'final') && p.alt < 17000 && dist < 75000) {
    p.apr = 1
    const next = Math.max(4000, Math.floor((p.alt - 3000) / 1000) * 1000), low = p.alt < 5200
    pilot(p, `Chicago Approach, ${call}, ${altWords(Math.round(p.alt / 100) * 100)} descending, information ${atis()}.`)
    say(p, 'Approach', `${call}, Chicago Approach, ${exp ? `expect ILS runway ${exp}, ` : ''}${low ? 'maintain three thousand.' : `descend and maintain ${altWords(next)}.`}`)
    pilot(p, `${low ? 'Three thousand' : 'Down to ' + altWords(next)}${exp ? `, expect ${exp}` : ''}, ${call}.`)
    p.aprNext = next
    if (ph !== 'final') return
  }
  if (p.apr === 1 && ph !== 'final' && p.alt < 9500 && dist < 42000 && exp) {
    const e = rwyEnd(exp); if (!e) return
    p.apr = 2
    const ix = e.thr[0] - e.ux * 15000, iy = e.thr[1] - e.uy * 15000
    let h = Math.round(((Math.atan2(ix - p.x, iy - p.y) * 180 / Math.PI + 360) % 360) / 10) * 10 || 360
    const dir = angDiff(h, p.track) < 0 ? 'left' : 'right', alt = p.alt > 6000 ? 5000 : p.alt > 4600 ? 4000 : 3000
    say(p, 'Approach', `${call}, turn ${dir} heading ${String(h).padStart(3, '0')}, descend and maintain ${altWords(alt)}.`)
    pilot(p, `${dir[0].toUpperCase() + dir.slice(1)} ${String(h).padStart(3, '0')}, down to ${altWords(alt)}, ${call}.`)
    return
  }
  if (ph === 'final' && fin && p.apr && p.apr < 3 && fin.dist > 11000) {
    p.apr = 3
    say(p, 'Approach', `${call}, ${Math.round(nm(fin.dist))} miles from the threshold, maintain three thousand until established on the localizer, cleared ILS runway ${fin.id} approach.`)
    pilot(p, `Three thousand till established, cleared ILS ${fin.id}, ${call}.`)
    return
  }
  if (ph === 'final' && fin && !p.twr && fin.dist < 13000) {
    const withApproach = !!p.apr
    p.twr = true; p.apr = 4; p.clearedLand = fin.id
    if (withApproach) say(p, 'Approach', `${call}, contact O'Hare Tower. Good day.`)
    pilot(p, `O'Hare Tower, ${call}, ILS ${fin.id}.`)
    say(p, 'Tower', `${call}, O'Hare Tower, ${windWords() ? windWords() + ', ' : ''}runway ${fin.id}, cleared to land.`)
    pilot(p, `Cleared to land ${fin.id}, ${call}.`)
  }
}
function runwayEvent(id, kind) {
  runwayEvents.push({ t: now(), id, kind })
  while (runwayEvents.length && now() - runwayEvents[0].t > 40 * 60e3) runwayEvents.shift()
}

function classify(p) {
  const prevPhase = p.phase
  const call = (p.flight && spoken(p.flight)) || p.reg || 'Unidentified aircraft'
  let ph, text, rwy = null
  const dist = Math.hypot(p.x - CENTER[0], p.y - CENTER[1])
  if (p.ground) {
    const on = onRunway(p.x, p.y, 8)
    if (on && p.gs > 35) {
      const accel = p.gsTrend > 0.5
      const hdg = Math.abs(angDiff(p.track, on.r.hdg)) < 90 ? 0 : 1
      rwy = on.r.ids[hdg]
      if (accel || (prevPhase === 'lineup' || prevPhase === 'taxi')) { ph = 'takeoff'; text = `Taking off from ${rwy}` }
      else { ph = 'rollout'; text = `Rolling out on ${rwy}` }
      if (prevPhase && prevPhase !== 'rollout' && prevPhase !== 'takeoff' && ph === 'rollout' && p.wasAir) ph = 'rollout'
    } else if (on && p.gs < 8 && Math.abs(angDiff(p.track, on.r.hdg)) % 180 < 12 && prevPhase === 'taxi') {
      rwy = on.r.ids[Math.abs(angDiff(p.track, on.r.hdg)) < 90 ? 0 : 1]; ph = 'lineup'; text = `Lined up on ${rwy}`
    } else if (p.gs >= 3) {
      ph = 'taxi'
      const t = nearestTerminal(p.x, p.y, 260)
      text = p.arrived ? `Taxiing in${t ? ' to ' + t.name : ''}` : on ? `Crossing runway ${on.r.name}` : 'Taxiing out'
    } else {
      const t = nearestTerminal(p.x, p.y, 220)
      ph = 'parked'; text = t ? `At the gate, ${t.name}` : 'Parked on the ramp'
    }
  } else {
    const fin = p.alt < 7000 && p.vs < 600 ? finalFor(p) : null
    const dep = !fin && p.alt < 9000 && p.vs > 200 ? departureFor(p) : null
    if (fin) { ph = 'final'; rwy = fin.id; p.finDist = fin.dist; text = `On final for ${fin.id} · ${nm(fin.dist).toFixed(1)} mi out` }
    else if (dep && dist < 20000) { ph = 'climb'; rwy = dep.id; text = `Departed ${dep.id}, climbing through ${ft(p.alt)} ft` }
    else if (p.vs < -400 && p.alt < 14000) { ph = 'descent'; text = `Descending into Chicago, ${ft(p.alt)} ft` }
    else if (p.vs > 400 && p.alt < 18000) { ph = 'climb'; text = `Climbing out of Chicago, ${ft(p.alt)} ft` }
    else { ph = 'over'; text = p.alt >= 18000 ? `Passing overhead at FL${Math.round(p.alt / 100)}` : `Flying ${compass(p.x, p.y)} of the field at ${ft(p.alt)} ft` }
  }
  p.phase = ph; p.phaseText = text; p.rwy = rwy
  if (prevPhase && !p.ground) arrivalCalls(p, ph, ph === 'final' ? { id: rwy, dist: p.finDist } : null, dist)
  // ---- story & tower re-enactment ----
  if (!prevPhase) {
    const where = Math.hypot(p.x - CENTER[0], p.y - CENTER[1]) > 2500 ? `${nm(dist).toFixed(0)} mi ${compass(p.x, p.y)} of O'Hare` : 'on the field'
    say(p, 'Spotted', p.ground ? `${text}.` : `${where}, ${ft(p.alt)} ft.`, false)
    if (ph === 'final') {
      p.clearedLand = rwy; p.apr = 4
      if (p.finDist < 13000) { p.twr = true; say(p, 'Tower', `${call}, runway ${rwy}, cleared to land.`) }
    }
    if (ph === 'climb' && rwy && dist < 15000) { p.departLogged = true; runwayEvent(rwy, 'dep'); say(p, 'Departure', `${call}, Chicago Departure, radar contact. Climb and maintain one zero thousand.`) }
    if (ph === 'takeoff') say(p, 'Tower', `${call}, runway ${rwy}, cleared for takeoff.`)
    return
  }
  if (ph === prevPhase && !(ph === 'final' && p.rwy !== p.clearedLand)) return
  if (ph === 'final' && p.twr && p.clearedLand !== rwy) {   // switched runways after the landing clearance
    p.clearedLand = rwy
    say(p, 'Tower', `${call}, change to runway ${rwy}. ${windWords() ? windWords() + ', ' : ''}runway ${rwy}, cleared to land.`)
    pilot(p, `Runway ${rwy}, cleared to land, ${call}.`)
  }
  if (ph === 'rollout' && prevPhase !== 'rollout') {
    p.arrived = true; runwayEvent(rwy, 'arr')
    say(p, 'Touchdown', `Landed on ${rwy} at ${Math.round(p.gs + 10)} kt.`, false)
    say(p, 'Tower', `${call}, welcome to Chicago. Turn right at the next high speed, contact Ground point eight two.`)
    pilot(p, `Right at the high speed, over to Ground, ${call}.`)
  }
  if (prevPhase === 'final' && !p.ground && p.vs > 300 && !p.gaSaid) {
    p.gaSaid = true; p.goAround = { t: now(), rwy: p.clearedLand || p.lastRwy }
    pilot(p, `${call}, going around.`)
    say(p, 'Tower', `${call}, roger, fly runway heading, climb and maintain three thousand, contact Departure.`)
    pilot(p, `Runway heading, three thousand, over to Departure, ${call}.`)
    p.apr = 1; p.twr = false
  }
  if (ph === 'taxi' && p.arrived && !p.gndIn) {
    p.gndIn = true
    const f = schedRecord(p), gate = f && f.gate, t = nearestTerminal(p.x, p.y, 2500)
    pilot(p, `O'Hare Ground, ${call}, clear of ${p.lastRwy || 'the runway'}${gate ? `, for gate ${gate}` : ''}.`)
    say(p, 'Ground', `${call}, O'Hare Ground, taxi to ${gate ? 'gate ' + gate : t ? 'the ' + t.name + ' ramp' : 'the ramp'}, monitor ramp control.`)
    pilot(p, `Taxi to ${gate ? 'gate ' + gate : 'the ramp'}, ${call}.`)
  }
  if (ph === 'taxi' && prevPhase === 'parked' && !p.arrived) {
    const r = busiest('dep')
    if (call) say(p, 'Ground', `${call}, ${r ? 'runway ' + r + ', ' : ''}taxi via the inner, hold short as published.`)
  }
  if (ph === 'parked' && (prevPhase === 'taxi' || prevPhase === 'rollout') && p.arrived) {
    const t = nearestTerminal(p.x, p.y, 220); say(p, 'Arrived', t ? `Parked at ${t.name}.` : 'Parked on the ramp.', false)
  }
  if (ph === 'lineup') say(p, 'Tower', `${call}, runway ${rwy}, line up and wait.`)
  if (ph === 'takeoff' && prevPhase !== 'takeoff') say(p, 'Tower', `${call}, wind ${String(Math.round(wxState.windDir / 10) * 10).padStart(3, '0')} at ${wxState.windKt}, runway ${rwy}, cleared for takeoff.`)
  if (!p.ground && (prevPhase === 'takeoff' || prevPhase === 'lineup' || (prevPhase === 'taxi' && !p.arrived))) {
    const d = departureFor(p); const id = d ? d.id : p.lastRwy
    if (id) runwayEvent(id, 'dep')
    say(p, 'Wheels up', `Airborne${id ? ' off ' + id : ''}, ${ft(p.alt)} ft.`, false)
    say(p, 'Tower', `${call}, contact Chicago Departure. Good day.`)
  }
  if (ph === 'climb' && prevPhase === 'over' && rwy && !p.departLogged) { p.departLogged = true; runwayEvent(rwy, 'dep') }
  if (rwy) p.lastRwy = rwy
}
function fin_id(p) { return p.rwy }
function busiest(kind) {
  const c = {}; for (const e of runwayEvents) if (e.kind === kind && now() - e.t < 20 * 60e3) c[e.id] = (c[e.id] || 0) + 1
  return Object.entries(c).sort((a, b) => b[1] - a[1])[0]?.[0]
}

function ingest(data) { return prof('ingest', () => ingest_(data)) }
function ingest_(data) {
  const t = Date.now()
  clockSkew = 0
  const seen = new Set()
  for (const a of data.aircraft) {
    const [x, y] = toXY(a.lat, a.lon)
    seen.add(a.hex)
    let p = planes.get(a.hex)
    const rt = t - (a.seen || 0) * 1000
    if (!p) {
      p = { hex: a.hex, dx: x, dy: y, dh: a.track, dalt: a.alt, log: [], hist: [], first: t }
      planes.set(a.hex, p)
      collect(a)
    }
    const prevGs = p.gs ?? a.gs
    const wasGround = p.ground
    Object.assign(p, { flight: a.flight, reg: a.reg, type: a.type, desc: a.desc, op: a.op, year: a.year, cat: a.cat, squawk: a.squawk,
      x, y, alt: a.ground ? 0 : a.alt, ground: a.ground || (a.alt < 75 && a.gs < 60), gs: a.gs, vs: a.vs, t: rt, last: t })
    if (a.gs > 2 || p.track == null) p.track = a.track
    p.gsTrend = lerp(p.gsTrend || 0, a.gs - prevGs, .6)
    if (wasGround === false && p.ground) p.wasAir = true
    p.shape = shapeOf(a.type, a.cat); p.liv = liveryOf(a.flight); p.airline = airlineOf(a.flight)
    p.hist.push([x, y, p.alt]); if (p.hist.length > 120) p.hist.shift()
    if (p.flight && !routes.has(p.flight) && !routeQueue.includes(p.flight)) routeQueue.push(p.flight)
    classify(p)
    if (['7700', '7600', '7500'].includes(a.squawk)) { if (!p.emerg) { p.emerg = true; toast(`⚠️ ${flightNumber(p.flight)} is squawking ${a.squawk}`); badge('squawk') } }
  }
  for (const [hex, p] of planes) if (!seen.has(hex) && Date.now() - p.last > 45e3) {
    planes.delete(hex); retired.set(hex, p)
    if (selected === p) { if (p.ground && p.gs < 6) pendingSelect = hex; else deselect() }
  }
  syncParked(data.parked || [])
  renderCounts(); renderFlow(); renderBoard()
}

async function poll() {
  try {
    const d = await api('/api/live')
    if (d && d.aircraft) ingest(d)
  } catch (e) { console.warn('live feed', e) }
  setTimeout(poll, document.hidden ? 15000 : 3000)
}
async function pumpRoutes() {
  const cs = routeQueue.shift()
  if (cs && !routes.has(cs)) {
    routes.set(cs, undefined)
    try {
      const d = await api('/api/route/' + encodeURIComponent(cs))
      const fr = d?.response?.flightroute
      routes.set(cs, fr ? { from: fr.origin, to: fr.destination, airline: fr.airline } : null)
      if (selected && selected.flight === cs) renderPlane(true)
    } catch { routes.set(cs, null) }
  }
  setTimeout(pumpRoutes, cs ? 350 : 1500)
}
const LOCAL_FIELDS = new Set(['MDW', 'PWK', 'DPA', 'UGN', 'GYY', 'LOT', 'ARR', 'RFD', 'ENW', 'MKE', 'C09', 'IGQ', '06C', '3CK'])
const ORD_PHASES = new Set(['final', 'rollout', 'taxi', 'parked', 'lineup', 'takeoff'])
// FlightAware (when the server has a key): fetched for the plane you open, and trusted over everything else
const faRoutes = new Map()     // callsign -> { flights } | null
async function fetchFA(p) {
  const cs = p.flight; if (!cs || faRoutes.has(cs) || PREVIEW) return
  faRoutes.set(cs, null)
  try { const d = await api('/api/flight/' + encodeURIComponent(cs)); faRoutes.set(cs, d && d.flights && d.flights.length ? d : null); if (selected === p) renderPlane(true) } catch {}
}
function faRoute(p) {
  const d = p.flight && faRoutes.get(p.flight); if (!d) return null
  const t = now(), F = d.flights
  let f
  if (!p.ground) f = F.find(f => f.off && !f.on) || F.find(f => f.off && f.on && t - f.on < 20 * 60e3)
  else if (p.arrived || p.parkedReal || ['rollout'].includes(p.phase)) f = F.find(f => f.on && t - f.on < 3 * 3600e3)
  else f = F.filter(f => !f.off && f.out && Math.abs(f.out - t) < 4 * 3600e3).sort((a, b) => Math.abs(a.out - t) - Math.abs(b.out - t))[0] || F.find(f => f.on && t - f.on < 90 * 60e3)
  return f ? { from: f.from, to: f.to, fa: true } : null
}
function routeOf(p) {
  const fa = p && faRoute(p); if (fa) return fa
  const sf = p && p.flight && schedRecord(p)
  if (sf && Math.abs(flightTime(sf) - now()) < 6 * 3600e3) {
    const ord = { iata_code: 'ORD', municipality: 'Chicago' }, other = { iata_code: sf.code, municipality: sf.city }
    return sf.t === 'd' ? { from: ord, to: other } : { from: other, to: ord }
  }
  // Fallback: the public route database, which often holds an old route for a reused flight number. Only trust it
  // when it fits what the plane is actually doing.
  const r = p && p.flight ? routes.get(p.flight) : null
  if (!r) return null
  const from = r.from?.iata_code, to = r.to?.iata_code
  const touches = from === 'ORD' || to === 'ORD', local = LOCAL_FIELDS.has(from) || LOCAL_FIELDS.has(to)
  const near = Math.hypot(p.x - CENTER[0], p.y - CENTER[1]) < 45000
  const arriving = p.arrived || ['final', 'rollout', 'descent'].includes(p.phase) || (near && !p.ground && p.alt < 12000 && p.vs < -300)
  const departing = p.departLogged || ['takeoff', 'lineup'].includes(p.phase) || (near && !p.ground && p.alt < 12000 && p.vs > 300)
  if (p.ground || ORD_PHASES.has(p.phase) || p.arrived || p.departLogged) { if (!touches) return null }
  else if (!touches && !local && Math.hypot(p.x - CENTER[0], p.y - CENTER[1]) < 80000 && (p.alt < 12000 || (p.alt < 20000 && Math.abs(p.vs) > 500))) return null   // low, or climbing/descending, close to Chicago: it's using an airport here, not flying past
  if (arriving && !departing && from === 'ORD' && to !== 'ORD') return null
  if (departing && !arriving && to === 'ORD' && from !== 'ORD') return null
  return r
}

// smooth motion between reports: dead-reckon from the last fix, ease the drawn position towards it
function advance(p, dt, tnow) {
  // Smooth motion: glide at the plane's reported velocity every frame (feed-forward), and bleed off the
  // difference from the dead-reckoned position gradually, so new position fixes never cause a visible jump.
  const age = clamp((tnow - p.t) / 1000, 0, p.ground ? 6 : 15)
  const moving = p.gs > 1.5, a = (p.track ?? 0) * Math.PI / 180, v = moving ? p.gs * KT : 0
  const vx = Math.sin(a) * v, vy = Math.cos(a) * v
  let px = p.x + vx * age, py = p.y + vy * age
  let palt = p.ground ? 0 : p.alt + p.vs / 60 * age
  // on final, ease onto the extended runway centreline
  if (!p.ground && p.phase === 'final' && p.rwy) {
    const r = rwys.find(r => r.ids.includes(p.rwy))
    if (r) {
      const dx = px - r.a[0], dy = py - r.a[1], cr = -dx * r.uy + dy * r.ux
      const w = clamp(1 - (Math.abs(cr) - 60) / 400, 0, 1) * clamp(1 - p.alt / 6000, 0, 1)
      px -= -r.uy * cr * w; py -= r.ux * cr * w
    }
  }
  if (p.rx == null || Math.hypot(px - p.rx, py - p.ry) > 2500) { p.rx = px; p.ry = py; p.dx = px; p.dy = py; p.dalt = palt }
  const fix = 1 - Math.exp(-dt / 1.4)                 // ~1.4 s to absorb a correction
  p.rx += vx * dt + (px - p.rx) * fix; p.ry += vy * dt + (py - p.ry) * fix
  p.dalt += (p.ground ? 0 : p.vs / 60 * dt) + (palt - p.dalt) * fix
  if (p.ground) p.dalt = Math.max(0, p.dalt * (1 - fix * 2))
  let hdgGoal = p.track, tx = p.rx, ty = p.ry
  if (p.ground) {
    const sp = snapPoint(p.rx, p.ry, p.track, p.gs > 3, p.seg)
    if (sp) {
      tx = sp.x; ty = sp.y; p.seg = sp.seg
      if (p.gs > 3) { const b = sp.seg.brg; hdgGoal = Math.abs(angDiff(p.track, b)) <= 90 ? b : (b + 180) % 360 }
    } else p.seg = null
  } else p.seg = null
  // the drawn position follows the (possibly snapped) path with the same feed-forward, so it never lags
  if (p.dx == null) { p.dx = tx; p.dy = ty }
  const ks = 1 - Math.exp(-dt * (p.ground ? 3 : 6))
  p.dx += vx * dt + (tx - (p.dx + vx * dt)) * ks; p.dy += vy * dt + (ty - (p.dy + vy * dt)) * ks
  if (hdgGoal != null) p.dh = (p.dh + angDiff(hdgGoal, p.dh) * (1 - Math.exp(-dt * (p.ground ? 2.5 : 1.8))) + 360) % 360
}

// ---------------------------------------------------------------------------
// Drawing aircraft
// ---------------------------------------------------------------------------
function planeScale(p) {
  if (p.scenery || (p.ground && p.gs < 3)) return 1
  const minLen = 21 / cam.s
  const base = Math.max(1, minLen / p.shape.len)
  return base * (1 + clamp(p.dalt, 0, 12000) / 12000 * .45)
}
function drawPlane(c, p, t, night) {
  const k = planeScale(p)
  const sh = sun(t), sv = sh.elev > 2 ? ((sh.az + 180) * Math.PI / 180) : null
  // shadow on the ground
  const altM = p.dalt * FT
  if (altM < 2500 && sv != null) {
    const off = 2 + altM * 0.5 / Math.tan(Math.max(sh.elev, 12) * Math.PI / 180) * .35
    const ox = Math.sin(sv) * off, oy = Math.cos(sv) * off
    localTransform(p.dx + ox, p.dy + oy, p.dh, k / (1 + clamp(p.dalt, 0, 12000) / 12000 * .45), c)
    c.globalAlpha = clamp(.32 - altM / 2500 * .25, .05, .32) * (1 - night)
    drawAircraft(c, p.shape, { body: '#28323a', wing: '#28323a', tail: '#28323a', eng: '#28323a' })
    c.globalAlpha = 1
  }
  localTransform(p.dx, p.dy, p.dh, k, c)
  if (p === selected) { c.strokeStyle = 'rgba(65,182,230,.9)'; c.lineWidth = 2.2 / (cam.s * k); c.beginPath(); c.arc(0, 0, p.shape.len * .72, 0, 7); c.stroke() }
  if (p.emerg) { c.strokeStyle = `rgba(228,0,43,${.5 + .5 * Math.sin(t / 150)})`; c.lineWidth = 3 / (cam.s * k); c.beginPath(); c.arc(0, 0, p.shape.len * .9, 0, 7); c.stroke() }
  drawAircraft(c, p.shape, p.liv, { rotor: t / 40, line: 1.6 / (cam.s * k * DPR) * DPR, lineColor: 'rgba(25,35,45,.55)' })
}
function drawPlaneLights(p, t, night) {
  if (p.scenery) return
  const k = planeScale(p), S = p.shape.span / 2 * k, L = p.shape.len / 2 * k
  const moving = p.gs > 3 || !p.ground
  const a = p.dh * Math.PI / 180, fx = Math.sin(a), fy = Math.cos(a), rx = Math.cos(a), ry = -Math.sin(a)
  const P = (f, r) => [p.dx + fx * f + rx * r, p.dy + fy * f + ry * r]
  const px = clamp(cam.s * 9, 3, 9)
  ctx.globalCompositeOperation = 'lighter'
  ctx.globalAlpha = clamp(.35 + night, 0, 1)
  const wingY = -L * .02 - p.shape.sweep * S * .45
  if (moving || night > .3) { dot(GL.red, ...P(wingY, -S), px * 1.2); dot(GL.green, ...P(wingY, S), px * 1.2); dot(GL.white, ...P(-L, 0), px) }
  if (moving && (t / 1000 + p.hex.charCodeAt(5) / 20) % 1.1 < .12) dot(GL.red, ...P(0, 0), px * 2.4)
  if (!p.ground || p.phase === 'takeoff' || p.phase === 'rollout') {
    const ph = (t / 1000 + p.hex.charCodeAt(4) / 30) % 1.2
    if (ph < .05 || (ph > .12 && ph < .17)) { dot(GL.cool, ...P(wingY, -S), px * 3); dot(GL.cool, ...P(wingY, S), px * 3) }
  }
  // landing / taxi lights pooled on the ground ahead
  if (night > .25 && (p.dalt < 3000 || p.ground) && moving) {
    const reach = p.ground ? 60 : 30 + p.dalt * FT * .1
    const [lx, ly] = P(L + reach * k * .3, 0)
    ctx.globalAlpha = night * (p.ground && p.gs < 40 ? .35 : .6)
    dot(GL.white, lx, ly, clamp(reach * cam.s * 1.4, 10, 90))
  }
  ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over'
}
// ground crew around parked jets
function drawRamp(p, t, night) {
  if (cam.s < 0.5 || p.phase !== 'parked' || p.shape.len < 25) return
  const L = p.shape.len / 2
  localTransform(p.dx, p.dy, p.dh)
  const h = parseInt(p.hex, 16)
  ctx.fillStyle = '#f2c230'; ctx.fillRect(-1.2, -L - 7, 2.4, 4)                 // tug
  ctx.fillStyle = '#e7e9eb'; ctx.fillRect(p.shape.body / 2 + 1, -L * .2, 2.2, 7)  // belt loader
  if (h % 3) { ctx.fillStyle = '#d23b2e'; ctx.fillRect(-p.shape.body / 2 - 9, L * .1, 2.6, 6.5) } // fuel truck
  for (let i = 0; i < 3; i++) { ctx.fillStyle = '#7c8791'; ctx.fillRect(p.shape.body / 2 + 4 + i * 2.6, -L * .2 + 8, 2, 3) }
  if (night > .25 && Math.floor(t / 400 + h) % 2) { screenTransform(); ctx.globalCompositeOperation = 'lighter'; const a = p.dh * Math.PI / 180; dot(GL.amber, p.dx + Math.sin(a) * (L + 5), p.dy + Math.cos(a) * (L + 5), 9); ctx.globalCompositeOperation = 'source-over' }
  screenTransform()
}

// Snowplows sweep an idle runway when it snows (an O'Hare winter staple)
function drawPlows(t, night) {
  if (wxState.snow < .1 || cam.s < 0.12) return
  const inUse = new Set([busiest('arr'), busiest('dep')])
  const r = rwys.find(r => !inUse.has(r.ids[0]) && !inUse.has(r.ids[1])) || rwys[0]
  const period = r.len / 12, ph = (t / 1000 / period) % 2, d = ph < 1 ? ph * r.len : (2 - ph) * r.len
  const hdg = ph < 1 ? r.hdg : (r.hdg + 180) % 360
  for (let i = 0; i < 6; i++) {
    const x = r.a[0] + r.ux * (d - i * 14 * (ph < 1 ? 1 : -1)), y = r.a[1] + r.uy * (d - i * 14 * (ph < 1 ? 1 : -1))
    const nx = -r.uy, ny = r.ux, lat = (i - 2.5) * 6
    localTransform(x + nx * lat, y + ny * lat, hdg)
    ctx.fillStyle = '#f26a1b'; ctx.fillRect(-1.4, -4, 2.8, 8); ctx.fillStyle = '#ffd54a'; ctx.fillRect(-2.8, -5.2, 5.6, 1.1)
    screenTransform()
    if (night > .2 && Math.floor(t / 300 + i) % 2) { ctx.globalCompositeOperation = 'lighter'; dot(GL.amber, x + nx * lat, y + ny * lat, 10); ctx.globalCompositeOperation = 'source-over' }
  }
}

// ---------------------------------------------------------------------------
// Weather
// ---------------------------------------------------------------------------
const WX_WORDS = { SN: 'snow', RA: 'rain', DZ: 'drizzle', FG: 'fog', BR: 'mist', HZ: 'haze', TS: 'thunderstorms', GR: 'hail', PL: 'ice pellets', SG: 'snow grains', FZ: 'freezing', SH: 'showers', BL: 'blowing', UP: 'precipitation' }
const COVER = { SKC: 0, CLR: 0, CAVOK: 0, FEW: .2, SCT: .4, BKN: .7, OVC: 1, OVX: 1 }
function readWeather(m) {
  if (!m) return
  weather = m
  const raw = m.rawOb || ''
  const wxs = m.wxString || (raw.match(/\s((?:[-+]|VC)?(?:TS|SH|FZ|BL|MI|BC|DR)?(?:DZ|RA|SN|SG|PL|GR|GS|UP|BR|FG|HZ|FU)+)(?=\s)/g) || []).join(' ')
  const intensity = /\+/.test(wxs) ? 1.6 : /-/.test(wxs) ? .5 : 1
  const vis = m.visib === '10+' ? 10 : parseFloat(m.visib) || 10
  const clouds = m.clouds || []
  const cover = clouds.reduce((a, c) => Math.max(a, COVER[c.cover] ?? 0), 0)
  const ceil = clouds.filter(c => (COVER[c.cover] ?? 0) >= .7).map(c => c.base).sort((a, b) => a - b)[0] ?? 99999
  Object.assign(wxState, {
    snow: /SN|SG|PL/.test(wxs) ? intensity : 0, rain: /RA|DZ|TS/.test(wxs) ? intensity : 0,
    fog: clamp((5 - vis) / 5, 0, 1) * (/FG|BR|HZ|SN/.test(wxs) || vis < 3 ? 1 : .5), cover, ceiling: ceil,
    windDir: m.wdir === 'VRB' ? 'VRB' : +m.wdir || 0, windKt: +m.wspd || 0, gust: +m.wgst || 0, temp: m.temp, vis, wxs,
  })
  wxState.groundSnow = wxState.snow > 0 || (m.temp != null && m.temp <= -1 && season === 'winter')
  applyWxOverrides()
  if (wxState.snow) badge('snow')
  buildClouds(); renderWeather()
}
function applyWxOverrides() {
  const o = params.get('wx')
  if (o === 'snow') Object.assign(wxState, { snow: 1.2, groundSnow: true, cover: 1, fog: .25, wxs: 'SN' })
  if (o === 'rain') Object.assign(wxState, { rain: 1.2, cover: 1, fog: .15, wxs: 'RA' })
  if (o === 'fog') Object.assign(wxState, { fog: .9, cover: 1, wxs: 'FG' })
  if (o === 'clear') Object.assign(wxState, { snow: 0, rain: 0, fog: 0, cover: .1, wxs: '' })
}
function wxSentence() {
  const w = wxState
  const parts = []
  if (w.wxs) {
    const t = w.wxs.split(' ')[0]
    const inten = t.startsWith('-') ? 'Light ' : t.startsWith('+') ? 'Heavy ' : ''
    const words = Object.entries(WX_WORDS).filter(([k]) => t.includes(k)).map(([, v]) => v)
    if (words.length) parts.push(inten + words.join(' '))
  }
  if (!parts.length) parts.push(w.cover >= 1 ? 'Overcast' : w.cover >= .7 ? 'Mostly cloudy' : w.cover >= .4 ? 'Partly cloudy' : w.cover > 0 ? 'A few clouds' : 'Clear skies')
  return parts[0][0].toUpperCase() + parts[0].slice(1)
}
async function pollWeather() {
  try { const d = await api('/api/weather'); readWeather(Array.isArray(d) ? d[0] : d) } catch (e) { applyWxOverrides(); buildClouds() }
  setTimeout(pollWeather, 5 * 60e3)
}
// precipitation particles in screen space
const flakes = Array.from({ length: 420 }, () => ({ x: Math.random(), y: Math.random(), z: .4 + Math.random() * .8, w: Math.random() * 6 }))
let starMode = false
function drawPrecip(dt, t, night) {
  const amt = Math.max(wxState.snow, wxState.rain, starMode ? 1 : 0)
  if (!amt) return
  const n = Math.round(flakes.length * clamp(amt / 1.6, .2, 1))
  const wdir = (wxState.windDir === 'VRB' ? 270 : wxState.windDir) + 180, wk = wxState.windKt
  const vx = Math.sin(wdir * Math.PI / 180) * wk * .004, vy = -Math.cos(wdir * Math.PI / 180) * wk * .004
  screenTransform()
  const snow = wxState.snow || starMode
  ctx.fillStyle = night > .5 ? 'rgba(220,228,240,.75)' : 'rgba(255,255,255,.9)'
  ctx.strokeStyle = night > .5 ? 'rgba(170,190,220,.45)' : 'rgba(110,130,150,.45)'; ctx.lineWidth = 1
  for (let i = 0; i < n; i++) {
    const f = flakes[i]
    if (snow) { f.x += (vx + Math.sin(t / 900 + f.w) * .0006) * dt * 60 * f.z; f.y += (.0018 + vy * .3) * dt * 60 * f.z }
    else { f.x += vx * 3 * dt * 60; f.y += .02 * dt * 60 * f.z }
    f.x = (f.x + 1) % 1; f.y = (f.y + 1) % 1
    const X = f.x * W, Y = f.y * H
    if (starMode) { ctx.fillStyle = '#e4002b'; ctx.font = `${10 + f.z * 8}px Figtree`; ctx.fillText('✶', X, Y) }
    else if (snow) { ctx.beginPath(); ctx.arc(X, Y, 1 + f.z * 1.4, 0, 7); ctx.fill() }
    else { ctx.beginPath(); ctx.moveTo(X, Y); ctx.lineTo(X - vx * 300, Y - 12 * f.z); ctx.stroke() }
  }
}

// ---------------------------------------------------------------------------
// Frame
// ---------------------------------------------------------------------------
let lastFrame = performance.now(), hoverPlane = null
function activeEnds() {
  const ids = new Set()
  for (const e of runwayEvents) if (e.kind === 'arr' && now() - e.t < 20 * 60e3) ids.add(e.id)
  for (const p of planes.values()) if (p.phase === 'final') ids.add(p.rwy)
  const arr = []
  for (const r of rwys) { if (ids.has(r.ids[0])) arr.push({ r, atA: true }); if (ids.has(r.ids[1])) arr.push({ r, atA: false }) }
  return { arr, ids }
}
function frame(tp) {
  const dt = Math.min(.1, (tp - lastFrame) / 1000); lastFrame = tp
  const t = now()
  // camera
  if (following && selected) { goal.x = selected.dx; goal.y = selected.dy }
  if (tv.on) tvStep(t)
  const ke = 1 - Math.exp(-dt * (following || tv.on ? 3 : 10))
  cam.x += (goal.x - cam.x) * ke; cam.y += (goal.y - cam.y) * ke
  cam.s = Math.exp(lerp(Math.log(cam.s), Math.log(goal.s), 1 - Math.exp(-dt * 10)))
  const sky = params.get('sky'), night = sky === 'night' ? 1 : sky === 'dusk' ? .55 : sky === 'day' ? 0 : darkness(t)
  for (const p of planes.values()) advance(p, dt, t)
  stepReplay()
  updatePushes(t)

  if (mode3d && v3) {
    zs = 1 / v3.metresPerPixel(W / 2, H / 2)
    prof('render3d', () => v3.render(t, { night, sun: params.get('sky') === 'day' ? { elev: 32, az: 215 } : params.get('sky') === 'dusk' ? { elev: 2, az: 240 } : sun(t), planes: [...planes.values(), ...gatePlanes(t)], selected, following, tv: tv.on, goal, fog: wxState.fog,
      wxCover: wxState.cover, active: activeEnds(), trainCars: trainCars(t), cars: carList(t), bridges: bridges(t, gateOccupants(t)) }))
    screenTransform(); ctx.clearRect(0, 0, W, H)
    drawPrecip(dt, t, night)
    prof('labels', () => drawLabels(t, night))
    requestAnimationFrame(frame)
    return
  }
  zs = cam.s
  screenTransform()
  ctx.fillStyle = '#e1e6ea'; ctx.fillRect(0, 0, W, H)
  drawCloudTops()
  prof('drawMap', () => drawMap(t, night))
  drawEggs(t, night)
  drawSocks(t)
  drawCars(t, night)
  drawTrains(t, night)
  drawPlows(t, night)
  const list = [...gatePlanes(t), ...planes.values()].sort((a, b) => a.dalt - b.dalt)
  const low = list.filter(p => p.dalt < 2500), high = list.filter(p => p.dalt >= 2500)
  for (const p of low) if (onScreen(p)) drawRamp(p, t, night)
  drawBridges2D(bridges(t, gateOccupants(t)))
  screenTransform()
  drawClouds(t)
  // dusk warmth then night
  const sp = sun(t)
  if (sp.elev > -6 && sp.elev < 8 && !sky) { ctx.fillStyle = `rgba(255,140,70,${.13 * (1 - Math.abs(sp.elev - 1) / 7)})`; ctx.fillRect(0, 0, W, H) }
  if (night > 0) { ctx.fillStyle = `rgba(8,13,32,${.66 * night})`; ctx.fillRect(0, 0, W, H) }
  if (wxState.fog > .05) { ctx.fillStyle = night > .5 ? `rgba(60,66,80,${wxState.fog * .45})` : `rgba(225,230,234,${wxState.fog * .5})`; ctx.fillRect(0, 0, W, H) }
  // city glow towards downtown Chicago (east-southeast) after dark
  if (night > .2) {
    const gx = sx(CENTER[0] + RC * 1.05), gy = sy(CENTER[1] - RC * .3), gr = RC * .8 * cam.s
    const g = ctx.createRadialGradient(gx, gy, 0, gx, gy, gr); g.addColorStop(0, `rgba(255,150,70,${.14 * night})`); g.addColorStop(1, 'rgba(255,150,70,0)')
    ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = g; ctx.fillRect(0, 0, W, H); ctx.globalCompositeOperation = 'source-over'
  }
  const act = activeEnds()
  drawLights(t, night, act)
  // planes get their own layer so they stay readable at night (lit by the apron floods, not swallowed by the dark)
  actx.setTransform(1, 0, 0, 1, 0, 0); actx.clearRect(0, 0, actors.width, actors.height)
  let any = false
  for (const p of list) if (onScreen(p)) { drawPlane(actx, p, t, night); any = true }
  if (any) {
    actx.setTransform(1, 0, 0, 1, 0, 0)
    if (night > 0) { actx.globalCompositeOperation = 'source-atop'; actx.fillStyle = `rgba(14,20,40,${.38 * night})`; actx.fillRect(0, 0, actors.width, actors.height); actx.globalCompositeOperation = 'source-over' }
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.drawImage(actors, 0, 0); screenTransform()
    for (const p of list) if (onScreen(p)) drawPlaneLights(p, t, night)
  }
  if (selected) drawTrail(selected)
  drawPrecip(dt, t, night)
  drawLabels(t, night)
  requestAnimationFrame(frame)
}
function onScreen(p, m = 80) { const [X, Y, ok] = projPlane(p); return ok && X > -m && Y > -m && X < W + m && Y < H + m }
function drawTrail(p) {
  if (p.hist.length < 2) return
  worldTransform()
  ctx.strokeStyle = 'rgba(65,182,230,.75)'; ctx.lineWidth = 2 / cam.s; ctx.setLineDash([6 / cam.s, 5 / cam.s]); ctx.lineJoin = 'round'
  ctx.beginPath(); ctx.moveTo(p.hist[0][0], p.hist[0][1]); for (const q of p.hist) ctx.lineTo(q[0], q[1]); ctx.lineTo(p.dx, p.dy); ctx.stroke()
  ctx.setLineDash([]); screenTransform()
}
function drawLabels(t, night) {
  screenTransform()
  const boxes = []
  if (zs > 0.45) {
    ctx.font = '600 10.5px Figtree'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'
    const done = new Set()
    for (const tm of terminals) {
      if (/Link|Stinger|Signature|Hall of Flags/.test(tm.name) || done.has(tm.name)) continue
      done.add(tm.name)
      const [X, Y, ok] = P(tm.x, tm.y, mode3d ? 22 : 0); if (!ok || X < 0 || Y < 0 || X > W || Y > H) continue
      ctx.lineWidth = 3; ctx.strokeStyle = night > .5 ? 'rgba(10,14,24,.8)' : 'rgba(255,255,255,.85)'; ctx.strokeText(tm.name.toUpperCase(), X, Y)
      ctx.fillStyle = night > .5 ? '#c7d2dc' : '#56616b'; ctx.fillText(tm.name.toUpperCase(), X, Y)
      boxes.push([X - 40, Y - 7, 80, 14])
    }
    ctx.textAlign = 'left'
  }
  const pr = p => (p === selected ? 0 : p === hoverPlane ? 1 : p.ground && p.gs < 3 ? 4 : p.ground ? 3 : 2)
  const list = [...new Set([...planes.values(), ...parkedReal.values(), ...(selected ? [selected] : []), ...(hoverPlane ? [hoverPlane] : [])])].filter(p => onScreen(p, 0)).sort((a, b) => pr(a) - pr(b))
  ctx.textBaseline = 'middle'
  let n = 0
  for (const p of list) {
    if (n > 60) break
    if (p.ground && p.gs < 3 && zs < .35 && p !== selected && p !== hoverPlane) continue
    const name = p.sched ? fmtFlight(p.sched.arr || p.sched.dep) : p.scenery ? `Gate ${p.gate || ''}` : p.flight || p.reg || p.hex.toUpperCase()
    let sub = p.sched ? `Gate ${p.gate}` : p.scenery ? (AIRLINES[p.airline]?.name || '') : p.parkedReal ? `Gate ${p.gate || '—'}` : p === selected || p === hoverPlane ? (p.ground ? `${Math.round(p.gs)} kt` : `${ft(p.alt)} ft · ${Math.round(p.gs)} kt`) : ''
    const ga = p.goAround && now() - p.goAround.t < 15 * 60e3
    if (ga) sub = `↺ Went around${p.goAround.rwy ? ' · ' + p.goAround.rwy : ''}`
    if (p.replay) sub = `Replay · ${fmtTime(gaRp.at)}`
    const off = mode3d ? 16 : Math.max(p.shape.span * planeScale(p) * cam.s * .55, 9) + 4
    const [px0, py0] = projPlane(p), X = px0 + off, Y = py0 - off * .35
    ctx.font = '600 11px Figtree'
    const w = Math.max(ctx.measureText(name).width, sub ? (ctx.font = '500 10px Figtree', ctx.measureText(sub).width) : 0) + 10
    const h = sub ? 30 : 17
    const box = [X, Y - h / 2, w, h]
    if (p !== selected && boxes.some(b => b[0] < box[0] + box[2] && box[0] < b[0] + b[2] && b[1] < box[1] + box[3] && box[1] < b[1] + b[3])) continue
    boxes.push(box); n++
    ctx.fillStyle = night > .5 ? 'rgba(14,20,30,.9)' : 'rgba(255,255,255,.9)'
    ctx.beginPath(); ctx.roundRect(...box, 5); ctx.fill()
    if (p === selected || ga) { ctx.strokeStyle = ga ? 'rgba(229,72,77,.95)' : 'rgba(65,182,230,.9)'; ctx.lineWidth = 1.5; ctx.stroke() }
    ctx.fillStyle = night > .5 ? '#eef3f7' : '#18212b'; ctx.font = '600 11px Figtree'
    ctx.fillText(name, X + 5, sub ? Y - 6 : Y + .5)
    if (sub) { ctx.font = '500 10px Figtree'; ctx.fillStyle = ga ? '#e5484d' : night > .5 ? '#a9b6c1' : '#5b6670'; ctx.fillText(sub, X + 5, Y + 7) }
  }
}

// ---------------------------------------------------------------------------
// Panel UI
// ---------------------------------------------------------------------------
let page = 'airport'
function show(name) {
  page = name
  for (const el of document.querySelectorAll('.page')) el.classList.toggle('on', el.id === 'page-' + name)
  if (name === 'collection') renderCollection()
  if (name === 'tower') renderTower()
  if (name === 'board') renderBoard()
  if (name === 'events') renderEvents()
  if (name === 'flow') renderFlow()
}
document.querySelectorAll('[data-go]').forEach(b => b.onclick = () => show(b.dataset.go))
document.querySelectorAll('.back').forEach(b => b.onclick = () => { if (page === 'plane') deselect(); show('airport') })
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))

function renderCounts() {
  let air = 0, taxi = 0, gate = 0
  for (const p of planes.values()) {
    if (p.ground) (p.gs >= 3 ? taxi++ : gate++)
    else if (Math.hypot(p.x - CENTER[0], p.y - CENTER[1]) < 46000) air++
  }
  $('n-air').textContent = air; $('n-taxi').textContent = taxi; $('n-gate').textContent = gate
}
function renderWeather() {
  const w = wxState, m = weather
  const f = w.temp != null ? Math.round(w.temp * 9 / 5 + 32) : null
  const wind = w.windDir === 'VRB' ? `Variable at ${w.windKt} kt` : w.windKt ? `From ${compassWord(w.windDir)} at ${w.windKt} kt${w.gust ? `, gusts ${w.gust}` : ''}` : 'Calm'
  $('wx').innerHTML = `<div class="temp">${f != null ? f + '°' : '--'}</div><div class="desc"><b>${esc(wxSentence())}</b><br>${esc(wind)} · ${w.vis >= 10 ? '10+' : w.vis} mi visibility${w.ceiling < 99999 ? `<br>Ceiling ${ft(w.ceiling)} ft` : ''}</div>`
  $('metar').textContent = m?.rawOb || 'Unavailable'
  $('wind-line').textContent = w.windDir === 'VRB' ? `Variable at ${w.windKt} knots.` : `${String(w.windDir).padStart(3, '0')}° at ${w.windKt} knots${w.gust ? `, gusting ${w.gust}` : ''}. Planes take off and land into the wind, so it largely decides which runways O'Hare uses.`
}
function compassWord(d) { return ['the north', 'the northeast', 'the east', 'the southeast', 'the south', 'the southwest', 'the west', 'the northwest'][Math.round(d / 45) % 8] }
function renderFlow() {
  const c = {}
  for (const e of runwayEvents) if (now() - e.t < 20 * 60e3) { c[e.id] ||= { arr: 0, dep: 0 }; c[e.id][e.kind]++ }
  for (const p of planes.values()) if (p.phase === 'final') { c[p.rwy] ||= { arr: 0, dep: 0 }; c[p.rwy].fin = (c[p.rwy].fin || 0) + 1 }
  const ids = Object.keys(c).sort((a, b) => (c[b].arr + c[b].dep + (c[b].fin || 0)) - (c[a].arr + c[a].dep + (c[a].fin || 0)))
  const west = ids.filter(i => +i.slice(0, 2) >= 22).length, east = ids.filter(i => +i.slice(0, 2) < 22).length
  $('flow-meta').textContent = ids.length ? (west >= east ? 'West flow' : 'East flow') : ''
  $('runways').innerHTML = ids.length ? ids.map(id => {
    const v = c[id], tags = []
    if (v.arr || v.fin) tags.push(`<span class="tag arr">Arrivals</span>`)
    if (v.dep) tags.push(`<span class="tag dep">Departures</span>`)
    const bits = [v.arr && `<b>${v.arr}</b> landed`, v.dep && `<b>${v.dep}</b> departed`, v.fin && `<b>${v.fin}</b> on final`].filter(Boolean).join(' · ')
    return `<div class="rwy"><span class="id">${esc(id)}</span><span class="use">${bits}</span><span style="margin-left:auto">${tags.join(' ')}</span></div>`
  }).join('') : '<p class="note">Watching for the first landings and takeoffs…</p>'
}
const ATC_WHO = new Set(['Tower', 'Ground', 'Approach', 'Departure'])
function renderTower() {
  $('tower-meta').textContent = towerLog.length ? fmtTime(towerLog[0].t) : ''
  if (page !== 'tower') return
  $('tower-log').innerHTML = towerLog.slice(0, 120).map(e => `<li class="${ATC_WHO.has(e.who) ? 'atc' : ''}"><time>${fmtTime(e.t)}</time><span class="who">${esc(e.who)}</span> ${esc(e.text)}</li>`).join('') || '<li class="note">Quiet so far. Calls appear as planes land, taxi and depart.</li>'
}
function renderBoard() {
  if (page !== 'board') return
  const item = (p, right) => { const l = p.liv; return `<li><button class="link" data-hex="${p.hex}"><span class="swatch" style="background:${l.body};--tail:${l.tail}"></span><span><b>${esc(flightNumber(p.flight) || p.reg)}</b> <span class="note">${esc(routeLabel(p))}</span></span></button><span class="right">${right}</span></li>` }
  const arr = [...planes.values()].filter(p => !p.ground && (p.phase === 'final' || p.phase === 'descent' || routeOf(p)?.to?.iata_code === 'ORD'))
    .map(p => ({ p, d: Math.hypot(p.x - CENTER[0], p.y - CENTER[1]) })).sort((a, b) => a.d - b.d).slice(0, 12)
  const dep = [...planes.values()].filter(p => (p.ground && !p.arrived && p.gs >= 3) || p.phase === 'lineup' || p.phase === 'takeoff' || (!p.ground && p.phase === 'climb'))
    .sort((a, b) => (a.ground - b.ground) || a.alt - b.alt).slice(0, 12)
  $('board-arr').innerHTML = arr.map(({ p, d }) => item(p, p.phase === 'final' ? p.rwy + ' · ' + Math.max(1, Math.round(d / (p.gs * KT || 70) / 60)) + ' min' : nm(d).toFixed(0) + ' mi')).join('') || '<li class="note">No arrivals in range.</li>'
  $('board-dep').innerHTML = dep.map(p => item(p, p.ground ? (p.phase === 'takeoff' ? 'Rolling' : 'Taxiing') : ft(p.alt) + ' ft')).join('') || '<li class="note">Nobody taxiing out right now.</li>'
  document.querySelectorAll('#page-board [data-hex]').forEach(b => b.onclick = () => select(planes.get(b.dataset.hex), true))
}
function routeLabel(p) {
  const r = routeOf(p)
  if (!r) return p.type || ''
  if (r.to?.iata_code === 'ORD') return 'from ' + (r.from?.municipality || r.from?.iata_code)
  if (r.from?.iata_code === 'ORD') return 'to ' + (r.to?.municipality || r.to?.iata_code)
  return `${r.from?.iata_code || '?'} → ${r.to?.iata_code || '?'}`
}

// plane page
function select(p, fly) {
  if (p && p.flight) fetchFA(p)
  if (!p) return
  selected = p; following = true
  $('p-follow').setAttribute('aria-pressed', 'true')
  if (fly) { goal.s = Math.max(goal.s, 0.7) }
  if (mode3d) goal.s = p.ground ? 1.1 : 0.6
  if (p.flight && !routes.has(p.flight)) routeQueue.unshift(p.flight)
  show('plane'); renderPlane(true)
  loadPhoto(p)
}
function deselect() { const was = selected; selected = null; following = false; if (page === 'plane') show('airport'); if (was && was.replay) stopReplay() }

// ---------------------------------------------------------------------------
// Go-arounds: the server watches every approach and records the ones that climb away instead of landing.
// ---------------------------------------------------------------------------
let gaEvents = [], gaSince = 0, gaFirst = true
const gaSeen = new Set()
async function pollEvents() {
  try {
    const d = await api('/api/events')
    if (d && d.events) {
      gaEvents = d.events; gaSince = d.since
      for (const e of gaEvents) {
        if (gaSeen.has(e.id)) continue
        gaSeen.add(e.id)
        const p = planes.get(e.hex)
        if (now() - e.t < 20 * 60e3 && p) p.goAround = { t: e.t, rwy: e.rwy, id: e.id }
        if (!gaFirst && now() - e.t < 15 * 60e3) { toast(`↺ ${flightNumber(e.flight) || e.reg || e.hex.toUpperCase()} went around on ${e.rwy}`); badge('goaround') }
      }
      gaFirst = false
      const today = gaEvents.filter(e => now() - e.t < 24 * 3600e3).length
      $('ev-meta').textContent = gaEvents.length ? `${today} today` : ''
      if (page === 'events') renderEvents()
    }
  } catch (e) { console.warn('events', e) }
  setTimeout(pollEvents, 20000)
}
function renderEvents() {
  if (page !== 'events') return
  const day = t => new Date(t).toLocaleDateString('en-US', { timeZone: 'America/Chicago', month: 'short', day: 'numeric' })
  $('ev-note').textContent = `Planes that came down to land, then climbed away instead. Recorded by the Tiny ORD server${gaSince ? ' since ' + day(gaSince) + ', ' + fmtTime(gaSince) : ''}; tap Replay to watch one again.`
  $('ev-list').innerHTML = gaEvents.length ? gaEvents.map(e => `<li><span><span class="ga">↺</span> <b>${esc(flightNumber(e.flight) || e.reg || e.hex.toUpperCase())}</b> <span class="note">${esc(e.type || '')} · runway ${esc(e.rwy)} · lowest ${ft(e.lowAgl)} ft<br />${day(e.t)}, ${fmtTime(e.t)}${e.open ? ' · still recording' : ''}</span></span><span class="right"><button class="rp" data-ev="${esc(e.id)}">Replay</button></span></li>`).join('')
    : '<li class="note">No go-arounds recorded yet. They are rare: most days see a handful at O\'Hare.</li>'
  for (const b of $('ev-list').querySelectorAll('[data-ev]')) b.onclick = () => startReplay(b.dataset.ev)
}

// Replay: a ghost plane flies the recorded track, with play/pause, scrubbing and speed
const gaRp = { ev: null, p: null, t0: 0, t1: 0, at: 0, playing: false, speed: 4 }
async function startReplay(id) {
  const ev = await api('/api/events/' + id)
  if (!ev || !ev.track || ev.track.length < 2) { toast('That recording is no longer available.'); return }
  stopReplay()
  const tr = ev.track
  Object.assign(gaRp, { ev, t0: tr[0][0], t1: tr.at(-1)[0], at: Math.max(tr[0][0], ev.t - 150e3), playing: true })
  const p = { hex: 'rp_' + ev.id, flight: ev.flight, reg: ev.reg, type: ev.type, replay: true, hist: [], first: now(), squawk: '', cat: '',
    log: [{ t: ev.t, who: 'Go-around', text: `Came down to ${ft(ev.lowAgl)} ft above the field on runway ${ev.rwy}, then climbed away.` }] }
  p.shape = shapeOf(ev.type); p.liv = liveryOf(ev.flight); p.airline = airlineOf(ev.flight)
  gaRp.p = p; placeReplay(true)
  planes.set(p.hex, p)
  $('rp-title').textContent = `↺ ${flightNumber(ev.flight) || ev.reg || ev.hex.toUpperCase()} · runway ${ev.rwy}`
  $('replay').classList.add('on'); $('rp-play').textContent = '❚❚'
  select(p, true)
  goal.s = mode3d ? 0.3 : Math.max(goal.s, 0.35)   // wide enough to see the runway
}
function stopReplay() {
  if (!gaRp.p) return
  const p = gaRp.p; gaRp.p = null; planes.delete(p.hex)
  if (selected === p) { selected = null; following = false; if (page === 'plane') show('events') }
  $('replay').classList.remove('on')
}
function placeReplay(snap) {
  const p = gaRp.p, tr = gaRp.ev.track
  let i = tr.findIndex(q => q[0] > gaRp.at); if (i < 0) i = tr.length - 1; if (i < 1) i = 1
  const a = tr[i - 1], b = tr[i], k = Math.max(0, Math.min(1, (gaRp.at - a[0]) / Math.max(1, b[0] - a[0])))
  const L = (u, v) => u + (v - u) * k
  const x = L(a[1], b[1]), y = L(a[2], b[2]), alt = L(a[3], b[3]), hdg = a[5] + angDiff(b[5], a[5]) * k
  Object.assign(p, { x, y, alt, gs: L(a[4], b[4]), vs: L(a[6], b[6]), track: hdg, ground: !!(k < .5 ? a[7] : b[7]), t: now(), last: now() })
  p.dx = x; p.dy = y; p.dalt = alt; p.dh = hdg
  p.hist = tr.filter(q => q[0] <= gaRp.at).map(q => [q[1], q[2], q[3]])
  const e = gaRp.ev, before = gaRp.at < e.t
  p.phase = p.ground ? 'rollout' : before ? 'final' : 'climb'
  p.phaseText = `Replay of ${fmtTime(e.t)} · ${p.ground ? 'on the ground' : ft(p.alt) + ' ft'} · ${Math.round(p.gs)} kt`
  if (snap) { p.dx = x; p.dy = y }
}
function stepReplay() {
  if (!gaRp.p) return
  const wall = performance.now(), dt = Math.min(1, (wall - (gaRp.wall || wall)) / 1000); gaRp.wall = wall   // real time, not frame time
  if (gaRp.playing) { gaRp.at = Math.min(gaRp.t1, gaRp.at + dt * 1000 * gaRp.speed); if (gaRp.at >= gaRp.t1) { gaRp.playing = false; $('rp-play').textContent = '▶' } }
  placeReplay()
  const sc = $('rp-scrub'); if (document.activeElement !== sc) sc.value = Math.round((gaRp.at - gaRp.t0) / Math.max(1, gaRp.t1 - gaRp.t0) * 1000)
  const rel = Math.round((gaRp.at - gaRp.ev.t) / 1000), m = Math.floor(Math.abs(rel) / 60), s = String(Math.abs(rel) % 60).padStart(2, '0')
  $('rp-time').textContent = `${fmtTime(gaRp.at)} · ${rel < 0 ? '−' : '+'}${m}:${s} from the go-around`
}
$('rp-play').onclick = () => { if (!gaRp.p) return; if (gaRp.at >= gaRp.t1) gaRp.at = gaRp.t0; gaRp.playing = !gaRp.playing; $('rp-play').textContent = gaRp.playing ? '❚❚' : '▶' }
$('rp-scrub').oninput = e => { if (gaRp.p) gaRp.at = gaRp.t0 + (gaRp.t1 - gaRp.t0) * e.target.value / 1000 }
$('rp-speed').onclick = () => { gaRp.speed = { 1: 2, 2: 4, 4: 8, 8: 1 }[gaRp.speed]; $('rp-speed').textContent = gaRp.speed + '×' }
$('rp-close').onclick = () => stopReplay()
$('p-follow').onclick = () => { following = !following; $('p-follow').setAttribute('aria-pressed', String(following)) }
async function loadPhoto(p) {
  const el = $('plane-photo'); el.classList.remove('has'); el.style.backgroundImage = ''
  drawPlaneArt(p)
  if (p.scenery) return
  try {
    const d = await api('/api/aircraft/' + p.hex)
    const a = d?.response?.aircraft
    if (a && selected === p) {
      p.info = a
      if (a.url_photo) { const img = new Image(); img.onload = () => { if (selected === p) { el.style.backgroundImage = `url("${a.url_photo}")`; el.classList.add('has'); el.querySelector('span').textContent = 'Photo: airport-data.com' } }; img.src = a.url_photo }
      renderPlane(true)
    }
  } catch {}
}
function drawPlaneArt(p) {
  const c = $('plane-art'), r = c.getBoundingClientRect(), d = Math.min(devicePixelRatio || 1, 2)
  c.width = (r.width || 288) * d; c.height = 120 * d
  const g = c.getContext('2d'); g.setTransform(d, 0, 0, d, 0, 0)
  const night = darkness(now()) > .5
  const bg = g.createLinearGradient(0, 0, 0, 120); bg.addColorStop(0, night ? '#1a2335' : '#cfe3ef'); bg.addColorStop(1, night ? '#0e1420' : '#eef5f9')
  g.fillStyle = bg; g.fillRect(0, 0, c.width, 120)
  const k = 96 / Math.max(p.shape.len, p.shape.span)
  g.setTransform(d * k, 0, 0, d * k, (r.width || 288) / 2 * d, 60 * d); g.rotate(Math.PI / 2)
  g.globalAlpha = .18; g.translate(4, 6); drawAircraft(g, p.shape, { body: '#000', wing: '#000', tail: '#000', eng: '#000' }); g.translate(-4, -6); g.globalAlpha = 1
  drawAircraft(g, p.shape, p.liv)
}
function renderPlane(full) {
  const p = selected; if (!p || page !== 'plane') return
  const r = routeOf(p), al = p.airline ? AIRLINES[p.airline] : null
  const CONC = { B: 'Concourse B', C: 'Concourse C', E: 'Concourse E', F: 'Concourse F', G: 'Concourse G', H: 'Concourse H', K: 'Concourse K', L: 'Concourse L', M: 'Terminal 5', cargo: 'cargo ramp' }
  $('p-gate').textContent = '—'
  if (p.scenery && p.sched) {
    const { arr, dep } = p.sched, f = arr || dep
    $('p-title').textContent = fmtFlight(f)
    $('p-route').hidden = false
    const ord = ["ORD", 'Chicago']
    const [fc, fcity] = f.t === 'd' ? ord : [f.code, f.city], [tc, tcity] = f.t === 'd' ? [f.code, f.city] : ord
    $('p-from').textContent = fc; $('p-from-city').textContent = fcity; $('p-to').textContent = tc; $('p-to-city').textContent = tcity
    $('p-phase').textContent = `At gate ${p.gate}, ${schedLine(f)}`
    $('p-dot').style.background = f.t === 'd' ? '#f2a900' : '#8b949c'
    $('p-airline').textContent = f.an || (al ? al.name : '—')
    $('p-gate').textContent = `${p.gate}${f.term ? ' · Terminal ' + f.term : ''}`
    $('p-type').textContent = `${TYPE_NAMES[p.type] || p.type} (typical)`
    for (const id of ['p-reg', 'p-year', 'p-sq', 'p-vs']) $(id).textContent = '—'
    $('p-alt').textContent = 'On the ground'; $('p-gs').textContent = 'Parked'; $('p-hdg').textContent = `${Math.round(p.dh)}°`
    const rows = []
    if (arr) rows.push(`<li><time>${fmtTime(flightTime(arr))}</time><span class="who">Arrived</span> ${esc(fmtFlight(arr))} from ${esc(arr.city)} (${esc(arr.code)})</li>`)
    if (dep) rows.push(`<li><time>${fmtTime(flightTime(dep))}</time><span class="who">${arr ? 'Next' : 'Departs'}</span> ${esc(fmtFlight(dep))} to ${esc(dep.city)} (${esc(dep.code)}) · ${esc((dep.remarks || dep.status || '').toLowerCase())}</li>`)
    const cs = (f.cs || []).slice(0, 6)
    if (cs.length) rows.push(`<li class="note">Also sold as ${esc(cs.join(', '))}</li>`)
    rows.push(`<li class="note">Gate and times from O'Hare's flight information (flychicago.com). O'Hare doesn't publish which aircraft is used, so the plane drawn is typical for the airline and gate.</li>`)
    $('p-log').innerHTML = rows.join('')
    return
  }
  if (p.scenery) {
    $('p-title').textContent = `Gate ${p.gate || '—'}`
    $('p-route').hidden = true
    $('p-phase').textContent = p.concourse === 'cargo' ? `Parked on the cargo ramp` : `At gate ${p.gate}, ${CONC[p.concourse] || ''}`
    $('p-dot').style.background = '#8b949c'
    $('p-airline').textContent = al ? al.name : '—'
    $('p-type').textContent = TYPE_NAMES[p.type] || p.type
    for (const id of ['p-reg', 'p-year', 'p-sq', 'p-vs']) $(id).textContent = '—'
    $('p-alt').textContent = 'On the ground'; $('p-gs').textContent = 'Parked'; $('p-hdg').textContent = `${Math.round(p.dh)}°`
    $('p-log').innerHTML = `<li class="note">Not tracked live. Planes switch their transponders off at the gate, so this ${esc(al ? al.name : '')} ${esc(TYPE_NAMES[p.type] || p.type)} is a typical sight here rather than a specific flight. Flights that taxi in while you watch keep their real details at the gate.</li>`
    return
  }
  $('p-title').textContent = p.flight ? flightNumber(p.flight) : (p.reg || p.hex.toUpperCase())
  $('p-route').hidden = !r
  if (r) {
    $('p-from').textContent = r.from?.iata_code || '—'; $('p-from-city').textContent = r.from?.municipality || r.from?.name || ''
    $('p-to').textContent = r.to?.iata_code || '—'; $('p-to-city').textContent = r.to?.municipality || r.to?.name || ''
  }
  $('p-phase').textContent = p.phaseText || '—'
  $('p-dot').style.background = p.ground ? (p.gs > 3 ? '#f2a900' : '#8b949c') : p.phase === 'final' ? '#41b6e6' : '#34c27a'
  $('p-airline').textContent = al ? al.name : r?.airline?.name || (p.op ? titleCase(p.op) : '—')
  $('p-type').textContent = p.info ? `${p.info.manufacturer} ${p.info.type}` : (p.desc ? titleCase(p.desc) : TYPE_NAMES[p.type] || p.type || '—')
  $('p-reg').textContent = p.reg || '—'
  $('p-year').textContent = p.year ? `${p.year} (${new Date().getFullYear() - p.year} yrs)` : '—'
  $('p-alt').textContent = p.ground ? 'On the ground' : `${ft(p.alt)} ft`
  $('p-gs').textContent = p.parkedReal ? 'Parked' : `${Math.round(p.gs)} kt · ${Math.round(p.gs * 1.15078)} mph`
  $('p-vs').textContent = p.ground ? '—' : `${p.vs > 0 ? '+' : ''}${ft(p.vs)} ft/min`
  $('p-hdg').textContent = `${Math.round(p.track ?? 0)}°`
  $('p-sq').textContent = p.squawk || '—'
  const sf = schedRecord(p)
  $('p-gate').textContent = sf ? `${sf.gate || '—'} · ${schedLine(sf)}` : (p.gate || '—')
  $('p-log').innerHTML = p.log.map(e => `<li class="${e.who === 'Tower' || e.who === 'Ground' ? 'atc' : ''}"><time>${fmtTime(e.t)}</time><span class="who">${esc(e.who)}</span> ${esc(e.text)}</li>`).join('')
}
const titleCase = s => s.toLowerCase().replace(/\b[a-z]/g, c => c.toUpperCase()).replace(/\bInc\b/, 'Inc.').replace(/\b(Na|Llc|Usa)\b/g, m => m.toUpperCase())
setInterval(() => { renderPlane(); if (page === 'board') renderBoard() }, 1000)

// ---------------------------------------------------------------------------
// Search
// ---------------------------------------------------------------------------
const searchEl = $('search')
$('search-toggle').onclick = () => { const on = !document.body.classList.contains('searching'); document.body.classList.toggle('searching', on); if (on) searchEl.focus(); else { searchEl.value = ''; $('search-results').innerHTML = '' } }
const EGG_WORDS = { PIZZA: '🍕 Deep dish isn\'t served on the airfield, but Terminal 1 has you covered.', 'DEEP DISH': '🍕 Deep dish isn\'t served on the airfield, but Terminal 1 has you covered.', 'HOT DOG': '🌭 Mustard, relish, onions, tomato, pickle, sport peppers, celery salt. No ketchup. Ever.', BEAN: '🫘 The Bean is 17 miles that way →', MIDWAY: '✈️ Wrong airport! Midway is 15 miles southeast.', BEARS: '🐻 Da Bears.', ORD: '✶ O\'Hare\'s code comes from Orchard Field, its name before 1949.' }
searchEl.oninput = () => {
  const q = searchEl.value.trim().toUpperCase()
  if (EGG_WORDS[q]) { toast(EGG_WORDS[q]); badge(q === 'ORD' ? 'orchard' : 'pizza') }
  const icao = iataToIcao(q)
  const hits = !q ? [] : [...planes.values()].filter(p => [p.flight, p.reg, icao && p.flight === icao ? p.flight : '', flightNumber(p.flight).replace(' ', ''), p.type].some(v => v && v.toUpperCase().replace(' ', '').includes(q.replace(' ', '')))).slice(0, 8)
  $('search-results').innerHTML = hits.map(p => `<li><button data-hex="${p.hex}"><span class="swatch" style="background:${p.liv.body};--tail:${p.liv.tail}"></span><b>${esc(flightNumber(p.flight) || p.reg)}</b><span class="note">${esc(p.type)} · ${esc(p.phaseText || '')}</span></button></li>`).join('') || (q ? '<li class="note" style="padding:4px 8px">No match in the sky over O\'Hare right now.</li>' : '')
  document.querySelectorAll('#search-results [data-hex]').forEach(b => b.onclick = () => { select(planes.get(b.dataset.hex), true); document.body.classList.remove('searching'); searchEl.value = ''; $('search-results').innerHTML = '' })
}
searchEl.onkeydown = e => { if (e.key === 'Enter') document.querySelector('#search-results [data-hex]')?.click(); if (e.key === 'Escape') $('search-toggle').click() }

// ---------------------------------------------------------------------------
// Collection & discoveries
// ---------------------------------------------------------------------------
const coll = store.get('collection', { airlines: {}, types: {}, badges: {} })
const BADGES = {
  heavy: ['Queen of the Skies', 'Spotted a four-engine jet'], cargo: ['Night freight', 'Spotted a cargo airline'], intl: ['Worldly', 'Five international airlines'],
  hub: ['Hometown hubs', 'United and American, both'], night: ['Night owl', 'Visited after dark'], snow: ['Lake effect', 'Saw it snow on O\'Hare'],
  dino: ['Brachiosaurus', 'Found the dinosaur in Terminal 1'], neon: ['The Sky\'s the Limit', 'Found the neon tunnel'], blue: ['Blue Line', 'Clicked a Blue Line train'],
  ats: ['People mover', 'Found the airport train'], sock: ['Which way?', 'Checked the windsock'], squawk: ['Mayday', 'Saw an emergency squawk'], goaround: ['Go around!', 'Saw a plane go around'],
  heli: ['Rotorcraft', 'Spotted a helicopter'], tv: ['Couch potato', 'Watched TV mode'], konami: ['Four stars', 'Entered the code'],
  pizza: ['Tourist', 'Searched for food'], orchard: ['Orchard Field', 'Asked about the code'], ten: ['Spotter', 'Collected ten airlines'],
}
function badge(id) {
  if (coll.badges[id]) return
  coll.badges[id] = Date.now(); store.set('collection', coll)
  if (started) toast(`Discovery: ${BADGES[id][0]}`)
  $('coll-meta').textContent = Object.keys(coll.airlines).length + ' airlines'
}
function collect(a) {
  const k = airlineOf(a.flight)
  if (k) {
    const e = coll.airlines[k] ||= { n: 0, first: Date.now() }
    e.n++
    const n = Object.keys(coll.airlines).length
    if (n >= 10) badge('ten')
    if (Object.keys(coll.airlines).filter(k => AIRLINES[k].intl).length >= 5) badge('intl')
    if (AIRLINES[k].cargo) badge('cargo')
    if (coll.airlines.UAL && coll.airlines.AAL) badge('hub')
  }
  if (a.type) coll.types[a.type] = (coll.types[a.type] || 0) + 1
  if (['A388', 'B744', 'B748', 'B74F', 'A346', 'A343'].includes(a.type)) badge('heavy')
  if (a.cat === 'A7' || shapeOf(a.type, a.cat).cls === 'heli') badge('heli')
  store.set('collection', coll)
  $('coll-meta').textContent = Object.keys(coll.airlines).length + ' airlines'
}
function renderCollection() {
  const keys = Object.keys(AIRLINES).sort((a, b) => (!!coll.airlines[b] - !!coll.airlines[a]) || AIRLINES[a].name.localeCompare(AIRLINES[b].name))
  const got = keys.filter(k => coll.airlines[k]).length
  const rare = Object.keys(coll.types).filter(t => RARE_TYPES.has(t))
  $('coll-count').textContent = `${got} of ${keys.length} airlines spotted · ${Object.keys(coll.types).length} aircraft types${rare.length ? ` (rare: ${rare.join(', ')})` : ''}`
  $('coll-grid').innerHTML = keys.map(k => { const e = coll.airlines[k]; return `<div class="card${e ? '' : ' locked'}"><canvas data-k="${k}"></canvas><b>${e ? esc(AIRLINES[k].name) : '???'}</b><span>${e ? `seen ${e.n}×` : AIRLINES[k].iata}</span></div>` }).join('')
  for (const c of document.querySelectorAll('#coll-grid canvas')) {
    const d = Math.min(devicePixelRatio || 1, 2), w = c.clientWidth || 80
    c.width = w * d; c.height = 44 * d
    const g = c.getContext('2d'), sh = shapeOf(AIRLINES[c.dataset.k].regional ? 'CRJ9' : AIRLINES[c.dataset.k].intl ? 'B789' : 'B738')
    const k = 40 / Math.max(sh.len, sh.span)
    g.setTransform(d * k, 0, 0, d * k, w / 2 * d, 22 * d); g.rotate(Math.PI / 2 - .5); drawAircraft(g, sh, AIRLINES[c.dataset.k])
  }
  $('badges').innerHTML = Object.entries(BADGES).map(([k, [n, d]]) => `<span class="badge${coll.badges[k] ? ' got' : ''}" title="${esc(coll.badges[k] ? d : 'Not found yet')}">${coll.badges[k] ? esc(n) : '???'}</span>`).join('')
}
$('coll-meta').textContent = Object.keys(coll.airlines).length + ' airlines'

// ---------------------------------------------------------------------------
// TV mode: the camera hunts for the most interesting thing happening
// ---------------------------------------------------------------------------
const tv = { on: false, target: null, since: 0, start: 0 }
function tvScore(p) {
  if (p.phase === 'final') return 100 - nm(p.rwy ? Math.hypot(p.x, p.y) : 9e9) * 4
  if (p.phase === 'takeoff' || p.phase === 'rollout') return 95
  if (p.phase === 'lineup') return 80
  if (p.phase === 'climb' && p.alt < 4000) return 70
  if (p.phase === 'taxi') return 40 + p.gs
  return 0
}
function tvStep(t) {
  const cur = tv.target && planes.get(tv.target.hex) ? tv.target : null
  const stale = !cur || t - tv.since > 40000 || (cur.phase === 'parked') || (!cur.ground && cur.alt > 6000)
  if (stale) {
    const cands = [...planes.values()].filter(p => p !== cur && tvScore(p) > 0).sort((a, b) => tvScore(b) - tvScore(a))
    const next = cands[0] || cur
    if (next && next !== cur) { tv.target = next; tv.since = t }
  }
  const p = tv.target
  if (p) {
    goal.x = p.dx; goal.y = p.dy; goal.s = p.ground ? 1.1 : p.alt < 3000 ? .55 : .3
    $('tv-title').textContent = flightNumber(p.flight) || p.reg
    const r = routeOf(p), al = p.airline ? AIRLINES[p.airline].name : ''
    $('tv-sub').textContent = [p.phaseText, r ? routeLabel(p) : '', al].filter(Boolean).join(' · ')
  } else { goal.x = CENTER[0]; goal.y = CENTER[1]; goal.s = fitScale }
  if (t - tv.start > 120e3) badge('tv')
}
function setTV(on) {
  tv.on = on; tv.start = now(); tv.target = null; document.body.classList.toggle('tv', on)
  if (on) { following = false; selected = null; show('airport'); document.documentElement.requestFullscreen?.().catch(() => {}) }
  else { goal.s = fitScale; goal.x = CENTER[0]; goal.y = CENTER[1]; if (v3 && mode3d) v3.home(); if (document.fullscreenElement) document.exitFullscreen?.() }
}
$('tv-open').onclick = () => setTV(true)
$('tv-exit').onclick = () => setTV(false)

// ---------------------------------------------------------------------------
// Input
// ---------------------------------------------------------------------------
const pointers = new Map()
let drag = null, pinch = null, moved = 0
canvas.addEventListener('pointerdown', e => {
  canvas.setPointerCapture(e.pointerId); pointers.set(e.pointerId, [e.clientX, e.clientY]); moved = 0
  if (pointers.size === 1) drag = { x: e.clientX, y: e.clientY, cx: goal.x, cy: goal.y }
  if (pointers.size === 2) { const [a, b] = [...pointers.values()]; pinch = { d: Math.hypot(a[0] - b[0], a[1] - b[1]), s: goal.s }; drag = null }
})
canvas.addEventListener('pointermove', e => {
  if (!pointers.has(e.pointerId)) { hover(e.clientX, e.clientY); return }
  pointers.set(e.pointerId, [e.clientX, e.clientY])
  if (mode3d && v3) { if (drag) moved = Math.max(moved, Math.hypot(e.clientX - drag.x, e.clientY - drag.y)); return }
  if (pinch && pointers.size === 2) { const [a, b] = [...pointers.values()]; zoomTo(pinch.s * Math.hypot(a[0] - b[0], a[1] - b[1]) / pinch.d, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, true); moved = 99; return }
  if (drag) {
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y; moved = Math.max(moved, Math.hypot(dx, dy))
    if (moved > 4) { canvas.classList.add('dragging'); following = false; $('p-follow').setAttribute('aria-pressed', 'false'); if (tv.on) setTV(false)
      goal.x = drag.cx - dx / cam.s; goal.y = drag.cy + dy / cam.s; cam.x = goal.x; cam.y = goal.y; clampCam() }
  }
})
const up = e => {
  pointers.delete(e.pointerId); canvas.classList.remove('dragging')
  if (pointers.size < 2) pinch = null
  if (drag && moved < 5) click(e.clientX, e.clientY)
  drag = null
}
canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up)
canvas.addEventListener('wheel', e => { if (mode3d && v3) return; e.preventDefault(); zoomTo(goal.s * Math.exp(-e.deltaY * (e.ctrlKey ? .01 : .0018)), e.clientX, e.clientY) }, { passive: false })
canvas.addEventListener('dblclick', e => { if (mode3d && v3) v3.zoom(1.8); else zoomTo(goal.s * 2, e.clientX, e.clientY) })
function zoomTo(s, px, py, instant) {
  s = clamp(s, fitScale * .4, 8)
  if (!following || !selected) { const X = wx(px), Y = wy(py); goal.x = X - (px - W / 2) / s; goal.y = Y + (py - H / 2) / s }
  goal.s = s; if (instant) { cam.s = s; cam.x = goal.x; cam.y = goal.y }
  clampCam()
}
function clampCam() {
  const d = Math.hypot(goal.x - CENTER[0], goal.y - CENTER[1]), m = RC * .8
  if (d > m) { goal.x = CENTER[0] + (goal.x - CENTER[0]) * m / d; goal.y = CENTER[1] + (goal.y - CENTER[1]) * m / d }
}
$('zoom-in').onclick = () => mode3d && v3 ? v3.zoom(1.6) : zoomTo(goal.s * 1.6, W / 2, H / 2)
$('zoom-out').onclick = () => mode3d && v3 ? v3.zoom(1 / 1.6) : zoomTo(goal.s / 1.6, W / 2, H / 2)
$('recenter').onclick = () => { following = false; goal.x = CENTER[0]; goal.y = CENTER[1]; goal.s = fitScale; if (mode3d && v3) v3.home() }
function pick(px, py) {
  let best = null, bd = 24
  for (const p of [...planes.values(), ...gatePlanes(now())]) { const [X, Y, ok] = projPlane(p); if (!ok) continue; if ((p.scenery || p.parkedReal) && best && !best.scenery && !best.parkedReal) continue; const d = Math.hypot(X - px, Y - py) - (mode3d ? 8 : Math.min(planeScale(p) * p.shape.len * cam.s * .4, 30)); if (d < bd) { bd = d; best = p } }
  return best
}
function hover(px, py) {
  hoverPlane = pick(px, py)
  canvas.classList.toggle('hovering', !!hoverPlane)
}
function click(px, py) {
  const p = pick(px, py)
  if (p) { select(p); return }
  const [X, Y] = ground(px, py), near = (q, r) => Math.hypot(q[0] - X, q[1] - Y) < r / Math.min(zs, 1)
  for (const tr of trainsNow) if (near([tr.x, tr.y], 40)) {
    if (tr.line === 'blue') { toast(`🚇 Blue Line to ${tr.dest === "O'Hare" ? "O'Hare" : (tr.dest || 'Forest Park')} · next stop ${tr.next}${tr.live ? '' : tr.sched ? ' (CTA timetable)' : ' (estimated)'}`); badge('blue') }
    else { toast(`🚝 Airport Transit System${tr.stop ? ' · stopped at ' + tr.stop : ''}. Free, every few minutes, all day.`); badge('ats') }
    return
  }
  if (zs > .5 && NEON.some(q => near(q, 45))) { toast('🌈 "The Sky\'s the Limit": Michael Hayden\'s 744-foot neon sculpture lights the walkway between Concourses B and C.'); badge('neon'); return }
  if (zs > 1.2 && near(DINO, 30)) { toast('🦕 You found the Brachiosaurus! A full-size cast from the Field Museum towers over Concourse B.'); badge('dino'); return }
  if (!mode3d && zs > .3) for (const s of socks) if (near(s, 30)) { toast(`🎐 Wind ${wxState.windDir === 'VRB' ? 'variable' : wxState.windDir + '°'} at ${wxState.windKt} kt${wxState.gust ? ', gusting ' + wxState.gust : ''}`); badge('sock'); return }
  if (selected) deselect()
}
const KONAMI = ['ArrowUp', 'ArrowUp', 'ArrowDown', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ArrowLeft', 'ArrowRight', 'b', 'a']
let kidx = 0
addEventListener('keydown', e => {
  if (e.target.tagName === 'INPUT') return
  kidx = e.key === KONAMI[kidx] ? kidx + 1 : e.key === KONAMI[0] ? 1 : 0
  if (kidx === KONAMI.length) { kidx = 0; starMode = !starMode; toast(starMode ? '✶ ✶ ✶ ✶  Four stars for Chicago' : 'Back to regular weather'); badge('konami') }
  if (e.key === '/') { e.preventDefault(); if (!document.body.classList.contains('searching')) $('search-toggle').click(); else searchEl.focus() }
  if (e.key === 't' || e.key === 'T') setTV(!tv.on)
  if (e.key === 'Escape') { if (tv.on) setTV(false); else if (page !== 'airport') { if (page === 'plane') deselect(); show('airport') } }
  if (e.key === '+' || e.key === '=') $('zoom-in').click()
  if (e.key === '-') $('zoom-out').click()
})

let toastTimer
function toast(msg) { const el = $('toast'); el.textContent = msg; el.classList.add('on'); clearTimeout(toastTimer); toastTimer = setTimeout(() => el.classList.remove('on'), 4200) }

// clock
let sunEv = null, sunAt = 0
function tick() {
  const t = now()
  $('clock-time').textContent = fmtTime(t)
  if (!sunEv || t - sunAt > 10 * 60e3) { sunEv = nextSunEvents(t); sunAt = t }
  const nextIsSet = sunEv.set && (!sunEv.rise || sunEv.set < sunEv.rise)
  $('clock-sub').textContent = `Chicago · ${nextIsSet ? 'sunset' : 'sunrise'} ${fmtTime(nextIsSet ? sunEv.set : sunEv.rise)}`
  if (darkness(t) > .7) badge('night')
}
setInterval(tick, 5000)

// ---------------------------------------------------------------------------
// Boot
// ---------------------------------------------------------------------------
;(async () => {
  const [m, s] = await Promise.all([fetch('ord-map.json').then(r => r.json()), fetch('ord-sim.json').then(r => r.json())])
  MAP = m; SIM = s
  buildPaths(); placeSocks(); buildCars(); buildClouds(); buildGates(); buildBridges()
  mode3d = params.get('view') !== '2d' && store.get('view', '3d') !== '2d'
  await setupView()
  cam.s = goal.s = fitScale * .55
  goal.s = fitScale
  requestAnimationFrame(frame)
  await Promise.race([Promise.all([poll(), pollWeather()]), new Promise(r => setTimeout(r, 4000))])
  pumpRoutes(); pollGates(); pollEvents()
  loadBlue()
  fetch('city-map.json').then(r => r.json()).then(c => { CITY = c; buildCity(); v3?.addCity?.(CITY, lights.city) }).catch(e => console.warn('city map unavailable', e))
  pollCTA()
  started = true
  if (PREVIEW) document.querySelector('.intro').textContent = 'Preview: this replays a few minutes of real O\'Hare traffic on a loop. The full site runs live, with routes, photos and weather updating as you watch.'
  tick()
  setTimeout(() => $('cover').classList.add('gone'), 250)
  const h = location.hash.slice(1).toUpperCase()
  if (h) setTimeout(() => { const p = [...planes.values()].find(p => p.flight === h || p.reg === h || p.flight === iataToIcao(h)); if (p) select(p, true) }, 800)
  if (params.has('tv')) setTV(true)
})()
// ---------------------------------------------------------------------------
// 3D view
// ---------------------------------------------------------------------------
async function setupView() {
  if (mode3d && !v3) {
    try {
      const mod = await import('./view3d.js')
      v3 = mod.create({ MAP, rwys, lights, CENTER, R, RC, city: () => CITY, inputEl: canvas, paintGround, wx: () => wxState, airlineName: k => AIRLINES[k]?.name || '',
        groundKey: () => (wxState.groundSnow ? 'snow' : season) + Math.round(wxState.cover * 4) + (cpaths ? 'c' : ''),
        onUserMove() { following = false; $('p-follow').setAttribute('aria-pressed', 'false'); if (tv.on) setTV(false) } })
      v3.resize(W, H); v3.home(true)
    } catch (e) { console.warn('3D view unavailable, using 2D', e); mode3d = false }
  }
  if (v3) v3.setVisible(mode3d)
  canvas.style.background = mode3d ? 'transparent' : ''
  $('view-toggle').textContent = mode3d ? '2D' : '3D'
  $('view-toggle').setAttribute('aria-label', mode3d ? 'Switch to flat map' : 'Switch to 3D')
}
$('view-toggle').onclick = async () => { mode3d = !mode3d; store.set('view', mode3d ? '3d' : '2d'); await setupView(); if (mode3d && v3) v3.home(true) }

// ---------------------------------------------------------------------------
// Planes at the gates. Parked jets switch their transponders off, so the live feed barely shows them;
// these fill O'Hare's real gate stands with the airlines that use each concourse. They are scenery,
// they come and go over the day, and any real tracked plane parked at a gate takes its place.
// ---------------------------------------------------------------------------
const GATE_MIX = {
  B: [['UAL', 'B738', 5], ['UAL', 'A320', 3], ['UAL', 'B39M', 3], ['SKW', 'E75L', 2]],
  C: [['UAL', 'B739', 4], ['UAL', 'A319', 3], ['UAL', 'B772', 1], ['UAL', 'B789', 1], ['SKW', 'CRJ7', 2]],
  E: [['UAL', 'A320', 2], ['DAL', 'A321', 3], ['DAL', 'B739', 2], ['ACA', 'BCS3', 2], ['JZA', 'E75L', 1]],
  F: [['UAL', 'B738', 2], ['SKW', 'E75L', 3], ['GJS', 'E75L', 2], ['RPA', 'E75L', 2]],
  G: [['ENY', 'E75L', 4], ['PDT', 'E145', 2], ['JIA', 'CRJ9', 2], ['SKW', 'CRJ9', 2]],
  H: [['AAL', 'A321', 4], ['AAL', 'B738', 4], ['AAL', 'A319', 2]],
  K: [['AAL', 'B738', 4], ['AAL', 'B772', 1], ['AAL', 'B789', 1], ['AAL', 'A321', 3]],
  L: [['AAL', 'B738', 2], ['ENY', 'E75L', 2], ['JBU', 'A320', 1], ['NKS', 'A20N', 1], ['ASA', 'B739', 1], ['FFT', 'A21N', 1]],
  M: [['SWA', 'B38M', 4], ['SWA', 'B738', 4], ['DLH', 'B748', 1], ['DLH', 'A359', 1], ['BAW', 'B77W', 1], ['AFR', 'B77W', 1], ['KLM', 'B789', 1],
      ['LOT', 'B788', 1], ['THY', 'A359', 1], ['UAE', 'B77W', 1], ['QTR', 'B77W', 1], ['ANA', 'B789', 1], ['JAL', 'B788', 1], ['KAL', 'B77W', 1],
      ['AIC', 'B77L', 1], ['EIN', 'A333', 1], ['SWR', 'A333', 1], ['IBE', 'A332', 1], ['ICE', 'B38M', 1], ['AMX', 'B738', 1], ['VOI', 'A320', 1], ['CMP', 'B38M', 1], ['DAL', 'A321', 2]],
  cargo: [['FDX', 'B77L', 2], ['FDX', 'MD11', 1], ['UPS', 'B763', 2], ['UPS', 'B748', 1], ['GTI', 'B744', 1], ['CLX', 'B748', 1], ['CKS', 'B744', 1]],
}
const WIDE = new Set(['quad', 'wide', 'mid'])
let gates = []
// ---- O'Hare's own gate assignments (via the server) ----
let sched = null                      // { byGate: Map(ref -> flights[]), byNum: Map('UA1147' -> flights[]), at }
async function pollGates() {
  try {
    const d = await api('/api/gates')
    if (d && d.flights) {
      const byGate = new Map(), byNum = new Map()
      for (const f of d.flights) {
        const g = (f.gate || '').toUpperCase(); if (g) (byGate.get(g) || byGate.set(g, []).get(g)).push(f)
        for (const k of [f.al + f.n, ...(f.cs || [])]) (byNum.get(k) || byNum.set(k, []).get(k)).push(f)
      }
      for (const l of byGate.values()) l.sort((x, y) => x.sch - y.sch)
      sched = { byGate, byNum, at: Date.now() }
      gateCache.at = 0
    }
  } catch (e) { console.warn('gates', e) }
  setTimeout(pollGates, 5 * 60e3)
}
// is there enough schedule around right now to trust it? (the feed rolls to tomorrow in the evening)
function schedCovers(t) {
  if (!sched) return false
  let n = 0
  for (const l of sched.byGate.values()) for (const f of l) if (Math.abs(f.sch - t) < 90 * 60e3) n++
  const hr = +chicago(t, { hour: 'numeric', hour12: false }) % 24
  return n > 25 || hr >= 22 || hr < 6        // overnight we only need tomorrow's first departures
}
const flightTime = f => f.act || f.est || f.sch
// The flight occupying a gate now: a recent arrival, else the next departure (overnight: the first one tomorrow)
function gateFlight(ref, t) {
  if (!sched || !ref) return null
  let list = sched.byGate.get(ref)
  if (!list) { const base = ref.replace(/[A-Z]$/, ''); list = sched.byGate.get(base) }
  if (!list) return null
  const hr = +chicago(t, { hour: 'numeric', hour12: false }) % 24
  const ahead = hr >= 21 || hr < 6 ? 11 * 3600e3 : 80 * 60e3
  const arr = list.filter(f => f.t === 'a' && f.act && t - f.act < 50 * 60e3 && f.act <= t).at(-1)
  const dep = list.find(f => f.t === 'd' && !(f.act && f.act < t) && f.status !== 'Cancelled' && flightTime(f) > t - 15 * 60e3 && flightTime(f) - t < ahead)
  if (!arr && !dep) return null
  return { arr, dep }
}
// match a live callsign (e.g. UAL1147 or SKW5432) to the schedule
function schedFor(callsign) {
  if (!sched || !callsign) return null
  const m = /^([A-Z]{3})(\d+)/.exec(callsign); if (!m) return null
  const iata = AIRLINES[m[1]]?.iata, cands = [iata, ...(PARENTS[m[1]] || [])].filter(Boolean)
  for (const c of cands) { const l = sched.byNum.get(c + m[2]); if (l) return l }
  return null
}
// the schedule record that matters for a tracked plane: its arrival if inbound or just landed, else its departure
function schedRecord(p) {
  const l = schedFor(p.flight); if (!l) return null
  const inbound = p.arrived || p.parkedReal || ['final', 'descent', 'rollout'].includes(p.phase) || (!p.ground && p.vs < -300)
  const pool = l.filter(f => f.t === (inbound ? 'a' : 'd'))
  if (!pool.length) return null
  const t = now()
  return pool.reduce((b, f) => Math.abs(flightTime(f) - t) < Math.abs(flightTime(b) - t) ? f : b)
}
const fmtFlight = f => `${f.al} ${f.n}`
function schedLine(f) {
  if (!f) return ''
  const when = fmtTime(flightTime(f)), late = f.remarks && !/ON TIME/i.test(f.remarks) ? ` (${f.remarks.toLowerCase()})` : ''
  return f.t === 'd' ? `departs ${when} to ${f.city}${late}` : `arrived ${when} from ${f.city}`
}
// Real flights that went quiet at the gate (from the server), keyed by hex
const parkedReal = new Map(), retired = new Map()
let pendingSelect = null
function gateSpot(g, shape) {
  const a = g.hdg * Math.PI / 180, L = shape.len / 2
  return [g.nose[0] - Math.sin(a) * (L + 6), g.nose[1] - Math.cos(a) * (L + 6)]
}
function syncParked(list) {
  const seenHex = new Set()
  for (const a of list) {
    seenHex.add(a.hex)
    if (planes.has(a.hex)) continue
    let p = parkedReal.get(a.hex)
    if (!p) {
      const [x, y] = toXY(a.lat, a.lon), shape = shapeOf(a.type, a.cat), old = retired.get(a.hex)
      // which gate is it at?
      let gate = null, bd = 70
      for (const g of gates) { const s = gateSpot(g, shape), d = Math.hypot(s[0] - x, s[1] - y); if (d < bd) { bd = d; gate = g } }
      const spot = gate ? gateSpot(gate, shape) : [x, y], hdg = gate ? gate.hdg : (a.track || 0)
      p = { ...(old || {}), hex: a.hex, flight: a.flight, reg: a.reg, type: a.type, desc: a.desc, op: a.op, year: a.year, cat: a.cat, squawk: '',
        shape, liv: liveryOf(a.flight), airline: airlineOf(a.flight), x: spot[0], y: spot[1], dx: spot[0], dy: spot[1], dh: hdg, track: hdg,
        alt: 0, dalt: 0, vs: 0, gs: 0, ground: true, phase: 'parked', parkedReal: true, parkedAt: a.parkedAt, arrived: old?.arrived,
        gate: gate?.ref || '', gateIdx: gate ? gate.i : -1, hist: old?.hist || [], log: old?.log || [] }
      const where = gate ? `gate ${gate.ref}` : 'a remote stand'
      p.phaseText = `Parked at ${where} since ${fmtTime(a.parkedAt)}`
      if (!p.log.some(e => e.who === 'Parked')) p.log.unshift({ t: a.parkedAt, who: 'Parked', text: `At ${where}; transponder off.` })
      parkedReal.set(a.hex, p)
      if (p.flight && !routes.has(p.flight)) routeQueue.push(p.flight)
    }
    if (pendingSelect === a.hex) { pendingSelect = null; selected = p; renderPlane(true) }
  }
  for (const hex of [...parkedReal.keys()]) if (!hex.startsWith('gal') && (!seenHex.has(hex) || planes.has(hex))) { if (selected === parkedReal.get(hex)) deselect(); parkedReal.delete(hex) }
  gateCache.at = 0
}
function buildGates() {
  const tpts = MAP.terminal.flatMap(f => f.p)
  const nearT = q => { let m = 1e9; for (const t of tpts) { const d = (t[0] - q[0]) ** 2 + (t[1] - q[1]) ** 2; if (d < m) m = d } return Math.sqrt(m) }
  MAP.stand.forEach((f, i) => {
    const p = f.p; if (p.length < 2) return
    const L = p.reduce((s, q, k) => k ? s + Math.hypot(q[0] - p[k - 1][0], q[1] - p[k - 1][1]) : 0, 0)
    if (L < 25) return
    const d0 = nearT(p[0]), d1 = nearT(p.at(-1))
    const nose = d0 < d1 ? p[0] : p.at(-1), tail = d0 < d1 ? p[1] : p.at(-2)
    const ref = (f.r || '').toUpperCase(), letter = /^[BCEFGHKLM]/.test(ref) ? ref[0] : null
    const atTerminal = Math.min(d0, d1) < 90 && letter
    const group = atTerminal ? letter : Math.min(d0, d1) > 300 ? 'cargo' : null
    if (!group) return
    const hdg = (Math.atan2(nose[0] - tail[0], nose[1] - tail[1]) * 180 / Math.PI + 360) % 360
    gates.push({ i, ref, group, nose, hdg, L })
  })
  // OpenStreetMap often maps one gate as several overlapping stand lines (e.g. C10 and C10A for different
  // aircraft sizes); keep one per spot, preferring the plain gate number and the longest line
  const score = g => (/[A-Z]$/.test(g.ref.slice(1)) ? 0 : 100) + g.L
  gates.sort((x, y) => score(y) - score(x))
  const kept = []
  for (const g of gates) if (!kept.some(k => Math.hypot(k.nose[0] - g.nose[0], k.nose[1] - g.nose[1]) < 22)) kept.push(g)
  gates = kept
}
// Jet bridges: one per terminal gate, anchored on the nearest terminal wall beside the nose.
function doorOf(x, y, hdg, shape) {
  const a = hdg * Math.PI / 180, fx = Math.sin(a), fy = Math.cos(a), lx = -Math.cos(a), ly = Math.sin(a)
  const L = shape.len / 2, back = Math.max(shape.body * 1.9, 5)
  return [x + fx * (L - back) + lx * (shape.body / 2 + .4), y + fy * (L - back) + ly * (shape.body / 2 + .4)]
}
function buildBridges() {
  const edges = []
  for (const f of MAP.terminal) for (let k = 1; k < f.p.length; k++) edges.push([f.p[k - 1], f.p[k]])
  const typical = shapeOf('B738')
  for (const g of gates) {
    if (g.group === 'cargo') continue
    const a = g.hdg * Math.PI / 180, L = typical.len / 2
    const cx = g.nose[0] - Math.sin(a) * (L + 6), cy = g.nose[1] - Math.cos(a) * (L + 6)
    const door = doorOf(cx, cy, g.hdg, typical)
    let best = null, bd = 75
    for (const [p, q] of edges) {
      const dx = q[0] - p[0], dy = q[1] - p[1], l2 = dx * dx + dy * dy || 1
      const t = clamp(((door[0] - p[0]) * dx + (door[1] - p[1]) * dy) / l2, 0, 1)
      const x = p[0] + dx * t, y = p[1] + dy * t, d = Math.hypot(x - door[0], y - door[1])
      if (d < bd) { bd = d; best = [x, y] }
    }
    if (!best || bd < 6 || bd > 48) continue
    // rest position: folded back alongside the nose, about half way out
    g.bridge = { anchor: best, rest: [best[0] + (door[0] - best[0]) * .5, best[1] + (door[1] - best[1]) * .5], cab: null }
  }
}
// current bridge positions, easing towards the parked plane's door (or back to rest)
let bridgeList = [], bridgeAt = 0
function bridges(t, occupants) {
  const dt = Math.min(1, (t - (bridgeAt || t)) / 1000); bridgeAt = t
  bridgeList = []
  for (const g of gates) {
    const b = g.bridge; if (!b) continue
    const occ = occupants.get(g.i)
    let target = b.rest, h = 3.2
    if (occ) {
      const d = doorOf(occ.dx, occ.dy, occ.dh, occ.shape)
      if (Math.hypot(d[0] - b.anchor[0], d[1] - b.anchor[1]) < 55) { target = d; h = WIDE.has(occ.shape.cls) ? 5.2 : occ.shape.cls === 'erj' || occ.shape.cls === 'crj' ? 2.2 : 3.4 }
    }
    if (!b.cab) { b.cab = [...target]; b.h = h }
    const k = 1 - Math.exp(-dt * 1.2)                       // bridges drive slowly
    b.cab[0] += (target[0] - b.cab[0]) * k; b.cab[1] += (target[1] - b.cab[1]) * k; b.h += (h - b.h) * k
    bridgeList.push({ ax: b.anchor[0], ay: b.anchor[1], cx: b.cab[0], cy: b.cab[1], h: b.h, docked: !!occ && target !== b.rest })
  }
  return bridgeList
}
// ---- pushback: straight back off the stand, swing 90° onto the taxilane, tug unhooks ----
const PUSH_BACK = 100, PUSH_TURN = 95, PUSH_DONE = 260     // seconds
const ease = k => k * k * (3 - 2 * k)
function pushPose(pu, t) {
  const e = (t - pu.t0) / 1000
  const a0 = pu.hdg * Math.PI / 180, f = [Math.sin(a0), Math.cos(a0)]
  if (e <= 0) return { x: pu.base[0], y: pu.base[1], h: pu.hdg, e, moving: false }
  const back = 52 * ease(Math.min(1, e / PUSH_BACK))
  let x = pu.base[0] - f[0] * back, y = pu.base[1] - f[1] * back, h = pu.hdg
  if (e > PUSH_BACK) {
    // tail swings round a 30 m radius while the plane keeps rolling backwards
    const k = ease(Math.min(1, (e - PUSH_BACK) / PUSH_TURN)), ang = k * Math.PI / 2 * pu.side, rad = 30
    const r = [Math.cos(a0) * pu.side, -Math.sin(a0) * pu.side]          // side the tail swings towards
    const c = [x + r[0] * rad, y + r[1] * rad]                            // turn centre
    const v = [-r[0] * rad, -r[1] * rad], ca = Math.cos(ang), sa = Math.sin(ang)   // rotating this way keeps it rolling backwards
    x = c[0] + v[0] * ca - v[1] * sa; y = c[1] + v[0] * sa + v[1] * ca
    h = (pu.hdg - ang * 180 / Math.PI + 360) % 360
  }
  return { x, y, h, e, moving: e < PUSH_BACK + PUSH_TURN }
}
function updatePushes(t) {
  for (const p of gateCache.list) if (p.push) {
    const q = pushPose(p.push, t)
    p.dx = q.x; p.dy = q.y; p.dh = q.h
    p.pushing = q.e > 0; p.pushMoving = q.moving
    p.phaseText = q.e > 0 ? (q.moving ? `Pushing back from gate ${p.gate}` : `Pushed back, starting engines`) : p.phaseText
  }
}
function gateOccupants(t) {
  const m = new Map()
  for (const p of gatePlanes(t)) if (p.gateIdx >= 0 && !p.pushing) m.set(p.gateIdx, p)
  for (const p of planes.values()) if (p.ground && p.gs < 2) for (const g of gates) {
    if (!g.bridge) continue
    const a = g.hdg * Math.PI / 180
    if (Math.hypot(p.dx - (g.nose[0] - Math.sin(a) * 25), p.dy - (g.nose[1] - Math.cos(a) * 25)) < 40) m.set(g.i, p)
  }
  return m
}
function drawBridges2D(list) {
  if (cam.s < 0.25) return
  worldTransform()
  ctx.lineCap = 'butt'
  for (const b of list) {
    ctx.strokeStyle = '#59606a'; ctx.lineWidth = 4.2
    ctx.beginPath(); ctx.moveTo(b.ax, b.ay); ctx.lineTo(b.cx, b.cy); ctx.stroke()
    ctx.strokeStyle = '#cfd4d9'; ctx.lineWidth = 3
    ctx.beginPath(); ctx.moveTo(b.ax, b.ay); ctx.lineTo(b.cx, b.cy); ctx.stroke()
    ctx.fillStyle = '#9aa1a9'; ctx.beginPath(); ctx.arc(b.ax, b.ay, 2.4, 0, 7); ctx.fill()
    ctx.fillStyle = '#59606a'; ctx.fillRect(b.cx - 2.2, b.cy - 2.2, 4.4, 4.4)
  }
  screenTransform()
}
const hash = (a, b) => { let h = (a * 374761393 + b * 668265263) >>> 0; h = ((h ^ (h >>> 13)) * 1274126177) >>> 0; return ((h ^ (h >>> 16)) >>> 0) / 4294967296 }
let gateCache = { at: 0, list: [] }
const footprint = p => Math.max(p.shape.len, p.shape.span) / 2 * .78
function overlaps(list, x, y, shape) {
  const r = Math.max(shape.len, shape.span) / 2 * .78
  return list.some(q => Math.hypot(q.dx - x, q.dy - y) < r + footprint(q))
}
function gatePlanes(t) { return prof('gatePlanes', () => gatePlanes_(t)) }
function gatePlanes_(t) {
  if (t - gateCache.at < 1000) return gateCache.list
  const hr = +chicago(t, { hour: 'numeric', hour12: false }) % 24
  const occ = hr >= 23 || hr < 6 ? .85 : hr >= 6 && hr < 9 ? .55 : .68
  const live = [...planes.values()].filter(p => p.ground)
  const prev = new Map(gateCache.list.filter(g => g.scenery).map(g => [g.hex, g]))
  if (selected && selected.scenery) prev.set(selected.hex, selected)
  const list = [...parkedReal.values()]
  const taken = new Set(list.map(p => p.gateIdx))
  const useSched = schedCovers(t)
  for (const g of gates) {
    if (taken.has(g.i)) continue
    if (useSched && g.group !== 'cargo') {
      const gf = gateFlight(g.ref, t)
      if (!gf) continue
      const f = gf.arr || gf.dep, icao = icaoOfIata(f.al)
      const mix = GATE_MIX[g.group].filter(m => m[0] === icao || (PARENTS[m[0]] || []).includes(f.al)).filter(([, ty]) => g.L > 62 || !WIDE.has(shapeOf(ty).cls))
      const ty = mix.length ? mix[Math.floor(hash(g.i, f.id) * mix.length)][1] : g.L > 70 && g.group === 'M' ? 'B789' : 'B738'
      const shape = shapeOf(ty), [x, y] = gateSpot(g, shape)
      // departure time reached: the plane pushes back, then leaves the gate
      const pushT = gf.dep && !gf.arr ? flightTime(gf.dep) : null
      if (pushT && t - pushT > PUSH_DONE) continue
      if (live.some(p => Math.hypot(p.x - x, p.y - y) < 45) || overlaps(list, x, y, shape)) continue
      const hex = 'sched' + g.i + ':' + f.id
      const old = prev.get(hex)
      const plane = old || { hex, scenery: true, sched: gf, gate: g.ref, gateIdx: g.i, concourse: g.group, flight: '', airline: icao || '', type: ty,
        liv: icao ? AIRLINES[icao] : GENERIC, shape, dx: x, dy: y, x, y, dh: g.hdg, track: g.hdg, dalt: 0, alt: 0, ground: true, gs: 0, vs: 0, phase: 'parked', hist: [], log: [] }
      if (pushT && !plane.push) plane.push = { t0: pushT, base: [x, y], hdg: g.hdg, side: hash(g.i, 7) > .5 ? 1 : -1 }
      list.push(plane)
      continue
    }
    const slot = Math.floor((t / 60000 + g.i * 37) / (g.group === 'cargo' ? 240 : 55))   // each gate turns over on its own clock
    if (hash(g.i, slot) > (g.group === 'cargo' ? .3 : occ)) continue
    // pick an airline/type that fits the stand
    const mix = GATE_MIX[g.group].filter(([, ty]) => (g.L > 62) || !WIDE.has(shapeOf(ty).cls))
    const pool = mix.length ? mix : GATE_MIX[g.group]
    let total = pool.reduce((s, m) => s + m[2], 0), pickN = hash(g.i + 999, slot) * total, choice = pool[0]
    for (const m of pool) { if ((pickN -= m[2]) < 0) { choice = m; break } }
    const shape = shapeOf(choice[1]), L = shape.len / 2
    const a = g.hdg * Math.PI / 180, x = g.nose[0] - Math.sin(a) * (L + 6), y = g.nose[1] - Math.cos(a) * (L + 6)
    if (live.some(p => Math.hypot(p.x - x, p.y - y) < 45) || overlaps(list, x, y, shape)) continue   // a real plane is here, or no room
    const hex = 'gate' + g.i + ':' + slot
    const old = prev.get(hex)
    list.push(old || { hex, scenery: true, gate: g.ref, gateIdx: g.i, concourse: g.group, flight: '', airline: choice[0], type: choice[1], liv: AIRLINES[choice[0]], shape,
      dx: x, dy: y, x, y, dh: g.hdg, track: g.hdg, dalt: 0, alt: 0, ground: true, gs: 0, vs: 0, phase: 'parked', hist: [], log: [] })
  }
  gateCache = { at: t, list }
  return list
}

// handy for debugging from the console
window.tinyord = { planes, routeOf, schedRecord, trains: () => trainsNow, select, show, towerLog, runwayEvents, cam, goal, v3: () => v3, gatePlanes: () => gatePlanes(now()), parkedReal,
  // test-only: park a row of aircraft types side by side (used to check the 3D models)
  gallery(types, x0, y0, gap = 80, hdg = 0) {
    types.forEach(([type, al], i) => {
      const shape = shapeOf(type), x = x0 + i * gap, y = y0
      parkedReal.set('gal' + i, { hex: 'gal' + i, flight: '', reg: '', type, shape, liv: AIRLINES[al] || GENERIC, airline: al, x, y, dx: x, dy: y, dh: hdg, track: hdg,
        alt: 0, dalt: 0, vs: 0, gs: 0, ground: true, phase: 'parked', parkedReal: true, gateIdx: -1, hist: [], log: [] })
    }); gateCache.at = 0
  },
  testPush: p => { p.push = { t0: now(), base: [p.dx, p.dy], hdg: p.dh, side: 1 } } }
