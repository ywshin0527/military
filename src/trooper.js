// Lightweight soldier for large battles: a handful of vertex-coloured meshes sharing ONE material,
// so dozens of them stay cheap. Simple bone rig with procedural run / aim / kneel / fall animation.
import * as THREE from 'three';

const MAT = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 });
const FACTIONS = {
  // 대한민국 육군: digital woodland camo
  ally: { camo: [0x2b3220, 0x4c5a36, 0x6b7449, 0x8a7f5c], helmet: [0x46512f, 0x5a6440, 0x343b27], skin: 0xe6b994, boots: 0x161412, gear: 0x3a3f2a },
  // 일본군: tan / brown camo
  enemy: { camo: [0x4a3f2b, 0x6e5f3e, 0x8f7e55, 0xb09d70], helmet: [0x6b5d3d, 0x5a4e33, 0x7d6c48], skin: 0xe2b48e, boots: 0x2a2018, gear: 0x4e4430 },
  // 훈련용 대항군: Korean camo with red helmet band
  opfor: { camo: [0x2b3220, 0x4c5a36, 0x6b7449, 0x8a7f5c], helmet: [0x8f2a22, 0xa3352b, 0x6e1f19], skin: 0xe6b994, boots: 0x161412, gear: 0x3a3f2a },
};
const hash = (x, y, z) => { const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453; return s - Math.floor(s); };

// smooth 3D value noise -> organic woodland camo blotches (per vertex)
function vnoise(x, y, z) {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z), xf = x - xi, yf = y - yi, zf = z - zi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf), w = zf * zf * (3 - 2 * zf);
  const L = (a, b, t) => a + (b - a) * t;
  const h = (i, j, k) => hash(xi + i, yi + j, zi + k);
  return L(L(L(h(0, 0, 0), h(1, 0, 0), u), L(h(0, 1, 0), h(1, 1, 0), u), v), L(L(h(0, 0, 1), h(1, 0, 1), u), L(h(0, 1, 1), h(1, 1, 1), u), v), w);
}
// colour a geometry: plain colour, or camo from a palette (smooth blotches)
function paint(g, color, palette = null, scale = 9) {
  g = g.index ? g.toNonIndexed() : g;
  const p = g.attributes.position, col = new Float32Array(p.count * 3), c = new THREE.Color(), base = new THREE.Color(color || 0);
  for (let i = 0; i < p.count; i++) {
    if (palette) {
      const x = p.getX(i) * scale, y = p.getY(i) * scale, z = p.getZ(i) * scale;
      const n = THREE.MathUtils.clamp((vnoise(x, y, z) * 0.65 + vnoise(x * 2.3 + 7, y * 2.3, z * 2.3) * 0.35 - 0.5) * 2.6 + 0.5, 0, 0.999);
      c.set(palette[Math.floor(n * palette.length)]);
    } else c.copy(base);
    col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}
function merge(list) {
  let n = 0; for (const g of list) n += g.attributes.position.count;
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), col = new Float32Array(n * 3);
  let o = 0;
  for (const g of list) {
    pos.set(g.attributes.position.array, o * 3); nor.set(g.attributes.normal.array, o * 3); col.set(g.attributes.color.array, o * 3);
    o += g.attributes.position.count;
  }
  const m = new THREE.BufferGeometry();
  m.setAttribute('position', new THREE.BufferAttribute(pos, 3)); m.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); m.setAttribute('color', new THREE.BufferAttribute(col, 3));
  m.computeBoundingSphere();
  return m;
}
const box = (w, h, d, x = 0, y = 0, z = 0, seg = 1) => new THREE.BoxGeometry(w, h, d, seg, seg, seg).translate(x, y, z);
const cyl = (r0, r1, h, y = 0, seg = 8) => new THREE.CylinderGeometry(r0, r1, h, seg).translate(0, y, 0);

// geometries are built once per faction and shared by every trooper
const GEO = {};
function geos(faction) {
  if (GEO[faction]) return GEO[faction];
  const F = FACTIONS[faction], C = F.camo;
  const G = {};
  const vestC = F.camo.map(c => new THREE.Color(c).multiplyScalar(0.82).getHex());
  const cap = (r, len, y = 0, sx = 1, sz = 1) => new THREE.CapsuleGeometry(r, len, 5, 14).scale(sx, 1, sz).translate(0, y, 0);
  const sph = (r, x, y, z, sx = 1, sy = 1, sz = 1, w = 14, h = 10) => new THREE.SphereGeometry(r, w, h).scale(sx, sy, sz).translate(x, y, z);
  const rbox = (w, h, d, x, y, z, r = 0.02) => { const g = new THREE.CapsuleGeometry(r, 1, 2, 8); g.scale(w / (2 * r), h / (1 + 2 * r), d / (2 * r)); return g.translate(x, y, z); };
  G.pelvis = merge([paint(sph(0.165, 0, 0.02, 0, 1, 0.75, 0.68, 18, 12), 0, C), paint(new THREE.CylinderGeometry(0.172, 0.172, 0.05, 20).scale(1, 1, 0.72).translate(0, 0.08, 0), F.gear),
    paint(rbox(0.05, 0.04, 0.02, 0, 0.08, 0.125), 0x5a5a50)]);
  G.torso = merge([
    paint(cap(0.165, 0.28, 0.29, 1.08, 0.66), 0, C),
    paint(cap(0.175, 0.16, 0.32, 1.1, 0.74), 0, vestC), // plate carrier
    ...[-0.1, 0, 0.1].map(x => paint(rbox(0.075, 0.11, 0.05, x, 0.24, 0.13), F.gear)), // mag pouches
    paint(rbox(0.07, 0.06, 0.04, -0.09, 0.4, 0.125), F.gear), // radio pouch
    paint(rbox(0.3, 0.34, 0.12, 0, 0.3, -0.17, 0.04), F.gear), paint(rbox(0.26, 0.08, 0.1, 0, 0.5, -0.16, 0.035), vestC), // pack + bedroll
    paint(new THREE.CylinderGeometry(0.05, 0.056, 0.09, 12).translate(0, 0.54, 0), F.skin),
    paint(new THREE.TorusGeometry(0.06, 0.018, 6, 14).rotateX(Math.PI / 2).translate(0, 0.51, 0), 0, C), // collar
  ]);
  const skinD = new THREE.Color(F.skin).multiplyScalar(0.88).getHex();
  G.head = merge([
    paint(sph(0.1, 0, 0.1, 0, 0.86, 1.06, 0.96, 20, 16), F.skin),
    paint(sph(0.045, 0, 0.045, 0.035, 1.25, 0.8, 1), F.skin), // jaw
    paint(sph(0.018, 0, 0.088, 0.095, 0.7, 1.1, 0.9, 8, 6), skinD), // nose
    paint(sph(0.022, -0.088, 0.1, 0, 0.5, 1, 0.8, 8, 6), skinD), paint(sph(0.022, 0.088, 0.1, 0, 0.5, 1, 0.8, 8, 6), skinD), // ears
    paint(sph(0.011, -0.034, 0.112, 0.084, 1.3, 0.8, 0.5, 8, 6), 0x1a1410), paint(sph(0.011, 0.034, 0.112, 0.084, 1.3, 0.8, 0.5, 8, 6), 0x1a1410), // eyes
    paint(rbox(0.036, 0.009, 0.012, -0.035, 0.13, 0.085, 0.004), 0x2a1d16), paint(rbox(0.036, 0.009, 0.012, 0.035, 0.13, 0.085, 0.004), 0x2a1d16), // brows
    paint(rbox(0.032, 0.007, 0.01, 0, 0.05, 0.088, 0.003), 0x8a4a40), // mouth
    paint(new THREE.SphereGeometry(0.13, 20, 10, 0, Math.PI * 2, 0, Math.PI * 0.52).scale(1, 0.88, 1.1).translate(0, 0.135, -0.005), 0, F.helmet, 14),
    paint(new THREE.CylinderGeometry(0.136, 0.142, 0.028, 20, 1, true).scale(1, 1, 1.1).translate(0, 0.137, -0.005), F.helmet[2]),
    paint(rbox(0.05, 0.03, 0.02, 0, 0.2, 0.11, 0.008), 0x222222), // NVG mount
    paint(rbox(0.012, 0.12, 0.012, -0.092, 0.075, 0.045, 0.005), F.gear), paint(rbox(0.012, 0.12, 0.012, 0.092, 0.075, 0.045, 0.005), F.gear), // chin strap
  ]);
  if (faction === 'opfor') G.head = merge([G.head, paint(new THREE.CylinderGeometry(0.145, 0.145, 0.035, 20, 1, true).scale(1, 1, 1.1).translate(0, 0.16, -0.005), 0xd8d8d0)]);
  G.upper = merge([paint(cap(0.052, 0.22, -0.15), 0, C), paint(sph(0.062, 0, 0, 0, 1, 0.9, 1), 0, C)]);
  G.lower = merge([paint(cap(0.045, 0.19, -0.13), 0, C), paint(new THREE.CylinderGeometry(0.05, 0.05, 0.04, 12).translate(0, -0.23, 0), F.gear),
    paint(sph(0.042, 0, -0.29, 0.005, 0.9, 1.25, 0.75), F.boots === 0x161412 ? 0x2a2a26 : F.skin)]); // gloves for ROK troops
  G.thigh = merge([paint(cap(0.072, 0.33, -0.225), 0, C), paint(rbox(0.05, 0.11, 0.06, 0.07, -0.22, 0.02), 0, vestC)]); // cargo pocket
  G.shin = merge([paint(cap(0.058, 0.3, -0.2), 0, C), paint(sph(0.062, 0, 0, 0.02, 1, 1, 1.05, 12, 8), 0, vestC), // knee pad
    paint(rbox(0.1, 0.09, 0.24, 0, -0.425, 0.045, 0.03), F.boots), paint(new THREE.CylinderGeometry(0.062, 0.066, 0.13, 12).translate(0, -0.36, 0), F.boots)]);
  const metal = 0x1c1c1c, furn = faction === 'enemy' ? 0x3a3227 : 0x262626;
  G.rifle = merge([
    paint(rbox(0.045, 0.07, 0.36, 0, 0, 0.1, 0.012), metal), // receiver
    paint(rbox(0.055, 0.06, 0.24, 0, 0.005, 0.38, 0.015), furn), // handguard
    paint(new THREE.CylinderGeometry(0.011, 0.011, 0.24, 8).rotateX(Math.PI / 2).translate(0, 0.012, 0.6), metal), // barrel
    paint(new THREE.CylinderGeometry(0.016, 0.016, 0.06, 8).rotateX(Math.PI / 2).translate(0, 0.012, 0.73), metal), // flash hider
    paint(rbox(0.045, 0.11, 0.24, 0, -0.03, -0.22, 0.015), furn), // stock
    paint(rbox(0.032, 0.15, 0.05, 0, -0.1, 0.17, 0.01).rotateX(-0.25).translate(0, 0, 0.02), metal), // curved magazine
    paint(rbox(0.028, 0.08, 0.035, 0, -0.07, -0.02, 0.01).rotateX(0.3), metal), // grip
    paint(rbox(0.018, 0.04, 0.02, 0, 0.06, 0.55, 0.006), metal), paint(rbox(0.03, 0.035, 0.07, 0, 0.055, 0.02, 0.008), metal), // sights
  ]);
  return GEO[faction] = G;
}

const FLASH_TEX = (() => {
  const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d');
  const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(255,240,190,1)'); gr.addColorStop(0.4, 'rgba(255,170,60,0.8)'); gr.addColorStop(1, 'rgba(255,120,20,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
})();
const FLASH_MAT = new THREE.SpriteMaterial({ map: FLASH_TEX, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true });

// two-bone arm IK: returns the shoulder and elbow rotations that put the hand on `target` (chest space)
function armIK(sh, target, pole, L1 = 0.3, L2 = 0.29) {
  const d = target.clone().sub(sh), len = Math.min(d.length(), L1 + L2 - 0.002), dir = d.normalize();
  const a = Math.acos(THREE.MathUtils.clamp((L1 * L1 + len * len - L2 * L2) / (2 * L1 * len), -1, 1));
  const n = new THREE.Vector3().crossVectors(dir, pole).normalize(), up = new THREE.Vector3().crossVectors(n, dir).normalize();
  const elbow = dir.clone().multiplyScalar(Math.cos(a) * L1).add(up.multiplyScalar(Math.sin(a) * L1));
  const DOWN = new THREE.Vector3(0, -1, 0);
  const qU = new THREE.Quaternion().setFromUnitVectors(DOWN, elbow.clone().normalize());
  const lower = dir.clone().multiplyScalar(len).sub(elbow).normalize().applyQuaternion(qU.clone().invert());
  return [qU, new THREE.Quaternion().setFromUnitVectors(DOWN, lower)];
}
const AIM_R = armIK(new THREE.Vector3(0.225, 0.47, 0), new THREE.Vector3(0.1, 0.30, 0.17), new THREE.Vector3(0.7, -1, -0.3));
const AIM_L = armIK(new THREE.Vector3(-0.225, 0.47, 0), new THREE.Vector3(0.07, 0.35, 0.47), new THREE.Vector3(-0.6, -1, 0));

export class Trooper {
  constructor(faction = 'enemy') {
    this.faction = faction;
    const G = geos(faction);
    const mk = (geo, parent, head = false) => {
      const m = new THREE.Mesh(geo, MAT); m.castShadow = Trooper.shadows !== false; m.receiveShadow = false;
      m.userData.trooper = this; if (head) m.userData.head = true;
      parent.add(m); return m;
    };
    const root = this.root = new THREE.Group(); root.rotation.order = 'YXZ';
    const B = this.b = {};
    B.hips = new THREE.Group(); B.hips.position.y = 0.92; root.add(B.hips);
    mk(G.pelvis, B.hips);
    B.chest = new THREE.Group(); B.chest.position.y = 0.08; B.hips.add(B.chest);
    mk(G.torso, B.chest);
    B.head = new THREE.Group(); B.head.position.y = 0.56; B.chest.add(B.head);
    mk(G.head, B.head, true);
    for (const s of [-1, 1]) {
      const k = s < 0 ? 'L' : 'R';
      const sh = B['sh' + k] = new THREE.Group(); sh.position.set(s * 0.225, 0.47, 0); B.chest.add(sh); mk(G.upper, sh);
      const el = B['el' + k] = new THREE.Group(); el.position.y = -0.3; sh.add(el); mk(G.lower, el);
      const th = B['th' + k] = new THREE.Group(); th.position.set(s * 0.1, -0.02, 0); B.hips.add(th); mk(G.thigh, th);
      const kn = B['kn' + k] = new THREE.Group(); kn.position.y = -0.45; th.add(kn); mk(G.shin, kn);
    }
    // rifle held at the right shoulder, pointing forward
    const rifle = this.rifle = new THREE.Group(); rifle.position.set(0.1, 0.4, 0.2); B.chest.add(rifle);
    mk(G.rifle, rifle);
    const muzzle = this.muzzle = new THREE.Object3D(); muzzle.position.set(0, 0.01, 0.7); rifle.add(muzzle);
    const fl = this.flash = new THREE.Sprite(FLASH_MAT); fl.scale.setScalar(0.35); fl.visible = false; muzzle.add(fl);
    this.reset();
  }
  reset() {
    this.hp = 2; this.state = 'idle'; this.t = Math.random() * 10; this.deadT = 0; this.kneel = false;
    this.root.rotation.set(0, this.root.rotation.y, 0); this.root.position.y = 0; this.root.visible = true;
    this.moveTo = null; this.speed = 3.2; this.fireT = 1 + Math.random() * 2; this.burst = 0; this.atEase = false; this.rifle.visible = true;
    this.fall = 0; this.fallDir = 1;
  }
  get alive() { return this.state !== 'dead'; }
  faceTo(p, k = 1) {
    const a = Math.atan2(p.x - this.root.position.x, p.z - this.root.position.z);
    const d = Math.atan2(Math.sin(a - this.root.rotation.y), Math.cos(a - this.root.rotation.y));
    this.root.rotation.y += d * k;
    return Math.abs(d);
  }
  // returns true if killed
  damage(n = 1) {
    if (!this.alive) return false;
    this.hp -= n; this.hitT = 0.15;
    if (this.hp <= 0) { this.die(); return true; }
    return false;
  }
  die(dir = Math.random() < 0.7 ? 1 : -1) { this.state = 'dead'; this.fallDir = dir; this.fall = 0; this.flash.visible = false; }
  shootFx() { this.flash.visible = true; this.flash.material.rotation = Math.random() * 6; this.flashT = 0.05; this.recoil = 1; }
  muzzleWorld(v = new THREE.Vector3()) { return this.muzzle.getWorldPosition(v); }
  update(dt) {
    const B = this.b; this.t += dt;
    if (this.flashT > 0) { this.flashT -= dt; if (this.flashT <= 0) this.flash.visible = false; }
    this.recoil = (this.recoil || 0) * Math.exp(-dt * 14);
    if (this.state === 'dead') {
      this.fall = Math.min(1, this.fall + dt * 2.4);
      const u = this.fall * this.fall;
      this.root.rotation.x = -this.fallDir * 1.5 * u; this.root.position.y = 0.1 * u;
      B.shL.rotation.set(-0.4 - 1.2 * u, 0, -0.5 * u); B.shR.rotation.set(-0.4 - 1.0 * u, 0, 0.6 * u); B.elL.rotation.x = -0.3; B.elR.rotation.x = -0.2;
      B.thL.rotation.x = 0.1 * u; B.thR.rotation.x = -0.3 * u; B.knL.rotation.x = 0.2; B.knR.rotation.x = 0.5 * u;
      B.hips.position.y = 0.92; B.chest.rotation.set(0, 0, 0);
      return;
    }
    // locomotion
    let moving = false;
    if (this.moveTo) {
      const p = this.root.position, dx = this.moveTo.x - p.x, dz = this.moveTo.z - p.z, d = Math.hypot(dx, dz);
      if (d < 0.25) this.moveTo = null;
      else {
        moving = true;
        const step = Math.min(d, this.speed * dt);
        p.x += dx / d * step; p.z += dz / d * step;
        const a = Math.atan2(dx, dz), da = Math.atan2(Math.sin(a - this.root.rotation.y), Math.cos(a - this.root.rotation.y));
        this.root.rotation.y += THREE.MathUtils.clamp(da, -dt * 8, dt * 8);
      }
    }
    const ph = this.t * this.speed * 2.6;
    const kneel = !moving && this.kneel;
    // legs
    if (moving) {
      const s = Math.sin(ph);
      B.thL.rotation.x = -s * 0.8; B.thR.rotation.x = s * 0.8;
      B.knL.rotation.x = Math.max(0, Math.sin(ph + 1.4)) * 1.2 + 0.1; B.knR.rotation.x = Math.max(0, Math.sin(ph + Math.PI + 1.4)) * 1.2 + 0.1;
      B.hips.position.y = 0.9 + Math.abs(Math.cos(ph)) * 0.05;
      B.chest.rotation.x = 0.28;
    } else if (kneel) {
      B.thL.rotation.x = -1.45; B.knL.rotation.x = 1.45; B.thR.rotation.x = -0.05; B.knR.rotation.x = 1.5;
      B.hips.position.y = 0.52; B.chest.rotation.x = 0.08;
    } else {
      B.thL.rotation.x = -0.18; B.thR.rotation.x = 0.12; B.knL.rotation.x = 0.22; B.knR.rotation.x = 0.1;
      B.hips.position.y = 0.9; B.chest.rotation.x = 0.06 + Math.sin(this.t * 1.7) * 0.01;
    }
    // standing in formation (funerals, ceremonies): arms down, rifle slung out of sight
    if (this.atEase && !moving) {
      B.thL.rotation.x = 0; B.thR.rotation.x = 0; B.knL.rotation.x = 0.02; B.knR.rotation.x = 0.02; B.hips.position.y = 0.92; B.chest.rotation.x = 0.02;
      B.shL.rotation.set(0.05, 0, -0.1); B.shR.rotation.set(0.05, 0, 0.1); B.elL.rotation.set(-0.12, 0, 0); B.elR.rotation.set(-0.12, 0, 0);
      this.rifle.visible = false; B.head.rotation.x = 0.12;
      return;
    }
    this.rifle.visible = true;
    // arms: holding the rifle at the shoulder (aim) — recoil kicks it back a little
    const r = this.recoil;
    B.shR.quaternion.copy(AIM_R[0]); B.elR.quaternion.copy(AIM_R[1]);
    B.shL.quaternion.copy(AIM_L[0]); B.elL.quaternion.copy(AIM_L[1]);
    this.rifle.position.z = 0.2 - r * 0.04; this.rifle.rotation.x = -r * 0.06;
    if (moving) B.chest.rotation.x = 0.18;
    if (this.hitT > 0) { this.hitT -= dt; B.chest.rotation.x -= this.hitT * 2; }
    B.head.rotation.x = -B.chest.rotation.x * 0.6;
  }
}
