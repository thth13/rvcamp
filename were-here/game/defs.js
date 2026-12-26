// Описание предметов и дома на колёсах. Используется и сервером, и клиентом.
import { CAMP, FIRE, RACK, heightAt } from './world.js';

export const GRAV = 11;
export const REACH = 3.4;          // от глаз до предмета
export const PLAYER_R = 0.28, PLAYER_H = 1.72, EYE = 1.58;

export const BUN = { base: 0.034, top: 0.06, patty: 0.036, cheese: 0.01, r: 0.115 };

const box = (hx, hy, hz, x = 0, y = 0, z = 0) => ({ s: 'box', h: [hx, hy, hz], at: [x, y, z] });
const cyl = (r, hh, x = 0, y = 0, z = 0) => ({ s: 'cyl', r, hh, at: [x, y, z] });
const legs = (hx, hz, h, t = 0.02) => [[1, 1], [1, -1], [-1, 1], [-1, -1]].map(([a, b]) => box(t, h / 2, t, a * hx, h / 2, b * hz));

// base — расстояние от начала координат предмета до его низа.
// aim — упрощённая коробка для наведения; big — носится двумя руками; solid — в него нельзя пройти.
export const KINDS = {
  can: { name: 'Can of beer', col: [cyl(0.043, 0.075)], mass: 0.45, base: 0.075, aim: [0.07, 0.1, 0.07, 0], float: 1.9 },
  bottle: { name: 'Bottle of beer', col: [cyl(0.043, 0.095, 0, -0.045), cyl(0.018, 0.05, 0, 0.09)], mass: 0.6, base: 0.14, aim: [0.07, 0.16, 0.07, 0], float: 1.6 },
  patty: { name: 'Patty', col: [cyl(0.105, 0.018)], mass: 0.3, base: 0.018, aim: [0.12, 0.05, 0.12, 0], float: 1.3, fr: 0.9 },
  cheese: { name: 'Cheese', col: [box(0.095, 0.008, 0.095)], mass: 0.1, base: 0.008, aim: [0.11, 0.04, 0.11, 0], float: 1.5, fr: 0.9 },
  bun: { name: 'Bun', col: [cyl(0.112, 0.047, 0, 0.047)], mass: 0.15, base: 0, aim: [0.13, 0.07, 0.13, 0.05], float: 2.4, fr: 0.9 },
  burger: { name: 'Burger', col: null, mass: 0.6, base: 0, aim: [0.14, 0.12, 0.14, 0.09], float: 1.5, fr: 0.95 },
  ball: { name: 'Black ball', col: [{ s: 'ball', r: 0.33, at: [0, 0, 0] }], mass: 16, base: 0.33, aim: [0.33, 0.33, 0.33, 0], big: true, float: 1.8, rest: 0.45, fr: 0.7 },
  coat: { name: 'Cherkeska', col: [box(0.3, 0.04, 0.42)], mass: 1.2, base: 0.04, aim: [0.34, 0.12, 0.44, 0.02], float: 1.4, fr: 1 },
  table: { name: 'Folding table', col: [box(0.75, 0.02, 0.42, 0, 0.74), ...legs(0.66, 0.34, 0.72)], mass: 13, base: 0, aim: [0.75, 0.06, 0.42, 0.72], big: true, solid: [0.75, 0.76, 0.42], float: 1.6, fr: 0.8, top: 0.76 },
  grill: {
    name: 'Charcoal grill',
    col: [box(0.52, 0.12, 0.24, 0, 0.68), box(0.52, 0.025, 0.015, 0, 0.825, 0.225), box(0.52, 0.025, 0.015, 0, 0.825, -0.225),
      box(0.015, 0.025, 0.24, 0.505, 0.825), box(0.015, 0.025, 0.24, -0.505, 0.825), ...legs(0.46, 0.18, 0.56)],
    mass: 18, base: 0, aim: [0.52, 0.16, 0.24, 0.68], big: true, solid: [0.52, 0.84, 0.24], float: 1.35, fr: 0.9, top: 0.8,
  },
  cooler: { name: 'Cooler', col: [box(0.48, 0.21, 0.27, 0, 0.21), box(0.48, 0.2, 0.02, 0, 0.6, 0.27)], mass: 12, base: 0, aim: [0.48, 0.24, 0.27, 0.22], big: true, solid: [0.48, 0.5, 0.27], float: 2, fr: 0.9 },
  canpack: { name: 'Pack of cans', col: [box(0.2, 0.08, 0.15, 0, 0.08)], mass: 5, base: 0, aim: [0.21, 0.09, 0.16, 0.085], big: true, solid: [0.2, 0.16, 0.15], float: 1.9, fr: 0.9, gives: 'can', cap: 12, grid: [4, 3, 0.094] },
  crate: { name: 'Crate of bottles', col: [box(0.24, 0.13, 0.185, 0, 0.13)], mass: 8, base: 0, aim: [0.25, 0.16, 0.19, 0.16], big: true, solid: [0.24, 0.27, 0.185], float: 1.7, fr: 0.9, gives: 'bottle', cap: 12, grid: [4, 3, 0.112] },
  chair: { name: 'Camping chair', col: [box(0.27, 0.02, 0.25, 0, 0.42), box(0.27, 0.24, 0.02, 0, 0.7, 0.25), ...legs(0.25, 0.22, 0.4)], mass: 4, base: 0, aim: [0.28, 0.42, 0.28, 0.46], big: true, solid: [0.27, 0.46, 0.27], float: 1.7, fr: 0.9, seatY: 0.44 },
};

export function burgerHeight(d) {
  let h = BUN.base + (d.closed ? BUN.top : 0);
  for (const l of d.layers) h += l.k === 'patty' ? BUN.patty : BUN.cheese;
  return h;
}
export const INGREDIENTS = ['bun', 'patty', 'cheese'];       // отделения холодильника слева направо
export const MAX_LAYERS = 7;
export const SIPS = 4, BITES = 4;

// Прожарка стороны: 0 — сырая, 1 — идеально, дальше — угли.
export const COOK = { rate: 1 / 15, ok: 0.7, burnt: 1.45, max: 1.8 };
export function pattyState(p) {
  const hi = Math.max(p.a, p.b), lo = Math.min(p.a, p.b);
  if (hi >= COOK.burnt) return 'burnt';
  if (lo >= COOK.ok) return 'good';
  if (hi < 0.15) return 'raw';
  return 'half';
}
export const PATTY_TEXT = { raw: 'raw', half: 'undercooked', good: 'just right', burnt: 'burnt' };
export function burgerName(d) {
  const p = d.layers.filter((l) => l.k === 'patty').length, c = d.layers.length - p;
  const base = c ? 'cheeseburger' : 'burger';
  const n = p > 2 ? 'Skyscraper ' + base : p === 2 ? 'Double ' + base : base[0].toUpperCase() + base.slice(1);
  return n;
}
export function burgerQuality(d) {
  const s = d.layers.filter((l) => l.k === 'patty').map(pattyState);
  if (s.includes('burnt')) return 'burnt';
  if (s.includes('raw')) return 'raw';
  if (s.includes('half')) return 'half';
  return 'good';
}

export const TRICKS = [
  { name: 'Helicopter', dur: 2.2, pts: 100 },
  { name: 'Windmill', dur: 2.0, pts: 120 },
  { name: 'Toss and catch', dur: 1.7, pts: 180 },
  { name: 'Matador cape', dur: 2.0, pts: 140 },
  { name: 'Lezginka', dur: 3.2, pts: 220 },
];

// ---------- дом на колёсах: +Z вперёд, пол на y=0, дверь справа (-X) ----------
export const RV = {
  mass: 3000, wheelR: 0.42, rest: 0.42, travel: 0.32, stand: 0.78, z0: -4.7, z1: 3.75,
  wheels: [[0.98, 0.02, 2.35], [-0.98, 0.02, 2.35], [0.98, 0.02, -2.9], [-0.98, 0.02, -2.9]],
};
const ab = (x0, x1, y0, y1, z0, z1, tag, door) => ({ c: [(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2], h: [(x1 - x0) / 2, (y1 - y0) / 2, (z1 - z0) / 2], tag, door });
// Планировка от кабины к корме: кресла, входная дверь справа, слева кухня и холодильник, справа столик,
// дальше слева ванная, справа шкаф, у задней стенки кровать поперёк. door — створка: открыта, значит проходима.
export const RV_BOXES = [
  ab(-1.2, 1.2, -0.14, 0, -4.7, 3.0, 'floor'),
  ab(-1.05, 1.05, -0.3, 0.95, 3.0, 3.75, 'hood'),
  ab(-1.12, 1.12, 0, 0.92, 2.78, 3.0, 'dash'),
  ab(-1.12, 1.12, 0.92, 1.95, 2.92, 3.0, 'glass'),
  ab(1.12, 1.2, 0, 2.2, -4.7, 3.0, 'wall'),
  ab(-1.2, -1.12, 0, 2.2, -4.7, 0.3, 'wall'),
  ab(-1.2, -1.12, 0, 2.2, 1.3, 3.0, 'wall'),
  ab(-1.2, -1.12, 2.0, 2.2, 0.3, 1.3, 'wall'),
  ab(-1.2, -1.14, 0, 2.0, 0.3, 1.3, 'door', 'door'),
  ab(-1.12, 1.12, 0, 2.2, -4.7, -4.62, 'wall'),
  ab(-1.2, 1.2, 2.2, 2.3, -4.7, 3.45, 'roof'),
  ab(-1.2, 1.2, 1.9, 2.2, 3.0, 3.45, 'nose'),
  ab(1.14, 1.2, 2.3, 2.42, -4.7, 3.45, 'rail'),
  ab(-1.2, -1.14, 2.3, 2.42, -4.7, 3.45, 'rail'),
  ab(-1.6, -1.2, -0.44, -0.37, 0.34, 1.26, 'step'),
  ab(0.6, 1.12, 0, 0.92, -1.3, 0.75, 'counter'),
  ab(0.7, 1.02, 0.92, 0.945, -1.2, -0.9, 'stove'),
  ab(0.7, 1.02, 0.92, 0.945, -0.84, -0.54, 'stove'),
  ab(0.8, 1.12, 1.78, 2.2, -1.25, 0.75, 'upper'),
  ab(0.52, 1.12, 0, 1.75, -2.0, -1.3, 'fridge'),
  ab(-1.12, -0.5, 0, 0.45, -1.98, -1.45, 'bench'),
  ab(-1.12, -0.48, 0.68, 0.74, -1.32, -0.62, 'dinette'),
  ab(-1.12, -0.5, 0, 0.45, -0.48, 0.05, 'bench'),
  // ванная
  ab(0.18, 1.12, 0, 2.2, -2.2, -2.15, 'wall'),
  ab(0.18, 1.12, 0, 2.2, -3.45, -3.4, 'wall'),
  ab(0.18, 0.22, 0, 2.2, -2.42, -2.2, 'wall'),
  ab(0.18, 0.22, 0, 2.2, -3.4, -3.16, 'wall'),
  ab(0.18, 0.22, 0, 2.0, -3.16, -2.42, 'bathdoor', 'bath'),
  ab(0.62, 1.12, 0, 0.43, -2.66, -2.24, 'toilet'),
  ab(-1.12, -0.6, 0, 2.2, -3.4, -2.1, 'wardrobe'),
  ab(-1.12, 1.12, 0, 0.52, -4.62, -3.47, 'bed'),
  ab(0.24, 0.8, 0, 0.45, 1.82, 2.34, 'seat'),
  ab(-0.8, -0.24, 0, 0.45, 1.82, 2.34, 'seat'),
  ab(0.26, 0.78, 0.45, 1.15, 1.72, 1.82, 'seat'),
  ab(-0.78, -0.26, 0.45, 1.15, 1.72, 1.82, 'seat'),
];
// yaw игрока: 0 смотрит в -Z, поэтому вперёд по ходу — это PI. aim: центр и полуразмеры зоны наведения.
export const RV_SEATS = {
  driver: { at: [0.52, 0.45, 2.12], yaw: Math.PI, exit: [0, 0, 1.35], name: 'Take the wheel', aim: [0.52, 0.75, 2.05, 0.32, 0.5, 0.35] },
  passenger: { at: [-0.52, 0.45, 2.12], yaw: Math.PI, exit: [0, 0, 1.35], name: 'Ride shotgun', aim: [-0.52, 0.75, 2.05, 0.32, 0.5, 0.35] },
  din1: { at: [-0.82, 0.45, -1.72], yaw: Math.PI, exit: [0.02, 0, -1.7], name: 'Sit at the table', aim: [-0.82, 0.4, -1.72, 0.32, 0.25, 0.28] },
  din2: { at: [-0.82, 0.45, -0.2], yaw: 0, exit: [0.05, 0, -0.2], name: 'Sit at the table', aim: [-0.82, 0.4, -0.2, 0.32, 0.25, 0.28] },
  bed1: { at: [-0.8, 0.53, -3.78], yaw: Math.PI / 2, exit: [-0.2, 0, -3.15], name: 'Lie down', lie: true, aim: [0, 0.4, -3.75, 1.1, 0.25, 0.28] },
  bed2: { at: [-0.8, 0.53, -4.32], yaw: Math.PI / 2, exit: [-0.2, 0, -3.15], name: 'Lie down', lie: true, aim: [0, 0.4, -4.32, 1.1, 0.25, 0.29] },
  wc: { at: [0.84, 0.43, -2.45], yaw: Math.PI / 2, exit: [0.55, 0, -2.98], name: 'Take a seat', aim: [0.86, 0.35, -2.45, 0.28, 0.32, 0.22] },
};
/** Всё, что включается и открывается. aim1 — зона, когда включено (если створка сдвигается). */
export const RV_USE = {
  door: { name: 'Door', off: 'Open', on: 'Close', aim: [-1.17, 1, 0.8, 0.06, 1, 0.5], aim1: [-1.68, 1, 1.42, 0.5, 1, 0.1], out: true },
  bath: { name: 'Bathroom', off: 'Open', on: 'Close', aim: [0.2, 1, -2.79, 0.04, 1, 0.37], aim1: [0.2, 1, -2.49, 0.07, 1, 0.1] },
  tap: { name: 'Tap', off: 'Turn on the water', on: 'Turn off the water', aim: [0.92, 1.03, 0.1, 0.2, 0.13, 0.24] },
  s1: { name: 'Front burner', off: 'Light the burner', on: 'Turn it off', aim: [0.84, 0.93, -0.69, 0.25, 0.05, 0.16] },
  s2: { name: 'Back burner', off: 'Light the burner', on: 'Turn it off', aim: [0.84, 0.93, -1.05, 0.25, 0.05, 0.16] },
  fridge: { name: 'Fridge', off: 'Open', on: 'Close', aim: [0.52, 0.88, -1.65, 0.05, 0.86, 0.34] },
  c1: { name: 'Cupboard', off: 'Open', on: 'Close', aim: [0.59, 0.46, -0.78, 0.04, 0.38, 0.48] },
  c2: { name: 'Cupboard', off: 'Open', on: 'Close', aim: [0.59, 0.46, 0.24, 0.04, 0.38, 0.48] },
  c3: { name: 'Top cupboard', off: 'Open', on: 'Close', aim: [0.8, 1.99, -0.76, 0.05, 0.2, 0.48] },
  c4: { name: 'Top cupboard', off: 'Open', on: 'Close', aim: [0.8, 1.99, 0.24, 0.05, 0.2, 0.48] },
  light: { name: 'Light switch', off: 'Lights on', on: 'Lights off', aim: [-1.09, 1.25, 1.46, 0.06, 0.11, 0.1] },
  shower: { name: 'Shower', off: 'Turn on the shower', on: 'Turn off the shower', aim: [0.72, 1.3, -3.37, 0.3, 0.55, 0.06] },
  radio: { name: 'Radio', off: 'Turn on the radio', on: 'Turn off the radio', aim: [0, 0.8, 2.68, 0.17, 0.1, 0.08] },
};
export const RV_START = { door: false, bath: false, tap: false, s1: false, s2: false, fridge: false, c1: false, c2: false, c3: false, c4: false, light: true, shower: false, radio: false };
export const RV_WARDROBE = [-0.6, 1.05, -2.75, 0.05, 0.95, 0.62];
export const BURNERS = { s1: [0.86, -0.69], s2: [0.86, -1.05] };
export const FRIDGE_ITEMS = [['bun', 'Take a bun', 1.24], ['patty', 'Take a patty', 0.88], ['cheese', 'Take cheese', 0.52], ['can', 'Take a cold beer', -1]]; // нижняя граница полки
/** Горелка под точкой в координатах дома, или null. */
export function burnerAt(l) { for (const k in BURNERS) { const [x, z] = BURNERS[k]; if (Math.abs(l.x - x) < 0.19 && Math.abs(l.z - z) < 0.18 && l.y > 0.9 && l.y < 1.12) return k; } return null; }
export const inShower = (l) => l.x > 0.2 && l.x < 1.12 && l.z > -3.4 && l.z < -2.72 && l.y > -0.2 && l.y < 1;
export const RV_LADDER = { aim: [0.75, 1.0, -4.8, 0.35, 1.3, 0.2], top: [0.6, 2.32, -4.2], bottom: [0.75, -0.6, -5.3] };
export const RV_DRIVER_DOOR = [1.3, 0.7, 2.1, 0.2, 0.75, 0.5];

// ---------- начальная расстановка ----------
const c = CAMP;
const at = (kind, dx, dz, yaw = 0, data, dy = 0) => ({ kind, x: c.x + dx, z: c.z + dz, y: heightAt(c.x + dx, c.z + dz) + KINDS[kind].base + 0.02 + dy, yaw, data });
export function spawnList() {
  return [
    at('grill', 3.2, -4.6, 0.25, { lit: false }),
    at('table', 0.6, -5.6, 0.08),
    at('cooler', -1.6, -5.9, Math.PI - 0.25),
    at('canpack', 5.2, 2.6, 0.2, { n: 12 }),
    at('canpack', 5.2, 2.6, 0.32, { n: 12 }, 0.18),
    at('canpack', 5.2, 2.6, 0.12, { n: 12 }, 0.36),
    at('crate', 5.35, 3.4, -0.15, { n: 12 }),
    at('crate', 5.35, 3.4, -0.05, { n: 12 }, 0.32),
    at('ball', -4.5, -2.2),
    at('chair', FIRE.x - c.x + 2.3, FIRE.z - c.z + 0.6, 1.35),
    at('chair', FIRE.x - c.x + 1.7, FIRE.z - c.z - 1.6, 2.3),
    at('chair', FIRE.x - c.x - 1.2, FIRE.z - c.z - 2.3, -2.66),
    { kind: 'coat', data: { v: 0, hung: true }, ...hook(0) },
    { kind: 'coat', data: { v: 1, hung: true }, ...hook(1) },
  ];
}
export function hook(i) {
  const o = i ? 0.45 : -0.45, s = Math.sin(RACK.yaw), k = Math.cos(RACK.yaw);
  return { x: RACK.x + o * k, y: heightAt(RACK.x, RACK.z) + 1.62, z: RACK.z - o * s, yaw: RACK.yaw };
}
