// Painted liveries for the 3D aircraft: a fuselage wrap (cheatlines, belly, windows, doors, titles) and tail art.
// Original artwork in each airline's colours, drawn on canvases once per airline and reused by every plane.
import * as THREE from 'three'

// h runs from -1 (belly) through 0 (side, window line) to 1 (crown)
const STYLES = {
  UAL: { top: '#ffffff', belly: '#1e3d8f', split: -.42, bands: [[-.42, -.37, '#c9a46a']], title: 'UNITED', tc: '#0b2a66', tail: 'globe' },
  AAL: { top: '#dde1e5', belly: '#cbd0d5', split: -.6, bands: [], title: 'American', tc: '#36495a', tail: 'flag', serif: true },
  ENY: { like: 'AAL', title: 'American Eagle' }, JIA: { like: 'AAL', title: 'American Eagle' }, PDT: { like: 'AAL', title: 'American Eagle' },
  SKW: { like: 'UAL', title: 'UNITED EXPRESS' }, RPA: { like: 'UAL', title: 'UNITED EXPRESS' }, ASH: { like: 'UAL', title: 'UNITED EXPRESS' },
  GJS: { like: 'UAL', title: 'UNITED EXPRESS' }, AWI: { like: 'UAL', title: 'UNITED EXPRESS' },
  DAL: { top: '#ffffff', belly: '#0b2a55', split: -.45, bands: [[-.45, -.38, '#c01933']], title: 'DELTA', tc: '#0b2a55', tail: 'delta' },
  EDV: { like: 'DAL', title: 'DELTA CONNECTION' },
  SWA: { top: '#304cb2', belly: '#e31837', split: -.55, bands: [[-.55, -.42, '#ffbf27']], title: 'Southwest', tc: '#ffffff', tail: 'southwest' },
  NKS: { top: '#ffe600', belly: '#ffe600', split: -2, bands: [], title: 'spirit', tc: '#111111', tail: 'solid' },
  FFT: { top: '#ffffff', belly: '#ffffff', split: -2, bands: [[-.3, -.22, '#0f7a3d']], title: 'FRONTIER', tc: '#0f7a3d', tail: 'solid' },
  JBU: { top: '#ffffff', belly: '#0c2b5e', split: -.5, bands: [], title: 'jetBlue', tc: '#0c2b5e', tail: 'dots' },
  ASA: { top: '#ffffff', belly: '#ffffff', split: -2, bands: [[-.32, -.26, '#48c3b1'], [-.26, -.2, '#01426a']], title: 'Alaska', tc: '#01426a', tail: 'band', serif: true },
  ACA: { top: '#ffffff', belly: '#1b1b1b', split: -.55, bands: [], title: 'AIR CANADA', tc: '#111111', tail: 'leaf' },
  JZA: { like: 'ACA', title: 'AIR CANADA EXPRESS' },
  FDX: { top: '#ffffff', belly: '#ffffff', split: -2, crown: ['#4d148c', .55], bands: [], title: 'FedEx', tc: '#4d148c', tail: 'band' },
  UPS: { top: '#5b3a1e', belly: '#e6e1d8', split: -.2, bands: [], title: 'UPS', tc: '#ffb500', tail: 'shield' },
  KLM: { top: '#00a1de', belly: '#ffffff', split: -.4, bands: [], title: 'KLM', tc: '#ffffff', tail: 'solid' },
  BAW: { top: '#ffffff', belly: '#0b2a62', split: -.5, bands: [[-.5, -.44, '#d0112b']], title: 'BRITISH AIRWAYS', tc: '#0b2a62', tail: 'band', serif: true },
  KAL: { top: '#8fc9ec', belly: '#d9dde1', split: -.3, bands: [], title: 'KOREAN AIR', tc: '#00256c', tail: 'roundel' },
  JAL: { top: '#ffffff', belly: '#ffffff', split: -2, bands: [], title: 'JAPAN AIRLINES', tc: '#cc0000', tail: 'roundel' },
  UAE: { top: '#ffffff', belly: '#ffffff', split: -2, bands: [], title: 'Emirates', tc: '#c9a24b', tail: 'flagband', serif: true },
  QTR: { top: '#ffffff', belly: '#ffffff', split: -2, bands: [], title: 'QATAR', tc: '#5c0632', tail: 'solid' },
  DLH: { top: '#ffffff', belly: '#ffffff', split: -2, bands: [], title: 'Lufthansa', tc: '#05164d', tail: 'roundel', serif: true },
  ETD: { top: '#eee3cf', belly: '#eee3cf', split: -2, bands: [], title: 'ETIHAD', tc: '#8a6a32', tail: 'solid' },
}
function style(key, liv, name) {
  let s = STYLES[key]
  if (s && s.like) s = { ...STYLES[s.like], ...s }
  if (!s) {
    const white = /^#f/i.test(liv.body)
    s = { top: liv.body, belly: liv.belly || (white ? '#ffffff' : liv.body), split: liv.belly ? -.45 : -2,
      bands: liv.stripe ? [[-.3, -.22, liv.stripe]] : [], title: (name || '').replace(/ (Airlines|Air Lines|Airways)$/, '').toUpperCase(),
      tc: white ? liv.tail : '#ffffff', tail: liv.tail2 ? 'band' : 'solid' }
  }
  return s
}

const cache = new Map()
export function liveryTextures(key, liv, name, fuseLenM) {
  const id = (key || 'x') + liv.body + liv.tail + Math.round(fuseLenM / 8)
  if (cache.has(id)) return cache.get(id)
  const s = style(key, liv, name)
  // ---- fuselage wrap: x = around (u), y = along the body, nose at the bottom of the canvas ----
  const W = 256, H = 1024, c = document.createElement('canvas'); c.width = W; c.height = H
  const g = c.getContext('2d')
  const hOf = x => -Math.cos(2 * Math.PI * (x + .5) / W)
  for (let x = 0; x < W; x++) {
    const h = hOf(x)
    let col = h < s.split ? s.belly : s.top
    for (const [a, b, bc] of s.bands) if (h >= a && h < b) col = bc
    if (s.crown && h > s.crown[1]) col = s.crown[0]
    g.fillStyle = col; g.fillRect(x, 0, 1, H)
  }
  // soft shading so the tube reads as round
  const sh = g.createLinearGradient(0, 0, W, 0)
  sh.addColorStop(0, 'rgba(0,0,0,.10)'); sh.addColorStop(.25, 'rgba(0,0,0,0)'); sh.addColorStop(.5, 'rgba(255,255,255,.06)'); sh.addColorStop(.75, 'rgba(0,0,0,0)'); sh.addColorStop(1, 'rgba(0,0,0,.10)')
  g.fillStyle = sh; g.fillRect(0, 0, W, H)
  // window rows, doors, both sides
  const uWin = Math.acos(-.28) / (2 * Math.PI), pxPerM = H / fuseLenM
  const step = Math.max(5, .55 * pxPerM)
  for (const u of [uWin, 1 - uWin]) {
    const x = u * W
    g.fillStyle = 'rgba(25,35,48,.92)'
    for (let y = H * .1; y < H * .9; y += step) {
      if (Math.abs(y - H * .82) < step * 1.5 || Math.abs(y - H * .45) < step) continue   // door and overwing gaps
      g.beginPath(); g.roundRect(x - 2.6, y, 5.2, Math.max(2.5, step * .5), 2); g.fill()
    }
    g.strokeStyle = 'rgba(90,100,110,.55)'; g.lineWidth = 1.2
    for (const fy of [.84, .13]) g.strokeRect(x - 5, H * fy, 10, Math.max(10, 1.9 * pxPerM))
  }
  // titles along both sides, reading nose-first on each side
  if (s.title) {
    const size = Math.min(54, Math.max(20, H * .5 / Math.max(5, s.title.length) * 1.15))
    g.font = `${s.serif ? '600' : '800'} ${size}px ${s.serif ? 'Georgia, serif' : 'Figtree, "Helvetica Neue", Arial, sans-serif'}`
    g.fillStyle = s.tc; g.textBaseline = 'middle'
    const uT = Math.acos(-.62) / (2 * Math.PI)
    // u runs round the body with θ and the wrap is never mirrored; each side gets its own quarter turn so the
    // lettering stands upright (verified from both sides)
    for (const [u, rot] of [[uT, -Math.PI / 2], [1 - uT, Math.PI / 2]]) {
      g.save(); g.translate(u * W, H * .62); g.rotate(rot); g.scale(-1, -1); g.textAlign = 'center'; g.fillText(s.title, 0, 0); g.restore()
    }
  }
  const fuse = new THREE.CanvasTexture(c); fuse.colorSpace = THREE.SRGBColorSpace; fuse.anisotropy = 4

  // ---- tail art: x = front→back along the fin, y = top→bottom ----
  const T = 256, tc = document.createElement('canvas'); tc.width = tc.height = T
  const t = tc.getContext('2d'), main = liv.tail, accent = liv.tail2 || '#ffffff'
  t.fillStyle = main; t.fillRect(0, 0, T, T)
  const art = s.tail
  if (art === 'globe') {
    t.fillStyle = '#0a2a66'; t.fillRect(0, 0, T, T)
    const cx = T * .66, cy = T * .42, r = T * .3
    t.strokeStyle = '#ffffff'; t.lineWidth = T * .025
    for (let i = -2; i <= 2; i++) { t.beginPath(); t.ellipse(cx, cy, Math.abs(i) * r * .3 + 1, r, 0, 0, 7); t.stroke() }
    for (let i = -2; i <= 2; i++) { t.beginPath(); t.ellipse(cx, cy + i * r * .36, r * Math.sqrt(1 - (i * .36) ** 2), r * .07, 0, 0, 7); t.stroke() }
  } else if (art === 'flag') {
    t.fillStyle = '#ffffff'; t.fillRect(0, 0, T, T)
    for (let i = 0; i < 7; i++) { t.fillStyle = i % 2 ? '#ffffff' : '#c30019'; t.save(); t.translate(T * .1, 0); t.transform(1, 0, .45, 1, 0, 0); t.fillRect(T * .35 + i * T * .09, 0, T * .09, T); t.restore() }
    t.fillStyle = '#0b3f8c'; t.save(); t.transform(1, 0, .45, 1, 0, 0); t.fillRect(-T * .2, 0, T * .62, T * .45); t.restore()
    t.fillStyle = '#5aa0e6'; t.save(); t.transform(1, 0, .45, 1, 0, 0); t.fillRect(-T * .2, T * .45, T * .62, T * .1); t.restore()
  } else if (art === 'delta') {
    const gr = t.createLinearGradient(0, 0, T * .4, T); gr.addColorStop(0, '#e01933'); gr.addColorStop(.6, '#9b1028'); gr.addColorStop(1, '#0b2a55')
    t.fillStyle = gr; t.fillRect(0, 0, T, T)
  } else if (art === 'southwest') {
    t.fillStyle = '#304cb2'; t.fillRect(0, 0, T, T)
    t.save(); t.transform(1, 0, .6, 1, 0, 0)
    t.fillStyle = '#e31837'; t.fillRect(T * .1, 0, T * .22, T); t.fillStyle = '#ffbf27'; t.fillRect(T * .32, 0, T * .12, T); t.restore()
  } else if (art === 'dots') {
    for (let y = 0; y < T; y += T / 10) for (let x = 0; x < T; x += T / 10) { t.fillStyle = (x + y) % (T / 5) ? '#2b6fd6' : '#5fa0ff'; t.fillRect(x + 2, y + 2, T / 10 - 4, T / 10 - 4) }
  } else if (art === 'leaf') {
    t.fillStyle = '#111111'; t.fillRect(0, 0, T, T)
    t.strokeStyle = '#d22630'; t.lineWidth = T * .05; t.beginPath(); t.arc(T * .66, T * .42, T * .2, 0, 7); t.stroke()
    t.fillStyle = '#d22630'; t.beginPath(); t.moveTo(T * .66, T * .27); t.lineTo(T * .76, T * .5); t.lineTo(T * .56, T * .5); t.closePath(); t.fill()
  } else if (art === 'roundel') {
    t.fillStyle = main; t.fillRect(0, 0, T, T)
    t.fillStyle = accent; t.beginPath(); t.arc(T * .66, T * .42, T * .2, 0, 7); t.fill()
    t.fillStyle = main; t.beginPath(); t.arc(T * .66, T * .42, T * .12, 0, 7); t.fill()
  } else if (art === 'shield') {
    t.fillStyle = '#3b2314'; t.fillRect(0, 0, T, T)
    t.fillStyle = '#ffb500'; t.beginPath(); t.moveTo(T * .5, T * .2); t.lineTo(T * .82, T * .2); t.lineTo(T * .82, T * .5); t.quadraticCurveTo(T * .82, T * .7, T * .66, T * .78); t.quadraticCurveTo(T * .5, T * .7, T * .5, T * .5); t.closePath(); t.fill()
  } else if (art === 'band' || art === 'flagband') {
    t.save(); t.transform(1, 0, .55, 1, 0, 0); t.fillStyle = accent; t.fillRect(T * .25, 0, T * .16, T); t.restore()
  }
  // a little sheen
  const gl = t.createLinearGradient(0, 0, T, 0); gl.addColorStop(0, 'rgba(255,255,255,.10)'); gl.addColorStop(1, 'rgba(0,0,0,.08)')
  t.fillStyle = gl; t.fillRect(0, 0, T, T)
  const fin = new THREE.CanvasTexture(tc); fin.colorSpace = THREE.SRGBColorSpace; fin.anisotropy = 4
  const out = { fuse, fin, top: s.top }
  cache.set(id, out)
  return out
}
