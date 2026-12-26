import { groundPose, placementFor } from './placement.js'
import { cigarette } from './smoke.js'
import * as T from 'three'
import { scenery } from './scenery.js'
import { group, box, oval, outdoor, item, food, beverage } from './models.js'
import { van } from './vehicle.js'
import { assets, elevation } from './terrain.js'
import { contact } from './light.js'
import { clamp, grill, stocks, target, names, seats, deck, isGear, localPoint } from './world.js'

function spin(g, p) {
  const f = 1 - p.spin,
    turn = f * Math.PI * 4
  g.rotation.set(0, 0, 0)
  if (p.spin) {
    if (p.trick === 1) g.rotation.z = turn
    else g.rotation.set(turn, Math.sin(f * Math.PI) * 1.44, Math.sin(f * Math.PI) * 2.67)
  }
}
function loadHand(holder, p) {
  const type = p.eating > 0 ? p.snack : p.hand
  const key = type
  if (holder.userData.key !== key) {
    holder.clear()
    holder.userData.key = key
    if (type) item(holder, type)
  }
  spin(holder, p)
  return type
}
function describe(p, w, mobile) {
  const hit = target(p, w)
  let label = hit?.label || ''

  if (label) label = 'E · ' + label
  let keys = mobile ? '' : 'WASD · Walk    Shift · Run    Esc · Menu'
  if (p.pose === 'driver') {
    keys = 'Driving    ' + Math.round(Math.abs(w.van.speed) * 3.6) + ' km/h    Space · Brake    E · Get up'
    label = ''
  } else if (p.pose) {
    keys = { passenger: 'Passenger seat', bed: 'Resting', wc: 'Bathroom', chair: 'Chair' }[p.pose]
    if (p.pose === 'chair' && p.hand) keys += p.hand === 'burger' ? '   LMB · Eat' : '   LMB · Drink'
  } else if (p.hand) {
    const use = {
      ball: 'LMB · Throw',
      blade: 'LMB / RMB · Tricks',
      burger: 'LMB · Eat',
      bottle: 'LMB · Drink',
      can: 'LMB · Drink',
    }
    keys = [
      names[p.hand],
      use[p.hand],
      isGear(p.hand) ? 'Turn to choose a spot' : p.cabin ? 'Q · Put on the counter' : 'Q · Put down',
    ]
      .filter(Boolean)
      .join('     ')
  } else if (p.cabin) {
    keys = 'Inside    ·    E · Use    ·    F · Second action'
  } else if (Math.hypot(p.x - w.van.x, p.z - w.van.z) < 9) {
    const q = localPoint(w.van, p)
    keys =
      q.z > 2.65
        ? 'Trunk · At the back    /    Door · On the right side'
        : 'Door · On the right side    /    Furniture and campfire · At the back'
  }
  if (p.cigarette) keys += '    2 · Take a drag    3 · Throw away'
  return [label, keys]
}
export function buildGame(config, onProgress) {
  const ready = new Promise((resolve) => {
    assets.onLoad = resolve
    assets.onProgress = (_url, loaded, total) => onProgress(Math.round((loaded / total) * 100))
  })
  const renderer = new T.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' })
  const canvas = renderer.domElement
  canvas.id = 'view'
  document.body.prepend(canvas)
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = T.PCFSoftShadowMap
  renderer.toneMapping = T.ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.08
  renderer.autoClear = false
  const scene = new T.Scene(),
    view = new T.Scene()
  const camera = new T.PerspectiveCamera(72, 1, 0.04, 420)
  const eye = new T.PerspectiveCamera(65, 1, 0.01, 10)
  const animate = scenery(scene, config)
  const vehicle = van(scene),
    bus = vehicle.base,
    gear = new Map(),
    smoke = cigarette(view, true),
    localCamera = new T.Vector3(),
    patty = group(scene, grill.x, 1.01, grill.z)
  const ghost = group(scene)
  const guide = new T.MeshBasicMaterial({
    color: 0x96ffcc,
    transparent: true,
    opacity: 0.44,
    depthWrite: false,
    side: T.DoubleSide,
  })
  const outline = new T.Mesh(new T.RingGeometry(0.87, 1, 44), guide)
  outline.rotation.x = -Math.PI / 2
  outline.position.y = 0.035
  ghost.add(outline)
  const supplies = {}
  for (const o of stocks) {
    const g = group(scene, o.x, 0.437, o.z)
    supplies[o.id] = g
    for (let i = 0; i < 6; i++)
      beverage(group(g, ((i % 3) - 1) * 0.218, 0, i < 3 ? -0.11 : 0.11), o.id === 'bottle')
  }
  view.add(new T.HemisphereLight(0xfff5df, 0xbeb8b0, 2.2))
  const key = new T.DirectionalLight(0xffdcaf, 1.75)
  key.position.set(-2, 4, -2)
  view.add(key)
  const palm = group(view),
    held = group(palm)
  const glove = group(palm)
  oval(glove, 0xf3ad7d, 0, -0.036, 0.058, 0.163, 0.171, 0.141)
  box(glove, 0x266267, 0.044, -0.14, 0.174, 0.16, 0.17, 0.31, 0.05).rotation.x = 0.65
  const dropped = new Map()
  const crosshair = document.querySelector('#crosshair')
  const bearing = document.querySelector('#bearing'),
    needle = document.querySelector('#needle'),
    distance = document.querySelector('#distance')
  const prompt = document.querySelector('#prompt'),
    controls = document.querySelector('#controls')
  let lastMode,
    lastWorld,
    rvReady = false,
    lastTime = 0
  function resize() {
    camera.aspect = eye.aspect = innerWidth / innerHeight
    camera.updateProjectionMatrix()
    eye.updateProjectionMatrix()
    renderer.setPixelRatio(Math.min(devicePixelRatio, config.quality))
    renderer.setSize(innerWidth, innerHeight)
  }
  resize()
  window.addEventListener('resize', resize)
  function sync(w) {
    if (lastWorld !== w) {
      for (const o of w.gear) {
        if (!gear.has(o.id)) gear.set(o.id, group(scene))
        const model = gear.get(o.id)
        model.visible = !o.stored && !o.carrier
        if (!model.visible) continue
        const key = o.parts.join() + o.stage
        if (model.userData.key !== key) {
          if (model.userData.shadow) {
            model.userData.shadow.geometry.dispose()
            model.userData.shadow.material.dispose()
          }
          model.clear()
          outdoor(model, o.type, o.stage ? ['logs'] : o.parts)
          model.userData.shadow = contact(model, o.r * 3.1, o.r * 2.31, 0.63)
          model.userData.key = key
        }
        const { height, pitch, roll } = groundPose(o)
        model.position.set(o.x, height, o.z)
        model.rotation.set(pitch, -o.a, roll, 'YXZ')
      }
      const stage = w.grill >= 1 ? 'meat' : w.grill ? 'raw' : ''
      if (patty.userData.stage !== stage) {
        patty.clear()
        if (stage) food(patty, [stage])
        patty.userData.stage = stage
      }
      for (const id in supplies) supplies[id].children.forEach((m, i) => (m.visible = i < w.stock[id]))
      for (const [id, g] of dropped)
        if (!w.items.some((o) => o.id === id)) {
          scene.remove(g)
          dropped.delete(id)
        }
      lastWorld = w
    }
  }
  function draw(time, state, look, mobile, active) {
    const { me, world: w } = state
    const dt = clamp((time - lastTime) / 1000, 0.001, 0.1),
      s = 1 - Math.exp(-20 * dt),
      t = time * 0.001
    lastTime = time
    sync(w)
    const v = w.van,
      driving = me.pose === 'driver'
    const meView = { ...me, a: look.a, pitch: look.pitch }
    const plan = isGear(me.hand) ? placementFor(meView, w) : null
    ghost.visible = !!plan
    if (plan) {
      const { gear: g, q, allowed } = plan
      if (ghost.userData.type !== g.type) {
        if (ghost.children.length > 1) ghost.remove(ghost.children[1])
        const preview = group(ghost)
        outdoor(preview, g.type)
        preview.traverse((o) => {
          if (o.isMesh) {
            o.material = guide
            o.castShadow = false
          }
        })
        ghost.userData.type = g.type
      }
      const { height, pitch, roll } = groundPose({ ...q, type: g.type })
      ghost.position.set(q.x, height + 0.012, q.z)
      ghost.rotation.set(pitch, -q.a, roll, 'YXZ')
      guide.color.setHex(allowed ? 0x8dffaa : 0xff5042)
      outline.scale.setScalar(g.r)
    }
    vehicle.update(w, dt, !rvReady, t)
    vehicle.suspension.updateWorldMatrix(true, false)
    rvReady = true
    for (const o of w.items) {
      const y = o.y + elevation(o.x, o.z)
      if (!dropped.has(o.id)) {
        const g = item(group(scene), o.type)
        if (o.type === 'blade') g.rotation.x = -Math.PI / 2
        g.position.set(o.x, y, o.z)
        dropped.set(o.id, g)
      }
      dropped.get(o.id).position.lerp(new T.Vector3(o.x, y, o.z), s)
    }
    if (me.cabin) {
      const goal = new T.Vector3(me.cabin.x, seats[me.pose]?.y ?? deck + 1.55, me.cabin.z)
      localCamera.lerp(goal, lastMode === me.mode ? s : 1)
      camera.position.copy(localCamera).applyMatrix4(vehicle.suspension.matrixWorld)
      camera.rotation.set(look.pitch, -look.a, 0, 'YXZ')
      camera.quaternion.premultiply(vehicle.suspension.getWorldQuaternion(new T.Quaternion()))
    } else {
      const goal = new T.Vector3(me.x, (me.pose === 'chair' ? 1.29 : 1.6) + elevation(me.x, me.z), me.z)
      if (lastMode !== me.mode || camera.position.distanceTo(goal) > 2) camera.position.copy(goal)
      else camera.position.lerp(goal, s)
      camera.rotation.set(look.pitch, -look.a, 0, 'YXZ')
    }
    lastMode = me.mode
    animate(t, camera.position, w)
    vehicle.reflect(renderer, config, v)
    const type = loadHand(held, me)
    palm.visible = !!type && !driving
    if (palm.visible) {
      const size = type === 'ball' ? 0.62 : type === 'table' ? 0.42 : type === 'blade' ? 0.65 : 0.76
      const f = me.eating ? Math.sin(me.eating * Math.PI) : 0
      palm.position.set(
        Math.min(0.36, 0.47 * eye.aspect) * (1 - f * 0.72),
        -0.265 + 0.15 * f + 0.009 * Math.sin(t * 3),
        -0.69 + 0.36 * f,
      )
      if (isGear(type)) palm.position.set(0.273, -0.214, -0.683)
      if (['raw', 'bun', 'meat', 'cheese', 'burger'].includes(type)) {
        glove.position.y = -0.048
        palm.position.set(Math.min(0.226, 0.253 * eye.aspect), -0.167 + 0.117 * f, -0.477 + 0.234 * f)
      } else glove.position.y = 0
      palm.rotation.set(f * 1.25, type === 'blade' ? 0.44 : 0, type === 'blade' ? 0.32 : -0.1)
      held.scale.setScalar(size)
      glove.visible = !isGear(type)
    }
    const lit = smoke(me, t)
    crosshair.hidden = !!me.pose
    const metres = Math.round(Math.hypot(me.x, me.z))
    bearing.hidden = metres < 17
    if (!bearing.hidden) {
      const heading = me.cabin ? -bus.rotation.y + look.a : look.a
      needle.style.transform = 'rotate(' + (Math.atan2(-me.x, me.z) - heading) + 'rad)'
      const text = 'Camp · ' + metres + ' m'
      if (distance.textContent !== text) distance.textContent = text
    }
    const [label, keys] = describe(meView, w, mobile)
    const line = active
      ? plan && !plan.allowed
        ? 'Not enough space here, or the slope is too steep'
        : label
      : 'Click the game to capture the mouse  ·  Esc: menu'
    if (prompt.textContent !== line) prompt.textContent = line
    if (controls.textContent !== keys) controls.textContent = keys
    renderer.clear()
    renderer.render(scene, camera)
    if (palm.visible || lit) {
      renderer.clearDepth()
      renderer.render(view, eye)
    }
  }
  return {
    ready,
    canvas,
    draw,
    resize,
    reset() {
      lastMode = undefined
      rvReady = false
      for (const g of dropped.values()) scene.remove(g)
      dropped.clear()
      camera.position.set(0, 0, 0)
    },
  }
}
