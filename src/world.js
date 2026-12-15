// Military base environment: morning sky, barracks, flag, shooting range.
import * as THREE from 'three';
import {
  groundTexture, concreteTexture, sandbagTexture, grassBladeTexture, flagTexture, textLabel,
  targetTexture, grimeTexture, rng, envTexture, camoTexture,
} from './textures.js';
import { buildTreeKit } from './trees.js';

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
    new THREE.Vector3(-4.6, 0, -26), // 10th: only used in the promotion exam
  ],
  bounds: { minX: -22, maxX: 22, minZ: -12, maxZ: 13.2 },
};

// soft-edged box (mattress, pillow, blanket)
class RoundedBox extends THREE.BoxGeometry {
  constructor(w, h, d, r = 0.02) {
    super(w, h, d, 8, 4, 8);
    const p = this.attributes.position, v = new THREE.Vector3();
    const hx = w / 2 - r, hy = h / 2 - r, hz = d / 2 - r;
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i);
      const c = new THREE.Vector3(THREE.MathUtils.clamp(v.x, -hx, hx), THREE.MathUtils.clamp(v.y, -hy, hy), THREE.MathUtils.clamp(v.z, -hz, hz));
      const n = v.clone().sub(c); if (n.lengthSq() > 0) n.setLength(r);
      p.setXYZ(i, c.x + n.x, c.y + n.y, c.z + n.z);
    }
    this.computeVertexNormals();
  }
}
function m(geo, mat, cast = true, recv = true) {
  const o = new THREE.Mesh(geo, mat); o.castShadow = cast; o.receiveShadow = recv; return o;
}

export function buildWorld(scene, renderer, { lite = false, ultra = false } = {}) {
  const world = { colliders: [], targets: [], update: [] };
  const R = rng(99);

  // ---- Sky & light (morning sun, low east) ----
  // Simple painted sky dome (vertex colours). The physical SkyMesh produced NaN/black blocks around the sun on some
  // mobile GPUs, so the sky is now plain geometry that renders the same everywhere.
  const sunDir = new THREE.Vector3().setFromSphericalCoords(1, THREE.MathUtils.degToRad(90 - 16), THREE.MathUtils.degToRad(80));
  const skyGeo = new THREE.SphereGeometry(1200, 64, 32);
  {
    const zen = new THREE.Color(0x3a78c8), hor = new THREE.Color(0xd3e3ec), low = new THREE.Color(0xb9c9cf), warm = new THREE.Color(0xfff1d2);
    const pos = skyGeo.attributes.position, col = new Float32Array(pos.count * 3), d = new THREE.Vector3(), c = new THREE.Color();
    for (let i = 0; i < pos.count; i++) {
      d.fromBufferAttribute(pos, i).normalize();
      if (d.y >= 0) c.copy(hor).lerp(zen, Math.pow(d.y, 0.55)); else c.copy(hor).lerp(low, Math.min(1, -d.y * 4));
      const sd = Math.max(0, d.dot(sunDir));
      c.lerp(warm, Math.min(0.85, Math.pow(sd, 6) * 0.55 + Math.pow(sd, 60) * 0.5));
      col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
    }
    skyGeo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  }
  const sky = new THREE.Mesh(skyGeo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false, toneMapped: false }));
  sky.renderOrder = -10; sky.raycast = () => {};
  // the sun itself: a soft glowing disc
  {
    const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d');
    const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    gr.addColorStop(0, 'rgba(255,255,248,1)'); gr.addColorStop(0.18, 'rgba(255,252,235,1)'); gr.addColorStop(0.3, 'rgba(255,240,200,0.45)'); gr.addColorStop(1, 'rgba(255,230,180,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
    const sunSp = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, fog: false, depthWrite: false, transparent: true, toneMapped: false }));
    sunSp.position.copy(sunDir).multiplyScalar(1100); sunSp.scale.setScalar(120); sunSp.raycast = () => {};
    sky.add(sunSp); // hidden with the sky at night
  }
  scene.add(sky);
  world.sky = sky;
  // soft static clouds (canvas puffs) high above the hills
  const cloudTex = (() => {
    const c = document.createElement('canvas'); c.width = 512; c.height = 192; const g = c.getContext('2d');
    const r = rng(7);
    for (let i = 0; i < 26; i++) {
      const x = 70 + r() * 372, y = 96 + (r() - 0.5) * 50 * (1 - Math.abs(x - 256) / 256), rad = 28 + r() * 46;
      const gr = g.createRadialGradient(x, y, 0, x, y, rad);
      gr.addColorStop(0, 'rgba(255,255,255,0.55)'); gr.addColorStop(0.6, 'rgba(250,250,252,0.25)'); gr.addColorStop(1, 'rgba(245,247,250,0)');
      g.fillStyle = gr; g.beginPath(); g.arc(x, y, rad, 0, Math.PI * 2); g.fill();
    }
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
  })();
  const clouds = new THREE.Group(); scene.add(clouds); world.clouds = clouds;
  { const r = rng(31);
    for (let i = 0; i < 14; i++) {
      const a = r() * Math.PI * 2, d = 520 + r() * 300, h = 120 + r() * 160, w = 150 + r() * 170;
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: cloudTex, fog: false, depthWrite: false, transparent: true, opacity: 0.75 + r() * 0.25 }));
      sp.position.set(Math.cos(a) * d, h, Math.sin(a) * d); sp.scale.set(w, w * 0.36, 1); sp.material.rotation = (r() - 0.5) * 0.1;
      sp.raycast = () => {}; clouds.add(sp);
    }
  }
  world.sunDir = sunDir;

  scene.environment = envTexture();
  scene.environmentIntensity = 0.55;
  scene.fog = new THREE.Fog(0xc9d3d6, 70, 520);

  const hemi = new THREE.HemisphereLight(0xcfe0ff, 0x5a5238, 0.55);
  scene.add(hemi);
  world.hemi = hemi;
  const sun = new THREE.DirectionalLight(0xffe2b8, 3.4);
  sun.position.copy(sunDir).multiplyScalar(60);
  sun.castShadow = true;
  sun.shadow.mapSize.set(lite ? 1024 : ultra ? 4096 : 2048, lite ? 1024 : ultra ? 4096 : 2048);
  const sc = sun.shadow.camera; sc.left = -38; sc.right = 38; sc.top = 38; sc.bottom = -38; sc.near = 1; sc.far = 160;
  sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.03;
  sun.target.position.set(0, 0, -4);
  scene.add(sun, sun.target);
  world.sun = sun;

  // ---- Ground ----
  const gt = groundTexture();
  const groundMat = new THREE.MeshStandardMaterial({ map: gt, roughness: 0.96, color: 0xffffff });
  const ground = m(new THREE.PlaneGeometry(4000, 4000, 1, 1), groundMat, false, true);
  ground.rotation.x = -Math.PI / 2; gt.repeat.set(733, 733);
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
  const mtMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.97 });
  const mountains = []; world.mountains = mountains;
  // rough terrain height under a point (mountains only), for aircraft
  world.groundAt = (x, z) => {
    let y = 0;
    for (const mt of mountains) {
      if (!mt.mesh.visible) continue;
      const d = Math.hypot(x - mt.mesh.position.x, z - mt.mesh.position.z) / (mt.rad * 1.08);
      if (d < 1) y = Math.max(y, Math.pow(Math.sqrt(1 - d * d), 1.6) * mt.h * 1.25 - 4);
    }
    return y;
  };
  // layered ridged noise: ridgelines, gullies and small bumps
  const mtNoise = (x, z) => Math.sin(x * 0.031) * Math.cos(z * 0.027) + 0.5 * Math.sin(x * 0.083 + z * 0.06) + 0.25 * Math.sin(z * 0.17 - x * 0.12);
  const ridge = (x, z) => 1 - Math.abs(Math.sin(x * 0.045 + Math.sin(z * 0.03) * 2) * Math.cos(z * 0.05 - x * 0.02));
  const fine = (x, z) => Math.sin(x * 0.41 + z * 0.13) * Math.sin(z * 0.37 - x * 0.21) + 0.5 * Math.sin(x * 0.9 + z * 0.7);
  const forestC = [new THREE.Color(0x2c4426), new THREE.Color(0x35502d), new THREE.Color(0x3f5a33), new THREE.Color(0x2a3d24)];
  const autumnC = new THREE.Color(0x6a6433), rockC = new THREE.Color(0x77736a), rockD = new THREE.Color(0x56534c), meadow = new THREE.Color(0x5d6e3c);
  for (let i = 0; i < 22; i++) {
    const a = (i / 22) * Math.PI * 2 + R() * 0.2;
    const dist = 240 + R() * 150;
    const h = 55 + R() * 85, rad = 110 + R() * 90;
    const g = new THREE.SphereGeometry(rad, lite ? 72 : 110, lite ? 22 : 34, 0, Math.PI * 2, 0, Math.PI / 2);
    const pos = g.attributes.position, col = new Float32Array(pos.count * 3), c = new THREE.Color();
    const ks = new Float32Array(pos.count);
    for (let j = 0; j < pos.count; j++) {
      const x = pos.getX(j), y = pos.getY(j), z = pos.getZ(j);
      const k = y / rad; // 0 base -> 1 top
      const wx = x + i * 50, wz = z + i * 30;
      const n = mtNoise(wx, wz), r = ridge(wx, wz), f = fine(wx, wz);
      const hh = (Math.pow(k, 1.6) * h) * (1 + 0.18 * n + 0.22 * (r - 0.5) * k) + (k > 0.02 ? n * 4 + f * 1.6 * k : 0);
      pos.setY(j, hh);
      pos.setX(j, x * (1 + 0.08 * n)); pos.setZ(j, z * (1 + 0.08 * n));
      ks[j] = hh / h;
    }
    g.computeVertexNormals();
    const nor = g.attributes.normal;
    for (let j = 0; j < pos.count; j++) {
      const x = pos.getX(j) + i * 50, z = pos.getZ(j) + i * 30, k = ks[j], steep = 1 - nor.getY(j);
      const f = THREE.MathUtils.clamp(fine(x * 1.7, z * 1.7) * 0.34 + 0.5, 0, 0.999);
      c.copy(forestC[(Math.floor(f * 4) + i) % 4]);
      c.lerp(autumnC, Math.max(0, Math.sin(x * 0.05) * Math.cos(z * 0.04)) * 0.35);       // patches of autumn colour
      if (k < 0.12) c.lerp(meadow, (0.12 - k) * 4);                                         // grassy foothills
      const rock = THREE.MathUtils.smoothstep(steep * 0.8 + k * 0.45 + (f - 0.5) * 0.3, 0.72, 0.98) * 0.85; // cliffs and summits
      c.lerp(f > 0.5 ? rockC : rockD, rock);
      col[j * 3] = c.r; col[j * 3 + 1] = c.g; col[j * 3 + 2] = c.b;
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    const mt = m(g, mtMat, false, false);
    mt.position.set(Math.cos(a) * dist, -4, Math.sin(a) * dist);
    scene.add(mt); mountains.push({ mesh: mt, rad, h });
  }

  // ---- Trees: pines, broadleaf, birch and bushes (instanced, per-instance colour) ----
  const dummy = new THREE.Object3D();
  const TREES = buildTreeKit(lite);
  // plant a mixed forest: spots = [[x, z, scale, rot]], species chosen by a separate seed so the rest of the world stays put
  world.plantForest = (parent, spots, seed = 3, mix = [0.4, 0.3, 0.15, 0.15]) => {
    const rr = rng(seed), lists = {};
    for (const sp of spots) {
      const u = rr(); const kind = u < mix[0] ? 'pine' : u < mix[0] + mix[1] ? 'oak' : u < mix[0] + mix[1] + mix[2] ? 'birch' : 'bush';
      const vi = Math.floor(rr() * TREES[kind].length), key = kind + vi;
      (lists[key] ||= { kit: TREES[kind][vi], kind, list: [] }).list.push([...sp, rr()]);
    }
    const c = new THREE.Color();
    for (const key in lists) {
      const { kit, kind, list: L } = lists[key];
      const leaves = new THREE.InstancedMesh(kit.leaves, kit.leaf, L.length); leaves.castShadow = true; leaves.receiveShadow = true;
      const trunks = kit.trunk ? new THREE.InstancedMesh(kit.trunk, kit.bark, L.length) : null; if (trunks) { trunks.castShadow = true; trunks.receiveShadow = true; }
      L.forEach(([x, z, sc, r, v], i) => {
        const s2 = kind === 'bush' ? sc * 1.1 : kind === 'oak' ? sc * 1.05 : sc;
        dummy.position.set(x, 0, z); dummy.scale.set(s2, s2 * (0.9 + v * 0.25), s2); dummy.rotation.set(0, r, 0); dummy.updateMatrix();
        leaves.setMatrixAt(i, dummy.matrix); c.set(kit.colors[Math.floor(v * kit.colors.length)]).multiplyScalar(0.88 + v * 0.18); leaves.setColorAt(i, c);
        if (trunks) { trunks.setMatrixAt(i, dummy.matrix); c.setScalar(0.85 + v * 0.3); trunks.setColorAt(i, c); }
      });
      parent.add(leaves); if (trunks) parent.add(trunks);
    }
  };
  const treeSpots = [];
  for (let i = 0; i < 140; i++) {
    let x, z;
    const side = R();
    if (side < 0.35) { x = -32 - R() * 50; z = -60 + R() * 110; }
    else if (side < 0.7) { x = 32 + R() * 50; z = -60 + R() * 110; }
    else { x = -60 + R() * 120; z = -48 - R() * 40; }
    treeSpots.push([x, z, 0.8 + R() * 0.7, R() * Math.PI]);
  }
  // extra undergrowth and a second, denser belt of trees further out
  { const r2 = rng(808);
    for (let i = 0; i < (lite ? 90 : 200); i++) {
      const a = r2() * Math.PI * 2, d = 70 + r2() * 90; const x = Math.cos(a) * d, z = Math.sin(a) * d;
      if (z < -100 && Math.abs(x) < 70) continue; // keep the eastern front's field clear
      treeSpots.push([x, z, 0.8 + r2() * 0.8, r2() * Math.PI]);
    }
    for (let i = 0; i < (lite ? 40 : 80); i++) { const side = r2() < 0.5 ? -1 : 1; treeSpots.push([side * (27 + r2() * 12), -50 + r2() * 95, 0.6 + r2() * 0.6, r2() * 6]); }
  }
  world.plantForest(scene, treeSpots, 3);

  // ---- Grass tufts (instanced crossed quads) ----
  const gTex = grassBladeTexture();
  const gMat = new THREE.MeshStandardMaterial({ map: gTex, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 1 });
  const q1 = new THREE.PlaneGeometry(0.6, 0.45); q1.translate(0, 0.22, 0);
  const q2 = q1.clone(); q2.rotateY(Math.PI / 2);
  const q3 = q1.clone(); q3.rotateY(Math.PI / 4);
  const merged = mergeGeos([q1, q2, q3]);
  const N = lite ? 1100 : ultra ? 3800 : 2600;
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
  world.grassGeo = merged; world.grassMat = gMat;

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
  const glass = new THREE.MeshPhysicalMaterial({ color: 0x223038, roughness: 0.08, metalness: 0.1, envMapIntensity: 1.5, emissive: 0xffc77a, emissiveIntensity: 0 });
  world.barracksGlass = glass;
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


  // ---- Barracks interior (생활관 침실) – the opening wake-up scene is shot in here ----
  {
    const room = new THREE.Group(); room.position.set(-5, 0.5, bz + 5); scene.add(room);
    const W = 8, D = 8.8, H = 3;
    const paintTex = concreteTexture(71, 256, [226, 222, 206]); paintTex.repeat.set(3, 1);
    const shell = m(new THREE.BoxGeometry(W, H, D), new THREE.MeshStandardMaterial({ map: paintTex, roughness: 0.92, side: THREE.BackSide }), false);
    shell.position.y = H / 2; room.add(shell);
    const floorTex = concreteTexture(73, 256, [170, 140, 104]); floorTex.repeat.set(3, 3);
    const floor = m(new THREE.PlaneGeometry(W, D), new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.5 }), false);
    floor.rotation.x = -Math.PI / 2; floor.position.y = 0.005; room.add(floor);
    // skirting boards
    const skirt = new THREE.MeshStandardMaterial({ color: 0x5f6b4e, roughness: 0.7 });
    for (const [x, z, w, d] of [[0, -D / 2 + 0.02, W, 0.03], [0, D / 2 - 0.02, W, 0.03], [-W / 2 + 0.02, 0, 0.03, D], [W / 2 - 0.02, 0, 0.03, D]]) {
      const sk = m(new THREE.BoxGeometry(w, 0.12, d), skirt, false); sk.position.set(x, 0.06, z); room.add(sk);
    }
    // windows on the east wall (+x): bright morning glass + frames
    const winMat = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff1d6, emissiveIntensity: 1.6, roughness: 1 });
    const frameMat = new THREE.MeshStandardMaterial({ color: 0xe8e6df, roughness: 0.5 });
    for (const z of [-2.4, 1.6]) {
      const g = m(new THREE.PlaneGeometry(1.5, 1.2), winMat, false, false); g.position.set(W / 2 - 0.01, 1.75, z); g.rotation.y = -Math.PI / 2; room.add(g);
      for (const dy of [-0.63, 0.63]) { const fr = m(new THREE.BoxGeometry(0.06, 0.06, 1.62), frameMat, false); fr.position.set(W / 2 - 0.03, 1.75 + dy, z); room.add(fr); }
      for (const dz of [-0.78, 0, 0.78]) { const fr = m(new THREE.BoxGeometry(0.06, 1.3, 0.06), frameMat, false); fr.position.set(W / 2 - 0.03, 1.75, z + dz); room.add(fr); }
      // curtain
      const cur = m(new THREE.BoxGeometry(0.04, 1.7, 0.35), new THREE.MeshStandardMaterial({ color: 0x6f7d5a, roughness: 0.95 }), false);
      cur.position.set(W / 2 - 0.12, 1.75, z - 0.95); room.add(cur);
    }
    // morning light through the windows (no shadows – cheap and soft)
    const winLight = new THREE.SpotLight(0xffe3b8, 40, 9, 0.75, 0.9, 1.6);
    winLight.position.set(W / 2 - 0.1, 2.4, -0.4); winLight.target.position.set(0.5, 0, -2.2);
    room.add(winLight, winLight.target);
    const bounce = new THREE.PointLight(0xffe8cc, 1.2, 9, 1.5); bounce.position.set(1.5, 2.2, -1.5); room.add(bounce);
    // ceiling fluorescent lights (off until reveille)
    const tubeOff = 0x9a9a96;
    const tubeMat = new THREE.MeshStandardMaterial({ color: 0xf2f2ee, emissive: 0xeaf2ff, emissiveIntensity: 0, roughness: 0.4 });
    const ceilLights = [];
    for (const z of [-2.2, 2.2]) {
      const box = m(new THREE.BoxGeometry(1.3, 0.07, 0.3), new THREE.MeshStandardMaterial({ color: tubeOff, roughness: 0.6, metalness: 0.3 }), false); box.position.set(0, H - 0.04, z); room.add(box);
      const tube = m(new THREE.BoxGeometry(1.2, 0.03, 0.2), tubeMat, false, false); tube.position.set(0, H - 0.09, z); room.add(tube);
      const pl = new THREE.PointLight(0xeef4ff, 0, 10, 1.4); pl.position.set(0, H - 0.4, z); room.add(pl); ceilLights.push(pl);
    }
    // army beds: steel frame, mattress, pillow, olive wool blanket (모포)
    const steel = new THREE.MeshStandardMaterial({ color: 0x4d5940, roughness: 0.55, metalness: 0.5 });
    const mattress = new THREE.MeshStandardMaterial({ color: 0xd9d8cf, roughness: 0.95 });
    const linen = new THREE.MeshStandardMaterial({ color: 0xf0eee6, roughness: 0.95 });
    const wool = new THREE.MeshStandardMaterial({ map: camoTexture(41, 256), color: 0x9aa58a, roughness: 1 });
    const TOP = 0.48;
    const beds = [];
    const bedAt = (x, z, dir, occupant) => {
      const b = new THREE.Group(); b.position.set(x, 0, z); b.rotation.y = dir < 0 ? Math.PI : 0; room.add(b);
      for (const [lx, lz] of [[-0.45, -1.0], [0.45, -1.0], [-0.45, 1.0], [0.45, 1.0]]) { const l = m(new THREE.BoxGeometry(0.04, 0.38, 0.04), steel); l.position.set(lx, 0.19, lz); b.add(l); }
      for (const lx of [-0.45, 0.45]) { const r = m(new THREE.BoxGeometry(0.04, 0.05, 2.05), steel); r.position.set(lx, 0.33, 0); b.add(r); }
      const head = m(new THREE.BoxGeometry(0.94, 0.5, 0.035), steel); head.position.set(0, 0.6, -1.02); b.add(head);
      const foot = m(new THREE.BoxGeometry(0.94, 0.2, 0.035), steel); foot.position.set(0, 0.45, 1.02); b.add(foot);
      const mt = m(new RoundedBox(0.9, 0.14, 1.98, 0.04), mattress); mt.position.set(0, TOP - 0.07, 0); b.add(mt);
      const pillow = m(new RoundedBox(0.58, 0.11, 0.36, 0.05), linen); pillow.position.set(0, TOP + 0.05, -0.78); pillow.rotation.x = 0.06; b.add(pillow);
      let blanket = null;
      if (occupant === 'folded') {
        const fb = m(new RoundedBox(0.62, 0.16, 0.42, 0.03), wool); fb.position.set(0, TOP + 0.08, 0.7); b.add(fb);
      } else {
        // blanket over a body (lump) – Minjun's one is animated
        blanket = new THREE.Group(); blanket.position.set(0, TOP, 0.25); b.add(blanket);
        const sheet = m(new RoundedBox(0.96, 0.05, 1.45, 0.02), wool); sheet.position.y = 0.17; blanket.add(sheet);
        const sideG = new RoundedBox(0.03, 0.2, 1.45, 0.01);
        for (const sx of [-0.47, 0.47]) { const sd = m(sideG, wool); sd.position.set(sx, 0.08, 0); blanket.add(sd); }
        if (occupant === 'lump') { const lump = m(new THREE.CapsuleGeometry(0.17, 1.1, 6, 12), wool); lump.rotation.x = Math.PI / 2; lump.scale.set(1, 1, 0.6); lump.position.y = 0.16; blanket.add(lump);
          const hd = m(new THREE.SphereGeometry(0.1, 16, 12), new THREE.MeshStandardMaterial({ color: 0x15100d, roughness: 0.8 })); hd.position.set(0, 0.12, -0.92); blanket.add(hd); }
      }
      beds.push({ group: b, blanket });
      return beds[beds.length - 1];
    };
    bedAt(-2.6, -3.15, 1, 'lump');
    bedAt(-0.5, -3.15, 1, 'folded');
    const mine = bedAt(1.6, -3.15, 1, 'mine');
    bedAt(-2.6, 3.15, -1, 'folded');
    bedAt(-0.5, 3.15, -1, 'lump');
    bedAt(1.6, 3.15, -1, 'folded');
    // lockers along the west wall
    const lockMat = new THREE.MeshStandardMaterial({ color: 0x7c8a6a, roughness: 0.5, metalness: 0.45 });
    const handleMat = new THREE.MeshStandardMaterial({ color: 0xcfcfc8, roughness: 0.3, metalness: 0.9 });
    for (let i = 0; i < 6; i++) {
      const z = -3.3 + i * 1.32;
      const lk = m(new THREE.BoxGeometry(0.55, 1.9, 1.25), lockMat); lk.position.set(-W / 2 + 0.3, 0.95, z); room.add(lk);
      const seam = m(new THREE.BoxGeometry(0.01, 1.8, 0.01), new THREE.MeshStandardMaterial({ color: 0x2a2f24 }), false); seam.position.set(-W / 2 + 0.58, 0.95, z); room.add(seam);
      const hd = m(new THREE.BoxGeometry(0.03, 0.14, 0.03), handleMat, false); hd.position.set(-W / 2 + 0.6, 1.05, z + 0.1); room.add(hd);
      const tag = m(new THREE.PlaneGeometry(0.22, 0.07), new THREE.MeshStandardMaterial({ map: textLabel(['김민준', '이도윤', '최서준', '박지호', '정우진', '한승민'][i], { w: 128, h: 40, bg: '#f2efe4', fg: '#111', font: 'bold 26px "Noto Sans KR",sans-serif' }) }), false);
      tag.position.set(-W / 2 + 0.585, 1.6, z); tag.rotation.y = Math.PI / 2; room.add(tag);
    }
    // wall clock + duty board on the front wall
    const clock = new THREE.Group(); clock.position.set(1.6, 2.35, -D / 2 + 0.03); room.add(clock);
    const cf = m(new THREE.CylinderGeometry(0.18, 0.18, 0.04, 32), new THREE.MeshStandardMaterial({ color: 0xf4f2ea, roughness: 0.6 }), false); cf.rotation.x = Math.PI / 2; clock.add(cf);
    const rim = m(new THREE.TorusGeometry(0.18, 0.015, 8, 32), new THREE.MeshStandardMaterial({ color: 0x222222 }), false); rim.position.z = 0.02; clock.add(rim);
    const hand = (len, rot) => { const h = m(new THREE.BoxGeometry(0.012, len, 0.005), new THREE.MeshStandardMaterial({ color: 0x111111 }), false); h.geometry.translate(0, len / 2, 0); h.position.z = 0.03; h.rotation.z = rot; clock.add(h); };
    hand(0.1, Math.PI); hand(0.15, 0); // 06:00
    const board = m(new THREE.PlaneGeometry(1.4, 0.5), new THREE.MeshStandardMaterial({ map: textLabel('06:00 기상  ·  06:10 점호', { w: 512, h: 160, bg: '#2c4a2a', fg: '#f6f2e2', font: 'bold 44px "Noto Sans KR",sans-serif' }), roughness: 0.7 }), false);
    board.position.set(-1.4, 2.2, -D / 2 + 0.02); room.add(board);

    const toWorld = (x, y, z) => room.localToWorld(new THREE.Vector3(x, y, z));
    room.updateMatrixWorld(true);
    world.room = {
      group: room, toWorld, TOP,
      bed: { x: 1.6, z: -3.15, top: TOP, blanket: mine.blanket },
      lightsOn(on) { ceilLights.forEach(l => { l.intensity = on ? 9 : 0; }); tubeMat.emissiveIntensity = on ? 2.2 : 0; },
    };
  }


  // ---- Lamp posts (lit at night) + night mode ----
  const lampLights = [];
  const bulbMat = new THREE.MeshStandardMaterial({ color: 0xfff1d0, emissive: 0xffd590, emissiveIntensity: 0, roughness: 0.4 });
  const lampPole = new THREE.MeshStandardMaterial({ color: 0x3b4031, roughness: 0.6, metalness: 0.5 });
  for (const [x, z] of [[-3.2, 9.2], [3.6, 2.5], [-4.5, -4.0], [6.5, -7.5], [-12, 1.5], [13, 3]]) {
    const pole = m(new THREE.CylinderGeometry(0.05, 0.07, 3.6, 10), lampPole); pole.position.set(x, 1.8, z); scene.add(pole);
    const arm = m(new THREE.BoxGeometry(0.5, 0.05, 0.05), lampPole); arm.position.set(x + 0.22, 3.55, z); scene.add(arm);
    const head = m(new THREE.CylinderGeometry(0.12, 0.2, 0.14, 14), lampPole); head.position.set(x + 0.45, 3.5, z); scene.add(head);
    const bulb = m(new THREE.SphereGeometry(0.08, 12, 8), bulbMat, false, false); bulb.position.set(x + 0.45, 3.42, z); scene.add(bulb);
    const L = new THREE.PointLight(0xffc98a, 0, 16, 1.6); L.position.set(x + 0.45, 3.3, z); scene.add(L); lampLights.push(L);
    world.colliders.push({ type: 'circle', x, z, r: 0.15 });
  }
  const moon = new THREE.Mesh(new THREE.CircleGeometry(9, 32), new THREE.MeshBasicMaterial({ color: 0xe8eeff, fog: false }));
  moon.position.set(-160, 170, 260); moon.lookAt(0, 0, 0); moon.visible = false; scene.add(moon);
  const day = { bg: scene.background, fogC: scene.fog.color.clone(), fogN: scene.fog.near, fogF: scene.fog.far,
    sunC: sun.color.clone(), sunI: sun.intensity, sunP: sun.position.clone(), hemiI: hemi.intensity, hemiC: hemi.color.clone(), hemiG: hemi.groundColor.clone(), env: scene.environmentIntensity };
  world.focus = new THREE.Vector3();
  world.setNight = (on) => {
    world.night = on; sky.visible = !on; clouds.visible = !on; moon.visible = on;
    scene.background = on ? new THREE.Color(0x060a14) : day.bg;
    scene.fog.color.copy(on ? new THREE.Color(0x070b13) : day.fogC);
    scene.fog.near = on ? 6 : day.fogN; scene.fog.far = on ? 75 : day.fogF;
    sun.color.copy(on ? new THREE.Color(0x8ea6ff) : day.sunC); sun.intensity = on ? 0.45 : day.sunI;
    sun.position.copy(on ? new THREE.Vector3(-30, 50, 40) : day.sunP).add(world.focus);
    hemi.intensity = on ? 0.14 : day.hemiI; hemi.color.copy(on ? new THREE.Color(0x5868a0) : day.hemiC); hemi.groundColor.copy(on ? new THREE.Color(0x0c0c10) : day.hemiG);
    scene.environmentIntensity = on ? 0.06 : day.env;
    lampLights.forEach(l => { l.intensity = on ? 14 : 0; });
    bulbMat.emissiveIntensity = on ? 3 : 0;
    glass.emissiveIntensity = on ? 0.9 : 0;
  };


  // ---- War: shadow focus, moods, battlefields (chapters 5+) ----
  // move the shadow camera (and sun) so shadows follow the battle area
  world.setFocus = (x, z) => {
    const off = new THREE.Vector3(x, 0, z).sub(world.focus);
    world.focus.set(x, 0, z);
    sun.position.add(off); sun.target.position.add(off);
    // hills that would stand right on top of a far battlefield are hidden while we are there
    const far = Math.hypot(x, z) > 60;
    for (const mt of world.mountains) mt.mesh.visible = !far || Math.hypot(mt.mesh.position.x - x, mt.mesh.position.z - z) > mt.rad * 0.95 + 70;
  };
  // 'day' | 'dusk' | 'smoke' | 'night'
  world.setMood = (mood) => {
    world.setNight(mood === 'night');
    world.mood = mood;
    if (mood === 'night') { sky.material.color.set(0xffffff); return; }
    const M = {
      day: { sky: 0xffffff, fog: day.fogC, fn: day.fogN, ff: day.fogF, sun: day.sunC, si: day.sunI, hemi: day.hemiI },
      dusk: { sky: 0xffb48a, fog: new THREE.Color(0xc69a7a), fn: 40, ff: 260, sun: new THREE.Color(0xff9a5c), si: 2.2, hemi: 0.4 },
      smoke: { sky: 0x9a958c, fog: new THREE.Color(0x8d877c), fn: 18, ff: 150, sun: new THREE.Color(0xffcf9a), si: 1.6, hemi: 0.5 },
    }[mood] || null;
    if (!M) return;
    sky.material.color.set(M.sky); clouds.visible = mood === 'day';
    scene.fog.color.copy(M.fog); scene.fog.near = M.fn; scene.fog.far = M.ff;
    sun.color.copy(M.sun); sun.intensity = M.si; hemi.intensity = M.hemi;
  };
  // shared war props
  const smokeTex = (() => {
    const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d'); const r = rng(5);
    for (let i = 0; i < 14; i++) { const x = 34 + r() * 60, y = 34 + r() * 60, rad = 18 + r() * 30; const gr = g.createRadialGradient(x, y, 0, x, y, rad); gr.addColorStop(0, 'rgba(70,66,62,0.5)'); gr.addColorStop(1, 'rgba(70,66,62,0)'); g.fillStyle = gr; g.fillRect(0, 0, 128, 128); }
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
  })();
  const fireTex = (() => {
    const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d');
    const gr = g.createRadialGradient(32, 40, 0, 32, 36, 30); gr.addColorStop(0, 'rgba(255,240,170,1)'); gr.addColorStop(0.35, 'rgba(255,150,40,0.85)'); gr.addColorStop(1, 'rgba(200,40,0,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 64, 64); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
  })();
  const craterTex = (() => {
    const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d');
    const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64); gr.addColorStop(0, 'rgba(20,16,12,0.95)'); gr.addColorStop(0.45, 'rgba(45,36,26,0.8)'); gr.addColorStop(0.7, 'rgba(90,75,55,0.5)'); gr.addColorStop(1, 'rgba(90,75,55,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 128, 128); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
  })();
  world.smokeTex = smokeTex; world.fireTex = fireTex;
  const craterMat = new THREE.MeshBasicMaterial({ map: craterTex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
  world.addCrater = (parent, x, z, r = 1.4) => { const c = new THREE.Mesh(new THREE.PlaneGeometry(r * 2, r * 2), craterMat); c.rotation.x = -Math.PI / 2; c.rotation.z = Math.random() * 6; c.position.set(x, 0.015, z); c.raycast = () => {}; parent.add(c); return c; };
  // rising smoke column + flickering fire (light only where asked: lights are costly)
  const fxList = [];
  world.addFire = (parent, x, z, size = 1, light = false) => {
    const grp = new THREE.Group(); grp.position.set(x, 0, z); parent.add(grp);
    const fl = new THREE.Sprite(new THREE.SpriteMaterial({ map: fireTex, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
    fl.scale.set(1.4 * size, 1.8 * size, 1); fl.position.y = 0.7 * size; fl.raycast = () => {}; grp.add(fl);
    const puffs = [];
    for (let i = 0; i < 7; i++) { const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: smokeTex, depthWrite: false, transparent: true, opacity: 0.8 })); sp.raycast = () => {}; grp.add(sp); puffs.push({ sp, t: i / 7 }); }
    let L = null; if (light) { L = new THREE.PointLight(0xff8a3a, 6, 14, 1.6); L.position.y = 1.2; grp.add(L); }
    fxList.push({ grp, fl, puffs, size, L });
    return grp;
  };
  world.update.push((t, dt) => {
    for (const f of fxList) {
      if (!f.grp.visible || !f.grp.parent?.visible) continue;
      f.fl.scale.y = (1.6 + Math.sin(t * 13 + f.size * 7) * 0.25 + Math.sin(t * 7.3) * 0.15) * f.size;
      f.fl.material.opacity = 0.8 + Math.sin(t * 17) * 0.2;
      if (f.L) f.L.intensity = (5 + Math.sin(t * 11) * 1.5 + Math.sin(t * 23) * 0.8) * (world.night ? 2 : 1);
      for (const p of f.puffs) {
        p.t = (p.t + dt * 0.09) % 1;
        const u = p.t, s = (1.2 + u * 6) * f.size;
        p.sp.position.set(Math.sin(u * 5 + f.size) * u * 1.5, (1.4 + u * 14) * f.size, Math.cos(u * 3) * u);
        p.sp.scale.set(s, s, 1); p.sp.material.opacity = 0.75 * Math.sin(Math.PI * Math.min(1, u * 1.3)); p.sp.material.rotation = u * 2;
      }
    }
  });
  const sandbagRow = (parent, x0, x1, z, rows = 3, list = null) => {
    const bagsL = [];
    for (let row = 0; row < rows; row++) for (let x = x0 + (row % 2) * 0.31; x <= x1; x += 0.62) bagsL.push([x, 0.1 + row * 0.18, z + (Math.random() - 0.5) * 0.05, (Math.random() - 0.5) * 0.14]);
    const im = new THREE.InstancedMesh(bagG, sbMat, bagsL.length);
    bagsL.forEach(([x, y, zz, r], i) => { dummy.position.set(x, y, zz); dummy.rotation.set(0, r, 0); dummy.scale.set(1, 1, 1); dummy.updateMatrix(); im.setMatrixAt(i, dummy.matrix); });
    im.castShadow = true; im.receiveShadow = true; parent.add(im);
    const box = { type: 'box', minX: x0 - 0.35, maxX: x1 + 0.35, minZ: z - 0.4, maxZ: z + 0.4, war: true, cover: true };
    world.colliders.push(box); if (list) list.push(box);
    return box;
  };
  // the base under attack: smoke, fires and craters around the camp (cover = the range's sandbag line)
  world.buildBaseWar = () => {
    if (world.baseWar) return world.baseWar;
    const g = new THREE.Group(); scene.add(g);
    const cover = [{ type: 'box', minX: -9.5, maxX: 9.5, minZ: -9.9, maxZ: -9.1 }];
    sandbagRow(g, -18, -12, -9.5, 3, cover); sandbagRow(g, 12, 18, -9.5, 3, cover);
    for (const [x, z, r] of [[-6, -15, 1.6], [7, -19, 1.8], [-12, -24, 1.5], [3, -28, 2], [14, -13, 1.3], [-16, -6, 1.2], [10, 2, 1.4], [-3, 6, 1.1]]) world.addCrater(g, x, z, r);
    world.addFire(g, -4, 13.5, 1.6, true); world.addFire(g, 9, 14, 1.2); world.addFire(g, -15, -20, 1.1); world.addFire(g, 16, -26, 1.3);
    world.baseWar = { group: g, cover };
    return world.baseWar;
  };
  // the front line: a scorched field far from the base with our trench, ruins, wire and wrecks
  world.buildFront = () => {
    if (world.front) return world.front;
    const FC = new THREE.Vector3(0, 0, -170);
    const g = new THREE.Group(); g.position.copy(FC); scene.add(g);
    const dirtTex = concreteTexture(61, 256, [96, 84, 66]); dirtTex.repeat.set(10, 10);
    const dirt = m(new THREE.PlaneGeometry(90, 90), new THREE.MeshStandardMaterial({ map: dirtTex, roughness: 1 }), false, true);
    dirt.rotation.x = -Math.PI / 2; dirt.position.y = 0.008; g.add(dirt);
    const cover = [];
    const wc = (b) => { b.minX += FC.x; b.maxX += FC.x; b.minZ += FC.z; b.maxZ += FC.z; return b; };
    // our trench line (with two gaps) and mid-field cover
    for (const [x0, x1, z] of [[-18, -6, 6], [-4, 4, 6], [6, 18, 6], [-12, -8, -5], [3, 8, -8], [12, 16, -3]]) wc(sandbagRow(g, x0, x1, z, 3, cover));
    // ruins: broken concrete walls (enemy cover)
    const conc = concreteMat();
    const R2 = rng(404);
    const walls = [[-14, -24, 5, 0.1], [-9, -30, 3.5, 0.6], [-1, -22, 4, -0.2], [6, -28, 5, 0.3], [13, -21, 3.2, -0.5], [17, -33, 4.5, 0.1], [-18, -36, 4, 0.2], [2, -38, 6, 0]];
    for (const [x, z, w, rot] of walls) {
      const pieces = 3 + Math.floor(R2() * 3);
      for (let i = 0; i < pieces; i++) {
        const pw = w / pieces, h = 0.8 + R2() * 2.2;
        const b = m(new THREE.BoxGeometry(pw * 0.96, h, 0.35), conc);
        b.position.set(x + (i - (pieces - 1) / 2) * pw * Math.cos(rot), h / 2, z - (i - (pieces - 1) / 2) * pw * Math.sin(rot)); b.rotation.y = rot; b.rotation.z = (R2() - 0.5) * 0.06; g.add(b);
      }
      world.colliders.push(wc({ type: 'box', minX: x - w / 2, maxX: x + w / 2, minZ: z - 0.4, maxZ: z + 0.4, war: true }));
    }
    // ruined house shell
    for (const [x, z, w, d, rot] of [[-10, -42, 8, 0.4, 0], [-14, -45, 0.4, 6, 0], [-6, -45, 0.4, 6, 0]]) { const b = m(new THREE.BoxGeometry(w, 3.6, d), conc); b.position.set(x, 1.8, z); g.add(b); }
    // burned-out truck
    const burnt = new THREE.MeshStandardMaterial({ color: 0x1d1a17, roughness: 0.9, metalness: 0.3 });
    const truck = new THREE.Group(); truck.position.set(10, 0, -14); truck.rotation.y = 0.7; g.add(truck);
    for (const [w, h, d, x, y, z] of [[2.2, 1.4, 4.6, 0, 1.0, 0], [2.0, 1.1, 1.6, 0, 1.0, 3.0], [0.4, 0.8, 0.8, -1.1, 0.4, 2.6], [0.4, 0.8, 0.8, 1.1, 0.4, 2.6], [0.4, 0.8, 0.8, -1.1, 0.4, -1.4], [0.4, 0.8, 0.8, 1.1, 0.4, -1.4]]) { const b = m(new THREE.BoxGeometry(w, h, d), burnt); b.position.set(x, y, z); truck.add(b); }
    world.colliders.push(wc({ type: 'box', minX: 8.2, maxX: 11.8, minZ: -16.5, maxZ: -11.5, war: true }));
    world.addFire(g, 10, -14, 1.3, true);
    // czech hedgehogs + barbed wire
    const steel = new THREE.MeshStandardMaterial({ color: 0x3a3a38, metalness: 0.6, roughness: 0.6 });
    for (let i = 0; i < 9; i++) {
      const hh = new THREE.Group(); hh.position.set(-17 + i * 4.2 + (R2() - 0.5), 0.55, -12 + (R2() - 0.5) * 3); hh.rotation.y = R2() * 3; g.add(hh);
      for (const [a, b] of [[0.7, 0], [-0.7, 0], [0, 1.57]]) { const beam = m(new THREE.BoxGeometry(0.12, 1.5, 0.12), steel); beam.rotation.set(a, b, a ? 0 : 0.75); hh.add(beam); }
    }
    const wireMat = new THREE.MeshStandardMaterial({ color: 0x55534c, metalness: 0.7, roughness: 0.5 });
    for (let x = -20; x < 20; x += 1.2) { if (Math.abs(x + 5) < 1.5 || Math.abs(x - 5) < 1.5) continue; const coil = m(new THREE.TorusGeometry(0.4, 0.012, 4, 14), wireMat, false); coil.position.set(x, 0.42, 1.5); coil.rotation.y = Math.PI / 2 + (R2() - 0.5) * 0.4; g.add(coil); }
    // dead trees
    const bark = new THREE.MeshStandardMaterial({ color: 0x2a221b, roughness: 1 });
    for (let i = 0; i < 12; i++) {
      const tr = new THREE.Group(); const a = R2() * Math.PI * 2, d = 28 + R2() * 14; tr.position.set(Math.cos(a) * d, 0, Math.sin(a) * d * 0.8 - 10); g.add(tr);
      const h = 3 + R2() * 3; const tk = m(new THREE.CylinderGeometry(0.08, 0.18, h, 6), bark); tk.position.y = h / 2; tk.rotation.z = (R2() - 0.5) * 0.2; tr.add(tk);
      for (let k = 0; k < 3; k++) { const br = m(new THREE.CylinderGeometry(0.03, 0.06, 1.2, 5), bark); br.position.set(0, h * (0.5 + R2() * 0.4), 0); br.rotation.set(0, R2() * 6, 0.8 + R2() * 0.5); br.translateY(0.5); tr.add(br); }
    }
    for (let i = 0; i < 22; i++) world.addCrater(g, (R2() - 0.5) * 40, -6 - R2() * 34, 0.8 + R2() * 1.4);
    // living woods around the battlefield (behind the enemy line and on the flanks)
    const woods = [];
    for (let i = 0; i < 130; i++) { const x = (R2() - 0.5) * 150, z = -50 - R2() * 60; woods.push([x, z, 0.8 + R2() * 0.8, R2() * 6]); }
    for (let i = 0; i < 70; i++) { const side = R2() < 0.5 ? -1 : 1; woods.push([side * (33 + R2() * 30), 25 - R2() * 75, 0.8 + R2() * 0.7, R2() * 6]); }
    world.plantForest(g, woods, 17, [0.5, 0.25, 0.1, 0.15]);
    world.addFire(g, -16, -30, 1.5); world.addFire(g, 6, -40, 2.0); world.addFire(g, -3, -26, 0.9, false); world.addFire(g, 19, -8, 1.0);
    // a thick forest all around the battlefield (what you see from the helicopter)
    const thick = [], R3 = rng(808), nT = lite ? 420 : ultra ? 1500 : 1100;
    while (thick.length < nT) {
      const x = (R3() - 0.5) * 270, z = -150 + R3() * 245;
      if (Math.abs(x) < 37 && z > -52 && z < 46) continue; // the battlefield itself
      if (Math.abs(x) < 16 && z > 44 && z < 72) continue; // helicopter landing zone
      if (Math.abs(x) < 9 && z > 70) continue; // road back to the base
      // clumps: denser near other trees
      thick.push([x, z, 0.75 + R3() * 0.85, R3() * 6]);
      if (R3() < 0.45) thick.push([x + (R3() - 0.5) * 6, z + (R3() - 0.5) * 6, 0.6 + R3() * 0.6, R3() * 6]);
    }
    world.plantForest(g, thick, 23, [0.38, 0.34, 0.1, 0.18]);
    // undergrowth: bushes along the field edges and in the craters' lee
    const brush = [];
    for (let i = 0; i < (lite ? 70 : 160); i++) { const side = R3() < 0.5 ? -1 : 1; brush.push([side * (30 + R3() * 10), -50 + R3() * 96, 0.6 + R3() * 0.7, R3() * 6]); }
    for (let i = 0; i < (lite ? 25 : 60); i++) { const x = (R3() - 0.5) * 56, z = -48 + R3() * 40; if (Math.abs(x) < 3) continue; brush.push([x, z, 0.45 + R3() * 0.4, R3() * 6]); }
    world.plantForest(g, brush, 29, [0, 0, 0, 1]);
    // tall grass carpet on the meadows around the dirt
    if (world.grassGeo) {
      const nG = lite ? 2600 : ultra ? 10000 : 7000, gr = new THREE.InstancedMesh(world.grassGeo, world.grassMat, nG); const d = new THREE.Object3D(); let k = 0;
      while (k < nG) {
        const x = (R3() - 0.5) * 200, z = -130 + R3() * 210;
        if (Math.abs(x) < 44 && z > -46 && z < 44) { if (R3() > 0.06) continue; } // a few tufts survive on the dirt
        d.position.set(x, 0, z); const sc = 1.3 + R3() * 1.6; d.scale.set(sc, sc * (0.8 + R3() * 0.7), sc); d.rotation.y = R3() * 6; d.updateMatrix(); gr.setMatrixAt(k++, d.matrix);
      }
      gr.receiveShadow = true; g.add(gr);
    }
    // battlefield litter: rubble, crates, oil drums, sandbag heaps
    {
      const c3 = new THREE.Color();
      const rub = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(0.35, 0), new THREE.MeshStandardMaterial({ color: 0x8a8378, roughness: 0.95, flatShading: true }), lite ? 160 : 380);
      const d = new THREE.Object3D();
      for (let i = 0; i < rub.count; i++) {
        const near = walls[Math.floor(R3() * walls.length)], a = R3() * 6.28, r = R3() < 0.6 ? 0.5 + R3() * 3.5 : 0;
        const x = r ? near[0] + Math.cos(a) * r : (R3() - 0.5) * 60, z = r ? near[1] + Math.sin(a) * r : -48 + R3() * 58;
        d.position.set(x, 0.05, z); const sc = 0.3 + R3() * 1.4; d.scale.set(sc * (0.8 + R3() * 0.6), sc * 0.6, sc); d.rotation.set(R3() * 3, R3() * 3, R3() * 3); d.updateMatrix(); rub.setMatrixAt(i, d.matrix);
        c3.setHSL(0.08, 0.08, 0.32 + R3() * 0.25); rub.setColorAt(i, c3);
      }
      rub.castShadow = rub.receiveShadow = true; g.add(rub);
      const crateM = new THREE.MeshStandardMaterial({ color: 0x6b5a3a, roughness: 0.9, map: grimeTexture(83, 128, 0.5, 1.0, 10) });
      const crates = new THREE.InstancedMesh(new THREE.BoxGeometry(0.9, 0.6, 0.6), crateM, lite ? 30 : 60);
      const drumM = new THREE.MeshStandardMaterial({ color: 0x4a5236, roughness: 0.6, metalness: 0.4 });
      const drums = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.3, 0.3, 0.9, 12), drumM, lite ? 20 : 40);
      for (const [M, y] of [[crates, 0.3], [drums, 0.45]]) for (let i = 0; i < M.count; i++) {
        const x = (R3() - 0.5) * 58, z = -46 + R3() * 62; const tip = R3() < 0.3;
        d.position.set(x, tip ? 0.3 : y, z); d.rotation.set(tip ? Math.PI / 2 : 0, R3() * 6, 0); d.scale.setScalar(0.8 + R3() * 0.5); d.updateMatrix(); M.setMatrixAt(i, d.matrix);
      }
      crates.castShadow = drums.castShadow = true; g.add(crates, drums);
    }
    // field-HQ tent behind our line
    const tentMat = new THREE.MeshStandardMaterial({ color: 0x4d5639, roughness: 0.95, side: THREE.DoubleSide });
    const tent = m(new THREE.CylinderGeometry(2.2, 2.2, 5, 3, 1, true, 0, Math.PI * 2), tentMat); tent.rotation.set(0, 0, Math.PI / 2); tent.rotation.order = 'ZYX'; tent.position.set(-12, 1.1, 13); tent.scale.set(1, 1, 0.8); g.add(tent);
    world.colliders.push(wc({ type: 'box', minX: -14.6, maxX: -9.4, minZ: 11, maxZ: 15, war: true }));
    world.front = { group: g, center: FC, cover, bounds: { minX: FC.x - 21, maxX: FC.x + 21, minZ: FC.z + 2.5, maxZ: FC.z + 16 } };
    return world.front;
  };

  // ---- Promotion exam course (built on demand for chapter 3) ----
  world.buildExam = () => {
    if (world.exam) return world.exam;
    const g = new THREE.Group(); scene.add(g);
    const woodC = new THREE.MeshStandardMaterial({ color: 0x7a5a3a, roughness: 0.85, map: grimeTexture(81, 256, 0.55, 1.0, 20) });
    const woodD = new THREE.MeshStandardMaterial({ color: 0x5e4329, roughness: 0.9, map: grimeTexture(82, 256, 0.5, 1.0, 24) });
    const FZ = -2.2;
    // fence across the base, with a gap for the gate
    const segs = [[-21, -1.45], [1.45, 21]];
    for (const [x0, x1] of segs) {
      for (let x = x0; x <= x1 + 0.01; x += 2.5) { const post = m(new THREE.BoxGeometry(0.12, 1.3, 0.12), woodD); post.position.set(x, 0.65, FZ); g.add(post); }
      for (const y of [0.45, 0.95]) { const rail = m(new THREE.BoxGeometry(x1 - x0, 0.1, 0.05), woodC); rail.position.set((x0 + x1) / 2, y, FZ); g.add(rail); }
      world.colliders.push({ type: 'box', minX: x0, maxX: x1, minZ: FZ - 0.15, maxZ: FZ + 0.15, exam: true });
    }
    // the breakable gate: planks + X brace between two heavy posts
    for (const sx of [-1.45, 1.45]) { const p = m(new THREE.BoxGeometry(0.18, 2.0, 0.18), woodD); p.position.set(sx, 1.0, FZ); g.add(p); }
    const gate = { planks: [], hp: 8, broken: false, collider: { type: 'box', minX: -1.45, maxX: 1.45, minZ: FZ - 0.18, maxZ: FZ + 0.18, exam: true } };
    world.colliders.push(gate.collider);
    const gg = new THREE.Group(); gg.position.set(0, 0, FZ); g.add(gg); gate.group = gg;
    for (let i = 0; i < 6; i++) { const pl = m(new THREE.BoxGeometry(2.7, 0.2, 0.06), i % 2 ? woodC : woodD); pl.position.set(0, 0.25 + i * 0.27, 0); pl.rotation.z = (Math.random() - 0.5) * 0.04; gg.add(pl); gate.planks.push(pl); }
    for (const sgn of [-1, 1]) { const br = m(new THREE.BoxGeometry(3.1, 0.16, 0.05), woodD); br.position.set(0, 0.95, 0.06); br.rotation.z = sgn * 0.5; gg.add(br); gate.planks.push(br); }
    gg.traverse(o => { if (o.isMesh) o.userData.gate = gate; });
    const sign = m(new THREE.PlaneGeometry(1.6, 0.42), new THREE.MeshStandardMaterial({ map: textLabel('진급 시험장', { w: 512, h: 134, bg: '#f2e2a8', fg: '#2a2010', font: 'bold 76px "Noto Sans KR",sans-serif', border: '#5e4329' }), roughness: 0.7 }), false);
    sign.position.set(0, 2.2, FZ + 0.1); g.add(sign);
    // boar pen with a swinging door on its west side
    const PX0 = 15.5, PX1 = 20.5, PZ0 = -8.8, PZ1 = -3.4;
    const wall = (x0, z0, x1, z1) => {
      const len = Math.hypot(x1 - x0, z1 - z0);
      const w = m(new THREE.BoxGeometry(len, 1.5, 0.1), woodC); w.position.set((x0 + x1) / 2, 0.75, (z0 + z1) / 2); w.rotation.y = -Math.atan2(z1 - z0, x1 - x0); g.add(w);
      world.colliders.push({ type: 'box', minX: Math.min(x0, x1) - 0.06, maxX: Math.max(x0, x1) + 0.06, minZ: Math.min(z0, z1) - 0.06, maxZ: Math.max(z0, z1) + 0.06, exam: true });
    };
    wall(PX0, PZ0, PX1, PZ0); wall(PX0, PZ1, PX1, PZ1); wall(PX1, PZ0, PX1, PZ1);
    wall(PX0, PZ0, PX0, -7.25); wall(PX0, -4.95, PX0, PZ1);
    const doorPivot = new THREE.Group(); doorPivot.position.set(PX0, 0, -4.95); g.add(doorPivot);
    const door = m(new THREE.BoxGeometry(0.12, 1.6, 2.3), woodD); door.position.set(0, 0.8, -1.15); doorPivot.add(door);
    for (const y of [0.4, 1.2]) { const band = m(new THREE.BoxGeometry(0.14, 0.08, 2.3), new THREE.MeshStandardMaterial({ color: 0x2a2a28, metalness: 0.7, roughness: 0.4 })); band.position.set(0, y, -1.15); doorPivot.add(band); }
    const doorCollider = { type: 'box', minX: PX0 - 0.08, maxX: PX0 + 0.08, minZ: -7.25, maxZ: -4.95, exam: true };
    world.colliders.push(doorCollider);
    const penSign = m(new THREE.PlaneGeometry(1.2, 0.36), new THREE.MeshStandardMaterial({ map: textLabel('위험! 멧돼지', { w: 384, h: 115, bg: '#c0392b', fg: '#fff', font: 'bold 60px "Noto Sans KR",sans-serif' }) }), false);
    penSign.position.set(PX0 - 0.07, 1.25, -3.95); penSign.rotation.y = -Math.PI / 2; g.add(penSign);
    // podium for the marshal
    const pod = m(new THREE.BoxGeometry(1.8, 0.35, 1.3), new THREE.MeshStandardMaterial({ color: 0x5b6a4c, roughness: 0.7 })); pod.position.set(-5, 0.175, -0.45); g.add(pod);
    const podFront = m(new THREE.PlaneGeometry(1.4, 0.24), new THREE.MeshStandardMaterial({ map: textLabel('충 성', { w: 256, h: 44, bg: '#2c4a2a', fg: '#f6f2e2', font: 'bold 30px "Noto Sans KR",sans-serif' }) }), false);
    podFront.position.set(-5, 0.19, 0.205); g.add(podFront);
    world.colliders.push({ type: 'box', minX: -5.9, maxX: -4.1, minZ: -1.1, maxZ: 0.2, exam: true });
    world.exam = { group: g, gate, doorPivot, doorCollider, fenceZ: FZ, pen: { x0: PX0, x1: PX1, z0: PZ0, z1: PZ1, doorZ: -6.1 } };
    return world.exam;
  };

  // outdoor taekwondo sparring mat (chapter 4), built on demand
  world.buildDojang = () => {
    if (world.dojang) return world.dojang;
    const C = new THREE.Vector3(3.4, 0, 8.0), H = 3.2;
    const g = new THREE.Group(); g.position.copy(C); scene.add(g);
    const blue = new THREE.MeshStandardMaterial({ color: 0x2d5fb0, roughness: 0.85 });
    const red = new THREE.MeshStandardMaterial({ color: 0xc23a33, roughness: 0.85 });
    const outer = m(new THREE.BoxGeometry(H * 2 + 1.6, 0.05, H * 2 + 1.6), red); outer.position.y = 0.025; g.add(outer);
    const inner = m(new THREE.BoxGeometry(H * 2, 0.06, H * 2), blue); inner.position.y = 0.03; g.add(inner);
    // seams between foam tiles
    const seam = new THREE.MeshBasicMaterial({ color: 0x24508f });
    for (let i = -2; i <= 2; i++) for (const rot of [0, 1]) { const l = m(new THREE.PlaneGeometry(rot ? H * 2 : 0.012, rot ? 0.012 : H * 2), seam, false); l.rotation.x = -Math.PI / 2; l.position.set(rot ? 0 : i * 1.28, 0.061, rot ? i * 1.28 : 0); g.add(l); }
    // marks for the two fighters
    for (const [z, c] of [[1.0, 0xc23a33], [-1.0, 0x2d5fb0]]) { const mk = m(new THREE.PlaneGeometry(0.5, 0.06), new THREE.MeshBasicMaterial({ color: c === 0x2d5fb0 ? 0xffffff : c }), false); mk.rotation.x = -Math.PI / 2; mk.position.set(0, 0.062, z); g.add(mk); }
    const banner = m(new THREE.PlaneGeometry(3.2, 0.7), new THREE.MeshStandardMaterial({ map: textLabel('태권도 겨루기', { w: 640, h: 140, bg: '#f6f2e2', fg: '#b3261e', font: 'bold 84px "Noto Sans KR",sans-serif', border: '#1f2f5a' }), roughness: 0.7, side: THREE.DoubleSide }), false);
    banner.position.set(0, 2.4, -H - 1.2); g.add(banner);
    for (const sx of [-1.7, 1.7]) { const p = m(new THREE.CylinderGeometry(0.05, 0.05, 2.8, 10), new THREE.MeshStandardMaterial({ color: 0x555a50, metalness: 0.5, roughness: 0.5 })); p.position.set(sx, 1.4, -H - 1.2); g.add(p); }
    world.dojang = { group: g, center: C, half: H };
    return world.dojang;
  };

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

  // ---- the countryside seen from a fighter jet: forests, farmland, villages, a river and roads ----
  // Built on demand and only shown when the camera is up in the air, so ground battles pay nothing for it.
  world.buildFarLand = () => {
    if (world.farLand) return world.farLand;
    const G = new THREE.Group(); G.visible = false; scene.add(G); world.farLand = G;
    const R = rng(9091), C = new THREE.Vector3(0, 0, -170), d = new THREE.Object3D(), col = new THREE.Color();
    const noise = (x, z) => Math.sin(x * 0.0061 + 1.3) * Math.cos(z * 0.0053) + 0.6 * Math.sin(x * 0.013 + z * 0.011) + 0.35 * Math.sin(z * 0.029 - x * 0.021);
    const keepOut = (x, z) => (Math.abs(x) < 150 && z > C.z - 160 && z < 90) || (Math.abs(x) < 90 && Math.abs(z) < 90) || Math.hypot(x, z - C.z) < 175;
    // river: a winding band crossing the whole map north of the front
    const riverZ = (x) => C.z - 560 + Math.sin(x * 0.004) * 140 + Math.sin(x * 0.011 + 2) * 40;
    const nearRiver = (x, z) => Math.abs(z - riverZ(x)) < 45;
    // forests (clumps of low-poly conifers and round broadleaf crowns)
    const nT = lite ? 3500 : ultra ? 13000 : 9000;
    // shaded, lumpy far-tree shapes: vertex colour darkens toward the base (self-shadowed canopy)
    const shadeY = (g, h) => { const P = g.attributes.position, c = new Float32Array(P.count * 3); for (let i = 0; i < P.count; i++) { const k = 0.45 + 0.6 * Math.min(1, Math.max(0, P.getY(i) / h)); c[i * 3] = c[i * 3 + 1] = c[i * 3 + 2] = k; } g.setAttribute('color', new THREE.BufferAttribute(c, 3)); return g; };
    const lumpy = (g, amt, seed) => { const P = g.attributes.position; for (let i = 0; i < P.count; i++) { const x = P.getX(i), y = P.getY(i), z = P.getZ(i), n = 1 + amt * Math.sin(x * 7.1 + seed) * Math.sin(y * 6.3 + z * 5.7 + seed * 2); P.setXYZ(i, x * n, y * (1 + (n - 1) * 0.6), z * n); } return g; };
    const tier = (r, h, y) => { const g = new THREE.ConeGeometry(r, h, 9, 1, true); g.translate(0, y + h / 2, 0); return lumpy(g, 0.08, y * 9); };
    const cone = mergeGeos([tier(0.62, 0.5, 0.0), tier(0.5, 0.45, 0.3), tier(0.36, 0.4, 0.55), tier(0.2, 0.3, 0.78)]);
    cone.computeVertexNormals(); shadeY(cone, 1.08);
    const blob = (r, x, y, z, sd) => { const g = new THREE.SphereGeometry(r, 9, 7); lumpy(g, 0.13, sd); g.translate(x, y, z); return g; };
    const ball = mergeGeos([blob(0.72, 0, 0.95, 0, 1), blob(0.55, 0.5, 0.8, 0.22, 2), blob(0.55, -0.45, 0.85, -0.25, 3), blob(0.5, 0.05, 1.35, 0.08, 4), blob(0.45, -0.1, 0.75, 0.55, 5)]);
    ball.computeVertexNormals(); shadeY(ball, 1.8);
    const treeM = new THREE.MeshStandardMaterial({ roughness: 0.92, vertexColors: true });
    const cones = new THREE.InstancedMesh(cone, treeM, nT), balls = new THREE.InstancedMesh(ball, treeM, nT);
    let nc = 0, nb = 0, tries = 0;
    const leafC = [0x2b4a26, 0x35562c, 0x3f6232, 0x27401f, 0x4b6a34, 0x5e6a30];
    while (nc + nb < nT * 2 - 2 && tries++ < nT * 12) {
      const a = R() * Math.PI * 2, r = 140 + Math.sqrt(R()) * 1750, x = Math.sin(a) * r, z = C.z + Math.cos(a) * r;
      if (Math.abs(x) > 1950 || Math.abs(z) > 1950) continue;
      if (noise(x, z) < 0.05 || keepOut(x, z) || nearRiver(x, z)) continue;
      const isCone = R() < 0.55, sc = 5 + R() * 6;
      col.set(leafC[Math.floor(R() * leafC.length)]).multiplyScalar(0.85 + R() * 0.3);
      if (isCone && nc < nT) { d.position.set(x, -0.5, z); d.rotation.set(0, R() * 6, 0); d.scale.set(sc * 0.95, sc * 2.1, sc * 0.95); d.updateMatrix(); cones.setMatrixAt(nc, d.matrix); cones.setColorAt(nc++, col); }
      else if (nb < nT) { d.position.set(x, -0.5, z); d.rotation.set(0, R() * 6, 0); d.scale.set(sc * 0.95, sc * (0.7 + R() * 0.25), sc * 0.95); d.updateMatrix(); balls.setMatrixAt(nb, d.matrix); balls.setColorAt(nb++, col); }
    }
    cones.count = nc; balls.count = nb; G.add(cones, balls);
    // farmland: patchwork of fields in the open country
    const nF = lite ? 260 : 600, fieldG = new THREE.PlaneGeometry(1, 1); fieldG.rotateX(-Math.PI / 2);
    const fields = new THREE.InstancedMesh(fieldG, new THREE.MeshStandardMaterial({ roughness: 1, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), nF);
    const fieldC = [0x8a8a3a, 0x6f8a3a, 0x9a8048, 0x5d7a34, 0xa59a52, 0x7a6a42, 0x4f6e2e];
    let nf = 0; tries = 0;
    while (nf < nF && tries++ < nF * 20) {
      const x = (R() - 0.5) * 3600, z = C.z + (R() - 0.5) * 3600;
      if (noise(x, z) > 0.0 || keepOut(x, z) || nearRiver(x, z)) continue;
      d.position.set(x, 0.15, z); d.rotation.set(0, Math.floor(R() * 4) * 0.4 + (R() - 0.5) * 0.2, 0); d.scale.set(40 + R() * 70, 1, 30 + R() * 50); d.updateMatrix();
      fields.setMatrixAt(nf, d.matrix); fields.setColorAt(nf++, col.set(fieldC[Math.floor(R() * fieldC.length)]));
    }
    fields.count = nf; G.add(fields);
    // villages: small clusters of houses with red, blue and grey roofs
    const nH = lite ? 160 : 360, houseG = new THREE.BoxGeometry(1, 1, 1); houseG.translate(0, 0.5, 0);
    const roofG = new THREE.CylinderGeometry(0.0, 0.75, 1, 4, 1); roofG.rotateY(Math.PI / 4); roofG.scale(1, 1, 1); roofG.translate(0, 0.5, 0);
    const houses = new THREE.InstancedMesh(houseG, new THREE.MeshStandardMaterial({ roughness: 0.9 }), nH);
    const roofs = new THREE.InstancedMesh(roofG, new THREE.MeshStandardMaterial({ roughness: 0.7, flatShading: true }), nH);
    const roofC = [0x9a3a2e, 0x3d5a8a, 0x6a6a6a, 0x7a3a2a, 0x2f6a6a];
    let nh = 0;
    for (let v = 0; v < 24 && nh < nH; v++) {
      let vx = 0, vz = 0, ok = false;
      for (let t = 0; t < 40 && !ok; t++) { vx = (R() - 0.5) * 3200; vz = C.z + (R() - 0.5) * 3200; ok = !keepOut(vx, vz) && !nearRiver(vx, vz) && Math.hypot(vx, vz - C.z) > 300; }
      if (!ok) continue;
      const n = 8 + Math.floor(R() * 12), rc = roofC[Math.floor(R() * roofC.length)];
      for (let i = 0; i < n && nh < nH; i++) {
        const x = vx + (R() - 0.5) * 90, z = vz + (R() - 0.5) * 90, w = 7 + R() * 6, l = 9 + R() * 8, h = 4 + R() * 3, ry = Math.floor(R() * 2) * Math.PI / 2 + (R() - 0.5) * 0.3;
        d.position.set(x, 0, z); d.rotation.set(0, ry, 0); d.scale.set(w, h, l); d.updateMatrix(); houses.setMatrixAt(nh, d.matrix); houses.setColorAt(nh, col.set(R() < 0.5 ? 0xd8d0bc : 0xc4b49a));
        d.position.y = h; d.scale.set(w * 1.05, 2.6 + R(), l * 1.05); d.updateMatrix(); roofs.setMatrixAt(nh, d.matrix); roofs.setColorAt(nh++, col.set(rc).multiplyScalar(0.85 + R() * 0.3));
      }
    }
    houses.count = roofs.count = nh; G.add(houses, roofs);
    // river and roads as ribbons that follow a path
    const ribbon = (pts, width, mat, y) => {
      const pos = [], idx = [];
      for (let i = 0; i < pts.length; i++) {
        const p = pts[i], q = pts[Math.min(pts.length - 1, i + 1)], o = pts[Math.max(0, i - 1)];
        const dx = q[0] - o[0], dz = q[1] - o[1], L = Math.hypot(dx, dz) || 1, nx = -dz / L * width / 2, nz = dx / L * width / 2;
        pos.push(p[0] + nx, y, p[1] + nz, p[0] - nx, y, p[1] - nz);
        if (i) { const b = (i - 1) * 2; idx.push(b, b + 1, b + 2, b + 1, b + 3, b + 2); }
      }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
      const me = new THREE.Mesh(g, mat); me.receiveShadow = false; G.add(me); return me;
    };
    const riverPts = []; for (let x = -2000; x <= 2000; x += 40) riverPts.push([x, riverZ(x)]);
    const water = new THREE.MeshStandardMaterial({ color: 0x3d5f6e, roughness: 0.15, metalness: 0.2, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 });
    ribbon(riverPts, 55, water, 0.25);
    ribbon(riverPts, 75, new THREE.MeshStandardMaterial({ color: 0x8a7f62, roughness: 1, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2.5, polygonOffsetUnits: -2.5 }), 0.2);
    const roadM = new THREE.MeshStandardMaterial({ color: 0x5e5a52, roughness: 1, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2.5, polygonOffsetUnits: -2.5 });
    for (let k = 0; k < 4; k++) {
      const pts = [], hz = (k - 1.5) * 700, horiz = k % 2 === 0;
      for (let t = -2000; t <= 2000; t += 50) {
        const w = Math.sin(t * 0.003 + k) * 120;
        const x = horiz ? t : hz + w, z = horiz ? C.z + 500 * (k ? 1 : -1.6) + w : C.z + t;
        pts.push([x, z]);
      }
      // keep roads off the battlefield itself
      let run = [];
      for (const pt of [...pts, null]) {
        if (pt && !keepOut(pt[0], pt[1]) && !nearRiver(pt[0], pt[1])) { run.push(pt); continue; }
        if (run.length > 3) ribbon(run, 10, roadM, 0.22);
        run = [];
      }
    }
    return G;
  };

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
