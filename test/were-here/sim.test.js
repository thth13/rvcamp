import test from 'node:test';
import assert from 'node:assert/strict';
import RAPIER from '@dimforge/rapier3d-compat';
import { Sim } from '../../were-here/game/sim.js';
import { heightAt, CAMP, nearestRoad, ROAD, LOOP_COUNT } from '../../were-here/game/world.js';
import { RV, KINDS } from '../../were-here/game/defs.js';
import { qRot } from '../../were-here/game/quat.js';

function setup() {
  const sim = new Sim(), log = [];
  const run = (s) => { for (let i = 0; i < s * 60; i++) { sim.step(); log.push(...sim.drain()); } };
  return { sim, p: sim.p, run, ev: (e) => { log.push(...sim.drain()); return log.filter((m) => m.t === 'ev' && m.e === e); } };
}
const find = (sim, k) => [...sim.items.values()].find((i) => i.kind === k);
const stand = (p, x, z, yaw = 0, pitch = 0) => Object.assign(p.st, { f: 0, x, y: heightAt(x, z), z, yaw, pitch });
const faceItem = (p, it, d = 1.1) => { const q = it.body.translation(); stand(p, q.x, q.z + d, 0, -0.5); };

test('рельеф физики совпадает с heightAt', () => {
  const { sim, run } = setup(); run(0.1);
  let worst = 0;
  for (let i = 0; i < 400; i++) {
    const x = Math.sin(i * 12.9898) * 280, z = Math.cos(i * 78.233) * 280;
    const h = sim.world.castRay(new RAPIER.Ray({ x, y: 300, z }, { x: 0, y: -1, z: 0 }), 400, true, undefined, undefined, undefined, undefined, (c) => c.shape.type === RAPIER.ShapeType.HeightField);
    worst = Math.max(worst, Math.abs(300 - h.timeOfImpact - heightAt(x, z)));
  }
  assert.ok(worst < 0.02, 'расхождение ' + worst);
});

test('вещи в лагере спокойно лежат на местах', () => {
  const { sim, run } = setup();
  const at = new Map([...sim.items.values()].map((i) => [i.id, i.body.translation()]));
  run(6);
  for (const it of sim.items.values()) {
    const a = at.get(it.id), b = it.body.translation();
    assert.ok(Math.hypot(a.x - b.x, a.z - b.z) < 0.35 && Math.abs(a.y - b.y) < 0.2, it.kind + ' уехал ' + JSON.stringify([a, b]));
  }
  const p = sim.rv.body.translation();
  const over = p.y - heightAt(p.x, p.z);
  assert.ok(Math.abs(over - RV.stand) < 0.12, 'клиренс ' + over);
});

test('дом на колёсах едет вперёд, рулится, тормозит', () => {
  const { sim, p, run } = setup(); run(1);
  const n = nearestRoad(CAMP.x, CAMP.z + 20);
  sim.moveRV({ x: n.x, y: n.h + RV.stand + 0.1, z: n.z }, n.yaw); run(1);
  sim.on_sit(p, { s: 'driver' });
  sim.on_drive(p, { f: 1, s: 0, b: 0 }); run(3);
  assert.ok(sim.rv.speed > 6, 'скорость ' + sim.rv.speed);
  const f0 = qRot(sim.rv.body.rotation(), { x: 0, y: 0, z: 1 });
  sim.on_drive(p, { f: 0.5, s: 1, b: 0 }); run(1.2);
  const f1 = qRot(sim.rv.body.rotation(), { x: 0, y: 0, z: 1 });
  assert.ok(f0.z * f1.x - f0.x * f1.z < -0.1, 'поворот вправо ' + (f0.z * f1.x - f0.x * f1.z)); // вправо = -X при взгляде в +Z
  sim.on_drive(p, { f: 0, s: 0, b: 1 }); run(3.5);
  assert.ok(Math.abs(sim.rv.speed) < 0.4, 'тормоз ' + sim.rv.speed);
  sim.on_drive(p, { f: -1, s: 0, b: 0 }); run(2);
  assert.ok(sim.rv.speed < -1.5, 'задний ход ' + sim.rv.speed);
});

test('автопилот проходит кольцевую дорогу и подъём на вершину', () => {
  for (const [from, to, tMax] of [[0, LOOP_COUNT, 130], [LOOP_COUNT, ROAD.length, 80]]) {
    const { sim, p, run } = setup();
    const pts = ROAD.slice(from, to), n = pts[2], q = pts[5];
    sim.moveRV({ x: n[0], y: n[2] + RV.stand + 0.2, z: n[1] }, Math.atan2(q[0] - n[0], q[1] - n[1])); run(1);
    sim.on_sit(p, { s: 'driver' });
    let i = 3, t = 0, top = 0;
    while (i < pts.length - 4 && t < tMax) {
      const c = sim.rv.pos, f = qRot(sim.rv.rot, { x: 0, y: 0, z: 1 });
      while (i < pts.length - 1 && Math.hypot(pts[i][0] - c.x, pts[i][1] - c.z) < 7) i++;
      const dx = pts[i][0] - c.x, dz = pts[i][1] - c.z, L = Math.hypot(dx, dz);
      const cross = (f.z * dx - f.x * dz) / L;
      sim.on_drive(p, { f: sim.rv.speed < 11 ? 1 : 0, s: Math.max(-1, Math.min(1, -cross * 2.2)), b: 0 });
      run(0.1); t += 0.1; top = Math.max(top, sim.rv.speed);
      assert.ok(qRot(sim.rv.rot, { x: 0, y: 1, z: 0 }).y > 0.7, 'перевернулся у точки ' + i);
    }
    assert.ok(i >= pts.length - 4, `не доехал: ${i}/${pts.length} за ${t.toFixed(0)}с`);
  }
});

test('бургер: пожарить с двух сторон, собрать на столе, съесть', () => {
  const { sim, p, run, ev } = setup(); run(2);
  const cooler = find(sim, 'cooler'), grill = find(sim, 'grill'), table = find(sim, 'table');
  faceItem(p, grill); sim.on_act(p, { id: grill.id }); assert.equal(grill.data.lit, true);
  faceItem(p, cooler); sim.on_act(p, { id: cooler.id, part: 1 }); assert.equal(p.hold.kind, 'patty');
  const patty = p.hold, g = grill.body.translation();
  faceItem(p, grill); sim.on_place(p, { x: g.x + 0.1, y: g.y + KINDS.grill.top, z: g.z, yaw: 0, f: 0 });
  run(13); const side = patty.data.b > patty.data.a ? 'b' : 'a', other = side === 'a' ? 'b' : 'a';
  assert.ok(patty.data[side] > 0.7 && patty.data[other] === 0, JSON.stringify(patty.data));
  sim.on_act(p, { id: patty.id }); run(14);
  assert.ok(patty.data[other] > 0.7, 'вторая сторона ' + JSON.stringify(patty.data));
  faceItem(p, cooler); sim.on_act(p, { id: cooler.id, part: 0 }); const bun = p.hold; assert.equal(bun.kind, 'bun');
  const t = table.body.translation();
  faceItem(p, table); sim.on_place(p, { x: t.x, y: t.y + KINDS.table.top, z: t.z, yaw: 0, f: 0 }); run(1);
  faceItem(p, grill); sim.on_take(p, { id: patty.id }); assert.equal(p.hold, patty);
  faceItem(p, table); sim.on_act(p, { id: bun.id }); assert.equal(bun.kind, 'burger');
  faceItem(p, cooler); sim.on_act(p, { id: cooler.id, part: 2 });
  faceItem(p, table); sim.on_act(p, { id: bun.id }); assert.equal(bun.data.layers.length, 2);
  sim.on_act(p, { id: bun.id }); assert.equal(bun.data.closed, true);
  assert.deepEqual([ev('burger')[0].name, ev('burger')[0].q], ['Cheeseburger', 'good']);
  run(1); sim.on_take(p, { id: bun.id });
  for (let i = 0; i < 4; i++) { sim.on_use(p); run(0.5); }
  assert.equal(p.hold, null); assert.ok(!sim.items.has(bun.id));
});

test('без стола бургер не собрать', () => {
  const { sim, p, run } = setup(); run(1);
  const cooler = find(sim, 'cooler');
  faceItem(p, cooler); sim.on_act(p, { id: cooler.id, part: 0 }); const bun = p.hold;
  sim.on_drop(p); run(1);
  sim.on_act(p, { id: cooler.id, part: 1 }); sim.on_act(p, { id: bun.id });
  assert.equal(bun.kind, 'bun');
});

test('пиво: достать из пачки, открыть, выпить, пустая не наливается', () => {
  const { sim, p, run } = setup(); run(2);
  for (const k of ['canpack', 'crate']) {
    const pack = [...sim.items.values()].filter((i) => i.kind === k).pop();
    faceItem(p, pack); sim.on_act(p, { id: pack.id });
    assert.equal(pack.data.n, 11); assert.equal(p.hold.kind, KINDS[k].gives);
    sim.on_act(p, { id: pack.id }); assert.equal(pack.data.n, 12, 'закрытую можно вернуть');
    sim.on_act(p, { id: pack.id });
    for (let i = 0; i < 6; i++) { sim.on_use(p); run(0.5); }
    assert.equal(p.hold.data.left, 0);
    sim.on_throw(p, { pow: 0.6 }); assert.equal(p.hold, null); run(1);
  }
});

test('шар: свой бросок вверх можно поймать, а чужой удар сбивает с ног', () => {
  const { sim, p, run, ev } = setup(); run(1);
  const ball = find(sim, 'ball');
  faceItem(p, ball, 0.8); sim.on_take(p, { id: ball.id }); assert.equal(p.hold, ball);
  stand(p, 0, CAMP.z + 9, 0, 1.5); run(0.1);
  sim.on_throw(p, { pow: 0.5 });
  let caught = false; for (let i = 0; i < 150 && !caught; i++) { run(1 / 60); if (sim.time - ball.thrownT > 0.5) { sim.on_catch(p); caught = p.hold === ball; } }
  assert.ok(caught, 'не пойман'); assert.equal(ev('catch')[0].n, 1); assert.equal(ev('knock').length, 0);
  sim.on_drop(p); run(2); assert.equal(ev('rallyEnd').length, 0, 'положить — не уронить');
  stand(p, 0, CAMP.z + 9); run(1); const y = heightAt(0, CAMP.z + 5) + 1.2; ball.body.setTranslation({ x: 0, y, z: CAMP.z + 5 }, true); ball.body.setLinvel({ x: 0, y: 2, z: 11 }, true); run(1);
  assert.ok(ev('knock').some((e) => e.down), 'не сбил ' + JSON.stringify(ev('knock')));
});

test('черкеска: трюки, комбо, надеть и снять', () => {
  const { sim, p, run, ev } = setup(); run(1);
  const c = find(sim, 'coat'); faceItem(p, c, 0.9); sim.on_take(p, { id: c.id }); assert.equal(p.hold, c);
  sim.on_trick(p, { n: 0 }); run(2.2); sim.on_trick(p, { n: 2 }); run(1.8);
  assert.equal(ev('trick').at(-1).combo, 2);
  sim.on_trick(p, { n: 4 }); assert.equal(p.wear, c); assert.equal(p.hold, null);
  run(3); sim.on_wear(p); assert.equal(p.hold, c);
});

test('вещи плавают', () => {
  const { sim, p, run } = setup(); run(1);
  const ball = find(sim, 'ball');
  ball.body.setTranslation({ x: 0, y: 3, z: 0 }, true); ball.body.setLinvel({ x: 0, y: 0, z: 0 }, true); run(8);
  assert.ok(Math.abs(ball.body.translation().y) < 0.4, 'шар на ' + ball.body.translation().y);
});

test('груз остаётся в доме на ходу', () => {
  const { sim, p, run } = setup(); run(1);
  const n = nearestRoad(CAMP.x, CAMP.z + 20);
  sim.moveRV({ x: n.x, y: n.h + RV.stand + 0.1, z: n.z }, n.yaw); run(1);
  const w = sim.rvToWorld({ x: 0, y: 0.05, z: -1 }), crate = find(sim, 'crate');
  crate.body.setTranslation(w, true); crate.body.setRotation(sim.rv.rot, true); run(1);
  sim.on_sit(p, { s: 'driver' }); sim.on_drive(p, { f: 1, s: 0, b: 0 }); run(4);
  assert.ok(sim.rvInside(crate.body.translation()), JSON.stringify(sim.worldToRv(crate.body.translation())));
});

test('дверь, плита, холодильник и кровать в доме на колёсах', () => {
  const { sim, p, run, ev } = setup(); run(1);
  const inRv = (x, z, yaw = 0) => Object.assign(p.st, { f: 1, x, y: 0, z, yaw, pitch: 0 });
  inRv(-0.3, 0.8); assert.equal(sim.rv.doors.door.isEnabled(), true); sim.on_rv(p, { k: 'door' }); assert.equal(sim.rv.st.door, true); assert.equal(sim.rv.doors.door.isEnabled(), false);
  sim.on_rv(p, { k: '__proto__' });
  inRv(0.1, -1.6); sim.on_fridge(p, { part: 1 }); assert.equal(p.hold, null, 'закрытый холодильник'); sim.on_rv(p, { k: 'fridge' }); sim.on_fridge(p, { part: 1 }); const patty = p.hold; assert.equal(patty.kind, 'patty');
  inRv(0.1, -0.7); sim.on_place(p, { x: 0.86, y: 0.945, z: -0.69, yaw: 0, f: 1 }); run(1); assert.equal(patty.data.b, 0); sim.on_rv(p, { k: 's1' }); run(12);
  assert.ok(Math.max(patty.data.a, patty.data.b) > 0.7, JSON.stringify(patty.data)); sim.on_act(p, { id: patty.id }); run(12); assert.ok(Math.min(patty.data.a, patty.data.b) > 0.65, 'вторая сторона ' + JSON.stringify(patty.data));
  inRv(-0.2, -3.1); sim.on_sit(p, { s: 'bed1' }); sim.on_sleep(p); assert.equal(sim.tod, 2); assert.equal(ev('sleep').length, 1);
});

test('сообщения для отрисовки: полное состояние, потом только изменения', () => {
  const { sim, p, run } = setup(); const full = sim.fullState();
  assert.equal(full.items.length, sim.items.size); assert.equal(full.me.length, 3);
  run(8); sim.step(); const quiet = sim.drain().filter((m) => m.t === 's'); assert.equal(quiet.length, 1); assert.equal(quiet[0].i.length, 0, 'лежащие вещи не пересылаются');
  const c = find(sim, 'coat'); faceItem(p, c, 0.9); sim.act({ t: 'take', id: c.id });
  const item = sim.drain().find((m) => m.t === 'item').i; assert.equal(item.h, true); assert.equal(item.w, false);
  sim.act({ t: 'wear' }); assert.equal(sim.drain().find((m) => m.t === 'item').i.w, true);
  const t = sim.advance(0.05); assert.ok(t <= sim.time && t > sim.time - 1 / 60 - 1e-9);
});
