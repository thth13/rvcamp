import * as THREE from 'three';
const MAX = 700;
class Pool {
  constructor(scene, add) {
    this.n = 0; this.l = []; const g = this.g = new THREE.BufferGeometry(); this.p = new Float32Array(MAX * 3); this.c = new Float32Array(MAX * 4); this.s = new Float32Array(MAX);
    g.setAttribute('position', new THREE.BufferAttribute(this.p, 3)); g.setAttribute('col', new THREE.BufferAttribute(this.c, 4)); g.setAttribute('sz', new THREE.BufferAttribute(this.s, 1));
    this.m = new THREE.Points(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: add ? THREE.AdditiveBlending : THREE.NormalBlending, uniforms: { h: { value: 800 } },
      vertexShader: 'attribute vec4 col; attribute float sz; varying vec4 vC; uniform float h; void main(){ vC=col; vec4 m=modelViewMatrix*vec4(position,1.); gl_Position=projectionMatrix*m; gl_PointSize=min(sz*h/-m.z,h*.6); }',
      fragmentShader: 'varying vec4 vC; void main(){ float d=length(gl_PointCoord-.5)*2.; float a=smoothstep(1.,.15,d)*vC.a; if(a<.003) discard; gl_FragColor=vec4(vC.rgb,a); }' }));
    this.m.frustumCulled = false; this.m.renderOrder = 5; scene.add(this.m);
  }
  add(o) { if (this.l.length < MAX) this.l.push({ t: 0, g: 0, drag: 0, s1: o.s, ...o }); }
  update(dt) {
    let n = 0; const l = this.l;
    for (let i = 0; i < l.length; i++) {
      const o = l[i]; o.t += dt; if (o.t >= o.life) continue; o.v[1] -= o.g * dt; const k = Math.exp(-o.drag * dt); for (let a = 0; a < 3; a++) { o.v[a] *= k; o.p[a] += o.v[a] * dt; }
      const q = o.t / o.life; this.p.set(o.p, n * 3); this.s[n] = o.s + (o.s1 - o.s) * q; const f = Math.min(1, q * 8) * (1 - q) * (o.a ?? 1), c = o.c, d = o.c1 || c; this.c[n * 4] = c[0] + (d[0] - c[0]) * q; this.c[n * 4 + 1] = c[1] + (d[1] - c[1]) * q; this.c[n * 4 + 2] = c[2] + (d[2] - c[2]) * q; this.c[n * 4 + 3] = f; l[n++] = o;
    }
    l.length = n; this.g.setDrawRange(0, n); for (const a of ['position', 'col', 'sz']) this.g.attributes[a].needsUpdate = true;
  }
}
const R = (a = 1) => (Math.random() - 0.5) * 2 * a;
export class Fx {
  constructor(scene) { this.hot = new Pool(scene, true); this.air = new Pool(scene, false); this.acc = {}; }
  every(k, dt, rate) { this.acc[k] = (this.acc[k] || 0) + dt * rate; const n = Math.floor(this.acc[k]); this.acc[k] -= n; return Math.min(n, 12); }
  fire(dt, p, night) {
    for (let i = this.every('f', dt, 38); i--;) this.hot.add({ p: [p.x + R(0.2), p.y + 0.02, p.z + R(0.2)], v: [R(0.12), 0.75 + Math.random() * 0.8, R(0.12)], life: 0.45 + Math.random() * 0.5, s: 0.3, s1: 0.05, c: [2.6, 1.05, 0.22], c1: [1.7, 0.18, 0.02], a: 0.55 });
    for (let i = this.every('fs', dt, 3); i--;) this.hot.add({ p: [p.x + R(0.2), p.y + 0.4, p.z + R(0.2)], v: [R(0.4), 1.3 + Math.random(), R(0.4)], life: 1.6, s: 0.03, s1: 0.012, c: [4, 1.7, 0.4], drag: 0.3 });
    for (let i = this.every('fm', dt, 5); i--;) this.smoke([p.x + R(0.15), p.y + 0.9, p.z + R(0.15)], 0.14, 0.32 - night * 0.18);
  }
  smoke(p, a = 0.15, c = 0.4) { this.air.add({ p: [...p], v: [0.12 + R(0.1), 0.6 + Math.random() * 0.3, R(0.1)], life: 3.2, s: 0.18, s1: 1.1, c: [c, c, c], a }); }
  fry(dt, id, p) { for (let i = this.every('y' + id, dt, 9); i--;) this.air.add({ p: [p.x + R(0.08), p.y + 0.03, p.z + R(0.08)], v: [R(0.06), 0.4 + Math.random() * 0.25, R(0.06)], life: 1.3, s: 0.06, s1: 0.34, c: [0.8, 0.78, 0.75], a: 0.16 }); for (let i = this.every('q' + id, dt, 5); i--;) this.hot.add({ p: [p.x + R(0.1), p.y, p.z + R(0.1)], v: [R(0.5), 0.9 + Math.random() * 0.5, R(0.5)], g: 5, life: 0.3, s: 0.014, c: [2.4, 1.3, 0.4] }); }
  splash(p, k = 1) { for (let i = 0; i < 26 * k + 6; i++) { const a = Math.random() * 6.28, s = 0.6 + Math.random() * 1.6; this.air.add({ p: [p[0] + Math.cos(a) * 0.15, 0.03, p[2] + Math.sin(a) * 0.15], v: [Math.cos(a) * s, 1.6 + Math.random() * 3 * k, Math.sin(a) * s], g: 9, life: 0.55 + Math.random() * 0.4, s: 0.07, s1: 0.03, c: [0.85, 0.93, 0.95], a: 0.75 }); } for (let i = 0; i < 6; i++) this.air.add({ p: [p[0] + R(0.3), 0.06, p[2] + R(0.3)], v: [R(0.5), 0.05, R(0.5)], life: 1.2, s: 0.3, s1: 1.1 * k + 0.3, c: [0.8, 0.9, 0.92], a: 0.25 }); }
  dust(p, k = 1, n = 6) { for (let i = 0; i < n; i++) this.air.add({ p: [p[0] + R(0.15), p[1] + 0.05, p[2] + R(0.15)], v: [R(0.9) * k, 0.3 + Math.random() * 0.5, R(0.9) * k], drag: 1.6, life: 0.8 + Math.random() * 0.8, s: 0.16, s1: 0.75 * k + 0.2, c: [0.55, 0.43, 0.3], a: 0.24 }); }
  foam(p) { for (let i = 0; i < 12; i++) this.air.add({ p: [...p], v: [R(0.5), 0.9 + Math.random() * 0.8, R(0.5)], g: 6, life: 0.4, s: 0.03, s1: 0.015, c: [1, 0.97, 0.85], a: 0.9 }); }
  crumbs(p) { for (let i = 0; i < 12; i++) this.air.add({ p: [...p], v: [R(0.7), 0.5 + Math.random() * 0.6, R(0.7)], g: 8, life: 0.5, s: 0.025, c: i % 3 ? [0.72, 0.47, 0.2] : [0.95, 0.7, 0.15], a: 1 }); }
  stars(p, n = 14) { for (let i = 0; i < n; i++) { const a = (i / n) * 6.28; this.hot.add({ p: [...p], v: [Math.cos(a) * 1.7, 0.6 + Math.random() * 1.4, Math.sin(a) * 1.7], g: 3, drag: 1, life: 0.8, s: 0.07, s1: 0.01, c: [2.2, 1.6, 0.4] }); } }
  confetti(p) { const C = [[0.95, 0.71, 0.2], [0.78, 0.31, 0.17], [0.18, 0.5, 0.53], [0.95, 0.93, 0.85]]; for (let i = 0; i < 46; i++) this.air.add({ p: [...p], v: [R(1.6), 2 + Math.random() * 2.4, R(1.6)], g: 5, drag: 1.1, life: 1.6, s: 0.045, c: C[i % 4], a: 1 }); }
  flies(dt, p, night) { if (night > 0.6) for (let i = this.every('fl', dt, 7); i--;) this.hot.add({ p: [p.x + R(16), Math.max(0.3, p.y + 0.3 + Math.random() * 2), p.z + R(16)], v: [R(0.35), R(0.15), R(0.35)], life: 3 + Math.random() * 2, s: 0.05, c: [1.4, 2.0, 0.4], a: 0.9 }); }
  update(dt, h) { this.hot.m.material.uniforms.h.value = this.air.m.material.uniforms.h.value = h; this.hot.update(dt); this.air.update(dt); }
}
