// Military base environment: morning sky, barracks, flag, shooting range.
import * as THREE from 'three';
import { SkyMesh } from 'three/addons/SkyMesh.js';
import {
  groundTexture, concreteTexture, sandbagTexture, grassBladeTexture, flagTexture, textLabel,
  targetTexture, grimeTexture, rng, envTexture,
} from './textures.js';

export const LAYOUT = {
  spawn: new THREE.Vector3(0, 0, 9),
  sergeant: new THREE.Vector3(4.5, 0, -5.5),
  firingPoint: new THREE.Vector3(0, 0, -8.6),
  barracksZ: 15,
  lanes: [-3.3, 0.3, 3.8],
  // 3 per lane, staggered so near targets don't hide far ones; first 5 rise in the cutscene, the rest pop up as others fall
  targets: [
    new THREE.Vector3(-3.2, 0, -20), new THREE.Vector3(0.4, 0, -25), new THREE.Vector3(3.6, 0, -30),
    new THREE.Vector3(-4.3, 0, -14.5), new THREE.Vector3(4.6, 0, -17),
    new THREE.Vector3(1.2, 0, -16), new THREE.Vector3(-2.2, 0, -31), new THREE.Vector3(-0.7, 0, -21.5), new THREE.Vector3(2.9, 0, -23),
  ],
  bounds: { minX: -22, maxX: 22, minZ: -12, maxZ: 13.2 },
};

function m(geo, mat, cast = true, recv = true) {
  const o = new THREE.Mesh(geo, mat); o.castShadow = cast; o.receiveShadow = recv; return o;
}

export function buildWorld(scene, renderer, { lite = false } = {}) {
  const world = { colliders: [], targets: [], update: [] };
  const R = rng(99);

  // ---- Sky & light (morning sun, low east) ----
  const sky = new SkyMesh();
  sky.scale.setScalar(3000);
  sky.turbidity.value = 3.2;
  sky.rayleigh.value = 1.4;
  sky.mieCoefficient.value = 0.006;
  sky.mieDirectionalG.value = 0.86;
  sky.cloudCoverage.value = 0.32;
  sky.cloudDensity.value = 0.45;
  const sunDir = new THREE.Vector3().setFromSphericalCoords(1, THREE.MathUtils.degToRad(90 - 16), THREE.MathUtils.degToRad(80));
  sky.sunPosition.value.copy(sunDir);
  scene.add(sky);
  world.sunDir = sunDir;

  scene.environment = envTexture();
  scene.environmentIntensity = 0.55;
  scene.fog = new THREE.Fog(0xc9d3d6, 70, 520);

  const hemi = new THREE.HemisphereLight(0xcfe0ff, 0x5a5238, 0.55);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xffe2b8, 3.4);
  sun.position.copy(sunDir).multiplyScalar(60);
  sun.castShadow = true;
  sun.shadow.mapSize.set(lite ? 1024 : 2048, lite ? 1024 : 2048);
  const sc = sun.shadow.camera; sc.left = -38; sc.right = 38; sc.top = 38; sc.bottom = -38; sc.near = 1; sc.far = 160;
  sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.03;
  sun.target.position.set(0, 0, -4);
  scene.add(sun, sun.target);
  world.sun = sun;

  // ---- Ground ----
  const gt = groundTexture();
  const groundMat = new THREE.MeshStandardMaterial({ map: gt, roughness: 0.96, color: 0xffffff });
  const ground = m(new THREE.PlaneGeometry(1200, 1200, 1, 1), groundMat, false, true);
  ground.rotation.x = -Math.PI / 2; gt.repeat.set(220, 220);
  scene.add(ground);
  world.ground = ground;
  // compacted dirt path from barracks to the range
  const pathTex = concreteTexture(51, 256, [150, 128, 98]); pathTex.repeat.set(2, 12);
  const path = m(new THREE.PlaneGeometry(5, 28), new THREE.MeshStandardMaterial({ map: pathTex, roughness: 1 }), false, true);
  path.rotation.x = -Math.PI / 2; path.position.set(1.5, 0.005, 0); scene.add(path);
  // range floor (gravel)
  const gravelTex = concreteTexture(52, 256, [140, 132, 118]); gravelTex.repeat.set(8, 8);
  const range = m(new THREE.PlaneGeometry(20, 28), new THREE.MeshStandardMaterial({ map: gravelTex, roughness: 1 }), false, true);
  range.rotation.x = -Math.PI / 2; range.position.set(0, 0.006, -24); scene.add(range);

  // ---- Distant mountains ----
  const mtMat = new THREE.MeshStandardMaterial({ color: 0x3e5537, roughness: 1 });
  const mtNoise = (x, z) => Math.sin(x * 0.031) * Math.cos(z * 0.027) + 0.5 * Math.sin(x * 0.083 + z * 0.06) + 0.25 * Math.sin(z * 0.17 - x * 0.12);
  for (let i = 0; i < 22; i++) {
    const a = (i / 22) * Math.PI * 2 + R() * 0.2;
    const dist = 240 + R() * 150;
    const h = 55 + R() * 85, rad = 110 + R() * 90;
    const g = new THREE.SphereGeometry(rad, 48, 16, 0, Math.PI * 2, 0, Math.PI / 2);
    const pos = g.attributes.position;
    for (let j = 0; j < pos.count; j++) {
      const x = pos.getX(j), y = pos.getY(j), z = pos.getZ(j);
      const k = y / rad; // 0 base -> 1 top
      const n = mtNoise(x + i * 50, z + i * 30);
      pos.setY(j, (Math.pow(k, 1.6) * h) * (1 + 0.18 * n) + (k > 0.02 ? n * 4 : 0));
      pos.setX(j, x * (1 + 0.08 * n)); pos.setZ(j, z * (1 + 0.08 * n));
    }
    g.computeVertexNormals();
    const mt = m(g, mtMat, false, false);
    mt.position.set(Math.cos(a) * dist, -4, Math.sin(a) * dist);
    scene.add(mt);
  }

  // ---- Trees (instanced pines) ----
  const trunkG = new THREE.CylinderGeometry(0.12, 0.2, 3, 8); trunkG.translate(0, 1.5, 0);
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x4a3626, roughness: 1 });
  const needleMat = new THREE.MeshStandardMaterial({ color: 0x2f4a2a, roughness: 0.95 });
  const coneGs = [0, 1, 2].map(k => { const g = new THREE.ConeGeometry(2.0 - k * 0.5, 2.8, 9, 2); g.translate(0, 2.6 + k * 1.5, 0); return g; });
  const treeSpots = [];
  for (let i = 0; i < 140; i++) {
    let x, z;
    const side = R();
    if (side < 0.35) { x = -32 - R() * 50; z = -60 + R() * 110; }
    else if (side < 0.7) { x = 32 + R() * 50; z = -60 + R() * 110; }
    else { x = -60 + R() * 120; z = -48 - R() * 40; }
    treeSpots.push([x, z, 0.8 + R() * 0.7, R() * Math.PI]);
  }
  const trunks = new THREE.InstancedMesh(trunkG, trunkMat, treeSpots.length);
  const cones = coneGs.map(g => new THREE.InstancedMesh(g, needleMat, treeSpots.length));
  const dummy = new THREE.Object3D();
  treeSpots.forEach(([x, z, s, r], i) => {
    dummy.position.set(x, 0, z); dummy.scale.set(s, s * (0.9 + (i % 5) * 0.08), s); dummy.rotation.y = r; dummy.updateMatrix();
    trunks.setMatrixAt(i, dummy.matrix); cones.forEach(c => c.setMatrixAt(i, dummy.matrix));
  });
  trunks.castShadow = true; cones.forEach(c => { c.castShadow = true; c.receiveShadow = true; scene.add(c); });
  scene.add(trunks);

  // ---- Grass tufts (instanced crossed quads) ----
  const gTex = grassBladeTexture();
  const gMat = new THREE.MeshStandardMaterial({ map: gTex, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 1 });
  const q1 = new THREE.PlaneGeometry(0.6, 0.45); q1.translate(0, 0.22, 0);
  const q2 = q1.clone(); q2.rotateY(Math.PI / 2);
  const q3 = q1.clone(); q3.rotateY(Math.PI / 4);
  const merged = mergeGeos([q1, q2, q3]);
  const N = lite ? 1100 : 2600;
  const grass = new THREE.InstancedMesh(merged, gMat, N);
  let gi = 0;
  while (gi < N) {
    const x = -40 + R() * 80, z = -45 + R() * 75;
    // keep path/range/barracks area clear
    if (Math.abs(x - 1.5) < 3.2 && z > -14 && z < 14) continue;
    if (Math.abs(x) < 10.5 && z < -9 && z > -38) continue;
    if (Math.abs(x) < 16 && z > 12 && z < 22) continue;
    if (Math.abs(x - 8) < 2 && Math.abs(z - 4) < 2) continue;
    dummy.position.set(x, 0, z); const s = 0.6 + R() * 0.9; dummy.scale.set(s, s * (0.7 + R() * 0.6), s); dummy.rotation.y = R() * 6; dummy.updateMatrix();
    grass.setMatrixAt(gi++, dummy.matrix);
  }
  grass.receiveShadow = true;
  scene.add(grass);

  // ---- Barracks (생활관) ----
  const bz = LAYOUT.barracksZ;
  const wallTex = concreteTexture(61, 512, [205, 198, 180]); wallTex.repeat.set(6, 1.5);
  const wallMat = new THREE.MeshStandardMaterial({ map: wallTex, roughness: 0.9 });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0x6d7a5a, roughness: 0.8 });
  const roofMat = new THREE.MeshStandardMaterial({ color: 0x3f5a3d, roughness: 0.7, metalness: 0.2, map: grimeTexture(62, 256, 0.6, 1.0, 30) });
  const barracks = new THREE.Group(); barracks.position.set(0, 0, bz + 5);
  const body = m(new THREE.BoxGeometry(30, 4.2, 10), wallMat); body.position.y = 2.1; barracks.add(body);
  const base = m(new THREE.BoxGeometry(30.4, 0.5, 10.4), trimMat); base.position.y = 0.25; barracks.add(base);
  // pitched roof
  const roofShape = new THREE.Shape([new THREE.Vector2(-5.8, 0), new THREE.Vector2(0, 2.2), new THREE.Vector2(5.8, 0)]);
  const roofG = new THREE.ExtrudeGeometry(roofShape, { depth: 31, bevelEnabled: false }); roofG.translate(0, 0, -15.5); roofG.rotateY(Math.PI / 2);
  const roof = m(roofG, roofMat); roof.position.y = 4.2; barracks.add(roof);
  // windows & door on the front (-z face)
  const glass = new THREE.MeshPhysicalMaterial({ color: 0x223038, roughness: 0.08, metalness: 0.1, envMapIntensity: 1.5 });
  const frame = new THREE.MeshStandardMaterial({ color: 0xe8e6df, roughness: 0.5 });
  for (let i = -6; i <= 6; i++) {
    if (i === 0) continue;
    const wx = i * 2.2;
    const f = m(new THREE.BoxGeometry(1.5, 1.3, 0.12), frame); f.position.set(wx, 2.4, -5.02); barracks.add(f);
    const gl = m(new THREE.PlaneGeometry(1.32, 1.12), glass, false); gl.position.set(wx, 2.4, -5.09); gl.rotation.y = Math.PI; barracks.add(gl);
    const mull = m(new THREE.BoxGeometry(0.05, 1.12, 0.05), frame); mull.position.set(wx, 2.4, -5.1); barracks.add(mull);
  }
  const door = m(new THREE.BoxGeometry(1.8, 2.4, 0.1), new THREE.MeshStandardMaterial({ color: 0x5b6a4c, roughness: 0.6, metalness: 0.3 })); door.position.set(0, 1.45, -5.05); barracks.add(door);
  const step = m(new THREE.BoxGeometry(3.4, 0.25, 1.4), concreteMat()); step.position.set(0, 0.125, -5.6); barracks.add(step);
  const canopy = m(new THREE.BoxGeometry(3.2, 0.12, 1.6), trimMat); canopy.position.set(0, 2.95, -5.7); barracks.add(canopy);
  const sign = m(new THREE.PlaneGeometry(2.6, 0.6), new THREE.MeshStandardMaterial({ map: textLabel('제1생활관', { w: 512, h: 118, bg: '#f2efe4', fg: '#1d2a17', font: 'bold 72px "Noto Sans KR","Malgun Gothic",sans-serif', border: '#3d5a2c' }), roughness: 0.6 }), false);
  sign.position.set(0, 3.35, -5.07); sign.rotation.y = Math.PI; barracks.add(sign);
  const slogan = m(new THREE.PlaneGeometry(9, 0.7), new THREE.MeshStandardMaterial({ map: textLabel('강한 친구 대한민국 육군', { w: 1024, h: 80, bg: '#2c4a2a', fg: '#f6f2e2', font: 'bold 56px "Noto Sans KR","Malgun Gothic",sans-serif' }), roughness: 0.7 }), false);
  slogan.position.set(-9.5, 3.55, -5.07); slogan.rotation.y = Math.PI; barracks.add(slogan);
  barracks.rotation.y = 0; // front faces -z because door at -5
  scene.add(barracks);
  world.barracksDoor = new THREE.Vector3(0, 0, bz - 0.6 + 0);
  world.colliders.push({ type: 'box', minX: -15.3, maxX: 15.3, minZ: bz - 0.4, maxZ: bz + 10.4 });

  // ---- Flagpole with Taegukgi ----
  const poleMat = new THREE.MeshStandardMaterial({ color: 0xdedede, metalness: 0.9, roughness: 0.25 });
  const pole = m(new THREE.CylinderGeometry(0.06, 0.09, 10, 16), poleMat); pole.position.set(-8, 5, 6); scene.add(pole);
  const ball = m(new THREE.SphereGeometry(0.13, 16, 12), new THREE.MeshStandardMaterial({ color: 0xd8b04a, metalness: 1, roughness: 0.3 })); ball.position.set(-8, 10.1, 6); scene.add(ball);
  const pedestal = m(new THREE.CylinderGeometry(0.8, 0.9, 0.4, 24), concreteMat()); pedestal.position.set(-8, 0.2, 6); scene.add(pedestal);
  const flagGeo = new THREE.PlaneGeometry(2.4, 1.6, 24, 12);
  const flag = m(flagGeo, new THREE.MeshStandardMaterial({ map: flagTexture(), side: THREE.DoubleSide, roughness: 0.85 }));
  flag.position.set(-8 + 1.25, 9.0, 6); scene.add(flag);
  const fBase = flagGeo.attributes.position.array.slice();
  world.colliders.push({ type: 'circle', x: -8, z: 6, r: 0.95 });
  world.flag = flag;
  world.update.push((t) => {
    const p = flagGeo.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = fBase[i * 3], y = fBase[i * 3 + 1];
      const u = (x + 1.2) / 2.4;
      p.setZ(i, Math.sin(u * 6 - t * 5 + y * 0.8) * 0.16 * u + Math.sin(u * 13 - t * 8) * 0.03 * u);
      p.setY(i, y - u * u * 0.08);
    }
    p.needsUpdate = true;
    flagGeo.computeVertexNormals();
  });

  // ---- Props: crates, jerrycans, fence, bench ----
  const crateTex = concreteTexture(71, 256, [110, 120, 78]);
  const crateMat = new THREE.MeshStandardMaterial({ map: crateTex, roughness: 0.85 });
  for (const [x, z, r, s] of [[8, 4, 0.2, 1], [8.9, 4.3, -0.1, 0.8], [8.3, 3.6, 0.5, 0.7], [-6, -4, 0.1, 1]]) {
    const c = m(new THREE.BoxGeometry(1.1 * s, 0.7 * s, 0.7 * s), crateMat); c.position.set(x, 0.35 * s, z); c.rotation.y = r; scene.add(c);
    const lid = m(new THREE.BoxGeometry(1.14 * s, 0.05, 0.74 * s), trimMat); lid.position.set(x, 0.7 * s, z); lid.rotation.y = r; scene.add(lid);
    world.colliders.push({ type: 'circle', x, z, r: 0.75 * s });
  }
  // chain-link-ish fence posts on the sides
  const postMat = new THREE.MeshStandardMaterial({ color: 0x777b74, metalness: 0.7, roughness: 0.5 });
  const wireMat = new THREE.MeshStandardMaterial({ color: 0x8d918a, metalness: 0.6, roughness: 0.5 });
  for (const sx of [-1, 1]) {
    for (let z = -44; z <= 12; z += 4) {
      const p = m(new THREE.CylinderGeometry(0.05, 0.05, 2.2, 8), postMat); p.position.set(sx * 23, 1.1, z); scene.add(p);
    }
    for (const y of [0.4, 1.1, 1.8, 2.15]) {
      const w = m(new THREE.CylinderGeometry(0.012, 0.012, 56, 4), wireMat, false); w.rotation.x = Math.PI / 2; w.position.set(sx * 23, y, -16); scene.add(w);
    }
  }

  // ---- Shooting range: firing line sandbags, lanes, berm, pop-up targets ----
  const sbTex = sandbagTexture();
  const sbMat = new THREE.MeshStandardMaterial({ map: sbTex, roughness: 0.95 });
  const bagG = new THREE.CapsuleGeometry(0.17, 0.42, 6, 12); bagG.rotateZ(Math.PI / 2); bagG.scale(1, 0.55, 0.75);
  const bags = [];
  for (let row = 0; row < 3; row++) for (let i = -14; i <= 14; i++) {
    const x = i * 0.62 + (row % 2) * 0.31;
    if (Math.abs(x) < 0.7 && row === 2) continue; // rest notch at the firing point
    bags.push([x, 0.1 + row * 0.18, -9.5 + (R() - 0.5) * 0.04, (R() - 0.5) * 0.12]);
  }
  const bagIM = new THREE.InstancedMesh(bagG, sbMat, bags.length);
  bags.forEach(([x, y, z, r], i) => { dummy.position.set(x, y, z); dummy.rotation.set(0, r, 0); dummy.scale.set(1, 1, 1); dummy.updateMatrix(); bagIM.setMatrixAt(i, dummy.matrix); });
  bagIM.castShadow = true; bagIM.receiveShadow = true; scene.add(bagIM);
  world.colliders.push({ type: 'box', minX: -9.5, maxX: 9.5, minZ: -9.9, maxZ: -9.1 });
  // lane number boards
  for (let i = -1; i <= 1; i++) {
    const lx = LAYOUT.lanes[i + 1];
    const board = m(new THREE.PlaneGeometry(0.5, 0.35), new THREE.MeshStandardMaterial({ map: textLabel(`${i + 2}사로`, { w: 128, h: 90, bg: '#f4e04d', fg: '#111', font: 'bold 44px "Noto Sans KR",sans-serif' }), roughness: 0.6 }), false);
    board.position.set(lx, 0.95, -9.75); board.rotation.y = Math.PI; scene.add(board);
    const stake = m(new THREE.BoxGeometry(0.05, 0.9, 0.05), trimMat); stake.position.set(lx, 0.45, -9.8); scene.add(stake);
  }
  // lane dividers
  const lineMat = new THREE.MeshStandardMaterial({ color: 0xe8e2c8, roughness: 0.9 });
  for (const x of [-5.2, -1.4, 2.0, 5.6]) { const ln = m(new THREE.PlaneGeometry(0.08, 26), lineMat, false); ln.rotation.x = -Math.PI / 2; ln.position.set(x, 0.012, -23); scene.add(ln); }
  // earth berm behind targets
  const bermG = new THREE.CylinderGeometry(7, 7, 40, 24, 1, false, 0, Math.PI);
  bermG.rotateZ(Math.PI / 2);
  const bermTex = groundTexture(23, 512); bermTex.repeat.set(6, 6);
  const berm = m(bermG, new THREE.MeshStandardMaterial({ map: bermTex, roughness: 1 }));
  berm.scale.set(1, 0.75, 1); berm.position.set(0, 0, -40); scene.add(berm);
  // side berms
  for (const sx of [-1, 1]) {
    const sb = m(new THREE.BoxGeometry(2.4, 2.2, 30), new THREE.MeshStandardMaterial({ map: bermTex, roughness: 1 }));
    sb.position.set(sx * 11, 1.1, -25); scene.add(sb);
  }

  // pop-up targets
  const tTex = targetTexture();
  const tMat = new THREE.MeshStandardMaterial({ map: tTex, roughness: 0.85 });
  const silhouette = new THREE.Shape();
  // head & shoulders (E-type) silhouette, ~0.5 x 1.0 m
  silhouette.moveTo(-0.25, 0);
  silhouette.lineTo(0.25, 0);
  silhouette.lineTo(0.25, 0.62);
  silhouette.quadraticCurveTo(0.25, 0.7, 0.16, 0.72);
  silhouette.lineTo(0.1, 0.74);
  silhouette.quadraticCurveTo(0.12, 0.98, 0.0, 1.0);
  silhouette.quadraticCurveTo(-0.12, 0.98, -0.1, 0.74);
  silhouette.lineTo(-0.16, 0.72);
  silhouette.quadraticCurveTo(-0.25, 0.7, -0.25, 0.62);
  silhouette.closePath();
  const tGeo = new THREE.ExtrudeGeometry(silhouette, { depth: 0.012, bevelEnabled: false, curveSegments: 12 });
  // planar UVs on the face
  const uv = tGeo.attributes.uv, tp = tGeo.attributes.position;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, (tp.getX(i) + 0.25) / 0.5, tp.getY(i) / 1.0);
  tGeo.scale(1.3, 1.3, 1);
  LAYOUT.targets.forEach((p, idx) => {
    const t = new THREE.Group(); t.position.copy(p);
    const housing = m(new THREE.BoxGeometry(0.9, 0.35, 0.5), new THREE.MeshStandardMaterial({ color: 0x4a4f3a, roughness: 0.8, metalness: 0.2 }));
    housing.position.y = 0.17; t.add(housing);
    const guard = m(new THREE.BoxGeometry(1.2, 0.45, 0.25), sbMat); guard.position.set(0, 0.22, 0.6); t.add(guard);
    const hinge = new THREE.Group(); hinge.position.set(0, 0.35, 0); t.add(hinge);
    const pole2 = m(new THREE.BoxGeometry(0.04, 0.3, 0.04), postMat); pole2.position.y = 0.15; hinge.add(pole2);
    const face = m(tGeo, tMat); face.position.set(0, 0.28, -0.006); hinge.add(face);
    face.userData.targetIndex = idx;
    hinge.rotation.x = -Math.PI / 2; // starts lying down (hidden)
    scene.add(t);
    world.targets.push({ group: t, hinge, face, up: false, down: false, anim: 0, targetAngle: -Math.PI / 2 });
  });
  world.update.push((t, dt) => {
    for (const tg of world.targets) {
      tg.hinge.rotation.x += (tg.targetAngle - tg.hinge.rotation.x) * (1 - Math.exp(-dt * (tg.down ? 9 : 6)));
    }
  });

  // tower / control booth at the range
  const booth = new THREE.Group(); booth.position.set(-8.5, 0, -6.5);
  const legM = postMat;
  for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { const l = m(new THREE.BoxGeometry(0.12, 2.6, 0.12), legM); l.position.set(x, 1.3, z); booth.add(l); }
  const cab = m(new THREE.BoxGeometry(2.4, 1.6, 2.4), wallMat); cab.position.y = 3.4; booth.add(cab);
  const cabRoof = m(new THREE.BoxGeometry(2.8, 0.15, 2.8), roofMat); cabRoof.position.y = 4.25; booth.add(cabRoof);
  const winG = m(new THREE.PlaneGeometry(2.0, 0.7), glass, false); winG.position.set(0, 3.6, -1.21); winG.rotation.y = Math.PI; booth.add(winG);
  const boothSign = m(new THREE.PlaneGeometry(1.8, 0.4), new THREE.MeshStandardMaterial({ map: textLabel('통제탑', { w: 256, h: 64, bg: '#b8231c', fg: '#fff', font: 'bold 40px "Noto Sans KR",sans-serif' }) }), false);
  boothSign.position.set(0, 2.85, -1.22); boothSign.rotation.y = Math.PI; booth.add(boothSign);
  scene.add(booth);
  world.colliders.push({ type: 'box', minX: -9.8, maxX: -7.2, minZ: -7.8, maxZ: -5.2 });

  // red range flag
  const rf = m(new THREE.PlaneGeometry(0.9, 0.6, 10, 6), new THREE.MeshStandardMaterial({ color: 0xc41e1e, side: THREE.DoubleSide, roughness: 0.8 }));
  rf.position.set(-7.0, 4.6, -6.5); scene.add(rf);
  const rfp = m(new THREE.CylinderGeometry(0.03, 0.03, 5, 8), postMat); rfp.position.set(-7.45, 2.5, -6.5); scene.add(rfp);
  const rfBase = rf.geometry.attributes.position.array.slice();
  world.update.push((t) => {
    const p = rf.geometry.attributes.position;
    for (let i = 0; i < p.count; i++) { const x = rfBase[i * 3]; const u = (x + 0.45) / 0.9; p.setZ(i, Math.sin(u * 5 - t * 7) * 0.08 * u); }
    p.needsUpdate = true; rf.geometry.computeVertexNormals();
  });

  return world;
}

function concreteMat() {
  const t = concreteTexture(81, 256);
  return new THREE.MeshStandardMaterial({ map: t, roughness: 0.92 });
}

function mergeGeos(geos) {
  // tiny merge for non-indexed / indexed geometries with position, normal, uv
  const out = new THREE.BufferGeometry();
  const attrs = ['position', 'normal', 'uv'];
  const arrays = { position: [], normal: [], uv: [] };
  const index = [];
  let offset = 0;
  for (const g of geos) {
    for (const a of attrs) arrays[a].push(...g.attributes[a].array);
    const idx = g.index ? g.index.array : [...Array(g.attributes.position.count).keys()];
    for (const i of idx) index.push(i + offset);
    offset += g.attributes.position.count;
  }
  out.setAttribute('position', new THREE.Float32BufferAttribute(arrays.position, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(arrays.normal, 3));
  out.setAttribute('uv', new THREE.Float32BufferAttribute(arrays.uv, 2));
  out.setIndex(index);
  return out;
}
