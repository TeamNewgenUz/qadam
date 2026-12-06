import * as THREE from 'three';
import { loadLogo, S } from './trace.js';
import { toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';

const FPS = 30, FRAMES = 300, W = 1920, H = 1080;
const CX = 960, CY = 409.5;
const wx = (px) => (px - CX) * S, wy = (py) => -(py - CY) * S;

// ---------- yordamchi funksiyalar ----------
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const easeOut = (t) => 1 - Math.pow(1 - clamp(t), 3);
function rng(seed) { let s = seed >>> 0; return () => { s |= 0; s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
// pastdan-yuqoriga pruzhina (ortiqcha o'tib, so'nadi)
function spring(tau, w = 16, z = 0.5) {
  if (tau <= 0) return 0; const wd = w * Math.sqrt(1 - z * z);
  return 1 - Math.exp(-z * w * tau) * (Math.cos(wd * tau) + (z * w / wd) * Math.sin(wd * tau));
}
// dunyo vaqti: zarba paytida 10x sekinlashish
const SLOW_A = 0.80, SLOW_B = 1.75, SLOW_K = 0.10;
const worldT = (t) => t <= SLOW_A ? t : t <= SLOW_B ? SLOW_A + (t - SLOW_A) * SLOW_K : SLOW_A + (SLOW_B - SLOW_A) * SLOW_K + (t - SLOW_B);

// ---------- sozlamalar (panel uchun) ----------
const st = {
  exposure: 1, blur: 1, glow: 1, vignette: 1, grain: 1, key: 1, warm: 1,
  shock: 1, hop: 1, spring: 1, dust: 1, speed: 1,
};

// ---------- renderer ----------
const renderer = new THREE.WebGLRenderer({ antialias: false, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(1); renderer.setSize(W, H, false);
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.setClearColor(0x0b1210, 1);
document.body.appendChild(renderer.domElement);
const gl = renderer.getContext();

const rtScene = new THREE.WebGLRenderTarget(W, H, { type: THREE.HalfFloatType, samples: 4 });
const rtAcc = new THREE.WebGLRenderTarget(W, H, { type: THREE.HalfFloatType, depthBuffer: false });
const quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
const quadGeo = new THREE.PlaneGeometry(2, 2);
const VS = 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }';
const accMat = new THREE.ShaderMaterial({
  uniforms: { tex: { value: rtScene.texture }, w: { value: 1 } }, vertexShader: VS, depthTest: false, depthWrite: false,
  fragmentShader: 'varying vec2 vUv; uniform sampler2D tex; uniform float w; void main(){ gl_FragColor=vec4(texture2D(tex,vUv).rgb*w,1.); }',
  blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
});
const finMat = new THREE.ShaderMaterial({
  uniforms: { tex: { value: rtAcc.texture }, res: { value: new THREE.Vector2(W, H) }, exposure: { value: 1 }, vig: { value: 1 }, grain: { value: 1 }, glow: { value: 1 }, seed: { value: 0 }, warm: { value: 0 } },
  vertexShader: VS, depthTest: false, depthWrite: false,
  fragmentShader: `
    varying vec2 vUv; uniform sampler2D tex; uniform vec2 res; uniform float exposure, vig, grain, glow, seed, warm;
    vec3 aces(vec3 x){ return clamp((x*(2.51*x+0.03))/(x*(2.43*x+0.59)+0.14),0.,1.); }
    float hash(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
    void main(){
      vec3 c = texture2D(tex,vUv).rgb;
      vec3 b = vec3(0.);
      for(int i=0;i<16;i++){ float a=float(i)*2.39996; float r1=6.+float(i)*1.5; float r2=26.+float(i)*4.;
        vec3 s1=texture2D(tex,vUv+vec2(cos(a),sin(a))*r1/res).rgb; vec3 s2=texture2D(tex,vUv+vec2(cos(a),sin(a))*r2/res).rgb;
        b+=max(s1-0.9,0.)*0.6+max(s2-0.8,0.)*0.4; }
      c += b/16.*glow*0.9;
      c *= exposure;
      float l = dot(c,vec3(.2126,.7152,.0722));
      c = mix(c, c*vec3(0.94,1.0,1.04), smoothstep(.35,0.,l)*0.8);      // soyalarda salqin yashil
      c = mix(c, c*vec3(1.06,1.0,0.92), smoothstep(.3,1.,l)*0.7*warm);  // yorug'likda iliq
      c = aces(c);
      vec2 q = vUv-.5; q.x*=res.x/res.y; float v = 1.-vig*0.34*smoothstep(.25,.95,length(q)*1.15); c*=v;
      c = pow(c, vec3(1./2.2));
      c += (hash(vUv*res+seed)-.5)*0.035*grain;
      gl_FragColor = vec4(c,1.);
    }`,
});
const quad = new THREE.Mesh(quadGeo, accMat); quad.frustumCulled = false;
const quadScene = new THREE.Scene(); quadScene.add(quad);

// ---------- sahna ----------
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x0b1210);
const camera = new THREE.PerspectiveCamera(30, W / H, 0.1, 300);

// muhit (aks etish uchun yorug' panellar)
{
  const env = new THREE.Scene(); env.background = new THREE.Color(0x0e1513);
  const panel = (w, h, col, k, pos, look) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(col).multiplyScalar(k), side: THREE.DoubleSide })); m.position.set(...pos); m.lookAt(...look); env.add(m); };
  panel(14, 5, 0xffe3bd, 9, [-14, 8, 8], [0, 0, 0]);      // iliq asosiy softbox (chap-yuqori)
  panel(6, 10, 0xa6d4ff, 2.4, [16, 2, 6], [0, 0, 0]);     // sovuq to'ldiruvchi (o'ng)
  panel(20, 3, 0xffffff, 3.2, [0, 14, -4], [0, 0, 0]);    // tepa
  panel(30, 6, 0x34584c, 1.0, [0, -12, 4], [0, 0, 0]);    // pol yashil aks
  const pm = new THREE.PMREMGenerator(renderer);
  scene.environment = pm.fromScene(env, 0.035).texture; scene.environmentIntensity = 0.55;
}

// shovqin teksturalari (qo'lda chizilgan)
function noiseCanvas(size, seed, lo, hi, blobs, rmin, rmax) {
  const c = document.createElement('canvas'); c.width = c.height = size; const g = c.getContext('2d'); const r = rng(seed);
  const base = Math.round((lo + hi) / 2); g.fillStyle = `rgb(${base},${base},${base})`; g.fillRect(0, 0, size, size);
  for (let i = 0; i < blobs; i++) {
    const x = r() * size, y = r() * size, rad = rmin + r() * (rmax - rmin), v = Math.round(lo + r() * (hi - lo));
    for (const [ox, oy] of [[0, 0], [size, 0], [-size, 0], [0, size], [0, -size]]) {
      const gr = g.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, rad); gr.addColorStop(0, `rgba(${v},${v},${v},0.55)`); gr.addColorStop(1, `rgba(${v},${v},${v},0)`);
      g.fillStyle = gr; g.fillRect(x + ox - rad, y + oy - rad, rad * 2, rad * 2);
    }
  }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
}
const roughTex = noiseCanvas(256, 11, 200, 255, 260, 8, 40); roughTex.repeat.set(1.5, 1.5);
const grainTex = noiseCanvas(512, 5, 90, 190, 1400, 2, 10); grainTex.repeat.set(26, 15);
const bumpFine = noiseCanvas(256, 3, 80, 180, 500, 1, 5); bumpFine.repeat.set(2.5, 2.5);

// devor (gips)
const wallMat = new THREE.MeshStandardMaterial({ color: 0xf1ede2, roughness: 0.92, bumpMap: grainTex, bumpScale: 2.2 });
const wall = new THREE.Mesh(new THREE.PlaneGeometry(130, 76), wallMat); wall.receiveShadow = true; wall.userData.vz = 'Стена'; scene.add(wall);

// materiallar
const inkMat = new THREE.MeshPhysicalMaterial({ color: 0x1a3d34, roughness: 0.4, roughnessMap: roughTex, bumpMap: bumpFine, bumpScale: 0.25, clearcoat: 0.85, clearcoatRoughness: 0.18, envMapIntensity: 1.25 });
const letterMat = inkMat.clone();
const tagMat = new THREE.MeshPhysicalMaterial({ color: 0x1d3f37, roughness: 0.4, roughnessMap: roughTex, clearcoat: 0.6, clearcoatRoughness: 0.2 });
const pinMat = new THREE.MeshPhysicalMaterial({ color: 0x0b7d52, roughness: 0.34, roughnessMap: roughTex, clearcoat: 1, clearcoatRoughness: 0.08, sheen: 0.4, sheenColor: new THREE.Color(0x8fe6b8), sheenRoughness: 0.5, envMapIntensity: 1.4, emissive: 0x0a5d3a, emissiveIntensity: 0.12 });
const baseMat = new THREE.MeshPhysicalMaterial({ color: 0x8fc6b0, roughness: 0.5, roughnessMap: roughTex, clearcoat: 0.5, clearcoatRoughness: 0.3 });
const dotMat = new THREE.MeshPhysicalMaterial({ color: 0x4a7766, roughness: 0.52, roughnessMap: roughTex, bumpMap: bumpFine, bumpScale: 0.3, clearcoat: 0.35, clearcoatRoughness: 0.35 });

function geoFrom(comp, ox, oy, o) {
  const pt = ([x, y]) => new THREE.Vector2((x - ox) * S, -(y - oy) * S);
  const shape = new THREE.Shape(comp.outer.map(pt));
  for (const h of comp.holes) shape.holes.push(new THREE.Path(h.map(pt)));
  const g = new THREE.ExtrudeGeometry(shape, { depth: o.depth, bevelEnabled: true, bevelThickness: o.bt, bevelSize: o.bs, bevelOffset: -o.bs, bevelSegments: o.seg || 3, curveSegments: 1, steps: 1 });
  g.translate(0, 0, o.bt); return toCreasedNormals(g, 0.9);
}
function mesh(geo, mat, name, part) {
  const m = new THREE.Mesh(geo, mat); m.castShadow = true; m.receiveShadow = true; m.userData.vz = name; if (part) m.userData.vzPart = part; return m;
}

// logotip elementlari
const logoGroup = new THREE.Group(); scene.add(logoGroup);
const el = { letters: [], tag: [], dots: [] };
let pinGroup, baseGroup, tip;
const tipPx = [437, 526]; tip = new THREE.Vector3(wx(tipPx[0]), wy(tipPx[1]), 0);

async function build() {
  const L = await loadLogo('./qadam.png');
  // pin
  pinGroup = new THREE.Group(); pinGroup.position.copy(tip); logoGroup.add(pinGroup);
  baseGroup = new THREE.Group(); baseGroup.position.copy(tip); logoGroup.add(baseGroup);
  const pinInk = L.ink.filter((c) => c.bbox[2] < 575), pinGreen = L.pin[0];
  const outline = pinInk.reduce((a, b) => (b.area > a.area ? b : a));
  const ring = pinInk.find((c) => c !== outline);
  const [ox, oy] = tipPx;
  pinGroup.add(mesh(geoFrom(pinGreen, ox, oy, { depth: 0.62, bt: 0.12, bs: 0.12, seg: 6 }), pinMat, 'Пин', 'зелёная часть'));
  const po = mesh(geoFrom(outline, ox, oy, { depth: 0.5, bt: 0.03, bs: 0.035, seg: 3 }), inkMat, 'Контур пина'); pinGroup.add(po);
  if (ring) pinGroup.add(mesh(geoFrom(ring, ox, oy, { depth: 0.82, bt: 0.025, bs: 0.025, seg: 3 }), inkMat, 'Кольцо пина'));
  baseGroup.add(mesh(geoFrom(L.base[0], ox, oy, { depth: 0.2, bt: 0.04, bs: 0.05, seg: 3 }), baseMat, 'Основа пина', 'заливка'));
  baseGroup.add(mesh(geoFrom(L.baseInk[0], ox, oy, { depth: 0.3, bt: 0.03, bs: 0.04, seg: 3 }), inkMat, 'Основа пина', 'контур'));
  // harflar
  const word = L.ink.filter((c) => c.bbox[0] >= 570 && c.bbox[1] < 400).sort((a, b) => a.cx - b.cx);
  for (const c of word) {
    const m = mesh(geoFrom(c, c.cx, c.cy, { depth: 0.55, bt: 0.05, bs: 0.045, seg: 4 }), letterMat, 'Надпись Qadam');
    m.position.set(wx(c.cx), wy(c.cy), 0); m.userData.base = m.position.clone(); logoGroup.add(m); el.letters.push(m);
  }
  const tag = L.ink.filter((c) => c.bbox[1] > 505 && c.bbox[0] > 850).sort((a, b) => a.cx - b.cx);
  for (const c of tag) {
    const m = mesh(geoFrom(c, c.cx, c.cy, { depth: 0.12, bt: 0.012, bs: 0.007, seg: 2 }), tagMat, 'Слоган');
    m.position.set(wx(c.cx), wy(c.cy), 0); logoGroup.add(m); el.tag.push(m);
  }
  // izlar (nuqtalar)
  const dots = L.dots.filter((c) => c.cx > 520).sort((a, b) => a.cx - b.cx);
  dots.forEach((c, i) => {
    const m = mesh(geoFrom(c, c.cx, c.cy, { depth: 0.3, bt: 0.1, bs: 0.1, seg: 5 }), dotMat, 'Следы');
    m.userData.slot = new THREE.Vector3(wx(c.cx), wy(c.cy), 0); m.userData.i = i; logoGroup.add(m); el.dots.push(m);
  });
}

// ---------- yorug'lik ----------
const hemi = new THREE.HemisphereLight(0xb7d4e6, 0x8a8068, 0.5); scene.add(hemi);
const key = new THREE.DirectionalLight(0xffe0b4, 3); key.castShadow = true;
key.shadow.mapSize.set(4096, 4096); key.shadow.bias = -0.0008; key.shadow.normalBias = 0.04; key.shadow.radius = 3;
Object.assign(key.shadow.camera, { left: -17, right: 17, top: 12, bottom: -12, near: 1, far: 90 }); key.shadow.camera.updateProjectionMatrix();
scene.add(key, key.target);
const rim = new THREE.DirectionalLight(0x9fd0ff, 0.9); rim.position.set(14, 6, 12); scene.add(rim);
const flash = new THREE.PointLight(0xffe2b8, 0, 0, 2); flash.position.set(tip.x + 0.3, tip.y + 0.4, 2.2); scene.add(flash);

// ---------- zarralar (chang, uchqun) ----------
const parts = []; // {t0,p:[x,y,z],v:[x,y,z],life,size,g}
function burst(t0, p, n, o) {
  const r = rng(Math.round(t0 * 1000) + n);
  for (let i = 0; i < n; i++) {
    const a = r() * Math.PI * 2, sp = o.v0 + r() * (o.v1 - o.v0);
    parts.push({ t0, p: [p[0] + (r() - 0.5) * (o.spread || 0), p[1] + (r() - 0.5) * (o.spread || 0), p[2] + 0.1], v: [Math.cos(a) * sp, Math.sin(a) * sp * (o.flatY ?? 1) + (o.up || 0), (o.z0 || 0.4) + r() * (o.z1 || 1.5)], life: o.life * (0.7 + r() * 0.6), size: o.s0 + r() * (o.s1 - o.s0), g: o.g ?? -3 });
  }
}
const softMat = (col, alpha) => new THREE.ShaderMaterial({
  uniforms: { col: { value: new THREE.Color(col) }, alpha: { value: alpha } }, transparent: true, depthWrite: false,
  vertexShader: 'varying vec2 vP; void main(){ vP=position.xy; gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.); }',
  fragmentShader: 'varying vec2 vP; uniform vec3 col; uniform float alpha; void main(){ float r=length(vP)*2.; float a=smoothstep(1.,.25,r); gl_FragColor=vec4(col*1.6, a*alpha); }',
});
const partMesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), softMat(0xffe9c8, 0.9), 520);
partMesh.frustumCulled = false; partMesh.userData.vz = 'Пыль и искры'; scene.add(partMesh);
// havodagi changlar (doim bor)
const MOTES = 170; const motes = [];
{ const r = rng(77); for (let i = 0; i < MOTES; i++) motes.push({ p: [(r() - 0.5) * 30, (r() - 0.5) * 14, 0.4 + Math.pow(r(), 1.6) * 9], ph: r() * 6.28, s: 0.03 + Math.pow(r(), 3) * 0.16, v: 0.05 + r() * 0.12 }); }
const moteMesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), softMat(0xffeccb, 0.75), MOTES);
moteMesh.frustumCulled = false; moteMesh.userData.vz = 'Пылинки в воздухе'; scene.add(moteMesh);

// zarba halqasi
const shockMat = () => new THREE.ShaderMaterial({ uniforms: { op: { value: 0 } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  vertexShader: 'varying float vR; void main(){ vR=length(position.xy); gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
  fragmentShader: 'varying float vR; uniform float op; void main(){ float a=smoothstep(.55,.97,vR)*smoothstep(1.,.97,vR); gl_FragColor=vec4(vec3(.62,.95,.78)*a*op,1.); }' });
const shock = new THREE.Mesh(new THREE.RingGeometry(0.5, 1, 128), shockMat());
shock.position.set(tip.x, tip.y, 0.06); shock.userData.vz = 'Волна удара'; scene.add(shock);
const shock2 = shock.clone(); shock2.material = shockMat(); scene.add(shock2);

// ---------- voqealar jadvali (real soniyalar) ----------
const T = { impact: 0.80, dots0: 2.10, letters0: 2.70, letterStep: 0.25, tag0: 5.75, tagStep: 0.07, rise: 0.6 };
const dotTimes = []; // [start, dur]
{ let t = T.dots0; for (let i = 0; i < 11; i++) { const d = 0.27 - 0.01 * i; dotTimes.push([t, d]); t += d; } }
const GRAV = 36.7, PIN_Y0 = 0; // tushish tezlanishi

// zarralarni voqealarga bog'laymiz (init'dan keyin)
function seedParticles() {
  parts.length = 0;
  burst(T.impact, [tip.x, tip.y, 0.5], 70, { v0: 1.8, v1: 7.5, up: 0.8, life: 1.0, s0: 0.03, s1: 0.1, spread: 0.5, g: -4, z0: 0.3, z1: 1.8 });
  burst(T.impact, [tip.x, tip.y, 0.3], 26, { v0: 0.4, v1: 2.2, up: 1.5, life: 1.6, s0: 0.12, s1: 0.32, spread: 0.8, g: -0.6, z0: 0.2, z1: 1.2 });
  el.dots.forEach((d, i) => {
    const [t0, dur] = dotTimes[i] || [0, 0.2]; const s = d.userData.slot;
    burst(t0 + dur, [s.x, s.y, 0.3], 8, { v0: 0.5, v1: 1.7, up: 0.6, life: 0.55, s0: 0.05, s1: 0.14, spread: 0.2, g: -3, z0: 0.2, z1: 1.0 });
  });
  el.letters.forEach((m, i) => { const t0 = T.letters0 + i * T.letterStep + 0.05; const b = m.userData.base;
    burst(t0, [b.x, b.y - 1.0, 0.3], 14, { v0: 0.3, v1: 1.6, up: -0.3, life: 0.8, s0: 0.05, s1: 0.16, spread: 2.4, g: -1.2, z0: 0.6, z1: 1.6, flatY: 0.4 }); });
}

// ---------- kamera ----------
// [t, pos, look, fov, aperture]
const CAM = [
  [0.00, [-5.4, -1.7, 9.6], [-5.2, -0.3, 0], 30, 0.10],
  [0.45, [-5.6, -1.9, 8.2], [-5.2, 0.2, 0], 30, 0.14],
  [0.80, [-6.4, -2.4, 7.4], [-5.2, -0.3, 0], 28, 0.20],
  [1.30, [-5.0, -2.7, 7.2], [-5.0, -0.3, 0], 28, 0.22],
  [1.75, [-3.4, -2.6, 7.4], [-4.2, -0.5, 0], 28, 0.20],
  [3.00, [-0.6, -2.3, 8.2], [-1.2, -0.4, 0], 30, 0.16],
  [4.40, [3.0, -1.6, 9.2], [1.8, -0.2, 0], 30, 0.14],
  [5.70, [2.2, 0.6, 11.5], [0.5, 0.2, 0], 30, 0.08],
  [7.30, [-1.0, 0.6, 16.0], [-0.2, 0, 0], 28, 0.04],
  [10.0, [-0.1, 0.1, 18.2], [-0.2, -0.05, 0], 28, 0.0],
];
function hermite(k, t, idx) {
  // C1 (Catmull-Rom) interpolatsiya, boshi va oxirida tezlik nol
  let i = 0; while (i < k.length - 2 && t > k[i + 1][0]) i++;
  const a = k[Math.max(0, i - 1)], b = k[i], c = k[i + 1], d = k[Math.min(k.length - 1, i + 2)];
  const h = c[0] - b[0], u = clamp((t - b[0]) / h);
  const g = (p0, p1, p2, p3, t0, t1, t2, t3, first, last) => {
    const m1 = first ? 0 : (p2 - p0) / (t2 - t0) * h, m2 = last ? 0 : (p3 - p1) / (t3 - t1) * h;
    const u2 = u * u, u3 = u2 * u;
    return (2 * u3 - 3 * u2 + 1) * p1 + (u3 - 2 * u2 + u) * m1 + (-2 * u3 + 3 * u2) * p2 + (u3 - u2) * m2;
  };
  const first = i === 0, last = i === k.length - 2;
  return idx.map((j) => g(a[j], b[j], c[j], d[j], a[0], b[0], c[0], d[0], first, last));
}
const camPos = new THREE.Vector3(), camLook = new THREE.Vector3(); let camFov = 30, camAp = 0.1;
function placeCamera(t) {
  const sample = (j) => { const v = []; for (let ax = 0; ax < 3; ax++) { const kf = CAM.map((c) => [c[0], c[j][ax]]); v.push(hermite(kf, t, [1])[0]); } return v; };
  const p = sample(1), l = sample(2);
  const kf = (j) => hermite(CAM.map((c) => [c[0], c[j]]), t, [1])[0];
  camFov = kf(3); camAp = kf(4);
  // qo'l bilan olingandek asta suzish (ko'p chastotali)
  const dr = (a, b) => 0.035 * (Math.sin(t * 0.9 + a) + 0.6 * Math.sin(t * 2.1 + b) + 0.3 * Math.sin(t * 4.3 + a * b));
  const amp = clamp(1 - smooth(8.5, 10, t) * 0.8, 0.2, 1);
  camPos.set(p[0] + dr(1, 2) * amp * 2, p[1] + dr(3, 4) * amp * 2, p[2] + dr(5, 6) * amp);
  camLook.set(l[0] + dr(7, 8) * amp, l[1] + dr(9, 1) * amp, l[2]);
}

// ---------- kadrni qurish ----------
function updateScene(t) {
  const tw = worldT(t);
  // yorug'lik ssenariysi: salqin qorong'u -> zarba chaqnashi -> iliq yorug'
  const lightK = lerp(0.34, 1, smooth(0.6, 4.6, t)) * st.key;
  const az = lerp(-80, -56, smooth(0.0, 4.4, t)) + lerp(0, 34, smooth(4.4, 7.4, t)); // gradus: -80 -> -22
  const el_ = lerp(24, 34, smooth(0.0, 4.4, t)) + lerp(0, 10, smooth(4.4, 7.4, t));
  const ar = az * Math.PI / 180, er = el_ * Math.PI / 180, D = 40;
  key.position.set(Math.sin(ar) * Math.cos(er) * D, Math.sin(er) * D, Math.cos(ar) * Math.cos(er) * D);
  key.target.position.set(0, 0, 0);
  key.intensity = (3.3 + 1.6 * smooth(4.0, 8.0, t)) * lightK;
  const warm = smooth(0.7, 4.0, t) * st.warm;
  key.color.setRGB(lerp(0.62, 1, warm), lerp(0.82, 0.88, warm), lerp(0.85, 0.7, warm));
  hemi.intensity = lerp(0.14, 0.95, smooth(0.5, 6.5, t));
  rim.intensity = lerp(0.2, 1.3, smooth(0.8, 5, t));
  scene.environmentIntensity = lerp(0.18, 0.62, smooth(0.5, 5, t));
  scene.environmentRotation.y = (az + 80) * Math.PI / 180 * 1.6 - 0.3;
  const fl = t >= T.impact ? Math.exp(-(t - T.impact) / 0.22) : 0;
  flash.intensity = 70 * fl * st.shock;
  finMat.uniforms.warm.value = st.warm;

  // pin: erkin tushish -> zarba -> sakrash -> tebranib joylashish
  const tauW = tw - T.impact; // dunyo vaqti
  let py = 0, rot = 0, sy = 1;
  if (tauW < 0) { py = 0.5 * GRAV * tauW * tauW; }
  else {
    // ikki marta sakraydi: tezlik 4.6 -> 1.5
    let tt = tauW, v = 4.6; py = 0;
    for (let b = 0; b < 2; b++) { const dur = 2 * v / GRAV; if (tt < dur) { py = v * tt - 0.5 * GRAV * tt * tt; break; } tt -= dur; v *= 0.33; }
    const e = Math.exp(-tauW * 5.5);
    rot = 0.09 * e * Math.cos(tauW * 26); sy = 1 - 0.075 * Math.exp(-tauW * 9) * Math.cos(tauW * 34 - 0.4);
  }
  pinGroup.position.set(tip.x, tip.y + py, 0); pinGroup.rotation.z = rot; pinGroup.scale.set(1 / Math.sqrt(sy), sy, 1);
  const pinVis = t > 0.05; pinGroup.visible = pinVis;
  pinMat.emissiveIntensity = 0.12 + 0.5 * Math.exp(-Math.max(0, t - T.impact) / 0.5) * (t > T.impact ? 1 : 0) + 0.35 * Math.exp(-Math.pow((t - 7.6) / 0.35, 2));

  // zarba halqalari
  const ageS = t - T.impact; // halqa haqiqiy vaqtda
  const ring = (m, delay, maxS, op) => { const a = ageS - delay; if (a < 0 || a > 1.6) { m.visible = false; return; } m.visible = true; const u = easeOut(a / 1.4); m.scale.setScalar(0.25 + u * maxS); m.material.uniforms.op.value = op * (1 - u) * (1 - u) * st.shock; };
  ring(shock, 0, 7.5, 0.9); ring(shock2, 0.18, 4.8, 0.5);

  // izlar: oldingi iz o'rnidan chiqib, parabola bilan sakrab tushadi
  el.dots.forEach((m, i) => {
    const [t0, dur] = dotTimes[i]; const s = m.userData.slot;
    const prev = i === 0 ? new THREE.Vector3(tip.x + 0.1, tip.y + 0.05, 0) : el.dots[i - 1].userData.slot;
    if (t < t0) { m.visible = false; return; } m.visible = true;
    const u = clamp((t - t0) / dur);
    // dunyo vaqtida (sekin harakatdan keyin real = dunyo)
    const x = lerp(prev.x, s.x, u), y0 = lerp(prev.y, s.y, u);
    const dist = Math.hypot(s.x - prev.x, s.y - prev.y), h = (0.32 + 0.1 * dist) * st.hop;
    m.position.set(x, y0 + 4 * h * u * (1 - u), 0.08 + 0.45 * 4 * u * (1 - u));
    const age = t - (t0 + dur);
    const land = age > 0 ? spring(age, 22, 0.42) : 1;
    const pop = u < 1 ? smooth(0, 0.3, u) * 0.7 + 0.3 : 1; // chiqayotganda kattalashadi
    m.scale.set(pop, pop, u < 1 ? 1 : lerp(0.45, 1, land));
    m.rotation.z = (1 - u) * 0.8 * (i % 2 ? 1 : -1);
  });

  // harflar: devordan o'sib chiqadi (z bo'ylab), pruzhinada
  el.letters.forEach((m, i) => {
    const age = t - (T.letters0 + i * T.letterStep); if (age < 0) { m.visible = false; return; } m.visible = true;
    const r = spring(age / T.rise * 1.0, 15 * st.spring, 0.5);
    m.scale.set(lerp(0.93, 1, clamp(r, 0, 1.1)), lerp(0.93, 1, clamp(r, 0, 1.1)), Math.max(0.001, r));
  });
  el.tag.forEach((m, i) => {
    const age = t - (T.tag0 + i * T.tagStep); if (age < 0) { m.visible = false; return; } m.visible = true;
    const r = spring(age, 22, 0.55); m.scale.set(1, 1, Math.max(0.001, r));
  });
  // ASOSIY diskning "kutish" nafasi: pin tushguncha biroz yonib turadi
  baseMat.emissive.setRGB(0.1, 0.35, 0.22); baseMat.emissiveIntensity = t < T.impact ? 0.25 + 0.25 * smooth(0, 0.8, t) : 0.25 * Math.exp(-(t - T.impact) / 0.6);

  placeCamera(t);
  const tmpCam = new THREE.Object3D(); tmpCam.position.copy(camPos); tmpCam.lookAt(camLook); // lookAt kamera uchun teskari; Object3D.lookAt -z emas +z qaraydi
  tmpCam.updateMatrixWorld(); const camQ = new THREE.PerspectiveCamera(); camQ.position.copy(camPos); camQ.lookAt(camLook); camQ.updateMatrixWorld();
  // zarralar
  const dummy = new THREE.Object3D(); dummy.quaternion.copy(camQ.quaternion); let n = 0;
  for (const p of parts) {
    const a = tw - worldT(p.t0 > SLOW_B ? p.t0 : p.t0); // dunyo yoshi
    if (a < 0 || a > p.life) continue;
    const k = Math.min(a, p.life);
    dummy.position.set(p.p[0] + p.v[0] * k, p.p[1] + p.v[1] * k + 0.5 * p.g * k * k, Math.max(0.05, p.p[2] + p.v[2] * k * 0.6));
    const fade = 1 - Math.pow(k / p.life, 2); dummy.scale.setScalar(p.size * fade * st.dust); dummy.updateMatrix(); partMesh.setMatrixAt(n++, dummy.matrix);
  }
  partMesh.count = n; partMesh.instanceMatrix.needsUpdate = true;
  for (let i = 0; i < MOTES; i++) {
    const m = motes[i];
    dummy.position.set(m.p[0] + 0.25 * t * m.v * 3 + 0.2 * Math.sin(t * 0.5 + m.ph), m.p[1] + 0.3 * t * m.v * 3 + 0.15 * Math.sin(t * 0.7 + m.ph * 2), m.p[2]);
    dummy.scale.setScalar(m.s * (0.6 + 0.4 * lightK)); dummy.updateMatrix(); moteMesh.setMatrixAt(i, dummy.matrix);
  }
  moteMesh.instanceMatrix.needsUpdate = true;
}

// ---------- render: kichik kadrlarni yig'ish ----------
let quality = 24;
function renderFrame(n, sub = quality) {
  const N = Math.max(1, Math.round(sub)); const q = Math.min(1, N / 24);
  const shutter = 0.5 * q; // 180° zatvor
  renderer.setRenderTarget(rtAcc); renderer.setClearColor(0x000000, 1); renderer.clear(); renderer.setClearColor(0x0b1210, 1);
  accMat.uniforms.w.value = 1 / N;
  for (let k = 0; k < N; k++) {
    const f = (k + 0.5) / N;
    const t = ((n + f * shutter) / FPS) * 1.0;
    updateScene(t);
    // diafragma: kamerani doira bo'ylab siljitamiz, fokus nuqtasi bir joyda
    const r = Math.sqrt(f), th = k * 2.39996323, ap = camAp * q * st.blur;
    camera.fov = camFov; camera.position.copy(camPos); camera.lookAt(camLook);
    camera.updateMatrixWorld(); const right = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0), up = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 1);
    camera.position.addScaledVector(right, Math.cos(th) * r * ap).addScaledVector(up, Math.sin(th) * r * ap); camera.lookAt(camLook);
    // piksel siljishi (antialiasing)
    const jx = ((k * 0.7548776662) % 1) - 0.5, jy = ((k * 0.5698402909) % 1) - 0.5;
    camera.setViewOffset(W, H, jx, jy, W, H); camera.updateProjectionMatrix();
    // yumshoq soyalar: asosiy yorug'lik kichik doirada siljiydi
    const lr = Math.sqrt(((k * 0.618034) % 1)), la = ((k * 0.3819660) % 1) * 6.2832;
    const base = key.position.clone(); key.position.x += Math.cos(la) * lr * 1.6; key.position.y += Math.sin(la) * lr * 1.6; key.updateMatrixWorld();
    renderer.setRenderTarget(rtScene); renderer.render(scene, camera);
    key.position.copy(base);
    renderer.setRenderTarget(rtAcc); quad.material = accMat; renderer.render(quadScene, quadCam);
  }
  camera.clearViewOffset(); camera.updateProjectionMatrix();
  finMat.uniforms.exposure.value = (1.05 + 0.25 * smooth(4, 9, (n / FPS))) * st.exposure; finMat.uniforms.vig.value = st.vignette; finMat.uniforms.grain.value = st.grain; finMat.uniforms.glow.value = st.glow;
  finMat.uniforms.seed.value = (n * 7.13) % 100;
  renderer.setRenderTarget(null); quad.material = finMat; renderer.render(quadScene, quadCam);
}
function aimCamera(n) {
  updateScene(n / FPS); camera.fov = camFov; camera.position.copy(camPos); camera.lookAt(camLook); camera.clearViewOffset(); camera.updateProjectionMatrix();
}

// ---------- panel uchun ----------
const knob = (name, key_, min, max, step = 0.05) => ({ name, type: 'range', min, max, step, get: () => st[key_], set: (v) => { st[key_] = v; } });
await build(); seedParticles();
pinGroup.userData.vz = 'Пин';
window.vizaviScene = {
  title: 'Qadam — логотип', fps: FPS, frames: FRAMES, width: W, height: H, canvas: renderer.domElement, three: THREE, scene, camera,
  renderFrame, setQuality: (s) => { quality = s; }, aimCamera, saveQuality: 24,
  sceneKnobs: [knob('Яркость кадра', 'exposure', 0.5, 1.8), knob('Размытие фона', 'blur', 0, 2.5), knob('Свечение бликов', 'glow', 0, 3), knob('Виньетка', 'vignette', 0, 2), knob('Зерно', 'grain', 0, 3), knob('Сила главного света', 'key', 0.3, 2), knob('Тёплость света', 'warm', 0, 1.5)],
  shots: [
    { name: 'Сцена 1: падение пина', from: 0, to: 52, knobs: [knob('Сила удара', 'shock', 0, 2.5), knob('Пыль от удара', 'dust', 0, 3)] },
    { name: 'Сцена 2: следы', from: 53, to: 135, knobs: [knob('Высота прыжков', 'hop', 0.3, 2.5)] },
    { name: 'Сцена 3: слово Qadam', from: 136, to: 216, knobs: [knob('Упругость букв', 'spring', 0.5, 1.6)] },
    { name: 'Сцена 4: финал', from: 217, to: 299, knobs: [] },
  ],
  audio: [],
};
window.__render = (n, sub) => { renderFrame(n, sub); return true; };
window.sceneReady = true;
