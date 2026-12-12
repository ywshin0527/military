// Wild boar (멧돼지): procedural model, gallop animation and a simple charge AI.
import * as THREE from 'three';

let furTex = null;
function furTexture() {
  if (furTex) return furTex;
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = '#2b2119'; g.fillRect(0, 0, 256, 256);
  // bristles: short dark/light strokes running along the body
  for (let i = 0; i < 2600; i++) {
    const x = Math.random() * 256, y = Math.random() * 256, l = 4 + Math.random() * 9;
    const v = Math.random();
    g.strokeStyle = v < 0.5 ? `rgba(12,9,7,${0.5 + v})` : `rgba(${110 + v * 60},${88 + v * 40},${66 + v * 30},${0.35 * v})`;
    g.lineWidth = 0.6 + Math.random();
    g.beginPath(); g.moveTo(x, y); g.lineTo(x + (Math.random() - 0.5) * 2, y + l); g.stroke();
  }
  furTex = new THREE.CanvasTexture(c); furTex.colorSpace = THREE.SRGBColorSpace;
  furTex.wrapS = furTex.wrapT = THREE.RepeatWrapping; furTex.repeat.set(2, 2);
  return furTex;
}

export class Boar {
  constructor(scale = 1) {
    const fur = this.furMat = new THREE.MeshStandardMaterial({ map: furTexture(), roughness: 1, color: 0x8c7b6a });
    const skin = new THREE.MeshStandardMaterial({ color: 0x3a2a24, roughness: 0.7 });
    const snoutM = new THREE.MeshStandardMaterial({ color: 0x5a3d36, roughness: 0.55 });
    const tuskM = new THREE.MeshStandardMaterial({ color: 0xe8dfc8, roughness: 0.35 });
    const hoofM = new THREE.MeshStandardMaterial({ color: 0x141010, roughness: 0.5 });
    const eyeM = new THREE.MeshStandardMaterial({ color: 0x050302, roughness: 0.1, metalness: 0.2, emissive: 0x3a0a00, emissiveIntensity: 0.6 });
    const mesh = (g, m) => { const o = new THREE.Mesh(g, m); o.castShadow = true; return o; };

    this.root = new THREE.Group();
    this.root.scale.setScalar(scale);
    const body = this.body = new THREE.Group(); body.position.y = 0.58; this.root.add(body);
    // torso: barrel with a high shoulder hump
    const torso = mesh(new THREE.SphereGeometry(1, 32, 20), fur); torso.scale.set(0.34, 0.36, 0.68); body.add(torso);
    const hump = mesh(new THREE.SphereGeometry(1, 24, 16), fur); hump.scale.set(0.3, 0.33, 0.36); hump.position.set(0, 0.1, 0.32); body.add(hump);
    const mane = mesh(new THREE.BoxGeometry(0.06, 0.12, 0.8), fur); mane.position.set(0, 0.36, 0.12); mane.rotation.x = 0.12; body.add(mane);
    const belly = mesh(new THREE.SphereGeometry(1, 20, 12), fur); belly.scale.set(0.28, 0.24, 0.5); belly.position.set(0, -0.12, 0); body.add(belly);
    // head: tapered wedge pointing forward/down
    const head = this.head = new THREE.Group(); head.position.set(0, 0.04, 0.62); body.add(head);
    const skullG = new THREE.CylinderGeometry(0.08, 0.2, 0.55, 20, 1); skullG.rotateX(Math.PI / 2); skullG.translate(0, 0, 0.22);
    const skull = mesh(skullG, fur); skull.scale.set(1, 1.15, 1); skull.rotation.x = 0.38; head.add(skull);
    const snout = mesh(new THREE.CylinderGeometry(0.085, 0.085, 0.05, 20), snoutM); snout.rotation.x = Math.PI / 2 + 0.38; snout.position.set(0, -0.19, 0.48); head.add(snout);
    for (const s of [-1, 1]) {
      const nos = mesh(new THREE.SphereGeometry(0.016, 8, 6), skin); nos.position.set(s * 0.03, -0.2, 0.51); head.add(nos);
      const tuskG = new THREE.ConeGeometry(0.016, 0.12, 8); tuskG.translate(0, 0.06, 0);
      const tusk = mesh(tuskG, tuskM); tusk.position.set(s * 0.07, -0.16, 0.38); tusk.rotation.set(-0.5, 0, s * 0.6); head.add(tusk);
      const eye = mesh(new THREE.SphereGeometry(0.022, 10, 8), eyeM); eye.position.set(s * 0.1, 0.04, 0.2); head.add(eye);
      const earG = new THREE.ConeGeometry(0.06, 0.14, 10); earG.translate(0, 0.07, 0);
      const ear = mesh(earG, fur); ear.position.set(s * 0.12, 0.13, 0.05); ear.rotation.set(-0.4, 0, s * 0.5); ear.scale.z = 0.4; head.add(ear);
    }
    // legs
    this.legs = [];
    for (const [x, z] of [[-0.17, 0.42], [0.17, 0.42], [-0.17, -0.42], [0.17, -0.42]]) {
      const hip = new THREE.Group(); hip.position.set(x, -0.12, z); body.add(hip);
      const up = mesh(new THREE.CylinderGeometry(0.075, 0.05, 0.28, 12), fur); up.position.y = -0.12; hip.add(up);
      const knee = new THREE.Group(); knee.position.y = -0.26; hip.add(knee);
      const lo = mesh(new THREE.CylinderGeometry(0.035, 0.03, 0.2, 10), skin); lo.position.y = -0.1; knee.add(lo);
      const hoof = mesh(new THREE.CylinderGeometry(0.035, 0.045, 0.05, 10), hoofM); hoof.position.y = -0.21; knee.add(hoof);
      this.legs.push({ hip, knee, front: z > 0, side: x });
    }
    const tail = mesh(new THREE.CylinderGeometry(0.012, 0.006, 0.22, 6), skin); tail.position.set(0, 0.12, -0.72); tail.rotation.x = -0.5; body.add(tail);
    this.tail = tail;

    // tag every mesh so the hitscan can find the boar (head counts double)
    this.root.traverse(o => { if (o.isMesh) o.userData.boar = this; });
    head.traverse(o => { if (o.isMesh) o.userData.boarHead = true; });

    this.hp = 10; this.maxHp = 10;
    this.state = 'hidden';   // hidden | idle | charge | recover | dead
    this.root.visible = false;
    this.speed = 0; this.phase = Math.random() * 6;
    this.target = null;      // Vector3 (live reference)
    this.onContact = null;   // (boar) => void
    this.flashT = 0; this.deadT = 0; this.recoverT = 0; this.cool = 0;
    this.yaw = 0;
  }

  spawn(x, z, faceTo) {
    this.root.position.set(x, 0, z);
    this.yaw = faceTo ? Math.atan2(faceTo.x - x, faceTo.z - z) : 0;
    this.root.rotation.set(0, this.yaw, 0);
    this.root.visible = true; this.state = 'idle'; this.speed = 0; this.hp = this.maxHp; this.deadT = 0;
  }
  charge(target, onContact) { this.target = target; this.onContact = onContact; if (this.state !== 'dead') this.state = 'charge'; }

  // returns true if this hit killed it
  damage(n) {
    if (this.state === 'dead' || this.state === 'hidden') return false;
    this.hp -= n; this.flashT = 0.12; this.speed *= 0.55;
    if (this.hp <= 0) { this.state = 'dead'; this.deadT = 0; return true; }
    if (this.state === 'idle') this.state = 'charge';
    return false;
  }

  update(dt, bounds) {
    if (this.state === 'hidden') return;
    const r = this.root;
    if (this.flashT > 0) { this.flashT -= dt; this.furMat.emissive.setRGB(this.flashT > 0 ? 0.5 : 0, 0.03, 0.02); }
    if (this.state === 'dead') {
      // topple onto its side, legs stiffen
      this.deadT += dt;
      const u = Math.min(1, this.deadT / 0.45);
      r.rotation.z = u * u * Math.PI / 2 * 0.95; r.position.y = -0.1 * u;
      this.speed *= Math.exp(-dt * 6);
      r.position.x += Math.sin(this.yaw) * this.speed * dt; r.position.z += Math.cos(this.yaw) * this.speed * dt;
      for (const L of this.legs) { L.hip.rotation.x *= Math.exp(-dt * 8); L.knee.rotation.x *= Math.exp(-dt * 8); }
      return;
    }
    let want = 0;
    if (this.cool > 0) this.cool -= dt;
    if (this.state === 'charge' && this.target) {
      const dx = this.target.x - r.position.x, dz = this.target.z - r.position.z;
      const d = Math.hypot(dx, dz);
      const ty = Math.atan2(dx, dz);
      let dy = Math.atan2(Math.sin(ty - this.yaw), Math.cos(ty - this.yaw));
      const turn = (d < 4 ? 1.2 : 2.6) * dt; // commits to the charge when close, so you can sidestep
      this.yaw += THREE.MathUtils.clamp(dy, -turn, turn);
      want = 5.2;
      if (d < 1.05 && this.cool <= 0) {
        this.cool = 1.2;
        this.onContact && this.onContact(this);
        this.state = 'recover'; this.recoverT = 1.6;
        this.yaw += Math.PI * (0.75 + Math.random() * 0.5);
      }
    } else if (this.state === 'walk') {
      want = 1.3;
    } else if (this.state === 'recover') {
      want = 4.2; this.recoverT -= dt;
      if (this.recoverT <= 0) this.state = 'charge';
    }
    this.speed += (want - this.speed) * (1 - Math.exp(-dt * 3));
    r.position.x += Math.sin(this.yaw) * this.speed * dt;
    r.position.z += Math.cos(this.yaw) * this.speed * dt;
    if (bounds) {
      if (r.position.x < bounds.minX || r.position.x > bounds.maxX || r.position.z < bounds.minZ || r.position.z > bounds.maxZ) {
        // turn back inside
        r.position.x = THREE.MathUtils.clamp(r.position.x, bounds.minX, bounds.maxX);
        r.position.z = THREE.MathUtils.clamp(r.position.z, bounds.minZ, bounds.maxZ);
        if (this.state === 'recover') this.recoverT = 0;
      }
    }
    // slide around soldiers instead of running through them
    if (this.obstacles) for (const o of this.obstacles) {
      const dx = r.position.x - o.x, dz = r.position.z - o.z, d = Math.hypot(dx, dz);
      if (d < 0.8 && d > 1e-4) { r.position.x = o.x + dx / d * 0.8; r.position.z = o.z + dz / d * 0.8; }
    }
    r.rotation.y = this.yaw;
    // gallop
    const k = Math.min(1, this.speed / 4);
    this.phase += dt * (3 + this.speed * 2.6);
    for (const L of this.legs) {
      const ph = this.phase + (L.front ? 0 : Math.PI * 0.9) + (L.side > 0 ? 0.35 : 0);
      L.hip.rotation.x = Math.sin(ph) * 0.75 * k;
      L.knee.rotation.x = (L.front ? -1 : 1) * Math.max(0, Math.sin(ph + 1.2)) * 0.9 * k;
    }
    this.body.position.y = 0.58 + Math.abs(Math.sin(this.phase)) * 0.06 * k;
    this.body.rotation.x = Math.sin(this.phase * 2) * 0.04 * k;
    this.head.rotation.x = 0.15 * k + Math.sin(this.phase * 2 + 1) * 0.06 * k;
    this.tail.rotation.z = Math.sin(this.phase * 3) * 0.4;
  }
}
