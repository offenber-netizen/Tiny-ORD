// Tiny ORD in 3D: the illustrated airfield as a ground texture, extruded buildings, 3D aircraft in airline colours,
// a ring of clouds, and night lighting. World units are metres: x east, y up, z south (z = -north).
import * as THREE from 'three'
import { MapControls } from 'three/addons/controls/MapControls.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { liveryTextures, wingTexture } from './liveries3d.js'
import { buildAircraft } from './aircraft3d.js'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'

const V = (x, n, h = 0) => new THREE.Vector3(x, h, -n)
const ALT_K = 0.42                     // altitude is squashed so departures don't vanish off the top of the view
const clamp = (v, a, b) => Math.max(a, Math.min(b, v))

export function create(api) {
  const { MAP, rwys, lights, CENTER, R } = api, RCITY = api.RC || R * 1.3
  const el = document.createElement('canvas')
  el.id = 'gl'
  el.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;display:block'
  document.body.prepend(el)
  const renderer = new THREE.WebGLRenderer({ canvas: el, antialias: true, powerPreference: 'high-performance' })
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2))
  renderer.outputColorSpace = THREE.SRGBColorSpace
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap
  const scene = new THREE.Scene()
  const camera = new THREE.PerspectiveCamera(38, 1, 5, 120000)
  const controls = new MapControls(camera, api.inputEl)
  controls.enableDamping = true; controls.dampingFactor = 0.12
  controls.maxPolarAngle = 1.38; controls.minDistance = 60; controls.maxDistance = 26000
  controls.screenSpacePanning = false; controls.zoomSpeed = 1.2
  controls.addEventListener('start', () => api.onUserMove())

  // ---------- light ----------
  const hemi = new THREE.HemisphereLight(0xe8f0ff, 0x8a8470, 1.1)
  const sunL = new THREE.DirectionalLight(0xfff4e0, 1.6)
  scene.add(hemi, sunL, sunL.target)
  scene.fog = new THREE.Fog(0xdfe5ea, 8000, 30000)
  scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), .04).texture
  sunL.castShadow = true; sunL.shadow.mapSize.set(2048, 2048); sunL.shadow.bias = -.0004; sunL.shadow.normalBias = .4

  // ---------- ground ----------
  const E = R * 1.4                                     // half-size of the textured square
  const texSize = Math.min(4096, renderer.capabilities.maxTextureSize)
  const groundCanvas = document.createElement('canvas'); groundCanvas.width = groundCanvas.height = texSize
  const groundTex = new THREE.CanvasTexture(groundCanvas)
  groundTex.colorSpace = THREE.SRGBColorSpace; groundTex.anisotropy = renderer.capabilities.getMaxAnisotropy()
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(2 * E, 2 * E, 48, 48).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ map: groundTex, toneMapped: false, transparent: true }))
  ground.receiveShadow = true
  ground.position.copy(V(CENTER[0], CENTER[1]))
  scene.add(ground)
  // the surrounding city: a wider, coarser layer underneath that the airfield layer fades into
  const EC = RCITY * 1.06, cityCanvas = document.createElement('canvas'); cityCanvas.width = cityCanvas.height = Math.min(4096, texSize)
  const cityTex = new THREE.CanvasTexture(cityCanvas)
  cityTex.colorSpace = THREE.SRGBColorSpace; cityTex.anisotropy = renderer.capabilities.getMaxAnisotropy()
  const cityGround = new THREE.Mesh(new THREE.PlaneGeometry(2 * EC, 2 * EC, 32, 32).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ map: cityTex, toneMapped: false, transparent: true, depthWrite: false }))
  cityGround.receiveShadow = true; cityGround.renderOrder = -2
  cityGround.position.copy(V(CENTER[0], CENTER[1])); cityGround.position.y = -.4
  scene.add(cityGround)
  ground.renderOrder = -1
  let groundKey = ''
  function paintGround() {
    const key = api.groundKey()
    if (key === groundKey) return
    groundKey = key
    api.paintGround(groundCanvas, CENTER[0], CENTER[1], E)
    groundTex.needsUpdate = true
    api.paintGround(cityCanvas, CENTER[0], CENTER[1], EC, 'city')
    cityTex.needsUpdate = true
  }
  // a sharper patch of ground repainted around wherever the camera is looking, for close-ups
  const DET = 900, detCanvas = document.createElement('canvas'); detCanvas.width = detCanvas.height = Math.min(2048, texSize)
  const detTex = new THREE.CanvasTexture(detCanvas)
  detTex.colorSpace = THREE.SRGBColorSpace; detTex.anisotropy = renderer.capabilities.getMaxAnisotropy()
  const detail = new THREE.Mesh(new THREE.PlaneGeometry(2 * DET, 2 * DET, 16, 16).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ map: detTex, transparent: true, depthWrite: false }))
  detail.renderOrder = 1; detail.receiveShadow = true; detail.position.y = .05; detail.visible = false; scene.add(detail)
  let detAt = null, detKey = '', detBusy = 0
  function paintDetail(force) {
    const t = controls.target, camD = camera.position.distanceTo(t)
    if (camD > 2600) { detail.visible = false; return }
    const need = force || !detAt || Math.hypot(t.x - detAt[0], -t.z - detAt[1]) > DET * .35 || detKey !== groundKey
    if (!need || performance.now() - detBusy < 250) { detail.visible = !!detAt; return }
    detBusy = performance.now(); detAt = [t.x, -t.z]; detKey = groundKey
    api.paintGround(detCanvas, detAt[0], detAt[1], DET, true)
    const g = detCanvas.getContext('2d')
    g.setTransform(1, 0, 0, 1, 0, 0); g.globalCompositeOperation = 'destination-out'
    const N = detCanvas.width, gr = g.createRadialGradient(N / 2, N / 2, N * .36, N / 2, N / 2, N / 2)
    gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(1, 'rgba(0,0,0,1)')
    g.fillStyle = gr; g.fillRect(0, 0, N, N); g.globalCompositeOperation = 'source-over'
    detTex.needsUpdate = true
    detail.position.set(detAt[0], .05, -detAt[1]); detail.visible = true
  }

  // the world beyond the island: a sea of cloud tops
  const under = new THREE.Mesh(new THREE.CircleGeometry(90000, 64).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xe3e8ec }))
  under.position.set(CENTER[0], -30, -CENTER[1]); scene.add(under)

  // ---------- buildings ----------
  function hash(n) { n = Math.sin(n * 12.9898) * 43758.5453; return n - Math.floor(n) }
  // push a closed ring outward by d metres (mitred), for roof overhangs
  function offsetRing(p, d) {
    const n = p.length - 1; let area = 0
    for (let k = 0; k < n; k++) area += p[k][0] * p[k + 1][1] - p[k + 1][0] * p[k][1]
    const sg = area > 0 ? 1 : -1, out = []
    for (let k = 0; k < n; k++) {
      const a = p[(k - 1 + n) % n], b = p[k], c = p[(k + 1) % n]
      const n1 = [(b[1] - a[1]), -(b[0] - a[0])], n2 = [(c[1] - b[1]), -(c[0] - b[0])]
      const l1 = Math.hypot(...n1) || 1, l2 = Math.hypot(...n2) || 1
      let mx = n1[0] / l1 + n2[0] / l2, my = n1[1] / l1 + n2[1] / l2; const ml = Math.hypot(mx, my) || 1
      const k2 = Math.min(2.5, 2 / (ml * ml / 2 || 1))
      out.push([b[0] + sg * mx / ml * d * Math.sqrt(k2), b[1] + sg * my / ml * d * Math.sqrt(k2)])
    }
    out.push(out[0]); return out
  }
  function extrude(features, height, maxR, base = 0, grow = 0) {
    const geos = []
    features.forEach((f, i) => {
      const p = grow ? offsetRing(f.p, grow) : f.p
      if (p.length < 4) return
      const cx = p[0][0], cy = p[0][1]
      if (Math.hypot(cx - CENTER[0], cy - CENTER[1]) > maxR) return
      const shape = new THREE.Shape()
      shape.moveTo(p[0][0], p[0][1])
      for (let k = 1; k < p.length - 1; k++) shape.lineTo(p[k][0], p[k][1])
      const h = typeof height === 'function' ? height(f, i) : height
      if (h <= 0) return
      const g = new THREE.ExtrudeGeometry(shape, { depth: h, bevelEnabled: false })
      g.rotateX(-Math.PI / 2); if (base) g.translate(0, base, 0)
      geos.push(g.toNonIndexed ? g : g)
    })
    if (!geos.length) return null
    const merged = mergeGeometries(geos.map(g => { g.deleteAttribute('uv'); return g }))
    merged.computeVertexNormals()
    return merged
  }
  const mats = {
    building: new THREE.MeshLambertMaterial({ color: 0xb9b0aa }),
    terminal: new THREE.MeshLambertMaterial({ color: 0xcdc5bd }),
    glass: new THREE.MeshStandardMaterial({ color: 0x6d879e, roughness: .12, metalness: .55, envMapIntensity: 1.1, emissive: 0xffc98a, emissiveIntensity: 0 }),
    roof: new THREE.MeshLambertMaterial({ color: 0xe6e3df }),
    hangar: new THREE.MeshLambertMaterial({ color: 0xa9b3bb }),
  }
  const blds = [
    ['building', extrude(MAP.building, (f, i) => 5 + hash(i) * 11, R * 1.35)],
    ['terminal', extrude(MAP.terminal, 4.5, R * 2)],
    ['glass', extrude(MAP.terminal, (f) => (/Rotunda|Hall/.test(f.n || '') ? 17 : 12) - 4.5, R * 2, 4.5)],
    ['hangar', extrude(MAP.hangar, () => 24, R * 2)],
  ]
  // roof slabs sit on top of each terminal's glass band and overhang it
  { const roofs = []; MAP.terminal.forEach(f => { const top = /Rotunda|Hall/.test(f.n || '') ? 17 : 12; const g = extrude([f], 1.6, R * 2, top, 1.4); if (g) roofs.push(g) }); blds.push(['roof', roofs.length ? mergeGeometries(roofs) : null]) }
  for (const [k, g] of blds) if (g) { const m = new THREE.Mesh(g, mats[k]); m.castShadow = m.receiveShadow = true; scene.add(m) }
  // rooftop plant: air handlers and vents scattered over the terminal roofs
  {
    const pts = [], inside = (p, x, y) => { let c = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) if ((p[i][1] > y) !== (p[j][1] > y) && x < (p[j][0] - p[i][0]) * (y - p[i][1]) / (p[j][1] - p[i][1]) + p[i][0]) c = !c; return c }
    let s = 3; const r = () => ((s = s * 16807 % 2147483647) / 2147483647)
    for (const f of MAP.terminal) {
      const xs = f.p.map(q => q[0]), ys = f.p.map(q => q[1]), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys)
      const top = (/Rotunda|Hall/.test(f.n || '') ? 17 : 12) + 1.6, n = Math.min(60, (x1 - x0) * (y1 - y0) / 2500)
      for (let k = 0, tries = 0; k < n && tries < n * 6; tries++) { const x = x0 + r() * (x1 - x0), y = y0 + r() * (y1 - y0); if (inside(f.p, x, y)) { pts.push([x, y, top, r()]); k++ } }
    }
    const unit = new THREE.InstancedMesh(new THREE.BoxGeometry(5, 2.2, 3.2).translate(0, 1.1, 0), new THREE.MeshLambertMaterial({ color: 0xb9bfc5 }), pts.length)
    const m4 = new THREE.Matrix4(), q4 = new THREE.Quaternion(), e4 = new THREE.Euler()
    pts.forEach(([x, y, z, a], i) => { e4.set(0, a * Math.PI, 0); q4.setFromEuler(e4); m4.compose(new THREE.Vector3(x, z, -y), q4, new THREE.Vector3(.6 + a, .7 + a * .6, .6 + a)); unit.setMatrixAt(i, m4) })
    unit.castShadow = true; scene.add(unit)
  }
  // runway hold-short signs where taxiways approach a runway: red "mandatory" boards on short legs
  {
    const sc = document.createElement('canvas'); sc.width = 256; sc.height = 64; const sg = sc.getContext('2d')
    sg.fillStyle = '#c8102e'; sg.fillRect(0, 0, 170, 64); sg.fillStyle = '#111'; sg.fillRect(170, 0, 86, 64)
    sg.fillStyle = '#fff'; sg.font = '700 40px "JetBrains Mono", monospace'; sg.textAlign = 'center'; sg.textBaseline = 'middle'; sg.fillText('28C-10C', 85, 34)
    sg.fillStyle = '#ffd400'; sg.fillText('B', 213, 34)
    const signTex = new THREE.CanvasTexture(sc); signTex.colorSpace = THREE.SRGBColorSpace
    const spots = []
    const near = (x, y) => { let best = null; for (const r of rwys) { const dx = x - r.a[0], dy = y - r.a[1], al = dx * r.ux + dy * r.uy; if (al < -150 || al > r.len + 150) continue; const cr = Math.abs(-dx * r.uy + dy * r.ux) - (r.w / 2 + 75); if (!best || Math.abs(cr) < Math.abs(best.cr)) best = { r, cr } } return best }
    for (const f of MAP.taxiway) {
      let prev = null
      for (let k = 1; k < f.p.length; k++) {
        const [ax, ay] = f.p[k - 1], [bx, by] = f.p[k], L = Math.hypot(bx - ax, by - ay)
        for (let d = 0; d < L; d += 6) {
          const x = ax + (bx - ax) * d / L, y = ay + (by - ay) * d / L, n = near(x, y)
          if (n && prev && Math.sign(n.cr) !== Math.sign(prev.cr) && !spots.some(q => Math.hypot(q[0] - x, q[1] - y) < 60)) {
            const tx = (bx - ax) / L, ty = (by - ay) / L
            spots.push([x - ty * 22, y + tx * 22, Math.atan2(tx, ty)])          // to the left of the taxiway centreline
          }
          prev = n
        }
      }
    }
    const signs = new THREE.InstancedMesh(new THREE.BoxGeometry(4, 1.1, .35).translate(0, 1.0, 0), new THREE.MeshLambertMaterial({ map: signTex, toneMapped: false }), spots.length)
    const m4 = new THREE.Matrix4(), q4 = new THREE.Quaternion(), e4 = new THREE.Euler()
    spots.forEach(([x, y, a], i) => { e4.set(0, -a, 0); q4.setFromEuler(e4); m4.compose(new THREE.Vector3(x, 0, -y), q4, new THREE.Vector3(1, 1, 1)); signs.setMatrixAt(i, m4) })
    signs.castShadow = true; scene.add(signs)
  }
  for (const m of Object.values(mats)) m.toneMapped = false
  // the control tower in the middle of the field
  const tower = new THREE.Group()
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(4, 6, 80, 12), new THREE.MeshLambertMaterial({ color: 0xe9e4dc }))
  shaft.position.y = 40
  const cab = new THREE.Mesh(new THREE.CylinderGeometry(11, 8, 10, 12), new THREE.MeshLambertMaterial({ color: 0x2d4a5e, emissive: 0x7fd0ff, emissiveIntensity: 0 }))
  cab.position.y = 85
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(12, 12, 2, 12), new THREE.MeshLambertMaterial({ color: 0xf2f2f2 }))
  cap.position.y = 91
  tower.add(shaft, cab, cap); tower.position.copy(V(-560, 620)); scene.add(tower)

  // ---------- glow sprites & night lights ----------
  const glowTex = (() => {
    const c = document.createElement('canvas'); c.width = c.height = 64
    const g = c.getContext('2d'), gr = g.createRadialGradient(32, 32, 0, 32, 32, 32)
    gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(.2, 'rgba(255,255,255,.8)'); gr.addColorStop(.5, 'rgba(255,255,255,.18)'); gr.addColorStop(1, 'rgba(255,255,255,0)')
    g.fillStyle = gr; g.fillRect(0, 0, 64, 64)
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t
  })()
  const pointSets = []
  function points(list, color, size, h, filter = () => true) {
    const arr = []
    for (const q of list) if (filter(q)) arr.push(q[0], h, -q[1])
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(arr, 3))
    const m = new THREE.PointsMaterial({ color, size, map: glowTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true, opacity: 0 })
    const pts = new THREE.Points(g, m); pts.renderOrder = 2; scene.add(pts)
    pointSets.push({ pts, size }); return pts
  }
  const xmas = new Date().getMonth() === 11
  points(lights.edge, 0xfff6e0, 15, 0.6, q => !q[2]); points(lights.edge, 0xffd27a, 15, 0.6, q => q[2])
  points(lights.center, 0xffffff, 5, 0.3, q => !q[2]); points(lights.center, 0xff3b3b, 5, 0.3, q => q[2])
  points(lights.thr, 0x3dff8c, 14, 0.6); points(lights.end, 0xff3030, 14, 0.6)
  points(lights.taxi, 0x40ff90, 5, 0.3)
  points(lights.flood, 0xff9a40, 26, 20)
  points(lights.road, 0xff9a3c, 14, 9)
  const winPts = points(lights.window, 0xffcf8a, 2.4, 9, q => !xmas || q[2] >= .35)
  winPts.userData.dim = true
  if (xmas) { points(lights.window, 0xff4040, 2.8, 11, q => q[2] < .17).userData.dim = true; points(lights.window, 0x40e070, 2.8, 11, q => q[2] >= .17 && q[2] < .35).userData.dim = true }

  // approach lights and the sequenced flasher, rebuilt when the landing runways change
  const appr = new THREE.Points(new THREE.BufferGeometry(), new THREE.PointsMaterial({ color: 0xffffff, size: 10, map: glowTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0 }))
  const rabbit = new THREE.Points(new THREE.BufferGeometry(), new THREE.PointsMaterial({ color: 0xcfe6ff, size: 40, map: glowTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0 }))
  scene.add(appr, rabbit)
  let apprKey = '', apprEnds = []
  function setApproach(active) {
    const key = active.arr.map(e => e.r.name + e.atA).join()
    if (key === apprKey) return
    apprKey = key; apprEnds = active.arr
    const arr = []
    for (const e of active.arr) {
      const r = e.r, sg = e.atA ? -1 : 1, p = e.atA ? r.a : r.b, nx = -r.uy, ny = r.ux
      for (let d = 60; d <= 900; d += 30) {
        const x = p[0] + r.ux * d * sg, y = p[1] + r.uy * d * sg
        arr.push(x, 2, -y)
        if (d % 300 === 0) for (let q = -15; q <= 15; q += 5) arr.push(x + nx * q, 2, -(y + ny * q))
      }
    }
    appr.geometry.setAttribute('position', new THREE.Float32BufferAttribute(arr, 3))
    rabbit.geometry.setAttribute('position', new THREE.Float32BufferAttribute(new Array(active.arr.length * 3).fill(0), 3))
  }

  // ---------- clouds ----------
  const puffTex = (() => {
    const c = document.createElement('canvas'); c.width = c.height = 128
    const g = c.getContext('2d')
    let s = 11; const r = () => ((s = s * 16807 % 2147483647) / 2147483647)
    for (let i = 0; i < 14; i++) {
      const x = 44 + r() * 40, y = 48 + r() * 32, rad = 16 + r() * 20   // stay well inside the 128px canvas: no square edges
      const gr = g.createRadialGradient(x, y, 0, x, y, rad)
      gr.addColorStop(0, 'rgba(255,255,255,.7)'); gr.addColorStop(.55, 'rgba(255,255,255,.32)'); gr.addColorStop(1, 'rgba(255,255,255,0)')
      g.fillStyle = gr; g.beginPath(); g.arc(x, y, rad, 0, 7); g.fill()
    }
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t
  })()
  const cloudMats = [0xffffff, 0xeef2f5, 0xdde3e8].map(c => new THREE.SpriteMaterial({ map: puffTex, color: c, transparent: true, depthWrite: false, fog: true }))
  const clouds = new THREE.Group(); scene.add(clouds)
  let cloudKey = ''
  function buildClouds() {
    const wx = api.wx(), key = Math.round(wx.cover * 4) + ':' + (wx.fog > .3)
    if (key === cloudKey) return
    cloudKey = key
    clouds.clear()
    const inner = RCITY * (1.02 - wx.cover * .06 - (wx.fog > .3 ? .05 : 0))
    let s = 7; const r = () => ((s = s * 16807 % 2147483647) / 2147483647)
    for (let i = 0; i < 520; i++) {
      const a = r() * Math.PI * 2, t = Math.pow(r(), 1.3), d = inner * (0.97 + t * 1.1)
      const sp = new THREE.Sprite(cloudMats[(r() * 3) | 0])
      const size = (1600 + r() * 2400) * (0.7 + t * .8)
      sp.scale.set(size, size * .62, 1)
      sp.position.set(CENTER[0] + Math.cos(a) * d, 60 + r() * 380 + t * 260, -(CENTER[1] + Math.sin(a) * d))
      sp.userData.a = a; sp.userData.d = d
      clouds.add(sp)
    }
  }

  // ---------- aircraft ----------
  const matCache = new Map()
  const mat = (c, emissive = 0) => {
    const k = c + ':' + emissive
    if (!matCache.has(k)) matCache.set(k, new THREE.MeshLambertMaterial({ color: c, emissive: c, emissiveIntensity: emissive }))
    return matCache.get(k)
  }
  const texMats = new Map()
  const texMat = t => texMats.get(t) || texMats.set(t, new THREE.MeshLambertMaterial({ map: t, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: .08 })).get(t)
  const geoCache = new Map()
  function planeGeos(sh) {
    if (geoCache.has(sh.cls)) return geoCache.get(sh.cls)
    const { len: L0, span, body: bw, mount, sweep, eng } = sh
    const L = L0 / 2, S = span / 2
    const body = [], wing = [], tail = [], engs = []
    if (mount === 'rotor') {
      body.push(new THREE.SphereGeometry(1, 14, 10).scale(bw * .6, bw * .6, L * .35).translate(0, 1.5, -1))
      tail.push(new THREE.CylinderGeometry(.35, .2, L * .9, 6).rotateX(Math.PI / 2).translate(0, 1.9, L * .45))
      wing.push(new THREE.CylinderGeometry(S, S, .15, 24).translate(0, 3.1, -1))
      const g = { body: mergeGeometries(body), wing: mergeGeometries(wing), tail: mergeGeometries(tail), eng: null, rotor: true, L, S, bw }
      geoCache.set(sh.cls, g); return g
    }
    const y0 = bw * .5 + .8                               // fuselage centre height when on wheels
    const fuse = new THREE.CylinderGeometry(bw / 2, bw / 2, L * 1.35, 28, 1, true).rotateX(Math.PI / 2).translate(0, y0, -L * .05)
    const cockpit = new THREE.BoxGeometry(bw * .56, bw * .13, bw * .24).translate(0, y0 + bw * .27, -L * .72 - bw * .62)
    body.push(new THREE.SphereGeometry(bw / 2, 14, 10).scale(1, 1, 1.9).translate(0, y0, -L * .72))
    body.push(new THREE.ConeGeometry(bw / 2, L * .38, 14).rotateX(Math.PI / 2).translate(0, y0 + bw * .12, L * .81))
    // wings: same planform as the 2D drawing, as a thin slab
    const chord = Math.max(bw * 1.25, L0 * .13), sw = sweep * S * .45, wr = -L * .02
    const ws = new THREE.Shape()
    ws.moveTo(-bw * .45, -(wr - chord * .55)); ws.lineTo(-S, -(wr + sw - chord * .12)); ws.lineTo(-S, -(wr + sw + chord * .1))
    ws.lineTo(-bw * .45, -(wr + chord * .45)); ws.lineTo(bw * .45, -(wr + chord * .45)); ws.lineTo(S, -(wr + sw + chord * .1))
    ws.lineTo(S, -(wr + sw - chord * .12)); ws.lineTo(bw * .45, -(wr - chord * .55)); ws.closePath()
    const wingY = mount === 'prop' ? y0 + bw * .38 : y0 - bw * .28
    wing.push(new THREE.ExtrudeGeometry(ws, { depth: Math.max(.3, bw * .08), bevelEnabled: false }).rotateX(-Math.PI / 2).translate(0, wingY, 0))
    // fin
    const finH = Math.max(bw * 1.6, L0 * .16), fs = new THREE.Shape()
    fs.moveTo(-L * .52, 0); fs.lineTo(-L * .97, 0); fs.lineTo(-L * 1.0, finH); fs.lineTo(-L * .85, finH); fs.closePath()
    const finG = new THREE.ExtrudeGeometry(fs, { depth: Math.max(.25, bw * .06), bevelEnabled: false }).rotateY(Math.PI / 2).translate(0, y0 + bw * .3, 0).toNonIndexed()
    { // planar UVs on the fin so the tail art lands on its sides
      finG.computeBoundingBox(); const bb = finG.boundingBox, pos = finG.attributes.position, uv = []
      for (let i = 0; i < pos.count; i++) uv.push((pos.getZ(i) - bb.min.z) / (bb.max.z - bb.min.z), (pos.getY(i) - bb.min.y) / (bb.max.y - bb.min.y))
      finG.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
    }
    tail.push(finG)
    // tailplane (on top of the fin for T-tails)
    const ht = S * .35, hs = new THREE.Shape(), ty = L * .82
    hs.moveTo(-bw * .3, -(ty - chord * .32)); hs.lineTo(-ht, -(ty + sweep * ht * .35)); hs.lineTo(-ht, -(ty + sweep * ht * .35 + chord * .2))
    hs.lineTo(ht, -(ty + sweep * ht * .35 + chord * .2)); hs.lineTo(ht, -(ty + sweep * ht * .35)); hs.lineTo(bw * .3, -(ty - chord * .32)); hs.closePath()
    const tY = mount === 'tail' ? y0 + bw * .3 + finH : y0 + bw * .05
    wing.push(new THREE.ExtrudeGeometry(hs, { depth: .25, bevelEnabled: false }).rotateX(-Math.PI / 2).translate(0, tY, mount === 'tail' ? L * .12 : 0))
    // engines
    const er = Math.max(bw * .24, .6), el = Math.max(L0 * .1, 2.2)
    const nac = (x, y, z, r = er, l = el) => engs.push(new THREE.CylinderGeometry(r, r * .9, l, 12).rotateX(Math.PI / 2).translate(x, y, z))
    if (mount === 'wing') for (const f of eng === 4 ? [.36, .66] : [.36]) for (const s of [-1, 1]) nac(s * S * f, wingY - er * .9, wr + sw * f - chord * .55)
    else if (mount === 'prop') for (const s of [-1, 1]) nac(s * S * .33, wingY, wr - chord * .2, er * .8, chord * 1.4)
    else if (mount === 'tail') for (const s of [-1, 1]) nac(s * (bw * .5 + er * 1.1), y0 + bw * .2, L * .5)
    else if (mount === 'nose') nac(0, y0, -L * .95, bw * .3, 1)
    const g = { fuse, cockpit, fuseLen: L * 1.35, body: mergeGeometries(body.map(g => (g.index ? (g.index ? g.toNonIndexed() : g) : g))), wing: mergeGeometries(wing.map(g => (g.index ? g.toNonIndexed() : g))), tail: mergeGeometries(tail.map(g => (g.index ? g.toNonIndexed() : g))), eng: engs.length ? mergeGeometries(engs.map(g => (g.index ? g.toNonIndexed() : g))) : null, L, S, bw, y0, wingY, sw, wr, chord, finH }
    geoCache.set(sh.cls, g); return g
  }
  const shadowGeo = new THREE.CircleGeometry(1, 20).rotateX(-Math.PI / 2)
  const shadowMat = new THREE.MeshBasicMaterial({ color: 0x1e262e, transparent: true, opacity: .28, depthWrite: false })
  const spriteMats = {}
  const lightSprite = c => { const m = spriteMats[c] ||= new THREE.SpriteMaterial({ map: glowTex, color: c, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }); const s = new THREE.Sprite(m); s.renderOrder = 3; return s }
  const meshes = new Map()
  // engine fan face: dark blades fanning out from the hub
  const fanTex = (() => {
    const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d')
    g.fillStyle = '#16191d'; g.fillRect(0, 0, 128, 128)
    g.strokeStyle = '#59606a'; g.lineWidth = 3
    for (let i = 0; i < 22; i++) { const a = i / 22 * Math.PI * 2; g.beginPath(); g.moveTo(64 + Math.cos(a) * 14, 64 + Math.sin(a) * 14); g.quadraticCurveTo(64 + Math.cos(a + .25) * 40, 64 + Math.sin(a + .25) * 40, 64 + Math.cos(a + .45) * 62, 64 + Math.sin(a + .45) * 62); g.stroke() }
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t
  })()
  const stdCache = new Map()
  const std = (key, make) => stdCache.get(key) || stdCache.set(key, make()).get(key)
  // glossy airline paint: a clear coat over the livery picks up sky reflections and a crisp sun highlight
  const glowMats = new Set()
  const paint = (map, rough = .42, glow) => std(map.uuid, () => {
    const m = new THREE.MeshPhysicalMaterial({ map, roughness: rough, metalness: 0, clearcoat: .7, clearcoatRoughness: .18, envMapIntensity: .55 })
    if (glow) { m.emissiveMap = glow; m.emissive.set(0xffffff); m.emissiveIntensity = 0; glowMats.add(m) }
    return m })
  const gloss = (c, rough = .38) => std('g' + c + rough, () => new THREE.MeshPhysicalMaterial({ color: c, roughness: rough, metalness: .05, clearcoat: .6, clearcoatRoughness: .2, envMapIntensity: .55 }))
  const wingMat = c => std('w' + c, () => new THREE.MeshStandardMaterial({ map: wingTexture(), color: c, roughness: .42, metalness: .35, envMapIntensity: .7 }))
  // every mesh of one aircraft type in one livery, shared by flying planes and instanced gate planes
  function aircraftParts(p) {
    const g = buildAircraft(p.shape), liv = p.liv, sh = p.shape
    const tx = liveryTextures(p.airline, liv, p.airline && api.airlineName(p.airline), g.fuseLen,
      { bw: g.bw, noseF: g.noseF, wingS: (g.L + (g.wingZ ?? 0)) / g.fuseLen, wingC: (g.rootC || 0) / g.fuseLen, deck2: sh.feat?.deck2, hump: sh.feat?.hump, fin: g.finP })
    const wingC = liv.wing === '#9aa3ad' || liv.wing === '#9ba3ab' ? '#c8ced4' : liv.wing
    return { g, defs: [[g.fuse, paint(tx.fuse, .36, tx.glow)], [g.wing, wingMat(wingC)], [g.tail, paint(tx.fin, .34)],
      [g.eng, gloss(tx.eng || liv.eng)], [g.winglets, gloss(tx.tip || liv.tail, .4)], [g.bits, gloss(tx.top || '#ffffff', .5)],
      [g.metal, solid('#a3aab2', .26, 1.6)], [g.dark, solid('#1d2126', .8, 0)],
      [g.intake, std('fan', () => new THREE.MeshStandardMaterial({ map: fanTex, roughness: .45, metalness: .5 }))], [g.spinners, solid('#c9ced3', .2, 1.4)],
      [g.gear, solid('#24272b', .75, .1)], [g.gearMetal, solid('#a3aab2', .26, 1.6)], [g.gearDoors, gloss(tx.top || '#ffffff', .5)]].filter(d => d[0]) }
  }
  const solid = (c, rough = .45, metal = .25) => std(c + rough + metal, () => new THREE.MeshStandardMaterial({ color: c, roughness: rough, metalness: metal * .5, envMapIntensity: .6 }))
  function planeMesh(p) {
    let m = meshes.get(p.hex)
    const key = (p.shape.key || p.shape.cls) + p.liv.body + p.liv.tail + (p.airline || '')
    if (m && m.userData.key === key) return m
    if (m) { scene.remove(m.userData.root) }
    const { g, defs } = aircraftParts(p)
    const model = new THREE.Group()
    const gearGeos = [g.gear, g.gearMetal, g.gearDoors]
    const parts = defs.filter(([geo]) => !gearGeos.includes(geo)).map(([geo, mat]) => new THREE.Mesh(geo, mat))
    if (g.props) { const pm = new THREE.Mesh(g.props, new THREE.MeshBasicMaterial({ color: 0x20252b, transparent: true, opacity: .35, side: THREE.DoubleSide, depthWrite: false })); model.add(pm) }
    let gear = null
    if (g.gear) { gear = new THREE.Group(); for (const [geo, mat] of defs) if (gearGeos.includes(geo)) { const q = new THREE.Mesh(geo, mat); q.castShadow = q.receiveShadow = true; gear.add(q) } model.add(gear) }
    for (const q of parts) { q.castShadow = true; q.receiveShadow = true; model.add(q) }
    if (g.rotor) parts[1].material = new THREE.MeshStandardMaterial({ color: 0x333333, transparent: true, opacity: .35 })
    const lightsG = new THREE.Group()
    if (g.tipL && !p.scenery) {   // parked gate planes are dark: no nav lights to draw
      const [tx0, ty0, tz0] = g.tipL
      const red = lightSprite(0xff2a2a), green = lightSprite(0x2aff7a), white = lightSprite(0xffffff), beacon = lightSprite(0xff2020)
      red.position.set(tx0, ty0 + .2, tz0); green.position.set(-tx0, ty0 + .2, tz0); white.position.set(0, g.y0 + g.bw * .3, g.L * 1.0); beacon.position.set(0, g.y0 + g.bw * .55, 0)
      const s1 = lightSprite(0xdcecff), s2 = lightSprite(0xdcecff); s1.position.copy(red.position); s2.position.copy(green.position)
      const land = lightSprite(0xfff8e8); land.position.set(0, g.y0 - g.bw * .3, -g.L * .9)
      lightsG.add(red, green, white, beacon, s1, s2, land)
      lightsG.userData = { red, green, white, beacon, s1, s2, land }
    }
    model.add(lightsG)
    // flat silhouette shadow for planes outside the shadow-mapped area (far away or high up)
    const shadow = new THREE.Group()
    if (!p.scenery) for (const geo of [g.fuse, g.wing, g.tail, g.eng]) if (geo) shadow.add(new THREE.Mesh(geo, shadowMat))
    const ring = new THREE.Mesh(new THREE.RingGeometry(.9, 1, 48).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x41b6e6, transparent: true, opacity: .9, depthWrite: false }))
    ring.visible = false
    const root = new THREE.Group(); root.add(model, shadow, ring); scene.add(root)
    m = { root, model, shadow, ring, gear, lights: lightsG, g, userData: { key } }
    m.userData.root = root
    meshes.set(p.hex, m)
    return m
  }

  // ---------- parked gate planes: one instanced batch per aircraft type + airline ----------
  const gateBatches = new Map()
  const selRing = new THREE.Mesh(new THREE.RingGeometry(.9, 1, 48).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x41b6e6, transparent: true, opacity: .9, depthWrite: false }))
  selRing.visible = false; scene.add(selRing)
  const propMat = new THREE.MeshBasicMaterial({ color: 0x20252b, transparent: true, opacity: .35, side: THREE.DoubleSide, depthWrite: false })
  function gateBatch(p) {
    const key = (p.shape.key || p.shape.cls) + '|' + (p.airline || '') + p.liv.body + p.liv.tail
    let b = gateBatches.get(key)
    if (b) return b
    const { g, defs: raw } = aircraftParts(p)
    if (g.props) raw.push([g.props, propMat])
    // parked planes never move their gear: merge parts that share a material to save draw calls
    const byMat = new Map()
    for (const [geo, mat] of raw) byMat.set(mat, [...(byMat.get(mat) || []), geo])
    const defs = [...byMat].map(([mat, geos]) => [geos.length > 1 ? mergeGeometries(geos) : geos[0], mat])
    const cap = 80
    b = { cap, parts: defs.map(([geo, m]) => { const im = new THREE.InstancedMesh(geo, m, cap); im.castShadow = im.receiveShadow = true; im.count = 0; im.frustumCulled = false; scene.add(im); return im }) }
    gateBatches.set(key, b)
    return b
  }
  const gm = new THREE.Matrix4(), gq = new THREE.Quaternion(), gy = new THREE.Vector3(0, 1, 0), gp = new THREE.Vector3(), g1 = new THREE.Vector3(1, 1, 1)
  function drawGatePlanes(list, selected) {
    const used = new Map()
    for (const p of list) {
      const b = gateBatch(p), n = used.get(b) || 0
      if (n >= b.cap) continue
      gq.setFromAxisAngle(gy, -p.dh * Math.PI / 180); gp.set(p.dx, 0, -p.dy); gm.compose(gp, gq, g1)
      for (const im of b.parts) im.setMatrixAt(n, gm)
      used.set(b, n + 1)
    }
    for (const b of gateBatches.values()) { const n = used.get(b) || 0; for (const im of b.parts) { im.count = n; im.instanceMatrix.needsUpdate = true } }
    selRing.visible = !!(selected && selected.scenery)
    if (selRing.visible) { selRing.position.set(selected.dx, .5, -selected.dy); selRing.scale.setScalar(selected.shape.len * .8) }
  }

  // ---------- ramp vehicles and ground crew (all instanced) ----------
  const RC = 700
  const rampMat = c => new THREE.MeshStandardMaterial({ color: c, roughness: .6, metalness: .1 })
  const box = (w, h, d, y = h / 2) => new THREE.BoxGeometry(w, h, d).translate(0, y, 0)
  const RAMP = {
    tugBody: [box(2.6, 1.1, 5.6, .75), rampMat('#f2c230')], tugCab: [box(1.6, 1.1, 1.6, 1.85).translate(0, 0, 1.6), rampMat('#2e343a')],
    loaderBase: [box(2.0, .9, 6.5, .6), rampMat('#e9ebed')], belt: [box(1.1, .25, 7.5).rotateX(-.33).translate(0, 2.2, -.3), rampMat('#3a3f45')],
    tractor: [box(1.5, 1.3, 2.6, .8), rampMat('#d23b2e')], cart: [box(1.6, 1.3, 3.0, 1.0), rampMat('#7b8a99')], cartTop: [box(1.7, .1, 3.1, 1.75), rampMat('#2f6db3')],
    fuelCab: [box(2.4, 2.4, 2.4, 1.6), rampMat('#e8e8e8')], tank: [new THREE.CylinderGeometry(1.2, 1.2, 7, 14).rotateX(Math.PI / 2).translate(0, 1.9, -4.8), rampMat('#cfd3d7')],
    cateringBase: [box(2.4, 1.2, 7, .9), rampMat('#3c4148')], cateringBox: [box(2.5, 2.6, 5, 1.3).translate(0, 0, -.6), rampMat('#f4f4f4')],
    cone: [new THREE.ConeGeometry(.22, .7, 8).translate(0, .35, 0), rampMat('#ff6a13')],
    person: [new THREE.CylinderGeometry(.22, .2, 1.2, 6).translate(0, .6, 0), rampMat('#2b313a')], vest: [new THREE.CylinderGeometry(.25, .25, .55, 6).translate(0, 1.1, 0), rampMat('#d7ff2b')],
    head: [new THREE.SphereGeometry(.15, 8, 6).translate(0, 1.55, 0), rampMat('#e7c6a4')],
  }
  const ramp = {}
  for (const [k, [geo, m]] of Object.entries(RAMP)) { const im = new THREE.InstancedMesh(geo, m, RC); im.count = 0; im.castShadow = true; im.frustumCulled = false; scene.add(im); ramp[k] = im }
  const beacons = new THREE.Points(new THREE.BufferGeometry(), new THREE.PointsMaterial({ color: 0xffa400, size: 4, map: glowTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }))
  beacons.frustumCulled = false; scene.add(beacons)
  const rq = new THREE.Quaternion(), rp = new THREE.Vector3(), rs = new THREE.Vector3(1, 1, 1), rm = new THREE.Matrix4(), rY = new THREE.Vector3(0, 1, 0)
  const hsh = (s, k) => { let h = 2166136261 ^ k; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return ((h >>> 0) % 1000) / 1000 }
  function drawCrews(list, t, night, camD) {
    const n = {}, put = (k, x, y, hdg, yOff = 0, sy = 1) => {
      const i = n[k] || 0; if (i >= RC) return; n[k] = i + 1
      rq.setFromAxisAngle(rY, -hdg * Math.PI / 180); rp.set(x, yOff, -y); rs.set(1, sy, 1); rm.compose(rp, rq, rs); ramp[k].setMatrixAt(i, rm)
    }
    const lights = []
    if (camD < 3500) for (const p of list) {
      const a = p.dh * Math.PI / 180, fx = Math.sin(a), fy = Math.cos(a), rx = Math.cos(a), ry = -Math.sin(a)
      const L = p.shape.len / 2, bw = p.shape.body, S = p.shape.span / 2, big = p.shape.len > 25, id = p.hex
      const at = (f, r) => [p.dx + fx * f + rx * r, p.dy + fy * f + ry * r]
      const H = p.dh
      // pushback tug, nose to nose with the aircraft (always there during a pushback)
      if (p.pushing || hsh(id, 1) < .4) {
        const tow = p.pushing && !p.pushMoving ? Math.min(30, ((t - p.push.t0) / 1000 - 195) * 1.5) : 0   // tug drives off once done
        const [x, y] = at(L + 3.4 + tow, tow * .3); put('tugBody', x, y, H + 180); put('tugCab', x, y, H + 180); lights.push([x, y, 2.6])
      }
      if (p.pushing) continue                                 // everyone else is clear of a departing aircraft
      // cones at the nose and wingtips
      if (hsh(id, 2) < .85) for (const [f, r] of [[L + 1.2, 0], [-L * .15, S + 1.2], [-L * .15, -S - 1.2]]) { const [x, y] = at(f, r); put('cone', x, y, H) }
      if (!big) continue
      // belt loader at the forward hold (right side) with a baggage train lined up behind it
      if (hsh(id, 3) < .7) {
        const [x, y] = at(L * .42, bw / 2 + 3.4); put('loaderBase', x, y, H - 90); put('belt', x, y, H - 90); lights.push([x, y, 1.6])
        const [tx, ty] = at(L * .42 + 2, bw / 2 + 9); put('tractor', tx, ty, H + 180)
        for (let c = 1; c <= 3; c++) { const [cx, cy] = at(L * .42 + 2 - c * 3.6, bw / 2 + 9); put('cart', cx, cy, H + 180); put('cartTop', cx, cy, H + 180) }
        for (let k = 0; k < 2; k++) { const [px, py] = at(L * .42 + .6 + k * 1.3, bw / 2 + 1.6 + Math.sin(t / 700 + k + id.length) * .25); put('person', px, py, H); put('vest', px, py, H); put('head', px, py, H) }
      }
      // fuel truck under the right wing
      if (hsh(id, 4) < .35) { const [x, y] = at(-L * .02, S * .42), hh = H; put('fuelCab', x, y, hh); put('tank', x, y, hh); lights.push([x, y, 3]) }
      // catering truck raised to the rear right door
      if (hsh(id, 5) < .3) {
        const [x, y] = at(-L * .72, bw / 2 + 4.2), lift = Math.max(0, p.shape.body * .9 + 1.2 - 2.6)
        put('cateringBase', x, y, H - 90); put('cateringBox', x, y, H - 90, lift)
      }
      // wing walker / marshaller at the nose
      if (hsh(id, 6) < .6) { const [px, py] = at(L + 6, -2.5); put('person', px, py, H + 180); put('vest', px, py, H + 180); put('head', px, py, H + 180) }
    }
    for (const [k, im] of Object.entries(ramp)) { im.count = n[k] || 0; im.instanceMatrix.needsUpdate = true }
    // amber beacons flash at night
    const on = night > .2 && Math.floor(t / 450) % 2
    beacons.visible = !!on && lights.length > 0
    if (beacons.visible) {
      beacons.geometry.setAttribute('position', new THREE.Float32BufferAttribute(lights.flatMap(([x, y, h]) => [x, h, -y]), 3))
      beacons.material.size = clamp(camD / 120, 3, 14)
    }
  }

  // ---------- trains & road traffic (instanced boxes) ----------
  const blueCars = new THREE.InstancedMesh(new THREE.BoxGeometry(3.1, 3.6, 14.6).translate(0, 1.8, 0), mat(0xd9dee3, .05), 120)
  const atsCars = new THREE.InstancedMesh(new THREE.BoxGeometry(2.8, 3.2, 12).translate(0, 1.6, 0), mat(0xf4f5f6, .05), 40)
  const autos = new THREE.InstancedMesh(new THREE.BoxGeometry(1.9, 1.5, 4.6).translate(0, .75, 0), new THREE.MeshLambertMaterial({ color: 0xffffff }), 1500)
  for (const im of [blueCars, atsCars, autos]) { im.frustumCulled = false; scene.add(im) }
  const tmpM = new THREE.Matrix4(), tmpQ = new THREE.Quaternion(), tmpE = new THREE.Euler(), tmpP = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1), tmpC = new THREE.Color()

  // ---------- jet bridges (instanced) ----------
  const NB = 400
  const bridgeParts = {
    tunnel: new THREE.InstancedMesh(new THREE.BoxGeometry(3.2, 2.9, 1), new THREE.MeshLambertMaterial({ color: 0xd8dce0 }), NB),
    glass: new THREE.InstancedMesh(new THREE.BoxGeometry(3.32, .9, 1), new THREE.MeshLambertMaterial({ color: 0x33495c, emissive: 0xffd9a0, emissiveIntensity: 0 }), NB),
    roof: new THREE.InstancedMesh(new THREE.BoxGeometry(3.5, .25, 1), new THREE.MeshLambertMaterial({ color: 0x8d949c }), NB),
    cab: new THREE.InstancedMesh(new THREE.BoxGeometry(4.4, 3.3, 3.6), new THREE.MeshLambertMaterial({ color: 0xbfc6cd }), NB),
    hood: new THREE.InstancedMesh(new THREE.BoxGeometry(4.0, 3.0, .9), new THREE.MeshLambertMaterial({ color: 0x2d3238 }), NB),
    leg: new THREE.InstancedMesh(new THREE.CylinderGeometry(.28, .28, 1, 6).translate(0, .5, 0), new THREE.MeshLambertMaterial({ color: 0x6e757d }), NB * 2),
    wheels: new THREE.InstancedMesh(new THREE.BoxGeometry(3.4, .9, 1.4), new THREE.MeshLambertMaterial({ color: 0x3b4046 }), NB),
    rotunda: new THREE.InstancedMesh(new THREE.CylinderGeometry(2.3, 2.3, 3.3, 14), new THREE.MeshLambertMaterial({ color: 0xc9ced4 }), NB),
    column: new THREE.InstancedMesh(new THREE.CylinderGeometry(.7, .8, 1, 8).translate(0, .5, 0), new THREE.MeshLambertMaterial({ color: 0x9aa1a8 }), NB),
  }
  for (const im of Object.values(bridgeParts)) { im.frustumCulled = false; im.count = 0; scene.add(im) }
  const bq = new THREE.Quaternion(), bs = new THREE.Vector3(), be = new THREE.Euler(), bp = new THREE.Vector3()
  function place(im, i, x, y, z, yaw, pitch, sx, sy, sz) {
    be.set(pitch, yaw, 0, 'YXZ'); bq.setFromEuler(be); bp.set(x, y, z); bs.set(sx, sy, sz)
    tmpM.compose(bp, bq, bs); im.setMatrixAt(i, tmpM)
  }
  function drawBridges(list, night) {
    const P = bridgeParts, AH = 4.6
    let i = 0, li = 0
    for (const b of list) {
      if (i >= NB) break
      const ax = b.ax, az = -b.ay, cx = b.cx, cz = -b.cy
      const dx = cx - ax, dz = cz - az, horiz = Math.hypot(dx, dz)
      if (horiz < 2) continue
      const yaw = Math.atan2(dx, dz)
      const y0 = AH + 1.45, y1 = b.h + 1.45, pitch = -Math.atan2(y1 - y0, horiz)
      const len = Math.hypot(horiz, y1 - y0) - 2
      const mx = ax + dx / 2, mz = az + dz / 2, my = (y0 + y1) / 2
      place(P.tunnel, i, mx, my, mz, yaw, pitch, 1, 1, len)
      place(P.glass, i, mx, my + .35, mz, yaw, pitch, 1, 1, len * .96)
      place(P.roof, i, mx, my + 1.55, mz, yaw, pitch, 1, 1, len)
      // the cab turns to meet the fuselage; the dark hood is the canopy that seals against the door
      place(P.cab, i, cx - Math.sin(yaw) * 1.2, y1, cz - Math.cos(yaw) * 1.2, yaw, 0, 1, 1, 1)
      place(P.hood, i, cx + Math.sin(yaw) * .7, y1, cz + Math.cos(yaw) * .7, yaw, 0, 1, b.docked ? 1 : .6, 1)
      // drive column and wheel bogie a few metres back from the cab
      const wx = cx - Math.sin(yaw) * 6, wz = cz - Math.cos(yaw) * 6, wy = y1 - (y1 - y0) * (6 / horiz) - 1.45
      place(P.wheels, i, wx, .45, wz, yaw, 0, 1, 1, 1)
      for (const s of [-1, 1]) place(P.leg, li++, wx + Math.cos(yaw) * 1.1 * s, .9, wz - Math.sin(yaw) * 1.1 * s, 0, 0, 1, Math.max(.5, wy - .9), 1)
      // rotunda and its column at the terminal end
      place(P.rotunda, i, ax, AH + 1.45, az, yaw, 0, 1, 1, 1)
      place(P.column, i, ax, 0, az, 0, 0, 1, AH - .2, 1)
      i++
    }
    for (const [k, im] of Object.entries(P)) { im.count = k === 'leg' ? li : i; im.instanceMatrix.needsUpdate = true }
    P.glass.material.emissiveIntensity = .55 * night
  }

  // ---------- trails ----------
  const trail = new THREE.Line(new THREE.BufferGeometry(), new THREE.LineDashedMaterial({ color: 0x41b6e6, dashSize: 30, gapSize: 20, transparent: true, opacity: .85 }))
  scene.add(trail)

  // ---------- camera rig ----------
  const fitDist = () => R * 1.08 / Math.tan(camera.fov * Math.PI / 360) / Math.min(1, camera.aspect)
  function home(instant) {
    const d = fitDist()
    const tgt = V(CENTER[0], CENTER[1] - R * .08)
    const pos = tgt.clone().add(new THREE.Vector3(Math.sin(-.35) * d * .62, d * .78, Math.cos(-.35) * d * .62))
    if (instant) { controls.target.copy(tgt); camera.position.copy(pos) } else { rig.target = tgt; rig.pos = pos }
  }
  const rig = { target: null, pos: null, follow: null, dist: null }
  function resize(w, h) { renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix() }

  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(), groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), hit = new THREE.Vector3()
  const W = () => el.clientWidth, H = () => el.clientHeight
  function project(x, n, h = 0) {
    tmpP.set(x, h, -n).project(camera)
    return [(tmpP.x + 1) / 2 * W(), (1 - tmpP.y) / 2 * H(), tmpP.z < 1]
  }
  function unproject(px, py) {
    ndc.set(px / W() * 2 - 1, -(py / H()) * 2 + 1); ray.setFromCamera(ndc, camera)
    return ray.ray.intersectPlane(groundPlane, hit) ? [hit.x, -hit.z] : null
  }
  const pxToM = (dist) => dist * 2 * Math.tan(camera.fov * Math.PI / 360) / H()
  function metresPerPixel(px, py) { const g = unproject(px, py); if (!g) return 50; return pxToM(camera.position.distanceTo(tmpP.set(g[0], 0, -g[1]))) }

  let lastT = performance.now()
  function render(t, state) {
    const now = performance.now(), dt = Math.min(.1, (now - lastT) / 1000); lastT = now
    paintGround(); paintDetail(); buildClouds()
    const { night, sun, planes, selected, following, tv, goal } = state
    // sky and light
    const day = 1 - night
    const sky = new THREE.Color().setRGB(.87 * day + .05 * night, .9 * day + .07 * night, .93 * day + .14 * night, THREE.SRGBColorSpace)
    if (state.fog > .05) sky.lerp(new THREE.Color(night > .5 ? 0x3a4250 : 0xe6eaed), state.fog * .6)
    scene.background = sky; scene.fog.color.copy(sky)
    const camD = camera.position.distanceTo(controls.target)
    scene.fog.near = camD * (1.4 - state.fog * .9); scene.fog.far = camD * (5 - state.fog * 3.6) + 4000
    const el2 = Math.max(sun.elev, 3) * Math.PI / 180, az = sun.az * Math.PI / 180
    sunL.position.set(controls.target.x + Math.sin(az) * Math.cos(el2) * 5000, Math.sin(el2) * 5000, controls.target.z - Math.cos(az) * Math.cos(el2) * 5000)
    sunL.target.position.copy(controls.target)
    const warm = sun.elev > -4 && sun.elev < 10 ? 1 - Math.abs(sun.elev - 3) / 7 : 0
    sunL.color.setRGB(1, .95 - warm * .2, .88 - warm * .35)
    sunL.intensity = 2.6 * clamp(sun.elev / 8, 0, 1) * (1 - state.wxCover * .35)
    hemi.intensity = .45 + (sun.elev > 2 ? .95 : 1.3) * day
    hemi.color.setRGB(.9 * day + .35 * night, .94 * day + .42 * night, day + .7 * night)
    mats.glass.emissiveIntensity = .2 * night
    for (const m of glowMats) m.emissiveIntensity = 1.4 * night
    cab.material.emissiveIntensity = .9 * night
    for (const m of cloudMats) m.color.setRGB(1 - night * .8, 1 - night * .78, 1 - night * .72)
    under.material.color.setRGB(.89 - night * .75, .91 - night * .74, .93 - night * .7)
    clouds.rotation.y = Math.sin(t / 120000) * .02
    // night lights scale with distance so they stay visible from far away
    const lk = clamp(camD / 2200, .6, 3), lightA = clamp(Math.max(night, state.fog * .7) * 1.2, 0, 1)
    for (const { pts, size } of pointSets) { pts.material.opacity = pts.userData.dim ? lightA * .55 : lightA; pts.material.size = size * lk; pts.visible = lightA > .02 }
    setApproach(state.active)
    appr.material.opacity = lightA; appr.material.size = 10 * lk
    rabbit.material.opacity = lightA; rabbit.material.size = 40 * lk
    if (apprEnds.length) {
      const pos = rabbit.geometry.attributes.position, ph = (t / 500) % 1, d = 900 - ph * 840
      apprEnds.forEach((e, i) => { const r = e.r, sg = e.atA ? -1 : 1, p = e.atA ? r.a : r.b; pos.setXYZ(i, p[0] + r.ux * d * sg, 3, -(p[1] + r.uy * d * sg)) })
      pos.needsUpdate = true
    }

    // camera following / TV mode
    if ((following && selected) || tv) {
      const gx = goal.x, gy = goal.y
      const tgt = V(gx, gy, 0)
      if (selected && following) tgt.y = Math.max(0, selected.dalt * 0.3048 * ALT_K)
      const prev = controls.target.clone()
      controls.target.lerp(tgt, 1 - Math.exp(-dt * 3))
      camera.position.add(controls.target.clone().sub(prev))
      const wantD = clamp(600 / goal.s, 180, 9000)
      const off = camera.position.clone().sub(controls.target)
      const len = off.length(), nl = len + (wantD - len) * (1 - Math.exp(-dt * 1.5))
      if (tv) off.applyAxisAngle(new THREE.Vector3(0, 1, 0), dt * .06)
      camera.position.copy(controls.target).add(off.setLength(nl))
    } else if (rig.target) {
      controls.target.lerp(rig.target, 1 - Math.exp(-dt * 4)); camera.position.lerp(rig.pos, 1 - Math.exp(-dt * 4))
      if (controls.target.distanceTo(rig.target) < 2) rig.target = null
    }
    controls.update()
    const shR = clamp(camD * .7, 120, 1600), shadowsOn = sun.elev > 2
    sunL.castShadow = shadowsOn
    if (shadowsOn) {
      const sc = sunL.shadow.camera
      sc.left = sc.bottom = -shR; sc.right = sc.top = shR; sc.near = 10; sc.far = 12000; sc.updateProjectionMatrix()
      sunL.shadow.normalBias = clamp(shR / 400, .3, 3)
    }

    // aircraft
    const seen = new Set(), tanF = 2 * Math.tan(camera.fov * Math.PI / 360) / H()
    const shK = sun.elev > 2 ? 1 / Math.tan(Math.max(sun.elev, 12) * Math.PI / 180) : 0
    drawGatePlanes(planes.filter(p => p.scenery), selected)
    drawCrews(planes.filter(p => p.ground && (p.scenery || p.gs < 2)), t, night, camD)
    for (const p of planes) {
      if (p.scenery) continue
      seen.add(p.hex)
      const m = planeMesh(p), g = m.g
      const alt = Math.max(0, p.dalt * 0.3048) * ALT_K
      const pos = V(p.dx, p.dy, alt)
      const dist = camera.position.distanceTo(pos)
      const minK = 24 * dist * tanF / p.shape.len
      // only planes in the air get blown up for visibility; on the ground they stay close to true size so the apron stays tidy
      const k = p.scenery || (p.ground && p.gs < 3) ? 1 : p.ground ? Math.min(Math.max(1, minK), 1.5) : Math.max(1, minK)
      // pitch from climb rate, bank from turn rate
      const pitch = p.ground ? (p.phase === 'takeoff' && p.gs > 130 ? .1 : 0) : clamp(Math.atan2(p.vs * 0.00508, Math.max(p.gs, 60) * 0.514), -.12, .28)
      const turn = ((p.dh - (m.lastH ?? p.dh) + 540) % 360) - 180
      m.lastH = p.dh
      m.bank = (m.bank || 0) + ((p.ground ? 0 : clamp(-turn / Math.max(dt, 1e-3) * .06, -.5, .5)) - (m.bank || 0)) * (1 - Math.exp(-dt * 2))
      m.model.position.copy(pos); m.model.scale.setScalar(k)
      m.model.rotation.set(pitch, -p.dh * Math.PI / 180, m.bank, 'YXZ')
      // shadow on the ground, pushed away from the sun
      const shOff = alt * shK, saz = (sun.az + 180) * Math.PI / 180
      m.shadow.position.set(pos.x + Math.sin(saz) * shOff, .3, pos.z - Math.cos(saz) * shOff)
      m.shadow.scale.set(k, .002, k); m.shadow.rotation.set(0, -p.dh * Math.PI / 180, 0)
      m.shadow.visible = sun.elev > 2 && alt < 1400 && !(shadowsOn && Math.hypot(pos.x - controls.target.x, pos.z - controls.target.z) < shR * .8)
      if (m.gear) m.gear.visible = p.ground || p.dalt < 1500
      // selection ring
      m.ring.visible = p === selected
      if (m.ring.visible) { m.ring.position.set(pos.x, alt + .5, pos.z); m.ring.scale.setScalar(g.L * k * .8) }
      // lights
      const L = m.lights.userData
      if (L && L.red) {
        const moving = p.gs > 3 || !p.ground, lit = night > .25 && !p.scenery
        const spx = clamp(dist * tanF * 9, 2, 400) / k
        for (const s of [L.red, L.green, L.white]) { s.visible = moving || lit; s.scale.setScalar(spx) }
        L.beacon.visible = moving && (t / 1000 + p.hex.charCodeAt(5) / 20) % 1.1 < .12; L.beacon.scale.setScalar(spx * 1.8)
        const ph = (t / 1000 + p.hex.charCodeAt(4) / 30) % 1.2, strobe = (!p.ground || p.phase === 'takeoff' || p.phase === 'rollout') && (ph < .05 || (ph > .12 && ph < .17))
        L.s1.visible = L.s2.visible = strobe; L.s1.scale.setScalar(spx * 2.6); L.s2.scale.setScalar(spx * 2.6)
        L.land.visible = lit && moving && (alt < 900 || p.ground); L.land.scale.setScalar(spx * 1.5)
        for (const s of [L.red, L.green, L.white, L.land]) s.material.opacity = clamp(.35 + night, 0, 1)
      }
    }
    for (const [hex, m] of meshes) if (!seen.has(hex)) { scene.remove(m.root); meshes.delete(hex) }

    // trail for the selected plane
    if (selected && selected.hist.length > 1) {
      const arr = []
      for (const q of selected.hist) arr.push(q[0], Math.max(0, q[2] * .3048) * ALT_K, -q[1])
      arr.push(selected.dx, Math.max(0, selected.dalt * .3048) * ALT_K, -selected.dy)
      trail.geometry.dispose(); trail.geometry = new THREE.BufferGeometry(); trail.geometry.setAttribute('position', new THREE.Float32BufferAttribute(arr, 3))
      trail.computeLineDistances(); trail.material.dashSize = 25 * lk; trail.material.gapSize = 18 * lk; trail.visible = true
    } else trail.visible = false

    // trains
    let bi = 0, ai = 0
    for (const c of state.trainCars) {
      const im = c.line === 'blue' ? blueCars : atsCars, idx = c.line === 'blue' ? bi++ : ai++
      if (idx >= im.count) continue
      tmpE.set(0, -c.b * Math.PI / 180, 0); tmpQ.setFromEuler(tmpE)
      tmpP.set(c.x, c.line === 'ats' ? 7 : (c.tunnel ? -20 : 0), -c.y)
      tmpM.compose(tmpP, tmpQ, one); im.setMatrixAt(idx, tmpM)
    }
    blueCars.count = Math.min(bi, 120); atsCars.count = Math.min(ai, 40)
    blueCars.instanceMatrix.needsUpdate = true; atsCars.instanceMatrix.needsUpdate = true
    let ci = 0
    for (const c of state.cars) {
      if (ci >= 1500) break
      tmpE.set(0, -c.b * Math.PI / 180, 0); tmpQ.setFromEuler(tmpE); tmpP.set(c.x + Math.cos(c.b * Math.PI / 180) * 2, 0, -(c.y - Math.sin(c.b * Math.PI / 180) * 2))
      tmpM.compose(tmpP, tmpQ, one); autos.setMatrixAt(ci, tmpM); autos.setColorAt(ci, tmpC.set(c.c)); ci++
    }
    autos.count = ci; autos.instanceMatrix.needsUpdate = true; if (autos.instanceColor) autos.instanceColor.needsUpdate = true

    drawBridges(state.bridges || [], night)
    ;(window.tinyordProfWrap || ((n, f) => f()))('gl.render', () => renderer.render(scene, camera))
  }
  function zoom(f) { const off = camera.position.clone().sub(controls.target); off.multiplyScalar(1 / f); off.clampLength(controls.minDistance, controls.maxDistance); rig.target = controls.target.clone(); rig.pos = controls.target.clone().add(off) }
  // city buildings (the larger ones: warehouses, offices, hotels, schools) and street lights, once loaded
  function addCity(C, cityLights) {
    const pos = [], nrm = [], hsh = i => { const x = Math.sin(i * 91.17) * 43758.5; return x - Math.floor(x) }
    C.bld.forEach((a, i) => {
      const n = (a.length - 1) / 2; if (n < 4) return
      let A = 0; for (let k = 0; k < n; k++) { const j = (k + 1) % n; A += a[1 + 2 * k] * a[2 + 2 * j] - a[1 + 2 * j] * a[2 + 2 * k] }
      const area = Math.abs(A) / 2
      if (area < 900 && a[0] < 14) return
      const h = a[0] || Math.min(16, 6 + Math.sqrt(area) * .06 + hsh(i) * 5)
      const ring = []; for (let k = 0; k < n; k++) ring.push(new THREE.Vector2(a[1 + 2 * k], a[2 + 2 * k]))
      if (ring[0].equals(ring[n - 1])) ring.pop()
      if (ring.length < 3) return
      if (A < 0) ring.reverse()
      for (const t of THREE.ShapeUtils.triangulateShape(ring, [])) for (const k of t) { pos.push(ring[k].x, h, -ring[k].y); nrm.push(0, 1, 0) }
      for (let k = 0; k < ring.length; k++) {
        const p = ring[k], q = ring[(k + 1) % ring.length], dx = q.x - p.x, dy = q.y - p.y, l = Math.hypot(dx, dy) || 1, nx = dy / l, nz = dx / l
        pos.push(p.x, 0, -p.y, q.x, 0, -q.y, q.x, h, -q.y, p.x, 0, -p.y, q.x, h, -q.y, p.x, h, -p.y)
        for (let m = 0; m < 6; m++) nrm.push(nx, 0, nz)
      }
    })
    if (pos.length) {
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3))
      const m = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ color: 0xb4aba6, side: THREE.DoubleSide })); m.castShadow = m.receiveShadow = true; scene.add(m)
    }
    points(cityLights.filter(q => q[2] === 1), 0xff9a3c, 24, 8)
    points(cityLights.filter(q => q[2] === 0), 0xffa850, 18, 7)
    points(cityLights.filter(q => q[2] === 2), 0xffcf8a, 9, 6)
    groundKey = ''
  }

  return {
    addCity,
    el, render, resize, project, unproject, metresPerPixel, home, zoom, controls, scene, camera, renderer,
    altOf: p => Math.max(0, p.dalt * 0.3048) * ALT_K,
    setVisible(v) { el.style.display = v ? 'block' : 'none'; controls.enabled = v },
  }
}
