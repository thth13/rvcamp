import * as THREE from 'three';
import { coatTex, COATS } from './models.js';
import { clamp, lerp, smooth } from './game/world.js';

const W = 11, H = 13, LEN = 1.12;
const halfW = (v) => (v < 0.36 ? lerp(0.25, 0.19, v / 0.36) : lerp(0.19, 0.5, Math.pow((v - 0.36) / 0.64, 0.85)));

/**
 * Черкеска в руках: сетка с проверлетом. Трюк задаёт форму-цель, физика добавляет запаздывание и складки.
 * Координаты — в системе родителя игрока (мир или дом на колёсах).
 */
export class CoatCloth {
  constructor(v) {
    this.n = W * H; this.p = new Float32Array(this.n * 3); this.o = new Float32Array(this.n * 3); this.links = []; this.fresh = true;
    const rest = [], uv = [], idx = [];
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { const u = i / (W - 1), w = j / (H - 1); rest.push([(u * 2 - 1) * halfW(w), -w * LEN]); uv.push(u, 1 - w); }
    const L = (a, b, k) => this.links.push([a, b, Math.hypot(rest[a][0] - rest[b][0], rest[a][1] - rest[b][1]), k]);
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
      const a = j * W + i;
      if (i + 1 < W) L(a, a + 1, 1); if (j + 1 < H) L(a, a + W, 1);
      if (i + 1 < W && j + 1 < H) { L(a, a + W + 1, 0.6); L(a + 1, a + W, 0.6); idx.push(a, a + W, a + 1, a + 1, a + W, a + W + 1); }
      if (i + 2 < W) L(a, a + 2, 0.12); if (j + 2 < H) L(a, a + 2 * W, 0.2);
    }
    this.rest = rest;
    const g = this.geo = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(this.p, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
    const mat = new THREE.MeshStandardMaterial({ map: coatTex(v), side: THREE.DoubleSide, roughness: 0.88 });
    this.mesh = new THREE.Mesh(g, mat); this.mesh.castShadow = this.mesh.receiveShadow = true; this.mesh.frustumCulled = false;
    // рукава — две свободные ленты
    this.sl = [0, 1].map(() => { const m = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.085, 0.52, 9, 5, true).translate(0, -0.26, 0), new THREE.MeshStandardMaterial({ color: COATS[v].cloth, side: THREE.DoubleSide, roughness: 0.9 })); m.castShadow = true; m.frustumCulled = false; this.mesh.add(m); return { m, d: new THREE.Vector3(0, -1, 0), v: new THREE.Vector3() }; });
    this.t = 0;
  }
  /** pose: { P: точка хвата, A: ось воротника, D: куда «вниз» смотрит полотно, k: жёсткость следования форме, curl, wave } */
  step(dt, pose, wind = 0.6) {
    const { p, o, rest, links } = this; dt = Math.min(dt, 1 / 30); this.t += dt;
    const { P, A, D } = pose, N = new THREE.Vector3().crossVectors(A, D).normalize(), k = pose.k || 0, tw = pose.lag || 0, ax = pose.spin;
    const q = new THREE.Quaternion(), d = new THREE.Vector3(), a = new THREE.Vector3(), t = new THREE.Vector3(), nn = new THREE.Vector3();
    const sub = 2, h = dt / sub;
    for (let s = 0; s < sub; s++) {
      for (let j = 0; j < H; j++) {
        const v = j / (H - 1);
        d.copy(D); a.copy(A); nn.copy(N);
        if (ax) { q.setFromAxisAngle(ax, -tw * v * v); d.applyQuaternion(q); a.applyQuaternion(q); nn.applyQuaternion(q); }
        for (let i = 0; i < W; i++) {
          const m = j * W + i, b = m * 3, r = rest[m], pin = j === 0 && Math.abs(i - (W - 1) / 2) < 2.1;
          const wv = (pose.wave || 0) * v * Math.sin(v * 7 + i * 0.9 - this.t * 13), fold = Math.sin(i * 1.9) * 0.035 * v;
          t.copy(P).addScaledVector(a, r[0]).addScaledVector(d, -r[1]).addScaledVector(nn, wv + fold);
          if (pin || this.fresh) { p[b] = t.x; p[b + 1] = t.y; p[b + 2] = t.z; if (this.fresh) { o[b] = t.x; o[b + 1] = t.y; o[b + 2] = t.z; } else { o[b] = t.x; o[b + 1] = t.y; o[b + 2] = t.z; } continue; }
          const damp = 0.985; let vx = (p[b] - o[b]) * damp, vy = (p[b + 1] - o[b + 1]) * damp, vz = (p[b + 2] - o[b + 2]) * damp;
          o[b] = p[b]; o[b + 1] = p[b + 1]; o[b + 2] = p[b + 2];
          const w = Math.sin(this.t * 2.1 + i * 0.7 + j * 0.4) * wind;
          p[b] += vx + w * h * h; p[b + 1] += vy - 9.8 * h * h; p[b + 2] += vz + w * 0.7 * h * h;
          if (k) { const e = 1 - Math.pow(1 - k, h * 60); p[b] += (t.x - p[b]) * e; p[b + 1] += (t.y - p[b + 1]) * e; p[b + 2] += (t.z - p[b + 2]) * e; }
          if (pose.floor !== undefined && p[b + 1] < pose.floor + 0.02) { p[b + 1] = pose.floor + 0.02; o[b] = p[b]; o[b + 2] = p[b + 2]; }
          if (pose.body && !k) { const dx = p[b] - pose.body.x, dz = p[b + 2] - pose.body.z, l = Math.hypot(dx, dz); if (l < 0.25 && l > 1e-4) { p[b] = pose.body.x + (dx / l) * 0.25; p[b + 2] = pose.body.z + (dz / l) * 0.25; } }
        }
      }
      this.fresh = false;
      for (let it = 0; it < 7; it++) for (const [x, y, len, st] of links) {
        const i = x * 3, j = y * 3; let dx = p[j] - p[i], dy = p[j + 1] - p[i + 1], dz = p[j + 2] - p[i + 2]; const l = Math.hypot(dx, dy, dz) || 1e-6;
        const pi = x < W && Math.abs(x - (W - 1) / 2) < 2.1, pj = y < W && Math.abs(y - (W - 1) / 2) < 2.1, f = ((l - len) / l) * st * (pi || pj ? 1 : 0.5);
        dx *= f; dy *= f; dz *= f; if (!pi) { p[i] += dx; p[i + 1] += dy; p[i + 2] += dz; } if (!pj) { p[j] -= dx; p[j + 1] -= dy; p[j + 2] -= dz; }
      }
    }
    this.geo.attributes.position.needsUpdate = true; this.geo.computeVertexNormals();
    this.sl.forEach((s, i) => { // рукав — маятник, привязанный к плечу
      const c = (W + (i ? W - 1 : 0)) * 3, c2 = (W * 5 + (i ? W - 1 : 0)) * 3, root = t.set(p[c], p[c + 1], p[c + 2]);
      const goal = new THREE.Vector3(p[c2] - p[c], p[c2 + 1] - p[c + 1], p[c2 + 2] - p[c + 2]).normalize().addScaledVector(A, i ? 0.35 : -0.35).addScaledVector(N, 0.25).normalize();
      s.v.addScaledVector(goal.sub(s.d), dt * 90).multiplyScalar(Math.exp(-dt * 7)); s.d.addScaledVector(s.v, dt).normalize();
      s.m.position.copy(root); s.m.quaternion.setFromUnitVectors(DOWN, s.d);
    });
  }
  dispose() { this.mesh.removeFromParent(); this.geo.dispose(); this.mesh.material.dispose(); }
}
const DOWN = new THREE.Vector3(0, -1, 0), X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0);
const TAU = Math.PI * 2;

/**
 * Хореография трюков. Всё в системе игрока: он смотрит в -Z, ноги в нуле.
 * Возвращает: hand (правая), left (левая), pose для ткани, yaw — доворот корпуса, hop — подскок.
 */
export function trickPose(n, t, dur) {
  const k = clamp(t / dur, 0, 1), inn = smooth(0, 0.12, k), out = 1 - smooth(0.88, 1, k), e = inn * out;
  const r = { yaw: 0, hop: 0, e, lean: 0 };
  if (n === 0) { // вертолёт над головой
    const a = t * TAU * 1.9, P = new THREE.Vector3(0.1 + Math.cos(a) * 0.09, lerp(1.35, 2.12, e), -0.12 + Math.sin(a) * 0.09);
    const D = new THREE.Vector3(Math.cos(a), lerp(-1, -0.1 + 0.08 * Math.sin(t * 5), e), Math.sin(a)).normalize();
    const A = new THREE.Vector3().crossVectors(D, Y).normalize().lerp(Y, 0.18).normalize();
    r.hand = P.clone(); r.pose = { P, D, A, k: 0.32 * e, lag: 0.9, spin: new THREE.Vector3(0, -1, 0), wave: 0.07 }; r.yaw = Math.sin(t * 3) * 0.25; r.hop = Math.abs(Math.sin(t * 6)) * 0.03;
  } else if (n === 1) { // мельница восьмёркой по бокам
    const a = t * TAU * 1.75, sx = Math.sin(t * TAU * 0.875), P = new THREE.Vector3(0.12 + sx * 0.5, 1.28 + Math.cos(a) * 0.1, -0.42 + Math.sin(a) * 0.08);
    const D = new THREE.Vector3(sx * 0.12, Math.cos(a), Math.sin(a)).normalize(), A = new THREE.Vector3().crossVectors(X, D).normalize();
    r.hand = P.clone(); r.pose = { P, D, A, k: 0.3 * e, lag: 0.8, spin: X, wave: 0.06 }; r.yaw = -sx * 0.35; r.lean = 0.08;
  } else if (n === 2) { // подброс, оборот корпусом, подхват
    const f = smooth(0.18, 0.3, k), g = clamp((k - 0.2) / 0.62, 0, 1), air = k > 0.2 && k < 0.82, a = g * TAU * 2.5;
    const y = k <= 0.2 ? lerp(1.2, 0.95, smooth(0, 0.14, k)) + 0.75 * smooth(0.12, 0.2, k) : 1.7 + 1.75 * 4 * g * (1 - g) - 0.35 * smooth(0.8, 0.95, k);
    const P = new THREE.Vector3(0.12, y, -0.5 + 0.2 * f * (1 - smooth(0.8, 1, k)));
    const D = new THREE.Vector3(Math.sin(a), -Math.cos(a) * 0.5 - (air ? 0 : 0.8), Math.cos(a) * 0.8 * f).normalize(), A = new THREE.Vector3().crossVectors(D, new THREE.Vector3(0.2, 0.25, 1)).normalize();
    r.hand = air ? new THREE.Vector3(0.3, 1.75, -0.35) : P.clone(); r.left = air ? new THREE.Vector3(-0.35, 1.65, -0.35) : null; r.pose = { P, D, A, k: air ? 0.35 : 0.12, wave: 0.08 }; r.yaw = smooth(0.24, 0.72, k) * TAU; r.hop = Math.sin(clamp((k - 0.16) / 0.3, 0, 1) * Math.PI) * 0.22;
  } else if (n === 3) { // плащ тореадора вокруг тела
    const a = -Math.PI / 2 + smooth(0.02, 0.96, k) * TAU * 2, R = 0.55, P = new THREE.Vector3(Math.cos(a) * R, 1.22 + 0.12 * Math.sin(a * 0.5 + 1), Math.sin(a) * R);
    const back = new THREE.Vector3(Math.sin(a), 0, -Math.cos(a)), D = back.multiplyScalar(0.85).add(new THREE.Vector3(Math.cos(a) * 0.55, -0.62, Math.sin(a) * 0.55)).normalize(), A = new THREE.Vector3().crossVectors(D, new THREE.Vector3(Math.cos(a), 0.2, Math.sin(a))).normalize();
    r.hand = Math.sin(a) < 0.35 ? P.clone() : new THREE.Vector3(Math.sign(P.x || 1) * 0.42, 1.1, 0.15); r.left = P.x < 0 && Math.sin(a) < 0.35 ? P.clone() : null; if (r.left) r.hand = new THREE.Vector3(0.4, 1.45, 0.05);
    r.pose = { P, D, A, k: 0.24 * e, wave: 0.07 }; r.lean = -0.1; r.yaw = Math.sin(a) * 0.2;
  } else { // лезгинка: черкеска надета
    const s = Math.sign(Math.sin(t * TAU * 0.62)) || 1, b = Math.abs(Math.sin(t * TAU * 2.5)), sp = smooth(0.42, 0.85, k);
    r.hand = s > 0 ? new THREE.Vector3(0.72, 1.55, -0.1) : new THREE.Vector3(0.02, 1.3, -0.3); r.left = s > 0 ? new THREE.Vector3(-0.02, 1.3, -0.3) : new THREE.Vector3(-0.72, 1.55, -0.1);
    r.hop = b * 0.07; r.yaw = Math.sin(t * TAU * 0.62) * 0.3 * (1 - sp) + sp * TAU * 3; r.steps = t * TAU * 2.5; r.flare = 0.35 + 0.65 * smooth(0.4, 0.55, k) * (1 - smooth(0.88, 1, k)); r.dance = true;
  }
  return r;
}
