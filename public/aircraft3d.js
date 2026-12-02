// Lofted 3D airliners: a smooth fuselage swept through elliptical cross-sections, airfoil-section wings and
// tail surfaces, shaped nacelles and landing gear. Model space: nose towards -z, up +y, right wing +x, metres.
import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

const smooth = t => t * t * (3 - 2 * t)

// ---- fuselage ----------------------------------------------------------------------------------
// UVs: u runs around the body (0 = belly, 0.5 = crown), v runs nose (0) to tail (1), matching the livery painter.
function fuselage(len, R, y0) {
  const N = 28, rings = []
  const noseF = Math.min(.2, 2.3 * R / len), tailF = .3
  const stations = []
  for (let i = 0; i <= 14; i++) stations.push(noseF * (1 - Math.cos(i / 14 * Math.PI / 2)))
  for (let i = 1; i <= 10; i++) stations.push(noseF + (1 - tailF - noseF) * i / 10)
  for (let i = 1; i <= 14; i++) stations.push(1 - tailF + tailF * i / 14)
  for (const s of stations) {
    let r = R, yc = 0
    if (s < noseF) { const k = s / noseF; r = R * Math.pow(1 - (1 - k) ** 2, .5); yc = -R * .16 * (1 - k) ** 2 }
    if (s > 1 - tailF) { const k = (s - (1 - tailF)) / tailF; r = R * (1 - .86 * Math.pow(k, 1.25)); yc = R * .62 * Math.pow(k, 1.5) }
    rings.push({ s, r: Math.max(r, .02), yc })
  }
  const pos = [], uv = [], idx = []
  for (const ring of rings) for (let j = 0; j <= N; j++) {
    const th = j / N * Math.PI * 2
    pos.push(Math.sin(th) * ring.r, y0 + ring.yc - Math.cos(th) * ring.r * 1.04, -len / 2 + ring.s * len)
    uv.push(j / N, ring.s)
  }
  for (let i = 0; i < rings.length - 1; i++) for (let j = 0; j < N; j++) {
    const a = i * (N + 1) + j, b = a + 1, c = a + N + 1, d = c + 1
    idx.push(a, b, c, b, d, c)          // counter-clockwise seen from outside, so the outer skin faces out
  }
  // close the tail
  const tip = pos.length / 3, last = rings.at(-1)
  pos.push(0, y0 + last.yc, len / 2); uv.push(.5, 1)
  for (let j = 0; j < N; j++) idx.push((rings.length - 1) * (N + 1) + j, (rings.length - 1) * (N + 1) + j + 1, tip)
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  g.setIndex(idx); g.computeVertexNormals()
  return { geo: g, rAt: s => { const k = rings.findIndex(r => r.s >= s); return rings[Math.max(0, k)] } }
}

// ---- lifting surfaces ---------------------------------------------------------------------------
// NACA-style symmetric section, closed loop from trailing edge over the top and back underneath.
const XS = [1, .9, .75, .6, .45, .3, .2, .12, .06, .025, .008, 0]
const yt = (x, t) => 5 * t * (.2969 * Math.sqrt(x) - .126 * x - .3516 * x * x + .2843 * x ** 3 - .1036 * x ** 4)
const PROFILE = [...XS.map(x => [x, 1]), ...XS.slice(0, -1).reverse().map(x => [x, -1])]
// sections: [{ o: [x,y,z] leading edge, c: chord, t: thickness ratio, cd: chord direction, td: thickness direction }]
function loft(sections, mirror) {
  const P = PROFILE.length, pos = [], idx = []
  for (const s of sections) for (const [x, sg] of PROFILE) {
    const h = yt(x, s.t) * s.c * sg
    pos.push(s.o[0] + s.cd[0] * x * s.c + s.td[0] * h, s.o[1] + s.cd[1] * x * s.c + s.td[1] * h, s.o[2] + s.cd[2] * x * s.c + s.td[2] * h)
  }
  for (let i = 0; i < sections.length - 1; i++) for (let j = 0; j < P - 1; j++) {
    const a = i * P + j, b = a + 1, c = a + P, d = c + 1
    idx.push(a, b, c, b, d, c)
  }
  // cap the outer end
  const base = (sections.length - 1) * P
  for (let j = 1; j < P - 2; j++) idx.push(base, base + j, base + j + 1)
  let g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx)
  if (mirror) { g.scale(-1, 1, 1); const ix = g.index.array; for (let i = 0; i < ix.length; i += 3) { const t = ix[i]; ix[i] = ix[i + 1]; ix[i + 1] = t } }
  g = g.toNonIndexed(); g.computeVertexNormals()
  return g
}
// wing pair from root/kink/tip planform; returns geometry already mirrored
function wingPair({ rootX, span, y, z, rootC, tipC, sweep, dihedral, t, winglet }) {
  const half = []
  const stations = [0, .33, 1]
  for (const e of stations) {
    const c = rootC + (tipC - rootC) * (e < .33 ? e / .33 * .45 : .45 + (e - .33) / .67 * .55) * 1
    const x = rootX + (span - rootX) * e
    half.push({ o: [x, y + dihedral * (x - rootX), z + sweep * (x - rootX)], c, t: t * (1 - e * .3), cd: [0, 0, 1], td: [0, 1, 0] })
  }
  const wingG = mergeGeometries([loft(half, false), loft(half, true)])
  if (!winglet) return wingG
  const tip = half.at(-1), h = winglet
  const wl = [{ ...tip, t: .09 },
    { o: [tip.o[0] + h * .25, tip.o[1] + h * .35, tip.o[2] + h * .25], c: tip.c * .8, t: .09, cd: [0, 0, 1], td: [Math.SQRT1_2, Math.SQRT1_2, 0] },
    { o: [tip.o[0] + h * .38, tip.o[1] + h, tip.o[2] + h * .75], c: tip.c * .45, t: .09, cd: [0, 0, 1], td: [1, 0, 0] }]
  wingG.winglets = mergeGeometries([loft(wl, false), loft(wl, true)])
  return wingG
}
function fin({ y, z, rootC, tipC, h, sweep, t }) {
  const secs = [0, 1].map(e => ({ o: [0, y + h * e, z + sweep * h * e], c: rootC + (tipC - rootC) * e, t, cd: [0, 0, 1], td: [1, 0, 0] }))
  const g = mergeGeometries([loft(secs, false), loft(secs, true)])
  // planar UVs on the fin for the tail art: u front→back, v bottom→top
  g.computeBoundingBox(); const bb = g.boundingBox, p = g.attributes.position, uv = []
  for (let i = 0; i < p.count; i++) uv.push((p.getZ(i) - bb.min.z) / (bb.max.z - bb.min.z), (p.getY(i) - bb.min.y) / (bb.max.y - bb.min.y))
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  return g
}
function nacelle(r, l, x, y, z) {
  const prof = [[r * .78, 0], [r * .97, l * .05], [r, l * .2], [r * .98, l * .55], [r * .84, l * .85], [r * .62, l], [r * .3, l * 1.12], [0.01, l * 1.18]]
  const g = new THREE.LatheGeometry(prof.map(([a, b]) => new THREE.Vector2(a, b)), 18).rotateX(Math.PI / 2).translate(x, y, z)
  const intake = new THREE.CircleGeometry(r * .8, 18).rotateY(Math.PI).translate(x, y, z + .02)
  return { shell: g.toNonIndexed(), intake: intake.toNonIndexed() }
}

// ---- assemble ----------------------------------------------------------------------------------
const cache = new Map()
export function buildAircraft(sh) {
  if (cache.has(sh.cls)) return cache.get(sh.cls)
  const { len, span, body: bw, mount, sweep: sw, eng } = sh
  const R = bw / 2, y0 = R + (mount === 'wing' ? 1.6 : 1.1)   // fuselage centre height when sitting on the gear
  const out = { L: len / 2, S: span / 2, bw, y0 }
  if (mount === 'rotor' || mount === 'nose') {
    // helicopters and light aircraft: keep them simple
    const f = fuselage(len * (mount === 'rotor' ? .55 : 1), R * 1.2, y0 * .7)
    const wing = mount === 'nose' ? wingPair({ rootX: R * .8, span: span / 2, y: y0 * .7 + R, z: -len * .1, rootC: len * .17, tipC: len * .13, sweep: 0, dihedral: .05, t: .14 }) : new THREE.CylinderGeometry(span / 2, span / 2, .1, 24).translate(0, y0 + R * 1.5, 0).toNonIndexed()
    const tail = fin({ y: y0 * .7, z: len * .28, rootC: len * .18, tipC: len * .1, h: R * 2.2, sweep: .5, t: .1 })
    Object.assign(out, { fuse: f.geo, wing, tail, hstab: null, eng: null, intake: null, gear: null, fuseLen: len, rotor: mount === 'rotor' })
    cache.set(sh.cls, out); return out
  }
  const f = fuselage(len, R, y0)
  // main wing
  const rootC = Math.max(len * .2, bw * 1.6), tipC = rootC * .26
  const wingY = mount === 'prop' ? y0 + R * .82 : y0 - R * .55, wingZ = -len * .08
  const wSweep = .62 * sw
  const wing = wingPair({ rootX: R * .7, span: span / 2, y: wingY, z: wingZ, rootC, tipC, sweep: wSweep, dihedral: mount === 'prop' ? .01 : .09, t: .13,
    winglet: ['narrow', 'long', 'mid', 'wide', 'a220'].includes(sh.cls) ? Math.max(1.4, span * .045) : 0 })
  // tail surfaces
  const finH = Math.max(bw * 1.55, len * .15), tailZ = len / 2 - len * .25
  const tailY = y0 + R * .55
  const tail = fin({ y: tailY, z: tailZ, rootC: len * .2, tipC: len * .085, h: finH, sweep: .75, t: .1 })
  const tTail = mount === 'tail'
  const hstab = wingPair({ rootX: tTail ? 0 : R * .3, span: span * .19, y: tTail ? tailY + finH * .96 : y0 + R * .2, z: tTail ? tailZ + .75 * finH + len * .02 : tailZ + len * .04,
    rootC: len * .12, tipC: len * .05, sweep: .7, dihedral: tTail ? 0 : .1, t: .1 })
  // engines
  const shells = [], intakes = [], pylons = []
  const er = Math.max(bw * .27, .7) * (sh.cls === 'wide' || sh.cls === 'quad' ? 1.25 : 1), el = Math.max(len * .1, 2.6)
  if (mount === 'wing' || mount === 'prop') {
    const spots = eng === 4 ? [.33, .62] : [.34]
    for (const e of spots) for (const s of [-1, 1]) {
      const x = s * (R * .7 + (span / 2 - R * .7) * e), zLE = wingZ + wSweep * (Math.abs(x) - R * .7)
      const ey = mount === 'prop' ? wingY : wingY - er * 1.05
      const n = nacelle(mount === 'prop' ? er * .7 : er, mount === 'prop' ? el * 1.3 : el, x, ey, zLE - (mount === 'prop' ? el * .3 : el * .55))
      shells.push(n.shell); intakes.push(n.intake)
      if (mount === 'wing') pylons.push(new THREE.BoxGeometry(er * .25, er * .9, el * .7).translate(x, wingY - er * .35, zLE - el * .05).toNonIndexed())
    }
  } else if (mount === 'tail') {
    for (const s of [-1, 1]) {
      const n = nacelle(er * .85, el, s * (R + er * 1.05), y0 + R * .25, len / 2 - len * .38)
      shells.push(n.shell); intakes.push(n.intake)
      pylons.push(new THREE.BoxGeometry(er * 1.2, er * .3, el * .5).translate(s * (R + er * .3), y0 + R * .25, len / 2 - len * .38 + el * .5).toNonIndexed())
    }
  }
  // landing gear: nose leg and main bogies
  const gear = []
  const wheel = (x, z, r) => gear.push(new THREE.CylinderGeometry(r, r, r * .9, 10).rotateZ(Math.PI / 2).translate(x, r, z).toNonIndexed())
  const leg = (x, z, h) => gear.push(new THREE.CylinderGeometry(.12, .12, h, 6).translate(x, h / 2 + .3, z).toNonIndexed())
  const wr = Math.max(.45, bw * .13)
  leg(0, -len * .38, y0 - R); wheel(-.3, -len * .38, wr * .7); wheel(.3, -len * .38, wr * .7)
  for (const s of [-1, 1]) { const x = s * R * (mount === 'wing' ? 1.05 : .9), z = wingZ + rootC * .55; leg(x, z, wingY - .3); wheel(x - .45, z, wr); wheel(x + .45, z, wr) }
  Object.assign(out, {
    fuse: f.geo, wing: mergeGeometries([wing, hstab, ...pylons].map(g => { g = g.index ? g.toNonIndexed() : g; g.deleteAttribute('uv'); return g })), tail,
    eng: shells.length ? mergeGeometries(shells) : null, intake: intakes.length ? mergeGeometries(intakes) : null,
    winglets: wing.winglets || null, gear: mergeGeometries(gear), fuseLen: len, wingY, wingZ, wSweep, rootC, finH,
    tipL: [-span / 2, wingY + .09 * (span / 2 - R * .7), wingZ + wSweep * (span / 2 - R * .7) + tipC * .3],
  })
  cache.set(sh.cls, out)
  return out
}
