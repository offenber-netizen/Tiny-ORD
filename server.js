// Tiny ORD server: serves the static site and relays live aircraft near O'Hare.
// No dependencies. Run: node server.js  (PORT env optional, default 8080)
const http = require('http')
const zlib = require('zlib')
const fs = require('fs')
const path = require('path')

const PORT = process.env.PORT || 8080
const ORD = { lat: 41.9786, lon: -87.9048 }
const FEED = `https://opendata.adsb.fi/api/v2/lat/${ORD.lat}/lon/${ORD.lon}/dist/25`
const PUBLIC = path.join(__dirname, 'public')
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.txt': 'text/plain; charset=utf-8', '.xml': 'application/xml' }
const gzCache = new Map()

let cache = { at: 0, body: null }, inflight = null
const lastSeen = new Map(), parked = new Map()
async function live() {
  if (cache.body && Date.now() - cache.at < 2000) return cache.body
  if (!inflight) inflight = (async () => {
    try {
      const r = await fetch(FEED, { headers: { 'user-agent': 'tiny-ord/1.0' } })
      if (!r.ok) throw new Error('feed ' + r.status)
      const d = await r.json()
      const aircraft = (d.aircraft || d.ac || []).filter(a => a.lat != null).map(a => ({
        hex: a.hex, flight: (a.flight || '').trim(), reg: a.r || '', type: a.t || '', desc: a.desc || '',
        op: a.ownOp || '', year: a.year || '', lat: a.lat, lon: a.lon,
        alt: a.alt_baro === 'ground' ? 0 : (a.alt_baro ?? a.alt_geom ?? 0), ground: a.alt_baro === 'ground',
        gs: a.gs || 0, track: a.track ?? a.true_heading ?? 0, vs: a.baro_rate ?? a.geom_rate ?? 0,
        squawk: a.squawk || '', cat: a.category || '', seen: a.seen_pos ?? a.seen ?? 0,
      }))
      // Planes that taxied in and went quiet at a gate: transponders are switched off once parked, so keep
      // their last known identity and spot for a while, so the page can still show who is at each gate.
      const t = Date.now(), live = new Set(aircraft.map(a => a.hex))
      for (const a of aircraft) lastSeen.set(a.hex, { a, t })
      for (const [hex, s] of lastSeen) {
        if (live.has(hex)) { parked.delete(hex); continue }
        const near = Math.hypot((s.a.lat - ORD.lat) * 111, (s.a.lon - ORD.lon) * 83) < 5
        if (s.a.ground && s.a.gs < 6 && near && t - s.t > 30e3) parked.set(hex, { ...s.a, parkedAt: s.t })
        if (t - s.t > 30 * 60e3) lastSeen.delete(hex)
      }
      for (const [hex, p] of parked) if (t - p.parkedAt > 90 * 60e3) parked.delete(hex)
      cache = { at: t, body: JSON.stringify({ now: t, aircraft, parked: [...parked.values()] }) }
    } catch (e) {
      console.error(e.message)
      if (!cache.body) cache = { at: Date.now(), body: JSON.stringify({ now: Date.now(), aircraft: [], error: true }) }
    } finally { inflight = null }
    return cache.body
  })()
  return inflight
}

// Small cached JSON fetcher for the slower-moving feeds.
const memo = new Map()
async function cached(key, ttl, url) {
  const hit = memo.get(key)
  if (hit && Date.now() - hit.at < ttl) return hit.body
  try {
    const r = await fetch(url, { headers: { 'user-agent': 'tiny-ord/1.0' } })
    const body = r.ok ? await r.text() : (r.status === 404 ? 'null' : null)
    if (body == null) throw new Error(url + ' ' + r.status)
    memo.set(key, { at: Date.now(), body })
    if (memo.size > 5000) memo.delete(memo.keys().next().value)
    return body
  } catch (e) { console.error(e.message); return hit ? hit.body : 'null' }
}

// Optional: live routes from FlightAware AeroAPI (FLIGHTAWARE_KEY). Looked up only for the plane someone opens,
// cached per flight, and capped per day (FA_DAILY, default 150) so a free personal account stays within its credit.
const FA_KEY = process.env.FLIGHTAWARE_KEY, FA_DAILY = +process.env.FA_DAILY || 150
const faMemo = new Map(); let faDay = '', faCount = 0
async function flightAware(cs) {
  if (!FA_KEY) return 'null'
  const hit = faMemo.get(cs)
  if (hit && Date.now() - hit.at < 20 * 60e3) return hit.body
  const day = new Date().toISOString().slice(0, 10); if (day !== faDay) { faDay = day; faCount = 0 }
  if (faCount >= FA_DAILY) return hit ? hit.body : 'null'
  faCount++
  try {
    const r = await fetch(`https://aeroapi.flightaware.com/aeroapi/flights/${encodeURIComponent(cs)}?ident_type=designator&max_pages=1`, { headers: { 'x-apikey': FA_KEY, accept: 'application/json' } })
    if (!r.ok) throw new Error('flightaware ' + r.status)
    const d = await r.json(), ap = a => a && { iata_code: a.code_iata || a.code_icao || a.code, icao_code: a.code_icao, municipality: a.city, name: a.name }
    const t = v => v ? Date.parse(v) : null
    const flights = (d.flights || []).filter(f => !f.cancelled).slice(0, 6).map(f => ({
      from: ap(f.origin), to: ap(f.destination), status: f.status,
      out: t(f.actual_out || f.estimated_out || f.scheduled_out), off: t(f.actual_off), on: t(f.actual_on), in: t(f.actual_in || f.estimated_in || f.scheduled_in),
    }))
    const body = JSON.stringify({ flights })
    faMemo.set(cs, { at: Date.now(), body }); if (faMemo.size > 2000) faMemo.delete(faMemo.keys().next().value)
    return body
  } catch (e) { console.error(e.message); return hit ? hit.body : 'null' }
}

// Gate assignments from O'Hare's own flight information service (the data behind flychicago.com's boards).
// It returns a whole operating day at a time, so fetch every 10 minutes and keep a rolling store, newest wins.
const FW = 'https://prod-flightwarehousewebservice.flychicago.com/FlightWarehouseService.svc/getflightlist'
const flights = new Map()
let gatesAt = 0, gatesBody = null, gatesBusy = null
const msOf = v => { const m = /\((\d+)/.exec(v || ''); return m ? +m[1] : null }
async function refreshGates() {
  const day = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Chicago' })
  for (const kind of ['Departures', 'Arrivals']) {
    try {
      const r = await fetch(`${FW}/${kind}/ord/${day}/0/23`, { headers: { 'user-agent': 'tiny-ord/1.0' } })
      if (!r.ok) throw new Error('gates ' + r.status)
      for (const f of await r.json()) {
        const dep = kind === 'Departures'
        flights.set(f.FlightHistoryId, {
          id: f.FlightHistoryId, t: dep ? 'd' : 'a', al: f.AirlineCode, an: f.AirlineName, n: f.FlightNumber,
          gate: (dep ? f.DepartureGate : f.ArrivalGate) || '', term: (dep ? f.DepartureTerminal : f.ArrivalTerminal) || '',
          code: dep ? f.AirportDestinationCode : f.AirportOriginCode, city: dep ? f.AirportDestinationCity : f.AirportOriginCity,
          sch: msOf(dep ? f.DepartureDateTimeScheduled : f.ArrivalDateTimeScheduled),
          est: msOf(dep ? f.DepartureDateTimeEstimatedGate : f.ArrivalDateTimeEstimatedGate),
          act: msOf(dep ? (f.DepartureDateTimeActualGate || f.DepartureDateTimeActual) : f.ArrivalDateTimeActualGate),
          status: f.Status, remarks: f.Remarks, cs: (f.CodeShareFlightNumbers || []).map(c => c.AirlineCodeFlightNumber),
        })
      }
    } catch (e) { console.error(e.message) }
  }
  const now = Date.now()
  for (const [id, f] of flights) if (!f.sch || f.sch < now - 6 * 3600e3) flights.delete(id)
  const list = [...flights.values()].filter(f => f.sch < now + 14 * 3600e3)   // gateless flights too: they still give the true route
  gatesBody = zlib.gzipSync(JSON.stringify({ now, flights: list }))
  gatesAt = now
}
async function gates() {
  if (!gatesBody || Date.now() - gatesAt > 10 * 60e3) { gatesBusy ||= refreshGates().finally(() => { gatesBusy = null }); if (!gatesBody) await gatesBusy }
  return gatesBody
}

// ---------------------------------------------------------------------------------------------------------
// Event watcher: keeps polling the feed on its own (whenever the server is awake), spots go-arounds and
// records each one's track so it can be replayed later. Events are kept in DATA_DIR/events.json.
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, 'data')
const EV_FILE = path.join(DATA_DIR, 'events.json')
const ELEV = 672                       // field elevation, ft
const KX = 111320 * Math.cos(ORD.lat * Math.PI / 180), KY = 110574
const RWYS = JSON.parse(fs.readFileSync(path.join(PUBLIC, 'ord-sim.json'))).runways.map(r => {
  const dx = r.b[0] - r.a[0], dy = r.b[1] - r.a[1], len = Math.hypot(dx, dy)
  return { ...r, len, ux: dx / len, uy: dy / len }
})
const angDiff = (a, b) => ((a - b + 540) % 360) - 180
let events = []
try { events = JSON.parse(fs.readFileSync(EV_FILE, 'utf8')) } catch {}
let saveT = null
function saveEvents() {
  clearTimeout(saveT)
  saveT = setTimeout(() => { try { fs.mkdirSync(DATA_DIR, { recursive: true }); fs.writeFileSync(EV_FILE + '.tmp', JSON.stringify(events)); fs.renameSync(EV_FILE + '.tmp', EV_FILE) } catch (e) { console.error('save events', e.message) } }, 2000)
}
// runway end a plane is lined up with and descending towards (or just over), if any
function onFinal(x, y, track, altFt) {
  let best = null
  for (const r of RWYS) for (const atA of [true, false]) {
    const hdg = atA ? r.hdg : (r.hdg + 180) % 360
    if (Math.abs(angDiff(track, hdg)) > 20) continue
    const thr = atA ? r.a : r.b, ux = atA ? r.ux : -r.ux, uy = atA ? r.uy : -r.uy
    const al = (x - thr[0]) * ux + (y - thr[1]) * uy, cr = Math.abs(-(x - thr[0]) * uy + (y - thr[1]) * ux)
    if (al < -12000 || al > r.len) continue
    if (cr > 220 + Math.max(0, -al) * .06) continue
    if (altFt - ELEV > 2500) continue
    if (!best || cr < best.cr) best = { id: atA ? r.ids[0] : r.ids[1], al, cr }
  }
  return best
}
const tracks = new Map()                // hex -> { hist: [[t,x,y,altFt,gs,track,vs,ground]], app, groundAt }
function watch(aircraft, t) {
  const seen = new Set()
  for (const a of aircraft) {
    seen.add(a.hex)
    const x = (a.lon - ORD.lon) * KX, y = (a.lat - ORD.lat) * KY
    let s = tracks.get(a.hex)
    if (!s) tracks.set(a.hex, s = { hist: [], app: null, groundAt: 0 })
    const ground = a.ground || (a.alt < 75 && a.gs < 60)
    s.hist.push([t, Math.round(x), Math.round(y), Math.round(a.alt), Math.round(a.gs), Math.round(a.track), Math.round(a.vs), ground ? 1 : 0])
    while (s.hist.length && t - s.hist[0][0] > 12 * 60e3) s.hist.shift()
    Object.assign(s, { flight: a.flight, reg: a.reg, type: a.type, seenAt: t })
    // keep recording events that are still in progress
    for (const ev of events) if (ev.hex === a.hex && ev.open && t < ev.t + 6 * 60e3) ev.track.push(s.hist.at(-1))
    if (ground) { s.groundAt = t; s.app = null; continue }
    const f = onFinal(x, y, a.track, a.alt)
    // arming: a descending (or level) approach below 1,500 ft above the field, not a fresh departure
    if (f && a.alt - ELEV < 1500 && a.vs < 250 && t - s.groundAt > 4 * 60e3) {
      if (!s.app || s.app.id !== f.id) s.app = { id: f.id, minAlt: a.alt, at: t }
      s.app.minAlt = Math.min(s.app.minAlt, a.alt); s.app.at = t
    }
    // trigger: climbing well above the lowest point without having touched down
    if (s.app && t - s.app.at < 4 * 60e3 && a.alt > s.app.minAlt + 400 && a.vs > 400) {
      const ev = { id: `${t.toString(36)}-${a.hex}`, kind: 'goaround', t, hex: a.hex, flight: a.flight, reg: a.reg, type: a.type,
        rwy: s.app.id, lowAgl: Math.max(0, Math.round(s.app.minAlt - ELEV)), track: s.hist.slice(), open: true }
      events.unshift(ev); if (events.length > 300) events.length = 300
      console.log('go-around', a.flight || a.hex, s.app.id, ev.lowAgl + ' ft AGL')
      s.app = null; saveEvents()
    }
    if (s.app && t - s.app.at > 4 * 60e3) s.app = null
  }
  for (const ev of events) if (ev.open && t > ev.t + 6 * 60e3) { ev.open = false; saveEvents() }
  for (const [hex, s] of tracks) if (!seen.has(hex) && t - s.seenAt > 10 * 60e3) tracks.delete(hex)
}
setInterval(async () => {
  try { const d = JSON.parse(await live()); if (!d.error && d.now !== watch.last) { watch.last = d.now; watch(d.aircraft, d.now) } } catch (e) { console.error('watch', e.message) }
}, 4000)
const watchSince = Date.now()
if (process.env.TINYORD_TEST) module.exports = { watch, events, RWYS, KX, KY, ORD }
const eventSummary = ev => ({ id: ev.id, kind: ev.kind, t: ev.t, hex: ev.hex, flight: ev.flight, reg: ev.reg, type: ev.type, rwy: ev.rwy, lowAgl: ev.lowAgl, open: !!ev.open })

// Optional: real CTA Blue Line positions with a free Train Tracker key (CTA_KEY). Without it the page estimates trains from the timetable.
const CTA_KEY = process.env.CTA_KEY

http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x')
  const json = body => { res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' }); res.end(body) }
  if (url.pathname === '/api/weather') return json(await cached('wx', 5 * 60e3, 'https://aviationweather.gov/api/data/metar?ids=KORD&format=json&hours=1'))
  if (url.pathname === '/api/gates') {
    const body = await gates()
    res.writeHead(200, { 'content-type': 'application/json', 'content-encoding': 'gzip', 'cache-control': 'no-store' })
    return res.end(body)
  }
  if (url.pathname === '/api/taf') return json(await cached('taf', 30 * 60e3, 'https://aviationweather.gov/api/data/taf?ids=KORD&format=json'))
  let m
  if ((m = url.pathname.match(/^\/api\/flight\/([A-Z0-9]{2,8})$/i))) return json(await flightAware(m[1].toUpperCase()))
  if ((m = url.pathname.match(/^\/api\/route\/([A-Z0-9]{2,8})$/i))) return json(await cached('r' + m[1], 6 * 3600e3, `https://api.adsbdb.com/v0/callsign/${m[1].toUpperCase()}`))
  if ((m = url.pathname.match(/^\/api\/aircraft\/([0-9a-f]{6})$/i))) return json(await cached('a' + m[1], 24 * 3600e3, `https://api.adsbdb.com/v0/aircraft/${m[1].toLowerCase()}`))
  if (url.pathname === '/api/cta') {
    if (!CTA_KEY) return json('null')
    return json(await cached('cta', 15e3, `https://lapi.transitchicago.com/api/1.0/ttpositions.aspx?key=${CTA_KEY}&rt=blue&outputType=JSON`))
  }
  if (url.pathname === '/api/events') return json(JSON.stringify({ now: Date.now(), since: watchSince, events: events.map(eventSummary) }))
  if ((m = url.pathname.match(/^\/api\/events\/([a-z0-9-]{6,40})$/))) { const ev = events.find(e => e.id === m[1]); return json(ev ? JSON.stringify(ev) : 'null') }
  if (url.pathname === '/api/live') {
    res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' })
    return res.end(await live())
  }
  let p = path.normalize(decodeURIComponent(url.pathname)).replace(/^(\.\.[/\\])+/, '')
  if (p.endsWith('/')) p += 'index.html'
  const file = path.join(PUBLIC, p)
  if (!file.startsWith(PUBLIC)) { res.writeHead(403); return res.end() }
  fs.readFile(file, (err, buf) => {
    if (err) { res.writeHead(404); return res.end('not found') }
    // always revalidate, so a new deploy reaches everyone on their next load
    const type = TYPES[path.extname(file)] || 'application/octet-stream'
    const head = { 'content-type': type, 'cache-control': 'no-cache', 'vary': 'accept-encoding' }
    if (buf.length > 1024 && /json|javascript|text|svg|xml/.test(type) && /\bgzip\b/.test(req.headers['accept-encoding'] || '')) {
      let z = gzCache.get(file)
      if (!z || z.len !== buf.length || !z.src.equals(buf)) { z = { len: buf.length, src: buf, gz: zlib.gzipSync(buf, { level: 9 }) }; gzCache.set(file, z) }
      head['content-encoding'] = 'gzip'; res.writeHead(200, head); return res.end(z.gz)
    }
    res.writeHead(200, head)
    res.end(buf)
  })
}).listen(PORT, () => console.log(`Tiny ORD on http://localhost:${PORT}`))
