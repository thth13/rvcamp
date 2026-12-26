import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { std, mesh, B, Cy, canvasTex } from './world.js';
import { KINDS, BUN, RV, COOK } from './game/defs.js';
import { clamp, lerp, noise } from './game/world.js';

const RB = (w, h, d, r = 0.02, s = 2) => new RoundedBoxGeometry(w, h, d, s, r);
const lathe = (pts, n = 20) => new THREE.LatheGeometry(pts.map((p) => new THREE.Vector2(p[0], p[1])), n);
const G = (...c) => { const g = new THREE.Group(); g.add(...c.filter(Boolean)); return g; };
const disp = '"Dela Gothic One", sans-serif';

// ---------- общие материалы ----------
const M = {};
let ready = false;
function init() {
  if (ready) return; ready = true;
  const label = (bg, fg, band, name) => canvasTex(512, 256, (c) => {
    c.fillStyle = bg; c.fillRect(0, 0, 512, 256); c.fillStyle = band; c.fillRect(0, 26, 512, 14); c.fillRect(0, 216, 512, 14);
    for (const x of [128, 384]) {
      c.fillStyle = fg; c.beginPath(); c.moveTo(x - 62, 118); c.lineTo(x - 20, 58); c.lineTo(x, 86); c.lineTo(x + 24, 50); c.lineTo(x + 62, 118); c.fill();
      c.fillStyle = band; c.fillRect(x - 62, 122, 124, 6); c.fillStyle = fg; c.font = `34px ${disp}`; c.textAlign = 'center'; c.fillText(name, x, 172, 190); c.font = '600 20px "Golos Text", sans-serif'; c.fillText('lager', x, 200);
    }
  });
  M.alu = new THREE.MeshStandardMaterial({ color: '#cfd4d8', metalness: 0.9, roughness: 0.3 });
  M.canL = new THREE.MeshStandardMaterial({ map: label('#1f5f56', '#f7e8c0', '#f2b632', 'LAKESIDE'), metalness: 0.45, roughness: 0.35 });
  M.glass = new THREE.MeshPhysicalMaterial({ color: '#6b3410', roughness: 0.08, metalness: 0, transparent: true, opacity: 0.86, clearcoat: 1 });
  M.botL = new THREE.MeshStandardMaterial({ map: label('#f3e6c4', '#7c2d1b', '#c8502b', 'PINEWOOD'), roughness: 0.7 });
  M.cap = new THREE.MeshStandardMaterial({ color: '#d8a93a', metalness: 0.8, roughness: 0.35 });
  M.bun = std('#c98a43', { roughness: 0.55 }); M.crumb = std('#f0dcae', { roughness: 0.95 }); M.seed = std('#f5e8c6');
  M.cheese = std('#ffbe2e', { roughness: 0.45 });
  M.iron = new THREE.MeshStandardMaterial({ color: '#2d2b2b', metalness: 0.65, roughness: 0.55 });
  M.steel = new THREE.MeshStandardMaterial({ color: '#a9adb0', metalness: 0.85, roughness: 0.35 });
  M.wood = std('#a97a4a', { roughness: 0.7 }); M.dark = std('#1d1c1c'); M.white = std('#ecebe4', { roughness: 0.5 });
  M.ball = new THREE.MeshPhysicalMaterial({ color: '#0c0c0e', roughness: 0.42, clearcoat: 0.7, clearcoatRoughness: 0.28 });
  M.stitch = std('#3b3b40', { roughness: 0.9 });
}

/** Склеивает неподвижные детали по материалам: меньше вызовов отрисовки. */
export function bake(root, keep = new Set()) {
  root.updateMatrixWorld(true); const inv = root.matrixWorld.clone().invert(), sets = new Map(), gone = [];
  const walk = (o) => {
    if (keep.has(o)) return;
    for (const c of [...o.children]) walk(c);
    if (!o.isMesh || Array.isArray(o.material)) return;
    const k = [o.material.uuid, o.castShadow, o.receiveShadow, o.renderOrder].join(); if (!sets.has(k)) sets.set(k, { o, l: [] });
    let g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone(); for (const n in g.attributes) if (!['position', 'normal', 'uv'].includes(n)) g.deleteAttribute(n);
    if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2)); g.morphAttributes = {}; g.clearGroups();
    const m = new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld); g.applyMatrix4(m); sets.get(k).l.push(g); gone.push(o);
  };
  walk(root); gone.forEach((o) => o.removeFromParent());
  for (const { o, l } of sets.values()) { const m = mesh(mergeGeometries(l), o.material); m.castShadow = o.castShadow; m.receiveShadow = o.receiveShadow; m.renderOrder = o.renderOrder; root.add(m); }
  return root;
}
const geoCache = {};
const cached = (k, f) => (geoCache[k] ||= f());

function canGeo() { return cached('can', () => ({ body: Cy(0.043, 0.043, 0.122, 20, true), top: lathe([[0, 0.066], [0.034, 0.066], [0.036, 0.074], [0.039, 0.074], [0.043, 0.061]]), bot: lathe([[0.043, -0.061], [0.036, -0.075], [0, -0.07]]) })); }
export function makeCan(open) {
  init(); const g = canGeo(), o = G(mesh(g.body, M.canL), mesh(g.top, M.alu), mesh(g.bot, M.alu));
  if (open) o.add(mesh(new THREE.CircleGeometry(0.011, 10), M.dark, 0, 0.068, -0.018, { r: [-Math.PI / 2, 0, 0], cast: false }));
  else o.add(mesh(B(0.012, 0.003, 0.026), M.alu, 0, 0.0685, -0.004, { cast: false }));
  return o;
}
export function makeBottle(open, left = 4) {
  init(); const g = cached('bot', () => ({ body: lathe([[0, -0.14], [0.04, -0.14], [0.043, -0.132], [0.043, 0.02], [0.038, 0.05], [0.019, 0.085], [0.016, 0.125], [0.019, 0.128], [0.019, 0.137], [0.014, 0.139]]), lab: Cy(0.0436, 0.0436, 0.095, 20, true), cap: Cy(0.019, 0.021, 0.014, 14) }));
  const o = G(mesh(g.body, M.glass), mesh(g.lab, M.botL, 0, -0.06, 0));
  if (!open) o.add(mesh(g.cap, M.cap, 0, 0.143, 0));
  else if (left > 0) o.add(mesh(Cy(0.037, 0.037, 0.035 * left, 12), std('#e08a1e', { emissive: '#5a2a00', emissiveIntensity: 0.4 }), 0, -0.135 + 0.0175 * left, 0, { cast: false }));
  return o;
}

const RAW = new THREE.Color('#c2574f'), DONE = new THREE.Color('#6e3f22'), BURN = new THREE.Color('#171210');
const pattyColor = (v, c = new THREE.Color()) => (v < 1 ? c.copy(RAW).lerp(DONE, clamp(v, 0, 1)) : c.copy(DONE).lerp(BURN, clamp((v - 1.05) / (COOK.burnt - 1.05), 0, 1)));
function pattyGeo() {
  return cached('patty', () => {
    const g = Cy(0.105, 0.105, 0.036, 22), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i), a = Math.atan2(z, x), r = Math.hypot(x, z), k = 0.94 + 0.13 * noise(Math.cos(a) * 3 + 9, Math.sin(a) * 3 + 9); p.setX(i, x * k); p.setZ(i, z * k); if (r < 0.05) p.setY(i, p.getY(i) * 1.12); }
    g.computeVertexNormals(); return g;
  });
}
export function makePatty(d) {
  const mats = [0, 1, 2].map(() => new THREE.MeshStandardMaterial({ roughness: 0.6 })), m = mesh(pattyGeo(), mats);
  m.userData.paint = (q) => { pattyColor((q.a + q.b) / 2, mats[0].color); pattyColor(q.a, mats[1].color); pattyColor(q.b, mats[2].color); const w = Math.min(q.a, q.b) > 0.4 && Math.max(q.a, q.b) < 1.3 ? 0.4 : 0.65; mats.forEach((x) => { x.roughness = w; }); };
  m.userData.paint(d); return m;
}
function cheeseGeo(drape) {
  return cached('ch' + drape, () => {
    const g = new THREE.BoxGeometry(0.19, 0.01, 0.19, 8, 1, 8), p = g.attributes.position;
    if (drape) for (let i = 0; i < p.count; i++) { const r = Math.hypot(p.getX(i), p.getZ(i)); p.setY(i, p.getY(i) - Math.max(0, r - 0.092) * 1.1); }
    g.computeVertexNormals(); return g;
  });
}
const bunBottom = () => cached('bb', () => lathe([[0, 0], [0.095, 0], [0.11, 0.01], [0.114, 0.022], [0.108, 0.034]], 24));
const bunTop = () => cached('bt', () => lathe([[0.108, 0], [0.116, 0.008], [0.112, 0.028], [0.09, 0.048], [0.05, 0.06], [0, 0.064]], 24));
function topBun(y) {
  const g = G(mesh(bunTop(), M.bun), mesh(new THREE.CircleGeometry(0.108, 24), M.crumb, 0, 0.001, 0, { r: [Math.PI / 2, 0, 0], cast: false })); g.position.y = y;
  const s = cached('seed', () => { const l = []; for (let i = 0; i < 26; i++) { const a = i * 2.4, r = 0.017 * Math.sqrt(i), yy = 0.066 - Math.pow(r / 0.112, 3) * 0.032 - r * 0.06; l.push(new THREE.SphereGeometry(0.0045, 6, 4).scale(1, 0.6, 1.7).rotateY(i * 1.7).translate(Math.cos(a) * r, yy, Math.sin(a) * r)); } return mergeGeometries(l); });
  g.add(mesh(s, M.seed, 0, 0, 0, { cast: false })); return g;
}
export function makeBurger(d) { // d.layers, d.closed; булочка — это бургер без начинки
  init(); const g = new THREE.Group();
  g.add(mesh(bunBottom(), M.bun), mesh(new THREE.CircleGeometry(0.108, 24), M.crumb, 0, 0.034, 0, { r: [-Math.PI / 2, 0, 0], cast: false }));
  let y = BUN.base;
  (d.layers || []).forEach((l, i) => {
    if (l.k === 'patty') { const p = makePatty(l); p.position.y = y + BUN.patty / 2; p.rotation.y = i * 1.3; g.add(p); y += BUN.patty; }
    else { g.add(mesh(cheeseGeo(true), M.cheese, 0, y + BUN.cheese / 2 + 0.003, 0, { r: [0, i * 0.7 + 0.3, 0] })); y += BUN.cheese; }
  });
  if (d.closed) g.add(topBun(y));
  if (d.bites) { const k = d.bites; g.children.forEach((c) => { c.position.z += 0; }); g.scale.set(1, 1, 1 - k * 0.2); }
  return g;
}

// ---------- мебель и ящики ----------
function makeTable() {
  const o = new THREE.Group(), top = new THREE.Group(), legs = new THREE.Group();
  const stripes = canvasTex(256, 128, (c) => { c.fillStyle = '#e9e4d4'; c.fillRect(0, 0, 256, 128); c.fillStyle = '#2f7f86'; for (let i = 0; i < 8; i++) c.fillRect(i * 32, 0, 16, 128); c.fillStyle = 'rgba(47,127,134,.55)'; for (let i = 0; i < 4; i++) c.fillRect(0, i * 32, 256, 16); });
  top.add(mesh(RB(1.5, 0.035, 0.84, 0.012), new THREE.MeshStandardMaterial({ map: stripes, roughness: 0.6 }), 0, 0.7425, 0));
  for (const s of [-1, 1]) { top.add(mesh(B(1.5, 0.03, 0.02), M.steel, 0, 0.735, s * 0.42)); for (const q of [-1, 1]) legs.add(mesh(Cy(0.014, 0.014, 0.86, 8), M.steel, s * 0.6, 0.365, 0, { r: [q * 0.52, 0, 0] })); legs.add(mesh(Cy(0.012, 0.012, 0.7, 8), M.steel, s * 0.6, 0.03, 0, { r: [Math.PI / 2, 0, 0] })); }
  o.add(top, legs); o.userData.fold = (f) => { legs.visible = !f; top.position.y = f ? -0.34 : 0; top.rotation.z = 0; }; return o;
}
function makeGrill() {
  const o = new THREE.Group(), b = M.iron;
  o.add(mesh(B(1.04, 0.02, 0.48), b, 0, 0.57, 0), mesh(B(1.04, 0.29, 0.02), b, 0, 0.71, 0.23), mesh(B(1.04, 0.29, 0.02), b, 0, 0.71, -0.23), mesh(B(0.02, 0.29, 0.48), b, 0.51, 0.71, 0), mesh(B(0.02, 0.29, 0.48), b, -0.51, 0.71, 0));
  for (const s of [-1, 1]) { for (const q of [-1, 1]) o.add(mesh(Cy(0.013, 0.013, 0.6, 7), b, s * 0.48, 0.285, q * 0.21, { r: [q * -0.12, 0, s * 0.1] })); o.add(mesh(Cy(0.012, 0.012, 0.22, 8), M.wood, s * 0.58, 0.76, 0, { r: [Math.PI / 2, 0, 0] })); for (const q of [-1, 1]) o.add(mesh(B(0.07, 0.01, 0.01), b, s * 0.545, 0.76, q * 0.09)); }
  for (let i = 0; i < 6; i++) for (const s of [-1, 1]) o.add(mesh(new THREE.CircleGeometry(0.014, 10), M.dark, -0.4 + i * 0.16, 0.66, s * 0.2415, { r: [0, s < 0 ? Math.PI : 0, 0], cast: false }));
  const coalM = new THREE.MeshStandardMaterial({ color: '#26211f', roughness: 1, emissive: '#ff4a12', emissiveIntensity: 0, flatShading: true }), l = [];
  for (let i = 0; i < 110; i++) l.push(new THREE.IcosahedronGeometry(0.035 + (i % 4) * 0.008, 0).rotateX(i).rotateY(i * 2).translate(-0.46 + ((i * 0.7549) % 1) * 0.92, 0.63 + (i % 3) * 0.014, -0.19 + ((i * 0.5698) % 1) * 0.38));
  o.add(mesh(mergeGeometries(l), coalM));
  const bars = []; for (let i = 0; i < 25; i++) bars.push(Cy(0.004, 0.004, 0.46, 5).rotateX(Math.PI / 2).translate(-0.48 + i * 0.04, 0.796, 0)); for (const z of [-0.12, 0.12]) bars.push(Cy(0.005, 0.005, 1.0, 5).rotateZ(Math.PI / 2).translate(0, 0.79, z));
  o.add(mesh(mergeGeometries(bars), M.steel));
  const light = new THREE.PointLight('#ff8a4a', 0, 4, 1); light.position.set(0, 1.25, 0); o.add(light);
  o.userData.tick = (d, t) => { const k = d.lit ? 1.5 + 0.35 * Math.sin(t * 3.1) + 0.2 * Math.sin(t * 7.7) : 0; coalM.emissiveIntensity = lerp(coalM.emissiveIntensity, k, 0.05); light.intensity = coalM.emissiveIntensity * 0.45; };
  return o;
}
function makeCooler() {
  const o = new THREE.Group(), c = std('#c8502b', { roughness: 0.5 }), w = M.white;
  o.add(mesh(RB(0.96, 0.03, 0.54, 0.01), c, 0, 0.015, 0), mesh(B(0.96, 0.36, 0.03), c, 0, 0.2, 0.255), mesh(B(0.96, 0.36, 0.03), c, 0, 0.2, -0.255), mesh(B(0.03, 0.36, 0.54), c, 0.465, 0.2, 0), mesh(B(0.03, 0.36, 0.54), c, -0.465, 0.2, 0));
  o.add(mesh(B(0.98, 0.03, 0.03), w, 0, 0.385, 0.255), mesh(B(0.98, 0.03, 0.03), w, 0, 0.385, -0.255)); for (const s of [-1, 1]) o.add(mesh(B(0.03, 0.03, 0.54), w, s * 0.47, 0.385, 0), mesh(B(0.012, 0.3, 0.5), w, s * 0.155, 0.22, 0), mesh(new THREE.TorusGeometry(0.08, 0.01, 6, 14, Math.PI), M.dark, s * 0.485, 0.3, 0, { r: [Math.PI, Math.PI / 2, 0] }));
  o.add(mesh(RB(0.96, 0.05, 0.54, 0.02), w, 0, 0.61, 0.31, { r: [-1.45, 0, 0] }));
  const ice = []; for (let i = 0; i < 70; i++) ice.push(B(0.05, 0.05, 0.05).rotateX(i).rotateZ(i * 1.7).translate(-0.42 + ((i * 0.7549) % 1) * 0.84, 0.24, -0.21 + ((i * 0.5698) % 1) * 0.42));
  o.add(mesh(mergeGeometries(ice), new THREE.MeshStandardMaterial({ color: '#d6eef5', roughness: 0.15, transparent: true, opacity: 0.8 }), 0, 0, 0, { cast: false }));
  // отделения слева направо, если смотреть спереди (со стороны -Z крышка сзади)
  for (const [i, x] of [[0, 0.31], [1, 0], [2, -0.31]]) for (let k = 0; k < 4; k++) {
    const px = x + (k % 2 ? 0.055 : -0.055), pz = -0.12 + Math.floor(k / 2) * 0.22, py = 0.28;
    const m = i === 0 ? makeBurger({ layers: [], closed: true }) : i === 1 ? makePatty({ a: 0, b: 0 }) : mesh(cheeseGeo(false), M.cheese);
    m.position.set(px, py + (i === 0 ? 0 : 0.02) + (k % 2) * 0.012, pz); m.rotation.set(0.05 * k, k, 0.06); if (i === 0) m.scale.setScalar(0.92); o.add(m);
  }
  return bake(o);
}
function makePack(kind, d) {
  const K = KINDS[kind], [nx, nz, st] = K.grid, o = new THREE.Group();
  if (kind === 'canpack') {
    const card = std('#c79a5b', { roughness: 0.95 });
    o.add(mesh(B(0.4, 0.008, 0.3), card, 0, 0.004, 0)); for (const s of [-1, 1]) o.add(mesh(B(0.4, 0.07, 0.006), card, 0, 0.035, s * 0.148), mesh(B(0.006, 0.07, 0.3), card, s * 0.198, 0.035, 0));
  } else {
    const p = std('#d9482b', { roughness: 0.45 }); o.add(mesh(B(0.48, 0.012, 0.37), p, 0, 0.006, 0));
    for (const y of [0.05, 0.13, 0.21]) for (const s of [-1, 1]) o.add(mesh(B(0.48, 0.045, 0.012), p, 0, y, s * 0.18), mesh(B(0.012, 0.045, 0.37), p, s * 0.235, y, 0));
    for (const s of [-1, 1]) for (const q of [-1, 1]) o.add(mesh(B(0.03, 0.24, 0.03), p, s * 0.225, 0.12, q * 0.17));
    for (let i = 1; i < nx; i++) o.add(mesh(B(0.006, 0.1, 0.35), p, (i - nx / 2) * st, 0.07, 0, { cast: false })); for (let i = 1; i < nz; i++) o.add(mesh(B(0.46, 0.1, 0.006), p, 0, 0.07, (i - nz / 2) * st, { cast: false }));
  }
  const base = KINDS[K.gives].base + 0.012;
  for (let i = 0; i < d.n; i++) { const m = K.gives === 'can' ? makeCan(false) : makeBottle(false); m.position.set((i % nx - (nx - 1) / 2) * st, base, (Math.floor(i / nx) - (nz - 1) / 2) * st); m.rotation.y = i * 1.9; o.add(m); }
  return bake(o);
}
function makeBall() {
  const o = G(mesh(new THREE.SphereGeometry(0.33, 48, 32), M.ball));
  for (const r of [[0, 0, 0], [Math.PI / 2, 0, 0], [0, Math.PI / 2, 0]]) o.add(mesh(new THREE.TorusGeometry(0.3285, 0.0045, 6, 64), M.stitch, 0, 0, 0, { r, cast: false }));
  const t = canvasTex(256, 256, (c) => { c.clearRect(0, 0, 256, 256); c.fillStyle = '#e9e6dc'; c.font = `96px ${disp}`; c.textAlign = 'center'; c.fillText('16', 128, 130); c.font = `44px ${disp}`; c.fillText('KG', 128, 186); });
  for (const s of [0, 1]) { const g = new THREE.SphereGeometry(0.3315, 16, 12, Math.PI / 4 - 0.33, 0.66, Math.PI / 2 - 0.72, 0.66); o.add(mesh(g, new THREE.MeshStandardMaterial({ map: t, transparent: true, roughness: 0.6 }), 0, 0, 0, { r: [0, s * Math.PI, 0], cast: false })); }
  return o;
}
function makeChair(id) {
  const o = new THREE.Group(), f = std(['#2f7f86', '#d9742b', '#5b6e3a'][id % 3], { side: THREE.DoubleSide });
  const seat = new THREE.PlaneGeometry(0.52, 0.48, 6, 6).rotateX(-Math.PI / 2), p = seat.attributes.position; for (let i = 0; i < p.count; i++) p.setY(i, -0.05 * Math.cos(p.getX(i) * 5.4)); seat.computeVertexNormals();
  o.add(mesh(seat, f, 0, 0.45, 0)); const bk = new THREE.PlaneGeometry(0.52, 0.46, 6, 2), q = bk.attributes.position; for (let i = 0; i < q.count; i++) q.setZ(i, 0.05 * Math.cos(q.getX(i) * 5.4)); bk.computeVertexNormals(); o.add(mesh(bk, f, 0, 0.72, 0.23));
  for (const s of [-1, 1]) { o.add(mesh(Cy(0.012, 0.012, 0.95, 7), M.steel, s * 0.26, 0.48, 0.24)); for (const r of [-1, 1]) o.add(mesh(Cy(0.011, 0.011, 0.64, 7), M.steel, s * 0.26, 0.23, 0, { r: [r * 0.82, 0, 0] })); o.add(mesh(Cy(0.012, 0.012, 0.3, 7), M.steel, s * 0.26, 0.55, -0.22), mesh(RB(0.05, 0.025, 0.46, 0.01), M.wood, s * 0.26, 0.68, 0)); }
  return o;
}
export const COATS = [{ cloth: '#17171b', trim: '#cfd3d6', pipe: '#3a3a42' }, { cloth: '#7a1c26', trim: '#e6c46a', pipe: '#a8444c' }];
const coatTexCache = {};
/** Развёртка черкески: газыри на груди, пояс, галун по краю. */
export function coatTex(v) {
  return (coatTexCache[v] ||= canvasTex(512, 768, (c, w, h) => {
    const k = COATS[v]; c.fillStyle = k.cloth; c.fillRect(0, 0, w, h);
    const R = (i) => noise(i * 0.37, i * 1.7); c.globalAlpha = 0.06; for (let i = 0; i < 1500; i++) { c.fillStyle = i % 2 ? '#fff' : '#000'; c.fillRect(R(i) * w * 1.2 - 40, R(i + 9999) * h, 2, 9); } c.globalAlpha = 1;
    c.strokeStyle = k.trim; c.lineWidth = 5; c.beginPath(); c.moveTo(w * 0.42, 0); c.lineTo(w / 2, h * 0.3); c.lineTo(w / 2, h); c.moveTo(w * 0.58, 0); c.lineTo(w / 2, h * 0.3); c.stroke();
    c.fillStyle = '#e9e4d6'; c.beginPath(); c.moveTo(w * 0.425, 0); c.lineTo(w / 2, h * 0.27); c.lineTo(w * 0.575, 0); c.fill();
    for (const s of [0, 1]) { const x0 = s ? w * 0.63 : w * 0.13; c.fillStyle = k.pipe; c.fillRect(x0 - 8, h * 0.13, w * 0.24 + 16, h * 0.13); for (let i = 0; i < 8; i++) { const x = x0 + i * (w * 0.24 / 8) + 3; c.fillStyle = k.trim; c.fillRect(x, h * 0.105, 9, h * 0.135); c.fillStyle = '#0c0c0e'; c.fillRect(x, h * 0.135, 9, 6); c.fillStyle = '#fff'; c.fillRect(x + 1, h * 0.107, 3, 14); } }
    c.fillStyle = '#0b0b0c'; c.fillRect(0, h * 0.37, w, 30); c.fillStyle = k.trim; for (let i = 0; i < 13; i++) c.fillRect(i * 40 + 6, h * 0.37 + 7, 24, 16); c.fillRect(w / 2 - 26, h * 0.37 - 4, 52, 38);
    c.strokeStyle = k.trim; c.lineWidth = 9; c.strokeRect(4, -20, w - 8, h + 14);
  }));
}
function makeCoatFolded(d) {
  const g = new THREE.BoxGeometry(0.6, 0.07, 0.84, 10, 2, 14), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i), k = noise(x * 9 + 5, z * 9 + 5); if (p.getY(i) > 0) p.setY(i, 0.005 + k * 0.07); p.setX(i, x * (0.8 + z * 0.35 + k * 0.1)); }
  g.computeVertexNormals(); return G(mesh(g, new THREE.MeshStandardMaterial({ map: coatTex(d.v), roughness: 0.9 })));
}

export function buildItem(it) {
  init(); const d = it.d;
  switch (it.k) {
    case 'can': { const c = makeCan(d.open); if (d.open && !d.left) { c.scale.set(1.05, 0.86, 0.82); } return G(c); }
    case 'bottle': return bake(G(makeBottle(d.open, d.left)));
    case 'patty': return makePatty(d);
    case 'cheese': return G(mesh(cheeseGeo(false), M.cheese));
    case 'bun': return bake(makeBurger({ layers: [], closed: true }));
    case 'burger': return bake(makeBurger(d));
    case 'ball': return makeBall();
    case 'coat': return makeCoatFolded(d);
    case 'table': return makeTable();
    case 'grill': return makeGrill();
    case 'cooler': return makeCooler();
    case 'canpack': case 'crate': return makePack(it.k, d);
    case 'chair': return makeChair(it.id);
  }
}

// ---------- дом на колёсах ----------
export function makeRV() {
  init();
  const o = new THREE.Group(), cream = new THREE.MeshPhysicalMaterial({ color: '#efe6cf', roughness: 0.42, clearcoat: 0.5, clearcoatRoughness: 0.25 }), floorM = new THREE.MeshStandardMaterial({ roughness: 0.6, map: canvasTex(256, 512, (c) => { for (let i = 0; i < 8; i++) { c.fillStyle = ['#8a5e3a', '#7d5434', '#96683f', '#84593a'][i % 4]; c.fillRect(i * 32, 0, 31, 512); c.fillStyle = 'rgba(0,0,0,.25)'; c.fillRect(i * 32 + 31, 0, 1, 512); c.fillRect(i * 32, (i * 170) % 512, 32, 2); } }) });
  const win = new THREE.MeshPhysicalMaterial({ color: '#9fc0c4', roughness: 0.04, transparent: true, opacity: 0.1, side: THREE.DoubleSide, depthWrite: false }), chrome = M.steel, black = std('#1b1b1d', { roughness: 0.6 });
  const stripes = ['#f2b632', '#dc7a2a', '#a43d24'].map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.45 }));
  const rect = (x0, x1, y0, y1, r = 0.07) => { const p = new THREE.Path(); p.moveTo(x0 + r, y0); p.lineTo(x1 - r, y0); p.quadraticCurveTo(x1, y0, x1, y0 + r); p.lineTo(x1, y1 - r); p.quadraticCurveTo(x1, y1, x1 - r, y1); p.lineTo(x0 + r, y1); p.quadraticCurveTo(x0, y1, x0, y1 - r); p.lineTo(x0, y0 + r); p.quadraticCurveTo(x0, y0, x0 + r, y0); return p; };
  const arch = (z) => { const p = new THREE.Path(); p.moveTo(z - 0.55, -0.4); p.lineTo(z + 0.55, -0.4); p.absarc(z, -0.33, 0.55, 0, Math.PI, false); p.lineTo(z - 0.55, -0.4); return p; };
  // борта: форма в плоскости (z, y)
  const side = (left) => {
    const s = new THREE.Shape();
    s.moveTo(-4.7, -0.42); s.lineTo(-3.46, -0.42); s.absarc(-2.9, -0.36, 0.56, Math.PI, 0, true); s.lineTo(1.78, -0.42); s.absarc(2.35, -0.36, 0.56, Math.PI, 0, true);
    s.lineTo(3.05, -0.36); s.lineTo(3.05, 0.95); s.lineTo(2.98, 1.0); s.lineTo(2.76, 1.88); s.lineTo(3.46, 1.95); s.quadraticCurveTo(3.56, 2.12, 3.4, 2.3); s.lineTo(-4.58, 2.3); s.quadraticCurveTo(-4.7, 2.3, -4.7, 2.16); s.lineTo(-4.7, -0.42);
    const wins = left ? [[-3.05, -2.6, 1.52, 1.85], [-1.0, 0.45, 1.05, 1.75], [0.85, 1.5, 1.05, 1.75], [1.85, 2.62, 1.0, 1.78]] : [[-1.7, -0.2, 1.0, 1.75], [1.85, 2.62, 1.0, 1.78]];
    for (const w of wins) s.holes.push(rect(...w));
    if (!left) { const d = new THREE.Path(); d.moveTo(0.3, -0.12); d.lineTo(1.3, -0.12); d.lineTo(1.3, 2.0); d.lineTo(0.3, 2.0); d.lineTo(0.3, -0.12); s.holes.push(d); }
    const g = new THREE.ExtrudeGeometry(s, { depth: 0.06, bevelEnabled: false, curveSegments: 16 }); g.rotateY(-Math.PI / 2); // z->x… форма (z,y) встаёт вдоль Z
    const X = left ? 1.2 : -1.14; const p = new THREE.Group(); p.add(mesh(g, [cream, cream], X, 0, 0));
    const ig = new THREE.ShapeGeometry(s, 12).rotateY(-Math.PI / 2); if (left) flip(ig); p.add(mesh(ig, std('#d8c3a0', { side: THREE.DoubleSide }), left ? 1.135 : -1.135, 0, 0, { cast: false }));
    for (const w of wins) { const gm = mesh(B(0.012, w[3] - w[2], w[1] - w[0]), win, left ? 1.17 : -1.17, (w[2] + w[3]) / 2, (w[0] + w[1]) / 2, { cast: false, recv: false }); gm.renderOrder = 3; p.add(gm);
      const fr = new THREE.Shape(rect(w[0] - 0.035, w[1] + 0.035, w[2] - 0.035, w[3] + 0.035, 0.09).getPoints(6)); fr.holes.push(rect(...w)); const fg = new THREE.ExtrudeGeometry(fr, { depth: 0.012, bevelEnabled: false }); fg.rotateY(-Math.PI / 2); p.add(mesh(fg, black, left ? 1.212 : -1.2, 0, 0, { cast: false })); }
    // фирменные полосы с изломом вверх к корме
    stripes.forEach((m, i) => {
      const y0 = 0.36 + (2 - i) * 0.13, h = 0.105, segs = left ? [[-3.1, 3.05]] : [[-3.1, 0.3], [1.3, 3.05]], shapes = [];
      for (const [a, b] of segs) { const q = new THREE.Shape(); if (a < 0) { const k = i * 0.11; q.moveTo(-4.7, y0 + 1.42 - k * 0.2); q.lineTo(-4.32, y0 + 1.42 - k * 0.2); q.lineTo(a - 0.12 + k, y0 + 0.0); q.lineTo(b, y0); q.lineTo(b, y0 + h); q.lineTo(a - 0.06 + k, y0 + h); q.lineTo(-4.26, y0 + 1.42 + h - k * 0.2); q.lineTo(-4.7, y0 + 1.42 + h - k * 0.2); } else { q.moveTo(a, y0); q.lineTo(b, y0); q.lineTo(b, y0 + h); q.lineTo(a, y0 + h); } shapes.push(q); }
      const sg = new THREE.ExtrudeGeometry(shapes, { depth: 0.006, bevelEnabled: false }); sg.rotateY(-Math.PI / 2); p.add(mesh(sg, m, left ? 1.206 : -1.2, 0, 0, { cast: false }));
    });
    return p;
  };
  o.add(side(true), side(false));
  // пол, крыша, корма, нос
  const fl = mesh(B(2.28, 0.06, 7.7), floorM, 0, -0.03, -0.85); o.add(fl, mesh(B(2.2, 0.22, 7.5), black, 0, -0.17, -0.8));
  o.add(mesh(RB(2.42, 0.1, 8.18, 0.04), cream, 0, 2.29, -0.62), mesh(B(2.26, 0.02, 7.5), std('#e6dcc4', { emissive: '#e6dcc4', emissiveIntensity: 0.1 }), 0, 2.225, -0.9, { cast: false }));
  for (const s of [-1, 1]) o.add(mesh(Cy(0.018, 0.018, 7.8, 8), chrome, s * 1.15, 2.42, -0.65, { r: [Math.PI / 2, 0, 0] }));
  const rear = new THREE.Shape(); rear.moveTo(-1.2, -0.42); rear.lineTo(1.2, -0.42); rear.lineTo(1.2, 2.28); rear.lineTo(-1.2, 2.28); rear.holes.push(rect(-0.95, 0.35, 1.15, 1.85)); const rg = new THREE.ExtrudeGeometry(rear, { depth: 0.07, bevelEnabled: false }); o.add(mesh(rg, cream, 0, 0, -4.7));
  const rw = mesh(B(1.3, 0.7, 0.012), win, -0.3, 1.5, -4.66, { cast: false, recv: false }); rw.renderOrder = 3; o.add(rw);
  stripes.forEach((m, i) => o.add(mesh(B(2.4, 0.105, 0.006), m, 0, 0.36 + (2 - i) * 0.13 + 0.0525, -4.705, { cast: false })));
  o.add(mesh(RB(2.4, 0.18, 0.14, 0.04), chrome, 0, -0.36, -4.76), mesh(Cy(0.36, 0.36, 0.2, 22), black, -0.35, 0.45, -4.82, { r: [Math.PI / 2, 0, 0] }), mesh(Cy(0.2, 0.2, 0.21, 18), cream, -0.35, 0.45, -4.82, { r: [Math.PI / 2, 0, 0] }));
  for (const x of [0.55, 0.95]) o.add(mesh(Cy(0.016, 0.016, 2.75, 8), chrome, x, 1.1, -4.82)); for (let i = 0; i < 8; i++) o.add(mesh(Cy(0.014, 0.014, 0.4, 8), chrome, 0.75, -0.05 + i * 0.33, -4.82, { r: [0, 0, Math.PI / 2] }));
  // надстройка над кабиной
  o.add(mesh(RB(2.4, 0.4, 0.75, 0.08, 3), cream, 0, 2.1, 3.12)); stripes.forEach((m, i) => o.add(mesh(B(2.1 - i * 0.02, 0.05, 0.006), m, 0, 2.17 - i * 0.065, 3.497, { cast: false })));
  // лобовое стекло и капот
  const ws = mesh(B(2.27, 0.92, 0.015), win, 0, 1.44, 2.88, { r: [-0.245, 0, 0], cast: false, recv: false }); ws.renderOrder = 3; o.add(ws, mesh(B(0.04, 0.92, 0.04), black, 0, 1.44, 2.885, { r: [-0.245, 0, 0] }));
  const hs = new THREE.Shape(); hs.moveTo(2.95, -0.36); hs.lineTo(3.78, -0.36); hs.lineTo(3.82, 0.55); hs.quadraticCurveTo(3.8, 0.76, 3.6, 0.82); hs.lineTo(2.95, 1.0); const hg = new THREE.ExtrudeGeometry(hs, { depth: 2.1, bevelEnabled: true, bevelSize: 0.04, bevelThickness: 0.05, bevelSegments: 3 }); hg.rotateY(-Math.PI / 2); o.add(mesh(hg, cream, 1.05, 0, -0.04));
  stripes.forEach((m, i) => { for (const s of [-1, 1]) o.add(mesh(B(0.006, 0.105, 0.72), m, s * 1.104, 0.36 + (2 - i) * 0.13 + 0.0525, 3.4, { cast: false })); });
  o.add(mesh(RB(1.3, 0.36, 0.05, 0.03), black, 0, 0.28, 3.83)); for (let i = 0; i < 6; i++) o.add(mesh(B(1.24, 0.014, 0.02), chrome, 0, 0.14 + i * 0.056, 3.862)); o.add(mesh(RB(2.35, 0.2, 0.18, 0.06), chrome, 0, -0.28, 3.86));
  const plate = canvasTex(256, 64, (c) => { c.fillStyle = '#f1f3ee'; c.fillRect(0, 0, 256, 64); c.strokeStyle = '#1b1b1d'; c.lineWidth = 5; c.strokeRect(4, 4, 248, 56); c.fillStyle = '#1b1b1d'; c.font = `40px ${disp}`; c.textAlign = 'center'; c.fillText('WE R H3RE', 128, 47, 230); }); const pm = new THREE.MeshStandardMaterial({ map: plate, roughness: 0.5 });
  o.add(mesh(new THREE.PlaneGeometry(0.56, 0.14), pm, 0, -0.27, 3.955, { cast: false }), mesh(new THREE.PlaneGeometry(0.56, 0.14), pm, 0.08, -0.12, -4.712, { r: [0, Math.PI, 0], cast: false }));
  const head = new THREE.MeshStandardMaterial({ color: '#fff8e4', emissive: '#ffe9b8', emissiveIntensity: 0.1, roughness: 0.2 }), tail = new THREE.MeshStandardMaterial({ color: '#8f1512', emissive: '#ff2010', emissiveIntensity: 0.1, roughness: 0.3 }), amber = new THREE.MeshStandardMaterial({ color: '#d9861a', emissive: '#ff9a20', emissiveIntensity: 0.2 });
  for (const s of [-1, 1]) { o.add(mesh(Cy(0.135, 0.135, 0.06, 20), chrome, s * 0.84, 0.3, 3.83, { r: [Math.PI / 2, 0, 0] }), mesh(Cy(0.115, 0.115, 0.07, 20), head, s * 0.84, 0.3, 3.835, { r: [Math.PI / 2, 0, 0], cast: false }), mesh(B(0.2, 0.3, 0.03), tail, s * 1.05, 0.12, -4.71, { cast: false }), mesh(B(0.2, 0.07, 0.03), amber, s * 0.84, 0.08, 3.85, { cast: false })); for (const x of [0.5, 0.95]) o.add(mesh(RB(0.12, 0.05, 0.05, 0.02), amber, s * x, 2.3, 3.45, { cast: false }));
    const mr = G(mesh(Cy(0.012, 0.012, 0.34, 6), black, 0, 0, 0, { r: [0, 0, Math.PI / 2] }), mesh(RB(0.05, 0.3, 0.18, 0.02), black, s * 0.17, -0.06, 0), mesh(new THREE.PlaneGeometry(0.15, 0.26), new THREE.MeshStandardMaterial({ color: '#ffffff', metalness: 1, roughness: 0.03 }), s * 0.17, -0.06, -0.093, { r: [0, Math.PI, 0], cast: false })); mr.position.set(s * 1.32, 1.35, 2.85); o.add(mr); }
  // подножка, козырёк, кондиционер, багажник
  o.add(mesh(B(0.4, 0.04, 0.92), chrome, -1.4, -0.4, 0.8), mesh(B(0.04, 0.3, 0.05), black, -1.24, -0.25, 0.42), mesh(B(0.04, 0.3, 0.05), black, -1.24, -0.25, 1.18));
  o.add(mesh(RB(0.8, 0.24, 0.9, 0.06), M.white, 0, 2.46, -1.2), mesh(B(0.6, 0.02, 0.6), black, 0, 2.585, -1.2)); 
  const awT = canvasTex(256, 64, (c) => { for (let i = 0; i < 8; i++) { c.fillStyle = i % 2 ? '#efe6cf' : '#dc7a2a'; c.fillRect(i * 32, 0, 32, 64); } });
  const aw = new THREE.Group(); aw.position.set(-1.22, 2.24, -0.65); const cloth = mesh(new THREE.PlaneGeometry(3.6, 2.2, 1, 4).rotateX(-Math.PI / 2).rotateY(Math.PI / 2).translate(-1.1, 0, 0), new THREE.MeshStandardMaterial({ map: awT, side: THREE.DoubleSide, roughness: 0.85 })); const tilt = new THREE.Group(); tilt.rotation.z = 0.16; tilt.add(cloth); aw.add(tilt);
  const poles = new THREE.Group(); for (const s of [-1, 1]) poles.add(mesh(Cy(0.018, 0.018, 2.75, 7), chrome, -2.16, -1.7, s * 1.75)); aw.add(poles, mesh(Cy(0.05, 0.05, 3.7, 10), M.white, 0, 0.02, 0, { r: [Math.PI / 2, 0, 0] })); o.add(aw);
  // ---- салон ----
  const cab = std('#a9713f', { roughness: 0.55 }), front = std('#b98250', { roughness: 0.5 }), topM = std('#ded8ca', { roughness: 0.3 }), fab = std('#c8502b', { roughness: 0.95 }), fab2 = std('#e0a83a', { roughness: 0.95 }), wallM = std('#e6dcc4', { roughness: 0.7 }), tile = std('#dbe8e4', { roughness: 0.25 }), mint = std('#7fb3a8', { roughness: 0.35 });
  const box = (x0, x1, y0, y1, z0, z1, m, r = 0.015) => mesh(RB(x1 - x0, y1 - y0, z1 - z0, Math.min(r, (y1 - y0) / 2.1, (x1 - x0) / 2.1, (z1 - z0) / 2.1)), m, (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, { cast: false });
  const moving = [], hinge = (x, y, z, ...kids) => { const g = new THREE.Group(); g.position.set(x, y, z); g.add(...kids); o.add(g); moving.push(g); return g; }, water = new THREE.MeshStandardMaterial({ color: '#cdeef5', transparent: true, opacity: 0.55, roughness: 0.05, depthWrite: false });
  // входная дверь: петли у переднего края проёма
  const dw = new THREE.Shape(); dw.moveTo(-0.995, -0.11); dw.lineTo(-0.005, -0.11); dw.lineTo(-0.005, 1.99); dw.lineTo(-0.995, 1.99); dw.holes.push(rect(-0.8, -0.2, 1.05, 1.75)); const dg = new THREE.ExtrudeGeometry(dw, { depth: 0.045, bevelEnabled: false }); dg.rotateY(-Math.PI / 2);
  const dGlass = mesh(B(0.012, 0.7, 0.6), win, -0.02, 1.4, -0.5, { cast: false, recv: false }); dGlass.renderOrder = 3;
  const door = hinge(-1.155, 0, 1.3, mesh(dg, cream), dGlass, ...stripes.map((m, i) => mesh(B(0.006, 0.105, 0.985), m, -0.049, 0.36 + (2 - i) * 0.13 + 0.0525, -0.5, { cast: false })), mesh(RB(0.05, 0.035, 0.14, 0.012), chrome, -0.07, 0.92, -0.88), mesh(RB(0.05, 0.035, 0.14, 0.012), chrome, 0.03, 0.92, -0.88));
  // кухня: пустые внутри шкафы, мойка и плита
  o.add(box(0.62, 1.12, 0.0, 0.08, -1.3, 0.75, black), box(0.62, 1.12, 0.08, 0.1, -1.3, 0.75, cab), box(1.09, 1.12, 0.08, 0.88, -1.3, 0.75, cab), box(0.57, 1.13, 0.88, 0.92, -1.3, 0.77, topM)); for (const z of [-1.29, -0.275, 0.74]) o.add(box(0.61, 1.12, 0.08, 0.88, z - 0.012, z + 0.012, cab)); o.add(box(0.61, 1.1, 0.46, 0.475, -1.28, 0.73, cab));
  const pot = (x, y, z, r, h, m) => mesh(Cy(r, r * 0.94, h, 16), m, x, y + h / 2, z, { cast: false }); const jars = ['#a43d24', '#4a7034', '#f2b632', '#ecebe4'].map((c) => std(c, { roughness: 0.4 }));
  o.add(pot(0.84, 0.1, -1.0, 0.13, 0.17, chrome), pot(0.84, 0.1, -0.6, 0.11, 0.13, M.iron), pot(0.86, 0.475, -1.05, 0.12, 0.05, M.white), pot(0.86, 0.525, -1.05, 0.12, 0.02, mint), pot(0.86, 0.1, 0.0, 0.1, 0.24, std('#2f7f86')), pot(0.84, 0.1, 0.4, 0.14, 0.2, std('#5b6e3a')));
  for (let i = 0; i < 4; i++) o.add(pot(0.82 + (i % 2) * 0.08, 0.475, -0.12 + i * 0.17, 0.05, 0.15, jars[i]), pot(0.93, 1.84, -1.1 + i * 0.16, 0.045, 0.1, jars[(i + 1) % 4]), pot(0.93, 1.84, -0.1 + i * 0.18, 0.05, 0.14, jars[i]));
  const cupboards = [[-0.783], [0.232]].map(([z]) => [-1, 1].map((q) => hinge(0.6, 0, z + q * 0.495, mesh(RB(0.02, 0.75, 0.485, 0.008), front, 0, 0.48, -q * 0.245, { cast: false }), mesh(Cy(0.007, 0.007, 0.12, 8), chrome, -0.025, 0.68, -q * 0.44, { cast: false }))));
  o.add(box(0.82, 1.12, 1.8, 1.82, -1.25, 0.75, cab), box(1.1, 1.12, 1.8, 2.2, -1.25, 0.75, cab)); for (const z of [-1.24, -0.26, 0.74]) o.add(box(0.81, 1.12, 1.8, 2.2, z - 0.012, z + 0.012, cab));
  const flaps = [-0.75, 0.24].map((z) => hinge(0.8, 2.2, z, mesh(RB(0.02, 0.39, 0.96, 0.008), front, 0, -0.2, 0, { cast: false }), mesh(Cy(0.007, 0.007, 0.16, 8), chrome, -0.025, -0.34, 0, { r: [Math.PI / 2, 0, 0], cast: false })));
  o.add(mesh(new THREE.RingGeometry(0.15, 0.2, 4, 1, Math.PI / 4).rotateX(-Math.PI / 2), chrome, 0.86, 0.926, 0.1, { s: [1, 1, 1.35], cast: false }), mesh(B(0.23, 0.006, 0.31), std('#6d7376', { metalness: 0.7, roughness: 0.35 }), 0.86, 0.922, 0.1, { cast: false }), mesh(Cy(0.02, 0.02, 0.008, 10), black, 0.86, 0.927, 0.1, { cast: false }));
  o.add(mesh(Cy(0.014, 0.018, 0.22, 10), chrome, 1.05, 1.03, 0.1, { cast: false }), mesh(new THREE.TorusGeometry(0.075, 0.012, 8, 16, Math.PI), chrome, 0.975, 1.135, 0.1, { cast: false }), mesh(Cy(0.011, 0.011, 0.05, 8), chrome, 1.05, 0.96, 0.18, { cast: false }), mesh(B(0.05, 0.012, 0.014), chrome, 1.03, 0.99, 0.18, { cast: false }));
  const stream = mesh(Cy(0.009, 0.012, 0.21, 8), water, 0.9, 1.03, 0.1, { cast: false }); stream.renderOrder = 4; o.add(stream);
  o.add(box(0.63, 1.09, 0.918, 0.926, -1.24, -0.5, black)); const flameM = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.08, 0.32, 1.9) }), flames = {};
  for (const [k, z] of [['s1', -0.69], ['s2', -1.05]]) {
    o.add(mesh(Cy(0.055, 0.06, 0.014, 16), M.steel, 0.86, 0.93, z, { cast: false })); for (let i = 0; i < 6; i++) { const a = (i * Math.PI) / 3; o.add(mesh(B(0.12, 0.008, 0.01), M.iron, 0.86 + Math.cos(a) * 0.09, 0.941, z + Math.sin(a) * 0.09, { r: [0, -a, 0], cast: false })); } o.add(mesh(new THREE.TorusGeometry(0.15, 0.005, 6, 24), M.iron, 0.86, 0.941, z, { r: [Math.PI / 2, 0, 0], cast: false }), mesh(Cy(0.02, 0.022, 0.025, 12), chrome, 0.655, 0.935, z, { cast: false }));
    const l = []; for (let i = 0; i < 16; i++) { const a = (i / 16) * 6.283; l.push(new THREE.ConeGeometry(0.007, 0.032, 5).translate(Math.cos(a) * 0.075, 0.942, Math.sin(a) * 0.075)); } flames[k] = mesh(mergeGeometries(l), flameM, 0.86, 0, z, { cast: false }); o.add(flames[k]);
  }
  // холодильник с полками
  const iceW = std('#f2f5f4', { roughness: 0.3, emissive: '#dff2ff', emissiveIntensity: 0.12 }); o.add(box(0.56, 1.12, 0, 0.06, -2.0, -1.3, mint), box(0.56, 1.12, 1.69, 1.75, -2.0, -1.3, mint), box(0.56, 1.12, 0, 1.75, -2.0, -1.96, mint), box(0.56, 1.12, 0, 1.75, -1.34, -1.3, mint), box(1.06, 1.12, 0.06, 1.69, -1.96, -1.34, iceW), box(0.58, 1.07, 0.06, 1.69, -1.962, -1.95, iceW), box(0.58, 1.07, 0.06, 1.69, -1.35, -1.338, iceW), box(0.58, 1.07, 0.06, 0.07, -1.96, -1.34, iceW)); for (const y of [0.5, 0.86, 1.22]) o.add(box(0.6, 1.07, y, y + 0.012, -1.95, -1.35, iceW, 0.004));
  for (let i = 0; i < 6; i++) { const x = 0.72 + (i % 2) * 0.22, z = -1.83 + Math.floor(i / 2) * 0.19, put = (m, y) => { m.position.set(x, y, z); m.traverse((c) => { c.castShadow = false; }); o.add(m); }; if (i < 4) put(makeBurger({ layers: [], closed: true }), 1.234); put(makePatty({ a: 0, b: 0 }), 0.892); if (i < 4) put(mesh(cheeseGeo(false), M.cheese), 0.52 + (i % 3) * 0.004); put(makeCan(false), 0.147); }
  const fridge = hinge(0.545, 0, -1.995, mesh(RB(0.05, 1.7, 0.69, 0.02), mint, 0, 0.88, 0.345, { cast: false }), mesh(RB(0.03, 0.42, 0.025, 0.01), chrome, -0.045, 1.05, 0.62, { cast: false }), mesh(B(0.006, 0.014, 0.68), black, -0.026, 1.4, 0.345, { cast: false }), mesh(RB(0.07, 0.05, 0.6, 0.01), iceW, 0.05, 0.5, 0.345, { cast: false }), mesh(RB(0.07, 0.05, 0.6, 0.01), iceW, 0.05, 1.05, 0.345, { cast: false }));
  // столик с диванами
  for (const [z0, z1, zb] of [[-1.98, -1.45, -1.94], [-0.48, 0.05, 0.01]]) o.add(box(-1.12, -0.5, 0, 0.36, z0, z1, cab), box(-1.12, -0.5, 0.36, 0.46, z0, z1, fab, 0.04), box(-1.12, -0.5, 0.46, 1.0, zb - 0.05, zb + 0.05, fab, 0.04));
  o.add(box(-1.12, -0.48, 0.69, 0.74, -1.32, -0.62, topM), mesh(Cy(0.03, 0.05, 0.69, 10), chrome, -0.8, 0.345, -0.97, { cast: false }));
  // ванная
  o.add(box(0.18, 1.12, 0, 2.2, -2.2, -2.15, wallM, 0.004), box(0.18, 1.12, 0, 2.2, -3.45, -3.4, wallM, 0.004), box(0.18, 0.22, 0, 2.2, -2.42, -2.16, wallM, 0.004), box(0.18, 0.22, 0, 2.2, -3.44, -3.16, wallM, 0.004), box(0.18, 0.22, 2.0, 2.2, -3.17, -2.41, wallM, 0.004));
  o.add(box(0.225, 1.13, 0, 2.19, -2.215, -2.2, tile, 0.003), box(0.225, 1.13, 0, 2.19, -3.4, -3.385, tile, 0.003), box(1.105, 1.13, 0, 1.48, -3.4, -2.2, tile, 0.003), box(0.225, 1.12, 0, 0.012, -3.4, -2.2, tile, 0.003), box(0.23, 1.11, 0.0, 0.05, -2.74, -2.71, M.white), box(0.7, 1.12, 0, 0.16, -3.39, -2.25, tile, 0.03), mesh(Cy(0.04, 0.04, 0.006, 14), chrome, 0.68, 0.016, -3.05, { cast: false }));
  const acc = new THREE.Group(); for (let i = 0; i < 7; i++) acc.add(mesh(B(0.022, 1.96, 0.11), i % 2 ? topM : wallM, i % 2 ? 0.012 : -0.004, 1.0, -0.053 - i * 0.105, { cast: false })); acc.add(mesh(RB(0.03, 0.16, 0.025, 0.01), chrome, -0.03, 1.02, -0.69, { cast: false }), mesh(RB(0.03, 0.16, 0.025, 0.01), chrome, 0.045, 1.02, -0.69, { cast: false })); const bath = hinge(0.2, 0, -2.42, acc);
  const por = std('#f7f8f6', { roughness: 0.15 }); o.add(mesh(lathe([[0, 0], [0.12, 0], [0.1, 0.1], [0.11, 0.2], [0.18, 0.34], [0.19, 0.38], [0.15, 0.385], [0.12, 0.3], [0, 0.22]], 24), por, 0.8, 0.012, -2.45, { s: [1.12, 1, 1], cast: false }), mesh(new THREE.TorusGeometry(0.155, 0.026, 8, 26), M.white, 0.8, 0.405, -2.45, { r: [Math.PI / 2, 0, 0], s: [1.12, 1, 0.6], cast: false }), box(0.97, 1.11, 0.36, 0.78, -2.65, -2.25, por, 0.03), mesh(Cy(0.025, 0.025, 0.015, 14), chrome, 1.04, 0.785, -2.45, { cast: false }), mesh(Cy(0.17, 0.17, 0.018, 24), M.white, 0.965, 0.59, -2.45, { r: [0, 0, 1.45], cast: false }), mesh(Cy(0.055, 0.055, 0.1, 16), M.white, 0.45, 0.75, -2.245, { r: [0, 0, Math.PI / 2], cast: false }));
  const swirl = mesh(new THREE.CircleGeometry(0.11, 20), water, 0.8, 0.27, -2.45, { r: [-Math.PI / 2, 0, 0], cast: false }); o.add(swirl);
  o.add(mesh(Cy(0.009, 0.009, 1.0, 8), chrome, 0.72, 1.6, -3.36, { cast: false }), mesh(Cy(0.009, 0.009, 0.3, 8), chrome, 0.72, 2.08, -3.22, { r: [Math.PI / 2, 0, 0], cast: false }), mesh(Cy(0.03, 0.085, 0.04, 18), chrome, 0.72, 2.05, -3.07, { cast: false }), mesh(RB(0.2, 0.05, 0.05, 0.02), chrome, 0.72, 1.12, -3.35, { cast: false }), mesh(Cy(0.028, 0.028, 0.05, 12), std('#2f7f86'), 0.6, 1.12, -3.35, { r: [0, 0, Math.PI / 2], cast: false }), mesh(Cy(0.028, 0.028, 0.05, 12), stripes[2], 0.84, 1.12, -3.35, { r: [0, 0, Math.PI / 2], cast: false }));
  const rain = []; for (let i = 0; i < 46; i++) { const a = i * 2.4, r = 0.012 * Math.sqrt(i); rain.push(Cy(0.0022, 0.0022, 0.24, 4).translate(Math.cos(a) * r * 1.6, 0.2 + ((i * 0.7549) % 1) * 1.7, Math.sin(a) * r * 1.6)); } const rainM = mesh(mergeGeometries(rain), water, 0.72, 0, -3.07, { cast: false }); rainM.renderOrder = 4; o.add(rainM);
  // шкаф с одеждой
  o.add(box(-1.12, -0.62, 0, 2.2, -3.4, -2.1, cab)); for (const z of [-3.07, -2.43]) o.add(box(-0.622, -0.6, 0.08, 2.1, z - 0.31, z + 0.31, front), mesh(Cy(0.007, 0.007, 0.2, 8), chrome, -0.585, 1.05, z + (z < -2.7 ? 0.25 : -0.25), { cast: false })); o.add(box(-0.602, -0.596, 0.5, 1.95, -3.3, -2.86, new THREE.MeshStandardMaterial({ color: '#ffffff', metalness: 1, roughness: 0.04 }), 0.002));
  // кровать поперёк кормы
  const quilt = canvasTex(256, 256, (c) => { const p = ['#c8502b', '#f2b632', '#2f7f86', '#efe6cf', '#a43d24', '#7fb3a8']; for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) { c.fillStyle = p[(x * 3 + y * 5 + (x * y) % 3) % 6]; c.fillRect(x * 32, y * 32, 32, 32); c.fillStyle = 'rgba(255,255,255,.25)'; c.beginPath(); c.moveTo(x * 32, y * 32); c.lineTo(x * 32 + 32, y * 32); c.lineTo(x * 32, y * 32 + 32); c.fill(); } });
  o.add(box(-1.12, 1.12, 0, 0.34, -4.62, -3.47, cab), box(-1.12, 1.12, 0.34, 0.5, -4.62, -3.49, M.white, 0.06), box(-1.13, 0.45, 0.44, 0.535, -4.61, -3.48, new THREE.MeshStandardMaterial({ map: quilt, roughness: 0.95 }), 0.04)); for (const z of [-3.78, -4.32]) o.add(box(0.62, 1.08, 0.5, 0.62, z - 0.23, z + 0.23, M.white, 0.055));
  const curt = (x, y, z, w, r) => { const g = new THREE.PlaneGeometry(w, 0.66, 12, 1), p = g.attributes.position; for (let i = 0; i < p.count; i++) p.setZ(i, Math.sin(p.getX(i) * 60) * 0.015); g.computeVertexNormals(); o.add(mesh(g, std('#e0a83a', { side: THREE.DoubleSide, roughness: 1 }), x, y, z, { r: [0, r, 0], cast: false })); };
  curt(-1.08, 1.4, -1.62, 0.26, Math.PI / 2); curt(-1.08, 1.4, -0.28, 0.26, Math.PI / 2); curt(1.08, 1.4, -0.94, 0.2, Math.PI / 2); curt(1.08, 1.4, 0.4, 0.2, Math.PI / 2); curt(-0.85, 1.5, -4.57, 0.3, 0); curt(0.25, 1.5, -4.57, 0.3, 0);
  // кабина
  for (const s of [-1, 1]) o.add(box(s * 0.52 - 0.27, s * 0.52 + 0.27, 0.12, 0.45, 1.82, 2.36, fab2, 0.06), box(s * 0.52 - 0.25, s * 0.52 + 0.25, 0.42, 1.12, 1.7, 1.82, fab2, 0.05), box(s * 0.52 - 0.14, s * 0.52 + 0.14, 1.14, 1.34, 1.71, 1.8, fab2, 0.04), mesh(Cy(0.08, 0.12, 0.13, 10), black, s * 0.52, 0.06, 2.08, { cast: false }));
  const dash = std('#3b2c22', { roughness: 0.7 }); o.add(box(-1.12, 1.12, 0.45, 0.93, 2.68, 3.0, dash, 0.05), box(-1.13, 1.13, 0.88, 1.01, 2.9, 3.03, dash, 0.03)); for (const x of [-0.94, 0.94]) o.add(box(x - 0.2, x + 0.2, 0, 0.14, 1.9, 2.8, black, 0.04)); o.add(box(0.28, 0.78, 0.86, 1.05, 2.72, 2.9, black, 0.05));
  const dial = (x) => mesh(new THREE.CircleGeometry(0.06, 24), new THREE.MeshStandardMaterial({ map: canvasTex(128, 128, (c) => { c.fillStyle = '#0d1512'; c.fillRect(0, 0, 128, 128); c.strokeStyle = '#f7e8c0'; c.lineWidth = 5; for (let i = 0; i < 9; i++) { const a = 2.4 + i * 0.56; c.beginPath(); c.moveTo(64 + Math.cos(a) * 44, 64 + Math.sin(a) * 44); c.lineTo(64 + Math.cos(a) * 56, 64 + Math.sin(a) * 56); c.stroke(); } }), emissive: '#ffcf80', emissiveIntensity: 0.18 }), x, 0.975, 2.716, { r: [0, Math.PI, 0], cast: false });
  const needle = mesh(B(0.006, 0.05, 0.004).translate(0, 0.02, 0), std('#ff5a2a', { emissive: '#ff3a10' }), 0.61, 0.975, 2.708, { cast: false }); o.add(dial(0.61), dial(0.44), needle);
  const wheel = new THREE.Group(); wheel.add(mesh(new THREE.TorusGeometry(0.19, 0.016, 8, 28), black, 0, 0, 0, { cast: false }), mesh(Cy(0.05, 0.05, 0.03, 14), chrome, 0, 0, 0, { r: [Math.PI / 2, 0, 0], cast: false })); for (let i = 0; i < 3; i++) wheel.add(mesh(B(0.02, 0.18, 0.012).translate(0, 0.09, 0).rotateZ((i * Math.PI * 2) / 3 + Math.PI), chrome, 0, 0, 0, { cast: false })); const wt = new THREE.Group(); wt.position.set(0.52, 0.94, 2.5); wt.rotation.x = 0.45; wt.add(wheel); o.add(wt, mesh(Cy(0.02, 0.025, 0.3, 8), black, 0.52, 0.87, 2.62, { r: [1.95, 0, 0], cast: false }));
  const radioM = new THREE.MeshStandardMaterial({ color: '#1a2420', emissive: '#ffb648', emissiveIntensity: 0 }); o.add(box(-0.17, 0.17, 0.71, 0.89, 2.655, 2.7, black, 0.012), mesh(B(0.17, 0.05, 0.006), radioM, 0, 0.83, 2.652, { cast: false })); for (const s of [-1, 1]) o.add(mesh(Cy(0.022, 0.022, 0.03, 14), chrome, s * 0.125, 0.79, 2.645, { r: [Math.PI / 2, 0, 0], cast: false })); for (let i = 0; i < 5; i++) o.add(mesh(B(0.026, 0.018, 0.01), chrome, -0.068 + i * 0.034, 0.755, 2.65, { cast: false }));
  const hula = new THREE.Group(); hula.position.set(-0.05, 0.93, 2.84); hula.add(mesh(new THREE.ConeGeometry(0.035, 0.07, 10), std('#4a7034'), 0, 0.045, 0, { cast: false }), mesh(new THREE.ConeGeometry(0.026, 0.06, 10), std('#5d8a40'), 0, 0.085, 0, { cast: false }), mesh(new THREE.SphereGeometry(0.012, 8, 6), M.cap, 0, 0.12, 0, { cast: false })); o.add(hula);
  const mirM = new THREE.MeshBasicMaterial({ color: '#7f8c90' }), mirror = mesh(new THREE.PlaneGeometry(0.3, 0.1), mirM, 0.27, 1.55, 2.655, { r: [0, Math.PI, 0], cast: false, recv: false }); o.add(mirror, mesh(RB(0.32, 0.12, 0.02, 0.009), black, 0.27, 1.55, 2.668, { cast: false }), mesh(Cy(0.008, 0.008, 0.2, 8), black, 0.27, 1.69, 2.71, { r: [0.5, 0, 0], cast: false }));
  o.add(mesh(RB(0.02, 0.14, 0.09, 0.006), M.white, -1.125, 1.25, 1.46, { cast: false })); const sw1 = mesh(B(0.02, 0.05, 0.03), M.white, -1.11, 1.25, 1.46, { cast: false }); o.add(sw1);
  const lampM = new THREE.MeshStandardMaterial({ color: '#fff3d6', emissive: '#ffdf9e', emissiveIntensity: 1 }); o.add(mesh(Cy(0.12, 0.12, 0.02, 16), lampM, 0, 2.2, -0.3, { cast: false }), mesh(Cy(0.09, 0.09, 0.02, 16), lampM, 0.66, 2.2, -2.7, { cast: false }), mesh(Cy(0.09, 0.09, 0.02, 16), lampM, 0, 2.2, -3.9, { cast: false }));
  const inL = new THREE.PointLight('#ffd49a', 4, 7, 1.6); inL.position.set(-0.05, 1.9, -0.9); o.add(inL);
  const spot = new THREE.SpotLight('#ffe6b0', 0, 70, 0.62, 0.6, 1.25); spot.position.set(0, 0.45, 3.9); spot.target.position.set(0, -1.1, 16); o.add(spot, spot.target);
  // колёса
  const tyre = std('#19191a', { roughness: 0.95 }), wheels = RV.wheels.map((c) => {
    const st = new THREE.Group(), sp = new THREE.Group(), s = Math.sign(c[0]); st.position.set(c[0], 0, c[2]);
    sp.add(mesh(lathe([[0.25, -0.13], [0.39, -0.13], [0.42, -0.1], [0.42, 0.1], [0.39, 0.13], [0.25, 0.13]], 28), tyre, 0, 0, 0, { r: [0, 0, Math.PI / 2] }), mesh(Cy(0.26, 0.26, 0.2, 22), std('#e9e2cf'), 0, 0, 0, { r: [0, 0, Math.PI / 2] }), mesh(Cy(0.11, 0.14, 0.05, 16), chrome, s * 0.115, 0, 0, { r: [0, 0, (-s * Math.PI) / 2] }));
    for (let i = 0; i < 6; i++) sp.add(mesh(Cy(0.022, 0.022, 0.215, 8), black, 0, Math.sin(i * 1.047) * 0.19, Math.cos(i * 1.047) * 0.19, { r: [0, 0, Math.PI / 2], cast: false }));
    st.add(sp); o.add(st); return { st, sp };
  });
  bake(o, new Set([aw, wheel, needle, hula, mirror, sw1, stream, rainM, swirl, flames.s1, flames.s2, ...moving, ...wheels.map((w) => w.st)]));
  moving.forEach((g) => bake(g)); o.userData.mirror = mirror; o.userData.flush = 0; const op = {}; let rot = 0, awk = 1, sw = 0;
  o.userData.tick = (s, dt, t, night) => { // s: разобранный снимок с сервера
    rot += (s.speed * dt) / RV.wheelR; sw = lerp(sw, s.steer, 0.3);
    wheels.forEach((w, i) => { w.st.position.y = RV.wheels[i][1] - s.susp[i]; w.sp.rotation.x = rot; if (i < 2) w.st.rotation.y = s.steer; });
    wheel.rotation.z = -sw * 5; needle.rotation.z = 2.2 - Math.min(1, Math.abs(s.speed) / 20) * 4.4; hula.rotation.z = Math.sin(t * 9) * Math.min(0.5, Math.abs(s.speed) * 0.04);
    const L = s.fl & 1; head.emissiveIntensity = L ? 6 : 0.1; tail.emissiveIntensity = s.fl & 2 ? 5 : L ? 1.4 : 0.1; spot.intensity = L ? 230 : 0;
    const st = s.st || {}; for (const k of ['door', 'bath', 'fridge', 'c1', 'c2', 'c3', 'c4']) { const g = st[k] ? 1 : 0; op[k] = (op[k] ?? g) + clamp(g - (op[k] ?? g), -dt * 2.6, dt * 2.6); } const e = (k) => op[k] * op[k] * (3 - 2 * op[k]);
    door.rotation.y = e('door') * 1.66; bath.scale.z = 1 - e('bath') * 0.8; fridge.rotation.y = -e('fridge') * 1.7; iceW.emissiveIntensity = 0.12 + e('fridge') * 0.15;
    cupboards.forEach((c, i) => c.forEach((g, q) => { g.rotation.y = (q ? 1 : -1) * e('c' + (i + 1)) * 1.75; })); flaps.forEach((g, i) => { g.rotation.z = -e('c' + (i + 3)) * 1.45; });
    stream.visible = !!st.tap; stream.scale.x = stream.scale.z = 1 + Math.sin(t * 40) * 0.12; rainM.visible = !!st.shower; rainM.position.y = -((t * 5) % 0.24); for (const k in flames) { flames[k].visible = !!st[k]; flames[k].scale.y = 1 + Math.sin(t * 31 + k.length) * 0.02; }
    if (o.userData.flush > 0) { o.userData.flush -= dt; swirl.rotation.z += dt * 14; swirl.position.y = 0.25 + Math.sin(Math.min(1, o.userData.flush / 2.4) * Math.PI) * 0.07; swirl.scale.setScalar(1 + Math.sin(t * 22) * 0.06); }
    radioM.emissiveIntensity = st.radio ? 1.6 + Math.sin(t * 9) * 0.3 : 0; sw1.rotation.z = st.light ? 0.3 : -0.3;
    lampM.emissiveIntensity = st.light ? 0.9 + night * 2.4 : 0.05; inL.intensity = st.light ? 1.8 + night * 6 : 0;
    const open = !(s.fl & 4) && Math.abs(s.speed) < 0.4; awk = clamp(awk + (open ? dt : -dt * 1.6) / 1.4, 0, 1); const k = awk * awk * (3 - 2 * awk);
    tilt.scale.x = Math.max(0.001, k); tilt.visible = k > 0.01; poles.visible = k > 0.98;
  };
  return o;
}
function flip(g) { const n = g.attributes.normal; for (let i = 0; i < n.count; i++) n.setX(i, -n.getX(i)); }
