import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { noise, lerp, heights, CELLS, SIZE, HALF } from './game/world.js';

export const NO_REFLECT = 1; // слой: видно в кадре, но не в отражении
const C = (h) => new THREE.Color(h);

const PRESETS = [
  { // закат
    sun: new THREE.Vector3(-0.5, 0.29, -0.82), light: C('#ffc48c'), li: 4.4, amb: 1.0,
    top: C('#3b78bd'), mid: C('#c9a5a4'), hor: C('#ffcc8f'), fog: C('#d9b3a0'), cloud: C('#ffb394'), dark: C('#8d6f8d'),
    disk: C('#ffd9a0'), stars: 0, exp: 1.0, fogD: 0.001, night: 0.3, deep: C('#0c4452'), shal: C('#4d9c92'),
  },
  { // день
    sun: new THREE.Vector3(-0.5, 0.72, -0.42), light: C('#fff1d8'), li: 4.4, amb: 0.8,
    top: C('#2a72c4'), mid: C('#7fb6e2'), hor: C('#cfe6ee'), fog: C('#bcd8e4'), cloud: C('#ffffff'), dark: C('#a9bccb'),
    disk: C('#fff6dc'), stars: 0, exp: 0.85, fogD: 0.0011, night: 0, deep: C('#0d4a5c'), shal: C('#4fb0a6'),
  },
  { // ночь
    sun: new THREE.Vector3(0.34, 0.5, -0.8), light: C('#9db8ff'), li: 1.0, amb: 0.55,
    top: C('#050a1e'), mid: C('#10204a'), hor: C('#27406e'), fog: C('#152443'), cloud: C('#22335c'), dark: C('#0b1430'),
    disk: C('#dfe8ff'), stars: 1, exp: 1.25, fogD: 0.0016, night: 1, deep: C('#04101f'), shal: C('#12343f'),
  },
];

export const uTime = { value: 0 };
export const uNight = { value: 0.35 };

const SKY_FRAG = /* glsl */`
varying vec3 vDir; uniform vec3 sun,top,mid,hor,cloud,dark,disk; uniform float stars,uTime;
float h(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
float n(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y); }
float fb(vec2 p){ float a=.5,s=0.; for(int i=0;i<5;i++){ s+=a*n(p); p=p*2.07+7.3; a*=.5; } return s; }
void main(){
  vec3 d=normalize(vDir); float y=max(d.y,0.);
  float sd=max(dot(d,sun),0.);
  vec3 c=mix(hor,mid,smoothstep(0.,.17,y)); c=mix(c,top,smoothstep(.08,.62,y));
  float az=max(dot(normalize(d.xz+1e-4),normalize(sun.xz)),0.);
  c=mix(c,top*.75+mid*.25,(1.-az)*.35*(1.-smoothstep(0.,.5,y))*(1.-stars));
  c+=disk*(pow(sd,9.)*.16+pow(sd,90.)*.5);
  if(d.y>0.015){
    vec2 p=d.xz/(d.y+.13); vec2 q=p*.85+vec2(uTime*.004,uTime*.0015);
    float f=fb(q+fb(q*1.7)*.35), m=smoothstep(.52,.8,f)*smoothstep(.015,.16,d.y);
    float lit=smoothstep(.5,.85,f-fb(q+sun.xz*.16)*.35+.25);
    vec3 cc=mix(cloud,dark,lit*.75)+disk*pow(sd,14.)*.5;
    c=mix(c,cc,m*.82);
    if(stars>.01){ vec2 g=vec2(atan(d.z,d.x)*60.,asin(d.y)*95.); vec2 id=floor(g); float r=h(id);
      float s=step(.965,r)*smoothstep(.32,.0,length(fract(g)-.5-(vec2(h(id+3.),h(id+7.))-.5)*.5)); 
      c+=s*stars*(1.-m)*(.7+.5*sin(uTime*2.+r*90.))*vec3(.85,.92,1.)*1.5; 
      float mw=fb(vec2(d.x*2.+d.y*1.5,d.z*2.-d.y)*2.); c+=stars*vec3(.12,.13,.22)*smoothstep(.45,.8,mw)*smoothstep(.1,.5,d.y)*(1.-m); }
  }
  c+=disk*smoothstep(.9993,.9997,sd)*(stars>.5?3.:14.);
  gl_FragColor=vec4(c,1.);
}`;

const WATER_FRAG = /* glsl */`
varying vec3 vW; varying vec4 vR;
uniform sampler2D tRef,tN,tH; uniform float uTime,size,refl; uniform vec3 sun,sunC,deep,shal,skyC,horC;
#include <common>
#include <fog_pars_fragment>
vec3 nm(vec2 u){ return texture2D(tN,u).xyz*2.-1.; }
void main(){
  vec2 p=vW.xz; float t=uTime;
  vec3 a=nm(p*.045+vec2(t*.011,t*.007)), b=nm(p*.11+vec2(-t*.016,t*.013)), c=nm(p*.31+vec2(t*.03,-t*.022));
  float dist=length(cameraPosition-vW);
  float far=1.-smoothstep(20.,190.,dist)*.72;
  vec2 s=(a.xy*.5+b.xy*.36+c.xy*.24*far)*far;
  float depth=-texture2D(tH,p/size+.5).r;
  float calm=smoothstep(0.,1.6,depth); s*=.35+.65*calm;
  vec3 N=normalize(vec3(s.x*.32,1.,s.y*.32)), V=normalize(cameraPosition-vW);
  float fr=.025+.975*pow(1.-max(dot(N,V),0.),4.2); fr=min(fr,.96);
  vec2 ruv=vR.xy/vR.w+s*vec2(.045,.085);
  vec3 R=reflect(-V,N); vec3 sky=mix(horC,skyC,smoothstep(0.,.55,R.y));
  vec3 ref=mix(sky,texture2D(tRef,clamp(ruv,.002,.998)).rgb,refl);
  float k=1.-exp(-max(depth,0.)*.55);
  vec3 body=mix(shal,deep,k);
  body+=shal*.25*pow(max(dot(normalize(vec3(sun.x,.0,sun.z)),-V),0.),3.)*(1.-k*.6);
  vec3 col=mix(body,ref,fr);
  vec3 H=normalize(sun+V); vec3 N2=normalize(vec3(s.x*.62,1.,s.y*.62));
  col+=sunC*pow(max(dot(N2,H),0.),420.)*7.;
  float w=sin(depth*17.-t*1.5+a.x*5.)*.5+.5;
  float foam=smoothstep(.30,.0,depth)*smoothstep(.45,.95,w+b.y*.5)+smoothstep(.07,.0,depth)*.6;
  col=mix(col,sunC*.2+vec3(.5),clamp(foam,0.,1.)*.55);
  float al=mix(smoothstep(-.02,.10,depth)*.55,.985,smoothstep(.0,2.1,depth)); al=max(al,fr*smoothstep(0.,.2,depth)); al=max(al,foam*.6);
  gl_FragColor=vec4(col,al);
  #include <fog_fragment>
}`;

const FINAL = {
  uniforms: { tDiffuse: { value: null }, uTime, drunk: { value: 0 }, hurt: { value: 0 }, uw: { value: 0 } },
  vertexShader: 'varying vec2 u; void main(){ u=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
  fragmentShader: /* glsl */`varying vec2 u; uniform sampler2D tDiffuse; uniform float uTime,drunk,hurt,uw;
  void main(){ vec2 p=u; float d=drunk;
    p+=d*.012*vec2(sin(p.y*7.+uTime*1.3),cos(p.x*6.+uTime*1.1)); p+=uw*.004*vec2(sin(p.y*30.+uTime*3.),0.);
    vec2 o=d*.011*vec2(sin(uTime*.9),cos(uTime*.7)*.5);
    vec3 c=texture2D(tDiffuse,p).rgb; if(d>.02) c=mix(c,texture2D(tDiffuse,p+o).rgb,.45);
    float l=dot(c,vec3(.299,.587,.114)); c=mix(vec3(l),c,1.08+d*.3);
    float v=length((u-.5)*vec2(1.05,1.)); c*=1.-smoothstep(.42,.95,v)*(.42+d*.35);
    c=mix(c,vec3(.75,.12,.05),hurt*.35*smoothstep(.2,.7,v)); c=mix(c,vec3(.05,.3,.33),uw*.5);
    gl_FragColor=vec4(c,1.); }`,
};

function normalTex() {
  const n = 256, d = new Uint8Array(n * n * 4), h = new Float32Array(n * n);
  const per = (x, y, f, s) => { // бесшовный шум
    const X = (x / n) * f, Y = (y / n) * f, xi = Math.floor(X), yi = Math.floor(Y), u = X - xi, v = Y - yi;
    const g = (a, b) => noise(((a % f) + f) % f + s, ((b % f) + f) % f + s), su = u * u * (3 - 2 * u), sv = v * v * (3 - 2 * v);
    return lerp(lerp(g(xi, yi), g(xi + 1, yi), su), lerp(g(xi, yi + 1), g(xi + 1, yi + 1), su), sv);
  };
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) h[y * n + x] = per(x, y, 7, 3) * 0.5 + per(x, y, 15, 40) * 0.3 + per(x, y, 31, 90) * 0.2;
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const a = h[y * n + ((x + 1) % n)] - h[y * n + ((x + n - 1) % n)], b = h[((y + 1) % n) * n + x] - h[((y + n - 1) % n) * n + x];
    const i = (y * n + x) * 4;
    d[i] = 128 - THREE.MathUtils.clamp(a * 11, -1, 1) * 127; d[i + 1] = 128 - THREE.MathUtils.clamp(b * 11, -1, 1) * 127; d[i + 2] = 255; d[i + 3] = 255;
  }
  const t = new THREE.DataTexture(d, n, n); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true;
  return t;
}
export function gridTex(arr) {
  const n = CELLS + 1, d = new Uint16Array(n * n);
  for (let i = 0; i < d.length; i++) d[i] = THREE.DataUtils.toHalfFloat(arr[i]);
  const t = new THREE.DataTexture(d, n, n, THREE.RedFormat, THREE.HalfFloatType); t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true;
  return t;
}

export class Gfx {
  constructor(canvas) {
    const r = this.r = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
    r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap;
    r.toneMapping = THREE.ACESFilmicToneMapping;
    this.scene = new THREE.Scene();
    this.cam = new THREE.PerspectiveCamera(68, 1, 0.06, 2600);
    this.cam.layers.enable(NO_REFLECT);
    this.scene.add(this.cam);
    this.scene.fog = new THREE.FogExp2(0xffffff, 0.001);
    this.cur = clone(PRESETS[0]); this.goal = PRESETS[0]; this.mix = 1;

    // небо
    const u = this.skyU = { sun: { value: new THREE.Vector3() }, top: { value: C(0) }, mid: { value: C(0) }, hor: { value: C(0) }, cloud: { value: C(0) }, dark: { value: C(0) }, disk: { value: C(0) }, stars: { value: 0 }, uTime };
    const mat = new THREE.ShaderMaterial({ uniforms: u, side: THREE.BackSide, depthWrite: false, fog: false,
      vertexShader: 'varying vec3 vDir; void main(){ vDir=position; vec4 p=projectionMatrix*vec4(mat3(viewMatrix)*position,1.); gl_Position=p.xyww; }', fragmentShader: SKY_FRAG });
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 24), mat); this.sky.frustumCulled = false; this.sky.renderOrder = -10;
    this.scene.add(this.sky);
    const envSky = new THREE.Mesh(this.sky.geometry, new THREE.ShaderMaterial({ uniforms: u, side: THREE.BackSide, vertexShader: 'varying vec3 vDir; void main(){ vDir=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position*50.,1.); }', fragmentShader: SKY_FRAG.replace('gl_FragColor=vec4(c,1.);', 'c=min(c,vec3(3.)); if(d.y<0.) c=mix(hor*.35,vec3(.10,.11,.06)*(1.2-stars),smoothstep(0.,-.35,d.y)); gl_FragColor=vec4(c,1.);') }));
    this.envScene = new THREE.Scene(); this.envScene.add(envSky);
    this.pmrem = new THREE.PMREMGenerator(r);

    // солнце
    const s = this.sun = new THREE.DirectionalLight(0xffffff, 3);
    s.castShadow = true; s.shadow.bias = -0.0004; s.shadow.normalBias = 0.05;
    Object.assign(s.shadow.camera, { left: -34, right: 34, top: 34, bottom: -34, near: 1, far: 260 });
    this.scene.add(s, s.target);
    this.hemi = new THREE.HemisphereLight(0xffffff, 0x5a5236, 0.5); this.scene.add(this.hemi);

    // вода
    this.refRT = new THREE.WebGLRenderTarget(512, 512, { type: THREE.HalfFloatType });
    this.mirror = new THREE.PerspectiveCamera(); this.refM = new THREE.Matrix4();
    this.waterU = THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { size: { value: SIZE }, refl: { value: 1 }, sun: { value: new THREE.Vector3() }, sunC: { value: C(0) }, deep: { value: C(0) }, shal: { value: C(0) }, skyC: { value: C(0) }, horC: { value: C(0) }, tM: { value: this.refM } }]);
    Object.assign(this.waterU, { uTime, tRef: { value: this.refRT.texture }, tN: { value: normalTex() }, tH: { value: gridTex(heights) } });
    this.water = new THREE.Mesh(new THREE.CircleGeometry(128, 64).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({ uniforms: this.waterU, fog: true, transparent: true, depthWrite: false,
      vertexShader: 'varying vec3 vW; varying vec4 vR; uniform mat4 tM;\n#include <fog_pars_vertex>\nvoid main(){ vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; vR=tM*w; vec4 mvPosition=viewMatrix*w; gl_Position=projectionMatrix*mvPosition;\n#include <fog_vertex>\n}', fragmentShader: WATER_FRAG }));
    this.water.layers.set(NO_REFLECT); this.water.renderOrder = 2; this.scene.add(this.water);
    this.waterU.tM.value = this.refM;

    this.quality = null; this.drunk = 0; this.hurt = 0; this.uw = 0; this.frame = 0;
    this.apply(true);
  }
  setQuality(q) { // 0 низкая, 1 средняя, 2 высокая
    this.quality = q; const r = this.r;
    this.pr = Math.min(devicePixelRatio, [0.8, 1.25, 2][q]);
    r.setPixelRatio(this.pr);
    const s = [1024, 2048, 3072][q];
    this.sun.shadow.mapSize.set(s, s); this.sun.shadow.map?.dispose(); this.sun.shadow.map = null;
    this.waterU.refl.value = q ? 1 : 0;
    this.composer?.dispose(); this.bloom?.dispose();
    const rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: q ? 4 : 0 });
    const c = this.composer = new EffectComposer(r, rt);
    c.addPass(new RenderPass(this.scene, this.cam));
    this.bloom = null;
    if (q) c.addPass(this.bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.32, 0.65, 1.15));
    c.addPass(new OutputPass()); c.addPass(this.final = new ShaderPass(FINAL));
    this.resize();
  }
  resize() {
    const w = innerWidth || 1, h = innerHeight || 1;
    this.r.setSize(w, h, false); this.composer.setPixelRatio(this.pr); this.composer.setSize(w, h);
    this.cam.aspect = w / h; this.cam.updateProjectionMatrix();
    const k = [0.25, 0.5, 0.6][this.quality] * this.pr; this.refRT.setSize(Math.max(64, w * k | 0), Math.max(64, h * k | 0));
  }
  setTod(i, instant) { this.goal = PRESETS[i] || PRESETS[0]; this.mix = instant ? 1 : 0; this.from = clone(this.cur); if (instant) { this.cur = clone(this.goal); this.apply(true); } }
  apply(env) {
    const p = this.cur, u = this.skyU;
    for (const k of ['top', 'mid', 'hor', 'cloud', 'dark', 'disk']) u[k].value.copy(p[k]);
    this.sunDir = u.sun.value.copy(p.sun).normalize(); u.stars.value = p.stars;
    this.sun.color.copy(p.light); this.sun.intensity = p.li; this.hemi.intensity = p.amb * 0.55; this.hemi.color.copy(p.mid).lerp(C('#fff'), 0.45);
    this.scene.fog.color.copy(p.fog); this.scene.fog.density = p.fogD; this.r.toneMappingExposure = p.exp;
    this.scene.environmentIntensity = p.amb; uNight.value = p.night;
    const w = this.waterU; w.sun.value.copy(this.sunDir); w.sunC.value.copy(p.light).multiplyScalar(p.li / 4); w.deep.value.copy(p.deep); w.shal.value.copy(p.shal); w.skyC.value.copy(p.top); w.horC.value.copy(p.hor);
    if (env) { this.envRT?.dispose(); this.envRT = this.pmrem.fromScene(this.envScene, 0.02, 0.1, 100); this.scene.environment = this.envRT.texture; }
  }
  render(dt, focus) {
    uTime.value += dt; this.frame++;
    if (this.mix < 1) {
      this.mix = Math.min(1, this.mix + dt / 5);
      const k = this.mix * this.mix * (3 - 2 * this.mix), a = this.from, b = this.goal, c = this.cur;
      for (const key in c) c[key] = typeof c[key] === 'number' ? lerp(a[key], b[key], k) : c[key].isColor ? c[key].copy(a[key]).lerp(b[key], k) : c[key].copy(a[key]).lerp(b[key], k);
      this.apply(this.mix === 1 || this.frame % 20 === 0);
    }
    // тень следует за игроком шагами, чтобы не мерцала
    const S = 2, d = this.sunDir;
    this.sun.target.position.set(Math.round(focus.x / S) * S, Math.round(focus.y / S) * S, Math.round(focus.z / S) * S);
    this.sun.position.copy(this.sun.target.position).addScaledVector(d, 120);
    if (this.quality && this.cam.position.length() < 260) this.reflect();
    const f = this.final.uniforms; f.drunk.value = this.drunk; f.hurt.value = this.hurt; f.uw.value = this.uw;
    this.composer.render(dt);
  }
  reflect() {
    const c = this.cam, m = this.mirror; c.updateMatrixWorld();
    if (c.matrixWorld.elements[13] < 0.05) return;
    const e = new THREE.Vector3().setFromMatrixPosition(c.matrixWorld), q = new THREE.Matrix4().extractRotation(c.matrixWorld);
    const look = new THREE.Vector3(0, 0, -1).applyMatrix4(q).add(e), up = new THREE.Vector3(0, 1, 0).applyMatrix4(q);
    m.position.set(e.x, -e.y, e.z);
    m.up.set(up.x, -up.y, up.z); m.lookAt(look.x, -look.y, look.z);
    m.near = c.near; m.far = c.far; m.updateMatrixWorld(); m.projectionMatrix.copy(c.projectionMatrix);
    this.refM.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(m.projectionMatrix).multiply(m.matrixWorldInverse);
    // отсекаем всё, что под водой
    const pl = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0.02).applyMatrix4(m.matrixWorldInverse), cp = new THREE.Vector4(pl.normal.x, pl.normal.y, pl.normal.z, pl.constant), P = m.projectionMatrix.elements;
    const v = new THREE.Vector4((Math.sign(cp.x) + P[8]) / P[0], (Math.sign(cp.y) + P[9]) / P[5], -1, (1 + P[10]) / P[14]);
    cp.multiplyScalar(2 / cp.dot(v)); P[2] = cp.x; P[6] = cp.y; P[10] = cp.z + 1 - 0.003; P[14] = cp.w;
    m.projectionMatrixInverse.copy(m.projectionMatrix).invert();
    const r = this.r, sh = r.shadowMap.autoUpdate; r.shadowMap.autoUpdate = false;
    r.setRenderTarget(this.refRT); r.clear(); r.render(this.scene, m); r.setRenderTarget(null); r.shadowMap.autoUpdate = sh;
  }
}
function clone(p) { const o = {}; for (const k in p) o[k] = typeof p[k] === 'number' ? p[k] : p[k].clone(); return o; }
export { HALF };
