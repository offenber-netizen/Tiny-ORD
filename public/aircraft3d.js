// Lofted 3D airliners: a smooth fuselage swept through elliptical cross-sections, airfoil-section wings and
// tail surfaces, shaped nacelles and landing gear. Model space: nose towards -z, up +y, right wing +x, metres.
import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

const smooth = t => t * t * (3 - 2 * t)

// ---- fuselage ----------------------------------------------------------------------------------
// UVs: u runs around the body (0 = belly, 0.5 = crown), v runs nose (0) to tail (1), matching the livery painter.
function fuselage(len, R, y0, feat = {}) {
  const N = 28, rings = []
  const noseF = Math.min(.22, (feat.nose === 'pointed' ? 2.9 : feat.nose === 'smooth' ? 2.6 : 2.3) * R / len), tailF = .3
  const noseP = feat.nose === 'pointed' ? .62 : .5, tall = feat.deck2 ? 1.36 : 1.04
  const stations = []
  for (let i = 0; i <= 14; i++) stations.push(noseF * (1 - Math.cos(i / 14 * Math.PI / 2)))
  for (let i = 1; i <= 10; i++) stations.push(noseF + (1 - tailF - noseF) * i / 10)
  for (let i = 1; i <= 14; i++) stations.push(1 - tailF + tailF * i / 14)
  for (const s of stations) {
    let r = R, yc = 0
    if (s < noseF) { const k = s / noseF; r = R * Math.pow(1 - (1 - k) ** 2, noseP); yc = -R * (feat.nose === 'pointed' ? .22 : .16) * (1 - k) ** 2 }
    if (s > 1 - tailF) { const k = (s - (1 - tailF)) / tailF; r = R * (1 - .86 * Math.pow(k, 1.25)); yc = R * .62 * Math.pow(k, 1.5) }
    rings.push({ s, r: Math.max(r, .02), yc })
  }
  const pos = [], uv = [], idx = []
  for (const ring of rings) for (let j = 0; j <= N; j++) {
    const th = j / N * Math.PI * 2
    const up = -Math.cos(th)
    let y = y0 + ring.yc + up * ring.r * tall + (feat.deck2 ? R * .12 : 0)
    // 747 upper deck: a hump over the forward fuselage that fairs back into the crown
    if (feat.hump && up > 0) {
      const s = ring.s, rise = Math.min(1, Math.max(0, (s - .03) / .1)), fall = 1 - Math.min(1, Math.max(0, (s - feat.hump) / .09))
      const b = rise * rise * (3 - 2 * rise) * fall * fall * (3 - 2 * fall)
      y += R * .85 * b * Math.pow(up, 1.2)
    }
    pos.push(Math.sin(th) * ring.r * (feat.deck2 ? 1 : 1), y, -len / 2 + ring.s * len)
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
function wingPair({ rootX, span, y, z, rootC, tipC, sweep, dihedral, t, tip = 'none' }) {
  const half = []
  const raked = tip === 'raked' || tip === 'folding'
  const stations = [0, .33, raked ? .92 : 1]
  for (const e of stations) {
    const c = rootC + (tipC - rootC) * (e < .33 ? e / .33 * .45 : .45 + (e - .33) / .67 * .55)
    const x = rootX + (span - rootX) * e
    half.push({ o: [x, y + dihedral * (x - rootX), z + sweep * (x - rootX)], c, t: t * (1 - e * .3), cd: [0, 0, 1], td: [0, 1, 0] })
  }
  if (raked) {   // raked tip: the outer panel sweeps back sharply to a narrow tip (777, 787, 767-400, A220)
    const p = half.at(-1), dx = span * .08
    half.push({ o: [p.o[0] + dx, p.o[1] + dx * dihedral * 1.5, p.o[2] + dx * sweep * 2.6 + p.c * .35], c: p.c * .35, t: .08, cd: [0, 0, 1], td: [0, 1, 0] })
  }
  const wingG = mergeGeometries([loft(half, false), loft(half, true)])
  const p = half.at(-1), parts = []
  const H = Math.max(1.1, span * .09)
  const up = (h, lean, back, chord) => [{ ...p, t: .09 },
    { o: [p.o[0] + h * lean * .6, p.o[1] + h * .4, p.o[2] + h * back * .4], c: p.c * chord[0], t: .09, cd: [0, 0, 1], td: [Math.SQRT1_2, Math.SQRT1_2, 0] },
    { o: [p.o[0] + h * lean, p.o[1] + h, p.o[2] + h * back], c: p.c * chord[1], t: .09, cd: [0, 0, 1], td: [1, 0, 0] }]
  if (tip === 'blended') parts.push(up(H, .25, .75, [.8, .45]))
  else if (tip === 'sharklet') parts.push(up(H * 1.15, .18, .9, [.75, .32]))
  else if (tip === 'airbus') parts.push(up(H * .9, .35, .8, [.8, .5]))
  else if (tip === 'curved') parts.push(up(H * 1.1, .45, 1.1, [.6, .2]))
  else if (tip === 'split') {   // 737 MAX: a tall upper blade and a short ventral blade
    parts.push(up(H * 1.05, .2, .95, [.72, .3]))
    parts.push([{ ...p, t: .09 }, { o: [p.o[0] + H * .15, p.o[1] - H * .45, p.o[2] + H * .55], c: p.c * .35, t: .09, cd: [0, 0, 1], td: [1, 0, 0] }])
  } else if (tip === 'fence') {  // A320ceo / A380 wingtip fence above and below the tip
    parts.push([{ o: [p.o[0], p.o[1] - H * .3, p.o[2] - p.c * .1], c: p.c * .9, t: .08, cd: [0, 0, 1], td: [1, 0, 0] }, { o: [p.o[0], p.o[1] + H * .35, p.o[2] + p.c * .2], c: p.c * .6, t: .08, cd: [0, 0, 1], td: [1, 0, 0] }])
  }
  if (parts.length) wingG.winglets = mergeGeometries(parts.flatMap(w => [loft(w, false), loft(w, true)]))
  wingG.tipPoint = [-p.o[0], p.o[1], p.o[2] + p.c * .3]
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
  const intake = new THREE.CircleGeometry(r * .8, 24).rotateY(Math.PI).translate(x, y, z + .25)
  const spinner = new THREE.ConeGeometry(r * .26, r * .55, 14).rotateX(-Math.PI / 2).translate(x, y, z + .25 - r * .27)
  return { shell: g.toNonIndexed(), intake: intake.toNonIndexed(), spinner: spinner.toNonIndexed() }
}

// ---- assemble ----------------------------------------------------------------------------------
const cache = new Map()
export function buildAircraft(sh) {
  const key = sh.key || sh.cls
  if (cache.has(key)) return cache.get(key)
  const { len, span, body: bw, mount, sweep: sw, eng } = sh, feat = sh.feat || {}
  const R = bw / 2, y0 = R + (mount === 'wing' ? 1.6 : 1.1)   // fuselage centre height when sitting on the gear
  const out = { L: len / 2, S: span / 2, bw, y0 }
  if (mount === 'rotor' || mount === 'nose') {
    // helicopters and light aircraft: keep them simple
    const f = fuselage(len * (mount === 'rotor' ? .55 : 1), R * 1.2, y0 * .7)
    const wing = mount === 'nose' ? wingPair({ rootX: R * .8, span: span / 2, y: y0 * .7 + R, z: -len * .1, rootC: len * .17, tipC: len * .13, sweep: 0, dihedral: .05, t: .14 }) : new THREE.CylinderGeometry(span / 2, span / 2, .1, 24).translate(0, y0 + R * 1.5, 0).toNonIndexed()
    const tail = fin({ y: y0 * .7, z: len * .28, rootC: len * .18, tipC: len * .1, h: R * 2.2, sweep: .5, t: .1 })
    Object.assign(out, { fuse: f.geo, wing, tail, hstab: null, eng: null, intake: null, gear: null, fuseLen: len, rotor: mount === 'rotor' })
    cache.set(key, out); return out
  }
  const f = fuselage(len, R, y0, feat)
  // main wing
  const rootC = Math.max(span * .17, bw * 1.5), tipC = rootC * .26
  const wingY = mount === 'prop' ? y0 + R * .82 : y0 - R * .55, wingZ = -len * .08
  const wSweep = .62 * sw
  const tipStyle = feat.tip || (['narrow', 'long', 'mid', 'wide', 'a220', 'regional', 'crj'].includes(sh.cls) ? 'blended' : 'none')
  const wing = wingPair({ rootX: R * .7, span: span / 2, y: wingY, z: wingZ, rootC, tipC, sweep: wSweep, dihedral: mount === 'prop' ? .01 : .09, t: .13, tip: tipStyle })
  // tail surfaces
  const finH = Math.max(bw * 1.55, len * .15), tailZ = len / 2 - len * .25
  const tailY = y0 + R * .55 + (feat.tailEngine ? R * .9 : 0)        // MD-11: the fin sits on the centre engine
  const tail = fin({ y: tailY, z: tailZ, rootC: len * .2, tipC: len * .085, h: finH, sweep: .75, t: .1 })
  const tTail = mount === 'tail' || mount === 'prop'
  const hstab = wingPair({ rootX: tTail ? 0 : R * .3, span: span * .19, y: tTail ? tailY + finH * .96 : y0 + R * .2, z: tTail ? tailZ + .75 * finH + len * .02 : tailZ + len * .04,
    rootC: len * .12, tipC: len * .05, sweep: .7, dihedral: tTail ? 0 : .1, t: .1 })
  // engines
  const shells = [], intakes = [], pylons = [], props = [], spinners = []
  const er = sh.engD ? sh.engD / 2 * 1.08 : Math.max(bw * .27, .7) * (sh.cls === 'wide' || sh.cls === 'quad' ? 1.25 : 1)
  const el = sh.engD ? sh.engD * 1.7 : Math.max(len * .1, 2.6)
  if (mount === 'wing' || mount === 'prop') {
    const spots = eng === 4 ? [.33, .62] : [.34]
    for (const e of spots) for (const s of [-1, 1]) {
      const x = s * (R * .7 + (span / 2 - R * .7) * e), zLE = wingZ + wSweep * (Math.abs(x) - R * .7)
      const ey = mount === 'prop' ? wingY : wingY - er * 1.05
      const n = nacelle(mount === 'prop' ? er * .7 : er, mount === 'prop' ? el * 1.3 : el, x, ey, zLE - (mount === 'prop' ? el * .3 : el * .55))
      shells.push(n.shell); spinners.push(n.spinner)
      if (mount === 'prop') props.push(new THREE.CircleGeometry(span * .068, 28).rotateY(Math.PI).translate(x, ey, zLE - el * .3 - .25).toNonIndexed())
      else intakes.push(n.intake)
      if (mount === 'wing') pylons.push(new THREE.BoxGeometry(er * .25, er * .9, el * .7).translate(x, wingY - er * .35, zLE - el * .05).toNonIndexed())
    }
    if (feat.tailEngine) { const n = nacelle(er * .95, el * 1.1, 0, y0 + R * 1.05, tailZ - el * .2); shells.push(n.shell); intakes.push(n.intake) }
  } else if (mount === 'tail') {
    for (const s of [-1, 1]) {
      const n = nacelle(er * .85, el, s * (R + er * 1.05), y0 + R * .25, len / 2 - len * .38)
      shells.push(n.shell); intakes.push(n.intake); spinners.push(n.spinner)
      pylons.push(new THREE.BoxGeometry(er * 1.2, er * .3, el * .5).translate(s * (R + er * .3), y0 + R * .25, len / 2 - len * .38 + el * .5).toNonIndexed())
    }
  }
  // flap-track fairings under the trailing edge, belly fairing at the wing root, APU exhaust in the tail cone
  const fairings = []
  if (mount === 'wing') for (const s of [-1, 1]) for (const e of [.22, .45, .68]) {
    const x = s * (R * .7 + (span / 2 - R * .7) * e), c = rootC + (tipC - rootC) * e, zTE = wingZ + wSweep * (Math.abs(x) - R * .7) + c
    // canoe-shaped fairing hugging the underside, sticking out just behind the trailing edge
    const dihY = wingY + .09 * (Math.abs(x) - R * .7)
    fairings.push(new THREE.SphereGeometry(1, 10, 6).scale(c * .045, c * .06, c * .32).translate(x, dihY - c * .035, zTE - c * .12).toNonIndexed())
  }
  if (mount === 'wing' || mount === 'tail') fairings.push(new THREE.SphereGeometry(1, 16, 8).scale(R * .92, R * .45, rootC * .75).translate(0, y0 - R * .72, wingZ + rootC * .45).toNonIndexed())
  const apu = new THREE.CylinderGeometry(R * .09, R * .09, R * .4, 10).rotateX(Math.PI / 2).translate(0, y0 + R * .55, len / 2 - R * .1).toNonIndexed()
  intakes.push(apu)
  // landing gear: nose leg and main bogies
  const gear = []
  const wheel = (x, z, r) => gear.push(new THREE.CylinderGeometry(r, r, r * .9, 10).rotateZ(Math.PI / 2).translate(x, r, z).toNonIndexed())
  const leg = (x, z, h) => gear.push(new THREE.CylinderGeometry(.12, .12, h, 6).translate(x, h / 2 + .3, z).toNonIndexed())
  const wr = Math.max(.45, bw * .13)
  leg(0, -len * .38, y0 - R); wheel(-.3, -len * .38, wr * .7); wheel(.3, -len * .38, wr * .7)
  const bogie = feat.bogie || 2, legs = eng === 4 ? [1.05, .45] : [1.05]
  for (const s of [-1, 1]) for (const lx of legs) {
    const x = s * R * (mount === 'wing' ? lx : .9), z0 = wingZ + rootC * (lx < 1 ? .75 : .55)
    leg(x, z0, wingY - .3)
    const rows = bogie === 6 ? [-1.5, 0, 1.5] : bogie === 4 ? [-.75, .75] : [0]
    for (const dz of rows) { wheel(x - .45, z0 + dz * wr * 1.1, wr); wheel(x + .45, z0 + dz * wr * 1.1, wr) }
  }
  Object.assign(out, {
    fuse: f.geo, wing: mergeGeometries([wing, hstab, ...pylons, ...fairings].map(g => { g = g.index ? g.toNonIndexed() : g; g.deleteAttribute('uv'); return g })), tail,
    eng: shells.length ? mergeGeometries(shells) : null, intake: intakes.length ? mergeGeometries(intakes) : null,
    spinners: spinners.length ? mergeGeometries(spinners.map(g => { g.deleteAttribute('uv'); return g })) : null, props: props.length ? mergeGeometries(props) : null, winglets: wing.winglets || null, gear: mergeGeometries(gear), fuseLen: len, wingY, wingZ, wSweep, rootC, finH,
    tipL: wing.tipPoint,
  })
  cache.set(sh.cls, out)
  return out
}
