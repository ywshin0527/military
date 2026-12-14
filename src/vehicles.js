// Procedural combat vehicles: main battle tank and utility/attack helicopter.
// Forward is -Z in every model (same convention as the first-person camera).
import * as THREE from 'three';

function camoTexture(cols, seed = 1) {
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const g = c.getContext('2d');
  let s = seed * 9301 + 49297; const R = () => ((s = (s * 9301 + 49297) % 233280) / 233280);
  g.fillStyle = cols[0]; g.fillRect(0, 0, 256, 256);
  for (let k = 1; k < cols.length; k++) {
    g.fillStyle = cols[k];
    for (let i = 0; i < 14; i++) {
      const x = R() * 256, y = R() * 256, r = 14 + R() * 30;
      g.beginPath();
      for (let a = 0; a < 6.28; a += 0.5) { const rr = r * (0.6 + R() * 0.6); g.lineTo(x + Math.cos(a) * rr * 1.5, y + Math.sin(a) * rr); }
      g.fill();
      // wrap so the texture tiles
      if (x > 200 || y > 200) { g.save(); g.translate(x > 200 ? -256 : 0, y > 200 ? -256 : 0); g.beginPath(); g.arc(x, y, r * 0.8, 0, 6.28); g.fill(); g.restore(); }
    }
  }
  // grime
  for (let i = 0; i < 2500; i++) { g.fillStyle = `rgba(0,0,0,${R() * 0.08})`; g.fillRect(R() * 256, R() * 256, 2, 2); }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.repeat.set(1.5, 1.5);
  return t;
}
const PALETTE = {
  ally: ['#6b7a4c', '#4a5a34', '#8d8a5c', '#33402a'],
  enemy: ['#8f7f58', '#6b5c3c', '#b2a074', '#45402e'],
};
const mats = {};
function matsFor(f) {
  if (mats[f]) return mats[f];
  const body = new THREE.MeshStandardMaterial({ map: camoTexture(PALETTE[f], f === 'ally' ? 3 : 7), roughness: 0.8, metalness: 0.08 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x1d1d1b, roughness: 0.85, metalness: 0.3 });
  const steel = new THREE.MeshStandardMaterial({ color: 0x3b3d38, roughness: 0.5, metalness: 0.7 });
  const glass = new THREE.MeshStandardMaterial({ color: 0x1a2a33, roughness: 0.08, metalness: 0.6, transparent: true, opacity: 0.85 });
  return (mats[f] = { body, dark, steel, glass });
}
export const burntMat = new THREE.MeshStandardMaterial({ color: 0x171512, roughness: 0.95, metalness: 0.2 });

function box(w, h, d, mat, x = 0, y = 0, z = 0, parent) { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); b.position.set(x, y, z); b.castShadow = true; b.receiveShadow = true; parent.add(b); return b; }
function cyl(r0, r1, h, mat, parent, seg = 12) { const c = new THREE.Mesh(new THREE.CylinderGeometry(r0, r1, h, seg), mat); c.castShadow = true; parent.add(c); return c; }
// slanted plate: a box whose top face is shifted (glacis, turret cheeks)
function wedge(w, h, d, shift, mat, parent) {
  const g = new THREE.BoxGeometry(w, h, d); const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) if (p.getY(i) > 0) p.setZ(i, p.getZ(i) + shift);
  g.computeVertexNormals();
  const m = new THREE.Mesh(g, mat); m.castShadow = true; m.receiveShadow = true; parent.add(m); return m;
}

export class TankModel {
  constructor(faction = 'ally') {
    const M = matsFor(faction);
    this.faction = faction;
    const root = this.root = new THREE.Group();
    const hull = this.hull = new THREE.Group(); root.add(hull);
    // running gear
    for (const s of [-1, 1]) {
      box(0.68, 0.75, 6.9, M.dark, s * 1.45, 0.48, 0, hull);
      for (let i = 0; i < 6; i++) { const w = cyl(0.37, 0.37, 0.3, M.steel, hull, 14); w.rotation.z = Math.PI / 2; w.position.set(s * 1.48, 0.42, -2.6 + i * 1.04); }
      const sp = cyl(0.3, 0.3, 0.32, M.steel, hull, 10); sp.rotation.z = Math.PI / 2; sp.position.set(s * 1.48, 0.72, -3.35);
      box(0.12, 0.7, 7.0, M.body, s * 1.82, 1.02, 0, hull); // side skirt
    }
    box(3.3, 0.75, 6.6, M.body, 0, 1.05, 0.15, hull);
    const gl = wedge(3.3, 0.75, 1.3, 0.9, M.body, hull); gl.position.set(0, 1.05, -3.6); // sloped glacis
    box(3.6, 0.12, 7.0, M.body, 0, 1.48, 0.05, hull); // deck
    box(2.6, 0.35, 1.2, M.dark, 0, 1.62, 2.7, hull); // engine grille
    for (const s of [-1, 1]) { box(0.35, 0.18, 0.1, M.glass, s * 1.35, 1.35, -3.55, hull); }
    // turret
    const tur = this.turret = new THREE.Group(); tur.position.set(0, 1.55, 0.2); root.add(tur);
    box(3.0, 0.8, 3.4, M.body, 0, 0.4, 0.1, tur);
    const ch = wedge(3.0, 0.8, 1.0, -0.6, M.body, tur); ch.rotation.y = Math.PI; ch.position.set(0, 0.4, -2.05);
    box(2.6, 0.7, 1.4, M.body, 0, 0.38, 2.4, tur); // bustle
    box(2.8, 0.06, 1.6, M.steel, 0, 0.78, 2.4, tur); // basket
    const hatch = cyl(0.42, 0.45, 0.22, M.body, tur, 14); hatch.position.set(0.7, 0.9, 0.6);
    const hatch2 = cyl(0.36, 0.38, 0.16, M.body, tur, 14); hatch2.position.set(-0.7, 0.86, 0.9);
    const sight = box(0.45, 0.35, 0.4, M.body, 0.9, 1.05, -0.2, tur); box(0.36, 0.2, 0.05, M.glass, 0.9, 1.07, -0.42, tur);
    for (const s of [-1, 1]) for (let i = 0; i < 3; i++) { const sm = cyl(0.07, 0.07, 0.3, M.dark, tur, 8); sm.rotation.x = Math.PI / 2 - 0.4; sm.position.set(s * (1.35 - i * 0.12), 0.75, -1.1 - i * 0.1); }
    // roof MG
    const mg = new THREE.Group(); mg.position.set(0.7, 1.05, 0.6); tur.add(mg);
    box(0.12, 0.14, 0.7, M.dark, 0, 0.08, -0.2, mg); const mgb = cyl(0.025, 0.025, 0.7, M.dark, mg, 6); mgb.rotation.x = Math.PI / 2; mgb.position.set(0, 0.1, -0.8);
    // gun (elevation pivot)
    const gun = this.gun = new THREE.Group(); gun.position.set(0, 0.42, -1.55); tur.add(gun);
    box(0.9, 0.55, 0.6, M.body, 0, 0, -0.25, gun); // mantlet
    const barrel = this.barrel = new THREE.Group(); gun.add(barrel);
    const b1 = cyl(0.12, 0.14, 2.6, M.body, barrel, 14); b1.rotation.x = Math.PI / 2; b1.position.z = -1.8;
    const b2 = cyl(0.1, 0.12, 2.8, M.steel, barrel, 14); b2.rotation.x = Math.PI / 2; b2.position.z = -4.4;
    const ev = cyl(0.17, 0.17, 0.5, M.body, barrel, 14); ev.rotation.x = Math.PI / 2; ev.position.z = -3.0; // fume extractor
    const mz = cyl(0.14, 0.14, 0.35, M.dark, barrel, 12); mz.rotation.x = Math.PI / 2; mz.position.z = -5.85;
    const muzzle = this.muzzle = new THREE.Object3D(); muzzle.position.z = -6.1; barrel.add(muzzle);
    const coax = this.coax = new THREE.Object3D(); coax.position.set(0.35, 0.05, -0.8); gun.add(coax);
    this.mats = [];
    root.traverse(o => { if (o.isMesh) { this.mats.push([o, o.material]); o.userData.tank = this; } });
    this.radius = 2.6; this.recoil = 0; this.dead = false;
  }
  burn(on = true) { for (const [o, m] of this.mats) o.material = on ? burntMat : m; }
  update(dt) {
    this.recoil *= Math.exp(-dt * 6);
    this.barrel.position.z = this.recoil * 0.5;
  }
}

export class HeliModel {
  constructor(faction = 'ally', attack = false) {
    const M = matsFor(faction);
    this.faction = faction;
    const root = this.root = new THREE.Group();
    const body = this.body = new THREE.Group(); root.add(body);
    // fuselage
    const fus = new THREE.Mesh(new THREE.CapsuleGeometry(1.05, 3.2, 8, 16), M.body); fus.rotation.x = Math.PI / 2; fus.scale.set(attack ? 0.7 : 1, 1, 1); fus.castShadow = true; body.add(fus);
    const nose = new THREE.Mesh(new THREE.SphereGeometry(1.0, 16, 12, 0, Math.PI * 2, 0, Math.PI / 2), M.glass); nose.rotation.x = -Math.PI / 2 + 0.25; nose.position.set(0, 0.3, -2.1); nose.scale.set(attack ? 0.65 : 0.95, 0.85, 1.05); body.add(nose);
    box(attack ? 1.2 : 1.9, 0.5, 2.2, M.body, 0, 1.0, 0.2, body); // engine fairing
    const ex = cyl(0.18, 0.2, 0.5, M.dark, body, 10); ex.rotation.x = Math.PI / 2; ex.position.set(0, 1.0, 1.5);
    // tail
    const boom = cyl(0.22, 0.42, 5.2, M.body, body, 12); boom.rotation.x = Math.PI / 2; boom.position.set(0, 0.55, 4.6);
    const fin = wedge(0.12, 1.5, 0.9, -0.5, M.body, body); fin.position.set(0, 1.25, 7.0);
    box(2.0, 0.08, 0.55, M.body, 0, 0.6, 6.4, body); // stabilizer
    const tr = this.tailRotor = new THREE.Group(); tr.position.set(0.18, 1.45, 7.05); body.add(tr);
    for (let i = 0; i < 4; i++) { const b = box(0.04, 1.1, 0.12, M.dark, 0, 0, 0, tr); b.rotation.x = i * Math.PI / 2; b.position.set(0, 0, 0); b.geometry.translate(0, 0.5, 0); }
    // main rotor
    const mast = cyl(0.12, 0.12, 0.6, M.steel, body, 8); mast.position.set(0, 1.5, -0.2);
    const rotor = this.rotor = new THREE.Group(); rotor.position.set(0, 1.85, -0.2); body.add(rotor);
    cyl(0.28, 0.28, 0.18, M.steel, rotor, 10);
    for (let i = 0; i < 4; i++) { const b = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.05, 6.4), M.dark); b.geometry.translate(0, 0, 3.2); b.rotation.y = i * Math.PI / 2; b.castShadow = true; rotor.add(b); }
    const disc = this.disc = new THREE.Mesh(new THREE.CircleGeometry(6.4, 32), new THREE.MeshBasicMaterial({ color: 0x111111, transparent: true, opacity: 0.18, depthWrite: false, side: THREE.DoubleSide })); disc.rotation.x = -Math.PI / 2; disc.raycast = () => {}; rotor.add(disc);
    // stub wings + weapons
    const wing = box(attack ? 3.6 : 3.2, 0.1, 0.7, M.body, 0, 0.1, 0.3, body);
    this.pods = [];
    for (const s of [-1, 1]) {
      const pod = cyl(0.2, 0.2, 1.2, M.dark, body, 10); pod.rotation.x = Math.PI / 2; pod.position.set(s * (attack ? 1.6 : 1.45), -0.2, 0.2);
      const o = new THREE.Object3D(); o.position.set(s * (attack ? 1.6 : 1.45), -0.2, -0.5); body.add(o); this.pods.push(o);
    }
    const gun = this.gunMount = new THREE.Group(); gun.position.set(0, -0.75, -1.8); body.add(gun);
    box(0.25, 0.25, 0.4, M.dark, 0, 0, 0, gun);
    for (let i = 0; i < 3; i++) { const bb = cyl(0.03, 0.03, 1.0, M.steel, gun, 6); bb.rotation.x = Math.PI / 2; bb.position.set((i - 1) * 0.06, 0, -0.65); }
    const gm = this.gunMuzzle = new THREE.Object3D(); gm.position.set(0, 0, -1.2); gun.add(gm);
    // skids
    for (const s of [-1, 1]) {
      const sk = cyl(0.05, 0.05, 3.6, M.dark, body, 6); sk.rotation.x = Math.PI / 2; sk.position.set(s * 0.95, -1.35, -0.2);
      for (const z of [-1, 0.8]) { const st = cyl(0.04, 0.04, 0.6, M.dark, body, 6); st.position.set(s * 0.85, -1.08, z); st.rotation.z = s * 0.35; }
    }
    this.mats = [];
    root.traverse(o => { if (o.isMesh) { if (o !== disc) this.mats.push([o, o.material]); o.userData.heli = this; } });
    this.radius = 3.5; this.dead = false;
  }
  burn(on = true) { for (const [o, m] of this.mats) o.material = on ? burntMat : m; }
  update(dt, spin = 1) {
    this.rotor.rotation.y += dt * 28 * spin;
    this.tailRotor.rotation.x += dt * 40 * spin;
    this.disc.visible = spin > 0.5;
  }
}

// twin-barrel anti-aircraft gun on a sandbagged pad
export class AAModel {
  constructor() {
    const M = matsFor('enemy');
    const root = this.root = new THREE.Group();
    const sb = new THREE.MeshStandardMaterial({ color: 0x8a7b5a, roughness: 1 });
    for (let i = 0; i < 10; i++) { const a = i / 10 * Math.PI * 2; const b = box(1.1, 0.45, 0.55, sb, Math.cos(a) * 2.3, 0.23, Math.sin(a) * 2.3, root); b.rotation.y = -a + Math.PI / 2; }
    const base = cyl(1.0, 1.2, 0.5, M.body, root, 14); base.position.y = 0.25;
    const tur = this.turret = new THREE.Group(); tur.position.y = 0.6; root.add(tur);
    box(1.4, 0.7, 1.2, M.body, 0, 0.35, 0, tur);
    box(0.08, 0.6, 0.6, M.steel, 0.75, 0.6, 0, tur); box(0.08, 0.6, 0.6, M.steel, -0.75, 0.6, 0, tur);
    const gun = this.gun = new THREE.Group(); gun.position.set(0, 0.75, -0.2); tur.add(gun);
    this.muzzles = [];
    for (const s of [-1, 1]) {
      const b = cyl(0.06, 0.07, 2.6, M.dark, gun, 8); b.rotation.x = Math.PI / 2; b.position.set(s * 0.32, 0, -1.3);
      const mz = new THREE.Object3D(); mz.position.set(s * 0.32, 0, -2.65); gun.add(mz); this.muzzles.push(mz);
    }
    box(0.5, 0.4, 0.8, M.body, 0, 0, 0.1, gun);
    this.mats = [];
    root.traverse(o => { if (o.isMesh) { this.mats.push([o, o.material]); o.userData.aa = this; } });
    this.radius = 2.4;
  }
  burn(on = true) { for (const [o, m] of this.mats) o.material = on ? burntMat : m; }
}

// fighter jet (generic single-seat multirole). Forward is -Z.
const jetMats = {};
function jetMatsFor(f) {
  if (jetMats[f]) return jetMats[f];
  const body = new THREE.MeshStandardMaterial({ color: f === 'ally' ? 0x7d8790 : 0x8c8470, roughness: 0.55, metalness: 0.35, map: camoTexture(f === 'ally' ? ['#8a949c', '#79838c', '#9aa4ab'] : ['#9c9078', '#857a63', '#a99d84'], f === 'ally' ? 11 : 13) });
  const dark = new THREE.MeshStandardMaterial({ color: 0x2a2d30, roughness: 0.6, metalness: 0.5 });
  const glass = new THREE.MeshStandardMaterial({ color: 0x3a2a10, roughness: 0.05, metalness: 0.9, transparent: true, opacity: 0.9 });
  const mark = new THREE.MeshStandardMaterial({ color: f === 'ally' ? 0x2b4a7a : 0x6a2a22, roughness: 0.5 });
  return (jetMats[f] = { body, dark, glass, mark });
}
function flatShape(pts, thick, mat, parent) {
  const sh = new THREE.Shape(pts.map(([x, z]) => new THREE.Vector2(x, z)));
  const g = new THREE.ExtrudeGeometry(sh, { depth: thick, bevelEnabled: false });
  g.rotateX(Math.PI / 2); g.translate(0, thick / 2, 0);
  const m = new THREE.Mesh(g, mat); m.castShadow = true; parent.add(m); return m;
}
export class JetModel {
  constructor(faction = 'ally') {
    const M = jetMatsFor(faction);
    this.faction = faction;
    const root = this.root = new THREE.Group();
    const body = this.body = new THREE.Group(); root.add(body);
    const fus = cyl(0.62, 0.72, 9.5, M.body, body, 16); fus.rotation.x = Math.PI / 2; fus.position.z = 0.4;
    const nose = new THREE.Mesh(new THREE.ConeGeometry(0.62, 3.6, 16), M.body); nose.rotation.x = -Math.PI / 2; nose.position.z = -6.15; nose.castShadow = true; body.add(nose);
    const tip = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.8, 10), M.dark); tip.rotation.x = -Math.PI / 2; tip.position.z = -8.1; body.add(tip);
    const can = new THREE.Mesh(new THREE.SphereGeometry(0.55, 16, 10), M.glass); can.scale.set(0.85, 0.75, 2.6); can.position.set(0, 0.55, -3.2); body.add(can);
    const spine = box(0.7, 0.35, 5.5, M.body, 0, 0.55, 1.2, body);
    // intakes
    for (const s of [-1, 1]) { box(0.45, 0.7, 2.6, M.body, s * 0.75, -0.15, -0.6, body); box(0.36, 0.55, 0.05, M.dark, s * 0.75, -0.15, -1.92, body); }
    // wings (swept), tailplanes, fin
    for (const s of [-1, 1]) {
      flatShape([[0, -1.2], [s * 5.2, 2.2], [s * 5.2, 3.0], [0, 3.2]], 0.12, M.body, body).position.set(s * 0.4, -0.1, 0);
      flatShape([[0, 4.2], [s * 2.6, 5.6], [s * 2.6, 6.1], [0, 6.1]], 0.08, M.body, body).position.set(s * 0.4, 0, 0);
      const mis = cyl(0.09, 0.09, 2.4, M.dark, body, 8); mis.rotation.x = Math.PI / 2; mis.position.set(s * 3.1, -0.3, 1.6);
      const mis2 = cyl(0.09, 0.09, 2.4, M.dark, body, 8); mis2.rotation.x = Math.PI / 2; mis2.position.set(s * 4.9, -0.05, 2.4);
    }
    const fin = flatShape([[0, 2.6], [0, 6.0], [-3.0, 6.2], [-3.0, 5.2]], 0.1, M.body, body);
    fin.rotation.z = -Math.PI / 2; fin.position.set(0.05, 0.55, 0);
    box(0.06, 0.5, 0.8, M.mark, 0, 2.6, 5.6, body); // fin flash
    for (const s of [-1, 1]) { const rd = cyl(0.32, 0.32, 0.03, M.mark, body, 16); rd.rotation.z = Math.PI / 2; rd.position.set(s * 0.72, 0.1, 1.5); }
    const noz = cyl(0.55, 0.5, 0.9, M.dark, body, 16); noz.rotation.x = Math.PI / 2; noz.position.z = 5.5;
    // afterburner glow
    const glow = this.glow = new THREE.Mesh(new THREE.ConeGeometry(0.45, 3.2, 14, 1, true), new THREE.MeshBasicMaterial({ color: 0xffa050, transparent: true, opacity: 0.75, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
    glow.rotation.x = -Math.PI / 2; glow.position.z = 7.5; glow.raycast = () => {}; body.add(glow);
    this.gun = new THREE.Object3D(); this.gun.position.set(0.7, 0.2, -4.5); body.add(this.gun);
    this.rails = [new THREE.Object3D(), new THREE.Object3D()]; this.rails[0].position.set(-3.1, -0.4, 0.4); this.rails[1].position.set(3.1, -0.4, 0.4); body.add(...this.rails);
    this.mats = [];
    root.traverse(o => { if (o.isMesh) { if (o !== glow) this.mats.push([o, o.material]); o.userData.jet = this; } });
    this.radius = 6; this.dead = false;
  }
  burn(on = true) { for (const [o, m] of this.mats) o.material = on ? burntMat : m; this.glow.visible = !on; }
  update(dt, thrust = 0.6) { this.glow.scale.set(1, 0.5 + thrust * 0.9 + Math.random() * 0.15, 1); this.glow.material.opacity = 0.35 + thrust * 0.5; }
}
