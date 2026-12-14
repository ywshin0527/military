// Procedural textures (canvas based) – no external image files needed.
import * as THREE from 'three';

function canvas(w, h = w) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return [c, c.getContext('2d')];
}

// deterministic random
export function rng(seed = 1) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6D2B79F5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// value noise
function makeNoise(seed) {
  const r = rng(seed);
  const p = new Float32Array(256 * 256);
  for (let i = 0; i < p.length; i++) p[i] = r();
  const at = (x, y) => p[((y & 255) << 8) | (x & 255)];
  const sm = t => t * t * (3 - 2 * t);
  const n = (x, y) => {
    const xi = Math.floor(x), yi = Math.floor(y);
    const xf = sm(x - xi), yf = sm(y - yi);
    const a = at(xi, yi), b = at(xi + 1, yi), c = at(xi, yi + 1), d = at(xi + 1, yi + 1);
    return a + (b - a) * xf + (c - a) * yf + (a - b - c + d) * xf * yf;
  };
  return (x, y, oct = 4) => {
    let v = 0, amp = 0.5, f = 1, tot = 0;
    for (let i = 0; i < oct; i++) { v += n(x * f, y * f) * amp; tot += amp; amp *= 0.5; f *= 2; }
    return v / tot;
  };
}

function tex(c, { repeat = 1, srgb = true, aniso = 8 } = {}) {
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeat, repeat);
  t.anisotropy = aniso;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// Korean-army style digital (granite) camouflage
export function camoTexture(seed = 7, size = 512) {
  const [c, g] = canvas(size);
  const noise = makeNoise(seed);
  const cols = ['#68744f', '#878a66', '#46523a', '#2e2e27', '#9a9172'];
  const img = g.createImageData(size, size);
  const px = 2; // pixel size of "digital" pattern
  for (let y = 0; y < size; y += px) {
    for (let x = 0; x < size; x += px) {
      const n1 = noise(x / 34, y / 34, 4);
      const n2 = noise(x / 20 + 50, y / 20 + 11, 3);
      let ci = 0;
      if (n1 > 0.62) ci = 3; else if (n1 > 0.54) ci = 2; else if (n2 > 0.58) ci = 4; else if (n2 < 0.4) ci = 1;
      const hex = cols[ci];
      const r = parseInt(hex.slice(1, 3), 16), gg = parseInt(hex.slice(3, 5), 16), b = parseInt(hex.slice(5, 7), 16);
      for (let yy = 0; yy < px; yy++) for (let xx = 0; xx < px; xx++) {
        const i = ((y + yy) * size + (x + xx)) * 4;
        const fab = 0.92 + 0.08 * (((x + xx + y + yy) & 1) ? 1 : 0.6) + (Math.random() - 0.5) * 0.06; // fabric weave
        img.data[i] = r * fab; img.data[i + 1] = gg * fab; img.data[i + 2] = b * fab; img.data[i + 3] = 255;
      }
    }
  }
  g.putImageData(img, 0, 0);
  return tex(c, { repeat: 1 });
}

// fabric normal-ish bump (weave)
export function fabricBump(size = 256) {
  const [c, g] = canvas(size);
  const img = g.createImageData(size, size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const v = 128 + 50 * Math.sin(x * 1.6) * Math.sin(y * 1.6) + (Math.random() - 0.5) * 40;
    const i = (y * size + x) * 4;
    img.data[i] = img.data[i + 1] = img.data[i + 2] = v; img.data[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  return tex(c, { repeat: 6, srgb: false });
}

// Varnished walnut wood (for the rifle furniture)
export function woodTexture(seed = 3, w = 1024, h = 256) {
  const [c, g] = canvas(w, h);
  const noise = makeNoise(seed);
  const img = g.createImageData(w, h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const warp = noise(x / 400, y / 60, 3) * 4;
    const ring = Math.sin((y / h) * 38 + warp * 1.6 + noise(x / 140, y / 30, 2) * 1.5);
    const fine = noise(x / 3, y / 0.9, 2);
    let t = 0.5 + 0.28 * ring + 0.18 * (fine - 0.5) + 0.12 * (noise(x / 160, y / 60, 3) - 0.5);
    t = Math.max(0, Math.min(1, t));
    // reddish walnut palette
    const r = 70 + t * 62, gg = 32 + t * 30, b = 18 + t * 14;
    const i = (y * w + x) * 4;
    img.data[i] = r; img.data[i + 1] = gg; img.data[i + 2] = b; img.data[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  return tex(c);
}

// Generic grime/roughness noise map (non-color)
export function grimeTexture(seed = 11, size = 512, lo = 0.35, hi = 0.75, scale = 60) {
  const [c, g] = canvas(size);
  const noise = makeNoise(seed);
  const img = g.createImageData(size, size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const n = noise(x / scale, y / scale, 5) * 0.75 + Math.random() * 0.25;
    const v = (lo + (hi - lo) * n) * 255;
    const i = (y * size + x) * 4;
    img.data[i] = img.data[i + 1] = img.data[i + 2] = v; img.data[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  return tex(c, { srgb: false });
}

// Parkerized / blued steel color with subtle wear
export function steelTexture(seed = 5, size = 512) {
  const [c, g] = canvas(size);
  const noise = makeNoise(seed);
  const img = g.createImageData(size, size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const n = noise(x / 40, y / 40, 5);
    const speck = Math.random();
    let v = 30 + n * 22 + speck * 8;
    const wear = noise(x / 12 + 99, y / 12, 3) > 0.74 ? 22 : 0;
    const i = (y * size + x) * 4;
    img.data[i] = v + wear; img.data[i + 1] = v + 2 + wear; img.data[i + 2] = v + 5 + wear; img.data[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  return tex(c);
}

export function groundTexture(seed = 21, size = 1024) {
  const [c, g] = canvas(size);
  const noise = makeNoise(seed);
  const img = g.createImageData(size, size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const big = noise(x / 160, y / 160, 4);
    const mid = noise(x / 26, y / 26, 4);
    const grain = Math.random();
    const grass = Math.max(0, Math.min(1, (big - 0.42) * 4));
    // dirt colour vs grass colour
    const dr = 118 + mid * 40 + grain * 18, dg = 98 + mid * 32 + grain * 14, db = 72 + mid * 22 + grain * 10;
    const gr = 70 + mid * 30 + grain * 22, gg = 92 + mid * 40 + grain * 26, gb = 44 + mid * 16 + grain * 8;
    const i = (y * size + x) * 4;
    img.data[i] = dr + (gr - dr) * grass;
    img.data[i + 1] = dg + (gg - dg) * grass;
    img.data[i + 2] = db + (gb - db) * grass;
    img.data[i + 3] = 255;
    // pebbles
    if (grain > 0.996) { img.data[i] = img.data[i + 1] = img.data[i + 2] = 150 + grain * 40; }
  }
  g.putImageData(img, 0, 0);
  return tex(c, { repeat: 40, aniso: 16 });
}

export function concreteTexture(seed = 31, size = 512, base = [176, 172, 160]) {
  const [c, g] = canvas(size);
  const noise = makeNoise(seed);
  const img = g.createImageData(size, size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const n = noise(x / 30, y / 30, 5) * 0.7 + Math.random() * 0.3;
    const stain = noise(x / 120, y / 80 + 7, 3);
    const k = 0.78 + n * 0.3 - (stain > 0.62 ? 0.1 : 0);
    const i = (y * size + x) * 4;
    img.data[i] = base[0] * k; img.data[i + 1] = base[1] * k; img.data[i + 2] = base[2] * k; img.data[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  return tex(c);
}

export function sandbagTexture(size = 256) {
  const [c, g] = canvas(size);
  const noise = makeNoise(41);
  const img = g.createImageData(size, size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const weave = ((x % 4 < 2) ^ (y % 4 < 2)) ? 1 : 0.9;
    const n = noise(x / 20, y / 20, 3);
    const k = (0.75 + n * 0.3) * weave;
    const i = (y * size + x) * 4;
    img.data[i] = 150 * k; img.data[i + 1] = 138 * k; img.data[i + 2] = 100 * k; img.data[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  return tex(c);
}

export function grassBladeTexture() {
  const [c, g] = canvas(128, 128);
  g.clearRect(0, 0, 128, 128);
  const r = rng(3);
  for (let i = 0; i < 28; i++) {
    const x = 10 + r() * 108, h = 50 + r() * 75, lean = (r() - 0.5) * 30;
    const grd = g.createLinearGradient(0, 128, 0, 128 - h);
    grd.addColorStop(0, '#3c4a22'); grd.addColorStop(1, r() > 0.5 ? '#9aa85a' : '#7e9446');
    g.fillStyle = grd;
    g.beginPath();
    g.moveTo(x - 2.5, 128); g.quadraticCurveTo(x + lean * 0.3, 128 - h * 0.5, x + lean, 128 - h);
    g.quadraticCurveTo(x + lean * 0.3 + 1, 128 - h * 0.5, x + 2.5, 128); g.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function textLabel(text, { w = 256, h = 64, bg = '#2e3626', fg = '#111', font = 'bold 40px "Noto Sans KR", "Malgun Gothic", sans-serif', border = null } = {}) {
  const [c, g] = canvas(w, h);
  g.fillStyle = bg; g.fillRect(0, 0, w, h);
  if (border) { g.strokeStyle = border; g.lineWidth = 6; g.strokeRect(3, 3, w - 6, h - 6); }
  g.fillStyle = fg; g.font = font; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(text, w / 2, h / 2 + 2);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

// Korean army rank insignia, drawn on an olive patch
export function rankPatch(rank) {
  const [c, g] = canvas(128, 128);
  g.fillStyle = '#4b5638'; g.fillRect(0, 0, 128, 128);
  g.strokeStyle = '#2c3322'; g.lineWidth = 6; g.strokeRect(3, 3, 122, 122);
  g.fillStyle = '#141414';
  if (rank === 'private') { // 이등병: one bar
    g.fillRect(28, 56, 72, 16);
  } else if (rank === 'pfc') {
    g.fillRect(28, 42, 72, 14); g.fillRect(28, 72, 72, 14);
  } else if (rank === 'cpl') { // 상병: three bars
    g.fillRect(28, 32, 72, 12); g.fillRect(28, 58, 72, 12); g.fillRect(28, 84, 72, 12);
  } else if (rank === 'sgt') { // 병장: four bars
    g.fillRect(28, 24, 72, 11); g.fillRect(28, 47, 72, 11); g.fillRect(28, 70, 72, 11); g.fillRect(28, 93, 72, 11);
  } else {
    // NCO chevrons (하사~원사), 준위 gold diamond, 위관 diamonds, 영관 무궁화, 장성 stars
    const SIL = '#e4e6e8', GOLD = '#e8c84a';
    const chev = (y) => { g.beginPath(); g.moveTo(22, y + 20); g.lineTo(64, y); g.lineTo(106, y + 20); g.lineTo(106, y + 32); g.lineTo(64, y + 12); g.lineTo(22, y + 32); g.closePath(); g.fill(); };
    const star = (cx, cy, r) => { g.beginPath(); for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, rr = i % 2 ? r * 0.45 : r; g.lineTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr); } g.closePath(); g.fill(); };
    const dia = (cx, cy, r) => { g.beginPath(); g.moveTo(cx, cy - r); g.lineTo(cx + r * 0.72, cy); g.lineTo(cx, cy + r); g.lineTo(cx - r * 0.72, cy); g.closePath(); g.fill(); };
    const flower = (cx, cy, r) => { for (let i = 0; i < 5; i++) { const a = -Math.PI / 2 + i * Math.PI * 2 / 5; g.beginPath(); g.arc(cx + Math.cos(a) * r * 0.55, cy + Math.sin(a) * r * 0.55, r * 0.45, 0, Math.PI * 2); g.fill(); } g.save(); g.fillStyle = '#4b5638'; g.beginPath(); g.arc(cx, cy, r * 0.22, 0, Math.PI * 2); g.fill(); g.restore(); };
    const row = (n, fn, r) => { const pos = n === 1 ? [[64, 64]] : n === 2 ? [[40, 64], [88, 64]] : n === 3 ? [[26, 64], [64, 64], [102, 64]] : [[40, 40], [88, 40], [40, 88], [88, 88]]; for (const [x, y] of pos) fn(x, y, r); };
    const NCO = { ssg: 1, sfc: 2, msg: 3, sgm: 3 };
    if (NCO[rank]) {
      const n = NCO[rank], y0 = 64 - (n * 26) / 2 - 4;
      for (let i = 0; i < n; i++) chev(y0 + i * 26);
      if (rank === 'sgm') { g.fillStyle = GOLD; star(64, 108, 11); }
    } else if (rank === 'wo') { g.fillStyle = GOLD; dia(64, 64, 34); }
    else if (rank === 'lt2' || rank === 'lt1' || rank === 'cpt') { g.fillStyle = SIL; row({ lt2: 1, lt1: 2, cpt: 3 }[rank], dia, rank === 'cpt' ? 22 : 28); }
    else if (rank === 'maj' || rank === 'ltc' || rank === 'col') { g.fillStyle = SIL; row({ maj: 1, ltc: 2, col: 3 }[rank], flower, rank === 'col' ? 22 : 26); }
    else if (rank === 'bg' || rank === 'mg' || rank === 'ltg' || rank === 'gen4') { g.fillStyle = SIL; row({ bg: 1, mg: 2, ltg: 3, gen4: 4 }[rank], star, rank === 'ltg' ? 19 : 24); }
    else if (rank === 'gen') { // 원수: five gold stars
      g.fillStyle = GOLD;
      star(64, 34, 17); star(36, 62, 15); star(92, 62, 15); star(44, 96, 15); star(84, 96, 15);
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function targetTexture() {
  const [c, g] = canvas(256, 512);
  g.fillStyle = '#4f6a35'; g.fillRect(0, 0, 256, 512);
  const noise = makeNoise(77);
  const img = g.getImageData(0, 0, 256, 512);
  for (let y = 0; y < 512; y++) for (let x = 0; x < 256; x++) {
    const k = 0.85 + noise(x / 18, y / 18, 3) * 0.25;
    const i = (y * 256 + x) * 4;
    img.data[i] *= k; img.data[i + 1] *= k; img.data[i + 2] *= k;
  }
  g.putImageData(img, 0, 0);
  // scoring rings (white chalk)
  g.strokeStyle = 'rgba(235,235,220,0.75)'; g.lineWidth = 4;
  for (const r of [26, 52, 80]) { g.beginPath(); g.arc(128, 250, r, 0, Math.PI * 2); g.stroke(); }
  g.fillStyle = 'rgba(235,235,220,0.8)'; g.beginPath(); g.arc(128, 250, 6, 0, Math.PI * 2); g.fill();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function flagTexture() {
  // Taegukgi (Korean national flag)
  const W = 768, H = 512;
  const [c, g] = canvas(W, H);
  g.fillStyle = '#fafafa'; g.fillRect(0, 0, W, H);
  const cx = W / 2, cy = H / 2, R = H / 4;
  g.save(); g.translate(cx, cy); g.rotate(Math.atan2(2, 3));
  g.fillStyle = '#cd2e3a';
  g.beginPath(); g.arc(0, 0, R, Math.PI, 0); g.fill();
  g.fillStyle = '#0047a0';
  g.beginPath(); g.arc(0, 0, R, 0, Math.PI); g.fill();
  g.fillStyle = '#cd2e3a'; g.beginPath(); g.arc(-R / 2, 0, R / 2, 0, Math.PI * 2); g.fill();
  g.fillStyle = '#0047a0'; g.beginPath(); g.arc(R / 2, 0, R / 2, 0, Math.PI * 2); g.fill();
  g.restore();
  // trigrams: patterns of solid(1)/broken(0) bars, from inner to outer
  const tri = [[1, 1, 1], [0, 1, 0], [1, 0, 1], [0, 0, 0]];
  const ang = [Math.atan2(-2, -3), Math.atan2(2, 3), Math.atan2(-2, 3), Math.atan2(2, -3)];
  const bw = R, bh = R / 6, gap = R / 12;
  g.fillStyle = '#111';
  tri.forEach((bars, k) => {
    g.save(); g.translate(cx, cy); g.rotate(ang[k]);
    for (let i = 0; i < 3; i++) {
      const d = R * 1.5 + i * (bh + gap);
      g.save(); g.translate(d, 0); g.rotate(Math.PI / 2);
      if (bars[i]) g.fillRect(-bw / 2, -bh / 2, bw, bh);
      else { g.fillRect(-bw / 2, -bh / 2, bw / 2 - gap / 2, bh); g.fillRect(gap / 2, -bh / 2, bw / 2 - gap / 2, bh); }
      g.restore();
    }
    g.restore();
  });
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function radialSprite(inner = 'rgba(255,240,200,1)', outer = 'rgba(255,140,30,0)', size = 128, star = false) {
  const [c, g] = canvas(size);
  const grd = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  grd.addColorStop(0, inner); grd.addColorStop(0.35, inner.replace(/[\d.]+\)$/, '0.7)')); grd.addColorStop(1, outer);
  g.fillStyle = grd; g.fillRect(0, 0, size, size);
  if (star) {
    g.globalCompositeOperation = 'lighter';
    g.fillStyle = 'rgba(255,220,150,0.9)';
    for (let i = 0; i < 6; i++) {
      g.save(); g.translate(size / 2, size / 2); g.rotate(i * Math.PI / 3 + 0.3);
      g.beginPath(); g.moveTo(0, -4); g.lineTo(size * 0.5, 0); g.lineTo(0, 4); g.fill(); g.restore();
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// Gradient sky for image-based lighting (equirect)
export function envTexture() {
  const [c, g] = canvas(512, 256);
  const grd = g.createLinearGradient(0, 0, 0, 256);
  grd.addColorStop(0, '#6e9bd1');
  grd.addColorStop(0.42, '#bcd2e6');
  grd.addColorStop(0.5, '#f3d9b0');
  grd.addColorStop(0.52, '#7d7a62');
  grd.addColorStop(1, '#4a4636');
  g.fillStyle = grd; g.fillRect(0, 0, 512, 256);
  // the sun (low, morning)
  const sx = 380, sy = 108;
  const sg = g.createRadialGradient(sx, sy, 0, sx, sy, 60);
  sg.addColorStop(0, 'rgba(255,250,230,1)'); sg.addColorStop(1, 'rgba(255,220,160,0)');
  g.fillStyle = sg; g.fillRect(0, 0, 512, 256);
  const t = new THREE.CanvasTexture(c);
  t.mapping = THREE.EquirectangularReflectionMapping;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function bulletHoleTexture() {
  const [c, g] = canvas(64);
  const grd = g.createRadialGradient(32, 32, 0, 32, 32, 30);
  grd.addColorStop(0, 'rgba(0,0,0,1)'); grd.addColorStop(0.25, 'rgba(10,8,5,1)');
  grd.addColorStop(0.4, 'rgba(60,45,25,0.7)'); grd.addColorStop(1, 'rgba(60,45,25,0)');
  g.fillStyle = grd; g.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
