import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { uTime, uNight, NO_REFLECT, gridTex } from './gfx.js';
import {
  CELLS, STEP, HALF, SIZE, heights, roadDist, heightAt, roadDistAt, shoreDist, normalAt, TREES, ROCKS, CAMP, FIRE, TENTS, LOGS, RACK, POLES, DOCK, SIGN, BENCH, peakPos,
  fbm, noise, rng, smooth, lerp, clamp,
} from './game/world.js';

export const std = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.85, metalness: 0, ...o });
export function mesh(geo, mat, x = 0, y = 0, z = 0, o = {}) {
  const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z);
  if (o.r) m.rotation.set(...o.r);
  if (o.s) m.scale.set(...(Array.isArray(o.s) ? o.s : [o.s, o.s, o.s]));
  m.castShadow = o.cast !== false; m.receiveShadow = o.recv !== false; return m;
}
export const B = (w, h, d) => new THREE.BoxGeometry(w, h, d);
export const Cy = (a, b, h, n = 14, open) => new THREE.CylinderGeometry(a, b, h, n, 1, !!open);
export function canvasTex(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
function tint(geo, fn) {
  const p = geo.attributes.position, c = new Float32Array(p.count * 3), k = new THREE.Color();
  for (let i = 0; i < p.count; i++) { fn(k, p.getX(i), p.getY(i), p.getZ(i), i); c.set([k.r, k.g, k.b], i * 3); }
  geo.setAttribute('color', new THREE.BufferAttribute(c, 3)); return geo;
}
const flat = (g) => { const n = g.index ? g.toNonIndexed() : g; n.computeVertexNormals(); n.deleteAttribute('uv'); return n; };
const COL = (h) => new THREE.Color(h);

const windify = (mat, amp, up) => { // качание на ветру
  mat.onBeforeCompile = (s) => {
    if (up) s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_begin>', THREE.ShaderChunk.normal_fragment_begin.replace(/float faceDirection = [^;]+;/, 'float faceDirection = 1.0;')); // травинки освещены одинаково с обеих сторон
    s.uniforms.uTime = uTime;
    s.vertexShader = 'uniform float uTime;\n' + s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      #ifdef USE_INSTANCING
      vec3 ip=instanceMatrix[3].xyz; float ws=${amp.toFixed(4)}*position.y*position.y;
      transformed.x+=ws*(sin(uTime*1.1+ip.x*.13+ip.z*.09)+.4*sin(uTime*2.7+ip.z)); transformed.z+=ws*.7*cos(uTime*.9+ip.x*.11);
      #endif`);
  };
  return mat;
};

export class WorldView {
  constructor(scene) {
    this.g = new THREE.Group(); scene.add(this.g);
    this.terrain(); this.backdrop(); this.trees(); this.rocks(); this.grass(); this.camp();
  }
  terrain() {
    const mat = std('#ffffff', { roughness: 0.96 });
    const tR = { value: gridTex(roadDist) };
    // фрактальный шум одной текстурой: 512 текселей на 128 клеток, три октавы
    const nz = (() => {
      const n = 512, d = new Uint8Array(n * n), R = rng(5), oct = [[128, 0.5], [256, 0.3], [512, 0.2]].map(([m, a]) => { const l = new Float32Array(m * m); for (let i = 0; i < l.length; i++) l[i] = R() * a; return [m, l]; });
      for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { let v = 0; for (const [m, l] of oct) { const k = n / m, X = x / k, Y = y / k, xi = X | 0, yi = Y | 0, u = X - xi, w = Y - yi, x1 = (xi + 1) % m, y1 = (yi + 1) % m; v += (l[yi * m + xi] * (1 - u) + l[yi * m + x1] * u) * (1 - w) + (l[y1 * m + xi] * (1 - u) + l[y1 * m + x1] * u) * w; } d[y * n + x] = v * 255; }
      const t = new THREE.DataTexture(d, n, n, THREE.RedFormat); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true; return t;
    })();
    mat.onBeforeCompile = (s) => {
      s.uniforms.tR = tR; s.uniforms.tZ = { value: nz };
      s.vertexShader = 'varying vec3 vWp; varying vec3 vWn;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vWp=(modelMatrix*vec4(position,1.)).xyz; vWn=normal;');
      s.fragmentShader = 'varying vec3 vWp; varying vec3 vWn; uniform sampler2D tR,tZ;\nfloat zf(vec2 p){ return texture2D(tZ,p/128.).r; }\n' +
        s.fragmentShader.replace('#include <color_fragment>', /* glsl */`
        vec2 q=vWp.xz; float big=zf(q*.09), md=zf(q*.6), sm=zf(q*3.7)*.6+zf(q*15.)*.4;
        float rd=texture2D(tR,q/${SIZE.toFixed(1)}+.5).r+(md-.5)*2.2;
        vec3 gr=mix(vec3(.115,.185,.045),vec3(.25,.285,.075),smoothstep(.3,.7,big)); gr=mix(gr,vec3(.36,.31,.12),smoothstep(.56,.8,zf(q*.05+70.))*.6);
        gr*=.55+.9*sm;
        vec3 dirt=mix(vec3(.30,.20,.125),vec3(.42,.30,.19),md)*(.58+.84*sm);
        float ru=smoothstep(.75,.1,abs(abs(rd)-1.35)); dirt*=1.-.26*ru;
        dirt=mix(dirt,gr,smoothstep(.55,.0,abs(rd))*smoothstep(.45,.7,md)*.6);
        vec3 sand=mix(vec3(.47,.36,.22),vec3(.60,.49,.32),md)*(.85+.3*sm);
        vec3 rock=mix(vec3(.20,.185,.17),vec3(.34,.32,.30),zf(vec2(q.x+q.y,vWp.y*2.2)*.5))*(.8+.4*sm);
        vec3 c=gr; float sl=1.-vWn.y;
        c=mix(c,rock,smoothstep(.17,.33,sl+(md-.5)*.12+smoothstep(45.,80.,vWp.y)*.1));
        c=mix(c,vec3(.80,.84,.90),smoothstep(56.,74.,vWp.y+(big-.5)*26.)*smoothstep(.55,.30,sl));
        float sh=vWp.y+(md-.5)*.45; c=mix(c,sand,smoothstep(.95,.5,sh));
        c=mix(c,sand*vec3(.42,.46,.42),smoothstep(.12,-.05,vWp.y)); c*=mix(1.,.55,smoothstep(-.3,-3.,vWp.y));
        c=mix(c,dirt,smoothstep(4.1,2.9,rd)*step(.3,vWp.y));
        float cd=distance(q,vec2(${CAMP.x.toFixed(2)},${CAMP.z.toFixed(2)}))+(md-.5)*7.; c=mix(c,dirt*1.05,smoothstep(10.,5.,cd)*.75);
        diffuseColor.rgb*=c;`);
    };
    const K = 4, n = CELLS / K, V = CELLS + 1;
    // общие нормали по всей сетке, чтобы на стыках не было швов
    const nrm = new Float32Array(V * V * 3);
    for (let iz = 0; iz < V; iz++) for (let ix = 0; ix < V; ix++) nrm.set(normalAt(ix * STEP - HALF, iz * STEP - HALF, STEP), (iz * V + ix) * 3);
    for (let cz = 0; cz < K; cz++) for (let cx = 0; cx < K; cx++) {
      const m = n + 1, pos = new Float32Array(m * m * 3), nor = new Float32Array(m * m * 3), idx = [];
      for (let z = 0; z < m; z++) for (let x = 0; x < m; x++) {
        const gx = cx * n + x, gz = cz * n + z, i = (z * m + x) * 3, k = gz * V + gx;
        pos[i] = gx * STEP - HALF; pos[i + 1] = heights[k]; pos[i + 2] = gz * STEP - HALF;
        nor[i] = nrm[k * 3]; nor[i + 1] = nrm[k * 3 + 1]; nor[i + 2] = nrm[k * 3 + 2];
        if (x < n && z < n) { const a = z * m + x, b = a + 1, c = a + m, d = c + 1; idx.push(a, c, b, b, c, d); }
      }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g.setIndex(idx);
      const me = new THREE.Mesh(g, mat); me.receiveShadow = true; this.g.add(me);
    }
  }
  backdrop() {
    const A = 264, R = 22, pos = [], col = [], idx = [], c = COL(0), rock = COL('#4d4a55'), snow = COL('#dfe6ee'), forest = COL('#2f4030');
    for (let r = 0; r <= R; r++) for (let a = 0; a <= A; a++) {
      const t = (a / A) * Math.PI * 2, k = r / R, rad = 300 + k * 1150;
      const x = Math.cos(t), z = Math.sin(t), nn = 0.55 + 0.6 * smooth(0.5, -0.9, z);
      const f = fbm((x * rad) * 0.0031 + 30, (z * rad) * 0.0031 + 9, 4), ridge = 1 - Math.abs(f * 2 - 1);
      const y = smooth(0, 0.55, k) * (1 - 0.6 * smooth(0.7, 1, k)) * nn * (45 + 205 * Math.pow(ridge, 1.7)) - 14 + (r ? 0 : -20);
      pos.push(x * rad, Math.max(-20, y), z * rad);
      c.copy(forest).lerp(rock, smooth(20, 90, y)).lerp(snow, smooth(95, 165, y + (noise(a * 0.9, r * 3) - 0.5) * 70)); col.push(c.r, c.g, c.b);
      if (r < R && a < A) { const i = r * (A + 1) + a, j = i + A + 1; idx.push(i, i + 1, j, i + 1, j + 1, j); }
    }
    let g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx);
    g = g.toNonIndexed(); g.computeVertexNormals();
    const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, side: THREE.DoubleSide })); m.frustumCulled = false; this.g.add(m);
  }
  trees() {
    const pine = () => {
      const parts = [], R = rng(3);
      parts.push(tint(flat(Cy(0.1, 0.24, 3.2, 7).translate(0, 1.5, 0)), (c, x, y) => c.set('#4b3526').multiplyScalar(0.7 + y * 0.12)));
      const T = 7;
      for (let i = 0; i < T; i++) {
        const k = i / (T - 1), y = 1.5 + k * 5.6, r = lerp(1.75, 0.32, Math.pow(k, 0.85)), h = lerp(1.75, 1.15, k), n = 11, v = [];
        const off = R() * 6;
        const ring = []; for (let j = 0; j < n * 2; j++) { const a = (j / (n * 2)) * Math.PI * 2 + off, q = j % 2 ? 0.62 : 0.92 + R() * 0.2; ring.push([Math.cos(a) * r * q, y - (j % 2 ? 0.02 : 0.24) * (1.4 - k), Math.sin(a) * r * q]); }
        for (let j = 0; j < n * 2; j++) { const a = ring[j], b = ring[(j + 1) % (n * 2)]; v.push(...b, ...a, 0, y + h, 0, ...a, ...b, 0, y + 0.28, 0); }
        const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); g.computeVertexNormals();
        parts.push(tint(g, (c, x, yy, z) => { const e = Math.hypot(x, z) / r; c.set('#16301d').lerp(COL('#4a7034'), clamp(e * 0.75 + k * 0.18, 0, 1)); }));
      }
      return mergeGeometries(parts);
    };
    const birch = () => {
      const parts = [], R = rng(8);
      parts.push(tint(flat(Cy(0.06, 0.15, 5.2, 7, false).translate(0, 2.5, 0)), (c, x, y, z, i) => c.set(noise(y * 5, i * 0.2) > 0.68 ? '#3a3733' : '#d9d4c8')));
      for (let i = 0; i < 9; i++) {
        const g = flat(new THREE.IcosahedronGeometry(1, 1)), p = g.attributes.position, a = R() * 6.28, d = i ? 0.45 + R() * 0.6 : 0, s = 0.62 + R() * 0.45;
        const cx = Math.cos(a) * d, cy = 3.2 + (i / 9) * 2.9, cz = Math.sin(a) * d;
        for (let j = 0; j < p.count; j++) { const x = p.getX(j), y = p.getY(j), z = p.getZ(j), q = s * (0.8 + 0.42 * noise(x * 2 + i * 7 + 9, y * 2 + z * 2 + 9)); p.setXYZ(j, x * q + cx, y * q * 0.85 + cy, z * q + cz); }
        g.computeVertexNormals(); const u = R();
        parts.push(tint(g, (c, x, y) => c.set('#6f8a2c').lerp(COL('#c9b03c'), clamp(u * 0.6 + (y - 3) * 0.1, 0, 1))));
      }
      return mergeGeometries(parts);
    };
    const geos = [pine(), birch()], mat = windify(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, flatShading: false }), 0.0011);
    const chunks = new Map();
    for (const t of TREES) { const k = t.k + ':' + Math.floor(t.x / 70) + ',' + Math.floor(t.z / 70); if (!chunks.has(k)) chunks.set(k, []); chunks.get(k).push(t); }
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), c = COL(0), Y = new THREE.Vector3(0, 1, 0);
    for (const [k, list] of chunks) {
      const im = new THREE.InstancedMesh(geos[+k[0]], mat, list.length); im.castShadow = im.receiveShadow = true;
      list.forEach((t, i) => { const s = t.s * 1.12; m.compose(new THREE.Vector3(t.x, t.y - 0.12, t.z), q.setFromAxisAngle(Y, t.rot), new THREE.Vector3(s, s * (0.9 + t.tint * 0.3), s)); im.setMatrixAt(i, m); im.setColorAt(i, c.setHSL(0.1 + t.tint * 0.05, 0.25, 0.72 + t.tint * 0.24)); });
      im.computeBoundingSphere(); this.g.add(im);
    }
  }
  rocks() {
    const mat = std('#ffffff', { roughness: 0.95 }), m = new THREE.Matrix4(), c = COL(0);
    for (let s = 0; s < 5; s++) {
      const g = flat(new THREE.IcosahedronGeometry(1, 1)), p = g.attributes.position;
      for (let j = 0; j < p.count; j++) { const x = p.getX(j), y = p.getY(j), z = p.getZ(j), q = 0.72 + 0.5 * noise(x * 1.7 + s * 11 + 20, y * 1.7 + z * 1.3 + 20); p.setXYZ(j, x * q, y * q * 0.85, z * q); }
      g.computeVertexNormals();
      const list = ROCKS.filter((r) => r.seed === s), im = new THREE.InstancedMesh(g, mat, list.length); im.castShadow = im.receiveShadow = true;
      list.forEach((r, i) => { m.compose(new THREE.Vector3(r.x, r.y - r.s * 0.12, r.z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0.2, r.rot, 0.1)), new THREE.Vector3(r.s, r.s * r.sq * 1.2, r.s)); im.setMatrixAt(i, m); im.setColorAt(i, c.setHSL(0.08, 0.06, 0.3 + (r.rot % 1) * 0.14)); });
      this.g.add(im);
    }
  }
  /** Трава живёт только вокруг игрока: клетки пересобираются на ходу. */
  grass() {
    const v = [], nn = [], cc = [], R = rng(11);
    for (let i = 0; i < 9; i++) {
      const a = R() * 6.28, d = R() * 0.24, x = Math.cos(a) * d, z = Math.sin(a) * d, h = 0.22 + R() * 0.3, w = 0.016 + R() * 0.012, t = R() * 6.28, lx = Math.cos(a) * h * 0.4, lz = Math.sin(a) * h * 0.4, dx = Math.cos(t) * w, dz = Math.sin(t) * w;
      v.push(x - dx, 0, z - dz, x + dx, 0, z + dz, x + lx, h, z + lz);
      nn.push(0, 1, 0, 0, 1, 0, 0, 1, 0); cc.push(0.42, 0.42, 0.42, 0.42, 0.42, 0.42, 1.25, 1.25, 1.1);
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nn, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(cc, 3));
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.9 });
    this.gMax = 15000; this.gm = new THREE.InstancedMesh(g, windify(mat, 0.42, true), this.gMax); this.gm.frustumCulled = false; this.gm.receiveShadow = true; this.gm.layers.set(NO_REFLECT); this.gm.count = 0; this.gm.setColorAt(0, COL('#fff')); this.g.add(this.gm);
    const fg = mergeGeometries([tint(flat(Cy(0.006, 0.006, 0.3, 4).translate(0, 0.15, 0)), (c) => c.set('#4c6b2a')), tint(flat(new THREE.IcosahedronGeometry(0.045, 0).scale(1, 0.55, 1).translate(0, 0.31, 0)), (c) => c.set('#ffffff'))]);
    this.fm = new THREE.InstancedMesh(fg, windify(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8 }), 0.4), 900); this.fm.frustumCulled = false; this.fm.layers.set(NO_REFLECT); this.fm.count = 0; this.fm.setColorAt(0, COL('#fff')); this.g.add(this.fm);
    this.cells = new Map(); this.gKey = ''; this.gQ = 1;
  }
  grassCell(cx, cz) {
    const k = cx + ',' + cz; let c = this.cells.get(k); if (c) return c;
    c = { g: [], f: [] }; const S = 5, R = rng((cx * 73856093) ^ (cz * 19349663));
    for (let i = 0; i < 75; i++) {
      const x = (cx + R()) * S, z = (cz + R()) * S, s = R(), h = R(), fl = R();
      if (Math.abs(x) > HALF - 3 || Math.abs(z) > HALF - 3) continue;
      const y = heightAt(x, z), rd = roadDistAt(x, z);
      if (y < 0.75 || y > 55 || rd < 3.6 || Math.hypot(x - CAMP.x, z - CAMP.z) < 8 + h * 5) continue;
      if (rd < 5 && h < 0.6) continue;
      const d = fbm(x * 0.12, z * 0.12, 2); if (d < 0.36 + s * 0.14) continue;
      if (normalAt(x, z)[1] < 0.8) continue;
      const big = fbm(x * 0.03, z * 0.03, 2);
      c.g.push(x, y - 0.02, z, 0.75 + s * 0.85, h * 6.28, big);
      if (fl > 0.955 && d > 0.5) c.f.push(x + 0.2, y, z, 0.8 + s * 0.6, h);
    }
    if (this.cells.size > 900) this.cells.clear();
    this.cells.set(k, c); return c;
  }
  updateGrass(p) {
    const S = 5, cx = Math.floor(p.x / S), cz = Math.floor(p.z / S), k = cx + ',' + cz + this.gQ;
    if (k === this.gKey) return; this.gKey = k;
    const N = [4, 8, 10][this.gQ], a = this.gm.instanceMatrix.array, col = this.gm.instanceColor.array; let n = 0, f = 0; const c = COL(0);
    for (let z = -N; z <= N; z++) for (let x = -N; x <= N; x++) {
      const r = Math.hypot(x, z); if (r > N + 0.3) continue;
      const cell = this.grassCell(cx + x, cz + z), g = cell.g, fade = 1 - smooth(N * 0.55, N, r) * 0.75, step = r > N * 0.6 ? 12 : 6;
      for (let i = 0; i < g.length && n < this.gMax; i += step) {
        const s = g[i + 3] * fade, co = Math.cos(g[i + 4]) * s, si = Math.sin(g[i + 4]) * s, o = n * 16;
        a[o] = co; a[o + 1] = 0; a[o + 2] = -si; a[o + 3] = 0; a[o + 4] = 0; a[o + 5] = s; a[o + 6] = 0; a[o + 7] = 0; a[o + 8] = si; a[o + 9] = 0; a[o + 10] = co; a[o + 11] = 0; a[o + 12] = g[i]; a[o + 13] = g[i + 1]; a[o + 14] = g[i + 2]; a[o + 15] = 1;
        c.setRGB(0.17, 0.25, 0.06).lerp(COL_DRY, smooth(0.35, 0.7, g[i + 5])); col[n * 3] = c.r; col[n * 3 + 1] = c.g; col[n * 3 + 2] = c.b; n++;
      }
      for (let i = 0; i < cell.f.length && f < 900; i += 5) {
        const w = cell.f, m = M4.makeScale(w[i + 3], w[i + 3], w[i + 3]).setPosition(w[i], w[i + 1], w[i + 2]);
        this.fm.setMatrixAt(f, m); this.fm.setColorAt(f, c.set(FLOWERS[Math.floor(w[i + 4] * 4)])); f++;
      }
    }
    this.gm.count = n; this.gm.instanceMatrix.needsUpdate = true; this.gm.instanceColor.needsUpdate = true;
    this.fm.count = f; this.fm.instanceMatrix.needsUpdate = true; this.fm.instanceColor.needsUpdate = true;
  }
  camp() {
    const g = this.g, wood = std('#7a5636'), bark = std('#4e3a2a', { roughness: 1 }), cut = std('#c49a63'), y = heightAt;
    // костёр
    const fy = y(FIRE.x, FIRE.z), fire = this.fire = new THREE.Group(); fire.position.set(FIRE.x, fy, FIRE.z); g.add(fire);
    const st = std('#77716a', { roughness: 1, flatShading: true });
    for (let i = 0; i < 11; i++) { const a = (i / 11) * 6.283; fire.add(mesh(new THREE.IcosahedronGeometry(0.17, 0), st, Math.cos(a) * 0.58, 0.06, Math.sin(a) * 0.58, { r: [i, i * 2, 0], s: [1, 0.8 + (i % 3) * 0.15, 1.1] })); }
    fire.add(mesh(Cy(0.5, 0.5, 0.04, 16), std('#1d1713', { roughness: 1 }), 0, 0.03, 0));
    for (let i = 0; i < 5; i++) { const a = (i / 5) * 6.283; fire.add(mesh(Cy(0.05, 0.06, 0.75, 7), bark, Math.cos(a) * 0.17, 0.24, Math.sin(a) * 0.17, { r: [Math.sin(a) * 0.75, 0, -Math.cos(a) * 0.75 + 0.02] })); }
    this.fireLight = new THREE.PointLight('#ff8a3c', 20, 17, 1.8); this.fireLight.position.set(0, 0.95, 0); fire.add(this.fireLight);
    this.firePos = new THREE.Vector3(FIRE.x, fy + 0.25, FIRE.z);
    for (const l of LOGS) {
      const o = new THREE.Group(); o.position.set(l.x, y(l.x, l.z) + 0.2, l.z); o.rotation.y = l.yaw; g.add(o);
      o.add(mesh(Cy(0.23, 0.25, l.len, 12), bark, 0, 0, 0, { r: [0, 0, Math.PI / 2] }));
      for (const s of [-1, 1]) o.add(mesh(new THREE.CircleGeometry(0.215, 14), cut, (s * l.len) / 2 + s * 0.004, 0, 0, { r: [0, (s * Math.PI) / 2, 0], cast: false }));
    }
    for (const t of TENTS) this.tent(t);
    // стойка с черкесками
    const rk = new THREE.Group(); rk.position.set(RACK.x, y(RACK.x, RACK.z), RACK.z); rk.rotation.y = RACK.yaw; g.add(rk);
    rk.add(mesh(Cy(0.032, 0.032, 2.0, 8), wood, 0, 1.78, 0, { r: [0, 0, Math.PI / 2] }));
    for (const s of [-1, 1]) for (const q of [-1, 1]) rk.add(mesh(Cy(0.03, 0.036, 1.95, 8), wood, s * 0.9, 0.92, q * 0.2, { r: [q * -0.21, 0, 0] }));
    // гирлянда
    const bulbs = [], top = POLES.map((p) => { const v = new THREE.Vector3(p.x, y(p.x, p.z) + 3.25, p.z); g.add(mesh(Cy(0.045, 0.06, 3.6, 8), wood, p.x, v.y - 1.7, p.z)); return v; });
    top.push(new THREE.Vector3(CAMP.x + 7.75, y(CAMP.x + 7.7, CAMP.z + 1) + 3.1, CAMP.z + 1.6));
    const wire = new THREE.LineBasicMaterial({ color: '#2a2420' });
    for (const [a, b] of [[0, 1], [0, 2], [1, 3], [2, 3]]) {
      const A = top[a], D = top[b], n = Math.round(A.distanceTo(D) / 0.75), pts = [];
      for (let i = 0; i <= n; i++) { const k = i / n, p = A.clone().lerp(D, k); p.y -= Math.sin(k * Math.PI) * 0.75; pts.push(p); if (i && i < n) bulbs.push(p); }
      g.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), wire));
    }
    this.bulbMat = new THREE.MeshStandardMaterial({ color: '#ffdf9e', emissive: '#ffb54d', emissiveIntensity: 3 });
    const bm = new THREE.InstancedMesh(new THREE.SphereGeometry(0.05, 10, 8), this.bulbMat, bulbs.length); bulbs.forEach((p, i) => bm.setMatrixAt(i, M4.makeScale(1, 1.25, 1).setPosition(p.x, p.y - 0.07, p.z))); g.add(bm);
    this.campLight = new THREE.PointLight('#ffc070', 10, 26, 1.5); this.campLight.position.set(CAMP.x - 0.5, 4.6, CAMP.z - 2); g.add(this.campLight);
    // причал
    const R = rng(4), planks = [], L = DOCK.z0 - DOCK.z1;
    const plank = (x, z, w, d) => planks.push(tint(flat(B(w, 0.055, d).rotateY((R() - 0.5) * 0.02).translate(x, DOCK.y - 0.03 + R() * 0.008, z)), ((s) => (c) => c.set('#8d7355').multiplyScalar(s))(0.75 + R() * 0.5)));
    for (let z = DOCK.z0; z > DOCK.z1; z -= 0.27) plank(DOCK.x, z - 0.13, DOCK.w * 2, 0.25);
    for (let z = DOCK.z1 + 0.1; z > DOCK.z1 - 3.3; z -= 0.27) plank(DOCK.x, z - 0.13, 5.2, 0.25);
    const post = (x, z, h = 0.35) => { const b = y(x, z) - 0.4; planks.push(tint(flat(Cy(0.08, 0.09, DOCK.y + h - b, 8).translate(x, (DOCK.y + h + b) / 2, z)), (c) => c.set('#5c4a38'))); };
    for (let i = 0; i <= 4; i++) for (const s of [-1, 1]) post(DOCK.x + s * (DOCK.w + 0.02), DOCK.z0 - 0.8 - (i * (L - 1.5)) / 4);
    for (const s of [-1, 1]) for (const q of [0.05, 3.25]) post(DOCK.x + s * 2.55, DOCK.z1 - q, 0.55);
    g.add(mesh(mergeGeometries(planks), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 })));
    this.boat = this.rowboat(); this.boat.position.set(DOCK.x + 3.6, 0, DOCK.z1 + 6.5); g.add(this.boat);
    // указатель
    const sg = new THREE.Group(); sg.position.set(SIGN.x, y(SIGN.x, SIGN.z), SIGN.z); sg.rotation.y = SIGN.yaw; g.add(sg);
    sg.add(mesh(Cy(0.075, 0.09, 2.7, 8), wood, 0, 1.25, 0));
    const board = (txt, yy, dir, col) => {
      const t = canvasTex(512, 128, (c) => { c.fillStyle = col; c.fillRect(0, 0, 512, 128); c.fillStyle = '#f6f1dc'; c.font = '52px "Dela Gothic One", sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(txt, 256, 68, 420); });
      const s = new THREE.Shape(), w = 0.85, h = 0.19; s.moveTo(-w, -h); s.lineTo(w, -h); s.lineTo(w + 0.22, 0); s.lineTo(w, h); s.lineTo(-w, h);
      const e = new THREE.ExtrudeGeometry(s, { depth: 0.05, bevelEnabled: false }); const o = new THREE.Group(); o.add(mesh(e, std(col)));
      for (const f of [0, 1]) { const p = mesh(new THREE.PlaneGeometry(1.62, 0.36), new THREE.MeshStandardMaterial({ map: t, roughness: 0.8 }), 0, 0, f ? -0.004 : 0.054, { r: [0, f ? Math.PI : 0, 0], cast: false }); o.add(p); }
      o.position.set(dir * 0.35, yy, 0.06); o.rotation.y = dir > 0 ? 0 : Math.PI; sg.add(o);
    };
    board('Camp', 2.35, -1, '#2f5d4d'); board('Summit', 1.9, 1, '#b4552d'); board('Lake loop', 1.45, 1, '#2f5d4d');
    const bn = new THREE.Group(); bn.position.set(BENCH.x, y(BENCH.x, BENCH.z), BENCH.z); bn.rotation.y = BENCH.yaw; g.add(bn);
    bn.add(mesh(B(2.2, 0.07, 0.5), wood, 0, 0.45, 0)); for (const s of [-1, 1]) bn.add(mesh(B(0.12, 0.44, 0.44), wood, s * 0.8, 0.21, 0));
    const fl = new THREE.Group(); fl.position.set(peakPos.x + 3, y(peakPos.x + 3, peakPos.z + 3), peakPos.z + 3); g.add(fl);
    fl.add(mesh(Cy(0.04, 0.05, 5, 8), std('#d8d8d4'), 0, 2.5, 0)); this.flag = mesh(new THREE.PlaneGeometry(1.5, 0.85, 14, 6).translate(0.75, 0, 0), std('#f2b632', { side: THREE.DoubleSide }), 0.04, 4.5, 0); fl.add(this.flag);
    // камыш
    const rd = [], RR = rng(77);
    for (let i = 0; i < 1500 && rd.length < 620; i++) { const a = RR() * 6.283, r0 = 88 + (RR() - 0.5) * 60, x = Math.cos(a) * r0, z = Math.sin(a) * r0, d = shoreDist(x, z); if (d < -4.5 || d > 0.6 || fbm(x * 0.07 + 4, z * 0.07, 2) < 0.52 || (Math.abs(x - DOCK.x) < 9 && z > 0)) continue; rd.push([x, y(x, z), z, 0.8 + RR() * 0.6, RR() * 6]); }
    const rg = mergeGeometries([tint(flat(Cy(0.007, 0.012, 1.9, 4).translate(0, 0.95, 0)), (c, a, b) => c.set('#5d6e33').lerp(COL('#a39550'), b / 2)), tint(flat(Cy(0.03, 0.03, 0.26, 6).translate(0, 1.72, 0)), (c) => c.set('#5a3a22')), tint(flat(new THREE.ConeGeometry(0.03, 1.5, 3).rotateZ(0.18).translate(-0.14, 0.7, 0.05)), (c) => c.set('#6c7f3a')), tint(flat(new THREE.ConeGeometry(0.03, 1.3, 3).rotateX(0.22).translate(0.05, 0.6, 0.13)), (c) => c.set('#75873c'))]);
    const rm = new THREE.InstancedMesh(rg, windify(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 }), 0.028), rd.length); rd.forEach((r, i) => rm.setMatrixAt(i, new THREE.Matrix4().makeRotationY(r[4]).scale(new THREE.Vector3(r[3], r[3], r[3])).setPosition(r[0], r[1], r[2]))); g.add(rm);
  }
  tent(t) {
    const o = new THREE.Group(); o.position.set(t.x, heightAt(t.x, t.z) - 0.02, t.z); o.rotation.y = t.yaw; this.g.add(o);
    const [a, b] = [['#d9742b', '#f0c56a'], ['#2f7f86', '#d9e2cf']][t.color], W = 1.3, H = 1.75, L = 1.55, ca = COL(a), cb = COL(b), v = [], col = [];
    const N = 9, prof = (k) => [lerp(-W, W, k), H * Math.pow(1 - Math.abs(k * 2 - 1), 0.72)];
    for (let i = 0; i < N * 2; i++) for (let j = 0; j < 4; j++) {
      const p = prof(i / (N * 2)), q = prof((i + 1) / (N * 2)), z0 = lerp(-L, L, j / 4), z1 = lerp(-L, L, (j + 1) / 4), sag = (z) => 1 - 0.07 * Math.cos((z / L) * 1.57);
      const A = [p[0], p[1] * sag(z0), z0], B1 = [q[0], q[1] * sag(z0), z0], C1 = [q[0], q[1] * sag(z1), z1], D = [p[0], p[1] * sag(z1), z1];
      v.push(...A, ...D, ...B1, ...B1, ...D, ...C1); const c = i === N - 1 || i === N || i === 0 || i === N * 2 - 1 ? cb : ca; for (let k = 0; k < 6; k++) col.push(c.r, c.g, c.b);
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.computeVertexNormals();
    o.add(mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.8 })));
    const face = (z, open) => { const s = new THREE.Shape(); s.moveTo(-W, 0); for (let i = 1; i <= N * 2; i++) s.lineTo(...prof(i / (N * 2))); if (open) { const h = new THREE.Path(); h.moveTo(-0.5, 0.02); h.lineTo(0, 1.35); h.lineTo(0.5, 0.02); s.holes.push(h); } o.add(mesh(new THREE.ShapeGeometry(s), std(a, { side: THREE.DoubleSide }), 0, 0, z)); };
    face(-L, false); face(L, true);
    o.add(mesh(new THREE.PlaneGeometry(W * 2, L * 2), std('#5b4636'), 0, 0.05, 0, { r: [-Math.PI / 2, 0, 0], cast: false }));
    o.add(mesh(new THREE.CapsuleGeometry(0.28, 1.3, 4, 10), std('#7c2f3d'), 0.25, 0.16, -0.2, { r: [Math.PI / 2, 0, 0], s: [1, 1, 0.5] }));
    const rope = new THREE.LineBasicMaterial({ color: '#efe6cc' }); for (const s of [-1, 1]) o.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, H, s * L), new THREE.Vector3(0, 0.03, s * (L + 1.2))]), rope));
  }
  rowboat() {
    const o = new THREE.Group(), v = [], N = 12, M = 6; const P = (i, j, k) => { const z = lerp(-1.6, 1.6, i / N), w = 0.62 * Math.pow(Math.sin(clamp((i + 0.7) / (N + 1), 0, 1) * Math.PI), 0.55) * k, a = lerp(-1.45, 1.45, j / M); return [Math.sin(a) * w, -Math.cos(a) * 0.42 * k + 0.3 + Math.pow(Math.abs(z / 1.6), 3) * 0.14, z * (0.97 + 0.03 * k)]; };
    for (const k of [1, 0.93]) for (let i = 0; i < N; i++) for (let j = 0; j < M; j++) v.push(...P(i, j, k), ...P(i, j + 1, k), ...P(i + 1, j, k), ...P(i, j + 1, k), ...P(i + 1, j + 1, k), ...P(i + 1, j, k));
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); g.computeVertexNormals(); o.add(mesh(g, std('#b8432f', { side: THREE.DoubleSide })));
    const w = std('#a47a4c'); for (const z of [-0.6, 0.45]) o.add(mesh(B(1.05, 0.04, 0.26), w, 0, 0.2, z)); return o;
  }
  update(dt, t, focus) {
    this.updateGrass(focus);
    const n = uNight.value;
    this.fireLight.intensity = (9 + 26 * n) * (0.85 + 0.2 * Math.sin(t * 11) * Math.sin(t * 7.3) + 0.1 * Math.sin(t * 23));
    this.campLight.intensity = 3 + 22 * n; this.bulbMat.emissiveIntensity = 1.4 + 3.4 * n;
    this.boat.position.y = Math.sin(t * 1.1) * 0.03 - 0.05; this.boat.rotation.z = Math.sin(t * 0.9) * 0.03;
    const p = this.flag.geometry.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i); p.setZ(i, Math.sin(x * 4 - t * 6) * 0.11 * x); } p.needsUpdate = true;
  }
}
const COL_DRY = new THREE.Color(0.42, 0.37, 0.12), M4 = new THREE.Matrix4(), FLOWERS = ['#f4f0e0', '#e8c93d', '#b58ad6', '#e07a6a'];
