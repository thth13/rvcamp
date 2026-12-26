import * as T from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'

const block = new T.BoxGeometry(),
  orb = new T.SphereGeometry(0.5, 16, 10),
  rock = new T.DodecahedronGeometry(0.5)
const geometries = new Map(),
  paints = new Map()
function geo(key, make) {
  if (!geometries.has(key)) geometries.set(key, make())
  return geometries.get(key)
}
export function group(root, x = 0, y = 0, z = 0) {
  const g = new T.Group()
  g.position.set(x, y, z)
  root?.add(g)
  return g
}
export function mesh(root, shape, color, x, y, z, w = 1, h = 1, d = 1) {
  if (!paints.has(color)) paints.set(color, new T.MeshStandardMaterial({ color, roughness: 0.77 }))
  const m = new T.Mesh(shape, paints.get(color))
  m.scale.set(w, h, d)
  m.position.set(x, y, z)
  m.castShadow = m.receiveShadow = true
  root.add(m)
  return m
}
export function box(g, c, x, y, z, w, h, d, r = 0) {
  if (!r) return mesh(g, block, c, x, y, z, w, h, d)
  return mesh(
    g,
    geo([w, h, d, r].join(), () => new RoundedBoxGeometry(w, h, d, 2, r)),
    c,
    x,
    y,
    z,
  )
}
export const oval = (g, c, x, y, z, w, h = w, d = w) => mesh(g, orb, c, x, y, z, w, h, d)
export const stone = (g, c, x, y, z, w, h = w, d = w) => mesh(g, rock, c, x, y, z, w, h, d)
export function tube(g, c, x, y, z, r, h, top = 1, n = 12) {
  const shape = geo('c' + top + '-' + n, () => new T.CylinderGeometry(top, 1, 1, n))
  return mesh(g, shape, c, x, y, z, r, h, r)
}
export function bar(g, c, a, b, r = 0.025) {
  const diff = new T.Vector3(...b).sub(new T.Vector3(...a))
  const pos = diff
    .clone()
    .multiplyScalar(0.5)
    .add(new T.Vector3(...a))
  const m = tube(g, c, ...pos.toArray(), r, diff.length(), 1, 8)
  m.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), diff.normalize())
  return m
}
const cream = 0xffedc4,
  dark = 0x202831,
  teal = 0x19767b,
  silver = 0xc5c8bc,
  wood = 0xb67440
export function beverage(g, bottle) {
  const c = bottle ? 0x553319 : 0xdb5726
  const r = bottle ? 0.061 : 0.068
  tube(g, c, 0, 0, 0, r, 0.21)
  tube(g, cream, 0, 0, 0, r + 0.002, 0.127)
  tube(g, teal, 0, 0, 0, r + 0.003, 0.074)
  for (let i = 0; i < 6; i++) {
    const a = (i * Math.PI) / 3
    oval(g, 0xffc354, 0.07 * Math.cos(a), 0, 0.07 * Math.sin(a), 0.031, 0.043, 0.031)
  }
  if (bottle) {
    tube(g, c, 0, 0.136, 0, r, 0.065, 0.49)
    tube(g, c, 0, 0.222, 0, 0.03, 0.112)
    tube(g, 0xfba635, 0, 0.28, 0, 0.035, 0.025)
  } else {
    tube(g, silver, 0, 0.108, 0, r, 0.015)
    oval(g, dark, 0, 0.117, 0.027, 0.035, 0.005, 0.044)
    tube(g, silver, 0, -0.103, 0, r, 0.016)
  }
}
// All dimensions are metres. A closed bun is 11.6 cm across.
export function food(g, parts, closed = false) {
  let y = 0
  if (parts.includes('bun')) {
    tube(g, 0xc3722d, 0, 0.012, 0, 0.054, 0.024, 1.052, 32)
    tube(g, 0xf2cb87, 0, 0.024, 0, 0.056, 0.004, 1, 32)
    y = 0.026
  }
  if (parts.includes('meat') || parts.includes('raw')) {
    const raw = parts.includes('raw')
    const patty = tube(g, raw ? 0xad4237 : 0x572b1b, 0, y + 0.011, 0, 0.054, 0.021, 0.986, 32)
    patty.material.roughness = 0.58
    for (let i = 0; i < 18; i++) {
      const a = i * 2.399,
        r = 0.047 * Math.sqrt(i / 18)
      stone(g, raw ? 0xd2836b : 0x884627, Math.sin(a) * r, y + 0.021, Math.cos(a) * r, 0.009, 0.004, 0.005)
    }
    if (!raw)
      for (let i = -2; i <= 2; i++)
        box(g, 0x30150d, i * 0.017, y + 0.022, 0, 0.004, 0.001, 0.098 - 0.012 * Math.abs(i))
    y += 0.023
  }
  if (parts.includes('cheese')) {
    box(g, 0xfeb129, 0, y + 0.002, 0, 0.103, 0.004, 0.103, 0.0016).rotation.y = 0.31
    y += 0.004
  }
  if (closed) {
    tube(g, 0xd48131, 0, y + 0.008, 0, 0.057, 0.016, 0.99, 32)
    oval(g, 0xe2953c, 0, y + 0.013, 0, 0.116, 0.056, 0.116)
    for (let i = 0; i < 25; i++) {
      const a = i * 2.399,
        r = 0.049 * Math.sqrt(i / 25)
      oval(
        g,
        cream,
        Math.cos(a) * r,
        y + 0.013 + 0.028 * Math.sqrt(1 - (r / 0.058) ** 2),
        Math.sin(a) * r,
        0.002,
        0.0015,
        0.004,
      ).rotation.y = a
    }
  }
}
export function outdoor(g, type, parts = []) {
  if (type === 'table') {
    for (let i = 0; i < 7; i++) box(g, wood, 0, 0.765, (i - 3) * 0.113, 1.52, 0.041, 0.109, 0.008)
    for (const j of [-1, 1]) {
      box(g, dark, 0, 0.727, 0.32 * j, 1.46, 0.04, 0.036)
      for (const i of [-1, 1]) {
        bar(g, silver, [0.609 * i, 0.016, 0.319 * j], [-0.484 * i, 0.734, 0.319 * j], 0.019)
        bar(g, dark, [0.607 * i, 0.024, 0.319 * j], [0.598 * i, 0.031, 0.319 * j], 0.034)
      }
      oval(g, dark, 0, 0.418, 0.34 * j, 0.052)
    }
    box(g, cream, 0, 0.796, 0, 0.628, 0.021, 0.38, 0.01)
    if (parts.length === 3 && !parts.includes('raw')) food(group(g, 0, 0.808, 0), parts, true)
    else
      parts.forEach((type, i) =>
        food(group(g, (i - (parts.length - 1) / 2) * 0.174, 0.808, 0), [type], type === 'bun'),
      )
  } else if (type === 'chair') {
    box(g, 0xb65e31, 0, 0.443, 0, 0.581, 0.048, 0.497, 0.017)
    box(g, 0xbb6134, 0, 0.721, 0.256, 0.571, 0.569, 0.042, 0.018).rotation.x = 0.164
    for (const x of [-0.28, 0.28]) {
      bar(g, silver, [x, 0.02, -0.286], [x, 1.002, 0.304], 0.018)
      bar(g, silver, [x, 0.02, 0.286], [x, 0.541, -0.277], 0.018)
      bar(g, dark, [x, 0.65, -0.239], [x, 0.65, 0.181], 0.024)
      bar(g, silver, [x, 0.65, -0.219], [x, 0.39, -0.219], 0.013)
      for (const z of [-0.286, 0.286]) oval(g, dark, x, 0.019, z, 0.068, 0.048, 0.068)
    }
    for (const z of [-0.286, 0.286]) bar(g, silver, [-0.28, 0.019, z], [0.28, 0.019, z], 0.017)
  } else {
    for (let i = 0; i < 12; i++)
      stone(
        g,
        i % 2 ? 0x736961 : 0x594e45,
        Math.sin(i * 0.524) * 0.634,
        0.119,
        Math.cos(i * 0.524) * 0.634,
        0.38,
        0.29,
        0.368,
      )
    if (parts.length)
      for (let i = 0; i < 5; i++) {
        const log = group(g, 0, 0.097 + i * 0.065, 0)
        log.rotation.y = i * 1.35
        bar(log, 0x603721, [-0.469, 0, 0], [0.469, 0, 0], 0.083)
        for (const j of [-1, 1]) bar(log, wood, [j * 0.469, 0, 0], [j * 0.473, 0, 0], 0.068)
      }
  }
}
export function item(g, type, parts = []) {
  if (type === 'ball') oval(g, 0x111318, 0, 0, 0, 0.86)
  else if (type === 'can' || type === 'bottle') beverage(g, type === 'bottle')
  else if (type === 'blade') {
    tube(g, 0x472622, 0, 0, 0, 0.035, 0.258, 0.85)
    for (let i = 0; i < 4; i++) tube(g, 0xffb643, 0, -0.11 + i * 0.072, 0, 0.037, 0.017)
    oval(g, 0xecac44, 0.02, -0.14, 0, 0.115, 0.081, 0.074)
    for (let i = 0; i < 12; i++) {
      const x = 0.14 * (i / 12) ** 2,
        y = 0.134 + i * 0.08
      const end = 0.14 * ((i + 1) / 12) ** 2
      bar(g, 0xdae8ed, [x, y, 0], [end, y + 0.082, 0], i === 11 ? 0.014 : 0.026)
      bar(g, 0x7e9eaf, [x - 0.019, y, 0], [end - 0.019, y + 0.082, 0], 0.009)
    }
  } else if (['table', 'chair', 'fire'].includes(type)) {
    const paint = type === 'chair' ? 0xbd6035 : type === 'table' ? wood : 0x5d402a
    for (let i = -1; i <= 1; i++) box(g, paint, i * 0.067, 0, 0, 0.065, 0.143, 0.61, 0.023)
    for (const z of [-0.202, 0.202]) box(g, dark, 0, 0, z, 0.209, 0.155, 0.046, 0.01)
    bar(g, silver, [-0.09, 0.083, 0], [0.09, 0.083, 0], 0.014)
  } else food(g, type === 'burger' ? ['meat', 'cheese', 'bun'] : [type], ['burger', 'bun'].includes(type))
  return g
}
