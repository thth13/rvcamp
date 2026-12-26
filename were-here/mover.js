// Движение своего игрока: капсула против рельефа, деревьев, вещей и дома на колёсах.
import { heightAt, normalAt, SOLIDS, TREES, ROCKS, HALF, WATER } from './game/world.js';
import { RV, RV_BOXES, PLAYER_H as H, PLAYER_R as R } from './game/defs.js';
import { qRot, qInvRot } from './game/quat.js';

const STEP_UP = 0.46, GR = 17, SWIM = 1.2;
const cells = new Map();
for (const [list, k] of [[TREES, 1], [ROCKS, 0.8]]) for (const t of list) { const key = Math.floor(t.x / 6) + ',' + Math.floor(t.z / 6); if (!cells.has(key)) cells.set(key, []); cells.get(key).push({ x: t.x, z: t.z, r: k === 1 ? t.r : t.s * k, y1: k === 1 ? 999 : t.y + t.s * 0.62 }); }
const rvB = RV_BOXES.map((b) => ({ x: b.c[0], y: b.c[1], z: b.c[2], hx: b.h[0], hy: b.h[1], hz: b.h[2], c: 1, s: 0, door: b.door }));
const worldB = SOLIDS.filter((s) => s.t === 'box').map((s) => ({ x: s.x, y: s.y, z: s.z, hx: s.hx, hy: s.hy, hz: s.hz, c: Math.cos(s.yaw), s: Math.sin(s.yaw) }));
const worldC = SOLIDS.filter((s) => s.t === 'cyl');

export class Mover {
  constructor() { Object.assign(this, { f: 0, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, ground: true, swim: false, down: 0, coyote: 0, hitRv: null, land: 0 }); }
  set(f, x, y, z) { this.f = f; this.x = x; this.y = y; this.z = z; this.vx = this.vy = this.vz = 0; }
  box(P, b) {
    const dx = P.x - b.x, dz = P.z - b.z; if (Math.abs(dx) > b.hx + b.hz + 1 || Math.abs(dz) > b.hx + b.hz + 1) return;
    const lx = dx * b.c - dz * b.s, lz = dx * b.s + dz * b.c; // мир -> коробка, поворот на yaw
    const qx = Math.max(-b.hx, Math.min(b.hx, lx)), qz = Math.max(-b.hz, Math.min(b.hz, lz)); let ex = lx - qx, ez = lz - qz; const d = Math.hypot(ex, ez);
    if (d >= R) return;
    const top = b.y + b.hy, bot = b.y - b.hy;
    if (P.y >= top - (this.vy <= 0.5 ? STEP_UP : 0.12)) { if (d < R * 0.55 && top > P.gnd) { P.gnd = top; P.on = b; } return; }
    if (P.y + H <= bot + 0.001) return;
    if (bot > P.y + 1.15) { P.ceil = Math.min(P.ceil, bot); if (!this.ground) return; if (P.y + H - bot < 0.12) return; }
    let px, pz;
    if (d > 1e-5) { const k = (R - d) / d; px = ex * k; pz = ez * k; }
    else { const ox = b.hx - Math.abs(lx), oz = b.hz - Math.abs(lz); if (ox < oz) { px = Math.sign(lx || 1) * (ox + R); pz = 0; } else { px = 0; pz = Math.sign(lz || 1) * (oz + R); } }
    const wx = px * b.c + pz * b.s, wz = -px * b.s + pz * b.c; P.x += wx; P.z += wz; P.hit = true;
    const l = Math.hypot(wx, wz) || 1, nx = wx / l, nz = wz / l, vn = this.vx * nx + this.vz * nz; if (vn < 0) { this.vx -= nx * vn; this.vz -= nz * vn; }
  }
  circle(P, x, z, r, y1) {
    const dx = P.x - x, dz = P.z - z, d = Math.hypot(dx, dz); if (d >= r + R) return;
    if (P.y >= y1 - STEP_UP) { if (d < r + 0.1 && y1 > P.gnd) P.gnd = y1; return; }
    const k = (r + R - d) / (d || 1); P.x += dx * k; P.z += dz * k; const nx = dx / (d || 1), nz = dz / (d || 1), vn = this.vx * nx + this.vz * nz; if (vn < 0) { this.vx -= nx * vn; this.vz -= nz * vn; }
  }
  /**
   * i: { x, z — желаемая скорость в текущей системе, jump }
   * env: { rv: {pos, rot, velAt(p)}, items: [{ p, q, h:[hx, top, hz] }] }
   */
  update(dt, i, env) {
    let left = Math.min(dt, 0.1); this.hitRv = null; this.land = 0;
    while (left > 1e-5) { const h = Math.min(left, 1 / 90); this.step(h, i, env); left -= h; }
  }
  step(dt, i, env) {
    if (this.down > 0) this.down -= dt;
    const ctl = this.down > 0 ? 0 : 1, acc = this.down > 0 ? (this.ground ? 3.5 : 0.2) : this.swim ? 5 : this.ground ? 13 : 3.2, k = 1 - Math.exp(-acc * dt);
    this.vx += (i.x * ctl - this.vx) * k; this.vz += (i.z * ctl - this.vz) * k;
    const { rv } = env, P = { x: this.x, y: this.y, z: this.z, gnd: -1e9, ceil: 1e9, on: null, hit: false };
    this.coyote = this.ground ? 0.1 : this.coyote - dt;
    if (i.jump && ctl) { if (this.swim) { if (this.vy < 1) this.vy = 8; } else if (this.coyote > 0 && this.vy < 1) { this.vy = 5.6; this.ground = false; this.coyote = 0; } }
    this.vy -= GR * dt;
    P.x += this.vx * dt; P.y += this.vy * dt; P.z += this.vz * dt;
    const was = this.ground; let onRv = false;
    if (this.f) {
      for (let n = 0; n < 2; n++) for (const b of rvB) if (!b.door || !rv.st?.[b.door]) this.box(P, b);
      for (const it of env.items) { const l = this.toRv(rv, it.p); if (Math.abs(l.x) > 3 || Math.abs(l.z) > 6 || l.y < -1 || l.y > 4) continue; const f = qInvRot(rv.rot, qRot(it.q, { x: 0, y: 0, z: 1 })), a = Math.hypot(f.x, f.z) || 1; this.box(P, { x: l.x, y: l.y + it.h[1] / 2, z: l.z, hx: it.h[0], hy: it.h[1] / 2, hz: it.h[2], c: f.z / a, s: f.x / a }); }
      onRv = P.gnd > -1e8;
    } else {
      const L = HALF - 9; P.x = Math.max(-L, Math.min(L, P.x)); P.z = Math.max(-L, Math.min(L, P.z));
      for (const b of worldB) this.box(P, b);
      for (const c of worldC) this.circle(P, c.x, c.z, c.r, c.y1);
      const cx = Math.floor(P.x / 6), cz = Math.floor(P.z / 6); for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const c of cells.get((cx + a) + ',' + (cz + b)) || []) this.circle(P, c.x, c.z, c.r, c.y1);
      for (const it of env.items) { if (Math.abs(it.p.x - P.x) > 2 || Math.abs(it.p.z - P.z) > 2) continue; const f = qRot(it.q, { x: 0, y: 0, z: 1 }), a = Math.hypot(f.x, f.z) || 1; this.box(P, { x: it.p.x, y: it.p.y + it.h[1] / 2, z: it.p.z, hx: it.h[0], hy: it.h[1] / 2, hz: it.h[2], c: f.z / a, s: f.x / a }); }
      if (rv && Math.hypot(rv.pos.x - P.x, rv.pos.z - P.z) < 6.5) {
        const l = this.toRv(rv, P), Q = { x: l.x, y: l.y, z: l.z, gnd: -1e9, ceil: 1e9, on: null, hit: false }; const v = qInvRot(rv.rot, { x: this.vx, y: 0, z: this.vz }), sx = this.vx, sz = this.vz; this.vx = v.x; this.vz = v.z;
        for (let n = 0; n < 2; n++) for (const b of rvB) if (!b.door || !rv.st?.[b.door]) this.box(Q, b);
        const w = qRot(rv.rot, { x: this.vx, y: 0, z: this.vz }); if (Q.hit) { this.vx = w.x; this.vz = w.z; const p = this.fromRv(rv, Q); P.x = p.x; P.z = p.z; this.hitRv = rv.velAt(P); } else { this.vx = sx; this.vz = sz; }
        if (Q.gnd > -1e8 && Q.y <= Q.gnd + 0.02) { const p = this.fromRv(rv, { x: Q.x, y: Q.gnd, z: Q.z }); if (p.y > heightAt(p.x, p.z) - 0.05) { // встали на пол, подножку или крышу
          const rel = rv.velAt(p), u = qInvRot(rv.rot, { x: this.vx - rel.x, y: 0, z: this.vz - rel.z }); this.f = 1; this.x = Q.x; this.y = Q.gnd; this.z = Q.z; this.vx = u.x; this.vz = u.z; if (this.vy < -6) this.land = -this.vy; this.vy = 0; this.ground = true; this.swim = false; return; } }
        if (Q.ceil < 1e8 && Q.y + H > Q.ceil && this.vy > 0) this.vy = 0;
      }
      const g = heightAt(P.x, P.z); if (g > P.gnd) P.gnd = g;
      const n = normalAt(P.x, P.z, 0.8); if (g === P.gnd && n[1] < 0.66 && P.y < g + 0.1) { this.vx += n[0] * 26 * dt; this.vz += n[2] * 26 * dt; }
      const deep = WATER - SWIM; this.swim = g < deep && P.y < deep + (this.swim ? 0.35 : 0.1) && P.gnd < deep;
      if (this.swim && this.vy > 3) this.ground = false;
      else if (this.swim) { this.vy += GR * dt; this.vy += ((deep + Math.sin(performance.now() / 700) * 0.04 - P.y) * 18 - this.vy * 7) * dt; this.ground = false; }
    }
    if (P.ceil < 1e8 && P.y + H > P.ceil && this.vy > 0) { this.vy = 0; P.y = Math.min(P.y, Math.max(P.gnd, P.ceil - H)); }
    if (P.gnd > -1e8 && (P.y <= P.gnd || (was && this.vy <= 0 && P.y - P.gnd < 0.34 && !this.swim))) { if (this.vy < -6) this.land = -this.vy; P.y = P.gnd; if (this.vy < 0) this.vy = 0; this.ground = true; } else this.ground = false;
    this.x = P.x; this.y = P.y; this.z = P.z;
    if (this.f && !(onRv && this.ground) && (Math.abs(P.x) > 1.22 || P.z > RV.z1 || P.z < RV.z0 - 0.02 || P.y < -0.6)) { // сошли с дома
      const w = this.fromRv(rv, P), rel = rv.velAt(w), u = qRot(rv.rot, { x: this.vx, y: this.vy, z: this.vz }); this.f = 0; this.x = w.x; this.y = Math.max(w.y, heightAt(w.x, w.z)); this.z = w.z; this.vx = u.x + rel.x; this.vy = u.y + rel.y * 0.5; this.vz = u.z + rel.z;
      if (Math.hypot(rel.x, rel.z) > 7) this.tumble = true;
    }
  }
  toRv(rv, p) { return qInvRot(rv.rot, { x: p.x - rv.pos.x, y: p.y - rv.pos.y, z: p.z - rv.pos.z }); }
  fromRv(rv, p) { const r = qRot(rv.rot, p); return { x: r.x + rv.pos.x, y: r.y + rv.pos.y, z: r.z + rv.pos.z }; }
}
