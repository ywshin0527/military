// Webtoon-style handsome face: clean almond eyes with a double-lid crease, straight thick brows,
// a nose drawn with a soft bridge shadow, a neat mouth and a slim V-line jaw (shaped in human.js).
// Redrawn only when the expression changes (blink / mouth shape / smile).
import * as THREE from 'three';

export const FACE_BOX = { x0: -0.08, x1: 0.08, y0: -0.11, y1: 0.09 }; // head-space area the canvas covers
const SIZE = 768;

const hex = c => '#' + new THREE.Color(c).getHexString();
function rgba(c, a) { const k = new THREE.Color(c); return `rgba(${Math.round(k.r * 255)},${Math.round(k.g * 255)},${Math.round(k.b * 255)},${a})`; }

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
    this.E = p.eyeSize || 1;
    this.base = document.createElement('canvas');
    this.base.width = this.base.height = SIZE;
    this._paintBase(this.base.getContext('2d'));
    this.set({ eyes: 1, mouth: 0, smile: p.smile0 ?? 0.3 });
  }
  X(x) { return (x - FACE_BOX.x0) / (FACE_BOX.x1 - FACE_BOX.x0) * SIZE; }
  Y(y) { return (FACE_BOX.y1 - y) / (FACE_BOX.y1 - FACE_BOX.y0) * SIZE; }
  S(d) { return d / (FACE_BOX.x1 - FACE_BOX.x0) * SIZE; }

  set({ eyes, mouth, smile }) {
    const key = `${eyes ? 1 : 0}|${mouth}|${smile.toFixed(1)}`;
    if (key === this.key) return;
    this.key = key;
    const g = this.g;
    g.drawImage(this.base, 0, 0);
    for (const s of [-1, 1]) this._eye(g, s, eyes);
    this._mouth(g, mouth, smile);
    this.texture.needsUpdate = true;
  }

  _soft(g, x, y, rx, ry, color, a) {
    const cx = this.X(x), cy = this.Y(y);
    g.save(); g.translate(cx, cy); g.scale(1, ry / rx);
    const R = this.S(rx), grd = g.createRadialGradient(0, 0, 0, 0, 0, R);
    grd.addColorStop(0, rgba(color, a)); grd.addColorStop(1, rgba(color, 0));
    g.fillStyle = grd; g.beginPath(); g.arc(0, 0, R, 0, Math.PI * 2); g.fill(); g.restore();
  }
  _line(g, pts, w, color, a = 1) {
    g.strokeStyle = rgba(color, a); g.lineWidth = this.S(w); g.lineCap = 'round'; g.lineJoin = 'round';
    g.beginPath(); g.moveTo(this.X(pts[0][0]), this.Y(pts[0][1]));
    if (pts.length === 3) g.quadraticCurveTo(this.X(pts[1][0]), this.Y(pts[1][1]), this.X(pts[2][0]), this.Y(pts[2][1]));
    else for (const q of pts.slice(1)) g.lineTo(this.X(q[0]), this.Y(q[1]));
    g.stroke();
  }

  _paintBase(g) {
    const p = this.p, skin = new THREE.Color(p.skin), dark = skin.clone().multiplyScalar(0.72);
    g.fillStyle = hex(skin); g.fillRect(0, 0, SIZE, SIZE);
    // gentle cel-style shading: temples, under the cheekbones, along the jaw
    for (const s of [-1, 1]) {
      this._soft(g, s * 0.06, 0.01, 0.022, 0.04, dark, 0.22);
      this._soft(g, s * 0.05, -0.045, 0.016, 0.026, dark, 0.16);
      this._soft(g, s * 0.04, -0.03, 0.013, 0.008, p.blush, 0.18 * Math.min(1, p.blushAmt + 0.3));
    }
    this._soft(g, 0, -0.08, 0.03, 0.012, dark, 0.2); // under the chin
    // jaw contour: shading along both sides of the jaw gives a sharper, more masculine outline
    for (const s of [-1, 1]) { this._soft(g, s * 0.05, -0.068, 0.014, 0.03, dark, 0.26); this._soft(g, s * 0.064, -0.035, 0.01, 0.03, dark, 0.2); }
    this._soft(g, 0, -0.068, 0.009, 0.005, 0xffffff, 0.12); // chin highlight
    // short hairline at the temples / sideburns (visible under the cap)
    for (const s of [-1, 1]) this._soft(g, s * 0.074, 0.03, 0.012, 0.03, p.hair, 0.55);
    // eye sockets: very soft warm shadow above the eyes
    for (const s of [-1, 1]) this._soft(g, s * 0.028, 0.009, 0.017, 0.008, dark, 0.2);
    // nose: one-sided bridge shadow + tip + nostril hint (webtoon style)
    const nose = new THREE.Color(p.skin).multiplyScalar(0.62);
    g.save();
    const grd = g.createLinearGradient(this.X(0.0), 0, this.X(0.009), 0);
    grd.addColorStop(0, rgba(nose, 0)); grd.addColorStop(0.5, rgba(nose, 0.32)); grd.addColorStop(1, rgba(nose, 0));
    g.fillStyle = grd; g.beginPath();
    g.moveTo(this.X(0.004), this.Y(0.012)); g.lineTo(this.X(0.009), this.Y(0.012)); g.lineTo(this.X(0.009), this.Y(-0.028)); g.lineTo(this.X(0.003), this.Y(-0.028)); g.closePath(); g.fill();
    g.restore();
    this._line(g, [[-0.005, -0.031], [0, -0.0335], [0.006, -0.031]], 0.0016, nose, 0.75);
    this._soft(g, 0.006, -0.03, 0.0035, 0.0025, nose, 0.45);
    this._soft(g, -0.001, -0.022, 0.003, 0.006, 0xffffff, 0.22); // bridge highlight
    // stubble
    if (p.stubble) for (const [x, y, r] of [[0, -0.083, 0.03], [-0.032, -0.07, 0.02], [0.032, -0.07, 0.02], [0, -0.046, 0.012]]) this._soft(g, x, y, r, r * 0.7, 0x5c5049, 0.14);
    // brows: straight, thick, tapered; slightly lifted at the inner end (determined look)
    const browC = new THREE.Color(p.hair).lerp(new THREE.Color(0x000000), 0.2);
    const th = 0.0064 * (p.browThick || 1);
    for (const s of [-1, 1]) {
      const a = (p.browAngle || 0) * 0.04;
      const pts = [[s * 0.011, 0.0175 + 0.0012 - a], [s * 0.027, 0.0212], [s * 0.046, 0.0172 + a]];
      g.fillStyle = rgba(browC, 0.95); g.beginPath();
      g.moveTo(this.X(pts[0][0]), this.Y(pts[0][1] + th * 0.55));
      g.quadraticCurveTo(this.X(pts[1][0]), this.Y(pts[1][1] + th * 0.55), this.X(pts[2][0]), this.Y(pts[2][1] + th * 0.15));
      g.quadraticCurveTo(this.X(pts[1][0]), this.Y(pts[1][1] - th * 0.45), this.X(pts[0][0]), this.Y(pts[0][1] - th * 0.5));
      g.closePath(); g.fill();
    }
  }

  _eye(g, s, open) {
    const E = this.E, cx = s * 0.0285, cy = 0.0005;
    const w = 0.0138 * E, h = 0.0074 * E;
    const ink = '#1c1513';
    const inner = [cx - s * w, cy - h * 0.1], outer = [cx + s * w, cy + h * 0.25];
    // double-eyelid crease
    this._line(g, [[cx - s * w * 0.6, cy + h * 1.25], [cx, cy + h * 1.75], [cx + s * w * 0.95, cy + h * 1.3]], 0.0011, 0x6d4a3e, 0.55);
    if (!open) { // closed: lash line
      this._line(g, [inner, [cx, cy - h * 0.35], outer], 0.0024, ink, 0.95);
      return;
    }
    // sclera
    g.save(); g.beginPath();
    g.moveTo(this.X(inner[0]), this.Y(inner[1]));
    g.quadraticCurveTo(this.X(cx - s * w * 0.1), this.Y(cy + h * 1.55), this.X(outer[0]), this.Y(outer[1]));
    g.quadraticCurveTo(this.X(cx + s * w * 0.2), this.Y(cy - h * 1.15), this.X(inner[0]), this.Y(inner[1]));
    g.closePath(); g.fillStyle = '#f4efea'; g.fill(); g.clip();
    // iris + pupil + catchlight (clipped to the eye shape)
    const ir = this.S(h * 1.05), ix = this.X(cx + s * w * 0.04), iy = this.Y(cy + h * 0.05);
    const ig = g.createRadialGradient(ix, iy - ir * 0.3, ir * 0.1, ix, iy, ir);
    ig.addColorStop(0, '#6a4a32'); ig.addColorStop(0.7, this.p.iris || '#3d2a1d'); ig.addColorStop(1, '#1d130d');
    g.fillStyle = ig; g.beginPath(); g.arc(ix, iy, ir, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#0c0807'; g.beginPath(); g.arc(ix, iy, ir * 0.45, 0, Math.PI * 2); g.fill();
    g.fillStyle = 'rgba(255,255,255,0.9)'; g.beginPath(); g.arc(ix - ir * 0.35, iy - ir * 0.38, ir * 0.24, 0, Math.PI * 2); g.fill();
    // upper-lid shadow on the eyeball
    const sh = g.createLinearGradient(0, this.Y(cy + h * 1.4), 0, this.Y(cy + h * 0.2));
    sh.addColorStop(0, 'rgba(60,35,25,0.45)'); sh.addColorStop(1, 'rgba(60,35,25,0)');
    g.fillStyle = sh; g.fillRect(this.X(cx - w * 1.2), this.Y(cy + h * 1.6), this.S(w * 2.4), this.S(h * 1.4));
    g.restore();
    // bold upper lash line with a slight outer wing, thin lower line
    g.fillStyle = ink; g.beginPath();
    g.moveTo(this.X(inner[0]), this.Y(inner[1]));
    g.quadraticCurveTo(this.X(cx - s * w * 0.1), this.Y(cy + h * 1.6), this.X(outer[0] + s * 0.0012), this.Y(outer[1] + 0.0004));
    g.quadraticCurveTo(this.X(cx - s * w * 0.1), this.Y(cy + h * 1.15), this.X(inner[0]), this.Y(inner[1] + 0.0008));
    g.closePath(); g.fill();
    this._line(g, [[inner[0] + s * w * 0.3, cy - h * 0.95], [cx + s * w * 0.3, cy - h * 1.15], [outer[0] - s * w * 0.05, outer[1] - h * 0.3]], 0.0008, 0x5a3f35, 0.55);
  }

  _mouth(g, open, smile) {
    const cy = -0.0455, w = 0.0118 + 0.002 * smile, lip = new THREE.Color(this.p.lips || 0xb8736a);
    // lower lip: soft tint + shadow beneath
    this._soft(g, 0, cy - 0.0045, w * 0.75, 0.0032, lip, 0.45);
    this._soft(g, 0, cy + 0.0022, w * 0.8, 0.0018, lip.clone().multiplyScalar(0.8), 0.35); // upper lip
    this._soft(g, 0, cy + 0.009, 0.0035, 0.004, new THREE.Color(this.p.skin).multiplyScalar(0.8), 0.18); // philtrum
    this._soft(g, 0, cy - 0.0095, w * 0.55, 0.0022, new THREE.Color(this.p.skin).multiplyScalar(0.7), 0.3);
    if (open === 0) {
      const bend = 0.0008 + 0.0028 * smile;
      this._line(g, [[-w, cy + bend * 0.6], [0, cy - bend * 0.5], [w, cy + bend * 0.6]], 0.0019, 0x5b2f2a, 0.9);
      // smile corners
      if (smile > 0.4) for (const s of [-1, 1]) this._line(g, [[s * w, cy + bend * 0.6], [s * (w + 0.002), cy + bend * 1.2]], 0.0012, 0x5b2f2a, 0.5);
      return;
    }
    const h = open === 1 ? 0.0045 : 0.0085;
    g.fillStyle = '#4a1f1b'; g.beginPath();
    g.moveTo(this.X(-w * 0.9), this.Y(cy));
    g.quadraticCurveTo(this.X(0), this.Y(cy + 0.0012), this.X(w * 0.9), this.Y(cy));
    g.quadraticCurveTo(this.X(0), this.Y(cy - h * 1.6), this.X(-w * 0.9), this.Y(cy));
    g.fill();
    g.fillStyle = 'rgba(245,240,235,0.9)'; g.fillRect(this.X(-w * 0.55), this.Y(cy + 0.0004), this.S(w * 1.1), this.S(h * 0.28)); // teeth
  }
}
