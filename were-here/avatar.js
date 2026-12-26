import * as THREE from 'three';
import { std, mesh, B, Cy } from './world.js';
import { COATS, coatTex, buildItem } from './models.js';
import { CoatCloth, trickPose } from './cloth.js';
import { TRICKS, KINDS } from './game/defs.js';
import { clamp, lerp, smooth, noise } from './game/world.js';

export const LOOKS = {
  outfit: [['#c8502b', '#33485c'], ['#2f7f86', '#5b4a3a'], ['#e0a83a', '#3a4a35'], ['#5b6e3a', '#6b5a48'], ['#7a3b5e', '#2f3440'], ['#3f6fae', '#8a7a5c']],
  hat: ['Cap', 'Beanie', 'Bucket hat', 'Headband', 'No hat'],
  skin: ['#f0c8a4', '#d9a074', '#a86f48', '#6e4428', '#f6d8be'],
  face: ['Plain', 'Mustache', 'Beard', 'Shades'],
};
const v3 = (x, y, z) => new THREE.Vector3(x, y, z);
const SH = 1.34, UP = 0.29, LO = 0.29, DOWN = v3(0, -1, 0);
const ghost = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false });

export class Avatar {
  constructor(look, id) {
    this.id = id; this.root = new THREE.Group(); this.body = new THREE.Group(); this.root.add(this.body);
    this.phase = 0; this.t = Math.random() * 9; this.fp = false; this.held = null; this.trick = null; this.worn = null; this.anim = {}; this.down = 0; this.spinV = 0; this.lastYaw = 0; this.flare = 0; this.emo = null;
    this.hR = v3(0.3, 0.95, -0.1); this.hL = v3(-0.3, 0.95, -0.1); this.sway = v3(0, 0, 0);
    this.setLook(look);
  }
  setLook(look) {
    const k = JSON.stringify(look); if (k === this.lk) return; this.lk = k; this.look = look;
    const held = this.held, worn = this.worn; this.worn = null; this.held = null; this.body.clear();
    const [sc, pc] = LOOKS.outfit[look[0] % LOOKS.outfit.length], shirt = this.mShirt = std(sc, { roughness: 0.9 }), pants = std(pc, { roughness: 0.95 }), skin = std(LOOKS.skin[look[2] % 5], { roughness: 0.7 }), dark = std('#241d1a'), boot = std('#4b3324', { roughness: 0.8 });
    const hips = this.hips = new THREE.Group(); hips.position.y = 0.84; this.body.add(hips);
    const torso = this.torso = new THREE.Group(); hips.add(torso);
    hips.add(mesh(new THREE.CapsuleGeometry(0.14, 0.09, 6, 14).rotateZ(Math.PI / 2), pants, 0, 0.0, 0, { s: [1, 1, 0.82] }));
    const chest = new THREE.LatheGeometry([[0.0, -0.02], [0.165, 0], [0.175, 0.14], [0.205, 0.34], [0.2, 0.46], [0.12, 0.545], [0.065, 0.57]].map((p) => new THREE.Vector2(...p)), 20);
    torso.add(mesh(chest, shirt, 0, 0.03, 0, { s: [1.05, 1, 0.74] }), mesh(Cy(0.06, 0.065, 0.1, 10), skin, 0, 0.62, 0));
    torso.add(mesh(Cy(0.168, 0.168, 0.045, 18), dark, 0, 0.04, 0, { s: [1.06, 1, 0.79] }), mesh(B(0.06, 0.045, 0.02), std('#d8a93a', { metalness: 0.6, roughness: 0.4 }), 0, 0.04, -0.135));
    // жилетка-рюкзак
    this.pack = new THREE.Group(); const pk = std(pc, { roughness: 1 }); this.pack.add(mesh(new THREE.CapsuleGeometry(0.13, 0.17, 5, 12), pk, 0, 0.32, 0.2, { s: [1.05, 1, 0.7] }), mesh(Cy(0.055, 0.055, 0.34, 12), std('#e0a83a'), 0, 0.53, 0.2, { r: [0, 0, Math.PI / 2] })); for (const s of [-1, 1]) this.pack.add(mesh(new THREE.TorusGeometry(0.155, 0.014, 6, 18, Math.PI), pk, s * 0.11, 0.36, 0.01, { r: [0, Math.PI / 2, 0], s: [1, 1.05, 1] })); torso.add(this.pack);
    const head = this.head = new THREE.Group(); head.position.y = 0.72; torso.add(head);
    head.add(mesh(new THREE.SphereGeometry(0.155, 24, 18), skin, 0, 0.03, 0, { s: [0.95, 1.1, 0.98] }), mesh(new THREE.SphereGeometry(0.03, 10, 8), skin, 0, 0.01, -0.157, { s: [0.9, 0.9, 1] }));
    for (const s of [-1, 1]) { head.add(mesh(new THREE.SphereGeometry(0.022, 10, 8), dark, s * 0.056, 0.05, -0.139, { s: [0.8, 1.2, 0.5], cast: false }), mesh(new THREE.SphereGeometry(0.032, 8, 8), skin, s * 0.147, 0.02, 0, { s: [0.5, 1, 0.8] })); const bw = mesh(B(0.055, 0.013, 0.015), dark, s * 0.056, 0.1, -0.142, { r: [0, 0, s * -0.12], cast: false }); head.add(bw); }
    const f = look[3] % 4;
    if (f === 1) for (const s of [-1, 1]) head.add(mesh(new THREE.CapsuleGeometry(0.016, 0.05, 4, 8), dark, s * 0.036, -0.03, -0.15, { r: [0, 0, s * 1.25] }));
    if (f === 2) head.add(mesh(new THREE.SphereGeometry(0.135, 18, 12, 0, 6.3, 1.5, 1.6), std('#5a3a22', { roughness: 1 }), 0, 0.0, -0.03, { s: [1.02, 1.2, 1.02] }), mesh(B(0.07, 0.012, 0.012), std('#8a4a3c'), 0, -0.045, -0.163, { cast: false }));
    if (f === 3) for (const s of [-1, 1]) head.add(mesh(new THREE.CircleGeometry(0.046, 18), std('#10151a', { roughness: 0.1, metalness: 0.3, side: THREE.DoubleSide }), s * 0.056, 0.05, -0.162, { cast: false }), mesh(B(0.012, 0.012, 0.14), dark, s * 0.135, 0.06, -0.09, { cast: false }));
    if (f !== 2) head.add(mesh(new THREE.TorusGeometry(0.03, 0.006, 6, 12, 2.4), std('#8a4a3c'), 0, -0.035, -0.143, { r: [0.2, 0, Math.PI + 0.37], cast: false }));
    const hair = std(['#3a2618', '#1d1614', '#a8742e', '#6b3a1e', '#2a2320'][look[2] % 5], { roughness: 1 }); head.add(mesh(new THREE.SphereGeometry(0.162, 20, 12, 0, 6.3, 0, 1.75), hair, 0, 0.05, 0.018, { s: [0.98, 1.05, 0.98], r: [0.35, 0, 0] }));
    this.hat = new THREE.Group(); head.add(this.hat); const h = look[1] % 5, hm = std(sc, { roughness: 0.95 }), hm2 = std(pc);
    if (h === 0) this.hat.add(mesh(new THREE.SphereGeometry(0.172, 20, 10, 0, 6.3, 0, 1.45), hm, 0, 0.07, 0.005), mesh(Cy(0.13, 0.13, 0.014, 20, false), hm2, 0, 0.09, -0.13, { s: [0.95, 1, 1], r: [0.14, 0, 0] }));
    if (h === 1) this.hat.add(mesh(new THREE.SphereGeometry(0.176, 20, 12, 0, 6.3, 0, 1.5), hm, 0, 0.075, 0.01, { s: [1, 1.2, 1] }), mesh(new THREE.TorusGeometry(0.165, 0.028, 8, 22), hm2, 0, 0.09, 0.01, { r: [Math.PI / 2, 0, 0] }), mesh(new THREE.IcosahedronGeometry(0.045, 1), hm2, 0, 0.3, 0.01));
    if (h === 2) this.hat.add(mesh(Cy(0.13, 0.172, 0.13, 20), std('#d9cba6', { roughness: 1 }), 0, 0.17, 0.005), mesh(Cy(0.172, 0.27, 0.06, 22), std('#d9cba6', { roughness: 1 }), 0, 0.085, 0.005), mesh(Cy(0.171, 0.174, 0.03, 20), hm, 0, 0.125, 0.005));
    if (h === 3) this.hat.add(mesh(new THREE.TorusGeometry(0.153, 0.022, 8, 24), hm, 0, 0.105, 0.005, { r: [Math.PI / 2 + 0.1, 0, 0], s: [1, 1, 1.4] }));
    const wool = new THREE.IcosahedronGeometry(0.2, 4), wp = wool.attributes.position; for (let i = 0; i < wp.count; i++) { const x = wp.getX(i), y = wp.getY(i), z = wp.getZ(i), q = 0.95 + 0.16 * noise(x * 40 + 50, y * 40 + z * 33 + 50); wp.setXYZ(i, x * q, clamp(y * 1.5, -0.13, 0.15) * q, z * q); } wool.computeVertexNormals();
    this.papakha = mesh(wool, std('#26211f', { roughness: 1 }), 0, 0.16, 0.01); this.papakha.visible = false; head.add(this.papakha);
    // ноги
    this.legs = [-1, 1].map((s) => { const th = new THREE.Group(), kn = new THREE.Group(); th.position.set(s * 0.095, -0.03, 0); th.add(mesh(new THREE.CapsuleGeometry(0.083, 0.27, 5, 12), pants, 0, -0.18, 0)); kn.position.y = -0.38; kn.add(mesh(new THREE.CapsuleGeometry(0.068, 0.26, 5, 12), pants, 0, -0.17, 0), mesh(Cy(0.08, 0.078, 0.14, 12), boot, 0, -0.32, 0), mesh(new THREE.CapsuleGeometry(0.066, 0.13, 5, 12).rotateX(Math.PI / 2), boot, 0, -0.37, -0.055, { s: [1, 0.75, 1] })); th.add(kn); hips.add(th); return { th, kn }; });
    // руки живут в отдельной группе вокруг глаз: в виде от первого лица она поворачивается за взглядом
    this.armRig = new THREE.Group(); this.armRig.position.y = 1.55; this.body.add(this.armRig);
    this.arms = [1, -1].map((s) => {
      const u = new THREE.Group(), l = new THREE.Group(), hnd = new THREE.Group(); u.position.set(s * 0.215, SH - 1.55, 0.01);
      u.add(mesh(new THREE.SphereGeometry(0.074, 12, 10), shirt), mesh(new THREE.CapsuleGeometry(0.062, UP - 0.06, 5, 12), shirt, 0, -UP / 2, 0)); l.position.y = -UP; l.add(mesh(new THREE.CapsuleGeometry(0.05, LO - 0.09, 5, 12), shirt, 0, -LO / 2 + 0.02, 0));
      hnd.position.y = -LO; const hm = mesh(new THREE.SphereGeometry(0.056, 12, 10), skin, 0, -0.01, 0, { s: [0.85, 1.1, 1] }); hnd.add(hm, mesh(new THREE.CapsuleGeometry(0.018, 0.035, 4, 8), skin, -s * 0.045, 0.0, -0.03, { r: [0.7, 0, 0] })); l.add(hnd); u.add(l); this.armRig.add(u); return { u, l, hnd, s };
    });
    this.hold = new THREE.Group(); this.armRig.add(this.hold);
    // надетая черкеска
    this.coat = new THREE.Group(); this.coat.visible = false; torso.add(this.coat); this.skN = 26; this.skM = 7; this.fpMeshes = [];
    if (held) this.setHeld(held); if (worn) this.setWorn(worn); this.setFP(this.fp, true);
  }
  setWorn(it) {
    if (this.worn === it) return; this.worn = it; this.coat.clear(); this.coat.visible = !!it; this.pack.visible = !it; this.papakha.visible = !!it; this.hat.visible = !it;
    if (!it) { this.mShirt.color.set(LOOKS.outfit[this.look[0] % 6][0]); this.setFP(this.fp, true); return; }
    const c = COATS[it.d.v]; this.mShirt.color.set(c.cloth);
    const tex = coatTex(it.d.v).clone(); tex.repeat.set(1, 0.4); tex.offset.set(0, 0.6); tex.needsUpdate = true;
    const g = new THREE.LatheGeometry([[0.178, 0.02], [0.186, 0.14], [0.218, 0.34], [0.213, 0.46], [0.13, 0.555]].map((p) => new THREE.Vector2(...p)), 28, Math.PI / 2 + Math.PI / 2, Math.PI * 2), uv = g.attributes.uv, ps = g.attributes.position;
    for (let i = 0; i < uv.count; i++) { const a = Math.atan2(ps.getX(i), -ps.getZ(i)); uv.setXY(i, 0.5 - a / 3.3, clamp(ps.getY(i) / 0.56, 0, 1)); }
    this.coat.add(mesh(g, new THREE.MeshStandardMaterial({ map: tex, roughness: 0.88, side: THREE.DoubleSide }), 0, 0.03, 0, { s: [1.05, 1, 0.76] }));
    const n = this.skN, m = this.skM, idx = []; for (let j = 0; j < m; j++) for (let i = 0; i < n; i++) { const a = j * (n + 1) + i; idx.push(a, a + n + 1, a + 1, a + 1, a + n + 1, a + n + 2); }
    this.sk = new THREE.BufferGeometry(); this.sk.setAttribute('position', new THREE.BufferAttribute(new Float32Array((n + 1) * (m + 1) * 3), 3)); this.sk.setIndex(idx); const col = new Float32Array((n + 1) * (m + 1) * 3), a = new THREE.Color(c.cloth), b = new THREE.Color(c.trim); for (let j = 0; j <= m; j++) for (let i = 0; i <= n; i++) { const k = j === m || i === 0 || i === n ? b : a; col.set([k.r, k.g, k.b], (j * (n + 1) + i) * 3); } this.sk.setAttribute('color', new THREE.BufferAttribute(col, 3));
    const sm = mesh(this.sk, new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.88 })); sm.frustumCulled = false; this.coat.add(sm); this.setFP(this.fp, true);
  }
  skirt(dt, move) {
    const p = this.sk.attributes.position, n = this.skN, m = this.skM, fl = this.flare;
    for (let j = 0; j <= m; j++) for (let i = 0; i <= n; i++) {
      const v = j / m, a = lerp(0.16, Math.PI * 2 - 0.16, i / n), up = fl * v, r = 0.18 + v * (0.12 + 0.02 * Math.cos(a * 7)) + up * 0.62, wv = Math.sin(a * 5 + this.t * 9) * 0.03 * up + Math.sin(a * 2 + this.t * 6) * 0.018 * v * (move + 0.3);
      p.setXYZ(j * (n + 1) + i, -Math.sin(a) * (r + wv), 0.05 - v * 0.55 * (1 - fl * 0.62 * v) + wv, -Math.cos(a) * (r + wv) * lerp(0.78, 1, v));
    }
    p.needsUpdate = true; this.sk.computeVertexNormals();
  }
  setHeld(it, obj) {
    if (this.heldObj) { this.heldObj.removeFromParent(); this.heldObj = null; }
    if (this.cloth && (!it || it.k !== 'coat')) { this.cloth.dispose(); this.cloth = null; }
    this.held = it; if (!it) return;
    if (it.k === 'coat') { if (!this.cloth) this.cloth = new CoatCloth(it.d.v); return; }
    const o = this.heldObj = obj || buildItem(it); o.position.set(0, 0, 0); o.quaternion.identity(); o.userData.fold?.(true); this.hold.add(o);
  }
  /** Первое лицо: тело невидимо, но тень отбрасывает. */
  setFP(on, force) {
    if (on === this.fp && !force) return; this.fp = on;
    this.hips.traverse((m) => { if (!m.isMesh) return; m.userData.mat ||= m.material; m.material = on ? ghost : m.userData.mat; });
  }
  startTrick(n) { this.trick = { n, t: 0, dur: TRICKS[n].dur }; if (this.cloth) this.cloth.fresh = false; }
  play(name, dur) { this.anim[name] = { t: 0, dur }; }
  k(name) { const a = this.anim[name]; return a ? a.t / a.dur : -1; }
  ik(arm, target, pole) {
    const s = arm.u.position, d = target.clone().sub(s); let L = d.length(); const M = UP + LO - 0.005; if (L > M) { d.multiplyScalar(M / L); L = M; } if (L < 0.12) { d.setLength(0.12); L = 0.12; }
    const dir = d.clone().normalize(), ca = clamp((UP * UP + L * L - LO * LO) / (2 * UP * L), -1, 1), a = Math.acos(ca);
    const pl = pole.clone().addScaledVector(dir, -pole.dot(dir)).normalize(), el = dir.clone().multiplyScalar(Math.cos(a) * UP).addScaledVector(pl, Math.sin(a) * UP);
    arm.u.quaternion.setFromUnitVectors(DOWN, el.clone().normalize());
    arm.l.quaternion.copy(arm.u.quaternion).invert().multiply(new THREE.Quaternion().setFromUnitVectors(DOWN, d.clone().sub(el).normalize()));
  }
  /**
   * s: { yaw, pitch, mv, swim, air, seat: null|'driver'|..., down, charge, drunk, moveYaw, steer }
   */
  update(dt, s) {
    this.t += dt; const t = this.t;
    for (const k in this.anim) { const a = this.anim[k]; a.t += dt; if (a.t > a.dur) delete this.anim[k]; }
    const mv = s.mv, run = smooth(3.6, 6, mv), H = this.hips, T = this.torso;
    this.phase += dt * (mv * 2.1 + (mv > 0.2 ? 2.2 : 0));
    const ph = this.phase, amp = clamp(mv / 3.2, 0, 1.25), dr = s.drunk || 0;
    let tr = null; if (this.trick) { this.trick.t += dt; if (this.trick.t >= this.trick.dur) this.trick = null; else tr = trickPose(this.trick.n, this.trick.t, this.trick.dur); }
    // падение
    this.down = clamp(this.down + (s.down ? dt * 4.5 : -dt * 2.2), 0, 1); const dn = this.down * this.down * (3 - 2 * this.down);
    this.body.rotation.set(dn * 1.5, tr ? tr.yaw : 0, dr * Math.sin(t * 1.7) * 0.12); this.body.position.set(0, dn * 0.16 + (tr ? tr.hop : 0), 0);
    let hy = 0.84 - Math.abs(Math.sin(ph)) * 0.035 * amp, lean = -0.05 * amp - run * 0.16 + (tr?.lean || 0);
    let pitchBody = 0; T.rotation.set(0, 0, 0);
    const legs = this.legs, L = (i, a, b, z = 0) => { legs[i].th.rotation.set(a, 0, z); legs[i].kn.rotation.x = b; };
    if (s.lie) { this.body.rotation.x = 1.5; this.body.position.y = 0.16; L(0, 0.05, -0.08, -0.04); L(1, 0.02, -0.05, 0.04); }
    else if (s.seat) { hy = 0.13; L(0, 1.45, -1.35, -0.1); L(1, 1.45, -1.35, 0.1); lean = 0.08; }
    else if (s.swim) { pitchBody = -0.95 * clamp(mv, 0.25, 1); hy = 0.95; for (const i of [0, 1]) L(i, Math.sin(t * 7 + i * Math.PI) * 0.45 + 0.1, -0.35); }
    else if (s.air) { L(0, 0.55, -0.9); L(1, -0.15, -0.6); }
    else if (tr?.dance) { const q = tr.steps; for (const i of [0, 1]) { const w = Math.sin(q + i * Math.PI); L(i, Math.max(0, w) * 0.75, -Math.max(0, w) * 1.2, (i ? 1 : -1) * 0.05); } hy += 0.02; }
    else for (const i of [0, 1]) { const w = Math.sin(ph + i * Math.PI) * (s.back ? -1 : 1), c = Math.cos(ph + i * Math.PI) * (s.back ? -1 : 1); L(i, w * 0.62 * amp, -(0.12 + Math.max(0, c) * (0.75 + run * 0.6)) * amp - 0.03, (i ? 1 : -1) * 0.025); }
    if (dn > 0) for (const i of [0, 1]) legs[i].th.rotation.x = lerp(legs[i].th.rotation.x, i ? 0.7 : 0.15, dn);
    H.position.y = hy; H.rotation.x = pitchBody; T.rotation.x = lean; T.rotation.y = Math.sin(ph) * 0.1 * amp; T.position.y = Math.sin(t * 1.9) * 0.004;
    this.head.rotation.set(clamp(s.pitch, -0.9, 0.9) * 0.8 - lean - pitchBody * 0.8, tr ? 0 : clamp(s.headYaw || 0, -1.2, 1.2), 0);
    // риг рук: высота плеч следует за корпусом
    const rig = this.armRig, dy = hy - 0.84; rig.position.y = 1.55 + dy; rig.position.z = s.swim && !this.fp ? -0.45 : 0;
    const pr = this.fp ? s.pitch : clamp(s.pitch, -0.7, 0.7) * (this.held || s.charge ? 0.55 : 0.15); rig.rotation.set(tr || s.swim || s.seat === 'driver' ? (this.fp ? s.pitch : 0) : pr, 0, 0);
    const Rg = v3(0.27, 0.92, 0), Lg = v3(-0.27, 0.92, 0), pR = v3(0.5, -0.6, 0.6), pL = v3(-0.5, -0.6, 0.6);
    const sw = Math.sin(ph) * amp; Rg.add(v3(0, Math.abs(sw) * 0.08 + run * 0.16, sw * 0.27 - 0.03)); Lg.add(v3(0, Math.abs(sw) * 0.08 + run * 0.16, -sw * 0.27 - 0.03));
    let hp = null, hr = null; const it = this.held, K = it && KINDS[it.k];
    const bob = v3(Math.cos(ph) * 0.008 * amp, -Math.abs(Math.sin(ph)) * 0.012 * amp, 0);
    if (K && it.k !== 'coat') {
      if (it.k === 'ball') { const c = s.charge || 0, th = this.k('throw'); hp = v3(0, lerp(1.1, 1.62, c), lerp(-0.5, -0.32, c)); if (this.fp) { hp.y = lerp(1.0, 1.24, c); hp.z = lerp(-0.62, -0.58, c); } Rg.copy(hp).add(v3(0.27, -0.12, 0.09)); Lg.copy(hp).add(v3(-0.27, -0.12, 0.09)); hr = [-(c * 0.5), 0, 0]; }
      else if (K.big) { const yy = { table: 0.62, grill: 0.42, cooler: 0.78, canpack: 0.98, crate: 0.88, chair: 0.62 }[it.k], hw = K.solid[0]; hp = v3(0, yy, -0.52 - K.solid[2] * 0.35); if (it.k === 'grill') hp.y = 0.35; const gy = it.k === 'table' ? 1.02 : it.k === 'grill' ? 1.08 : it.k === 'chair' ? 1.2 : yy + 0.12; if (this.fp) { hp.y -= 0.12; } Rg.set(Math.min(hw, 0.36), gy - (this.fp ? 0.12 : 0), -0.42); Lg.set(-Math.min(hw, 0.36), gy - (this.fp ? 0.12 : 0), -0.42); if (it.k === 'table') hr = [0, 0, 0]; }
      else {
        Rg.set(0.25, 1.27, -0.47); if (!this.fp) Rg.set(0.24, 1.12, -0.38);
        const sip = this.k('sip'), bite = this.k('bite'), open = this.k('open'); hr = [0, 0, 0];
        const drinkable = it.k === 'can' || it.k === 'bottle';
        if (sip >= 0) { const e = smooth(0, 0.22, sip) * (1 - smooth(0.78, 1, sip)); Rg.lerp(this.fp ? v3(0.09, 1.39, -0.27) : v3(0.075, 1.41, -0.27), e); hr = [e * (it.k === 'bottle' ? 1.75 : 1.35), 0, 0]; pR.set(0.9, -0.3, 0.1); }
        else if (bite >= 0) { const e = Math.sin(clamp(bite * 1.1, 0, 1) * Math.PI); Rg.lerp(this.fp ? v3(0.05, 1.45, -0.25) : v3(0.04, 1.42, -0.26), e); hr = [e * 0.5, 0, 0]; }
        if (open >= 0) { const e = Math.sin(open * Math.PI); Lg.copy(Rg).add(v3(-0.03, 0.12 + e * 0.02, 0)); }
        if (s.charge) { Rg.lerp(this.fp ? v3(0.34, 1.5, -0.2) : v3(0.34, 1.62, 0.12), s.charge); }
        hp = Rg.clone().add(drinkable ? v3(-0.075, 0.02, -0.055) : v3(-0.07, 0.055, -0.07));
      }
      if (hp && this.fp) hp.add(bob); if (this.fp) { Rg.add(bob); Lg.add(bob); }
    }
    if (it?.k === 'coat' && !tr) Rg.set(0.28, this.fp ? 1.22 : 1.3, -0.42);
    if (s.seat === 'driver') { // руки на руле: он в 0.38 м впереди и в 0.53 м над сиденьем
      const a = -(s.steer || 0) * 2.2, g = (o) => v3(Math.cos(o - a) * 0.19, 0.53 - dy + Math.sin(o - a) * 0.17, -0.38 - Math.sin(o - a) * 0.08);
      Lg.copy(g(Math.PI - 0.3)); if (!it) Rg.copy(g(0.3));
    }
    else if (s.seat && !it) { Rg.set(0.13, 0.98, -0.36); Lg.set(-0.13, 0.98, -0.36); }
    if (s.swim) { const a = t * 3.6; Rg.set(0.35 + Math.sin(a) * 0.15, 1.3, -0.35 - Math.cos(a) * 0.22); if (!K?.big) Lg.set(-0.35 - Math.sin(a) * 0.15, 1.3, -0.35 - Math.cos(a) * 0.22); if (it && !K.big && it.k !== 'coat') { hp = Rg.clone().add(v3(-0.045, 0.02, -0.045)); } }
    if (s.air && !it && !s.swim) { Rg.set(0.45, 1.2, -0.15); Lg.set(-0.45, 1.2, -0.15); }
    const thr = this.k('throw'); if (thr >= 0 && !it) { const e = 1 - thr; Rg.lerp(v3(0.18, 1.42, -0.62), e); if (this.two) Lg.lerp(v3(-0.18, 1.42, -0.62), e); }
    const gr = this.k('grab'); if (gr >= 0) { const e = Math.sin(gr * Math.PI); Rg.lerp(v3(0.1, 1.15, -0.62), e * 0.8); if (hp && !K.big) hp.lerp(Rg.clone().add(v3(-0.045, 0.03, -0.045)), e); }
    if (this.emo && !it) { this.emo.t += dt; const q = this.emo.t; if (q > 2.6) this.emo = null; else if (this.emo.n === 0) { Rg.set(0.42 + Math.sin(q * 11) * 0.12, 1.85, -0.15); } else if (this.emo.n === 1) { Rg.set(0.35, 1.9 + Math.sin(q * 10) * 0.06, -0.1); Lg.set(-0.35, 1.9 + Math.sin(q * 10) * 0.06, -0.1); H.position.y += Math.abs(Math.sin(q * 5)) * 0.08; } else if (this.emo.n === 2) { const c = Math.abs(Math.sin(q * 9)) * 0.14; Rg.set(0.03 + c, 1.25, -0.38); Lg.set(-0.03 - c, 1.25, -0.38); } else { Rg.set(0.15, 1.42, -0.62); } }
    if (tr) { Rg.copy(tr.hand); if (tr.left) Lg.copy(tr.left); if (this.trick.n === 0) pR.set(0.8, -0.2, 0.4); }
    if (dn > 0.02) { Rg.lerp(v3(0.55, 1.6, 0.05), dn); Lg.lerp(v3(-0.6, 1.35, 0.05), dn); }
    const f = 1 - Math.exp(-dt * (tr || this.fp ? 26 : 16)), fix = K && K.big || it?.k === 'ball' ? 1 : f;
    this.hR.lerp(Rg, fix); this.hL.lerp(Lg, fix);
    const off = v3(0, -1.55, 0); this.ik(this.arms[0], this.hR.clone().add(off), pR); this.ik(this.arms[1], this.hL.clone().add(off), pL);
    if (hp) { this.hold.position.copy(K.big || it.k === 'ball' ? hp : this.hR.clone().add(hp.sub(Rg))).add(off); this.hold.rotation.set(...(hr || [0, 0, 0])); if (it.k === 'grill' || it.k === 'table') this.hold.rotation.x = this.fp ? 0 : -pr; }
    const showArms = !this.fp || it || s.swim || s.seat === 'driver' || thr >= 0 || gr >= 0 || this.emo || dn > 0.1; for (const a of this.arms) a.u.visible = !!showArms;
    // юбка черкески
    const yaw = s.yaw + this.body.rotation.y; let dY = yaw - this.lastYaw; dY = Math.atan2(Math.sin(dY), Math.cos(dY)); this.lastYaw = yaw; this.spinV = lerp(this.spinV, Math.abs(dY / Math.max(dt, 1e-3)), 1 - Math.exp(-dt * 6));
    if (this.worn) { const goal = s.seat ? 0.25 : clamp(this.spinV / 11 + mv * 0.02 + (s.air ? 0.35 : 0), 0, 1); this.flare = lerp(this.flare, Math.max(goal, tr?.flare || 0), 1 - Math.exp(-dt * 7)); if (!this.fp) this.skirt(dt, mv); }
    // ткань в руках считается в координатах родителя
    if (this.cloth) {
      const par = this.root.parent; if (par && this.cloth.mesh.parent !== par) { par.add(this.cloth.mesh); this.cloth.fresh = true; }
      this.root.updateMatrix(); this.body.updateMatrix(); const m = new THREE.Matrix4().multiplyMatrices(this.root.matrix, this.body.matrix);
      let pose; if (tr?.pose) { const p = tr.pose; pose = { ...p, P: p.P.clone().applyMatrix4(m), A: p.A.clone().transformDirection(m), D: p.D.clone().transformDirection(m), spin: p.spin?.clone().transformDirection(m) }; }
      else { rig.updateMatrix(); const q = new THREE.Matrix4().multiplyMatrices(m, rig.matrix), P = this.hR.clone().add(off).add(v3(-0.03, 0, -0.03)).applyMatrix4(q); pose = { P, A: v3(0.9, 0, 0.35).normalize().transformDirection(m), D: v3(0, -1, 0), k: 0, body: this.root.position }; }
      pose.floor = this.root.position.y; if (this.lastP && this.lastP.distanceTo(pose.P) > 2.5) this.cloth.fresh = true; this.lastP = pose.P.clone(); this.cloth.step(dt, pose);
    }
  }
  dispose() { this.cloth?.dispose(); this.cloth = null; this.root.removeFromParent(); }
}
