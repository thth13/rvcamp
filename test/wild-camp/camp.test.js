import test from 'node:test'
import assert from 'node:assert/strict'
import { Camp } from '../../wild-camp/sim.js'
import { globalPoint, target, grill, trees } from '../../wild-camp/world.js'

function setup() {
  const tips = [],
    effects = []
  const camp = new Camp({ tip: (t) => tips.push(t), effect: (e) => effects.push(e) })
  const { me, w } = camp
  let input = {}
  const run = (seconds) => {
    for (let i = 0; i < Math.round(seconds * 60); i++) {
      camp.steer({ forward: 0, side: 0, run: false, brake: false, a: me.a, pitch: me.pitch, mode: me.mode, ...input })
      camp.advance(1 / 60)
    }
  }
  const drive = (seconds, u) => {
    input = u
    run(seconds)
    input = {}
  }
  const act = (key) => {
    run(0.2)
    camp.act(key)
  }
  // Find a heading and pitch that puts the object under the crosshair.
  const look = (id) => {
    for (let a = 0; a < 6.283; a += 0.08)
      for (let pitch = -1.4; pitch < 1.2; pitch += 0.1)
        if (target({ ...me, a, pitch }, w)?.id === id) return Object.assign(me, { a, pitch })
    assert.fail('не видно: ' + id)
  }
  const at = (x, z) => Object.assign(me, { x, z, vx: 0, vz: 0 })
  const use = (id, key = 'use') => {
    look(id)
    act(key)
  }
  const inside = (x, z) => {
    me.cabin = { x, z }
    run(0.02)
  }
  return { camp, me, w, tips, effects, run, drive, act, look, at, use, inside }
}
const enter = (t) => {
  const p = globalPoint(t.w.van, 2, -0.56)
  t.at(p.x, p.z)
  if (!t.w.van.door) t.use('door')
  t.use('door')
  assert.ok(t.me.cabin, 'внутри')
}

test('ходьба: шаг, бег и препятствия', () => {
  const t = setup()
  t.at(0, 3)
  t.drive(1, { forward: 1, a: 0 })
  assert.ok(Math.abs(t.me.z + 1.4) < 0.2, 'прошёл ' + t.me.z)
  const tree = trees.find((o) => Math.hypot(o.x, o.z + 55) > 74 && Math.hypot(o.x, o.z + 55) < 90)
  t.at(tree.x, tree.z + 2)
  t.drive(2, { forward: 1, run: true, a: 0 })
  assert.ok(Math.hypot(t.me.x - tree.x, t.me.z - tree.z) > 0.6, 'не сквозь дерево')
})

test('автодом: войти, сесть за руль, поехать, встать, выйти', () => {
  const t = setup(),
    v = t.w.van
  enter(t)
  t.inside(-0.2, -0.9)
  t.use('driver')
  assert.equal(t.me.pose, 'driver')
  assert.equal(v.door, false)
  const from = { x: v.x, z: v.z }
  t.drive(1.5, { forward: -1 })
  t.drive(0.5, { forward: 1 })
  assert.ok(Math.hypot(v.x - from.x, v.z - from.z) > 1, 'сдвинулся')
  t.drive(2, { brake: true })
  t.act('use')
  assert.equal(t.me.pose, '')
  assert.equal(v.seats.driver, undefined)
  t.inside(0.2, -0.56)
  t.use('door')
  t.use('door')
  assert.equal(t.me.cabin, null)
})

test('чизбургер: холодильник, мангал, стол из багажника', () => {
  const t = setup(),
    v = t.w.van
  const back = globalPoint(v, 0, 4.3)
  t.at(back.x, back.z)
  t.use('hatch')
  assert.equal(v.hatch, true)
  t.use('hatch')
  assert.equal(t.me.hand, 'table')
  t.at(0, 0)
  t.me.a = 0
  t.act('use')
  const table = t.w.gear.find((g) => g.type === 'table' && !g.stored)
  assert.equal(table.carrier, null)
  assert.equal(t.me.hand, '')
  const fetch = (choice, type) => {
    enter(t)
    t.inside(-0.1, 0.75)
    if (!v.fridge) t.use('fridge')
    t.me.choice = choice
    t.use('fridge')
    assert.equal(t.me.hand, type)
    t.me.cabin = null
  }
  fetch(0, 'raw')
  t.at(grill.x + 1.4, grill.z)
  t.use('grill')
  assert.equal(t.me.hand, '')
  t.run(6.2)
  assert.equal(t.w.grill, 1)
  t.use('grill')
  assert.equal(t.me.hand, 'meat')
  const put = () => {
    t.at(table.x, table.z + 1.5)
    t.use(table.id)
  }
  put()
  fetch(1, 'bun')
  put()
  fetch(2, 'cheese')
  put()
  assert.equal(table.parts.length, 3)
  t.use(table.id)
  assert.equal(t.me.hand, 'burger')
  t.act('primary')
  assert.equal(t.w.burgers, 1)
})

test('пиво: упаковка пустеет и пополняется через 20 секунд', () => {
  const t = setup()
  t.at(-4, 4)
  for (let i = 0; i < 6; i++) {
    t.use('can')
    assert.equal(t.me.hand, 'can')
    t.act('primary')
    t.run(1.1)
  }
  assert.equal(t.w.stock.can, 0)
  t.run(18)
  assert.equal(t.w.stock.can, 0)
  t.run(2)
  assert.equal(t.w.stock.can, 6)
})

test('шар летит, катится и останавливается', () => {
  const t = setup()
  t.at(1.85, 2.8)
  t.use(1)
  assert.equal(t.me.hand, 'ball')
  t.at(-9, 6)
  Object.assign(t.me, { a: 1.57, pitch: 0.1 })
  t.act('primary')
  const ball = t.w.items.find((o) => o.type === 'ball')
  t.run(8)
  assert.ok(ball.x > -5, 'улетел ' + ball.x)
  assert.ok(Math.hypot(ball.vx, ball.vz) < 0.1, 'остановился')
})

test('поворот игрока не перебивается старым направлением взгляда', () => {
  const t = setup()
  const { camp, me } = t
  camp.steer({ mode: me.mode, a: 1, pitch: 0, forward: 1, side: 0 })
  assert.equal(me.a, 1)
  me.mode++
  me.a = 2
  camp.steer({ mode: me.mode - 1, a: 1, pitch: 0, forward: 1, side: 0 })
  assert.equal(me.a, 2)
  const z = me.z
  camp.advance(0.1)
  assert.equal(me.z, z)
})
