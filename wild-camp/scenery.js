import * as T from 'three'
import { group, box, tube, bar } from './models.js'
import { grill, stocks } from './world.js'
import { terrain, surface, elevation } from './terrain.js'
import { forest } from './forest.js'
import { daylight, lake, lamps, campfire, contact } from './light.js'
import { bake } from './bake.js'

function shelter(root, x, z, scale, color) {
  const g = group(root, x, 0.017, z)
  g.rotation.y = 0.855
  g.scale.setScalar(scale)
  const fly = new T.MeshStandardMaterial({ color, roughness: 0.86, side: T.DoubleSide })
  const floor = new T.MeshStandardMaterial({ color: 0x252927, roughness: 0.89, side: T.DoubleSide })
  const seams = 0x302e26
  function canopy(u, v) {
    const a = u * Math.PI * 2
    // Rounded rectangular floor and a taut fly between the crossed poles.
    const f = Math.cos(v * Math.PI * 0.5)
    const corner = 1 - 0.11 * Math.cos(a * 4)
    const fold = Math.sin(Math.PI * v) * (0.012 * Math.cos(24 * a) + 0.01 * Math.cos(17 * a + v * 3))
    const r = f * corner + fold
    return new T.Vector3(1.51 * r * Math.sin(a), 1.87 * Math.sin(v * Math.PI * 0.5), 1.77 * r * Math.cos(a))
  }
  function cloth(start, end, mat, door) {
    const geo = new T.BufferGeometry(),
      verts = [],
      uv = [],
      faces = []
    for (let j = 0; j <= 18; j++)
      for (let i = 0; i <= 80; i++) {
        const u = i / 80,
          v = start + ((end - start) * j) / 18
        const p = canopy(u, v)
        verts.push(p.x, p.y, p.z)
        uv.push(u, v)
        const k = j * 81 + i
        if (j === 18 || i === 80) continue
        if (door && Math.min(i + 0.5, 79.5 - i) < 6.5 * Math.sqrt(Math.max(0, 1 - (j / 10) ** 2))) continue
        faces.push(k, k + 1, k + 81, k + 1, k + 82, k + 81)
      }
    geo.setIndex(faces)
    geo.setAttribute('position', new T.Float32BufferAttribute(verts, 3))
    geo.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
    geo.computeVertexNormals()
    g.add(new T.Mesh(geo, mat))
  }
  cloth(0, 0.069, floor, false)
  cloth(0.069, 1, fly, true)
  const pole = new T.MeshStandardMaterial({ color: 0x353636, metalness: 0.58, roughness: 0.46 })
  for (const a of [0.125, 0.375, 0.625, 0.875]) {
    const spline = new T.CatmullRomCurve3(
      Array.from({ length: 15 }, (_, i) => canopy(a, i / 14).multiplyScalar(1.012)),
    )
    g.add(new T.Mesh(new T.TubeGeometry(spline, 24, 0.018, 7, false), pole))
    const top = canopy(a, 0.46),
      peg = canopy(a, 0).multiplyScalar(1.27)
    bar(g, 0xbe9d67, top.toArray(), peg.toArray(), 0.006)
    bar(g, seams, peg.toArray(), [peg.x, 0.136, peg.z + 0.02], 0.014)
  }
  const doorway = []
  for (let i = 0; i <= 32; i++) {
    const a = (i * Math.PI) / 32
    doorway.push(canopy(0.082 * Math.cos(a), 0.068 + 0.51 * Math.sin(a)).multiplyScalar(1.016))
  }
  g.add(new T.Mesh(new T.TubeGeometry(new T.CatmullRomCurve3(doorway), 32, 0.023, 7, false), pole))
  box(g, seams, 0, 0.093, 0.5, 1.83, 0.057, 2.24)
  for (const side of [-1, 1]) {
    box(g, 0x754437, 0.394 * side, 0.193, 0.461, 0.706, 0.192, 1.864, 0.093)
    box(g, 0xac9f82, 0.394 * side, 0.306, 0.987, 0.592, 0.156, 0.402, 0.076)
  }
}

function campsite(scene) {
  const g = group(scene),
    legs = 0x443936,
    wood = 0xa16136,
    steel = 0xbab4a6
  shelter(g, -9, -4, 1, 0xb66529)
  shelter(g, -6, -6.5, 0.77, 0x2e5954)
  const bulbs = []
  const wires = [
    [-6.7, 3.9],
    [-6.7, -3.7],
    [2.9, -4.4],
  ]
  for (const [i, [x, z]] of wires.entries()) {
    tube(g, wood, x, 1.93, z, 0.094, 3.86)
    if (!i) continue
    const [sx, sz] = wires[i - 1]
    let last = [sx, 3.78, sz]
    for (let j = 1; j <= 14; j++) {
      const f = j / 14,
        pos = [sx + (x - sx) * f, 3.78 - 0.64 * Math.sin(f * 3.14), sz + (z - sz) * f]
      bar(g, legs, last, pos, 0.015)
      last = pos
      if (j < 14) {
        tube(g, legs, pos[0], pos[1] - 0.06, pos[2], 0.037, 0.14)
        bulbs.push([pos[0], pos[1] - 0.16, pos[2]])
      }
    }
  }
  for (const [x, z, w, d, h] of [
    [-3.35, 2.6, 2.51, 0.88, 0.29],
    [3.25, 2.65, 0.82, 1.49, 0.58],
  ]) {
    box(g, wood, x, h * 0.5, z, w, h, d)
    for (let j = 0; j < 3; j++) box(g, 0xc28045, x, h, z + ((j - 1) * d) / 3, w, 0.06, d / 3 - 0.025)
    for (const i of [-1, 1])
      for (const j of [-1, 1])
        box(g, legs, x + i * (w / 2 - 0.043), h * 0.5, z + j * (d / 2 - 0.043), 0.101, h, 0.101)
  }
  for (const o of stocks) {
    const paint = o.id === 'can' ? 0xcb4e24 : 0x16605a
    for (const i of [-1, 1]) {
      box(g, paint, o.x, 0.399, o.z + i * 0.234, 0.78, 0.18, 0.035)
      box(g, paint, o.x + i * 0.39, 0.399, o.z, 0.033, 0.18, 0.49)
    }
  }
  const bbq = group(g, grill.x, 0, grill.z)
  box(bbq, 0x332e2b, 0, 0.792, 0, 1.44, 0.32, 0.843)
  box(bbq, 0xff4f0c, 0, 0.956, 0, 1.35, 0.023, 0.745)
  for (const i of [-1, 1])
    for (const j of [-1, 1]) bar(bbq, legs, [0.68 * i, 0, j * 0.38], [0.58 * i, 0.8, j * 0.28], 0.043)
  for (let i = -8; i <= 8; i++) box(bbq, 0x473a32, i * 0.083, 0.986, 0, 0.045, 0.03, 0.852)
  const timber = new T.MeshStandardMaterial({ ...surface('weathered_planks'), color: 0xd5a97b })
  const iron = new T.MeshStandardMaterial({ color: 0x3c3834, metalness: 0.72, roughness: 0.36 })
  const poles = new T.MeshStandardMaterial({ color: 0xbab4a6, metalness: 0.8, roughness: 0.28 })
  const coals = new T.MeshStandardMaterial({ color: 0x3c1206, emissive: 0xff4602, emissiveIntensity: 1.5 })
  const replace = new Map([
    [wood, timber],
    [0xc28045, timber],
    [0x332e2b, iron],
    [0x473a32, iron],
    [steel, poles],
    [0xff4f0c, coals],
  ])
  g.traverse((m) => {
    if (m.isMesh) m.material = replace.get(m.material.color.getHex()) || m.material
  })
  bake(g)
  lamps(scene, bulbs)
  for (const [x, z, w, d] of [
    [-9, -4, 5, 4],
    [-6, -6.5, 3.1, 3.5],
    [-3.35, 2.6, 3.8, 1.7],
    [3.25, 2.65, 1.45, 2],
    [-2.75, -2.45, 2.3, 1.5],
  ])
    contact(scene, w, d, 0.68, x, z)
}

export function scenery(scene, config) {
  const sun = daylight(scene, config)
  const reflect = lake(scene, config)
  terrain(scene)
  const wind = forest(scene, config)
  campsite(scene)
  const pit = group(scene)
  const burn = campfire(pit)
  return (t, at, w) => {
    sun(at)
    reflect(t)
    wind(t, at)
    const fire = w.gear.find((o) => o.type === 'fire' && !o.stored && !o.carrier && o.stage === 2)
    pit.visible = !!fire
    if (fire) {
      pit.position.set(fire.x, elevation(fire.x, fire.z), fire.z + 6)
      burn(t)
    }
  }
}
