import { useCamp, walk } from './camp.js'
import { newWorld, clamp, drive, clear, target, ahead } from './world.js'

// The whole camp runs in this tab at a fixed 60 Hz step, independent of the display rate.
export const STEP = 1 / 60
const idle = { forward: 0, side: 0, a: 0, pitch: 0 }
const loose = ['can', 'bottle']

export class Camp {
  // tip(text) shows a hint, effect(kind) plays a sound.
  constructor({ tip, effect }) {
    this.tip = tip
    this.effect = effect
    this.w = newWorld()
    this.me = {
      id: 'me',
      mode: 0,
      cabin: null,
      pose: '',
      choice: 0,
      cigarette: false,
      puff: 0,
      discard: 0,
      x: 0,
      z: 6.9,
      a: 0,
      pitch: -0.14,
      hand: '',
      spin: 0,
      eating: 0,
      vx: 0,
      vz: 0,
    }
    this.input = idle
    this.time = this.rest = 0
    this.last = -1
    this.publish()
  }
  // The renderer compares world objects to notice a new step.
  publish() {
    this.state = { world: { ...this.w }, me: this.me }
  }
  // mode changes whenever the game turns the player, so an older heading is ignored.
  steer(u) {
    if (u.mode !== this.me.mode) return
    this.me.a = u.a
    this.me.pitch = u.pitch
    this.input = u
  }
  advance(dt) {
    this.rest = Math.min(this.rest + dt, 8 * STEP)
    let stepped = false
    while (this.rest >= STEP) {
      this.rest -= STEP
      this.step(STEP)
      stepped = true
    }
    if (stepped) this.publish()
  }
  step(dt) {
    const { w, me: p } = this,
      v = w.van
    this.time += dt
    const input = this.input.mode === p.mode ? this.input : idle
    if (p.pose === 'driver') {
      if (v.door || v.hatch) {
        if (input.forward) v.door = v.hatch = false
      } else drive(w, input, dt)
    }
    p.spin = Math.max(0, p.spin - dt * 1.28)
    p.eating = Math.max(0, p.eating - dt)
    p.puff = Math.max(0, p.puff - dt)
    p.discard = Math.max(0, p.discard - dt)
    walk(p, input, w, dt)
    physics(w, dt)
  }
  act(key) {
    if (this.time - this.last < 0.12) return
    this.last = this.time
    this.action(key)
    this.publish()
  }
  action(key) {
    const { w, me: p, tip, effect } = this,
      hand = p.hand
    const hit = target(p, w)?.id
    const take = (item) => {
      p.hand = item
      effect('take')
    }
    if (p.eating > 0) return
    if (useCamp(p, w, key, hit, tip, effect) !== false) return
    if (key === 'drop') {
      drop(p, w)
      return
    }
    if (key === 'primary' || key === 'alt') {
      if (hand === 'blade') {
        p.trick = key === 'alt' ? 2 : 1
        p.spin = 1
        effect('spin')
      } else if (hand === 'ball') {
        drop(p, w, true)
        effect('throw')
      } else if (['can', 'bottle', 'burger'].includes(hand)) {
        p.hand = ''
        p.snack = hand
        p.eating = 1
        if (hand === 'burger') w.burgers++
        effect(hand === 'burger' ? 'eat' : 'drink')
      }
      return
    }
    if (key !== 'use' || !hit) return
    if (hit === 'grill') {
      if (!w.grill && hand === 'raw') {
        w.grill = 0.001
        p.hand = ''
        effect('sizzle')
      } else if (!w.grill) tip('Возьмите сырую котлету из холодильника')
      else if (w.grill === 1 && !hand) {
        take('meat')
        w.grill = 0
      } else tip(w.grill === 1 ? 'Сначала освободите руки' : 'Котлета ещё жарится')
      return
    }
    if (hand) return
    if (typeof hit === 'number') {
      const index = w.items.findIndex((o) => o.id === hit)
      if (index >= 0) take(w.items.splice(index, 1)[0].type)
      return
    }
    if (hit in w.stock) {
      if (!w.stock[hit]) return tip('Новая упаковка скоро появится')
      if (!--w.stock[hit]) w.refill[hit] = 20
    }
    if (hit === 'can' || hit === 'bottle') take(hit)
  }
}
function drop(p, w, thrown = false) {
  if (!p.hand) return
  const o = {
    id: w.next++,
    type: p.hand,
    ...ahead(p, 0.72),
    y: p.hand === 'ball' ? 0.43 : loose.includes(p.hand) ? 0.11 : 0.006,
  }
  if (!clear(o, 0.12, w)) Object.assign(o, { x: p.x, z: p.z })
  if (thrown) {
    const angle = clamp(p.pitch + 0.13, -1, 1.35)
    const speed = 13 * Math.cos(angle)
    Object.assign(o, {
      vx: Math.sin(p.a) * speed,
      vz: -Math.cos(p.a) * speed,
      vy: 13 * Math.sin(angle),
      y: 1.42,
    })
  }
  w.items.push(o)
  if (w.items.length > 60)
    w.items.splice(
      w.items.findIndex((it) => !['blade', 'ball'].includes(it.type)),
      1,
    )
  p.hand = ''
}
function physics(w, dt) {
  const v = w.van
  v.flush = Math.max(0, v.flush - dt)
  if (v.pan && v.pan < 1) {
    v.pan = Math.min(1, v.pan + dt / 6)
    if (v.pan === 1) v.stove = false
  }
  if (w.grill) w.grill = Math.min(1, w.grill + dt / 6)
  for (const type in w.refill) {
    w.refill[type] -= dt
    if (w.refill[type] > 0) continue
    delete w.refill[type]
    w.stock[type] = Math.max(w.stock[type], loose.includes(type) ? 6 : 8)
  }
  const ball = w.items.find((o) => o.type === 'ball')
  if (!ball || ball.vx === undefined) return
  ball.vy -= 16 * dt
  ball.y += ball.vy * dt
  if (ball.y < 0.43) {
    // Rolling friction was tuned per 1/30 s step.
    const grip = 0.93 ** (dt * 30)
    ball.y = 0.43
    ball.vy = Math.abs(ball.vy) > 0.9 ? -ball.vy * 0.43 : 0
    ball.vx *= grip
    ball.vz *= grip
  }
  for (const axis of ['x', 'z']) {
    const velocity = 'v' + axis
    const next = { ...ball, [axis]: ball[axis] + ball[velocity] * dt }
    if (ball.y > 3.5 || clear(next, 0.27, w) || !clear(ball, 0.27, w)) ball[axis] = next[axis]
    else ball[velocity] *= -0.52
  }
  if (Math.hypot(ball.x, ball.z + 55) < 44 || Math.hypot(ball.x, ball.z + 55) > 98) {
    Object.assign(ball, { x: 1.85, z: 1.45, y: 0.43, vx: 0, vz: 0, vy: 0 })
  }
}
