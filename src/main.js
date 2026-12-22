import * as THREE from 'three';
import { buildWorld, LAYOUT } from './world.js';
import { Soldier, uniformMaterial } from './human.js';
import { buildRifle, buildRifleLite, buildHand, mergeByMaterial, buildViewmodelArms, buildCasing, buildMagazine } from './weapon.js';
import { radialSprite, bulletHoleTexture, rankPatch } from './textures.js';
import { Boar } from './boar.js';
import { Audio } from './audio.js';
import { Trooper } from './trooper.js';
import { TankModel, HeliModel, AAModel, JetModel } from './vehicles.js';
import { pass, renderOutput, uv, smoothstep, saturation, vec4, float } from 'three/tsl';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import { fxaa } from 'three/addons/tsl/display/FXAANode.js';

const $ = id => document.getElementById(id);
window.addEventListener('error', e => showErr(e.message + '\n' + (e.error?.stack || '')));
window.addEventListener('unhandledrejection', e => showErr(String(e.reason?.stack || e.reason)));
function showErr(msg) { const el = $('err'); el.textContent = msg; el.classList.remove('hidden'); console.error(msg); }

// touch device (phone / tablet): virtual joystick + buttons, lighter rendering
const isTouch = matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 0 && !matchMedia('(pointer: fine)').matches;
if (isTouch) document.body.classList.add('touch');

// ------------------------------------------------------------------ graphics quality tiers
// 0 낮음 · 1 보통 · 2 높음 · 3 최고. 'auto' guesses from the device (GPU name, cores, memory, screen),
// then adapts while playing: down when frames are slow, back up when there is headroom.
const QUALITY = [
  { name: '낮음', pr: 0.9, post: 0, shadow: 1024, soft: false, lite: true, aa: false },
  { name: '보통', pr: 1.25, post: 1, shadow: 1024, soft: true, lite: true, aa: true },
  { name: '높음', pr: 1.6, post: 2, shadow: 2048, soft: true, lite: false, aa: true },
  { name: '최고', pr: 2.0, post: 3, shadow: 4096, soft: true, lite: false, ultra: true, aa: true },
];
function detectTier() {
  let score = 1.5;
  const cores = navigator.hardwareConcurrency || 4, mem = navigator.deviceMemory || (isTouch ? 4 : 8);
  if (cores <= 4) score -= 0.6; else if (cores >= 8) score += 0.4; if (cores >= 12) score += 0.3;
  if (mem <= 3) score -= 0.7; else if (mem >= 8) score += 0.3;
  if (isTouch) score -= 0.6;
  let gpu = '';
  try {
    const gl = document.createElement('canvas').getContext('webgl');
    const ext = gl && gl.getExtension('WEBGL_debug_renderer_info');
    gpu = gl ? String(ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER)) : '';
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
  } catch (e) { /* no info */ }
  if (/swiftshader|llvmpipe|software|basic render/i.test(gpu)) score = 0;
  else if (/RTX|RX ?[5-9]\d{3}|Radeon Pro|Apple M[2-9]|Apple M1 (Pro|Max|Ultra)|Arc A|GTX 1[06-9]\d0|Quadro/i.test(gpu)) score += 1.2;
  else if (/Apple M1|Apple GPU|Adreno.*(7[3-9]\d|8\d\d)|Mali-G7[1-9]|Mali-G[7-9]\d\d|Immortalis|Iris Xe|Radeon/i.test(gpu)) score += 0.5;
  else if (/Mali-[4T]|Mali-G[0-5]\d|Adreno.*([2-5]\d\d|6[0-2]\d)|PowerVR|Intel.*HD|UHD Graphics 6/i.test(gpu)) score -= 0.8;
  if (Math.min(screen.width, screen.height) * (devicePixelRatio || 1) > 1800 && score < 2) score -= 0.2; // lots of pixels to fill
  return { tier: Math.max(0, Math.min(3, Math.round(score))), gpu };
}
const qPref = localStorage.getItem('mu.quality') || 'auto';
const detected = detectTier();
const baseTier = qPref === 'auto' ? detected.tier : Math.max(0, Math.min(3, +qPref || 0));
const Q0 = QUALITY[baseTier];
const quality = { pref: qPref, tier: baseTier, max: qPref === 'auto' ? Math.min(3, baseTier + 1) : baseTier, gpu: detected.gpu };

// ------------------------------------------------------------------ renderer
const renderer = new THREE.WebGPURenderer({ antialias: Q0.aa, powerPreference: 'high-performance', forceWebGL: new URLSearchParams(location.search).has('webgl') });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, Q0.pr));
renderer.setSize(innerWidth, innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.95;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap; // r187 WebGPU: PCF is filtered (soft) already
$('app').appendChild(renderer.domElement);
try {
  await renderer.init();
} catch (e) {
  $('startBtn').textContent = '이 기기에서는 실행할 수 없어요';
  $('gpu').innerHTML = '이 브라우저(또는 앱 안의 화면)에서 3D 그래픽(WebGPU/WebGL)을 쓸 수 없습니다.<br>PC의 <b>Chrome</b> 또는 <b>Edge</b>에서 링크를 열어 주세요.';
  $('gpu').style.opacity = 0.9; $('gpu').style.fontSize = '14px'; $('gpu').style.letterSpacing = '0';
  console.warn('3D init failed', e);
  await new Promise(() => {}); // stop here: the title screen explains what to do
}
const backendName = renderer.backend.isWebGPUBackend ? 'WebGPU' : 'WebGL2 (WebGPU 미지원 브라우저 – 자동 대체)';
$('gpu').textContent = 'RENDERER · ' + backendName;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(70, innerWidth / innerHeight, 0.05, 1500); // tight near/far = enough depth precision on every GPU (no z-fighting flicker)
camera.rotation.order = 'YXZ';
scene.add(camera);
// soft fill light that travels with the camera in cutscenes (portrait lighting for faces)
const faceFill = new THREE.PointLight(0xfff0e0, 0, 5, 1.5);
faceFill.position.set(-0.8, 0.4, 0.1);
camera.add(faceFill);

addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});

const audio = new Audio();
const world = buildWorld(scene, renderer, { lite: Q0.lite, ultra: !!Q0.ultra });
world.sun.shadow.autoUpdate = false; world.sun.shadow.needsUpdate = true;
let shadowFrame = 0;
const raycastBlock = o => { o.traverse(c => { c.raycast = () => {}; }); };
scene.traverse(o => { if (o.isInstancedMesh && o.material.alphaTest) o.raycast = () => {}; });
scene.children.filter(o => o.constructor.name === 'SkyMesh' || o.isSkyMesh).forEach(raycastBlock);

// ------------------------------------------------------------------ characters
const sergeant = new Soldier({
  name: '박태훈', rank: 'msg', skin: 0xe9b998, blush: 0xe0907e, blushAmt: 0.15, lips: 0xb87468, hair: 0x15100d,
  iris: '#3a2418', eyeSize: 0.98, jaw: 0.34, browAngle: -0.05, browThick: 1.25, lash: 0.8, stubble: true, build: 1.08, height: 1.02,
});
sergeant.root.position.copy(LAYOUT.sergeant);
sergeant.root.rotation.y = Math.atan2(LAYOUT.spawn.x - LAYOUT.sergeant.x, LAYOUT.spawn.z - LAYOUT.sergeant.z);
sergeant.setPose('handsBack');
sergeant.smile = 0.35;
scene.add(sergeant.root);

const minjun = new Soldier({
  name: '김민준', rank: 'private', skin: 0xf3cdb2, blush: 0xeea395, blushAmt: 0.18, lips: 0xc97f76, hair: 0x120d0b,
  iris: '#47291a', eyeSize: 1.1, jaw: 0.5, browAngle: 0.1, browThick: 0.95, lash: 1.2, build: 0.96, height: 0.99,
});
minjun.holdRifle(buildRifleLite());
minjun.setPose('idle');
minjun.root.visible = false;
scene.add(minjun.root);

// extra soldiers for life in the background
const extras = [];
[[-11, 11.5, 2.6, 0xf0c8ab, 'parade'], [-12.2, 11.2, 2.0, 0xe2b393, 'handsBack']].forEach(([x, z, ry, skin, pose], i) => {
  const s = new Soldier({ name: i ? '이도윤' : '최서준', rank: 'pfc', skin, eyeSize: 1.02, jaw: 0.45 });
  s.root.position.set(x, 0, z); s.root.rotation.y = ry; s.setPose(pose);
  scene.add(s.root); extras.push(s);
  world.colliders.push({ type: 'circle', x, z, r: 0.45 });
});
extras[0].lookTarget = extras[1].bones.head; extras[1].lookTarget = extras[0].bones.head;

// more soldiers for the promotion exam (hidden until chapter 3)
const squad = [['박지호', 0xf0c8ab], ['정우진', 0xe8bc9c], ['한승민', 0xf3d0b4], ['윤재현', 0xe2b393], ['강민성', 0xedc4a5], ['오세훈', 0xe9be9f]].map(([name, skin], i) => {
  const s = new Soldier({ name, rank: 'pfc', skin, eyeSize: 1 + ((i % 3) - 1) * 0.04, jaw: 0.42 + i * 0.02, build: 0.95 + (i % 2) * 0.08, browThick: 0.9 + (i % 3) * 0.15 });
  s.root.visible = false; scene.add(s.root); return s;
});
const general = new Soldier({ name: '강대한', rank: 'gen', skin: 0xdcae8e, blush: 0xc98a74, blushAmt: 0.08, lips: 0xa86a60, hair: 0x7a746c,
  stubble: true, build: 1.12, height: 1.02, eyeSize: 0.95, jaw: 0.36, browAngle: -0.06, browThick: 1.35 });
general.root.visible = false; scene.add(general.root);
const friends = [...extras, ...squad];

// ------------------------------------------------------------------ first person rifle
const vm = new THREE.Group(); // view-model root (child of camera)
camera.add(vm);
const fpRifle = buildRifle();
const sleeveMat = uniformMaterial();
const skinVM = new THREE.MeshPhysicalMaterial({ color: 0xf2cbb0, roughness: 0.55, sheen: 0.3, sheenColor: new THREE.Color(0xffd0c0) });
fpRifle.add(buildViewmodelArms(sleeveMat));
vm.add(fpRifle);
fpRifle.traverse(o => { if (o.isMesh) { o.castShadow = false; o.receiveShadow = false; } });
raycastBlock(vm);
vm.visible = false;
const HIP = new THREE.Vector3(0.105, -0.105, -0.3);
const ADS = new THREE.Vector3(0, -0.0006, -0.31);
const HIP_ROT = new THREE.Euler(0.02, 0.06, -0.05);

// muzzle flash
const flashTex = radialSprite('rgba(255,236,190,1)', 'rgba(255,120,20,0)', 128, true);
const flash = new THREE.Sprite(new THREE.SpriteMaterial({ map: flashTex, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
flash.scale.setScalar(0.16); flash.visible = false;
fpRifle.userData.muzzle.add(flash);
const flashCone = new THREE.Mesh(new THREE.ConeGeometry(0.03, 0.2, 10, 1, true), new THREE.MeshBasicMaterial({ map: flashTex, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, side: THREE.DoubleSide }));
flashCone.rotation.x = -Math.PI / 2; flashCone.position.z = -0.09; flashCone.visible = false;
fpRifle.userData.muzzle.add(flashCone);

// night: flashlight on the player's rifle/head (created now so lighting shaders compile once)
const flashlight = new THREE.SpotLight(0xfff4e0, 0, 45, 0.42, 0.55, 1.4);
flashlight.position.set(0.12, -0.08, 0); camera.add(flashlight);
flashlight.target.position.set(0.05, -0.15, -6); camera.add(flashlight.target);

// sergeant's rifle for the night (held in both hands) + its muzzle flash
const sgtRifle = buildRifleLite(); sgtRifle.visible = false;
const sgtFlash = new THREE.Sprite(new THREE.SpriteMaterial({ map: flashTex, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
sgtFlash.scale.setScalar(0.35); sgtFlash.visible = false; sgtRifle.userData.muzzle.add(sgtFlash);
const sgtFlashLight = new THREE.PointLight(0xffb060, 0, 9, 1.5); sgtRifle.userData.muzzle.add(sgtFlashLight);

// wild boars (hidden until the night mission)
const boars = [1.05, 1.0, 0.95, 1.12, 1.0, 0.92, 1.08, 0.97, 1.03, 0.9].map(k => new Boar(k));
boars.forEach(b => scene.add(b.root));
let BOAR_BOUNDS = { minX: -24, maxX: 24, minZ: -14, maxZ: 14 };
const flashLight = new THREE.PointLight(0xffb060, 0, 6, 2);
fpRifle.userData.muzzle.add(flashLight);

// ------------------------------------------------------------------ effects
const fx = [];
const dustTex = radialSprite('rgba(170,150,120,0.9)', 'rgba(150,130,100,0)', 64);
const holeTex = bulletHoleTexture();
const holeMat = new THREE.MeshBasicMaterial({ map: holeTex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4 });
function dustPuff(p, n) {
  for (let i = 0; i < 6; i++) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: dustTex, transparent: true, depthWrite: false, opacity: 0.9 }));
    s.position.copy(p); s.scale.setScalar(0.08);
    scene.add(s);
    const v = n.clone().multiplyScalar(1 + Math.random()).add(new THREE.Vector3((Math.random() - 0.5), Math.random() * 1.2, (Math.random() - 0.5)).multiplyScalar(0.8));
    fx.push({ obj: s, vel: v, life: 0.9 + Math.random() * 0.5, age: 0, grow: 0.9, kind: 'dust' });
  }
}
function ejectCasing() {
  const c = buildCasing();
  fpRifle.userData.ejector.getWorldPosition(c.position);
  c.quaternion.copy(camera.quaternion);
  scene.add(c);
  const right = new THREE.Vector3(1, 0, 0).applyQuaternion(camera.quaternion);
  const up = new THREE.Vector3(0, 1, 0);
  const back = new THREE.Vector3(0, 0, 1).applyQuaternion(camera.quaternion);
  const v = right.multiplyScalar(2.2 + Math.random()).add(up.multiplyScalar(1.6 + Math.random())).add(back.multiplyScalar(0.4));
  fx.push({ obj: c, vel: v, spin: new THREE.Vector3(Math.random() * 20, Math.random() * 20, Math.random() * 20), life: 6, age: 0, kind: 'casing' });
  audio.casing();
}
function updateFx(dt) {
  for (let i = fx.length - 1; i >= 0; i--) {
    const f = fx[i]; f.age += dt;
    if (f.kind === 'dust') {
      f.obj.position.addScaledVector(f.vel, dt); f.vel.multiplyScalar(Math.exp(-dt * 3)); f.vel.y -= dt * 0.3;
      f.obj.scale.setScalar(0.08 + f.age * f.grow); f.obj.material.opacity = 0.75 * (1 - f.age / f.life);
    } else if (f.kind === 'casing') {
      f.vel.y -= 9.8 * dt; f.obj.position.addScaledVector(f.vel, dt);
      f.obj.rotation.x += f.spin.x * dt; f.obj.rotation.y += f.spin.y * dt;
      if (f.obj.position.y < 0.006) { f.obj.position.y = 0.006; f.vel.y *= -0.3; f.vel.x *= 0.5; f.vel.z *= 0.5; f.spin.multiplyScalar(0.5); f.obj.rotation.x = Math.PI / 2; }
    }
    if (f.age > f.life) { scene.remove(f.obj); fx.splice(i, 1); }
  }
}

// ------------------------------------------------------------------ input
const keys = {};
let mouseDX = 0, mouseDY = 0;
let pointerLocked = false, lockFailed = false;
addEventListener('keydown', e => {
  keys[e.code] = true;
  if (e.code === 'Space' || e.code === 'Enter') { e.preventDefault(); if (state.mode === 'pushup') doPushup(); else advance(); }
  if (state.melee && state.mode === 'play') { if (e.code === 'KeyE' || e.code === 'KeyR' || e.code === 'Digit3') kick('spin'); if (e.code === 'Digit1') kick('front'); if (e.code === 'Digit2') kick('round'); return; }
  if (e.code === 'KeyR' && state.mode === 'play') startReload();
});
addEventListener('keyup', e => { keys[e.code] = false; });
document.addEventListener('mousemove', e => {
  if (pointerLocked || (lockFailed && state.mode === 'play')) { mouseDX += e.movementX; mouseDY += e.movementY; }
});
document.addEventListener('contextmenu', e => e.preventDefault());
let adsHeld = false;
document.addEventListener('mousedown', e => {
  if (!state.started || isTouch) return;
  if (state.mode === 'cine') { if (e.button === 0) advance(); return; }
  if (state.mode === 'pushup') { if (e.button === 0) doPushup(); return; }
  if (state.mode === 'play') {
    if (!pointerLocked && !lockFailed) { requestLock(); return; }
    if (state.melee) { if (e.button === 0) kick('front'); if (e.button === 2) kick('round'); return; }
    if (e.button === 0) input.primary = true;
    if (e.button === 2) input.secondary = true;
    if (veh.on) return;
    if (e.button === 0) fire();
    if (e.button === 2) adsHeld = true;
  }
});
document.addEventListener('mouseup', e => { if (e.button === 0) input.primary = false; if (e.button === 2) { adsHeld = false; input.secondary = false; } });
addEventListener('blur', () => { input.primary = input.secondary = false; });
document.addEventListener('pointerlockchange', () => {
  pointerLocked = document.pointerLockElement === renderer.domElement;
  $('paused').classList.toggle('hidden', pointerLocked || lockFailed || state.mode !== 'play');
});
document.addEventListener('pointerlockerror', () => { lockFailed = true; $('paused').classList.add('hidden'); });
$('paused').addEventListener('click', () => requestLock());
function requestLock() {
  try {
    const p = renderer.domElement.requestPointerLock();
    if (p && p.catch) p.catch(() => { lockFailed = true; });
  } catch (e) { lockFailed = true; }
}

// ------------------------------------------------------------------ touch controls
const touch = { move: { active: false, x: 0, y: 0, id: null, cx: 0, cy: 0 }, look: { id: null, x: 0, y: 0 } };
function setupTouch() {
  const stick = $('stick'), knob = $('knob'), R = 56;
  const opt = { passive: false };
  stick.addEventListener('touchstart', e => {
    e.preventDefault();
    const t = e.changedTouches[0], r = stick.getBoundingClientRect();
    Object.assign(touch.move, { active: true, id: t.identifier, cx: r.left + r.width / 2, cy: r.top + r.height / 2 });
    moveStick(t);
  }, opt);
  const moveStick = t => {
    let dx = t.clientX - touch.move.cx, dy = t.clientY - touch.move.cy;
    const d = Math.hypot(dx, dy); if (d > R) { dx *= R / d; dy *= R / d; }
    touch.move.x = dx / R; touch.move.y = -dy / R;
    knob.style.transform = `translate(${dx}px, ${dy}px)`;
  };
  const endStick = () => { Object.assign(touch.move, { active: false, x: 0, y: 0, id: null }); knob.style.transform = ''; };
  // look: drag anywhere that is not a control
  const app = $('app');
  app.addEventListener('touchstart', e => {
    e.preventDefault();
    if (state.mode === 'cine') { advance(); return; }
    if (state.mode === 'pushup') { doPushup(); return; }
    const t = e.changedTouches[0];
    if (touch.look.id === null) Object.assign(touch.look, { id: t.identifier, x: t.clientX, y: t.clientY });
  }, opt);
  document.addEventListener('touchmove', e => {
    for (const t of e.changedTouches) {
      if (t.identifier === touch.move.id) moveStick(t);
      else if (t.identifier === touch.look.id) {
        if (state.mode === 'play') { mouseDX += (t.clientX - touch.look.x) * 1.6; mouseDY += (t.clientY - touch.look.y) * 1.6; }
        touch.look.x = t.clientX; touch.look.y = t.clientY;
      }
    }
    e.preventDefault();
  }, opt);
  const end = e => {
    for (const t of e.changedTouches) {
      if (t.identifier === touch.move.id) endStick();
      if (t.identifier === touch.look.id) touch.look.id = null;
    }
  };
  document.addEventListener('touchend', end); document.addEventListener('touchcancel', end);
  // buttons
  const btn = (id, fn) => $(id).addEventListener('touchstart', e => { e.preventDefault(); e.stopPropagation(); fn(); }, opt);
  btn('btnFire', () => { if (state.mode === 'play') { if (state.melee) kick('front'); else { input.primary = true; if (!veh.on) fire(); } } else if (state.mode === 'pushup') doPushup(); });
  btn('btnAim', () => { if (state.melee) { kick('round'); return; } if (veh.on) { input.secondary = true; return; } adsHeld = !adsHeld; $('btnAim').classList.toggle('on', adsHeld); });
  for (const [id, k] of [['btnFire', 'primary'], ['btnAim', 'secondary']]) for (const ev of ['touchend', 'touchcancel']) $(id).addEventListener(ev, e => { e.preventDefault(); input[k] = false; }, opt);
  btn('btnReload', () => { if (state.mode === 'play') { if (state.melee) kick('spin'); else startReload(); } });
  // dialogue box / overlays: tap to advance
  for (const id of ['dialog', 'caption', 'bars']) $(id).addEventListener('touchstart', e => { e.preventDefault(); advance(); }, opt);
  $('touch').classList.remove('hidden');
}
async function goFullscreen() {
  try { await document.documentElement.requestFullscreen?.({ navigationUI: 'hide' }); } catch (e) { /* not allowed in this frame */ }
  try { await screen.orientation?.lock?.('landscape'); } catch (e) { /* not supported */ }
}

// ------------------------------------------------------------------ game state
const state = {
  started: false, mode: 'title', // title | cine | play | end
  pos: LAYOUT.spawn.clone(), yaw: 0, pitch: 0, vel: new THREE.Vector3(),
  bob: 0, stepT: 0, ads: 0, recoil: 0, recoilRot: 0, swayX: 0, swayY: 0,
  ammo: 30, reserve: 90, reloading: 0, cooldown: 0,
  targets: null, hits: 0, objective: null, marker: null, shooting: false, hp: 100, shake: 0, downed: false,
};

// ------------------------------------------------------------------ cinematic helpers
const cam = { tween: null };
const ease = t => t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
const easeOut = t => 1 - Math.pow(1 - t, 3);
function v3(a) { return a.isVector3 ? a.clone() : new THREE.Vector3(...a); }
function shot({ from, to, lookFrom, lookTo, dur = 3, fov, easing = ease, hold = false }) {
  to = to || from; lookTo = lookTo || lookFrom;
  const tw = { from: v3(from), to: v3(to), lf: v3(lookFrom), lt: v3(lookTo), dur, t: 0, easing, fov0: camera.fov, fov1: fov ?? camera.fov };
  cam.tween = tw;
  applyTween(tw, 0);
  return new Promise(res => { tw.done = res; if (dur <= 0) { applyTween(tw, 1); res(); } });
}
const _look = new THREE.Vector3();
function applyTween(tw, u) {
  const e = tw.easing(Math.min(1, u));
  camera.position.lerpVectors(tw.from, tw.to, e);
  _look.lerpVectors(tw.lf, tw.lt, e);
  camera.lookAt(_look);
  camera.fov = tw.fov0 + (tw.fov1 - tw.fov0) * e; camera.updateProjectionMatrix();
}
function updateCam(dt) {
  const tw = cam.tween; if (!tw) return;
  tw.t += dt; applyTween(tw, tw.t / tw.dur);
  if (tw.t >= tw.dur && tw.done) { const d = tw.done; tw.done = null; d(); }
}
const wait = s => new Promise(r => setTimeout(r, s * 1000));
// generic property tweens + a per-frame cinematic hook (used by the wake-up scene)
const anims = [];
let cineFx = null;
function animate(obj, key, to, dur, easing = ease) {
  return new Promise(res => anims.push({ obj, key, from: obj[key], to, dur, t: 0, easing, res }));
}
function updateAnims(dt) {
  for (let i = anims.length - 1; i >= 0; i--) {
    const a = anims[i]; a.t += dt; const u = Math.min(1, a.t / a.dur);
    a.obj[a.key] = a.from + (a.to - a.from) * a.easing(u);
    if (u >= 1) { anims.splice(i, 1); a.res(); }
  }
  if (cineFx) cineFx(dt);
}
function setCine(on) {
  document.body.classList.toggle('cine', on);
  state.mode = on ? 'cine' : 'play';
  vm.visible = !on && !state.melee;
  kickVM.visible = !on && !!state.melee;
  faceFill.intensity = on ? 0.55 : 0;
  if (state.night) flashlight.intensity = on ? 2.5 : 20; // close-ups would blow out under the torch
  minjun.root.visible = on;
  if (on) { adsHeld = false; cam.tween = null; } else { cam.tween = null; }
  $('paused').classList.add('hidden');
}
function fade(to, dur = 1) {
  const f = $('fade'); f.style.transition = `opacity ${dur}s ease`; f.style.opacity = to;
  return wait(dur);
}
async function caption(text, hold = 2.8) {
  const c = $('caption'); c.textContent = text; c.classList.remove('hidden', 'out');
  void c.offsetWidth; c.style.animation = 'none'; void c.offsetWidth; c.style.animation = '';
  await wait(hold);
  c.classList.add('out'); await wait(0.8); c.classList.add('hidden');
}

// dialogue with typewriter & lip-sync
let dlg = null;
function say(who, text, { speaker = null, smile = 0 } = {}) {
  const box = $('dialog'), nm = $('dlgName'), tx = $('dlgText');
  box.classList.remove('hidden', 'narr');
  nm.className = 'name' + (who === 'player' ? ' player' : '');
  nm.textContent = who === 'player' ? `${RANKS[minjun.p.rank][0]} 김민준` : who === 'sergeant' ? '상사 박태훈' : who === 'general' ? '원수 강대한' : who === 'squad' ? '전원' : (who && who !== 'narr' ? who : '');
  if (!who || who === 'narr') { box.classList.add('narr'); nm.className = 'name narr'; }
  tx.textContent = '';
  if (speaker) speaker.smile = smile;
  return new Promise(res => {
    dlg = { text, i: 0, t: 0, speaker, done: false, res };
  });
}
function updateDialog(dt) {
  if (!dlg || dlg.done) return;
  dlg.t += dt;
  while (dlg.t > 0.045 && dlg.i < dlg.text.length) {
    dlg.t -= 0.045; dlg.i++;
    const ch = dlg.text[dlg.i - 1];
    if (dlg.speaker && /[가-힣a-zA-Z]/.test(ch)) dlg.speaker.say();
    $('dlgText').textContent = dlg.text.slice(0, dlg.i);
  }
  if (dlg.i >= dlg.text.length) dlg.typed = true;
}
function advance() {
  if (!dlg) return;
  if (!dlg.typed) { dlg.i = dlg.text.length; $('dlgText').textContent = dlg.text; dlg.typed = true; return; }
  const r = dlg.res; dlg.done = true; dlg = null;
  $('dialog').classList.add('hidden');
  audio.blip();
  r();
}

// camera framing helpers
function headPos(s, dy = 0) { const p = new THREE.Vector3(); s.bones.head.getWorldPosition(p); p.y += 0.04 + dy; return p; }
function facing(s) { const a = s.root.rotation.y; return new THREE.Vector3(Math.sin(a), 0, Math.cos(a)); }
function frontCam(s, dist = 1.1, side = 0.35, up = 0.02) {
  const h = headPos(s); const f = facing(s); const r = new THREE.Vector3(f.z, 0, -f.x);
  return h.clone().addScaledVector(f, dist).addScaledVector(r, side).add(new THREE.Vector3(0, up, 0));
}
function faceToward(s, p) { s.root.rotation.y = Math.atan2(p.x - s.root.position.x, p.z - s.root.position.z); }
function eyeFromState() { return new THREE.Vector3(state.pos.x, 1.62, state.pos.z); }
function fpLookPoint() {
  const d = new THREE.Vector3(0, 0, -1).applyEuler(new THREE.Euler(state.pitch, state.yaw, 0, 'YXZ'));
  return eyeFromState().add(d.multiplyScalar(10));
}

// walk a soldier along a straight line (cinematic)
function walkTo(s, target, speed = 1.3) {
  return new Promise(res => { s.walk = { target: target.clone(), speed, res }; faceToward(s, target); });
}
function updateWalk(s, dt) {
  const w = s.walk;
  if (!w) { s.walkSpeed += (0 - s.walkSpeed) * Math.min(1, dt * 6); return; }
  const d = w.target.clone().sub(s.root.position); d.y = 0;
  const dist = d.length();
  if (dist < 0.05) { s.walk = null; w.res(); return; }
  s.walkSpeed += (w.speed / 1.4 - s.walkSpeed) * Math.min(1, dt * 5);
  s.root.position.addScaledVector(d.normalize(), Math.min(dist, w.speed * dt));
}

// ------------------------------------------------------------------ objectives / HUD
function setObjective(text) {
  state.objective = text;
  $('objective').classList.toggle('hidden', !text);
  $('objText').textContent = text || '';
}
let hintTimer = null;
function hint(html, secs = 0) {
  const h = $('hint'); h.innerHTML = html; h.classList.remove('hidden');
  clearTimeout(hintTimer);
  if (secs) hintTimer = setTimeout(() => h.classList.add('hidden'), secs * 1000);
}
function hideHint() { $('hint').classList.add('hidden'); }
function updateHUD() {
  if (!veh.on) { $('ammoNow').textContent = state.ammo; $('ammoRes').textContent = state.reserve; }
  $('hpFill').style.width = Math.max(0, state.hp) + '%';
  $('crosshair').classList.toggle('ads', state.ads > 0.5);
  const mk = $('marker');
  if (state.marker && state.mode === 'play') {
    const p = state.marker.clone().project(camera);
    const behind = p.z > 1;
    if (!behind) {
      mk.classList.remove('hidden');
      mk.style.left = ((p.x * 0.5 + 0.5) * innerWidth) + 'px';
      mk.style.top = ((-p.y * 0.5 + 0.5) * innerHeight) + 'px';
      const d = state.marker.distanceTo(camera.position);
      $('markerDist').textContent = Math.max(0, d - 0.5).toFixed(0) + 'm';
    } else mk.classList.add('hidden');
  } else mk.classList.add('hidden');
}

// ------------------------------------------------------------------ player movement (FP)
function collide(p) {
  const B = state.bounds || LAYOUT.bounds;
  p.x = THREE.MathUtils.clamp(p.x, B.minX, B.maxX);
  p.z = THREE.MathUtils.clamp(p.z, B.minZ, B.maxZ);
  const r = 0.35;
  const circles = [...world.colliders]; if (sergeant.root.visible) circles.push({ type: 'circle', x: sergeant.root.position.x, z: sergeant.root.position.z, r: 0.45 });
  for (const n of friends) if (n.root.visible && !n.walk) circles.push({ type: 'circle', x: n.root.position.x, z: n.root.position.z, r: 0.4 });
  if (general.root.visible) circles.push({ type: 'circle', x: general.root.position.x, z: general.root.position.z, r: 0.45 });
  for (const c of circles) {
    if (c.type === 'circle') {
      const dx = p.x - c.x, dz = p.z - c.z, d = Math.hypot(dx, dz), m = c.r + r;
      if (d < m && d > 1e-4) { p.x = c.x + dx / d * m; p.z = c.z + dz / d * m; }
    } else {
      if (p.x > c.minX - r && p.x < c.maxX + r && p.z > c.minZ - r && p.z < c.maxZ + r) {
        const pen = [p.x - (c.minX - r), (c.maxX + r) - p.x, p.z - (c.minZ - r), (c.maxZ + r) - p.z];
        const i = pen.indexOf(Math.min(...pen));
        if (i === 0) p.x = c.minX - r; else if (i === 1) p.x = c.maxX + r; else if (i === 2) p.z = c.minZ - r; else p.z = c.maxZ + r;
      }
    }
  }
}
function updatePlayer(dt) {
  const sens = 0.0022 * (1 - state.ads * 0.45);
  state.yaw -= mouseDX * sens; state.pitch -= mouseDY * sens;
  state.swayX += mouseDX * 0.00004; state.swayY += mouseDY * 0.00004;
  mouseDX = mouseDY = 0;
  state.pitch = THREE.MathUtils.clamp(state.pitch, -1.45, 1.45);
  const fwd = new THREE.Vector3(-Math.sin(state.yaw), 0, -Math.cos(state.yaw));
  const right = new THREE.Vector3(-fwd.z, 0, fwd.x);
  const wish = new THREE.Vector3();
  if (keys.KeyW || keys.ArrowUp) wish.add(fwd);
  if (keys.KeyS || keys.ArrowDown) wish.sub(fwd);
  if (keys.KeyD || keys.ArrowRight) wish.add(right);
  if (keys.KeyA || keys.ArrowLeft) wish.sub(right);
  // virtual joystick (y up = forward)
  if (touch.move.active) wish.addScaledVector(fwd, touch.move.y).addScaledVector(right, touch.move.x);
  const running = keys.ShiftLeft || keys.ShiftRight || (touch.move.active && Math.hypot(touch.move.x, touch.move.y) > 0.92);
  const speed = (running ? 5.6 : 3.4) * (1 - state.ads * 0.5);
  const wl = wish.length();
  if (wl > 0) wish.multiplyScalar(speed / (touch.move.active ? Math.max(1, wl) : wl)); // joystick keeps analog speed
  state.vel.lerp(wish, 1 - Math.exp(-dt * 10));
  state.pos.addScaledVector(state.vel, dt);
  collide(state.pos);
  const sp = state.vel.length();
  state.bob += dt * sp * 2.2;
  if (sp > 0.5) { state.stepT -= dt * sp; if (state.stepT <= 0) { audio.step(); state.stepT = 1.9; } }
  const bobY = Math.sin(state.bob * 2) * 0.035 * Math.min(1, sp / 3) * (1 - state.ads * 0.8);
  camera.position.set(state.pos.x, 1.62 + bobY, state.pos.z);
  if (state.shake > 0.001) { camera.position.x += (Math.random() - 0.5) * state.shake * 0.12; camera.position.y += (Math.random() - 0.5) * state.shake * 0.12; state.shake *= Math.exp(-dt * 6); }
  camera.rotation.set(state.pitch + state.recoilRot, state.yaw + spar.spin, Math.sin(state.bob) * 0.004 * Math.min(1, sp / 3));
  // ADS
  const want = adsHeld && !state.reloading ? 1 : 0;
  state.ads += (want - state.ads) * (1 - Math.exp(-dt * 14));
  const fov = 70 - state.ads * 20;
  if (Math.abs(camera.fov - fov) > 0.01) { camera.fov = fov; camera.updateProjectionMatrix(); }
  // recoil recovery
  state.recoil *= Math.exp(-dt * 12);
  state.recoilRot *= Math.exp(-dt * 7);
  state.swayX *= Math.exp(-dt * 8); state.swayY *= Math.exp(-dt * 8);
  state.cooldown -= dt;
  if (war.active && !war.down) {
    if (input.primary && state.cooldown <= 0 && !state.reloading && state.ammo > 0) fire();
    if (state.ammo === 0 && state.reserve > 0 && !state.reloading) startReload();
  }
  // view-model placement
  const p = HIP.clone().lerp(ADS, state.ads);
  const bobK = Math.min(1, sp / 3) * (1 - state.ads * 0.85);
  p.x += Math.sin(state.bob) * 0.012 * bobK - state.swayX;
  p.y += Math.abs(Math.cos(state.bob)) * 0.01 * bobK + state.swayY + Math.sin(performance.now() / 900) * 0.0018 * (1 - state.ads);
  p.z += state.recoil * 0.06;
  vm.position.copy(p);
  const hk = 1 - state.ads;
  vm.rotation.set(HIP_ROT.x * hk + state.recoil * 0.12 + state.swayY * 2, HIP_ROT.y * hk + state.swayX * 2, HIP_ROT.z * hk + Math.sin(state.bob) * 0.01 * bobK);
  // reload animation
  const mag = fpRifle.userData.mag;
  if (state.reloading > 0) {
    state.reloading -= dt;
    const u = 1 - state.reloading / 1.9;
    const tilt = Math.sin(Math.min(1, u) * Math.PI);
    vm.rotation.z += tilt * 0.45; vm.rotation.x += tilt * 0.15; vm.position.y -= tilt * 0.03;
    if (u < 0.3) mag.position.set(0, -u / 0.3 * 0.25, 0);
    else if (u < 0.55) mag.position.set(0, -0.6, 0);
    else if (u < 0.75) mag.position.set(0, -0.25 * (1 - (u - 0.55) / 0.2), 0);
    else mag.position.set(0, 0, 0);
    const ch = fpRifle.userData.chargingHandle;
    ch.position.z = (u > 0.8 && u < 0.92) ? 0.07 : 0.0;
    if (state.reloading <= 0) { state.reloading = 0; const n = Math.min(30 - state.ammo, state.reserve); state.ammo += n; state.reserve -= n; mag.position.set(0, 0, 0); }
  }
}

// ------------------------------------------------------------------ shooting
const ray = new THREE.Raycaster();
function fire() {
  if (state.reloading || state.cooldown > 0 || !vm.visible) return;
  if (state.ammo <= 0) { audio.click(); hint(isTouch ? '탄창이 비었다! <b>재장전</b> 버튼' : '탄창이 비었다! <kbd>R</kbd> 재장전', 2.5); return; }
  state.ammo--; state.cooldown = 0.11;
  audio.gunshot();
  state.recoil = 1; state.recoilRot += 0.018 * (1 - state.ads * 0.4);
  state.pitch += 0.006;
  // flash
  flash.visible = flashCone.visible = true; flash.material.rotation = Math.random() * 6; flash.scale.setScalar(0.12 + Math.random() * 0.08);
  flashLight.intensity = 6;
  setTimeout(() => { flash.visible = flashCone.visible = false; flashLight.intensity = 0; }, 45);
  ejectCasing();
  // trigger
  // hitscan
  const spread = 0.012 * (1 - state.ads) + 0.0015;
  const dir = new THREE.Vector3((Math.random() - 0.5) * spread, (Math.random() - 0.5) * spread, -1).normalize().applyQuaternion(camera.quaternion);
  const origin = new THREE.Vector3(); camera.getWorldPosition(origin);
  ray.set(origin, dir); ray.far = 400; ray.camera = camera;
  const hits = ray.intersectObjects(scene.children, true).filter(h => !h.object.isSprite && visibleChain(h.object));
  if (!hits.length) return;
  const h = hits[0];
  if (h.object.userData.gate) { hitGate(h.object.userData.gate, h); return; }
  if (h.object.userData.trooper) { hitTrooper(h.object.userData.trooper, !!h.object.userData.head); return; }
  const boar = h.object.userData.boar;
  if (boar) {
    if (boar.state === 'dead') return;
    const killed = boar.damage(h.object.userData.boarHead ? 2 : 1);
    $('hitmark').classList.remove('on'); void $('hitmark').offsetWidth; $('hitmark').classList.add('on');
    audio.hit();
    if (killed) { audio.squeal(0.5); audio.targetFall(); state.onBoarKill && state.onBoarKill(boar); }
    else if (Math.random() < 0.35) audio.squeal(0.25);
    return;
  }
  const ti = h.object.userData.targetIndex;
  if (ti !== undefined) {
    const tg = world.targets[ti];
    const hole = new THREE.Mesh(new THREE.PlaneGeometry(0.035, 0.035), holeMat);
    hole.position.copy(h.object.worldToLocal(h.point.clone())); hole.position.z = 0.0125;
    h.object.add(hole);
    $('hitmark').classList.remove('on'); void $('hitmark').offsetWidth; $('hitmark').classList.add('on');
    audio.hit();
    if (state.timed?.active) {
      if (tg.up && !tg.down) { tg.down = true; tg.up = false; tg.targetAngle = -Math.PI / 2; setTimeout(() => audio.targetFall(), 120); state.timed.hits++; }
      return;
    }
    if (state.shooting && tg.up && !tg.down && state.targets.includes(tg)) {
      tg.down = true; tg.targetAngle = -Math.PI / 2;
      setTimeout(() => audio.targetFall(), 120);
      state.hits++;
      const total = state.targets.length;
      setObjective(`과녁 맞히기 (${state.hits}/${total})`);
      if (state.hits >= total) onRangeComplete();
      else {
        // keep the range busy: raise a hidden target to replace the fallen one
        const hidden = state.targets.filter(t => !t.up);
        if (hidden.length) {
          const nt = hidden[Math.floor(Math.random() * hidden.length)]; nt.up = true;
          setTimeout(() => { nt.targetAngle = 0; audio.targetFall(); }, 700);
        }
      }
    }
  } else {
    const n = h.face ? h.face.normal.clone().transformDirection(h.object.matrixWorld) : new THREE.Vector3(0, 1, 0);
    dustPuff(h.point.clone().addScaledVector(n, 0.02), n);
  }
}
function visibleChain(o) { while (o) { if (!o.visible) return false; o = o.parent; } return true; }
function startReload() {
  if (state.reloading || state.ammo >= 30 || state.reserve <= 0) return;
  state.reloading = 1.9; audio.reload(); hideHint();
}

// ------------------------------------------------------------------ story

// 0. Reveille: Minjun wakes up in his bunk and gets out of bed
async function wakeUp(opts = {}) {
  const O = Object.assign({ call: '「 기상! 기상! 전원 기상! 」', whistle: false, lines: ['아침이다.', '나는 이등병, 이름은 김민준이다.'] }, opts);
  const RM = world.room, W = RM.toWorld, B = RM.bed;
  const hipH = 0.98 * minjun.p.height;
  const sun0 = world.sun.intensity, hemi0 = world.hemi.intensity, env0 = scene.environmentIntensity;
  world.sun.intensity = 1.1; world.hemi.intensity = 0.16; scene.environmentIntensity = 0.18; // indoor, before the lights
  RM.lightsOn(false);
  minjun.setGear(false); minjun.eyesShut = true; minjun.lookTarget = null; minjun.setPose('idle');
  const blanket = B.blanket;
  blanket.position.set(0, B.top + 0.09, 0.25); blanket.scale.set(1, 1, 1);
  blanket.children.forEach(c => { if (c.position.y < 0.1) { c.scale.y = 1.25; c.position.y = 0.06; } });
  if (!blanket.userData.end) { // close the foot end so the boots never show
    const end = blanket.children[0].clone(); end.scale.set(1, 1, 1); end.geometry = new THREE.BoxGeometry(0.96, 0.22, 0.03);
    end.position.set(0, 0.07, 0.72); blanket.add(end); blanket.userData.end = end;
  }
  // wake.s: sit up, wake.t: swing legs off the bed, wake.u: stand up
  const wake = { s: 0, t: 0, u: 0 };
  const base = W(B.x, B.top + 0.12, B.z - 0.05);
  const off = new THREE.Vector3();
  const clamp01 = x => Math.min(1, Math.max(0, x));
  cineFx = () => {
    const { s, t, u } = wake;
    const r = minjun.root;
    r.rotation.set(-Math.PI / 2 * (1 - s), Math.PI / 2 * t, 0);
    const H = base.clone();
    H.x += 0.3 * t + 0.32 * u;
    H.y += -0.05 * t * (1 - u) + (W(0, 0, 0).y + hipH - base.y) * u;
    off.set(0, hipH, 0).applyEuler(r.rotation);
    r.position.copy(H).sub(off);
    const sitBend = -Math.PI / 2 * s * (1 - u);
    const knee = Math.PI / 2 * clamp01((t - 0.35) / 0.65) * (1 - u);
    const lean = 0.42 * Math.sin(Math.PI * u) + 0.25 * Math.sin(Math.PI * s) * (1 - t);
    minjun.override = {
      thighL: [sitBend, 0, -0.04 * t], thighR: [sitBend, 0, 0.04 * t],
      kneeL: [knee, 0, 0], kneeR: [knee, 0, 0],
      ankleL: [1.1 * (1 - s) - knee * 0.15, 0, 0], ankleR: [1.1 * (1 - s) - knee * 0.15, 0, 0],
      spine: [lean, 0, 0],
      shoulderL: [-0.5 * Math.sin(Math.PI * s) * (1 - t), 0, -0.12], shoulderR: [-0.5 * Math.sin(Math.PI * s) * (1 - t), 0, 0.12],
    };
  };
  cineFx();

  // black screen: bugle call
  const tuneLen = O.whistle ? (audio.whistle(0.8, 3), 3.2) : (audio.reveille() || 4);
  caption('06:00', 2.2);
  await wait(1.2);
  shot({ from: W(3.4, 1.75, -0.9), to: W(3.1, 1.55, -1.5), lookFrom: W(1.6, 0.55, -3.2), lookTo: W(1.5, 0.6, -3.4), dur: 6, fov: 46 });
  await fade(0, 2.0);
  await wait(Math.max(0.3, tuneLen - 3.6));
  await caption(O.call, 2.0);
  // lights flicker on
  audio.lightSwitch();
  RM.lightsOn(true); await wait(0.08); RM.lightsOn(false); await wait(0.12); RM.lightsOn(true);
  world.hemi.intensity = 0.32; scene.environmentIntensity = 0.32;

  // close-up: eyes open, groggy blinks
  const hp = headPos(minjun);
  shot({ from: hp.clone().add(new THREE.Vector3(0.55, 0.42, 0.25)), to: hp.clone().add(new THREE.Vector3(0.45, 0.36, 0.2)), lookFrom: hp, lookTo: hp, dur: 3.4, fov: 34 });
  await wait(1.0);
  minjun.eyesShut = false; await wait(0.5);
  minjun.eyesShut = true; await wait(0.35);
  minjun.eyesShut = false; await wait(0.9);

  // sit up, blanket slides down
  shot({ from: W(3.35, 1.25, -1.7), to: W(3.25, 1.3, -2.1), lookFrom: W(1.6, 0.75, -3.0), lookTo: W(1.7, 0.95, -3.1), dur: 4.5, fov: 44 });
  animate(blanket.position, 'z', 0.55, 1.6); animate(blanket.scale, 'z', 0.62, 1.6);
  await animate(wake, 's', 1, 1.7);
  // yawn + stretch
  minjun.playGesture('stretch', 2.4);
  const yawn = setInterval(() => { minjun.talk = 1.2; }, 60);
  minjun.eyesShut = true;
  if (O.lines[0]) caption(O.lines[0], 2.4);
  await wait(1.6); clearInterval(yawn); minjun.eyesShut = false;
  await wait(1.0);

  // swing legs off the bed, fold the blanket back
  animate(blanket.position, 'z', 0.78, 1.0); animate(blanket.scale, 'z', 0.32, 1.0); animate(blanket.position, 'y', B.top + 0.06, 1.0);
  shot({ from: W(3.6, 1.45, -3.4), to: W(3.5, 1.5, -3.0), lookFrom: W(2.0, 0.7, -3.1), lookTo: W(2.2, 1.2, -3.1), dur: 3.6, fov: 44 });
  await animate(wake, 't', 1, 1.4);
  await wait(0.3);
  // stand up and look toward the window
  shot({ from: W(3.75, 1.5, -1.2), to: W(3.7, 1.6, -1.5), lookFrom: W(2.2, 0.9, -3.1), lookTo: W(2.3, 1.35, -3.0), dur: 3.5, fov: 46 });
  await animate(wake, 'u', 1, 1.3);
  cineFx = null; minjun.override = null;
  minjun.lookTarget = W(4, 1.8, -2.4);
  if (O.lines[1]) caption(O.lines[1], 2.8);
  await wait(2.4);
  await fade(1, 0.9);
  await wait(0.6);
  // restore outdoor lighting & gear for the next scene
  RM.lightsOn(false);
  world.sun.intensity = sun0; world.hemi.intensity = hemi0; scene.environmentIntensity = env0;
  minjun.setGear(true); minjun.root.rotation.set(0, Math.PI, 0); minjun.lookTarget = null;
}
async function story(from = null) {
  const S = LAYOUT;
  setCine(true);
  sergeant.lookTarget = camera;
  minjun.root.position.set(0, 0, S.barracksZ - 0.4);
  minjun.root.rotation.y = Math.PI;
  minjun.setPose('idle');
  if (/[?&]night\b/.test(location.search)) from = 'night'; // debug: jump to the night mission
  if (/[?&]day3\b/.test(location.search)) from = 'day3'; // debug: jump to the promotion exam
  if (/[?&]tkd\b/.test(location.search)) from = 'tkd'; // debug: jump to taekwondo
  { const m = location.search.match(/[?&]ch=(\w+)/); if (m && CHAPTERS[m[1]]) from = m[1]; } // debug: ?ch=war3 etc.
  if (from && from !== 'walk' && from !== 'range') { await runCampaign(from); return; }
  if (!from) {
  await wakeUp();
  minjun.root.position.set(0, 0, S.barracksZ - 0.4);

  // 1. Morning — flag & sky
  shot({ from: [-2.6, 1.3, 1.5], to: [-3.6, 2.4, 1.2], lookFrom: [-7.2, 9.6, 6], lookTo: [-7.4, 8.4, 6.2], dur: 7.5, fov: 55 });
  await fade(0, 2.0);
  await wait(2.2);
  // 2. Barracks door — Minjun steps out
  shot({ from: [3.4, 1.45, 8.2], to: [2.4, 1.55, 9.3], lookFrom: [0, 1.4, 13.5], lookTo: [0, 1.5, 11.2], dur: 7, fov: 45 });
  minjun.lookTarget = null;
  await walkTo(minjun, new THREE.Vector3(0, 0, 11), 1.2);
  minjun.lookTarget = new THREE.Vector3(6, 3, -10);
  await minjun.playGesture('stretch', 2.2);

  // 3. Sergeant calls
  faceToward(sergeant, minjun.root.position);
  sergeant.setPose('idle');
  shot({ from: frontCam(sergeant, 2.6, 0.9, 0.05), to: frontCam(sergeant, 1.25, 0.32, 0.0), lookFrom: headPos(sergeant, -0.25), lookTo: headPos(sergeant, -0.04), dur: 3.2, fov: 35 });
  sergeant.playGesture('beckon', 2.6);
  await say('sergeant', '야, 김민준! 잠깐 와 봐.', { speaker: sergeant, smile: 0.3 });

  // 4. Minjun replies
  faceToward(minjun, sergeant.root.position);
  minjun.lookTarget = headPos(sergeant);
  shot({ from: frontCam(minjun, 1.5, -0.45, 0.02), to: frontCam(minjun, 1.15, -0.3, 0.0), lookFrom: headPos(minjun, -0.08), lookTo: headPos(minjun, -0.04), dur: 2.5, fov: 35 });
  minjun.playGesture('raiseHand', 1.8);
  await say('player', '네, 갈게요!', { speaker: minjun, smile: 0.6 });

  // 5. Blend into first person
  state.pos.set(minjun.root.position.x, 0, minjun.root.position.z);
  const toSgt = sergeant.root.position.clone().sub(state.pos);
  state.yaw = Math.atan2(-toSgt.x, -toSgt.z); state.pitch = -0.02;
  await shot({ from: camera.position.clone(), to: eyeFromState(), lookFrom: headPos(minjun), lookTo: fpLookPoint(), dur: 1.4, fov: 70 });
  setCine(false);
  sergeant.setPose('handsBack');
  sergeant.lookTarget = camera;
  if (!isTouch && !pointerLocked && !lockFailed) $('paused').classList.remove('hidden');
  } else if (from === 'walk') {
    // continue: standing outside the barracks, the sergeant has just called
    state.pos.set(0, 0, 11);
    const toSgt = sergeant.root.position.clone().sub(state.pos);
    state.yaw = Math.atan2(-toSgt.x, -toSgt.z); state.pitch = -0.02;
    camera.position.copy(eyeFromState()); camera.lookAt(fpLookPoint()); camera.fov = 70; camera.updateProjectionMatrix();
    setCine(false); sergeant.setPose('handsBack'); sergeant.lookTarget = camera;
    await fade(0, 1.0);
  }
  if (from !== 'range') {
  // ---- Gameplay: go to the sergeant
  saveCheckpoint('walk');
  setObjective('상사님에게 가기');
  state.marker = headPos(sergeant, 0.45);
  hint(isTouch ? '왼쪽 조이스틱으로 이동 (끝까지 밀면 달리기) · 오른쪽 화면을 밀어서 둘러보기' : '<kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> 이동 · <kbd>Shift</kbd> 달리기 · 마우스로 둘러보기', 7);
  await until(() => Math.hypot(state.pos.x - sergeant.root.position.x, state.pos.z - sergeant.root.position.z) < 2.4);
  state.marker = null; setObjective(null); hideHint();

  // 6. Conversation at the range
  setCine(true);
  const sp = sergeant.root.position;
  const dirTo = state.pos.clone().sub(sp).setY(0).normalize();
  minjun.root.position.copy(sp).addScaledVector(dirTo, 1.45);
  faceToward(minjun, sp); faceToward(sergeant, minjun.root.position);
  minjun.lookTarget = headPos(sergeant); sergeant.lookTarget = minjun.bones.head;
  minjun.setPose('idle');
  // side two-shot for the salute
  const mid = sp.clone().lerp(minjun.root.position, 0.5);
  const side = new THREE.Vector3(dirTo.z, 0, -dirTo.x);
  shot({ from: mid.clone().addScaledVector(side, 3.4).setY(1.35), to: mid.clone().addScaledVector(side, 2.9).setY(1.4), lookFrom: mid.clone().setY(1.25), lookTo: mid.clone().setY(1.3), dur: 3, fov: 40 });
  await wait(0.3);
  minjun.playGesture('salute', 2.4);
  await wait(0.4);
  await say('player', '상사님, 부르셨습니까?!', { speaker: minjun, smile: 0.1 });

  // over-the-shoulder on the sergeant
  const ots = minjun.root.position.clone().addScaledVector(side, -0.45).addScaledVector(dirTo, 0.55).setY(1.72);
  shot({ from: ots, to: ots.clone().addScaledVector(dirTo, -0.3), lookFrom: headPos(sergeant, -0.05), lookTo: headPos(sergeant, -0.03), dur: 4, fov: 32 });
  sergeant.playGesture('nod', 1.0);
  await say('sergeant', '그래. 오늘 일등병 돼야지.', { speaker: sergeant, smile: 0.9 });

  // sergeant points to the targets – they pop up
  const tgtCenter = new THREE.Vector3(0.3, 1.0, -25);
  sergeant.lookTarget = tgtCenter;
  faceToward(sergeant, new THREE.Vector3(sp.x - 1.5, 0, sp.z - 6));
  sergeant.playGesture('point', 3.2);
  shot({ from: frontCam(sergeant, 1.6, 0.9, 0.0), to: frontCam(sergeant, 1.4, 0.7, 0.0), lookFrom: headPos(sergeant, -0.2), lookTo: headPos(sergeant, -0.15), dur: 2.5, fov: 40 });
  const sayP = say('sergeant', '들고 있는 그 총으로 쏴 봐. 저 과녁.', { speaker: sergeant, smile: 0.2 });
  await wait(1.6);
  await shot({ from: [1.5, 1.7, -8.5], to: [0.6, 1.5, -12], lookFrom: [0, 1.1, -18], lookTo: tgtCenter, dur: 2.4, fov: 40 });
  for (const tg of world.targets.slice(0, 5)) { tg.up = true; tg.targetAngle = 0; audio.targetFall(); await wait(0.3); }
  await sayP;

  // move to the firing point
  await fade(1, 0.6);
  state.pos.copy(S.firingPoint); state.yaw = 0; state.pitch = -0.03; state.vel.set(0, 0, 0);
  sergeant.root.position.set(2.6, 0, -7.4);
  faceToward(sergeant, new THREE.Vector3(1.2, 0, -25));
  sergeant.setPose('handsBack'); sergeant.lookTarget = tgtCenter;
  camera.position.copy(eyeFromState()); camera.lookAt(fpLookPoint()); camera.fov = 70; camera.updateProjectionMatrix();
  setCine(false);
  await fade(0, 0.7);
  } else {
    // continue: at the firing point, first targets up
    const tgtCenter = new THREE.Vector3(0.3, 1.0, -25);
    state.pos.copy(S.firingPoint); state.yaw = 0; state.pitch = -0.03; state.vel.set(0, 0, 0);
    sergeant.root.position.set(2.6, 0, -7.4);
    faceToward(sergeant, new THREE.Vector3(1.2, 0, -25));
    sergeant.setPose('handsBack'); sergeant.lookTarget = tgtCenter;
    for (const tg of world.targets.slice(0, 5)) { tg.up = true; tg.targetAngle = 0; }
    camera.position.copy(eyeFromState()); camera.lookAt(fpLookPoint()); camera.fov = 70; camera.updateProjectionMatrix();
    setCine(false);
    await fade(0, 0.8);
  }

  // ---- Gameplay: shoot
  saveCheckpoint('range');
  state.targets = world.targets.slice(0, 9); state.hits = 0;
  state.shooting = true;
  $('ammo').classList.remove('hidden');
  setObjective(`과녁 맞히기 (0/${state.targets.length})`);
  hint(isTouch ? '<b>사격</b> 버튼으로 쏘기 · <b>조준</b> 버튼으로 가늠쇠 보기' : '<kbd>좌클릭</kbd> 사격 · <kbd>우클릭</kbd> 누르고 있으면 조준 · <kbd>R</kbd> 재장전', 9);
  await new Promise(r => { state.onRange = r; });

  // 7. "잘했다!" – promotion to 일등병
  await wait(1.1);
  setCine(true);
  state.shooting = false;
  minjun.root.position.copy(state.pos); faceToward(minjun, new THREE.Vector3(0, 0, -25));
  faceToward(sergeant, minjun.root.position); sergeant.lookTarget = minjun.bones.head; sergeant.setPose('idle');
  shot({ from: frontCam(sergeant, 2.0, -0.6, 0.0), to: frontCam(sergeant, 1.2, -0.3, 0.0), lookFrom: headPos(sergeant, -0.2), lookTo: headPos(sergeant, -0.05), dur: 2.5, fov: 35 });
  sergeant.playGesture('thumbsUp', 2.8);
  await wait(0.5);
  await say('sergeant', '잘했다!', { speaker: sergeant, smile: 1 });
  promote('pfc');
  faceToward(minjun, sergeant.root.position); minjun.lookTarget = headPos(sergeant);
  shot({ from: frontCam(minjun, 1.7, 0.55, 0.0), to: frontCam(minjun, 1.25, 0.35, 0.0), lookFrom: headPos(minjun, -0.12), lookTo: headPos(minjun, -0.05), dur: 3, fov: 35 });
  await wait(0.8);
  minjun.playGesture('salute', 2.8);
  await say('player', '감사합니다! 상사님! 충성!', { speaker: minjun, smile: 0.8 });
  sergeant.playGesture('salute', 1.8);
  await wait(1.0);
  await fade(1, 1.4);

  await runCampaign();
}
async function showEnd(final = false) {
  await fade(1, 1.6);
  state.mode = 'end';
  const end = document.createElement('div'); end.id = 'endcard';
  end.innerHTML = final
    ? '<div><h2>THE END</h2><p>이등병 김민준 → 원수 김민준<br>끝까지 함께해 주셔서 감사합니다. 충성!</p><button id="toTitle">처음 화면으로</button></div>'
    : '<div><h2>TO BE CONTINUED</h2><p>다음 이야기는 곧…</p><button id="toTitle">처음 화면으로</button></div>';
  document.body.appendChild(end);
  document.exitPointerLock?.();
  $('toTitle').addEventListener('click', () => location.reload());
}

// ------------------------------------------------------------------ save / continue
const SAVE_KEY = 'chungseong.save';
const CHAPTERS = { walk: '상사님에게 가기', range: '사격장 과녁', night: '밤 · 총소리', boar2: '밤 · 멧돼지 떼', day3: '진급 시험 날 아침', exam: '진급 시험 · 팔굽혀펴기', rush: '진급 시험 · 멧돼지 10마리', tkd: '업무날 · 태권도', spar: '태권도 겨루기',
  ssg: '하사 · 부사관 사격 시험', sfc: '중사 · 야간 대항군 훈련', war1: '상사 · 전쟁 발발', war2: '원사 · 기지 소탕전', war3: '준위 · 동부 전선',
  war4: '소위 · 전차 돌파', war5: '중위 · 야간 난전', war6: '대위 · 헬기 작전', war7: '소령 · 해 질 녘 난전', war8: '중령 · 포로 구출 작전',
  war9: '대령 · 기갑 반격', war10: '준장 · 사령부 탈환전', war11: '소장 · 제공권 장악 (전투기)', war12: '중장 · 지휘관 사냥', war13: '대장 · 최후의 기갑전', finale: '원수 · 에필로그' };
function saveCheckpoint(ch) { try { localStorage.setItem(SAVE_KEY, ch); } catch (e) { /* private mode */ } }
function loadCheckpoint() { try { const c = localStorage.getItem(SAVE_KEY); return CHAPTERS[c] ? c : null; } catch (e) { return null; } }

// ------------------------------------------------------------------ ranks
const RANKS = { private: ['이등병'], pfc: ['일등병'], cpl: ['상병'], sgt: ['병장'], ssg: ['하사'], sfc: ['중사'], msg: ['상사'], sgm: ['원사'], wo: ['준위'],
  lt2: ['소위'], lt1: ['중위'], cpt: ['대위'], maj: ['소령'], ltc: ['중령'], col: ['대령'], bg: ['준장'], mg: ['소장'], ltg: ['중장'], gen4: ['대장'], gen: ['원수'] };
function promote(rank, silent = false, quiet = false) {
  const [name] = RANKS[rank];
  minjun.setRank(rank);
  document.querySelector('#rank b').textContent = name;
  const pc = rankPatch(rank).image;
  document.querySelector('#rank .badge').innerHTML = `<img alt="" src="${pc.toDataURL()}">`;
  if (silent) return;
  $('promoPatch').style.backgroundImage = `url(${pc.toDataURL()})`;
  $('promoRank').textContent = name;
  const pr = $('promo'); pr.classList.remove('hidden'); pr.style.animation = 'none'; void pr.offsetWidth; pr.style.animation = '';
  setTimeout(() => pr.classList.add('hidden'), 3600);
  if (!quiet) audio.promote();
}

// ------------------------------------------------------------------ night mission helpers
function sergeantBurst(n = 5) {
  const d = camera.position.distanceTo(sergeant.root.position);
  audio.burst(n, THREE.MathUtils.clamp(5 / Math.max(1, d), 0.18, 0.9), 0.1);
  for (let i = 0; i < n; i++) setTimeout(() => {
    sgtFlash.visible = true; sgtFlash.material.rotation = Math.random() * 6; sgtFlashLight.intensity = 8;
    setTimeout(() => { sgtFlash.visible = false; sgtFlashLight.intensity = 0; }, 45);
  }, i * 100);
}
// sitting on the ground, hurt (legs out, one knee up) – keeps holding the rifle
function sergeantHurt() {
  sergeant.override = {
    thighL: [-1.45, 0, -0.18], thighR: [-1.2, 0, 0.12], kneeL: [0.25, 0, 0], kneeR: [1.3, 0, 0],
    ankleL: [0.3, 0, 0], ankleR: [-0.2, 0, 0], spine: [-0.18, 0, 0],
  };
  sergeant.root.position.y = 0.16 - 0.98 * sergeant.p.height;
  sergeant.smile = 0;
}
function onBoarHitPlayer(boar) {
  if (state.mode !== 'play' || state.downed) return;
  state.hp -= 14;
  audio.impact();
  state.shake = 1;
  const push = new THREE.Vector3(Math.sin(boar.yaw), 0, Math.cos(boar.yaw)).multiplyScalar(7);
  state.vel.add(push);
  const d = $('dmg'); d.classList.add('on'); setTimeout(() => d.classList.remove('on'), 80);
  if (state.hp <= 0) playerDown();
}
async function playerDown() {
  state.downed = true;
  boars.forEach(b => { if (b.state !== 'dead' && b.state !== 'hidden') b.state = 'idle'; });
  await fade(1, 0.6);
  hint('쓰러질 뻔했다! 다시 정신을 차리자.', 4);
  state.hp = 100; state.ammo = 30; state.reserve = Math.max(state.reserve, 120);
  // push the live boars back to the tree line
  const edges = [[-21, 2], [21, -2], [-20, -10], [20, 9]];
  boars.forEach((b, i) => {
    if (b.state === 'idle') { const [x, z] = edges[i % 4]; b.root.position.set(x, 0, z); b.yaw = Math.atan2(state.pos.x - x, state.pos.z - z); }
  });
  await fade(0, 0.6);
  state.downed = false;
  boars.forEach(b => { if (b.state === 'idle') b.charge(state.pos, onBoarHitPlayer); });
}

// 8. Night: free time, gunfire, wild boars
async function nightMission(from = null) {
  saveCheckpoint(from === 'boar2' ? 'boar2' : 'night');
  world.setNight(true); state.night = true; flashlight.intensity = 20;
  extras.forEach(e => { e.root.visible = false; });
  const SG = new THREE.Vector3(5, 0, -4.5);
  sergeant.override = null;
  sergeant.root.position.copy(SG); sergeant.root.rotation.y = Math.PI / 2; // facing east, toward the woods
  sergeant.lookTarget = null; sergeant.smile = 0;
  if (!sergeant.handRifle) sergeant.holdRifleHands(sgtRifle);
  sgtRifle.visible = true; sergeant.setPose('rifle');
  state.pos.set(0, 0, 10.2); state.yaw = 0; state.pitch = -0.02; state.vel.set(0, 0, 0);
  state.ammo = 30; state.reserve = 150; state.hp = 100;
  const b1 = boars[0], b2 = boars[1];
  let toS = new THREE.Vector3(1, 0, -1).normalize(), side = new THREE.Vector3(toS.z, 0, -toS.x);
  if (from === 'boar2') {
    // continue: the sergeant is already hurt, the first boar is down
    sergeantHurt(); faceToward(minjun, SG);
    b2.spawn(SG.x + 12, SG.z - 4, SG);
    setCine(true);
    shot({ from: SG.clone().add(new THREE.Vector3(-1.2, 0.9, 1.6)), lookFrom: SG.clone().add(new THREE.Vector3(4, 0.6, -1)), dur: 1.6, fov: 40 });
    await fade(0, 0.8);
    sergeantBurst(7);
    await caption('두두두두두!', 1.6);
  } else {
  await caption('자유시간이다.', 2.2);
  await caption('밖은 어둡다.', 2.2);
  camera.position.copy(eyeFromState()); camera.lookAt(fpLookPoint()); camera.fov = 70; camera.updateProjectionMatrix();
  setCine(false);
  await fade(0, 1.4);
  sergeantBurst(5);
  caption('두두두두!', 1.4);
  await wait(1.2);
  hint('어디서 총소리가 났다. 아래로 내려가 보자.', 6);
  setObjective('총소리가 난 곳으로 내려가기');
  state.marker = headPos(sergeant, 0.45);
  const gunT = setInterval(() => { if (state.mode === 'play') sergeantBurst(4 + Math.floor(Math.random() * 3)); }, 4200);
  await until(() => Math.hypot(state.pos.x - SG.x, state.pos.z - SG.z) < 4.2);
  clearInterval(gunT); state.marker = null; setObjective(null); hideHint();

  // cutscene: growl in the dark
  setCine(true);
  minjun.root.position.set(state.pos.x, 0, state.pos.z); faceToward(minjun, SG); minjun.lookTarget = headPos(sergeant); minjun.setPose('idle');
  b1.spawn(13, -6, SG); b1.state = 'idle';
  shot({ from: SG.clone().add(new THREE.Vector3(-2.6, 1.75, 1.3)), to: SG.clone().add(new THREE.Vector3(-2.2, 1.7, 1.0)), lookFrom: SG.clone().add(new THREE.Vector3(3, 1.2, 0)), lookTo: SG.clone().add(new THREE.Vector3(4, 1.0, -0.8)), dur: 3.2, fov: 42 });
  await wait(0.5);
  sergeantBurst(6);
  await wait(1.4);
  audio.growl(1.8, 0.7);
  caption('크르르르!', 2.0);
  b1.state = 'walk'; b1.yaw = Math.atan2(SG.x - 13, SG.z + 6);
  await shot({ from: SG.clone().add(new THREE.Vector3(-1.0, 1.0, 2.3)), to: SG.clone().add(new THREE.Vector3(-0.4, 0.9, 1.9)), lookFrom: b1.root.position.clone().setY(0.6), lookTo: new THREE.Vector3(10.5, 0.5, -5.6), dur: 2.6, fov: 30 });
  await wait(0.4);
  faceToward(minjun, b1.root.position); minjun.lookTarget = b1.root.position.clone().setY(0.5);
  shot({ from: frontCam(minjun, 1.3, -0.35, 0.0), to: frontCam(minjun, 1.0, -0.25, 0.0), lookFrom: headPos(minjun, -0.08), lookTo: headPos(minjun, -0.04), dur: 2.2, fov: 36 });
  await say('player', '뭐야, 멧돼지!', { speaker: minjun, smile: 0 });

  // gameplay: first boar charges the player
  const fpLook = () => { const to = b1.root.position.clone().sub(state.pos); state.yaw = Math.atan2(-to.x, -to.z); state.pitch = -0.05; };
  fpLook();
  camera.position.copy(eyeFromState()); camera.lookAt(fpLookPoint());
  setCine(false);
  $('ammo').classList.remove('hidden'); $('hp').classList.remove('hidden');
  setObjective('멧돼지 잡기');
  hint(isTouch ? '달려오는 멧돼지를 <b>사격</b>! 옆으로 피하면서 쏘자 · 머리를 맞히면 더 세다' : '달려오는 멧돼지를 쏴라! 옆으로 피하면서 쏘자 · 머리를 맞히면 더 세다', 7);
  audio.growl(1.0, 0.5);
  b1.charge(state.pos, onBoarHitPlayer);
  await until(() => b1.state === 'dead');
  setObjective(null);
  await wait(1.4);

  // cutscene: another boar rams the sergeant
  setCine(true);
  b1.root.visible = false; minjun.root.visible = false; // clear the shot (fallen boar, Minjun next to the camera)
  minjun.root.position.set(state.pos.x, 0, state.pos.z); faceToward(minjun, SG);
  b2.spawn(SG.x + 10, SG.z - 7, SG);
  let rammed = false;
  b2.charge(sergeant.root.position, () => { rammed = true; audio.impact(); sergeantHurt(); });
  const mid = SG.clone().add(new THREE.Vector3(3, 0, -2.5));
  shot({ from: SG.clone().add(new THREE.Vector3(-2.6, 1.5, 1.9)), to: SG.clone().add(new THREE.Vector3(-2.1, 1.35, 1.5)), lookFrom: mid.clone().setY(0.6), lookTo: SG.clone().add(new THREE.Vector3(0.8, 0.7, -0.6)), dur: 3.0, fov: 42 });
  audio.growl(1.2, 0.6);
  await Promise.race([until(() => rammed), wait(6)]);
  if (!rammed) { rammed = true; audio.impact(); sergeantHurt(); }
  b2.state = 'recover'; b2.recoverT = 2.5;
  await say('sergeant', '악!', { speaker: sergeant, smile: 0 });
  // Minjun rushes to him
  toS = SG.clone().sub(minjun.root.position).setY(0).normalize();
  minjun.root.position.copy(SG).addScaledVector(toS, -1.3); faceToward(minjun, SG); minjun.root.visible = true;
  side = new THREE.Vector3(toS.z, 0, -toS.x); minjun.lookTarget = headPos(sergeant);
  sergeant.lookTarget = minjun.bones.head;
  shot({ from: frontCam(minjun, 1.5, 0.45, -0.1), to: frontCam(minjun, 1.15, 0.3, -0.12), lookFrom: headPos(minjun, -0.15), lookTo: headPos(minjun, -0.1), dur: 2.4, fov: 36 });
  await say('player', '괜찮으십니까?!', { speaker: minjun, smile: 0 });
  // 두두두두두 – the fight is on
  sergeant.lookTarget = null;
  shot({ from: SG.clone().add(new THREE.Vector3(-1.2, 0.9, 1.6)), lookFrom: SG.clone().add(new THREE.Vector3(4, 0.6, -1)), dur: 1.6, fov: 40 });
  sergeantBurst(7);
  caption('두두두두두!', 1.6);
  await wait(1.6);

  }
  // gameplay: the rest of the herd
  saveCheckpoint('boar2');
  $('ammo').classList.remove('hidden'); $('hp').classList.remove('hidden');
  state.pos.copy(SG).addScaledVector(toS, -2.4); state.vel.set(0, 0, 0);
  { const to = b2.root.position.clone().sub(state.pos); state.yaw = Math.atan2(-to.x, -to.z); state.pitch = -0.05; }
  camera.position.copy(eyeFromState()); camera.lookAt(fpLookPoint());
  setCine(false);
  const herd = [b2, boars[2], boars[3]];
  let killed = 0;
  setObjective(`나머지 멧돼지 잡기 (0/${herd.length})`);
  hint('나머지 멧돼지들도 마저 잡자!', 5);
  state.onBoarKill = (b) => { if (herd.includes(b)) { killed++; setObjective(`나머지 멧돼지 잡기 (${killed}/${herd.length})`); } };
  b2.charge(state.pos, onBoarHitPlayer);
  setTimeout(() => { boars[2].spawn(-21, 3, state.pos); audio.growl(1.0, 0.5); boars[2].charge(state.pos, onBoarHitPlayer); }, 3500);
  setTimeout(() => { boars[3].spawn(20, 9, state.pos); audio.growl(1.3, 0.6); boars[3].charge(state.pos, onBoarHitPlayer); }, 8000);
  // the sergeant keeps firing from the ground (sound & flashes only)
  const gunT2 = setInterval(() => { if (state.mode === 'play' && Math.random() < 0.6) sergeantBurst(3 + Math.floor(Math.random() * 3)); }, 3000);
  await until(() => killed >= herd.length);
  clearInterval(gunT2); state.onBoarKill = null;
  setObjective(null); $('hp').classList.add('hidden');
  hint('멧돼지를 모두 잡았다!', 3);
  await wait(2.0);

  // promotion to 상병
  setCine(true);
  minjun.root.position.copy(SG).addScaledVector(toS, -1.25); faceToward(minjun, SG); minjun.lookTarget = headPos(sergeant);
  sergeant.lookTarget = minjun.bones.head;
  const ots = minjun.root.position.clone().addScaledVector(toS, -1.0).addScaledVector(side, 1.2).setY(1.5);
  shot({ from: ots, to: ots.clone().addScaledVector(toS, 0.25).setY(1.35), lookFrom: headPos(sergeant, -0.05), lookTo: headPos(sergeant, -0.02), dur: 3, fov: 34 });
  await wait(0.6);
  sergeant.playGesture('thumbsUp', 2.6);
  await say('sergeant', '잘했다, 김민준. 오늘부터 너는 상병이다.', { speaker: sergeant, smile: 0.9 });
  promote('cpl');
  shot({ from: frontCam(minjun, 1.6, 0.5, -0.05), to: frontCam(minjun, 1.2, 0.35, -0.05), lookFrom: headPos(minjun, -0.12), lookTo: headPos(minjun, -0.05), dur: 3, fov: 35 });
  await wait(0.6);
  minjun.playGesture('salute', 2.6);
  await say('player', '충성!', { speaker: minjun, smile: 0.7 });
  await wait(0.8);
}
// ------------------------------------------------------------------ chapter 3: promotion exam (병장)
const NPC_FLASH = new THREE.SpriteMaterial({ map: flashTex, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true });
friends.forEach(s => { s.root.rotation.order = 'YXZ'; });
function armed(s, on) {
  if (!s.handRifle) {
    const r = buildRifleLite(); s.holdRifleHands(r);
    const f = new THREE.Sprite(NPC_FLASH); f.scale.setScalar(0.32); f.visible = false; r.userData.muzzle.add(f); s.flash = f;
  }
  s.setAim(on);
  (s.slung || []).forEach(o => { o.visible = !on; });
}
// short shouted ad-libs (not part of the dialogue flow)
function bark(s, text, dur = 2.2) {
  const box = $('barks');
  const el = document.createElement('div'); el.className = 'bark';
  const nm = document.createElement('b'); nm.textContent = s === minjun ? '김민준' : s ? s.p.name : '';
  el.append(nm, document.createTextNode(text));
  box.appendChild(el);
  while (box.children.length > 4) box.firstChild.remove();
  if (s) for (let i = 0; i < Math.min(14, text.length); i++) setTimeout(() => s.say(), i * 50);
  setTimeout(() => { el.classList.add('out'); setTimeout(() => el.remove(), 450); }, dur * 1000);
}
const pick = a => a[Math.floor(Math.random() * a.length)];
const NUMS = ['하나', '둘', '셋', '넷', '다섯', '여섯', '일곱', '여덟', '아홉', '열'];

// squad behaviour during the exam: null | pushup | range | fight
const sq = { mode: null };
let npcShotT = 0;
function npcShot(s) {
  const d = camera.position.distanceTo(s.root.position);
  if (elapsed - npcShotT > 0.08) { npcShotT = elapsed; audio.gunshot(THREE.MathUtils.clamp(3 / Math.max(1, d), 0.12, 0.55)); }
  if (s.flash) { s.flash.visible = true; setTimeout(() => { s.flash.visible = false; }, 50); }
}
function npcPushup(s, dt) {
  const P = s.pu; if (!P) return;
  let u = 0;
  if (P.n < 10) {
    P.t += dt;
    if (P.t > 0) {
      const c = P.t % P.rate; u = Math.sin(Math.PI * Math.min(1, c / (P.rate * 0.7)));
      const n = Math.floor(P.t / P.rate);
      if (n > P.n) { P.n = n; if (Math.random() < 0.22) bark(s, pick([NUMS[Math.min(9, n - 1)] + '!', '으윽…', '헉헉…', NUMS[Math.min(9, n - 1)] + '!!'])); }
    }
  }
  pushPose(s, u);
}
function pushPose(s, u) {
  const a = 1.14 + 0.2 * u;
  s.root.rotation.x = a; s.root.position.y = 0.05;
  s.override = {
    spine: [0, 0, 0], chest: [0, 0, 0], neck: [-0.35, 0, 0], head: [-0.55, 0, 0],
    shoulderL: [-a + 0.8 * u, 0, -0.2 - 0.25 * u], shoulderR: [-a + 0.8 * u, 0, 0.2 + 0.25 * u],
    elbowL: [-1.6 * u, 0, 0], elbowR: [-1.6 * u, 0, 0], wristL: [0.9, 0, 0], wristR: [0.9, 0, 0],
    thighL: [0, 0, -0.03], thighR: [0, 0, 0.03], kneeL: [0, 0, 0], kneeR: [0, 0, 0], ankleL: [-0.8, 0, 0], ankleR: [-0.8, 0, 0],
  };
}
function standUp(s) { s.override = null; s.pu = null; s.root.rotation.x = 0; s.root.position.y = 0; }
function liveBoars() { return boars.filter(b => b.state !== 'hidden' && b.state !== 'dead'); }
function updateSquad(dt) {
  if (!sq.mode) return;
  for (const s of friends) {
    if (!s.root.visible) continue;
    if (sq.mode === 'pushup') { npcPushup(s, dt); continue; }
    if (s.walk) continue;
    s.fireT = (s.fireT ?? Math.random() * 1.5) - dt;
    if (sq.mode === 'range') {
      if (s.fireT <= 0) { s.fireT = 0.6 + Math.random() * 1.6; npcShot(s); }
    } else if (sq.mode === 'fight') {
      let best = null, bd = 32;
      for (const b of liveBoars()) { const d = b.root.position.distanceTo(s.root.position); if (d < bd) { bd = d; best = b; } }
      if (!best) continue;
      const ty = Math.atan2(best.root.position.x - s.root.position.x, best.root.position.z - s.root.position.z);
      const dy = Math.atan2(Math.sin(ty - s.root.rotation.y), Math.cos(ty - s.root.rotation.y));
      s.root.rotation.y += THREE.MathUtils.clamp(dy, -dt * 4, dt * 4);
      if (s.fireT <= 0 && Math.abs(dy) < 0.35) {
        s.fireT = 0.9 + Math.random() * 1.1;
        npcShot(s);
        if (Math.random() < 0.4 && best.damage(1)) { audio.squeal(0.3); audio.targetFall(); state.onBoarKill && state.onBoarKill(best, s); }
      }
    }
  }
}
// gate: breakable with gunfire
const debris = [];
function hitGate(gate, h) {
  if (gate.broken || !state.gateActive) { dustPuff(h.point.clone(), new THREE.Vector3(0, 0, 1)); return; }
  gate.hp--; audio.woodHit(); state.shake = Math.max(state.shake, 0.25);
  dustPuff(h.point.clone(), new THREE.Vector3(0, 0, 1));
  $('hitmark').classList.remove('on'); void $('hitmark').offsetWidth; $('hitmark').classList.add('on');
  for (const p of gate.planks) p.rotation.z += (Math.random() - 0.5) * 0.06;
  if (gate.hp <= 0) breakGate(gate, true);
}
function breakGate(gate, burst) {
  gate.broken = true;
  const i = world.colliders.indexOf(gate.collider); if (i >= 0) world.colliders.splice(i, 1);
  if (!burst) { gate.group.visible = false; return; }
  audio.woodBreak(); state.shake = 0.8;
  for (const p of gate.planks) {
    p.traverse(o => { o.userData.gate = null; o.raycast = () => {}; });
    debris.push({ o: p, v: new THREE.Vector3((Math.random() - 0.5) * 3, 2 + Math.random() * 2.5, -3 - Math.random() * 3), w: new THREE.Vector3(Math.random() * 6, Math.random() * 6, Math.random() * 6), t: 0 });
  }
  for (let k = 0; k < 4; k++) dustPuff(new THREE.Vector3((Math.random() - 0.5) * 2.4, 0.3 + Math.random(), world.exam.fenceZ), new THREE.Vector3(0, 0, -1));
}
function updateDebris(dt) {
  for (let i = debris.length - 1; i >= 0; i--) {
    const d = debris[i]; d.t += dt;
    d.v.y -= 9.8 * dt; d.o.position.addScaledVector(d.v, dt);
    d.o.rotation.x += d.w.x * dt; d.o.rotation.y += d.w.y * dt; d.o.rotation.z += d.w.z * dt;
    if (d.o.position.y < 0.05) { d.o.position.y = 0.05; d.v.multiplyScalar(0.3); d.v.y = Math.abs(d.v.y) * 0.3; d.w.multiplyScalar(0.4); }
    if (d.t > 3) { d.o.rotation.x = Math.PI / 2 * Math.sign(Math.cos(d.o.rotation.x) || 1); debris.splice(i, 1); }
  }
}
// push-ups (player): tap to do one rep
const pu = { n: 0, t: -1, goal: 10 };
function doPushup() { if (pu.t < 0 && pu.n < pu.goal) pu.t = 0; }
function updatePushup(dt) {
  let u = 0;
  if (pu.t >= 0) {
    pu.t += dt; const D = 0.55;
    u = Math.sin(Math.PI * Math.min(1, pu.t / D));
    if (pu.t >= D) {
      pu.t = -1; pu.n++; u = 0;
      bark(minjun, NUMS[pu.n - 1] + '!', 1.1); audio.blip();
      setObjective(`팔굽혀펴기 (${pu.n}/${pu.goal})`);
    }
  }
  pu.u = u;
  pushPose(minjun, u);
  // low side view: Minjun up close, the rest of the squad sweating behind him
  const P = state.pos;
  camera.position.set(P.x + 1.45, 0.78 - 0.08 * u, P.z - 1.75);
  camera.lookAt(P.x - 0.7, 0.38 - 0.06 * u, P.z - 0.55);
  if (camera.fov !== 55) { camera.fov = 55; camera.updateProjectionMatrix(); }
}

// formation in front of the marshal's podium (south-facing, rows behind Minjun)
const P0 = new THREE.Vector3(-5, 0, 3.2);
const SLOTS = [[-8.6, 3.2], [-7.4, 3.2], [-2.6, 3.2], [-1.4, 3.2], [-8, 4.6], [-6, 4.6], [-4, 4.6], [-2, 4.6]].map(([x, z]) => new THREE.Vector3(x, 0, z));
const LINE = [-7.5, -6, -4.5, -3, 3, 4.5, 6, 7.5].map(x => new THREE.Vector3(x, 0, -8.75));
const PODIUM = new THREE.Vector3(-5, 0.35, -0.45);
function examStage(where) {
  // place the cast for a given point of the exam (used on continue and to reset)
  general.root.visible = true; general.root.position.copy(PODIUM); general.root.rotation.y = 0; general.setPose('handsBack'); general.smile = 0;
  sergeant.root.position.set(-3.2, 0, -0.7); sergeant.root.rotation.y = 0.15; sergeant.setPose('handsBack'); sergeant.lookTarget = null;
  friends.forEach((s, i) => {
    s.root.visible = true; s.walk = null; standUp(s); s.lookTarget = null; s.setRank('pfc');
    if (where === 'line') { s.root.position.copy(LINE[i]); s.root.rotation.y = Math.PI; armed(s, true); }
    else { s.root.position.copy(SLOTS[i]); s.root.rotation.y = Math.PI; armed(s, false); s.setPose('parade'); }
  });
}
async function walkPath(s, pts, speed = 1.6) { for (const p of pts) await walkTo(s, p, speed); }

async function chapter3(from = null) {
  const EX = world.buildExam();
  saveCheckpoint(from || 'day3');
  await fade(1, 0.8);
  setCine(true);
  // a new day
  world.setNight(false); state.night = false; flashlight.intensity = 0;
  boars.forEach(b => { b.state = 'hidden'; b.root.visible = false; b.obstacles = null; });
  sergeant.override = null; sergeant.root.position.y = 0; sergeant.setAim(false); sgtRifle.visible = false; sergeant.smile = 0.2;
  minjun.lookTarget = null; minjun.setPose('idle');
  state.hp = 100; state.ammo = 30; state.reserve = 210; state.reloading = 0; state.vel.set(0, 0, 0);
  $('hp').classList.add('hidden'); $('ammo').classList.add('hidden');
  state.targets = world.targets; state.shooting = false;
  for (const tg of world.targets) { tg.up = false; tg.down = false; tg.targetAngle = -Math.PI / 2; }
  BOAR_BOUNDS = { minX: -20, maxX: 14.8, minZ: -9.0, maxZ: -2.7 };
  examStage(from === 'rush' ? 'line' : 'formation');

  if (!from) {
    await caption('다음 날', 2.0);
    friends.forEach(s => { s.root.visible = false; }); general.root.visible = false;
    await wakeUp({ whistle: true, call: '「 전체 기상!!! 」', lines: ['휘파람 소리에 눈이 번쩍 떠진다.', ''] });
    // everybody heads out of the barracks
    const bz = LAYOUT.barracksZ;
    minjun.root.position.set(0, 0, bz - 0.4); minjun.root.rotation.y = Math.PI;
    friends.forEach(s => { s.root.position.set(0, 0, bz - 0.4); s.root.visible = false; s.setPose('idle'); });
    general.root.visible = true;
    shot({ from: [3.6, 1.5, 8.0], to: [2.6, 1.6, 9.0], lookFrom: [0, 1.4, 13.5], lookTo: [-0.6, 1.4, 11.0], dur: 9, fov: 48 });
    await fade(0, 1.2);
    caption('군대에 있는 모두가 나간다.', 3.0);
    const outs = friends.map((s, i) => wait(i * 0.7).then(async () => {
      s.root.visible = true; s.root.position.set((i % 2 ? 0.25 : -0.25), 0, bz - 0.4);
      await walkPath(s, [new THREE.Vector3((i % 3 - 1) * 0.8, 0, 11), SLOTS[i]], 1.9);
      s.root.rotation.y = Math.PI; s.setPose('parade');
    }));
    setTimeout(() => bark(friends[2], '야, 오늘 시험이래!'), 1500);
    setTimeout(() => bark(friends[3], '아… 긴장된다.'), 3200);
    setTimeout(() => bark(friends[0], '민준아, 빨리 와!'), 4800);
    await wait(2.8);
    await walkTo(minjun, new THREE.Vector3(0.4, 0, 11.2), 1.4);
    await caption('오늘은 시험 치는 날이다.', 2.6);
    // first person: walk out to the exam ground
    state.pos.set(0.4, 0, 11.2); state.yaw = Math.atan2(-(P0.x - 0.4), -(P0.z - 11.2)); state.pitch = -0.02;
    camera.position.copy(eyeFromState()); camera.lookAt(fpLookPoint()); camera.fov = 70; camera.updateProjectionMatrix();
    setCine(false); vm.visible = false;
    if (!isTouch && !pointerLocked && !lockFailed) $('paused').classList.remove('hidden');
    setObjective('시험장으로 나가기 (대열 자리)');
    state.marker = P0.clone().setY(1.0);
    hint('시험장(대열)으로 나가자. 표시된 자리에 서기', 6);
    await until(() => Math.hypot(state.pos.x - P0.x, state.pos.z - P0.z) < 1.1);
    state.marker = null; setObjective(null); hideHint();
    await Promise.race([Promise.all(outs), wait(4)]);
    examStage('formation');

    // the marshal's briefing
    setCine(true);
    minjun.root.position.copy(P0); minjun.root.rotation.y = Math.PI; minjun.setPose('parade'); minjun.lookTarget = headPos(general);
    friends.forEach(s => { s.lookTarget = general.bones.head; });
    general.lookTarget = minjun.bones.head;
    shot({ from: [-5.8, 2.3, 8.2], to: [-5.4, 2.0, 6.6], lookFrom: [-5, 1.2, 0.5], lookTo: [-5, 1.5, -0.3], dur: 4, fov: 46 });
    audio.whistle(0.5, 1);
    await wait(1.2);
    shot({ from: frontCam(general, 2.6, 0.5, -0.05), to: frontCam(general, 1.6, 0.3, -0.03), lookFrom: headPos(general, -0.2), lookTo: headPos(general, -0.06), dur: 3, fov: 36 });
    general.setPose('idle');
    await say('general', '다들 잘 들어!!', { speaker: general, smile: 0 });
    general.playGesture('nod', 1.0);
    await say('general', '오늘은 진급 시험이다.', { speaker: general, smile: 0.1 });
    general.lookTarget = new THREE.Vector3(0, 1, -2.2);
    general.playGesture('point', 3.4);
    shot({ from: [-6.6, 1.9, 2.0], to: [-6.2, 1.8, 1.4], lookFrom: [-2.5, 1.0, -2.2], lookTo: [-1.2, 1.0, -2.6], dur: 4, fov: 44 });
    await say('general', '팔굽혀펴기 10회를 한 뒤, 저 게이트를 부수고 다음 곳으로 가서 과녁 10개를 맞혀라.', { speaker: general, smile: 0 });
    general.lookTarget = new THREE.Vector3(15.5, 1, -6);
    shot({ from: [9.5, 1.8, -1.0], to: [10.5, 1.7, -2.0], lookFrom: [15.5, 1.0, -5.5], lookTo: [15.5, 0.9, -6.1], dur: 3.5, fov: 40 });
    audio.growl(1.4, 0.5);
    await say('general', '그다음 저 문을 열면… 멧돼지 10마리가 한꺼번에 덮칠 것이다!', { speaker: general, smile: 0 });
    bark(friends[1], '멧돼지 10마리?!');
    general.lookTarget = minjun.bones.head;
    shot({ from: frontCam(general, 1.5, -0.35, -0.03), to: frontCam(general, 1.3, -0.3, -0.03), lookFrom: headPos(general, -0.06), dur: 2.4, fov: 34 });
    await say('general', '알겠느냐?!', { speaker: general, smile: 0 });
    shot({ from: [-5.2, 1.65, 1.2], to: [-5.0, 1.6, 1.0], lookFrom: [-5, 1.45, 4.4], lookTo: [-5, 1.5, 4.0], dur: 2.5, fov: 54 });
    friends.forEach(s => s.playGesture('salute', 2.4)); minjun.playGesture('salute', 2.4);
    await say('squad', '네!!! 알겠습니다!!', { speaker: friends[6], smile: 0.2 });
    shot({ from: frontCam(general, 1.6, 0.4, -0.03), to: frontCam(general, 1.3, 0.3, -0.03), lookFrom: headPos(general, -0.08), dur: 2.4, fov: 35 });
    general.playGesture('thumbsUp', 2.0);
    await say('general', '다 하면 진급이다! 시작!', { speaker: general, smile: 0.4 });
    audio.whistle(0.7, 1);
    await wait(0.6);
  }

  if (from !== 'rush') {
  // ---- push-ups
  saveCheckpoint('exam');
  if (from === 'exam') examStage('formation');
  state.pos.copy(P0); state.yaw = 0; state.pitch = -0.3;
  minjun.root.position.copy(P0); minjun.root.rotation.set(0, Math.PI, 0); minjun.root.rotation.order = 'YXZ'; minjun.lookTarget = null; minjun.setPose('idle');
  friends.forEach((s, i) => { s.lookTarget = null; s.pu = { n: 0, t: -0.3 - Math.random() * 0.6, rate: 0.85 + Math.random() * 0.4 }; pushPose(s, 0); });
  general.lookTarget = camera; general.setPose('handsBack');
  pu.n = 0; pu.t = -1;
  setCine(false); vm.visible = false; minjun.root.visible = true; pushPose(minjun, 0);
  state.mode = 'pushup'; document.body.classList.add('pushup');
  sq.mode = 'pushup';
  if (from === 'exam') await fade(0, 0.8);
  setObjective(`팔굽혀펴기 (0/${pu.goal})`);
  hint(isTouch ? '<b>사격</b> 버튼(또는 화면)을 눌러 팔굽혀펴기' : '<kbd>Space</kbd> 또는 <kbd>좌클릭</kbd> 을 눌러 팔굽혀펴기', 8);
  setTimeout(() => bark(friends[4], '하나!'), 900);
  await until(() => pu.n >= pu.goal);
  hideHint();
  await wait(0.6);
  bark(minjun, '열…! 끝!', 1.6);
  await Promise.race([until(() => friends.every(s => !s.pu || s.pu.n >= 10)), wait(3)]);
  await wait(0.5);
  sq.mode = null; friends.forEach(s => { standUp(s); armed(s, true); });
  standUp(minjun); minjun.root.rotation.order = 'XYZ'; minjun.root.visible = false;
  document.body.classList.remove('pushup');
  setCine(false);
  state.pitch = 0.05; camera.position.copy(eyeFromState());
  bark(sergeant, '좋아! 다음, 게이트!');

  // ---- break the gate
  $('ammo').classList.remove('hidden');
  setObjective('게이트 부수기');
  state.marker = new THREE.Vector3(0, 1.7, EX.fenceZ);
  state.gateActive = true;
  hint(isTouch ? '<b>사격</b>으로 나무 게이트를 부숴라!' : '<kbd>좌클릭</kbd> 사격으로 나무 게이트를 부숴라!', 6);
  setTimeout(() => bark(friends[5], '부숴라!'), 1200);
  setTimeout(() => bark(friends[2], '민준아, 네가 먼저 해!'), 3000);
  await until(() => EX.gate.broken);
  state.gateActive = false; state.marker = null; hideHint();
  bark(friends[0], '와! 뚫었다!'); setTimeout(() => bark(friends[6], '가자 가자!'), 900);
  // the squad files through the gap to the firing line
  friends.forEach((s, i) => wait(0.3 + i * 0.45).then(() => walkPath(s, [new THREE.Vector3(i % 2 ? 0.5 : -0.5, 0, 0), new THREE.Vector3(i % 2 ? 0.4 : -0.4, 0, -3.6), LINE[i]], 2.4)).then(() => { s.root.rotation.y = Math.PI; }));
  setObjective('사격장으로 이동');
  state.marker = new THREE.Vector3(0, 1.0, LAYOUT.firingPoint.z);
  await until(() => Math.hypot(state.pos.x - LAYOUT.firingPoint.x, state.pos.z - LAYOUT.firingPoint.z) < 1.4);
  state.marker = null;

  // ---- 10 targets
  for (const tg of world.targets.slice(0, 5)) { tg.up = true; tg.targetAngle = 0; audio.targetFall(); }
  state.targets = world.targets; state.hits = 0; state.shooting = true;
  sq.mode = 'range';
  setObjective(`과녁 맞히기 (0/${state.targets.length})`);
  hint('과녁 10개를 맞혀라!', 4);
  setTimeout(() => bark(friends[3], '사격 개시!'), 600);
  await new Promise(r => { state.onRange = r; });
  state.shooting = false; state.onRange = null; sq.mode = null;
  bark(friends[1], '민준이 벌써 끝났어?!');
  await wait(1.2);
  }

  // ---- the pen door opens: 10 boars at once
  saveCheckpoint('rush');
  if (from === 'rush') { breakGate(EX.gate, false); state.pos.copy(LAYOUT.firingPoint); }
  setCine(true);
  minjun.root.visible = false;
  friends.forEach(s => { if (!s.walk) { s.root.rotation.y = Math.PI / 2; } });
  shot({ from: [10.2, 1.5, -2.6], to: [11.0, 1.4, -3.2], lookFrom: [15.5, 1.0, -5.6], lookTo: [15.5, 0.8, -6.1], dur: 3.4, fov: 42 });
  if (from === 'rush') await fade(0, 0.8);
  await wait(0.6);
  audio.doorCreak();
  await animate(EX.doorPivot.rotation, 'y', 1.75, 1.1);
  { const i = world.colliders.indexOf(EX.doorCollider); if (i >= 0) world.colliders.splice(i, 1); }
  audio.growl(2.0, 0.9);
  caption('크르르르르!!', 1.6);
  const rush = boars.slice(0, 10);
  const obstacles = friends.map(s => s.root.position);
  BOAR_BOUNDS = { minX: -20, maxX: 20, minZ: -9.0, maxZ: -2.7 };
  rush.forEach((b, i) => setTimeout(() => {
    b.spawn(17.5 + Math.random() * 1.5, -6.1 + (Math.random() - 0.5) * 1.4, new THREE.Vector3(0, 0, -6.1));
    b.obstacles = obstacles; b.charge(new THREE.Vector3(3, 0, -6.1), null);
  }, i * 180));
  await wait(1.2);
  shot({ from: [6.5, 1.6, -4.0], to: [6.0, 1.5, -4.4], lookFrom: [14, 0.6, -6], lookTo: [12, 0.5, -6], dur: 1.8, fov: 46 });
  bark(friends[4], '멧돼지다!!', 2.6);
  await wait(0.9);
  bark(friends[7], '엄청 많아!!');
  // fight!
  setTimeout(() => { BOAR_BOUNDS = { minX: -20, maxX: 14.8, minZ: -9.0, maxZ: -2.7 }; }, 3500);
  state.pos.copy(LAYOUT.firingPoint).add(new THREE.Vector3(0, 0, 1.2)); state.vel.set(0, 0, 0);
  state.yaw = -Math.PI / 2 + 0.25; state.pitch = -0.08;
  camera.position.copy(eyeFromState()); camera.lookAt(fpLookPoint()); camera.fov = 70; camera.updateProjectionMatrix();
  setCine(false);
  $('ammo').classList.remove('hidden'); $('hp').classList.remove('hidden');
  state.hp = 100; state.ammo = 30; state.reserve = Math.max(state.reserve, 180);
  let killed = 0;
  setObjective(`멧돼지 잡기 (0/${rush.length})`);
  hint('동료들과 함께 멧돼지 10마리를 잡아라!', 5);
  sq.mode = 'fight';
  const hitFriend = s => b => {
    audio.impact(); bark(s, pick(['으악!', '아야!', '저리 가!']), 1.4);
    if (Math.random() < 0.5) b.target = state.pos; // then it goes for the player
  };
  rush.forEach((b, i) => {
    const s = friends[i % friends.length];
    if (i % 3 === 0) b.charge(state.pos, onBoarHitPlayer); else b.charge(s.root.position, hitFriend(s));
    // wrap: whatever the target, contact with the player hurts
    const oc = b.onContact; b.onContact = bb => (bb.target === state.pos ? onBoarHitPlayer(bb) : oc(bb));
  });
  const shout = setInterval(() => {
    if (state.mode !== 'play') return;
    const s = pick(friends);
    bark(s, pick(['쏴! 쏴!', '민준아, 조심해!', '오른쪽이다!', '탄창 교체!', '계속 쏴!', '이쪽으로 온다!']));
  }, 3200);
  state.onBoarKill = (b, s) => {
    if (!rush.includes(b) || b.counted) return; b.counted = true; killed++;
    setObjective(`멧돼지 잡기 (${killed}/${rush.length})`);
    if (s) bark(s, pick(['잡았다!', '한 마리 끝!', '좋았어!']), 1.6);
    else if (Math.random() < 0.5) bark(pick(friends), pick(['나이스, 민준!', '명중!']), 1.6);
  };
  await until(() => killed >= rush.length);
  clearInterval(shout); state.onBoarKill = null; sq.mode = null;
  setObjective(null); $('hp').classList.add('hidden');
  hint('멧돼지 10마리를 모두 잡았다!', 3);
  bark(friends[0], '해냈다!!!', 2.4);
  await wait(2.2);

  // ---- promotion to 병장
  await fade(1, 0.9);
  setCine(true);
  boars.forEach(b => { b.root.visible = false; b.state = 'hidden'; });
  $('ammo').classList.add('hidden');
  const M = new THREE.Vector3(-1.5, 0, -6.2);
  minjun.root.position.copy(M); minjun.root.rotation.y = 0; minjun.setPose('parade');
  general.root.position.set(-1.5, 0, -3.9); general.root.rotation.y = Math.PI; general.setPose('handsBack');
  sergeant.root.position.set(0.2, 0, -4.2); sergeant.root.rotation.y = Math.PI - 0.5; sergeant.setPose('handsBack');
  friends.forEach((s, i) => {
    armed(s, false); s.walk = null;
    const x = -5.3 + (i % 4) * 1.0 + (i % 4 > 1 ? 3.6 : 0), z = -6.6 - Math.floor(i / 4) * 1.1;
    s.root.position.set(x, 0, z); s.root.rotation.y = 0.0; s.setPose('parade'); s.lookTarget = general.bones.head;
  });
  general.lookTarget = sergeant.bones.head; sergeant.lookTarget = general.bones.head; minjun.lookTarget = headPos(general);
  shot({ from: [-4.6, 1.7, -3.0], to: [-4.2, 1.6, -3.4], lookFrom: [-0.8, 1.4, -4.2], lookTo: [-0.8, 1.45, -4.1], dur: 3.2, fov: 40 });
  await fade(0, 0.9);
  general.playGesture('point', 2.4);
  await say('general', '어이, 거기! 진급시켜라!', { speaker: general, smile: 0.3 });
  shot({ from: frontCam(sergeant, 1.5, 0.3, -0.03), to: frontCam(sergeant, 1.25, 0.25, -0.03), lookFrom: headPos(sergeant, -0.08), dur: 2.0, fov: 35 });
  sergeant.playGesture('salute', 1.6);
  await say('sergeant', '넵!!', { speaker: sergeant, smile: 0.4 });
  sergeant.lookTarget = minjun.bones.head; general.lookTarget = minjun.bones.head;
  promote('sgt');
  shot({ from: frontCam(minjun, 1.6, 0.45, -0.05), to: frontCam(minjun, 1.2, 0.3, -0.05), lookFrom: headPos(minjun, -0.12), lookTo: headPos(minjun, -0.05), dur: 3, fov: 35 });
  await wait(1.2);
  minjun.eyesShut = true; setTimeout(() => { minjun.eyesShut = false; }, 700);
  await say('player', '하... 힘들다.', { speaker: minjun, smile: 0.25 });
  await caption('하지만 병장이 되었다.', 2.6);
  general.root.position.set(-4.8, 0, -4.3); faceToward(general, M); sergeant.root.position.set(1.8, 0, -4.4); faceToward(sergeant, M);
  // friends got promoted too
  friends.forEach(s => s.setRank('cpl'));
  shot({ from: [-2.0, 1.7, -3.6], to: [-2.0, 1.75, -4.2], lookFrom: [-2.0, 1.3, -7.0], lookTo: [-2.0, 1.4, -7.0], dur: 4, fov: 50 });
  friends.forEach((s, i) => { s.lookTarget = null; setTimeout(() => s.playGesture(i % 2 ? 'raiseHand' : 'clap', 2.2), i * 120); });
  bark(friends[0], '우리도 상병이다!!', 2.6);
  setTimeout(() => bark(friends[2], '민준아, 축하해!', 2.4), 700);
  setTimeout(() => bark(friends[5], '병장님이라고 불러야 하나?', 2.6), 1400);
  await caption('내 친구들도 승급했다.', 2.8);
  shot({ from: [-1.0, 1.6, -3.0], to: [-1.1, 1.65, -3.3], lookFrom: [-1.5, 1.4, -6.6], dur: 3, fov: 52 });
  minjun.root.rotation.y = 0; friends.forEach(s => { s.root.rotation.y = 0; s.playGesture('salute', 2.6); }); minjun.playGesture('salute', 2.6);
  await say('squad', '충성!!!', { speaker: minjun, smile: 0.7 });
  general.playGesture('salute', 1.8);
  await wait(1.2);
}

// ------------------------------------------------------------------ chapter 4: taekwondo sparring
// first-person kick rig: guard fists + a leg in a white dobok
const kickVM = new THREE.Group(); camera.add(kickVM); kickVM.visible = false;
const dobokMat = new THREE.MeshStandardMaterial({ color: 0xf3f2ec, roughness: 0.8 });
const fists = [-1, 1].map(s => {
  const g = new THREE.Group();
  const f = mergeByMaterial(buildHand(skinVM, { curl: [1.7, 1.7, 1.6], base: 0.25, thumb: 1.1, left: s < 0 }));
  f.scale.setScalar(1.15); g.add(f);
  const sl = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.05, 0.3, 14), dobokMat); sl.position.y = 0.19; g.add(sl);
  g.position.set(s * 0.17, -0.2, -0.36); g.rotation.set(1.25, 0, s * -0.25);
  kickVM.add(g); return g;
});
const legVM = new THREE.Group(); legVM.rotation.order = 'YXZ'; kickVM.add(legVM); legVM.visible = false;
{
  const th = new THREE.Mesh(new THREE.CapsuleGeometry(0.085, 0.5, 6, 14), dobokMat); th.position.y = -0.33; legVM.add(th);
  const shin = new THREE.Mesh(new THREE.CapsuleGeometry(0.07, 0.42, 6, 14), dobokMat); shin.position.y = -0.85; legVM.add(shin);
  const foot = new THREE.Mesh(new THREE.CapsuleGeometry(0.048, 0.13, 6, 12), skinVM); foot.position.set(0, -1.12, -0.06); foot.rotation.x = Math.PI / 2; legVM.add(foot);
}
kickVM.traverse(o => { if (o.isMesh) { o.castShadow = false; o.receiveShadow = false; } });
raycastBlock(kickVM);

const KICKS = {
  front: { name: '앞차기', D: 0.38, dmg: 9, reach: 1.8, arc: 0.55 },
  round: { name: '돌려차기', D: 0.55, dmg: 15, reach: 1.95, arc: 0.8 },
  spin: { name: '뒤후려차기', D: 0.85, dmg: 26, reach: 2.05, arc: 0.95, cd: 1.6 },
};
const spar = { active: false, foe: null, kick: null, last: null, spinCd: 0, spin: 0, lost: false };
function showKickName(text, blocked = false) {
  const k = $('kickName'); k.textContent = text; k.className = blocked ? 'blocked' : ''; k.classList.remove('hidden');
  k.style.animation = 'none'; void k.offsetWidth; k.style.animation = '';
}
function kick(type) {
  if (!spar.active || state.mode !== 'play' || spar.kick) return;
  if (type === 'spin' && spar.spinCd > 0) { showKickName('뒤후려차기 준비 중…', true); return; }
  spar.kick = { type, t: 0, hit: false };
  if (type === 'spin') spar.spinCd = KICKS.spin.cd;
  audio.swoosh();
  if (Math.random() < 0.35) bark(minjun, pick(['이얍!', '얍!', '하앗!']), 0.9);
}
function kickHit(type) {
  const o = spar.foe; if (!o || o.state === 'down' || o.state === 'ko') return;
  const K = KICKS[type];
  const to = o.s.root.position.clone().sub(state.pos); to.y = 0;
  const d = to.length();
  const fwd = new THREE.Vector3(-Math.sin(state.yaw), 0, -Math.cos(state.yaw));
  const ang = Math.acos(THREE.MathUtils.clamp(fwd.dot(to.clone().normalize()), -1, 1));
  if (d > K.reach || ang > K.arc) { showKickName(K.name + ' (빗나감)', true); spar.last = type; return; }
  const same = spar.last === type;
  spar.last = type;
  let block = o.block + (same ? 0.42 : 0);
  if (o.state === 'wind' || o.state === 'kick') block *= 0.25; // hard to block while attacking
  if (Math.random() < block) {
    showKickName('막혔다! ' + (same ? '(다른 발차기를 써 봐!)' : ''), true);
    o.hp -= K.dmg * 0.15; audio.impact();
    o.s.playGesture('nod', 0.4);
    if (same && Math.random() < 0.5) bark(o.s, pick(['같은 기술은 안 통해!', '보인다!', '어림없지!']), 1.4);
  } else {
    const combo = !same && spar.combo ? 1.25 : 1;
    o.hp -= K.dmg * combo;
    showKickName(K.name + (combo > 1 ? '! 연속기!' : '!'));
    audio.hit(); audio.impact(); state.shake = Math.max(state.shake, 0.3);
    $('hitmark').classList.remove('on'); void $('hitmark').offsetWidth; $('hitmark').classList.add('on');
    o.state = 'stagger'; o.t = 0; o.push = to.normalize().multiplyScalar(type === 'spin' ? 1.4 : type === 'round' ? 0.9 : 0.6);
    if (Math.random() < 0.3) bark(o.s, pick(['윽!', '아이고!', '크윽…']), 1.0);
  }
  spar.combo = !same;
  $('foeFill').style.width = Math.max(0, o.hp / o.max * 100) + '%';
  if (o.hp <= 0) { o.state = 'ko'; o.t = 0; audio.targetFall(); }
}
// opponent kick poses (merged over the 'guard' stance)
function foePose(o, phase, u) {
  const R = o.kickType === 'round';
  if (phase === 'wind') return { thighR: [-1.3 * u, 0, R ? 0.5 * u : 0.15], kneeR: [1.9 * u, 0, 0], spine: [0.0, 0.25 - (R ? 0.5 * u : 0), 0] };
  if (phase === 'kick') return { thighR: [-1.45, 0, R ? 1.0 : 0.15], kneeR: [0.15, 0, 0], spine: [-0.12, R ? -0.5 : 0.2, 0], thighL: [-0.1, 0, -0.05], kneeL: [0.15, 0, 0] };
  if (phase === 'stagger') return { spine: [-0.35 * u, 0.25, 0], head: [-0.3 * u, 0, 0] };
  return null;
}
function playerHitBy(o) {
  if (state.mode !== 'play') return;
  state.hp -= o.atk; audio.impact(); state.shake = 0.8;
  const d = $('dmg'); d.classList.add('on'); setTimeout(() => d.classList.remove('on'), 90);
  const away = state.pos.clone().sub(o.s.root.position).setY(0).normalize();
  state.vel.addScaledVector(away, 5);
  if (state.hp <= 0) spar.lost = true;
}
function updateSpar(dt) {
  if (!spar.foe) return;
  const D = world.dojang;
  spar.spinCd = Math.max(0, spar.spinCd - dt);
  // ---- player kick animation
  const k = spar.kick;
  legVM.visible = !!k;
  spar.spin = 0;
  if (k) {
    const K = KICKS[k.type]; k.t += dt; const u = Math.min(1, k.t / K.D);
    const e = Math.sin(Math.PI * u);
    if (k.type === 'front') { legVM.position.set(0.1, -0.95 + 0.25 * e, -0.1); legVM.rotation.set(1.5 * e, 0, 0); }
    else if (k.type === 'round') { legVM.position.set(0.15, -0.9 + 0.25 * e, -0.05); legVM.rotation.set(1.4 * e, -1.4 + 2.0 * u, -0.3 * e); }
    else { spar.spin = Math.PI * 2 * THREE.MathUtils.smoothstep(u, 0, 0.75); const v = THREE.MathUtils.clamp((u - 0.45) / 0.55, 0, 1); legVM.visible = v > 0; const ev = Math.sin(Math.PI * v); legVM.position.set(-0.1, -0.9 + 0.3 * ev, -0.05); legVM.rotation.set(1.45 * ev, 1.3 - 1.9 * v, 0.3 * ev); }
    fists.forEach((f, i) => { f.position.y = -0.2 - 0.06 * e; f.rotation.z = (i ? -0.25 : 0.25) - 0.2 * e; });
    if (!k.hit && u >= (k.type === 'spin' ? 0.78 : 0.5)) { k.hit = true; kickHit(k.type); }
    if (u >= 1) spar.kick = null;
  }
  if (!spar.active) return;
  // keep the player on the mat
  const C = D.center, H = D.half + 0.6;
  state.pos.x = THREE.MathUtils.clamp(state.pos.x, C.x - H, C.x + H); state.pos.z = THREE.MathUtils.clamp(state.pos.z, C.z - H, C.z + H);
  // ---- opponent AI
  const o = spar.foe, s = o.s, r = s.root;
  const to = state.pos.clone().sub(r.position); to.y = 0;
  const d = to.length(), dir = to.clone().normalize();
  if (o.state !== 'ko' && o.state !== 'down') {
    const ty = Math.atan2(to.x, to.z), dy = Math.atan2(Math.sin(ty - r.rotation.y), Math.cos(ty - r.rotation.y));
    r.rotation.y += THREE.MathUtils.clamp(dy, -dt * 6, dt * 6);
  }
  o.t += dt;
  switch (o.state) {
    case 'circle': {
      o.strafe += dt * o.speed * 0.6;
      const want = d - 1.55;
      const side = new THREE.Vector3(dir.z, 0, -dir.x).multiplyScalar(Math.sin(o.strafe) * 0.8);
      r.position.addScaledVector(dir, THREE.MathUtils.clamp(want, -1, 1) * o.speed * dt).addScaledVector(side, o.speed * 0.6 * dt);
      s.override = null;
      o.next -= dt;
      if (o.next <= 0 && d < 2.4) { o.state = 'wind'; o.t = 0; o.kickType = Math.random() < 0.5 ? 'front' : 'round'; if (Math.random() < 0.4) bark(s, pick(['이얍!', '받아라!', '얍!']), 0.9); }
      break;
    }
    case 'wind': s.override = foePose(o, 'wind', Math.min(1, o.t / o.windT)); r.position.addScaledVector(dir, Math.min(d - 1.0, 1.5) * dt * 0.8); if (o.t >= o.windT) { o.state = 'kick'; o.t = 0; o.landed = false; } break;
    case 'kick':
      s.override = foePose(o, 'kick', 1);
      if (!o.landed && o.t > 0.08) { o.landed = true; audio.blip(); if (d < 1.95) playerHitBy(o); else showKickName('피했다!', true); }
      if (o.t >= 0.32) { o.state = 'recover'; o.t = 0; }
      break;
    case 'recover': s.override = null; if (o.t >= 0.45) { o.state = 'circle'; o.next = o.gap[0] + Math.random() * (o.gap[1] - o.gap[0]); } break;
    case 'stagger': {
      const u = 1 - o.t / 0.45; s.override = foePose(o, 'stagger', Math.max(0, u));
      if (o.push) r.position.addScaledVector(o.push, dt * 2.2 * Math.max(0, u));
      if (o.t >= 0.45) { o.state = 'circle'; o.next = Math.max(o.next, 0.4); }
      break;
    }
    case 'ko': { // topple backwards
      const u = Math.min(1, o.t / 0.6);
      s.override = { spine: [-0.3, 0, 0], thighL: [0.1, 0, -0.1], thighR: [-0.2, 0, 0.1], kneeL: [0.2, 0, 0], kneeR: [0.4, 0, 0], shoulderL: [-0.3, 0, -0.9], shoulderR: [-0.3, 0, 0.9], elbowL: [-0.3, 0, 0], elbowR: [-0.3, 0, 0] };
      r.rotation.x = -1.42 * u * u; r.position.y = 0.1 * u;
      if (u >= 1) { o.state = 'down'; audio.impact(); }
      break;
    }
  }
  r.position.x = THREE.MathUtils.clamp(r.position.x, C.x - H, C.x + H); r.position.z = THREE.MathUtils.clamp(r.position.z, C.z - H, C.z + H);
}
function toDobok(s) {
  if (s.aim) s.setAim(false);
  s.setOutfit('dobok'); s.setGear(false); s.override = null; s.walk = null; s.lookTarget = null;
  s.root.rotation.x = 0; s.root.position.y = 0; s.root.visible = true;
}
function setKickButtons(on) {
  const L = on ? ['돌려차기', '뒤후려', '앞차기'] : ['조준', '재장전', '사격'];
  ['btnAim', 'btnReload', 'btnFire'].forEach((id, i) => { $(id).textContent = L[i]; });
}
// one bout; resolves true when the opponent is knocked down (retries after a loss)
async function bout(cfg, idx) {
  const D = world.dojang, C = D.center, s = cfg.s;
  for (let attempt = 0; ; attempt++) {
    setCine(true);
    state.hp = 100; spar.lost = false; spar.kick = null; spar.last = null; spar.combo = false; spar.spinCd = 0;
    toDobok(s); s.setPose('guard');
    s.root.position.set(C.x, 0, C.z - 1.1); s.root.rotation.set(0, 0, 0);
    minjun.root.position.set(C.x, 0, C.z + 1.1); minjun.root.rotation.set(0, Math.PI, 0); minjun.setPose('parade'); minjun.lookTarget = headPos(s);
    sergeant.root.position.set(C.x + 2.6, 0, C.z); faceToward(sergeant, C); sergeant.setPose('handsBack'); sergeant.lookTarget = null;
    s.setPose('parade'); s.lookTarget = minjun.bones.head;
    shot({ from: [C.x - 3.6, 1.5, C.z + 0.4], to: [C.x - 3.2, 1.45, C.z + 0.2], lookFrom: [C.x, 1.1, C.z], lookTo: [C.x, 1.15, C.z], dur: 3, fov: 42 });
    $('foeName').textContent = `${idx + 1}번째 상대 · ${s.p.name}`; $('foeFill').style.width = '100%';
    if (attempt === 0) await fade(0, idx === 0 ? 0.8 : 0.5);
    if (attempt > 0) { await fade(0, 0.6); await say('sergeant', '다시! 이번엔 집중해라, 김민준!', { speaker: sergeant, smile: 0 }); }
    sergeant.playGesture('raiseHand', 1.2);
    await say('sergeant', '차렷! 경례!', { speaker: sergeant, smile: 0 });
    // bow
    for (const f of [s, minjun]) f.override = { spine: [0.55, 0, 0], neck: [0.2, 0, 0] };
    await wait(0.9);
    s.override = null; minjun.override = null;
    shot({ from: frontCam(s, 2.0, 0.4, -0.1), to: frontCam(s, 1.7, 0.3, -0.1), lookFrom: headPos(s, -0.2), dur: 2.0, fov: 38 });
    s.setPose('guard');
    if (cfg.taunt) { await wait(0.2); bark(s, cfg.taunt, 2.2); }
    await say('sergeant', '준비… 시작!', { speaker: sergeant, smile: 0 });
    // fight
    const o = { s, hp: cfg.hp, max: cfg.hp, atk: cfg.atk, gap: cfg.gap, block: cfg.block, speed: cfg.speed, windT: cfg.windT, state: 'circle', t: 0, next: 1.2, strafe: Math.random() * 6 };
    spar.foe = o; spar.active = true;
    state.pos.set(C.x, 0, C.z + 1.1); state.yaw = 0; state.pitch = -0.05; state.vel.set(0, 0, 0);
    camera.position.copy(eyeFromState()); camera.lookAt(fpLookPoint()); camera.fov = 70; camera.updateProjectionMatrix();
    setCine(false);
    $('hp').classList.remove('hidden'); $('foe').classList.remove('hidden');
    setObjective(`겨루기 ${idx + 1}/3 · ${s.p.name} 쓰러뜨리기`);
    if (idx === 0 && attempt === 0) hint(isTouch ? '<b>앞차기</b> · <b>돌려차기</b> · <b>뒤후려</b> 버튼으로 발차기 — 같은 기술만 쓰면 막힌다!' : '<kbd>좌클릭</kbd> 앞차기 · <kbd>우클릭</kbd> 돌려차기 · <kbd>E</kbd> 뒤후려차기 — 같은 기술만 쓰면 막힌다! 상대가 다리를 들면 뒤로 피하자', 10);
    const cheer = setInterval(() => { if (state.mode === 'play') { const w = pick(spar.watchers); bark(w, pick(['민준아, 발 높여!', '돌려차기!', '피해!', '좋아, 한 번 더!', '이야, 빠르다!', '힘내라!'])); } }, 3600);
    await until(() => o.state === 'down' || spar.lost);
    clearInterval(cheer);
    spar.active = false; setObjective(null); hideHint();
    if (o.state === 'down') {
      bark(pick(spar.watchers), pick(['와아아!', '한 방에 갔다!', '민준이 이겼다!']), 2.0);
      await wait(1.2);
      return true;
    }
    // lost: try again
    await fade(1, 0.6);
    hint('쓰러졌다! 숨을 고르고 다시 해 보자.', 3);
    s.override = null;
  }
}

async function chapter4(from = null) {
  const D = world.buildDojang(), C = D.center;
  saveCheckpoint(from || 'tkd');
  await fade(1, 0.8);
  setCine(true);
  world.setNight(false); state.night = false; flashlight.intensity = 0;
  boars.forEach(b => { b.state = 'hidden'; b.root.visible = false; });
  general.root.visible = false; sq.mode = null; state.onBoarKill = null; state.shooting = false;
  $('ammo').classList.add('hidden'); $('hp').classList.add('hidden');
  sergeant.override = null; sergeant.root.position.y = 0; if (sergeant.aim) sergeant.setAim(false); sgtRifle.visible = false;
  // the squad in doboks around the mat
  const ring = [[-1.6, -2.6], [0, -2.9], [1.6, -2.6], [-3.6, 0.2], [-3.6, 1.6], [3.7, 1.8], [-1.6, 3.2], [1.6, 3.2]];
  friends.forEach((s, i) => { toDobok(s); s.setRank('cpl'); s.root.position.set(C.x + ring[i][0], 0, C.z + ring[i][1]); faceToward(s, C); s.setPose('handsBack'); });
  const foes = [
    { s: friends[1], hp: 55, atk: 9, gap: [2.0, 3.2], block: 0.12, speed: 1.4, windT: 0.55, taunt: '살살 해 줘, 민준아!' },
    { s: friends[3], hp: 75, atk: 11, gap: [1.6, 2.6], block: 0.22, speed: 1.7, windT: 0.48, taunt: '이번엔 내가 이긴다!' },
    { s: friends[4], hp: 95, atk: 13, gap: [1.2, 2.1], block: 0.3, speed: 2.0, windT: 0.42, taunt: '부대 태권도 에이스, 한승민이다!' },
  ];
  spar.watchers = friends.filter(f => !foes.some(c => c.s === f));
  toDobok(minjun); minjun.setGear(false);

  if (!from) {
    await caption('다음 날', 2.0);
    shot({ from: [-6, 3.2, 14], to: [-4, 2.6, 12], lookFrom: [2, 1.2, 4], lookTo: [3, 1.0, 6], dur: 6, fov: 50 });
    friends.forEach((s, i) => { s.setPose(i % 2 ? 'guard' : 'idle'); });
    await fade(0, 1.2);
    await caption('오늘은 업무날이다.', 2.6);
    // warm-up on the mat
    minjun.root.position.set(C.x - 0.8, 0, C.z + 1.6); faceToward(minjun, C); minjun.setPose('guard');
    const practice = setInterval(() => { const s = pick(spar.watchers); s.override = { thighR: [-1.4, 0, 0.3], kneeR: [0.2, 0, 0] }; s.setPose('guard'); setTimeout(() => { s.override = null; }, 450); if (Math.random() < 0.4) bark(s, pick(['이얍!', '얍!', '하나! 둘!'])); }, 700);
    shot({ from: frontCam(minjun, 2.2, 0.8, 0), to: frontCam(minjun, 1.5, 0.5, -0.02), lookFrom: headPos(minjun, -0.25), lookTo: headPos(minjun, -0.1), dur: 3.4, fov: 40 });
    await caption('나는 태권도를 한다.', 2.6);
    shot({ from: [C.x + 4.5, 2.4, C.z + 4.5], to: [C.x + 4.0, 2.2, C.z + 4.0], lookFrom: [C.x, 0.8, C.z], dur: 4, fov: 46 });
    await caption('오늘은 겨루기 시간이다.', 2.6);
    clearInterval(practice);
    friends.forEach(s => { s.override = null; s.setPose('handsBack'); faceToward(s, C); });
    sergeant.root.position.set(C.x + 2.6, 0, C.z); faceToward(sergeant, minjun.root.position); sergeant.setPose('idle'); sergeant.lookTarget = minjun.bones.head;
    shot({ from: frontCam(sergeant, 2.0, -0.5, -0.05), to: frontCam(sergeant, 1.4, -0.35, -0.03), lookFrom: headPos(sergeant, -0.15), lookTo: headPos(sergeant, -0.05), dur: 2.6, fov: 36 });
    await say('sergeant', '자, 겨루기 시간이다! 김민준, 앞으로!', { speaker: sergeant, smile: 0.3 });
    minjun.setPose('parade'); faceToward(minjun, sergeant.root.position); minjun.lookTarget = headPos(sergeant);
    shot({ from: frontCam(minjun, 1.5, 0.4, -0.02), to: frontCam(minjun, 1.2, 0.3, -0.02), lookFrom: headPos(minjun, -0.08), dur: 2.2, fov: 36 });
    minjun.playGesture('salute', 1.8);
    await say('player', '네! 병장 김민준!', { speaker: minjun, smile: 0.4 });
    shot({ from: frontCam(sergeant, 1.5, -0.35, -0.03), lookFrom: headPos(sergeant, -0.05), dur: 2.0, fov: 34 });
    sergeant.playGesture('point', 2.2);
    await say('sergeant', '세 명을 연달아 상대한다. 앞차기, 돌려차기, 뒤후려차기… 여러 가지 발차기로 때려눕혀라!', { speaker: sergeant, smile: 0.1 });
    await say('sergeant', '같은 기술만 쓰면 막힌다. 상대가 다리를 들면 뒤로 빠져!', { speaker: sergeant, smile: 0.1 });
    bark(friends[0], '오, 민준이 시작한다!');
  }
  // ---- three bouts
  saveCheckpoint('spar');
  state.melee = true; setKickButtons(true);
  for (let i = 0; i < foes.length; i++) {
    await bout(foes[i], i);
    if (i < foes.length - 1) {
      setCine(true); $('foe').classList.add('hidden');
      const f = foes[i].s;
      shot({ from: frontCam(sergeant, 1.8, 0.5, -0.05), lookFrom: headPos(sergeant, -0.1), dur: 2.2, fov: 36 });
      sergeant.playGesture('raiseHand', 1.4);
      await say('sergeant', `그만! 승, 김민준! 다음!`, { speaker: sergeant, smile: 0.4 });
      f.override = null; f.root.rotation.x = 0; f.root.position.y = 0; f.setPose('handsBack');
      f.root.position.set(C.x + ring[friends.indexOf(f)][0], 0, C.z + ring[friends.indexOf(f)][1]); faceToward(f, C);
      bark(f, pick(['아이고… 허리야.', '민준이 너무 세!']), 2.2);
      await fade(1, 0.5);
    }
  }
  state.melee = false; setKickButtons(false); kickVM.visible = false;
  $('hp').classList.add('hidden'); $('foe').classList.add('hidden');

  // ---- ending: "어이, 훈련해야겠다 친구!"
  const last = foes[2].s;
  setCine(true);
  last.root.rotation.x = 0; last.root.position.set(C.x, 0, C.z - 1.0); last.root.rotation.y = 0;
  last.override = { thighL: [-1.45, 0, -0.18], thighR: [-1.2, 0, 0.12], kneeL: [0.25, 0, 0], kneeR: [1.3, 0, 0], ankleL: [0.3, 0, 0], ankleR: [-0.2, 0, 0], spine: [-0.18, 0, 0], shoulderL: [0.3, 0, -0.3], shoulderR: [0.3, 0, 0.3] };
  last.root.position.y = 0.16 - 0.98 * last.p.height; last.smile = 0;
  minjun.root.position.set(C.x + 0.3, 0, C.z + 0.3); faceToward(minjun, last.root.position); minjun.setPose('handOnHip'); minjun.lookTarget = headPos(last, -0.5);
  last.lookTarget = minjun.bones.head;
  sergeant.root.position.set(C.x + 2.6, 0, C.z); faceToward(sergeant, C);
  shot({ from: [C.x - 2.4, 1.3, C.z + 0.6], to: [C.x - 2.1, 1.25, C.z + 0.4], lookFrom: [C.x + 0.1, 0.8, C.z - 0.3], dur: 3, fov: 40 });
  await fade(0, 0.8);
  sergeant.playGesture('raiseHand', 1.6);
  await say('sergeant', '그만! 3연승, 김민준!', { speaker: sergeant, smile: 0.6 });
  bark(friends[0], '와아아아!', 2.2); setTimeout(() => bark(friends[5], '병장님 최고!', 2.2), 600);
  shot({ from: frontCam(minjun, 1.6, 0.45, -0.05), to: frontCam(minjun, 1.25, 0.35, -0.05), lookFrom: headPos(minjun, -0.1), lookTo: headPos(minjun, -0.05), dur: 3, fov: 36 });
  minjun.playGesture('thumbsUp', 2.4);
  await say('player', '어이, 훈련해야겠다 친구!', { speaker: minjun, smile: 1 });
  shot({ from: [C.x - 0.8, 0.9, C.z + 0.5], to: [C.x - 0.7, 0.85, C.z + 0.3], lookFrom: headPos(last, -0.05), dur: 2.4, fov: 36 });
  bark(last, '으윽… 다음엔 꼭 이긴다!', 2.6);
  await wait(2.2);
  friends.forEach((s, i) => { if (s !== last) setTimeout(() => s.playGesture(i % 2 ? 'clap' : 'raiseHand', 2), i * 100); });
  bark(friends[2], '하하하! 승민이 완전 졌네!', 2.4);
  await wait(2.4);
}

// ================================================================== WAR (chapters 7+): troopers, AI, artillery, cover
Trooper.shadows = !isTouch;
const war = { mode: 'defense', invuln: 0, ours: 0, theirs: 0, foeKills: {}, active: false, cfg: null, enemies: [], allies: [], named: [], wave: 0, toSpawn: 0, spawnT: 0, kills: 0, hitT: 9, shellT: 3, won: false, down: false, area: null, timeLeft: 0, objT: 0, deadAllies: 0 };
const tpool = { enemy: [], ally: [], opfor: [] };
function trooper(f) {
  let t = tpool[f].find(t => !t.inUse);
  if (!t) { t = new Trooper(f); scene.add(t.root); tpool[f].push(t); }
  t.inUse = true; t.reset(); t.gone = 0; t.elite = false; t.boss = false; t.at = false; t.home = null; t.tgt = null; t._tgt = null; t.team = f === 'ally' ? 'ally' : 'enemy'; t.root.scale.setScalar(1); return t;
}
function freeTroopers() { for (const k in tpool) for (const t of tpool[k]) { t.inUse = false; t.root.visible = false; } war.enemies = []; war.allies = []; }
// tracers: short glowing segments that fly from muzzle to target
const tracerMat = new THREE.LineBasicMaterial({ color: 0xffd27a, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false });
const tracers = Array.from({ length: 28 }, () => {
  const g = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]);
  const l = new THREE.Line(g, tracerMat); l.visible = false; l.frustumCulled = false; l.raycast = () => {}; scene.add(l);
  return { l, a: new THREE.Vector3(), d: new THREE.Vector3(), len: 0, u: 0 };
});
let tracerI = 0;
function tracer(a, b) {
  const T = tracers[tracerI++ % tracers.length];
  T.a.copy(a); T.d.copy(b).sub(a); T.len = T.d.length(); T.d.divideScalar(T.len || 1); T.u = 0; T.l.visible = true;
}
function updateTracers(dt) {
  for (const T of tracers) {
    if (!T.l.visible) continue;
    T.u += dt * 280;
    if (T.u > T.len) { T.l.visible = false; continue; }
    const p = T.l.geometry.attributes.position;
    const s = Math.max(0, T.u - 3.5);
    p.setXYZ(0, T.a.x + T.d.x * s, T.a.y + T.d.y * s, T.a.z + T.d.z * s);
    p.setXYZ(1, T.a.x + T.d.x * T.u, T.a.y + T.d.y * T.u, T.a.z + T.d.z * T.u); p.needsUpdate = true;
  }
}
// explosions: fireball, smoke, light, crater, shake, damage
const boomLight = new THREE.PointLight(0xffa050, 0, 30, 1.6); scene.add(boomLight);
const booms = [];
const craters = [];
function boomSprite(tex, additive) {
  let b = booms.find(b => !b.sp.visible && b.add === additive);
  if (!b) {
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending }));
    sp.raycast = () => {}; scene.add(sp); b = { sp, add: additive, v: new THREE.Vector3(), t: 0, life: 1, s0: 1, s1: 2 }; booms.push(b);
  }
  b.sp.visible = true; b.t = 0; return b;
}
function updateBooms(dt) {
  for (const b of booms) {
    if (!b.sp.visible) continue;
    b.t += dt; const u = b.t / b.life;
    if (u >= 1) { b.sp.visible = false; continue; }
    b.sp.position.addScaledVector(b.v, dt); b.v.multiplyScalar(Math.exp(-dt * 1.5));
    const s = b.s0 + (b.s1 - b.s0) * Math.sqrt(u); b.sp.scale.set(s, s, 1);
    b.sp.material.opacity = b.add ? (1 - u) : 0.85 * (1 - u) * Math.min(1, u * 6);
  }
  if (boomLight.intensity > 0) boomLight.intensity = Math.max(0, boomLight.intensity - dt * 160);
}
function explode(p, dmg = 40, radius = 5, o = {}) {
  const d = camera.position.distanceTo(p);
  if (!o.quiet) audio.explosion(THREE.MathUtils.clamp(9 / Math.max(1, d), 0.15, 1));
  const air = p.y > 2.5, fy = air ? p.y : 1.0;
  const f = boomSprite(world.fireTex, true); f.sp.position.set(p.x, fy, p.z); f.v.set(0, 3, 0); f.life = 0.45; f.s0 = 2; f.s1 = 7;
  for (let i = 0; i < 6; i++) {
    const s = boomSprite(world.smokeTex, false); s.sp.position.set(p.x, (air ? p.y : 0.6) + Math.random(), p.z);
    s.v.set((Math.random() - 0.5) * 5, 3 + Math.random() * 4, (Math.random() - 0.5) * 5); s.life = 2.2 + Math.random() * 1.5; s.s0 = 1.5; s.s1 = 6 + Math.random() * 3;
    s.sp.material.rotation = Math.random() * 6;
  }
  boomLight.position.set(p.x, fy + 1, p.z); boomLight.intensity = 60;
  if (!air) {
    if (craters.length > 36) craters.shift().removeFromParent();
    craters.push(world.addCrater(scene, p.x, p.z, 1.1 + Math.random() * 0.6));
  }
  state.shake = Math.max(state.shake, THREE.MathUtils.clamp(1.8 - d / 10, 0, 1.8));
  if (!o.byPlayer && o.team !== 'ally' && war.active && !war.down && state.mode === 'play' && (war.invuln ?? 0) <= 0) {
    const pd = veh.on ? Math.max(0, p.distanceTo(veh.pos) - (veh.type === 'tank' ? 1.6 : 2.2)) : Math.hypot(state.pos.x - p.x, state.pos.z - p.z);
    if (pd < radius) hurtPlayer(dmg * (1 - pd / radius) + (dmg > 0 ? 4 : 0));
  }
  const friendly = o.byPlayer || o.team === 'ally';
  const kr = o.byPlayer ? radius * 0.75 : Math.min(3.2, radius);
  for (const t of [...war.enemies, ...war.allies]) {
    if (!t.alive || t.root.position.distanceTo(p) >= kr) continue;
    const isEnemy = t.faction !== 'ally';
    if (friendly && !isEnemy) continue;
    if (o.team === 'enemy' && isEnemy) continue;
    t.die();
    if (isEnemy) { if (friendly) onEnemyKilled(t, !!o.byPlayer); else war.shellKills = (war.shellKills || 0) + 1; }
    else onAllyDown(t);
  }
  if (!o.noFoe) for (const fo of foes) {
    if (fo.dead || fo === o.skip || (o.team && fo.team === o.team) || (o.byPlayer && fo.team !== 'enemy')) continue;
    const fd = Math.max(0, p.distanceTo(fo.pos) - fo.model.radius * 0.5);
    if (fd < radius) damageFoe(fo, (o.vdmg ?? 0.5) * (1 - fd / radius), !!o.byPlayer);
  }
}
// incoming shell: whistle + red warning ring on the ground, then the blast
const ringMat = new THREE.MeshBasicMaterial({ color: 0xff3a20, transparent: true, opacity: 0.6, depthWrite: false, side: THREE.DoubleSide });
const shells = [];
function shellAt(p, delay = 1.4) {
  const ring = new THREE.Mesh(new THREE.RingGeometry(3.6, 4.0, 40), ringMat.clone()); ring.rotation.x = -Math.PI / 2; ring.position.set(p.x, 0.04, p.z); ring.raycast = () => {}; scene.add(ring);
  audio.incoming(delay);
  shells.push({ p: p.clone(), t: delay, ring });
}
function updateShells(dt) {
  for (let i = shells.length - 1; i >= 0; i--) {
    const s = shells[i]; s.t -= dt;
    s.ring.material.opacity = 0.35 + 0.35 * Math.abs(Math.sin(s.t * 12)); s.ring.scale.setScalar(0.6 + 0.4 * Math.max(0, 1 - s.t / 1.4));
    if (s.t <= 0) { s.ring.removeFromParent(); s.ring.geometry.dispose(); shells.splice(i, 1); explode(s.p, war.cfg?.shellDmg ?? 40); }
  }
}
// 2D segment vs box (slab test)
function segBox(ax, az, bx, bz, b) {
  let t0 = 0, t1 = 1; const dx = bx - ax, dz = bz - az;
  for (const [p, d, mn, mx] of [[ax, dx, b.minX, b.maxX], [az, dz, b.minZ, b.maxZ]]) {
    if (Math.abs(d) < 1e-6) { if (p < mn || p > mx) return false; continue; }
    let u0 = (mn - p) / d, u1 = (mx - p) / d; if (u0 > u1) [u0, u1] = [u1, u0];
    t0 = Math.max(t0, u0); t1 = Math.min(t1, u1); if (t0 > t1) return false;
  }
  return true;
}
// is the player tucked in behind cover, relative to a shooter at src?
function inCover(src) {
  for (const b of war.area?.cover || []) {
    const cx = THREE.MathUtils.clamp(state.pos.x, b.minX, b.maxX), cz = THREE.MathUtils.clamp(state.pos.z, b.minZ, b.maxZ);
    if (Math.hypot(state.pos.x - cx, state.pos.z - cz) > 1.9) continue;
    if (segBox(src.x, src.z, state.pos.x, state.pos.z, b)) return true;
  }
  return false;
}
function hurtPlayer(dmg) {
  if (war.down || state.mode !== 'play' || (war.invuln ?? 0) > 0) return;
  state.hp -= dmg; war.hitT = 0; state.shake = Math.max(state.shake, 0.35);
  audio.impact();
  const d = $('dmg'); d.classList.add('on'); setTimeout(() => d.classList.remove('on'), 90);
  if (state.hp <= 0) { if (war.mode === 'defense') warDown(); else fieldDown(); }
}
async function warDown() {
  war.down = true;
  await fade(1, 0.5);
  hint('쓰러졌다! 숨을 고르고 이번 웨이브를 다시 시작한다.', 4);
  for (const e of war.enemies) if (e.alive) { e.inUse = false; e.root.visible = false; e.state = 'dead'; }
  war.enemies = war.enemies.filter(e => e.inUse);
  shells.forEach(s => { s.ring.removeFromParent(); }); shells.length = 0;
  state.hp = 100; state.ammo = 30; state.reserve = Math.max(state.reserve, 180); state.reloading = 0;
  state.pos.copy(war.area.start); state.vel.set(0, 0, 0); state.yaw = 0; state.pitch = 0;
  if (!war.cfg.survive) war.toSpawn = war.cfg.waves[war.wave]; else war.timeLeft = Math.max(war.timeLeft, war.cfg.survive * 0.5);
  war.spawnT = 1.5; war.shellT = 5;
  await fade(0, 0.6);
  war.down = false;
}
function rnd(a, b) { return a + Math.random() * (b - a); }
function spawnEnemy() {
  const C = war.cfg, A = war.area;
  const t = trooper(C.faction || 'enemy');
  const sp = pick(A.spawns);
  t.root.position.set(rnd(sp[0], sp[1]), 0, rnd(sp[2], sp[3]));
  t.hp = C.hp || 2;
  if (C.elite && Math.random() < C.elite) { t.elite = true; t.hp += 2; t.root.scale.setScalar(1.06); }
  t.speed = rnd(3.0, 3.8) * (C.speed || 1);
  t.state = 'advance'; t.moveTo = new THREE.Vector3(rnd(A.posts[0], A.posts[1]), 0, rnd(A.posts[2], A.posts[3]));
  t.fireT = rnd(1.5, 3.5); t.repost = rnd(8, 15); t.kneel = Math.random() < 0.5;
  war.enemies.push(t);
  return t;
}
function spawnBoss() {
  const C = war.cfg, A = war.area;
  const t = trooper('enemy'); t.boss = true; t.hp = C.boss.hp; t.root.scale.setScalar(1.18); t.speed = 2.4;
  t.root.position.set(0, 0, A.spawns[0][2]); t.state = 'advance'; t.moveTo = new THREE.Vector3(0, 0, A.posts[2] + 4); t.fireT = 2; t.repost = 10; t.kneel = false;
  war.enemies.push(t); war.boss = t;
  $('foeName').textContent = C.boss.name; $('foeFill').style.width = '100%'; $('foe').classList.remove('hidden');
  return t;
}
function startWave(i) {
  war.wave = i; war.toSpawn = war.cfg.survive ? Math.min(4, war.cfg.max) : war.cfg.waves[i]; war.spawnT = 0.5;
  if (i > 0) {
    state.reserve = Math.min(360, state.reserve + 90);
    hint(`<b>적 증원!</b> 웨이브 ${i + 1}/${war.cfg.waves.length} · 탄약 보급`, 3);
    const s = pick(alive(war.named)); if (s) bark(s, pick(['또 온다!', '적 증원이다!', '정신 차려, 또 몰려온다!', '탄약 챙겨!']));
  }
}
function onEnemyKilled(t, byPlayer) {
  if (byPlayer) war.kills++;
  if (war.mode !== 'defense') {
    war.ours++;
    if (byPlayer) { state.reserve = Math.min(400, state.reserve + 8); feed(`<b>김민준</b> ▸ ${t.boss ? '적 지휘관' : t.at ? '적 대전차병' : t.elite ? '적 정예병' : '적 보병'}${war.lastHead ? ' <i>헤드샷</i>' : ''}`, 'me'); }
    else if (war.mode === 'dm' && Math.random() < 0.5) feed(`아군 ▸ 적 보병`);
  }
  if (t.boss) { $('foe').classList.add('hidden'); war.boss = null; }
  if (byPlayer && Math.random() < 0.18) { const s = pick(alive(war.named)); if (s) bark(s, pick(['잡았다!', '나이스, 민준아!', '하나 처리!', '좋아!'])); }
}
function onAllyDown(t) {
  war.deadAllies++;
  if (war.mode === 'dm') { war.theirs++; if (Math.random() < 0.6) feed('적 ▸ 아군 병사', 'bad'); }
  if (Math.random() < 0.6) { const s = pick(alive(war.named)); if (s) bark(s, pick(['아군이 쓰러졌다!', '의무병!!', '젠장…!', '엎드려!'])); }
}
function liveEnemies() { return war.enemies.filter(e => e.alive); }
function nearest(list, p, maxD = 80) { let best = null, bd = maxD; for (const t of list) { const d = t.root.position.distanceTo(p); if (d < bd) { bd = d; best = t; } } return best; }
let warShotT = 0;
function warGunSound(p) {
  const d = camera.position.distanceTo(p);
  if (elapsed - warShotT > 0.06) { warShotT = elapsed; audio.gunshot(THREE.MathUtils.clamp(4 / Math.max(1, d), 0.08, 0.5)); }
}
const _m = new THREE.Vector3(), _t = new THREE.Vector3();
function updateWar(dt) {
  updateTracers(dt); updateBooms(dt); updateShells(dt); updateProjs(dt);
  // fallen troopers sink away after a while (keeps the scene light)
  for (const k in tpool) for (const t of tpool[k]) {
    if (!t.inUse) continue;
    t.update(dt);
    if (!t.alive) { t.gone += dt; if (t.gone > 7) { t.root.position.y -= dt * 0.25; if (t.gone > 9.5) { t.inUse = false; t.root.visible = false; } } }
  }
  if (!war.active) return;
  if (war.mode !== 'defense') { updateField(dt); return; }
  updateAmbient(dt);
  const C = war.cfg, A = war.area, playing = state.mode === 'play' && !war.down;
  if (!playing) return;
  // regen
  war.hitT += dt; if (war.hitT > 4 && state.hp < 100) state.hp = Math.min(100, state.hp + 11 * dt);
  // spawning / waves / win
  const live = liveEnemies();
  if (C.survive) {
    war.timeLeft -= dt;
    if (war.timeLeft > 0 && live.length + war.toSpawn < C.max) war.toSpawn++;
    if (war.timeLeft <= 0) { war.toSpawn = 0; if (!war.retreat) { war.retreat = true; for (const e of live) { e.state = 'retreat'; e.moveTo = new THREE.Vector3(e.root.position.x, 0, A.spawns[0][2] - 10); e.speed = 4; } } }
  }
  if (war.toSpawn > 0) { war.spawnT -= dt; if (war.spawnT <= 0) { spawnEnemy(); war.toSpawn--; war.spawnT = rnd(0.3, 0.8); } }
  if (!C.survive) {
    if (war.toSpawn === 0 && live.length <= (C.overlap ?? 1) && war.wave < C.waves.length - 1) startWave(war.wave + 1);
    if (C.boss && war.wave === C.waves.length - 1 && !war.bossSpawned && war.toSpawn === 0) { war.bossSpawned = true; spawnBoss(); hint(`<b>${C.boss.name}</b> 등장! 집중 사격!`, 4); }
    if (war.toSpawn === 0 && live.length === 0 && war.wave === C.waves.length - 1 && (!C.boss || war.bossSpawned)) war.won = true;
  } else if (war.retreat && (live.length === 0 || war.timeLeft < -4)) { for (const e of live) { e.inUse = false; e.root.visible = false; e.state = 'dead'; } war.won = true; }
  if (war.boss) $('foeFill').style.width = Math.max(0, war.boss.hp / C.boss.hp * 100) + '%';
  // objective text
  war.objT -= dt;
  if (war.objT <= 0) {
    war.objT = 0.25;
    if (C.survive) setObjective(`${C.title} · 버티기 ${Math.max(0, Math.ceil(war.timeLeft))}초 · 처치 ${war.kills}`);
    else { let left = live.length + war.toSpawn; for (let i = war.wave + 1; i < C.waves.length; i++) left += C.waves[i]; setObjective(`${C.title} · 웨이브 ${war.wave + 1}/${C.waves.length} · 남은 적 ${left}`); }
  }
  // artillery
  if (C.shells) {
    war.shellT -= dt;
    if (war.shellT <= 0) {
      war.shellT = (1 / C.shells) * rnd(0.6, 1.4);
      const nearP = Math.random() < 0.55;
      const c = nearP ? state.pos : (pick(war.allies.filter(a => a.alive)) || pick(live) || { root: { position: state.pos } }).root?.position || state.pos;
      const a = Math.random() * 6.28, r = nearP ? rnd(2.5, 11) : rnd(0, 5);
      shellAt(new THREE.Vector3(c.x + Math.cos(a) * r, 0, c.z + Math.sin(a) * r));
    }
  }
  const playerP = _t.set(state.pos.x, 1.4, state.pos.z);
  const pSpeed = state.vel.length();
  const friendsAlive = [...war.allies.filter(a => a.alive), ...alive(war.named)];
  // enemies
  for (const e of live) {
    if (e.state === 'retreat') continue;
    if (e.state === 'advance' && !e.moveTo) e.state = 'fight';
    if (e.state === 'fight') {
      e.repost -= dt;
      if (e.repost <= 0) { e.repost = rnd(8, 15); const z = Math.min(A.advanceTo, e.root.position.z + rnd(2, 6) * Math.sign(A.start.z - e.root.position.z)); e.moveTo = new THREE.Vector3(THREE.MathUtils.clamp(e.root.position.x + rnd(-4, 4), A.posts[0], A.posts[1]), 0, z); e.state = 'advance'; }
    }
    // pick a target
    e.tgtT = (e.tgtT ?? 0) - dt;
    if (e.tgtT <= 0) { e.tgtT = rnd(2, 4); e.tgt = Math.random() < (C.focus ?? 0.55) || !friendsAlive.length ? null : pick(friendsAlive); }
    if (e.tgt && (e.tgt.dead || e.tgt.alive === false)) e.tgt = null;
    const tp = e.tgt ? (e.tgt.root.position.clone().setY(1.2)) : playerP;
    if (!e.moveTo) e.faceTo(tp, Math.min(1, dt * 5));
    e.fireT -= dt * (e.moveTo ? 0.5 : 1);
    if (e.fireT <= 0) {
      if (e.burst <= 0) { e.burst = 1 + Math.floor(Math.random() * (e.boss ? 5 : 3)); }
      e.burst--; e.fireT = e.burst > 0 ? 0.13 : (C.fireGap || 2.2) * rnd(0.7, 1.3) * (e.boss ? 0.6 : 1);
      if (e.root.position.distanceTo(tp) > 75) continue;
      e.shootFx(); warGunSound(e.root.position);
      const m = e.muzzleWorld(_m);
      if (!e.tgt) {
        const d = m.distanceTo(playerP);
        let p = (C.acc || 0.12) * THREE.MathUtils.clamp(1.5 - d / 35, 0.35, 1.3) * (e.elite ? 1.3 : 1) * (e.boss ? 1.6 : 1);
        if (pSpeed > 2.5) p *= 0.6;
        const cov = inCover(e.root.position); if (cov) p *= 0.22;
        const hit = Math.random() < p;
        const end = playerP.clone().add(new THREE.Vector3(rnd(-1, 1), rnd(-0.8, 0.6), rnd(-1, 1)).multiplyScalar(hit ? 0.2 : 1.6));
        if (cov && !hit) end.y = 0.6;
        tracer(m, end);
        if (hit) hurtPlayer((C.dmg || 8) * (e.boss ? 1.5 : 1));
      } else {
        tracer(m, tp.clone().add(new THREE.Vector3(rnd(-0.6, 0.6), rnd(-0.4, 0.4), rnd(-0.6, 0.6))));
        if (e.tgt.isTrooper && Math.random() < 0.09 && e.tgt.damage(1)) onAllyDown(e.tgt);
      }
    }
  }
  // allied troopers and named squadmates return fire
  for (const a of [...war.allies, ...alive(war.named)]) {
    if (a.isTrooper && !a.alive) continue;
    const pos = a.root.position;
    a._tgt = a._tgt && a._tgt.alive ? a._tgt : nearest(live, pos);
    if (!a._tgt) continue;
    const tp = a._tgt.root.position;
    if (a.isTrooper) a.faceTo(tp, Math.min(1, dt * 4));
    else { const ty = Math.atan2(tp.x - pos.x, tp.z - pos.z); const dy = Math.atan2(Math.sin(ty - a.root.rotation.y), Math.cos(ty - a.root.rotation.y)); a.root.rotation.y += THREE.MathUtils.clamp(dy, -dt * 4, dt * 4); }
    a._fire = (a._fire ?? rnd(0.5, 2)) - dt;
    if (a._fire > 0) continue;
    a._fire = a.isTrooper ? rnd(1.0, 2.2) : rnd(0.8, 1.6);
    let m;
    if (a.isTrooper) { a.shootFx(); m = a.muzzleWorld(_m); } else { npcShot(a); m = (a.handRifle?.userData.muzzle || a.bones.head).getWorldPosition(_m); }
    warGunSound(pos);
    tracer(m, tp.clone().setY(rnd(0.8, 1.6)).add(new THREE.Vector3(rnd(-0.5, 0.5), 0, rnd(-0.5, 0.5))));
    if (Math.random() < (a.isTrooper ? (C.allyAcc ?? 0.13) : 0.2) && !a._tgt.boss) { if (a._tgt.damage(1)) onEnemyKilled(a._tgt, false); }
  }
}
// one battle; resolves when every wave is beaten (or the timer runs out in survive mode)
async function battle(C) {
  const A = war.area;
  freeTroopers();
  war.cfg = C; war.mode = 'defense'; war.invuln = 0; war.active = true; war.won = false; clearFoes(); clearAmbient(); war.kills = 0; war.wave = 0; war.toSpawn = 0; war.hitT = 9; war.shellT = 4; war.retreat = false; war.boss = null; war.bossSpawned = false; war.deadAllies = 0;
  war.timeLeft = C.survive || 0;
  // allies dug in along our line
  const posts = A.allyPosts.slice();
  for (let i = 0; i < (C.allies ?? 4); i++) {
    const t = trooper(C.allyFaction || 'ally'); t.isTrooper = true; t.hp = 3;
    const p = posts[i % posts.length];
    t.root.position.set(p.x + rnd(-0.3, 0.3), 0, p.z); t.root.rotation.y = Math.PI; t.kneel = Math.random() < 0.6;
    war.allies.push(t);
  }
  war.enemies.forEach(e => { e.isTrooper = true; });
  war.named = C.named || [];
  war.named.forEach((s, i) => {
    s.root.visible = true; s.override = null; s.walk = null; s.root.rotation.x = 0; s.root.position.y = 0; s.setOutfit('army'); s.setGear(true);
    const side = i % 2 ? 1 : -1, k = Math.floor(i / 2) + 1;
    s.root.position.set(A.start.x + side * (1.6 + k * 1.4), 0, A.allyZ); s.root.rotation.y = Math.PI;
    armed(s, true);
  });
  state.pos.copy(A.start); state.vel.set(0, 0, 0); state.yaw = 0; state.pitch = 0;
  state.hp = 100; state.ammo = 30; state.reserve = Math.max(state.reserve, 240); state.reloading = 0;
  camera.position.copy(eyeFromState()); camera.fov = 70; camera.updateProjectionMatrix();
  setCine(false);
  $('ammo').classList.remove('hidden'); $('hp').classList.remove('hidden');
  fade(0, 0.6);
  startWave(0);
  if (C.boss) war.bossSpawned = false;
  if (!war.tutorial) { war.tutorial = true; hint('<b>모래주머니 뒤에 바짝 붙으면</b> 적 총탄을 대부분 막는다 · 맞지 않으면 체력이 회복된다 · <b>빨간 원</b> = 포탄 낙하 지점, 피해!', 10); }
  await until(() => war.won);
  war.active = false; setObjective(null); hideHint();
  shells.forEach(s => s.ring.removeFromParent()); shells.length = 0;
  $('foe').classList.add('hidden');
  war.named.forEach(s => { if (s.aim) s.setAim(false); });
  await wait(1.0);
}
// enemy troopers can be hit by the player's rifle
function hitTrooper(t, head) {
  if (!t.alive || t.faction === 'ally' || (war.cfg && war.cfg.allyFaction === t.faction)) return;
  $('hitmark').classList.remove('on'); void $('hitmark').offsetWidth; $('hitmark').classList.add('on');
  audio.hit();
  war.lastHead = head;
  if (t.damage(head ? 3 : 1)) onEnemyKilled(t, true);
}

// ================================================================== FIELD COMBAT: team deathmatch, tanks, helicopters
// war.mode: 'defense' (dug-in waves, above) | 'dm' (free team deathmatch) | 'armor' (player drives a tank) | 'air' (player flies a helicopter)
const input = { primary: false, secondary: false };
const clamp = THREE.MathUtils.clamp;
const wrapA = a => Math.atan2(Math.sin(a), Math.cos(a));
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3();
// --- kill feed
function feed(html, cls = '') {
  const f = $('feed'); const d = document.createElement('div'); d.className = cls; d.innerHTML = html; f.prepend(d);
  while (f.children.length > 5) f.lastChild.remove();
  setTimeout(() => { d.classList.add('out'); setTimeout(() => d.remove(), 500); }, 4200);
}
// --- simple projectiles (tank shells, rockets, AT rockets)
const shellTex = radialSprite('rgba(255,240,200,1)', 'rgba(255,140,40,0)', 64, true);
const projs = [];
function launch(from, to, speed, kind, onHit, prox = false) {
  let P = projs.find(p => !p.on);
  if (!P) {
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: shellTex, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
    sp.raycast = () => {}; scene.add(sp); P = { sp, a: new THREE.Vector3(), d: new THREE.Vector3() }; projs.push(P);
  }
  P.on = true; P.kind = kind; P.a.copy(from); P.d.copy(to).sub(from); P.len = P.d.length(); P.d.divideScalar(P.len || 1); P.u = 0; P.speed = speed; P.cb = onHit; P.trailT = 0; P.prox = prox;
  P.sp.visible = true; P.sp.scale.setScalar(kind === 'shell' ? 0.9 : 0.7); P.sp.position.copy(from);
}
function updateProjs(dt) {
  for (const P of projs) {
    if (!P.on) continue;
    P.u += P.speed * dt;
    const u = Math.min(P.u, P.len);
    P.sp.position.copy(P.a).addScaledVector(P.d, u);
    if (P.kind !== 'shell') {
      P.trailT -= dt;
      if (P.trailT <= 0) { P.trailT = 0.025; const s = boomSprite(world.smokeTex, false); s.sp.position.copy(P.sp.position); s.v.set(0, 0.4, 0); s.life = 1.1; s.s0 = 0.4; s.s1 = 1.8; }
    }
    if (P.prox && P.u < P.len) for (const f of foes) if (f.kind === 'heli' && f.team === 'enemy' && !f.dead && f.pos.distanceTo(P.sp.position) < 5) { P.len = P.u; damageFoe(f, 0.6, true); break; }
    if (P.u >= P.len) { P.on = false; P.sp.visible = false; P.cb && P.cb(P.sp.position.clone()); }
  }
}
function muzzleBlast(p, size = 1) {
  const f = boomSprite(world.fireTex, true); f.sp.position.copy(p); f.v.set(0, 0, 0); f.life = 0.18; f.s0 = 1.2 * size; f.s1 = 2.6 * size;
  for (let i = 0; i < 3; i++) { const s = boomSprite(world.smokeTex, false); s.sp.position.copy(p); s.v.set(rnd(-1, 1), rnd(0.5, 1.5), rnd(-1, 1)); s.life = 1.4; s.s0 = 0.8 * size; s.s1 = 3.5 * size; }
}

// --- enemy / allied vehicles ("foes" holds both; .team decides the side)
const foes = [];
const vpool = { tank: { ally: [], enemy: [] }, heli: { ally: [], enemy: [] }, aa: { enemy: [] }, jet: { ally: [], enemy: [] } };
function vehicleModel(kind, team) {
  const list = vpool[kind][team];
  let m = list.find(o => !o.inUse);
  if (!m) { m = kind === 'tank' ? new TankModel(team) : kind === 'heli' ? new HeliModel(team, team === 'enemy') : kind === 'jet' ? new JetModel(team) : new AAModel(); scene.add(m.root); list.push(m); }
  m.inUse = true; m.root.visible = true; m.burn(false); m.root.rotation.set(0, 0, 0); m.root.position.y = 0;
  if (m.turret) m.turret.rotation.set(0, 0, 0);
  if (m.body) m.body.rotation.set(0, 0, 0);
  return m;
}
function addFoe(kind, team, pos, extra = {}) {
  const model = vehicleModel(kind, team);
  const f = { kind, team, model, pos: pos.clone(), yaw: Math.PI * (team === 'enemy' ? 0 : 1), speed: 0, hp: 1, dead: false, fireT: rnd(2, 4), smokeT: 0, goal: null, ...extra };
  if (team === 'ally' && kind === 'tank') f.yaw = 0;
  model.root.position.copy(f.pos); model.root.rotation.y = f.yaw;
  foes.push(f); return f;
}
function clearFoes() { for (const f of foes) { f.model.inUse = false; f.model.root.visible = false; } foes.length = 0; }
function damageFoe(f, n, byPlayer = true) {
  if (f.dead || f.team !== 'enemy' && byPlayer) return;
  f.hp -= n;
  if (byPlayer) { $('hitmark').classList.remove('on'); void $('hitmark').offsetWidth; $('hitmark').classList.add('on'); }
  if (f.hp <= 0) destroyFoe(f, byPlayer);
}
const FOE_NAME = { tank: '적 전차', aa: '대공포', heli: '적 공격헬기', jet: '적 전투기' };
function destroyFoe(f, byPlayer) {
  f.dead = true; f.model.burn(true); f.deadT = 0;
  const p = f.pos.clone(); explode(p, 30, 6, { team: f.team === 'enemy' ? 'ally' : 'enemy', noFoe: true });
  setTimeout(() => explode(p.clone().add(new THREE.Vector3(rnd(-1, 1), 0.5, rnd(-1, 1))), 0, 1, { noFoe: true, quiet: true }), 250);
  if (f.model.turret && f.kind === 'tank') { f.model.turret.rotation.z = rnd(-0.3, 0.3); f.model.turret.position.y = 1.75; }
  if (f.team === 'enemy') {
    war.foeKills[f.kind] = (war.foeKills[f.kind] || 0) + 1;
    feed(`${byPlayer ? '<b>김민준</b>' : '아군'} ▸ ${FOE_NAME[f.kind]} 격파`, byPlayer ? 'me' : '');
    if (byPlayer) { audio.hit(); hint(`<b>${FOE_NAME[f.kind]} 격파!</b>`, 1.8); }
  } else feed(`아군 ${f.kind === 'tank' ? '전차' : f.kind === 'jet' ? '전투기' : '헬기'} 피격!`, 'bad');
}

// --- the player's own vehicle
const veh = { on: false, type: null, model: null, pos: new THREE.Vector3(), vel: new THREE.Vector3(), yaw: 0, speed: 0, alt: 24, reload: 0, mgT: 0, rockets: 14, rocketT: 0, rocketCd: 0, podI: 0, shadowT: 0 };
const ownModels = {};
function enterVehicle(type, pos, yaw) {
  let m = ownModels[type];
  if (!m) {
    m = ownModels[type] = type === 'tank' ? new TankModel('ally') : type === 'jet' ? new JetModel('ally') : new HeliModel('ally', false);
    m.root.traverse(o => { o.raycast = () => {}; }); scene.add(m.root);
  }
  m.root.visible = true; m.burn(false);
  Object.assign(veh, { on: true, type, model: m, yaw, speed: 0, reload: 0, mgT: 0, rockets: 14, rocketT: 0, rocketCd: 0 });
  veh.pos.copy(pos); veh.vel.set(0, 0, 0); if (type === 'heli') { veh.pos.y = 24; veh.alt = 24; }
  if (type === 'jet') { veh.pos.y = 150; veh.speed = 95; veh.rockets = 8; veh.dir = new THREE.Vector3(-Math.sin(yaw), 0, -Math.cos(yaw)); veh.bank = 0; m.root.position.copy(veh.pos); }
  state.yaw = yaw; state.pitch = type === 'heli' ? -0.35 : type === 'jet' ? -0.05 : 0.02;
  vm.visible = false; $('crosshair').classList.add('veh');
  $('ammo').querySelector('small').textContent = type === 'tank' ? '120mm 주포 · 기관총' : type === 'jet' ? '기관포 · 공대공 미사일' : '기관포 · 로켓';
  $('hp').querySelector('small').textContent = type === 'tank' ? '전차 장갑' : '기체 내구도';
  audio.engine(type, 0);
  document.body.classList.add('inveh');
}
function exitVehicle(park = false) {
  if (!veh.on) return;
  veh.on = false; $('lock').classList.add('hidden');
  if (veh.type === 'jet') park = false;
  if (veh.model) {
    veh.model.root.visible = park;
    if (park) { const A = war.area; veh.model.burn(false); veh.model.root.position.set(A.start.x + 8, veh.type === 'heli' ? 1.4 : 0, A.start.z - 5); veh.model.root.rotation.y = 0.5; if (veh.model.body) veh.model.body.rotation.set(0, 0, 0); if (veh.model.turret) veh.model.turret.rotation.y = 0; }
  }
  vm.visible = true; $('crosshair').classList.remove('veh');
  $('ammo').querySelector('small').textContent = 'AK · 7.62'; $('hp').querySelector('small').textContent = '체력';
  audio.engine(null);
  document.body.classList.remove('inveh');
  camera.fov = 70; camera.updateProjectionMatrix();
}
// what the crosshair is pointing at (vehicles, troopers, walls, ground)
const aimRay = new THREE.Raycaster();
function aimHit(far = 300, spread = 0) {
  const dir = _a.set((Math.random() - 0.5) * spread, (Math.random() - 0.5) * spread, -1).normalize().applyQuaternion(camera.quaternion).clone();
  const o = camera.getWorldPosition(new THREE.Vector3());
  aimRay.set(o, dir); aimRay.far = far; aimRay.camera = camera;
  const list = [];
  for (const k in tpool) for (const t of tpool[k]) if (t.inUse && t.alive) list.push(t.root);
  for (const f of foes) if (!f.dead) list.push(f.model.root);
  if (world.front && world.front.group.visible) list.push(world.front.group);
  const hits = aimRay.intersectObjects(list, true).filter(h => !h.object.isSprite && !h.object.isLine && visibleChain(h.object));
  let h = hits[0];
  // ground plane
  if (dir.y < -1e-3) { const tg = -o.y / dir.y; if (tg < far && (!h || tg < h.distance)) h = { point: o.clone().addScaledVector(dir, tg), distance: tg, object: null }; }
  if (!h) h = { point: o.clone().addScaledVector(dir, far), distance: far, object: null };
  h.dir = dir;
  return h;
}
function foeOf(obj) { const u = obj?.userData; const m = u && (u.tank || u.heli || u.aa || u.jet); return m ? foes.find(f => f.model === m) : null; }
// bullets from the vehicle's machine gun / cannon
function vehBullet(from, spread, dmgFoe, splash) {
  const h = aimHit(260, spread);
  tracer(from, h.point);
  const t = h.object?.userData.trooper;
  if (t) { hitTrooper(t, !!h.object.userData.head); return; }
  const f = foeOf(h.object);
  if (f) { damageFoe(f, dmgFoe); return; }
  if (h.object || h.point.y < 0.5) dustPuff(h.point.clone().setY(Math.max(0.05, h.point.y)), new THREE.Vector3(0, 1, 0));
  if (splash) for (const e of war.enemies) if (e.alive && e.root.position.distanceTo(h.point) < splash) { if (e.damage(1)) onEnemyKilled(e, true); }
}
function heavyImpact(h, power, radius, dmg) {
  const f = foeOf(h.object);
  if (f) damageFoe(f, power);
  explode(h.point.clone(), dmg, radius, { byPlayer: true, skip: f, vdmg: power * 0.5 });
}
function tankCannon() {
  const T = veh.model; veh.reload = 2.1;
  const m = T.muzzle.getWorldPosition(new THREE.Vector3());
  const h = aimHit(300, 0.002);
  T.recoil = 1; state.shake = Math.max(state.shake, 0.9); audio.cannon(); muzzleBlast(m, 1.4);
  launch(m, h.point, 340, 'shell', () => heavyImpact(h, 1, 4.5, 60));
}
function heliRocket() {
  const H = veh.model; veh.rocketCd = 0.32; veh.rockets--;
  const pod = H.pods[veh.podI++ % 2].getWorldPosition(new THREE.Vector3());
  const h = aimHit(320, 0.006);
  audio.rocket(); muzzleBlast(pod, 0.5);
  launch(pod, h.point, 150, 'rocket', pt => { if (pt.distanceTo(h.point) > 1) heavyImpact({ point: pt, object: null }, 1, 5.5, 60); else heavyImpact(h, 1, 5.5, 60); }, true);
}
function updateVehicle(dt) {
  vm.visible = false; flashlight.intensity = 0;
  const sens = 0.0022;
  state.yaw -= mouseDX * sens; state.pitch -= mouseDY * sens; mouseDX = mouseDY = 0;
  let thr = 0, side = 0;
  if (keys.KeyW || keys.ArrowUp) thr += 1; if (keys.KeyS || keys.ArrowDown) thr -= 1;
  if (keys.KeyA || keys.ArrowLeft) side -= 1; if (keys.KeyD || keys.ArrowRight) side += 1;
  if (touch.move.active) { thr += touch.move.y; side += touch.move.x; }
  thr = clamp(thr, -1, 1); side = clamp(side, -1, 1);
  if (war.down) thr = side = 0;
  const B = war.area.field;
  if (veh.type === 'tank') {
    const T = veh.model;
    state.pitch = clamp(state.pitch, -0.2, 0.32);
    const target = thr > 0 ? thr * 10 : thr * 4.5;
    veh.speed += clamp(target - veh.speed, -dt * 7, dt * 3.5);
    veh.yaw -= side * dt * 0.85 * (veh.speed < -0.5 ? -1 : 1);
    veh.pos.x -= Math.sin(veh.yaw) * veh.speed * dt; veh.pos.z -= Math.cos(veh.yaw) * veh.speed * dt;
    veh.pos.x = clamp(veh.pos.x, B.minX, B.maxX); veh.pos.z = clamp(veh.pos.z, B.minZ, B.maxZ);
    pushOut(veh.pos, T.radius, true);
    for (const f of foes) if (f.kind === 'tank') { const dx = veh.pos.x - f.pos.x, dz = veh.pos.z - f.pos.z, d = Math.hypot(dx, dz), m = 5; if (d < m && d > 0.01) { veh.pos.x = f.pos.x + dx / d * m; veh.pos.z = f.pos.z + dz / d * m; veh.speed *= 0.5; } }
    T.root.position.copy(veh.pos); T.root.rotation.y = veh.yaw;
    T.hull.rotation.x = clamp(-(target - veh.speed) * 0.006, -0.04, 0.04) + Math.sin(elapsed * 23) * 0.002 * Math.abs(veh.speed) / 10;
    const d = wrapA(state.yaw - veh.yaw - T.turret.rotation.y);
    T.turret.rotation.y += clamp(d, -dt * 2.2, dt * 2.2);
    T.gun.rotation.x = clamp(state.pitch + 0.06, -0.08, 0.3);
    T.update(dt);
    audio.engine('tank', Math.abs(veh.speed) / 10);
    veh.reload -= dt;
    if (!war.down) {
      if (input.primary && veh.reload <= 0) tankCannon();
      veh.mgT -= dt;
      if (input.secondary && veh.mgT <= 0) { veh.mgT = 0.085; warGunSound(veh.pos); vehBullet(T.coax.getWorldPosition(_b), 0.02, 0.02, 0); }
    }
    $('ammoNow').textContent = veh.reload > 0 ? '장전' : '발사'; $('ammoRes').textContent = veh.reload > 0 ? veh.reload.toFixed(1) + 's' : '준비';
    const dir = _c.set(-Math.sin(state.yaw) * Math.cos(state.pitch), Math.sin(state.pitch), -Math.cos(state.yaw) * Math.cos(state.pitch));
    const piv = _b.copy(veh.pos).setY(3.3);
    camera.position.copy(piv).addScaledVector(dir, -12.5).add(_a.set(0, 3.6, 0)); camera.position.y = Math.max(1.5, camera.position.y);
    camera.lookAt(piv.setY(piv.y + 3.4).addScaledVector(dir, 45));
  } else if (veh.type === 'jet') {
    updateJetPlayer(dt, thr, side);
  } else {
    const H = veh.model;
    state.pitch = clamp(state.pitch, -1.1, 0.25);
    veh.yaw += wrapA(state.yaw - veh.yaw) * (1 - Math.exp(-dt * 2.2));
    const fwd = _a.set(-Math.sin(veh.yaw), 0, -Math.cos(veh.yaw)), right = _b.set(-fwd.z, 0, fwd.x);
    const wish = _c.set(0, 0, 0).addScaledVector(fwd, thr * 24).addScaledVector(right, side * 14);
    veh.vel.lerp(wish, 1 - Math.exp(-dt * 1.3));
    if (keys.KeyE) veh.alt = Math.min(48, veh.alt + dt * 8); if (keys.KeyQ) veh.alt = Math.max(13, veh.alt - dt * 8);
    veh.pos.addScaledVector(veh.vel, dt);
    // soft border: steer back in
    const out = veh.pos.x < B.minX || veh.pos.x > B.maxX || veh.pos.z < B.minZ || veh.pos.z > B.maxZ;
    if (out) { veh.vel.x += (clamp(veh.pos.x, B.minX, B.maxX) - veh.pos.x) * dt * 2; veh.vel.z += (clamp(veh.pos.z, B.minZ, B.maxZ) - veh.pos.z) * dt * 2; if (!veh.outWarn) { veh.outWarn = true; hint('작전 구역을 벗어나고 있다! 기수를 돌려라', 2.5); setTimeout(() => { veh.outWarn = false; }, 3000); } }
    veh.pos.y += (veh.alt + Math.sin(elapsed * 1.3) * 0.4 - veh.pos.y) * (1 - Math.exp(-dt * 1.5));
    if (war.down) veh.pos.y = Math.max(1, veh.pos.y - dt * 12);
    const fv = veh.vel.dot(fwd), rv = veh.vel.dot(right);
    H.root.position.copy(veh.pos); H.root.rotation.y = veh.yaw;
    H.body.rotation.x += (-fv * 0.011 - H.body.rotation.x) * (1 - Math.exp(-dt * 3));
    H.body.rotation.z += (-rv * 0.022 - H.body.rotation.z) * (1 - Math.exp(-dt * 3));
    H.update(dt, war.down ? 0.3 : 1);
    audio.engine('heli', veh.vel.length() / 24);
    veh.rocketCd -= dt; veh.rocketT += dt; if (veh.rocketT > 1.6 && veh.rockets < 14) { veh.rocketT = 0; veh.rockets++; }
    if (!war.down) {
      veh.mgT -= dt;
      if (input.primary && veh.mgT <= 0) { veh.mgT = 0.07; warGunSound(veh.pos); vehBullet(H.gunMuzzle.getWorldPosition(_b.clone()), 0.016, 0.07, 1.4); }
      if (input.secondary && veh.rocketCd <= 0 && veh.rockets > 0) heliRocket();
    }
    $('ammoNow').textContent = veh.rockets; $('ammoRes').textContent = '로켓';
    const dir = new THREE.Vector3(-Math.sin(state.yaw) * Math.cos(state.pitch), Math.sin(state.pitch), -Math.cos(state.yaw) * Math.cos(state.pitch));
    const piv = veh.pos.clone().setY(veh.pos.y + 1.5);
    camera.position.copy(piv).addScaledVector(dir, -17).add(new THREE.Vector3(0, 6.5, 0));
    camera.lookAt(piv.add(new THREE.Vector3(0, 5, 0)).addScaledVector(dir, 60));
  }
  if (state.shake > 0.001) { camera.position.x += (Math.random() - 0.5) * state.shake * 0.2; camera.position.y += (Math.random() - 0.5) * state.shake * 0.2; state.shake *= Math.exp(-dt * 6); }
  if (veh.type !== 'jet' && Math.abs(camera.fov - 70) > 0.01) { camera.fov = 70; camera.updateProjectionMatrix(); }
  state.pos.set(veh.pos.x, 0, veh.pos.z);
  veh.shadowT -= dt; if (veh.shadowT <= 0 && veh.type !== 'jet') { veh.shadowT = 0.6; world.setFocus(veh.pos.x, veh.pos.z); }
}
// push a point out of solid colliders (tanks roll over sandbags)
function pushOut(p, r, overCover = false) {
  for (const c of world.colliders) {
    if (c.type === 'circle') { const dx = p.x - c.x, dz = p.z - c.z, d = Math.hypot(dx, dz), m = c.r + r; if (d < m && d > 1e-4) { p.x = c.x + dx / d * m; p.z = c.z + dz / d * m; } continue; }
    if (overCover && c.cover) continue;
    if (p.x > c.minX - r && p.x < c.maxX + r && p.z > c.minZ - r && p.z < c.maxZ + r) {
      const pen = [p.x - (c.minX - r), (c.maxX + r) - p.x, p.z - (c.minZ - r), (c.maxZ + r) - p.z];
      const i = pen.indexOf(Math.min(...pen));
      if (i === 0) p.x = c.minX - r; else if (i === 1) p.x = c.maxX + r; else if (i === 2) p.z = c.minZ - r; else p.z = c.maxZ + r;
    }
  }
}

// --- field troopers: they roam, pick the nearest opponent, fight, and respawn (both sides)
function fieldSpawn(team) {
  const C = war.cfg, A = war.area;
  const t = trooper(team === 'ally' ? 'ally' : (C.faction || 'enemy'));
  t.isTrooper = true; t.team = team;
  const z = team === 'ally' ? A.allySpawn : A.enemySpawn;
  t.root.position.set(rnd(z[0], z[1]), 0, rnd(z[2], z[3]));
  t.root.rotation.y = team === 'ally' ? Math.PI : 0;
  t.hp = team === 'ally' ? 2 : (C.hp || 2);
  if (team === 'enemy' && C.elite && Math.random() < C.elite) { t.elite = true; t.hp += 2; t.root.scale.setScalar(1.06); }
  if (team === 'enemy' && C.at && Math.random() < C.at) t.at = true;
  t.speed = rnd(3.2, 4.0); t.fireT = rnd(1, 3); t.burst = 0; t.kneel = Math.random() < 0.5;
  t.mode = 'move'; t.moveTo = fieldWaypoint(t); t.holdT = 0; t.stuckT = 0; t.last = t.root.position.clone(); t.atT = rnd(4, 8);
  (team === 'ally' ? war.allies : war.enemies).push(t);
  return t;
}
function fieldWaypoint(t) {
  const A = war.area, F = A.troopField || A.field, p = t.root.position;
  if (war.mode === 'armor' && t.team === 'enemy') { // hunt the tank from medium range
    const a = Math.atan2(p.x - veh.pos.x, p.z - veh.pos.z) + rnd(-0.7, 0.7), r = rnd(18, 34);
    return new THREE.Vector3(clamp(veh.pos.x + Math.sin(a) * r, F.minX, F.maxX), 0, clamp(veh.pos.z + Math.cos(a) * r, F.minZ, F.maxZ));
  }
  if (war.mode === 'air' && t.team === 'enemy' && t.home) return new THREE.Vector3(t.home.x + rnd(-9, 9), 0, t.home.z + rnd(-9, 9));
  const dir = t.team === 'ally' ? -1 : 1;
  let z = p.z + dir * rnd(5, 13), x = p.x + rnd(-9, 9);
  if (z < F.minZ + 2 || z > F.maxZ - 2) { z = rnd(F.minZ + (F.maxZ - F.minZ) * 0.25, F.maxZ - (F.maxZ - F.minZ) * 0.25); x = rnd(F.minX, F.maxX); }
  return new THREE.Vector3(clamp(x, F.minX, F.maxX), 0, clamp(z, F.minZ, F.maxZ));
}
const PLAYER_ENT = { player: true };
function fieldTargets(team) {
  if (team === 'enemy') {
    const l = war.allies.filter(a => a.alive);
    for (const s of alive(war.named)) l.push(s);
    l.push(PLAYER_ENT);
    for (const f of foes) if (f.team === 'ally' && !f.dead) l.push(f);
    return l;
  }
  return war.enemies.filter(e => e.alive);
}
function entPos(e, out) {
  if (e.player) return veh.on ? out.copy(veh.pos).setY(veh.type === 'heli' ? veh.pos.y : 1.8) : out.set(state.pos.x, 1.3, state.pos.z);
  if (e.kind) return out.copy(e.pos).setY(e.kind === 'heli' || e.kind === 'jet' ? e.pos.y : 1.5);
  return out.copy(e.root.position).setY(1.2);
}
function updateFieldTroopers(dt) {
  const C = war.cfg;
  const tgtE = fieldTargets('enemy'), tgtA = fieldTargets('ally');
  const pSpeed = veh.on ? Math.abs(veh.speed) + veh.vel.length() : state.vel.length();
  for (const t of [...war.enemies, ...war.allies]) {
    if (!t.alive || t.named) continue;
    const p = t.root.position;
    pushOut(p, 0.35);
    // stuck / arrived
    t.stuckT += dt;
    if (t.stuckT > 1.5) { if (t.moveTo && p.distanceTo(t.last) < 0.8) t.moveTo = fieldWaypoint(t); t.last.copy(p); t.stuckT = 0; }
    t.scanT = (t.scanT ?? 0) - dt;
    if (t.scanT <= 0) {
      t.scanT = rnd(0.4, 0.9);
      const list = t.team === 'enemy' ? tgtE : tgtA;
      let best = null, bd = war.mode === 'air' ? 85 : 48;
      for (const e of list) { const d = entPos(e, _a).distanceTo(p); if (d < bd) { bd = d; best = e; } }
      // the player is a favourite target
      if (t.team === 'enemy' && best && !best.player && Math.random() < (C.focus ?? 0.4) && entPos(PLAYER_ENT, _a).distanceTo(p) < 55) best = PLAYER_ENT;
      t.tgt = best; t.tgtD = bd;
    }
    if (t.tgt && !t.tgt.player && (t.tgt.dead === true || (t.tgt.isTrooper && !t.tgt.alive))) t.tgt = null;
    if (t.mode === 'move') {
      if (!t.moveTo) t.moveTo = fieldWaypoint(t);
      if (t.tgt && t.tgtD < 34 && Math.random() < dt * 0.8) { t.mode = 'hold'; t.holdT = rnd(2.5, 6); t.moveTo = null; t.kneel = Math.random() < 0.55; }
    } else {
      t.holdT -= dt;
      if (t.holdT <= 0) { t.mode = 'move'; t.moveTo = fieldWaypoint(t); }
    }
    if (!t.tgt) continue;
    const tp = entPos(t.tgt, _b);
    if (!t.moveTo) t.faceTo(tp, Math.min(1, dt * 6));
    // anti-tank rocket
    if (t.at && (war.mode === 'armor' && t.tgt.player || t.tgt.kind === 'tank')) {
      t.atT -= dt;
      if (t.atT <= 0 && t.tgtD < 45) {
        t.atT = rnd(7, 11); t.faceTo(tp, 1); t.shootFx();
        const m = t.muzzleWorld(new THREE.Vector3()); audio.rocket();
        const hit = Math.random() < (C.atAcc ?? 0.45) * (pSpeed > 4 ? 0.6 : 1);
        const end = tp.clone().add(new THREE.Vector3(rnd(-1, 1), rnd(-0.5, 0.3), rnd(-1, 1)).multiplyScalar(hit ? 0.5 : 6)); end.y = Math.max(0.2, end.y);
        launch(m, end, 60, 'rocket', pt => explode(pt, hit ? (C.atDmg ?? 12) : 6, 3.5, { team: 'enemy', vdmg: 0.34 }));
        continue;
      }
    }
    t.fireT -= dt * (t.moveTo ? 0.5 : 1);
    if (t.fireT > 0) continue;
    if (t.burst <= 0) t.burst = 1 + Math.floor(Math.random() * 3);
    t.burst--; t.fireT = t.burst > 0 ? 0.13 : (C.fireGap || 2.2) * rnd(0.7, 1.3) * (t.team === 'ally' ? 1.1 : 1);
    const d = t.tgtD;
    if (d > (war.mode === 'air' ? 85 : 55)) continue;
    t.shootFx(); warGunSound(p);
    const m = t.muzzleWorld(_m);
    if (t.tgt.player) {
      if (war.invuln > 0) { tracer(m, tp.clone().add(new THREE.Vector3(rnd(-2, 2), rnd(-1, 1), rnd(-2, 2)))); continue; }
      let pr = (C.acc || 0.12) * clamp(1.5 - d / 35, 0.3, 1.3) * (t.elite ? 1.3 : 1) * (t.boss ? 1.6 : 1);
      if (!veh.on && pSpeed > 2.5) pr *= 0.6;
      const cov = !veh.on && inCover(p); if (cov) pr *= 0.22;
      const hit = Math.random() < pr;
      tracer(m, tp.clone().add(new THREE.Vector3(rnd(-1, 1), rnd(-0.8, 0.6), rnd(-1, 1)).multiplyScalar(hit ? 0.2 : 1.8)));
      if (hit) hurtPlayer(veh.on ? (C.vehDmg ?? 1) : (C.dmg || 8) * (t.boss ? 1.5 : 1));
    } else {
      tracer(m, tp.clone().add(new THREE.Vector3(rnd(-0.6, 0.6), rnd(-0.4, 0.4), rnd(-0.6, 0.6))));
      if (t.tgt.kind) continue; // rifles do nothing to vehicles
      const acc = (t.team === 'ally' ? (C.allyAcc ?? 0.11) : (C.tAcc ?? 0.15)) * clamp(1.4 - d / 40, 0.3, 1.2);
      if (Math.random() < acc && !t.tgt.boss) {
        if (t.tgt.isTrooper) { if (t.tgt.damage(1)) { if (t.team === 'ally') onEnemyKilled(t.tgt, false); else onAllyDown(t.tgt); } }
      }
    }
  }
}
// named friends in the field: stay near the start line and shoot at the nearest enemy
function updateNamed(dt) {
  const live = war.enemies.filter(e => e.alive);
  for (const a of alive(war.named)) {
    const pos = a.root.position;
    a._tgt = a._tgt && a._tgt.alive ? a._tgt : nearest(live, pos, 55);
    if (!a._tgt) continue;
    const tp = a._tgt.root.position;
    const ty = Math.atan2(tp.x - pos.x, tp.z - pos.z); a.root.rotation.y += clamp(wrapA(ty - a.root.rotation.y), -dt * 4, dt * 4);
    a._fire = (a._fire ?? rnd(0.5, 2)) - dt;
    if (a._fire > 0) continue;
    a._fire = rnd(0.9, 1.7); npcShot(a); warGunSound(pos);
    tracer((a.handRifle?.userData.muzzle || a.bones.head).getWorldPosition(_m), tp.clone().setY(rnd(0.8, 1.6)));
    if (Math.random() < 0.2 && !a._tgt.boss && a._tgt.damage(1)) onEnemyKilled(a._tgt, false);
  }
}

// --- enemy & allied vehicle AI
function updateFoes(dt) {
  const C = war.cfg;
  for (const f of foes) {
    const M = f.model;
    if (f.dead) {
      f.deadT += dt; f.smokeT -= dt;
      if (f.kind === 'jet' && f.pos.y > 0.6) { f.pos.addScaledVector(f.dir, 70 * dt); f.pos.y = Math.max(0.6, f.pos.y - dt * 35); M.root.position.copy(f.pos); M.body.rotation.z += dt * 3; if (f.pos.y <= 0.6 && !f.crashed) { f.crashed = true; explode(f.pos.clone().setY(0.5), 0, 1, { noFoe: true }); M.root.visible = false; } }
      if (f.kind === 'heli' && M.root.position.y > 0.6) { f.pos.y = Math.max(0.6, f.pos.y - dt * 14); M.root.position.y = f.pos.y; M.root.rotation.y += dt * 4; if (f.pos.y <= 0.6 && !f.crashed) { f.crashed = true; explode(f.pos.clone().setY(0.5), 0, 1, { noFoe: true }); } }
      if (f.smokeT <= 0 && f.deadT < 30) { f.smokeT = 0.18; const s = boomSprite(world.smokeTex, false); s.sp.position.copy(f.pos).setY(f.pos.y + 1.6); s.v.set(rnd(-0.3, 0.3), 2.2, rnd(-0.3, 0.3)); s.life = 3; s.s0 = 1; s.s1 = 5; if (Math.random() < 0.4) { const fl = boomSprite(world.fireTex, true); fl.sp.position.copy(f.pos).setY(f.pos.y + 1.2); fl.v.set(0, 1.5, 0); fl.life = 0.5; fl.s0 = 1.2; fl.s1 = 2.2; } }
      continue;
    }
    // choose target
    f.tgtT = (f.tgtT ?? 0) - dt;
    if (f.tgtT <= 0) {
      f.tgtT = rnd(2, 4);
      if (f.team === 'enemy') f.tgt = Math.random() < (f.kind === 'aa' || f.kind === 'heli' || f.kind === 'jet' || war.mode === 'armor' ? 0.8 : 0.4) ? PLAYER_ENT : (pick(foes.filter(o => o.team === 'ally' && !o.dead)) || PLAYER_ENT);
      else f.tgt = pick(foes.filter(o => o.team === 'enemy' && !o.dead && o.kind !== 'heli')) || nearest(war.enemies.filter(e => e.alive), f.pos, 90);
    }
    if (f.tgt && f.tgt.dead === true) f.tgt = null;
    const tp = f.tgt ? entPos(f.tgt, _b) : null;
    if (f.kind === 'tank') {
      // drive
      if (!f.goal || Math.hypot(f.goal.x - f.pos.x, f.goal.z - f.pos.z) < 3 || (f.reT = (f.reT ?? 10) - dt) < 0) {
        f.reT = rnd(9, 16);
        const F = war.area.field;
        if (f.team === 'enemy') { const a = Math.atan2(f.pos.x - veh.pos.x, f.pos.z - veh.pos.z) + rnd(-0.8, 0.8), r = rnd(30, 50); f.goal = new THREE.Vector3(clamp(veh.pos.x + Math.sin(a) * r, F.minX + 3, F.maxX - 3), 0, clamp(veh.pos.z + Math.cos(a) * r, F.minZ + 3, F.maxZ - 3)); }
        else f.goal = new THREE.Vector3(clamp(f.pos.x + rnd(-10, 10), F.minX + 3, F.maxX - 3), 0, clamp(f.pos.z - rnd(4, 12), F.minZ + 10, F.maxZ - 3));
      }
      const ga = Math.atan2(-(f.goal.x - f.pos.x), -(f.goal.z - f.pos.z));
      const da = wrapA(ga - f.yaw); f.yaw += clamp(da, -dt * 0.6, dt * 0.6);
      const sp = (f.team === 'enemy' ? (C.tankSpeed ?? 4.5) : 3.5) * clamp(1 - Math.abs(da) * 0.8, 0.15, 1);
      f.pos.x -= Math.sin(f.yaw) * sp * dt; f.pos.z -= Math.cos(f.yaw) * sp * dt;
      pushOut(f.pos, 2.6, true);
      for (const o of foes) if (o !== f && o.kind === 'tank') { const dx = f.pos.x - o.pos.x, dz = f.pos.z - o.pos.z, d = Math.hypot(dx, dz); if (d < 5.5 && d > 0.01) { f.pos.x = o.pos.x + dx / d * 5.5; f.pos.z = o.pos.z + dz / d * 5.5; } }
      if (veh.on && veh.type === 'tank') { const dx = f.pos.x - veh.pos.x, dz = f.pos.z - veh.pos.z, d = Math.hypot(dx, dz); if (d < 5.2 && d > 0.01) { f.pos.x = veh.pos.x + dx / d * 5.2; f.pos.z = veh.pos.z + dz / d * 5.2; } }
      M.root.position.copy(f.pos); M.root.rotation.y = f.yaw; M.update(dt);
      M.hull.rotation.x = Math.sin(elapsed * 20 + f.pos.x) * 0.003;
      if (!tp) continue;
      const ta = Math.atan2(-(tp.x - f.pos.x), -(tp.z - f.pos.z)) - f.yaw;
      const td = wrapA(ta - M.turret.rotation.y); M.turret.rotation.y += clamp(td, -dt * 0.9, dt * 0.9);
      f.fireT -= dt;
      const dist = Math.hypot(tp.x - f.pos.x, tp.z - f.pos.z);
      if (f.fireT <= 0 && Math.abs(td) < 0.06 && dist < 95) {
        f.fireT = (f.team === 'enemy' ? (C.tankGap ?? 5) : 6) * rnd(0.8, 1.25);
        M.recoil = 1; const m = M.muzzle.getWorldPosition(new THREE.Vector3()); muzzleBlast(m, 1.2);
        audio.cannon && (camera.position.distanceTo(m) < 60 ? audio.cannon() : audio.explosion(0.3));
        if (f.team === 'enemy' && f.tgt.player) {
          const pr = (C.tankAcc ?? 0.3) * clamp(1.4 - dist / 80, 0.4, 1.2) * (Math.abs(veh.speed) > 5 ? 0.65 : 1);
          const hit = Math.random() < pr;
          const end = tp.clone().add(new THREE.Vector3(rnd(-1, 1), rnd(-0.5, 0.5), rnd(-1, 1)).multiplyScalar(hit ? 0.4 : 7)); end.y = Math.max(0.1, end.y);
          launch(m, end, 260, 'shell', pt => explode(pt, hit ? (C.tankDmg ?? 18) : 10, 4, { team: 'enemy', noFoe: true }));
        } else if (f.tgt.kind) {
          const hit = Math.random() < (f.team === 'ally' ? (C.allyTankAcc ?? 0.22) : 0.3);
          const end = tp.clone().add(new THREE.Vector3(rnd(-5, 5), 0, rnd(-5, 5)).multiplyScalar(hit ? 0 : 1)); end.y = Math.max(0.1, hit ? end.y : 0.1);
          const tgt = f.tgt;
          launch(m, end, 260, 'shell', pt => { explode(pt, 0, 4, { team: f.team, noFoe: true }); if (hit && tgt.team !== f.team) damageFoe(tgt, f.team === 'enemy' ? 0.25 : 1, false); });
        } else {
          launch(m, tp.clone().setY(0.3), 260, 'shell', pt => explode(pt, 0, 4, { team: f.team, noFoe: true }));
        }
      }
    } else if (f.kind === 'jet') {
      updateEnemyJet(f, dt);
    } else if (f.kind === 'aa') {
      if (!tp || !f.tgt.player) continue;
      const dist = tp.distanceTo(f.pos);
      const ta = Math.atan2(-(tp.x - f.pos.x), -(tp.z - f.pos.z));
      M.turret.rotation.y += clamp(wrapA(ta - M.turret.rotation.y), -dt * 1.6, dt * 1.6);
      M.gun.rotation.x = clamp(Math.atan2(tp.y - 1.4, Math.hypot(tp.x - f.pos.x, tp.z - f.pos.z)), 0, 1.3);
      f.fireT -= dt;
      if (f.fireT <= 0 && dist < (C.aaRange ?? 130)) {
        if (!f.burst) { f.burst = 6; f.hitThis = Math.random() < (C.aaAcc ?? 0.25) * clamp(1.5 - dist / 110, 0.4, 1.2) * (veh.vel.length() > 12 ? 0.6 : 1); }
        f.burst--; f.fireT = f.burst > 0 ? 0.11 : (C.aaGap ?? 2.6) * rnd(0.8, 1.2);
        const mz = M.muzzles[f.burst % 2].getWorldPosition(new THREE.Vector3());
        tracer(mz, tp.clone().add(new THREE.Vector3(rnd(-1, 1), rnd(-1, 1), rnd(-1, 1)).multiplyScalar(f.hitThis ? 1 : 7)));
        warGunSound(f.pos);
        if (f.hitThis && war.invuln <= 0) { hurtPlayer((C.aaDmg ?? 9) / 6); if (f.burst === 0) { const b = boomSprite(world.fireTex, true); b.sp.position.copy(tp); b.v.set(0, 0, 0); b.life = 0.25; b.s0 = 1; b.s1 = 2.5; } }
      }
    } else if (f.kind === 'heli') {
      // orbit and strafe
      f.ang = (f.ang ?? rnd(0, 6.28)) + dt * (f.orbitSpeed ?? 0.25);
      const cx = f.center.x, cz = f.center.z, r = f.orbitR ?? 40;
      const goal = _a.set(cx + Math.cos(f.ang) * r, f.alt ?? 26, cz + Math.sin(f.ang) * r);
      const prev = f.pos.clone();
      f.pos.lerp(goal, 1 - Math.exp(-dt * 0.8));
      const v = f.pos.clone().sub(prev);
      const look = tp && tp.distanceTo(f.pos) < 90 ? tp : f.pos.clone().add(v);
      const ya = Math.atan2(-(look.x - f.pos.x), -(look.z - f.pos.z));
      f.yaw += clamp(wrapA(ya - f.yaw), -dt * 1.5, dt * 1.5);
      M.root.position.copy(f.pos); M.root.rotation.y = f.yaw; M.body.rotation.x = -0.12; M.body.rotation.z = Math.sin(f.ang) * 0.08;
      M.update(dt);
      f.fireT -= dt;
      if (tp && f.fireT <= 0 && tp.distanceTo(f.pos) < 85) {
        if (!f.burst) { f.burst = 8; f.hitThis = Math.random() < (C.heliAcc ?? 0.3); }
        f.burst--; f.fireT = f.burst > 0 ? 0.08 : (C.heliGap ?? 3.2) * rnd(0.8, 1.2);
        const mz = M.gunMuzzle.getWorldPosition(new THREE.Vector3());
        tracer(mz, tp.clone().add(new THREE.Vector3(rnd(-1, 1), rnd(-1, 1), rnd(-1, 1)).multiplyScalar(f.hitThis ? 0.8 : 6)));
        warGunSound(f.pos);
        if (f.hitThis && f.tgt.player && war.invuln <= 0) hurtPlayer((C.heliDmg ?? 10) / 8);
      }
    }
  }
}

// --- ambient air support: allied helicopters sweep the enemy side and fire rockets (purely helpful set dressing)
const ambient = { t: 8, items: [] };
function updateAmbient(dt) {
  updateStrikes(dt); updateMissiles(dt);
  if (!war.cfg?.airSupport) return;
  ambient.t -= dt;
  if (ambient.t <= 0 && Math.random() < 0.45 && war.area.enemySpawn) { ambient.t = rnd(16, 26); airStrike(); }
  if (ambient.t <= 0 && ambient.items.length < 2) {
    ambient.t = rnd(14, 24);
    const m = vehicleModel('heli', 'ally');
    const A = war.area, side = Math.random() < 0.5 ? -1 : 1;
    const z = A.enemySpawn ? rnd(A.enemySpawn[2] - 6, A.enemySpawn[3] + 18) : A.center.z - 30;
    const it = { m, p: new THREE.Vector3(A.center.x + side * 140, rnd(30, 42), z), v: new THREE.Vector3(-side * rnd(30, 38), 0, rnd(-3, 3)), fireT: 1.5 };
    m.root.position.copy(it.p); m.root.rotation.y = side > 0 ? Math.PI / 2 : -Math.PI / 2;
    ambient.items.push(it);
    if (Math.random() < 0.5) setTimeout(() => feed('📻 아군 헬기 지원 도착', 'radio'), 300);
  }
  for (let i = ambient.items.length - 1; i >= 0; i--) {
    const it = ambient.items[i];
    it.p.addScaledVector(it.v, dt); it.m.root.position.copy(it.p); it.m.body.rotation.x = -0.14; it.m.update(dt);
    if (Math.abs(it.p.x - war.area.center.x) < 45) {
      it.fireT -= dt;
      if (it.fireT <= 0) {
        it.fireT = rnd(0.6, 1.2);
        const tgt = pick(war.enemies.filter(e => e.alive && Math.abs(e.root.position.x - it.p.x) < 50));
        if (tgt) { const pod = it.m.pods[Math.random() < 0.5 ? 0 : 1].getWorldPosition(new THREE.Vector3()); const end = tgt.root.position.clone().add(new THREE.Vector3(rnd(-3, 3), 0, rnd(-3, 3))); launch(pod, end, 120, 'rocket', pt => explode(pt, 0, 4, { team: 'ally', noFoe: true })); }
      }
    }
    if (Math.abs(it.p.x - war.area.center.x) > 160) { it.m.inUse = false; it.m.root.visible = false; ambient.items.splice(i, 1); }
  }
}
function clearAmbient() { for (const it of ambient.items) { it.m.inUse = false; it.m.root.visible = false; } ambient.items.length = 0; ambient.t = 6; clearStrikes(); clearMissiles(); }

// --- player down in the field: respawn (deathmatch-style) instead of restarting
async function fieldDown() {
  war.down = true;
  if (veh.on) { explode(veh.pos.clone(), 0, 1, { noFoe: true }); veh.model.burn(true); hint(veh.type === 'tank' ? '<b>전차 격파!</b> 예비 전차로 다시 출격한다' : veh.type === 'jet' ? '<b>전투기 격추!</b> 예비기로 다시 출격한다' : '<b>헬기 격추!</b> 예비 기체로 다시 출격한다', 3.5); clearMissiles(); await wait(veh.type === 'tank' ? 1.2 : 2.2); }
  else hint('<b>쓰러졌다!</b> 3초 뒤 아군 진영에서 다시 싸운다', 3.5);
  war.theirs++; war.deaths++;
  if (war.mode === 'dm') feed('적 ▸ <b>김민준</b>', 'bad');
  await fade(1, 0.6);
  await wait(1.2);
  const A = war.area;
  state.hp = 100; state.ammo = 30; state.reserve = Math.max(state.reserve, 210); state.reloading = 0;
  if (veh.on) { enterVehicle(veh.type, A.start, A.startYaw ?? 0); }
  else { state.pos.copy(A.start); state.vel.set(0, 0, 0); state.yaw = A.startYaw ?? 0; state.pitch = 0; }
  // clear enemies camping right at the respawn point
  for (const e of war.enemies) if (e.alive && e.root.position.distanceTo(A.start) < 14) { e.inUse = false; e.root.visible = false; e.state = 'dead'; }
  war.invuln = 3;
  await fade(0, 0.6);
  war.down = false;
}

// --- one field battle; resolves when the objective is met
const FIELD_DEFAULTS = { dm: { enemies: 9, allies: 7 }, armor: { enemies: 7, allies: 4 }, air: { enemies: 12, allies: 6 }, jet: { enemies: 12, allies: 10 } };
async function fieldBattle(C) {
  const A = war.area;
  freeTroopers(); clearFoes(); clearAmbient();
  Object.assign(war, { cfg: C, mode: C.mode, active: true, won: false, kills: 0, ours: 0, theirs: 0, deaths: 0, hitT: 9, shellT: 6, boss: null, bossSpawned: false, deadAllies: 0, foeKills: {}, invuln: 2, timeLeft: C.survive || 0, spawnA: 0, spawnE: 0, foeT: 1, objT: 0 });
  const D = FIELD_DEFAULTS[C.mode];
  C.enemies ??= D.enemies; C.allies ??= D.allies;
  state.bounds = A.field;
  // named friends dig in near the start line
  war.named = C.named || [];
  war.named.forEach((s, i) => {
    s.root.visible = true; s.override = null; s.walk = null; s.root.rotation.x = 0; s.root.position.y = 0; s.setOutfit('army'); s.setGear(true);
    const side = i % 2 ? 1 : -1, k = Math.floor(i / 2) + 1;
    s.root.position.set(A.namedAt.x + side * (1.6 + k * 1.6), 0, A.namedAt.z); s.root.rotation.y = Math.PI; armed(s, true);
  });
  // vehicles
  if (C.mode === 'armor') {
    enterVehicle('tank', A.start, A.startYaw ?? 0);
    for (let i = 0; i < (C.allyTanks ?? 0); i++) addFoe('tank', 'ally', A.start.clone().add(new THREE.Vector3((i % 2 ? 1 : -1) * (9 + 4 * Math.floor(i / 2)), 0, 3)), { hp: 99 });
    war.tanksLeft = C.tanks ?? 99;
  } else if (C.mode === 'air') {
    enterVehicle('heli', A.start, A.startYaw ?? 0);
    for (const [x, z] of (C.aaSites || []).slice(0, C.aa ?? 4)) {
      const p = new THREE.Vector3(A.center.x + x, 0, A.center.z + z);
      addFoe('aa', 'enemy', p, { hp: 1.6, fireT: rnd(2, 5), yaw: 0 });
      for (let k = 0; k < 3; k++) { const t = fieldSpawn('enemy'); t.home = p; t.root.position.set(p.x + rnd(-6, 6), 0, p.z + rnd(-6, 6)); t.moveTo = fieldWaypoint(t); }
    }
    war.helisLeft = C.helis ?? 0;
  } else if (C.mode === 'jet') {
    enterVehicle('jet', A.start, A.startYaw ?? 0);
    war.fogFar = scene.fog.far; scene.fog.far = Math.max(scene.fog.far, 950); scene.fog.near = Math.max(scene.fog.near, 120);
    for (const [x, z] of (C.aaSites || []).slice(0, C.aa ?? 0)) addFoe('aa', 'enemy', new THREE.Vector3(A.center.x + x, 0, A.center.z + z), { hp: 1.6, fireT: rnd(2, 5), yaw: 0 });
    war.jetsLeft = C.jets ?? 6; war.foeT = 3;
  }
  for (let i = 0; i < C.allies; i++) { const t = fieldSpawn('ally'); t.root.position.z -= rnd(0, 8); }
  for (let i = 0; i < Math.ceil(C.enemies * 0.7); i++) fieldSpawn('enemy');
  if (!veh.on) { state.pos.copy(A.start); state.vel.set(0, 0, 0); state.yaw = A.startYaw ?? 0; state.pitch = 0; camera.position.copy(eyeFromState()); }
  state.hp = 100; state.ammo = 30; state.reserve = Math.max(state.reserve, 270); state.reloading = 0;
  camera.fov = 70; camera.updateProjectionMatrix();
  setCine(false);
  $('ammo').classList.remove('hidden'); $('hp').classList.remove('hidden');
  fade(0, 0.6);
  const tut = {
    dm: '<b>팀 데스매치!</b> 정해진 전선은 없다 · 마음대로 돌아다니며 싸워라 · <b>마우스를 누르고 있으면 연사</b> · 쓰러져도 아군 진영에서 다시 시작',
    armor: isTouch ? '<b>전차 탑승!</b> 조이스틱 = 주행 · 화면 드래그 = 포탑 · <b>사격</b> = 120mm 주포 · <b>조준</b> 버튼 누르고 있기 = 기관총' : '<b>전차 탑승!</b> <kbd>W</kbd><kbd>S</kbd> 전진/후진 · <kbd>A</kbd><kbd>D</kbd> 차체 회전 · 마우스 = 포탑 · <b>좌클릭</b> 주포 · <b>우클릭 누르기</b> 기관총',
    jet: isTouch ? '<b>전투기 출격!</b> 드래그 = 기수 방향 · 조이스틱 위/아래 = 속도 · <b>사격</b> 누르기 = 기관포 · <b>조준</b> = 미사일 (초록 원에 적이 잡히면 유도)' : '<b>전투기 출격!</b> 마우스 = 기수 방향 · <kbd>W</kbd>/<kbd>S</kbd> 속도 · <kbd>A</kbd>/<kbd>D</kbd> 선회 · <b>좌클릭 누르기</b> 기관포 · <b>우클릭</b> 미사일 (적이 <b>록온</b>되면 유도) · 미사일 경보가 뜨면 급선회!',
    air: isTouch ? '<b>헬기 탑승!</b> 조이스틱 = 비행 · 드래그 = 기수/조준 · <b>사격</b> 누르기 = 기관포 · <b>조준</b> = 로켓' : '<b>헬기 탑승!</b> <kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> 비행 · <kbd>E</kbd>/<kbd>Q</kbd> 고도 · 마우스 = 조준 · <b>좌클릭 누르기</b> 기관포 · <b>우클릭</b> 로켓',
  };
  if (!war.tut) war.tut = {};
  if (!war.tut[C.mode]) { war.tut[C.mode] = true; hint(tut[C.mode], 11); }
  await until(() => war.won);
  war.active = false; setObjective(null); hideHint();
  shells.forEach(s => s.ring.removeFromParent()); shells.length = 0;
  for (const P of projs) { P.on = false; P.sp.visible = false; }
  $('foe').classList.add('hidden'); $('feed').innerHTML = '';
  war.named.forEach(s => { if (s.aim) s.setAim(false); });
  exitVehicle(true); clearAmbient();
  if (war.fogFar) { scene.fog.far = war.fogFar; war.fogFar = 0; world.setMood(world.mood); }
  input.primary = input.secondary = false;
  state.bounds = A.bounds;
  await wait(1.0);
}
function updateField(dt) {
  const C = war.cfg, A = war.area, playing = state.mode === 'play' && !war.down;
  updateFoes(dt); updateAmbient(dt);
  if (!playing) return;
  war.invuln -= dt;
  war.hitT += dt; if (war.hitT > (veh.on ? 6 : 4) && state.hp < 100) state.hp = Math.min(100, state.hp + (veh.on ? 5 : 11) * dt);
  updateFieldTroopers(dt); updateNamed(dt);
  // reinforcements on both sides
  const liveE = war.enemies.filter(e => e.alive).length, liveA = war.allies.filter(a => a.alive).length;
  war.spawnE -= dt; war.spawnA -= dt;
  if (liveE < C.enemies && war.spawnE <= 0) { war.spawnE = rnd(0.8, 2.2); fieldSpawn('enemy'); }
  if (liveA < C.allies && war.spawnA <= 0) { war.spawnA = rnd(1.5, 3.5); fieldSpawn('ally'); }
  if (war.enemies.length > 60) war.enemies = war.enemies.filter(e => e.inUse);
  if (war.allies.length > 40) war.allies = war.allies.filter(e => e.inUse);
  // artillery
  if (C.shells) {
    war.shellT -= dt;
    if (war.shellT <= 0) {
      war.shellT = (1 / C.shells) * rnd(0.6, 1.4);
      const c = Math.random() < 0.5 ? state.pos : (pick(war.allies.filter(a => a.alive))?.root.position || state.pos);
      const a = Math.random() * 6.28, r = rnd(3, 12);
      shellAt(new THREE.Vector3(c.x + Math.cos(a) * r, 0, c.z + Math.sin(a) * r));
    }
  }
  if (C.survive) war.timeLeft -= dt;
  // mode objectives
  if (C.mode === 'dm') {
    if (C.boss && !war.bossSpawned && war.ours >= C.goal * 0.6) {
      war.bossSpawned = true;
      const t = fieldSpawn('enemy'); t.boss = true; t.hp = C.boss.hp; t.root.scale.setScalar(1.18); t.speed = 2.6; t.elite = true; war.boss = t;
      for (let i = 0; i < 3; i++) { const g = fieldSpawn('enemy'); g.elite = true; g.hp += 2; g.root.position.copy(t.root.position).add(new THREE.Vector3(rnd(-3, 3), 0, rnd(-2, 2))); }
      $('foeName').textContent = C.boss.name; $('foeFill').style.width = '100%'; $('foe').classList.remove('hidden');
      hint(`<b>${C.boss.name}</b> 등장! 호위병과 함께 전선으로 나왔다`, 4);
    }
    if (war.boss) $('foeFill').style.width = Math.max(0, war.boss.hp / C.boss.hp * 100) + '%';
    const bossDone = !C.boss || (war.bossSpawned && !war.boss?.alive);
    if (war.ours >= C.goal && bossDone) war.won = true;
    if (war.theirs >= C.goal) {
      war.theirs = 0; war.ours = Math.floor(war.ours * 0.5);
      hint('<b>적이 전선을 밀어붙였다!</b> 아군 점수가 깎였다 — 다시 밀어내라!', 4);
    }
  } else if (C.mode === 'armor') {
    const liveT = foes.filter(f => f.kind === 'tank' && f.team === 'enemy' && !f.dead).length;
    const killed = war.foeKills.tank || 0;
    const target = C.survive ? Infinity : C.tanks;
    war.foeT -= dt;
    if (liveT < (C.conc ?? 2) && killed + liveT < target && war.foeT <= 0) {
      war.foeT = rnd(4, 8);
      const z = A.enemySpawn; addFoe('tank', 'enemy', new THREE.Vector3(rnd(z[0], z[1]), 0, z[2] - 6), { hp: C.tankHp ?? 2, fireT: rnd(4, 7) });
      feed('⚠ 적 전차 접근!', 'bad');
    }
    if (C.survive ? war.timeLeft <= 0 : killed >= C.tanks) war.won = true;
  } else if (C.mode === 'air') {
    const aaLeft = foes.filter(f => f.kind === 'aa' && !f.dead).length;
    const liveH = foes.filter(f => f.kind === 'heli' && f.team === 'enemy' && !f.dead).length;
    war.foeT -= dt;
    if (war.helisLeft > 0 && liveH < 2 && war.foeT <= 0 && aaLeft <= (C.aa ?? 4) - 1) {
      war.foeT = rnd(10, 16); war.helisLeft--;
      const c = new THREE.Vector3(A.center.x + rnd(-30, 30), 0, A.center.z + rnd(-50, -10));
      addFoe('heli', 'enemy', c.clone().add(new THREE.Vector3(0, 30, -80)), { hp: 1.0, center: c, alt: rnd(22, 30), orbitR: rnd(30, 45), orbitSpeed: rnd(0.2, 0.32), fireT: 3 });
      feed('⚠ 적 공격헬기 출현!', 'bad'); hint('<b>적 공격헬기!</b> 로켓이나 기관포로 격추하라', 3);
    }
    const helisDone = war.helisLeft <= 0 && liveH === 0;
    if (aaLeft === 0 && war.kills >= (C.infGoal ?? 0) && helisDone) war.won = true;
  } else if (C.mode === 'jet') {
    const liveJ = foes.filter(f => f.kind === 'jet' && f.team === 'enemy' && !f.dead).length;
    war.foeT -= dt;
    if (war.jetsLeft > 0 && liveJ < (C.conc ?? 2) && war.foeT <= 0) {
      war.foeT = rnd(6, 11); war.jetsLeft--;
      const a = rnd(-1.0, 1.0), p = new THREE.Vector3(A.center.x + Math.sin(a) * 480, rnd(150, 220), A.center.z - Math.cos(a) * 480);
      const f = addFoe('jet', 'enemy', p, { hp: 1, fireT: 3, mode: 'attack' }); f.dir = veh.pos.clone().sub(p).normalize();
      feed('⚠ 적 전투기 접근!', 'bad');
    }
    const aaLeft = foes.filter(f => f.kind === 'aa' && !f.dead).length;
    if (war.jetsLeft <= 0 && liveJ === 0 && aaLeft === 0) war.won = true;
  }
  // objective text
  war.objT -= dt;
  if (war.objT <= 0) {
    war.objT = 0.25;
    if (C.mode === 'dm') setObjective(`${C.title} · 아군 ${war.ours} : ${war.theirs} 적 · 목표 ${C.goal}${C.boss ? ' + 지휘관' : ''} · 내 처치 ${war.kills}`);
    else if (C.mode === 'armor') setObjective(C.survive ? `${C.title} · 버티기 ${Math.max(0, Math.ceil(war.timeLeft))}초 · 전차 격파 ${war.foeKills.tank || 0}` : `${C.title} · 적 전차 ${war.foeKills.tank || 0}/${C.tanks} · 보병 처치 ${war.kills}`);
    else if (C.mode === 'jet') { const aaLeft = foes.filter(f => f.kind === 'aa' && !f.dead).length; setObjective(`${C.title} · 적 전투기 ${war.foeKills.jet || 0}/${C.jets}${C.aa ? ` · 대공포 ${C.aa - aaLeft}/${C.aa}` : ''}`); }
    else { const aaLeft = foes.filter(f => f.kind === 'aa' && !f.dead).length; setObjective(`${C.title} · 대공포 ${(C.aa ?? 4) - aaLeft}/${C.aa ?? 4}${C.infGoal ? ` · 보병 ${Math.min(war.kills, C.infGoal)}/${C.infGoal}` : ''}${C.helis ? ` · 적 헬기 ${war.foeKills.heli || 0}/${C.helis}` : ''}`); }
  }
}

// --- fighter jets: the player's jet (mouse-aim arcade flight), homing missiles, enemy fighters, allied air strikes
const missiles = [];
const lockEl = () => $('lock');
function fireMissile(from, dir, speed, target, team, turn) {
  let M = missiles.find(m => !m.on);
  if (!M) {
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: shellTex, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
    sp.raycast = () => {}; sp.scale.setScalar(1.6); scene.add(sp); M = { sp, p: new THREE.Vector3(), d: new THREE.Vector3() }; missiles.push(M);
  }
  Object.assign(M, { on: true, team, target, speed, turn, life: team === 'ally' ? 6 : 8, trailT: 0 });
  M.p.copy(from); M.d.copy(dir).normalize(); M.sp.visible = true; M.sp.position.copy(from);
  audio.rocket();
  return M;
}
function missileTargetPos(t, out) { return t === PLAYER_ENT ? out.copy(veh.pos) : out.copy(t.pos); }
function updateMissiles(dt) {
  let warn = false;
  for (const M of missiles) {
    if (!M.on) continue;
    M.life -= dt;
    const tgtAlive = M.target && (M.target === PLAYER_ENT ? veh.on && !war.down : !M.target.dead);
    if (tgtAlive) {
      const tp = missileTargetPos(M.target, _a), want = _b.copy(tp).sub(M.p).normalize();
      const ang = M.d.angleTo(want);
      if (ang > 1e-4) { const k = Math.min(1, M.turn * dt / ang); M.d.lerp(want, k).normalize(); }
      const dist = tp.distanceTo(M.p);
      if (M.target === PLAYER_ENT) warn = true;
      if (dist < (M.team === 'ally' ? 9 : 6)) {
        M.on = false; M.sp.visible = false;
        explode(M.p.clone(), 0, 1, { noFoe: true });
        if (M.target === PLAYER_ENT) { if ((war.invuln ?? 0) <= 0) hurtPlayer(war.cfg?.missileDmg ?? 30); }
        else damageFoe(M.target, 1, M.team === 'ally');
        continue;
      }
    }
    M.p.addScaledVector(M.d, M.speed * dt); M.sp.position.copy(M.p);
    M.trailT -= dt;
    if (M.trailT <= 0) { M.trailT = 0.03; const s = boomSprite(world.smokeTex, false); s.sp.position.copy(M.p); s.v.set(0, 0.3, 0); s.life = 1.6; s.s0 = 0.8; s.s1 = 3.2; }
    if (M.p.y < 0.3 || M.life <= 0) { M.on = false; M.sp.visible = false; if (M.p.y < 0.5) explode(M.p.clone().setY(0.1), 30, 6, { byPlayer: M.team === 'ally', team: M.team, vdmg: 1 }); }
  }
  if (warn !== !!veh.mWarn) {
    veh.mWarn = warn;
    $('mwarn').classList.toggle('hidden', !warn);
  }
  if (warn) { veh.beepT = (veh.beepT ?? 0) - dt; if (veh.beepT <= 0) { veh.beepT = 0.35; audio.blip(); } }
}
function clearMissiles() { for (const M of missiles) { M.on = false; M.sp.visible = false; } $('mwarn').classList.add('hidden'); veh.mWarn = false; }
// pick the enemy closest to the aim direction inside a cone
function findLock(aim, cone = 0.42, range = 1100) {
  let best = null, bs = cone;
  for (const f of foes) {
    if (f.dead || f.team !== 'enemy') continue;
    const d = _a.copy(f.pos).sub(veh.pos); const dist = d.length();
    if (dist > range || dist < 30) continue;
    const a = d.normalize().angleTo(aim);
    if (a < bs) { bs = a; best = f; }
  }
  return best;
}
const _q = new THREE.Quaternion(), _up = new THREE.Vector3(0, 1, 0);
function updateJetPlayer(dt, thr, side) {
  const J = veh.model, C = war.cfg, B = war.area.field;
  state.pitch = clamp(state.pitch, -1.25, 1.25);
  state.yaw -= side * dt * 0.9;
  // soft border and ground avoidance override the aim
  const out = veh.pos.x < B.minX || veh.pos.x > B.maxX || veh.pos.z < B.minZ || veh.pos.z > B.maxZ;
  if (out) {
    const home = Math.atan2(-(war.area.center.x - veh.pos.x), -(war.area.center.z - veh.pos.z));
    state.yaw += clamp(wrapA(home - state.yaw), -dt * 0.8, dt * 0.8);
    if (!veh.outWarn) { veh.outWarn = true; hint('작전 공역을 벗어났다! 자동으로 기수를 돌린다', 2.5); setTimeout(() => { veh.outWarn = false; }, 3500); }
  }
  // auto pull-up near the ground (no cheap crashes from a strafing run)
  const ahead = _a.copy(veh.pos).addScaledVector(veh.dir, 160);
  const gnd = Math.max(world.groundAt(veh.pos.x, veh.pos.z), world.groundAt(ahead.x, ahead.z) - 10), agl = veh.pos.y - gnd;
  const tti = veh.dir.y < -0.05 ? (agl - 6) / (-veh.dir.y * veh.speed) : 99;
  if (!war.down && (agl < 30 || tti < 2.6) && state.pitch < 0.35) {
    state.pitch = 0.35;
    if (!veh.pullWarn) { veh.pullWarn = true; hint('<b>PULL UP!</b> 자동 회피 기동', 1.6); setTimeout(() => { veh.pullWarn = false; }, 2500); }
  }
  const aim = _c.set(-Math.sin(state.yaw) * Math.cos(state.pitch), Math.sin(state.pitch), -Math.cos(state.yaw) * Math.cos(state.pitch));
  // turn the nose toward the aim at a limited rate
  if (!war.down) {
    const ang = veh.dir.angleTo(aim);
    if (ang > 1e-4) { const k = Math.min(1, (1.15 * dt) / ang); const prev = veh.dir.clone(); veh.dir.lerp(aim, k).normalize(); veh.turnRate = prev.cross(veh.dir).y / dt; }
    else veh.turnRate = 0;
  } else { veh.dir.y = Math.max(-0.8, veh.dir.y - dt * 0.6); veh.dir.normalize(); }
  const target = 92 + thr * 50;
  veh.speed += clamp(target - veh.speed, -dt * 30, dt * 25);
  if (war.down && veh.pos.y <= 2 + world.groundAt(veh.pos.x, veh.pos.z) * 0.85) { veh.speed = 0; J.root.visible = false; }
  veh.pos.addScaledVector(veh.dir, veh.speed * dt);
  // ground / mountains
  if (!war.down) {
    if (agl < 45 && veh.dir.y < 0 && !veh.altWarn) { veh.altWarn = true; hint('<b>고도 경고!</b> 기수를 올려라', 2); setTimeout(() => { veh.altWarn = false; }, 2500); }
    const crash = veh.pos.y < 3 + world.groundAt(veh.pos.x, veh.pos.z) * 0.85;
    if (crash) { state.hp = 0; war.hitT = 0; fieldDown(); }
  }
  // orientation: nose along dir, bank into the turn
  J.root.position.copy(veh.pos);
  J.root.lookAt(_a.copy(veh.pos).sub(veh.dir));
  veh.bank = (veh.bank ?? 0) + (clamp(-(veh.turnRate || 0) * 0.9, -1.3, 1.3) - (veh.bank ?? 0)) * (1 - Math.exp(-dt * 4));
  J.body.rotation.z = veh.bank;
  J.update(dt, (veh.speed - 70) / 100);
  audio.engine('jet', (veh.speed - 70) / 100);
  // weapons
  veh.mgT -= dt; veh.rocketCd -= dt; veh.rocketT += dt;
  if (veh.rocketT > 5 && veh.rockets < 8) { veh.rocketT = 0; veh.rockets++; }
  veh.lock = findLock(aim);
  if (!war.down) {
    if (input.primary && veh.mgT <= 0) {
      veh.mgT = 0.055; warGunSound(veh.pos);
      const g = J.gun.getWorldPosition(_b.clone());
      const h = aimHit(900, 0.01);
      tracer(g, h.point);
      const f = foeOf(h.object);
      if (f) damageFoe(f, f.kind === 'jet' ? 0.09 : 0.08);
      else if (h.object?.userData.trooper) hitTrooper(h.object.userData.trooper, false);
      else { // near-miss on a fighter still counts a little (big fast targets)
        for (const fo of foes) if (!fo.dead && fo.team === 'enemy' && fo.kind === 'jet') { const ray = new THREE.Ray(camera.position, h.dir); if (ray.distanceSqToPoint(fo.pos) < 16) { damageFoe(fo, 0.06); break; } }
        if (h.point.y < 0.5 && h.distance < 600) dustPuff(h.point.clone().setY(0.1), new THREE.Vector3(0, 1, 0));
      }
    }
    if (input.secondary && veh.rocketCd <= 0 && veh.rockets > 0) {
      veh.rocketCd = 0.9; veh.rockets--;
      const rail = J.rails[veh.podI++ % 2].getWorldPosition(new THREE.Vector3());
      const tgt = veh.lock;
      fireMissile(rail, veh.dir.clone(), 240, tgt, 'ally', tgt ? 2.6 : 0);
      if (!tgt) hint('조준 원 안에 적이 없으면 미사일이 <b>유도되지 않는다</b>', 2);
    }
  }
  // lock reticle
  const L = lockEl();
  if (veh.lock && !war.down) {
    const p = veh.lock.pos.clone().project(camera);
    if (p.z < 1) { L.classList.remove('hidden'); L.style.left = ((p.x * 0.5 + 0.5) * innerWidth) + 'px'; L.style.top = ((-p.y * 0.5 + 0.5) * innerHeight) + 'px'; L.firstChild.textContent = 'LOCK ' + Math.round(veh.lock.pos.distanceTo(veh.pos)) + 'm'; L.classList.add('on'); }
    else L.classList.add('hidden');
  } else L.classList.add('hidden');
  $('ammoNow').textContent = veh.rockets; $('ammoRes').textContent = '미사일 · ' + Math.round(veh.speed * 3.6) + 'km/h';
  // camera: behind and above, looking along the aim
  camera.position.copy(veh.pos).addScaledVector(aim, -26).add(_a.set(0, 6.5, 0));
  camera.lookAt(_b.copy(veh.pos).addScaledVector(aim, 120).add(_a.set(0, 5, 0)));
  if (Math.abs(camera.fov - 72) > 0.01) { camera.fov = 72; camera.updateProjectionMatrix(); }
}
// enemy fighter AI: pursue the player, gun runs, missiles; extend after a pass
function updateEnemyJet(f, dt) {
  const C = war.cfg, M = f.model;
  if (!f.dir) f.dir = new THREE.Vector3(0, 0, 1);
  f.modeT = (f.modeT ?? 0) - dt;
  const toP = _a.copy(veh.pos).sub(f.pos); const dist = toP.length();
  let want;
  if (f.mode === 'extend') { want = f.extendDir; if (f.modeT <= 0) f.mode = 'attack'; }
  else {
    want = _b.copy(veh.pos).addScaledVector(veh.dir, Math.min(120, dist * 0.35)).sub(f.pos).normalize();
    if (dist < 90) { f.mode = 'extend'; f.modeT = rnd(3, 5); f.extendDir = f.dir.clone().add(new THREE.Vector3(rnd(-0.5, 0.5), rnd(0.05, 0.3), rnd(-0.5, 0.5))).normalize(); }
  }
  want = want.clone();
  if (f.pos.y - world.groundAt(f.pos.x + f.dir.x * 150, f.pos.z + f.dir.z * 150) < 70) want.y = Math.max(want.y, 0.4);
  const B = war.area.field;
  if (f.pos.x < B.minX || f.pos.x > B.maxX || f.pos.z < B.minZ || f.pos.z > B.maxZ) want.copy(war.area.center).setY(160).sub(f.pos).normalize();
  want.normalize();
  const ang = f.dir.angleTo(want); const prev = f.dir.clone();
  if (ang > 1e-4) f.dir.lerp(want, Math.min(1, (C.jetTurn ?? 0.85) * dt / ang)).normalize();
  const tr = prev.cross(f.dir).y / dt;
  f.pos.addScaledVector(f.dir, (C.jetSpeed ?? 100) * dt);
  M.root.position.copy(f.pos); M.root.lookAt(_c.copy(f.pos).sub(f.dir));
  f.bank = (f.bank ?? 0) + (clamp(-tr * 0.9, -1.3, 1.3) - (f.bank ?? 0)) * (1 - Math.exp(-dt * 3)); M.body.rotation.z = f.bank;
  M.update(dt, 0.6);
  if (war.down || !veh.on) return;
  const facing = f.dir.angleTo(toP.normalize());
  // guns
  f.fireT -= dt;
  if (f.fireT <= 0 && facing < 0.12 && dist < 520) {
    if (!f.burst) { f.burst = 10; f.hitThis = Math.random() < (C.jetAcc ?? 0.35) * clamp(1.4 - dist / 500, 0.3, 1.2); }
    f.burst--; f.fireT = f.burst > 0 ? 0.06 : rnd(1.6, 2.6);
    const g = M.gun.getWorldPosition(new THREE.Vector3());
    tracer(g, veh.pos.clone().add(new THREE.Vector3(rnd(-1, 1), rnd(-1, 1), rnd(-1, 1)).multiplyScalar(f.hitThis ? 1 : 9)));
    if (camera.position.distanceTo(f.pos) < 200) warGunSound(f.pos);
    if (f.hitThis && (war.invuln ?? 0) <= 0) hurtPlayer((C.jetDmg ?? 12) / 10);
  }
  // missiles
  f.misT = (f.misT ?? rnd(8, 14)) - dt;
  if (f.misT <= 0 && facing < 0.45 && dist < 800 && dist > 120) {
    f.misT = (C.jetMisGap ?? 16) * rnd(0.8, 1.3);
    fireMissile(f.model.rails[0].getWorldPosition(new THREE.Vector3()), f.dir.clone(), C.misSpeed ?? 175, PLAYER_ENT, 'enemy', C.misTurn ?? 1.05);
    hint('<b>⚠ 미사일 경보!</b> 급선회해서 따돌려라', 2.5); feed('⚠ 적 미사일 발사!', 'bad');
  }
}
// allied air strike: a pair of jets screams over and carpets the enemy side with bombs
const strikes = [];
function airStrike() {
  const A = war.area; if (!A?.enemySpawn) return;
  const side = Math.random() < 0.5 ? -1 : 1;
  const z = rnd(A.enemySpawn[2] - 4, A.enemySpawn[3] + 14);
  for (let k = 0; k < 2; k++) {
    const m = vehicleModel('jet', 'ally');
    const s = { m, p: new THREE.Vector3(A.center.x + side * (320 + k * 30), 75 + k * 6, z + k * 9), v: new THREE.Vector3(-side * 150, 0, 0), bombs: k === 0 ? 6 : 5, bombT: 0 };
    m.root.position.copy(s.p); m.root.lookAt(s.p.clone().sub(s.v)); strikes.push(s);
  }
  feed('📻 아군 전투기 폭격 지원!', 'radio');
}
function updateStrikes(dt) {
  for (let i = strikes.length - 1; i >= 0; i--) {
    const s = strikes[i]; s.p.addScaledVector(s.v, dt); s.m.root.position.copy(s.p); s.m.update(dt, 0.9);
    const dx = Math.abs(s.p.x - war.area.center.x);
    if (dx < 30 && s.bombs > 0) { s.bombT -= dt; if (s.bombT <= 0) { s.bombT = 0.09; s.bombs--; const p = new THREE.Vector3(s.p.x + rnd(-3, 3), 0, s.p.z + rnd(-4, 4)); setTimeout(() => explode(p, 0, 5, { team: 'ally', noFoe: false, vdmg: 0.5 }), 650); } }
    if (dx > 380) { s.m.inUse = false; s.m.root.visible = false; strikes.splice(i, 1); }
  }
}
function clearStrikes() { for (const s of strikes) { s.m.inUse = false; s.m.root.visible = false; } strikes.length = 0; }

// ================================================================== CAMPAIGN 2: 하사 → 원수 (war with Japan)
const alive = arr => arr.filter(s => s && !s.dead);
const F = friends; // 0 최서준, 1 이도윤, 2 박지호, 3 정우진, 4 한승민, 5 윤재현, 6 강민성, 7 오세훈
const AREAS = {
  base(peace) {
    const B = peace ? null : world.buildBaseWar();
    return { name: 'base', center: new THREE.Vector3(0, 0, 0), bounds: LAYOUT.bounds, start: new THREE.Vector3(0, 0, -8.1), allyZ: -8.65, cover: B ? B.cover : [{ type: 'box', minX: -9.5, maxX: 9.5, minZ: -9.9, maxZ: -9.1 }],
      spawns: [[-18, 18, -37, -35], [-28, -25, -32, -18], [25, 28, -32, -18]], posts: [-18, 18, -33, -16], advanceTo: -13,
      allyPosts: [-15, -12.5, -7, -4.5, 4.5, 7, 12.5, 15, -17, 17].map(x => new THREE.Vector3(x, 0, -8.75)) };
  },
  front() {
    const Fr = world.buildFront(), c = Fr.center.z;
    return { name: 'front', center: Fr.center, bounds: Fr.bounds, start: new THREE.Vector3(0, 0, c + 7.3), allyZ: c + 6.95, cover: Fr.cover,
      spawns: [[-20, 20, c - 52, c - 48], [-30, -27, c - 40, c - 22], [27, 30, c - 40, c - 22]], posts: [-19, 19, c - 40, c - 12], advanceTo: c - 4,
      allyPosts: [-16, -13, -10, -7.5, -2.5, 2.5, 7.5, 10, 13, 16].map(x => new THREE.Vector3(x, 0, c + 6.9)) };
  },
  // free-roaming team deathmatch inside the base
  baseDM() {
    const B = world.buildBaseWar(), field = { minX: -21, maxX: 21, minZ: -33, maxZ: 12.5 };
    return { name: 'baseDM', center: new THREE.Vector3(0, 0, -8), bounds: LAYOUT.bounds, field, start: new THREE.Vector3(0, 0, 10), startYaw: 0, namedAt: new THREE.Vector3(0, 0, 7.6), cover: B.cover,
      allySpawn: [-12, 12, 8, 11.5], enemySpawn: [-18, 18, -33, -29] };
  },
  // free-roaming team deathmatch across the whole front
  frontDM() {
    const Fr = world.buildFront(), c = Fr.center.z, field = { minX: -30, maxX: 30, minZ: c - 44, maxZ: c + 14 };
    return { name: 'frontDM', center: Fr.center, bounds: Fr.bounds, field, start: new THREE.Vector3(0, 0, c + 10.5), startYaw: 0, namedAt: new THREE.Vector3(0, 0, c + 7), cover: Fr.cover,
      allySpawn: [-14, 14, c + 9, c + 13], enemySpawn: [-26, 26, c - 44, c - 40] };
  },
  // tank battle: the field reaches back past our trench
  armor() {
    const Fr = world.buildFront(), c = Fr.center.z, field = { minX: -32, maxX: 32, minZ: c - 46, maxZ: c + 40 };
    return { name: 'armor', center: Fr.center, bounds: Fr.bounds, field, start: new THREE.Vector3(0, 0, c + 34), startYaw: 0, namedAt: new THREE.Vector3(0, 0, c + 30), cover: Fr.cover,
      allySpawn: [-14, 14, c + 20, c + 28], enemySpawn: [-24, 24, c - 46, c - 40] };
  },
  // helicopter: a wide air box over the front; the ground fight stays on the battlefield
  air() {
    world.buildFarLand();
    const Fr = world.buildFront(), c = Fr.center.z, field = { minX: -95, maxX: 95, minZ: c - 115, maxZ: c + 62 };
    return { name: 'air', center: Fr.center, bounds: Fr.bounds, field, troopField: { minX: -30, maxX: 30, minZ: c - 46, maxZ: c + 14 }, start: new THREE.Vector3(0, 0, c + 55), startYaw: 0, namedAt: new THREE.Vector3(0, 0, c + 7), cover: Fr.cover,
      allySpawn: [-14, 14, c + 8, c + 12], enemySpawn: [-25, 25, c - 46, c - 40] };
  },
};
AREAS.sky = () => {
  world.buildFarLand();
  const Fr = world.buildFront(), c = Fr.center.z, field = { minX: -650, maxX: 650, minZ: c - 650, maxZ: c + 450 };
  return { name: 'sky', center: Fr.center, bounds: Fr.bounds, field, troopField: { minX: -30, maxX: 30, minZ: c - 46, maxZ: c + 14 }, start: new THREE.Vector3(0, 0, c + 240), startYaw: 0, namedAt: new THREE.Vector3(0, 0, c + 7), cover: Fr.cover,
    allySpawn: [-14, 14, c + 8, c + 12], enemySpawn: [-25, 25, c - 46, c - 40] };
};
const AA_SITES = [[-20, -16], [8, -34], [22, -26], [-28, -30], [2, -46]];
function setupArea(name, mood, peace = false) {
  const A = AREAS[name](peace);
  world.setFocus(A.center.x, A.center.z);
  world.setMood(mood);
  state.night = mood === 'night'; flashlight.intensity = 0;
  if (mood === 'night' && !peace) { world.hemi.intensity = 0.34; scene.fog.far = 110; } // battle-lit night (flares, fires): silhouettes stay readable
  if (world.exam) { world.exam.group.visible = false; world.colliders = world.colliders.filter(c => !c.exam); }
  if (world.dojang) world.dojang.group.visible = false;
  if (world.baseWar) world.baseWar.group.visible = name.startsWith('base') && !peace;
  for (const k in ownModels) ownModels[k].root.visible = false;
  boars.forEach(b => { b.state = 'hidden'; b.root.visible = false; });
  for (const tg of world.targets) { tg.up = false; tg.down = false; tg.targetAngle = -Math.PI / 2; }
  sq.mode = null; state.onBoarKill = null; state.shooting = false; state.melee = false; kickVM.visible = false; setKickButtons(false);
  state.bounds = A.bounds;
  war.area = A;
  return A;
}
function resetCast() {
  for (const s of [...friends, sergeant, general, minjun]) {
    if (s.aim) s.setAim(false);
    s.setOutfit('army'); s.setGear(true); s.override = null; s.walk = null; s.gesture = null;
    s.root.rotation.set(0, 0, 0); s.root.position.y = 0; s.eyesShut = false; s.lookTarget = null; s.smile = 0;
    if (s !== minjun) s.root.visible = false;
  }
  sgtRifle.visible = false;
}
const off = (A, x, z) => new THREE.Vector3(A.start.x + x, 0, A.start.z + z);
function place(s, p, look) { s.root.visible = true; s.root.position.set(p.x, 0, p.z); s.root.rotation.set(0, 0, 0); s.override = null; if (look) faceToward(s, look); s.setPose('idle'); }
function who(s) { return s === minjun ? 'player' : s === sergeant ? 'sergeant' : s === general ? 'general' : s.p.name; }
function closeUp(s, d = 1.25, side = 0.35) { shot({ from: frontCam(s, d + 0.35, side, 0), to: frontCam(s, d, side * 0.7, 0), lookFrom: headPos(s, -0.1), lookTo: headPos(s, -0.05), dur: 3, fov: 35 }); }
async function line(s, text, smile = 0.2, cam = true) { if (cam) closeUp(s); await say(who(s), text, { speaker: s, smile }); }
async function radio(text) { audio.blip(); await say('📻 본부 (무전)', text); }
async function narr(text) { await say('narr', text); }
// speaker in front of a short row of listeners (minjun in the middle)
async function briefing(A, speaker, row, lines) {
  const sp = off(A, 0, 3.6), rowZ = 5.6;
  place(speaker, sp, off(A, 0, rowZ)); speaker.setPose('handsBack');
  const all = [...row]; all.splice(Math.floor(all.length / 2), 0, minjun);
  all.forEach((s, i) => { place(s, off(A, (i - (all.length - 1) / 2) * 0.95, rowZ), sp); s.setPose('parade'); s.lookTarget = headPos(speaker); });
  speaker.lookTarget = headPos(minjun);
  shot({ from: off(A, 3.2, rowZ + 3.5).setY(2.3), to: off(A, 2.4, rowZ + 2.8).setY(2.0), lookFrom: off(A, 0, 4.4).setY(1.2), dur: 3.5, fov: 45 });
  await fade(0, 0.8);
  for (const [s, t, sm] of lines) await line(s || speaker, t, sm ?? 0.1);
}
const KNEEL = { thighL: [-1.5, 0, -0.1], kneeL: [1.45, 0, 0], ankleL: [0.05, 0, 0], thighR: [-0.05, 0, 0.12], kneeR: [1.55, 0, 0], ankleR: [0.6, 0, 0], spine: [0.22, 0, 0], neck: [-0.1, 0, 0], shoulderL: [-0.85, 0, -0.1], shoulderR: [-0.95, 0, 0.1], elbowL: [-0.6, 0, 0], elbowR: [-0.5, 0, 0] };
// a friend falls: minjun kneels beside him for the last words
async function fallen(s, A, lines, cry, { at = null, music = 'sorrow' } = {}) {
  setCine(true);
  if (s.aim) s.setAim(false); (s.slung || []).forEach(o => { o.visible = false; });
  const p = at || off(A, 1.6, 1.4);
  for (const o of [...friends, sergeant, general]) if (o !== s) { if (o.aim) o.setAim(false); o.root.visible = false; }
  s.root.visible = true; s.walk = null; s.override = { shoulderL: [0.2, 0, -0.5], shoulderR: [-0.3, 0, 0.4], elbowR: [-0.8, 0, 0] }; s.gesture = null; s.lookTarget = null;
  s.root.position.set(p.x, 0.1, p.z); s.root.rotation.set(-1.42, 0, 0); s.eyesShut = false; s.smile = 0;
  minjun.root.visible = true; minjun.override = KNEEL; minjun.lookTarget = null;
  minjun.root.position.set(p.x + 0.62, 0.52 - 0.98 * minjun.p.height, p.z - 1.05); minjun.root.rotation.set(0, -Math.PI / 2, 0);
  s.root.updateMatrixWorld(true); minjun.root.updateMatrixWorld(true);
  const head = headPos(s, -0.05);
  minjun.lookTarget = head.clone();
  shot({ from: new THREE.Vector3(p.x - 2.4, 1.9, p.z - 0.2), to: new THREE.Vector3(p.x - 2.0, 1.6, p.z - 0.5), lookFrom: new THREE.Vector3(p.x + 0.2, 0.4, p.z - 1.1), dur: 3, fov: 42 });
  await fade(0, 0.6);
  await wait(1.2);
  const faceCam = () => shot({ from: head.clone().add(new THREE.Vector3(-0.35, 0.75, 0.25)), to: head.clone().add(new THREE.Vector3(-0.3, 0.62, 0.2)), lookFrom: head, lookTo: head, dur: 3, fov: 38 });
  const mjCam = () => shot({ from: frontCam(minjun, 1.0, 0.3, -0.3), to: frontCam(minjun, 0.85, 0.25, -0.28), lookFrom: headPos(minjun, -0.08), dur: 3, fov: 38 });
  for (const [who_, t] of lines) {
    if (who_ === 'me') { mjCam(); await say('player', t, { speaker: minjun, smile: 0 }); }
    else { faceCam(); await say(s === sergeant ? 'sergeant' : s === general ? 'general' : s.p.name, t, { speaker: s, smile: who_ === 'smile' ? 0.35 : 0 }); }
  }
  s.eyesShut = true; s.smile = 0;
  faceCam(); await wait(1.6);
  mjCam(); if (music === 'taps') audio.taps(); else if (music === 'sorrow') audio.sorrow();
  await say('player', cry, { speaker: minjun, smile: 0 });
  await wait(1.0);
  await fade(1, 1.2);
  s.dead = true; s.root.visible = false; s.override = null; s.root.rotation.set(0, 0, 0); s.root.position.y = 0; s.eyesShut = false;
  minjun.override = null; minjun.root.position.y = 0; minjun.lookTarget = null;
}
// field promotion
async function promoScene(A, rank, giver, lines, reply = '…명을 받들겠습니다.') {
  setCine(true);
  const g = off(A, 0, 3.6), m = off(A, 0, 5.0);
  place(minjun, m, g); minjun.setPose('parade');
  if (giver && giver !== 'radio') { place(giver, g, m); giver.setPose('parade'); giver.lookTarget = headPos(minjun); minjun.lookTarget = headPos(giver); }
  shot({ from: off(A, 2.6, 4.3).setY(1.6), to: off(A, 2.2, 4.3).setY(1.55), lookFrom: off(A, 0, 4.3).setY(1.35), dur: 3, fov: 40 });
  await fade(0, 0.8);
  for (const t of lines) { if (giver === 'radio') { closeUp(minjun, 1.3); await radio(t); } else await line(giver, t, 0.25); }
  promote(rank);
  closeUp(minjun, 1.3);
  minjun.playGesture('salute', 2.6);
  await say('player', reply, { speaker: minjun, smile: 0.2 });
  if (giver && giver !== 'radio') giver.playGesture('salute', 1.6);
  await wait(1.0);
}
// ---- 하사: timed pop-up range
function updateTimedRange(dt) {
  const T = state.timed; if (!T || !T.active || state.mode !== 'play') return;
  T.t -= dt;
  for (const tg of world.targets) if (tg.up && !tg.down) { tg.upT -= dt; if (tg.upT <= 0) { tg.up = false; tg.targetAngle = -Math.PI / 2; } }
  const upN = world.targets.filter(t => t.up && !t.down).length;
  if (upN < T.conc) { T.popT -= dt; if (T.popT <= 0) { const hid = world.targets.filter(t => !t.up && t.hinge.rotation.x < -1.3); if (hid.length) { const tg = pick(hid); tg.up = true; tg.down = false; tg.targetAngle = 0; tg.upT = T.upTime; audio.targetFall(); } T.popT = 0.35; } }
  setObjective(`과녁 ${T.hits}/${T.goal} · 남은 시간 ${Math.max(0, Math.ceil(T.t))}초`);
}
async function rangeTimed(goal, time, upTime, conc) {
  for (let attempt = 0; ; attempt++) {
    for (const tg of world.targets) { tg.up = false; tg.down = false; tg.targetAngle = -Math.PI / 2; }
    state.targets = world.targets; state.shooting = false;
    state.timed = { active: true, hits: 0, goal, t: time, upTime, conc, popT: 1.0 };
    state.pos.copy(LAYOUT.firingPoint); state.yaw = 0; state.pitch = -0.02; state.vel.set(0, 0, 0);
    state.ammo = 30; state.reserve = 180; state.hp = 100;
    setCine(false); $('ammo').classList.remove('hidden');
    hint(attempt ? '다시! 과녁이 <b>금방 내려간다</b> — 빨리 조준하자' : `과녁이 몇 초 뒤 <b>다시 내려간다</b>! ${time}초 안에 ${goal}개를 맞혀라`, 6);
    await until(() => state.timed.hits >= goal || state.timed.t <= 0);
    const ok = state.timed.hits >= goal;
    state.timed.active = false; setObjective(null); hideHint();
    for (const tg of world.targets) { tg.up = false; tg.targetAngle = -Math.PI / 2; }
    if (ok) return;
    setCine(true); minjun.root.position.copy(state.pos); faceToward(minjun, sergeant.root.position);
    closeUp(sergeant, 1.6);
    await say('sergeant', `시간 초과! ${state.timed.hits}개다. 다시 한다!`, { speaker: sergeant, smile: 0 });
  }
}

async function chapter5() { // 병장 → 하사
  saveCheckpoint('ssg');
  await fade(1, 0.8); setCine(true); resetCast();
  const A = setupArea('base', 'day', true);
  await caption('일주일 후', 2.0);
  await caption('부사관 선발 시험 날이다.', 2.4);
  place(sergeant, new THREE.Vector3(3.2, 0, -7.4), LAYOUT.firingPoint); sergeant.setPose('handsBack');
  place(minjun, new THREE.Vector3(0.6, 0, -7.2), sergeant.root.position);
  sergeant.lookTarget = headPos(minjun); minjun.lookTarget = headPos(sergeant);
  for (const [s, x] of [[F[2], -3.2], [F[4], -4.2], [F[3], -5.2]]) { place(s, new THREE.Vector3(x, 0, -5.8), minjun.root.position); s.setPose('handsBack'); }
  shot({ from: [-2, 2.2, -2.5], to: [-1.2, 2.0, -3.2], lookFrom: [1.6, 1.2, -7.3], dur: 4, fov: 45 });
  await fade(0, 1.0);
  await line(sergeant, '병장 김민준! 너를 부사관 후보로 추천했다.', 0.3);
  await line(minjun, '저, 저를요?', 0.4);
  await line(sergeant, '오늘 시험은 사격이다. 이번 과녁은 몇 초 만에 다시 내려간다.', 0.1);
  await line(sergeant, '45초 안에 과녁 15개! 실패하면 처음부터 다시다.', 0);
  bark(F[2], '민준아, 할 수 있어!', 2.4);
  await line(minjun, '알겠습니다! 해내겠습니다!', 0.3);
  await fade(1, 0.5); await fade(0, 0.5);
  await rangeTimed(15, 45, 2.4, 3);
  await wait(0.8);
  setCine(true);
  place(minjun, new THREE.Vector3(0.6, 0, -7.2), sergeant.root.position); minjun.lookTarget = headPos(sergeant);
  sergeant.playGesture('thumbsUp', 2.4);
  await line(sergeant, '훌륭하다! 오늘부로 너는 부사관이다.', 0.9);
  promote('ssg');
  closeUp(minjun); minjun.playGesture('salute', 2.6);
  await say('player', '충성! 하사 김민준, 감사합니다!', { speaker: minjun, smile: 0.8 });
  bark(F[4], '하사님이시다~!', 2.2); setTimeout(() => bark(F[3], '와, 진짜 빠르다!', 2.2), 700);
  F[2].playGesture('clap', 2); F[4].playGesture('raiseHand', 2);
  await wait(2.2);
  await fade(1, 1.2);
}

async function chapter6() { // 하사 → 중사: night exercise against the red-band opposing force
  saveCheckpoint('sfc');
  await fade(1, 0.8); setCine(true); resetCast();
  const A = setupArea('base', 'night', true);
  await caption('한 달 후', 2.0);
  await caption('야간 대항군 훈련', 2.4);
  await briefing(A, sergeant, [F[4], F[3]], [
    [sergeant, '오늘은 야간 대항군 훈련이다. 헬멧에 빨간 띠를 두른 게 대항군이다.'],
    [sergeant, '훈련탄이라 죽지는 않는다. 하지만 맞으면 엄청 아프다!'],
    [F[4], '이번엔 같은 편이다, 민준아. 등 뒤는 맡겨!', 0.6],
    [sergeant, '김민준 하사가 분대를 지휘한다. 모래주머니 뒤에서 버텨라!'],
  ]);
  await fade(1, 0.5);
  await battle({ title: '대항군 훈련', faction: 'opfor', waves: [4, 5, 6], acc: 0.1, dmg: 6, fireGap: 2.6, allies: 3, named: [F[4], F[3]], shells: 0 });
  setCine(true);
  await fade(1, 0.6);
  await promoScene(A, 'sfc', sergeant, ['훈련 끝! 대항군 전멸이다.', '김민준, 훌륭한 지휘였다. 오늘부로 중사다!'], '충성! 감사합니다, 상사님!');
  // ominous news
  await fade(1, 0.8);
  place(F[2], off(A, -0.9, 5.0), minjun.root.position); F[2].lookTarget = headPos(minjun); minjun.lookTarget = headPos(F[2]);
  shot({ from: off(A, 2.5, 6.5).setY(1.7), lookFrom: off(A, -0.4, 5).setY(1.5), dur: 3, fov: 42 });
  await fade(0, 0.6);
  audio.blip();
  await say('📺 뉴스 속보', '일본 자위대, 동해에서 대규모 상륙 훈련… 정부 "긴장 고조, 예의 주시"');
  await line(F[2], '민준아… 설마 전쟁 나는 건 아니겠지?', 0);
  await line(minjun, '…설마. 훈련이겠지.', 0);
  await fade(1, 1.4);
}

// ---------- war chapters
async function warIntro(area, mood) { await fade(1, 0.8); setCine(true); resetCast(); freeTroopers(); clearFoes(); clearAmbient(); return setupArea(area, mood); }

// ---- story helpers: different ways a chapter can end (not every fight ends in a death and a salute)
const SIT = { thighL: [-1.5, 0, -0.16], thighR: [-1.42, 0, 0.18], kneeL: [0.35, 0, 0], kneeR: [0.7, 0, 0], ankleL: [-0.2, 0, 0], ankleR: [-0.35, 0, 0], spine: [-0.1, 0, 0], neck: [0.25, 0, 0], shoulderL: [0.1, 0, -0.18], shoulderR: [0.1, 0, 0.18], elbowL: [-0.5, 0, 0], elbowR: [-0.5, 0, 0] };
function sitDown(s, p, look, extra = null) {
  place(s, p, look); if (s.aim) s.setAim(false);
  s.override = { ...SIT, ...(extra || {}) }; s.root.position.y = 0.14 - 0.98 * s.p.height;
}
function riseUp(s) { s.override = null; s.root.position.y = 0; s.lookTarget = null; s.eyesShut = false; }
function hideOthers(keep) { for (const o of [...friends, sergeant, general]) if (!keep.includes(o)) { if (o.aim) o.setAim(false); o.root.visible = false; } }
// a quiet promotion: the rank changes on the HUD without the fanfare
function quietPromo(rank) { promote(rank, false, true); }

// wounded, not killed: minjun kneels by him until the medics take him away
async function woundedScene(s, A, lines, { at = null } = {}) {
  setCine(true); hideOthers([s]);
  const p = at || off(A, 1.6, 1.4);
  s.root.visible = true; if (s.aim) s.setAim(false); s.walk = null; s.gesture = null;
  s.override = { thighL: [-1.45, 0, -0.18], thighR: [-1.2, 0, 0.12], kneeL: [0.25, 0, 0], kneeR: [1.3, 0, 0], ankleL: [0.3, 0, 0], ankleR: [-0.2, 0, 0], spine: [-0.18, 0, 0] };
  s.root.position.set(p.x, 0.16 - 0.98 * s.p.height, p.z); s.root.rotation.set(0, Math.PI, 0);
  place(minjun, new THREE.Vector3(p.x, 0, p.z - 1.0), p); minjun.override = KNEEL; minjun.root.position.y = 0.52 - 0.98 * minjun.p.height;
  s.lookTarget = headPos(minjun, -0.3); minjun.lookTarget = headPos(s);
  shot({ from: new THREE.Vector3(p.x - 3.0, 1.4, p.z + 1.2), to: new THREE.Vector3(p.x - 2.6, 1.3, p.z + 0.8), lookFrom: new THREE.Vector3(p.x, 0.7, p.z - 0.5), dur: 3, fov: 42 });
  await fade(0, 0.6);
  for (const [w, t, sm] of lines) await line(w === 'me' ? minjun : s, t, sm ?? 0);
  await fade(1, 0.8);
  s.override = null; s.root.position.y = 0; s.root.rotation.set(0, 0, 0); s.root.visible = false; s.wounded = true; s.lookTarget = null;
  minjun.override = null; minjun.root.position.y = 0; minjun.lookTarget = null;
}

// a death with no last words: minjun finds him afterwards, sitting as if asleep
async function quietDeath(s, A, search, lines, { at = null } = {}) {
  setCine(true); hideOthers([s]);
  const p = at || off(A, -2.0, -2.0);
  sitDown(s, p, new THREE.Vector3(p.x, 0, p.z + 5), { neck: [0.62, 0, 0.3], spine: [-0.02, 0, 0.1], shoulderL: [0.35, 0, -0.05], shoulderR: [0.3, 0, 0.05] });
  s.eyesShut = true; s.smile = 0;
  place(minjun, new THREE.Vector3(p.x + 5, 0, p.z + 6), p);
  shot({ from: new THREE.Vector3(p.x + 0.5, 2.0, p.z + 10), to: new THREE.Vector3(p.x + 0.8, 1.8, p.z + 8.8), lookFrom: new THREE.Vector3(p.x + 2.2, 0.7, p.z + 2.6), dur: 6, fov: 48 });
  await fade(0, 1.2);
  for (const t of search) await say('player', t, { speaker: minjun, smile: 0 });
  walkTo(minjun, new THREE.Vector3(p.x + 0.9, 0, p.z + 1.0), 1.0);
  await wait(4.2);
  minjun.walk = null; faceToward(minjun, p);
  minjun.override = KNEEL; minjun.root.position.y = 0.52 - 0.98 * minjun.p.height; minjun.lookTarget = headPos(s, -0.05);
  const head = headPos(s, -0.05);
  shot({ from: head.clone().add(new THREE.Vector3(-0.9, 0.3, 1.1)), to: head.clone().add(new THREE.Vector3(-0.75, 0.25, 0.9)), lookFrom: head, lookTo: head, dur: 4, fov: 38 });
  await wait(2.4); // nothing. no music.
  for (const [w, t] of lines) {
    if (w === 'narr') await narr(t);
    else { shot({ from: frontCam(minjun, 1.0, 0.3, -0.3), to: frontCam(minjun, 0.9, 0.25, -0.28), lookFrom: headPos(minjun, -0.08), dur: 3, fov: 38 }); await say('player', t, { speaker: minjun, smile: 0 }); }
  }
  await wait(1.2);
  await fade(1, 1.6);
  s.dead = true; s.root.visible = false; riseUp(s); minjun.override = null; minjun.root.position.y = 0; minjun.lookTarget = null;
}

// funeral on the battlefield: rifle bayonet-down in the earth, helmet on the stock, the unit in two ranks
let fieldGrave = null;
function buildFieldGrave() {
  if (fieldGrave) return fieldGrave;
  const g = new THREE.Group(); scene.add(g);
  const dark = new THREE.MeshStandardMaterial({ color: 0x23251f, roughness: 0.6, metalness: 0.4 });
  const wood = new THREE.MeshStandardMaterial({ color: 0x5a3e26, roughness: 0.8 });
  const rifle = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.95, 0.09), dark); rifle.position.y = 0.48; g.add(rifle);
  const stock = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.26, 0.14), wood); stock.position.y = 1.0; g.add(stock);
  const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.17, 18, 10, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x4c5634, roughness: 0.85 }));
  helmet.position.y = 1.1; helmet.scale.set(1, 0.85, 1.1); g.add(helmet);
  const tag = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.08, 0.005), new THREE.MeshStandardMaterial({ color: 0xc8c8c8, metalness: 0.9, roughness: 0.3 })); tag.position.set(0, 0.95, 0.075); g.add(tag);
  const mound = new THREE.Mesh(new THREE.SphereGeometry(0.7, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x4a3c2c, roughness: 1 })); mound.scale.set(1, 0.25, 1.6); mound.position.z = 0.7; g.add(mound);
  for (const [x, z] of [[-0.25, 0.25], [0.3, 0.4], [0.05, 1.3]]) { const f = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.16, 6), new THREE.MeshStandardMaterial({ color: 0xf0ecf2 })); f.position.set(x, 0.17, z); g.add(f); }
  return fieldGrave = g;
}
async function funeral(A, lines) {
  setCine(true); resetCast(); freeTroopers();
  const G = buildFieldGrave(); const gp = off(A, 0, 2.2); G.position.copy(gp); G.rotation.y = Math.PI; G.visible = true;
  place(minjun, off(A, 0, 4.0), gp); minjun.setPose('parade');
  for (let r = 0; r < 2; r++) for (let i = 0; i < 6; i++) { const t = trooper('ally'); t.isTrooper = true; t.atEase = true; t.root.position.copy(off(A, -3.0 + i * 1.2, 5.6 + r * 1.2)); t.root.rotation.y = Math.PI; t.kneel = false; }
  shot({ from: off(A, 6.5, 1.2).setY(2.3), to: off(A, 5.6, 1.6).setY(2.1), lookFrom: off(A, -0.5, 4.2).setY(0.9), dur: 6, fov: 44 });
  await fade(0, 1.4);
  audio.taps();
  await wait(2.5);
  minjun.lookTarget = gp.clone().setY(1.0);
  for (const [w, t] of lines) {
    if (w === 'narr') await narr(t);
    else { closeUp(minjun, 1.3); await say('player', t, { speaker: minjun, smile: 0 }); }
  }
  minjun.playGesture('salute', 3.5);
  shot({ from: off(A, 0, 7.5).setY(1.7), to: off(A, 0, 6.8).setY(1.6), lookFrom: off(A, 0, 2.2).setY(1.0), dur: 4, fov: 38 });
  await wait(3.8);
  await fade(1, 1.4);
  G.visible = false; freeTroopers();
}

async function chapter7() { // 중사 → 상사: the war begins at the base · 오세훈 falls · a night of grief
  saveCheckpoint('war1');
  const A = await warIntro('baseDM', 'smoke');
  await caption('다음 날 새벽 4시', 2.2);
  audio.siren(9);
  place(minjun, new THREE.Vector3(0, 0, 11.5), new THREE.Vector3(0, 0, 0));
  shot({ from: [3.5, 1.7, 6], to: [2.8, 1.8, 5.2], lookFrom: [0, 1.4, 12], lookTo: [-2, 3, 13], dur: 5, fov: 50 });
  await fade(0, 1.0);
  setTimeout(() => explode(new THREE.Vector3(-6, 0, 14.5), 0), 600);
  setTimeout(() => explode(new THREE.Vector3(9, 0, 13.5), 0), 1900);
  await wait(1.0);
  await line(minjun, '뭐, 뭐야?! 폭발이다!', 0);
  await caption('일본이 대한민국에 선전포고를 했다.', 2.8);
  await briefing(A, general, [F[7], F[2], F[4], F[3]], [
    [general, '제군들! 오늘 새벽, 일본이 대한민국에 전쟁을 선포했다!'],
    [general, '적 상륙부대가 해안을 넘어 이 기지까지 밀려오고 있다.'],
    [general, '여기서 막지 못하면 뒤에 있는 가족들이 위험하다. 전원 전투 준비!'],
    [F[7], '민준아… 나 무서워.', 0],
    [minjun, '세훈아, 내 옆에 붙어 있어. 같이 살아서 돌아가자.', 0.1],
    [sergeant, '전원 돌격! 기지 안으로 들어온 적을 쓸어버려!!'],
  ]);
  general.root.visible = false;
  await fade(1, 0.5);
  await fieldBattle({ mode: 'dm', title: '기지 방어전', goal: 25, enemies: 8, allies: 7, acc: 0.12, dmg: 7, fireGap: 2.4, named: [F[7], F[2], F[4], F[3]], shells: 0.04, shellDmg: 35, airSupport: true });
  setCine(true);
  explode(off(A, 2.2, 1.0), 0);
  await wait(0.6);
  await fallen(F[7], A, [
    ['', '미, 민준아… 나 좀… 다친 것 같아…'],
    ['me', '세훈아! 정신 차려! 의무병!! 여기 의무병!!'],
    ['', '하하… 같이… 살아서 돌아가자고 했는데…'],
    ['smile', '엄마한테… 미안하다고… 전해 줘…'],
  ], '세훈아!!! 오세훈!!!', { music: 'sorrow' });
  // that night: no promotion, no speeches
  world.setMood('night'); freeTroopers(); clearFoes();
  await caption('그날 밤', 2.0);
  const bench = new THREE.Vector3(3.2, 0, 7.5);
  sitDown(minjun, bench, new THREE.Vector3(3.2, 0, 2), { neck: [0.45, 0, 0], shoulderL: [-0.9, 0, 0.35], shoulderR: [-0.9, 0, -0.35], elbowL: [-1.4, 0, 0], elbowR: [-1.4, 0, 0] });
  shot({ from: [6.5, 1.3, 4.5], to: [5.8, 1.2, 5.0], lookFrom: [3.2, 0.6, 7.3], dur: 6, fov: 40 });
  await fade(0, 1.6);
  await narr('세훈이의 인식표는 아직 따뜻했다.');
  await narr('같이 살아서 돌아가자고 한 건 나였다.');
  place(sergeant, new THREE.Vector3(5.2, 0, 3.6), bench); walkTo(sergeant, new THREE.Vector3(4.1, 0, 7.2), 0.9);
  await wait(2.6); sergeant.walk = null;
  sitDown(sergeant, new THREE.Vector3(4.05, 0, 7.45), new THREE.Vector3(4.05, 0, 2));
  sergeant.lookTarget = headPos(minjun);
  shot({ from: [3.7, 1.0, 5.6], to: [3.65, 0.95, 5.8], lookFrom: [3.6, 0.7, 7.45], dur: 5, fov: 38 });
  await wait(1.6);
  await say('sergeant', '…', { speaker: sergeant });
  await say('player', '제가… 약속했는데요. 옆에 붙어 있으라고. 제가 그렇게 말했는데…', { speaker: minjun, smile: 0 });
  await say('sergeant', '민준아. 울어라.', { speaker: sergeant });
  await say('sergeant', '지금 안 울면, 평생 못 운다. 나는 그랬다.', { speaker: sergeant });
  await say('player', '흐윽… 세훈아… 미안해… 미안해…', { speaker: minjun, smile: 0 });
  await wait(1.5);
  await say('sergeant', '내일 아침에 진급 명령이 내려온다. 기뻐하지 않아도 된다.', { speaker: sergeant });
  await say('sergeant', '그래도 받아라. 세훈이 몫까지 책임지라는 뜻이다.', { speaker: sergeant });
  await fade(1, 1.6);
  riseUp(minjun); riseUp(sergeant); sergeant.root.visible = false;
  await caption('다음 날 아침, 김민준은 상사가 되었다.', 2.8);
  quietPromo('msg');
  await caption('아무도 박수를 치지 않았다.', 2.6);
  await narr('세훈이 어머니께. 세훈이는 마지막까지 어머니께 미안하다고 했습니다. …죄송합니다. 지켜 주지 못했습니다.');
  world.setMood('smoke');
}

async function chapter8() { // 상사 → 원사: night attack · 강민성 goes missing
  saveCheckpoint('war2');
  const A = await warIntro('baseDM', 'night');
  await caption('이틀 후 밤', 2.0);
  await briefing(A, sergeant, [F[6], F[2], F[4]], [
    [sergeant, '적 특수부대가 철조망을 끊고 기지 안까지 들어왔다!'],
    [sergeant, '이제 정해진 전선 같은 건 없다. 막사, 사격장, 연병장… 보이는 대로 쏴라!'],
    [F[6], '세훈이 몫까지… 내가 다 갚아 준다.', 0],
    [minjun, '민성아, 흥분하지 마. 혼자 앞으로 나가지 말고.', 0],
  ]);
  await fade(1, 0.5);
  await fieldBattle({ mode: 'dm', title: '기지 소탕전', goal: 30, enemies: 9, allies: 7, acc: 0.13, dmg: 8, fireGap: 2.2, named: [F[6], F[2], F[4]] });
  // after the fight: 민성 is nowhere
  setCine(true); hideOthers([F[2], sergeant]);
  place(minjun, off(A, 0, 0), off(A, 0, -10));
  shot({ from: off(A, 3, 4).setY(1.9), lookFrom: off(A, 0, -2).setY(1.2), dur: 4, fov: 46 });
  await fade(0, 0.6);
  await say('player', '민성아! 강민성!! 대답해!!', { speaker: minjun, smile: 0 });
  await wait(0.6);
  await say('player', '민성아!!!', { speaker: minjun, smile: 0 });
  place(F[2], off(A, -1.2, 1.5), minjun.root.position);
  await line(F[2], '민준아… 저쪽 철조망에 민성이 소총이 떨어져 있었어. 피는… 없었어.', 0);
  await radio('강민성 하사, 적에게 끌려가는 걸 봤다는 보고가 있다. 생사 불명.');
  await line(minjun, '제가 찾으러 가겠습니다! 지금 쫓아가면 따라잡을 수 있어요!', 0);
  place(sergeant, off(A, 1.0, 1.2), minjun.root.position);
  await line(sergeant, '안 돼! 지금 나가면 너도 끌려간다!', 0);
  await line(sergeant, '살아 있다면… 반드시 되찾는다. 내가 약속한다.', 0);
  await radio('기지 사수를 확인했다. 김민준 상사, 원사로 진급한다.');
  closeUp(minjun, 1.2);
  await say('player', '…진급 같은 거 지금 필요 없습니다. 민성이를 찾게 해 주십시오.', { speaker: minjun, smile: 0 });
  await radio('…명령이다, 김민준 원사. 남은 병력을 이끌고 동부 전선으로 이동하라.');
  quietPromo('sgm');
  await wait(0.8);
  await fade(1, 1.2);
}

async function chapter9() { // 원사 → 준위: the eastern front at dusk · 윤재현 wounded, evacuated
  saveCheckpoint('war3');
  const A = await warIntro('frontDM', 'dusk');
  await caption('사흘 후 · 동부 전선', 2.6);
  await briefing(A, general, [F[5], F[2], F[1], F[0]], [
    [general, '여기가 동부 마지막 방어선이다. 뚫리면 서울까지 막을 게 없다.'],
    [general, '적은 저 폐허 뒤에 숨어서 쏜다. 머리를 내밀 때를 노려라.'],
    [F[5], '민준아, 나 고향이 바로 이 근처야. 저 산 너머에 우리 할머니 사셔.', 0.1],
    [minjun, '재현아, 같이 지키자. 할머니한테 인사드리러 가야지.', 0.2],
  ]);
  general.root.visible = false;
  await fade(1, 0.5);
  await fieldBattle({ mode: 'dm', title: '동부 전선 전투', goal: 30, enemies: 10, allies: 8, acc: 0.14, dmg: 8, fireGap: 2.2, named: [F[5], F[2], F[1], F[0]], shells: 0.08, shellDmg: 40, airSupport: true });
  await woundedScene(F[5], A, [
    ['', '크윽… 어깨… 어깨만 맞았어… 괜찮아…', 0],
    ['me', '괜찮긴 뭐가 괜찮아! 의무병!! 여기 후송!!', 0],
    ['', '민준아… 아까 봤어? 피난 가던 할머니들이… 우리한테 손 흔들어 주시더라.', 0.3],
    ['', '우리 할머니도… 저 안에 계셨을지도 몰라. 그럼… 지킨 거지?', 0.35],
    ['me', '그래. 네가 지켰어. 그러니까 꼭 살아서 할머니한테 자랑해.', 0.2],
  ]);
  await caption('윤재현은 헬기로 후송되었다. 살 수 있다고 했다.', 2.8);
  place(minjun, off(A, 0, 5.0), off(A, 0, 3.6)); place(general, off(A, 0, 3.6), off(A, 0, 5.0)); general.setPose('handsBack');
  general.lookTarget = headPos(minjun); minjun.lookTarget = headPos(general);
  shot({ from: off(A, 2.6, 4.3).setY(1.6), to: off(A, 2.2, 4.3).setY(1.55), lookFrom: off(A, 0, 4.3).setY(1.35), dur: 3, fov: 40 });
  await fade(0, 0.8);
  await line(general, '김민준. 오늘부터 준위다.', 0);
  await line(general, '…솔직히 말하지. 이런 식으로 주는 진급은, 나도 주고 싶지 않다.', 0);
  await line(minjun, '…알고 있습니다. 받겠습니다.', 0);
  quietPromo('wo');
  await wait(0.8);
  await fade(1, 1.2);
}

async function chapter10() { // 준위 → 소위: the tank battle · 이도윤 pulled from a burning tank
  saveCheckpoint('war4');
  const A = await warIntro('armor', 'smoke');
  await caption('엿새째 · 연막 속의 전차전', 2.6);
  await briefing(A, sergeant, [F[1], F[2], F[0]], [
    [sergeant, '적 전차부대가 연막 뒤에서 밀고 온다! 보병만으론 못 막는다.'],
    [sergeant, '전차장이 부상당했다. 김 준위, 네가 전차를 몬다. 이도윤이 장전수다!'],
    [F[1], '민준아, 탄은 내가 쉬지 않고 넣을게. 넌 쏘기만 해!', 0.3],
    [minjun, '좋아. 적 전차 여섯 대, 전부 잡는다!', 0.1],
  ]);
  await fade(1, 0.5);
  await fieldBattle({ mode: 'armor', title: '전차 돌파', tanks: 6, conc: 2, tankHp: 2, tankAcc: 0.26, tankDmg: 16, tankGap: 5.5, enemies: 7, allies: 5, acc: 0.12, vehDmg: 0.7, at: 0.2, atDmg: 10, fireGap: 2.1, allyTanks: 1, airSupport: true });
  // the last enemy shell hits our tank: minjun drags 도윤 out
  setCine(true);
  const tp = off(A, 3.5, -3); explode(tp, 0); setTimeout(() => explode(tp.clone().setX(tp.x + 0.6), 0), 500);
  await wait(0.8);
  await woundedScene(F[1], A, [
    ['', '콜록… 콜록… 민준아… 해치가… 안 열려서…', 0],
    ['me', '내가 끌어냈어! 숨 쉬어, 도윤아! 천천히!', 0],
    ['', '전차… 우리 전차는…?', 0],
    ['me', '타 버렸어. 상관없어. 너만 살면 돼.', 0],
    ['', '하하… 그럼 이제… 준위님이 아니라… 뭐라고 불러야 돼…?', 0.4],
  ], { at: off(A, 1.6, -0.6) });
  await caption('이도윤은 화상을 입고 후송되었다.', 2.4);
  await promoScene(A, 'lt2', general, ['전장 임관이다. 김민준, 오늘부터 너는 소위, 장교다.', '장교는 부하보다 먼저 서고, 부하보다 늦게 쉰다.'], '…소위 김민준. 명심하겠습니다.');
  await fade(1, 1.2);
}

async function chapter11() { // 소위 → 중위: night assault · 최서준, found at dawn
  saveCheckpoint('war5');
  const A = await warIntro('frontDM', 'night');
  await caption('열흘째 밤', 2.2);
  await briefing(A, sergeant, [F[0], F[2], F[3]], [
    [sergeant, '김 소위님, 적 정예 부대가 야습을 해 옵니다. 참호에만 있으면 포위당합니다.'],
    [sergeant, '전 병력, 참호 밖으로 나가서 싸웁니다! 전장 전체가 싸움터입니다!'],
    [minjun, '상사님, 저한테 존댓말 하지 마세요… 어색합니다.', 0.3],
    [sergeant, '군대는 계급이지, 소위님. …살아서 술 한잔 사라.', 0.4],
    [F[0], '민준아, 이번에도 내가 네 옆이다. 첫날 너 깨운 것도 나잖아.', 0.2],
  ]);
  await fade(1, 0.5);
  await fieldBattle({ mode: 'dm', title: '야간 난전', goal: 35, enemies: 11, allies: 8, elite: 0.2, acc: 0.15, dmg: 9, fireGap: 2.0, named: [F[0], F[2], F[3]], shells: 0.05, shellDmg: 40 });
  world.setMood('dusk');
  await caption('새벽', 1.8);
  await quietDeath(F[0], A, ['서준아? 최서준! 어디 있어!', '…야, 거기서 자면 어떡해. 일어나. 다 끝났어.'], [
    ['', '…서준아.'],
    ['', '첫날처럼… 나 좀 깨워 줘야지. 이번엔 네가 늦잠이야?'],
    ['narr', '울음이 나오지 않았다. 그게 더 무서웠다.'],
  ]);
  world.setMood('night');
  await radio('야습 저지를 확인했다. 김민준 소위, 중위로 진급한다.');
  await radio('…김 소위? 응답하라. 김민준 소위.');
  closeUp(minjun, 1.3);
  await say('player', '…', { speaker: minjun, smile: 0 });
  quietPromo('lt1');
  await wait(1.0);
  await fade(1, 1.2);
}

async function chapter12() { // 중위 → 대위: helicopter mission · 정우진 lives · a letter from home
  saveCheckpoint('war6');
  const A = await warIntro('air', 'day');
  await caption('보름째 · 중부 보급로 상공', 2.4);
  await briefing(A, general, [F[3], F[2], F[4]], [
    [general, '적 대공포 진지 네 곳이 보급로를 막고 있다. 수송기가 한 대도 못 뜬다.'],
    [general, '김민준 중위, 헬기로 가서 대공포를 전부 부숴라. 지상 부대가 같이 밀고 들어간다.'],
    [F[3], '민준아, 내가 부조종석에 탄다. 이번엔 내가 이긴다고 했었지?', 0.3],
    [minjun, '…그래, 우진아. 같이 날자. 이번엔 같이 내려오는 거다.', 0],
  ]);
  general.root.visible = false;
  await fade(1, 0.5);
  await fieldBattle({ mode: 'air', title: '헬기 작전', aa: 4, aaSites: AA_SITES, infGoal: 12, helis: 0, aaAcc: 0.22, aaDmg: 9, aaGap: 2.8, enemies: 18, allies: 12, acc: 0.05, vehDmg: 0.6, fireGap: 2.0 });
  // landing zone: both alive
  setCine(true); hideOthers([F[3]]);
  place(minjun, off(A, 0, 0), off(A, 0, -5)); place(F[3], off(A, 1.0, 0.2), minjun.root.position);
  F[3].lookTarget = headPos(minjun); minjun.lookTarget = headPos(F[3]);
  shot({ from: off(A, -2.5, 3).setY(1.7), to: off(A, -2.0, 2.5).setY(1.6), lookFrom: off(A, 0.5, 0).setY(1.4), dur: 3.5, fov: 42 });
  await fade(0, 0.6);
  await line(F[3], '…살았다. 우리 살았어, 민준아!', 0.6);
  await line(minjun, '하… 하하… 하하하! 살았다!', 0.7);
  await line(F[3], '아, 맞다. 보급로 뚫리자마자 우편 행낭이 왔는데… 이거 네 거야.', 0.4);
  await caption('엄마의 편지', 2.0);
  closeUp(minjun, 1.1);
  audio.musicBox();
  await narr('민준아. 밥은 잘 먹고 있니. 엄마는 매일 아침 뉴스부터 본다.');
  await narr('이름이 안 나오면, 그날은 하루 종일 감사하다고 기도한다.');
  await narr('계급 같은 건 몰라도 된다. 그냥… 살아서 와. 엄마는 그거면 된다.');
  await say('player', '…엄마.', { speaker: minjun, smile: 0 });
  await line(F[3], '…울어도 돼. 나 안 본다.', 0.2);
  await fade(1, 0.8);
  place(minjun, off(A, 0, 5.0), off(A, 0, 3.6)); place(general, off(A, 0, 3.6), off(A, 0, 5.0)); general.setPose('handsBack'); F[3].root.visible = false;
  general.lookTarget = headPos(minjun); minjun.lookTarget = headPos(general);
  shot({ from: off(A, 2.6, 4.3).setY(1.6), to: off(A, 2.2, 4.3).setY(1.55), lookFrom: off(A, 0, 4.3).setY(1.35), dur: 3, fov: 40 });
  await fade(0, 0.8);
  await line(general, '보급로가 뚫렸다. 김민준, 대위로 진급한다. 이제 중대를 이끈다.', 0.1);
  quietPromo('cpt');
  await line(minjun, '…엄마한테 답장에 쓸 게 하나 생겼네요.', 0.3);
  await caption('정우진은 항공대로 전출되었다.', 2.4);
  await fade(1, 1.2);
}

async function chapter13() { // 대위 → 소령: 박태훈 상사 · a funeral in the field
  saveCheckpoint('war7');
  const A = await warIntro('frontDM', 'dusk');
  await caption('스무날째 · 해 질 녘', 2.4);
  await briefing(A, sergeant, [F[2], F[4]], [
    [sergeant, '김 대위님. 처음 사격장에서 과녁 맞히던 이등병이 벌써 대위라니.', 0.3],
    [minjun, '다 상사님 덕분입니다. …이 전쟁 끝나면 술 사겠다고 했죠.', 0.3],
    [sergeant, '비싼 걸로 사라. 자, 오늘도 살아남읍시다. 포격이 심합니다. 빨간 원 조심하십시오!'],
  ]);
  await fade(1, 0.5);
  await fieldBattle({ mode: 'dm', title: '해 질 녘 난전', goal: 38, enemies: 12, allies: 9, elite: 0.2, acc: 0.17, dmg: 10, fireGap: 1.8, named: [sergeant, F[2], F[4]], shells: 0.14, shellDmg: 45, airSupport: true });
  // a shell lands on minjun — the sergeant shoves him away
  setCine(true);
  place(minjun, off(A, 0.6, 1.0), off(A, 0, -6)); place(sergeant, off(A, -1.2, 1.6), minjun.root.position);
  if (sergeant.aim) sergeant.setAim(false);
  shot({ from: off(A, -4, 5).setY(2.2), lookFrom: off(A, 0, 0.6).setY(1), dur: 2.5, fov: 45 });
  await fade(0, 0.4);
  shellAt(off(A, 0.6, 0.6), 1.4);
  await wait(0.5);
  await say('sergeant', '김민준!!! 피해!!!', { speaker: sergeant });
  walkTo(sergeant, off(A, 0.4, 0.9), 6);
  animate(minjun.root.position, 'x', minjun.root.position.x + 2.2, 0.5);
  await wait(0.9);
  await fallen(sergeant, A, [
    ['', '크윽… 괜찮으십니까… 대위님…'],
    ['me', '상사님!! 왜… 왜 그러셨어요!!'],
    ['smile', '민준아… 처음 너 깨우던 날… 기억나냐… 늦잠꾸러기 이등병…'],
    ['smile', '술은… 다음에… 얻어먹으마…'],
  ], '상사님!!! 박태훈 상사님!!!', { at: off(A, 0.4, 1.6), music: null });
  await caption('다음 날', 1.8);
  await funeral(A, [
    ['narr', '상사 박태훈. 복무 22년.'],
    ['', '상사님은… 제가 이등병일 때 매일 아침 저를 깨우셨습니다.'],
    ['', '늦잠 잔다고 혼내시고, 과녁 맞히면 아무 말 없이 어깨를 두드려 주셨습니다.'],
    ['', '울라고 하셨죠. 안 울면 평생 못 운다고. …오늘은 울겠습니다.'],
    ['', '술… 비싼 걸로 사 드리려고 했는데. 거기서 기다려 주십시오.'],
  ]);
  await caption('그날 김민준은 소령이 되었다. 계급장을 달아 준 사람은 없었다.', 3.2);
  quietPromo('maj');
  await wait(1.2);
}

async function chapter14() { // 소령 → 중령: rescue the prisoners · 강민성 is alive
  saveCheckpoint('war8');
  const A = await warIntro('frontDM', 'smoke');
  await caption('한 달째 · 포로 수용소 습격', 2.4);
  await briefing(A, F[4], [F[2]], [
    [F[4], '소령님! 정찰대가 적 포로 수용소를 찾았답니다. 우리 군 포로가 스무 명 넘게 있대요.', 0.2],
    [F[2], '…민준아. 그 명단에 민성이 이름이 있어.', 0],
    [minjun, '…!', 0],
    [minjun, '전원 들어라. 오늘은 빼앗는 싸움이 아니다. 되찾는 싸움이다. 가자!', 0],
  ]);
  await fade(1, 0.5);
  await fieldBattle({ mode: 'dm', title: '포로 구출 작전', goal: 40, enemies: 12, allies: 9, elite: 0.3, acc: 0.17, dmg: 10, fireGap: 1.8, named: [F[4], F[2]], shells: 0.09, shellDmg: 44, airSupport: true });
  // the reunion
  setCine(true); hideOthers([F[6], F[4], F[2]]);
  const cp = off(A, -1.5, -1.0);
  F[6].dead = false; sitDown(F[6], cp, new THREE.Vector3(cp.x - 1.5, 0, cp.z + 5), { neck: [0.3, 0, 0], shoulderL: [0.4, 0, 0.2], shoulderR: [0.4, 0, -0.2], elbowL: [-1.2, 0, 0], elbowR: [-1.2, 0, 0] });
  F[6].setGear(false);
  place(minjun, new THREE.Vector3(cp.x + 4, 0, cp.z + 5), cp);
  shot({ from: new THREE.Vector3(cp.x - 3, 1.5, cp.z + 4), to: new THREE.Vector3(cp.x - 2.5, 1.45, cp.z + 3.6), lookFrom: new THREE.Vector3(cp.x + 1, 0.9, cp.z + 1.5), dur: 4, fov: 44 });
  await fade(0, 0.8);
  await say('player', '민성아…?', { speaker: minjun, smile: 0 });
  walkTo(minjun, new THREE.Vector3(cp.x + 1.15, 0, cp.z + 0.35), 2.6); await wait(1.8); minjun.walk = null; faceToward(minjun, cp);
  minjun.override = KNEEL; minjun.root.position.y = 0.52 - 0.98 * minjun.p.height;
  F[6].lookTarget = headPos(minjun); minjun.lookTarget = headPos(F[6]);
  await line(F[6], '…늦었잖아, 임마.', 0.3);
  await line(minjun, '야… 야, 강민성…! 살아 있었어…? 진짜 살아 있었어…?', 0.4);
  await line(F[6], '세훈이 혼자 두면 외로울 거라고 생각했는데… 너 혼자 두는 게 더 걱정되더라.', 0.4);
  await line(minjun, '하하… 흐윽… 바보야… 바보…', 0.5);
  place(F[4], new THREE.Vector3(cp.x + 2.0, 0, cp.z + 2.4), cp); place(F[2], new THREE.Vector3(cp.x - 1.0, 0, cp.z + 2.6), cp);
  await line(F[4], '거봐! 내가 민성이는 살아 있을 거라 했지!', 0.7);
  await line(F[2], '…다행이다. 진짜 다행이다.', 0.5);
  await fade(1, 0.8);
  riseUp(minjun); riseUp(F[6]); F[6].setGear(true); F[6].wounded = true; F[6].root.visible = false; F[4].root.visible = false; F[2].root.visible = false;
  await caption('구출된 포로 23명. 강민성은 한승민과 함께 후방으로 이송되었다.', 3.0);
  await promoScene(A, 'ltc', general, ['포로 스물셋을 전원 데려왔다. 김민준, 중령으로 진급한다.', '…오늘은 좋은 날이군.'], '네. 오늘은… 좋은 날입니다.');
  await fade(1, 1.2);
}

async function chapter15() { // 중령 → 대령: counter-attack, 박지호 badly wounded (survives)
  saveCheckpoint('war9');
  const A = await warIntro('armor', 'day');
  await caption('반격 작전 · 기갑 돌격', 2.4);
  await briefing(A, general, [F[2]], [
    [general, '드디어 반격이다. 적 전진기지를 무너뜨린다!'],
    [F[2], '민준아. 처음 같이 입대한 애들 중에… 전선에 남은 건 우리 둘이다.', 0],
    [minjun, '지호야, 너는 꼭 같이 집에 간다. 가자!', 0.1],
  ]);
  general.root.visible = false;
  await fade(1, 0.5);
  await fieldBattle({ mode: 'armor', title: '기갑 반격', tanks: 9, conc: 3, tankHp: 2, tankAcc: 0.3, tankDmg: 18, tankGap: 5, enemies: 9, allies: 6, acc: 0.13, vehDmg: 0.8, at: 0.3, atDmg: 11, fireGap: 1.8, allyTanks: 2, airSupport: true, shells: 0.05, shellDmg: 30 });
  await woundedScene(F[2], A, [
    ['', '크윽… 다리… 다리를 맞았어…', 0],
    ['me', '의무병!!! 여기 박지호 후송해!! 당장!!', 0],
    ['', '민준아… 나 살 수 있는 거지…?', 0],
    ['me', '살아. 명령이다. 너까지 가면… 나 진짜 못 버텨.', 0],
    ['', '하하… 알았어, 대장님…', 0.4],
  ]);
  await promoScene(A, 'col', general, ['적 전진기지를 무너뜨렸다! 박지호는 후송됐다. 살 거다.', '김민준, 대령으로 진급한다.'], '…감사합니다. 지호가 산다니, 그거면 됐습니다.');
  await fade(1, 1.2);
}

async function chapter16() { // 대령 → 준장: HQ bombardment, the marshal falls · minjun takes command
  saveCheckpoint('war10');
  const A = await warIntro('baseDM', 'smoke');
  await caption('사령부 · 기지', 2.4);
  await briefing(A, general, [], [
    [general, '적이 마지막 힘을 모아 사령부를 노린다. 포격이 쏟아질 거다.'],
    [general, '김민준 대령, 처음 이 기지에서 팔굽혀펴기 하던 게 엊그제 같군.', 0.3],
    [minjun, '원수님께서 진급시켜 주셨죠. "진급시켜라!" 하시면서요.', 0.3],
    [general, '하하하! 그랬지. …자, 마지막까지 버텨 보세.', 0.4],
  ]);
  general.root.visible = false;
  await fade(1, 0.5);
  await fieldBattle({ mode: 'dm', title: '사령부 탈환전', goal: 45, enemies: 13, allies: 10, elite: 0.3, acc: 0.19, dmg: 11, fireGap: 1.7, named: [], shells: 0.26, shellDmg: 48, airSupport: true });
  setCine(true);
  place(general, off(A, -1.0, 2.2), off(A, 0, -5)); minjun.root.visible = true;
  shot({ from: off(A, 3, 5).setY(2.2), lookFrom: off(A, -0.5, 1.8).setY(1.1), dur: 2, fov: 45 });
  await fade(0, 0.4);
  shellAt(off(A, -1.0, 2.2), 1.2); await wait(1.4);
  await fallen(general, A, [
    ['', '크흐… 김민준… 거기 있나…'],
    ['me', '원수님!! 움직이지 마십시오! 의무병!!'],
    ['', '이 나라를… 부탁한다… 자네라면…'],
    ['smile', '…원수가… 될 수 있을 걸세… 진급… 시켜라… 하하…'],
  ], '원수님!!! 강대한 원수님!!!', { at: off(A, -1.0, 2.2), music: 'sorrow' });
  await radio('국방부다. 강대한 원수의 전사를 확인했다. 김민준 대령을 준장으로 진급, 전 부대 지휘권을 인계한다.');
  quietPromo('bg');
  // minjun speaks to what is left of the army
  freeTroopers();
  for (let r = 0; r < 3; r++) for (let i = 0; i < 7; i++) { const t = trooper('ally'); t.isTrooper = true; t.atEase = true; t.root.position.copy(off(A, -3.6 + i * 1.2, 1.0 - r * 1.3)); t.root.rotation.y = 0; t.kneel = false; }
  place(minjun, off(A, 0, 4.2), off(A, 0, 0)); minjun.setPose('handsBack');
  shot({ from: off(A, 3.5, -2.5).setY(2.0), to: off(A, 2.8, -2.0).setY(1.9), lookFrom: off(A, 0, 4.0).setY(1.5), dur: 5, fov: 44 });
  await fade(0, 1.0);
  await line(minjun, '원수님은 누굴 진급시킬 때마다 웃으셨다. "진급시켜라!" 하시면서.', 0);
  await line(minjun, '나는 그렇게 못 웃는다. 그동안 너무 많은 이름을 불렀으니까.', 0);
  await line(minjun, '그러니 약속 하나만 하겠다. 오늘부터 내 명령은 하나다.', 0);
  await line(minjun, '한 명이라도 더, 집에 보낸다. 그게 전부다.', 0.1);
  bark(null, '예!!!', 2.0);
  await wait(1.6);
  await fade(1, 1.2);
  freeTroopers();
}

async function chapter17() { // 준장 → 소장: air superiority with fighter jets
  saveCheckpoint('war11');
  const A = await warIntro('sky', 'dusk');
  await caption('두 달째 · 해질녘 공군 기지', 2.6);
  place(minjun, off(A, 0, 5), off(A, 0, -5));
  shot({ from: off(A, 2, 7).setY(1.8), lookFrom: off(A, 0, 5).setY(1.5), dur: 3, fov: 40 });
  await fade(0, 0.8);
  await narr('적 전투기가 하늘을 덮었다. 하늘을 빼앗기면 지상의 병사들도 버틸 수 없다.');
  await line(minjun, '전 부대! 제공권을 되찾는다. 내가 직접 전투기를 몬다. 하늘은 우리가 맡는다!', 0);
  bark(null, '하늘은 우리가 지킨다!!', 2.2);
  await fade(1, 0.5);
  await fieldBattle({ mode: 'jet', title: '제공권 장악', jets: 7, conc: 2, aa: 3, aaSites: AA_SITES, aaRange: 280, aaAcc: 0.12, aaDmg: 8, aaGap: 2.6, jetAcc: 0.3, jetDmg: 11, jetMisGap: 15, enemies: 14, allies: 12, acc: 0.06, vehDmg: 0.6, fireGap: 1.8, airSupport: true });
  setCine(true); await fade(1, 0.5);
  await promoScene(A, 'mg', 'radio', ['적 전투기 편대 전멸, 제공권 확보를 확인했다.', '김민준 준장, 소장으로 진급한다.'], '…위에서 보니까, 우리가 지킨 땅이 참 작더라. 세훈아.');
  await fade(1, 1.2);
}

async function chapter18() { // 소장 → 중장: enemy commander
  saveCheckpoint('war12');
  const A = await warIntro('frontDM', 'smoke');
  await caption('적 지휘관 출현', 2.4);
  place(minjun, off(A, 0, 5), off(A, 0, -5));
  shot({ from: off(A, 2, 7).setY(1.8), lookFrom: off(A, 0, 5).setY(1.5), dur: 3, fov: 40 });
  await fade(0, 0.8);
  await radio('첩보다. 적 지휘관이 직접 최전선에 나왔다. 그를 쓰러뜨리면 적 전선이 무너진다!');
  await line(minjun, '…끝을 내자.', 0);
  await fade(1, 0.5);
  await fieldBattle({ mode: 'dm', title: '지휘관 사냥', goal: 45, enemies: 13, allies: 10, elite: 0.4, acc: 0.19, dmg: 11, fireGap: 1.6, named: [], shells: 0.1, shellDmg: 46, boss: { name: '적 지휘관', hp: 18 }, airSupport: true });
  setCine(true); await fade(1, 0.5);
  await promoScene(A, 'ltg', 'radio', ['적 지휘관 사살 확인! 적 전선이 무너지고 있다!', '김민준 소장, 중장으로 진급한다.'], '…이제 끝이 보인다. 조금만 더.');
  await fade(1, 1.2);
}

async function chapter19() { // 중장 → 대장: last stand, then ceasefire
  saveCheckpoint('war13');
  const A = await warIntro('armor', 'dusk');
  await caption('마지막 전투', 2.4);
  place(minjun, off(A, 0, 5), off(A, 0, -5));
  shot({ from: off(A, 2, 7).setY(1.8), lookFrom: off(A, 0, 5).setY(1.5), dur: 3, fov: 40 });
  await fade(0, 0.8);
  await radio('적이 남은 전차와 병력을 전부 쏟아붓고 있다. 휴전 협상이 끝날 때까지 100초만 버텨라!');
  await line(minjun, '내가 선두 전차에 탄다. 전 기갑, 나를 따르라!', 0);
  await line(minjun, '다들… 보고 있지? 마지막이다.', 0);
  await fade(1, 0.5);
  await fieldBattle({ mode: 'armor', title: '최후의 기갑전', survive: 100, conc: 4, tankHp: 2, tankAcc: 0.3, tankDmg: 17, tankGap: 4.8, enemies: 11, allies: 7, acc: 0.14, vehDmg: 0.8, at: 0.35, atDmg: 11, fireGap: 1.6, allyTanks: 3, airSupport: true, shells: 0.08, shellDmg: 30 });
  setCine(true);
  audio.siren(4);
  await radio('전 부대에 알린다. 휴전 협정이 체결되었다. …전쟁이 끝났다.');
  bark(null, '와아아아아!!!', 2.6); setTimeout(() => bark(null, '살았다… 살았어…!', 2.6), 800);
  await promoScene(A, 'gen4', 'radio', ['김민준 중장. 대장으로 진급한다.', '…수고했다. 정말 수고했다.'], '…감사합니다.');
  await fade(1, 1.6);
}

// memorial stone with the names of the fallen
let memorial = null;
function buildMemorial() {
  if (memorial) return memorial;
  const g = new THREE.Group(); g.position.set(-4.5, 0, 6.5); scene.add(g);
  const stone = new THREE.Mesh(new THREE.BoxGeometry(2.4, 1.6, 0.35), new THREE.MeshStandardMaterial({ color: 0x55585a, roughness: 0.6 })); stone.position.y = 0.8; stone.castShadow = true; g.add(stone);
  const names = ['박태훈', '강대한', '오세훈', '최서준'];
  const c = document.createElement('canvas'); c.width = 768; c.height = 512; const x = c.getContext('2d');
  x.fillStyle = '#3c4044'; x.fillRect(0, 0, 768, 512); x.fillStyle = '#e8e0c8'; x.textAlign = 'center';
  x.font = 'bold 56px "Noto Sans KR",sans-serif'; x.fillText('호국 영웅', 384, 80);
  x.font = 'bold 54px "Noto Sans KR",sans-serif'; names.forEach((n, i) => x.fillText(n, 230 + (i % 2) * 308, 200 + Math.floor(i / 2) * 120));
  x.font = '28px "Noto Sans KR",sans-serif'; x.fillText('그대들의 희생을 잊지 않겠습니다', 384, 470);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  const face = new THREE.Mesh(new THREE.PlaneGeometry(2.3, 1.52), new THREE.MeshStandardMaterial({ map: t, roughness: 0.5 })); face.position.set(0, 0.8, 0.18); g.add(face);
  for (const sx of [-1.6, 1.6]) { const fl = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.5, 8), new THREE.MeshStandardMaterial({ color: 0xf4f0f2 })); fl.position.set(sx, 0.25, 0.45); g.add(fl); }
  world.colliders.push({ type: 'box', minX: -5.8, maxX: -3.2, minZ: 6.2, maxZ: 6.9 });
  return memorial = g;
}
let president = null;
async function chapter20() { // 대장 → 원수 (finale)
  saveCheckpoint('finale');
  await fade(1, 0.8); setCine(true); resetCast(); freeTroopers();
  const A = setupArea('base', 'day', true);
  buildMemorial();
  if (!president) { president = new Soldier({ name: '대통령', rank: 'gen', skin: 0xe0b394, hair: 0x5a5550, jaw: 0.3, build: 1.02 }); president.setOutfit('suit'); president.setGear(false); president.root.rotation.order = 'YXZ'; scene.add(president.root); }
  president.root.visible = true;
  await caption('석 달 후', 2.0);
  await caption('전쟁이 끝난 기지', 2.4);
  const M = new THREE.Vector3(-4.5, 0, 6.5);
  place(president, new THREE.Vector3(-4.5, 0, 4.6), new THREE.Vector3(-4.5, 0, 2.5)); president.setPose('parade');
  place(minjun, new THREE.Vector3(-4.5, 0, 2.9), president.root.position); minjun.setPose('parade');
  place(F[2], new THREE.Vector3(-2.6, 0, 2.6), minjun.root.position); F[2].setPose('handsBack'); F[2].root.visible = true;
  president.lookTarget = headPos(minjun); minjun.lookTarget = headPos(president);
  // troops in formation
  freeTroopers();
  for (let r = 0; r < 2; r++) for (let i = 0; i < 6; i++) { const t = trooper('ally'); t.isTrooper = true; t.atEase = true; t.root.position.set(-7.5 + i * 1.2, 0, 0.4 - r * 1.3); t.root.rotation.y = Math.PI; t.kneel = false; }
  shot({ from: [1.5, 2.4, -1.5], to: [0.8, 2.2, -1.0], lookFrom: [-4.5, 1.3, 4], dur: 5, fov: 45 });
  await fade(0, 1.2);
  await line(president, '김민준 대장.', 0.1);
  await line(president, '그대는 이등병으로 입대해, 친구들을 잃으면서도 끝까지 이 나라를 지켰습니다.', 0.1);
  await line(president, '그리고 끝까지, 한 명이라도 더 집에 보내려 했습니다.', 0.1);
  await line(president, '대한민국 헌법과 법률에 따라, 그대를 대한민국 원수로 임명합니다.', 0.2);
  promote('gen');
  closeUp(minjun, 1.3); minjun.playGesture('salute', 3);
  await say('player', '…원수 김민준. 명을 받들겠습니다.', { speaker: minjun, smile: 0 });
  president.playGesture('salute', 1.6);
  await wait(1.2);
  await wait(0.6);
  // the friends who made it home
  const back = [F[2], F[6], F[5], F[1], F[3], F[4]];
  president.root.visible = false;
  await fade(1, 0.8);
  back.forEach((f, i) => { f.dead = false; f.wounded = false; place(f, new THREE.Vector3(-6.6 + i * 0.95, 0, 1.0), new THREE.Vector3(-4.5, 0, 3.0)); f.setPose('idle'); f.setGear(false); });
  place(minjun, new THREE.Vector3(-4.2, 0, 3.4), new THREE.Vector3(-4.2, 0, 0)); minjun.setPose('idle');
  shot({ from: [-1.8, 1.8, 5.2], to: [-2.2, 1.7, 4.8], lookFrom: [-4.4, 1.3, 1.6], dur: 5, fov: 42 });
  await fade(0, 1.0);
  for (const f of back) f.lookTarget = headPos(minjun);
  await line(F[6], '원수님 되셨다고 이제 말 놓으면 안 되나?', 0.5);
  await line(F[5], '우리 할머니가 너 꼭 데려오래. 밥 해 주신대.', 0.6);
  await line(F[1], '그 전차… 아직도 꿈에 나와. 그래도 네가 끌어낸 손은 기억나.', 0.3);
  await line(F[3], '이번엔 내가 이겼지? 착륙까지 내가 했잖아.', 0.6);
  await line(F[4], '태권도 재대결은 언제 할 거야? 이번엔 안 져.', 0.6);
  await line(F[2], '…다들 왔다, 민준아. 다들.', 0.4);
  await line(minjun, '…응. 다들 왔네.', 0.5);
  // memorial
  await fade(1, 0.8);
  place(minjun, new THREE.Vector3(-4.5, 0, 4.6), M); minjun.setPose('parade');
  back.forEach((f, i) => { place(f, new THREE.Vector3(-6.9 + i * 0.95 + (i >= 3 ? 1.2 : 0), 0, 3.6), M); f.setPose('parade'); f.lookTarget = new THREE.Vector3(-4.5, 1.0, 6.5); });
  minjun.lookTarget = new THREE.Vector3(-4.5, 1.0, 6.5);
  shot({ from: [-6.8, 1.6, 1.6], to: [-6.2, 1.5, 2.2], lookFrom: [-4.4, 1.0, 6.4], dur: 6, fov: 42 });
  await fade(0, 1.0);
  audio.taps();
  await narr('박태훈. 강대한. 오세훈. 최서준.');
  shot({ from: frontCam(minjun, 1.5, 0.4, 0), to: frontCam(minjun, 1.2, 0.3, 0), lookFrom: headPos(minjun, -0.1), dur: 4, fov: 36 });
  await say('player', '세훈아. 너희 어머니께 다녀왔어. 네 사진 앞에 밥을 차려 두셨더라.', { speaker: minjun, smile: 0 });
  await say('player', '서준아. 이제 아침마다 내가 일찍 일어나. 깨워 줄 사람이 없어서.', { speaker: minjun, smile: 0 });
  await say('player', '상사님. 술, 비싼 걸로 가져왔습니다.', { speaker: minjun, smile: 0.1 });
  await say('player', '원수님. …진급, 시켜 주셔서 감사합니다.', { speaker: minjun, smile: 0.1 });
  minjun.playGesture('salute', 4); back.forEach(f => f.playGesture('salute', 4));
  shot({ from: [-4.5, 1.7, 0.2], to: [-4.5, 1.6, 0.8], lookFrom: [-4.5, 1.0, 6.4], dur: 4, fov: 40 });
  await say('player', '충성.', { speaker: minjun, smile: 0 });
  await wait(1.6);
  await caption('이등병 김민준은 대한민국의 원수가 되었다.', 3.4);
  await caption('그리고 그는, 돌아오지 못한 친구들과 돌아온 친구들을 결코 잊지 않았다.', 3.6);
}

// ---- the whole campaign after the opening (each entry: checkpoint keys, rank held at its start, runner, who has fallen before it)
const CAMPAIGN = [
  { keys: ['night', 'boar2'], rank: 'pfc', run: f => nightMission(f) },
  { keys: ['day3', 'exam', 'rush'], rank: 'cpl', run: f => chapter3(f === 'day3' ? null : f) },
  { keys: ['tkd', 'spar'], rank: 'sgt', run: f => chapter4(f === 'tkd' ? null : f) },
  { keys: ['ssg'], rank: 'sgt', run: chapter5 },
  { keys: ['sfc'], rank: 'ssg', run: chapter6 },
  { keys: ['war1'], rank: 'sfc', run: chapter7, dies: () => [F[7]] },
  { keys: ['war2'], rank: 'msg', run: chapter8, dies: () => [F[6]] },
  { keys: ['war3'], rank: 'sgm', run: chapter9, dies: () => [F[5]] },
  { keys: ['war4'], rank: 'wo', run: chapter10, dies: () => [F[1]] }, // evacuated (burns)
  { keys: ['war5'], rank: 'lt2', run: chapter11, dies: () => [F[0]] },
  { keys: ['war6'], rank: 'lt1', run: chapter12, dies: () => [F[3]] },
  { keys: ['war7'], rank: 'cpt', run: chapter13, dies: () => [sergeant] },
  { keys: ['war8'], rank: 'maj', run: chapter14, dies: () => [F[4], F[6]] }, // both sent to the rear
  { keys: ['war9'], rank: 'ltc', run: chapter15, dies: () => [F[2]] }, // evacuated (leg)
  { keys: ['war10'], rank: 'col', run: chapter16, dies: () => [general] },
  { keys: ['war11'], rank: 'bg', run: chapter17 },
  { keys: ['war12'], rank: 'mg', run: chapter18 },
  { keys: ['war13'], rank: 'ltg', run: chapter19 },
  { keys: ['finale'], rank: 'gen4', run: chapter20 },
];
async function runCampaign(from = null) {
  let i = 0;
  if (from) i = Math.max(0, CAMPAIGN.findIndex(c => c.keys.includes(from)));
  if (from) {
    const order = Object.keys(RANKS), upto = order.indexOf(CAMPAIGN[i].rank);
    for (let k = 1; k <= upto; k++) promote(order[k], true);
    for (let k = 0; k < i; k++) for (const s of CAMPAIGN[k].dies?.() || []) s.dead = true;
  }
  for (; i < CAMPAIGN.length; i++) {
    const c = CAMPAIGN[i];
    await c.run(from && c.keys.includes(from) ? from : null);
    for (const s of c.dies?.() || []) s.dead = true;
    from = null;
  }
  await showEnd(true);
}

function onRangeComplete() { hint(`명중! 과녁 ${state.targets.length}개 모두 쓰러뜨렸다.`, 3); setObjective(null); if (state.onRange) state.onRange(); }
function until(fn) { return new Promise(res => { const ch = () => fn() ? res() : requestAnimationFrame(ch); ch(); }); }

// ------------------------------------------------------------------ loop
const timer = new THREE.Timer();
let elapsed = 0;
function frame() {
  timer.update(); const dt = Math.min(0.05, timer.getDelta());
  elapsed += dt;
  for (const u of world.update) u(elapsed, dt);
  if (state.mode === 'play') { if (veh.on) updateVehicle(dt); else updatePlayer(dt); }
  else if (state.mode === 'pushup') updatePushup(dt);
  else updateCam(dt);
  updateWalk(minjun, dt); updateWalk(sergeant, dt);
  sergeant.update(dt); if (minjun.root.visible) minjun.update(dt);
  for (const n of friends) if (n.root.visible) { updateWalk(n, dt); n.update(dt); }
  if (general.root.visible) { updateWalk(general, dt); general.update(dt); }
  updateSquad(dt); updateDebris(dt); updateSpar(dt); updateWar(dt); updateTimedRange(dt);
  updateAnims(dt);
  for (const b of boars) b.update(dt, BOAR_BOUNDS);
  updateDialog(dt);
  updateFx(dt);
  updateHUD();
  // shadows are the most expensive pass: refresh them every 2nd frame (3rd on phones)
  if (++shadowFrame % (quality.tier >= 3 ? 1 : quality.tier >= 1 ? 2 : 3) === 0) world.sun.shadow.needsUpdate = true;
  renderFrame();
}

// ------------------------------------------------------------------ post-processing (three.js TSL pipeline)
// bloom on bright things (muzzle flashes, fire, explosions, the sun), mild colour grading, vignette and FXAA.
// ?nopost turns it off (plain render) for very weak devices.
let pipeline = null;
const post = { bloom: null, built: {}, level: -1 };
const noPost = new URLSearchParams(location.search).has('nopost');
// level 1: grade + vignette + FXAA · 2: + bloom (reduced resolution) · 3: + full-resolution bloom
function buildPost(level) {
  if (post.built[level]) return post.built[level];
  const P = new THREE.RenderPipeline(renderer);
  const scenePass = pass(scene, camera);
  const col = scenePass.getTextureNode('output');
  let lit = col;
  if (level >= 2) { const bl = bloom(col, level >= 3 ? 0.55 : 0.45, 0.45, 0.9); bl.setResolutionScale?.(level >= 3 ? 1 : 0.5); lit = col.add(bl); }
  const toned = renderOutput(saturation(lit, 1.1));
  const d = uv().sub(0.5).length();
  const vig = smoothstep(float(0.95), float(0.35), d).mul(0.28).add(0.72);
  P.outputColorTransform = false;
  P.outputNode = fxaa(vec4(toned.rgb.mul(vig), float(1)));
  return (post.built[level] = P);
}
function setPost(level) {
  if (noPost) level = 0;
  if (level === post.level) return;
  post.level = level;
  if (!level) { pipeline = null; return; }
  try { pipeline = buildPost(level); } catch (e) { console.warn('post-processing disabled', e); pipeline = null; post.level = 0; }
}
// apply one quality tier's runtime settings (resolution, post, shadows). World density is fixed at load.
function applyTier(t) {
  const Q = QUALITY[t]; quality.tier = t;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, Q.pr));
  setPost(Q.post);
  // (shadow map size is fixed at load: resizing it live breaks the bound depth texture; shadow refresh rate follows the tier instead)
  updateQualityLabel();
}
// adaptive: measure frame time; drop a tier when slow, climb back (up to quality.max) when there is headroom
const perf = { t: 0, n: 0, acc: 0, good: 0, cool: 0 };
function adaptQuality() {
  const now = performance.now(), dt = perf.t ? now - perf.t : 16; perf.t = now;
  if (!state.started || dt > 250 || quality.pref !== 'auto') return;
  perf.acc += dt; perf.n++;
  if (perf.acc < 2000) return;
  const avg = perf.acc / perf.n; perf.acc = 0; perf.n = 0;
  if (perf.cool > 0) { perf.cool--; return; }
  if (avg > 22 && quality.tier > 0) { applyTier(quality.tier - 1); perf.good = 0; perf.cool = 1; console.info('quality down →', QUALITY[quality.tier].name, avg.toFixed(1) + 'ms'); }
  else if (avg < 12.5 && quality.tier < quality.max) { if (++perf.good >= 3) { applyTier(quality.tier + 1); perf.good = 0; perf.cool = 2; console.info('quality up →', QUALITY[quality.tier].name); } }
  else perf.good = 0;
}
function updateQualityLabel() {
  const b = $('qualityBtn'); if (!b) return;
  b.innerHTML = `화질: <b>${quality.pref === 'auto' ? '자동' : QUALITY[+quality.pref].name}</b>${quality.pref === 'auto' ? ` <small>(${QUALITY[quality.tier].name})</small>` : ''}`;
}
applyTier(baseTier);
function renderFrame() {
  world.sky.position.set(camera.position.x, 0, camera.position.z);
  if (world.farLand) world.farLand.visible = camera.position.y > 18 && war.active;
  adaptQuality();
  if (pipeline) {
    try { pipeline.render(); return; } catch (e) { console.warn('post-processing failed, falling back', e); pipeline = null; }
  }
  renderer.render(scene, camera);
}

// title camera (slow orbit behind the menu)
let titleT = 0;
function titleFrame() {
  if (state.started) return;
  titleT += 0.004;
  camera.position.set(Math.sin(titleT) * 16, 4.5, -4 + Math.cos(titleT) * 16);
  camera.lookAt(0, 1.5, -6);
}
renderer.setAnimationLoop(() => { titleFrame(); frame(); });

// prime shaders, then enable start
await renderer.compileAsync?.(scene, camera).catch?.(() => {});
if (pipeline) { try { pipeline.render(); } catch (e) { pipeline = null; } }
$('startBtn').disabled = false; $('startBtn').textContent = '시작하기';
$('startBtn').addEventListener('click', () => start());
// quality picker on the title screen: 자동 → 낮음 → 보통 → 높음 → 최고 (density changes need a reload)
$('qualityBtn')?.addEventListener('click', () => {
  const order = ['auto', '0', '1', '2', '3'], next = order[(order.indexOf(quality.pref) + 1) % order.length];
  localStorage.setItem('mu.quality', next); quality.pref = next;
  const t = next === 'auto' ? detected.tier : +next;
  quality.max = next === 'auto' ? Math.min(3, t + 1) : t;
  if (QUALITY[t].lite !== Q0.lite || !!QUALITY[t].ultra !== !!Q0.ultra || QUALITY[t].aa !== Q0.aa) { location.reload(); return; }
  applyTier(t);
});
updateQualityLabel();
{
  const saved = loadCheckpoint();
  if (saved) {
    const c = $('continueBtn');
    c.innerHTML = `이어하기<small>${CHAPTERS[saved]}</small>`; c.classList.remove('hidden'); c.disabled = false;
    c.addEventListener('click', () => start(saved));
    $('startBtn').textContent = '처음부터';
  }
}
function start(from = null) {
  if (state.started) return;
  audio.unlock();
  state.started = true;
  if (isTouch) { goFullscreen(); setupTouch(); } else requestLock();
  $('title').classList.add('hidden');
  $('hud').classList.remove('hidden');
  $('fade').style.transition = 'none'; $('fade').style.opacity = 1;
  story(typeof from === 'string' ? from : null);
}
$('fade').style.opacity = 0;

// debug / testing hooks
window.__game = { quality, applyTier, war, battle, trooper, shellAt, explode, runCampaign, get timed() { return state.timed; }, foes, veh, input, aimHit, sim: (sec) => { for (let t = 0; t < sec; t += 0.05) { elapsed += 0.05; if (state.mode === 'play') { if (veh.on) updateVehicle(0.05); else updatePlayer(0.05); } updateWar(0.05); for (const n of friends) if (n.root.visible) n.update(0.05); } camera.updateMatrixWorld(true); }, warWin: () => { war.won = true; }, warKillAll: () => { if (war.mode !== 'defense') { war.won = true; return; } for (const e of war.enemies) if (e.alive) { e.die(); } war.toSpawn = 0; if (war.cfg) { war.wave = war.cfg.waves ? war.cfg.waves.length - 1 : 0; war.timeLeft = Math.min(war.timeLeft, 0.1); war.bossSpawned = true; } }, boars, spar, kick, friends, general, pu, sq, examStage, get exam() { return world.exam; }, promote, sergeantHurt, sgtRifle, setAds: v => { adsHeld = v; }, state, world, sergeant, minjun, camera, start, advance, fire, setCine, scene, renderer, backendName };
