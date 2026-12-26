// Coordinates in metres. The lake is centred at (0, -55). Heading zero faces north.
export const names = {
  raw: 'Raw patty',
  meat: 'Cooked patty',
  cheese: 'Cheese',
  bun: 'Buns',
  burger: 'Cheeseburger',
  can: 'Beer can',
  bottle: 'Beer bottle',
  ball: 'Heavy ball',
  blade: 'Shashka sword',
  table: 'Folding table',
  chair: 'Folding chair',
  fire: 'Campfire kit',
  grill: 'Grill',
  van: 'Motorhome',
}
export const stocks = [
  ['can', -4, 2.6],
  ['bottle', -2.7, 2.6],
].map(([id, x, z], i) => ({ id, x, z, y: 0.52, r: 0.49 }))
export const grill = { x: -2.75, z: -2.45, y: 1, r: 0.8 }
export const camp = [
  { ...grill, r: 0.78 },
  ...stocks,
  { x: -9, z: -4, r: 2 },
  { x: -6, z: -6.5, r: 1.5 },
  { x: 3.25, z: 2.65, r: 0.55 },
  { x: -6.7, z: 3.9, r: 0.14 },
  { x: -6.7, z: -3.7, r: 0.14 },
  { x: 2.9, z: -4.4, r: 0.14 },
]
export function random(seed) {
  return () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
}
const rnd = random(782)
export const trees = []
for (let i = 0; i < 1150; i++) {
  const a = rnd() * 6.283,
    d = 48 + rnd() * 82
  const x = Math.sin(a) * d,
    z = Math.cos(a) * d - 55
  if ((d > 58 && d < 72) || (Math.abs(x) < 14 && z > -15 && z < 18)) continue
  trees.push({ x, z, h: 4 + rnd() * 11, r: 0.35 })
}
const solid = [...camp, ...trees.filter((t) => Math.hypot(t.x, t.z + 55) < 101)]
export const clamp = (n, l, h) => Math.max(l, Math.min(h, n))
export const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z)
export function newWorld() {
  return {
    van: {
      x: 7,
      z: 1,
      a: -2.78,
      speed: 0,
      seats: {},
      door: false,
      hatch: false,
      fridge: false,
      tap: false,
      lights: true,
      shower: false,
      stove: false,
      pan: 0,
      flush: 0,
    },
    gear: ['table', 'table', 'chair', 'chair', 'chair', 'chair', 'chair', 'chair', 'fire'].map((type, i) => ({
      id: 'gear' + i,
      type,
      stored: true,
      carrier: null,
      r: type === 'chair' ? 0.54 : type === 'table' ? 0.89 : 0.81,
      parts: [],
      stage: 0,
      occupant: null,
    })),
    grill: 0,
    stock: { can: 6, bottle: 6, bun: 8, raw: 8, cheese: 8 },
    refill: {},
    items: [
      { id: 1, type: 'ball', x: 1.85, z: 1.45, y: 0.43 },
      { id: 2, type: 'blade', x: 3.25, z: 2.65, y: 0.68 },
    ],
    burgers: 0,
    next: 3,
  }
}
export function nearVan(o, v) {
  const dx = o.x - v.x,
    dz = o.z - v.z,
    c = Math.cos(v.a),
    s = Math.sin(v.a)
  const side = clamp(dx * c + dz * s, -1.29, 1.29),
    front = clamp(dx * s - dz * c, -2.9, 2.9)
  return { x: v.x + side * c + front * s, z: v.z + side * s - front * c }
}
export function clear(o, r, w, ignore) {
  const d = Math.hypot(o.x, o.z + 55)
  if (d < 44 + r || d > 98 - r) return false
  if (w.gear.some((g) => !g.stored && !g.carrier && g.id !== ignore && dist(g, o) < r + g.r)) return false
  if (ignore !== 'van' && dist(nearVan(o, w.van), o) < r) return false
  return !solid.some((t) => Math.abs(o.x - t.x) < r + t.r && dist(o, t) < r + t.r)
}
export function drive(w, u, dt) {
  const v = w.van
  v.speed = clamp(v.speed + (u.forward * 7 - v.speed * (u.forward ? 0.35 : 1.6)) * dt, -7, 15)
  if (u.brake) v.speed *= Math.exp(-7 * dt)
  if (Math.abs(v.speed) < 0.02) v.speed = 0
  const a = v.a + u.side * clamp(v.speed / 4, -1, 1) * dt * 1.25
  const s = Math.sin(a),
    c = Math.cos(a)
  const x = v.x + s * v.speed * dt,
    z = v.z - c * v.speed * dt
  const hull = [-1.7, 0, 1.7].map((i) => ({ x: x + i * s, z: z - i * c }))
  if (hull.every((o) => clear(o, 1.45, w, 'van'))) {
    Object.assign(v, { x, z, a })
  } else v.speed = 0
}
export function move(p, u, w, dt) {
  if (p.pose) return
  if (p.cabin) {
    const q = p.cabin
    const step = (1.84 * dt) / Math.max(1, Math.hypot(u.side, u.forward))
    const x = q.x + (u.forward * Math.sin(u.a) + u.side * Math.cos(u.a)) * step
    const z = q.z + (u.side * Math.sin(u.a) - u.forward * Math.cos(u.a)) * step
    function allowed(x, z) {
      if (z < -1.17 || z > 1.6 || x < -0.378) return false
      if (x <= 0.325) return true
      return Math.abs(z - doorZ) < 0.303 && x <= (w.van.door ? 1.29 : 0.959)
    }
    if (allowed(x, q.z)) q.x = x
    if (allowed(q.x, z)) q.z = z
    Object.assign(p, globalPoint(w.van, q.x, q.z))
    return
  }
  if (!u.forward && !u.side && Math.abs(p.vx) + Math.abs(p.vz) < 0.001) return
  const c = Math.cos(u.a),
    s = Math.sin(u.a)
  const step =
    ((isGear(p.hand) ? 2.6 : p.hand === 'ball' ? 3.4 : u.run ? 7 : 4.4) * dt) /
    Math.max(1, Math.hypot(u.side, u.forward))
  const x = p.x + (u.forward * s + u.side * c) * step + p.vx * dt
  const z = p.z + (u.side * s - u.forward * c) * step + p.vz * dt
  p.vx *= Math.exp(-5 * dt)
  p.vz *= Math.exp(-5 * dt)
  if (clear({ x, z: p.z }, 0.33, w)) p.x = x
  if (clear({ x: p.x, z }, 0.33, w)) p.z = z
}
export function ahead(p, d) {
  return { x: p.x + Math.sin(p.a) * d, z: p.z - Math.cos(p.a) * d }
}
export const doorZ = -0.56
export const deck = 0.66
export const seats = {
  driver: { x: -0.59, z: -1.745, y: 2.195, a: 0 },
  passenger: { x: 0.59, z: -1.745, y: 2.195, a: 0 },
  bed: { x: -0.77, z: 2.29, y: 1.48, a: Math.PI / 2 },
  wc: { x: 0.86, z: 1.21, y: 1.89, a: -Math.PI / 2 },
}
export const fridgeGoods = ['raw', 'bun', 'cheese']
export const equipment = ['table', 'chair', 'fire']
export const isGear = (type) => equipment.includes(type)
export function globalPoint(v, x, z) {
  const c = Math.cos(v.a),
    s = Math.sin(v.a)
  return { x: v.x + x * c - z * s, z: v.z + x * s + z * c }
}
export function localPoint(v, p) {
  const c = Math.cos(v.a),
    s = Math.sin(v.a),
    x = p.x - v.x,
    z = p.z - v.z
  return { x: x * c + z * s, z: z * c - x * s }
}
export function placement(p) {
  return { ...ahead(p, 1.65), a: p.a }
}
export function target(p, w) {
  const v = w.van
  if (p.pose)
    return {
      id: 'stand',
      label: p.pose === 'wc' ? 'Get up and flush' : p.pose === 'bed' ? 'Get out of bed' : 'Get up',
    }
  if (isGear(p.hand))
    return { id: 'place', label: 'Set up · ' + names[p.hand] + '   /   Q · Return to the trunk' }
  let best = Infinity,
    result
  const eye = p.cabin || p
  function test(id, o, label, r = o.r, y = o.y, limit = 2.55 + r) {
    const dx = o.x - eye.x,
      dy = y - (p.cabin ? deck + 1.55 : 1.6),
      dz = o.z - eye.z
    const d = Math.hypot(dx, dy, dz)
    if (d > limit) return
    const proj = (dx * Math.sin(p.a) - dz * Math.cos(p.a)) * Math.cos(p.pitch) + dy * Math.sin(p.pitch)
    const score = Math.sqrt(Math.max(0, d * d - proj * proj)) / (r + d * 0.1)
    if (proj > 0 && score < 1 && score + d * 0.12 < best) {
      best = score + d * 0.12
      result = { id, label }
    }
  }
  const doorLabel = v.door ? (p.cabin ? 'Exit' : 'Enter') + '   /   F · Close the door' : 'Open the door'
  if (p.cabin) {
    const station = (id, x, y, z, r, label, limit = 1.7) => test(id, { x, z }, label, r, y, limit)
    station('door', 1.265, 1.71, doorZ, 0.615, doorLabel)
    station('driver', -0.59, 1.85, -1.415, 0.43, 'Take the wheel')
    station('passenger', 0.59, 1.85, -1.415, 0.43, 'Sit in the passenger seat')
    station('tap', -0.86, 1.71, -0.713, 0.35, v.tap ? 'Turn off the tap   /   F · Drink' : 'Turn on the tap')
    station(
      'stove',
      -0.85,
      1.568,
      0.025,
      0.36,
      v.pan >= 1
        ? 'Take the patty'
        : v.pan
          ? 'Cooking · ' + Math.floor(v.pan * 100) + '%'
          : p.hand === 'raw'
            ? 'Cook the patty'
            : v.stove
              ? 'Turn off the stove'
              : 'Turn on the stove',
    )
    const food = fridgeGoods[p.choice % fridgeGoods.length]
    station(
      'fridge',
      -0.615,
      1.61,
      0.882,
      0.545,
      !v.fridge
        ? 'Open the fridge'
        : p.hand
          ? 'Put the food back'
          : 'Take · ' + names[food] + ' × ' + w.stock[food] + '   /   F · Next   /   Q · Close',
    )
    station('light', 1.09, 1.87, 0.078, 0.207, v.lights ? 'Turn off the light' : 'Turn on the light')
    station('wc', 0.785, 1.19, 1.216, 0.465, 'Sit on the toilet')
    station('shower', 1.036, 2.12, 1.25, 0.345, v.shower ? 'Turn off the shower' : 'Turn on the shower')
    station('bed', 0, 1.16, 2.125, 0.77, 'Lie down on the bed', 1.96)
    station('counter', 0.885, 1.495, 0.398, 0.31, v.tray ? 'Take · ' + names[v.tray] : 'Put on the counter')
    return result
  }
  const q = localPoint(v, p)
  if (q.x > 1.18) test('door', globalPoint(v, 1.3, doorZ), doorLabel, 0.7, 1.56, 2.63)
  if (q.z > 2.79) {
    const type = equipment[p.choice % equipment.length]
    const left = w.gear.filter((g) => g.stored && g.type === type).length
    test(
      'hatch',
      globalPoint(v, 0, 3),
      v.hatch
        ? 'Take out · ' + names[type] + ' × ' + left + '   /   F · Next   /   Q · Close'
        : 'Open the trunk',
      1.08,
      1.29,
      2.99,
    )
  }
  if (!p.hand) {
    for (const o of stocks) test(o.id, o, names[o.id] + ' · ' + w.stock[o.id] + ' / 6')
    for (const o of w.items) test(o.id, o, names[o.type], o.type === 'ball' ? 0.52 : 0.29)
  }
  test(
    'grill',
    grill,
    !w.grill
      ? 'Grill · Put the patty on'
      : w.grill >= 1
        ? 'Take the patty'
        : 'Cooking · ' + Math.floor(w.grill * 100) + '%',
  )
  for (const g of w.gear) {
    if (g.stored || g.carrier) continue
    let label, y
    if (g.type === 'chair') {
      label = 'Sit   /   F · Fold'
      y = 0.62
    } else if (g.type === 'fire') {
      label =
        ['Stack the wood', 'Light the campfire', 'Put out the campfire'][g.stage] +
        (g.stage !== 2 ? '   /   F · Pack up' : '')
      y = 0.27
    } else {
      const parts = g.parts
      y = 0.78
      label =
        parts.length === 3 && !parts.includes('raw')
          ? 'Take the cheeseburger'
          : p.hand
            ? 'Put down · ' + names[p.hand]
            : parts.includes('raw')
              ? 'Take the raw patty to cook it'
              : parts.length
                ? 'Take · ' + names[parts.at(-1)]
                : 'Table · Buns, patty, cheese   /   F · Fold'
    }
    test(g.id, g, label, g.r, y)
  }
  return result
}
