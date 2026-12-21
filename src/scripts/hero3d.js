// PROTOTYP 3D hero: Majáles na Havlíčkově náměstí za soumraku.
// Všechno je procedurální low-poly geometrie (žádné modely, žádné AI obrázky).
// Výkon: statická geometrie je sloučená do dvou meshů, všechno ostatní jsou InstancedMesh / Points → ~20 draw calls.
import {
  AdditiveBlending,
  BackSide,
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  CircleGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DirectionalLight,
  DoubleSide,
  DynamicDrawUsage,
  ExtrudeGeometry,
  Fog,
  HemisphereLight,
  IcosahedronGeometry,
  InstancedMesh,
  MathUtils,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  MeshStandardMaterial,
  PCFShadowMap,
  PerspectiveCamera,
  PMREMGenerator,
  PlaneGeometry,
  PointLight,
  Points,
  PointsMaterial,
  Quaternion,
  RepeatWrapping,
  Scene,
  ShaderMaterial,
  SpotLight,
  Shape,
  SphereGeometry,
  SRGBColorSpace,
  Vector2,
  Vector3,
  WebGLRenderer,
  WebGLRenderTarget,
  HalfFloatType,
  LatheGeometry,
  TubeGeometry,
  CatmullRomCurve3,
  Euler,
  ShapeGeometry,
  TorusGeometry,
} from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { B, TAU, C, mix, UP, M, R, tycGeo, Stavba } from './hero3d-spolecne.js';
import { rada, radnice } from './hero3d-domy.js';
import { vytvorDav } from './hero3d-dav.js';

const BPM = 120;

// Režim smyčky pro render videa (scripts/render-hero.mjs, stránka s ?smycka): všechny periodické pohyby
// se zaokrouhlí na celý počet opakování za délku smyčky SM, takže snímek v čase SM = snímek v čase 0.
// Živě (SM = 0) se nemění nic.
let SM = 0;
/** úhlová frekvence v rad/s zaokrouhlená na smyčku */
const q = (w) => (SM ? (Math.max(1, Math.round((w * SM) / TAU)) * TAU) / SM : w);
/** úhlová frekvence v rad/dobu (beat) zaokrouhlená na smyčku */
const qb = (w) => {
  if (!SM) return w;
  const doby = (SM * BPM) / 60;
  return (Math.max(1, Math.round((w * doby) / TAU)) * TAU) / doby;
};
/** zmenšení amplitudy, když se pomalý pohyb musel zrychlit (stejná rychlost kamery) */
const ka = (w) => Math.min(1, w / q(w));

// ---------- pomůcky ----------
function nahoda(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const _q = new Quaternion();
const _v = new Vector3();
const _s = new Vector3();
const DOWN = new Vector3(0, -1, 0);

// šum pro omítku a dlažbu: jen nízké frekvence, aby video zůstalo malé
const SUM_GLSL = /* glsl */ `
varying vec2 vPovrch;
varying vec3 vSvet;
float h13(vec3 p) { p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
float sum3(vec3 p) {
  vec3 i = floor(p); vec3 f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(h13(i), h13(i + vec3(1, 0, 0)), f.x), mix(h13(i + vec3(0, 1, 0)), h13(i + vec3(1, 1, 0)), f.x), f.y),
             mix(mix(h13(i + vec3(0, 0, 1)), h13(i + vec3(1, 0, 1)), f.x), mix(h13(i + vec3(0, 1, 1)), h13(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}`;
function materialStavby() {
  const m = new MeshStandardMaterial({ vertexColors: true, roughness: 0.85, metalness: 0 });
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 povrch;\nvarying vec2 vPovrch;\nvarying vec3 vSvet;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvPovrch = povrch;\nvSvet = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\n' + SUM_GLSL)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vPovrch.x;')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vPovrch.y;')
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        float sumO = sum3(vSvet * 0.42) * 0.6 + sum3(vSvet * 1.6) * 0.4;
        diffuseColor.rgb *= mix(0.76, 1.0, smoothstep(0.0, 1.6, vSvet.y)) * (0.9 + 0.2 * sumO);`,
      );
  };
  return m;
}

function platno(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

function texturaKolecka() {
  const c = platno(128, 128);
  const x = c.getContext('2d');
  const g = x.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.35, 'rgba(255,255,255,0.55)');
  g.addColorStop(0.7, 'rgba(255,255,255,0.14)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g;
  x.fillRect(0, 0, 128, 128);
  return new CanvasTexture(c);
}

function texturaDlazby(rnd) {
  const c = platno(256, 256);
  const x = c.getContext('2d');
  x.fillStyle = '#8e93c9';
  x.fillRect(0, 0, 256, 256);
  const k = 16;
  for (let r = 0; r < 256 / k; r++) {
    for (let s = -1; s < 256 / k; s++) {
      const l = 74 + rnd() * 22;
      x.fillStyle = `hsl(${232 + rnd() * 14} 26% ${l}%)`;
      const ox = s * k + (r % 2 ? k / 2 : 0);
      x.beginPath();
      x.roundRect(ox + 1.2, r * k + 1.2, k - 2.4, k - 2.4, 3.5);
      x.fill();
    }
  }
  const t = new CanvasTexture(c);
  t.wrapS = t.wrapT = RepeatWrapping;
  t.repeat.set(110, 110);
  t.colorSpace = SRGBColorSpace;
  return t;
}

// ---------- LED stěna ----------
function pasuj(x, text, font, maxW, maxH) {
  let v = maxH;
  x.font = `${font.replace('%', v)}`;
  const w = x.measureText(text).width;
  if (w > maxW) v = Math.floor((v * maxW) / w);
  x.font = `${font.replace('%', v)}`;
  return v;
}
const ANTON = '400 %px Anton, Impact, sans-serif';
const GROTESK = '700 %px "Space Grotesk", system-ui, sans-serif';

// rozdělí slova na dva co nejvyrovnanější řádky
function dveRadky(slova) {
  if (slova.length < 2) return slova;
  const celkem = slova.join(' ').length;
  let nej = 1;
  let rozdil = Infinity;
  for (let i = 1; i < slova.length; i++) {
    const a = slova.slice(0, i).join(' ').length;
    const d = Math.abs(celkem - 1 - 2 * a);
    if (d < rozdil) {
      rozdil = d;
      nej = i;
    }
  }
  return [slova.slice(0, nej).join(' '), slova.slice(nej).join(' ')];
}

function kresliSnimek(x, W, H, s, obrazky) {
  const naVysku = H > W;
  x.save();
  x.textAlign = 'center';
  x.textBaseline = 'middle';
  const u = Math.min(W, H) / 100;
  if (s.typ === 'majales') {
    const g = x.createLinearGradient(0, 0, W, H);
    g.addColorStop(0, '#3044F3');
    g.addColorStop(1, '#1a2296');
    x.fillStyle = g;
    x.fillRect(0, 0, W, H);
    x.fillStyle = B.ruzova;
    if (naVysku) {
      pasuj(x, s.datum.trim(), ANTON, W * 0.8, H * 0.2);
      x.fillText(s.datum.trim(), W / 2, H * 0.36);
      x.fillStyle = B.mlecna;
      pasuj(x, String(s.rok), ANTON, W * 0.8, H * 0.2);
      x.fillText(String(s.rok), W / 2, H * 0.6);
    } else {
      const v = pasuj(x, `MAJÁLES ${s.rok}`, ANTON, W * 0.88, H * 0.36);
      x.fillText(`MAJÁLES ${s.rok}`, W / 2, H * 0.27); // obsah drží nahoře, spodek stěny zakrývá kapela
      x.fillStyle = B.mlecna;
      const pod = `${s.datum.trim()} · ${s.misto}`.toUpperCase();
      pasuj(x, pod, GROTESK, W * 0.86, v * 0.3);
      x.fillText(pod, W / 2, H * 0.27 + v * 0.8);
    }
  } else if (s.typ === 'partner') {
    const img = s.logo && obrazky.get(s.logo);
    x.fillStyle = B.mlecna;
    x.fillRect(0, 0, W, H);
    x.fillStyle = B.modra;
    pasuj(x, s.uroven.toUpperCase(), GROTESK, W * 0.8, u * 7);
    x.fillText(s.uroven.toUpperCase(), W / 2, H * (naVysku ? 0.1 : 0.09));
    const bw = W * 0.8;
    const bh = H * (naVysku ? 0.5 : 0.4);
    const cy = H * (naVysku ? 0.56 : 0.36);
    if (img) {
      const pomer = img.naturalWidth && img.naturalHeight ? img.naturalWidth / img.naturalHeight : s.pomer || 2;
      let w = bw;
      let h = w / pomer;
      if (h > bh) {
        h = bh;
        w = h * pomer;
      }
      x.drawImage(img, W / 2 - w / 2, cy - h / 2, w, h);
    } else {
      x.fillStyle = B.pulnoc;
      const slova = s.nazev.toUpperCase().split(/\s+/);
      const radky = naVysku ? slova : s.nazev.length > 14 ? dveRadky(slova) : [slova.join(' ')];
      const vr = Math.min(bh / radky.length, u * 34);
      radky.forEach((r, i) => {
        pasuj(x, r, ANTON, bw, vr * 0.9);
        x.fillText(r, W / 2, cy + (i - (radky.length - 1) / 2) * vr);
      });
    }
  } else {
    x.fillStyle = B.pulnoc;
    x.fillRect(0, 0, W, H);
    x.strokeStyle = B.ruzova;
    x.lineWidth = u * 1.6;
    x.setLineDash([u * 6, u * 4]);
    x.strokeRect(u * 6, u * 6, W - u * 12, H - u * 12);
    x.fillStyle = B.ruzova;
    const slova = s.nadpis.toUpperCase().split(/\s+/);
    const radky = naVysku ? slova : [slova.join(' ')];
    const vr = naVysku ? H * 0.17 : H * 0.34;
    const cy = naVysku ? H * 0.4 : H * 0.27;
    let v = vr;
    radky.forEach((r, i) => {
      v = pasuj(x, r, ANTON, W * 0.76, vr * 0.92);
      x.fillText(r, W / 2, cy + (i - (radky.length - 1) / 2) * vr);
    });
    x.fillStyle = B.mlecna;
    if (naVysku) {
      const sl = s.text.split(/\s+|(?<=\/)/);
      sl.forEach((r, i) => {
        pasuj(x, r, GROTESK, W * 0.74, u * 13);
        x.fillText(r, W / 2, H * 0.7 + i * u * 16);
      });
    } else {
      pasuj(x, s.text, GROTESK, W * 0.74, H * 0.1);
      x.fillText(s.text, W / 2, cy + vr * 0.5 + H * 0.06);
    }
  }
  x.restore();
}

function stanek(st, sv, rnd, typ, barvy) {
  const [a, b] = barvy;
  const drevo = C('#8a5f48');
  for (const [x, z] of [[-1.4, -1.2], [1.4, -1.2], [-1.4, 1.2], [1.4, 1.2]]) st.kvadr(0.12, 2.3, 0.12, x, 1.15, z, drevo);
  st.kvadr(3, 1, 0.14, 0, 0.5, 1.25, b);
  st.kvadr(0.14, 1, 2.4, -1.45, 0.5, 0, b);
  st.kvadr(0.14, 1, 2.4, 1.45, 0.5, 0, b);
  st.kvadr(3.1, 0.08, 0.5, 0, 1.04, 1.25, drevo);
  st.kvadr(2.9, 2.2, 0.08, 0, 1.1, -1.25, a.clone().multiplyScalar(0.7));
  sv.pridej(new PlaneGeometry(2.6, 1.1), C(B.teplo, 0.5), M(0, 1.7, -1.2));
  if (typ === 0) {
    const g = new ConeGeometry(2.45, 1.5, 8, 1);
    st.pridej(g, (x, y, z) => (Math.floor(((Math.atan2(z, x) + TAU) % TAU) / (TAU / 8)) % 2 ? a : b), M(0, 3.05, 0, Math.PI / 8));
    st.pridej(new CylinderGeometry(2.45, 2.45, 0.34, 8, 1, true), (x, y, z) => (Math.floor(((Math.atan2(z, x) + TAU) % TAU) / (TAU / 8)) % 2 ? b : a), M(0, 2.16, 0, Math.PI / 8));
  } else {
    const tr = new Shape();
    tr.moveTo(-1.75, 0);
    tr.lineTo(1.75, 0);
    tr.lineTo(0, 1.25);
    tr.closePath();
    const pruh = (x) => (Math.floor((x + 10) / 0.45) % 2 ? a : b);
    // hřeben podél pultu: profil v rovině z–y, vytažený podél x
    st.pridej(new ExtrudeGeometry(tr, { depth: 3.4, bevelEnabled: false }), (x, y, z) => pruh(z), M(-1.7, 2.3, 0, Math.PI / 2));
    st.kvadr(3.4, 0.3, 0.06, 0, 2.18, 1.75, a);
    st.kvadr(3.4, 0.3, 0.06, 0, 2.18, -1.75, a);
  }
}

// ---------- hlavní ----------
export async function init(root) {
  const canvas = root.querySelector('.hero3d-platno');
  const tlacitko = root.querySelector('.hero3d-pauza');
  if (!canvas) return false;
  // ?smycka (= auto) nebo ?smycka=36: režim pro render videa – nic neběží samo, snímky kreslí info.vykresli(t)
  const parSmycka = new URLSearchParams(location.search).get('smycka');
  const render = parSmycka !== null;
  const klid = render || matchMedia('(prefers-reduced-motion: reduce)').matches;
  const maly = Math.min(innerWidth, innerHeight) < 720;

  let renderer;
  try {
    renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  } catch {
    return false;
  }
  renderer.setPixelRatio(render ? devicePixelRatio || 1 : Math.min(devicePixelRatio || 1, maly ? 1.5 : 1.75));
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;
  renderer.info.autoReset = false;

  // písma pro kreslení na plátno LED stěny (Anton je dělený podle unicode-range, proto i znaky s háčky)
  const snimky = JSON.parse(root.dataset.snimky || '[]');
  const vsechenText = 'MAJÁLES 0123456789 . · / ' + snimky.map((s) => Object.values(s).join(' ')).join(' ');
  try {
    await Promise.all([
      document.fonts.load('400 64px Anton', vsechenText.toUpperCase()),
      document.fonts.load('700 32px "Space Grotesk"', vsechenText + vsechenText.toUpperCase()),
    ]);
    await document.fonts.ready;
  } catch {
    /* nevadí, nakreslí se náhradním písmem */
  }
  const obrazky = new Map();
  await Promise.all(
    snimky
      .filter((s) => s.logo)
      .map(
        (s) =>
          new Promise((res) => {
            const img = new Image();
            img.onload = () => {
              // SVG bez rozměrů některé prohlížeče na canvas nenakreslí → radši text
              if (img.naturalWidth > 0) obrazky.set(s.logo, img);
              res();
            };
            img.onerror = () => res();
            img.src = s.logo;
          }),
      ),
  );

  const rnd = nahoda(2027);
  const scene = new Scene();
  const MLHA = new Color('#171d86');
  scene.fog = new Fog(MLHA, 30, 130);
  const camera = new PerspectiveCamera(32, 1, 0.5, 600);
  // postprocess: záře světel (bloom), barvy do sRGB; hrany vyhlazuje MSAA v render targetu
  const composer = new EffectComposer(renderer, new WebGLRenderTarget(1, 1, { type: HalfFloatType, samples: 0 }));
  composer.addPass(new RenderPass(scene, camera));
  const zare = new UnrealBloomPass(new Vector2(256, 256), 0.55, 0.45, 1.0);
  // pojistka: jediný pixel NaN/Inf z kteréhokoli materiálu by záře rozmazala do velkého černého obdélníku;
  // isnan() překladač D3D (ANGLE) vyhodí, proto test přes bity exponentu
  zare.materialHighPassFilter.fragmentShader = zare.materialHighPassFilter.fragmentShader.replace(
    'vec4 texel = texture2D( tDiffuse, vUv );',
    'vec4 texel = texture2D( tDiffuse, vUv );\n\t\t\tif ( any( equal( floatBitsToUint( texel ) & 0x7f800000u, uvec4( 0x7f800000u ) ) ) ) texel = vec4( 0.0 );',
  );
  composer.addPass(zare);
  composer.addPass(new OutputPass());

  // ----- obloha -----
  {
    const g = new SphereGeometry(300, 24, 16);
    const p = g.attributes.position;
    const c = new Float32Array(p.count * 3);
    const zastavky = [
      [-0.2, C('#3a3ae0')],
      [0.0, C('#4a4cf0')],
      [0.07, C(B.modra)],
      [0.3, C('#161c84')],
      [0.7, C(B.pulnoc)],
      [1.01, C('#070a38')],
    ];
    for (let i = 0; i < p.count; i++) {
      const h = p.getY(i) / 300;
      let k = 0;
      while (k < zastavky.length - 2 && h > zastavky[k + 1][0]) k++;
      const [h0, c0] = zastavky[k];
      const [h1, c1] = zastavky[k + 1];
      const b = c0.clone().lerp(c1, MathUtils.clamp((h - h0) / (h1 - h0), 0, 1));
      c[i * 3] = b.r;
      c[i * 3 + 1] = b.g;
      c[i * 3 + 2] = b.b;
    }
    g.setAttribute('color', new BufferAttribute(c, 3));
    const m = new Mesh(g, new MeshBasicMaterial({ vertexColors: true, side: BackSide, fog: false, depthWrite: false }));
    m.renderOrder = -10;
    m.frustumCulled = false;
    scene.add(m);
    // prostředí pro odlesky (kov trussu, dlažba): stejná obloha + pár barevných světel pódia a stánků
    const envScena = new Scene();
    envScena.add(new Mesh(g, m.material));
    for (const [x, y, z, c, r] of [[0, 8, -30, B.hot, 10], [-26, 12, -8, '#6f80ff', 8], [26, 12, -8, '#6f80ff', 8], [0, 3, 40, '#ffb36b', 9]]) {
      const k = new Mesh(new SphereGeometry(r, 12, 8), new MeshBasicMaterial({ color: C(c, 2.5) }));
      k.position.set(x, y, z);
      envScena.add(k);
    }
    const pmrem = new PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(envScena, 0.03).texture;
    scene.environmentIntensity = 0.3;
    pmrem.dispose();

    const n = 220;
    const sp = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const a = rnd() * TAU;
      const e = 0.22 + rnd() * 1.2;
      sp[i * 3] = Math.cos(a) * Math.cos(e) * 280;
      sp[i * 3 + 1] = Math.sin(e) * 280;
      sp[i * 3 + 2] = Math.sin(a) * Math.cos(e) * 280;
    }
    const sg = new BufferGeometry();
    sg.setAttribute('position', new BufferAttribute(sp, 3));
    const hv = new Points(sg, new PointsMaterial({ color: C(B.mlecna), size: 1.6, sizeAttenuation: false, fog: false, transparent: true, opacity: 0.7, depthWrite: false }));
    hv.frustumCulled = false;
    scene.add(hv);
  }

  // ----- světla -----
  scene.add(new HemisphereLight(new Color('#6f7fff'), new Color('#10155e'), 1.75));
  const zapad = new DirectionalLight(new Color('#ff9fd0'), 0.5);
  zapad.position.set(-14, 9, -24);
  scene.add(zapad);
  // teplé světlo od náměstí (lampy, stánky) zepředu na fasády, ať je vidět jejich barva a není všechno do fialova
  const predni = new DirectionalLight(new Color('#ffcfae'), 0.5);
  predni.position.set(8, 12, 30);
  scene.add(predni);
  const washA = new PointLight(new Color(B.hot), 200, 30, 1.8);
  washA.position.set(-3.4, 5, 2.4);
  const washB = new PointLight(new Color('#5a6cff'), 200, 30, 1.8);
  washB.position.set(3.4, 5, 2.4);
  const uvnitr = new PointLight(new Color(B.ruzova), 90, 16, 1.6);
  uvnitr.position.set(0, 6.6, -5.3);
  const strobo = new PointLight(new Color(B.mlecna), 0, 46, 1.4);
  strobo.position.set(0, 6, 4);
  // teplé světlo stánků: výš a dál od stříšek, jinak se stříšky přepalovaly do bílé záře
  const teploL = new PointLight(new Color('#ffb36b'), 32, 22, 1.6);
  teploL.position.set(-11, 5.2, 10);
  const teploP = new PointLight(new Color('#ffb36b'), 32, 22, 1.6);
  teploP.position.set(11, 5.2, 10);
  scene.add(washA, washB, uvnitr, strobo, teploL, teploP);
  const stinSvetla = (s, mapa, near, far) => {
    s.castShadow = true;
    s.shadow.mapSize.set(mapa, mapa);
    s.shadow.camera.near = near;
    s.shadow.camera.far = far;
    s.shadow.bias = -0.0002;
    s.shadow.normalBias = 0.03;
    s.shadow.radius = 3;
  };
  // reflektor z přední hrany střechy do publika: stíny lidí, stánků a stromů na dlažbě
  const reflektor = new SpotLight(new Color('#ffd9ef'), 85, 80, 0.98, 0.8, 1.5);
  reflektor.position.set(0, 9.2, 3.4);
  reflektor.target.position.set(0, 0, 16);
  stinSvetla(reflektor, 4096, 2, 70);
  // přední světlo na kapelu (stíny muzikantů na podlaze a na plachtách)
  const naKapelu = new SpotLight(new Color('#fff0f6'), 22, 30, 0.75, 0.7, 1.4);
  naKapelu.position.set(0, 7.2, 4.5);
  naKapelu.target.position.set(0, 1.8, -3);
  stinSvetla(naKapelu, 2048, 2, 25);
  scene.add(reflektor, reflektor.target, naKapelu, naKapelu.target);

  // ----- dlažba -----
  const texKolecko = texturaKolecka();
  {
    const zem = new Mesh(new PlaneGeometry(440, 440), new MeshStandardMaterial({ map: texturaDlazby(rnd), color: C('#565cb0'), roughness: 0.58, metalness: 0 }));
    zem.receiveShadow = true;
    zem.material.map.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    zem.rotation.x = -Math.PI / 2;
    scene.add(zem);
  }

  // ----- statická scéna -----
  const st = new Stavba(); // osvětlená
  const sv = new Stavba(); // svítící (okna, hodiny)
  sv.rodic = st;
  const zarovky = []; // [x,y,z, barva]
  const kola = []; // světelná kolečka: {p, s, c, k:'z'(zem)|'b'(billboard), f?}
  const MAJKA = { x: -16.2, z: -3.6, h: 12.5, venec: 9.6 }; // májka vlevo za pódiem
  const FOH = { x: 3.6, z: 15.5 }; // zvukařský stan v publiku

  // domy: zadní řada vedle radnice a obě boční řady
  const ZZ = -13.5;
  st.v(M(0, 0, ZZ), () => radnice(st, sv));
  rada(st, sv, rnd, -10.6, ZZ, -1, 0, 0, 44);
  rada(st, sv, rnd, 10.6, ZZ, 1, 0, 0, 44);
  rada(st, sv, rnd, -31, ZZ + 3, 0, 1, Math.PI / 2, 70);
  rada(st, sv, rnd, 31, ZZ + 3, 0, 1, -Math.PI / 2, 70);
  // slavnostní žárovky po hlavní římse radnice a po stupních jejího štítu
  {
    const hR = 8;
    const linka = (body, krok) => {
      for (let i = 0; i < body.length - 1; i++) {
        const [x1, y1] = body[i];
        const [x2, y2] = body[i + 1];
        const n = Math.max(1, Math.round(Math.hypot(x2 - x1, y2 - y1) / krok));
        for (let k = 0; k < n; k++) zarovky.push([x1 + ((x2 - x1) * k) / n, y1 + ((y2 - y1) * k) / n, ZZ + 0.5]);
      }
    };
    for (const s of [-1, 1]) linka([[s * 10.4, hR + 0.32], [s * 4.25, hR + 0.32]], 0.5);
    const a = 4.1;
    const gh = 5;
    const stupne = [[a, hR], [a * 0.74, hR], [a * 0.74, hR + gh * 0.36], [a * 0.46, hR + gh * 0.36], [a * 0.46, hR + gh * 0.7], [a * 0.2, hR + gh * 0.7], [a * 0.2, hR + gh]];
    linka([...stupne, ...stupne.slice().reverse().map(([x, y]) => [-x, y])], 0.42);
  }

  // pódium
  const drevo = C('#9a6a4c');
  const drevoT = C('#5b3c33');
  const bila = mix(B.mlecna, '#ffffff', 0.4);
  const cerna = C('#0c0e2e');
  const PY = 1.25; // výška podlahy pódia
  const KAP = 1.1; // kapela a její nástroje jsou o kus větší než publikum, ať jsou z dálky čitelné
  // kde stojí muzikanti: [x, z, natočení]
  const KAPELA = { zpev: [0.3, -1.35, 0], kytara: [3.3, -1.9, -0.35], basa: [-3.3, -2.1, 0.38], bici: [0, -4.92, 0], klavesy: [-3.55, -4.5, 0.4] };
  st.kvadr(12.6, PY, 6.6, 0, PY / 2, -3, drevoT);
  st.kvadr(12.8, 0.14, 6.8, 0, PY, -3, drevo);
  for (const x of [-6.25, 6.25]) for (const z of [-0.2, -5.9]) st.kvadr(0.4, 6.7, 0.4, x, 3.35 + 0.6, z, drevo);
  // plochá dřevěná střecha, vpředu lehce zvednutá
  {
    const m = new Matrix4().makeTranslation(0, 7.85, -2.3).multiply(new Matrix4().makeRotationX(0.07));
    st.pridej(new BoxGeometry(16.4, 0.32, 10.4), drevo, m);
    for (let x = -7; x <= 7; x += 2) st.pridej(new BoxGeometry(0.22, 0.34, 10.2), drevoT, m.clone().multiply(new Matrix4().makeTranslation(x, -0.3, 0)));
  }
  // tmavé sametové závěsy vzadu a po stranách: tenká deska (zvenku) a před ní zvlněná látka, která chytá světlo
  {
    const samet = C('#1d1828');
    const zaves = (w, h) => {
      const g = new PlaneGeometry(w, h, Math.round(w * 9), 1);
      const p = g.attributes.position;
      for (let i = 0; i < p.count; i++) p.setZ(i, 0.05 * Math.sin(p.getX(i) * 9.5));
      g.computeVertexNormals();
      return g;
    };
    st.s([0.95, 0], () => {
      st.kvadr(12.5, 6, 0.12, 0, PY + 3, -6.05, samet);
      st.kvadr(0.12, 6, 3.6, -6.25, PY + 3, -4.2, samet);
      st.kvadr(0.12, 6, 3.6, 6.25, PY + 3, -4.2, samet);
      st.pridej(zaves(12.3, 6), samet, M(0, PY + 3, -5.93));
      st.pridej(zaves(3.6, 6), samet, M(-6.13, PY + 3, -4.2, Math.PI / 2));
      st.pridej(zaves(3.6, 6), samet, M(6.13, PY + 3, -4.2, -Math.PI / 2));
    });
  }
  // rám LED stěny
  st.kvadr(10, 4.9, 0.2, 0, PY + 2.6, -5.9, cerna);
  // truss + světla
  const FIX = [];
  const kov = C('#b4b9df');
  for (const [y, z] of [[7.1, 1.3]]) {
    // příhradový nosník: horní a dolní pásy vpředu i vzadu, svislice a diagonály
    for (const dz of [0, -0.34]) {
      st.kvadr(13.8, 0.1, 0.1, 0, y, z + dz, kov);
      st.kvadr(13.8, 0.1, 0.1, 0, y + 0.32, z + dz, kov);
    }
    for (let x = -6.8; x <= 6.81; x += 0.8) {
      st.kvadr(0.05, 0.34, 0.05, x, y + 0.16, z, kov);
      st.kvadr(0.05, 0.05, 0.34, x, y, z - 0.17, kov);
      if (x < 6.7) st.pridej(new BoxGeometry(0.035, 0.86, 0.035), kov, new Matrix4().makeTranslation(x + 0.4, y + 0.16, z).multiply(new Matrix4().makeRotationZ(1.19)));
    }
  }
  // dvě příhradové věže, na kterých nosník visí
  for (const cx of [-6.95, 6.95]) {
    const cz = 1.13;
    st.kvadr(0.9, 0.06, 0.9, cx, 0.03, cz, cerna);
    for (const [dx, dz] of [[-0.2, -0.2], [0.2, -0.2], [-0.2, 0.2], [0.2, 0.2]]) st.kvadr(0.05, 7.45, 0.05, cx + dx, 3.72, cz + dz, kov);
    for (let y = 0.4; y < 7.3; y += 0.5) {
      st.kvadr(0.4, 0.035, 0.035, cx, y, cz - 0.2, kov);
      st.kvadr(0.4, 0.035, 0.035, cx, y, cz + 0.2, kov);
      st.kvadr(0.035, 0.035, 0.4, cx - 0.2, y, cz, kov);
      st.kvadr(0.035, 0.035, 0.4, cx + 0.2, y, cz, kov);
      if (y < 6.9) {
        st.pridej(new BoxGeometry(0.03, 0.64, 0.03), kov, new Matrix4().makeTranslation(cx, y + 0.25, cz + 0.2).multiply(new Matrix4().makeRotationZ(0.67)));
        st.pridej(new BoxGeometry(0.03, 0.64, 0.03), kov, new Matrix4().makeTranslation(cx + (cx < 0 ? 0.2 : -0.2), y + 0.25, cz).multiply(new Matrix4().makeRotationX(0.67)));
      }
    }
  }
  // zavěšené reprosoustavy (line array) vedle pódia, spodní boxy víc skloněné k publiku
  for (const s of [-1, 1]) {
    const x = s * 8.25;
    st.kvadr(0.04, 0.9, 0.04, x - 0.35, 7.45, 0.9, kov);
    st.kvadr(0.04, 0.9, 0.04, x + 0.35, 7.45, 0.9, kov);
    st.kvadr(1.15, 0.12, 0.85, x, 7.02, 0.9, cerna);
    for (let k = 0; k < 7; k++) {
      const m = new Matrix4().makeTranslation(x, 6.72 - k * 0.47 - k * k * 0.006, 0.9 + k * k * 0.012).multiply(new Matrix4().makeRotationX(k * 0.055));
      st.pridej(new BoxGeometry(1.1, 0.44, 0.8), cerna, m);
      st.pridej(new BoxGeometry(1.0, 0.3, 0.02), C('#2a3078'), m.clone().multiply(new Matrix4().makeTranslation(0, 0, 0.41)));
    }
  }
  // zábrana před pódiem (koridor pro ochranku)
  {
    const zx = 1.85;
    st.kvadr(13, 0.08, 0.08, 0, 1.12, zx, C('#c9cdea'));
    st.kvadr(13, 0.82, 0.03, 0, 0.62, zx, C('#262b74'));
    for (let x = -6.5; x <= 6.51; x += 1) {
      st.kvadr(0.07, 1.16, 0.07, x, 0.58, zx, C('#c9cdea'));
      st.kvadr(0.08, 0.06, 0.7, x, 0.03, zx - 0.3, C('#c9cdea'));
    }
  }
  for (let i = 0; i < 6; i++) {
    const x = -5 + i * 2;
    st.kvadr(0.36, 0.42, 0.36, x, 6.82, 1.3, cerna);
    FIX.push(new Vector3(x, 6.65, 1.34));
  }
  // laserové hlavy mezi světly
  for (const x of [-4, 4]) {
    st.kvadr(0.34, 0.24, 0.3, x, 6.86, 1.3, cerna);
    sv.pridej(new CircleGeometry(0.05, 8), C(B.hot), M(x, 6.82, 1.46));
  }
  // reproduktory
  for (const x of [-5.45, 5.45]) {
    st.kvadr(1.2, 2.5, 1.0, x, PY + 1.32, -0.75, cerna);
    for (const y of [0.7, 1.9]) sv.pridej(new CircleGeometry(0.4, 12), C('#23286e'), M(x, PY + y, -0.24));
  }
  for (const x of [-7.95, 7.95]) {
    st.kvadr(1.5, 1.3, 1.3, x, 0.65, 0.4, cerna);
    for (const y of [0.4, 0.95]) sv.pridej(new CircleGeometry(0.22, 12), C('#23286e'), M(x - 0.36, y, 1.06));
    for (const y of [0.4, 0.95]) sv.pridej(new CircleGeometry(0.22, 12), C('#23286e'), M(x + 0.36, y, 1.06));
  }
  // bicí, klávesy, aparáty, odposlechy, stojany na mikrofony, pedály a kabely
  // (rozměry v měřítku kapely KAP, aby nástroje seděly k postavám; hráči stojí v počátku svého rámu a koukají k +z)
  const RISER = 0.3;
  const chrom = C('#d6d9e6');
  const mosaz = C('#d4ad5a');
  const blana = C('#eee8de');
  const obal = C('#b8306c'); // fólie kotlů
  const tolex = C('#15141d'); // potah aparátů
  const LESK = [0.25, 0.95]; // chrom
  const tyc = (a, b, r, barva, seg = 8) => st.pridej(tycGeo(a, b, r, seg), barva);
  const ramec = ([x, z, ry], y = PY + 0.07) => M(x, y, z, ry, KAP, KAP, KAP);
  st.s([0.7, 0], () => st.kvadr(3.2, RISER, 2.4, 0, PY + RISER / 2 + 0.07, -4.2, C('#1c1a26')));
  // trojnožka stojanu: tyč a tři nohy (a0 = natočení nohou)
  const stojan = (x, z, h, r = 0.2, a0 = 0.6) => {
    st.s(LESK, () => {
      tyc(new Vector3(x, 0, z), new Vector3(x, h, z), 0.012, chrom);
      for (let k = 0; k < 3; k++) {
        const a = (k / 3) * TAU + a0;
        tyc(new Vector3(x, 0.16, z), new Vector3(x + Math.cos(a) * r, 0.01, z + Math.sin(a) * r), 0.009, chrom);
      }
    });
  };
  // bicí pro praváka: hi-hat a virbl vlevo od bubeníka (+x), floor tom a ride vpravo (−x)
  st.v(ramec(KAPELA.bici, PY + RISER + 0.07), () => {
    const kotel = (r, h, x, y, z, rx = 0, rz = 0, plast = obal, plastPovrch = [0.3, 0.15], horni = blana) => {
      const m = R(x, y, z, rx, 0, rz);
      st.s(plastPovrch, () => st.pridej(new CylinderGeometry(r, r, h, 30, 1, true), plast, m));
      st.s([0.65, 0], () => {
        st.pridej(new CircleGeometry(r * 0.97, 30).rotateX(-Math.PI / 2).translate(0, h / 2, 0), horni, m);
        st.pridej(new CircleGeometry(r * 0.97, 30).rotateX(Math.PI / 2).translate(0, -h / 2, 0), blana, m);
      });
      st.s(LESK, () => {
        for (const s of [-1, 1]) st.pridej(new TorusGeometry(r, 0.012, 6, 30).rotateX(Math.PI / 2).translate(0, (s * h) / 2, 0), chrom, m);
      });
    };
    const cinel = (r, x, y, z, rx, rz) => {
      const p = [[0.001, 0.05], [0.05, 0.048], [0.07, 0.024], [r, 0], [r, -0.005], [0.07, 0.019], [0.05, 0.043], [0.001, 0.045]].map(([a, b]) => new Vector2(a, b));
      st.s([0.32, 0.85], () => st.pridej(new LatheGeometry(p, 40), mosaz, R(x, y, z, rx, 0, rz)));
    };
    // stolička
    st.s([0.6, 0], () => st.pridej(new CylinderGeometry(0.17, 0.17, 0.08, 20), C('#1d1b25'), M(0, 0.52, 0)));
    stojan(0, 0, 0.48, 0.22);
    // velký buben (osa podél z), přední blána s růžovým kolečkem
    kotel(0.28, 0.42, 0, 0.29, 0.62, Math.PI / 2, 0, obal, [0.3, 0.15], C('#141318'));
    st.s([0.5, 0], () => st.pridej(new CircleGeometry(0.12, 24), C(B.hot), M(0, 0.29, 0.837)));
    st.s(LESK, () => {
      for (const s of [-1, 1]) tyc(new Vector3(s * 0.22, 0.12, 0.8), new Vector3(s * 0.34, 0.0, 0.86), 0.01, chrom);
      // pedál kopáku a hi-hatky
      st.kvadr(0.09, 0.02, 0.26, -0.08, 0.03, 0.3, chrom);
      st.kvadr(0.09, 0.02, 0.26, 0.42, 0.03, 0.16, chrom);
    });
    // virbl (chromový kotel), dva tomy na kopáku, floor tom na nožičkách
    kotel(0.17, 0.14, 0.26, 0.62, 0.34, 0, 0, chrom, LESK);
    stojan(0.26, 0.34, 0.55, 0.18);
    kotel(0.13, 0.13, 0.15, 0.86, 0.6, -0.35, 0.12);
    kotel(0.14, 0.14, -0.17, 0.86, 0.6, -0.35, -0.12);
    kotel(0.2, 0.24, -0.48, 0.46, 0.26);
    st.s(LESK, () => {
      for (const [dx, dz] of [[-0.16, 0.1], [0.12, 0.14], [-0.02, -0.18]]) tyc(new Vector3(-0.48 + dx, 0.4, 0.26 + dz), new Vector3(-0.48 + dx * 1.3, 0.0, 0.26 + dz * 1.3), 0.008, chrom);
    });
    // hi-hat, crash, ride a druhý crash
    stojan(0.52, 0.3, 0.92, 0.2);
    cinel(0.18, 0.52, 0.9, 0.3, 0, 0);
    cinel(0.18, 0.52, 0.93, 0.3, Math.PI, 0);
    stojan(0.6, 0.72, 1.2, 0.24);
    cinel(0.25, 0.55, 1.26, 0.66, -0.28, 0.22);
    stojan(-0.72, 0.6, 1.02, 0.24);
    cinel(0.29, -0.66, 1.1, 0.52, -0.2, -0.18);
    stojan(-0.36, 0.95, 1.3, 0.22);
    cinel(0.22, -0.36, 1.34, 0.9, -0.42, 0.05);
  });
  // klávesy na X stojanu
  st.v(ramec(KAPELA.klavesy), () => {
    st.s([0.35, 0.8], () => {
      for (const s of [-1, 1]) {
        tyc(new Vector3(-0.45, 0, 0.36 + s * 0.16), new Vector3(0.45, 0.86, 0.36 - s * 0.04), 0.018, C('#2a2a33'));
        tyc(new Vector3(0.45, 0, 0.36 + s * 0.16), new Vector3(-0.45, 0.86, 0.36 - s * 0.04), 0.018, C('#2a2a33'));
      }
    });
    st.s([0.4, 0.1], () => st.kvadr(1.18, 0.09, 0.36, 0, 0.92, 0.38, C('#18171f')));
    // bílé klávesy (každá druhá o odstín tmavší, ať jsou vidět jednotlivé) a černé
    st.s([0.35, 0], () => {
      st.pridej(new BoxGeometry(1.06, 0.022, 0.15, 36, 1, 1), (lx) => (Math.floor((lx + 0.53) / (1.06 / 36)) % 2 ? C('#f2efe9') : C('#dedad3')), M(0, 0.975, 0.3));
      for (let k = 0; k < 35; k++) {
        if ([2, 6].includes(k % 7)) continue;
        st.kvadr(0.016, 0.022, 0.085, -0.53 + ((k + 1) * 1.06) / 36, 0.99, 0.27, C('#101016'));
      }
    });
    // ovládací panel s pár barevnými světýlky
    for (let k = 0; k < 6; k++) sv.pridej(new CircleGeometry(0.009, 8).rotateX(-Math.PI / 2), k % 2 ? C(B.hot) : C('#7f8dff'), M(-0.4 + k * 0.08, 0.968, 0.44));
    // čelní plachta stojanu v barvě Majálesu
    st.s([0.8, 0], () => st.kvadr(1.1, 0.72, 0.02, 0, 0.5, 0.55, C(B.modra, 0.85)));
  });
  // aparáty: kytarový stack za kytaristou, basová skříň za basákem
  const aparat = (x, z, ry, w, h, d, hlavaH) => {
    st.v(M(x, PY + 0.07, z, ry, KAP, KAP, KAP), () => {
      st.s([0.75, 0], () => st.kvadr(w, h, d, 0, h / 2, 0, tolex));
      st.s([0.9, 0], () => st.kvadr(w - 0.08, h - 0.1, 0.01, 0, h / 2, d / 2 + 0.004, C('#2b2a36')));
      st.s([0.5, 0], () => st.kvadr(w, hlavaH, d * 0.9, 0, h + hlavaH / 2, -d * 0.05, tolex));
      st.s([0.3, 0.9], () => st.kvadr(w * 0.7, 0.04, 0.01, 0, h + hlavaH * 0.45, d * 0.4 + 0.006, mosaz));
      sv.pridej(new PlaneGeometry(0.16, 0.035), C(B.mlecna, 0.85), M(0, h + hlavaH * 0.75, d * 0.4 + 0.008));
      sv.pridej(new CircleGeometry(0.01, 8), C(B.hot), M(w * 0.38, h + hlavaH * 0.45, d * 0.4 + 0.012));
    });
  };
  aparat(3.75, -3.3, -0.25, 0.76, 0.76, 0.36, 0.26);
  aparat(-4.95, -3.05, 0.55, 0.62, 1.18, 0.46, 0.2);
  // odposlechy (klíny) natočené ke kapele, s mřížkou
  {
    const kl = new Shape();
    kl.moveTo(0, 0);
    kl.lineTo(0.52, 0);
    kl.lineTo(0.52, 0.12);
    kl.lineTo(0.08, 0.36);
    kl.lineTo(0, 0.33);
    kl.closePath();
    for (const [x, ry] of [[-2.6, 0.25], [-0.8, 0], [1.4, 0], [3.2, -0.25]]) {
      st.v(M(x, PY + 0.07, -0.18, ry + Math.PI), () => {
        st.s([0.7, 0], () => st.pridej(new ExtrudeGeometry(kl, { depth: 0.72, bevelEnabled: false }), tolex, M(0.36, 0, 0, -Math.PI / 2)));
        st.s([0.9, 0], () => st.pridej(new PlaneGeometry(0.64, 0.4), C('#2b2a36'), new Matrix4().makeTranslation(0, 0.25, 0.31).multiply(new Matrix4().makeRotationX(-1.07))));
      });
    }
  }
  // stojan zpěváka stojí prázdný vedle (mikrofon má v ruce)
  st.v(ramec(KAPELA.zpev), () => stojan(0.6, 0.55, 1.3, 0.2));
  // kytarista a basák: stojan s ramenem k puse (sbory), před nimi pedálová deska, kabely k aparátu
  for (const kdo of [KAPELA.kytara, KAPELA.basa]) {
    st.v(ramec(kdo), () => {
      stojan(-0.12, 0.75, 1.3, 0.2, 1.65);
      st.s(LESK, () => tyc(new Vector3(-0.12, 1.3, 0.75), new Vector3(-0.05, 1.5, 0.32), 0.01, chrom));
      st.s([0.5, 0.2], () => st.pridej(tycGeo(new Vector3(-0.05, 1.5, 0.32), new Vector3(-0.02, 1.55, 0.19), 0.018, 10), C('#1a1a22')));
      st.s([0.6, 0.2], () => st.kvadr(0.62, 0.05, 0.3, 0.08, 0.025, 0.36, C('#1b1a22')));
      ['#2a8a5a', '#d8c23a', '#c24a3a', '#3a6ad8'].forEach((b, k) => {
        st.s([0.4, 0.1], () => st.kvadr(0.11, 0.05, 0.17, -0.14 + k * 0.145, 0.075, 0.37, C(b)));
        sv.pridej(new CircleGeometry(0.008, 8).rotateX(-Math.PI / 2), C('#ff5a5a'), M(-0.14 + k * 0.145, 0.102, 0.32));
      });
      st.s([0.5, 0.1], () => {
        const kabel = (body) => st.pridej(new TubeGeometry(new CatmullRomCurve3(body.map(([x, z]) => new Vector3(x, 0.014, z))), 40, 0.013, 6), C('#0d0d12'));
        kabel([[-0.2, 0.3], [-0.38, 0.1], [-0.42, -0.4], [-0.2, -0.9], [-0.05, -1.1]]);
        kabel([[-0.12, 0.75], [-0.5, 0.85], [-1.1, 0.7], [-1.6, 0.9]]);
      });
    });
  }
  // setlisty u odposlechů a lahve s vodou
  st.s([0.8, 0], () => {
    for (const [x, z, r] of [[-2.2, -0.38, 0.2], [-0.4, -0.32, -0.1], [1.75, -0.36, 0.15], [3.55, -0.42, -0.2]]) st.pridej(new PlaneGeometry(0.22, 0.3).rotateX(-Math.PI / 2), C('#f4f2ec'), M(x, PY + 0.072, z, r));
  });
  st.s([0.2, 0], () => {
    for (const [x, y, z] of [[-1.3, PY + 0.07, -0.6], [2.2, PY + 0.07, -0.75], [0.85, PY + RISER + 0.07, -3.4]]) st.pridej(new CylinderGeometry(0.035, 0.035, 0.22, 10), C('#8fb4ff', 0.9), M(x, y + 0.11, z));
  });
  // schůdky
  for (let i = 0; i < 4; i++) st.kvadr(1.4, 0.3, 0.4, -7.2, 0.15 + i * 0.3, -1.4 - i * 0.4, drevoT);

  // stánky po stranách
  const BARVY_STANKU = [
    [C(B.hot), C(B.mlecna)],
    [C(B.modra), C(B.mlecna)],
    [C(B.ruzova), C(B.modra)],
    [C(B.ruzova), C(B.mlecna)],
  ];
  const mistaStanku = [];
  for (const strana of [-1, 1]) {
    for (let i = 0; i < 5; i++) {
      const x = strana * (14.6 + (i % 2) * 0.8 + i * 0.5);
      const z = 1.5 + i * 5.2;
      mistaStanku.push([x, z, (-strana * Math.PI) / 2 + strana * 0.12 * (i - 2), (i + (strana > 0 ? 1 : 0)) % 2, i + (strana > 0 ? 2 : 0)]);
    }
  }
  mistaStanku.push([-11.5, -7.5, 0.5, 0, 1], [11.5, -7.5, -0.5, 0, 0], [-19.5, -8.2, 0.25, 1, 3], [19.5, -8.2, -0.25, 1, 2]);
  const stiny = [];
  for (const [x, z, ry, typ, bi] of mistaStanku) {
    st.v(M(x, 0, z, ry), () => stanek(st, sv, rnd, typ, BARVY_STANKU[bi % BARVY_STANKU.length]));
    kola.push({ p: new Vector3(x + Math.sin(ry) * 2.4, 0.05, z + Math.cos(ry) * 2.4), s: 8, c: C('#ffb36b', 0.34), k: 'z' });
    stiny.push([x, z, 5.5, 0.5]);
    // žárovky po obvodu stříšky
    for (let k = 0; k < 7; k++) {
      const lx = -1.5 + k * 0.5;
      zarovky.push([x + Math.cos(ry) * lx + Math.sin(ry) * 1.75, 2.12, z - Math.sin(ry) * lx + Math.cos(ry) * 1.75]);
    }
  }
  // světelné řetězy od střechy pódia ke sloupům u stánků a mezi sloupy
  const sloupy = [
    [-13, 4.6, 5],
    [-14.5, 4.6, 15.5],
    [-12.5, 4.6, 26],
    [13, 4.6, 5],
    [14.5, 4.6, 15.5],
    [12.5, 4.6, 26],
  ];
  for (const [x, y, z] of sloupy) st.kvadr(0.14, y, 0.14, x, y / 2, z, drevoT);
  const retez = (a, b, pruhyb, n) => {
    for (let i = 1; i < n; i++) {
      const t = i / n;
      zarovky.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - Math.sin(t * Math.PI) * pruhyb, a[2] + (b[2] - a[2]) * t]);
    }
  };
  retez([-8.1, 8.0, 2.7], sloupy[0], 0.8, 10);
  retez([8.1, 8.0, 2.7], sloupy[3], 0.8, 10);
  retez(sloupy[0], sloupy[1], 0.8, 14);
  retez(sloupy[1], sloupy[2], 0.8, 14);
  retez(sloupy[3], sloupy[4], 0.8, 14);
  retez(sloupy[4], sloupy[5], 0.8, 14);
  retez(sloupy[2], sloupy[5], 1.6, 30);

  // morový sloup, kašna, stromy, lampy
  {
    const kamen = mix('#d9cbb8', B.modra, 0.25);
    st.v(M(-10.5, 0, 24.5), () => {
      st.pridej(new CylinderGeometry(2.2, 2.5, 0.5, 8), kamen, M(0, 0.25, 0));
      st.kvadr(1.5, 1.6, 1.5, 0, 1.3, 0, kamen);
      st.kvadr(1.9, 0.2, 1.9, 0, 2.2, 0, kamen);
      st.pridej(new CylinderGeometry(0.26, 0.34, 6.4, 8), kamen, M(0, 5.5, 0));
      st.kvadr(0.8, 0.3, 0.8, 0, 8.8, 0, kamen);
      st.pridej(new ConeGeometry(0.34, 1.3, 6), kamen, M(0, 9.6, 0));
      st.pridej(new IcosahedronGeometry(0.22, 0), C('#e7c878'), M(0, 10.4, 0));
      for (const a of [0, 1, 2, 3]) st.pridej(new ConeGeometry(0.26, 1.1, 5), kamen, M(Math.cos(a * 1.57 + 0.78) * 1.45, 1.05, Math.sin(a * 1.57 + 0.78) * 1.45));
    });
    stiny.push([-10.5, 24.5, 7, 0.45]);
    st.v(M(11.5, 0, 25.5), () => {
      st.pridej(new CylinderGeometry(2.3, 2.5, 0.7, 10), kamen, M(0, 0.35, 0));
      sv.pridej(new CircleGeometry(2.0, 10), C('#3a50ff', 0.8), new Matrix4().makeTranslation(0, 0.72, 0).multiply(new Matrix4().makeRotationX(-Math.PI / 2)));
      st.pridej(new CylinderGeometry(0.3, 0.45, 1.8, 8), kamen, M(0, 1.2, 0));
      st.pridej(new ConeGeometry(0.4, 1.2, 6), kamen, M(0, 2.6, 0));
    });
    stiny.push([11.5, 25.5, 7, 0.4]);
    // stromy: koruna ze tří chomáčů v trochu jiných odstínech, kolem kmene lavička
    const zelen = mix('#1f6a5e', B.pulnoc, 0.35);
    // koruna: kmen se čtyřmi větvemi a ~16 hrbolatých chomáčů listí (zespodu tmavší); vlastní náhoda pro každý strom,
    // ze sdílené rnd() se bere pořád stejný počet čísel jako dřív, aby se nic dalšího ve scéně nepřeházelo
    const listi = mix('#2c7a55', B.pulnoc, 0.3);
    const chomac = (r, rt) => {
      const g = mergeVertices(new IcosahedronGeometry(1, 2));
      const p = g.attributes.position;
      const f1 = rt() * 9;
      const f2 = rt() * 9;
      for (let i = 0; i < p.count; i++) {
        const vx = p.getX(i);
        const vy = p.getY(i);
        const vz = p.getZ(i);
        const n = Math.sin(vx * 3.1 + f1) * Math.sin(vy * 2.7 + f2) * Math.sin(vz * 3.3 + f1 * 0.7);
        const k = r * (1 + 0.2 * n);
        p.setXYZ(i, vx * k, vy * k * 0.86, vz * k);
      }
      g.computeVertexNormals();
      return g;
    };
    [[-22, 4, 1], [22, 9, 1.1], [-23, 20, 1.15], [23, 24, 0.95], [-21.5, 34, 1], [21.5, 37, 1.1], [-25, -9, 0.9], [25, -9, 0.9]].forEach(([x, z, s], iStrom) => {
      for (let k = 0; k < 9; k++) rnd();
      const rt = nahoda(4100 + iStrom * 17);
      st.s([0.9, 0], () => {
        st.pridej(new CylinderGeometry(0.13 * s, 0.21 * s, 2.7 * s, 10), drevoT, M(x, 1.35 * s, z));
        st.pridej(new ConeGeometry(0.34 * s, 0.5 * s, 10), drevoT, M(x, 0.25 * s, z));
        for (let k = 0; k < 4; k++) {
          const a = k * 1.57 + rt() * 0.8;
          st.pridej(tycGeo(new Vector3(x, 2.4 * s, z), new Vector3(x + Math.cos(a) * 1.0 * s, (3.3 + rt() * 0.4) * s, z + Math.sin(a) * 1.0 * s), 0.07 * s, 6), drevoT);
        }
      });
      st.s([0.95, 0], () => {
        for (let k = 0; k < 16; k++) {
          const a = rt() * TAU;
          const rr = Math.sqrt(rt()) * 1.25 * s;
          const y = (3.7 + (rt() * 2 - 1) * 0.95) * s;
          const odstin = 0.78 + rt() * 0.3;
          st.pridej(chomac((0.62 + rt() * 0.28) * s, rt), (lx, ly) => listi.clone().multiplyScalar(odstin * (0.62 + 0.5 * MathUtils.smoothstep(ly + (y - 3.7 * s) * 0.6, -0.9 * s, 0.9 * s))), M(x + Math.cos(a) * rr, y, z + Math.sin(a) * rr, rt() * 3));
        }
      });
      st.kvadr(1.7, 0.08, 0.5, x + (x < 0 ? 0.9 : -0.9), 0.48, z, drevo);
      st.kvadr(1.7, 0.4, 0.06, x + (x < 0 ? 0.9 : -0.9), 0.72, z - 0.25, drevo);
      for (const dx of [-0.7, 0.7]) st.kvadr(0.08, 0.46, 0.45, x + (x < 0 ? 0.9 : -0.9) + dx, 0.23, z, cerna);
      stiny.push([x, z, 4, 0.4]);
    });
    // lampy: sloup, rameno a lucerna se stříškou
    for (const [x, z] of [[-24.5, 12], [24.5, 16], [-24.5, 28], [24.5, 31], [-17, -10.5], [17, -10.5]]) {
      st.kvadr(0.12, 4.2, 0.12, x, 2.1, z, cerna);
      st.pridej(new CylinderGeometry(0.16, 0.22, 0.5, 8), cerna, M(x, 0.25, z));
      st.kvadr(0.34, 0.06, 0.34, x, 4.12, z, cerna);
      for (const [dx, dz] of [[-0.15, -0.15], [0.15, -0.15], [-0.15, 0.15], [0.15, 0.15]]) st.kvadr(0.03, 0.42, 0.03, x + dx, 4.35, z + dz, cerna);
      st.pridej(new ConeGeometry(0.3, 0.32, 4), cerna, M(x, 4.72, z, Math.PI / 4));
      sv.pridej(new IcosahedronGeometry(0.2, 1), C(B.mlecna), M(x, 4.35, z));
      kola.push({ p: new Vector3(x, 0.05, z), s: 9, c: C('#ffd9b0', 0.2), k: 'z' });
      kola.push({ p: new Vector3(x, 4.35, z), s: 2.2, c: C('#ffe2c0', 0.5), k: 'b' });
    }
    // májka: vysoký pruhovaný kmen, věnec a na vrcholu smrček; stuhy z věnce se vlní (dole v části „májka")
    st.v(M(MAJKA.x, 0, MAJKA.z), () => {
      const kmen = new CylinderGeometry(0.17, 0.26, MAJKA.h, 10, 40);
      st.pridej(kmen, (lx, ly, lz) => (Math.floor(ly * 1.4 + ((Math.atan2(lz, lx) + TAU) % TAU) / (TAU / 2)) % 2 ? C(B.hot, 0.9) : C(B.mlecna, 0.95)), M(0, MAJKA.h / 2, 0));
      st.pridej(new CylinderGeometry(0.5, 0.6, 0.4, 10), kamen, M(0, 0.2, 0));
      for (let k = 0; k < 18; k++) {
        const a = (k / 18) * TAU;
        st.pridej(new IcosahedronGeometry(0.2, 0), k % 3 ? zelen.clone().multiplyScalar(1.15) : C(B.ruzova, 0.9), M(Math.cos(a) * 1.0, MAJKA.venec, Math.sin(a) * 1.0));
      }
      for (const [y, r, v] of [[0, 1.25, 1.6], [1.0, 0.95, 1.4], [1.9, 0.62, 1.2]]) st.pridej(new ConeGeometry(r, v, 9), zelen.clone().multiplyScalar(1.05), M(0, MAJKA.h + y + v / 2 - 0.3, 0));
      st.pridej(new IcosahedronGeometry(0.16, 1), C(B.hot), M(0, MAJKA.h + 2.75, 0));
    });
    stiny.push([MAJKA.x, MAJKA.z, 3.5, 0.4]);
    // zvukařský stan uprostřed publika: stůl s rozsvíceným pultem pod pruhovanou stříškou
    st.v(M(FOH.x, 0, FOH.z, Math.PI), () => {
      st.kvadr(2.6, 0.9, 0.9, 0, 0.45, 0, cerna);
      st.pridej(new BoxGeometry(2.4, 0.05, 0.7), C('#1b2066'), new Matrix4().makeTranslation(0, 0.98, 0.05).multiply(new Matrix4().makeRotationX(-0.32)));
      sv.pridej(new PlaneGeometry(2.2, 0.5), C('#7f8dff', 0.75), new Matrix4().makeTranslation(0, 1.02, 0.06).multiply(new Matrix4().makeRotationX(-Math.PI / 2 + 0.32)));
      sv.pridej(new PlaneGeometry(0.7, 0.42), C(B.ruzova, 0.85), M(-0.6, 1.32, -0.25, Math.PI));
      sv.pridej(new PlaneGeometry(0.7, 0.42), C('#7f8dff', 0.85), M(0.5, 1.32, -0.25, Math.PI));
      st.kvadr(0.7, 0.45, 0.04, -0.6, 1.32, -0.23, cerna);
      st.kvadr(0.7, 0.45, 0.04, 0.5, 1.32, -0.23, cerna);
      for (const [dx, dz] of [[-1.6, -1.3], [1.6, -1.3], [-1.6, 1.3], [1.6, 1.3]]) st.kvadr(0.06, 2.6, 0.06, dx, 1.3, dz, kov);
      st.pridej(new ConeGeometry(2.45, 0.9, 4, 1), (lx, ly, lz) => (Math.floor(((Math.atan2(lz, lx) + TAU) % TAU) / (TAU / 8)) % 2 ? C('#1d2470') : C('#2a3593')), M(0, 3.05, 0, Math.PI / 4));
      for (const s of [-1, 1]) {
        st.kvadr(3.5, 0.2, 0.04, 0, 2.52, s * 1.73, C(B.hot, 0.9));
        st.kvadr(0.04, 0.2, 3.5, s * 1.73, 2.52, 0, C(B.hot, 0.9));
      }
    });
    kola.push({ p: new Vector3(FOH.x, 1.3, FOH.z), s: 3, c: C('#7f8dff', 0.3), k: 'b' });
    stiny.push([FOH.x, FOH.z, 5, 0.5]);
  }

  // rámy bočních bannerů (obrazovky u křídel pódia)
  for (const s of [-1, 1]) {
    st.v(M(s * 9.9, 0, 1.2, s * -0.2), () => {
      st.kvadr(2.1, 4.7, 0.12, 0, 3.95, -0.08, cerna);
      st.kvadr(0.12, 1.7, 0.12, -0.8, 0.85, -0.08, cerna);
      st.kvadr(0.12, 1.7, 0.12, 0.8, 0.85, -0.08, cerna);
    });
  }
  // reflektory do nebe stojí na zemi vedle pódia
  const NEBE = [new Vector3(-10.4, 0.6, -2.2), new Vector3(-8.8, 0.6, -3.4), new Vector3(8.8, 0.6, -3.4), new Vector3(10.4, 0.6, -2.2)];
  for (const p of NEBE) st.kvadr(0.5, 0.6, 0.5, p.x, 0.3, p.z, cerna);

  const statika = new Mesh(st.hotovo(), materialStavby());
  statika.castShadow = statika.receiveShadow = true;
  const svitici = new Mesh(sv.hotovo(), new MeshBasicMaterial({ vertexColors: true, side: DoubleSide, toneMapped: false }));
  scene.add(statika, svitici);

  // ----- LED stěna + boční bannery -----
  const pl1 = platno(1024, 480);
  const pl2 = platno(256, 608);
  const texLed = new CanvasTexture(pl1);
  const texBok = new CanvasTexture(pl2);
  for (const t of [texLed, texBok]) {
    t.colorSpace = SRGBColorSpace;
    t.anisotropy = 4;
  }
  const led = new Mesh(new PlaneGeometry(9.6, 4.5), new MeshBasicMaterial({ map: texLed, toneMapped: false }));
  led.position.set(0, PY + 2.6, -5.7);
  scene.add(led);
  {
    // oba boční bannery jako jeden mesh (jedna textura, jeden draw call)
    const g = mergeGeometries([
      new PlaneGeometry(1.9, 4.5).applyMatrix4(M(-9.9, 3.95, 1.2, 0.2)),
      new PlaneGeometry(1.9, 4.5).applyMatrix4(M(9.9, 3.95, 1.2, -0.2)),
    ]);
    scene.add(new Mesh(g, new MeshBasicMaterial({ map: texBok, toneMapped: false, side: DoubleSide })));
  }
  let snimekTed = -1;
  function ukazSnimek(i) {
    if (i === snimekTed || !snimky.length) return;
    snimekTed = i;
    const s = snimky[i % snimky.length];
    kresliSnimek(pl1.getContext('2d'), pl1.width, pl1.height, s, obrazky);
    kresliSnimek(pl2.getContext('2d'), pl2.width, pl2.height, s, obrazky);
    texLed.needsUpdate = true;
    texBok.needsUpdate = true;
  }
  ukazSnimek(0);

  // ----- kapela -----
  // Postavy z kloubů: zúžené válce (končetiny, krk), koule (klouby, dlaně, hlava, boty), soustružený trup s rameny
  // a vlasy. Všechno instancované, barva podle instance; lokty a kolena počítá dvoučlenná IK.
  // Souřadnice postavy: počátek mezi chodidly, y nahoru, +z dopředu (k publiku), +x = levá strana hráče; měřítko KAP.
  // Pohyby jsou funkce `beat` s periodou, která dělí 8 dob, nebo přes qb() → smyčka videa navazuje.
  const _m = new Matrix4();
  const _a = new Vector3();
  const _b = new Vector3();
  const _m2 = new Matrix4();
  const vyrobDily = (geo, n) => {
    const m = new InstancedMesh(geo, new MeshStandardMaterial({ roughness: 0.74, metalness: 0 }), n);
    m.instanceMatrix.setUsage(DynamicDrawUsage);
    m.frustumCulled = false;
    m.castShadow = m.receiveShadow = true;
    scene.add(m);
    return m;
  };
  const kValce = vyrobDily(new CylinderGeometry(0.8, 1, 1, 12), 90);
  const kKoule = vyrobDily(new SphereGeometry(1, 16, 12), 110);
  // trup: boky, pas, hrudník, zaoblená ramena a základ krku; zploštělý do elipsy
  const profilTrupu = [[0, -0.03], [0.84, -0.03], [0.88, 0.1], [0.8, 0.36], [0.9, 0.62], [1, 0.8], [0.93, 0.92], [0.6, 0.99], [0.28, 1.02], [0, 1.02]];
  const kTrupy = vyrobDily(new LatheGeometry(profilTrupu.map(([r, y]) => new Vector2(r, y)), 18), 6);
  // vlasy: horních 60 % koule (čepička), nakloněná dozadu
  const kVlasy = vyrobDily(new SphereGeometry(1, 16, 9, 0, TAU, 0, Math.PI * 0.6), 6);

  const F = new Matrix4(); // rám právě kreslené postavy
  const _pp = new Vector3();
  const _ss = new Vector3();
  const _d = new Vector3();
  const _qv = new Quaternion();
  const _q1 = new Quaternion();
  function dil(mesh, p, q, sx, sy, sz, barva) {
    const i = mesh.count++;
    _m.compose(p, q, _ss.set(sx, sy, sz)).premultiply(F);
    mesh.setMatrixAt(i, _m);
    mesh.setColorAt(i, barva);
  }
  // zúžený válec z bodu a (poloměr r) do bodu b (poloměr 0,8 r)
  function valec(a, b, r, barva) {
    _d.subVectors(b, a);
    const l = _d.length() || 1e-4;
    _qv.setFromUnitVectors(UP, _d.multiplyScalar(1 / l));
    dil(kValce, _pp.addVectors(a, b).multiplyScalar(0.5), _qv, r, l, r, barva);
  }
  function koule(p, sx, sy, sz, barva, q = _q1.identity()) {
    dil(kKoule, p, q, sx, sy, sz, barva);
  }
  // dvoučlenná IK: kloub (koleno, loket) mezi kořenem a a cílem t, vykloněný ke směru pol; t se zkrátí, když je moc daleko
  const _ik = new Vector3();
  const _pol = new Vector3();
  function kloub(out, a, t, l1, l2, pol) {
    _ik.subVectors(t, a);
    let d = _ik.length() || 1e-4;
    _ik.multiplyScalar(1 / d);
    const d2 = Math.min((l1 + l2) * 0.998, Math.max(Math.abs(l1 - l2) + 0.02, d));
    if (d2 !== d) {
      d = d2;
      t.copy(a).addScaledVector(_ik, d);
    }
    const x = (l1 * l1 - l2 * l2 + d * d) / (2 * d);
    const h = Math.sqrt(Math.max(0, l1 * l1 - x * x));
    _pol.copy(pol).addScaledVector(_ik, -pol.dot(_ik)).normalize();
    return out.copy(a).addScaledVector(_ik, x).addScaledVector(_pol, h);
  }

  const _P = new Vector3();
  const _u = new Vector3();
  const _r = new Vector3();
  const _f = new Vector3();
  const _hu = new Vector3();
  const _hf = new Vector3();
  const _kor = new Vector3();
  const _cil = new Vector3();
  const _klb = new Vector3();
  const _x = new Vector3();
  const _y = new Vector3();
  const _x2 = new Vector3();
  const _y2 = new Vector3();
  const _qT = new Quaternion();
  const _qH = new Quaternion();
  const _eu = new Euler();
  const OSA_X = new Vector3(1, 0, 0);
  /**
   * o.panev [x,y,z] střed pánve, o.trup / o.hlava [předklon, natočení, úklon] (rad),
   * o.nohy / o.ruce [[levý kotník|zápěstí], [pravý]], o.lokty póly loktů, o.nart sklon špičky boty,
   * o.pred(P, u, r, f) se zavolá s rámem trupu (pověsí nástroj, nastaví o.ruce), o.vRuce[s](pest, smer) kreslí věc v ruce.
   */
  function postava(o) {
    const ob = o.ob;
    F.compose(_pp.set(o.x, o.y ?? PY + 0.07, o.z), _qv.setFromAxisAngle(UP, o.ry), _ss.setScalar(KAP));
    const P = _P.fromArray(o.panev);
    _qT.setFromEuler(_eu.set(o.trup[0], o.trup[1], o.trup[2]));
    _u.set(0, 1, 0).applyQuaternion(_qT);
    _r.set(1, 0, 0).applyQuaternion(_qT);
    _f.set(0, 0, 1).applyQuaternion(_qT);
    // trup, pánev, kapuce, rozepnutá bunda
    dil(kTrupy, P, _qT, 0.195, 0.56, 0.125, ob.triko);
    koule(_x.copy(P).addScaledVector(_u, 0.015), 0.165, 0.11, 0.118, ob.kalhoty, _qT);
    if (ob.kapuce) koule(_x.copy(P).addScaledVector(_u, 0.5).addScaledVector(_f, -0.085), 0.12, 0.075, 0.055, ob.triko, _qT);
    if (ob.tricko) koule(_x.copy(P).addScaledVector(_u, 0.31).addScaledVector(_f, 0.112), 0.06, 0.2, 0.025, ob.tricko, _qT);
    // nohy: kyčel → koleno (IK) → kotník, bota
    for (let s = 0; s < 2; s++) {
      const sx = s ? -1 : 1;
      const kycel = _kor.set(P.x + sx * 0.095, P.y - 0.03, P.z);
      const kotnik = _cil.fromArray(o.nohy[s]);
      const koleno = kloub(_klb, kycel, kotnik, 0.44, 0.43, _y.set(sx * 0.12, o.sedi ? 0.7 : 0, 1));
      valec(kycel, koleno, 0.078, ob.kalhoty);
      koule(koleno, 0.063, 0.063, 0.063, ob.kalhoty);
      valec(koleno, kotnik, 0.062, ob.kalhoty);
      _q1.setFromAxisAngle(UP, sx * 0.14).multiply(_qv.setFromAxisAngle(OSA_X, o.nart?.[s] ?? 0));
      koule(_x.set(0, -0.032, 0.062).applyQuaternion(_q1).add(kotnik), 0.052, 0.046, 0.128, ob.boty, _q1);
    }
    o.pred?.(P, _u, _r, _f);
    // ruce: rameno → loket (IK) → zápěstí, dlaň ve směru předloktí
    for (let s = 0; s < 2; s++) {
      const sx = s ? -1 : 1;
      const rameno = _kor.copy(P).addScaledVector(_u, 0.46).addScaledVector(_r, sx * 0.172);
      const zapesti = _cil.fromArray(o.ruce[s]);
      const loket = kloub(_klb, rameno, zapesti, 0.29, 0.27, _y.fromArray(o.lokty[s]));
      const dlouhy = ob.rukavy === 'dlouhe';
      koule(rameno, 0.07, 0.07, 0.07, ob.rukavy === 'tilko' ? ob.kuze : ob.triko);
      if (ob.rukavy === 'kratke') {
        valec(rameno, loket, 0.055, ob.kuze);
        valec(rameno, _x.lerpVectors(rameno, loket, 0.45), 0.068, ob.triko);
      } else valec(rameno, loket, 0.058, dlouhy ? ob.triko : ob.kuze);
      koule(loket, 0.046, 0.046, 0.046, dlouhy ? ob.triko : ob.kuze);
      valec(loket, zapesti, 0.047, dlouhy ? ob.triko : ob.kuze);
      _y.subVectors(zapesti, loket).normalize();
      _q1.setFromUnitVectors(UP, _y);
      const pest = _x.copy(zapesti).addScaledVector(_y, 0.055);
      koule(pest, 0.034, 0.068, 0.047, ob.kuze, _q1);
      o.vRuce?.[s]?.(pest, _y);
    }
    // krk, hlava (s nosem, ať je vidět, kam kouká), vlasy
    const krk = _kor.copy(P).addScaledVector(_u, 0.535);
    _qH.copy(_qT).multiply(_qv.setFromEuler(_eu.set(o.hlava[0], o.hlava[1], o.hlava[2])));
    _hu.set(0, 1, 0).applyQuaternion(_qH);
    _hf.set(0, 0, 1).applyQuaternion(_qH);
    valec(krk, _x.copy(krk).addScaledVector(_hu, 0.1), 0.05, ob.kuze);
    const hlava = _cil.copy(krk).addScaledVector(_hu, 0.168).addScaledVector(_hf, 0.012);
    koule(hlava, 0.094, 0.117, 0.106, ob.kuze, _qH);
    koule(_x.copy(hlava).addScaledVector(_hf, 0.1).addScaledVector(_hu, -0.01), 0.014, 0.022, 0.018, ob.kuze, _qH);
    const uc = ob.uces;
    const sV = uc === 'afro' ? 1.28 : uc === 'cepice' ? 1.1 : 1.04;
    _q1.copy(_qH).multiply(_qv.setFromAxisAngle(OSA_X, uc === 'cepice' ? -0.2 : -0.45));
    dil(kVlasy, _x.copy(hlava).addScaledVector(_hu, uc === 'afro' ? 0.025 : 0.012).addScaledVector(_hf, -0.008), _q1, 0.1 * sV, 0.122 * sV, 0.112 * sV, ob.vlasy);
    if (uc === 'dlouhe') koule(_x.copy(hlava).addScaledVector(_hf, -0.05).addScaledVector(_hu, -0.1), 0.098, 0.16, 0.06, ob.vlasy, _qH);
    if (uc === 'culik') koule(_x.copy(hlava).addScaledVector(_hf, -0.125).addScaledVector(_hu, -0.03), 0.035, 0.075, 0.035, ob.vlasy, _q1.copy(_qH).multiply(_qv.setFromAxisAngle(OSA_X, 0.5)));
  }

  // nástroje: tělo z obrysu (typ stratocaster) s fazetou, krk s hmatníkem, hlava, kobylka, snímače, knoflíky
  function nastroj(basa) {
    const s = new Stavba();
    const L = basa ? 1.12 : 1;
    const B2 = (x, y) => [x * L, y * L];
    const tvar = new Shape();
    tvar.moveTo(...B2(-0.25, 0));
    tvar.bezierCurveTo(...B2(-0.25, -0.1), ...B2(-0.2, -0.165), ...B2(-0.11, -0.165));
    tvar.bezierCurveTo(...B2(-0.04, -0.165), ...B2(-0.02, -0.12), ...B2(0.03, -0.12));
    tvar.bezierCurveTo(...B2(0.09, -0.12), ...B2(0.15, -0.13), ...B2(0.175, -0.1));
    tvar.bezierCurveTo(...B2(0.19, -0.08), ...B2(0.15, -0.06), ...B2(0.11, -0.045));
    tvar.lineTo(...B2(0.11, 0.045));
    tvar.bezierCurveTo(...B2(0.16, 0.06), ...B2(0.2, 0.08), ...B2(0.215, 0.11));
    tvar.bezierCurveTo(...B2(0.225, 0.135), ...B2(0.18, 0.15), ...B2(0.12, 0.14));
    tvar.bezierCurveTo(...B2(0.06, 0.13), ...B2(0.03, 0.125), ...B2(-0.03, 0.13));
    tvar.bezierCurveTo(...B2(-0.1, 0.165), ...B2(-0.25, 0.12), ...B2(-0.25, 0));
    s.s([0.22, 0], () =>
      s.pridej(new ExtrudeGeometry(tvar, { depth: 0.042, bevelEnabled: true, bevelThickness: 0.007, bevelSize: 0.007, bevelSegments: 2, curveSegments: 8 }).translate(0, 0, -0.021), basa ? C('#efe6cf') : C(B.hot)),
    );
    const pg = new Shape();
    pg.absellipse(-0.04 * L, -0.025 * L, 0.15 * L, 0.09 * L, 0, TAU, false, 0);
    s.s([0.4, 0], () => s.pridej(new ShapeGeometry(pg, 24).translate(0, 0, 0.0295), basa ? C('#2a1a14') : C('#f3f0e9')));
    const prah = basa ? 0.7 : 0.51; // nultý pražec
    const w = basa ? 0.052 : 0.047;
    const n0 = 0.1 * L;
    s.s([0.5, 0], () => {
      s.pridej(new BoxGeometry(prah - n0 + 0.01, w, 0.024), C('#e2b675'), M((n0 + prah) / 2, 0, 0.017));
      s.pridej(new BoxGeometry(prah - n0, w, 0.005), C('#3a2418'), M((n0 + prah) / 2, 0, 0.0315));
      s.pridej(new BoxGeometry(0.006, w, 0.008), C('#f2efe6'), M(prah, 0, 0.033));
      s.pridej(new BoxGeometry(basa ? 0.2 : 0.17, basa ? 0.085 : 0.072, 0.016), C('#e2b675'), M(prah + (basa ? 0.1 : 0.085), 0.012, 0.018));
    });
    s.s([0.25, 0.95], () => {
      s.pridej(new BoxGeometry(0.03, 0.075 * L, 0.008), C('#d6d9e6'), M(-0.15 * L, 0, 0.032));
      const nLad = basa ? 4 : 6;
      for (let k = 0; k < nLad; k++) s.pridej(new CylinderGeometry(0.007, 0.007, 0.012, 8).rotateX(Math.PI / 2), C('#d6d9e6'), M(prah + 0.025 + k * (basa ? 0.045 : 0.024), 0.035, 0.03));
    });
    s.s([0.35, 0], () => {
      for (let k = 0; k < 3; k++) s.pridej(new CylinderGeometry(0.01, 0.01, 0.014, 12).rotateX(Math.PI / 2), C('#e9e6df'), M((-0.15 + k * 0.045) * L, (-0.095 - k * 0.012) * L, 0.035));
      for (const x of basa ? [-0.09, -0.02] : [-0.1, -0.045, 0.01]) s.pridej(new BoxGeometry(0.02, 0.07 * L, 0.007), basa ? C('#151515') : C('#f2efe6'), M(x * L, 0, 0.0335));
    });
    return s.hotovo();
  }
  const vyrobNastroj = (basa) => {
    const m = new Mesh(nastroj(basa), materialStavby());
    m.matrixAutoUpdate = false;
    m.castShadow = m.receiveShadow = true;
    scene.add(m);
    return m;
  };
  const kytara = vyrobNastroj(false);
  const baskytara = vyrobNastroj(true);
  const _gx = new Vector3();
  const _gy = new Vector3();
  const _gz = new Vector3();
  const _go = new Vector3();
  const _gm = new Matrix4();
  // zavěsí nástroj před trup: tělo u pánve, krk šikmo nahoru k levé ruce, deska mírně nakloněná nahoru
  function zaves(mesh, P, u, r, f, sklon, posun) {
    _gx.copy(r).multiplyScalar(Math.cos(sklon)).addScaledVector(u, Math.sin(sklon));
    _gz.copy(f).multiplyScalar(0.985).addScaledVector(u, 0.17);
    _gz.addScaledVector(_gx, -_gz.dot(_gx)).normalize();
    _gy.crossVectors(_gz, _gx);
    _go.copy(P).addScaledVector(r, posun[0]).addScaledVector(u, posun[1]).addScaledVector(f, posun[2]);
    _gm.makeBasis(_gx, _gy, _gz).setPosition(_go);
    mesh.matrix.multiplyMatrices(F, _gm);
    mesh.matrixWorldNeedsUpdate = true;
  }
  // bod v rámu nástroje (x podél krku, y k horní straně, z od desky ven) → souřadnice postavy
  const gbod = (a, b, c) => [_go.x + _gx.x * a + _gy.x * b + _gz.x * c, _go.y + _gx.y * a + _gy.y * b + _gz.y * c, _go.z + _gx.z * a + _gy.z * b + _gz.z * c];
  const popruhy = (P, u, r, f, L) => {
    valec(_x2.fromArray(gbod(0.215 * L, 0.12 * L, -0.02)), _y2.copy(P).addScaledVector(u, 0.5).addScaledVector(r, 0.13).addScaledVector(f, 0.03), 0.02, cernaPopruh);
    valec(_x2.fromArray(gbod(-0.25 * L, 0, -0.02)), _y2.copy(P).addScaledVector(u, 0.06).addScaledVector(r, -0.17), 0.02, cernaPopruh);
  };
  const lerp3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
  // akordy: poloha ruky na krku po dvou dobách, přejezd na začátku každé změny
  const hmat = (beat, poloha) => {
    const i = Math.floor(beat / 2) % poloha.length;
    const pred = poloha[(i + poloha.length - 1) % poloha.length];
    return pred + (poloha[i] - pred) * MathUtils.smoothstep((beat / 2) % 1, 0, 0.18);
  };
  const cernaPopruh = C('#141217');
  const drevoPalicek = C('#e9d3a2');
  const cernaMik = C('#1b1b22');
  const mrizka = C('#c9ccd6');
  const _pusa = new Vector3();
  // oblečení: triko (u zpěváka rozepnutá bunda přes tričko), rukávy dlouhé / krátké / tílko, účes
  const OB = {
    zpev: { triko: C('#c92f78'), tricko: C('#f3f0ea'), rukavy: 'dlouhe', kalhoty: C('#16151c'), boty: C('#ecebe8'), kuze: C('#e6bb9f'), vlasy: C('#2c1e17'), uces: 'dlouhe' },
    kytara: { triko: C('#17171d'), rukavy: 'kratke', kalhoty: C('#2a3553'), boty: C('#111114'), kuze: C('#d9a487'), vlasy: C('#3a2618'), uces: 'culik' },
    basa: { triko: C('#35558a'), rukavy: 'dlouhe', kalhoty: C('#1b1b22'), boty: C('#e8e8e6'), kuze: C('#9b6446'), vlasy: C('#131012'), uces: 'afro' },
    bici: { triko: C('#8f96a3'), rukavy: 'tilko', kalhoty: C('#191920'), boty: C('#121216'), kuze: C('#e9bfa3'), vlasy: C('#20223a'), uces: 'cepice' },
    klavesy: { triko: C('#24242c'), rukavy: 'dlouhe', kapuce: true, kalhoty: C('#141419'), boty: C('#d9d9d6'), kuze: C('#efcbb3'), vlasy: C('#6b3422'), uces: 'kratke' },
  };

  function hybejKapelou(beat) {
    kValce.count = kKoule.count = kTrupy.count = kVlasy.count = 0;
    const kop = Math.exp(-(beat % 1) * 6); // kopák na každou dobu
    const bob = 0.5 - 0.5 * Math.cos(TAU * beat); // 0 na době, 1 mezi
    const takt = beat % 8;
    // zpěvák: mikrofon v pravé ruce u pusy, levá ruka se ve druhé půlce osmi dob zvedá nad hlavu
    {
      const [x, z, ry] = KAPELA.zpev;
      const zved = MathUtils.smoothstep(Math.sin(beat * (Math.PI / 4)), 0.15, 0.6);
      const ukl = 0.05 * Math.sin(beat * Math.PI * 0.5);
      const o = {
        x,
        z,
        ry: ry + 0.14 * Math.sin(beat * qb(0.39)),
        panev: [ukl * 0.5, 0.95 - 0.035 * (1 - bob), 0],
        trup: [0.06 + 0.04 * (1 - bob), 0.08 * Math.sin(beat * Math.PI * 0.25), -ukl],
        hlava: [0.04 + 0.1 * kop, 0, ukl * 0.6],
        nohy: [[0.16, 0.078, 0.07], [-0.14, 0.078, -0.05]],
        lokty: [[1, -0.7, -0.3], [-0.6, -1, 0.1]],
        ob: OB.zpev,
      };
      o.pred = (P, u, r, f) => {
        _pusa.copy(P).addScaledVector(u, 0.64).addScaledVector(f, 0.13);
        o.ruce = [lerp3([0.34, 0.98 + 0.05 * bob, 0.16], [0.46, 1.92 + 0.06 * (1 - bob), 0.22], zved), [_pusa.x - 0.05, _pusa.y - 0.2, _pusa.z + 0.02]];
      };
      o.vRuce = [
        null,
        (pest) => {
          _b.subVectors(_pusa, pest).normalize();
          valec(_x2.copy(pest).addScaledVector(_b, -0.04), _y2.copy(pest).addScaledVector(_b, 0.1), 0.019, cernaMik);
          koule(_y2.copy(pest).addScaledVector(_b, 0.125), 0.027, 0.027, 0.027, mrizka);
        },
      ];
      postava(o);
    }
    // kytarista: hlava kývá na kopák, levá ruka přejíždí po krku, pravá brnká osminy
    {
      const [x, z, ry] = KAPELA.kytara;
      const akord = hmat(beat, [0.4, 0.33, 0.45, 0.37]);
      const brnk = 0.05 * Math.sin(beat * TAU * 2);
      const o = {
        x,
        z,
        ry: ry + 0.12 * Math.sin(beat * qb(0.5)),
        panev: [0.02 * Math.sin(beat * Math.PI), 0.94 - 0.045 * (1 - bob), -0.02],
        trup: [0.13 + 0.05 * kop, 0.05, 0.035 * Math.sin(beat * Math.PI)],
        hlava: [0.15 + 0.25 * kop, 0.25, 0],
        nohy: [[0.2, 0.078, 0.04], [-0.19, 0.078, -0.03]],
        lokty: [[0.5, -1, 0], [-1, 0.1, -0.5]],
        ob: OB.kytara,
      };
      o.pred = (P, u, r, f) => {
        zaves(kytara, P, u, r, f, 0.42, [-0.06, 0.1, 0.17]);
        o.ruce = [gbod(akord, -0.065, 0.005), gbod(-0.05, 0.07 + brnk, 0.085)];
        popruhy(P, u, r, f, 1);
      };
      postava(o);
    }
    // basák: klidnější, houpe se do stran
    {
      const [x, z, ry] = KAPELA.basa;
      const prazec = hmat(beat, [0.55, 0.47, 0.62, 0.5]);
      const trs = 0.025 * Math.sin(beat * TAU);
      const o = {
        x,
        z,
        ry: ry + 0.08 * Math.sin(beat * qb(0.31)),
        panev: [0.04 * Math.sin(beat * Math.PI * 0.5), 0.95 - 0.03 * (1 - bob), 0],
        trup: [0.08 + 0.03 * kop, -0.05, 0.05 * Math.sin(beat * Math.PI * 0.5)],
        hlava: [0.06 + 0.12 * (1 - bob), 0.2, -0.05 * Math.sin(beat * Math.PI * 0.5)],
        nohy: [[0.17, 0.078, 0.02], [-0.17, 0.078, -0.02]],
        lokty: [[0.5, -1, 0], [-1, -0.3, -0.4]],
        ob: OB.basa,
      };
      o.pred = (P, u, r, f) => {
        zaves(baskytara, P, u, r, f, 0.36, [-0.08, 0.06, 0.18]);
        o.ruce = [gbod(prazec, -0.07, 0.005), gbod(-0.03, 0.06 + trs, 0.085)];
        popruhy(P, u, r, f, 1.12);
      };
      postava(o);
    }
    // bubeník: levá palička virbl na 2 a 4, pravá hi-hat v osminách a crash na začátku osmi dob, pravá noha kopák
    {
      const [x, z] = KAPELA.bici;
      const zH = Math.sin(Math.PI * ((beat * 2) % 1)) ** 1.5;
      const zV = Math.sin((Math.PI * ((beat + 1) % 2)) / 2);
      const cr = Math.max(0, Math.cos((TAU * takt) / 8)) ** 14;
      const zC = 1 - kop;
      const spL = [0.24, 0.72 + 0.26 * zV, 0.36 - 0.05 * zV];
      const spR = lerp3([0.44, 0.95 + 0.17 * zH, 0.3], [0.5, 1.31 + 0.22 * zC, 0.5], cr);
      const o = {
        x,
        z,
        y: PY + RISER + 0.07,
        ry: 0,
        sedi: true,
        panev: [0, 0.65, -0.03],
        trup: [0.12 + 0.03 * zV, 0.12, 0.02 * Math.sin(beat * Math.PI)],
        hlava: [0.1 + 0.16 * kop, 0.2, 0],
        nohy: [[0.4, 0.085, 0.16], [-0.09, 0.085, 0.3]],
        nart: [0, 0.3 * kop - 0.1],
        lokty: [[1, -0.6, -0.3], [-1, -0.3, -0.3]],
        ruce: [[0.16, 0.84 + 0.09 * zV, 0.1], lerp3([0.19, 1.0 + 0.07 * zH, 0.1], [0.24, 1.18 + 0.1 * zC, 0.22], cr)],
        ob: OB.bici,
      };
      const palicka = (pest, spicka) => {
        _b.fromArray(spicka).sub(pest).normalize();
        valec(_x2.copy(pest).addScaledVector(_b, -0.05), _y2.copy(pest).addScaledVector(_b, 0.36), 0.011, drevoPalicek);
      };
      o.vRuce = [(pest) => palicka(pest, spL), (pest) => palicka(pest, spR)];
      postava(o);
    }
    // klávesák: hraje osminy, pravou rukou ve druhé půlce osmi dob mává nad hlavou
    {
      const [x, z, ry] = KAPELA.klavesy;
      const zved = MathUtils.smoothstep(-Math.sin((TAU * takt) / 8), 0.2, 0.6);
      const uhoz = Math.exp(-((beat * 2) % 1) * 6);
      const o = {
        x,
        z,
        ry,
        panev: [0.02 * Math.sin(beat * Math.PI * 0.5), 0.94 - 0.03 * (1 - bob), -0.05],
        trup: [0.2 + 0.03 * (1 - bob), 0, 0.02 * Math.sin(beat * Math.PI * 0.5)],
        hlava: [0.2 + 0.14 * (1 - bob), -0.1, 0],
        nohy: [[0.14, 0.078, -0.02], [-0.14, 0.078, -0.04]],
        lokty: [[0.8, -1, -0.3], [-0.8, -1, -0.3]],
        ruce: [
          [0.25 + 0.07 * Math.sin(beat * Math.PI * 0.5), 1.045 - 0.012 * uhoz, 0.19],
          lerp3([-0.22 + 0.05 * Math.sin(beat * Math.PI), 1.045 - 0.012 * uhoz, 0.19], [-0.34, 1.95 + 0.07 * (1 - bob), 0.16], zved),
        ],
        ob: OB.klavesy,
      };
      postava(o);
    }
    for (const m of [kValce, kKoule, kTrupy, kVlasy]) {
      m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
    }
  }

  // ----- publikum (hero3d-dav.js) -----
  const { hybejDavem } = vytvorDav({ scene, rnd, maly, FOH, mistaStanku, q });

  // ----- stíny (falešné: tmavá měkká kolečka na dlažbě) -----
  stiny.push([0, -3, 21, 0.75], [0, 7, 22, 0.55], [0, 14, 24, 0.4]);
  {
    const m = new InstancedMesh(
      new PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
      new MeshBasicMaterial({ map: texKolecko, color: C('#050833'), transparent: true, depthWrite: false, fog: false }),
      stiny.length,
    );
    stiny.forEach(([x, z, s, k], i) => {
      m.setMatrixAt(i, _m.compose(_v.set(x, 0.02, z), _q.identity(), _s.set(s, 1, s * (i >= stiny.length - 3 ? 0.75 : 1))));
      m.setColorAt(i, C('#050833', 1));
    });
    m.material.opacity = 0.5;
    m.renderOrder = 1;
    m.frustumCulled = false;
    scene.add(m);
  }

  // ----- žárovky -----
  {
    const g = new BufferGeometry();
    const p = new Float32Array(zarovky.length * 3);
    const c = new Float32Array(zarovky.length * 3);
    const teple = [C('#ffd9a0'), C('#ffc98a'), C(B.ruzova), C('#ffe6c0')];
    zarovky.forEach(([x, y, z], i) => {
      p.set([x, y, z], i * 3);
      const b = teple[i % teple.length];
      c.set([b.r, b.g, b.b], i * 3);
    });
    g.setAttribute('position', new BufferAttribute(p, 3));
    g.setAttribute('color', new BufferAttribute(c, 3));
    const m = new Points(g, new PointsMaterial({ map: texKolecko, size: 0.85, vertexColors: true, transparent: true, blending: AdditiveBlending, depthWrite: false, fog: false, toneMapped: false }));
    m.frustumCulled = false;
    m.renderOrder = 4;
    scene.add(m);
  }

  // ----- paprsky -----
  const NB = FIX.length + 4;
  const paprsky = new InstancedMesh(
    new CylinderGeometry(0.05, 1, 1, 20, 1, true).translate(0, -0.5, 0),
    new ShaderMaterial({
      uniforms: { uI: { value: 1 } },
      vertexShader: /* glsl */ `
        varying float vH; varying vec3 vN; varying vec3 vV; varying vec3 vC;
        void main() {
          vH = uv.y;
          vec4 mv = modelViewMatrix * instanceMatrix * vec4(position, 1.0);
          vN = normalMatrix * mat3(instanceMatrix) * normal;
          vV = -mv.xyz;
          vC = instanceColor;
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */ `
        uniform float uI;
        varying float vH; varying vec3 vN; varying vec3 vV; varying vec3 vC;
        void main() {
          // na vzdáleném konci paprsku dá interpolace vH nepatrně pod nulu a pow() ze záporného čísla je NaN
          float h = clamp(vH, 0.0, 1.0);
          float f = clamp(abs(dot(normalize(vN), normalize(vV))), 1e-6, 1.0);
          float a = pow(f, 1.6) * (0.14 + 0.86 * pow(max(h, 1e-6), 1.3)) * (1.0 - smoothstep(0.88, 1.0, h)) * uI;
          gl_FragColor = vec4(vC * a, 1.0);
        }`,
      transparent: true,
      blending: AdditiveBlending,
      depthWrite: false,
      side: DoubleSide,
    }),
    NB,
  );
  paprsky.frustumCulled = false;
  paprsky.renderOrder = 5;
  paprsky.instanceMatrix.setUsage(DynamicDrawUsage);
  const barvyPaprsku = [C(B.hot), C('#7f8dff'), C(B.ruzova), C(B.ruzova), C('#7f8dff'), C(B.hot), C('#6f80ff'), C(B.hot), C(B.hot), C('#6f80ff')];
  for (let i = 0; i < NB; i++) paprsky.setColorAt(i, barvyPaprsku[i % barvyPaprsku.length].clone().multiplyScalar(i < FIX.length ? 1 : 1.7));
  scene.add(paprsky);

  // ----- LED pás po přední hraně pódia (bliká s kopákem) -----
  const ledPas = new Mesh(new BoxGeometry(12.6, 0.07, 0.03), new MeshBasicMaterial({ color: C(B.hot), toneMapped: false, fog: false }));
  ledPas.position.set(0, PY - 0.12, 0.43);
  scene.add(ledPas);
  const barvaPasu = C(B.hot);
  const bilaPasu = C(B.mlecna);
  for (let i = 0; i < 6; i++) kola.push({ p: new Vector3(-5.5 + i * 2.2, PY + 0.25, 0.5), s: 1.3, c: (i % 2 ? C(B.ruzova) : C(B.hot)).multiplyScalar(0.55), k: 'b', puls: 1 });
  // nízký opar u podlahy pódia
  const oparNizky = [];
  for (let i = 0; i < 5; i++) {
    const k = { p: new Vector3(-6 + i * 3 + (rnd() - 0.5), PY + 0.5 + rnd() * 0.4, -1 + rnd() * 1.6), s: 4 + rnd() * 2, c: C(i % 2 ? B.ruzova : '#8f9cff', 0.05), k: 'b', x0: 0, f: rnd() * 6 };
    k.x0 = k.p.x;
    oparNizky.push(k);
    kola.push(k);
  }

  // ----- cedule nad stánky -----
  {
    const NAZVY = ['PALAČINKY', 'LANGOŠE', 'HRANOLKY', 'LIMONÁDA', 'KÁVA', 'ZMRZLINA', 'BURGERY', 'MAJÁLES SHOP'];
    const STYL = [
      [B.hot, B.mlecna],
      [B.mlecna, B.modra],
      [B.modra, B.ruzova],
      [B.ruzova, B.modra],
    ];
    const RH = 96;
    const c = platno(512, RH * mistaStanku.length);
    const x = c.getContext('2d');
    x.textAlign = 'center';
    x.textBaseline = 'middle';
    const geos = [];
    mistaStanku.forEach(([sx, sz, ry, typ], i) => {
      const [pozadi, pismo] = STYL[i % STYL.length];
      x.fillStyle = pozadi;
      x.beginPath();
      x.roundRect(4, i * RH + 6, 504, RH - 12, 18);
      x.fill();
      x.strokeStyle = pismo;
      x.lineWidth = 4;
      x.stroke();
      x.fillStyle = pismo;
      const t = NAZVY[i % NAZVY.length];
      pasuj(x, t, ANTON, 450, 62);
      x.fillText(t, 256, i * RH + RH / 2 + 3);
      const [w, h, ly, lz] = typ === 1 ? [2.4, 0.46, 2.58, 1.8] : [2.2, 0.42, 1.76, 2.5];
      const g = new PlaneGeometry(w, h);
      const uv = g.attributes.uv;
      const n = mistaStanku.length;
      for (let k = 0; k < uv.count; k++) uv.setY(k, 1 - (i + 1) / n + uv.getY(k) / n);
      g.applyMatrix4(M(sx, 0, sz, ry).multiply(new Matrix4().makeTranslation(0, ly, lz)));
      geos.push(g);
    });
    const tex = new CanvasTexture(c);
    tex.colorSpace = SRGBColorSpace;
    tex.anisotropy = 4;
    scene.add(new Mesh(mergeGeometries(geos), new MeshBasicMaterial({ map: tex, toneMapped: false })));
  }

  // ----- praporky přes náměstí -----
  const provazky = [];
  provazky.push({ a: [-8.1, 7.6, 2.8], b: [8.1, 7.6, 2.8], prohyb: 0.35 }); // přední hrana střechy pódia
  for (const [x, , z] of sloupy) provazky.push({ a: [Math.sign(x) * 30.25, 7.6, z + 1.5], b: [x, 4.55, z], prohyb: 1.1 }); // od domů ke sloupům se žárovkami
  for (const s of [-1, 1]) {
    provazky.push({ a: [s * 10.6, 8.6, -12.9], b: [s * 8.1, 8.0, -7.4], prohyb: 0.4 }); // za pódiem k radnici
    for (let z = -8; z < 33; z += 7) provazky.push({ a: [s * 30.2, 6.4, z], b: [s * 30.2, 6.4, z + 7], prohyb: 0.7 }); // girlandy po fasádách
  }
  const praporky = [];
  for (const { a, b, prohyb } of provazky) {
    const A = new Vector3(...a);
    const Bv = new Vector3(...b);
    const n = Math.max(2, Math.round(A.distanceTo(Bv) / 0.44));
    const bod = (t) => new Vector3().lerpVectors(A, Bv, t).add(_v.set(0, -Math.sin(t * Math.PI) * prohyb, 0));
    for (let k = 1; k < n; k++) {
      const t = k / n;
      const p = bod(t);
      const X = bod(t + 0.01).sub(bod(t - 0.01)).normalize();
      const Z = new Vector3().crossVectors(X, UP).normalize();
      const Y = new Vector3().crossVectors(Z, X);
      praporky.push(new Matrix4().makeBasis(X, Y, Z).setPosition(p));
    }
  }
  const praporGeo = new BufferGeometry();
  praporGeo.setAttribute('position', new BufferAttribute(new Float32Array([-0.16, 0, 0, 0.16, 0, 0, 0, -0.36, 0]), 3));
  praporGeo.setAttribute('normal', new BufferAttribute(new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1]), 3));
  const prapory = new InstancedMesh(praporGeo, new MeshLambertMaterial({ side: DoubleSide }), praporky.length);
  prapory.frustumCulled = false;
  prapory.instanceMatrix.setUsage(DynamicDrawUsage);
  const BARVY_PRAPORU = [C(B.hot), C(B.ruzova), C(B.mlecna), C('#6f80ff'), C(B.hot), C(B.mlecna)];
  praporky.forEach((_, i) => prapory.setColorAt(i, BARVY_PRAPORU[i % BARVY_PRAPORU.length].clone().multiplyScalar(1.15)));
  scene.add(prapory);
  function hybejPraporky(t) {
    for (let i = 0; i < praporky.length; i++) {
      const th = 0.3 * Math.sin(t * q(1.9) + i * 0.45) + 0.12 * Math.sin(t * q(3.3) + i * 1.3);
      prapory.setMatrixAt(i, _m.copy(praporky[i]).multiply(_m2.makeRotationX(th)));
    }
    prapory.instanceMatrix.needsUpdate = true;
  }

  // ----- stuhy z věnce májky -----
  const NS = 14;
  const stuhy = new InstancedMesh(new PlaneGeometry(0.14, 4.4).translate(0, -2.2, 0), new MeshLambertMaterial({ side: DoubleSide }), NS);
  stuhy.frustumCulled = false;
  stuhy.instanceMatrix.setUsage(DynamicDrawUsage);
  const BARVY_STUH = [C(B.hot), C(B.mlecna), C(B.ruzova), C('#6f80ff')];
  for (let k = 0; k < NS; k++) stuhy.setColorAt(k, BARVY_STUH[k % BARVY_STUH.length].clone().multiplyScalar(1.1));
  scene.add(stuhy);
  function hybejStuhami(t) {
    for (let k = 0; k < NS; k++) {
      const a = (k / NS) * TAU;
      _m.makeTranslation(MAJKA.x + Math.cos(a) * 1.0, MAJKA.venec, MAJKA.z + Math.sin(a) * 1.0);
      _m.multiply(_m2.makeRotationY(-a + Math.PI / 2));
      _m.multiply(_m2.makeRotationX(0.16 + 0.1 * Math.sin(t * q(1.4) + k)));
      _m.multiply(_m2.makeRotationZ(0.07 * Math.sin(t * q(1.1) + k * 2.1)));
      stuhy.setMatrixAt(k, _m);
    }
    stuhy.instanceMatrix.needsUpdate = true;
  }

  // ----- lasery: dvě hlavy na trussu, vějíř paprsků do nebe, který ke konci slábne -----
  // svítí jen ve druhé polovině dvou ze tří taktů po osmi dobách (smyčka má počet taktů dělitelný třemi)
  const NL = maly ? 8 : 12;
  const laserGeo = new CylinderGeometry(0.02, 0.02, 1, 5, 12, true).translate(0, 0.5, 0);
  {
    const pos = laserGeo.attributes.position;
    const barvy = new Float32Array(pos.count * 3);
    for (let k = 0; k < pos.count; k++) {
      const f = Math.pow(1 - pos.getY(k), 2.2);
      barvy[k * 3] = barvy[k * 3 + 1] = barvy[k * 3 + 2] = f;
    }
    laserGeo.setAttribute('color', new BufferAttribute(barvy, 3));
  }
  const lasery = new InstancedMesh(
    laserGeo,
    new MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.6, blending: AdditiveBlending, depthWrite: false, toneMapped: false, fog: false }),
    NL,
  );
  lasery.frustumCulled = false;
  lasery.renderOrder = 6;
  lasery.instanceMatrix.setUsage(DynamicDrawUsage);
  const BARVY_LASERU = [C(B.hot, 1.5), C(B.ruzova, 1.3), C('#8f9cff', 1.5)];
  for (let i = 0; i < NL; i++) lasery.setColorAt(i, BARVY_LASERU[i % BARVY_LASERU.length]);
  scene.add(lasery);
  const HLAVY = [new Vector3(-4, 6.8, 1.42), new Vector3(4, 6.8, 1.42)];
  const _dir = new Vector3();
  function hybejLasery(beat) {
    const takt = Math.floor(beat / 8);
    const f8 = beat - takt * 8;
    const tri = !SM || Math.round(SM / 4) % 3 === 0;
    const vzor = tri ? ((takt % 3) + 3) % 3 : 1;
    const zap = vzor !== 0 && f8 >= 4 ? Math.min(1, (f8 - 4) * 3) * Math.min(1, (8 - f8) * 3) : 0;
    const naHlavu = NL / 2;
    for (let i = 0; i < NL; i++) {
      const h = i < naHlavu ? 0 : 1;
      const j = i % naHlavu;
      const s = j / Math.max(1, naHlavu - 1) - 0.5;
      const yaw = (h ? 0.25 : -0.25) + s * 1.3 + 0.28 * Math.sin((TAU * beat) / 8 + h * Math.PI);
      const e = 0.95 + 0.25 * Math.sin((TAU * beat) / 4 + j * 0.5 + h);
      _dir.set(Math.sin(yaw) * Math.cos(e), Math.sin(e), Math.cos(yaw) * Math.cos(e));
      _q.setFromUnitVectors(UP, _dir);
      lasery.setMatrixAt(i, _m.compose(HLAVY[h], _q, _s.set(zap, 38 * zap + 0.001, zap)));
    }
    lasery.instanceMatrix.needsUpdate = true;
  }

  // ----- jiskrové fontány na kraji pódia (na začátku každých osmi dob) -----
  const FONTANY = [-5.4, -1.8, 1.8, 5.4];
  const NJF = maly ? 40 : 64;
  const NJ = FONTANY.length * NJF;
  const jiskry = new Float32Array(NJ * 3);
  const jiskryC = new Float32Array(NJ * 3);
  const jiskryD = [];
  for (let i = 0; i < NJ; i++) jiskryD.push({ f: Math.floor(i / NJF), faze: (i % NJF) / NJF, vx: (rnd() - 0.5) * 1.3, vz: 0.25 + (rnd() - 0.5) * 0.9, vy: 5 + rnd() * 1.6 });
  const jiskryG = new BufferGeometry();
  jiskryG.setAttribute('position', new BufferAttribute(jiskry, 3).setUsage(DynamicDrawUsage));
  jiskryG.setAttribute('color', new BufferAttribute(jiskryC, 3).setUsage(DynamicDrawUsage));
  {
    const m = new Points(jiskryG, new PointsMaterial({ map: texKolecko, size: 0.32, vertexColors: true, transparent: true, blending: AdditiveBlending, depthWrite: false, toneMapped: false, fog: false }));
    m.frustumCulled = false;
    m.renderOrder = 7;
    scene.add(m);
  }
  function hybejJiskrami(t) {
    const tau = ((t % 4) + 4) % 4; // osm dob = 4 s, smyčka je násobek 4 s
    const OKNO = 1.3;
    const PERIODA = 0.32;
    const ZIVOT = 0.95;
    for (let i = 0; i < NJ; i++) {
      const d = jiskryD[i];
      const o = d.faze * PERIODA;
      const e = tau < o ? -1 : o + Math.floor((tau - o) / PERIODA) * PERIODA;
      const vek = tau - e;
      const ok = e >= 0 && e < OKNO && vek < ZIVOT;
      const jas = ok ? Math.pow(1 - vek / ZIVOT, 1.2) * 2.4 : 0;
      jiskry[i * 3] = FONTANY[d.f] + d.vx * vek;
      jiskry[i * 3 + 1] = PY + 0.15 + (ok ? d.vy * vek - 4.9 * vek * vek : -10);
      jiskry[i * 3 + 2] = 0.55 + d.vz * vek;
      jiskryC[i * 3] = jas;
      jiskryC[i * 3 + 1] = jas * 0.86;
      jiskryC[i * 3 + 2] = jas * 0.92;
    }
    jiskryG.attributes.position.needsUpdate = true;
    jiskryG.attributes.color.needsUpdate = true;
  }

  // ----- balónky přivázané u stánků -----
  const balonky = [];
  mistaStanku.forEach(([x, z, ry], i) => {
    if (i % 2) return;
    const roh = new Vector3(1.45, 2.2, 1.25).applyMatrix4(M(x, 0, z, ry));
    for (let k = 0; k < 4; k++) balonky.push({ kotva: roh, dx: (rnd() - 0.5) * 0.7, dy: 0.9 + rnd() * 0.7, dz: (rnd() - 0.5) * 0.7, f: rnd() * 6 });
  });
  const balony = new InstancedMesh(new SphereGeometry(0.23, 12, 9), new MeshLambertMaterial(), Math.max(1, balonky.length));
  const provazkyB = new InstancedMesh(new BoxGeometry(0.012, 1, 0.012).translate(0, 0.5, 0), new MeshBasicMaterial({ color: C(B.mlecna, 0.7) }), Math.max(1, balonky.length));
  const BARVY_BALONU = [C(B.hot), C(B.ruzova), C(B.mlecna), C('#4a5cff')];
  balonky.forEach((_, k) => balony.setColorAt(k, BARVY_BALONU[k % BARVY_BALONU.length]));
  for (const m of [balony, provazkyB]) {
    m.frustumCulled = false;
    m.instanceMatrix.setUsage(DynamicDrawUsage);
  }
  scene.add(balony, provazkyB);
  function hybejBalonky(t) {
    balonky.forEach((b, k) => {
      const p = _a.set(b.kotva.x + b.dx + Math.sin(t * q(0.9) + b.f) * 0.06, b.kotva.y + b.dy + Math.sin(t * q(1.3) + b.f * 1.3) * 0.06, b.kotva.z + b.dz);
      balony.setMatrixAt(k, _m.compose(p, _q.identity(), _s.set(1, 1.18, 1)));
      _b.subVectors(p, b.kotva);
      const d = _b.length() - 0.26;
      _q.setFromUnitVectors(UP, _b.normalize());
      provazkyB.setMatrixAt(k, _m.compose(b.kotva, _q, _s.set(1, d, 1)));
    });
    balony.instanceMatrix.needsUpdate = true;
    provazkyB.instanceMatrix.needsUpdate = true;
  }

  // ----- ohňostroj nad radnicí (dvě rány za osm dob, poloha a barva podle pořadí bloku) -----
  const NO = maly ? 110 : 170; // jisker v jedné ráně
  const SLOTU = 3; // současně viditelné rány (dvě z bloku + dohasínající z předchozího)
  const ohen = new Float32Array(NO * SLOTU * 3);
  const ohenC = new Float32Array(NO * SLOTU * 3);
  const smery = [];
  for (let i = 0; i < NO; i++) {
    const u = rnd() * 2 - 1;
    const a = rnd() * TAU;
    const r = Math.sqrt(1 - u * u);
    smery.push([r * Math.cos(a), u, r * Math.sin(a), 0.85 + rnd() * 0.3, rnd()]);
  }
  const ohenG = new BufferGeometry();
  ohenG.setAttribute('position', new BufferAttribute(ohen, 3).setUsage(DynamicDrawUsage));
  ohenG.setAttribute('color', new BufferAttribute(ohenC, 3).setUsage(DynamicDrawUsage));
  {
    const m = new Points(ohenG, new PointsMaterial({ map: texKolecko, size: 0.95, vertexColors: true, transparent: true, blending: AdditiveBlending, depthWrite: false, toneMapped: false, fog: false }));
    m.frustumCulled = false;
    m.renderOrder = -5;
    scene.add(m);
  }
  const BARVY_OHNE = [C(B.hot), C(B.ruzova), C(B.mlecna), C('#8f9cff')];
  const hash = (n) => {
    const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
    return s - Math.floor(s);
  };
  function hybejOhnostrojem(t) {
    const bloku = SM ? Math.max(1, Math.round(SM / 4)) : 1e9;
    const blok = Math.floor(t / 4);
    const vBloku = t - blok * 4;
    // [číslo rány, čas od výbuchu]
    const rany = [
      [((blok % bloku) + bloku) % bloku, vBloku - 0.5, 0],
      [((blok % bloku) + bloku) % bloku, vBloku - 2.5, 1],
      [(((blok - 1) % bloku) + bloku) % bloku, vBloku + 1.5, 1],
    ];
    const ZIVOT = 2.6;
    rany.forEach(([b, vek, j], slot) => {
      const id = b * 2 + j;
      const cx = -36 + hash(id) * 40;
      const cy = 16.5 + hash(id + 0.37) * 6;
      const cz = -38 - hash(id + 0.71) * 12;
      const barva = BARVY_OHNE[Math.floor(hash(id + 0.13) * BARVY_OHNE.length)];
      const druha = BARVY_OHNE[Math.floor(hash(id + 0.29) * BARVY_OHNE.length)];
      const ok = vek >= 0 && vek < ZIVOT;
      const roz = ok ? (1 - Math.exp(-2.2 * vek)) / 2.2 : 0;
      const zhasina = ok ? Math.pow(1 - vek / ZIVOT, 1.6) * Math.min(1, vek * 14) : 0;
      for (let i = 0; i < NO; i++) {
        const [dx, dy, dz, rychlost, f] = smery[i];
        const o = (slot * NO + i) * 3;
        const v = 9 * rychlost;
        ohen[o] = cx + dx * v * roz;
        ohen[o + 1] = cy + dy * v * roz - 1.1 * vek * vek;
        ohen[o + 2] = cz + dz * v * roz;
        const jiskra = 0.7 + 0.3 * Math.sin(vek * 40 + f * 30); // třpyt
        const c = f < 0.5 ? barva : druha;
        const k = zhasina * jiskra * 1.6;
        ohenC[o] = c.r * k;
        ohenC[o + 1] = c.g * k;
        ohenC[o + 2] = c.b * k;
      }
    });
    ohenG.attributes.position.needsUpdate = true;
    ohenG.attributes.color.needsUpdate = true;
  }

  // ----- víc hvězd, které se třpytí, a měsíc -----
  const NH = 420;
  const hvezdy = new Float32Array(NH * 3);
  const hvezdyC = new Float32Array(NH * 3);
  const hvezdyD = [];
  for (let i = 0; i < NH; i++) {
    const a = rnd() * TAU;
    const e = 0.2 + rnd() * 1.25;
    hvezdy.set([Math.cos(a) * Math.cos(e) * 270, Math.sin(e) * 270, Math.sin(a) * Math.cos(e) * 270], i * 3);
    hvezdyD.push({ w: 1.5 + rnd() * 3, f: rnd() * TAU, j: 0.4 + rnd() * 0.6 });
  }
  const hvezdyG = new BufferGeometry();
  hvezdyG.setAttribute('position', new BufferAttribute(hvezdy, 3));
  hvezdyG.setAttribute('color', new BufferAttribute(hvezdyC, 3).setUsage(DynamicDrawUsage));
  {
    const m = new Points(hvezdyG, new PointsMaterial({ size: 1.3, sizeAttenuation: false, vertexColors: true, fog: false, transparent: true, depthWrite: false }));
    m.frustumCulled = false;
    m.renderOrder = -9;
    scene.add(m);
  }
  const barvaHvezd = C(B.mlecna);
  function hybejHvezdami(t) {
    for (let i = 0; i < NH; i++) {
      const d = hvezdyD[i];
      const k = d.j * (0.55 + 0.45 * Math.sin(t * q(d.w) + d.f));
      hvezdyC[i * 3] = barvaHvezd.r * k;
      hvezdyC[i * 3 + 1] = barvaHvezd.g * k;
      hvezdyC[i * 3 + 2] = barvaHvezd.b * k;
    }
    hvezdyG.attributes.color.needsUpdate = true;
  }
  const MESIC = new Vector3(-28, 40, -200);
  const mesic = new Mesh(new CircleGeometry(3.2, 40), new MeshBasicMaterial({ color: C(B.mlecna), fog: false, toneMapped: false }));
  mesic.position.copy(MESIC);
  mesic.renderOrder = -8;
  scene.add(mesic);
  kola.push({ p: MESIC.clone(), s: 22, c: C(B.ruzova, 0.2), k: 'b' });

  // ----- světelná kolečka: louže světla na zemi, opar, záře -----
  const dopady = FIX.map((_, i) => {
    const k = { p: new Vector3(), s: 5, c: barvyPaprsku[i].clone(), k: 'z', i: 0.5 };
    kola.push(k);
    return k;
  });
  FIX.forEach((p, i) => kola.push({ p: p.clone(), s: 1.5, c: barvyPaprsku[i].clone().lerp(C('#ffffff'), 0.4), k: 'b', i: 0.9 }));
  NEBE.forEach((p, i) => kola.push({ p: p.clone(), s: 2.4, c: barvyPaprsku[FIX.length + i].clone().lerp(C('#ffffff'), 0.3), k: 'b', i: 0.8 }));
  kola.push({ p: new Vector3(0, 6, -70), s: 120, c: C(B.hot, 0.11), k: 'b' }); // růžový dosvit za radnicí
  kola.push({ p: new Vector3(0, 0.06, 5), s: 24, c: C(B.hot, 0.1), k: 'z', puls: 1 });
  kola.push({ p: new Vector3(0, 4.2, -3.2), s: 15, c: C(B.ruzova, 0.035), k: 'b', puls: 1 });
  const opar = [];
  for (let i = 0; i < 7; i++) {
    const k = { p: new Vector3((rnd() - 0.5) * 16, 2.5 + rnd() * 4, -2 + rnd() * 9), s: 9 + rnd() * 8, c: (i % 2 ? C(B.hot) : C('#6f80ff')).multiplyScalar(0.04), k: 'b', x0: 0, f: rnd() * 6 };
    k.x0 = k.p.x;
    opar.push(k);
    kola.push(k);
  }
  const kolecka = new InstancedMesh(
    new PlaneGeometry(1, 1),
    new MeshBasicMaterial({ map: texKolecko, transparent: true, blending: AdditiveBlending, depthWrite: false, fog: false, toneMapped: false }),
    kola.length,
  );
  kolecka.frustumCulled = false;
  kolecka.renderOrder = 3;
  kolecka.instanceMatrix.setUsage(DynamicDrawUsage);
  scene.add(kolecka);
  const qZem = new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), -Math.PI / 2);
  const _c = new Color();
  function hybejKolecky(puls) {
    for (let i = 0; i < kola.length; i++) {
      const k = kola[i];
      _m.compose(k.p, k.k === 'z' ? qZem : camera.quaternion, _s.set(k.s, k.s, 1));
      kolecka.setMatrixAt(i, _m);
      _c.copy(k.c).multiplyScalar((k.i ?? 1) * (k.puls ? 0.75 + 0.5 * puls : 1));
      kolecka.setColorAt(i, _c);
    }
    kolecka.instanceMatrix.needsUpdate = true;
    kolecka.instanceColor.needsUpdate = true;
  }

  // ----- konfety -----
  const NK = maly ? 70 : 130;
  const konf = new Float32Array(NK * 3);
  const konfD = [];
  {
    const c = new Float32Array(NK * 3);
    const b = [C(B.ruzova), C(B.hot), C(B.mlecna), C('#7f8dff')];
    for (let i = 0; i < NK; i++) {
      konfD.push({ x: (rnd() - 0.5) * 22, z: -1 + rnd() * 16, y: rnd() * 11, v: 0.5 + rnd() * 0.6, f: rnd() * 9 });
      const k = b[i % b.length];
      c.set([k.r, k.g, k.b], i * 3);
    }
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(konf, 3).setUsage(DynamicDrawUsage));
    g.setAttribute('color', new BufferAttribute(c, 3));
    const m = new Points(g, new PointsMaterial({ size: 0.13, vertexColors: true, fog: false, toneMapped: false }));
    m.frustumCulled = false;
    scene.add(m);
    konfD.g = g;
  }
  function hybejKonfetami(t) {
    for (let i = 0; i < NK; i++) {
      const k = konfD[i];
      const v = SM ? (Math.max(1, Math.round((k.v * SM) / 11)) * 11) / SM : k.v; // pád za smyčku = celý počet výšek
      const y = 11 - ((k.y + t * v) % 11);
      konf[i * 3] = k.x + Math.sin(t * q(0.9) + k.f) * 0.5;
      konf[i * 3 + 1] = y + 0.4;
      konf[i * 3 + 2] = k.z + Math.cos(t * q(0.7) + k.f) * 0.4;
    }
    konfD.g.attributes.position.needsUpdate = true;
  }

  // ----- kamera -----
  const cil = new Vector3(0, 4.6, 1.5);
  let vzdal = 34;
  let siroky = true;
  let uhel0 = 0.42;
  let rozkmit = 0.3;
  let vyska0 = 0.2;
  const mys = { x: 0, y: 0, tx: 0, ty: 0 };
  function rozvrh() {
    const w = Math.max(1, root.clientWidth);
    const h = Math.max(1, root.clientHeight);
    renderer.setSize(w, h, false);
    composer.setPixelRatio(renderer.getPixelRatio());
    composer.setSize(w, h);
    const pomer = w / h;
    siroky = w >= 1024;
    // kde na plátně má být střed scény a kolik šířky jí patří (zbytek zabírá text)
    const cx = siroky ? 0.69 : 0.5;
    const cy = siroky ? 0.6 : w < 640 ? 0.29 : 0.29;
    const podil = siroky ? 0.66 : 1;
    const sirkaSceny = siroky ? 31 : pomer < 0.62 ? 20 : 29;
    camera.fov = siroky ? 30 : 36;
    camera.aspect = pomer;
    const tg = Math.tan(MathUtils.degToRad(camera.fov / 2));
    vzdal = MathUtils.clamp(sirkaSceny / (podil * 2 * tg * pomer), 26, 80);
    // na výšku nesmí scéna přerůst svůj díl (věž radnice ~24 m + publikum)
    const vyskaDilu = siroky ? 0.92 : 0.46;
    vzdal = Math.max(vzdal, (siroky ? 23.5 : 25) / (vyskaDilu * 2 * tg));
    uhel0 = siroky ? 0.44 : 0.3;
    rozkmit = siroky ? 0.3 : 0.24;
    vyska0 = siroky ? 0.15 : 0.2;
    camera.setViewOffset(w, h, (0.5 - cx) * w, (0.5 - cy) * h, w, h);
    camera.updateProjectionMatrix();
    scene.fog.near = vzdal * 0.75;
    scene.fog.far = vzdal + 105;
  }
  function hybejKamerou(t) {
    mys.x += (mys.tx - mys.x) * 0.04;
    mys.y += (mys.ty - mys.y) * 0.04;
    const th = uhel0 + Math.sin(t * q(0.085)) * rozkmit * ka(0.085) + mys.x * 0.07;
    const ph = vyska0 + Math.sin(t * q(0.061) + 1) * 0.035 * ka(0.061) - mys.y * 0.03;
    const d = vzdal * (1 + Math.sin(t * q(0.05) + 2) * 0.035 * ka(0.05));
    camera.position.set(cil.x + d * Math.sin(th) * Math.cos(ph), cil.y + d * Math.sin(ph), cil.z + d * Math.cos(th) * Math.cos(ph));
    camera.lookAt(cil);
  }

  // ----- snímek -----
  const info = { snimku: 0, volani: 0, trojuhelniku: 0, bezi: false, gpu: '' };
  try {
    const gl = renderer.getContext();
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    info.gpu = ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : '';
  } catch {
    /* nic */
  }
  window.__hero3d = info;
  if (render) {
    // LED stěna se točí po 8 dobách (= 4 s); smyčka musí obsahovat celé kolo snímků a mít aspoň ~30 s
    const kolo = (8 * 60 * Math.max(1, snimky.length)) / BPM;
    SM = Number(parSmycka) > 0 ? Number(parSmycka) : kolo * Math.ceil(30 / kolo);
    info.smycka = SM;
    info.vykresli = (t) => kresli(t);
  }

  function kresli(t) {
    const beat = (t * BPM) / 60;
    const f = beat % 1;
    const puls = Math.exp(-f * 4.5); // kopák na každou dobu
    const blesk = Math.exp(-(beat % 8) * 3.2); // jemný záblesk jednou za dva takty
    hybejKamerou(t);
    mesic.lookAt(camera.position);
    hybejKapelou(beat);
    hybejDavem(beat, t);
    hybejKonfetami(t);
    hybejPraporky(t);
    hybejStuhami(t);
    hybejLasery(beat);
    hybejJiskrami(t);
    hybejBalonky(t);
    hybejOhnostrojem(t);
    hybejHvezdami(t);
    ledPas.material.color.copy(barvaPasu).lerp(bilaPasu, 0.65 * puls);
    ukazSnimek(info.snimek ?? Math.floor(beat / 8) % Math.max(1, snimky.length)); // info.snimek = zámek pro ladění

    // paprsky z trussu do publika
    for (let i = 0; i < FIX.length; i++) {
      const o = FIX[i];
      const s = i < 3 ? -1 : 1;
      const tx = o.x * 1.25 + Math.sin(t * q(0.55) + i * 1.1) * 4.2 * s;
      const tz = 8.5 + Math.sin(t * q(0.4) + i * 0.9) * 4.5;
      _a.set(tx, 0, tz);
      dopady[i].p.set(tx, 0.07, tz);
      dopady[i].i = 0.34 + 0.22 * puls;
      _b.subVectors(_a, o);
      const d = _b.length();
      _q.setFromUnitVectors(DOWN, _b.divideScalar(d));
      paprsky.setMatrixAt(i, _m.compose(o, _q, _s.set(1.25, d, 1.25)));
    }
    // paprsky do nebe, vějíř po stranách pódia
    for (let i = 0; i < NEBE.length; i++) {
      const s = i < 2 ? -1 : 1;
      const vnitrni = i === 1 || i === 2;
      const a = (vnitrni ? 0.22 : 0.62) + Math.sin(t * q(0.5) + (vnitrni ? 1.2 : 0)) * 0.2;
      _b.set(Math.sin(a) * s, Math.cos(a), 0.12 + 0.1 * Math.sin(t * q(0.3) + i)).normalize();
      _q.setFromUnitVectors(DOWN, _b);
      paprsky.setMatrixAt(FIX.length + i, _m.compose(NEBE[i], _q, _s.set(1.5, 30, 1.5)));
    }
    paprsky.instanceMatrix.needsUpdate = true;
    paprsky.material.uniforms.uI.value = 0.3 + 0.1 * puls + 0.2 * blesk;

    // wash na pódiu: dvě barvy se pomalu přelévají a dýchají s kopákem
    const w = 0.5 + 0.5 * Math.sin(t * q(0.45));
    washA.intensity = (130 + 90 * puls) * (0.6 + 0.4 * w);
    washB.intensity = (130 + 90 * puls) * (1 - 0.4 * w);
    uvnitr.intensity = 34 + 26 * puls;
    strobo.intensity = 260 * blesk;
    for (const k of opar) k.p.x = k.x0 + Math.sin(t * q(0.12) + k.f) * 2.2;
    for (const k of oparNizky) k.p.x = k.x0 + Math.sin(t * q(0.18) + k.f) * 1.2;
    hybejKolecky(puls);

    renderer.info.reset();
    composer.render();
    info.snimku++;
    info.volani = renderer.info.render.calls;
    info.trojuhelniku = renderer.info.render.triangles;
  }

  // ----- běh -----
  let cas = 1.3;
  let posledni = 0;
  let raf = 0;
  let videt = true;
  let pauza = false;
  function tik(ted) {
    raf = 0;
    const dt = Math.min(0.05, (ted - posledni) / 1000 || 0);
    posledni = ted;
    cas += dt;
    kresli(info.cas ?? cas); // info.cas = zámek času pro ladění
    naplanuj();
  }
  function maBezet() {
    return !klid && !pauza && videt && !document.hidden;
  }
  function naplanuj() {
    info.bezi = maBezet();
    if (info.bezi && !raf) {
      raf = requestAnimationFrame((t) => {
        if (!posledni) posledni = t;
        tik(t);
      });
    }
  }
  function prekontroluj() {
    if (!maBezet()) {
      if (raf) cancelAnimationFrame(raf);
      raf = 0;
      posledni = 0;
      info.bezi = false;
    } else {
      posledni = 0;
      naplanuj();
    }
  }

  rozvrh();
  kresli(cas);
  canvas.classList.add('je-videt');

  new ResizeObserver(() => {
    rozvrh();
    if (!raf) kresli(cas); // i při pauze / omezeném pohybu překresli jeden snímek
  }).observe(root);
  new IntersectionObserver(
    (z) => {
      videt = z[0].isIntersecting;
      prekontroluj();
    },
    { threshold: 0.02 },
  ).observe(root);
  document.addEventListener('visibilitychange', prekontroluj);
  if (matchMedia('(pointer: fine)').matches) {
    addEventListener(
      'pointermove',
      (e) => {
        mys.tx = (e.clientX / innerWidth) * 2 - 1;
        mys.ty = (e.clientY / innerHeight) * 2 - 1;
      },
      { passive: true },
    );
  }
  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    pauza = true;
    prekontroluj();
    canvas.classList.remove('je-videt'); // zpátky na statický podklad
    if (tlacitko) tlacitko.hidden = true;
  });
  if (tlacitko && !klid) {
    tlacitko.hidden = false;
    tlacitko.addEventListener('click', () => {
      pauza = !pauza;
      tlacitko.setAttribute('aria-pressed', String(pauza));
      const popis = pauza ? 'Spustit animaci' : 'Pozastavit animaci';
      tlacitko.setAttribute('aria-label', popis);
      tlacitko.title = popis;
      prekontroluj();
    });
  }
  prekontroluj();
  return true;
}
