import { dist, clear, doorZ, globalPoint, placement } from './world.js'
import { elevation } from './ground.js'

// Use the same footprint and slope limits for placing and for the preview.
export function placementFor(p, w) {
  const gear = w.gear.find((g) => g.carrier === p.id)
  if (!gear) return null
  const q = placement(p)
  const h = elevation(q.x, q.z)
  const r = gear.r
  const free =
    clear(q, r, w) &&
    dist(q, globalPoint(w.van, 1.94, doorZ)) >= r + 0.61 &&
    dist(q, globalPoint(w.van, 0, 3.58)) >= r + 0.62
  const slope = [0, 1, 2, 3, 4, 5, 6, 7].some(
    (i) => Math.abs(elevation(q.x + r * Math.sin(i * 0.785), q.z + r * Math.cos(i * 0.785)) - h) > 0.1,
  )
  return { q, gear, allowed: free && !slope }
}
export function groundPose(o) {
  const c = Math.cos(o.a),
    s = Math.sin(o.a)
  const h = (x, z) => elevation(o.x + x * c - z * s, o.z + x * s + z * c)
  const width = o.type === 'chair' ? 0.28 : o.type === 'table' ? 0.609 : 0.49
  const depth = o.type === 'chair' ? 0.286 : o.type === 'table' ? 0.319 : 0.49
  const a = h(-width, -depth),
    b = h(width, -depth),
    d = h(-width, depth),
    e = h(width, depth)
  const pitch = Math.atan2(a + b - d - e, depth * 4),
    roll = Math.atan2(b + e - a - d, width * 4)
  const height = (a + b + d + e) / 4 - Math.abs(a + e - b - d) / 4
  return { height, pitch, roll }
}
