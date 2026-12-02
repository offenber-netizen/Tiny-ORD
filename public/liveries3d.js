// Airline liveries for the 3D aircraft, painted on canvases: a fuselage wrap and tail art per airline, plus
// engine and winglet colours. Fan renditions of each carrier's current scheme.
//
// Fuselage wrap coordinates: u runs round the body (0 belly, .5 crown), v runs nose (0) to tail (1).
// h = -cos(2πu) is height on the body: -1 belly, 0 window line, 1 crown.
import * as THREE from 'three'

const W = 512, H = 2048, T = 512
const hex = c => [parseInt(c.slice(1, 3), 16), parseInt(c.slice(3, 5), 16), parseInt(c.slice(5, 7), 16)]
const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]
const smooth = (e0, e1, x) => { const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0))); return t * t * (3 - 2 * t) }

// ---- paint schemes: body(h, v) returns a colour; title, logo, tail art, engines and winglets ----
const S = {
  UAL: { // white over Rhapsody-blue belly, the blue rising into the tail cone
    body: (h, v) => h < -.36 + smooth(.8, 1, v) * .9 ? '#1b3d8f' : '#ffffff',
    title: 'UNITED', font: '800 #px Figtree', tc: '#0b1f4a', spacing: .18, tail: 'unitedGlobe', eng: '#1b3d8f', tip: '#1b3d8f' },
  AAL: { // polished silver, flight symbol forward, flag tail
    body: (h, v) => h < -.55 ? '#aab1b8' : mix(hex('#d6dbe0'), hex('#bfc5cb'), (1 - h) / 2),
    title: 'American', font: '600 #px Figtree', tc: '#36495a', logo: 'flightSymbol', tail: 'aaFlag', eng: '#c5cad0', tip: '#0b3f8c' },
  DAL: { // white over deep blue belly with a thin red line between
    body: (h, v) => { const b = -.32 + smooth(.75, 1, v) * .25; return h < b ? '#0b1f41' : h < b + .035 ? '#c8102e' : '#ffffff' },
    title: 'DELTA', font: '800 #px Figtree', tc: '#0b1f41', spacing: .12, logo: 'widget', tail: 'deltaWidget', eng: '#cfd4d9', tip: '#c8102e' },
  SWA: { // Heart: bold blue body, red and yellow sweeping along the belly
    body: (h, v) => h < -.78 ? '#c8102e' : h < -.6 ? '#ffbf27' : h < -.5 ? '#c8102e' : '#304cb2',
    title: 'Southwest', font: '700 #px Figtree', tc: '#ffffff', logo: 'heart', tail: 'swaTail', eng: '#304cb2', tip: '#304cb2' },
  NKS: { body: () => '#ffe600', title: 'spirit', font: '800 #px Figtree', tc: '#111111', tail: 'spiritTail', eng: '#ffe600', tip: '#111111' },
  FFT: { // white with a green belly and green titles
    body: (h, v) => h < -.42 + smooth(.7, 1, v) * .6 ? '#0f7a3d' : '#ffffff',
    title: 'FRONTIER', font: '800 #px Figtree', tc: '#0f7a3d', spacing: .1, tail: 'frontierTail', eng: '#0f7a3d', tip: '#0f7a3d' },
  JBU: { body: (h, v) => h < -.38 ? '#0c2b5e' : '#ffffff', title: 'jetBlue', font: '700 #px Figtree', tc: '#0c2b5e', tail: 'jetblueTail', eng: '#0c2b5e', tip: '#2b6fd6' },
  ASA: { body: (h, v) => h < -.62 ? '#01426a' : '#ffffff', title: 'Alaska', font: 'italic 600 #px Georgia, serif', tc: '#01426a', tail: 'alaskaTail', eng: '#01426a', tip: '#48c3b1' },
  ACA: { body: (h, v) => h < -.36 ? '#1a1a1a' : '#ffffff', title: 'AIR CANADA', font: '700 #px Figtree', tc: '#111111', spacing: .1, tail: 'mapleTail', eng: '#1a1a1a', tip: '#1a1a1a' },
  DLH: { body: () => '#ffffff', title: 'Lufthansa', font: '600 #px Georgia, serif', tc: '#05164d', tail: 'craneTail', eng: '#05164d', tip: '#05164d' },
  BAW: { // white over midnight blue with the red speedwing between
    body: (h, v) => h < -.3 ? '#0b2a62' : h < -.26 ? '#c8102e' : '#ffffff',
    title: 'BRITISH AIRWAYS', font: '600 #px Georgia, serif', tc: '#0b2a62', spacing: .06, tail: 'unionTail', eng: '#0b2a62', tip: '#0b2a62' },
  UAE: { body: () => '#ffffff', title: 'Emirates', font: '600 #px Georgia, serif', tc: '#b8954b', tail: 'uaeFlag', eng: '#d8c08a', tip: '#c8102e' },
  QTR: { body: (h, v) => h < -.7 ? '#d9dadb' : '#f4f4f4', title: 'QATAR', font: '700 #px Figtree', tc: '#5c0632', spacing: .14, tail: 'solidTail', eng: '#5c0632', tip: '#5c0632' },
  KLM: { body: (h, v) => h < -.25 ? '#ffffff' : h < -.19 ? '#00a1de' : '#00a1de', title: 'KLM', font: '800 #px Figtree', tc: '#ffffff', tail: 'klmTail', eng: '#00a1de', tip: '#00a1de' },
  AFR: { body: () => '#ffffff', title: 'AIRFRANCE', font: '700 #px Figtree', tc: '#002157', spacing: .08, tail: 'frenchTail', eng: '#ffffff', tip: '#002157' },
  ANA: { body: (h, v) => h < -.2 ? '#ffffff' : h < -.14 ? '#13448f' : '#ffffff', title: 'ANA', font: '800 #px Figtree', tc: '#13448f', spacing: .1, tail: 'anaTail', eng: '#13448f', tip: '#00a1e4' },
  JAL: { body: () => '#ffffff', title: 'JAPAN AIRLINES', font: '600 #px Figtree', tc: '#222222', spacing: .06, tail: 'craneCircle', eng: '#d0d4d8', tip: '#cc0000' },
  KAL: { body: (h, v) => h < -.35 ? '#d9dde1' : '#8fc9ec', title: 'KOREAN AIR', font: '700 #px Figtree', tc: '#00256c', spacing: .06, tail: 'taegeuk', eng: '#d9dde1', tip: '#8fc9ec' },
  FDX: { // Express: white body, purple crown forward, purple tail with an orange band
    body: (h, v) => h > .5 - smooth(0, .6, v) * .2 && v < .65 ? '#4d148c' : '#ffffff',
    title: 'FedEx', font: '800 #px Figtree', tc: '#4d148c', title2: ['Ex', '#ff6600'], tail: 'fedexTail', eng: '#d8dce0', tip: '#4d148c' },
  UPS: { body: (h, v) => h > -.15 ? '#5b3a1e' : '#e3ddd3', title: 'UPS', font: '800 #px Figtree', tc: '#ffb500', tail: 'upsShield', eng: '#5b3a1e', tip: '#5b3a1e' },
}
// regional partners fly the mainline scheme with their brand's title
const LIKE = { SKW: ['UAL', 'UNITED EXPRESS'], RPA: ['UAL', 'UNITED EXPRESS'], ASH: ['UAL', 'UNITED EXPRESS'], GJS: ['UAL', 'UNITED EXPRESS'],
  AWI: ['UAL', 'UNITED EXPRESS'], ENY: ['AAL', 'American Eagle'], JIA: ['AAL', 'American Eagle'], PDT: ['AAL', 'American Eagle'],
  EDV: ['DAL', 'DELTA CONNECTION'], JZA: ['ACA', 'AIR CANADA EXPRESS'], ROU: ['ACA', 'rouge'] }
function schemeFor(key, liv, name) {
  if (S[key]) return S[key]
  if (LIKE[key]) return { ...S[LIKE[key][0]], title: LIKE[key][1] }
  // anyone else: a clean scheme in their colours
  const white = /^#f/i.test(liv.body)
  return { body: (h, v) => liv.belly && h < -.4 ? liv.belly : liv.body, title: (name || '').replace(/ (Airlines|Air Lines|Airways)$/, '').toUpperCase(),
    font: '700 #px Figtree', tc: white ? liv.tail : '#ffffff', spacing: .06, tail: 'bandTail', eng: liv.eng || '#cfd4d9', tip: liv.tail }
}

// ---- forward fuselage logos (drawn upright in a local box, w×h px) ----
const LOGOS = {
  flightSymbol(g, s) { // stylised eagle-head mark: blue and red chevrons
    g.fillStyle = '#0b3f8c'; g.beginPath(); g.moveTo(-s, -s * .2); g.lineTo(0, -s); g.lineTo(s * .2, -s * .5); g.closePath(); g.fill()
    g.fillStyle = '#c30019'; g.beginPath(); g.moveTo(-s, s * .1); g.lineTo(s * .3, -s * .45); g.lineTo(s * .45, -s * .05); g.closePath(); g.fill()
    g.fillStyle = '#5aa0e6'; g.beginPath(); g.moveTo(-s * .6, s * .5); g.lineTo(s * .55, -s * .1); g.lineTo(s * .6, s * .3); g.closePath(); g.fill()
  },
  widget(g, s) { g.fillStyle = '#c8102e'; g.beginPath(); g.moveTo(0, -s); g.lineTo(s * .9, s * .6); g.lineTo(0, s * .25); g.closePath(); g.fill(); g.fillStyle = '#8a0d22'; g.beginPath(); g.moveTo(0, -s); g.lineTo(0, s * .25); g.lineTo(-s * .9, s * .6); g.closePath(); g.fill() },
  heart(g, s) { // red-yellow-blue heart
    const heartPath = k => { g.beginPath(); g.moveTo(0, s * .8 * k); g.bezierCurveTo(-s * 1.2 * k, -s * .1 * k, -s * .5 * k, -s * .95 * k, 0, -s * .35 * k); g.bezierCurveTo(s * .5 * k, -s * .95 * k, s * 1.2 * k, -s * .1 * k, 0, s * .8 * k); g.fill() }
    g.fillStyle = '#c8102e'; heartPath(1); g.fillStyle = '#ffbf27'; heartPath(.7); g.fillStyle = '#304cb2'; heartPath(.42)
  },
}

// ---- tail art: x front→back along the fin, y top→bottom ----
const TAILS = {
  unitedGlobe(g) {
    g.fillStyle = '#0b1f4a'; g.fillRect(0, 0, T, T)
    const cx = T * .62, cy = T * .4, r = T * .27
    g.save(); g.beginPath(); g.arc(cx, cy, r, 0, 7); g.clip()
    g.fillStyle = '#0d2a63'; g.fillRect(cx - r, cy - r, 2 * r, 2 * r)
    g.strokeStyle = '#ffffff'; g.lineWidth = T * .016
    for (let i = -3; i <= 3; i++) { g.beginPath(); g.ellipse(cx, cy, Math.abs(i) / 3 * r + .5, r, 0, 0, 7); g.stroke() }
    g.strokeStyle = '#6f9fe0'
    for (let i = -3; i <= 3; i++) { const yy = cy + i / 3.4 * r, w = Math.sqrt(Math.max(0, r * r - (yy - cy) ** 2)); g.beginPath(); g.moveTo(cx - w, yy); g.lineTo(cx + w, yy); g.stroke() }
    g.restore()
    g.strokeStyle = '#ffffff'; g.lineWidth = T * .012; g.beginPath(); g.arc(cx, cy, r, 0, 7); g.stroke()
  },
  aaFlag(g) {
    g.fillStyle = '#ffffff'; g.fillRect(0, 0, T, T)
    g.save(); g.transform(1, 0, .55, 1, 0, 0)
    for (let i = 0; i < 9; i++) { g.fillStyle = i % 2 ? '#ffffff' : '#c30019'; g.fillRect(T * .12 + i * T * .075, T * .38, T * .075, T) }
    g.fillStyle = '#0b3f8c'; g.fillRect(-T * .4, -T, T * 1.6, T * 1.38)
    g.fillStyle = '#5aa0e6'; g.fillRect(-T * .4, T * .33, T * 1.6, T * .05)
    g.restore()
  },
  deltaWidget(g) {
    const gr = g.createLinearGradient(0, 0, T * .35, T); gr.addColorStop(0, '#e01933'); gr.addColorStop(.55, '#b0142d'); gr.addColorStop(.56, '#0b1f41'); gr.addColorStop(1, '#0b1f41')
    g.fillStyle = gr; g.fillRect(0, 0, T, T)
    g.fillStyle = 'rgba(255,255,255,.12)'; g.beginPath(); g.moveTo(T * .25, T); g.lineTo(T, T * .1); g.lineTo(T, T * .3); g.closePath(); g.fill()
  },
  swaTail(g) {
    g.fillStyle = '#304cb2'; g.fillRect(0, 0, T, T)
    g.save(); g.transform(1, 0, .7, 1, 0, 0)
    g.fillStyle = '#c8102e'; g.fillRect(-T * .1, T * .55, T * 1.2, T * .14); g.fillStyle = '#ffbf27'; g.fillRect(-T * .1, T * .69, T * 1.2, T * .08)
    g.restore()
    g.fillStyle = '#ffffff'; g.font = `700 ${T * .09}px Figtree`; g.textAlign = 'center'; g.fillText('SOUTHWEST', T * .64, T * .42)
  },
  spiritTail(g) { g.fillStyle = '#ffe600'; g.fillRect(0, 0, T, T); g.fillStyle = '#111'; g.font = `800 ${T * .16}px Figtree`; g.textAlign = 'center'; g.fillText('spirit', T * .66, T * .45) },
  frontierTail(g) { g.fillStyle = '#0f7a3d'; g.fillRect(0, 0, T, T); g.fillStyle = '#1fa25a'; g.beginPath(); g.ellipse(T * .66, T * .4, T * .2, T * .25, 0, 0, 7); g.fill(); g.fillStyle = '#e9f6ee'; g.beginPath(); g.ellipse(T * .7, T * .36, T * .09, T * .12, 0, 0, 7); g.fill() },
  jetblueTail(g) {
    g.fillStyle = '#0c2b5e'; g.fillRect(0, 0, T, T)
    const n = 12, s = T / n
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { g.fillStyle = (x + y) % 3 === 0 ? '#2b6fd6' : (x * y) % 5 === 0 ? '#5fa0ff' : '#0c2b5e'; g.fillRect(x * s + 2, y * s + 2, s - 4, s - 4) }
  },
  alaskaTail(g) {
    g.fillStyle = '#01426a'; g.fillRect(0, 0, T, T)
    g.fillStyle = '#48c3b1'; g.save(); g.transform(1, 0, .5, 1, 0, 0); g.fillRect(-T * .3, T * .72, T * 1.4, T * .06); g.fillStyle = '#0aa1c8'; g.fillRect(-T * .3, T * .8, T * 1.4, T * .05); g.restore()
    g.fillStyle = '#f3e6cf'; g.beginPath(); g.ellipse(T * .64, T * .42, T * .14, T * .18, 0, 0, 7); g.fill()
    g.fillStyle = '#7a5134'; g.beginPath(); g.ellipse(T * .64, T * .42, T * .2, T * .25, 0, 0, 7); g.ellipse(T * .64, T * .43, T * .13, T * .17, 0, 0, 7, true); g.fill()
    g.fillStyle = '#01426a'; g.fillRect(T * .58, T * .4, T * .03, T * .02); g.fillRect(T * .67, T * .4, T * .03, T * .02)
  },
  mapleTail(g) {
    g.fillStyle = '#1a1a1a'; g.fillRect(0, 0, T, T)
    g.strokeStyle = '#d22630'; g.lineWidth = T * .035; g.beginPath(); g.arc(T * .64, T * .42, T * .2, 0, 7); g.stroke()
    // maple leaf
    const P = [[0, -1], [.12, -.72], [.32, -.82], [.26, -.45], [.62, -.6], [.55, -.42], [.84, -.28], [.6, -.06], [.66, .12], [.34, .06], [.36, .32], [.06, .22], [.06, .6], [-.06, .6], [-.06, .22], [-.36, .32], [-.34, .06], [-.66, .12], [-.6, -.06], [-.84, -.28], [-.55, -.42], [-.62, -.6], [-.26, -.45], [-.32, -.82], [-.12, -.72]]
    g.fillStyle = '#d22630'; g.beginPath(); P.forEach(([x, y], i) => (i ? g.lineTo : g.moveTo).call(g, T * .64 + x * T * .15, T * .44 + y * T * .15)); g.closePath(); g.fill()
  },
  craneTail(g) {
    g.fillStyle = '#05164d'; g.fillRect(0, 0, T, T)
    g.strokeStyle = '#ffffff'; g.lineWidth = T * .02; g.beginPath(); g.arc(T * .64, T * .42, T * .2, 0, 7); g.stroke()
    g.fillStyle = '#ffffff'; g.beginPath(); g.moveTo(T * .5, T * .5); g.quadraticCurveTo(T * .62, T * .3, T * .78, T * .28); g.lineTo(T * .66, T * .4); g.lineTo(T * .74, T * .52); g.quadraticCurveTo(T * .6, T * .46, T * .5, T * .5); g.fill()
  },
  craneCircle(g) { g.fillStyle = '#ffffff'; g.fillRect(0, 0, T, T); g.fillStyle = '#cc0000'; g.beginPath(); g.arc(T * .64, T * .42, T * .2, 0, 7); g.fill(); g.fillStyle = '#ffffff'; g.beginPath(); g.ellipse(T * .64, T * .42, T * .14, T * .05, -.5, 0, 7); g.fill() },
  unionTail(g) {
    g.fillStyle = '#0b2a62'; g.fillRect(0, 0, T, T)
    g.save(); g.translate(T * .62, T * .42); g.rotate(-.12)
    const w = T * .5, h = T * .5
    g.strokeStyle = '#ffffff'; g.lineWidth = T * .1; g.beginPath(); g.moveTo(-w, -h); g.lineTo(w, h); g.moveTo(w, -h); g.lineTo(-w, h); g.stroke()
    g.strokeStyle = '#c8102e'; g.lineWidth = T * .035; g.stroke()
    g.fillStyle = '#ffffff'; g.fillRect(-w, -T * .08, 2 * w, T * .16); g.fillRect(-T * .08, -h, T * .16, 2 * h)
    g.fillStyle = '#c8102e'; g.fillRect(-w, -T * .045, 2 * w, T * .09); g.fillRect(-T * .045, -h, T * .09, 2 * h)
    g.restore()
  },
  uaeFlag(g) { g.fillStyle = '#ffffff'; g.fillRect(0, 0, T, T); const c = ['#00732f', '#ffffff', '#000000']; c.forEach((col, i) => { g.fillStyle = col; g.save(); g.transform(1, 0, .6, 1, 0, 0); g.fillRect(T * (.1 + i * .12), 0, T * .12, T); g.restore() }); g.fillStyle = '#c8102e'; g.save(); g.transform(1, 0, .6, 1, 0, 0); g.fillRect(-T * .2, 0, T * .3, T); g.restore() },
  solidTail(g, liv) { g.fillStyle = liv.tail; g.fillRect(0, 0, T, T) },
  klmTail(g) { g.fillStyle = '#00a1de'; g.fillRect(0, 0, T, T); g.fillStyle = '#ffffff'; g.font = `800 ${T * .18}px Figtree`; g.textAlign = 'center'; g.fillText('KLM', T * .64, T * .5) },
  frenchTail(g) { g.fillStyle = '#ffffff'; g.fillRect(0, 0, T, T); g.save(); g.transform(1, 0, .6, 1, 0, 0); g.fillStyle = '#002157'; g.fillRect(T * .02, 0, T * .12, T); g.fillStyle = '#ed1c24'; g.fillRect(T * .18, 0, T * .06, T); g.restore() },
  anaTail(g) { g.fillStyle = '#ffffff'; g.fillRect(0, 0, T, T); g.fillStyle = '#13448f'; g.font = `800 ${T * .2}px Figtree`; g.textAlign = 'center'; g.fillText('ANA', T * .64, T * .5); g.fillStyle = '#00a1e4'; g.fillRect(T * .42, T * .55, T * .44, T * .03) },
  taegeuk(g) { g.fillStyle = '#ffffff'; g.fillRect(0, 0, T, T); const cx = T * .64, cy = T * .42, r = T * .18; g.fillStyle = '#c8102e'; g.beginPath(); g.arc(cx, cy, r, Math.PI, 0); g.fill(); g.fillStyle = '#00256c'; g.beginPath(); g.arc(cx, cy, r, 0, Math.PI); g.fill(); g.fillStyle = '#c8102e'; g.beginPath(); g.arc(cx - r / 2, cy, r / 2, 0, Math.PI); g.fill(); g.fillStyle = '#00256c'; g.beginPath(); g.arc(cx + r / 2, cy, r / 2, Math.PI, 0); g.fill() },
  fedexTail(g) { g.fillStyle = '#4d148c'; g.fillRect(0, 0, T, T); g.fillStyle = '#ff6600'; g.save(); g.transform(1, 0, .6, 1, 0, 0); g.fillRect(-T * .2, T * .7, T * 1.4, T * .1); g.restore() },
  upsShield(g) { g.fillStyle = '#5b3a1e'; g.fillRect(0, 0, T, T); g.fillStyle = '#ffb500'; g.beginPath(); g.moveTo(T * .48, T * .22); g.lineTo(T * .82, T * .22); g.lineTo(T * .82, T * .48); g.quadraticCurveTo(T * .82, T * .68, T * .65, T * .76); g.quadraticCurveTo(T * .48, T * .68, T * .48, T * .48); g.closePath(); g.fill(); g.fillStyle = '#5b3a1e'; g.font = `800 ${T * .11}px Figtree`; g.textAlign = 'center'; g.fillText('ups', T * .65, T * .52) },
  bandTail(g, liv) { g.fillStyle = liv.tail; g.fillRect(0, 0, T, T); if (liv.tail2) { g.save(); g.transform(1, 0, .55, 1, 0, 0); g.fillStyle = liv.tail2; g.fillRect(T * .18, 0, T * .14, T); g.restore() } },
}

const cache = new Map()
// o: { bw body width m, noseF nose fraction, wingS wing-root leading edge (fraction from the nose), wingC root chord fraction, deck2, hump }
export function liveryTextures(key, liv, name, fuseLenM, o = {}) {
  const bw = o.bw || 3.9, noseF = o.noseF || .11, L = fuseLenM
  const id = [key || 'x', liv.body, liv.tail, Math.round(L), bw.toFixed(1), o.deck2 ? 'd' : '', o.hump || '', o.fin ? o.fin.h.toFixed(1) : ''].join('|')
  if (cache.has(id)) return cache.get(id)
  const s = schemeFor(key, liv, name)

  // ---- fuselage wrap ----
  const c = document.createElement('canvas'); c.width = W; c.height = H
  const g = c.getContext('2d'), img = g.createImageData(W, H), d = img.data
  const colCache = new Map(), rgb = col => colCache.get(col) || colCache.set(col, typeof col === 'string' ? hex(col) : col).get(col)
  for (let y = 0; y < H; y++) {
    const v = 1 - (y + .5) / H
    for (let x = 0; x < W; x++) {
      const h = -Math.cos(2 * Math.PI * (x + .5) / W), col = rgb(s.body(h, v))
      // soft ambient falloff towards the belly, plus faint exhaust/grime streaks under the rear fuselage
      let k = .86 + .14 * Math.sqrt((h + 1) / 2)
      if (h < -.55 && v > .45) k *= 1 - .05 * smooth(.45, .8, v) * smooth(-.55, -.9, h)
      const i = (y * W + x) * 4
      d[i] = col[0] * k; d[i + 1] = col[1] * k; d[i + 2] = col[2] * k; d[i + 3] = 255
    }
  }
  g.putImageData(img, 0, 0)
  const uAt = h => Math.acos(-h) / (2 * Math.PI)                // right side; the left side is 1 - u
  const yAt = v => (1 - v) * H
  const pxV = H / L, pxU = W / (Math.PI * bw * 1.04)            // pixels per metre along and around the body
  const sides = u => [u * W, (1 - u) * W]
  const vM = m => m / L                                         // metres from the nose -> v
  const wide = bw > 4.6, regional = L < 34 && !wide

  // panel seams: circumferential joints and two longitudinal lap joints, barely there
  g.strokeStyle = 'rgba(0,0,0,.07)'; g.lineWidth = 1
  for (let m = noseF * L + 1.2; m < L * .93; m += wide ? 3.2 : 2.6) { g.beginPath(); g.moveTo(0, yAt(vM(m))); g.lineTo(W, yAt(vM(m))); g.stroke() }
  for (const h of [.62, -.38, -.8]) for (const x of sides(uAt(h))) { g.beginPath(); g.moveTo(x, yAt(noseF * .9)); g.lineTo(x, yAt(.94)); g.stroke() }

  // ---- door plan (metres from the nose) ----
  const cockpitEnd = noseF * L, wingS = (o.wingS ?? .42) * L, wingE = wingS + (o.wingC ?? .12) * L * .8
  const d1 = cockpitEnd + (wide ? 1.1 : .75), rear = L * (wide ? .8 : .785)
  const doors = [d1, rear], exits = []
  if (wide) { doors.push((d1 + wingS) / 2 + 1, wingE + 1.2); if (L > 62) doors.push((wingE + rear) / 2 + 2) }
  else if (L > 42) { doors.push(wingS - 2.2, wingE + 1.2) }
  else if (!regional) exits.push(wingS + .6, ...(L > 36 ? [wingS + 1.45] : []))
  const dW = wide ? 1.07 : .86, dH = wide ? 1.93 : 1.85
  const winH = .22, uWin = uAt(winH)

  // ---- cabin windows ----
  const pitch = wide ? .53 : .508, wl = wide ? .28 : .25, wh = wide ? .44 : .35
  const clear = m => doors.every(dm => Math.abs(m - dm) > dW / 2 + .32)
  const lit = []
  const winRow = (u, m0, m1, scale = 1) => {
    for (let m = m0; m < m1; m += pitch) {
      if (!clear(m)) continue
      const ww = wh * pxU * scale, hh = wl * pxV * scale
      for (const x of sides(u)) {
        const y = yAt(vM(m))
        const gr = g.createLinearGradient(x - ww / 2, 0, x + ww / 2, 0)
        gr.addColorStop(0, '#26313d'); gr.addColorStop(.5, '#0f151c'); gr.addColorStop(1, '#2a3642')
        g.fillStyle = 'rgba(0,0,0,.18)'; g.beginPath(); g.roundRect(x - ww / 2 - 1.2, y - hh / 2 - 1.2, ww + 2.4, hh + 2.4, Math.min(ww, hh) * .5); g.fill()
        g.fillStyle = gr; g.beginPath(); g.roundRect(x - ww / 2, y - hh / 2, ww, hh, Math.min(ww, hh) * .45); g.fill()
        lit.push([x, y, ww, hh])
      }
    }
  }
  winRow(uWin, d1 + dW / 2 + .5, rear - dW / 2 - .3)
  if (o.deck2) winRow(uAt(.8), d1 + 1, rear - 2)
  if (o.hump) winRow(uAt(.74), cockpitEnd + 1.2, o.hump * L - 1.2, .95)

  // ---- doors: thin seam, rounded corners, a porthole and a handle ----
  const doorAt = (m, w, h, u, porthole = true) => {
    for (const x of sides(u)) {
      const y = yAt(vM(m)), ww = h * pxU, hh = w * pxV
      g.strokeStyle = 'rgba(30,36,44,.55)'; g.lineWidth = 1.6
      g.beginPath(); g.roundRect(x - ww / 2, y - hh / 2, ww, hh, Math.min(ww, hh) * .22); g.stroke()
      g.strokeStyle = 'rgba(255,255,255,.25)'; g.lineWidth = 1
      g.beginPath(); g.roundRect(x - ww / 2 + 1.5, y - hh / 2 + 1.5, ww - 3, hh - 3, Math.min(ww, hh) * .2); g.stroke()
      if (porthole) { g.fillStyle = '#16202a'; g.beginPath(); g.ellipse(x + (uWin * W - u * W) * (x < W / 2 ? 1 : -1), y, .14 * pxU, .1 * pxV, 0, 0, 7); g.fill() }
      g.fillStyle = 'rgba(40,46,54,.6)'; g.fillRect(x - ww * .12, y + hh * .18 * (x < W / 2 ? 1 : -1) - 1, ww * .24, 2.2)
    }
  }
  for (const m of doors) doorAt(m, dW, dH, uAt(.12))
  for (const m of exits) doorAt(m, .52, .98, uWin, false)
  // cargo doors on the right side of the lower lobe
  const cargo = wide ? [[d1 + 4, 2.7, 1.75], [wingE + 3.2, 2.7, 1.75]] : regional ? [[rear - 2.6, .9, .85]] : [[d1 + 3.4, 1.25, 1.2], [wingE + 2, 1.25, 1.2]]
  for (const [m, w, h] of cargo) { const x = uAt(-.55) * W, y = yAt(vM(m)), ww = h * pxU, hh = w * pxV
    g.strokeStyle = 'rgba(30,36,44,.45)'; g.lineWidth = 1.4; g.beginPath(); g.roundRect(x - ww / 2, y - hh / 2, ww, hh, 4); g.stroke() }

  // ---- flight-deck windows: two windscreens either side of a centre post, then the side windows ----
  const kV = k => noseF * k
  const pane = (pts) => { for (const mir of [false, true]) {
    g.beginPath(); pts.forEach(([u, k], i) => { const x = (mir ? 1 - u : u) * W, y = yAt(kV(k)); i ? g.lineTo(x, y) : g.moveTo(x, y) }); g.closePath()
    const gr = g.createLinearGradient(0, yAt(kV(pts[0][1])), 0, yAt(kV(pts[2][1]))); gr.addColorStop(0, '#2b3a4a'); gr.addColorStop(1, '#0c1117')
    g.fillStyle = gr; g.fill(); g.strokeStyle = 'rgba(0,0,0,.55)'; g.lineWidth = 1.2; g.stroke() } }
  pane([[.492, .5], [.428, .55], [.422, .7], [.492, .66]])          // windscreen
  pane([[.418, .56], [.372, .63], [.368, .79], [.414, .72]])        // first side window
  pane([[.364, .65], [.338, .7], [.335, .86], [.36, .81]])          // second side window
  // a lighter radome cap on carriers that paint it
  if (s.radome) { g.fillStyle = s.radome; g.fillRect(0, yAt(kV(.16)), W, H - yAt(kV(.16))) }
  // titles: upright on both sides
  if (s.title) {
    const span = .34, size = Math.min(W * .1, (span * H) / Math.max(4, s.title.length) * (1.25 - (s.spacing || 0)))
    g.font = s.font.replace('#', size.toFixed(0)); g.fillStyle = s.tc; g.textBaseline = 'middle'; g.textAlign = 'center'
    if ('letterSpacing' in g) g.letterSpacing = `${(s.spacing || 0) * size}px`
    const uT = uAt(.58)
    for (const [u, rot] of [[uT, -Math.PI / 2], [1 - uT, Math.PI / 2]]) {
      g.save(); g.translate(u * W, yAt(.3)); g.rotate(rot); g.scale(-1, -1); g.fillText(s.title, 0, 0)
      if (s.title2) { const w = g.measureText(s.title).width; g.fillStyle = s.title2[1]; g.textAlign = 'left'; g.fillText(s.title2[0], w / 2 - g.measureText(s.title2[0]).width, 0) }
      g.restore()
    }
    if ('letterSpacing' in g) g.letterSpacing = '0px'
  }
  if (s.logo && LOGOS[s.logo]) for (const [u, rot] of [[uAt(.55), -Math.PI / 2], [1 - uAt(.55), Math.PI / 2]]) {
    g.save(); g.translate(u * W, yAt(.1)); g.rotate(rot); g.scale(-1, -1); LOGOS[s.logo](g, W * .045); g.restore()
  }
  const fuse = new THREE.CanvasTexture(c); fuse.colorSpace = THREE.SRGBColorSpace; fuse.anisotropy = 8
  // night: warm cabin light through the windows (a quarter-size emissive map)
  const gc = document.createElement('canvas'); gc.width = W / 4; gc.height = H / 4
  const gg = gc.getContext('2d'); gg.fillStyle = '#000'; gg.fillRect(0, 0, gc.width, gc.height); gg.fillStyle = '#ffd9a0'
  for (const [x, y, ww, hh] of lit) gg.fillRect((x - ww * .4) / 4, (y - hh * .4) / 4, ww * .8 / 4, hh * .8 / 4)
  const glow = new THREE.CanvasTexture(gc); glow.colorSpace = THREE.SRGBColorSpace

  // ---- tail ----
  const tc = document.createElement('canvas'); tc.width = tc.height = T
  const t = tc.getContext('2d');
  (TAILS[s.tail] || TAILS.bandTail)(t, liv)
  if (o.fin) {   // rudder hinge line and its trim-tab break, following the fin's sweep and taper
    const { rootC, tipC, h, sweep } = o.fin, zMax = Math.max(rootC, sweep * h + tipC)
    const at = (f, e) => [(sweep * h * e + (rootC + (tipC - rootC) * e) * f) / zMax * T, (1 - e) * T]
    t.strokeStyle = 'rgba(0,0,0,.28)'; t.lineWidth = 2.5
    t.beginPath(); t.moveTo(...at(.7, .03)); t.lineTo(...at(.7, .97)); t.stroke()
    t.beginPath(); t.moveTo(...at(.7, .5)); t.lineTo(...at(1, .5)); t.stroke()
  }
  const tail = new THREE.CanvasTexture(tc); tail.colorSpace = THREE.SRGBColorSpace; tail.anisotropy = 8

  const out = { fuse, glow, fin: tail, top: '#ffffff', eng: s.eng, tip: s.tip }
  cache.set(id, out)
  return out
}

// Wing and stabiliser skin, greyscale (tinted by the wing colour). u = span fraction root→tip;
// v = .5 at the leading edge, running to 0 at the trailing edge on top and to 1 underneath.
let wingTex = null
export function wingTexture() {
  if (wingTex) return wingTex
  const S = 1024, c = document.createElement('canvas'); c.width = c.height = S
  const g = c.getContext('2d')
  const X = e => e * S, Y = v => (1 - v) * S                       // canvas y is flipped against uv v
  const top = x => Y(.5 - .5 * x), bot = x => Y(.5 + .5 * x)       // chord fraction x → canvas y
  g.fillStyle = '#f1f3f5'; g.fillRect(0, Y(.5), S, S / 2)             // upper skin
  g.fillStyle = '#d9dde1'; g.fillRect(0, 0, S, Y(.5))                 // lower skin
  const rect = (e0, e1, y0, y1, fill, stroke = 'rgba(40,46,54,.45)') => {
    if (fill) { g.fillStyle = fill; g.fillRect(X(e0), Math.min(y0, y1), X(e1) - X(e0), Math.abs(y1 - y0)) }
    g.strokeStyle = stroke; g.lineWidth = 2; g.strokeRect(X(e0), Math.min(y0, y1), X(e1) - X(e0), Math.abs(y1 - y0))
  }
  for (const [f, k] of [[top, 1], [bot, 0]]) {
    // leading-edge slats: bare-metal sheen, split into segments
    const segs = [0, .12, .3, .48, .66, .84, .97]
    for (let i = 0; i < segs.length - 1; i++) rect(segs[i] + .004, segs[i + 1], f(0), f(.12), k ? '#dfe3e7' : '#cfd4d9', 'rgba(40,46,54,.35)')
    // trailing edge: inboard flap, outboard flap, aileron
    rect(.03, .3, f(.76), f(1), k ? '#e6e9ec' : '#cdd2d7'); rect(.3, .72, f(.78), f(1), k ? '#e6e9ec' : '#cdd2d7'); rect(.74, .95, f(.8), f(1), k ? '#e3e6ea' : '#cbd0d5')
    // tabs and hinge lines
    for (const e of [.17, .5, .62, .85]) { g.strokeStyle = 'rgba(40,46,54,.3)'; g.beginPath(); g.moveTo(X(e), f(.76)); g.lineTo(X(e), f(1)); g.stroke() }
    if (k) {
      // spoiler panels ahead of the flaps
      for (let e = .1; e < .7; e += .1) rect(e + .006, e + .1, f(.64), f(.76), '#e9ecef', 'rgba(40,46,54,.38)')
      // fuel access panels along the wing box and the no-step walkway near the root
      g.strokeStyle = 'rgba(40,46,54,.22)'; g.lineWidth = 1.5
      for (let e = .08; e < .9; e += .085) { g.beginPath(); g.ellipse(X(e), f(.42), 6, 9, 0, 0, 7); g.stroke() }
      g.strokeStyle = 'rgba(20,24,28,.5)'; g.lineWidth = 2.5
      g.strokeRect(X(.02), f(.58), X(.2), f(.22) - f(.58))
      g.fillStyle = 'rgba(20,24,28,.18)'; g.fillRect(X(.02), Math.min(f(.22), f(.58)), X(.2), Math.abs(f(.58) - f(.22)))
    } else {
      // flap-track canoe seams on the underside
      g.strokeStyle = 'rgba(40,46,54,.25)'; g.lineWidth = 2
      for (const e of [.22, .45, .68]) { g.beginPath(); g.moveTo(X(e), f(.5)); g.lineTo(X(e), f(1)); g.stroke() }
    }
    // spanwise stringer seams
    g.strokeStyle = 'rgba(40,46,54,.08)'; g.lineWidth = 1
    for (const x of [.22, .35, .5]) { g.beginPath(); g.moveTo(0, f(x)); g.lineTo(S, f(x)); g.stroke() }
  }
  wingTex = new THREE.CanvasTexture(c); wingTex.colorSpace = THREE.SRGBColorSpace; wingTex.anisotropy = 8
  return wingTex
}
