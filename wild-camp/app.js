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
    'Настройки',
    `
    <label>Чувствительность<input type="range" min=".3" max="2.5" step=".1" id="sens"></label>
    <label>Качество графики<select id="quality"><option value="0.75">Экономное</option><option value="1">Обычное</option><option value="1.5">Высокое</option><option value="2">Максимальное</option></select></label>
    <button class="big" id="soundToggle"></button><button class="big primary" id="done">Готово</button>`,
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
  const label = () => ($('soundToggle').textContent = 'Звуки ' + (config.audio ? 'включены' : 'выключены'))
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
    'Как играть',
    `
    <p><b>WASD и мышь</b> — ходить и осматриваться. <b>Shift</b> — бежать. Наведите точку на предмет и нажмите <b>E</b>, чтобы взять его или использовать. <b>Q</b> — положить.</p>
    <p><b>Багажник сзади.</b> Откройте его клавишей E, переключайте комплекты на F, достаньте выбранный на E. Повернитесь и нажмите E на свободном месте. F складывает пустую мебель, Q возвращает её в багажник. Для костра поставьте камни, сложите дрова и разожгите их тремя нажатиями E.</p>
    <p><b>Холодильник в салоне.</b> Откройте на E, выберите продукт на F, возьмите на E. Q с пустыми руками закрывает отсек. Сырую котлету жарьте на плите или мангале 6 секунд. Положите булочки, сыр и готовую котлету на один стол. E забирает бургер. Если он ещё не готов, E забирает сырую котлету или последний ингредиент.</p>
    <p><b>ЛКМ</b> — съесть бургер, выпить пиво, бросить шар или крутить шашку. <b>ПКМ</b> — второй трюк. Летящий шар можно подобрать кнопкой <b>E</b>.</p>
    <p><b>Автодом.</b> E открывает правую дверь. Пройдите через проём или нажмите E ещё раз. F закрывает дверь. Смотрите на предмет и нажимайте E. Q оставляет предмет на тумбе. У открытого крана F позволяет попить.</p>
    <p><b>За рулём.</b> Сядьте в левое переднее кресло на E. W/S — газ и задний ход, A/D — поворот, пробел — тормоз. E после остановки — встать.</p>
    <p><b>Сигарета.</b> 1 — достать, 2 — затянуться, 3 — выбросить.</p>
    <p>Щёлкните по игре, чтобы закрепить мышь. <b>Esc</b> освобождает курсор и ставит игру на паузу. Кнопка «Продолжить» снова закрепляет мышь. На телефоне тяните левый джойстик и водите пальцем по правой части экрана. Кнопки Л и П заменяют ЛКМ и ПКМ.</p>
    <button class="big primary" id="done">Понятно</button>`,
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
  tip('Собираем лагерь…')
  try {
    if (!game) {
      const { buildGame } = await import('./game.js')
      game = buildGame(config, (percent) => tip('Загружаем пейзаж · ' + percent + '%'))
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
    tip('Не удалось открыть 3D-сцену. Проверьте поддержку WebGL 2 и обновите страницу.')
  } finally {
    loading = false
    $('start').disabled = false
  }
}
$('start').onclick = start
function explainDrag() {
  tip('Браузер не поддерживает захват мыши. Для обзора удерживайте кнопку мыши.')
}
function lockFailed() {
  if (!lockPending) return
  lockPending = false
  if (playing() && !dialog.open && !document.pointerLockElement)
    tip('Браузер не закрепил мышь. Разрешите захват курсора и щёлкните по игре ещё раз.')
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
    'На привале',
    `
    <button class="big primary" id="resume">Продолжить</button>
    <button class="big" id="keys">Как играть</button><button class="big" id="prefs">Настройки</button>
    <button class="plain" id="quit">Выйти в меню</button>`,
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
  Л: 'primary',
  П: 'alt',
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
  const line = 'Бургеры · ' + camp.w.burgers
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
