// Společné pomůcky 3D scény hero: barvy, matice a skládání statické geometrie do jednoho meshe.
// Používá je hero3d.js (hlavní scéna), hero3d-domy.js (domy a radnice) a hero3d-dav.js (publikum).
import { BoxGeometry, BufferAttribute, Color, CylinderGeometry, Euler, Matrix4, Quaternion, Vector3 } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export const B = { modra: '#3044F3', pulnoc: '#0B0F4A', ruzova: '#FFC2E2', hot: '#FF4FA3', mlecna: '#FFE9F4', teplo: '#FFCB8A' };
export const TAU = Math.PI * 2;
export const C = (hex, k = 1) => new Color(hex).multiplyScalar(k);
export const mix = (a, b, t) => new Color(a).lerp(new Color(b), t);
export const UP = new Vector3(0, 1, 0);
export function M(x, y, z, ry = 0, sx = 1, sy = 1, sz = 1) {
  return new Matrix4().compose(new Vector3(x, y, z), new Quaternion().setFromAxisAngle(UP, ry), new Vector3(sx, sy, sz));
}
/** matice: posun, natočení Eulerovými úhly (rx, ry, rz) a stejné měřítko ve všech osách */
export function R(x, y, z, rx = 0, ry = 0, rz = 0, s = 1) {
  return new Matrix4().compose(new Vector3(x, y, z), new Quaternion().setFromEuler(new Euler(rx, ry, rz)), new Vector3(s, s, s));
}
/** válec mezi body a a b (geometrie je už posunutá a natočená na místo) */
export function tycGeo(a, b, r, seg = 8) {
  const d = new Vector3().subVectors(b, a);
  const l = d.length() || 1e-4;
  const g = new CylinderGeometry(r, r, l, seg, 1);
  const q = new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), d.divideScalar(l));
  return g.applyMatrix4(new Matrix4().compose(new Vector3().addVectors(a, b).multiplyScalar(0.5), q, new Vector3(1, 1, 1)));
}

// Skládá statickou geometrii s barvou ve vrcholech do jednoho meshe.
export class Stavba {
  constructor() {
    this.g = [];
    this.zaklad = new Matrix4();
    this.povrch = [0.85, 0]; // drsnost, kovovost (pro MeshStandardMaterial)
  }
  // barva: Color, nebo funkce (těžiště trojúhelníku v lokálních souřadnicích) → Color
  pridej(geo, barva, m) {
    const g = geo.index ? geo.toNonIndexed() : geo;
    const pos = g.attributes.position;
    const n = pos.count;
    const c = new Float32Array(n * 3);
    for (let i = 0; i < n; i += 3) {
      let b = barva;
      if (typeof barva === 'function') {
        b = barva((pos.getX(i) + pos.getX(i + 1) + pos.getX(i + 2)) / 3, (pos.getY(i) + pos.getY(i + 1) + pos.getY(i + 2)) / 3, (pos.getZ(i) + pos.getZ(i + 1) + pos.getZ(i + 2)) / 3);
      }
      for (let k = 0; k < 3; k++) {
        c[(i + k) * 3] = b.r;
        c[(i + k) * 3 + 1] = b.g;
        c[(i + k) * 3 + 2] = b.b;
      }
    }
    g.setAttribute('color', new BufferAttribute(c, 3));
    const pv = new Float32Array(n * 2);
    for (let i = 0; i < n; i++) {
      pv[i * 2] = this.povrch[0];
      pv[i * 2 + 1] = this.povrch[1];
    }
    g.setAttribute('povrch', new BufferAttribute(pv, 2));
    if (!g.attributes.uv) g.setAttribute('uv', new BufferAttribute(new Float32Array(n * 2), 2));
    if (!g.attributes.normal) g.computeVertexNormals();
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv', 'color', 'povrch'].includes(k)) g.deleteAttribute(k);
    const zaklad = (this.rodic ?? this).zaklad; // svítící stavba sdílí umístění s osvětlenou
    g.applyMatrix4(m ? zaklad.clone().multiply(m) : zaklad);
    this.g.push(g);
  }
  kvadr(w, h, d, x, y, z, barva, ry = 0) {
    this.pridej(new BoxGeometry(w, h, d), barva, M(x, y, z, ry));
  }
  // povrch pro skupinu dílů: s([drsnost, kovovost], () => …)
  s(povrch, fn) {
    const puvodni = this.povrch;
    this.povrch = povrch;
    fn();
    this.povrch = puvodni;
  }
  v(m, fn) {
    const puvodni = this.zaklad;
    this.zaklad = puvodni.clone().multiply(m);
    fn();
    this.zaklad = puvodni;
  }
  hotovo() {
    const g = mergeGeometries(this.g, false);
    this.g.forEach((x) => x.dispose());
    return g;
  }
}
