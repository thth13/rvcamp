import { clamp } from './world.js'
import { Camp } from './sim.js'

const $ = (id) => document.getElementById(id)
const mobile = matchMedia('(pointer:coarse)').matches
const dialog = $('dialog'),
  content = $('content')
const config = {
  audio: localStorage.campSound !== 'off',
  sensitivity: Number(localStorage.campLook) || 1,
  quality: Number(localStorage.campQuality) || (mobile ? 1 : 1.5),
}
let camp = null,
  game = null,
  loading = false,
  active = false,
  lockPending = false,
  toastTimer,
  context,
  drag = false
let lastFrame = 0,
  lastMode = 0
const keys = new Set(),
  stick = { side: 0, forward: 0 },
  look = { a: 0.19, pitch: -0.09 }
const playing = () => !!camp
function tip(text) {
  clearTimeout(toastTimer)
  const toast = $('toast')
  if (dialog.open) dialog.appendChild(toast)
  else document.body.appendChild(toast)
  toast.textContent = text
  toast.hidden = false
  toastTimer = setTimeout(() => (toast.hidden = true), 2700)
}
function noise(kind = 'click') {
  if (!config.audio || !window.AudioContext) return
  context ??= new AudioContext()
  if (context.state === 'suspended') context.resume().catch(() => {})
  const ctx = context,
    t = ctx.currentTime
  const [freq, end, duration] = {
    door: [165, 51, 0.24],
    lighter: [1950, 120, 0.13],
    inhale: [310, 93, 0.52],
    click: [520, 265, 0.07],
    take: [310, 760, 0.11],
    throw: [190, 41, 0.23],
    hit: [121, 28, 0.29],
    eat: [280, 130, 0.21],
    drink: [120, 430, 0.3],
    spin: [770, 173, 0.25],
    sizzle: [920, 243, 0.58],
  }[kind] || [410, 235, 0.09]
  const gain = ctx.createGain(),
    osc = ctx.createOscillator()
  osc.type = kind === 'sizzle' ? 'sawtooth' : 'sine'
  osc.frequency.setValueAtTime(freq, t)
  osc.frequency.exponentialRampToValueAtTime(end, t + duration)
  gain.gain.setValueAtTime(0.001, t)
  gain.gain.linearRampToValueAtTime(0.09, t + 0.01)
  gain.gain.exponentialRampToValueAtTime(0.001, t + duration)
  osc.connect(gain)
  gain.connect(ctx.destination)
  osc.start(t)
  osc.stop(t + duration + 0.01)
}
let motor
function engine() {
  if (!context) return
  const v = camp?.w.van,
    me = camp?.me
  const speed = Math.abs(v?.speed || 0)
  const proximity = v && me ? clamp(1 - Math.hypot(me.x - v.x, me.z - v.z) / 24, 0, 1) : 0
  const volume = config.audio && v?.seats.driver && !dialog.open ? proximity * (0.023 + speed * 0.002) : 0
  if (!motor && !volume) return
  if (!motor) {
    const level = context.createGain(),
      filter = context.createBiquadFilter()
    level.gain.value = 0
    filter.frequency.value = 240
    filter.connect(level)
    level.connect(context.destination)
    const cylinders = ['sawtooth', 'triangle'].map((type) => {
      const osc = context.createOscillator()
      osc.type = type
      osc.connect(filter)
      osc.start()
      return osc
    })
    motor = { level, cylinders }
  }
  const t = context.currentTime,
    hz = 38 + speed * 4 + Math.sin(t * 11) * 0.8
  motor.level.gain.setTargetAtTime(volume, t, 0.08)
  motor.cylinders.forEach((osc, i) => osc.frequency.setTargetAtTime(hz * (1 + i * 1.02), t, 0.09))
}
setInterval(engine, 80)
function refresh() {
  $('audio')
    .querySelector('use')
    .setAttribute('href', config.audio ? '#sound' : '#mute')
  $('audio').setAttribute('aria-pressed', String(config.audio))
}
function popup(title, html) {
  content.innerHTML = '<h2>' + title + '</h2>' + html
  if (!dialog.open) dialog.showModal()
}
function close() {
  if (playing()) pause()
  else dialog.close()
}
$('closeDialog').onclick = close
dialog.oncancel = (e) => {
  e.preventDefault()
  if ($('resume')) resume()
  else close()
}
dialog.onclose = () => {
  document.body.appendChild($('toast'))
  $('toast').hidden = true
}
document.addEventListener('click', (e) => {
  if (e.target.closest('button')) noise()
})
function sound() {
  config.audio = !config.audio
  localStorage.campSound = config.audio ? 'on' : 'off'
  refresh()
}
$('audio').onclick = sound
function settings() {
  popup(
    'Settings',
    `
    <label>Mouse sensitivity<input type="range" min=".3" max="2.5" step=".1" id="sens"></label>
    <label>Graphics quality<select id="quality"><option value="0.75">Low</option><option value="1">Medium</option><option value="1.5">High</option><option value="2">Ultra</option></select></label>
    <button class="big" id="soundToggle"></button><button class="big primary" id="done">Done</button>`,
  )
  $('sens').value = config.sensitivity
  $('sens').oninput = (e) => {
    config.sensitivity = +e.target.value
    localStorage.campLook = config.sensitivity
  }
  $('quality').value = config.quality
  $('quality').onchange = (e) => {
    config.quality = +e.target.value
    localStorage.campQuality = config.quality
    game?.resize()
  }
  const label = () => ($('soundToggle').textContent = 'Sound: ' + (config.audio ? 'on' : 'off'))
  label()
  $('soundToggle').onclick = () => {
    sound()
    label()
  }
  $('done').onclick = close
}
$('options').onclick = settings
function help() {
  popup(
    'How to play',
    `
    <p><b>WASD and mouse:</b> walk and look around. <b>Shift:</b> run. Point the dot at an item and press <b>E</b> to take or use it. <b>Q</b> puts it down.</p>
    <p><b>The trunk is at the back.</b> Open it with E, switch between sets with F, take the selected one with E. Turn to a free spot and press E to set it up. F folds empty furniture, Q returns it to the trunk. For a campfire, press E three times: place the stones, stack the wood, light it.</p>
    <p><b>The fridge is inside the motorhome.</b> Open it with E, choose food with F, take it with E. Q with empty hands closes it. Cook a raw patty on the stove or the grill for 6 seconds. Put buns, cheese and the cooked patty on the same table, then take the burger with E. If it is not ready yet, E takes back the raw patty or the last ingredient.</p>
    <p><b>Left mouse button (LMB):</b> eat the burger, drink the beer, throw the ball or spin the shashka sword. <b>Right mouse button (RMB):</b> second trick. Press <b>E</b> to catch the ball in flight.</p>
    <p><b>Motorhome.</b> E opens the door on the right side. Walk through it or press E again. F closes the door. Inside, look at things and press E to use them. Q leaves an item on the counter. When the tap is running, F takes a drink.</p>
    <p><b>Driving.</b> Press E to sit in the front left seat. W/S: accelerate and reverse. A/D: steer. Space: brake. Stop, then press E to get up.</p>
    <p><b>Cigarette.</b> 1: take one out, 2: take a drag, 3: throw it away.</p>
    <p>Click the game to capture the mouse. <b>Esc</b> frees the cursor and pauses the game. “Resume” captures the mouse again. On a phone, use the left joystick to walk and drag on the right side of the screen to look around. The L and R buttons replace LMB and RMB.</p>
    <button class="big primary" id="done">Got it</button>`,
  )
  $('done').onclick = close
}
$('help').onclick = help
function leave() {
  camp = null
  active = false
  lockPending = false
  resetInput()
  dialog.close()
  document.exitPointerLock?.()
  $('menu').hidden = false
  $('hud').hidden = true
  if (game) {
    game.canvas.hidden = true
    game.reset()
  }
}
async function start() {
  if (loading || playing()) return
  loading = true
  $('start').disabled = true
  tip('Setting up camp…')
  try {
    if (!game) {
      const { buildGame } = await import('./game.js')
      game = buildGame(config, (percent) => tip('Loading the scenery · ' + percent + '%'))
      game.canvas.addEventListener('pointerdown', press)
      game.canvas.oncontextmenu = (e) => e.preventDefault()
    }
    await game.ready
    camp = new Camp({ tip, effect: noise })
    lastMode = camp.me.mode
    Object.assign(look, { a: 0.19, pitch: -0.09 })
    game.canvas.hidden = false
    $('menu').hidden = true
    $('hud').hidden = false
    $('touch').hidden = !mobile
    $('toast').hidden = true
    dialog.close()
    active = mobile || !game.canvas.requestPointerLock
    // Loading can outlast the initial user gesture.
    if (!active && navigator.userActivation?.isActive) lock()
    if (!mobile && !game.canvas.requestPointerLock) explainDrag()
  } catch (e) {
    console.error(e)
    leave()
    tip('The 3D scene did not open. Check that your browser supports WebGL 2 and reload the page.')
  } finally {
    loading = false
    $('start').disabled = false
  }
}
$('start').onclick = start
function explainDrag() {
  tip('This browser cannot capture the mouse. Hold a mouse button to look around.')
}
function lockFailed() {
  if (!lockPending) return
  lockPending = false
  if (playing() && !dialog.open && !document.pointerLockElement)
    tip('The browser did not capture the mouse. Allow it and click the game again.')
}
function lock() {
  if (lockPending || dialog.open || !playing()) return
  if (!game.canvas.requestPointerLock) {
    active = true
    explainDrag()
    return
  }
  if (document.pointerLockElement === game.canvas) {
    active = true
    return
  }
  lockPending = true
  try {
    game.canvas.requestPointerLock()?.catch(lockFailed)
  } catch {
    lockFailed()
  }
}
document.addEventListener('pointerlockerror', lockFailed)
document.addEventListener('pointerlockchange', () => {
  lockPending = false
  if (!game) return
  if (document.pointerLockElement === game.canvas) {
    if (!playing() || dialog.open || !document.hasFocus()) return document.exitPointerLock()
    drag = false
    active = true
  } else if (playing() && active && !dialog.open) pause()
})
function resetInput() {
  keys.clear()
  stick.forward = stick.side = 0
  drag = false
  $('pad').firstChild.style.transform = ''
}
function pause() {
  if (!playing()) return
  active = false
  lockPending = false
  resetInput()
  document.exitPointerLock?.()
  popup(
    'Paused',
    `
    <button class="big primary" id="resume">Resume</button>
    <button class="big" id="keys">How to play</button><button class="big" id="prefs">Settings</button>
    <button class="plain" id="quit">Exit to menu</button>`,
  )
  $('resume').onclick = resume
  $('keys').onclick = help
  $('prefs').onclick = settings
  $('quit').onclick = leave
}
function resume() {
  dialog.close()
  active = mobile
  if (!mobile) lock()
}
$('pause').onclick = pause
function aim(dx, dy) {
  const factor = config.sensitivity * (mobile ? 0.005 : 0.0024)
  look.a += dx * factor
  if (camp?.me.pose === 'driver') look.a = clamp(look.a, -1.64, 1.64)
  look.pitch = clamp(look.pitch - dy * factor, -1.46, 1.4)
}
function send() {
  const forward = active
    ? clamp(Number(keys.has('KeyW')) - Number(keys.has('KeyS')) + stick.forward, -1, 1)
    : 0
  const side = active ? clamp(Number(keys.has('KeyD')) - Number(keys.has('KeyA')) + stick.side, -1, 1) : 0
  camp.steer({
    mode: lastMode,
    a: look.a,
    pitch: look.pitch,
    forward,
    side,
    run: keys.has('ShiftLeft') || keys.has('ShiftRight'),
    brake: !active || keys.has('Space'),
  })
}
// Sitting down, standing up and using the door turn the player: follow with the camera.
function follow() {
  const { me } = camp
  if (lastMode === me.mode) return
  lastMode = me.mode
  look.a = me.a
  look.pitch = me.pitch
  resetInput()
}
function act(key) {
  if (!active || dialog.open || !playing()) return
  send()
  camp.act(key)
  follow()
}
window.addEventListener('keydown', (e) => {
  if (!playing() || dialog.open) return
  if (e.code === 'Escape') {
    // The browser releases a captured pointer and pointerlockchange opens the menu.
    if (document.pointerLockElement) return
    e.preventDefault()
    return pause()
  }
  if (!active) return
  keys.add(e.code)
  const key = {
    Digit1: 'smoke',
    Digit2: 'puff',
    Digit3: 'discard',
    Numpad1: 'smoke',
    Numpad2: 'puff',
    Numpad3: 'discard',
    KeyE: 'use',
    KeyQ: 'drop',
    KeyF: 'carry',
    KeyR: 'primary',
    KeyT: 'alt',
  }[e.code]
  if (key && !e.repeat) act(key)
})
window.addEventListener('keyup', (e) => keys.delete(e.code))
window.addEventListener('blur', () => {
  if (playing() && active && !dialog.open && (!mobile || document.pointerLockElement)) pause()
  else resetInput()
})
function press(e) {
  if (!playing() || dialog.open) return
  const locked = document.pointerLockElement === game.canvas
  if (!locked && (!mobile || e.pointerType === 'mouse') && game.canvas.requestPointerLock) {
    lock()
    return
  }
  if (!active) return
  if (!locked) {
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: false }
    game.canvas.setPointerCapture(e.pointerId)
  } else act(e.button === 2 ? 'alt' : 'primary')
}
window.addEventListener('mousemove', (e) => {
  if (active && playing() && document.pointerLockElement === game.canvas) aim(e.movementX, e.movementY)
})
window.addEventListener('pointermove', (e) => {
  if (!active || !playing() || document.pointerLockElement) return
  if (drag && drag.id === e.pointerId) {
    const x = e.clientX - drag.x,
      y = e.clientY - drag.y
    if (Math.abs(x) + Math.abs(y) > 1) drag.moved = true
    aim(x, y)
    drag.x = e.clientX
    drag.y = e.clientY
  }
})
window.addEventListener('pointerup', (e) => {
  if (drag && drag.id === e.pointerId) {
    if (!drag.moved && !mobile) act(e.button === 2 ? 'alt' : 'primary')
    drag = false
  }
})
const pad = $('pad')
function steer(e) {
  const r = pad.getBoundingClientRect(),
    dx = e.clientX - r.left - r.width / 2,
    dy = e.clientY - r.top - r.height / 2
  const m = Math.max(36, Math.hypot(dx, dy))
  stick.side = dx / m
  stick.forward = -dy / m
  pad.firstChild.style.transform = 'translate(' + stick.side * 34 + 'px,' + -stick.forward * 34 + 'px)'
}
pad.onpointerdown = (e) => {
  pad.setPointerCapture(e.pointerId)
  steer(e)
}
pad.onpointermove = (e) => {
  if (pad.hasPointerCapture(e.pointerId)) steer(e)
}
pad.onlostpointercapture = () => {
  stick.side = stick.forward = 0
  pad.firstChild.style.transform = ''
}
for (const [name, key] of Object.entries({
  E: 'use',
  Q: 'drop',
  F: 'carry',
  L: 'primary',
  R: 'alt',
  1: 'smoke',
  2: 'puff',
  3: 'discard',
  '▰': 'brake',
})) {
  const btn = document.createElement('button')
  btn.textContent = name
  btn.onpointerdown = (e) => {
    btn.setPointerCapture(e.pointerId)
    if (key === 'brake') keys.add('Space')
    else act(key)
  }
  btn.onlostpointercapture = () => {
    if (key === 'brake') keys.delete('Space')
  }
  $('actions').append(btn)
}
function frame(t) {
  requestAnimationFrame(frame)
  const dt = Math.min(0.1, (t - lastFrame) / 1000)
  lastFrame = t
  tick(t, dt)
}
function tick(t, dt) {
  if (!playing() || loading) return
  if (!dialog.open) {
    if (active) {
      const dx = Number(keys.has('ArrowRight')) - Number(keys.has('ArrowLeft'))
      const dy = Number(keys.has('ArrowDown')) - Number(keys.has('ArrowUp'))
      if (dx || dy) aim(dx * 720 * dt, dy * 720 * dt)
    }
    send()
    camp.advance(dt)
    follow()
  }
  const line = 'Burgers · ' + camp.w.burgers
  if ($('burgers').textContent !== line) $('burgers').textContent = line
  game.draw(t, camp.state, look, mobile, active)
}
refresh()
requestAnimationFrame(frame)
// ?debug opens the game state in the console.
if (new URLSearchParams(location.search).has('debug'))
  window.G = {
    look,
    keys,
    act,
    tick,
    get camp() {
      return camp
    },
    get game() {
      return game
    },
    lockOff() {
      active = true
    },
  }
