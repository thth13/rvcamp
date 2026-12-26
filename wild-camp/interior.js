import * as T from 'three'
import { group, food, item } from './models.js'
import { bake } from './bake.js'
import { surface } from './terrain.js'
import { fridgeGoods } from './world.js'

export function furnish(root, m) {
  const {
    panel,
    line,
    dome,
    cylinder,
    hoop,
    ivory,
    ocean,
    chrome,
    alloy,
    saddle,
    black,
    rubber,
    orange,
    glass,
  } = m
  const g = group(root)
  const linen = new T.MeshStandardMaterial({ color: 0xe6d6b8, roughness: 0.95 })
  const maple = new T.MeshStandardMaterial({ ...surface('weathered_planks'), color: 0xd8a16f })
  const china = new T.MeshStandardMaterial({ color: 0xf2f4e9, roughness: 0.21 })
  const glow = new T.MeshStandardMaterial({ color: 0xffe2ab, emissive: 0xffd797 })
  const hot = new T.MeshStandardMaterial({ color: 0x37271d, emissive: 0xff4305 })
  const water = new T.MeshStandardMaterial({
    color: 0x8bdfff,
    transparent: true,
    opacity: 0.69,
    roughness: 0.07,
  })
  panel(g, maple, 0, 0.622, 0, 2.36, 0.076, 5.57)
  panel(g, linen, 0, 2.614, 0.071, 2.36, 0.064, 5.14)
  for (const i of [-1, 1]) {
    panel(g, saddle, i * 1.12, 2.549, 0.093, 0.069, 0.079, 5.19, 0.014)
    panel(g, black, 0.59 * i, 1.003, -1.69, 0.55, 0.57, 0.62, 0.06)
    for (let j = 0; j < 5; j++) panel(g, black, i * 0.92, 1.586, -2.463 + j * 0.02, 0.28, 0.016, 0.009)
  }
  for (const z of [-0.53, 1.39]) {
    cylinder(g, alloy, 0, 2.562, z, 0.153, 0.032, 1, 28)
    cylinder(g, glow, 0, 2.537, z, 0.123, 0.027, 1, 28)
  }
  const lamp = new T.PointLight(0xffda9c, 3, 3.87)
  lamp.position.set(0, 2.43, 0.21)
  root.add(lamp)
  // Hinges are in chassis coordinates and remain separate from the fixed shell.
  const door = group(root, 1.266, 0, -1.034)
  panel(door, ivory, 0, 1.18, 0.469, 0.098, 1.19, 0.933, 0.022)
  panel(door, ocean, 0.05, 0.912, 0.469, 0.021, 0.646, 0.921)
  panel(door, orange, 0.05, 1.354, 0.469, 0.024, 0.124, 0.921)
  for (const z of [0.078, 0.86]) panel(door, ivory, 0, 2.149, z, 0.096, 0.782, 0.159)
  panel(door, ivory, 0, 2.49, 0.468, 0.094, 0.119, 0.936)
  panel(door, glass, 0, 2.091, 0.468, 0.016, 0.676, 0.65)
  for (const i of [-1, 1]) {
    panel(door, black, i * 0.061, 1.536, 0.823, 0.039, 0.174, 0.119, 0.012)
    line(door, chrome, [i * 0.104, 1.57, 0.824], [i * 0.104, 1.57, 0.646], 0.023)
  }
  bake(door)
  const hatch = group(root, 0, 1.194, 2.907)
  panel(hatch, ocean, 0, -0.299, 0, 1.466, 0.596, 0.074, 0.029)
  panel(hatch, chrome, 0, -0.495, 0.056, 0.264, 0.067, 0.047, 0.015)
  panel(hatch, alloy, 0, -0.032, 0.05, 1.468, 0.032, 0.038)
  bake(hatch)
  panel(g, black, 0, 0.891, 2.565, 1.478, 0.534, 0.043)
  const cargo = []
  for (let i = 0; i < 9; i++) {
    const bundle = group(root, -0.614 + i * 0.154, 0.895, 2.739)
    panel(
      bundle,
      i < 2 ? maple : i === 8 ? saddle : i % 2 ? orange : ocean,
      0,
      0,
      0,
      0.128,
      0.433,
      0.232,
      0.042,
    )
    for (const y of [-0.123, 0.123]) panel(bundle, black, 0, y, 0, 0.135, 0.052, 0.246, 0.012)
    cargo.push(bake(bundle))
  }
  // Driver's instruments face the windshield side of the wheel.
  const column = group(root, -0.59, 1.691, -2.257)
  column.rotation.x = -0.41
  const wheel = group(column)
  hoop(wheel, rubber, 0, 0, 0, 0.201, 0.024)
  for (const a of [0, Math.PI, Math.PI * 1.5])
    line(wheel, black, [0, 0, 0], [Math.cos(a) * 0.195, Math.sin(a) * 0.195, 0], 0.028)
  dome(wheel, black, 0, 0, 0, 0.142, 0.121, 0.082)
  bake(wheel)
  panel(g, black, -0.586, 1.679, -2.475, 0.732, 0.254, 0.168, 0.041)
  const needles = []
  for (const x of [-0.755, -0.421]) {
    hoop(g, chrome, x, 1.684, -2.379, 0.098, 0.006)
    for (let j = 0; j <= 12; j++) {
      const a = -0.54 + j * 0.348
      line(
        g,
        linen,
        [x + 0.073 * Math.cos(a), 1.684 + 0.073 * Math.sin(a), -2.381],
        [x + 0.089 * Math.cos(a), 1.684 + 0.089 * Math.sin(a), -2.381],
        0.0027,
      )
    }
    const needle = group(root, x, 1.684, -2.371)
    line(needle, orange, [0, 0, 0], [0.08, 0, 0], 0.004)
    needles.push(needle)
  }
  // Kitchen, drain, curved tap and hob.
  panel(g, maple, -0.9, 1.082, -0.317, 0.51, 0.837, 1.467, 0.016)
  for (const z of [-0.69, 0.048]) {
    panel(g, ocean, -0.636, 1.08, z, 0.037, 0.716, 0.674, 0.016)
    line(g, chrome, [-0.587, 1.36, z - 0.102], [-0.587, 1.36, z + 0.102], 0.012)
  }
  panel(g, linen, -0.881, 1.49, -0.313, 0.61, 0.068, 1.514, 0.021)
  panel(g, alloy, -0.849, 1.535, -0.689, 0.443, 0.032, 0.484, 0.016)
  panel(g, black, -0.849, 1.552, -0.689, 0.398, 0.005, 0.443)
  cylinder(g, chrome, -0.85, 1.559, -0.69, 0.043, 0.007)
  line(g, chrome, [-1.09, 1.53, -0.69], [-1.09, 1.875, -0.69], 0.021)
  line(g, chrome, [-1.09, 1.875, -0.69], [-0.866, 1.875, -0.69], 0.021)
  line(g, chrome, [-0.866, 1.875, -0.69], [-0.866, 1.818, -0.69], 0.022)
  const stream = group(root)
  cylinder(stream, water, -0.866, 1.685, -0.69, 0.011, 0.272)
  for (let i = 0; i < 7; i++)
    dome(stream, water, -0.863 + Math.sin(i) * 0.04, 1.566, -0.69 + Math.cos(i) * 0.039, 0.021)
  panel(g, black, -0.883, 1.54, 0.033, 0.513, 0.032, 0.627, 0.015)
  cylinder(g, hot, -0.86, 1.564, 0.035, 0.173, 0.022, 1, 28)
  cylinder(g, black, -0.86, 1.586, 0.035, 0.153, 0.024, 1, 32)
  line(g, rubber, [-0.735, 1.599, 0.035], [-0.523, 1.635, 0.035], 0.021)
  const pan = group(root, -0.86, 1.603, 0.035)
  for (const z of [-0.691, 0.041]) {
    panel(g, maple, -0.996, 2.392, z, 0.327, 0.338, 0.722, 0.015)
    panel(g, ivory, -0.823, 2.391, z, 0.033, 0.307, 0.694, 0.015)
    line(g, alloy, [-0.788, 2.3, z - 0.083], [-0.788, 2.3, z + 0.083], 0.009)
  }
  // Shelves face the aisle. The door swings out towards the foot of the bed.
  panel(g, china, -1.127, 1.566, 0.907, 0.046, 1.771, 0.917)
  for (const z of [0.465, 1.347]) panel(g, ivory, -0.903, 1.552, z, 0.518, 1.798, 0.053)
  for (const y of [0.711, 1.225, 1.741, 2.274, 2.427]) panel(g, china, -0.896, y, 0.909, 0.502, 0.046, 0.863)
  const shelves = fridgeGoods.map((type, i) => {
    const tray = group(root, -0.78, 0.734 + 0.516 * i, 0.904)
    panel(tray, alloy, 0, 0.017, 0, 0.271, 0.031, 0.568, 0.014)
    for (const z of [-0.17, 0, 0.17]) food(group(tray, 0, 0.034, z), [type], type === 'bun')
    return bake(tray)
  })
  const fridge = group(root, -0.616, 0, 1.362)
  panel(fridge, ivory, 0, 1.562, -0.453, 0.068, 1.791, 0.914, 0.032)
  panel(fridge, black, 0.036, 2.014, -0.453, 0.012, 0.024, 0.884)
  line(fridge, alloy, [0.07, 1.439, -0.787], [0.07, 1.865, -0.787], 0.022)
  bake(fridge)
  // Entry switch and a small worktop opposite the kitchen.
  panel(g, black, 1.123, 1.87, 0.062, 0.074, 0.181, 0.112, 0.022)
  panel(g, glow, 1.076, 1.87, 0.062, 0.022, 0.083, 0.071)
  panel(g, ocean, 0.907, 1.05, 0.368, 0.524, 0.776, 0.665, 0.025)
  panel(g, maple, 0.891, 1.465, 0.368, 0.599, 0.053, 0.709, 0.016)
  for (let j = 0; j < 3; j++) {
    panel(g, ivory, 0.629, 0.823 + 0.229 * j, 0.368, 0.032, 0.213, 0.591, 0.014)
    panel(g, alloy, 0.597, 0.876 + 0.229 * j, 0.368, 0.043, 0.02, 0.162, 0.01)
  }
  const counter = group(root, 0.861, 1.494, 0.362)
  // Compact wet room.
  for (const z of [0.754, 1.749]) panel(g, maple, 0.842, 1.601, z, 0.661, 1.872, 0.048)
  panel(g, china, 0.838, 0.714, 1.252, 0.647, 0.114, 0.925, 0.043)
  panel(g, china, 1.028, 1.154, 1.212, 0.217, 0.674, 0.452, 0.048)
  cylinder(g, china, 0.782, 0.954, 1.21, 0.139, 0.379, 1.43, 24)
  dome(g, china, 0.753, 1.143, 1.21, 0.514, 0.181, 0.437)
  dome(g, black, 0.738, 1.214, 1.21, 0.392, 0.045, 0.326)
  const bowl = dome(root, water, 0.735, 1.225, 1.21, 0.341, 0.044, 0.284)
  line(g, chrome, [1.069, 1.423, 1.238], [1.069, 2.396, 1.238], 0.018)
  line(g, chrome, [1.069, 2.396, 1.238], [0.755, 2.396, 1.238], 0.018)
  cylinder(g, alloy, 0.755, 2.359, 1.238, 0.124, 0.045, 1, 26)
  panel(g, chrome, 1.061, 2.045, 1.238, 0.103, 0.114, 0.198, 0.021)
  const spray = group(root)
  for (let i = 0; i < 12; i++)
    cylinder(
      spray,
      water,
      0.755 + 0.103 * Math.sin(i * 2.4),
      1.769,
      1.238 + 0.103 * Math.cos(i * 2.4),
      0.003,
      1.079,
    )
  bake(spray)
  // Rear berth with a quilt, cushions and reading lights.
  panel(g, maple, 0, 0.917, 2.281, 2.298, 0.49, 0.966, 0.021)
  panel(g, linen, 0, 1.226, 2.281, 2.254, 0.161, 0.957, 0.078)
  panel(g, ocean, 0.308, 1.336, 2.281, 1.57, 0.112, 0.972, 0.054)
  for (let i = 0; i < 7; i++) panel(g, linen, 0.714 + i * 0.043, 1.394, 2.281, 0.022, 0.007, 0.909)
  panel(g, linen, -0.814, 1.38, 2.285, 0.458, 0.161, 0.796, 0.076)
  for (const i of [-1, 1]) panel(g, glow, i * 0.981, 1.845, 2.741, 0.119, 0.171, 0.045, 0.022)
  bake(g)
  function swing(o, angle, k) {
    o.rotation.y += (angle - o.rotation.y) * k
  }
  return (w, steer, t, dt, snap) => {
    const v = w.van,
      k = snap ? 1 : 1 - Math.exp(-11 * dt)
    swing(door, v.door ? 1.69 : 0, k)
    swing(fridge, v.fridge ? -2.02 : 0, k)
    hatch.rotation.x += ((v.hatch ? -1.77 : 0) - hatch.rotation.x) * k
    cargo.forEach((o, i) => (o.visible = w.gear[i].stored))
    shelves.forEach((o, i) => (o.visible = w.stock[fridgeGoods[i]] > 0))
    wheel.rotation.z = steer * 3.5
    needles.forEach((needle, i) => (needle.rotation.z = 3.64 - Math.abs(v.speed) * (i ? 0.215 : 0.266)))
    lamp.intensity = v.lights ? 3.6 : 0
    glow.emissiveIntensity = v.lights ? 2.25 : 0.025
    stream.visible = v.tap
    stream.scale.z = 1 + 0.004 * Math.sin(44 * t)
    spray.visible = v.shower
    spray.position.y = Math.sin(t * 28) * 0.037
    bowl.scale.y = v.flush ? 0.112 + 0.033 * Math.sin(t * 20) : 0.044
    hot.emissiveIntensity = v.stove ? 3.45 : 0
    const stage = v.pan === 1 ? 'meat' : v.pan ? 'raw' : ''
    if (pan.userData.stage !== stage) {
      pan.clear()
      if (stage) food(pan, [stage])
      pan.userData.stage = stage
    }
    if (counter.userData.type !== v.tray) {
      counter.clear()
      if (v.tray) {
        item(counter, v.tray)
        counter.position.y = 1.494 + (['can', 'bottle'].includes(v.tray) ? 0.107 : 0)
      }
      counter.userData.type = v.tray
    }
  }
}
