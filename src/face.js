// Hand-painted style face texture, drawn procedurally on a canvas and projected
// onto the front of the head. Redrawn only when the expression changes
// (blink / mouth shape / smile), which keeps the face soft and natural.
import * as THREE from 'three';

export const FACE_BOX = { x0: -0.08, x1: 0.08, y0: -0.11, y1: 0.09 }; // head-space area the canvas covers
const SIZE = 768;

const hex = c => '#' + new THREE.Color(c).getHexString();
function rgba(c, a) { const k = new THREE.Color(c); return `rgba(${Math.round(k.r * 255)},${Math.round(k.g * 255)},${Math.round(k.b * 255)},${a})`; }
function mix(a, b, t) { return new THREE.Color(a).lerp(new THREE.Color(b), t); }

export class FacePainter {
  constructor(p) {
    this.p = p;
    this.canvas = document.createElement('canvas');
    this.canvas.width = this.canvas.height = SIZE;
    this.g = this.canvas.getContext('2d');
    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.texture.anisotropy = 8;
    this.key = '';
    this.E = 1.28 * (p.eyeSize || 1); // eye scale: a touch larger than life reads friendlier
    // skin base (with subtle freckle-free noise) is painted once and reused
    this.base = document.createElement('canvas');
    this.base.width = this.base.height = SIZE;
    this._paintBase(this.base.getContext('2d'));
    this.set({ eyes: 1, mouth: 0, smile: p.smile0 ?? 0.3 });
  }
  // head-space -> canvas pixels
  X(x) { return (x - FACE_BOX.x0) / (FACE_BOX.x1 - FACE_BOX.x0) * SIZE; }
  Y(y) { return (FACE_BOX.y1 - y) / (FACE_BOX.y1 - FACE_BOX.y0) * SIZE; }
  S(d) { return d / (FACE_BOX.x1 - FACE_BOX.x0) * SIZE; }

  set({ eyes, mouth, smile }) {
    const key = `${eyes.toFixed(1)}|${mouth}|${smile.toFixed(1)}`;
    if (key === this.key) return;
    this.key = key;
    const g = this.g;
    g.drawImage(this.base, 0, 0);
    for (const s of [-1, 1]) this._eye(g, s, eyes);
    this._mouth(g, mouth, smile);
    this.texture.needsUpdate = true;
  }

  _blob(g, x, y, rx, ry, color, a) {
    const cx = this.X(x), cy = this.Y(y);
    g.save(); g.translate(cx, cy); g.scale(1, ry / rx);
    const r = this.S(rx);
    const grd = g.createRadialGradient(0, 0, 0, 0, 0, r);
    grd.addColorStop(0, rgba(color, a)); grd.addColorStop(1, rgba(color, 0));
    g.fillStyle = grd; g.beginPath(); g.arc(0, 0, r, 0, Math.PI * 2); g.fill();
    g.restore();
  }

  _paintBase(g) {
    const p = this.p;
    g.fillStyle = hex(p.skin); g.fillRect(0, 0, SIZE, SIZE);
    // very fine skin grain
    const img = g.getImageData(0, 0, SIZE, SIZE);
    for (let i = 0; i < img.data.length; i += 4) { const n = (Math.random() - 0.5) * 5; img.data[i] += n; img.data[i + 1] += n; img.data[i + 2] += n; }
    g.putImageData(img, 0, 0);
    const shade = mix(p.skin, 0x7a4a3a, 0.55), warm = p.blush, light = mix(p.skin, 0xffffff, 0.5);
    for (const s of [-1, 1]) {
      this._blob(g, s * 0.044, -0.03, 0.02, 0.012, warm, 0.13 * (p.blushAmt / 0.3));   // cheeks
      this._blob(g, s * 0.066, 0.02, 0.016, 0.03, shade, 0.12);                          // temples
      this._blob(g, s * 0.05, -0.055, 0.018, 0.012, shade, 0.08);                        // under cheekbone
      this._blob(g, s * 0.031, 0.008, 0.019, 0.012, mix(shade, 0x8a6a70, 0.3), 0.1);       // eye socket
      this._blob(g, s * 0.0135, -0.02, 0.005, 0.016, shade, 0.2);                        // sides of nose
      this._blob(g, s * 0.0072, -0.037, 0.002, 0.0013, 0x4a2820, 0.38);                // nostrils
      this._blob(g, s * 0.031, -0.011, 0.014, 0.005, light, 0.12);                       // under-eye light
    }
    this._blob(g, 0, -0.012, 0.004, 0.02, light, 0.32);     // nose bridge highlight
    this._blob(g, 0, -0.033, 0.0055, 0.0045, warm, 0.25);    // nose tip warmth
    this._blob(g, 0.002, -0.031, 0.0025, 0.002, 0xffffff, 0.35); // nose tip highlight
    this._blob(g, 0, -0.0425, 0.007, 0.0025, shade, 0.16);     // shadow under the nose
    this._blob(g, 0, -0.07, 0.012, 0.0035, shade, 0.28);     // under lower lip
    this._blob(g, 0, 0.05, 0.04, 0.02, light, 0.12);         // forehead
    this._blob(g, 0, -0.086, 0.016, 0.009, light, 0.16);       // chin
    this._blob(g, 0, -0.106, 0.05, 0.01, shade, 0.22);       // under the jaw line
    if (p.stubble) {
      g.save(); g.globalAlpha = 0.08; g.fillStyle = '#3b332e';
      for (let i = 0; i < 2600; i++) {
        const a = Math.random() * Math.PI, r = 0.03 + Math.random() * 0.045;
        const x = Math.cos(a) * r * 1.05, y = -0.05 - Math.sin(a) * r * 0.9;
        if (y > -0.045 || Math.abs(x) > 0.06) continue;
        g.fillRect(this.X(x), this.Y(y), 1.5, 1.5);
      }
      g.restore();
    }
    // eyebrows: many fine hair strokes along a tapered curve
    for (const s of [-1, 1]) {
      const pts = t => { const x = s * (0.012 + t * 0.039); const y = 0.0225 + Math.sin(Math.min(1, t * 1.25) * Math.PI) * 0.0045 + p.browAngle * 0.01 * (t - 0.5) - t * 0.002; return [x, y]; };
      g.save(); g.lineCap = 'round';
      // solid tapered base so the brow reads clearly at a distance
      g.fillStyle = rgba(p.hair, 0.55);
      g.beginPath();
      for (let k = 0; k <= 20; k++) { const t = k / 20; const [x, y] = pts(t); const th = (1 - t * 0.7) * 0.0021 * p.browThick; k ? g.lineTo(this.X(x), this.Y(y + th)) : g.moveTo(this.X(x), this.Y(y + th)); }
      for (let k = 20; k >= 0; k--) { const t = k / 20; const [x, y] = pts(t); const th = (1 - t * 0.7) * 0.0021 * p.browThick; g.lineTo(this.X(x), this.Y(y - th * 0.8)); }
      g.closePath(); g.fill();
      for (let i = 0; i < 900; i++) {
        const t = Math.random();
        const [x, y] = pts(t);
        const thick = (1 - t * 0.75) * 0.0019 * p.browThick;
        const oy = (Math.random() - 0.5) * thick * 2;
        const len = 0.0035 + Math.random() * 0.002;
        const ang = s > 0 ? -0.35 + t * 0.6 : Math.PI + 0.35 - t * 0.6;
        g.strokeStyle = rgba(p.hair, 0.25 + Math.random() * 0.35);
        g.lineWidth = 0.8 + Math.random() * 0.8;
        g.beginPath();
        g.moveTo(this.X(x), this.Y(y + oy));
        g.lineTo(this.X(x + Math.cos(ang) * len), this.Y(y + oy + Math.sin(Math.abs(ang)) * len * 0.3));
        g.stroke();
      }
      g.restore();
    }
  }

  // almond eye outline
  _eyePath(g, s, open) {
    const E = this.E, cx = s * 0.031, cy = 0.003;
    const inner = [cx - s * 0.0128 * E, cy - 0.0008], outer = [cx + s * 0.0138 * E, cy + 0.0018 * E];
    const up = 0.0088 * E * open, lo = 0.006 * E * Math.max(open, 0.25);
    g.beginPath();
    g.moveTo(this.X(inner[0]), this.Y(inner[1]));
    g.bezierCurveTo(this.X(cx - s * 0.007 * E), this.Y(cy + up), this.X(cx + s * 0.006 * E), this.Y(cy + up * 1.08), this.X(outer[0]), this.Y(outer[1]));
    g.bezierCurveTo(this.X(cx + s * 0.007 * E), this.Y(cy - lo), this.X(cx - s * 0.006 * E), this.Y(cy - lo), this.X(inner[0]), this.Y(inner[1]));
    g.closePath();
    return { cx, cy, inner, outer, up, lo };
  }

  _eye(g, s, open) {
    const p = this.p;
    const lineC = mix(p.hair, 0x000000, 0.4);
    if (open < 0.2) {
      // closed: soft lash arc
      const cx = s * 0.031, cy = 0.002;
      g.save(); g.strokeStyle = hex(lineC); g.lineWidth = this.S(0.0013); g.lineCap = 'round';
      g.beginPath(); g.moveTo(this.X(cx - s * 0.012), this.Y(cy + 0.0005));
      g.quadraticCurveTo(this.X(cx), this.Y(cy - 0.0035), this.X(cx + s * 0.0128), this.Y(cy + 0.0012)); g.stroke();
      g.strokeStyle = rgba(0x6b4636, 0.35); g.lineWidth = this.S(0.0005);
      g.beginPath(); g.moveTo(this.X(cx - s * 0.009), this.Y(cy + 0.004)); g.quadraticCurveTo(this.X(cx), this.Y(cy + 0.0025), this.X(cx + s * 0.011), this.Y(cy + 0.0045)); g.stroke();
      g.restore();
      return;
    }
    const e = this._eyePath(g, s, open);
    // sclera
    g.save(); g.clip();
    g.fillStyle = '#f6f2ee'; g.fillRect(0, 0, SIZE, SIZE);
    // iris
    const ix = this.X(e.cx + s * 0.0006), iy = this.Y(e.cy + 0.0008), ir = this.S(0.0071 * this.E);
    let grd = g.createRadialGradient(ix, iy, ir * 0.2, ix, iy, ir);
    const irisC = new THREE.Color(p.iris);
    grd.addColorStop(0, hex(irisC.clone().multiplyScalar(0.55))); grd.addColorStop(0.55, hex(irisC)); grd.addColorStop(0.85, hex(irisC.clone().multiplyScalar(0.75))); grd.addColorStop(1, '#1a110c');
    g.fillStyle = grd; g.beginPath(); g.arc(ix, iy, ir, 0, Math.PI * 2); g.fill();
    // iris lower glow
    grd = g.createRadialGradient(ix, iy + ir * 0.5, 0, ix, iy + ir * 0.5, ir * 0.8);
    grd.addColorStop(0, rgba(irisC.clone().lerp(new THREE.Color(0xd9a066), 0.5), 0.6)); grd.addColorStop(1, rgba(irisC, 0));
    g.fillStyle = grd; g.beginPath(); g.arc(ix, iy, ir, 0, Math.PI * 2); g.fill();
    // pupil
    g.fillStyle = '#0b0706'; g.beginPath(); g.arc(ix, iy, ir * 0.42, 0, Math.PI * 2); g.fill();
    // shadow cast by the upper lid
    grd = g.createLinearGradient(0, this.Y(e.cy + e.up), 0, this.Y(e.cy - 0.001));
    grd.addColorStop(0, 'rgba(60,35,30,0.4)'); grd.addColorStop(1, 'rgba(60,35,30,0)');
    g.fillStyle = grd; g.fillRect(0, 0, SIZE, SIZE);
    // catch-lights
    g.fillStyle = 'rgba(255,255,255,0.98)'; g.beginPath(); g.arc(ix + ir * 0.38, iy - ir * 0.38, ir * 0.3, 0, Math.PI * 2); g.fill();
    g.fillStyle = 'rgba(255,255,255,0.55)'; g.beginPath(); g.arc(ix - ir * 0.3, iy + ir * 0.42, ir * 0.1, 0, Math.PI * 2); g.fill();
    g.restore();
    // upper lash line (thicker toward the outer corner)
    g.save(); g.lineCap = 'round'; g.lineJoin = 'round';
    g.strokeStyle = hex(lineC);
    for (let i = 0; i < 3; i++) {
      g.lineWidth = this.S(0.0009 + i * 0.00045);
      g.beginPath();
      const t0 = 0.15 + i * 0.25;
      g.moveTo(this.X(e.inner[0] + s * 0.024 * t0 * 0.9), this.Y(e.cy + e.up * 0.75 * Math.sin(Math.PI * t0)));
      g.bezierCurveTo(this.X(e.cx + s * 0.001), this.Y(e.cy + e.up * 1.02), this.X(e.cx + s * 0.007), this.Y(e.cy + e.up * 0.95), this.X(e.outer[0] + s * 0.0012), this.Y(e.outer[1] + 0.0008));
      g.stroke();
    }
    // lower lash line (soft)
    g.strokeStyle = rgba(0x5a3a2e, 0.45); g.lineWidth = this.S(0.0005);
    g.beginPath(); g.moveTo(this.X(e.inner[0] + s * 0.003), this.Y(e.inner[1] - 0.001));
    g.bezierCurveTo(this.X(e.cx - s * 0.004), this.Y(e.cy - e.lo * 1.05), this.X(e.cx + s * 0.006), this.Y(e.cy - e.lo * 1.0), this.X(e.outer[0]), this.Y(e.outer[1] - 0.0004));
    g.stroke();
    // eyelid crease
    g.strokeStyle = rgba(0x7a4c3e, 0.35); g.lineWidth = this.S(0.0005);
    g.beginPath(); g.moveTo(this.X(e.cx - s * 0.008), this.Y(e.cy + e.up + 0.0015));
    g.quadraticCurveTo(this.X(e.cx + s * 0.002), this.Y(e.cy + e.up + 0.0042), this.X(e.outer[0] - s * 0.0005), this.Y(e.outer[1] + 0.0035));
    g.stroke();
    // inner corner (caruncle)
    this._blob(g, e.inner[0] + s * 0.0012, e.inner[1] + 0.0002, 0.0014, 0.0011, 0xd88a84, 0.7);
    g.restore();
  }

  _mouth(g, open, smile) {
    const p = this.p;
    const lip = new THREE.Color(p.lips), lipDark = lip.clone().multiplyScalar(0.62), lipLight = lip.clone().lerp(new THREE.Color(0xffffff), 0.25);
    const cy = -0.0525, w = 0.0168, up = smile * 0.0026;
    const gap = [0, 0.0022, 0.0045][open];
    const X = this.X.bind(this), Y = this.Y.bind(this);
    // upper lip
    g.save();
    g.fillStyle = hex(lip.clone().multiplyScalar(0.9));
    g.beginPath();
    g.moveTo(X(-w), Y(cy + up));
    g.bezierCurveTo(X(-w * 0.6), Y(cy + 0.0032), X(-w * 0.25), Y(cy + 0.0052), X(0), Y(cy + 0.0036));
    g.bezierCurveTo(X(w * 0.25), Y(cy + 0.0052), X(w * 0.6), Y(cy + 0.0032), X(w), Y(cy + up));
    g.bezierCurveTo(X(w * 0.5), Y(cy + 0.0004), X(-w * 0.5), Y(cy + 0.0004), X(-w), Y(cy + up));
    g.fill();
    // mouth opening
    if (open) {
      g.fillStyle = '#3a1514';
      g.beginPath();
      g.moveTo(X(-w * 0.85), Y(cy + up * 0.8));
      g.bezierCurveTo(X(-w * 0.4), Y(cy + 0.0004), X(w * 0.4), Y(cy + 0.0004), X(w * 0.85), Y(cy + up * 0.8));
      g.bezierCurveTo(X(w * 0.45), Y(cy - gap * 1.2), X(-w * 0.45), Y(cy - gap * 1.2), X(-w * 0.85), Y(cy + up * 0.8));
      g.fill();
      g.fillStyle = '#efe9e0';
      g.fillRect(X(-w * 0.45), Y(cy + 0.0002), this.S(w * 0.9), this.S(Math.min(0.0016, gap * 0.45)));
    }
    // lower lip
    const ly = cy - gap;
    let grd = g.createLinearGradient(0, Y(ly), 0, Y(ly - 0.0058));
    grd.addColorStop(0, hex(lipDark)); grd.addColorStop(0.35, hex(lip)); grd.addColorStop(1, hex(lip.clone().lerp(new THREE.Color(p.skin), 0.5)));
    g.fillStyle = grd;
    g.beginPath();
    g.moveTo(X(-w * 0.92), Y(cy + up * 0.9));
    g.bezierCurveTo(X(-w * 0.5), Y(ly - 0.0003), X(w * 0.5), Y(ly - 0.0003), X(w * 0.92), Y(cy + up * 0.9));
    g.bezierCurveTo(X(w * 0.55), Y(ly - 0.0062), X(-w * 0.55), Y(ly - 0.0062), X(-w * 0.92), Y(cy + up * 0.9));
    g.fill();
    // lip highlight
    this._blob(g, 0.002, ly - 0.0028, 0.005, 0.0012, 0xffffff, 0.28);
    // lip line
    g.strokeStyle = hex(lipDark.clone().multiplyScalar(0.7)); g.lineWidth = this.S(0.00045); g.lineCap = 'round';
    g.beginPath(); g.moveTo(X(-w), Y(cy + up));
    g.bezierCurveTo(X(-w * 0.45), Y(cy + 0.0002), X(w * 0.45), Y(cy + 0.0002), X(w), Y(cy + up)); g.stroke();
    // corners
    for (const s of [-1, 1]) this._blob(g, s * w * 1.02, cy + up, 0.0018, 0.0012, 0x5a2e28, 0.35);
    g.restore();
  }
}
