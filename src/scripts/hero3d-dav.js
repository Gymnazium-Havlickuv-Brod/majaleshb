// Publikum na náměstí: rozmístění lidí, jejich postavy (instancované kusy) a pohyb do rytmu.
// vytvorDav() se volá jednou při stavbě scény, vrací hybejDavem(beat, t), které se volá každý snímek.
// Pohyby musí být periodické se smyčkou videa: frekvence v rad/s přes q(), jinak funkce `beat` s periodou,
// která dělí 8 dob (smyčka má celý počet taktů po 8 dobách).
import { BoxGeometry, CylinderGeometry, DoubleSide, DynamicDrawUsage, IcosahedronGeometry, InstancedMesh, Matrix4, MeshBasicMaterial, MeshLambertMaterial, MeshStandardMaterial, PlaneGeometry, Quaternion, SphereGeometry, Vector3, CapsuleGeometry, LatheGeometry, Vector2 } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { B, TAU, C, UP } from './hero3d-spolecne.js';

const _m = new Matrix4();
const _m2 = new Matrix4();
const _v = new Vector3();
const _q = new Quaternion();
const _s = new Vector3();

/**
 * @param {object} o
 * @param {import('three').Scene} o.scene
 * @param {() => number} o.rnd  deterministická náhoda (pořadí volání drží stejné rozmístění)
 * @param {boolean} o.maly      malá obrazovka → méně lidí
 * @param {{x:number,z:number}} o.FOH  stan zvukařů v publiku (kolem něj nikdo nestojí)
 * @param {Array} o.mistaStanku  [x, z, ry, typ, barva] stánků (fronty u nich)
 * @param {(w:number) => number} o.q  zaokrouhlení úhlové frekvence na délku smyčky
 */
export function vytvorDav({ scene, rnd, maly, FOH, mistaStanku, q }) {
  // ----- publikum -----
  // postava = čtyři instancované kusy se stejnou maticí: nohy, tričko, hlava, vlasy (každý s vlastní barvou)
  const N = maly ? 380 : 820;
  const lide = [];
  const volno = (x, z) => !(Math.abs(x - FOH.x) < 2.3 && Math.abs(z - FOH.z) < 2.0);
  {
    let pokusy = 0;
    while (lide.length < N && pokusy++ < N * 90) {
      const u = rnd();
      const z = 2.5 + Math.pow(u, 1.3) * 17.5;
      const sirka = 6.2 + (z - 2.5) * 0.42;
      const x = (rnd() * 2 - 1) * sirka;
      if (!volno(x, z)) continue;
      let ok = true;
      for (const p of lide) {
        const dx = p.x - x;
        const dz = p.z - z;
        if (dx * dx + dz * dz < 0.3) {
          ok = false;
          break;
        }
      }
      if (!ok) continue;
      lide.push({
        x,
        z,
        s: 0.88 + rnd() * 0.26,
        ry: Math.atan2(x - 0, z + 2) + (rnd() - 0.5) * 0.5,
        faze: rnd() * 0.22,
        amp: rnd() < 0.12 ? 0.22 + rnd() * 0.14 : 0.04 + rnd() * 0.09,
        pul: rnd() < 0.2,
        kyv: (rnd() - 0.5) * 0.25,
      });
    }
  }
  const nDav = lide.length; // lidé, kteří skáčou a mávají; za nimi zvukaři a fronty u stánků
  for (const dx of [-0.55, 0.55]) lide.push({ x: FOH.x + dx, z: FOH.z + 0.8, s: 1, ry: 0, faze: rnd() * 0.2, amp: 0.03, pul: true, kyv: 0, klid: true });
  for (const [x, z, ry] of mistaStanku) {
    for (const [lx, lz] of [[-0.5, 2.6], [0.4, 3.3]]) {
      if (rnd() < 0.35) continue;
      lide.push({ x: x + Math.sin(ry) * lz + Math.cos(ry) * lx, z: z + Math.cos(ry) * lz - Math.sin(ry) * lx, s: 0.9 + rnd() * 0.2, ry: ry + Math.PI, faze: rnd() * 0.2, amp: 0.02, pul: true, kyv: 0, klid: true });
    }
  }
  // děti na ramenou rodičů (ne úplně vpředu, ať nezakrývají pódium)
  const deti = [];
  for (let i = 0; i < nDav; i++) if (lide[i].z > 5 && rnd() < 0.028) deti.push(i);
  const POCET = lide.length + deti.length;
  const kusy = (() => {
    const jen = (geo) => {
      for (const k of Object.keys(geo.attributes)) if (!['position', 'normal'].includes(k)) geo.deleteAttribute(k);
      return geo;
    };
    return {
      nohy: jen(mergeGeometries([new BoxGeometry(0.13, 0.82, 0.15).translate(-0.085, 0.41, 0).toNonIndexed(), new BoxGeometry(0.13, 0.82, 0.15).translate(0.085, 0.41, 0).toNonIndexed()])),
      tricko: jen(new CylinderGeometry(0.155, 0.21, 0.66, 7).translate(0, 1.12, 0)),
      hlava: jen(new IcosahedronGeometry(0.15, 1).translate(0, 1.57, 0)),
      vlasy: jen(new SphereGeometry(0.163, 10, 6, 0, TAU, 0, Math.PI * 0.52).translate(0, 1.585, -0.015)),
    };
  })();
  const davMesh = (geo) => {
    const m = new InstancedMesh(geo, new MeshLambertMaterial(), POCET);
    m.castShadow = m.receiveShadow = true;
    m.frustumCulled = false;
    m.instanceMatrix.setUsage(DynamicDrawUsage);
    scene.add(m);
    return m;
  };
  const davTricka = davMesh(kusy.tricko);
  const davNohy = davMesh(kusy.nohy);
  const davHlavy = davMesh(kusy.hlava);
  const davVlasy = davMesh(kusy.vlasy);
  const SATY = [
    [C('#20267e'), 5],
    [C('#2c3bd0'), 3],
    [C('#151a5c'), 4],
    [C('#4b3f9e'), 2],
    [C(B.ruzova, 0.9), 1.3],
    [C(B.hot, 0.9), 1],
    [C(B.mlecna, 0.9), 1.2],
  ];
  const vyber = (seznam) => {
    let r = rnd() * seznam.reduce((a, [, w]) => a + w, 0);
    for (const [c, w] of seznam) if ((r -= w) <= 0) return c;
    return seznam[0][0];
  };
  const KALHOTY = [[C('#1a1f6e'), 5], [C('#272e8f'), 3], [C('#10133f'), 4], [C('#3a3f8a'), 2], [C(B.mlecna, 0.7), 0.6]];
  const PLET = [[C('#ffd9e6'), 3], [C('#f3c2d2'), 3], [C('#e6adbf'), 2], [C('#cf94a6'), 1]];
  const VLASY = [[C('#1d1838'), 5], [C('#3b2a40'), 4], [C('#6b4a3e'), 3], [C('#e7c878'), 2], [C(B.hot), 0.5], [C(B.mlecna, 0.85), 0.4]];
  for (let i = 0; i < POCET; i++) {
    davTricka.setColorAt(i, vyber(SATY));
    davNohy.setColorAt(i, vyber(KALHOTY));
    davHlavy.setColorAt(i, vyber(PLET));
    davVlasy.setColorAt(i, vyber(VLASY));
  }
  // zvednuté ruce a telefony jen u části lidí, děti mají ruce nahoře vždycky
  const sRukama = lide.slice(0, nDav).map((p, i) => i).filter(() => rnd() < 0.26);
  const sRukamaSet = new Set(sRukama);
  const sTelefonem = sRukama.filter(() => rnd() < 0.24);
  const ruceGeo = mergeGeometries([
    new BoxGeometry(0.075, 0.62, 0.075).applyMatrix4(new Matrix4().makeTranslation(-0.24, 1.5, 0).multiply(new Matrix4().makeRotationZ(0.28))),
    new BoxGeometry(0.075, 0.62, 0.075).applyMatrix4(new Matrix4().makeTranslation(0.24, 1.5, 0).multiply(new Matrix4().makeRotationZ(-0.28))),
  ]);
  const ruce = new InstancedMesh(ruceGeo, new MeshLambertMaterial({ color: C(B.ruzova, 0.85) }), Math.max(1, sRukama.length + deti.length));
  ruce.frustumCulled = false;
  ruce.instanceMatrix.setUsage(DynamicDrawUsage);
  const telGeo = new PlaneGeometry(0.11, 0.19).applyMatrix4(new Matrix4().makeTranslation(0.33, 1.86, 0.05));
  const telefony = new InstancedMesh(telGeo, new MeshBasicMaterial({ color: C(B.mlecna), side: DoubleSide, toneMapped: false }), Math.max(1, sTelefonem.length));
  telefony.frustumCulled = false;
  telefony.instanceMatrix.setUsage(DynamicDrawUsage);
  // jedna ruka mává ze strany na stranu
  const sMavaji = lide.slice(0, nDav).map((p, i) => i).filter((i) => !sRukamaSet.has(i) && rnd() < 0.12);
  const mavani = new InstancedMesh(new BoxGeometry(0.075, 0.6, 0.075).translate(0, 0.3, 0), new MeshLambertMaterial({ color: C(B.ruzova, 0.85) }), Math.max(1, sMavaji.length));
  mavani.frustumCulled = false;
  mavani.instanceMatrix.setUsage(DynamicDrawUsage);
  // vlajky na tyčích v publiku
  const sVlajkou = lide
    .slice(0, nDav)
    .map((p, i) => i)
    .filter((i) => !sRukamaSet.has(i) && lide[i].z > 5 && rnd() < 0.025)
    .slice(0, maly ? 8 : 18);
  const tyce = new InstancedMesh(new BoxGeometry(0.03, 1.7, 0.03).translate(0, 0.85, 0), new MeshLambertMaterial({ color: C('#c9cdea') }), Math.max(1, sVlajkou.length));
  const vlajky = new InstancedMesh(new PlaneGeometry(0.8, 0.5).translate(0.4, -0.25, 0), new MeshLambertMaterial({ side: DoubleSide }), Math.max(1, sVlajkou.length));
  const BARVY_VLAJEK = [C(B.hot), C(B.ruzova), C(B.mlecna), C('#4a5cff')];
  sVlajkou.forEach((_, k) => vlajky.setColorAt(k, BARVY_VLAJEK[k % BARVY_VLAJEK.length]));
  for (const m of [mavani, tyce, vlajky]) {
    m.frustumCulled = false;
    m.instanceMatrix.setUsage(DynamicDrawUsage);
  }
  scene.add(ruce, telefony, mavani, tyce, vlajky);
  const yLidi = new Float32Array(POCET);
  const ditePoz = deti.map(() => ({ x: 0, z: 0, s: 1, ry: 0, kyv: 0 }));
  const _m2 = new Matrix4();
  function zapis(arr, i, p, y, sy) {
    const c = Math.cos(p.ry) * p.s;
    const s = Math.sin(p.ry) * p.s;
    const o = i * 16;
    arr[o] = c;
    arr[o + 1] = 0;
    arr[o + 2] = -s;
    arr[o + 3] = 0;
    arr[o + 4] = p.kyv * sy * 0.3;
    arr[o + 5] = p.s * sy;
    arr[o + 6] = 0;
    arr[o + 7] = 0;
    arr[o + 8] = s;
    arr[o + 9] = 0;
    arr[o + 10] = c;
    arr[o + 11] = 0;
    arr[o + 12] = p.x;
    arr[o + 13] = y;
    arr[o + 14] = p.z;
    arr[o + 15] = 1;
  }
  // matice postavy (bez náklonu) × posun do bodu na těle
  function naTele(out, p, y, lx, ly, lz) {
    out.compose(_v.set(p.x, y, p.z), _q.setFromAxisAngle(UP, p.ry), _s.set(p.s, p.s, p.s));
    return out.multiply(_m2.makeTranslation(lx, ly, lz));
  }
  function hybejDavem(beat, t) {
    const a = davTricka.instanceMatrix.array;
    for (let i = 0; i < lide.length; i++) {
      const p = lide[i];
      const b = (p.pul ? beat * 0.5 : beat) + p.faze;
      const up = 0.5 - 0.5 * Math.cos(TAU * b);
      const y = p.amp > 0.2 ? Math.pow(up, 1.6) * p.amp : up * p.amp;
      yLidi[i] = y;
      p.kyv = p.klid ? 0 : Math.sin(b * Math.PI + i) * 0.12;
      zapis(a, i, p, y, 1);
    }
    // dítě sedí rodiči na ramenou: nohy kolem krku, pohupuje se s ním
    deti.forEach((ni, k) => {
      const nos = lide[ni];
      const d = ditePoz[k];
      d.x = nos.x;
      d.z = nos.z - 0.04;
      d.s = nos.s * 0.6;
      d.ry = nos.ry;
      d.kyv = nos.kyv * 0.6;
      const y = yLidi[ni] + 1.42 * nos.s - 0.62 * d.s;
      yLidi[lide.length + k] = y;
      zapis(a, lide.length + k, d, y, 1);
    });
    davTricka.instanceMatrix.needsUpdate = true;
    for (const m of [davNohy, davHlavy, davVlasy]) {
      m.instanceMatrix.array.set(a);
      m.instanceMatrix.needsUpdate = true;
    }
    const r = ruce.instanceMatrix.array;
    sRukama.forEach((i, k) => {
      const p = lide[i];
      zapis(r, k, p, yLidi[i] + 0.05 + 0.1 * (0.5 - 0.5 * Math.cos(TAU * (beat + p.faze))), 1);
    });
    deti.forEach((ni, k) => zapis(r, sRukama.length + k, ditePoz[k], yLidi[lide.length + k] + 0.04 * (0.5 - 0.5 * Math.cos(TAU * beat)), 1));
    ruce.count = sRukama.length + deti.length;
    ruce.instanceMatrix.needsUpdate = true;
    const tf = telefony.instanceMatrix.array;
    sTelefonem.forEach((i, k) => zapis(tf, k, lide[i], yLidi[i] + 0.12, 1));
    telefony.instanceMatrix.needsUpdate = true;
    // mávání: rameno vpravo nahoře, ruka se kývá přes hlavu ve dvoudobém rytmu
    sMavaji.forEach((i, k) => {
      const p = lide[i];
      const uhel = 0.45 + 0.6 * Math.sin(TAU * (beat * 0.5 + p.faze * 3));
      naTele(_m, p, yLidi[i], 0.22, 1.38, 0).multiply(_m2.makeRotationZ(-uhel));
      mavani.setMatrixAt(k, _m);
    });
    mavani.instanceMatrix.needsUpdate = true;
    // vlajky: tyč v ruce se lehce kývá, látka vlaje kolem tyče
    sVlajkou.forEach((i, k) => {
      const p = lide[i];
      naTele(_m, p, yLidi[i], 0.26, 1.18, 0.1).multiply(_m2.makeRotationZ(0.1 * Math.sin(TAU * beat * 0.5 + k)));
      tyce.setMatrixAt(k, _m);
      _m.multiply(_m2.makeTranslation(0, 1.7, 0)).multiply(_m2.makeRotationY(0.55 * Math.sin(t * q(2.3) + k * 1.7) + 0.2 * Math.sin(t * q(4.1) + k)));
      vlajky.setMatrixAt(k, _m);
    });
    tyce.instanceMatrix.needsUpdate = true;
    vlajky.instanceMatrix.needsUpdate = true;
  }
  return { hybejDavem };
}
