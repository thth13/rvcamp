import * as THREE from 'three';
import { Gfx, uNight } from './gfx.js';
import { WorldView } from './world.js';
import { buildItem, makeRV } from './models.js';
import { Avatar, LOOKS } from './avatar.js';
import { CoatCloth } from './cloth.js';
import { Mover } from './mover.js';
import { raySurface, rayObb, rayBox } from './ray.js';
import { Sound } from './audio.js';
import { Fx } from './fx.js';
import { CAMP, RV_SPAWN, heightAt, shoreDist, clamp, lerp, smooth, FIRE } from './game/world.js';
import { KINDS, REACH, RV, RV_SEATS, RV_LADDER, RV_DRIVER_DOOR, RV_USE, RV_START, RV_WARDROBE, FRIDGE_ITEMS, burnerAt, inShower, INGREDIENTS, TRICKS, PATTY_TEXT, COOK, pattyState, burgerName, burgerQuality, spawnList, EYE } from './game/defs.js';
import { qYaw, qRot, qInvRot } from './game/quat.js';

const $ = (s) => document.querySelector(s), el = (t, c, x) => { const e = document.createElement(t); if (c) e.className = c; if (x !== undefined) e.textContent = x; return e; };
const store = { get(k, d) { try { return JSON.parse(localStorage.getItem('werehere.' + k)) ?? d; } catch { return d; } }, set(k, v) { try { localStorage.setItem('werehere.' + k, JSON.stringify(v)); } catch { /* приватный режим */ } } };
const V = (x, y, z) => new THREE.Vector3(x, y, z), UP = V(0, 1, 0);

let gfx;
try { gfx = new Gfx($('#c')); } catch (e) { $('#err').textContent = 'Your browser could not start 3D graphics (WebGL). Check that hardware acceleration is turned on in its settings.'; $('#start').disabled = true; throw e; }
let autoQ = store.get('q', null) === null; gfx.setQuality(store.get('q', 1));
const scene = gfx.scene, snd = new Sound(); snd.vol = store.get('vol', 0.8);
await document.fonts.load('40px "Dela Gothic One"', 'Pinewood').catch(() => {});
const world = new WorldView(scene), fx = new Fx(scene); world.gQ = gfx.quality;
const rvG = makeRV(); scene.add(rvG);

// ---------- состояние ----------
const S = { started: false, items: new Map(), tod: 0, look: null };
let sim = null; // физика и правила, game/sim.js
class Buf { // буфер снимков для плавного движения
  constructor(n, q) { this.n = n; this.q = q; this.l = []; this.out = new Array(n).fill(0); }
  reset() { this.l.length = 0; }
  push(ts, a) { const l = this.l, e = l[l.length - 1]; if (e && ts <= e[0]) return; if (e && ts - e[0] > 0.03) l.push([ts - 1 / 60, e[1]]); l.push([ts, a]); if (l.length > 24) l.shift(); }
  at(t) {
    const l = this.l; if (!l.length) return null; while (l.length > 2 && l[1][0] <= t) l.shift();
    if (l.length === 1 || t <= l[0][0]) return l[0][1]; const [t0, a] = l[0], [t1, b] = l[1], k = clamp((t - t0) / (t1 - t0), 0, 1), o = this.out;
    for (let i = 0; i < this.n; i++) o[i] = a[i] + (b[i] - a[i]) * k;
    if (this.q >= 0) { const q = this.q, d = a[q] * b[q] + a[q + 1] * b[q + 1] + a[q + 2] * b[q + 2] + a[q + 3] * b[q + 3], s = d < 0 ? -1 : 1; let L = 0; for (let i = q; i < q + 4; i++) { o[i] = a[i] + (b[i] * s - a[i]) * k; L += o[i] * o[i]; } L = Math.sqrt(L) || 1; for (let i = q; i < q + 4; i++) o[i] /= L; }
    return o;
  }
}
const rv = { buf: new Buf(15, 3), pos: V(RV_SPAWN.x, heightAt(RV_SPAWN.x, RV_SPAWN.z) + RV.stand, RV_SPAWN.z), rot: new THREE.Quaternion(), yaw: 0, st: { ...RV_START }, steer: 0, speed: 0, fl: 0, susp: [0.38, 0.38, 0.38, 0.38], gas: 0, lin: V(0, 0, 0), ang: V(0, 0, 0),
  velAt(p) { const x = p.x - this.pos.x, y = p.y - this.pos.y, z = p.z - this.pos.z, a = this.ang; return { x: this.lin.x + a.y * z - a.z * y, y: this.lin.y + a.z * x - a.x * z, z: this.lin.z + a.x * y - a.y * x }; },
  toW(p) { const r = qRot(this.rot, p); return V(r.x + this.pos.x, r.y + this.pos.y, r.z + this.pos.z); }, toL(p) { const r = qInvRot(this.rot, { x: p.x - this.pos.x, y: p.y - this.pos.y, z: p.z - this.pos.z }); return V(r.x, r.y, r.z); } };
const me = { mv: new Mover(), yaw: 0, pitch: 0, seat: null, hold: null, wear: null, tp: store.get('tp', false), dtp: false, charge: 0, chBtn: -1, drunk: 0, tilt: 0, trickCam: 0, nextTrick: 0, catchHint: 0, speed: 0, step: 0, hurt: 0, camD: 3.4 };
const K = {}; // нажатые клавиши
let active = false, noLock = false, modal = false, sens = store.get('sens', 1);
S.look = store.get('look', [Math.random() * 6 | 0, Math.random() * 5 | 0, Math.random() * 5 | 0, Math.random() * 4 | 0]);
const av = new Avatar([...S.look], 0); scene.add(av.root); // сам игрок: и в меню, и в игре

// ---------- связь с миром ----------
const send = (m) => sim?.act(m);
function onMsg(m) {
  switch (m.t) {
    case 's': snap(m); break;
    case 'item': putItem(m.i, m.ts); break;
    case 'del': delItem(m.id); break;
    case 'rvs': rv.st = m.st; break;
    case 'tod': S.tod = m.v; gfx.setTod(m.v); seg('#tod', m.v); break;
    case 'ev': event(m); break;
  }
}
const drain = () => { for (const m of sim.drain()) onMsg(m); };
function clearItems() { for (const id of [...S.items.keys()]) delItem(id); for (const o of demo) o.removeFromParent(); demo.length = 0; }
function begin(m) {
  S.started = true; clearItems(); rv.buf.reset(); rv.buf.push(m.ts, m.rv);
  for (const i of m.items) putItem(i, m.ts);
  me.mv.set(0, ...m.me); me.yaw = 0.1; me.pitch = -0.04;
  rv.st = m.rvs; S.tod = m.tod; gfx.setTod(m.tod, true); seg('#tod', m.tod);
  $('#menu').hidden = true; $('#hud').hidden = false; document.body.classList.remove('menu'); lock();
  setTimeout(() => tip('Look around: the grill and cooler are by the table, the beer is by the motorhome. Press Tab for all controls', 9), 900);
  setTimeout(() => { if (!active && !modal) tip('Click the game to look around with the mouse', 6); }, 1500); // браузер не отдал мышь сразу
}
function snap(m) {
  if (m.j) { rv.buf.reset(); for (const i of S.items.values()) i.buf.reset(); }
  rv.buf.push(m.ts, m.rv);
  for (const a of m.i) { const i = S.items.get(a[0]); if (i) i.buf.push(m.ts, a.slice(1)); }
}
const objKey = (i) => i.k + JSON.stringify(i.k === 'patty' ? 0 : i.k === 'grill' ? 0 : i.k === 'coat' ? [i.d.v, i.d.hung] : i.d);
function putItem(n, ts) {
  let it = S.items.get(n.id);
  const free = !n.h && !n.w;
  if (!it) { it = { id: n.id, buf: new Buf(7, 3), pos: V(0, 0, 0), rot: new THREE.Quaternion(), key: '' }; S.items.set(n.id, it); }
  const was = it.h, wasW = it.w; Object.assign(it, { k: n.k, d: n.d, h: n.h, w: n.w });
  const key = objKey(it);
  if (key !== it.key) { it.key = key; it.obj?.removeFromParent(); if (it.hangCloth) { it.hangCloth.dispose(); it.hangCloth = null; } it.obj = null; if (n.d.hung) hang(it, n.p); else it.obj = buildItem(it); if (it.h) av.setHeld(null); }
  else if (it.k === 'patty') it.obj.userData.paint(it.d);
  if (was && !it.h) av.setHeld(null); if (wasW && !it.w) av.setWorn(null);
  if (free) { if (was || wasW || !it.buf.l.length) { it.buf.reset(); it.buf.push(ts, n.p); it.pos.fromArray(n.p); it.rot.fromArray(n.p, 3); } if (it.obj && it.obj.parent !== scene) { it.obj.userData.fold?.(false); scene.add(it.obj); } }
  if (it.h && av.held !== it) { it.obj?.removeFromParent(); av.setHeld(it, it.obj); } else if (it.h && it.obj && it.k !== 'coat' && !it.obj.parent) av.setHeld(it, it.obj);
  if (it.w) { it.obj?.removeFromParent(); av.setWorn(it); }
  if (it.h) me.hold = it; else if (me.hold === it) me.hold = null; if (it.w) me.wear = it; else if (me.wear === it) me.wear = null;
}
function hang(it, p) { it.hangCloth = new CoatCloth(it.d.v); scene.add(it.hangCloth.mesh); const y = 2 * Math.atan2(p[4], p[6]); it.hangPose = { P: V(p[0], p[1] + 0.12, p[2]), A: V(Math.cos(y), 0, -Math.sin(y)), D: V(0, -1, 0), k: 0.05 }; it.pos.fromArray(p); }
function delItem(id) { const it = S.items.get(id); if (!it) return; it.obj?.removeFromParent(); it.hangCloth?.dispose(); if (it.h) av.setHeld(null); if (it.w) av.setWorn(null); if (me.hold === it) me.hold = null; if (me.wear === it) me.wear = null; S.items.delete(id); }

// ---------- события ----------
const myPos = () => av.root.getWorldPosition(V(0, 0, 0)).add(V(0, 1.2, 0));
const volAt = (p) => { const d = gfx.cam.position.distanceTo(Array.isArray(p) ? V(...p) : p); return clamp(1.25 / (1 + d * 0.16) - 0.06, 0, 1); };
function event(m) {
  const at = m.p ? V(...m.p) : myPos(), v = volAt(at);
  const mouth = () => (!viewTp() ? gfx.cam.localToWorld(V(0, -0.12, -0.35)) : myPos().add(V(0, 0.3, 0)).add(V(0, 0, -0.2).applyQuaternion(av.root.getWorldQuaternion(new THREE.Quaternion())))).toArray();
  switch (m.e) {
    case 'tip': tip(m.text); break;
    case 'seat': seatMe(m.s); snd.play('soft', v, 0.5); break;
    case 'take': av.play('grab', 0.35); snd.play(KINDS[m.k].big ? 'cloth' : 'grab', v); break;
    case 'put': av.play('grab', 0.35); snd.play('put', v); break;
    case 'open': av.play('open', 0.4); snd.play(m.k === 'can' ? 'open' : 'cap', v); setTimeout(() => { const h = av.hold.getWorldPosition(V(0, 0, 0)); fx.foam([h.x, h.y + 0.12, h.z]); }, 60); break;
    case 'sip': av.play('sip', 1.05); snd.play('sip', v); me.drunk = Math.min(1.05, me.drunk + (m.k === 'can' ? 0.075 : 0.09)); if (me.drunk > 1) passOut(); if (!m.left) setTimeout(() => { snd.play('burp', v); }, 1150); break;
    case 'bite': av.play('bite', 0.5); snd.play('bite', v); setTimeout(() => fx.crumbs(mouth()), 180);
      if (m.done && m.q) { const T = { good: ['Cooked to perfection', 'good'], half: ['Still pink inside', 'bad'], raw: ['The patty is raw. Bold move', 'bad'], burnt: ['Tastes like a campfire', 'bad'] }[m.q]; tip(`${m.name}: ${T[0].toLowerCase()}`); me.drunk = Math.max(0, me.drunk - 0.25); snd.play(T[1], v); if (m.q === 'good') fx.confetti(mouth()); } break;
    case 'stack': av.play('grab', 0.3); snd.play('put', v); break;
    case 'burger': snd.play(m.q === 'good' ? 'good' : 'put', v); av.play('grab', 0.3); tip(`You made a ${m.name.toLowerCase()}. The patty is ${PATTY_TEXT[m.q]}`); if (m.q === 'good') fx.confetti(at.toArray()); break;
    case 'sizzle': snd.play('sizzle', v); break;
    case 'flip': av.play('grab', 0.35); snd.play('cloth', v); setTimeout(() => snd.play('sizzle', v), 430); break;
    case 'ignite': { const i = S.items.get(m.i); if (i) { snd.play('ignite', volAt(i.pos)); for (let k = 0; k < 14; k++) fx.smoke([i.pos.x, i.pos.y + 0.8, i.pos.z], 0.2, 0.35); } break; }
    case 'douse': { const i = S.items.get(m.i); if (i) snd.play('sizzle', volAt(i.pos)); break; }
    case 'throw': av.two = KINDS[m.k].big; av.play('throw', 0.32); snd.play('throw', v * (0.5 + m.pow * 0.5)); break;
    case 'hit': snd.play({ can: 'tin', bottle: 'glass', ball: 'thud', grill: 'tin', canpack: 'tin', crate: 'glass' }[m.k] || (KINDS[m.k].big ? 'thud' : 'soft'), v, m.s); if (m.k === 'ball' && m.s > 0.35 && m.p[1] > 0.3) fx.dust(m.p, 0.7, 8); break;
    case 'splash': snd.play('splash', volAt(m.p) * m.s); fx.splash(m.p, m.s); break;
    case 'knock': snd.play('knock', v); fx.stars(at.toArray()); knock(V(...m.v), m.down ? 1.5 : 0); if (m.k === 'ball') tip(m.down ? 'The ball knocked you down' : 'The ball hit you'); break;
    case 'bonk': snd.play('tin', v, 1); me.hurt = 0.4; break;
    case 'catch': snd.play('good', v * 0.8); av.play('grab', 0.3); combo('Caught!', m.n > 1 ? `Catches in a row: ${m.n}` : ''); break;
    case 'rallyEnd': if (m.n > 1) tip(`The ball is down. You made ${m.n} catches in a row`); break;
    case 'trick': av.startTrick(m.n); snd.play(m.n === 4 ? 'lezg' : 'cloth', v); me.trickCam = TRICKS[m.n].dur + 1.1; if (!viewWas) me.pitch = -0.12; combo(TRICKS[m.n].name, m.combo > 1 ? `Combo ×${m.combo}, ${m.pts} points` : `${m.pts} points`); break;
    case 'cloth': snd.play('cloth', v); break;
    case 'emote': av.emo = { n: m.n, t: 0 }; break;
    case 'rv': { av.play('grab', 0.35); const w = rv.toW(V(...RV_USE[m.k].aim)), q = volAt(w); snd.play(['light', 'radio', 'tap', 'shower'].includes(m.k) ? 'click' : m.k === 's1' || m.k === 's2' ? (m.on ? 'ignite' : 'click') : 'door', q); break; }
    case 'water': av.play('sip', 1); snd.play('sip', v); me.drunk = Math.max(0, me.drunk - 0.18); if (me.drunk > 0.1) tip('Cold water helps. Your head is clearing'); break;
    case 'flush': rvG.userData.flush = 2.6; snd.play('flush', volAt(rv.toW(V(0.8, 0.5, -2.45)))); break;
    case 'sleep': tip(`You slept until ${['sunset', 'morning', 'nightfall'][m.v]}`); break;
    case 'horn': snd.play('horn', volAt(rv.pos)); break;
    case 'click': snd.play('click', v); break;
    case 'recover': snd.play('good', volAt(rv.pos)); tip('The motorhome is back on the road'); break;
    case 'reset': tip('Everything is back at camp'); break;
  }
}
let viewWas = false;
function knock(v, down) { const m = me.mv; if (me.seat) return; const u = m.f ? qInvRot(rv.rot, v) : v; m.vx += u.x; m.vz += u.z; m.vy = Math.max(m.vy, u.y); m.ground = false; m.down = Math.max(m.down, down); me.hurt = down ? 1 : 0.5; me.charge = 0; me.chBtn = -1; }
function passOut() { me.drunk = 0.6; if (me.seat) send({ t: 'stand' }); me.mv.down = 4.5; tip('That was one too many. Lie down and breathe'); }
function seatMe(s) {
  const old = me.seat, m = me.mv; me.seat = s; me.charge = 0;
  if (s) { if (RV_SEATS[s]) { const q = RV_SEATS[s]; m.set(1, ...q.at); me.yaw = q.yaw; me.pitch = q.lie ? 0.4 : s === 'driver' ? -0.06 : 0; } else { const c = S.items.get(+s.slice(1)); if (c) { me.yaw = yawOf(c.rot); me.pitch = 0; } } }
  else if (old) { if (RV_SEATS[old]) m.set(1, ...RV_SEATS[old].exit); else { const c = S.items.get(+old.slice(1)); const p = c ? c.pos : V(m.x, m.y, m.z), a = c ? yawOf(c.rot) : me.yaw, x = p.x - Math.sin(a) * 0.62, z = p.z - Math.cos(a) * 0.62; if (rvInside(p)) { const l = rv.toL(V(x, p.y, z)); m.set(1, l.x, Math.max(0, l.y), l.z); me.yaw -= rv.yaw; } else m.set(0, x, Math.max(heightAt(x, z), p.y), z); } }
}
const yawOf = (q) => { const f = qRot(q, { x: 0, y: 0, z: 1 }); return Math.atan2(f.x, f.z); };
const rvInside = (p) => { const l = rv.toL(p); return Math.abs(l.x) < 1.2 && l.y > -0.1 && l.y < 2.2 && l.z > RV.z0 && l.z < 3; };

// ---------- интерфейс ----------
const tipQ = $('#tips');
function tip(text, dur = 3.4) { if (tipQ.lastChild?.textContent === text) tipQ.lastChild.remove(); const p = el('p', '', text); tipQ.append(p); while (tipQ.children.length > 3) tipQ.firstChild.remove(); setTimeout(() => p.classList.add('out'), dur * 1000); setTimeout(() => p.remove(), dur * 1000 + 450); }
let comboT = 0; function combo(a, b) { const c = $('#combo'); c.replaceChildren(el('b', '', a), b); c.style.opacity = 1; clearTimeout(comboT); comboT = setTimeout(() => { c.style.opacity = 0; }, 2200); }
function seg(s, v) { for (const b of document.querySelectorAll(s + ' button')) b.setAttribute('aria-pressed', +b.dataset.v === v); }
const KEYS = [['W A S D', 'walk or drive'], ['Shift', 'run'], ['Space', 'jump, handbrake when driving'], ['E', 'take, put down, sit, cook, open, switch on'], ['F', 'pick up furniture, second action'], ['LMB', 'drink, eat, throw the ball, spin the cherkeska'], ['RMB', 'hold and release to throw what you hold'], ['G', 'drop at your feet'], ['1 – 5', 'cherkeska tricks, or gestures without it'], ['C', 'put the cherkeska on or take it off'], ['V', 'first or third person view'], ['H', 'horn'], ['L', 'headlights'], ['R', 'hold to put the motorhome back on the road'], ['Tab', 'this menu']];
$('#keys').append(...KEYS.flatMap(([k, t]) => { const d = el('dt'); d.append(...(k.includes('–') ? [k] : k.split(' ')).map((x) => el('kbd', '', x))); return [d, el('dd', '', t)]; }));
function looks() {
  const row = (t, n) => { const d = el('div', 'look'); d.append(el('span', '', t), n); return d; }, set = (i, v) => { S.look[i] = v; store.set('look', S.look); av.setLook([...S.look]); looks(); };
  const sw = (i, list, names) => { const o = el('div', 'opts'); list.forEach((c, j) => { const b = el('button', 'sw'); b.type = 'button'; b.style.backgroundColor = c; b.setAttribute('aria-label', `${names} ${j + 1}`); b.setAttribute('aria-pressed', S.look[i] === j); b.onclick = () => set(i, j); o.append(b); }); return o; };
  const st = (i, list) => { const o = el('div', 'step'), a = el('button', '', '‹'), b = el('button', '', '›'), n = list.length; a.type = b.type = 'button'; a.setAttribute('aria-label', 'Previous option'); b.setAttribute('aria-label', 'Next option'); a.onclick = () => set(i, (S.look[i] + n - 1) % n); b.onclick = () => set(i, (S.look[i] + 1) % n); o.append(a, el('b', '', list[S.look[i] % n]), b); return o; };
  $('#looks').replaceChildren(row('Shirt', sw(0, LOOKS.outfit.map((x) => x[0]), 'Shirt')), row('Skin', sw(2, LOOKS.skin, 'Skin')), row('Hat', st(1, LOOKS.hat)), row('Face', st(3, LOOKS.face)));
}
looks();
// Физика весит больше остального, поэтому грузится отдельно, пока игрок в меню.
let simP = null; const loadSim = () => (simP ??= import('./game/sim.js')); loadSim().catch(() => {});
$('#start').onclick = async () => {
  const b = $('#start'); snd.start(); snd.play('ui'); $('#err').textContent = ''; b.disabled = true; b.textContent = 'Setting up camp';
  try { const { Sim } = await loadSim(); sim = new Sim(); begin(sim.fullState()); }
  catch (e) { console.error(e); simP = null; b.disabled = false; b.textContent = "Let's go"; $('#err').textContent = 'The game did not load. Check your connection and press the button again.'; }
};
$('#quit').onclick = () => location.reload();
$('#vol').value = snd.vol; $('#vol').oninput = (e) => { snd.setVol(+e.target.value); store.set('vol', snd.vol); }; $('#sens').value = sens; $('#sens').oninput = (e) => { sens = +e.target.value; store.set('sens', sens); };
$('#qual').onclick = (e) => { const v = e.target.dataset.v; if (v === undefined) return; autoQ = false; store.set('q', +v); gfx.setQuality(+v); world.gQ = +v; seg('#qual', +v); }; seg('#qual', gfx.quality);
$('#tod').onclick = (e) => { if (e.target.dataset.v !== undefined) send({ t: 'tod', v: +e.target.dataset.v }); };
$('#reset').onclick = () => { send({ t: 'reset' }); resume(); };
function pause() { if (modal || !S.started) return; modal = true; unlock(); for (const k in K) K[k] = 0; $('#pause').showModal(); $('#resume').focus(); }
function resume() { if ($('#pause').open) $('#pause').close(); modal = false; lock(); }
$('#resume').onclick = resume; $('#pause').addEventListener('close', () => { modal = false; });
$('#pause').addEventListener('cancel', () => { modal = false; });

// ---------- ввод ----------
const cv = $('#c');
function lock() { if (noLock) { active = true; return; } try { const r = cv.requestPointerLock?.(); r?.catch?.(() => {}); if (!cv.requestPointerLock) { noLock = true; active = true; } } catch { noLock = true; active = true; } }
function unlock() { active = false; if (document.pointerLockElement) document.exitPointerLock(); }
document.addEventListener('pointerlockchange', () => { const on = document.pointerLockElement === cv; if (on) { active = true; noLock = false; } else if (!noLock) { const was = active; active = false; if (was && S.started && !modal) pause(); } });
let lockFails = 0; document.addEventListener('pointerlockerror', () => { if (++lockFails >= 2) { noLock = true; active = S.started && !modal; } });
addEventListener('mousemove', (e) => { if (!active || modal) return; const k = 0.0021 * sens; me.yaw -= clamp(e.movementX, -250, 250) * k; me.pitch = clamp(me.pitch - clamp(e.movementY, -250, 250) * k, -1.45, 1.4); });
cv.addEventListener('mousedown', (e) => { if (!S.started) return; snd.start(); if (!active) { lock(); return; } mouse(e.button, true); });
addEventListener('mouseup', (e) => { if (S.started) mouse(e.button, false); });
addEventListener('contextmenu', (e) => e.preventDefault());
addEventListener('blur', () => { for (const k in K) K[k] = 0; });
addEventListener('resize', () => gfx.resize());
addEventListener('keydown', (e) => {
  if (!S.started) return;
  if (e.code === 'Tab') { e.preventDefault(); if (!e.repeat) modal ? resume() : pause(); return; }
  if (modal) return; if (e.code === 'Escape' && noLock) { pause(); return; }
  if (['Space', 'KeyS', 'KeyD', 'KeyF', 'KeyG', 'KeyH', 'KeyL', 'KeyR'].includes(e.code) && !e.metaKey) e.preventDefault();
  if (e.metaKey || e.repeat) return; K[e.code] = 1; key(e.code);
});
addEventListener('keyup', (e) => { K[e.code] = 0; });
function key(c) {
  const drv = me.seat === 'driver';
  if (c === 'KeyV') { if (drv) me.dtp = !me.dtp; else { me.tp = !me.tp; store.set('tp', me.tp); } return; }
  if (c === 'KeyH' && drv) return send({ t: 'horn' }); if (c === 'KeyL' && drv) return send({ t: 'lights' });
  if (me.mv.down > 0) return;
  if (c === 'KeyE') { if (me.seat) return send({ t: 'stand' }); if (A.E) A.E.fn(); else if (!me.hold) { send({ t: 'catch' }); av.play('grab', 0.35); } }
  else if (c === 'KeyF') A.F?.fn(); else if (c === 'KeyG') { if (me.hold) send({ t: 'drop' }); }
  else if (c === 'KeyC') { if (me.wear || me.hold?.k === 'coat') send({ t: 'wear' }); }
  else if (/^Digit[1-5]$/.test(c)) { const n = +c[5] - 1; if (me.hold?.k === 'coat' || (n === 4 && me.wear)) trick(n); else if (n < 4) send({ t: 'emote', n }); }
}
function trick(n) { viewWas = viewTp(); send({ t: 'trick', n }); }
function mouse(b, down) {
  if (modal || me.mv.down > 0) return; const h = me.hold;
  if (down) {
    if (b === 0 && !h) { if (me.wear && !me.seat) trick(4); else { send({ t: 'catch' }); av.play('grab', 0.35); } }
    else if (b === 0 && h.k === 'coat') { trick(me.nextTrick); me.nextTrick = (me.nextTrick + 1) % 4; }
    else if (b === 0 && h.k !== 'ball' && !KINDS[h.k].big) send({ t: 'use' });
    else if (h && (b === 2 || h.k === 'ball')) { me.chBtn = b; me.charge = 0.001; }
  } else if (b === me.chBtn) { if (h && me.charge > 0) { const m = me.mv; send({ t: 'throw', pow: me.charge, v: [m.vx, m.vy, m.vz] }); } me.charge = 0; me.chBtn = -1; }
}

// ---------- прицел и действия ----------
const A = { E: null, F: null, title: '', info: null, place: null };
const ring = new THREE.Mesh(new THREE.RingGeometry(0.1, 0.125, 28).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#ffd05a', transparent: true, opacity: 0.85, depthTest: false })); ring.renderOrder = 9; ring.visible = false; scene.add(ring);
const topOf = (k) => KINDS[k].top ?? KINDS[k].solid[1];
function aim(eye) {
  A.E = A.F = A.info = A.place = null; A.title = ''; if (me.mv.down > 0 || av.trick) return;
  const c = gfx.cam, d = V(0, 0, -1).applyQuaternion(c.quaternion);
  if (me.seat) { // сидя доступны только приборы рядом, на F
    const q = RV_SEATS[me.seat]; if (!q) return; if (q.lie) { A.F = { text: `Sleep until ${['nightfall', 'sunset', 'morning'][S.tod]}`, fn: () => send({ t: 'sleep' }) }; return; } if (me.seat === 'wc') { A.F = { text: 'Flush', fn: () => send({ t: 'flush' }) }; return; } if (viewTp()) return;
    const u = rvUse(rv.toL(eye), qInvRot(rv.rot, d), 1.6); if (u) { A.title = u.title; A.F = u.E; } return;
  }
  const skip = Math.max(0, eye.clone().sub(c.position).dot(d) - 0.25), o = c.position.clone().addScaledVector(d, skip), h = me.hold, HK = h && KINDS[h.k];
  const surf = raySurface(o, d, REACH + 0.4, rv), lim = Math.min(REACH, (surf ? surf.t : 99) + 0.4); let best = null, near = null;
  for (const it of S.items.values()) {
    if (it.h || it.w || it.pos.distanceToSquared(o) > 30) continue;
    if (it.d.hung) { const a = it.hangPose.A, r = rayObb(o, d, it.pos, qYaw(Math.atan2(-a.z, a.x)), [0, -0.45, 0], [0.34, 0.65, 0.2]); if (r && r.t < lim && (!best || r.t < best.t)) best = { ...r, it }; continue; }
    const B = KINDS[it.k].aim, p = it.k === 'ball' ? 0.05 : KINDS[it.k].big ? 0 : 0.025, r = rayObb(o, d, it.pos, it.rot, [0, B[3], 0], [B[0] + p, B[1] + p, B[2] + p]), bias = KINDS[it.k].big ? 0 : 0.35;
    if (r && r.t < lim) { if (!best || r.t - bias < best.t - best.bias) best = { ...r, it, bias }; }
    else if (!KINDS[it.k].big) { const w = it.pos.clone().sub(o), t = w.dot(d); if (t > 0.2 && t < Math.min(REACH, lim)) { const q = w.addScaledVector(d, -t).length(); if (q < 0.13 && (!near || q < near.q)) near = { q, t, it, bias: 0.35, local: V(0, 0, 0) }; } }
  }
  if (near && (!best || near.t - 0.35 < best.t - (best.bias || 0))) best = near;
  // места в доме
  let seat = null; if (!h || !HK.big) {
    const O = rv.toL(o), D = qInvRot(rv.rot, d); if (O.length() < 9) { const T = (id, b) => { const r = rayBox(O, D, [b[0], b[1], b[2]], [b[3], b[4], b[5]]); if (r && r.t < REACH && r.t < (surf ? surf.t : 99) + 0.3 && (!seat || r.t < seat.t)) seat = { t: r.t, id }; };
      if (me.mv.f && O.y < 2.2) for (const k in RV_SEATS) T(k, RV_SEATS[k].aim);
      if (!me.mv.f) T('driver', RV_DRIVER_DOOR); T('ladder', RV_LADDER.aim);
      const u = rvUse(O, D, Math.min(REACH, (surf ? surf.t : 99) + 0.14)); if (u && (!seat || u.t < seat.t) && (!h || u.k !== 'fridgeIn')) seat = u; }
  }
  const it = best?.it;
  if (seat && (!best || seat.t < best.t)) {
    if (seat.k) { if (h && (seat.k === 's1' || seat.k === 's2') && h.k === 'patty') { /* котлету кладём на горелку ниже */ } else { A.title = seat.title; A.E = seat.E; A.F = seat.F; return; } }
    else if (seat.id === 'ladder') { const top = me.mv.f && me.mv.y > 2; A.title = 'Ladder'; A.E = { text: top ? 'Climb down' : 'Climb onto the roof', fn: () => { if (top) { const w = rv.toW(V(...RV_LADDER.bottom)); me.yaw += rv.yaw; me.mv.set(0, w.x, heightAt(w.x, w.z), w.z); } else { if (!me.mv.f) me.yaw -= rv.yaw; me.mv.set(1, ...RV_LADDER.top); } snd.play('put'); } }; }
    else { A.title = ''; A.E = { text: RV_SEATS[seat.id].name, fn: () => send({ t: 'sit', s: seat.id }) }; if (seat.id === 'wc') A.F = { text: 'Flush', fn: () => send({ t: 'flush' }) }; }
    if (!seat.k) return;
  }
  const take = () => send({ t: 'take', id: it.id }), act = (part) => () => send({ t: 'act', id: it.id, part });
  let placeOnItem = null;
  if (it) {
    A.title = KINDS[it.k].name; const gives = KINDS[it.k].gives, open = (it.k === 'bun' || it.k === 'burger') && !it.d.closed;
    if (it.k === 'patty') { const up = 1 - 2 * (it.rot.x ** 2 + it.rot.z ** 2) > 0; A.info = { cook: up ? it.d : { a: it.d.b, b: it.d.a } }; } /* a — та сторона, что сейчас сверху */
    if (it.k === 'burger') A.title = it.d.closed ? `${burgerName(it.d)}, ${PATTY_TEXT[burgerQuality(it.d)]}` : 'Burger without a top'; if (gives) A.title += `, ${it.d.n} left`; if (it.k === 'can' || it.k === 'bottle') A.title += !it.d.open ? '' : it.d.left ? ', open' : ', empty';
    if (!h) {
      if (it.k === 'grill') { A.E = { text: it.d.lit ? 'Put out the coals' : 'Light the coals', fn: act() }; A.F = { text: 'Pick up', fn: take }; }
      else if (it.k === 'cooler') { const part = best.local.x > 0.155 ? 0 : best.local.x < -0.155 ? 2 : 1; A.E = { text: 'Take ' + ['a bun', 'a patty', 'cheese'][part], fn: act(part) }; A.F = { text: 'Pick up', fn: take }; }
      else if (gives) { if (it.d.n) A.E = { text: it.k === 'canpack' ? 'Take a can' : 'Take a bottle', fn: act() }; else A.info = { text: 'A refill is on its way' }; A.F = { text: 'Pick up', fn: take }; }
      else if (it.k === 'table') A.F = { text: 'Fold and pick up', fn: take };
      else if (it.k === 'chair') { A.E = { text: 'Sit down', fn: () => send({ t: 'sit', s: 'c' + it.id }) }; A.F = { text: 'Pick up', fn: take }; }
      else if (it.k === 'patty' && onGrill(it)) { A.E = { text: 'Flip', fn: act() }; A.F = { text: 'Take off the heat', fn: take }; }
      else if (it.k === 'burger' && open) { A.E = { text: 'Put the top bun on', fn: act() }; A.F = { text: 'Take', fn: take }; }
      else A.E = { text: 'Take', fn: take };
      return;
    }
    if (open && (h.k === 'patty' || h.k === 'cheese')) { A.E = { text: h.k === 'patty' ? 'Add the patty' : 'Add the cheese', fn: act() }; return; }
    if (gives && h.k === gives && !h.d.open && it.d.n < 12) { A.E = { text: 'Put it back', fn: act() }; return; }
    if (it.k === 'cooler' && INGREDIENTS.includes(h.k) && !(h.d.a > 0.05 || h.d.b > 0.05)) { A.E = { text: 'Put it back in the cooler', fn: act() }; return; }
    if (it.k === 'grill' && h.k !== 'patty' && !HK.big) { A.E = { text: it.d.lit ? 'Put out the coals' : 'Light the coals', fn: act() }; return; }
  }
  // куда положить
  let P = null, inRv = me.mv.f;
  for (const t of S.items.values()) { if (t.h || t.w || !KINDS[t.k].solid || t.pos.distanceToSquared(o) > 25) continue; const s = KINDS[t.k].solid, y = topOf(t.k), r = rayObb(o, d, t.pos, t.rot, [0, y / 2, 0], [s[0], y / 2, s[2]]); if (r && r.t < REACH && (!P || r.t < P.t) && (!surf || r.t < surf.t)) { const L = r.local; if (r.n.y > 0.5 || !HK.big) { const mx = t.k === 'grill' ? 0.38 : s[0] - 0.12, mz = t.k === 'grill' ? 0.1 : s[2] - 0.12; const w = qRot(t.rot, { x: clamp(L.x, -mx, mx), y, z: clamp(L.z, -mz, mz) }); P = { t: r.t, p: V(w.x + t.pos.x, w.y + t.pos.y, w.z + t.pos.z), on: t }; } } }
  if (!P && surf && surf.t < REACH + 0.2 && surf.n.y > 0.6) { P = { t: surf.t, p: o.clone().addScaledVector(d, surf.t) }; inRv = inRv || surf.f; }
  if (P && h) {
    if (HK.big && P.on) return;
    A.place = P.p; A.title = P.on ? KINDS[P.on.k].name : A.title && !it ? A.title : ''; if (it && !P.on) A.title = '';
    const ya = (me.mv.f ? me.yaw + rv.yaw : me.yaw) + (h.k === 'chair' ? 0 : Math.PI), at = inRv ? rv.toL(P.p) : P.p;
    A.E = { text: (P.on?.k === 'grill' || (inRv && burnerAt(at))) && h.k === 'patty' ? (P.on ? 'Put on the grill' : 'Put on the burner') : h.k === 'table' ? 'Set up the table' : 'Put down', fn: () => send({ t: 'place', x: at.x, y: at.y, z: at.z, yaw: inRv ? ya - rv.yaw : ya, f: inRv ? 1 : 0 }) };
  }
}
/** Дверцы, краны, горелки и прочее в доме: ближайшее под прицелом. O, D — луч в координатах дома. */
function rvUse(O, D, max) {
  let best = null; const st = rv.st, hit = (b) => { const r = rayBox(O, D, [b[0], b[1], b[2]], [b[3], b[4], b[5]]); return r && r.t < max && (!best || r.t < best.t) ? r : null; };
  for (const k in RV_USE) {
    const U = RV_USE[k]; if (!me.mv.f && !U.out) continue; const r = hit(st[k] && U.aim1 ? U.aim1 : U.aim); if (!r) continue; const fn = () => send({ t: 'rv', k });
    if (k === 'fridge' && st.fridge) { const y = O.y + D.y * r.t, part = FRIDGE_ITEMS.findIndex((f) => y > f[2]); best = { t: r.t, k: 'fridgeIn', title: 'Fridge', E: { text: FRIDGE_ITEMS[part][1], fn: () => send({ t: 'fridge', part }) }, F: { text: 'Close', fn } }; continue; }
    best = { t: r.t, k, title: U.name, E: { text: st[k] ? U.on : U.off, fn }, F: k === 'tap' && st.tap && !me.hold ? { text: 'Drink some water', fn: () => send({ t: 'water' }) } : null };
  }
  if (me.mv.f && !me.seat) { const r = hit(RV_WARDROBE); if (r) best = { t: r.t, k: 'wardrobe', title: 'Wardrobe', E: { text: 'Change clothes', fn: () => { S.look[0] = (S.look[0] + 1) % LOOKS.outfit.length; store.set('look', S.look); av.setLook([...S.look]); snd.play('cloth'); } } }; }
  return best;
}
function onGrill(p) { const b = burnerAt(rv.toL(p.pos)); if (b) return { d: { lit: rv.st[b] } }; for (const g of S.items.values()) if (g.k === 'grill' && !g.h) { const l = qInvRot(g.rot, { x: p.pos.x - g.pos.x, y: p.pos.y - g.pos.y, z: p.pos.z - g.pos.z }); if (Math.abs(l.x) < 0.52 && Math.abs(l.z) < 0.25 && l.y > 0.72 && l.y < 1.4) return g; } return null; }
let pKey = '', hKey = ''; const kb = (k, t) => { const d = el('div'); d.append(el('kbd', '', k), t); return d; };
function hudUpdate() {
  const h = me.hold, drv = me.seat === 'driver', cook = A.info?.cook, k = [A.title, A.E?.text, A.F?.text, A.info?.text, cook && [cook.a.toFixed(2), cook.b.toFixed(2)], me.seat, me.mv.down > 0].join('|');
  if (k !== pKey) {
    pKey = k; const p = $('#prompt'); p.replaceChildren(); if (me.mv.down > 0) return;
    if (A.title) p.append(el('strong', '', A.title));
    if (cook) for (const [n, v] of [['top', cook.a], ['bottom', cook.b]]) { const d = el('div', 'cookrow', n), b = el('div', 'cookbar'), i = el('i'); i.style.left = clamp(v / COOK.max, 0, 1) * 97 + '%'; b.append(i); d.append(b); p.append(d); }
    if (A.info?.text) p.append(el('div', '', A.info.text)); if (A.E) p.append(kb('E', A.E.text)); if (A.F) p.append(kb('F', A.F.text)); $('#cross').className = A.E || A.F ? 'on' : '';
  }
  const hk = [h?.id, JSON.stringify(h?.d), me.seat, !!me.wear].join('|');
  if (hk !== hKey) {
    hKey = hk; const e = $('#hand'); e.replaceChildren(); const add = (a, b) => e.append(kb(a, b));
    if (h) {
      const t = el('h3', '', h.k === 'burger' ? (h.d.closed ? burgerName(h.d) : 'Burger without a top') : KINDS[h.k].name); e.append(t);
      if (h.k === 'can' || h.k === 'bottle') { if (!h.d.open) add('LMB', 'open'); else if (h.d.left) add('LMB', `drink, sips left: ${h.d.left}`); else e.append(el('span', '', 'empty')); }
      if (h.k === 'burger' && h.d.closed || h.k === 'cheese' || h.k === 'bun') add('LMB', 'eat'); if (h.k === 'patty') e.append(el('span', '', PATTY_TEXT[pattyState(h.d)]));
      if (h.k === 'coat') { add('LMB', 'spin'); TRICKS.forEach((x, i) => add(i + 1, x.name.toLowerCase())); add('C', 'put on'); }
      if (h.k === 'ball') add('LMB', 'hold and release to throw'); else add('RMB', 'hold and release to throw'); if (!me.seat) add('G', 'drop at your feet');
    } else if (me.wear) { e.append(el('h3', '', 'Wearing the cherkeska')); add('LMB', 'dance the lezginka'); add('C', 'take off'); }
    if (me.seat) { add('E', drv ? 'leave the wheel' : 'stand up'); if (drv) { add('Space', 'handbrake'); add('H', 'horn'); add('L', 'headlights'); add('R', 'hold to return to the road'); } }
    $('#speed').style.display = drv ? 'flex' : 'none';
  }
  if (drv) $('#speed b').textContent = Math.round(Math.abs(rv.speed) * 3.6);
  $('#charge').style.opacity = me.charge > 0.02 ? 1 : 0; $('#charge b').style.width = me.charge * 100 + '%';
}

// ---------- кадр ----------
const demo = [];
for (const s of spawnList()) { const o = { k: s.kind, d: s.data || {}, id: demo.length }; if (o.d.hung) { const c = new CoatCloth(o.d.v); const y = s.yaw; c.pose = { P: V(s.x, s.y + 0.12, s.z), A: V(Math.cos(y), 0, -Math.sin(y)), D: V(0, -1, 0), k: 0.05 }; c.mesh.userData.cloth = c; scene.add(c.mesh); demo.push(c.mesh); continue; } const m = buildItem(o); m.position.set(s.x, s.y - 0.02, s.z); m.rotation.y = s.yaw; scene.add(m); demo.push(m); }
const viewTp = () => (me.seat === 'driver' ? me.dtp : me.tp || me.trickCam > 0 || me.mv.down > 0);
const qTilt = new THREE.Quaternion(), qI = new THREE.Quaternion(), camP = V(0, 0, 0);
let last = performance.now(), recT = 0, slowT = 0, fpsAcc = 0, fpsN = 0;

function stepRv(dt, t) {
  const a = S.started ? rv.buf.at(t) : null; const op = rv.pos.clone(), oq = rv.rot.clone();
  if (a) { rv.pos.fromArray(a); rv.rot.set(a[3], a[4], a[5], a[6]).normalize(); rv.steer = a[7]; rv.speed = a[8]; rv.fl = rv.buf.l[Math.min(1, rv.buf.l.length - 1)][1][9]; rv.susp = a.slice(10, 14); rv.gas = a[14]; }
  if (dt > 0) { const jump = rv.pos.distanceTo(op) > 3; rv.lin.copy(rv.pos).sub(op).divideScalar(dt); if (jump) rv.lin.set(0, 0, 0); const dq = rv.rot.clone().multiply(oq.invert()); if (dq.w < 0) dq.set(-dq.x, -dq.y, -dq.z, -dq.w); rv.ang.set(dq.x, dq.y, dq.z).multiplyScalar(jump ? 0 : 2 / dt); }
  const f = V(0, 0, 1).applyQuaternion(rv.rot); rv.yaw = Math.atan2(f.x, f.z);
  rvG.position.copy(rv.pos); rvG.quaternion.copy(rv.rot); rvG.userData.tick(rv, dt, performance.now() / 1000, uNight.value); rvG.updateMatrixWorld();
}
function stepItems(dt, t) {
  let fry = 0; const now = performance.now() / 1000;
  for (const it of S.items.values()) {
    if (it.hangCloth) { if (gfx.cam.position.distanceToSquared(it.pos) < 900) it.hangCloth.step(dt, it.hangPose, 1.4); continue; }
    if (it.h || it.w) continue; const a = it.buf.at(t); if (a) { it.pos.fromArray(a); it.rot.set(a[3], a[4], a[5], a[6]); it.obj.position.copy(it.pos); it.obj.quaternion.copy(it.rot); }
    it.obj.userData.tick?.(it.d, now);
    if (it.k === 'grill' && it.d.lit) { const p = it.pos.clone().add(V(0, 0.85, 0)); if (fx.every('g' + it.id, dt, 3)) fx.smoke([p.x + Math.random() * 0.5 - 0.25, p.y, p.z], 0.1, 0.5); }
    if (it.k === 'patty') { const g = onGrill(it); if (g?.d.lit) { fx.fry(dt, it.id, it.pos); fry = Math.max(fry, volAt(it.pos)); if (Math.max(it.d.a, it.d.b) > 1.4 && fx.every('b' + it.id, dt, 6)) fx.smoke(it.pos.toArray(), 0.35, 0.08); } }
  }
  return fry;
}
const solids = () => { const l = []; for (const i of S.items.values()) { const s = KINDS[i.k].solid; if (s && !i.h && !i.d.hung) { const u = 1 - 2 * (i.rot.x ** 2 + i.rot.z ** 2); if (u > 0.7) l.push({ p: i.pos, q: i.rot, h: s }); } } return l; };
function stepMe(dt) {
  const m = me.mv, f = (K.KeyW || K.ArrowUp ? 1 : 0) - (K.KeyS || K.ArrowDown ? 1 : 0), s = (K.KeyD || K.ArrowRight ? 1 : 0) - (K.KeyA || K.ArrowLeft ? 1 : 0);
  me.drunk = Math.max(0, me.drunk - dt * 0.0042); me.hurt = Math.max(0, me.hurt - dt * 1.4); if (me.trickCam > 0) me.trickCam -= dt;
  if (me.chBtn >= 0 && me.hold) me.charge = Math.min(1, me.charge + dt / 0.85); else me.charge = 0;
  if (me.seat) {
    if (me.seat === 'driver') { const w = me.drunk > 0.3 ? Math.sin(performance.now() / 900) * (me.drunk - 0.3) * 0.7 : 0; send({ t: 'drive', f, s: clamp(s + w, -1, 1), b: K.Space ? 1 : 0 }); }
    else if (!RV_SEATS[me.seat]) { const c = S.items.get(+me.seat.slice(1)); if (c) { m.f = 0; m.x = c.pos.x; m.y = c.pos.y + KINDS.chair.seatY; m.z = c.pos.z; } }
    me.speed = 0; m.down = 0;
  } else {
    const L = Math.hypot(f, s) || 1, hv = me.hold && KINDS[me.hold.k].big ? (me.hold.k === 'ball' || me.hold.k === 'grill' ? 0.68 : 0.8) : 1, sp = (m.swim ? 2.3 : K.ShiftLeft || K.ShiftRight ? 6.2 : 3.5) * hv * (av.trick ? 0.35 : 1), sway = me.drunk > 0.25 ? Math.sin(performance.now() / 700) * (me.drunk - 0.25) * 0.9 : 0;
    const a = me.yaw + sway, x = (-Math.sin(a) * f + Math.cos(a) * s) / L, z = (-Math.cos(a) * f - Math.sin(a) * s) / L, wf = m.f, ws = m.swim;
    m.update(dt, { x: x * sp, z: z * sp, jump: K.Space }, { rv, items: solids() });
    if (wf !== m.f) me.yaw += m.f ? -rv.yaw : rv.yaw;
    if (m.tumble) { m.tumble = false; m.down = 1.8; me.hurt = 1; snd.play('knock'); if (me.hold) send({ t: 'drop' }); }
    if (m.hitRv && !m.f && m.down <= 0) { const v = m.hitRv, q = Math.hypot(v.x, v.z); if (q > 4) { knock(V(v.x * 0.9, 3 + q * 0.25, v.z * 0.9), 1.8); snd.play('knock'); if (me.hold) send({ t: 'drop' }); } }
    if (m.swim && !ws) { fx.splash([m.x, 0, m.z], 0.8); snd.play('splash', 0.7); } if (m.land > 11) { m.down = 1.1; me.hurt = 0.8; snd.play('knock', 0.6); } else if (m.land > 6) snd.play('soft', 1, 1);
    me.speed = Math.hypot(m.vx, m.vz); me.back = f < 0;
    if (m.ground && me.speed > 1) { me.step += dt * me.speed; if (me.step > 1.7) { me.step = 0; const wood = m.f || (m.y > heightAt(m.x, m.z) + 0.1); snd.play('step', 1, wood ? 1 : 0); if (me.speed > 5 && !wood) fx.dust([m.x, m.y, m.z], 0.35, 2); } }
  }
  if (K.KeyR && (me.seat === 'driver' || Math.hypot(rv.pos.x - m.x, rv.pos.z - m.z) < 8 || m.f)) { recT += dt; if (recT > 1) { recT = -3; send({ t: 'recover' }); } else if (recT > 0.15 && !me.recTip) { me.recTip = true; tip('Keep holding R to put the motorhome back on the road', 1.2); } } else { recT = Math.min(0, recT + dt); me.recTip = false; }
  if (m.swim && me.speed > 1 && viewTp() && fx.every('swim', dt, 4)) fx.air.add({ p: [m.x, 0.03, m.z], v: [0, 0.02, 0], life: 1.4, s: 0.3, s1: 1.4, c: [0.8, 0.9, 0.92], a: 0.18 });
  send({ t: 'p', f: m.f, x: m.x, y: m.y, z: m.z, yaw: me.yaw, pitch: me.pitch });
}
function seatYaw() { if (!me.seat) return null; if (RV_SEATS[me.seat]) return RV_SEATS[me.seat].yaw; const c = S.items.get(+me.seat.slice(1)); return c ? yawOf(c.rot) : me.yaw; }
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
function stepAvatar(dt) {
  const m = me.mv, sy = seatYaw(), fp = !viewTp(), par = m.f ? rvG : scene; if (av.root.parent !== par) par.add(av.root); av.root.position.set(m.x, m.y, m.z);
  av.setFP(fp); av.root.rotation.y = fp && me.seat !== 'driver' ? me.yaw : sy ?? me.yaw;
  av.update(dt, { yaw: av.root.rotation.y + (m.f ? rv.yaw : 0), pitch: me.pitch, headYaw: sy === null ? 0 : wrap(me.yaw - sy), mv: me.speed, swim: m.swim, air: !m.ground && !m.swim && !me.seat, lie: !!RV_SEATS[me.seat]?.lie, seat: me.seat, down: m.down > 0, charge: smooth(0, 1, me.charge), drunk: me.drunk, back: me.back, steer: rv.steer });
}
function camera(dt) {
  const c = gfx.cam, m = me.mv, tp = viewTp(), drv = me.seat === 'driver'; me.tilt = clamp(me.tilt + (m.f ? dt : -dt) * 4, 0, 1);
  const T = rv.rot.clone().multiply(new THREE.Quaternion().setFromAxisAngle(UP, -rv.yaw)); qTilt.copy(qI).slerp(T, me.tilt * (drv && tp ? 0.15 : 1));
  const wy = me.yaw + (m.f ? rv.yaw : 0), feet = m.f ? rv.toW(V(m.x, m.y, m.z)) : V(m.x, m.y, m.z), up = UP.clone().applyQuaternion(qTilt), lie = RV_SEATS[me.seat]?.lie, eyeH = me.seat ? 0.84 : m.down > 0 ? 0.6 : EYE, bob = tp || me.seat ? 0 : Math.sin(av.phase * 2 || 0) * 0.018 * clamp(me.speed / 4, 0, 1);
  me.eyeH = lerp(me.eyeH ?? eyeH, eyeH, 1 - Math.exp(-dt * 12)); const eye = lie ? rv.toW(V(m.x + 1.52, m.y + 0.33, m.z)) : feet.clone().addScaledVector(up, me.eyeH + bob), dr = smooth(0.15, 1, me.drunk), tm = performance.now() / 1000;
  c.quaternion.copy(qTilt).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(me.pitch + Math.sin(tm * 0.8) * 0.05 * dr, wy + Math.sin(tm * 0.6) * 0.06 * dr, Math.sin(tm * 1.1) * 0.13 * dr, 'YXZ')));
  if (tp) {
    const piv = drv ? rv.toW(V(0, 2.3, -0.6)) : eye.clone().addScaledVector(up, m.down > 0 ? 0.6 : 0.22), back = V(0, 0, 1).applyQuaternion(c.quaternion); let D = drv ? 11 : me.trickCam > 0 ? 3.9 : 3.3; const side = V(1, 0, 0).applyQuaternion(c.quaternion).multiplyScalar(drv || me.trickCam > 0 ? 0 : 0.45); piv.add(side);
    const h = raySurface(piv, back, D + 0.3, drv ? null : rv, !m.f); if (h) D = Math.max(0.5, Math.min(D, h.t - 0.25)); me.camD = D < me.camD ? D : lerp(me.camD, D, 1 - Math.exp(-dt * 5)); c.position.copy(piv).addScaledVector(back, me.camD); c.position.y = Math.max(c.position.y, heightAt(c.position.x, c.position.z) + 0.25, 0.22);
  } else { c.position.copy(eye); me.camD = 1.2; if (m.swim) c.position.y = Math.max(0.17, c.position.y); }
  const fov = (drv && !tp ? 76 : 70) + (me.speed > 4.6 ? 5 : 0) + (drv ? clamp(Math.abs(rv.speed) * 0.7, 0, 12) : 0) - (me.charge > 0 ? me.charge * 4 : 0); if (Math.abs(c.fov - fov) > 0.05) { c.fov = lerp(c.fov, fov, 1 - Math.exp(-dt * 6)); c.updateProjectionMatrix(); }
  c.updateMatrixWorld(); gfx.drunk = dr; gfx.hurt = me.hurt; gfx.uw = c.position.y < 0 ? 1 : 0; return eye;
}
const menuCam = { p: V(CAMP.x + 1.6, 0, CAMP.z + 9.6), t: V(CAMP.x - 0.3, 0, CAMP.z - 6) }; menuCam.p.y = heightAt(menuCam.p.x, menuCam.p.z) + 1.85; menuCam.t.y = 2.05;
// зеркало в кабине: вторая камера у заднего окна, только когда смотришь из-за руля
const mirRT = new THREE.WebGLRenderTarget(384, 128, { type: THREE.HalfFloatType }), mirCam = new THREE.PerspectiveCamera(26, 3, 0.1, 500); mirRT.texture.wrapS = THREE.RepeatWrapping; mirRT.texture.repeat.x = -1; let mirN = 0;
rvG.userData.mirror.material.map = mirRT.texture; rvG.userData.mirror.material.color.set('#ffffff');
function mirrorFrame() {
  if (!me.mv.f || me.mv.z < 0 || viewTp() || (mirN++ & 1)) return; const r = gfx.r, au = r.shadowMap.autoUpdate; mirCam.position.copy(rv.toW(V(0, 1.75, -4.85))); mirCam.quaternion.copy(rv.rot); // камера смотрит в -Z, то есть назад
  r.shadowMap.autoUpdate = false; r.setRenderTarget(mirRT); r.clear(); r.render(scene, mirCam); r.setRenderTarget(null); r.shadowMap.autoUpdate = au;
}
function menuFrame(dt, tm) {
  const c = gfx.cam, w = innerWidth, wide = w > 900; c.position.copy(menuCam.p).add(V(Math.sin(tm * 0.13) * 0.35, Math.sin(tm * 0.17) * 0.08, 0)); c.lookAt(menuCam.t); if (wide) c.setViewOffset(w, innerHeight, -w * 0.13, 0, w, innerHeight); if (c.fov !== 50) { c.fov = 50; c.updateProjectionMatrix(); }
  const x = menuCam.p.x - 0.35, z = menuCam.p.z - 4.2, yaw = Math.atan2(-(c.position.x - x), -(c.position.z - z)) + 0.12;
  av.root.position.set(x, heightAt(x, z), z); av.root.rotation.y = yaw; av.setFP(false); av.update(dt, { yaw, pitch: 0.05, headYaw: Math.sin(tm * 0.5) * 0.25, mv: 0 }); if (Math.random() < dt * 0.07 && !av.emo) av.emo = { n: [0, 2][Math.random() * 2 | 0], t: 0 };
}
function frame(now) {
  requestAnimationFrame(frame); const raw = (now - last) / 1000; last = now; const dt = clamp(raw, 0, 0.1), tm = now / 1000; if (dt <= 0) return; tick(dt, tm);
  if (autoQ && document.hasFocus() && raw < 0.5) { fpsAcc += raw; if (++fpsN >= 150) { if (fpsAcc / fpsN > 1 / 33 && gfx.quality > 0) { gfx.setQuality(gfx.quality - 1); world.gQ = gfx.quality; seg('#qual', gfx.quality); } fpsAcc = fpsN = 0; } }
}
function tick(dt, tm) {
  let fry = 0; const playing = S.started, paused = playing && modal; // меню останавливает мир, но картинка живая: видно смену времени суток
  const t = playing && !paused ? sim.advance(dt) : 0; if (playing) drain();
  if (!paused) stepRv(dt, t);
  if (paused) ring.visible = false;
  else if (playing) { gfx.cam.view && gfx.cam.clearViewOffset(); fry = stepItems(dt, t); stepMe(dt); stepAvatar(dt); const eye = camera(dt); aim(eye); if (A.place && me.hold) { ring.visible = true; ring.position.copy(A.place).add(V(0, 0.015, 0)); } else ring.visible = false; hudUpdate(); }
  else { menuFrame(dt, tm); for (const o of demo) o.userData.cloth ? o.userData.cloth.step(dt, o.userData.cloth.pose, 1.4) : o.userData.tick?.({ lit: true }, tm); }
  const c = gfx.cam.position, foc = playing ? V(me.mv.f ? rv.pos.x : me.mv.x, c.y - 1, me.mv.f ? rv.pos.z : me.mv.z) : V(CAMP.x, 1.5, CAMP.z);
  fx.fire(dt, world.firePos, uNight.value); fx.flies(dt, c, uNight.value);
  if (playing && !paused && Math.abs(rv.speed) > 3 && rv.pos.y > 0.5) for (let i = fx.every('rd', dt, Math.abs(rv.speed) * 0.9); i--;) { const w = rv.toW(V(i % 2 ? 1 : -1, -0.7, -2.4)); if (w.y - heightAt(w.x, w.z) < 0.6) fx.dust(w.toArray(), 1, 1); }
  if (playing && !paused && rv.st.shower) { const near = c.distanceTo(rv.pos) < 25; if (near) for (let i = fx.every('sh', dt, 7); i--;) { const w = rv.toW(V(0.72 + Math.random() * 0.3 - 0.15, 0.15 + Math.random(), -3.07 + Math.random() * 0.3 - 0.15)); fx.air.add({ p: w.toArray(), v: [rv.lin.x, rv.lin.y + 0.25, rv.lin.z], life: 1.3, s: 0.12, s1: 0.5, c: [0.9, 0.95, 0.97], a: 0.1 }); }
    if (me.mv.f && inShower(me.mv)) { me.drunk = Math.max(0, me.drunk - dt * 0.07); if (!me.wet) { me.wet = true; tip('Nice and warm. The shower sobers you up'); } } else me.wet = false; }
  if (!paused) fx.update(dt, innerHeight * gfx.pr); world.update(dt, tm, foc);
  const dF = c.distanceTo(world.firePos), near = (d, r) => clamp(1 - d / r, 0, 1), dr = c.distanceTo(rv.pos), sh = Math.abs(shoreDist(c.x, c.z)), spin = !paused && av.trick && av.trick.n < 4 ? volAt(myPos()) : 0;
  snd.ambient(dt, { fire: near(dF, 14), fry, shore: near(sh, 40), rv: 1 / (1 + dr * dr * 0.006), speed: paused ? 0 : rv.speed, gas: rv.gas, on: playing && !paused && (rv.fl & 4), night: uNight.value, spin, tap: rv.st.tap ? volAt(rv.toW(V(0.9, 1, 0.1))) ** 2 : 0, shower: rv.st.shower ? volAt(rv.toW(V(0.7, 1.4, -3.1))) ** 2 : 0, gasOn: rv.st.s1 || rv.st.s2 ? volAt(rv.toW(V(0.86, 1, -0.9))) ** 2 : 0, radio: rv.st.radio ? volAt(rv.toW(V(0, 0.9, 2.6))) : 0 });
  if (playing && !paused) mirrorFrame();
  gfx.render(dt, foc);
}
if (new URLSearchParams(location.search).has('debug')) window.G = { S, me, rv, A, K, gfx, world, fx, send, key, mouse, tick, av, get sim() { return sim; }, lockOff() { noLock = true; active = true; }, V, menuCam };
void FIRE;
requestAnimationFrame(frame);
