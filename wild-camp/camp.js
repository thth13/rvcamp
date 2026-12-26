import {
  clear,
  doorZ,
  equipment,
  fridgeGoods,
  globalPoint,
  isGear,
  localPoint,
  move,
  seats,
} from './world.js'
import { placementFor } from './placement.js'

const portable = (type) => !type || ['raw', 'meat', 'bun', 'cheese', 'burger', 'can', 'bottle'].includes(type)
function turn(p, a, pitch = -0.16) {
  p.a = a
  p.pitch = pitch
  p.vx = p.vz = 0
  p.mode++
}
function enter(p, v, walking = false) {
  if (!portable(p.hand)) return false
  p.cabin = { x: walking ? 0.89 : 0.18, z: doorZ }
  Object.assign(p, globalPoint(v, p.cabin.x, doorZ))
  turn(p, walking ? p.a - v.a : -Math.PI / 2)
  return true
}
function exit(p, w) {
  const v = w.van
  for (const distance of [1.86, 2.25, 2.7]) {
    for (const offset of [0, 0.5, -0.5, 1, -1]) {
      const spot = globalPoint(v, distance, doorZ + offset)
      if (!clear(spot, 0.34, w)) continue
      p.cabin = null
      Object.assign(p, spot)
      turn(p, v.a + Math.PI / 2)
      return true
    }
  }
  return false
}
export function walk(p, u, w, dt) {
  const v = w.van
  if (p.pose) {
    if (p.cabin) Object.assign(p, globalPoint(v, p.cabin.x, p.cabin.z))
    return
  }
  move(p, u, w, dt)
  if (!v.door || v.speed || (!u.forward && !u.side)) return
  if (p.cabin) {
    if (p.cabin.x > 1.19 && !exit(p, w)) p.cabin.x = 0.87
  } else {
    const q = localPoint(v, p)
    const a = u.a - v.a
    if (
      q.x > 1.29 &&
      q.x < 1.88 &&
      Math.abs(q.z - doorZ) < 0.305 &&
      u.forward * Math.sin(a) + u.side * Math.cos(a) < -0.35
    )
      enter(p, v, true)
  }
}
function release(p, w) {
  const v = w.van
  if (p.pose === 'chair') {
    const chair = w.gear.find((o) => o.occupant === p.id)
    if (chair) chair.occupant = null
  } else if (p.pose) {
    delete v.seats[p.pose]
    if (p.pose === 'driver') v.speed = 0
    if (p.pose === 'wc') v.flush = 1.5
  }
  p.pose = ''
}
function pack(p, w) {
  const g = w.gear.find((o) => o.carrier === p.id)
  if (g) {
    g.carrier = null
    g.stored = true
    p.hand = ''
  }
}
function stand(p, w, tip) {
  if (p.pose === 'driver' && Math.abs(w.van.speed) > 0.15) return tip('Stop before you get up')
  if (p.pose === 'chair') {
    const chair = w.gear.find((g) => g.occupant === p.id)
    let spot
    for (let i = 0; i < 16; i++) {
      const angle = chair.a + (Math.ceil(i / 2) * (i % 2 ? -1 : 1) * Math.PI) / 8
      const q = { x: p.x + Math.sin(angle) * 0.98, z: p.z - Math.cos(angle) * 0.98 }
      if (clear(q, 0.33, w)) {
        spot = q
        break
      }
    }
    if (!spot) {
      chair.stored = true
      tip('Not enough space. The chair is back in the trunk')
    } else Object.assign(p, spot)
    turn(p, p.a)
  } else {
    const front = ['driver', 'passenger'].includes(p.pose)
    p.cabin = { x: 0, z: front ? -0.86 : 1.19 }
    turn(p, front ? Math.PI : 0)
  }
  release(p, w)
}
export function useCamp(p, w, key, hit, tip, effect) {
  const v = w.van,
    hand = p.hand
  const use = key === 'use',
    alt = key === 'carry'
  if (key === 'smoke' || key === 'puff' || key === 'discard') {
    if (key === 'smoke' && !p.cigarette) {
      p.cigarette = true
      effect('lighter')
    } else if (key === 'puff' && p.cigarette && !p.puff) {
      p.puff = 2.45
      effect('inhale')
    } else if (key === 'discard' && p.cigarette) {
      p.cigarette = false
      p.puff = 0
      p.discard = 1
    } else if (!p.cigarette) tip('Take out a cigarette first · 1')
    return
  }
  if (p.pose) {
    if (use) return stand(p, w, tip)
    if (key !== 'primary' || p.pose === 'driver') return
  }
  if (isGear(hand)) {
    if (key === 'drop') return pack(p, w)
    if (!use) return
    const plan = placementFor(p, w)
    if (!plan?.allowed) return tip('Choose a flat, free spot')
    const { gear: g, q } = plan
    Object.assign(g, q, { carrier: null, stage: 0 })
    p.hand = ''
    effect('take')
    return
  }
  if (key === 'primary' || key === 'alt') return false
  if (hit === 'stand') return
  if (hit === 'door' && (use || alt)) {
    if (Math.abs(v.speed) > 0.05) return tip('Wait until the motorhome stops')
    v.speed = 0
    if (!v.door || alt) {
      v.door = !v.door
      if (!v.door && p.cabin) p.cabin.x = Math.min(0.91, p.cabin.x)
      effect('door')
    } else if (p.cabin) {
      if (!exit(p, w)) tip('The exit is blocked. Move the motorhome')
    } else if (!enter(p, v)) tip('Put the large item down first · Q')
    return
  }
  if (hit === 'hatch') {
    if (v.speed) return tip('Wait until the motorhome stops')
    if (key === 'drop') {
      v.hatch = false
      return
    }
    if (!v.hatch) {
      if (use) v.hatch = true
      return
    }
    if (alt) {
      p.choice = (p.choice + 1) % 3
      return
    }
    if (!use) return
    if (hand) return tip('Free your hands first')
    const g = w.gear.find((o) => o.stored && o.type === equipment[p.choice])
    if (!g) return tip('This set is already out · F to choose another')
    g.stored = false
    g.carrier = p.id
    p.hand = g.type
    effect('take')
    return
  }
  if (p.cabin) {
    if (key === 'drop') {
      if (hand) {
        if (v.tray) return tip('The counter is taken. Carry the item out through the door')
        v.tray = hand
        p.hand = ''
      } else v.fridge = false
      return
    }
    if (alt && hit === 'tap' && v.tap) {
      p.eating = 1
      p.snack = ''
      effect('drink')
      return tip('You drank some water')
    }
    if (alt && hit === 'fridge' && v.fridge) {
      p.choice = (p.choice + 1) % 3
      return
    }
    if (!use || !hit) return
    if (Object.hasOwn(seats, hit)) {
      if (hand) return tip('Free your hands · Q to use the counter')
      if (hit === 'driver') v.door = v.hatch = false
      p.pose = hit
      v.seats[hit] = p.id
      const seat = seats[hit]
      p.cabin = { x: seat.x, z: seat.z }
      turn(p, seat.a, hit === 'bed' ? 0.18 : -0.105)
      return
    }
    if (hit === 'fridge') {
      if (!v.fridge) {
        v.fridge = true
        effect('door')
        return
      }
      if (hand) {
        if (!fridgeGoods.includes(hand)) return tip('Put it on the counter · Q')
        w.stock[hand]++
        p.hand = ''
        return
      }
      const type = fridgeGoods[p.choice]
      if (!w.stock[type]) return tip('The shelf is empty. It will be restocked soon')
      w.stock[type]--
      p.hand = type
      effect('take')
      if (!w.stock[type]) w.refill[type] = 30
      return
    }
    if (hit === 'counter') {
      const old = v.tray || ''
      v.tray = hand
      p.hand = old
      return
    }
    if (hit === 'stove') {
      if (v.pan === 1 && !hand) {
        p.hand = 'meat'
        v.pan = 0
        effect('take')
      } else if (v.pan > 0) tip(v.pan === 1 ? 'Free your hands' : 'The patty is still cooking')
      else if (hand === 'raw') {
        p.hand = ''
        v.pan = 0.001
        v.stove = true
        effect('sizzle')
      } else v.stove = !v.stove
      return
    }
    if (hit === 'light') v.lights = !v.lights
    if (hit === 'tap' || hit === 'shower') v[hit] = !v[hit]
    effect('click')
    return
  }
  const g = w.gear.find((o) => o.id === hit)
  if (!g) return false
  if (alt) {
    if (hand || g.parts.length || g.stage === 2)
      return tip('Free your hands, clear the food or put out the fire')
    g.carrier = p.id
    g.stage = 0
    p.hand = g.type
    return
  }
  if (!use) return
  if (g.type === 'fire') {
    g.stage = g.stage === 2 ? 1 : g.stage + 1
    effect(g.stage === 2 ? 'lighter' : 'take')
  } else if (g.type === 'chair') {
    if (hand && !['burger', 'can', 'bottle'].includes(hand)) return tip('Free your hands first')
    g.occupant = p.id
    p.x = g.x
    p.z = g.z
    p.pose = 'chair'
    turn(p, g.a)
  } else {
    const parts = g.parts
    if (!hand) {
      if (parts.length === 3 && !parts.includes('raw')) {
        p.hand = 'burger'
        g.parts = []
      } else if (parts.includes('raw')) p.hand = parts.splice(parts.indexOf('raw'), 1)[0]
      else if (parts.length) p.hand = parts.pop()
      else tip('Food is in the fridge inside the motorhome')
    } else if (['raw', 'meat', 'cheese', 'bun'].includes(hand)) {
      if (
        parts.includes(hand) ||
        (['raw', 'meat'].includes(hand) && parts.some((t) => ['raw', 'meat'].includes(t)))
      )
        return tip('This ingredient is already on the table')
      parts.push(hand)
      p.hand = ''
      if (parts.includes('raw')) tip('The raw patty needs cooking')
    } else tip('Only burger ingredients go on the table')
  }
}
