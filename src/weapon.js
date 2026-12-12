// Procedural high-detail AK-pattern rifle (wood furniture, curved magazine).
// Local frame: barrel points to -Z, sight line lies on y = 0 (so ADS lines up with screen centre).
import * as THREE from 'three';
import { woodTexture, steelTexture, grimeTexture } from './textures.js';

let MATS = null;
export function weaponMaterials() {
  if (MATS) return MATS;
  const wood = woodTexture(3);
  wood.repeat.set(3.2, 5);
  const woodRough = grimeTexture(4, 256, 0.25, 0.55, 20);
  const steel = steelTexture(5);
  steel.repeat.set(4, 4);
  const steelRough = grimeTexture(6, 256, 0.3, 0.6, 18);
  steelRough.repeat.set(4, 4);
  MATS = {
    wood: new THREE.MeshPhysicalMaterial({ map: wood, roughness: 0.42, roughnessMap: woodRough, clearcoat: 0.55, clearcoatRoughness: 0.3, color: 0xffffff }),
    steel: new THREE.MeshStandardMaterial({ map: steel, color: 0xffffff, metalness: 0.82, roughness: 0.5, roughnessMap: steelRough }),
    darkSteel: new THREE.MeshStandardMaterial({ color: 0x1b1c1f, metalness: 0.75, roughness: 0.38, roughnessMap: steelRough }),
    polymer: new THREE.MeshStandardMaterial({ color: 0x151515, metalness: 0.05, roughness: 0.62 }),
    brass: new THREE.MeshStandardMaterial({ color: 0xc8a050, metalness: 1, roughness: 0.28 }),
    rubber: new THREE.MeshStandardMaterial({ color: 0x0d0d0d, roughness: 0.85 }),
  };
  return MATS;
}

// side-profile shape (x = forward, y = up) extruded across width (world X), barrel to -Z
function sideExtrude(pts, width, mat, bevel = 0.0025, holes = []) {
  const s = new THREE.Shape(pts.map(p => new THREE.Vector2(p[0], p[1])));
  for (const h of holes) s.holes.push(new THREE.Path(h.map(p => new THREE.Vector2(p[0], p[1]))));
  const g = new THREE.ExtrudeGeometry(s, {
    depth: width - bevel * 2, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel,
    bevelSegments: 3, curveSegments: 16,
  });
  g.translate(0, 0, -(width - bevel * 2) / 2);
  g.rotateY(Math.PI / 2); // shape x -> world -z ; extrude z -> world x
  g.computeVertexNormals();
  const m = new THREE.Mesh(g, mat);
  m.castShadow = true; m.receiveShadow = true;
  return m;
}

// cross-section (x = right, y = up) extruded along the barrel axis from z0 to z1 (z0 > z1)
function axialExtrude(pts, z0, z1, mat, bevel = 0.0015) {
  const s = new THREE.Shape(pts.map(p => new THREE.Vector2(p[0], p[1])));
  const len = z0 - z1;
  const g = new THREE.ExtrudeGeometry(s, { depth: len - bevel * 2, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 2, curveSegments: 18 });
  g.translate(0, 0, z1 + bevel);
  const m = new THREE.Mesh(g, mat);
  m.castShadow = true; m.receiveShadow = true;
  return m;
}

function cyl(r1, r2, len, mat, seg = 24) {
  const g = new THREE.CylinderGeometry(r1, r2, len, seg);
  g.rotateX(Math.PI / 2);
  const m = new THREE.Mesh(g, mat);
  m.castShadow = true; m.receiveShadow = true;
  return m;
}
function box(w, h, d, mat) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.castShadow = true; m.receiveShadow = true;
  return m;
}
function arcPts(cx, cy, r, a0, a1, n = 20) {
  const out = [];
  for (let i = 0; i <= n; i++) { const a = a0 + (a1 - a0) * i / n; out.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]); }
  return out;
}
function roundedRect(w, h, r, cx = 0, cy = 0) {
  const pts = [];
  const add = (x, y, a0) => { for (let i = 0; i <= 6; i++) { const a = a0 + i / 6 * Math.PI / 2; pts.push([cx + x + Math.cos(a) * r, cy + y + Math.sin(a) * r]); } };
  add(w / 2 - r, h / 2 - r, 0); add(-w / 2 + r, h / 2 - r, Math.PI / 2); add(-w / 2 + r, -h / 2 + r, Math.PI); add(w / 2 - r, -h / 2 + r, Math.PI * 1.5);
  return pts;
}

export function buildRifle() {
  const M = weaponMaterials();
  const gun = new THREE.Group();
  gun.name = 'rifle';
  const W = 0.046; // receiver width

  // ---- Receiver (stamped sheet steel) ----
  const recv = sideExtrude([
    [-0.262, -0.050], [-0.262, -0.088], [-0.215, -0.112], [-0.05, -0.112], [-0.045, -0.104],
    [0.005, -0.104], [0.06, -0.100], [0.06, -0.044], [-0.245, -0.044],
  ], W, M.steel, 0.002);
  gun.add(recv);
  // stamped dimple above magazine well & side rails
  for (const sx of [-1, 1]) {
    const d = box(0.003, 0.012, 0.03, M.darkSteel); d.position.set(sx * (W / 2), -0.07, -0.025); gun.add(d);
    const rail = box(0.002, 0.003, 0.29, M.darkSteel); rail.position.set(sx * (W / 2 + 0.0005), -0.047, 0.10); gun.add(rail);
    // rivets
    for (const [z, y] of [[0.04, -0.095], [0.02, -0.095], [-0.035, -0.06], [-0.035, -0.09], [0.21, -0.098], [0.235, -0.098], [0.18, -0.06]]) {
      const r = cyl(0.0028, 0.0028, 0.003, M.darkSteel, 10); r.rotation.y = Math.PI / 2; r.position.set(sx * (W / 2 + 0.001), y, z); gun.add(r);
    }
  }
  // dust cover (rounded top) with ribs at the rear
  const dc = axialExtrude([[-0.023, 0], ...arcPts(0, 0.0, 0.023, 0, Math.PI, 18).reverse().map(([x, y]) => [x, y * 0.6]), [0.023, 0]].reverse(), 0.245, -0.045, M.steel, 0.001);
  dc.position.y = -0.045; gun.add(dc);
  for (let i = 0; i < 4; i++) {
    const rib = new THREE.Mesh(new THREE.TorusGeometry(0.0225, 0.0012, 6, 20, Math.PI), M.darkSteel);
    rib.scale.y = 0.6; rib.position.set(0, -0.045, 0.21 - i * 0.012); gun.add(rib);
  }
  // rear-sight block, leaf and notch (top at y = 0)
  const rsb = sideExtrude([[0.06, -0.044], [0.06, -0.02], [0.10, -0.012], [0.105, -0.044]], 0.03, M.steel, 0.0015);
  gun.add(rsb);
  const leaf = box(0.026, 0.003, 0.07, M.darkSteel); leaf.position.set(0, -0.008, 0.0); leaf.rotation.x = -0.1; gun.add(leaf);
  for (const sx of [-1, 1]) { const ear = box(0.004, 0.008, 0.005, M.darkSteel); ear.position.set(sx * 0.0068, -0.004, 0.03); gun.add(ear); }
  const slider = box(0.022, 0.005, 0.012, M.darkSteel); slider.position.set(0, -0.015, -0.01); gun.add(slider);

  // charging handle (right side) & bolt carrier
  const carrier = box(0.006, 0.014, 0.22, M.darkSteel); carrier.position.set(W / 2 + 0.002, -0.055, 0.06); gun.add(carrier);
  const ch = cyl(0.0045, 0.006, 0.028, M.darkSteel, 12); ch.rotation.y = Math.PI / 2; ch.rotation.x = 0; ch.position.set(W / 2 + 0.016, -0.055, -0.0); gun.add(ch);
  const chk = new THREE.Mesh(new THREE.SphereGeometry(0.0065, 12, 10), M.darkSteel); chk.position.set(W / 2 + 0.03, -0.055, 0.0); gun.add(chk);
  gun.userData.chargingHandle = ch;
  // ejection port shadow
  const port = box(0.002, 0.016, 0.07, new THREE.MeshStandardMaterial({ color: 0x050505, roughness: 1 })); port.position.set(W / 2 + 0.0005, -0.066, 0.07); gun.add(port);
  // selector lever
  const sel = sideExtrude([[-0.22, -0.054], [-0.06, -0.062], [-0.055, -0.072], [-0.07, -0.075], [-0.22, -0.064]], 0.003, M.steel, 0.0005);
  sel.position.x = W / 2 + 0.004; gun.add(sel);

  // ---- Trigger group ----
  const tg = new THREE.Mesh(new THREE.TorusGeometry(0.028, 0.0028, 8, 24, Math.PI), M.steel);
  tg.rotation.y = Math.PI / 2; tg.rotation.x = Math.PI; tg.position.set(0, -0.112, 0.115); tg.scale.set(1, 1.0, 1.5); gun.add(tg);
  const trig = new THREE.Mesh(new THREE.TorusGeometry(0.016, 0.0028, 6, 12, Math.PI / 2), M.darkSteel);
  trig.rotation.y = Math.PI / 2; trig.position.set(0, -0.11, 0.098); gun.add(trig);
  gun.userData.trigger = trig;
  const magRelease = box(0.012, 0.012, 0.006, M.steel); magRelease.position.set(0, -0.118, 0.07); gun.add(magRelease);

  // ---- Pistol grip (wood) ----
  const grip = sideExtrude([[-0.150, -0.106], [-0.210, -0.108], [-0.218, -0.12], [-0.258, -0.218], [-0.250, -0.226], [-0.206, -0.228], [-0.190, -0.200], [-0.172, -0.15], [-0.152, -0.120]], 0.034, M.wood, 0.005);
  gun.add(grip);

  // ---- Stock (wood) with steel buttplate ----
  const stock = sideExtrude([
    [-0.258, -0.052], [-0.30, -0.060], [-0.55, -0.090], [-0.555, -0.090], [-0.555, -0.212], [-0.55, -0.214],
    [-0.40, -0.165], [-0.33, -0.130], [-0.30, -0.112], [-0.262, -0.100],
  ], 0.040, M.wood, 0.005);
  gun.add(stock);
  const butt = sideExtrude([[-0.553, -0.088], [-0.562, -0.088], [-0.562, -0.216], [-0.553, -0.216]], 0.044, M.steel, 0.002);
  gun.add(butt);
  const swR = new THREE.Mesh(new THREE.TorusGeometry(0.008, 0.0015, 6, 14), M.steel); swR.position.set(-0.015, -0.12, 0.35); swR.rotation.y = Math.PI / 2; gun.add(swR);

  // ---- Barrel, gas system ----
  const barrelY = -0.062;
  const trunnion = box(0.042, 0.04, 0.05, M.steel); trunnion.position.set(0, -0.07, -0.08); gun.add(trunnion);
  const barrel = cyl(0.0105, 0.0095, 0.5, M.darkSteel, 28); barrel.position.set(0, barrelY, -0.33); gun.add(barrel);
  // lower handguard (wood) with the long finger groove + vent slots
  const lhg = sideExtrude([[0.105, -0.048], [0.36, -0.048], [0.37, -0.060], [0.36, -0.104], [0.13, -0.106], [0.105, -0.095]], 0.050, M.wood, 0.006);
  gun.add(lhg);
  const dark = new THREE.MeshStandardMaterial({ color: 0x1a0d06, roughness: 0.9 });
  for (const sx of [-1, 1]) {
    const groove = new THREE.Mesh(new THREE.CapsuleGeometry(0.0045, 0.18, 4, 10), dark);
    groove.rotation.x = Math.PI / 2; groove.position.set(sx * 0.0255, -0.076, -0.235); groove.scale.set(0.4, 1, 1); gun.add(groove);
    for (let i = 0; i < 3; i++) {
      const v = new THREE.Mesh(new THREE.CapsuleGeometry(0.0035, 0.018, 4, 8), dark);
      v.rotation.x = Math.PI / 2; v.position.set(sx * 0.0262, -0.062, -0.17 - i * 0.05); v.scale.set(0.4, 1, 1); gun.add(v);
    }
  }
  // handguard retainers (steel bands)
  for (const z of [-0.10, -0.37]) { const band = box(0.054, 0.062, 0.012, M.steel); band.position.set(0, -0.077, z); gun.add(band); }
  // gas tube + upper handguard (wood over steel)
  const gasTube = cyl(0.0085, 0.0085, 0.27, M.steel, 20); gasTube.position.set(0, -0.032, -0.25); gun.add(gasTube);
  const uhg = axialExtrude(roundedRect(0.040, 0.028, 0.012), -0.11, -0.30, M.wood, 0.003); uhg.position.y = -0.033; gun.add(uhg);
  const gasBlock = sideExtrude([[0.375, -0.07], [0.375, -0.02], [0.41, -0.022], [0.42, -0.05], [0.41, -0.075]], 0.026, M.steel, 0.002);
  gun.add(gasBlock);
  const swF = new THREE.Mesh(new THREE.TorusGeometry(0.008, 0.0018, 6, 14), M.steel); swF.position.set(-0.016, -0.075, -0.40); swF.rotation.y = Math.PI / 2; gun.add(swF);
  // cleaning rod
  const rod = cyl(0.0028, 0.0028, 0.42, M.steel, 10); rod.position.set(0, -0.083, -0.40); gun.add(rod);
  // front sight block with hooded post – top at y = 0
  const fsb = sideExtrude([[0.535, -0.075], [0.535, -0.052], [0.545, -0.022], [0.565, -0.022], [0.575, -0.052], [0.575, -0.075]], 0.026, M.steel, 0.002);
  gun.add(fsb);
  for (const sx of [-1, 1]) { const ear = box(0.003, 0.026, 0.012, M.steel); ear.position.set(sx * 0.0095, -0.012, -0.555); gun.add(ear); }
  const post = cyl(0.0012, 0.0012, 0.022, M.darkSteel, 8); post.rotation.x = 0; post.position.set(0, -0.011, -0.555); gun.add(post);
  const muzzleNut = cyl(0.0125, 0.012, 0.03, M.steel, 20); muzzleNut.position.set(0, barrelY, -0.595); gun.add(muzzleNut);
  const muzzleRing = cyl(0.009, 0.0085, 0.012, M.darkSteel, 20); muzzleRing.position.set(0, barrelY, -0.616); gun.add(muzzleRing);
  const bore = cyl(0.0045, 0.0045, 0.003, new THREE.MeshBasicMaterial({ color: 0x000000 }), 12); bore.position.set(0, barrelY, -0.6225); gun.add(bore);

  const muzzle = new THREE.Object3D(); muzzle.position.set(0, barrelY, -0.64); gun.add(muzzle);
  gun.userData.muzzle = muzzle;
  const ejector = new THREE.Object3D(); ejector.position.set(W / 2 + 0.01, -0.062, 0.07); gun.add(ejector);
  gun.userData.ejector = ejector;

  // ---- Curved magazine ----
  const mag = buildMagazine();
  mag.position.set(0, 0, 0);
  gun.add(mag);
  gun.userData.mag = mag;

  gun.traverse(o => { if (o.isMesh) o.castShadow = true; });
  return gun;
}

export function buildMagazine() {
  const M = weaponMaterials();
  const mag = new THREE.Group();
  const C = [0.31, -0.10], r0 = 0.307, r1 = 0.372, a1 = 0.6;
  const outer = arcPts(C[0], C[1], r1, Math.PI, Math.PI + a1, 24);
  const inner = arcPts(C[0], C[1], r0, Math.PI + a1, Math.PI, 24);
  const body = sideExtrude([...outer, ...inner], 0.026, M.polymer, 0.0025);
  mag.add(body);
  // ribs
  for (let i = 1; i <= 4; i++) {
    const a = Math.PI + a1 * (i / 5.2);
    const rib = sideExtrude([[C[0] + Math.cos(a) * (r0 - 0.002), C[1] + Math.sin(a) * (r0 - 0.002)], [C[0] + Math.cos(a) * (r1 + 0.002), C[1] + Math.sin(a) * (r1 + 0.002)],
      [C[0] + Math.cos(a + 0.012) * (r1 + 0.002), C[1] + Math.sin(a + 0.012) * (r1 + 0.002)], [C[0] + Math.cos(a + 0.012) * (r0 - 0.002), C[1] + Math.sin(a + 0.012) * (r0 - 0.002)]], 0.029, M.polymer, 0.0008);
    mag.add(rib);
  }
  // floor plate
  const a = Math.PI + a1;
  const fp = sideExtrude([[C[0] + Math.cos(a) * (r0 - 0.004), C[1] + Math.sin(a) * (r0 - 0.004)], [C[0] + Math.cos(a) * (r1 + 0.004), C[1] + Math.sin(a) * (r1 + 0.004)],
    [C[0] + Math.cos(a + 0.03) * (r1 + 0.004), C[1] + Math.sin(a + 0.03) * (r1 + 0.004)], [C[0] + Math.cos(a + 0.03) * (r0 - 0.004), C[1] + Math.sin(a + 0.03) * (r0 - 0.004)]], 0.03, M.polymer, 0.001);
  mag.add(fp);
  // visible top cartridge
  const round = cyl(0.005, 0.005, 0.035, M.brass, 10); round.position.set(0, -0.098, 0.03); mag.add(round);
  const tip = new THREE.Mesh(new THREE.ConeGeometry(0.004, 0.012, 10), new THREE.MeshStandardMaterial({ color: 0xb87333, metalness: 1, roughness: 0.3 })); tip.rotation.x = -Math.PI / 2; tip.position.set(0, -0.098, 0.007); mag.add(tip);
  return mag;
}

// ----- First-person arms gripping the rifle -----
function limb(a, b, r0, r1, mat) {
  const dir = new THREE.Vector3().subVectors(b, a);
  const len = dir.length();
  const g = new THREE.CylinderGeometry(r1, r0, len, 18, 1);
  const m = new THREE.Mesh(g, mat);
  m.position.copy(a).addScaledVector(dir, 0.5);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  return m;
}

function finger(parent, base, segs, r, mat, curl) {
  // chain of capsules, each rotated by curl
  let pivot = new THREE.Group(); pivot.position.copy(base); parent.add(pivot);
  for (let i = 0; i < segs.length; i++) {
    const L = segs[i];
    const c = new THREE.Mesh(new THREE.CapsuleGeometry(r * (1 - i * 0.08), L, 4, 10), mat);
    c.position.y = -L / 2; pivot.add(c);
    const next = new THREE.Group(); next.position.y = -L; next.rotation.x = curl[i] || 0; pivot.add(next);
    pivot.rotation.x = i === 0 ? (curl.base || 0) : pivot.rotation.x;
    pivot = next;
  }
}

export function buildHand(skin, { curl = [1.2, 1.1, 0.9], base = 0.4, thumb = 0.6, left = false } = {}) {
  const hand = new THREE.Group();
  const palm = new THREE.Mesh(new THREE.CapsuleGeometry(0.03, 0.035, 6, 14), skin);
  palm.scale.set(1.15, 1, 0.48); palm.position.y = -0.03; hand.add(palm);
  const lens = [[0.025, 0.02, 0.018], [0.028, 0.022, 0.019], [0.026, 0.021, 0.018], [0.02, 0.017, 0.015]];
  for (let i = 0; i < 4; i++) {
    const x = (-0.024 + i * 0.016) * (left ? -1 : 1);
    const f = new THREE.Group(); f.position.set(x, -0.065, 0.0); f.rotation.x = base; hand.add(f);
    finger(f, new THREE.Vector3(), lens[i], 0.0082 - i * 0.0004, skin, curl);
  }
  const t = new THREE.Group(); t.position.set(0.032 * (left ? -1 : 1), -0.03, 0.01); t.rotation.set(thumb, 0, (left ? 1 : -1) * 0.9); hand.add(t);
  finger(t, new THREE.Vector3(), [0.024, 0.02], 0.0095, skin, [0.4, 0.3]);
  hand.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  return hand;
}

export function buildViewmodelArms(sleeveMat) {
  const arms = new THREE.Group();
  const glove = new THREE.MeshStandardMaterial({ color: 0x2a2b25, roughness: 0.78, metalness: 0.0 });
  const knuckle = new THREE.MeshStandardMaterial({ color: 0x1c1d19, roughness: 0.6 });
  // ---- left (support) hand cupping the lower handguard ----
  const L = new THREE.Group(); L.position.set(0, -0.077, -0.235); arms.add(L); // handguard axis
  const palm = new THREE.Mesh(new THREE.CapsuleGeometry(0.03, 0.05, 6, 14), glove);
  palm.rotation.x = Math.PI / 2; palm.scale.set(1.25, 1, 0.5); palm.position.set(0.004, -0.042, 0.012); L.add(palm);
  // fingers wrap up the left side of the handguard
  for (let i = 0; i < 4; i++) {
    const r = 0.036, z = -0.028 + i * 0.019;
    const f = new THREE.Mesh(new THREE.TorusGeometry(r, 0.0085 - i * 0.0004, 8, 16, 1.55 - i * 0.06), glove);
    f.position.z = z; f.rotation.z = Math.PI * 0.92; L.add(f);
    const tip = new THREE.Mesh(new THREE.SphereGeometry(0.0085, 10, 8), knuckle);
    const a = Math.PI * 0.92 + 1.55 - i * 0.06; tip.position.set(Math.cos(a) * r, Math.sin(a) * r, z); L.add(tip);
  }
  // thumb along the right side
  const th = new THREE.Mesh(new THREE.TorusGeometry(0.036, 0.0095, 8, 14, 1.1), glove);
  th.rotation.z = -Math.PI * 0.42; th.position.z = 0.028; L.add(th);
  // wrist & forearm going back/down/left out of frame
  const lWrist = new THREE.Vector3(0.0, -0.13, -0.215);
  const lElbow = new THREE.Vector3(-0.17, -0.36, 0.12);
  arms.add(limb(lWrist, lElbow, 0.034, 0.05, glove));
  const cuffStart = lWrist.clone().lerp(lElbow, 0.22);
  arms.add(limb(cuffStart, lElbow.clone().add(new THREE.Vector3(-0.04, -0.06, 0.1)), 0.056, 0.07, sleeveMat));
  const cuff = new THREE.Mesh(new THREE.TorusGeometry(0.052, 0.01, 8, 18), sleeveMat);
  cuff.position.copy(cuffStart); cuff.lookAt(lElbow.clone().add(arms.position)); arms.add(cuff);
  // ---- right hand on the pistol grip ----
  const R = new THREE.Group(); R.position.set(0, -0.16, 0.205); R.rotation.x = -0.42; arms.add(R);
  for (let i = 0; i < 4; i++) {
    const f = new THREE.Mesh(new THREE.TorusGeometry(0.026, 0.0088, 8, 14, Math.PI * 1.3), glove);
    f.rotation.x = Math.PI / 2; f.rotation.z = -Math.PI * 0.15; f.position.y = 0.028 - i * 0.019; R.add(f);
  }
  const rPalm = new THREE.Mesh(new THREE.CapsuleGeometry(0.03, 0.05, 6, 12), glove); rPalm.scale.set(0.55, 1, 1.1); rPalm.position.set(0.028, -0.005, 0.018); R.add(rPalm);
  const rThumb = new THREE.Mesh(new THREE.CapsuleGeometry(0.009, 0.04, 4, 8), glove); rThumb.position.set(-0.022, 0.05, -0.0); rThumb.rotation.set(0.9, 0, 0.3); R.add(rThumb);
  const index = new THREE.Mesh(new THREE.CapsuleGeometry(0.0082, 0.035, 4, 8), glove); index.position.set(0.0, 0.058, -0.052); index.rotation.x = 1.25; R.add(index);
  const rWrist = new THREE.Vector3(0.03, -0.21, 0.25);
  const rElbow = new THREE.Vector3(0.2, -0.36, 0.48);
  arms.add(limb(rWrist, rElbow, 0.036, 0.05, glove));
  arms.add(limb(rWrist.clone().lerp(rElbow, 0.25), rElbow.clone().add(new THREE.Vector3(0.05, -0.05, 0.1)), 0.058, 0.07, sleeveMat));
  arms.traverse(o => { if (o.isMesh) { o.castShadow = false; o.receiveShadow = false; } });
  return arms;
}

// ejected shell casing
export function buildCasing() {
  const M = weaponMaterials();
  const c = cyl(0.0052, 0.0058, 0.039, M.brass, 10);
  c.castShadow = false;
  return c;
}

// Third-person copy of a rifle with its ~75 part meshes merged into one mesh per material.
// Same local coordinates, so holdRifleHands' grip points still fit. Keeps userData.muzzle.
export function buildRifleLite() {
  const src = buildRifle();
  const out = mergeByMaterial(src); out.name = 'rifle-lite';
  const inv = new THREE.Matrix4().copy(src.matrixWorld).invert();
  const muzzle = new THREE.Object3D();
  muzzle.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, src.userData.muzzle.matrixWorld));
  out.add(muzzle); out.userData.muzzle = muzzle;
  return out;
}
// Bake a static group of meshes into one mesh per material (fewer draw calls). Local coordinates are kept.
export function mergeByMaterial(src) {
  src.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(src.matrixWorld).invert();
  const groups = new Map();
  src.traverse(o => {
    if (!o.isMesh || !o.visible) return;
    let g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
    g.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld));
    if (!g.attributes.normal) g.computeVertexNormals();
    if (!groups.has(o.material)) groups.set(o.material, []);
    groups.get(o.material).push(g);
  });
  const out = new THREE.Group();
  for (const [mat, list] of groups) {
    const n = list.reduce((s, g) => s + g.attributes.position.count, 0);
    const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), uv = new Float32Array(n * 2);
    let k = 0;
    for (const g of list) {
      const c = g.attributes.position.count;
      pos.set(g.attributes.position.array, k * 3); nor.set(g.attributes.normal.array, k * 3);
      if (g.attributes.uv) uv.set(g.attributes.uv.array.subarray(0, c * 2), k * 2);
      k += c; g.dispose();
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geo.computeBoundingSphere();
    const m = new THREE.Mesh(geo, mat); m.castShadow = true; m.receiveShadow = true; out.add(m);
  }
  out.position.copy(src.position); out.quaternion.copy(src.quaternion); out.scale.copy(src.scale);
  return out;
}
