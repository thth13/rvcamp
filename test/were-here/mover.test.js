import test from 'node:test';
import assert from 'node:assert/strict';
import { Mover } from '../../were-here/mover.js';
import { heightAt, RV_SPAWN, DOCK } from '../../were-here/game/world.js';
import { RV } from '../../were-here/game/defs.js';
import { qYaw } from '../../were-here/game/quat.js';

const rvAt = (x, z, yaw = 0, vel = { x: 0, y: 0, z: 0 }) => ({ st: { door: true }, pos: { x, y: heightAt(x, z) + RV.stand, z }, rot: qYaw(yaw), velAt: () => vel });
const go = (m, s, v, env) => { for (let i = 0; i < s * 60; i++) m.update(1 / 60, { x: 0, z: 0, ...v }, env); };

test('войти в дом по подножке, пройти внутри, выйти', () => {
  const rv = rvAt(RV_SPAWN.x, RV_SPAWN.z), env = { rv, items: [] }, m = new Mover();
  m.set(0, rv.pos.x - 3, heightAt(rv.pos.x - 3, rv.pos.z + 0.8), rv.pos.z + 0.8);
  go(m, 1.2, { x: 3 }, env);
  assert.equal(m.f, 1); assert.ok(Math.abs(m.y) < 0.01, 'пол ' + m.y); assert.ok(m.x > -1 && m.x < 0.4, 'x ' + m.x);
  go(m, 0.5, { x: -1 }, env); m.x = 0.05;
  m.x = -0.2; go(m, 2.5, { z: -3 }, env); assert.ok(m.z < -3.1 && m.z > -3.3, 'дошёл до кровати ' + m.z); m.x = 0.05;
  m.z = -1.9;
  go(m, 3, { z: 3 }, env); assert.ok(m.z > 0.9 && m.z < 1.9, 'до кабины ' + m.z); m.z = 0.8;
  go(m, 2, { x: -3 }, env); assert.equal(m.f, 0); assert.ok(m.x < rv.pos.x - 2);
  assert.ok(Math.abs(m.y - heightAt(m.x, m.z)) < 0.05);
});
test('сквозь стены дома снаружи не пройти', () => {
  const rv = rvAt(RV_SPAWN.x, RV_SPAWN.z), env = { rv, items: [] };
  for (const z of [-3, -1.5, 2, 2.6]) { const m = new Mover(); m.set(0, rv.pos.x - 3, heightAt(rv.pos.x - 3, rv.pos.z + z), rv.pos.z + z); go(m, 2, { x: 3.5 }, env); assert.equal(m.f, 0); assert.ok(m.x <= rv.pos.x - 1.45, z + ': ' + (m.x - rv.pos.x)); }
});
test('с причала можно нырнуть и забраться обратно', () => {
  const m = new Mover(), env = { rv: null, items: [] };
  m.set(0, DOCK.x, 0.62, DOCK.z1); go(m, 0.3, {}, env); assert.ok(Math.abs(m.y - DOCK.y) < 0.02, 'на досках ' + m.y);
  go(m, 3, { z: -4 }, env); assert.equal(m.swim, true); assert.ok(m.y < -0.9 && m.y > -1.5, 'плывёт ' + m.y);
  go(m, 3.6, { z: 2.4 }, env); go(m, 1, { z: 2.4, jump: true }, env); go(m, 0.5, {}, env); assert.ok(m.y > 0.55, 'снова на причале ' + m.y);
});
test('в лагере можно спокойно ходить по рельефу', () => {
  const m = new Mover(), env = { rv: null, items: [] }; m.set(0, 2, heightAt(2, 112), 112); go(m, 2, { z: 3.6 }, env);
  assert.ok(m.ground && m.z > 117, m.z + ' ' + m.y);
});

test('закрытая дверь не пускает, ванная открывается отдельно', () => {
  const rv = rvAt(RV_SPAWN.x, RV_SPAWN.z), env = { rv, items: [] }, m = new Mover(); rv.st = { door: false, bath: false };
  m.set(0, rv.pos.x - 3, heightAt(rv.pos.x - 3, rv.pos.z + 0.8), rv.pos.z + 0.8); go(m, 2, { x: 3 }, env);
  assert.ok(m.f === 0 || m.x < -1.4, 'прошёл сквозь дверь ' + m.f + ' ' + m.x);
  m.set(1, -0.2, 0, -2.8); go(m, 1, { x: 2 }, env); assert.ok(m.x < 0, 'сквозь дверь ванной ' + m.x);
  rv.st.bath = true; go(m, 1, { x: 2 }, env); assert.ok(m.x > 0.5 && m.x < 0.9, 'в душе ' + m.x);
  m.set(1, 0.55, 0, -2.98); go(m, 0.2, {}, env); assert.ok(Math.hypot(m.x - 0.55, m.z + 2.98) < 0.05, 'место у унитаза свободно');
});
