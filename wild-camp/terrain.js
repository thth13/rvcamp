import * as T from 'three'
import { random, trees } from './world.js'

const textures = new Map()
export const assets = new T.LoadingManager()
const files = import.meta.glob('./assets/*', { eager: true, query: '?url', import: 'default' })
export const file = (name) => files['./assets/' + name]
const loader = new T.TextureLoader(assets)
export function surface(name, roughness = 0.92) {
  if (!textures.has(name)) {
    const load = (suffix) => {
      const t = loader.load(file(name + '_' + suffix + '.jpg'))
      t.wrapS = t.wrapT = T.RepeatWrapping
      t.anisotropy = 4
      if (suffix === 'diff') t.colorSpace = T.SRGBColorSpace
      return t
    }
    textures.set(name, { map: load('diff'), normalMap: load('nor_gl') })
  }
  return { ...textures.get(name), roughness }
}

import { elevation, fade, mix, noise, roadOffset } from './ground.js'
export { elevation, fade, noise, radius, roadOffset } from './ground.js'
function ridge(x, z, r) {
  const a = Math.atan2(x, z + 55)
  // Leave a notch between two ridges in the direction of sunrise.
  const notch = fade(0.02, 0.32, Math.abs(Math.atan2(Math.sin(a + 2.66), Math.cos(a + 2.66))))
  let n = 0
  for (let f = 0.016, s = 1; f < 0.43; f *= 2.08, s *= 0.51) n += s * (1 - Math.abs(noise(x * f, z * f)))
  const base = elevation(x, z)
  const peaks = fade(118, 197, r) * fade(283, 202, r)
  return base + peaks * (0.25 + 0.75 * notch) * Math.max(3, Math.pow(n, 2) * 33 - 18)
}
function landscapeSurface(scene) {
  // Bake the shade under the canopy into the terrain colours, including distant trees.
  const cells = new Map()
  for (const tree of trees) {
    const i = Math.floor(tree.x / 5),
      j = Math.floor(tree.z / 5)
    for (let a = i - 1; a <= i + 1; a++)
      for (let b = j - 1; b <= j + 1; b++) {
        const id = a * 128 + b
        if (!cells.has(id)) cells.set(id, [])
        cells.get(id).push(tree)
      }
  }
  function occlusion(x, z) {
    const neighbors = cells.get(Math.floor(x / 5) * 128 + Math.floor(z / 5))
    let light = 1
    if (neighbors)
      for (const t of neighbors) {
        const d = (t.x - x) ** 2 + (t.z - z) ** 2
        light *= 1 - 0.52 * fade((0.27 * t.h) ** 2, 0, d)
      }
    return Math.max(0.32, light)
  }
  const meadow = surface('sparse_grass'),
    path = surface('gravelly_sand')
  const mat = new T.MeshStandardMaterial({ ...meadow, vertexColors: true })
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.gravel = { value: path.map }
    shader.uniforms.gravelNormal = { value: path.normalMap }
    shader.vertexShader =
      'attribute vec3 layer; varying vec3 blend;\n' +
      shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nblend=layer;')
    shader.fragmentShader =
      'uniform sampler2D gravel, gravelNormal; varying vec3 blend;\n' +
      shader.fragmentShader
        .replace(
          '#include <map_fragment>',
          `
        vec3 field=texture2D(map,vMapUv).rgb;
        vec3 dirt=texture2D(gravel,vMapUv*1.44).rgb;
        float wear=smoothstep(.06,.91,blend.x + (field.g-dirt.g*.35)*.84);
        diffuseColor.rgb*=mix(field*vec3(1.05,1.32,1.05), dirt, wear) * (1.0-.46*blend.y);
      `,
        )
        .replace(
          '#include <normal_fragment_maps>',
          `
        vec3 grain=mix(texture2D(normalMap,vNormalMapUv).xyz,texture2D(gravelNormal,vNormalMapUv*1.44).xyz,wear)*2.-1.;
        grain.xy*=.83;
        normal=normalize(tbn*grain);
      `,
        )
        .replace(
          '#include <roughnessmap_fragment>',
          '#include <roughnessmap_fragment>\nroughnessFactor -= blend.y*.6;',
        )
  }
  const rock = new T.MeshStandardMaterial({ ...surface('rock_face_03'), vertexColors: true })
  // Separate tessellation densities keep the silhouette detailed and the coast continuous.
  function band(inner, outer, divs, material, mountains) {
    const steps = 640,
      geo = new T.BufferGeometry(),
      pos = [],
      uv = [],
      color = [],
      layer = [],
      indices = []
    for (let i = 0; i <= divs; i++)
      for (let j = 0; j <= steps; j++) {
        const a = (j / steps) * 2 * Math.PI,
          r = mix(inner, outer, i / divs)
        const x = Math.sin(a) * r,
          z = Math.cos(a) * r - 55
        const y = mountains ? ridge(x, z, r) : elevation(x, z)
        pos.push(x, y, z)
        if (mountains) {
          uv.push((j / steps) * 54, (y + 0.4 * r) * 0.044)
          const snow = fade(43, 59, y + noise(x * 0.135, z * 0.135) * 12)
          const alpine = fade(7, 31, y + noise(x * 0.08, z * 0.08) * 6)
          color.push(
            0.37 + alpine * 0.86 + snow * 3.4,
            0.57 + alpine * 0.67 + snow * 3.65,
            0.42 + alpine * 0.95 + snow * 3.9,
          )
        } else {
          uv.push(x / 4.5, -z / 4.5)
          const off = Math.abs(roadOffset(x, z)),
            patch = noise(0.36 * x, 0.36 * z),
            detail = noise(1.37 * x, 1.37 * z)
          const beach = fade(47.9, 45.3, r + patch * 0.82)
          const way = fade(3.95, 2.44, off + patch * 0.5 + detail * 0.27)
          const tracks = fade(0.61, 0.12, Math.abs(off - 1.17))
          const camp = fade(7, 1, Math.hypot(x, z) + patch) * 0.38
          const moisture = fade(45.37, 44, r + detail * 0.19)
          layer.push(
            Math.max(beach, way * (0.78 + 0.21 * tracks), camp) + patch * 0.14 + detail * 0.09,
            moisture,
            0,
          )
          const shade =
            occlusion(x, z) *
            (1 + 0.16 * patch + 0.16 * noise(x * 0.13, z * 0.13) - 0.18 * tracks - 0.22 * fade(72, 85, r))
          color.push(shade, shade * (1 - 0.11 * way), shade * (1 - 0.21 * way))
        }
        if (i < divs && j < steps) {
          const k = i * (steps + 1) + j,
            b = k + steps + 1
          indices.push(k, b, k + 1, k + 1, b, b + 1)
        }
      }
    geo.setIndex(indices)
    for (const [key, array, n] of [
      ['position', pos, 3],
      ['uv', uv, 2],
      ['color', color, 3],
      ['layer', layer, 3],
    ]) {
      if (array.length) geo.setAttribute(key, new T.Float32BufferAttribute(array, n))
    }
    geo.computeVertexNormals()
    const m = new T.Mesh(geo, material)
    m.receiveShadow = !mountains
    scene.add(m)
  }
  band(42, 110, 170, mat, false)
  band(110, 283, 102, rock, true)
}

function rocks(scene) {
  const rand = random(454)
  const mat = new T.MeshStandardMaterial(surface('rock_face_03'))
  for (let j = 0; j < 4; j++) {
    const shape = new T.IcosahedronGeometry(1, j === 0 ? 2 : 1)
    const v = shape.attributes.position
    for (let i = 0; i < v.count; i++) {
      const x = v.getX(i),
        y = v.getY(i),
        z = v.getZ(i)
      const r = 1 + 0.29 * noise(x * 2.2 + y + j * 8, z * 2 - y)
      v.setXYZ(i, x * r, y * r, z * r)
    }
    shape.computeVertexNormals()
    const stones = new T.InstancedMesh(shape, mat, 435)
    const o = new T.Object3D()
    for (let i = 0; i < stones.count; i++) {
      const a = rand() * Math.PI * 2
      const d = i < 225 ? 43.65 + rand() * 2.85 : 47 + rand() * 56
      const x = d * Math.sin(a),
        z = d * Math.cos(a) - 55
      let size = 0.036 + 0.35 * rand() ** 3
      if (d < 45 && Math.abs(x - 5) > 2) size *= 2.4
      if (Math.abs(roadOffset(x, z)) < 3.7 || Math.hypot(x, z) < 9) size *= 0.23
      o.position.set(x, elevation(x, z) - size * 0.06, z)
      o.scale.set(size, 0.38 * size + rand() * 0.36 * size, size * (0.65 + rand() * 0.7))
      o.rotation.set(0.34 * rand(), a + rand() * 5, 0.36 * rand())
      o.updateMatrix()
      stones.setMatrixAt(i, o.matrix)
      const shade = 0.53 + rand() * 0.65
      stones.setColorAt(i, new T.Color(shade, shade * 0.96, shade * 0.91))
    }
    stones.receiveShadow = stones.castShadow = true
    scene.add(stones)
  }
}

function dock(scene) {
  const mat = new T.MeshStandardMaterial({ ...surface('weathered_planks'), color: 0xb78c6b })
  const plank = new T.BoxGeometry(2.54, 0.118, 0.332)
  const board = new T.InstancedMesh(plank, mat, 30)
  const rand = random(32),
    piece = new T.Object3D()
  for (let i = 0; i < 30; i++) {
    piece.position.set(5 + rand() * 0.045, 0.14 + rand() * 0.009, -6.85 - 0.35 * i)
    piece.rotation.y = (rand() - 0.5) * 0.012
    piece.updateMatrix()
    board.setMatrixAt(i, piece.matrix)
    board.setColorAt(i, new T.Color().setScalar(0.78 + 0.4 * rand()))
  }
  board.castShadow = board.receiveShadow = true
  scene.add(board)
  const posts = new T.InstancedMesh(new T.CylinderGeometry(0.099, 0.126, 1.58, 12), mat, 10)
  for (let i = 0; i < 10; i++) {
    piece.position.set(i % 2 ? 6.14 : 3.86, -0.22, -7.14 - Math.floor(i / 2) * 2.43)
    piece.rotation.y = rand() * 5
    piece.updateMatrix()
    posts.setMatrixAt(i, piece.matrix)
  }
  posts.castShadow = posts.receiveShadow = true
  scene.add(posts)
}
export function terrain(scene) {
  landscapeSurface(scene)
  rocks(scene)
  dock(scene)
}
