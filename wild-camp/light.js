import * as T from 'three'
import { Reflector } from 'three/addons/objects/Reflector.js'
import { RGBELoader } from 'three/addons/loaders/RGBELoader.js'
import { random } from './world.js'
import { assets, file, surface } from './terrain.js'

// Brightest texel of the 2048 × 1024 equirectangular panorama is at (1228, 446).
const rotation = 2.68
const sunVector = new T.Vector3().setFromSphericalCoords(
  1,
  (Math.PI * 446) / 1024,
  Math.PI / 2 - 0.626 + rotation,
)
export function daylight(scene, config) {
  scene.background = new T.Color(0xbacfd7)
  scene.fog = new T.FogExp2(0xc3cfd1, 0.00555)
  const fill = new T.HemisphereLight(0xd8e8ff, 0xaf9775, 1.48)
  const sun = new T.DirectionalLight(0xffd6a1, 3.8)
  sun.castShadow = true
  const size = config.quality < 1.5 ? 1024 : 2048
  sun.shadow.mapSize.set(size, size)
  Object.assign(sun.shadow.camera, { left: -25, right: 25, bottom: -25, top: 25, near: 0.5, far: 162 })
  sun.shadow.normalBias = 0.027
  sun.shadow.bias = -0.00016
  scene.add(fill, sun, sun.target)
  new RGBELoader(assets).load(file('sky.hdr'), (hdr) => {
    hdr.mapping = T.EquirectangularReflectionMapping
    scene.backgroundRotation.y = scene.environmentRotation.y = rotation
    scene.backgroundIntensity = 0.84
    scene.environmentIntensity = 0.52
    scene.background = hdr
    scene.environment = hdr
    fill.intensity = 0.64
  })
  // Quantize the light's view along its right and up axes to keep shadows stable while walking.
  const right = new T.Vector3().crossVectors(new T.Vector3(0, 1, 0), sunVector).normalize()
  const up = new T.Vector3().crossVectors(sunVector, right)
  return (at) => {
    const pos = sun.target.position.copy(at)
    const step = 50 / size
    for (const axis of [right, up]) {
      const d = pos.dot(axis)
      pos.addScaledVector(axis, Math.round(d / step) * step - d)
    }
    sun.position.copy(pos).addScaledVector(sunVector, 80)
  }
}
function turbulence() {
  const rand = random(101)
  const values = new Uint8Array(128 * 128 * 4)
  for (let i = 0; i < values.length; i++) values[i] = rand() * 256
  const t = new T.DataTexture(values, 128, 128)
  t.wrapS = t.wrapT = T.RepeatWrapping
  t.magFilter = T.LinearFilter
  t.minFilter = T.LinearMipmapLinearFilter
  t.generateMipmaps = true
  t.needsUpdate = true
  return t
}
const waves = turbulence()
export function lake(scene, config) {
  const size = config.quality < 1 ? 384 : config.quality === 1 ? 640 : 1024
  const water = new Reflector(new T.CircleGeometry(44.65, 192), {
    textureWidth: size,
    textureHeight: Math.round(size * 0.67),
    multisample: 0,
    clipBias: 0.0005,
    shader: {
      uniforms: {
        ...Reflector.ReflectorShader.uniforms,
        seconds: { value: 0 },
        sunDir: { value: sunVector },
        ripples: { value: waves },
        stones: { value: surface('gravelly_sand').map },
      },
      vertexShader: `
        uniform mat4 textureMatrix;
        varying vec4 mirrorUV;
        varying vec3 world;
        void main(){
          world=(modelMatrix*vec4(position,1.)).xyz;
          mirrorUV=textureMatrix*vec4(position,1.);
          gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
        }`,
      fragmentShader: `
        uniform float seconds;
        uniform sampler2D tDiffuse,ripples,stones;
        uniform vec3 sunDir;
        varying vec4 mirrorUV;
        varying vec3 world;
        void main(){
          vec2 p=world.xz;
          vec2 t=seconds*vec2(.014,.009);
          vec2 slopes=texture2D(ripples,p*vec2(.021,.073)+t).rg-.5;
          slopes+=.67*(texture2D(ripples,p.yx*vec2(.125,.066)-t.yx*1.32).ba-.5);
          slopes+=.29*(texture2D(ripples,p*vec2(.14,.43)+t*2.1).gr-.5);
          slopes.y+=.12*sin(p.y*9.+1.8*seconds+sin(p.x*2.));
          vec3 normal=normalize(vec3(.089*slopes.x,1.,.14*slopes.y));
          vec3 eye=normalize(cameraPosition-world);
          float fresnel=.055+.945*pow(1.-max(0.,dot(normal,eye)),5.);
          float depth=max(0.,44.12-length(p+vec2(0.,55.)));
          vec2 uv=mirrorUV.xy/mirrorUV.w+slopes*vec2(.012,.038);
          vec3 mirror=texture2D(tDiffuse,clamp(uv,.001,.999)).rgb;
          vec3 sand=texture2D(stones,p*.32+slopes*.025).rgb*vec3(.43,.72,.62);
          vec3 lake=mix(vec3(.027,.18,.16),vec3(.012,.061,.072),smoothstep(1.,14.,depth));
          vec3 bottom=mix(sand,lake,smoothstep(0.,2.8,depth));
          float specular=pow(max(0.,dot(normal,normalize(eye+sunDir))),1600.);
          vec3 c=mix(bottom,mirror,clamp(.24+fresnel*.74,0.,1.))+vec3(4.,2.8,1.58)*specular;
          gl_FragColor=vec4(c,1.);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    },
  })
  // Reflector clones uniforms. Keep the loader's live texture until its image arrives.
  water.material.uniforms.stones.value = surface('gravelly_sand').map
  water.rotation.x = -Math.PI / 2
  water.position.set(0, -0.064, -55)
  scene.add(water)
  return (t) => {
    water.material.uniforms.seconds.value = t
  }
}

function softMap() {
  const c = document.createElement('canvas')
  c.width = c.height = 128
  const ctx = c.getContext('2d'),
    gradient = ctx.createRadialGradient(64, 64, 0, 64, 64, 64)
  for (const [pos, a] of [
    [0, 1],
    [0.23, 0.83],
    [0.58, 0.29],
    [1, 0],
  ])
    gradient.addColorStop(pos, 'rgba(255,255,255,' + a + ')')
  ctx.fillStyle = gradient
  ctx.fillRect(0, 0, 128, 128)
  return new T.CanvasTexture(c)
}
const soft = softMap()
export function contact(root, w, d, opacity = 0.55, x = 0, z = 0) {
  const plane = new T.Mesh(
    new T.PlaneGeometry(w, d),
    new T.MeshBasicMaterial({
      map: soft,
      color: 0x201b16,
      transparent: true,
      depthWrite: false,
      opacity,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    }),
  )
  plane.position.set(x, 0.018, z)
  plane.rotation.x = -Math.PI / 2
  root.add(plane)
  return plane
}
export function lamps(scene, positions) {
  const g = new T.BufferGeometry().setFromPoints(positions.map((p) => new T.Vector3(...p)))
  const halo = new T.PointsMaterial({
    map: soft,
    color: 0xff963c,
    blending: T.AdditiveBlending,
    transparent: true,
    depthWrite: false,
    size: 0.63,
    opacity: 0.48,
  })
  scene.add(new T.Points(g, halo))
  const glass = new T.InstancedMesh(
    new T.SphereGeometry(0.057, 9, 7),
    new T.MeshBasicMaterial({ color: new T.Color(5, 2.4, 0.65) }),
    positions.length,
  )
  positions.forEach(([x, y, z], i) =>
    glass.setMatrixAt(i, new T.Matrix4().makeScale(0.9, 1.32, 0.9).setPosition(x, y, z)),
  )
  scene.add(glass)
}
export function campfire(scene) {
  const fire = new T.PointLight(0xff8a38, 8, 6)
  fire.position.set(0, 0.84, -6)
  scene.add(fire)
  const clock = { value: 0 }
  const flame = new T.ShaderMaterial({
    uniforms: { clock, swirl: { value: waves } },
    transparent: true,
    side: T.DoubleSide,
    depthWrite: false,
    blending: T.AdditiveBlending,
    vertexShader: `varying vec2 coord;
      void main(){coord=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader: `
      varying vec2 coord;uniform sampler2D swirl;uniform float clock;
      void main(){
        vec2 p=coord*vec2(.055,.038)-vec2(0.,clock*.027);
        float f=texture2D(swirl,p).r+.38*texture2D(swirl,p*2.6).g;
        float bend=coord.y*.19*sin(clock*3.+coord.y*6.);
        float heat=1.-abs(coord.x-.5+bend)*2.1-coord.y*1.13+(f-.59)*.86;
        float a=smoothstep(.01,.34,heat)*smoothstep(.0,.12,coord.y);
        vec3 col=mix(vec3(1.7,.08,.001),vec3(3.,1.45,.17),smoothstep(.2,.87,heat));
        gl_FragColor=vec4(col,a*.76);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  })
  flame.forceSinglePass = true
  const plane = new T.PlaneGeometry(1.03, 1.28)
  for (let i = 0; i < 3; i++) {
    const m = new T.Mesh(plane, flame)
    m.position.set(0, 0.79, -6)
    m.rotation.y = i * 1.047
    scene.add(m)
  }
  const glints = new T.BufferGeometry()
  const sparks = new T.BufferAttribute(new Float32Array(36 * 3), 3)
  glints.setAttribute('position', sparks)
  const motes = new T.Points(
    glints,
    new T.PointsMaterial({
      size: 0.039,
      map: soft,
      transparent: true,
      color: 0xffb34d,
      depthWrite: false,
      blending: T.AdditiveBlending,
    }),
  )
  motes.frustumCulled = false
  scene.add(motes)
  const smoke = []
  for (let i = 0; i < 9; i++) {
    const sprite = new T.Sprite(
      new T.SpriteMaterial({ map: soft, color: 0x91867d, transparent: true, depthWrite: false }),
    )
    smoke.push(sprite)
    scene.add(sprite)
  }
  return (t) => {
    clock.value = t
    fire.intensity = 8 + Math.sin(13 * t) + 1.24 * Math.sin(19.6 * t)
    for (let i = 0; i < sparks.count; i++) {
      const age = (t * (0.46 + 0.19 * Math.sin(i)) + i * 0.618) % 1
      sparks.setXYZ(
        i,
        Math.sin(t * 2 + i) * 0.28 + age * age * 0.55,
        0.31 + age * (1.38 + 0.63 * Math.sin(i * 9)),
        -6 + 0.26 * Math.cos(i + age * 3),
      )
    }
    sparks.needsUpdate = true
    smoke.forEach((sprite, i) => {
      const age = (t * 0.22 + i / smoke.length) % 1
      sprite.position.set(
        age * age * 2 + 0.21 * Math.sin(t + i),
        0.7 + age * 4,
        -6 + Math.sin(i + t * 0.8) * 0.33,
      )
      sprite.scale.setScalar(0.55 + 2.1 * age)
      sprite.material.opacity = 0.18 * Math.sin(age * 3.14)
    })
  }
}

// Pool the translucent dust puffs and leave them in world space as the rear wheels move on.
export function roadDust(scene) {
  const rand = random(857)
  const puffs = Array.from({ length: 20 }, () => {
    const sprite = new T.Sprite(
      new T.SpriteMaterial({
        map: soft,
        color: 0xd7b98c,
        transparent: true,
        depthWrite: false,
      }),
    )
    sprite.visible = false
    scene.add(sprite)
    return { sprite, age: 1, strength: 0, side: 0 }
  })
  let index = 0,
    travel = 0
  return (base, speed, dt, reset) => {
    const motion = Math.abs(speed)
    if (reset) {
      travel = 0
      for (const p of puffs) p.age = 1
    }
    if (motion > 3.5) travel += dt * motion
    if (travel > 0.81) {
      travel %= 0.81
      const puff = puffs[index]
      puff.age = 0
      puff.strength = Math.min(0.33, (motion - 3.5) * 0.028)
      puff.side = index % 2 ? 1 : -1
      index = (index + 1) % puffs.length
      puff.sprite.position
        .set(puff.side * 1.1, 0.16, 1.94 + rand() * 0.19)
        .applyQuaternion(base.quaternion)
        .add(base.position)
    }
    for (const p of puffs) {
      p.age += dt * 0.88
      const m = p.sprite
      m.visible = p.age < 1
      if (!m.visible) continue
      m.position.y += dt * 0.57
      m.position.x += dt * (p.side * 0.27 + 0.38)
      m.scale.setScalar(0.54 + p.age * 1.9)
      m.material.opacity = p.strength * (1 - p.age) ** 2
    }
  }
}
