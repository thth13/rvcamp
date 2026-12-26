import RAPIER from '@dimforge/rapier3d-compat';
import {
  CELLS, SIZE, HALF, WATER, heights, heightAt, SOLIDS, TREES, ROCKS, SPAWN, RV_SPAWN, nearestRoad, clamp, FIRE,
} from './world.js';
import {
  GRAV, REACH, EYE, PLAYER_H, PLAYER_R, KINDS, RV, RV_BOXES, RV_SEATS, INGREDIENTS, MAX_LAYERS,
  SIPS, BITES, COOK, TRICKS, RV_USE, RV_START, FRIDGE_ITEMS, burnerAt, burgerHeight, burgerQuality, burgerName, spawnList,
} from './defs.js';
import { qRot, qInvRot, qMul, qYaw } from './quat.js';

await RAPIER.init();

export const DT = 1 / 60;
const G = { STATIC: 1, ITEM: 2, RV: 4, PLAYER: 8 };
const grp = (m, f) => (m << 16) | f;
const GR_STATIC = grp(G.STATIC, G.ITEM | G.RV), GR_ITEM = grp(G.ITEM, 15), GR_RV = grp(G.RV, G.STATIC | G.ITEM), GR_PLAYER = grp(G.PLAYER, G.ITEM);
const r3 = (v) => Math.round(v * 1000) / 1000;
const num = (v, d = 0) => (typeof v === 'number' && Number.isFinite(v) ? v : d);
const FOOD = new Set(['patty', 'cheese', 'bun', 'burger']);

// Рельеф для Rapier: матрица по столбцам (столбец — X, строка — Z).
const hfData = new Float32Array((CELLS + 1) ** 2);
for (let c = 0; c <= CELLS; c++) for (let r = 0; r <= CELLS; r++) hfData[c * (CELLS + 1) + r] = heights[r * (CELLS + 1) + c];

function colliderFor(c) {
  const d = c.s === 'box' ? RAPIER.ColliderDesc.cuboid(...c.h) : c.s === 'cyl' ? RAPIER.ColliderDesc.cylinder(c.hh, c.r) : RAPIER.ColliderDesc.ball(c.r);
  return d.setTranslation(c.at[0], c.at[1], c.at[2]);
}

/** Мир игры: физика, предметы, дом на колёсах. Клиент шлёт действия через act(), ответы забирает через drain(). */
export class Sim {
  constructor() {
    this.sleepT = this.flushT = -99; this.nextItem = 1; this.tick = 0; this.time = 0; this.acc = 0;
    this.items = new Map(); this.tod = 0; this.out = [];
    this.p = { st: null, seat: null, hold: null, wear: null, knockT: -9, body: null, inp: { f: 0, s: 0, b: 0 }, catchT: -9 };
    this.build();
  }

  // ---------- связь с клиентом ----------
  /** Ответы копятся в очереди и разбираются в начале кадра, чтобы действие не меняло состояние посреди обработчика. */
  drain() { const l = this.out; this.out = []; return l; }
  cast(m) { this.out.push(m); }
  ev(e, d = {}) { this.cast({ t: 'ev', e, ...d }); }
  tell(text) { this.ev('tip', { text }); }
  act(m) { this['on_' + m.t].call(this, this.p, m); }
  /** Продвинуть мир на dt секунд; возвращает время для плавной отрисовки между двумя последними шагами. */
  advance(dt) {
    this.acc = Math.min(this.acc + dt, 8 * DT);
    while (this.acc >= DT) { this.acc -= DT; this.step(); }
    return this.time - DT + this.acc;
  }

  // ---------- запуск мира ----------
  build() {
    const w = this.world = new RAPIER.World({ x: 0, y: -GRAV, z: 0 });
    w.timestep = DT;
    const fixed = w.createRigidBody(RAPIER.RigidBodyDesc.fixed());
    const stat = (d, fr = 0.9) => w.createCollider(d.setCollisionGroups(GR_STATIC).setFriction(fr), fixed);
    stat(RAPIER.ColliderDesc.heightfield(CELLS, CELLS, hfData, { x: SIZE, y: 1, z: SIZE }), 1);
    for (const s of SOLIDS) {
      if (s.t === 'cyl') stat(RAPIER.ColliderDesc.cylinder((s.y1 - s.y0) / 2, s.r).setTranslation(s.x, (s.y0 + s.y1) / 2, s.z));
      else stat(RAPIER.ColliderDesc.cuboid(s.hx, s.hy, s.hz).setTranslation(s.x, s.y, s.z).setRotation(qYaw(s.yaw)));
    }
    for (const t of TREES) stat(RAPIER.ColliderDesc.cylinder(2.5, t.r).setTranslation(t.x, t.y + 2, t.z), 0.4);
    for (const r of ROCKS) stat(RAPIER.ColliderDesc.ball(r.s * 0.85).setTranslation(r.x, r.y - r.s * 0.1, r.z), 0.7);
    for (const [x, z, hx, hz] of [[HALF - 4, 0, 1, HALF], [4 - HALF, 0, 1, HALF], [0, HALF - 4, HALF, 1], [0, 4 - HALF, HALF, 1]])
      stat(RAPIER.ColliderDesc.cuboid(hx, 120, hz).setTranslation(x, 60, z));
    this.makeRV();
    for (const s of spawnList()) this.spawn(s.kind, s, s.yaw, s.data);
    this.spawnPlayer(this.p);
  }

  makeRV() {
    const y = heightAt(RV_SPAWN.x, RV_SPAWN.z) + RV.stand + 0.1;
    const m = RV.mass;
    const b = this.world.createRigidBody(RAPIER.RigidBodyDesc.dynamic()
      .setTranslation(RV_SPAWN.x, y, RV_SPAWN.z).setRotation(qYaw(RV_SPAWN.yaw))
      .setAdditionalMassProperties(m, { x: 0, y: -0.05, z: -0.28 }, { x: m * 5, y: m * 5.4, z: m * 1.5 }, { x: 0, y: 0, z: 0, w: 1 })
      .setAngularDamping(0.6).setLinearDamping(0.03));
    const doors = {};
    for (const p of RV_BOXES) {
      const col = this.world.createCollider(RAPIER.ColliderDesc.cuboid(...p.h).setTranslation(...p.c).setDensity(0)
        .setCollisionGroups(GR_RV).setFriction(p.tag === 'hood' ? 0.3 : 0.85), b);
      if (p.door) doors[p.door] = col;
    }
    const v = this.world.createVehicleController(b);
    v.indexUpAxis = 1; v.setIndexForwardAxis = 2;
    RV.wheels.forEach((c, i) => {
      v.addWheel({ x: c[0], y: c[1], z: c[2] }, { x: 0, y: -1, z: 0 }, { x: -1, y: 0, z: 0 }, RV.rest, RV.wheelR);
      v.setWheelSuspensionStiffness(i, 30);
      v.setWheelSuspensionCompression(i, 3.6);
      v.setWheelSuspensionRelaxation(i, 5.2);
      v.setWheelMaxSuspensionTravel(i, RV.travel);
      v.setWheelMaxSuspensionForce(i, 60000);
      v.setWheelFrictionSlip(i, 2.4);
      v.setWheelSideFrictionStiffness(i, 0.9);
    });
    this.rv = { body: b, v, steer: 0, driver: null, lights: false, horn: 0, speed: 0, pos: b.translation(), rot: b.rotation(), brake: 0, stall: false, doors, st: { ...RV_START } };
  }

  // ---------- предметы ----------
  makeBody(kind, data, pos, rot) {
    const K = KINDS[kind];
    const b = this.world.createRigidBody(RAPIER.RigidBodyDesc.dynamic()
      .setTranslation(pos.x, pos.y, pos.z).setRotation(rot).setCcdEnabled(K.mass < 1.5 || kind === 'ball')
      .setAngularDamping(kind === 'ball' ? 0.5 : 0.8).setLinearDamping(kind === 'ball' ? 0.12 : 0.05));
    const h = kind === 'burger' ? burgerHeight(data) : 0;
    const cols = kind === 'burger' ? [{ s: 'cyl', r: 0.112, hh: h / 2, at: [0, h / 2, 0] }] : K.col;
    let vol = 0;
    for (const c of cols) vol += c.s === 'box' ? 8 * c.h[0] * c.h[1] * c.h[2] : c.s === 'cyl' ? Math.PI * c.r ** 2 * 2 * c.hh : 4.19 * c.r ** 3;
    for (const c of cols) this.world.createCollider(colliderFor(c).setDensity(K.mass / vol).setCollisionGroups(GR_ITEM).setFriction(K.fr ?? 0.6).setRestitution(K.rest ?? 0.05), b);
    return b;
  }
  spawn(kind, pos, yaw = 0, data = {}) {
    const it = { id: this.nextItem++, kind, data: structuredClone(data), held: false, worn: false, seat: false, body: this.makeBody(kind, data, pos, qYaw(yaw)), sent: null, born: this.time, home: { x: pos.x, y: pos.y, z: pos.z, yaw } };
    if (it.data.hung) it.body.setEnabled(false);
    this.items.set(it.id, it);
    if (this.time > 0) this.sync(it);
    return it;
  }
  pub(it) {
    const p = it.body.translation(), q = it.body.rotation();
    return { id: it.id, k: it.kind, d: structuredClone(it.data), h: it.held, w: it.worn, p: [p.x, p.y, p.z, q.x, q.y, q.z, q.w] };
  }
  sync(it) { this.cast({ t: 'item', ts: this.time, i: this.pub(it) }); }
  del(it) {
    if (it.held) this.p.hold = null; if (it.worn) this.p.wear = null;
    this.world.removeRigidBody(it.body); this.items.delete(it.id);
    this.cast({ t: 'del', id: it.id });
  }
  setKind(it, kind, data) {
    const p = it.body.translation(), q = it.body.rotation(), en = it.body.isEnabled();
    this.world.removeRigidBody(it.body);
    it.kind = kind; it.data = data; it.body = this.makeBody(kind, data, p, q);
    if (!en) it.body.setEnabled(false);
    this.sync(it);
  }
  hold(p, it) {
    if (this.rvInside(it.body.translation())) it.body.setLinvel({ x: 0, y: 0, z: 0 }, false);
    it.body.setEnabled(false); it.held = true; it.data.hung = undefined; p.hold = it; it.sent = null;
    this.sync(it);
  }
  release(it, pos, yaw, vel, ang, rot) {
    it.held = false; it.sent = null;
    const b = it.body;
    b.setEnabled(true);
    b.setTranslation(pos, true); b.setRotation(rot || qYaw(yaw), true);
    b.setLinvel(vel || { x: 0, y: 0, z: 0 }, true); b.setAngvel(ang || { x: 0, y: 0, z: 0 }, true);
    this.sync(it);
  }
  dropHeld(p) {
    const it = p.hold; if (!it) return;
    p.hold = null;
    const w = this.pw(p), pos = this.freeSpot(w, 0.62, -0.75, it);
    this.release(it, pos, this.worldYaw(p), w.vel);
  }
  /** Точка перед игроком, не проходящая сквозь стены. */
  freeSpot(w, dist, dy, it, dir) {
    const d = dir || w.flat;
    const o = { x: w.eye.x, y: w.eye.y + dy, z: w.eye.z };
    const pad = it.kind === 'ball' ? 0.36 : KINDS[it.kind].big ? 0.45 : 0.14;
    const hit = this.world.castRay(new RAPIER.Ray(o, d), dist + pad, true, undefined, grp(G.PLAYER, G.STATIC | G.RV));
    const k = hit ? Math.max(0, hit.timeOfImpact - pad) : dist;
    const y = o.y + d.y * k;
    return { x: o.x + d.x * k, y: Math.max(y, heightAt(o.x + d.x * k, o.z + d.z * k) + KINDS[it.kind].base + 0.02), z: o.z + d.z * k };
  }

  // ---------- игроки ----------
  spawnPlayer(p) {
    const x = SPAWN.x - 2.2, z = SPAWN.z;
    p.st = { f: 0, x, y: heightAt(x, z), z, yaw: 0, pitch: 0 };
    p.body = this.world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(x, p.st.y + PLAYER_H / 2, z));
    p.col = this.world.createCollider(RAPIER.ColliderDesc.capsule(PLAYER_H / 2 - PLAYER_R - 0.05, PLAYER_R).setCollisionGroups(GR_PLAYER).setFriction(0.3), p.body);
  }
  rvToWorld(v) { const r = qRot(this.rv.rot, v), p = this.rv.pos; return { x: p.x + r.x, y: p.y + r.y, z: p.z + r.z }; }
  worldToRv(v) { const p = this.rv.pos; return qInvRot(this.rv.rot, { x: v.x - p.x, y: v.y - p.y, z: v.z - p.z }); }
  rvInside(w) { const l = this.worldToRv(w); return Math.abs(l.x) < 1.25 && l.y > -0.05 && l.y < 2.25 && l.z > RV.z0 && l.z < 3.0; }
  rvAboard(w) { const l = this.worldToRv(w); return Math.abs(l.x) < 1.3 && l.y > -0.1 && l.y < 4 && l.z > RV.z0 - 0.1 && l.z < 3.7; }
  rvVelAt(w) {
    const v = this.rv.body.linvel(), a = this.rv.body.angvel(), p = this.rv.pos;
    const x = w.x - p.x, y = w.y - p.y, z = w.z - p.z;
    return { x: v.x + a.y * z - a.z * y, y: v.y + a.z * x - a.x * z, z: v.z + a.x * y - a.y * x };
  }
  /** Положение игрока в мире: ноги, глаза, направление взгляда. */
  pw(p) {
    const s = p.st, cp = Math.cos(s.pitch), sit = p.seat ? 0.75 : EYE;
    let pos = { x: s.x, y: s.y, z: s.z }, eye = { x: s.x, y: s.y + sit, z: s.z };
    let dir = { x: -Math.sin(s.yaw) * cp, y: Math.sin(s.pitch), z: -Math.cos(s.yaw) * cp };
    let flat = { x: -Math.sin(s.yaw), y: 0, z: -Math.cos(s.yaw) }, vel = { x: 0, y: 0, z: 0 };
    if (s.f) { pos = this.rvToWorld(pos); eye = this.rvToWorld(eye); dir = qRot(this.rv.rot, dir); flat = qRot(this.rv.rot, flat); vel = this.rvVelAt(pos); }
    return { pos, eye, dir, flat, vel };
  }
  worldYaw(p) { const f = this.pw(p).flat; return Math.atan2(-f.x, -f.z); }
  near(p, it, extra = 0) {
    const e = this.pw(p).eye, q = it.body.translation();
    return Math.hypot(e.x - q.x, e.y - q.y, e.z - q.z) < REACH + 1.1 + extra;
  }
  leaveSeat(p) {
    if (!p.seat) return;
    if (p.seat === 'driver' && this.rv.driver === p) { this.rv.driver = null; p.inp = { f: 0, s: 0, b: 0 }; }
    if (p.seat[0] === 'c' && p.seat !== 'c') { const it = this.items.get(+p.seat.slice(1)); if (it) it.seat = false; }
    p.seat = null; if (p.col) p.col.setEnabled(true);
    this.ev('seat', { s: null });
  }
  /** Лежит ли точка на столе: складном или внутри дома на колёсах. */
  onTable(w) {
    for (const t of this.items.values()) if (t.kind === 'table' && !t.held) {
      const q = t.body.translation(), l = qInvRot(t.body.rotation(), { x: w.x - q.x, y: w.y - q.y, z: w.z - q.z });
      if (Math.abs(l.x) < 0.8 && Math.abs(l.z) < 0.47 && l.y > 0.7 && l.y < 1.3) return true;
    }
    const l = this.worldToRv(w);
    return RV_BOXES.some((b) => (b.tag === 'dinette' || b.tag === 'counter' || b.tag === 'stove') && Math.abs(l.x - b.c[0]) < b.h[0] + 0.05 && Math.abs(l.z - b.c[2]) < b.h[2] + 0.05 && l.y > b.c[1] + b.h[1] - 0.05 && l.y < b.c[1] + b.h[1] + 0.5);
  }
  grillUnder(w) {
    for (const g of this.items.values()) if (g.kind === 'grill' && !g.held) {
      const q = g.body.translation(), l = qInvRot(g.body.rotation(), { x: w.x - q.x, y: w.y - q.y, z: w.z - q.z });
      if (Math.abs(l.x) < 0.52 && Math.abs(l.z) < 0.25 && l.y > 0.76 && l.y < 0.98) return g;
    }
    const s = burnerAt(this.worldToRv(w)); // плита в доме на колёсах работает так же, как мангал
    return s ? { stove: true, data: { lit: this.rv.st[s] } } : null;
  }
  makeRoomFor(kind, max) {
    const l = [...this.items.values()].filter((i) => i.kind === kind && !i.held && !i.worn);
    l.sort((a, b) => ((b.data.open && !b.data.left) ? 1 : 0) - ((a.data.open && !a.data.left) ? 1 : 0) || a.born - b.born);
    while (l.length >= max) this.del(l.shift());
  }

  // ---------- действия игрока ----------
  on_p(p, m) { // клиент сам двигает игрока и сообщает, где он
    const s = p.st, L = HALF - 2;
    s.f = m.f ? 1 : 0; s.x = clamp(num(m.x), -L, L); s.y = clamp(num(m.y), -30, 300); s.z = clamp(num(m.z), -L, L); s.yaw = num(m.yaw); s.pitch = clamp(num(m.pitch), -1.55, 1.55);
  }
  on_drive(p, m) { if (this.rv.driver === p) p.inp = { f: clamp(num(m.f), -1, 1), s: clamp(num(m.s), -1, 1), b: m.b ? 1 : 0 }; }
  on_horn(p) { if (this.rv.driver === p && this.time - this.rv.horn > 0.5) { this.rv.horn = this.time; this.ev('horn'); } }
  on_lights(p) { if (this.rv.driver === p) { this.rv.lights = !this.rv.lights; this.ev('click'); } }
  on_rv(p, m) { // двери, краны, свет, плита
    const k = String(m.k), U = Object.hasOwn(RV_USE, k) && RV_USE[k], st = this.rv.st; if (!U) return;
    const l = this.worldToRv(this.pw(p).eye), a = st[k] && U.aim1 ? U.aim1 : U.aim;
    if (Math.hypot(l.x - a[0], l.y - a[1], l.z - a[2]) > REACH + 1.2) return;
    st[k] = !st[k];
    if (this.rv.doors[k]) this.rv.doors[k].setEnabled(!st[k]);
    this.cast({ t: 'rvs', st: { ...st } }); this.ev('rv', { k, on: st[k] });
  }
  on_fridge(p, m) {
    const f = FRIDGE_ITEMS[Math.round(num(m.part, -1))], l = this.worldToRv(this.pw(p).eye);
    if (!f || p.hold || !this.rv.st.fridge || Math.hypot(l.x - 0.6, l.y - 1, l.z + 1.65) > REACH) return;
    this.makeRoomFor(f[0], f[0] === 'can' ? 40 : 24);
    const n = this.spawn(f[0], this.pw(p).eye, 0, f[0] === 'patty' ? { a: 0, b: 0 } : f[0] === 'can' ? { open: false, left: SIPS } : {});
    this.hold(p, n); this.ev('take', { k: f[0] });
  }
  on_water(p) { if (this.rv.st.tap && !p.hold && p.st.f && !(this.time - p.waterT < 1)) { p.waterT = this.time; this.ev('water'); } }
  on_flush(p) { if (p.st.f && !(this.time - this.flushT < 3)) { this.flushT = this.time; this.ev('flush'); } }
  on_sleep(p) {
    if (!RV_SEATS[p.seat]?.lie || this.time - this.sleepT < 15) return;
    this.sleepT = this.time; this.tod = [2, 0, 1][this.tod]; // закат, ночь, день и снова закат
    this.cast({ t: 'tod', v: this.tod }); this.ev('sleep', { v: this.tod });
  }
  on_tod(p, m) { this.tod = clamp(Math.round(num(m.v)), 0, 2); this.cast({ t: 'tod', v: this.tod }); }
  on_catch(p) { p.catchT = this.time; this.tryCatch(p); }
  on_take(p, m) {
    const it = this.items.get(m.id);
    if (!it || p.hold || it.held || it.worn || it.seat || !this.near(p, it, it.kind === 'ball' ? 0.6 : 0)) return;
    if (KINDS[it.kind].big && p.seat) return;
    if (it.kind === 'ball') this.ballTaken(p, it);
    this.hold(p, it);
    this.ev('take', { k: it.kind });
  }
  ballTaken(p, it) {
    if (it.rally && this.time - it.rally.t > 0.4) {
      this.rallyN = (this.rallyN || 0) + 1;
      this.ev('catch', { n: this.rallyN });
    }
    it.rally = null;
  }
  tryCatch(p) {
    if (p.hold || p.seat) return false;
    const w = this.pw(p);
    for (const it of this.items.values()) if (it.kind === 'ball' && !it.held && it.rally && this.time - it.rally.t > 0.4) {
      const q = it.body.translation(), v = it.body.linvel();
      const dx = q.x - w.pos.x, dy = q.y - (w.pos.y + 1), dz = q.z - w.pos.z, d = Math.hypot(dx, dy, dz);
      if (d < 1.9 && Math.hypot(v.x, v.y, v.z) > 1.5) { this.ballTaken(p, it); this.hold(p, it); this.ev('take', { k: 'ball' }); p.catchT = -9; return true; }
    }
    return false;
  }
  on_drop(p) { this.dropHeld(p); }
  on_place(p, m) {
    const it = p.hold; if (!it) return;
    let pos = { x: num(m.x), y: num(m.y), z: num(m.z) }, yaw = num(m.yaw), rot, vel;
    if (m.f) { pos = this.rvToWorld(pos); vel = this.rvVelAt(pos); rot = qMul(this.rv.rot, qYaw(yaw)); }
    else rot = qYaw(yaw);
    const e = this.pw(p).eye;
    if (Math.hypot(pos.x - e.x, pos.y - e.y, pos.z - e.z) > REACH + 1) return;
    pos.y = Math.max(pos.y, heightAt(pos.x, pos.z) - 0.02);
    const up = KINDS[it.kind].base + 0.012;
    p.hold = null;
    if (m.f) { const u = qRot(this.rv.rot, { x: 0, y: up, z: 0 }); pos.x += u.x; pos.y += u.y; pos.z += u.z; } else pos.y += up;
    this.release(it, pos, yaw, vel, null, rot);
    if (it.kind === 'patty' && this.grillUnder(pos)?.data.lit) this.ev('sizzle', { p: [r3(pos.x), r3(pos.y), r3(pos.z)] });
    else this.ev('put', { k: it.kind });
  }
  on_throw(p, m) {
    const it = p.hold; if (!it) return;
    const K = KINDS[it.kind], w = this.pw(p), pow = clamp(num(m.pow), 0, 1), pv = m.v || [];
    const top = it.kind === 'ball' ? 12.5 : K.big ? 6.5 : 15, sp = 2 + (top - 2) * pow;
    let up = { x: 0, y: 1, z: 0 };
    if (p.st.f) up = qRot(this.rv.rot, up);
    const own = { x: clamp(num(pv[0]), -9, 9), y: clamp(num(pv[1]), -9, 9), z: clamp(num(pv[2]), -9, 9) };
    const base = p.st.f ? w.vel : own;
    const lift = 0.12 * sp;
    const vel = { x: w.dir.x * sp + up.x * lift + base.x, y: w.dir.y * sp + up.y * lift + base.y * 0.5, z: w.dir.z * sp + up.z * lift + base.z };
    const pos = this.freeSpot(w, K.big ? 0.8 : 0.5, it.kind === 'ball' ? -0.15 : K.big ? -0.8 : -0.1, it, w.dir);
    p.hold = null;
    const side = { x: -w.flat.z, z: w.flat.x };
    const spin = it.kind === 'ball' ? -sp * 0.6 : K.big ? -1.5 : -6;
    this.release(it, pos, this.worldYaw(p), vel, { x: side.x * spin, y: K.big ? 0 : 2, z: side.z * spin });
    it.thrownT = this.time;
    if (it.kind === 'ball') it.rally = { t: this.time };
    this.ev('throw', { k: it.kind, pow });
  }
  on_use(p) {
    const it = p.hold; if (!it) return;
    if (p.useT && this.time - p.useT < 0.35) return;
    p.useT = this.time;
    const d = it.data;
    if (it.kind === 'can' || it.kind === 'bottle') {
      if (!d.open) { d.open = true; d.left = SIPS; this.ev('open', { k: it.kind }); this.sync(it); }
      else if (d.left > 0) { d.left--; this.ev('sip', { k: it.kind, left: d.left }); this.sync(it); }
      else this.tell('Empty. Hold and release the right mouse button to toss it');
    } else if (it.kind === 'burger') {
      if (!d.closed) return this.tell('Put the top bun on first, on a table');
      const q = burgerQuality(d), name = burgerName(d);
      d.bites = (d.bites || 0) + 1;
      const done = d.bites >= BITES;
      this.ev('bite', { done, q, name, n: d.layers.length });
      if (done) this.del(it); else this.sync(it);
    } else if (it.kind === 'cheese' || it.kind === 'bun') { this.ev('bite', { done: true, k: it.kind }); this.del(it); }
    else if (it.kind === 'patty') this.tell('Cook the patty on the grill, then build a burger');
  }
  on_act(p, m) {
    const it = this.items.get(m.id);
    if (!it || it.held || it.worn || !this.near(p, it)) return;
    const h = p.hold, K = KINDS[it.kind];
    if (it.kind === 'grill') { it.data.lit = !it.data.lit; this.sync(it); this.ev(it.data.lit ? 'ignite' : 'douse', { i: it.id }); return; }
    if (it.kind === 'cooler') {
      if (h) { if (INGREDIENTS.includes(h.kind) && !(h.kind === 'patty' && (h.data.a > 0.05 || h.data.b > 0.05))) { this.del(h); this.ev('put', { k: 'cheese' }); } return; }
      const kind = INGREDIENTS[clamp(Math.round(num(m.part)), 0, 2)];
      this.makeRoomFor(kind, 24);
      const n = this.spawn(kind, this.pw(p).eye, 0, kind === 'patty' ? { a: 0, b: 0 } : {});
      this.hold(p, n); this.ev('take', { k: kind }); return;
    }
    if (K.gives) {
      if (h) {
        if (h.kind === K.gives && !h.data.open && it.data.n < K.cap) { this.del(h); it.data.n++; this.sync(it); this.ev('put', { k: h.kind }); }
        return;
      }
      if (it.data.n <= 0) return;
      it.data.n--; if (!it.data.n) it.emptyT = this.time;
      this.makeRoomFor(K.gives, 40);
      const n = this.spawn(K.gives, this.pw(p).eye, 0, { open: false, left: SIPS });
      this.hold(p, n); this.sync(it); this.ev('take', { k: K.gives }); return;
    }
    if (it.kind === 'patty' && !h) {
      const q = it.body.translation();
      if (!this.grillUnder(q)) return;
      if (it.flipT && this.time - it.flipT < 0.7) return;
      it.flipT = this.time; const inRv = !!this.grillUnder(q).stove, l = inRv ? this.worldToRv(q) : q, r = it.body.rotation(), v = this.rv.rot;
      it.flip = { t: 0, inRv, from: inRv ? qMul({ x: -v.x, y: -v.y, z: -v.z, w: v.w }, r) : r, y: l.y, x: l.x, z: l.z, yaw: inRv ? p.st.yaw : this.worldYaw(p) };
      this.ev('flip', { p: [r3(q.x), r3(q.y), r3(q.z)] }); return;
    }
    if ((it.kind === 'bun' || it.kind === 'burger') && !it.data.closed) {
      if (!this.onTable(it.body.translation())) return this.tell('Burgers are built on a table: put the bun on one');
      const layers = it.data.layers || [];
      if (h && (h.kind === 'patty' || h.kind === 'cheese')) {
        if (layers.length >= MAX_LAYERS) return this.tell('Nobody can bite any higher. Put the top bun on');
        layers.push(h.kind === 'patty' ? { k: 'patty', a: h.data.a, b: h.data.b } : { k: 'cheese' });
        this.del(h);
        this.upright(it); this.setKind(it, 'burger', { layers, closed: false });
        this.ev('stack'); return;
      }
      if (!h && it.kind === 'burger') {
        if (!layers.some((l) => l.k === 'patty')) return this.tell('It needs at least one patty');
        this.upright(it); this.setKind(it, 'burger', { layers, closed: true });
        this.ev('burger', { name: burgerName(it.data), q: burgerQuality(it.data) });
      }
    }
  }
  upright(it) {
    const q = it.body.rotation(), f = qRot(q, { x: 0, y: 0, z: 1 });
    it.body.setRotation(qYaw(Math.atan2(f.x, f.z)), true);
    const p = it.body.translation(); it.body.setTranslation({ x: p.x, y: p.y + 0.004, z: p.z }, true);
  }
  on_sit(p, m) {
    if (p.seat) this.leaveSeat(p);
    const s = String(m.s).slice(0, 12);
    if (p.hold && KINDS[p.hold.kind].big) this.dropHeld(p);
    if (RV_SEATS[s]) {
      p.seat = s; if (s === 'driver') this.rv.driver = p;
    } else if (s[0] === 'c') {
      const it = this.items.get(+s.slice(1));
      if (!it || it.kind !== 'chair' || it.held || it.seat || !this.near(p, it)) return;
      it.seat = true; p.seat = s;
    } else return;
    p.col.setEnabled(false);
    this.ev('seat', { s: p.seat });
  }
  on_stand(p) { this.leaveSeat(p); }
  on_wear(p) {
    if (p.wear) {
      const it = p.wear;
      if (p.hold) { p.wear = null; it.worn = false; const w = this.pw(p); this.release(it, this.freeSpot(w, 0.6, -0.5, it), this.worldYaw(p), w.vel); }
      else { p.wear = null; it.worn = false; it.held = true; p.hold = it; this.sync(it); }
      this.ev('cloth');
    } else if (p.hold?.kind === 'coat') {
      const it = p.hold; p.hold = null; it.held = false; it.worn = true; p.wear = it; this.sync(it); this.ev('cloth');
    }
  }
  on_trick(p, m) {
    const n = clamp(Math.round(num(m.n)), 0, TRICKS.length - 1);
    if (p.seat || !(p.hold?.kind === 'coat' || (n === 4 && p.wear))) return;
    if (n === 4 && !p.wear) this.on_wear(p);
    if (p.trT && this.time - p.trT < TRICKS[p.trN].dur - 0.25) return;
    const chain = p.trT && this.time - p.trT < TRICKS[p.trN].dur + 1.6;
    if (!chain) { p.combo = 0; p.comboPts = 0; p.used = []; }
    const fresh = !p.used.includes(n);
    p.used.push(n); p.combo++;
    p.comboPts += Math.round(TRICKS[n].pts * (fresh ? 1 + 0.5 * (p.combo - 1) : 0.4));
    p.trT = this.time; p.trN = n;
    this.ev('trick', { n, combo: p.combo, pts: p.comboPts });
  }
  on_emote(p, m) { this.ev('emote', { n: clamp(Math.round(num(m.n)), 0, 3) }); }
  on_recover(p) {
    const q = this.rv.body.translation(), e = this.pw(p).pos;
    if (Math.hypot(q.x - e.x, q.y - e.y, q.z - e.z) > 12) return;
    if (this.recT && this.time - this.recT < 3) return;
    this.recT = this.time;
    const n = nearestRoad(q.x, q.z);
    this.moveRV({ x: n.x, y: n.h + RV.stand + 0.35, z: n.z }, n.yaw);
    this.ev('recover');
  }
  moveRV(pos, yaw) {
    const cargo = [];
    for (const it of this.items.values()) if (!it.held && !it.worn && this.rvAboard(it.body.translation())) cargo.push([it, this.worldToRv(it.body.translation()), it.body.rotation()]);
    const old = this.rv.rot, b = this.rv.body;
    b.setTranslation(pos, true); b.setRotation(qYaw(yaw), true); b.setLinvel({ x: 0, y: 0, z: 0 }, true); b.setAngvel({ x: 0, y: 0, z: 0 }, true);
    this.rv.pos = b.translation(); this.rv.rot = b.rotation();
    const inv = { x: -old.x, y: -old.y, z: -old.z, w: old.w };
    for (const [it, l, r] of cargo) {
      it.body.setTranslation(this.rvToWorld(l), true); it.body.setRotation(qMul(this.rv.rot, qMul(inv, r)), true);
      it.body.setLinvel({ x: 0, y: 0, z: 0 }, true); it.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
    }
    this.jump = true;
  }
  on_reset(p) {
    if (p.seat?.[0] === 'c') this.leaveSeat(p);
    for (const it of [...this.items.values()]) this.del(it);
    if (!p.st.f && !this.rvAboard(this.pw(p).pos))
      this.moveRV({ x: RV_SPAWN.x, y: heightAt(RV_SPAWN.x, RV_SPAWN.z) + RV.stand + 0.1, z: RV_SPAWN.z }, RV_SPAWN.yaw);
    for (const s of spawnList()) this.spawn(s.kind, s, s.yaw, s.data);
    this.ev('reset');
  }

  fullState() {
    const s = this.p.st;
    return { t: 'state', ts: this.time, tod: this.tod, rvs: { ...this.rv.st }, items: [...this.items.values()].map((i) => this.pub(i)), rv: this.rvPub(), me: [s.x, s.y, s.z] };
  }
  rvPub() {
    const { body, v, steer, speed, lights, brake, driver, stall } = this.rv, p = body.translation(), q = body.rotation();
    return [p.x, p.y, p.z, q.x, q.y, q.z, q.w, steer, speed, (lights ? 1 : 0) | (brake ? 2 : 0) | (driver ? 4 : 0) | (stall ? 8 : 0),
      ...[0, 1, 2, 3].map((i) => v.wheelSuspensionLength(i) ?? RV.rest), driver ? driver.inp.f : 0];
  }

  // ---------- шаг симуляции ----------
  stepRV() {
    const rv = this.rv, b = rv.body, v = rv.v;
    const fwd = qRot(b.rotation(), { x: 0, y: 0, z: 1 }), lv = b.linvel();
    const sp = rv.speed = lv.x * fwd.x + lv.y * fwd.y + lv.z * fwd.z;
    const d = rv.driver, i = d ? d.inp : { f: 0, s: 0, b: 1 };
    const pos = b.translation(), sub = clamp((WATER - (pos.y - 0.3)) / 1.6, 0, 1);
    rv.stall = pos.y < WATER - 0.5;
    let f = 0, br = 0;
    if (i.b) br = 60;
    else if (i.f > 0) { if (sp < -0.6) br = 55; else f = i.f * 4300 * clamp(1.15 - sp / 19, 0, 1); }
    else if (i.f < 0) { if (sp > 0.6) br = 55; else f = i.f * 3000 * clamp(1.1 + sp / 7, 0, 1); }
    else br = Math.abs(sp) < 0.8 ? 60 : 5; // без газа почти остановились — держим, чтобы не катиться со склона
    if (rv.stall) f *= 0.15;
    rv.brake = d && (i.b || br > 50) ? 1 : 0;
    if (f || Math.abs(i.s) > 0.01) b.wakeUp();
    const maxS = 0.62 / (1 + Math.max(0, Math.abs(sp) - 3) * 0.13);
    rv.steer += clamp(-i.s * maxS - rv.steer, -1.8 * DT, 1.8 * DT);
    for (let w = 0; w < 4; w++) {
      v.setWheelEngineForce(w, f); v.setWheelBrake(w, br);
      v.setWheelFrictionSlip(w, i.b && d && w > 1 ? 1.1 : 2.4);
      if (w < 2) v.setWheelSteering(w, rv.steer);
    }
    v.updateVehicle(DT, 6); // только неподвижные тела
    if (sub > 0) {
      b.setLinearDamping(0.03 + sub * 1.6); b.setAngularDamping(0.6 + sub * 2);
      b.applyImpulse({ x: 0, y: RV.mass * GRAV * 0.45 * sub * DT, z: 0 }, false);
    } else { b.setLinearDamping(0.03); b.setAngularDamping(0.6); }
  }
  step() {
    this.tick++; this.time += DT;
    const p = this.p, w = this.pw(p).pos, t = { x: w.x, y: w.y + PLAYER_H / 2 + 0.03, z: w.z }, c = p.body.translation();
    if (Math.hypot(t.x - c.x, t.y - c.y, t.z - c.z) > 1.5) p.body.setTranslation(t, true);
    p.body.setNextKinematicTranslation(t);
    if (this.time - p.catchT < 0.45) this.tryCatch(p);
    this.stepRV();
    for (const it of this.items.values()) {
      if (!it.body.isEnabled()) continue;
      const b = it.body;
      if (it.flip) this.stepFlip(it);
      if (b.isSleeping()) { it.pv = null; continue; }
      const q = b.translation(), K = KINDS[it.kind], hgt = K.big ? 0.45 : 0.12;
      it.pv = b.linvel();
      const bottom = q.y - K.base;
      if (bottom < WATER + 0.05 && heightAt(q.x, q.z) < WATER - 0.05 && !this.rvInside(q)) {
        const sub = clamp((WATER + 0.03 * Math.sin(this.time * 1.7 + it.id) - bottom) / hgt, 0, 1);
        const m = b.mass(), v = it.pv;
        b.applyImpulse({ x: -v.x * m * 1.5 * sub * DT, y: m * (GRAV * K.float - v.y * 4) * sub * DT, z: -v.z * m * 1.5 * sub * DT }, true);
        const a = b.angvel(); b.setAngvel({ x: a.x * 0.97, y: a.y * 0.98, z: a.z * 0.97 }, false);
        if (!it.wet && it.pv.y < -1.5) this.ev('splash', { p: [r3(q.x), 0, r3(q.z)], s: K.mass > 3 ? 1 : 0.4 });
        it.wet = true;
      } else it.wet = false;
    }
    this.world.step();
    this.rv.pos = this.rv.body.translation(); this.rv.rot = this.rv.body.rotation();
    this.checkHits();
    if (this.tick % 12 === 0) this.slow(12 * DT);
    this.snapshot();
  }
  stepFlip(it) {
    const f = it.flip, T = 0.45; f.t += DT;
    const k = Math.min(1, f.t / T), a = Math.PI * k, ax = { x: Math.cos(f.yaw), z: -Math.sin(f.yaw) };
    const r = { x: ax.x * Math.sin(a / 2), y: 0, z: ax.z * Math.sin(a / 2), w: Math.cos(a / 2) };
    const pos = { x: f.x, y: f.y + 0.004 + 0.42 * 4 * k * (1 - k), z: f.z }, rot = qMul(r, f.from), w = f.inRv ? this.rvToWorld(pos) : pos;
    it.body.setTranslation(w, true); it.body.setRotation(f.inRv ? qMul(this.rv.rot, rot) : rot, true);
    it.body.setLinvel(f.inRv ? this.rvVelAt(w) : { x: 0, y: 0, z: 0 }, true); it.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
    if (k >= 1) it.flip = null;
  }
  checkHits() {
    for (const it of this.items.values()) {
      const v = it.pv;
      if (!v || !it.body.isEnabled()) continue;
      const q = it.body.translation(), ball = it.kind === 'ball';
      if (ball && it.rally && q.y - 0.33 < heightAt(q.x, q.z) + 0.06) {
        it.rally = null; if (this.rallyN) { this.ev('rallyEnd', { n: this.rallyN }); this.rallyN = 0; }
      }
      const nv = it.body.linvel(), dv = Math.hypot(nv.x - v.x, nv.y - v.y, nv.z - v.z);
      if (dv > 1.6 && (!it.sndT || this.time - it.sndT > 0.15)) {
        it.sndT = this.time;
        this.ev('hit', { k: it.kind, p: [r3(q.x), r3(q.y), r3(q.z)], s: Math.min(1, dv / 9) });
      }
      const sp = Math.hypot(v.x, v.y, v.z);
      if (sp < 2.6) continue;
      const p = this.p;
      if (p.seat || this.time - p.knockT < 0.7 || this.time - it.thrownT < 0.6) continue;
      const w = this.pw(p), r = ball ? 0.33 : 0.12;
      const cy = clamp(q.y, w.pos.y + 0.25, w.pos.y + PLAYER_H - 0.2);
      const dx = w.pos.x - q.x, dy = cy - q.y, dz = w.pos.z - q.z;
      if (Math.hypot(dx, dy, dz) > r + PLAYER_R + 0.12) continue;
      const pv = p.st.f ? w.vel : { x: 0, y: 0, z: 0 };
      const rv = { x: v.x - pv.x, y: v.y - pv.y, z: v.z - pv.z }, rs = Math.hypot(rv.x, rv.y, rv.z);
      if (rs < 3 || rv.x * dx + rv.z * dz < 0) continue;
      p.knockT = this.time;
      const m = KINDS[it.kind].mass, k = clamp(m / 16, 0, 1);
      if (k > 0.2) { this.ev('knock', { k: it.kind, v: [r3(rv.x * 0.75 * k), r3(2 + rs * 0.22 * k), r3(rv.z * 0.75 * k)], down: rs * k > 5 }); if (p.hold && rs * k > 5) this.dropHeld(p); }
      else this.ev('bonk', { k: it.kind });
    }
  }
  /** Пять раз в секунду: жарка, потерянные вещи, пополнение пива. */
  slow(dt) {
    for (const it of [...this.items.values()]) {
      if (it.held || it.worn || it.data.hung) continue;
      const q = it.body.translation();
      if (it.kind === 'patty' && !it.flip) {
        const g = this.grillUnder(q);
        it.on = !!(g && g.data.lit);
        if (it.on) {
          const up = qRot(it.body.rotation(), { x: 0, y: 1, z: 0 }).y, s = up > 0 ? 'b' : 'a'; // жарится нижняя сторона
          const before = it.data[s];
          it.data[s] = Math.min(COOK.max, it.data[s] + COOK.rate * dt);
          if (Math.floor(before * 25) !== Math.floor(it.data[s] * 25)) this.sync(it);
        }
      }
      if (KINDS[it.kind].gives && !it.data.n && this.time - (it.emptyT || 0) > 60) {
        it.data.n = KINDS[it.kind].cap; this.sync(it);
        if (!it.seat) this.release(it, it.home, it.home.yaw);
      }
      if (it.kind === 'grill' && it.data.lit && q.y + 0.6 < WATER + 0.3 && heightAt(q.x, q.z) < -0.3) { it.data.lit = false; this.sync(it); }
      const g = heightAt(q.x, q.z);
      if (q.y < g - 0.25) { it.body.setTranslation({ x: q.x, y: g + 0.5, z: q.z }, true); it.body.setLinvel({ x: 0, y: 0, z: 0 }, true); }
      if (!Number.isFinite(q.x) || Math.abs(q.x) > HALF || Math.abs(q.z) > HALF || q.y < -25) {
        if (FOOD.has(it.kind) || it.kind === 'can' || it.kind === 'bottle') this.del(it);
        else this.release(it, it.home, it.home.yaw);
      }
    }
  }
  snapshot() {
    const its = [];
    for (const it of this.items.values()) {
      if (it.held || it.worn || it.data.hung) continue;
      const p = it.body.translation(), q = it.body.rotation(), s = it.sent;
      if (s && Math.abs(p.x - s[0]) + Math.abs(p.y - s[1]) + Math.abs(p.z - s[2]) < 0.0005 &&
        Math.abs(q.x * s[3] + q.y * s[4] + q.z * s[5] + q.w * s[6]) > 0.999999) continue;
      const a = [p.x, p.y, p.z, q.x, q.y, q.z, q.w];
      it.sent = a; its.push([it.id, ...a]);
    }
    const m = { t: 's', ts: this.time, rv: this.rvPub(), i: its };
    if (this.jump) { m.j = 1; this.jump = false; }
    this.cast(m);
  }
}
