// Realistic-ish trees: canopies made of many alpha-tested "leaf cluster" cards (canvas-painted leaves),
// shaded darker toward the inside, with soft spherical normals; tapered trunks and branches with bark textures.
import * as THREE from 'three';
import { rng } from './textures.js';

function canvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')]; }
function tex(c, srgb = true) { const t = new THREE.CanvasTexture(c); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; }

// a cluster of individual leaves on a transparent card
function leafClusterTexture({ seed = 1, n = 300, size = 256, len = [11, 20], wid = 0.42, cols, radius = 0.46, twigs = true }) {
  const [c, g] = canvas(size, size); const r = rng(seed);
  if (twigs) { g.strokeStyle = 'rgba(70,52,34,1)'; g.lineCap = 'round'; for (let i = 0; i < 5; i++) { const a = r() * 6.28; g.lineWidth = 1.5 + r() * 1.5; g.beginPath(); g.moveTo(size / 2, size / 2); g.quadraticCurveTo(size / 2 + Math.cos(a + 0.4) * size * 0.2, size / 2 + Math.sin(a + 0.4) * size * 0.2, size / 2 + Math.cos(a) * size * 0.4, size / 2 + Math.sin(a) * size * 0.4); g.stroke(); } }
  for (let i = 0; i < n; i++) {
    // leaves crowd toward the centre, sparse at the rim → ragged silhouette
    const a = r() * Math.PI * 2, d = Math.pow(r(), 0.65) * radius * size;
    const x = size / 2 + Math.cos(a) * d, y = size / 2 + Math.sin(a) * d;
    const L = len[0] + r() * (len[1] - len[0]), W = L * wid, rot = a + (r() - 0.5) * 1.6;
    const base = cols[Math.floor(r() * cols.length)], k = 0.75 + r() * 0.45;
    const cc = new THREE.Color(base).multiplyScalar(k);
    g.save(); g.translate(x, y); g.rotate(rot);
    g.fillStyle = `rgb(${cc.r * 255 | 0},${cc.g * 255 | 0},${cc.b * 255 | 0})`;
    g.beginPath(); g.moveTo(-L / 2, 0); g.quadraticCurveTo(0, -W, L / 2, 0); g.quadraticCurveTo(0, W, -L / 2, 0); g.fill();
    // midrib + light edge
    g.strokeStyle = 'rgba(255,255,220,0.18)'; g.lineWidth = 1; g.beginPath(); g.moveTo(-L / 2, 0); g.lineTo(L / 2, 0); g.stroke();
    g.fillStyle = 'rgba(255,255,230,0.10)'; g.beginPath(); g.moveTo(-L / 2, 0); g.quadraticCurveTo(0, -W, L / 2, 0); g.quadraticCurveTo(0, -W * 0.3, -L / 2, 0); g.fill();
    g.restore();
  }
  const t = tex(c); t.generateMipmaps = true; return t;
}
// pine branch: a twig with radiating needles
function needleTexture(seed = 5, size = 256) {
  const [c, g] = canvas(size, size); const r = rng(seed);
  g.lineCap = 'round';
  for (let b = 0; b < 3; b++) {
    const y0 = size * (0.3 + b * 0.2);
    g.strokeStyle = '#4a3624'; g.lineWidth = 3; g.beginPath(); g.moveTo(size * 0.05, y0); g.lineTo(size * 0.95, y0 + (r() - 0.5) * 20); g.stroke();
    for (let i = 0; i < 240; i++) {
      const x = size * (0.07 + r() * 0.86), y = y0 + (x / size - 0.5) * 6, a = (r() < 0.5 ? -1 : 1) * (0.5 + r() * 0.9), L = 18 + r() * 22 * (1 - Math.abs(x / size - 0.5));
      const cc = new THREE.Color([0x24401f, 0x2e4f25, 0x1d3519, 0x3a5a2c][Math.floor(r() * 4)]).multiplyScalar(0.8 + r() * 0.4);
      g.strokeStyle = `rgb(${cc.r * 255 | 0},${cc.g * 255 | 0},${cc.b * 255 | 0})`; g.lineWidth = 1.6;
      g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * L * 0.4, y + Math.sin(a) * L); g.stroke();
    }
  }
  return tex(c);
}
function barkTexture(seed, base, dark, birch = false) {
  const [c, g] = canvas(128, 512); const r = rng(seed);
  g.fillStyle = base; g.fillRect(0, 0, 128, 512);
  for (let i = 0; i < (birch ? 40 : 120); i++) {
    const x = r() * 128, y = r() * 512;
    if (birch) { g.fillStyle = dark; g.fillRect(x, y, 10 + r() * 30, 2 + r() * 5); }
    else { g.strokeStyle = dark; g.lineWidth = 1 + r() * 3; g.beginPath(); g.moveTo(x, y); g.lineTo(x + (r() - 0.5) * 8, y + 20 + r() * 60); g.stroke(); }
  }
  const t = tex(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
}

// merge geometries that all carry position/normal/uv/color
function merge(list) {
  let n = 0; for (const g of list) n += g.attributes.position.count;
  const P = new Float32Array(n * 3), N = new Float32Array(n * 3), U = new Float32Array(n * 2), C = new Float32Array(n * 3); const I = [];
  let o = 0;
  for (const g of list) {
    const cnt = g.attributes.position.count;
    P.set(g.attributes.position.array, o * 3); N.set(g.attributes.normal.array, o * 3); U.set(g.attributes.uv.array, o * 2);
    if (g.attributes.color) C.set(g.attributes.color.array, o * 3); else C.fill(1, o * 3, (o + cnt) * 3);
    const idx = g.index ? g.index.array : [...Array(cnt).keys()]; for (const i of idx) I.push(i + o);
    o += cnt;
  }
  const m = new THREE.BufferGeometry();
  m.setAttribute('position', new THREE.BufferAttribute(P, 3)); m.setAttribute('normal', new THREE.BufferAttribute(N, 3));
  m.setAttribute('uv', new THREE.BufferAttribute(U, 2)); m.setAttribute('color', new THREE.BufferAttribute(C, 3)); m.setIndex(I);
  m.computeBoundingSphere(); return m;
}
// tapered limb from a to b
function limb(a, b, r0, r1, seg = 8, vRep = 1) {
  const d = b.clone().sub(a), len = d.length();
  const g = new THREE.CylinderGeometry(r1, r0, len, seg, 3, true);
  const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setY(i, uv.getY(i) * len * vRep);
  g.translate(0, len / 2, 0);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()));
  g.translate(a.x, a.y, a.z);
  return g;
}
// canopy of leaf cards inside an ellipsoid; normals point away from the canopy centre (soft, volumetric light)
function canopy(seed, center, rad, cards, size, { outward = 0.6, droop = 0 } = {}) {
  const r = rng(seed), geos = [];
  const q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), cn = new THREE.Vector3();
  for (let i = 0; i < cards; i++) {
    // points biased toward the outer shell
    const u = r() * 2 - 1, th = r() * Math.PI * 2, s = Math.sqrt(1 - u * u), shell = 0.45 + 0.55 * Math.pow(r(), 0.45);
    const p = new THREE.Vector3(Math.cos(th) * s * rad.x, u * rad.y, Math.sin(th) * s * rad.z).multiplyScalar(shell).add(center);
    const sz = size * (0.75 + r() * 0.5);
    const g = new THREE.PlaneGeometry(sz, sz);
    e.set((r() - 0.5) * 2.4 - droop, r() * Math.PI * 2, (r() - 0.5) * 1.2); q.setFromEuler(e); g.applyQuaternion(q);
    g.translate(p.x, p.y, p.z);
    const pos = g.attributes.position, nor = g.attributes.normal, col = new Float32Array(pos.count * 3);
    for (let k = 0; k < pos.count; k++) {
      v.fromBufferAttribute(pos, k); cn.copy(v).sub(center).divide(rad);
      const out = Math.min(1, cn.length());
      const n = cn.clone().normalize().multiplyScalar(outward).add(new THREE.Vector3(0, 1 - outward, 0)).normalize();
      nor.setXYZ(k, n.x, n.y, n.z);
      // ambient occlusion: inner and lower leaves are darker, top-outer ones sunlit
      const ao = THREE.MathUtils.clamp(0.58 + 0.45 * out + 0.18 * cn.y, 0.42, 1.12);
      col[k * 3] = ao; col[k * 3 + 1] = ao; col[k * 3 + 2] = ao * 0.96;
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    geos.push(g);
  }
  return merge(geos);
}
const V = (x, y, z) => new THREE.Vector3(x, y, z);

export function buildTreeKit(lite = false) {
  const k = lite ? 0.6 : 1;
  const leafMat = (map) => new THREE.MeshStandardMaterial({ map, alphaTest: 0.45, side: THREE.DoubleSide, vertexColors: true, roughness: 0.82, metalness: 0 });
  const barkMat = (map) => new THREE.MeshStandardMaterial({ map, roughness: 0.95, vertexColors: true });
  const broadTex = leafClusterTexture({ seed: 11, cols: [0x4a7a2c, 0x5c8c34, 0x3b6a25, 0x6f9a3c, 0x53812f] });
  const birchTex = leafClusterTexture({ seed: 12, n: 320, len: [8, 14], wid: 0.55, cols: [0x7aa23c, 0x8fb447, 0x6a9433, 0xa3b84a] });
  const bushTex = leafClusterTexture({ seed: 13, n: 200, len: [9, 15], cols: [0x37602a, 0x46702f, 0x2d5224], twigs: false, radius: 0.48 });
  const pineTex = needleTexture(14);
  const oakBark = barkTexture(21, '#5a4634', 'rgba(40,30,22,0.8)'), pineBark = barkTexture(22, '#5a4434', 'rgba(40,28,20,0.85)'), birchBark = barkTexture(23, '#dcd8cc', 'rgba(30,28,26,0.9)', true);
  const kits = {};
  // broadleaf (참나무류): tall trunk forking into big limbs, rounded dense crown like the reference photo
  kits.oak = [0, 1].map(v => {
    const r = rng(40 + v);
    const parts = [limb(V(0, 0, 0), V(0.1, 3.2, 0), 0.32, 0.22, 10, 1.4)];
    for (let i = 0; i < 6; i++) { const a = i / 6 * 6.28 + r(); const top = V(Math.cos(a) * (1.6 + r()), 5.0 + r() * 1.6, Math.sin(a) * (1.6 + r())); parts.push(limb(V(0.1, 2.8 + r() * 0.6, 0), top, 0.15, 0.05, 7)); }
    parts.push(limb(V(0.1, 3.0, 0), V(0, 7.6, 0.2), 0.17, 0.05, 7));
    return { trunk: merge(parts), bark: barkMat(oakBark), leaves: canopy(50 + v, V(0, 6.0, 0), V(3.6, 3.0, 3.6), Math.round(150 * k), 2.5), leaf: leafMat(broadTex), colors: [0xffffff, 0xf0ffe0, 0xe6f2d0, 0xfff4d8] };
  });
  // birch: slim white trunk, airy narrow crown
  kits.birch = [0].map(v => {
    const r = rng(60);
    const parts = [limb(V(0, 0, 0), V(0.15, 7.5, 0), 0.13, 0.05, 8, 1.2)];
    for (let i = 0; i < 5; i++) { const a = r() * 6.28, y = 3.5 + i * 0.8; parts.push(limb(V(0.05, y, 0), V(Math.cos(a) * 1.2, y + 1.3, Math.sin(a) * 1.2), 0.05, 0.02, 5)); }
    return { trunk: merge(parts), bark: barkMat(birchBark), leaves: canopy(61, V(0.1, 6.0, 0), V(1.8, 2.7, 1.8), Math.round(85 * k), 1.7, { outward: 0.5 }), leaf: leafMat(birchTex), colors: [0xffffff, 0xf6ffe4, 0xfff0c8] };
  });
  // pine: straight trunk, whorls of drooping needle branches getting smaller toward the top
  kits.pine = [0, 1].map(v => {
    const r = rng(70 + v), cards = [], H = 9;
    const parts = [limb(V(0, 0, 0), V(0, H, 0), 0.24, 0.04, 8, 1.3)];
    const tiers = Math.round(9 * (lite ? 0.7 : 1));
    for (let t = 0; t < tiers; t++) {
      const y = 2.0 + t * (H - 2.4) / tiers, reach = 2.3 * (1 - t / tiers) + 0.4, n = 9 + (lite ? 0 : 3);
      for (let i = 0; i < n; i++) {
        const a = i / n * 6.28 + r() * 0.6 + t;
        const g = new THREE.PlaneGeometry(reach * 1.25, reach * 0.95);
        g.translate(reach * 0.6, 0, 0); g.rotateX(-Math.PI / 2 + 0.25); g.rotateZ(-0.35 - r() * 0.2); g.rotateY(-a); g.translate(0, y, 0);
        const pos = g.attributes.position, nor = g.attributes.normal, col = new Float32Array(pos.count * 3);
        for (let q = 0; q < pos.count; q++) {
          const x = pos.getX(q), z = pos.getZ(q), d = Math.hypot(x, z); const n3 = new THREE.Vector3(x, 0.8 * reach, z).normalize(); nor.setXYZ(q, n3.x, n3.y, n3.z);
          const ao = THREE.MathUtils.clamp(0.6 + 0.35 * d / reach + 0.2 * t / tiers, 0.45, 1.1); col[q * 3] = ao; col[q * 3 + 1] = ao; col[q * 3 + 2] = ao;
        }
        g.setAttribute('color', new THREE.BufferAttribute(col, 3)); cards.push(g);
        if (t < tiers - 2 && i % 2 === 0) parts.push(limb(V(0, y, 0), V(Math.cos(a) * reach * 0.7, y - 0.3, -Math.sin(a) * reach * 0.7), 0.05, 0.015, 4));
      }
    }
    const tip = new THREE.PlaneGeometry(0.9, 1.4); tip.translate(0, H + 0.3, 0); const tip2 = tip.clone().rotateY(Math.PI / 2);
    for (const tg of [tip, tip2]) { tg.setAttribute('color', new THREE.BufferAttribute(new Float32Array(tg.attributes.position.count * 3).fill(1), 3)); cards.push(tg); }
    return { trunk: merge(parts), bark: barkMat(pineBark), leaves: merge(cards), leaf: leafMat(pineTex), colors: [0xffffff, 0xe8f5e0, 0xf0f0d8] };
  });
  kits.bush = [0].map(() => ({ trunk: null, leaves: canopy(80, V(0, 0.55, 0), V(0.95, 0.6, 0.95), Math.round(30 * k), 1.0, { outward: 0.7 }), leaf: leafMat(bushTex), colors: [0xffffff, 0xeaf6dc, 0xfff2d0] }));
  return kits;
}
