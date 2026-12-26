// Детерминированный мир: один и тот же код строит рельеф на сервере (физика) и в браузере (картинка).

export const SIZE = 640;
export const CELLS = 256;
export const STEP = SIZE / CELLS;
export const HALF = SIZE / 2;
export const WATER = 0;
const N1 = CELLS + 1;

export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, v) => {
  const t = clamp((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

export function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hash2(x, y) {
  let h = Math.imul(x, 374761393) + Math.imul(y, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
export function noise(x, y) {
  const xi = Math.floor(x), yi = Math.floor(y);
  const xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  return lerp(
    lerp(hash2(xi, yi), hash2(xi + 1, yi), u),
    lerp(hash2(xi, yi + 1), hash2(xi + 1, yi + 1), u), v);
}
export function fbm(x, y, oct = 4) {
  let a = 0.5, s = 0, n = 0;
  for (let i = 0; i < oct; i++) {
    s += a * noise(x, y); n += a;
    x = x * 2.03 + 17.1; y = y * 2.03 - 9.7; a *= 0.5;
  }
  return s / n;
}

export const lakeR = (t) =>
  88 + 12 * Math.sin(2 * t + 0.6) + 7 * Math.sin(3 * t + 2) + 4 * Math.sin(5 * t + 1);
/** Расстояние до берега: минус — вода, плюс — суша. */
export const shoreDist = (x, z) => Math.hypot(x, z) - lakeR(Math.atan2(z, x));

const campZ = lakeR(Math.PI / 2) + 17;
export const CAMP = { x: 0, z: campZ, y: 1.5, r: 18 };

// ---------- дороги ----------
const roadPts = []; // x, z, h
function addPolyline(ctrl, closed) {
  const n = ctrl.length;
  const at = (i) => (closed ? ctrl[(i + n) % n] : ctrl[clamp(i, 0, n - 1)]);
  const segs = closed ? n : n - 1;
  for (let i = 0; i < segs; i++) {
    const p0 = at(i - 1), p1 = at(i), p2 = at(i + 1), p3 = at(i + 2);
    const L = Math.hypot(p2[0] - p1[0], p2[1] - p1[1]);
    const k = Math.max(2, Math.ceil(L / 1.6));
    for (let j = 0; j < k; j++) {
      const t = j / k, t2 = t * t, t3 = t2 * t;
      const c = (a) => 0.5 * (2 * p1[a] + (p2[a] - p0[a]) * t +
        (2 * p0[a] - 5 * p1[a] + 4 * p2[a] - p3[a]) * t2 +
        (3 * p1[a] - p0[a] - 3 * p2[a] + p3[a]) * t3);
      roadPts.push([c(0), c(1), c(2)]);
    }
  }
}
const angDist = (a, b) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
function loopPoint(t) {
  const r = 88 + 12 * Math.sin(2 * t + 0.6) + 7 * Math.sin(3 * t + 2) + 38 + 5 * Math.sin(4 * t + 0.4);
  const w = smooth(0.3, 1.0, angDist(t, Math.PI / 2));
  const h = 1.7 + w * (3 + 2.2 * Math.sin(5 * t) + 9 * smooth(1.3, 0.2, angDist(t, -Math.PI / 2 - 0.4)));
  return [r * Math.cos(t), r * Math.sin(t), h];
}
const loopCtrl = [];
for (let i = 0; i < 48; i++) loopCtrl.push(loopPoint((i / 48) * Math.PI * 2));
addPolyline(loopCtrl, true);
export const LOOP_COUNT = roadPts.length;

const S0 = -0.45;
const s0 = loopPoint(S0);
const pol = (t, r, h) => [r * Math.cos(t), r * Math.sin(t), h];
export const PEAK = { t: 0.86, r: 236, h: 38 };
addPolyline([
  s0, pol(-0.36, 152, s0[2] + 2), pol(-0.2, 172, 10), pol(0.0, 186, 15), pol(0.2, 192, 20),
  pol(0.4, 202, 25), pol(0.58, 216, 30), pol(0.73, 230, 35), pol(PEAK.t, PEAK.r, PEAK.h),
], false);
export const ROAD = roadPts;
export const peakPos = { x: PEAK.r * Math.cos(PEAK.t), z: PEAK.r * Math.sin(PEAK.t) };

// ---------- рельеф ----------
export const heights = new Float32Array(N1 * N1);   // [iz * N1 + ix]
export const roadDist = new Float32Array(N1 * N1);

(function build() {
  // Дороги раскладываем по корзинам, чтобы быстро искать ближайшую точку.
  const B = 20, bins = new Map();
  roadPts.forEach((p, i) => {
    const k = Math.floor(p[0] / B) + ',' + Math.floor(p[1] / B);
    if (!bins.has(k)) bins.set(k, []);
    bins.get(k).push(i);
  });
  for (let iz = 0; iz < N1; iz++) for (let ix = 0; ix < N1; ix++) {
    const x = ix * STEP - HALF, z = iz * STEP - HALF;
    const r = Math.hypot(x, z), d = shoreDist(x, z);
    let h;
    if (d < 0) h = -7 * smooth(0, 46, -d) - 0.12 * smooth(0, 3, -d);
    else {
      h = 1.5 * smooth(0, 11, d);
      h += smooth(14, 95, d) * 20 * Math.pow(fbm(x * 0.014 + 5, z * 0.014 + 2, 4), 1.4);
      h += (fbm(x * 0.09, z * 0.09, 2) - 0.5) * 0.7 * smooth(8, 25, d);
      const m = smooth(205, 330, r);
      const north = 0.75 + 0.45 * smooth(0.2, -1, z / (r + 1));
      h += m * 62 * north * (0.35 + 0.9 * Math.abs(fbm(x * 0.012 + 40, z * 0.012 + 11, 4) - 0.35) * 2);
    }
    // лагерь — ровная поляна
    const cd = Math.hypot(x - CAMP.x, z - CAMP.z);
    h = lerp(h, CAMP.y, (1 - smooth(CAMP.r, CAMP.r + 12, cd)) * smooth(3, 9, d));
    // дорога
    let best = 1e9, bh = 0;
    const bx = Math.floor(x / B), bz = Math.floor(z / B);
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
      const arr = bins.get((bx + a) + ',' + (bz + b));
      if (arr) for (const i of arr) {
        const p = roadPts[i], q = (p[0] - x) ** 2 + (p[1] - z) ** 2;
        if (q < best) { best = q; bh = p[2]; }
      }
    }
    let rd = Math.sqrt(best);
    if (rd < 22) h = lerp(h, bh, 1 - smooth(4, 21, rd));
    // смотровая площадка
    const pd = Math.hypot(x - peakPos.x, z - peakPos.z);
    if (pd < 32) { h = lerp(h, PEAK.h, 1 - smooth(13, 32, pd)); rd = Math.min(rd, Math.max(0, pd - 9)); }
    heights[iz * N1 + ix] = h;
    roadDist[iz * N1 + ix] = Math.min(rd, 60);
  }
})();

function sample(arr, x, z) {
  const fx = clamp((x + HALF) / STEP, 0, CELLS - 1e-4), fz = clamp((z + HALF) / STEP, 0, CELLS - 1e-4);
  const ix = Math.floor(fx), iz = Math.floor(fz), u = fx - ix, v = fz - iz;
  const a = arr[iz * N1 + ix], b = arr[iz * N1 + ix + 1], c = arr[(iz + 1) * N1 + ix], d = arr[(iz + 1) * N1 + ix + 1];
  // диагональ b–c, как в heightfield у Rapier
  return u + v <= 1 ? a + (b - a) * u + (c - a) * v : d + (c - d) * (1 - u) + (b - d) * (1 - v);
}
export const heightAt = (x, z) => sample(heights, x, z);
export const roadDistAt = (x, z) => sample(roadDist, x, z);
export function normalAt(x, z, e = 1.2) {
  const nx = heightAt(x - e, z) - heightAt(x + e, z), nz = heightAt(x, z - e) - heightAt(x, z + e);
  const l = Math.hypot(nx, 2 * e, nz);
  return [nx / l, (2 * e) / l, nz / l];
}
/** Ближайшая точка дороги: { x, z, h, yaw } — yaw вдоль дороги для модели, смотрящей в +Z. */
export function nearestRoad(x, z) {
  let bi = 0, b = 1e18;
  roadPts.forEach((p, i) => { const q = (p[0] - x) ** 2 + (p[1] - z) ** 2; if (q < b) { b = q; bi = i; } });
  const p = roadPts[bi], q = roadPts[bi + 1 < roadPts.length ? bi + 1 : bi - 1];
  const s = bi + 1 < roadPts.length ? 1 : -1;
  return { x: p[0], z: p[1], h: p[2], yaw: Math.atan2((q[0] - p[0]) * s, (q[1] - p[1]) * s) };
}

// ---------- лагерь ----------
const C = CAMP;
export const FIRE = { x: C.x - 1.5, z: C.z - 0.5 };
export const TENTS = [
  { x: C.x - 11, z: C.z + 2.5, yaw: 1.87, color: 0 },
  { x: C.x - 8.5, z: C.z + 9, yaw: 2.5, color: 1 },
];
export const LOGS = [
  { x: FIRE.x - 2.6, z: FIRE.z + 0.6, yaw: 1.35, len: 2.2 },
  { x: FIRE.x + 0.4, z: FIRE.z + 2.8, yaw: 0.12, len: 2.2 },
];
export const RACK = { x: C.x - 6.2, z: C.z - 5.4, yaw: 0.75 };
export const POLES = [
  { x: C.x - 8, z: C.z - 6.5 }, { x: C.x + 4.6, z: C.z - 7.4 }, { x: C.x - 5.2, z: C.z + 6.4 },
];
export const DOCK = { x: C.x - 1.5, z0: C.z - 13.5, z1: C.z - 33, w: 1.15, y: 0.62 };
export const RV_SPAWN = { x: C.x + 9, z: C.z - 0.6, yaw: 0 };
export const SPAWN = { x: C.x + 1.2, z: C.z + 5.2 };

/** Неподвижные преграды лагеря. box: yaw вокруг Y, cyl: вертикальный. */
export const SOLIDS = [];
const gy = (x, z) => heightAt(x, z);
SOLIDS.push({ t: 'cyl', x: FIRE.x, z: FIRE.z, r: 0.62, y0: gy(FIRE.x, FIRE.z) - 0.3, y1: gy(FIRE.x, FIRE.z) + 0.24 });
for (const l of LOGS) SOLIDS.push({ t: 'box', x: l.x, y: gy(l.x, l.z) + 0.2, z: l.z, hx: l.len / 2, hy: 0.22, hz: 0.22, yaw: l.yaw });
for (const t of TENTS) {
  SOLIDS.push({ t: 'box', x: t.x, y: gy(t.x, t.z) + 0.45, z: t.z, hx: 1.25, hy: 0.5, hz: 1.5, yaw: t.yaw });
  SOLIDS.push({ t: 'box', x: t.x, y: gy(t.x, t.z) + 1.2, z: t.z, hx: 0.55, hy: 0.4, hz: 1.45, yaw: t.yaw });
}
for (const p of POLES) SOLIDS.push({ t: 'cyl', x: p.x, z: p.z, r: 0.09, y0: gy(p.x, p.z) - 0.5, y1: gy(p.x, p.z) + 3.3 });
SOLIDS.push({ t: 'box', x: RACK.x, y: gy(RACK.x, RACK.z) + 0.95, z: RACK.z, hx: 0.95, hy: 0.95, hz: 0.07, yaw: RACK.yaw });
SOLIDS.push({ t: 'box', x: DOCK.x, y: DOCK.y - 0.1, z: (DOCK.z0 + DOCK.z1) / 2, hx: DOCK.w, hy: 0.1, hz: (DOCK.z0 - DOCK.z1) / 2, yaw: 0 });
SOLIDS.push({ t: 'box', x: DOCK.x, y: DOCK.y - 0.1, z: DOCK.z1 - 1.6, hx: 2.6, hy: 0.1, hz: 1.7, yaw: 0 });
// указатель на развилке
export const SIGN = (() => { const n = nearestRoad(C.x + 2, C.z + 20); return { x: n.x - 6, z: n.z - 5.2, yaw: 0.3 }; })();
SOLIDS.push({ t: 'cyl', x: SIGN.x, z: SIGN.z, r: 0.12, y0: gy(SIGN.x, SIGN.z) - 0.5, y1: gy(SIGN.x, SIGN.z) + 2.6 });
// скамья на вершине
export const BENCH = { x: peakPos.x - 6.5 * Math.cos(PEAK.t), z: peakPos.z - 6.5 * Math.sin(PEAK.t), yaw: Math.PI / 2 - PEAK.t };
SOLIDS.push({ t: 'box', x: BENCH.x, y: gy(BENCH.x, BENCH.z) + 0.24, z: BENCH.z, hx: 1.1, hy: 0.24, hz: 0.26, yaw: BENCH.yaw });

// ---------- лес и камни ----------
export const TREES = [];
export const ROCKS = [];
(function forest() {
  const R = rng(20260), cell = 3.4, taken = new Map();
  const key = (x, z) => Math.floor(x / cell) + ',' + Math.floor(z / cell);
  const free = (x, z, min) => {
    const cx = Math.floor(x / cell), cz = Math.floor(z / cell);
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
      const q = taken.get((cx + a) + ',' + (cz + b));
      if (q && (q[0] - x) ** 2 + (q[1] - z) ** 2 < min * min) return false;
    }
    return true;
  };
  for (let i = 0; i < 9000 && TREES.length < 1500; i++) {
    const a = R() * Math.PI * 2, r = 78 + Math.sqrt(R()) * 205;
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    const d = shoreDist(x, z);
    if (d < 7 || Math.abs(x) > HALF - 12 || Math.abs(z) > HALF - 12) continue;
    if (roadDistAt(x, z) < 6.2) continue;
    if (Math.hypot(x - C.x, z - C.z) < C.r + 1.5) continue;
    if (Math.hypot(x - peakPos.x, z - peakPos.z) < 22 && r < PEAK.r + 6) continue; // вид с вершины
    if (Math.abs(x - C.x) < 15 && z < C.z) continue; // вид из лагеря на озеро
    const dens = fbm(x * 0.022 + 90, z * 0.022 - 30, 3);
    if (R() > smooth(0.3, 0.55, dens) + 0.12) continue;
    const n = normalAt(x, z, 2), y = heightAt(x, z);
    if (n[1] < 0.72 || y > 62) continue;
    if (!free(x, z, 3.0)) continue;
    const birch = y < 14 && fbm(x * 0.03 - 50, z * 0.03, 2) > 0.56 && R() < 0.75;
    const s = birch ? 0.8 + R() * 0.5 : 0.75 + R() * 0.85;
    taken.set(key(x, z), [x, z]);
    TREES.push({ x, y, z, s, rot: R() * 6.28, k: birch ? 1 : 0, tint: R(), r: (birch ? 0.16 : 0.27) * s });
  }
  for (let i = 0; i < 2500 && ROCKS.length < 230; i++) {
    const a = R() * Math.PI * 2, r = 60 + Math.sqrt(R()) * 215;
    const x = Math.cos(a) * r, z = Math.sin(a) * r, d = shoreDist(x, z);
    if (d < -6 || Math.abs(x) > HALF - 12 || Math.abs(z) > HALF - 12) continue;
    if (d > 5 && R() < 0.35) continue;
    if (roadDistAt(x, z) < 6.5 || Math.hypot(x - C.x, z - C.z) < C.r) continue;
    if (Math.abs(x - DOCK.x) < 5 && z > DOCK.z1 - 8 && z < C.z) continue;
    if (!free(x, z, 2.6)) continue;
    const s = 0.35 + Math.pow(R(), 2.2) * 1.7;
    ROCKS.push({ x, y: heightAt(x, z), z, s, rot: R() * 6.28, sq: 0.6 + R() * 0.35, seed: Math.floor(R() * 5) });
  }
})();
