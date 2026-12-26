import { furnish } from './interior.js'
import * as T from 'three'
import { group, box, bar, oval, tube } from './models.js'
import { bake } from './bake.js'
import { contact, roadDust } from './light.js'
import { elevation } from './terrain.js'
import { clamp } from './world.js'

const steel = (color, metalness = 0.72, roughness = 0.28) =>
  new T.MeshStandardMaterial({ color, metalness, roughness })
const rubber = steel(0x16191c, 0, 0.87),
  black = steel(0x172125, 0.3, 0.55),
  chrome = steel(0xbac2bf, 0.89, 0.21)
const alloy = steel(0xb7b4a7, 0.73, 0.37),
  brass = steel(0xcb9e56, 0.77, 0.28)
const saddle = steel(0x713f2a, 0, 0.63),
  canvas = steel(0xdebf92, 0, 0.91),
  orange = steel(0xb74721, 0.29, 0.34)
const marker = new T.MeshStandardMaterial({ color: 0xf28517, emissive: 0xff5904, emissiveIntensity: 0.85 })
const glass = new T.MeshPhysicalMaterial({
  color: 0x527984,
  roughness: 0.105,
  transparent: true,
  opacity: 0.19,
  metalness: 0.19,
  clearcoat: 1,
  clearcoatRoughness: 0.04,
  depthWrite: false,
  side: T.DoubleSide,
  envMapIntensity: 1.25,
})
glass.forceSinglePass = true
const mirror = steel(0xbcd4da, 1, 0.07)
function paint(color) {
  const lacquer = new T.MeshPhysicalMaterial({
    color,
    metalness: 0.17,
    roughness: 0.39,
    clearcoat: 0.48,
    clearcoatRoughness: 0.25,
  })
  // Road dust collects mainly on the lower skirt and behind the wheel wells.
  lacquer.onBeforeCompile = (shader) => {
    shader.vertexShader =
      'varying vec3 panelPoint;\n' +
      shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\npanelPoint=position;')
    shader.fragmentShader =
      'varying vec3 panelPoint;\n' +
      shader.fragmentShader.replace(
        '#include <color_fragment>',
        `
      #include <color_fragment>
      vec3 cell=fract(floor(panelPoint*238.)*.1031);
      cell+=dot(cell,cell.yzx+33.33);
      float grit=fract((cell.x+cell.y)*cell.z);
      float grime=(1.-smoothstep(.39,1.12,panelPoint.y))*(.06+grit*.27);
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.115,.083,.046),grime);
    `,
      )
  }
  return lacquer
}
const ivory = paint(0xe5dbc2),
  ocean = paint(0x155056),
  canoe = paint(0x9d2817)
function fitted(model, material) {
  model.material = material
  return model
}
const panel = (g, m, ...args) => fitted(box(g, 0xffffff, ...args), m)
const line = (g, m, ...args) => fitted(bar(g, 0xffffff, ...args), m)
const dome = (g, m, ...args) => fitted(oval(g, 0xffffff, ...args), m)
const cylinder = (g, m, ...args) => fitted(tube(g, 0xffffff, ...args), m)
function add(g, m, geo, x = 0, y = 0, z = 0) {
  const mesh = new T.Mesh(geo, m)
  mesh.position.set(x, y, z)
  g.add(mesh)
  return mesh
}
function hoop(g, m, x, y, z, r, w) {
  return add(g, m, new T.TorusGeometry(r, w, 8, 48), x, y, z)
}
function wheel() {
  const g = group()
  // Section of a radial tyre, revolved around the axle.
  const profile = [
    [0.241, -0.15],
    [0.308, -0.176],
    [0.391, -0.156],
    [0.437, -0.124],
    [0.448, -0.105],
    [0.448, 0.105],
    [0.437, 0.124],
    [0.391, 0.156],
    [0.308, 0.176],
    [0.241, 0.15],
    [0.241, -0.15],
  ]
  add(
    g,
    rubber,
    new T.LatheGeometry(
      profile.map(([x, y]) => new T.Vector2(x, y)),
      56,
    ),
  ).rotation.z = -Math.PI / 2
  for (let i = 0; i < 54; i++) {
    const tread = group(g)
    tread.rotation.x = (2 * Math.PI * i) / 54
    for (let j = -1; j <= 1; j++) {
      panel(tread, rubber, j * 0.083, 0.449, 0, 0.077, 0.018, 0.036).rotation.y = j * 0.24
    }
  }
  const axle = (m, x, r, w) => (cylinder(g, m, x, 0, 0, r, w, 1, 44).rotation.z = Math.PI / 2)
  axle(alloy, 0.01, 0.259, 0.292)
  axle(chrome, 0.148, 0.229, 0.02)
  axle(black, 0.163, 0.177, 0.021)
  axle(chrome, 0.178, 0.13, 0.046)
  axle(alloy, 0.208, 0.079, 0.05)
  for (const i of [0.257, 0.234, 0.317, 0.36])
    hoop(g, i < 0.3 ? chrome : black, 0.171, 0, 0, i, 0.005).rotation.y = Math.PI / 2
  for (let i = 0; i < 10; i++) {
    const a = i * 0.628319
    cylinder(g, alloy, 0.211, 0.103 * Math.sin(a), 0.103 * Math.cos(a), 0.014, 0.027, 1, 6).rotation.z =
      Math.PI / 2
    cylinder(g, black, 0.163, 0.201 * Math.sin(a), 0.201 * Math.cos(a), 0.021, 0.01, 1, 12).rotation.z =
      Math.PI / 2
  }
  return bake(g)
}
function skirt(g) {
  panel(g, black, 0, 0.49, 0, 2.39, 0.22, 5.64, 0.045)
  for (const i of [-1, 1]) {
    for (const z of [-1.84, 1.84]) {
      const trim = new T.TorusGeometry(0.528, 0.024, 8, 36, Math.PI)
      add(g, alloy, trim, i * 1.247, 0.445, z).rotation.y = Math.PI / 2
      panel(g, rubber, i * 1.102, 0.307, z + 0.535, 0.289, 0.4, 0.028)
    }
    const spans =
      i === 1
        ? [
            [-2.85, -1.04],
            [-0.08, 2.85],
          ]
        : [[-2.85, 2.85]]
    for (const [a, b] of spans) {
      const side = new T.Shape()
      side.moveTo(a, 0.405)
      for (const z of [-1.84, 1.84]) {
        if (z < a || z > b) continue
        side.lineTo(z - 0.528, 0.405)
        side.absarc(z, 0.445, 0.528, Math.PI, 0, true)
        side.lineTo(z + 0.528, 0.405)
      }
      side.lineTo(b, 0.405)
      side.lineTo(b, 1.24)
      side.lineTo(a, 1.24)
      side.closePath()
      const wall = new T.ExtrudeGeometry(side, { depth: 0.076, bevelEnabled: false, curveSegments: 20 })
      add(g, ocean, wall, i * 1.2 + 0.038).rotation.y = -Math.PI / 2
      const z = (a + b) / 2
      panel(g, ivory, 1.2 * i, 1.405, z, 0.087, 0.337, b - a)
      panel(g, chrome, i * 1.249, 1.17, z, 0.034, 0.037, b - a)
      panel(g, orange, i * 1.249, 1.354, z, 0.024, 0.124, b - a)
      panel(g, brass, i * 1.249, 1.46, z, 0.025, 0.024, b - a)
    }
  }
  panel(g, ivory, 0, 1.01, -2.794, 2.48, 1.1, 0.16, 0.038)
  panel(g, ivory, 0, 1.91, 2.813, 2.46, 1.52, 0.102)
  for (const i of [-1, 1]) panel(g, ocean, i * 0.978, 0.898, 2.799, 0.487, 0.65, 0.137)
}
function cabin(g) {
  panel(g, ivory, 0, 2.77, 0.12, 2.525, 0.265, 5.535, 0.118)
  panel(g, alloy, 0, 2.827, 0.125, 2.533, 0.047, 5.559, 0.022)
  panel(g, black, 0, 1.475, -2.573, 2.374, 0.203, 0.548, 0.052)
  panel(g, saddle, 0, 1.33, -2.656, 2.32, 0.173, 0.35, 0.044)
  const screen = group(g, 0, 2.101, -2.716)
  screen.rotation.x = 0.295
  panel(screen, glass, 0, 0, 0, 2.344, 1.167, 0.016)
  panel(screen, black, 0, 0, -0.022, 0.048, 1.16, 0.041)
  for (const i of [-1, 1]) {
    panel(screen, black, 0, i * 0.57, 0, 2.418, 0.079, 0.094, 0.026)
    panel(screen, alloy, 0, i * 0.553, -0.041, 2.37, 0.014, 0.022)
    panel(screen, ivory, i * 1.187, 0, 0, 0.126, 1.21, 0.138, 0.053)
    panel(screen, black, i * 1.134, 0, -0.054, 0.056, 1.173, 0.048, 0.017)
    const mid = i * 0.59
    line(screen, black, [mid - 0.37, -0.519, -0.087], [mid + 0.08, -0.298, -0.065], 0.007)
    line(screen, rubber, [mid - 0.29, -0.332, -0.069], [mid + 0.4, -0.265, -0.069], 0.009)
    // Upholstered seats and headrests visible through the windshield and side glass.
    panel(g, saddle, mid, 1.353, -1.748, 0.669, 0.195, 0.694, 0.086)
    panel(g, saddle, mid, 1.79, -1.386, 0.654, 0.884, 0.224, 0.1).rotation.x = 0.124
    panel(g, saddle, mid, 2.28, -1.334, 0.427, 0.275, 0.228, 0.092)
    for (const j of [-1, 1]) {
      panel(g, black, mid + j * 0.309, 1.622, -1.69, 0.073, 0.095, 0.51, 0.033)
      line(g, alloy, [mid + j * 0.12, 2.1, -1.35], [mid + j * 0.12, 2.2, -1.35], 0.017)
    }
    const door = new T.Shape()
    door.moveTo(-2.802, 1.55)
    door.lineTo(-2.455, 2.65)
    door.lineTo(-1.145, 2.65)
    door.lineTo(-1.145, 1.55)
    door.closePath()
    add(g, glass, new T.ShapeGeometry(door), i * 1.207).rotation.y = -Math.PI / 2
    for (const z of [-1.185, -2.224]) panel(g, black, i * 1.21, 2.112, z, 0.069, 1.14, 0.064)
    panel(g, black, i * 1.213, 1.558, -1.988, 0.094, 0.061, 1.643)
    panel(g, black, i * 1.217, 2.626, -1.824, 0.094, 0.055, 1.35)
    for (const h of [1.56, 1.89]) line(g, chrome, [1.224 * i, h, -2.53], [1.469 * i, h + 0.14, -2.766], 0.012)
    panel(g, black, i * 1.47, 1.913, -2.766, 0.203, 0.476, 0.109, 0.051)
    panel(g, mirror, i * 1.47, 1.916, -2.707, 0.172, 0.43, 0.014, 0.007)
  }
  panel(g, black, 0, 2.486, -2.405, 0.331, 0.118, 0.047, 0.022)
  panel(g, mirror, 0, 2.486, -2.379, 0.304, 0.096, 0.013)
}
function coach(g) {
  for (const i of [-1, 1]) {
    const a = i === 1 ? -0.08 : -1.17,
      b = 2.85
    panel(g, ivory, i * 1.2, 2.59, 0.851, 0.084, 0.143, 3.99)
    const openings =
      i === 1
        ? [
            [0.055, 0.715],
            [1.925, 2.627],
          ]
        : [
            [-1.015, 0.342],
            [1.59, 2.621],
          ]
    let prev = a
    for (const [start, end] of openings) {
      const mid = (start + end) / 2,
        width = end - start
      panel(g, ivory, 1.2 * i, 2.042, (prev + start) / 2, 0.084, 0.968, start - prev)
      panel(g, glass, 1.208 * i, 2.053, mid, 0.012, 0.94, width)
      for (const z of [start, end, mid]) panel(g, black, 1.21 * i, 2.044, z, 0.104, 0.97, 0.041)
      for (const y of [1.584, 2.498]) panel(g, alloy, 1.211 * i, y, mid, 0.114, 0.052, width)
      prev = end
    }
    panel(g, ivory, i * 1.2, 2.042, (prev + b) / 2, 0.084, 0.968, b - prev)
    panel(g, chrome, i * 1.269, 2.677, 0.853, 0.122, 0.051, 3.94, 0.024)
    panel(g, marker, i * 1.251, 1.033, -2.586, 0.044, 0.093, 0.18, 0.019)
  }
  for (const z of [-1.057, -0.066]) panel(g, black, 1.22, 1.583, z, 0.143, 2.037, 0.062)
  panel(g, black, 1.295, 0.326, -0.56, 0.398, 0.088, 0.964, 0.035)
  panel(g, chrome, 1.495, 0.332, -0.56, 0.035, 0.046, 0.963)
  cylinder(g, canvas, 1.294, 2.715, 0.855, 0.065, 3.91, 1, 20).rotation.x = Math.PI / 2
  for (let j = 0; j < 10; j++)
    panel(g, alloy, -1.267, 1.592 + 0.055 * j, 0.799, 0.072, 0.034, 0.49).rotation.z = 0.38
}
function plate() {
  const c = document.createElement('canvas')
  c.width = 512
  c.height = 160
  const ctx = c.getContext('2d')
  ctx.fillStyle = '#f8e5b4'
  ctx.fillRect(0, 0, 512, 160)
  ctx.fillStyle = '#133131'
  ctx.fillRect(0, 0, 512, 38)
  ctx.textAlign = 'center'
  ctx.fillStyle = '#f9e5b6'
  ctx.font = 'bold 26px sans-serif'
  ctx.fillText('W I L D    C A M P', 256, 30)
  ctx.fillStyle = '#1d292e'
  ctx.font = 'bold 109px monospace'
  ctx.fillText('WC  187', 256, 139)
  const map = new T.CanvasTexture(c)
  map.colorSpace = T.SRGBColorSpace
  return new T.MeshStandardMaterial({ map, metalness: 0.22, roughness: 0.35 })
}
function detailing(g, head, tail) {
  const numberPlate = plate()
  for (const sign of [-1, 1]) {
    panel(g, chrome, 0, 0.498, 2.883 * sign, 2.57, 0.21, 0.213, 0.064)
    panel(g, rubber, 0, 0.524, 2.989 * sign, 2.39, 0.061, 0.026)
    panel(g, black, 0, 0.499, 3.014 * sign, 0.519, 0.182, 0.034, 0.012)
    add(g, numberPlate, new T.PlaneGeometry(0.496, 0.156), 0, 0.5, 3.036 * sign).rotation.y =
      sign === -1 ? Math.PI : 0
    for (const i of [-1, 1]) {
      panel(g, rubber, i * 0.832, 0.503, 2.968 * sign, 0.123, 0.312, 0.153, 0.036)
      panel(g, marker, i * 1.071, 2.748, sign === 1 ? 2.884 : -2.651, 0.165, 0.061, 0.062, 0.023)
    }
  }
  panel(g, alloy, 0, 1.057, -2.858, 2.363, 0.67, 0.105, 0.048)
  panel(g, black, 0, 1.057, -2.919, 2.298, 0.599, 0.04, 0.019)
  for (let j = -4; j <= 4; j++) panel(g, chrome, 0, 1.052 + j * 0.058, -2.958, 1.021, 0.016, 0.043)
  for (let i = -2; i <= 2; i++) panel(g, alloy, i * 0.224, 1.044, -2.953, 0.024, 0.551, 0.023)
  panel(g, brass, 0, 1.081, -2.992, 0.121, 0.104, 0.039, 0.019).rotation.z = Math.PI / 4
  for (const i of [-1, 1]) {
    for (const j of [-1, 1]) {
      const x = i * 0.849 + j * 0.147
      hoop(g, chrome, x, 1.068, -2.966, 0.122, 0.018)
      dome(g, head, x, 1.068, -2.984, 0.214, 0.214, 0.062)
      for (let k = -2; k <= 2; k++) panel(g, alloy, x + 0.035 * k, 1.068, -3.016, 0.003, 0.146, 0.003)
    }
    panel(g, marker, i * 0.868, 0.829, -2.961, 0.301, 0.065, 0.04, 0.016)
    panel(g, black, i * 1.043, 0.979, 2.884, 0.237, 0.536, 0.094, 0.031)
    panel(g, tail, i * 1.043, 1.073, 2.942, 0.183, 0.261, 0.04, 0.019)
    panel(g, marker, i * 1.043, 0.886, 2.942, 0.183, 0.082, 0.04, 0.017)
    panel(g, ivory, i * 1.043, 0.781, 2.942, 0.183, 0.077, 0.04, 0.017)
  }
  panel(g, black, 0, 2.118, 2.879, 1.751, 0.717, 0.062, 0.031)
  panel(g, glass, 0, 2.118, 2.926, 1.643, 0.619, 0.024)
  panel(g, chrome, 0, 2.118, 2.956, 0.039, 0.642, 0.038)
  for (const i of [-1, 1]) {
    const x = 0.979 + i * 0.19
    line(g, alloy, [x, 0.54, 3.039], [x, 3.105, 3.039], 0.024)
    line(g, alloy, [x, 3.105, 3.039], [x, 3.105, 2.596], 0.024)
    line(g, alloy, [x, 3.105, 2.596], [x, 2.858, 2.596], 0.024)
    for (const y of [0.65, 1.64, 2.577]) line(g, alloy, [x, y, 2.846], [x, y, 3.039], 0.017)
  }
  for (let i = 0; i < 9; i++)
    line(g, chrome, [0.789, 0.67 + 0.277 * i, 3.039], [1.169, 0.67 + 0.277 * i, 3.039], 0.019)
  cylinder(g, alloy, 0.68, 0.311, 2.731, 0.062, 0.487).rotation.x = Math.PI / 2
}
function roof(g) {
  for (const i of [-1, 1]) {
    line(g, chrome, [i * 1.053, 3.136, -1.99], [i * 1.053, 3.136, 2.38], 0.026)
    for (const z of [-1.96, -0.6, 1.07, 2.34])
      line(g, black, [i * 1.053, 2.887, z], [i * 1.053, 3.137, z], 0.034)
  }
  for (const z of [-1.88, -0.61, 0.83, 1.92]) panel(g, alloy, 0, 3, z, 2.246, 0.057, 0.082)
  for (const z of [-0.663, 0.916]) {
    panel(g, black, 0.545, 3.263, z, 0.892, 0.462, 1.25, 0.052)
    panel(g, alloy, 0.545, 3.471, z, 0.919, 0.088, 1.269, 0.035)
    for (const d of [-0.379, 0.379]) {
      panel(g, saddle, 0.545, 3.515, z + d, 0.941, 0.022, 0.053)
      panel(g, brass, 0.545, 3.41, z + d, 0.127, 0.192, 0.078, 0.017)
    }
  }
  // Inverted canoe hull. Elliptical sections taper toward both stems.
  const pos = [],
    uv = [],
    ix = []
  for (let j = 0; j <= 44; j++) {
    const q = j / 22 - 1,
      r = 0.448 * Math.pow(Math.max(0.0001, 1 - q * q), 0.72),
      z = 0.077 + q * 2.43
    for (let k = 0; k <= 16; k++) {
      const a = (k * Math.PI) / 16
      pos.push(-0.515 + r * Math.cos(a), 3.066 + 0.83 * r * Math.sin(a) - 0.051 * q * q, z)
      uv.push(j / 44, k / 16)
      if (j < 44 && k < 16) {
        const n = j * 17 + k
        ix.push(n, n + 1, n + 17, n + 17, n + 1, n + 18)
      }
    }
  }
  const hull = new T.BufferGeometry()
  hull.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
  hull.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
  hull.setIndex(ix)
  hull.computeVertexNormals()
  canoe.side = T.DoubleSide
  add(g, canoe, hull)
  for (const z of [-1.213, 1.33]) {
    const r = 0.448 * Math.pow(1 - ((z - 0.077) / 2.43) ** 2, 0.72) + 0.007
    const band = add(g, black, new T.TorusGeometry(r, 0.019, 6, 28, Math.PI), -0.515, 3.055, z)
    band.scale.y = 0.83
    for (const i of [-1, 1]) line(g, black, [-0.515 + r * i, 3.055, z], [-0.515 + r * i, 2.9, z], 0.019)
  }
}
export function van(scene) {
  const base = group(scene),
    suspension = group(base),
    body = group(suspension)
  const head = new T.MeshStandardMaterial({ color: 0xffefca, emissive: 0xffdaa3, emissiveIntensity: 0.34 })
  const tail = new T.MeshStandardMaterial({ color: 0xb00c06, emissive: 0xff1703, emissiveIntensity: 0.18 })
  skirt(body)
  cabin(body)
  coach(body)
  detailing(body, head, tail)
  roof(body)
  bake(body)
  const animateHome = furnish(suspension, {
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
  })
  const wheels = [],
    master = wheel()
  for (const i of [-1, 1])
    for (const sign of [-1, 1]) {
      const pivot = group(base, 1.1 * i, 0.457, 1.84 * sign)
      const hub = master.clone()
      hub.rotation.order = 'YXZ'
      if (i === -1) hub.rotation.y = Math.PI
      pivot.add(hub)
      wheels.push({ pivot, hub, i, front: sign === -1 })
      contact(base, 0.86, 1.24, 0.87, 1.1 * i, 1.84 * sign)
    }
  contact(base, 4.15, 8.44, 0.79)
  const dust = roadDust(scene)
  const beam = new T.SpotLight(0xffe4b9, 0, 23, 0.57, 0.65, 1.63)
  beam.position.set(0, 1.06, -3.032)
  beam.target.position.set(0, -0.28, -11)
  base.add(beam, beam.target)
  let previous = 0,
    steer = 0
  const heights = new T.Vector3()
  function update(world, dt, snap, t) {
    const v = world.van
    const ease = snap ? 1 : 1 - Math.exp(-20 * dt)
    const turn = Math.atan2(Math.sin(-v.a - base.rotation.y), Math.cos(-v.a - base.rotation.y))
    base.rotation.y += turn * ease
    base.position.x += (v.x - base.position.x) * ease
    base.position.z += (v.z - base.position.z) * ease
    const a = base.rotation.y,
      c = Math.cos(a),
      s = Math.sin(a)
    function at(x, z) {
      return elevation(base.position.x + x * c + z * s, base.position.z - x * s + z * c)
    }
    const front = at(0, -1.84),
      rear = at(0, 1.84)
    heights.set(Math.atan2(front - rear, 3.68), a, Math.atan2(at(1.1, 0) - at(-1.1, 0), 2.2))
    base.rotation.set(heights.x, a, heights.z, 'YXZ')
    base.position.y = (front + rear) * 0.5
    const acceleration = snap ? 0 : clamp((v.speed - previous) / dt, -10, 10)
    const response = 1 - Math.exp(-6 * dt)
    steer +=
      (clamp(((turn * ease) / (dt * (Math.abs(v.speed) > 0.4 ? v.speed : 10))) * 3.68, -0.52, 0.52) - steer) *
      response
    suspension.rotation.z += (-steer * Math.abs(v.speed) * 0.009 - suspension.rotation.z) * response
    suspension.rotation.x += (acceleration * 0.0038 - suspension.rotation.x) * response
    for (const w of wheels) {
      w.pivot.rotation.y = w.front ? steer : 0
      w.hub.rotation.x -= (w.i * dt * v.speed) / 0.457
    }
    animateHome(world, steer, t, dt, snap)
    const occupied = !!v.seats.driver
    head.emissiveIntensity = occupied ? 4 : 0.12
    tail.emissiveIntensity = occupied ? (Math.abs(previous) > Math.abs(v.speed) + 0.014 ? 3 : 0.54) : 0.065
    beam.intensity = occupied ? 135 : 0
    dust(base, v.speed, dt, snap)
    previous = v.speed
  }
  // Reuse the last parked reflection while driving. Never reflect the vehicle into itself.
  const water = scene.children.find((o) => o.isReflector)
  let probe
  const captured = new T.Vector3(Infinity, 0, Infinity)
  function reflect(renderer, config, v) {
    if (config.quality < 1.5 || Math.abs(v.speed) > 0.01 || captured.distanceToSquared(base.position) < 225)
      return
    if (!probe) {
      const target = new T.WebGLCubeRenderTarget(128, { type: T.HalfFloatType })
      probe = new T.CubeCamera(0.25, 420, target)
      for (const material of [glass, mirror, chrome, ivory, ocean, canoe]) {
        material.envMap = target.texture
        material.needsUpdate = true
      }
    }
    const clear = renderer.autoClear,
      shadows = renderer.shadowMap.autoUpdate
    try {
      base.visible = false
      if (water) water.visible = false
      renderer.autoClear = true
      renderer.shadowMap.autoUpdate = false
      renderer.shadowMap.needsUpdate = true
      probe.position.copy(base.position)
      probe.position.y += 2.04
      probe.update(renderer, scene)
      captured.copy(base.position)
    } finally {
      base.visible = true
      if (water) water.visible = true
      renderer.autoClear = clear
      renderer.shadowMap.autoUpdate = shadows
    }
  }
  return { base, suspension, update, reflect }
}
