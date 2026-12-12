import * as THREE from 'three';
import { buildWorld, LAYOUT } from './world.js';
import { Soldier, uniformMaterial } from './human.js';
import { buildRifle, buildRifleLite, buildHand, mergeByMaterial, buildViewmodelArms, buildCasing, buildMagazine } from './weapon.js';
import { radialSprite, bulletHoleTexture, rankPatch } from './textures.js';
import { Boar } from './boar.js';
import { Audio } from './audio.js';

const $ = id => document.getElementById(id);
window.addEventListener('error', e => showErr(e.message + '\n' + (e.error?.stack || '')));
window.addEventListener('unhandledrejection', e => showErr(String(e.reason?.stack || e.reason)));
function showErr(msg) { const el = $('err'); el.textContent = msg; el.classList.remove('hidden'); console.error(msg); }

// touch device (phone / tablet): virtual joystick + buttons, lighter rendering
const isTouch = matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 0 && !matchMedia('(pointer: fine)').matches;
if (isTouch) document.body.classList.add('touch');

// ------------------------------------------------------------------ renderer
const renderer = new THREE.WebGPURenderer({ antialias: true, powerPreference: 'high-performance', forceWebGL: new URLSearchParams(location.search).has('webgl') });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, isTouch ? 1.25 : 1.75));
renderer.setSize(innerWidth, innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.95;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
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
const world = buildWorld(scene, renderer, { lite: isTouch });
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
    if (e.button === 0) fire();
    if (e.button === 2) adsHeld = true;
  }
});
document.addEventListener('mouseup', e => { if (e.button === 2) adsHeld = false; });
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
  btn('btnFire', () => { if (state.mode === 'play') { if (state.melee) kick('front'); else fire(); } else if (state.mode === 'pushup') doPushup(); });
  btn('btnAim', () => { if (state.melee) { kick('round'); return; } adsHeld = !adsHeld; $('btnAim').classList.toggle('on', adsHeld); });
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
  nm.textContent = who === 'player' ? `${RANKS[minjun.p.rank][0]} 김민준` : who === 'sergeant' ? '상사 박태훈' : who === 'general' ? '원수 강대한' : who === 'squad' ? '전원' : '';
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
  $('ammoNow').textContent = state.ammo; $('ammoRes').textContent = state.reserve;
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
  const B = LAYOUT.bounds;
  p.x = THREE.MathUtils.clamp(p.x, B.minX, B.maxX);
  p.z = THREE.MathUtils.clamp(p.z, B.minZ, B.maxZ);
  const r = 0.35;
  const circles = [...world.colliders, { type: 'circle', x: sergeant.root.position.x, z: sergeant.root.position.z, r: 0.45 }];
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
  if (from === 'night' || from === 'boar2') { promote('pfc'); await nightMission(from); await chapter3(); await chapter4(); await showEnd(); return; }
  if (from === 'tkd' || from === 'spar') { promote('pfc', true); promote('cpl', true); promote('sgt', true); await chapter4(from === 'tkd' ? null : from); await showEnd(); return; }
  if (from === 'day3' || from === 'exam' || from === 'rush') { promote('pfc'); promote('cpl', true); await chapter3(from === 'day3' ? null : from); await chapter4(); await showEnd(); return; }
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

  await nightMission();
  await chapter3();
  await chapter4();
  await showEnd();
}
async function showEnd() {
  await fade(1, 1.6);
  state.mode = 'end';
  const end = document.createElement('div'); end.id = 'endcard';
  end.innerHTML = '<div><h2>TO BE CONTINUED</h2><p>다음 이야기는 곧…</p><button id="toTitle">처음 화면으로</button></div>';
  document.body.appendChild(end);
  document.exitPointerLock?.();
  $('toTitle').addEventListener('click', () => location.reload());
}

// ------------------------------------------------------------------ save / continue
const SAVE_KEY = 'chungseong.save';
const CHAPTERS = { walk: '상사님에게 가기', range: '사격장 과녁', night: '밤 · 총소리', boar2: '밤 · 멧돼지 떼', day3: '진급 시험 날 아침', exam: '진급 시험 · 팔굽혀펴기', rush: '진급 시험 · 멧돼지 10마리', tkd: '업무날 · 태권도', spar: '태권도 겨루기' };
function saveCheckpoint(ch) { try { localStorage.setItem(SAVE_KEY, ch); } catch (e) { /* private mode */ } }
function loadCheckpoint() { try { const c = localStorage.getItem(SAVE_KEY); return CHAPTERS[c] ? c : null; } catch (e) { return null; } }

// ------------------------------------------------------------------ ranks
const RANKS = { private: ['이등병', 1], pfc: ['일등병', 2], cpl: ['상병', 3], sgt: ['병장', 4] };
function promote(rank, silent = false) {
  const [name, bars] = RANKS[rank];
  minjun.setRank(rank);
  document.querySelector('#rank b').textContent = name;
  document.querySelector('#rank .badge').innerHTML = '<i></i>'.repeat(bars);
  if (silent) return;
  const pc = rankPatch(rank).image;
  $('promoPatch').style.backgroundImage = `url(${pc.toDataURL()})`;
  $('promoRank').textContent = name;
  const pr = $('promo'); pr.classList.remove('hidden'); pr.style.animation = 'none'; void pr.offsetWidth; pr.style.animation = '';
  setTimeout(() => pr.classList.add('hidden'), 3600);
  audio.promote();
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

function onRangeComplete() { hint(`명중! 과녁 ${state.targets.length}개 모두 쓰러뜨렸다.`, 3); setObjective(null); if (state.onRange) state.onRange(); }
function until(fn) { return new Promise(res => { const ch = () => fn() ? res() : requestAnimationFrame(ch); ch(); }); }

// ------------------------------------------------------------------ loop
const timer = new THREE.Timer();
let elapsed = 0;
function frame() {
  timer.update(); const dt = Math.min(0.05, timer.getDelta());
  elapsed += dt;
  for (const u of world.update) u(elapsed, dt);
  if (state.mode === 'play') updatePlayer(dt);
  else if (state.mode === 'pushup') updatePushup(dt);
  else updateCam(dt);
  updateWalk(minjun, dt); updateWalk(sergeant, dt);
  sergeant.update(dt); if (minjun.root.visible) minjun.update(dt);
  for (const n of friends) if (n.root.visible) { updateWalk(n, dt); n.update(dt); }
  if (general.root.visible) { updateWalk(general, dt); general.update(dt); }
  updateSquad(dt); updateDebris(dt); updateSpar(dt);
  updateAnims(dt);
  for (const b of boars) b.update(dt, BOAR_BOUNDS);
  updateDialog(dt);
  updateFx(dt);
  updateHUD();
  // shadows are the most expensive pass: refresh them every 2nd frame (3rd on phones)
  if (++shadowFrame % (isTouch ? 3 : 2) === 0) world.sun.shadow.needsUpdate = true;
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
$('startBtn').disabled = false; $('startBtn').textContent = '시작하기';
$('startBtn').addEventListener('click', () => start());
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
window.__game = { boars, spar, kick, friends, general, pu, sq, examStage, get exam() { return world.exam; }, promote, sergeantHurt, sgtRifle, setAds: v => { adsHeld = v; }, state, world, sergeant, minjun, camera, start, advance, fire, setCine, scene, renderer, backendName };
