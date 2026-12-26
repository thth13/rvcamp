import * as T from 'three'
import { group, tube } from './models.js'

const c = document.createElement('canvas')
c.width = c.height = 96
const ctx = c.getContext('2d')
const ramp = ctx.createRadialGradient(48, 48, 0, 48, 48, 48)
ramp.addColorStop(0, 'rgba(255,255,255,.87)')
ramp.addColorStop(0.55, 'rgba(255,255,255,.28)')
ramp.addColorStop(1, 'rgba(255,255,255,0)')
ctx.fillStyle = ramp
ctx.fillRect(0, 0, 96, 96)
const cloud = new T.CanvasTexture(c)

export function cigarette(root, firstPerson = false) {
  const holder = group(root),
    stick = group(holder)
  if (!firstPerson) holder.position.set(0, 1.487, -0.268)
  tube(stick, 0xe7ddc8, 0, 0.042, 0, 0.004, 0.084, 1, 14)
  tube(stick, 0xbc7739, 0, 0.011, 0, 0.0042, 0.022, 1, 14)
  const ember = tube(stick, 0xdd5421, 0, 0.082, 0, 0.0041, 0.005)
  ember.material = ember.material.clone()
  ember.material.emissive.setHex(0xff4003)
  const smoke = Array.from({ length: 11 }, () => {
    const sprite = new T.Sprite(
      new T.SpriteMaterial({ map: cloud, transparent: true, depthWrite: false, color: 0xced5df }),
    )
    holder.add(sprite)
    return sprite
  })
  function update(p, t) {
    holder.visible = !!(p.cigarette || p.discard || p.puff)
    if (!holder.visible) return false
    const throwing = !p.cigarette && p.discard ? 1 - p.discard : 0
    const draw = Math.sin(Math.min(1, (2.45 - p.puff) * 1.33) * Math.PI)
    const yaw = firstPerson ? 0.063 : 0
    stick.position.set(
      yaw - 0.03 * draw + 0.165 * throwing,
      firstPerson ? -0.07 + 0.033 * draw : 0,
      firstPerson ? -0.111 : 0,
    )
    stick.position.y += throwing * (0.98 - throwing * 2.27)
    stick.position.z -= throwing * 1.15
    stick.rotation.set(-1.83 + throwing * 10, 0, firstPerson ? -0.44 : 0)
    ember.material.emissiveIntensity = 0.48 + draw * 4
    const elapsed = 1.76 - p.puff
    smoke.forEach((o, i) => {
      const age = elapsed - i * 0.063
      o.visible = age > 0 && age < 1.1 && p.puff > 0
      if (!o.visible) return
      o.position.set(
        0.043 * Math.sin(t * 4 + i * 0.65) + age * 0.128,
        0.32 * age * age + 0.014 * Math.sin(i + t * 3),
        -0.22 - age * 0.47,
      )
      o.scale.setScalar(0.048 + 0.224 * age)
      o.material.opacity = 0.27 * Math.sin(age * 2.85)
    })
    return true
  }
  update.dispose = () => {
    ember.material.dispose()
    for (const s of smoke) s.material.dispose()
  }
  return update
}
