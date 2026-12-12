// Procedural soldier character with a simple bone rig and facial animation.
import * as THREE from 'three';
import { camoTexture, fabricBump, rankPatch, textLabel } from './textures.js';
import { buildHand, mergeByMaterial } from './weapon.js';
import { FacePainter, FACE_BOX } from './face.js';

const SHARED = {};
function shared() {
  if (SHARED.camo) return SHARED;
  SHARED.camo = camoTexture(7);
  SHARED.camo.repeat.set(2.5, 2.5);
  SHARED.bump = fabricBump();
  return SHARED;
}

export function uniformMaterial() {
  const S = shared();
  return new THREE.MeshStandardMaterial({ map: S.camo, roughness: 0.92, bumpMap: S.bump, bumpScale: 0.6, color: 0xffffff });
}

function skinMaterial(tone) {
  // MeshPhysical sheen gives a soft "peach fuzz" skin response
  return new THREE.MeshPhysicalMaterial({ color: tone, roughness: 0.52, sheen: 0.35, sheenRoughness: 0.6, sheenColor: new THREE.Color(0xffd0c0), vertexColors: false });
}

function mesh(geo, mat, cast = true) {
  const m = new THREE.Mesh(geo, mat);
  m.castShadow = cast; m.receiveShadow = true;
  return m;
}

// A sculpted head: dense sphere, shaped into skull/jaw, with nose, brow, cheek and chin
// sculpted straight into the mesh (seamless), plus vertex-colour make-up (blush, lips tint).
const G2 = (x, s) => Math.exp(-(x * x) / (2 * s * s));
function headGeometry(p) {
  const g = new THREE.SphereGeometry(0.1, 80, 60); // ~9.6k tris (was 40k per head: the main cost with a full squad on screen)
  const pos = g.attributes.position;
  const col = new Float32Array(pos.count * 3);
  const base = new THREE.Color(p.skin);
  const blush = new THREE.Color(p.blush);
  const lipC = new THREE.Color(p.lips);
  const brow = new THREE.Color(p.hair);
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    let x = v.x * 0.745, y = v.y * 1.1, z = v.z * 0.96;
    if (y < 0) y *= 0.9; // shorter, softer lower face
    // jaw: soft U-shaped narrowing towards the chin
    const t = THREE.MathUtils.clamp((-0.015 - y) / 0.1, 0, 1);
    x *= 1 - p.jaw * 0.85 * Math.pow(t, 1.7);
    if (z < 0) z *= 1 - 0.55 * t; else z *= 1 - 0.1 * t;
    // flatter face plane, fuller cranium at the back
    if (z > 0.068) z = 0.068 + (z - 0.068) * 0.55;
    if (z < -0.03 && y > -0.03) z *= 1.05;
    const front = THREE.MathUtils.smoothstep(z, 0.02, 0.06);
    const ax = Math.abs(x);
    let d = 0;
    // brow ridge & forehead
    d += 0.0025 * G2(y - 0.026, 0.009) * G2(ax - 0.028, 0.03);
    // eye sockets
    d -= 0.0025 * G2(ax - 0.031, 0.012) * G2(y - 0.004, 0.009);
    // nose: bridge ridge growing towards the tip, tip ball, nostril wings
    const along = THREE.MathUtils.clamp((0.004 - y) / 0.04, 0, 1);
    d += (0.0015 + 0.0072 * along * along) * G2(x, 0.006 + 0.002 * along) * (y < 0.004 && y > -0.038 ? 1 : (y <= -0.038 ? G2(y + 0.038, 0.004) : G2(y - 0.004, 0.006)));
    d += 0.0068 * G2(x, 0.0072) * G2(y + 0.034, 0.0058);
    d += 0.0035 * G2(ax - 0.0105, 0.004) * G2(y + 0.038, 0.004);
    // philtrum / lips area & chin
    d += 0.0035 * G2(x, 0.017) * G2(y + 0.056, 0.011);
    d += 0.007 * G2(x, 0.02) * G2(y + 0.088, 0.011);
    // upper-lid fold & under-eye fullness
    // philtrum dip
    d -= 0.0012 * G2(x, 0.0035) * G2(y + 0.046, 0.004);
    // groove under the lower lip
    d -= 0.0022 * G2(x, 0.014) * G2(y + 0.071, 0.0035);
    // cheekbones
    d += 0.0025 * G2(ax - 0.043, 0.012) * G2(y + 0.012, 0.011);
    z += d * front;
    x += Math.sign(x) * 0.001 * G2(ax - 0.05, 0.01) * G2(y + 0.02, 0.012) * front;
    pos.setXYZ(i, x, y, z);
    // colour
    const c = base.clone();
    c.lerp(blush, p.blushAmt * G2(ax - 0.045, 0.014) * G2(y + 0.03, 0.012) * front);
    c.lerp(blush, 0.15 * G2(x, 0.006) * G2(y + 0.034, 0.008) * front); // warm nose tip
    c.lerp(lipC, 0.18 * G2(x, 0.017) * G2(y + 0.055, 0.006) * front);
    c.multiplyScalar(1 - 0.12 * G2(ax - 0.031, 0.012) * G2(y - 0.006, 0.008) * front); // soft eye shadow
    const ao = 0.22 * G2(ax - 0.0085, 0.0028) * G2(y + 0.039, 0.0028)   // nostrils
      + 0.09 * G2(ax - 0.0135, 0.004) * G2(y + 0.016, 0.014)            // sides of the nose
      + 0.07 * G2(ax - 0.052, 0.012) * G2(y + 0.048, 0.012)             // under the cheekbones
      + 0.06 * G2(ax - 0.066, 0.01) * G2(y - 0.018, 0.02)               // temples
      + 0.12 * G2(x, 0.012) * G2(y + 0.071, 0.003)                      // under lower lip
      + 0.16 * G2(ax - 0.031, 0.011) * G2(y - 0.0195, 0.0024)           // eyelid crease
      + 0.1 * G2(ax - 0.0165, 0.003) * G2(y + 0.058, 0.003);            // mouth corners
    c.multiplyScalar(1 - ao * front);
    c.lerp(new THREE.Color(1, 0.96, 0.92), (0.1 * G2(x, 0.005) * G2(y + 0.012, 0.016) + 0.06 * G2(x, 0.02) * G2(y - 0.05, 0.02)) * front); // highlights
    if (y < -0.085) c.multiplyScalar(0.94);
    if (p.stubble) c.lerp(new THREE.Color(0x7d6d62), 0.16 * THREE.MathUtils.smoothstep(-y, 0.06, 0.1) * (z > -0.02 ? 1 : 0));
    col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  // planar projection of the painted face onto the front of the head
  const uv = g.attributes.uv;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    if (z < 0.005) { uv.setXY(i, 0.01, 0.5); continue; }
    uv.setXY(i, THREE.MathUtils.clamp((x - FACE_BOX.x0) / (FACE_BOX.x1 - FACE_BOX.x0), 0.002, 0.998), THREE.MathUtils.clamp((y - FACE_BOX.y0) / (FACE_BOX.y1 - FACE_BOX.y0), 0.002, 0.998));
  }
  g.computeVertexNormals();
  return g;
}

// buzz-cut hair: dense short strands, fading out toward the hairline so it blends into the skin
function buzzTexture(hair, skin) {
  const c = document.createElement('canvas'); c.width = 256; c.height = 128;
  const g = c.getContext('2d');
  const h = new THREE.Color(hair), k = new THREE.Color(skin);
  const base = h.clone().lerp(k, 0.22);
  g.fillStyle = '#' + base.getHexString(); g.fillRect(0, 0, 256, 128);
  for (let i = 0; i < 9000; i++) {
    const x = Math.random() * 256, y = Math.random() * 128;
    g.fillStyle = `rgba(${h.r * 255 | 0},${h.g * 255 | 0},${h.b * 255 | 0},${0.35 + Math.random() * 0.5})`;
    g.fillRect(x, y, 1, 1.5 + Math.random());
  }
  // soft hairline at the bottom edge of the shell (v → 0 near the rim)
  const img = g.getImageData(0, 0, 256, 128);
  for (let y = 0; y < 128; y++) {
    const a = Math.min(1, Math.max(0, (y < 128 ? (128 - y) : 0) / 128));
    const edge = THREE.MathUtils.smoothstep(1 - y / 128, 0.0, 0.18);
    for (let x = 0; x < 256; x++) { const i = (y * 256 + x) * 4; img.data[i + 3] = 255 * edge * (0.85 + Math.random() * 0.15); }
  }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function buildHead(p) {
  const head = new THREE.Group();
  const painter = new FacePainter(p);
  const skinMat = new THREE.MeshPhysicalMaterial({ map: painter.texture, roughness: 0.66, sheen: 0.25, sheenRoughness: 0.7, sheenColor: new THREE.Color(0xffd6c8) });
  const plain = skinMaterial(p.skin);
  const skull = mesh(headGeometry(p), skinMat);
  head.add(skull);
  // ears
  for (const s of [-1, 1]) {
    const eg = new THREE.SphereGeometry(0.024, 20, 14); eg.scale(0.32, 1, 0.62);
    const ear = mesh(eg, plain); ear.position.set(s * 0.069, -0.006, -0.01); ear.rotation.y = s * 0.35; head.add(ear);
    const inn = mesh(new THREE.SphereGeometry(0.012, 10, 8), new THREE.MeshStandardMaterial({ color: new THREE.Color(p.skin).multiplyScalar(0.72), roughness: 0.7 }), false);
    inn.scale.set(0.3, 1, 0.6); inn.position.set(s * 0.074, -0.006, -0.006); inn.rotation.y = s * 0.35; head.add(inn);
  }
  // hair: very short military cut
  const hairMat = new THREE.MeshStandardMaterial({ map: buzzTexture(p.hair, p.skin), color: 0xffffff, roughness: 0.85, transparent: true, alphaTest: 0.02 });
  const hg = new THREE.SphereGeometry(0.1, 48, 24, 0, Math.PI * 2, 0, Math.PI * 0.6);
  hg.scale(0.79, 1.12, 1.03);
  const hair = mesh(hg, hairMat); hair.position.set(0, 0.008, -0.01); hair.rotation.x = -0.72; head.add(hair);
  const sideMat = new THREE.MeshStandardMaterial({ color: new THREE.Color(p.hair).lerp(new THREE.Color(p.skin), 0.35), roughness: 0.9 });
  for (const s of [-1, 1]) { const sb = mesh(new THREE.BoxGeometry(0.003, 0.02, 0.009), sideMat, false); sb.position.set(s * 0.069, 0.017, 0.02); sb.rotation.y = s * 0.2; head.add(sb); }
  head.userData = { painter };
  return head;
}

function buildCap(rank) {
  const cap = new THREE.Group();
  const S = shared();
  const t = S.camo.clone(); t.needsUpdate = true; t.repeat.set(3, 0.45);
  const mat = new THREE.MeshStandardMaterial({ map: t, roughness: 0.92, bumpMap: S.bump, bumpScale: 0.5 });
  const crownG = new THREE.CylinderGeometry(0.085, 0.09, 0.07, 40, 1, true);
  crownG.scale(1, 1, 1.2);
  const crown = mesh(crownG, mat); cap.add(crown);
  const topT = S.camo.clone(); topT.needsUpdate = true; topT.repeat.set(0.4, 0.4);
  const top = mesh(new THREE.CircleGeometry(0.085, 40), new THREE.MeshStandardMaterial({ map: topT, roughness: 0.92 }));
  top.rotation.x = -Math.PI / 2; top.scale.set(1, 1.2, 1); top.position.y = 0.035; cap.add(top);
  const brimG = new THREE.CylinderGeometry(0.1, 0.1, 0.005, 36, 1, false, -Math.PI * 0.36, Math.PI * 0.72);
  const brim = mesh(brimG, mat); brim.position.set(0, -0.033, 0.048); brim.scale.set(0.95, 1, 0.82); brim.rotation.x = 0.16; cap.add(brim);
  const ins = mesh(new THREE.PlaneGeometry(0.026, 0.026), new THREE.MeshStandardMaterial({ map: rankPatch(rank), roughness: 0.8 }), false);
  ins.position.set(0, 0.002, 0.1065); cap.add(ins);
  return cap;
}

function limbMesh(len, r0, r1, mat) {
  const g = new THREE.CapsuleGeometry((r0 + r1) / 2, len, 6, 16);
  // taper
  const pos = g.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    const t = THREE.MathUtils.clamp((y + len / 2) / len, 0, 1); // 0 bottom,1 top
    const k = (r1 + (r0 - r1) * t) / ((r0 + r1) / 2);
    pos.setX(i, pos.getX(i) * k); pos.setZ(i, pos.getZ(i) * k);
  }
  g.translate(0, -len / 2, 0);
  g.computeVertexNormals();
  return mesh(g, mat);
}

function torsoGeometry(p) {
  // lathe profile of jacket torso (radius vs height)
  const pts = [];
  const prof = [[0.0, 0.165], [0.05, 0.168], [0.15, 0.16], [0.25, 0.175], [0.34, 0.198], [0.42, 0.2], [0.47, 0.17], [0.51, 0.1], [0.53, 0.0]];
  for (const [y, r] of prof) pts.push(new THREE.Vector2(r * p.build, y));
  const g = new THREE.LatheGeometry(pts, 40);
  g.scale(1.0, 1, 0.62);
  g.computeVertexNormals();
  return g;
}

export class Soldier {
  constructor(opts = {}) {
    const p = Object.assign({
      skin: 0xf1c7a8, blush: 0xf09a8a, blushAmt: 0.45, lips: 0xc7726b, hair: 0x1b1412, iris: '#4a2f1f',
      eyeSize: 1.0, jaw: 0.42, browAngle: 0.08, browThick: 1, lash: 1, stubble: false,
      build: 1.0, height: 1.0, rank: 'private', name: '김민준', unit: '육군',
    }, opts);
    this.p = p;
    this.root = new THREE.Group();
    this.root.name = 'soldier-' + p.name;
    const camo = uniformMaterial();
    const skin = skinMaterial(p.skin);
    const boots = new THREE.MeshStandardMaterial({ color: 0x141210, roughness: 0.38, metalness: 0.05 });
    const belt = new THREE.MeshStandardMaterial({ color: 0x2f3324, roughness: 0.7 });
    this.mats = { camo, skin };

    const B = this.bones = {};
    const scale = p.height;
    const hips = B.hips = new THREE.Group(); hips.position.y = 0.98 * scale; this.root.add(hips);
    const spine = B.spine = new THREE.Group(); spine.position.y = 0.02; hips.add(spine);
    const chest = B.chest = new THREE.Group(); chest.position.y = 0.0; spine.add(chest);

    // torso
    const torso = mesh(torsoGeometry(p), camo); torso.position.y = 0.0; chest.add(torso);
    // pelvis / trousers top
    const pelvisG = new THREE.SphereGeometry(0.155 * p.build, 28, 16, 0, Math.PI * 2, Math.PI * 0.35, Math.PI * 0.4);
    pelvisG.scale(1, 0.9, 0.6); // stays just inside the jacket hem and the belt (no coplanar overlap = no z-fighting)
    const pelvis = mesh(pelvisG, camo); pelvis.position.y = 0.05; hips.add(pelvis);
    const beltM = mesh(new THREE.CylinderGeometry(0.172 * p.build, 0.172 * p.build, 0.04, 36, 1, true), belt);
    beltM.scale.z = 0.66; beltM.position.y = 0.03; hips.add(beltM);
    const buckle = mesh(new THREE.BoxGeometry(0.05, 0.035, 0.01), new THREE.MeshStandardMaterial({ color: 0x3a3a30, metalness: 0.7, roughness: 0.4 }));
    buckle.position.set(0, 0.03, 0.11 * p.build); hips.add(buckle);
    // jacket details: placket, chest pockets, name tape, rank patch, collar
    const placket = mesh(new THREE.BoxGeometry(0.03, 0.48, 0.01), camo); placket.position.set(0, 0.27, 0.105 * p.build); placket.rotation.x = -0.02; chest.add(placket);
    for (const s of [-1, 1]) {
      const pk = mesh(new THREE.BoxGeometry(0.1, 0.11, 0.018), camo); pk.position.set(s * 0.078, 0.33, 0.108 * p.build); pk.rotation.y = s * 0.2; chest.add(pk);
      const flap = mesh(new THREE.BoxGeometry(0.104, 0.03, 0.022), camo); flap.position.set(s * 0.078, 0.39, 0.11 * p.build); flap.rotation.y = s * 0.2; chest.add(flap);
    }
    const nameTape = mesh(new THREE.PlaneGeometry(0.09, 0.022), new THREE.MeshStandardMaterial({ map: textLabel(p.name, { w: 256, h: 64, bg: '#e8e2cf', fg: '#141414', font: 'bold 46px "Noto Sans KR","Malgun Gothic",sans-serif' }), roughness: 0.9 }), false);
    nameTape.position.set(0.078, 0.415, 0.122 * p.build); nameTape.rotation.y = 0.2; chest.add(nameTape);
    const unitTape = mesh(new THREE.PlaneGeometry(0.09, 0.022), new THREE.MeshStandardMaterial({ map: textLabel('대한민국 육군', { w: 256, h: 64, bg: '#3e4630', fg: '#111', font: 'bold 34px "Noto Sans KR","Malgun Gothic",sans-serif' }), roughness: 0.9 }), false);
    unitTape.position.set(-0.078, 0.415, 0.122 * p.build); unitTape.rotation.y = -0.2; chest.add(unitTape);
    const rp = mesh(new THREE.PlaneGeometry(0.045, 0.045), new THREE.MeshStandardMaterial({ map: rankPatch(p.rank), roughness: 0.85 }), false);
    rp.position.set(0, 0.47, 0.098 * p.build); rp.rotation.x = -0.35; chest.add(rp); this.rankMat = rp.material;
    for (const s of [-1, 1]) {
      const col = mesh(new THREE.BoxGeometry(0.09, 0.05, 0.012), camo);
      col.position.set(s * 0.055, 0.525, 0.04); col.rotation.set(-0.5, s * 0.5, s * 0.5); chest.add(col);
    }
    // neck & head
    const neck = B.neck = new THREE.Group(); neck.position.set(0, 0.52, 0.0); chest.add(neck);
    const neckM = mesh(new THREE.CylinderGeometry(0.046, 0.054, 0.11, 20), skin); neckM.position.y = 0.04; neck.add(neckM);
    const tshirt = mesh(new THREE.CylinderGeometry(0.052, 0.058, 0.04, 20, 1, true), new THREE.MeshStandardMaterial({ color: 0x2f3328, roughness: 0.95, side: THREE.DoubleSide })); tshirt.position.y = 0.01; neck.add(tshirt);
    const headBone = B.head = new THREE.Group(); headBone.position.set(0, 0.145, 0.014); neck.add(headBone);
    const head = this.head = buildHead(p); headBone.add(head);
    const cap = this.cap = buildCap(p.rank); cap.position.set(0, 0.08, -0.008); cap.rotation.x = -0.1; headBone.add(cap);
    this.face = head.userData;

    // arms
    for (const s of [-1, 1]) {
      const side = s < 0 ? 'L' : 'R';
      const sh = B['shoulder' + side] = new THREE.Group(); sh.position.set(s * 0.19 * p.build, 0.445, -0.005); chest.add(sh);
      const shM = mesh(new THREE.SphereGeometry(0.06, 20, 14), camo); shM.scale.set(1.05, 0.85, 1.0); shM.position.x = -s * 0.008; sh.add(shM);
      const up = limbMesh(0.25, 0.06, 0.048, camo); sh.add(up);
      const el = B['elbow' + side] = new THREE.Group(); el.position.y = -0.29; sh.add(el);
      const fo = limbMesh(0.22, 0.05, 0.04, camo); el.add(fo);
      const cuff = mesh(new THREE.CylinderGeometry(0.046, 0.046, 0.03, 16), camo); cuff.position.y = -0.235; el.add(cuff);
      const wr = B['wrist' + side] = new THREE.Group(); wr.position.y = -0.255; el.add(wr);
      const hand = mergeByMaterial(buildHand(skin, { curl: [0.5, 0.4, 0.3], base: 0.15, thumb: 0.4, left: s < 0 }));
      hand.scale.setScalar(1.05); hand.rotation.y = s * Math.PI / 2; wr.add(hand);
      B['hand' + side] = hand;
      sh.rotation.z = s * 0.08;
    }
    // legs
    for (const s of [-1, 1]) {
      const side = s < 0 ? 'L' : 'R';
      const th = B['thigh' + side] = new THREE.Group(); th.position.set(s * 0.095 * p.build, 0.0, 0); hips.add(th);
      const tm = limbMesh(0.36, 0.095, 0.066, camo); th.add(tm);
      const kn = B['knee' + side] = new THREE.Group(); kn.position.y = -0.44; th.add(kn);
      const sm = limbMesh(0.34, 0.066, 0.052, camo); kn.add(sm);
      const an = B['ankle' + side] = new THREE.Group(); an.position.y = -0.44; kn.add(an);
      // boots: bloused trousers into high combat boots
      const shaft = mesh(new THREE.CylinderGeometry(0.056, 0.053, 0.17, 18), boots); shaft.position.y = 0.04; an.add(shaft);
      const blouse = mesh(new THREE.TorusGeometry(0.058, 0.014, 8, 18), camo); blouse.rotation.x = Math.PI / 2; blouse.position.y = 0.13; an.add(blouse);
      const footG = new THREE.CapsuleGeometry(0.05, 0.15, 6, 14); footG.rotateX(Math.PI / 2); footG.scale(0.95, 0.75, 1);
      const foot = mesh(footG, boots); foot.position.set(0, -0.025, 0.055); an.add(foot);
      const sole = mesh(new THREE.BoxGeometry(0.1, 0.02, 0.27), new THREE.MeshStandardMaterial({ color: 0x0a0a0a, roughness: 0.95 })); sole.position.set(0, -0.055, 0.055); an.add(sole);
    }

    this.root.traverse(o => { if (o.isMesh) { o.castShadow = true; } });

    // animation state
    this.t = Math.random() * 10;
    this.blinkT = 2 + Math.random() * 3;
    this.blink = 0;
    this.talk = 0;      // mouth open target (0..1)
    this.mouthOpen = 0;
    this.smile = 0;
    this.pose = 'idle';
    this.poseBlend = {};
    this.walkPhase = 0;
    this.walkSpeed = 0;
    this.lookTarget = null;
    this.gesture = null;      // {name, t, dur}
    this.rifle = null;
    this.setPose('idle');
  }

  holdRifle(rifle) {
    this.rifle = rifle;
    rifle.scale.setScalar(1);
    // slung carry: rifle hangs diagonally across the back, muzzle up over the left shoulder
    const holder = new THREE.Group();
    holder.position.set(0, 0.12, -0.17 * this.p.build);
    holder.rotation.z = -0.42;
    this.bones.chest.add(holder);
    // barrel (-z) -> up, right side (+x) -> away from the back (-z), top (+y) -> sideways
    rifle.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(
      new THREE.Vector3(0, 0, -1), new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, -1, 0)));
    rifle.position.set(0, -0.02, 0);
    holder.add(rifle);
    this.slung = [holder];
    // sling strap across the chest (right hip -> left shoulder, where the muzzle rests)
    const strapMat = new THREE.MeshStandardMaterial({ color: 0x2c3022, roughness: 0.9 });
    const strap = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.62, 0.008), strapMat);
    strap.position.set(-0.005, 0.25, 0.118 * this.p.build); strap.rotation.z = -0.62; strap.rotation.x = -0.05;
    strap.castShadow = true; this.bones.chest.add(strap); this.slung.push(strap);
  }

  setPose(name) { this.pose = name; }
  setRank(rank) { this.p.rank = rank; this.rankMat.map = rankPatch(rank); this.rankMat.needsUpdate = true; }
  // rifle shouldered in both hands: bladed stance (torso turned), arms solved with IK onto grip & handguard
  holdRifleHands(rifle) {
    const th = 0.75, sc = 0.8;
    const f = new THREE.Vector3(-Math.sin(th), 0, Math.cos(th)); // aim direction expressed in the twisted chest frame
    rifle.scale.setScalar(sc);
    const g = new THREE.Group();
    g.position.set(0.13, 0.47, 0.12 * this.p.build).addScaledVector(f, 0.56 * sc); // butt in the right shoulder pocket
    g.rotation.y = Math.PI - th;
    g.add(rifle); this.bones.chest.add(g);
    this.handRifle = rifle;
    this.aim = { group: g, grip: new THREE.Vector3(0.012, -0.16, 0.2), guard: new THREE.Vector3(-0.01, -0.09, -0.24) };
    this.aimOn = true;
    this.setPose('rifle');
    return rifle;
  }
  // raise / lower the hand-held rifle (hidden when lowered, e.g. during push-ups)
  setAim(on) { if (!this.aim) return; this.aimOn = on; this.aim.group.visible = on; this.setPose(on ? 'rifle' : 'idle'); }
  _armIK(side, T) {
    const s = side === 'R' ? 1 : -1;
    const sh = this.bones['shoulder' + side], el = this.bones['elbow' + side], wr = this.bones['wrist' + side];
    const a = 0.29, b = 0.32;
    const D = T.clone().sub(sh.position);
    const dir = D.clone().normalize();
    const d = Math.min(D.length(), a + b - 0.002);
    const A = Math.acos(THREE.MathUtils.clamp((a * a + d * d - b * b) / (2 * a * d), -1, 1));
    const bend = Math.PI - Math.acos(THREE.MathUtils.clamp((a * a + b * b - d * d) / (2 * a * b), -1, 1));
    const pole = new THREE.Vector3(s * 0.7, -1, -0.15);
    const perp = pole.sub(dir.clone().multiplyScalar(pole.dot(dir))).normalize();
    const u = dir.clone().multiplyScalar(Math.cos(A)).addScaledVector(perp, Math.sin(A)); // upper arm direction
    const w = dir.clone().sub(u.clone().multiplyScalar(dir.dot(u))).normalize();          // forearm bends this way
    const Y = u.clone().negate(), X = new THREE.Vector3().crossVectors(Y, w);
    sh.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(X, Y, w));
    el.rotation.set(-bend, 0, 0);
    wr.rotation.set(0.2, 0, side === 'R' ? 0.3 : -0.2);
  }
  // show/hide cap and slung rifle (off while in bed)
  setGear(on) { this.cap.visible = on; (this.slung || []).forEach(o => { o.visible = on; }); }

  playGesture(name, dur = 1.6) { this.gesture = { name, t: 0, dur }; return new Promise(r => setTimeout(r, dur * 1000)); }

  // target rotations for the base pose
  _basePose(time) {
    const b = {};
    const br = Math.sin(time * 1.6) * 0.012; // breathing
    b.spine = [br, 0, 0];
    b.chest = [br * 0.5, 0, 0];
    b.neck = [0, 0, 0];
    b.head = [0, 0, 0];
    b.shoulderL = [0.05, 0, -0.08]; b.shoulderR = [0.05, 0, 0.08];
    b.elbowL = [-0.15, 0, 0]; b.elbowR = [-0.15, 0, 0];
    b.wristL = [0, 0, 0]; b.wristR = [0, 0, 0];
    b.thighL = [0, 0, 0.0]; b.thighR = [0, 0, 0.0];
    b.kneeL = [0, 0, 0]; b.kneeR = [0, 0, 0];
    b.ankleL = [0, 0, 0]; b.ankleR = [0, 0, 0];
    b.hips = [0, 0, 0];
    if (this.pose === 'parade') { // 차렷 / hands at seams
      b.shoulderL = [0, 0, -0.03]; b.shoulderR = [0, 0, 0.03]; b.elbowL = [-0.05, 0, 0]; b.elbowR = [-0.05, 0, 0];
    } else if (this.pose === 'handsBack') { // 열중쉬어
      b.shoulderL = [0.35, 0, -0.2]; b.shoulderR = [0.35, 0, 0.2]; b.elbowL = [-1.1, 0.4, 0]; b.elbowR = [-1.1, -0.4, 0];
      b.thighL = [0, 0, -0.06]; b.thighR = [0, 0, 0.06];
    } else if (this.pose === 'rifle') {
      b.shoulderR = [-0.35, 0, 0.18]; b.elbowR = [-1.35, 0.1, 0];
      b.shoulderL = [-0.55, 0.0, -0.3]; b.elbowL = [-1.15, -0.4, 0];
    } else if (this.pose === 'handOnHip') {
      b.shoulderR = [0.1, 0, 0.55]; b.elbowR = [-1.4, 0.6, 0];
    }
    // walking
    if (this.walkSpeed > 0.01) {
      const ph = this.walkPhase, k = Math.min(1, this.walkSpeed);
      const sw = Math.sin(ph) * 0.5 * k;
      b.thighL = [b.thighL[0] - sw, 0, b.thighL[2]]; b.thighR = [b.thighR[0] + sw, 0, b.thighR[2]];
      b.kneeL = [Math.max(0, Math.sin(ph + 1.3)) * 0.9 * k, 0, 0]; b.kneeR = [Math.max(0, Math.sin(ph + Math.PI + 1.3)) * 0.9 * k, 0, 0];
      if (this.pose !== 'rifle') { b.shoulderL = [b.shoulderL[0] + sw * 0.7, 0, b.shoulderL[2]]; b.shoulderR = [b.shoulderR[0] - sw * 0.7, 0, b.shoulderR[2]]; }
      b.hips = [0, Math.sin(ph) * 0.06 * k, 0];
      b.spine = [0.05 * k, -Math.sin(ph) * 0.05 * k, 0];
    }
    return b;
  }

  _gesturePose(b, time) {
    const G = this.gesture; if (!G) return;
    const u = G.t / G.dur;
    const env = Math.min(1, u / 0.18, (1 - u) / 0.18); // fade in/out
    const e = Math.max(0, env);
    const mix = (key, target) => { b[key] = b[key].map((v, i) => v + (target[i] - v) * e); };
    switch (G.name) {
      case 'wave': {
        mix('shoulderR', [-0.2, 0, 2.5]);
        mix('elbowR', [-0.4 + Math.sin(G.t * 9) * 0.35, 0, 0]);
        mix('wristR', [0, 0, Math.sin(G.t * 9) * 0.3]);
        break;
      }
      case 'beckon': {
        mix('shoulderR', [-1.0, 0, 0.35]);
        mix('elbowR', [-1.0 - Math.max(0, Math.sin(G.t * 7)) * 0.7, 0, 0]);
        mix('wristR', [Math.sin(G.t * 7) * 0.4, 0, 0]);
        break;
      }
      case 'salute': { // 거수경례
        mix('shoulderR', [-1.15, -0.05, 1.05]);
        mix('elbowR', [-2.15, 0.2, 0]);
        mix('wristR', [0.0, 0.2, -0.3]);
        mix('shoulderL', [0, 0, -0.03]); mix('elbowL', [0, 0, 0]);
        break;
      }
      case 'point': {
        mix('shoulderR', [-1.35, 0, 0.25]);
        mix('elbowR', [-0.05, 0, 0]);
        mix('head', [0, -0.3, 0]);
        break;
      }
      case 'thumbsUp': {
        mix('shoulderR', [-0.9, 0, 0.35]);
        mix('elbowR', [-1.2, 0, 0]);
        mix('wristR', [0, 0, -0.4]);
        break;
      }
      case 'nod': {
        mix('head', [Math.sin(G.t * 9) * 0.22, 0, 0]);
        break;
      }
      case 'raiseHand': {
        mix('shoulderR', [-0.3, 0, 2.7]);
        mix('elbowR', [-0.25, 0, 0]);
        break;
      }
      case 'stretch': {
        mix('shoulderR', [0, 0, 2.9]); mix('shoulderL', [0, 0, -2.9]);
        mix('elbowR', [-0.3, 0, 0]); mix('elbowL', [-0.3, 0, 0]);
        mix('spine', [-0.12, 0, 0]); mix('head', [-0.25, 0, 0]);
        break;
      }
      case 'clap': {
        const c = Math.abs(Math.sin(G.t * 10));
        mix('shoulderR', [-0.9, -0.3, 0.2 + c * 0.2]); mix('shoulderL', [-0.9, 0.3, -0.2 - c * 0.2]);
        mix('elbowR', [-1.2, 0.5, 0]); mix('elbowL', [-1.2, -0.5, 0]);
        break;
      }
    }
  }

  update(dt, camera) {
    this.t += dt;
    const time = this.t;
    if (this.gesture) { this.gesture.t += dt; if (this.gesture.t >= this.gesture.dur) this.gesture = null; }
    if (this.walkSpeed > 0.01) this.walkPhase += dt * 7.5 * Math.min(1.4, this.walkSpeed + 0.3);
    const b = this._basePose(time);
    if (this.override) Object.assign(b, this.override); // scripted bone angles (e.g. getting out of bed)
    if (this.aim && this.aimOn) { b.spine = [b.spine[0], 0.4, 0]; b.chest = [b.chest[0], 0.35, 0]; b.neck = [0, -0.35, 0]; b.head = [0.06, -0.38, 0]; }
    this._gesturePose(b, time);
    // smooth towards targets
    const k = 1 - Math.exp(-dt * 14);
    for (const name in b) {
      const bone = this.bones[name]; if (!bone) continue;
      bone.rotation.x += (b[name][0] - bone.rotation.x) * k;
      bone.rotation.y += (b[name][1] - bone.rotation.y) * k;
      bone.rotation.z += (b[name][2] - bone.rotation.z) * k;
    }
    if (this.aim && this.aimOn) {
      const g = this.aim.group, r = this.handRifle;
      g.updateMatrix(); r.updateMatrix();
      const toChest = p => p.clone().applyMatrix4(r.matrix).applyMatrix4(g.matrix);
      this._armIK('R', toChest(this.aim.grip));
      this._armIK('L', toChest(this.aim.guard));
    }
    // hips bob
    this.bones.hips.position.y = 0.98 * this.p.height + (this.walkSpeed > 0.01 ? Math.abs(Math.cos(this.walkPhase)) * 0.025 * Math.min(1, this.walkSpeed) - 0.015 : 0);

    // head look-at (yaw/pitch toward target) – limited
    if (this.lookTarget) {
      const hw = new THREE.Vector3(); this.bones.neck.getWorldPosition(hw);
      const tgt = this.lookTarget.isVector3 ? this.lookTarget : this.lookTarget.getWorldPosition(new THREE.Vector3());
      const local = tgt.clone().sub(hw);
      const yawRoot = this.root.rotation.y;
      const yaw = Math.atan2(local.x, local.z) - yawRoot;
      const wrap = Math.atan2(Math.sin(yaw), Math.cos(yaw));
      const pitch = -Math.atan2(local.y, Math.hypot(local.x, local.z));
      const ty = THREE.MathUtils.clamp(wrap, -1.0, 1.0), tp = THREE.MathUtils.clamp(pitch, -0.5, 0.4);
      this.bones.head.rotation.y += (ty * 0.7 - this.bones.head.rotation.y) * k;
      this.bones.neck.rotation.y += (ty * 0.3 - this.bones.neck.rotation.y) * k;
      this.bones.head.rotation.x += (tp - this.bones.head.rotation.x) * k * (this.gesture && this.gesture.name === 'nod' ? 0 : 1);
    }

    // blinking
    this.blinkT -= dt;
    if (this.blinkT <= 0) { this.blink = 1; this.blinkT = 2.2 + Math.random() * 3.5; }
    this.blink = Math.max(0, this.blink - dt * 7);
    const lid = this.blink > 0.5 ? (1 - this.blink) * 2 : this.blink * 2; // 0 open -> 1 closed -> open
    // mouth (lip flap from talk target)
    this.mouthOpen += (this.talk - this.mouthOpen) * (1 - Math.exp(-dt * 25));
    this.talk *= Math.exp(-dt * 10);
    const mo = Math.min(1, this.mouthOpen);
    this.face.painter.set({ eyes: (this.eyesShut || lid > 0.55) ? 0 : 1, mouth: mo < 0.2 ? 0 : mo < 0.55 ? 1 : 2, smile: Math.round(this.smile * 5) / 5 });
  }

  say() { this.talk = 0.55 + Math.random() * 0.5; }
}
