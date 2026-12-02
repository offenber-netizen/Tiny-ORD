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
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml', '.webp': 'image/webp' }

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
  const list = [...flights.values()].filter(f => f.gate && f.sch < now + 14 * 3600e3)
  gatesBody = zlib.gzipSync(JSON.stringify({ now, flights: list }))
  gatesAt = now
}
async function gates() {
  if (!gatesBody || Date.now() - gatesAt > 10 * 60e3) { gatesBusy ||= refreshGates().finally(() => { gatesBusy = null }); if (!gatesBody) await gatesBusy }
  return gatesBody
}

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
  if ((m = url.pathname.match(/^\/api\/route\/([A-Z0-9]{2,8})$/i))) return json(await cached('r' + m[1], 6 * 3600e3, `https://api.adsbdb.com/v0/callsign/${m[1].toUpperCase()}`))
  if ((m = url.pathname.match(/^\/api\/aircraft\/([0-9a-f]{6})$/i))) return json(await cached('a' + m[1], 24 * 3600e3, `https://api.adsbdb.com/v0/aircraft/${m[1].toLowerCase()}`))
  if (url.pathname === '/api/cta') {
    if (!CTA_KEY) return json('null')
    return json(await cached('cta', 15e3, `https://lapi.transitchicago.com/api/1.0/ttpositions.aspx?key=${CTA_KEY}&rt=blue&outputType=JSON`))
  }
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
    res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream', 'cache-control': 'no-cache' })
    res.end(buf)
  })
}).listen(PORT, () => console.log(`Tiny ORD on http://localhost:${PORT}`))
