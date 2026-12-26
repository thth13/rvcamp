import * as T from 'three'
import { assets, elevation, file, fade, noise, radius, roadOffset, surface } from './terrain.js'
import { random, trees } from './world.js'

function geometry(pos, normals, uv, color) {
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
  g.setAttribute('normal', new T.Float32BufferAttribute(normals, 3))
  g.setAttribute('color', new T.Float32BufferAttribute(color, 3))
  if (uv) g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
  return g
}
// A whorl grows outwards and downwards. Two angled sets of needles keep it dense from below.
function fir(seed) {
  const rand = random(seed),
    pos = [],
    normal = [],
    uv = [],
    tint = []
  const spread = 0.135 + 0.06 * rand(),
    base = 0.12 + rand() * 0.23
  const layers = 17 + Math.floor(rand() * 6)
  for (let row = 0; row < layers; row++) {
    const k = row / layers,
      y = base + (1 - base) * k
    const n = 5 + Math.floor(rand() * 3)
    for (let b = 0; b < n; b++) {
      const a = (b / n) * 6.283 + row * 2.4 + 0.43 * rand(),
        s = Math.sin(a),
        c = Math.cos(a)
      const h = y + rand() * 0.031,
        len = spread * (0.74 + rand() * 0.45) * Math.pow(1 - k, 0.68)
      const slope = k * 0.82 - 0.39 + rand() * 0.29
      const light = (0.63 + 0.46 * rand()) * (0.71 + 0.4 * k)
      for (const side of [-1, 1]) {
        for (const idx of [0, 1, 2, 0, 2, 3]) {
          const u = idx === 1 || idx === 2 ? 1 : 0,
            v = idx > 1 ? 1 : 0
          const out = len * (v * 1.06 - 0.05),
            cross = (u - 0.5) * len * 0.91
          pos.push(s * out + c * cross, h + out * slope + side * cross * 0.76, c * out - s * cross)
          normal.push(s * 0.6, 0.8, c * 0.6)
          uv.push((301 + u * 356) / 1024, 1 - (801 - v * 394) / 1024)
          const shade = light * (v ? 1.18 : 0.49)
          tint.push(shade * 0.92, shade, shade * 0.87)
        }
      }
    }
  }
  return geometry(pos, normal, uv, tint)
}
function grove(scene) {
  const rand = random(9423)
  const bark = new T.MeshStandardMaterial(surface('fir_tree_01_bark'))
  bark.map.repeat.set(1.5, 5)
  bark.normalMap.repeat.set(1.5, 5)
  const loader = new T.TextureLoader(assets)
  const map = loader.load(file('fir_tree_01_twig_diff.jpg'))
  map.colorSpace = T.SRGBColorSpace
  const alphaMap = loader.load(file('fir_tree_01_twig_alpha.jpg'))
  const foliage = new T.MeshLambertMaterial({
    map,
    alphaMap,
    alphaTest: 0.16,
    vertexColors: true,
    side: T.DoubleSide,
    color: 0xc1d2be,
    emissive: 0x0a0e08,
  })
  // Use an upward canopy normal on both sides of a branch; the tips catch the low sun.
  foliage.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <normal_fragment_begin>',
      T.ShaderChunk.normal_fragment_begin.replace('normal *= faceDirection;', ''),
    )
  }
  const variants = Array.from({ length: 4 }, (_, i) => fir(i + 373))
  const trunk = new T.CylinderGeometry(0.002, 0.026, 0.99, 9, 1, true)
  trunk.translate(0, 0.48, 0)
  const buckets = new Map()
  // The tree centres come from the same seed as the server's collision map.
  for (const t of trees) {
    const key = Math.floor(t.x / 55) + ',' + Math.floor(t.z / 55)
    if (!buckets.has(key)) buckets.set(key, [])
    buckets.get(key).push(t)
  }
  let count = 0
  for (const list of buckets.values()) {
    const o = new T.Object3D()
    const trunks = new T.InstancedMesh(trunk, bark, list.length)
    const crowns = new T.InstancedMesh(variants[count++ % 4], foliage, list.length)
    list.forEach(({ x, z, h }, i) => {
      o.position.set(x, elevation(x, z) - 0.035, z)
      o.rotation.set((rand() - 0.5) * 0.067, rand() * 6.28, (rand() - 0.5) * 0.073)
      const spread = h * (0.83 + rand() * 0.46)
      o.scale.set(spread, h, spread)
      o.updateMatrix()
      trunks.setMatrixAt(i, o.matrix)
      crowns.setMatrixAt(i, o.matrix)
      const l = 0.86 + 0.53 * rand()
      crowns.setColorAt(i, new T.Color(l * (0.87 + 0.31 * rand()), l, l * (0.79 + 0.26 * rand())))
    })
    trunks.castShadow = crowns.castShadow = trunks.receiveShadow = crowns.receiveShadow = true
    scene.add(trunks, crowns)
  }
}

function tuft() {
  const rand = random(513),
    pos = [],
    normal = [],
    tint = []
  for (let b = 0; b < 13; b++) {
    const a = b * 2.4,
      s = Math.sin(a),
      c = Math.cos(a)
    const r = 0.62 * rand(),
      x = r * s,
      z = r * c,
      h = 0.45 + rand() * 0.53
    const w = 0.019 + rand() * 0.031
    for (const [edge, y] of [
      [-1, 0],
      [1, 0],
      [-1, 0.55],
      [1, 0],
      [1, 0.55],
      [-1, 0.55],
      [-1, 0.55],
      [1, 0.55],
      [0, 1],
    ]) {
      const bend = y * y * (0.2 + r * 0.52)
      pos.push(x + c * edge * w + s * bend, y * h - 0.036, z - s * edge * w + c * bend)
      normal.push(0.45 * s, 0.89, 0.45 * c)
      const l = 0.23 + y * 0.97
      tint.push(l, l, l * 0.83)
    }
  }
  return geometry(pos, normal, null, tint)
}
function grasses(scene, config) {
  const rand = random(8734),
    shape = tuft(),
    clock = { value: 0 }
  const mat = new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide, emissive: 0x171b06 })
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.windTime = clock
    shader.vertexShader =
      'uniform float windTime;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `
      #include <begin_vertex>
      vec3 root=instanceMatrix[3].xyz;
      float gust=sin(root.x*.76+root.z*.33+windTime*1.34)+.4*sin(windTime*3.1-root.z*.85);
      transformed.x+=position.y*position.y*gust*.145;
    `,
      )
  }
  const o = new T.Object3D(),
    patches = []
  for (let i = -6; i < 6; i++)
    for (let j = -6; j < 6; j++) {
      const x0 = i * 18,
        z0 = j * 18 - 55
      const r = radius(x0 + 9, z0 + 9)
      if (r > 115 || r < 32) continue
      const points = []
      for (let n = 0; n < 630; n++) {
        const x = x0 + rand() * 18,
          z = z0 + rand() * 18
        if (radius(x, z) < 45.65 || Math.abs(roadOffset(x, z)) < 3.43) continue
        const growth =
          fade(-0.78, 0.47, noise(x * 0.51, z * 0.51)) * (0.14 + 0.86 * fade(4.4, 10, Math.hypot(x, z)))
        if (growth < rand() * 0.42) continue
        points.push({ x, z, growth })
      }
      if (!points.length) continue
      const patch = new T.InstancedMesh(shape, mat, points.length)
      points.forEach(({ x, z, growth }, k) => {
        const h = (0.11 + 0.42 * rand()) * growth + 0.055
        o.scale.set(0.16 + h * 0.56, h, 0.16 + h * 0.56)
        o.position.set(x, elevation(x, z) - 0.014, z)
        o.rotation.y = rand() * 6.28
        o.updateMatrix()
        patch.setMatrixAt(k, o.matrix)
        const dry = fade(-0.45, 0.62, noise(x * 0.22, z * 0.22) + rand() * 0.37)
        patch.setColorAt(k, new T.Color(0.11 + 0.28 * dry, 0.19 + 0.13 * dry, 0.042 + 0.043 * dry))
      })
      patch.receiveShadow = true
      patch.computeBoundingSphere()
      scene.add(patch)
      patches.push({ x: x0 + 9, z: z0 + 9, patch, size: points.length })
    }
  return (t, at) => {
    clock.value = t
    const range = config.quality < 1 ? 29 : config.quality === 1 ? 41 : 56
    for (const { x, z, patch, size } of patches) {
      patch.count = Math.ceil(size * fade(range + 9, range * 0.49, Math.hypot(x - at.x, z - at.z)))
      patch.visible = patch.count > 0
    }
  }
}
export function forest(scene, config) {
  grove(scene)
  return grasses(scene, config)
}
