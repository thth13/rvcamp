import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

// Combine fixed details in local coordinates. Separate materials retain their PBR properties.
export function bake(root) {
  const groups = new Map()
  root.updateWorldMatrix(true, true)
  const inverse = root.matrixWorld.clone().invert()
  root.traverse((m) => {
    if (!m.isMesh) return
    const geo = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone()
    geo.applyMatrix4(new T.Matrix4().multiplyMatrices(inverse, m.matrixWorld))
    if (!groups.has(m.material)) groups.set(m.material, [])
    groups.get(m.material).push(geo)
  })
  root.clear()
  for (const [material, parts] of groups) {
    const mesh = new T.Mesh(mergeGeometries(parts), material)
    mesh.receiveShadow = true
    mesh.castShadow = !material.transparent
    root.add(mesh)
  }
  return root
}
