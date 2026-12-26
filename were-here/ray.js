// Лучи и простые столкновения без движка: одинаково работают в браузере и в тестах.
import { heightAt, SOLIDS } from './game/world.js';
import { RV_BOXES } from './game/defs.js';
import { qRot, qInvRot } from './game/quat.js';

export function rayBox(o, d, c, h) { // луч и коробка, выровненная по осям
  let t0 = -1e9, t1 = 1e9, ax = 0, sg = 1; const O = [o.x - c[0], o.y - c[1], o.z - c[2]], D = [d.x, d.y, d.z];
  for (let i = 0; i < 3; i++) {
    if (Math.abs(D[i]) < 1e-9) { if (Math.abs(O[i]) > h[i]) return null; continue; }
    let a = (-h[i] - O[i]) / D[i], b = (h[i] - O[i]) / D[i], s = -1; if (a > b) { [a, b] = [b, a]; s = 1; }
    if (a > t0) { t0 = a; ax = i; sg = s; } if (b < t1) t1 = b; if (t0 > t1) return null;
  }
  if (t0 < 0) return null;
  const n = { x: 0, y: 0, z: 0 }; n['xyz'[ax]] = sg; return { t: t0, n };
}
export function rayObb(o, d, p, q, c, h) {
  const O = qInvRot(q, { x: o.x - p.x, y: o.y - p.y, z: o.z - p.z }), D = qInvRot(q, d), r = rayBox(O, D, c, h);
  if (!r) return null; r.local = { x: O.x + D.x * r.t, y: O.y + D.y * r.t, z: O.z + D.z * r.t }; r.n = qRot(q, r.n); return r;
}
export function rayTerrain(o, d, max) {
  let p = 0; const s = 0.12;
  for (let t = s; t <= max; t += s) {
    if (o.y + d.y * t < heightAt(o.x + d.x * t, o.z + d.z * t)) {
      let a = p, b = t; for (let i = 0; i < 8; i++) { const m = (a + b) / 2; if (o.y + d.y * m < heightAt(o.x + d.x * m, o.z + d.z * m)) b = m; else a = m; } return b;
    } p = t;
  } return null;
}
const solidQ = SOLIDS.map((s) => (s.t === 'box' ? { p: s, q: { x: 0, y: Math.sin(s.yaw / 2), z: 0, w: Math.cos(s.yaw / 2) }, h: [s.hx, s.hy, s.hz] } : { p: { x: s.x, y: (s.y0 + s.y1) / 2, z: s.z }, q: { x: 0, y: 0, z: 0, w: 1 }, h: [s.r, (s.y1 - s.y0) / 2, s.r] }));
/** Ближайшая поверхность: { t, n, f: 1 если внутри дома, tag } */
export function raySurface(o, d, max, rv, wide) {
  let best = null; const put = (t, n, f, tag) => { if (t <= max && (!best || t < best.t)) best = { t, n, f, tag }; };
  const T = rayTerrain(o, d, max); if (T !== null) put(T, { x: 0, y: 1, z: 0 }, 0, 'ground');
  for (const s of solidQ) { if (Math.abs(s.p.x - o.x) > 22 || Math.abs(s.p.z - o.z) > 22) continue; const r = rayObb(o, d, s.p, s.q, [0, 0, 0], s.h); if (r) put(r.t, r.n, 0, 'solid'); }
  if (rv && Math.hypot(rv.pos.x - o.x, rv.pos.z - o.z) < 14) {
    const O = qInvRot(rv.rot, { x: o.x - rv.pos.x, y: o.y - rv.pos.y, z: o.z - rv.pos.z }), D = qInvRot(rv.rot, d);
    for (const b of RV_BOXES) { if (b.door && rv.st?.[b.door]) continue; if (wide && (b.tag === 'glass' || b.tag === 'step' || b.tag === 'rail' || b.tag === 'seat')) continue; const r = rayBox(O, D, b.c, b.h); if (r) put(r.t, r.n, 1, b.tag); }
  }
  return best;
}
