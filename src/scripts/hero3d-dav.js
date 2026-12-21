// Publikum na náměstí: rozmístění lidí, jejich postavy a pohyb do rytmu.
// vytvorDav() se volá jednou při stavbě scény, vrací hybejDavem(beat, t), které se volá každý snímek.
// Pohyby musí být periodické se smyčkou videa: frekvence v rad/s přes q(), jinak funkce `beat` s periodou,
// která dělí 8 dob (smyčka má celý počet taktů po 8 dobách).
//
// Postava = instancované díly se společnou maticí člověka: nohy s pánví a botami, trup s krkem a hlavou, účes,
// každá ruka zvlášť podle polohy (visí, v kapse, pokrčená, nahoře, s telefonem, s vlajkou, mává), případně sukně,
// kapuce, čepice a batoh. Barvy nejsou v instancích, ale v jedné textuře (řádek = člověk, sloupec = druh barvy),
// takže jeden díl může mít víc barev. Vrchol nese `dil` = (druh barvy, t): u rukou a nohou je t poloha podél
// končetiny a alfa barvy vršku / spodku říká, kam až sahá rukáv / nohavice.
import {
  BufferAttribute,
  BufferGeometry,
  CylinderGeometry,
  DataTexture,
  DoubleSide,
  DynamicDrawUsage,
  FloatType,
  InstancedBufferAttribute,
  InstancedMesh,
  Matrix4,
  MeshBasicMaterial,
  MeshLambertMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  Quaternion,
  RGBAFormat,
  SphereGeometry,
  Vector3,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { B, TAU, C } from './hero3d-spolecne.js';

const _m = new Matrix4();
const _m2 = new Matrix4();
const _m3 = new Matrix4();

// druhy barev = sloupce textury barev
const KUZE = 0;
const VLASY = 1;
const VRSEK = 2;
const SPODEK = 3;
const BOTY = 4;
const CEPICE = 5;
const BATOH = 6;
const LYTKA = 7; // nohy pod sukní a kraťasy: kůže, nebo punčochy
const RUKA = 8; // rukáv (VRSEK) tam, kde t <= délka rukávu, dál kůže
const NOHA = 9; // nohavice (SPODEK) tam, kde t <= délka nohavic, dál LYTKA

const hladce = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const rotX = (a) => new Matrix4().makeRotationX(a);

// ----- stavebnice tvarů (všechny indexované, s atributy position, normal, dil) -----

// nechá jen polohu a normálu a každému vrcholu přidá `dil` = (druh, t)
function oznac(g, druh, t = 0) {
  for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
  const n = g.attributes.position.count;
  const d = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) {
    d[i * 2] = druh;
    d[i * 2 + 1] = t;
  }
  g.setAttribute('dil', new BufferAttribute(d, 2));
  return g;
}

// elipsoid s poloosami rx, ry, rz a středem (x, y, z); m = natočení kolem středu
function elipsoid(rx, ry, rz, x, y, z, druh, sw = 8, sh = 6, m = null) {
  const g = new SphereGeometry(1, sw, sh).scale(rx, ry, rz);
  if (m) g.applyMatrix4(m);
  return oznac(g.translate(x, y, z), druh);
}

// těleso z vodorovných řezů [y, rx, rz, posun dozadu]; řez je superelipsa (n > 2 = hranatější jako trup)
function rezy(r, seg, druh, n = 2.6, vicka = [true, true]) {
  const pos = [];
  const idx = [];
  for (const [y, rx, rz, dz = 0] of r) {
    for (let j = 0; j < seg; j++) {
      const a = (j / seg) * TAU;
      const c = Math.cos(a);
      const s = Math.sin(a);
      pos.push(rx * Math.sign(c) * Math.abs(c) ** (2 / n), y, rz * Math.sign(s) * Math.abs(s) ** (2 / n) + dz);
    }
  }
  for (let k = 0; k < r.length - 1; k++) {
    for (let j = 0; j < seg; j++) {
      const a = k * seg + j;
      const b = k * seg + ((j + 1) % seg);
      idx.push(a, a + seg, b, b, a + seg, b + seg);
    }
  }
  const vicko = (k, dolu) => {
    const o = pos.length / 3;
    const [y, , , dz = 0] = r[k];
    pos.push(0, y + (dolu ? -0.01 : 0.01), dz);
    for (let j = 0; j < seg; j++) {
      const a = k * seg + j;
      const b = k * seg + ((j + 1) % seg);
      if (dolu) idx.push(o, a, b);
      else idx.push(o, b, a);
    }
  };
  if (vicka[0]) vicko(0, true);
  if (vicka[1]) vicko(r.length - 1, false);
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return oznac(g, druh);
}

// trubka podél lomené čáry, body [x, y, z, poloměr, t]; konce jsou otevřené (schované v trupu, dlani, botě)
function trubka(body, seg, druh) {
  const P = body.map(([x, y, z]) => new Vector3(x, y, z));
  const pos = [];
  const dil = [];
  const idx = [];
  const tg = new Vector3();
  const bn = new Vector3();
  const v = new Vector3();
  let nn = null;
  for (let i = 0; i < P.length; i++) {
    tg.subVectors(P[Math.min(i + 1, P.length - 1)], P[Math.max(i - 1, 0)]).normalize();
    nn ??= Math.abs(tg.z) < 0.8 ? new Vector3(0, 0, 1) : new Vector3(1, 0, 0);
    nn.addScaledVector(tg, -nn.dot(tg)).normalize(); // rámec se posouvá podél čáry, trubka se nekroutí
    bn.crossVectors(tg, nn);
    const [, , , r, t] = body[i];
    for (let j = 0; j < seg; j++) {
      const a = (j / seg) * TAU;
      v.copy(nn).multiplyScalar(Math.cos(a)).addScaledVector(bn, Math.sin(a));
      pos.push(P[i].x + v.x * r, P[i].y + v.y * r, P[i].z + v.z * r);
      dil.push(druh, t);
    }
  }
  for (let k = 0; k < P.length - 1; k++) {
    for (let j = 0; j < seg; j++) {
      const a = k * seg + j;
      const b = k * seg + ((j + 1) % seg);
      idx.push(a, b, a + seg, b, b + seg, a + seg);
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  g.setAttribute('dil', new BufferAttribute(new Float32Array(dil), 2));
  return g;
}

// ----- postava (metry; chodidla v počátku, obličej k -z = k pódiu, záda k +z, pravá ruka v +x) -----
const HLAVA = { y: 1.635, z: -0.012, rx: 0.077, ry: 0.113, rz: 0.097 };
const HLAVA_DITE = { y: 1.66, z: -0.01, rx: 0.104, ry: 0.152, rz: 0.13 }; // děti mají hlavu větší vůči tělu
// trup po řezech [y, pološířka, polohloubka, posun dozadu]: muž širší v ramenou, žena užší v pase a s hrudníkem
const TRUP_M = [
  [0.885, 0.162, 0.104, 0.004],
  [0.99, 0.157, 0.1, 0.002],
  [1.1, 0.162, 0.103, 0],
  [1.21, 0.179, 0.112, -0.004],
  [1.31, 0.194, 0.116, -0.006],
  [1.385, 0.198, 0.108, -0.002],
  [1.44, 0.172, 0.092, 0.004],
  [1.48, 0.115, 0.07, 0.008],
  [1.505, 0.058, 0.052, 0.008],
];
const TRUP_Z = [
  [0.885, 0.163, 0.105, 0.006],
  [0.99, 0.149, 0.097, 0.003],
  [1.09, 0.133, 0.089, 0],
  [1.19, 0.145, 0.1, -0.008],
  [1.27, 0.159, 0.113, -0.016],
  [1.345, 0.168, 0.1, -0.006],
  [1.405, 0.162, 0.086, 0.002],
  [1.45, 0.108, 0.064, 0.008],
  [1.48, 0.05, 0.045, 0.008],
];
const PANEV = [
  [0.76, 0.118, 0.08, 0.004],
  [0.8, 0.148, 0.096, 0.006],
  [0.88, 0.16, 0.102, 0.006],
  [0.965, 0.143, 0.093, 0.004],
];
// pravá noha [x, y, z, r, t]: kraťasy končí mezi t 0.40 a 0.42 (dva blízké řezy = ostrý okraj)
const NOHA_P = [
  [0.085, 0.86, 0.004, 0.08, 0],
  [0.093, 0.565, 0.004, 0.062, 0.4],
  [0.094, 0.545, 0.004, 0.06, 0.42],
  [0.096, 0.47, 0, 0.055, 0.5],
  [0.101, 0.05, 0, 0.04, 1],
];
// dítě na ramenou: stehna jdou dopředu kolem hlavy rodiče, lýtka visí před jeho hrudníkem
const NOHA_SEDI = [
  [0.085, 0.86, 0, 0.08, 0],
  [0.16, 0.85, -0.13, 0.072, 0.3],
  [0.25, 0.81, -0.3, 0.06, 0.5],
  [0.255, 0.62, -0.42, 0.055, 0.75],
  [0.255, 0.43, -0.47, 0.045, 0.97],
  [0.255, 0.4, -0.475, 0.045, 1],
];
const RAMENO = [0.185, 1.395, 0];
// polohy pravé ruky: [loket, zápěstí]; levá ruka je zrcadlová
const POZY = {
  visi: [
    [0.232, 1.105, 0.02],
    [0.248, 0.855, -0.025],
  ],
  kapsa: [
    [0.256, 1.12, 0.05],
    [0.205, 0.955, -0.065],
  ],
  drzi: [
    [0.228, 1.11, 0.035],
    [0.215, 1.16, -0.215],
  ],
  nahore: [
    [0.31, 1.645, -0.02],
    [0.335, 1.905, -0.07],
  ],
  pest: [
    [0.3, 1.575, -0.06],
    [0.275, 1.845, -0.105],
  ],
  telefon: [
    [0.255, 1.62, -0.12],
    [0.215, 1.83, -0.26],
  ],
  vlajka: [
    [0.255, 1.16, 0.02],
    [0.262, 1.415, -0.085],
  ],
};
const zrcadlo = ([x, ...r]) => [-x, ...r];
// střed dlaně: kousek za zápěstím ve směru předloktí
function dlan([L, Z]) {
  const l = new Vector3(...L);
  const z = new Vector3(...Z);
  const smer = z.clone().sub(l).normalize();
  return { stred: z.addScaledVector(smer, 0.06), smer };
}

// paže: kulaté rameno, nadloktí, loket, předloktí, dlaň; krátký rukáv končí mezi t 0.29 a 0.31
function pazeGeo(R, L, Z) {
  const r = new Vector3(...R);
  const l = new Vector3(...L);
  const z = new Vector3(...Z);
  const bod = (a, b, k, rr, t) => {
    const p = a.clone().lerp(b, k);
    return [p.x, p.y, p.z, rr, t];
  };
  const ruka = trubka(
    [[r.x, r.y, r.z, 0.054, 0], bod(r, l, 0.55, 0.051, 0.29), bod(r, l, 0.6, 0.05, 0.31), [l.x, l.y, l.z, 0.044, 0.5], [z.x, z.y, z.z, 0.033, 1]],
    5,
    RUKA,
  );
  const { stred, smer } = dlan([L, Z]);
  const q = new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), smer);
  const ds = oznac(new SphereGeometry(1, 5, 3).scale(0.026, 0.072, 0.045).applyQuaternion(q).translate(stred.x, stred.y, stred.z), KUZE);
  const rameno = oznac(new SphereGeometry(0.058, 5, 3).translate(r.x, r.y, r.z), RUKA, 0);
  return mergeGeometries([rameno, ruka, ds]);
}
const pazePoza = (poza, strana) => {
  const [L, Z] = POZY[poza];
  return strana > 0 ? pazeGeo(RAMENO, L, Z) : pazeGeo(zrcadlo(RAMENO), zrcadlo(L), zrcadlo(Z));
};

const krk = (r0, r1) => oznac(new CylinderGeometry(r0, r1, 0.15, 6, 1, true).translate(0, 1.52, 0.004), KUZE);
const hlavaGeo = (H) => elipsoid(H.rx, H.ry, H.rz, 0, H.y, H.z, KUZE, 8, 6);

// skořápka kolem hlavy (vlasy, čepice): vrcholy pod linií (obličej, uši, krk) se schovají pod kůži,
// k linii se skořápka ztenčuje; linie(z) = výška hranice na jednotkové kouli, z = -1 čelo, +1 týl;
// dolu = kam až koule sahá (díl π), pod linií by byly jen schované trojúhelníky
function skorapka(H, tl, linie, objem, druh = VLASY, dolu = 0.78, sw = 9, sh = 6) {
  const g = new SphereGeometry(1, sw, sh, 0, TAU, 0, Math.PI * dolu);
  const p = g.attributes.position;
  const n = g.attributes.normal;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    const y = p.getY(i);
    const z = p.getZ(i);
    const h = linie(z);
    const m = hladce(h - 0.02, h + 0.28, y);
    const d = m > 0 ? 0.003 + (tl + objem * Math.max(0, y)) * m : -0.012;
    p.setXYZ(i, x * (H.rx + d), H.y + y * (H.ry + d), H.z + z * (H.rz + d));
    const nx = x / H.rx;
    const ny = y / H.ry;
    const nz = z / H.rz;
    const l = Math.hypot(nx, ny, nz) || 1;
    n.setXYZ(i, nx / l, ny / l, nz / l);
  }
  return oznac(g, druh);
}
const LINIE_KRATKE = (z) => 0.42 - 0.94 * hladce(-0.85, 0.75, z); // vzadu až na krk, po stranách nad uši
const LINIE_DLOUHE = (z) => 0.42 - 1.37 * hladce(-0.8, 0.1, z); // boky i týl celé zakryté

const H = HLAVA;
const UCESY = {
  kratke: () => skorapka(H, 0.011, LINIE_KRATKE, 0.014),
  strih: () => skorapka(H, 0.004, LINIE_KRATKE, 0.003),
  kudrny: () => skorapka(H, 0.03, LINIE_KRATKE, 0.022),
  // dlouhé vlasy: skořápka a pramen spadající po zádech pod lopatky
  dlouhe: () => mergeGeometries([skorapka(H, 0.013, LINIE_DLOUHE, 0.012, VLASY, 1, 9, 7), elipsoid(0.088, 0.15, 0.045, 0, H.y - 0.13, H.z + 0.075, VLASY, 7, 5, rotX(-0.35))]),
  culik: () => mergeGeometries([skorapka(H, 0.01, LINIE_KRATKE, 0.012), elipsoid(0.03, 0.085, 0.032, 0, H.y - 0.04, H.z + H.rz + 0.03, VLASY, 6, 5, rotX(-0.5))]),
  drdol: () => mergeGeometries([skorapka(H, 0.01, LINIE_KRATKE, 0.008), elipsoid(0.046, 0.04, 0.046, 0, H.y + 0.09, H.z + 0.05, VLASY, 7, 5)]),
};
// štítek kšiltovky: plochý půlkruh vpředu (nebo vzadu, když ji má otočenou)
function stitek(dozadu) {
  const g = new CylinderGeometry(1, 1, 0.012, 10, 1, false, dozadu ? -Math.PI / 2 : Math.PI / 2, Math.PI).scale(0.085, 1, 0.1);
  g.applyMatrix4(rotX(dozadu ? 0.15 : -0.15)).translate(0, H.y + 0.03, H.z + (dozadu ? 1 : -1) * H.rz * 0.75);
  return oznac(g, CEPICE);
}
const LINIE_KSILT = (z) => 0.2 - 0.08 * z;
const POKRYVKY = {
  ksilt: () => mergeGeometries([skorapka(H, 0.03, LINIE_KSILT, 0.008, CEPICE, 0.62, 10, 5), stitek(false)]),
  ksiltDozadu: () => mergeGeometries([skorapka(H, 0.03, LINIE_KSILT, 0.008, CEPICE, 0.62, 10, 5), stitek(true)]),
  klobouk: () =>
    mergeGeometries([
      oznac(new CylinderGeometry(0.08, 0.09, 0.1, 10).scale(1, 1, 1.2).translate(0, H.y + 0.1, H.z), CEPICE),
      oznac(new CylinderGeometry(0.085, 0.15, 0.045, 12, 1, true).scale(1, 1, 1.15).translate(0, H.y + 0.045, H.z), CEPICE),
    ]),
  kulich: () => skorapka(H, 0.024, (z) => 0.05 - 0.2 * z, 0.03, CEPICE, 0.7, 10, 6),
};

function nohyGeo() {
  const g = [rezy(PANEV, 8, SPODEK, 2.4, [false, false])]; // zespodu ji kamera nikdy nevidí
  for (const s of [1, -1]) {
    g.push(trubka(NOHA_P.map(([x, ...r]) => [x * s, ...r]), 5, NOHA));
    g.push(oznac(new SphereGeometry(1, 6, 2, 0, TAU, 0, Math.PI / 2).scale(0.05, 0.08, 0.135).translate(0.101 * s, 0, -0.04), BOTY));
  }
  return mergeGeometries(g);
}
const sukneGeo = () =>
  rezy(
    [
      [0.965, 0.148, 0.097, 0.004],
      [0.86, 0.178, 0.118, 0.006],
      [0.72, 0.205, 0.14, 0.008],
      [0.6, 0.215, 0.15, 0.008],
    ],
    9,
    SPODEK,
    2.2,
    [false, false],
  );
const trupGeo = (rezyTrupu, k0, k1) => mergeGeometries([rezy(rezyTrupu, 10, VRSEK, 2.6, [false, true]), krk(k0, k1), hlavaGeo(HLAVA)]);
const kapuceGeo = () => elipsoid(0.112, 0.068, 0.052, 0, 1.43, 0.1, VRSEK, 8, 5, rotX(0.25));
const batohGeo = () =>
  rezy(
    [
      [0.99, 0.112, 0.048, 0.148],
      [1.03, 0.128, 0.06, 0.152],
      [1.29, 0.133, 0.064, 0.152],
      [1.36, 0.12, 0.056, 0.148],
      [1.395, 0.085, 0.04, 0.142],
    ],
    8,
    BATOH,
    3,
  );
function diteGeo() {
  const g = [rezy(PANEV, 10, SPODEK, 2.4, [true, false]), rezy(TRUP_Z, 10, VRSEK), krk(0.043, 0.048), hlavaGeo(HLAVA_DITE), skorapka(HLAVA_DITE, 0.011, LINIE_KRATKE, 0.012)];
  for (const s of [1, -1]) {
    g.push(trubka(NOHA_SEDI.map(([x, ...r]) => [x * s, ...r]), 6, NOHA));
    g.push(elipsoid(0.045, 0.05, 0.1, 0.255 * s, 0.39, -0.5, BOTY, 6, 4));
  }
  return mergeGeometries(g);
}

// jeden materiál pro všechny díly lidí: barvu vrcholu bere z textury podle člověka (osoba) a druhu (dil.x)
function materialDavu(tex) {
  const m = new MeshStandardMaterial({ roughness: 0.82, metalness: 0 });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.tBarvy = { value: tex };
    sh.vertexShader = sh.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
attribute vec2 dil;
attribute float osoba;
uniform highp sampler2D tBarvy;
varying vec3 vBarva;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
{
  int ri = int(osoba + 0.5);
  int d = int(dil.x + 0.5);
  if (d >= 8) {
    vec4 c = texelFetch(tBarvy, ivec2(d == 8 ? 2 : 3, ri), 0);
    vBarva = dil.y <= c.a ? c.rgb : texelFetch(tBarvy, ivec2(d == 8 ? 0 : 7, ri), 0).rgb;
  } else {
    vBarva = texelFetch(tBarvy, ivec2(d, ri), 0).rgb;
  }
}`,
      );
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vBarva;')
      .replace('#include <color_fragment>', '#include <color_fragment>\n\tdiffuseColor.rgb *= vBarva;');
  };
  m.customProgramCacheKey = () => 'dav-barvy-z-textury';
  return m;
}

// ----- barvy (sRGB, váhy) -----
const paleta = (seznam) => seznam.map(([c, w]) => [C(c), w]);
const PLET = paleta([['#f1d0b8', 3], ['#e8bf9f', 4], ['#d9ab88', 3], ['#c6966f', 1.5], ['#a97a55', 0.8], ['#835a3d', 0.5], ['#5b3d2a', 0.3]]);
const BARVY_VLASU = paleta([['#15110e', 3.5], ['#2b1d15', 4], ['#45301f', 3.5], ['#6a4a2f', 2.2], ['#9c7a4c', 1.3], ['#cdb07a', 1.2], ['#7f3a1d', 0.5], ['#8f8c88', 0.3], [B.hot, 0.25], ['#e4dccb', 0.2]]);
const TRICKA = paleta([['#15161a', 4], ['#eeedf1', 2.4], ['#1c2350', 3], ['#2a3a96', 1.5], ['#3b3e47', 2], ['#787c88', 1.2], [B.ruzova, 0.9], [B.hot, 0.6], ['#5a2038', 0.5], ['#33507a', 0.8], ['#cbbfa8', 0.4]]);
const MIKINY = paleta([['#17181c', 4], ['#2b2e37', 3], ['#1d2249', 3], ['#5f6372', 1.6], ['#b4b8c4', 0.8], [B.hot, 0.5], ['#e3a3c3', 0.5], ['#3a2b52', 0.6]]);
const BUNDY = paleta([['#121316', 4], ['#1f2541', 3], ['#2f3b55', 1.5], ['#4a5f88', 1.2], ['#383b2c', 0.8], ['#5a4836', 0.5], ['#cfc5b4', 0.4]]);
const KALHOTY = paleta([['#2c4572', 4], ['#1d2a4a', 3.5], ['#131418', 4], ['#3d4049', 1.5], ['#5a74a0', 1], ['#a59578', 0.5], ['#575b4b', 0.4]]);
const KRATASY = paleta([['#3b5784', 2], ['#15161a', 2], ['#a59578', 1], ['#5b5f6b', 1], ['#e6e4e8', 0.4]]);
const SUKNE = paleta([['#131418', 4], ['#1d2450', 2], [B.ruzova, 0.8], ['#e6e4e8', 0.5], ['#3b5784', 1], ['#5a2038', 0.6]]);
const BOTY_B = paleta([['#ecebef', 4.5], ['#141414', 3.5], ['#6c6e76', 1], ['#4b3527', 0.6], [B.ruzova, 0.3]]);
const CEPICE_B = paleta([['#141519', 3], ['#1d2450', 2], ['#ecebef', 1.5], [B.hot, 0.8], ['#c8b38e', 0.8], ['#7c2236', 0.5]]);
const BATOHY = paleta([['#141519', 4], ['#1d2450', 2], ['#5d6070', 1.5], [B.hot, 0.6], ['#2f4f3c', 0.6], ['#d5cebf', 0.4]]);
const DETSKE = paleta([[B.ruzova, 2], [B.hot, 1.5], ['#eeedf1', 1.5], ['#7da2e0', 1.5], ['#e8c94e', 0.8], ['#2a3a96', 1]]);
const PUNCOCHY = C('#141318');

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
  // ----- rozmístění publika -----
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
  for (const dx of [-0.55, 0.55]) lide.push({ x: FOH.x + dx, z: FOH.z + 0.8, s: 1, ry: 0, faze: rnd() * 0.2, amp: 0.03, pul: true, kyv: 0, klid: true, zvukar: true });
  for (const [x, z, ry] of mistaStanku) {
    for (const [lx, lz] of [[-0.5, 2.6], [0.4, 3.3]]) {
      if (rnd() < 0.35) continue;
      lide.push({ x: x + Math.sin(ry) * lz + Math.cos(ry) * lx, z: z + Math.cos(ry) * lz - Math.sin(ry) * lx, s: 0.9 + rnd() * 0.2, ry: ry + Math.PI, faze: rnd() * 0.2, amp: 0.02, pul: true, kyv: 0, klid: true });
    }
  }
  const nDosp = lide.length;
  // děti na ramenou rodičů (ne úplně vpředu, ať nezakrývají pódium); dítě je další „osoba“ za dospělými
  const osoby = lide;
  for (let i = 0; i < nDav; i++) {
    if (lide[i].z > 5 && rnd() < 0.028) {
      lide[i].nese = true;
      osoby.push({ dite: true, rodic: i, x: 0, z: 0, s: 1, w: 1, ry: 0, kyv: 0, faze: lide[i].faze });
    }
  }
  const POCET = osoby.length;

  // ----- vzhled: postava, oblečení, účes, doplňky; barvy do textury -----
  const vyber = (seznam) => {
    let r = rnd() * seznam.reduce((a, [, w]) => a + w, 0);
    for (const [c, w] of seznam) if ((r -= w) <= 0) return c;
    return seznam[0][0];
  };
  const barvy = new Float32Array(POCET * 8 * 4);
  const obarvi = (i, druh, c, a = 1) => {
    const o = (i * 8 + druh) * 4;
    barvy[o] = c.r;
    barvy[o + 1] = c.g;
    barvy[o + 2] = c.b;
    barvy[o + 3] = a;
  };
  const DLOUHY = 1.01; // rukáv / nohavice přes celou končetinu
  for (let i = 0; i < POCET; i++) {
    const p = osoby[i];
    const zena = rnd() < 0.5;
    p.zena = zena;
    const kuze = vyber(PLET);
    obarvi(i, KUZE, kuze);
    obarvi(i, LYTKA, kuze);
    obarvi(i, VLASY, vyber(BARVY_VLASU));
    obarvi(i, BOTY, vyber(BOTY_B));
    if (p.dite) {
      p.s = osoby[p.rodic].s * 0.6;
      obarvi(i, VRSEK, vyber(DETSKE), rnd() < 0.6 ? 0.3 : DLOUHY);
      obarvi(i, SPODEK, vyber(KALHOTY), rnd() < 0.7 ? DLOUHY : 0.41);
      p.rukaL = p.rukaP = 'nahore';
      continue;
    }
    // výška asi 1,58–1,76 m u žen a 1,69–1,89 m u mužů, k tomu různě široká postava
    const u = Math.min(1, Math.max(0, (p.s - 0.88) / 0.26));
    p.s = zena ? 0.905 + u * 0.1 : 0.965 + u * 0.115;
    p.w = zena ? 0.92 + rnd() * 0.09 : 0.98 + rnd() * 0.12;
    // skáčou jen někteří a nízko, ostatní se pohupují v kolenou
    p.skok = !p.klid && p.amp > 0.2;
    p.amp = p.klid ? 0.015 : p.skok ? 0.16 + (p.amp - 0.22) * 0.7 : 0.03 + (p.amp - 0.04) * 0.6;
    // vršek: tričko, tílko, mikina (většinou s kapucí), bunda, dlouhý rukáv
    const v = rnd();
    if (v < 0.46) obarvi(i, VRSEK, vyber(TRICKA), 0.3);
    else if (v < 0.52) obarvi(i, VRSEK, vyber(TRICKA), zena ? -1 : 0.3);
    else if (v < 0.72) {
      obarvi(i, VRSEK, vyber(MIKINY), DLOUHY);
      p.kapuce = rnd() < 0.75;
    } else if (v < 0.87) obarvi(i, VRSEK, vyber(BUNDY), DLOUHY);
    else obarvi(i, VRSEK, vyber(TRICKA), DLOUHY);
    // spodek: džíny a tmavé kalhoty, pár kraťasů a sukní
    const s = rnd();
    if (zena && s < 0.16) {
      p.sukne = true;
      obarvi(i, SPODEK, vyber(SUKNE), -1);
      if (rnd() < 0.4) obarvi(i, LYTKA, PUNCOCHY);
    } else if (s < (zena ? 0.3 : 0.12)) obarvi(i, SPODEK, vyber(KRATASY), 0.41);
    else obarvi(i, SPODEK, vyber(KALHOTY), DLOUHY);
    // účes, čepice, batoh
    const r = rnd();
    p.ucesy = zena
      ? r < 0.45 ? 'dlouhe' : r < 0.7 ? 'culik' : r < 0.84 ? 'drdol' : r < 0.95 ? 'kratke' : 'kudrny'
      : r < 0.6 ? 'kratke' : r < 0.78 ? 'strih' : r < 0.85 ? 'kudrny' : r < 0.9 ? 'dlouhe' : r < 0.95 ? 'culik' : null;
    if (!p.klid && rnd() < 0.08) {
      const c = rnd();
      p.cepice = c < 0.35 ? 'ksilt' : c < 0.6 ? 'ksiltDozadu' : c < 0.85 ? 'klobouk' : 'kulich';
      obarvi(i, CEPICE, vyber(CEPICE_B));
      if (!p.ucesy || p.ucesy === 'kudrny' || p.ucesy === 'drdol') p.ucesy = zena ? 'dlouhe' : 'kratke';
    }
    if (!p.klid && rnd() < 0.07) {
      p.batoh = true;
      obarvi(i, BATOH, vyber(BATOHY));
    }
  }
  // ruce: obě nahoře (někdo točí telefonem), jedna nahoře, mávání, jinak volně podél těla, v kapse, pokrčené
  const volna = () => {
    const r = rnd();
    return r < 0.72 ? 'visi' : r < 0.88 ? 'kapsa' : 'drzi';
  };
  for (let i = 0; i < nDosp; i++) {
    const p = osoby[i];
    if (p.nese || p.zvukar) {
      p.rukaL = p.rukaP = 'drzi'; // drží dítě za nohy / pracuje u pultu
      continue;
    }
    p.rukaL = volna();
    p.rukaP = volna();
    if (p.klid) continue;
    const r = rnd();
    if (r < 0.17) {
      p.rukaL = 'nahore';
      p.rukaP = rnd() < 0.25 ? 'telefon' : 'nahore';
    } else if (r < 0.25) p.rukaP = 'pest';
    else if (r < 0.27) p.rukaP = 'telefon';
    else if (r < 0.38) p.rukaP = 'mava';
    // pár lidí se otočilo bokem (baví se s kamarády)
    if (p.rukaP !== 'telefon' && rnd() < 0.07) p.ry += (rnd() < 0.5 ? -1 : 1) * (0.6 + rnd() * 0.7);
  }
  // vlajky na tyčích v publiku
  const sVlajkou = [];
  for (let i = 0; i < nDav && sVlajkou.length < (maly ? 8 : 18); i++) {
    const p = osoby[i];
    if (p.z > 5 && !p.nese && ['visi', 'kapsa', 'drzi'].includes(p.rukaP) && rnd() < 0.025) {
      p.rukaP = 'vlajka';
      sVlajkou.push(i);
    }
  }

  // ----- díly -----
  const tex = new DataTexture(barvy, 8, POCET, RGBAFormat, FloatType);
  tex.needsUpdate = true;
  const mat = materialDavu(tex);
  const dily = []; // { m, kdo: indexy osob, rezim: telo | nohy | pumpa | mava }
  const kdo = (f) => osoby.flatMap((p, i) => (f(p) ? [i] : []));
  function dil(geo, ktere, rezim = 'telo', material = mat) {
    if (!ktere.length) return;
    if (material === mat) geo.setAttribute('osoba', new InstancedBufferAttribute(new Float32Array(ktere), 1));
    const m = new InstancedMesh(geo, material, ktere.length);
    m.castShadow = m.receiveShadow = material === mat;
    m.frustumCulled = false;
    m.instanceMatrix.setUsage(DynamicDrawUsage);
    scene.add(m);
    dily.push({ m, kdo: Int32Array.from(ktere), rezim });
  }
  dil(nohyGeo(), kdo((p) => !p.dite), 'nohy');
  dil(sukneGeo(), kdo((p) => p.sukne), 'nohy');
  dil(trupGeo(TRUP_M, 0.049, 0.054), kdo((p) => !p.dite && !p.zena));
  dil(trupGeo(TRUP_Z, 0.042, 0.047), kdo((p) => !p.dite && p.zena));
  dil(diteGeo(), kdo((p) => p.dite));
  dil(kapuceGeo(), kdo((p) => p.kapuce));
  dil(batohGeo(), kdo((p) => p.batoh));
  for (const [u, geo] of Object.entries(UCESY)) dil(geo(), kdo((p) => !p.dite && p.ucesy === u));
  for (const [c, geo] of Object.entries(POKRYVKY)) dil(geo(), kdo((p) => p.cepice === c));
  for (const poza of Object.keys(POZY)) {
    const rezim = poza === 'nahore' || poza === 'pest' ? 'pumpa' : 'telo';
    dil(pazePoza(poza, 1), kdo((p) => p.rukaP === poza), rezim);
    dil(pazePoza(poza, -1), kdo((p) => p.rukaL === poza), rezim);
  }
  // mávající ruka se otáčí kolem ramene (geometrie má rameno v počátku a míří nahoru)
  dil(pazeGeo([0, 0, 0], [0.035, 0.29, -0.02], [0.035, 0.545, -0.05]), kdo((p) => p.rukaP === 'mava'), 'mava');
  // telefony svítí obrazovkou k majiteli, tedy i ke kameře za ním
  {
    const { stred } = dlan(POZY.telefon);
    const g = new PlaneGeometry(0.08, 0.15).translate(stred.x - 0.005, stred.y + 0.02, stred.z + 0.058);
    dil(g, kdo((p) => p.rukaP === 'telefon'), 'telo', new MeshBasicMaterial({ color: C(B.mlecna), side: DoubleSide, toneMapped: false }));
  }
  // vlajky: tyč drží v pravé dlani, látka vlaje kolem tyče
  const DRZ = dlan(POZY.vlajka).stred;
  const tyce = new InstancedMesh(new CylinderGeometry(0.014, 0.014, 1.9, 5).translate(0, 0.95 - 0.48, 0), new MeshLambertMaterial({ color: C('#c9cdea') }), Math.max(1, sVlajkou.length));
  const vlajky = new InstancedMesh(new PlaneGeometry(0.8, 0.5).translate(0.4, -0.25, 0), new MeshLambertMaterial({ side: DoubleSide }), Math.max(1, sVlajkou.length));
  const BARVY_VLAJEK = [C(B.hot), C(B.ruzova), C(B.mlecna), C('#4a5cff')];
  sVlajkou.forEach((_, k) => vlajky.setColorAt(k, BARVY_VLAJEK[k % BARVY_VLAJEK.length]));
  for (const m of [tyce, vlajky]) {
    m.frustumCulled = false;
    m.instanceMatrix.setUsage(DynamicDrawUsage);
    m.count = sVlajkou.length;
  }
  scene.add(tyce, vlajky);

  // ----- pohyb -----
  const teloM = new Float32Array(POCET * 16); // matice člověka (trup, hlava, ruce, doplňky)
  const nohyM = new Float32Array(POCET * 16); // matice nohou: při pohupování stlačené, chodidla na zemi
  const yTela = new Float32Array(POCET);
  // otočení kolem svislé osy, šířka postavy w, výška s·sy, kývání do stran jako zkosení
  function zapis(arr, i, p, y, sy) {
    const c = Math.cos(p.ry) * p.s * p.w;
    const s = Math.sin(p.ry) * p.s * p.w;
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
  const RAMENA_Y = RAMENO[1];
  function hybejDavem(beat, t) {
    for (let i = 0; i < nDosp; i++) {
      const p = osoby[i];
      const b = (p.pul ? beat * 0.5 : beat) + p.faze;
      const up = 0.5 - 0.5 * Math.cos(TAU * b);
      p.kyv = p.klid ? 0 : Math.sin(b * Math.PI + i) * 0.12;
      if (p.skok) {
        // výskok: odlepí se od země celý, na dobu dopadne
        const y = Math.pow(up, 1.6) * p.amp;
        yTela[i] = y;
        zapis(teloM, i, p, y, 1);
        zapis(nohyM, i, p, y, 1);
      } else {
        // pohupování v kolenou: na dobu tělo klesne, chodidla zůstanou na zemi
        const d = p.amp * (1 - up);
        yTela[i] = -d;
        zapis(teloM, i, p, -d, 1);
        zapis(nohyM, i, p, 0, 1 - d / (0.86 * p.s));
      }
    }
    // dítě sedí rodiči na ramenou za hlavou, pohupuje se s ním
    for (let i = nDosp; i < POCET; i++) {
      const d = osoby[i];
      const p = osoby[d.rodic];
      const vzad = 0.15 * p.s * p.w;
      d.ry = p.ry;
      d.kyv = p.kyv * 0.6;
      d.x = p.x + Math.sin(p.ry) * vzad + p.kyv * 0.3 * 1.46;
      d.z = p.z + Math.cos(p.ry) * vzad;
      yTela[i] = yTela[d.rodic] + 1.46 * p.s - 0.78 * d.s;
      zapis(teloM, i, d, yTela[i], 1);
    }
    for (const { m, kdo: ktere, rezim } of dily) {
      const a = m.instanceMatrix.array;
      const n = ktere.length;
      if (rezim === 'telo' || rezim === 'nohy') {
        const src = rezim === 'nohy' ? nohyM : teloM;
        for (let k = 0; k < n; k++) {
          const o = ktere[k] * 16;
          const c = k * 16;
          for (let j = 0; j < 16; j++) a[c + j] = src[o + j];
        }
      } else if (rezim === 'pumpa') {
        // zvednuté ruce do rytmu: na dobu se natáhnou a předkloní (otočení kolem ramen)
        for (let k = 0; k < n; k++) {
          const i = ktere[k];
          const v = 0.5 + 0.5 * Math.cos(TAU * (beat + osoby[i].faze));
          _m.fromArray(teloM, i * 16).multiply(_m2.makeTranslation(0, RAMENA_Y, 0)).multiply(_m3.makeRotationX(-0.16 * v));
          _m.multiply(_m2.makeScale(1, 1 + 0.05 * v, 1)).multiply(_m3.makeTranslation(0, -RAMENA_Y, 0)).toArray(a, k * 16);
        }
      } else {
        // mávání: ruka nad hlavou se kývá ze strany na stranu ve dvoudobém rytmu
        for (let k = 0; k < n; k++) {
          const i = ktere[k];
          const uhel = 0.35 + 0.5 * Math.sin(TAU * (beat * 0.5 + osoby[i].faze * 3));
          _m.fromArray(teloM, i * 16).multiply(_m2.makeTranslation(RAMENO[0], RAMENO[1], RAMENO[2])).multiply(_m3.makeRotationZ(-uhel)).toArray(a, k * 16);
        }
      }
      m.instanceMatrix.needsUpdate = true;
    }
    // vlajky: tyč se v dlani lehce kývá, látka vlaje kolem tyče
    sVlajkou.forEach((i, k) => {
      _m.fromArray(teloM, i * 16).multiply(_m2.makeTranslation(DRZ.x, DRZ.y, DRZ.z)).multiply(_m3.makeRotationZ(0.08 * Math.sin(TAU * beat * 0.5 + k)));
      tyce.setMatrixAt(k, _m);
      _m.multiply(_m2.makeTranslation(0, 1.42, 0)).multiply(_m3.makeRotationY(0.55 * Math.sin(t * q(2.3) + k * 1.7) + 0.2 * Math.sin(t * q(4.1) + k)));
      vlajky.setMatrixAt(k, _m);
    });
    tyce.instanceMatrix.needsUpdate = true;
    vlajky.instanceMatrix.needsUpdate = true;
  }
  return { hybejDavem };
}
