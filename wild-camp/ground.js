import { random, clamp } from './world.js'
const rng = random(9671)
const values = Float32Array.from({ length: 65536 }, () => rng() * 2 - 1)
export const mix = (a, b, t) => a + (b - a) * t
const curve = (x) => x * x * (3 - 2 * x)
export const fade = (a, b, v) => curve(clamp((v - a) / (b - a), 0, 1))
function sample(x, z) {
  return values[((z & 255) << 8) + (x & 255)]
}
export function noise(x, z) {
  const i = Math.floor(x),
    j = Math.floor(z),
    u = curve(x - i),
    v = curve(z - j)
  return mix(mix(sample(i, j), sample(i + 1, j), u), mix(sample(i, j + 1), sample(i + 1, j + 1), u), v)
}
export const radius = (x, z) => Math.hypot(x, z + 55)
export function roadOffset(x, z) {
  const a = Math.atan2(x, z + 55)
  return radius(x, z) - 65 - 1.25 * Math.sin(4 * a) - 0.73 * Math.sin(7 * a)
}
// Cosmetic elevations are deterministic. Keep the camp and lake collision ring level.
export function elevation(x, z) {
  const r = radius(x, z)
  if (r < 44) return (r - 44) * 0.64
  const slopes = fade(45, 55, r) * fade(10, 25, Math.hypot(x, z))
  const offroad = fade(3, 10, Math.abs(roadOffset(x, z)))
  const rolling = 1.4 + 1.5 * noise(x * 0.041, z * 0.041) + 0.52 * noise(x * 0.077, z * 0.077)
  return (
    slopes * (rolling + offroad * (0.6 * noise(x * 0.15, z * 0.15) + 0.14 * noise(x * 0.4, z * 0.4))) +
    fade(97, 129, r) * (6 + 6 * noise(x * 0.03, z * 0.03)) +
    fade(47, 44, r) * 0.093 * noise(x * 0.64, z * 0.64)
  )
}
