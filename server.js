// Tiny ORD server: serves the static site and relays live aircraft near O'Hare.
// No dependencies. Run: node server.js  (PORT env optional, default 8080)
const http = require('http')
const fs = require('fs')
const path = require('path')

const PORT = process.env.PORT || 8080
const ORD = { lat: 41.9786, lon: -87.9048 }
const FEED = `https://opendata.adsb.fi/api/v2/lat/${ORD.lat}/lon/${ORD.lon}/dist/25`
const PUBLIC = path.join(__dirname, 'public')
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml', '.webp': 'image/webp' }

let cache = { at: 0, body: null }, inflight = null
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
      cache = { at: Date.now(), body: JSON.stringify({ now: Date.now(), aircraft }) }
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

// Optional: real CTA Blue Line positions with a free Train Tracker key (CTA_KEY). Without it the page estimates trains from the timetable.
const CTA_KEY = process.env.CTA_KEY

http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x')
  const json = body => { res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' }); res.end(body) }
  if (url.pathname === '/api/weather') return json(await cached('wx', 5 * 60e3, 'https://aviationweather.gov/api/data/metar?ids=KORD&format=json&hours=1'))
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
    res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream' })
    res.end(buf)
  })
}).listen(PORT, () => console.log(`Tiny ORD on http://localhost:${PORT}`))
