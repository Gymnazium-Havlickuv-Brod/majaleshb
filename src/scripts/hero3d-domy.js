// Domy kolem náměstí a radnice s věží (statická geometrie skládaná do Stavby, viz hero3d-spolecne.js).
// st = osvětlená stavba (MeshStandardMaterial, barva + drsnost/kovovost ve vrcholech: st.s([drsnost, kovovost], fn)),
// sv = svítící stavba (MeshBasicMaterial: okna, hodiny). Lokální souřadnice domu: x podél fasády, y nahoru,
// z = 0 je líc fasády, +z míří do náměstí (k divákovi).
// Fasáda je vytlačený štít s otvory, takže okna a dveře mají skutečné ostění: sklo je zapuštěné, před ním rám
// s křížem, kolem šambrána, parapet a nadokenní římsa. Hlavní náhoda rnd se čerpá ve stejném pořadí jako
// v dřívější verzi (zbytek scény se tím neposune), drobnosti losuje vlastní generátor odvozený z rozměrů domu.
import {
  BoxGeometry,
  BufferGeometry,
  CircleGeometry,
  ConeGeometry,
  CylinderGeometry,
  ExtrudeGeometry,
  Float32BufferAttribute,
  IcosahedronGeometry,
  Matrix4,
  Path,
  PlaneGeometry,
  Shape,
  SphereGeometry,
  TorusGeometry,
} from 'three';
import { B, TAU, C, mix, M, R } from './hero3d-spolecne.js';

// vlastní generátor pro drobnosti (hlavní rnd scény se jím nečerpá)
function hnd(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// barokní štít: pravá polovina obrysu (x v násobcích poloviny šířky, y v násobcích výšky štítu nad římsou)
const BAROKO = [
  ['l', 0.94, 0],
  ['b', 0.94, 0.24, 0.6, 0.2, 0.6, 0.46],
  ['l', 0.66, 0.46],
  ['l', 0.66, 0.53],
  ['l', 0.5, 0.53],
  ['b', 0.5, 0.78, 0.3, 0.74, 0.22, 0.86],
  ['q', 0.12, 1.0, 0, 1.0],
];
// obkreslí pravou polovinu a pak ji zrcadlově vrátí zpátky (křivky s prohozenými řídicími body)
function zrcadlove(s, a, h, gh, prikazy) {
  const X = (u) => u * a;
  const Y = (v) => h + v * gh;
  const body = [[1, 0], ...prikazy.map((c) => c.slice(-2))];
  const ridici = (c, sx) => {
    const k = [];
    for (let j = 1; j < c.length - 2; j += 2) k.push([sx * c[j], c[j + 1]]);
    return k;
  };
  const kresli = (t, k, [u, v]) => {
    if (t === 'l') s.lineTo(X(u), Y(v));
    else if (t === 'q') s.quadraticCurveTo(X(k[0][0]), Y(k[0][1]), X(u), Y(v));
    else s.bezierCurveTo(X(k[0][0]), Y(k[0][1]), X(k[1][0]), Y(k[1][1]), X(u), Y(v));
  };
  prikazy.forEach((c, i) => kresli(c[0], ridici(c, 1), body[i + 1]));
  for (let i = prikazy.length - 1; i >= 0; i--) kresli(prikazy[i][0], ridici(prikazy[i], -1).reverse(), [-body[i][0], body[i][1]]);
}

export function stit(w, h, gh, typ) {
  const s = new Shape();
  const a = w / 2;
  s.moveTo(-a, 0);
  s.lineTo(a, 0);
  s.lineTo(a, h);
  if (typ === 0) {
    s.lineTo(0, h + gh);
  } else if (typ === 1) {
    s.lineTo(a * 0.74, h);
    s.lineTo(a * 0.74, h + gh * 0.36);
    s.lineTo(a * 0.46, h + gh * 0.36);
    s.lineTo(a * 0.46, h + gh * 0.7);
    s.lineTo(a * 0.2, h + gh * 0.7);
    s.lineTo(a * 0.2, h + gh);
    s.lineTo(-a * 0.2, h + gh);
    s.lineTo(-a * 0.2, h + gh * 0.7);
    s.lineTo(-a * 0.46, h + gh * 0.7);
    s.lineTo(-a * 0.46, h + gh * 0.36);
    s.lineTo(-a * 0.74, h + gh * 0.36);
    s.lineTo(-a * 0.74, h);
  } else if (typ === 2) {
    zrcadlove(s, a, h, gh, BAROKO);
  } else {
    s.lineTo(a, h + gh * 0.3);
    s.lineTo(a * 0.5, h + gh * 0.3);
    s.lineTo(0, h + gh * 0.75);
    s.lineTo(-a * 0.5, h + gh * 0.3);
    s.lineTo(-a, h + gh * 0.3);
  }
  if (Math.abs(s.currentPoint.x + a) > 1e-6 || Math.abs(s.currentPoint.y - h) > 1e-6) s.lineTo(-a, h);
  s.closePath();
  return s;
}

// tlumené pastely měšťanských domů (okr, krém, lososová, šalvějová, šedá, pudrová…)
const FASADY = ['#E9D3A0', '#E6B5A2', '#C5D1AE', '#EFE4CF', '#DCCBB4', '#EBC6C4', '#E3C48C', '#C9D0D6', '#DFB797'];
const OKNA = ['#FFD08A', '#FFC2E2', '#FFE2B0', '#FFD08A'];
const STRECHY = ['#94503f', '#83463a', '#9c5a43', '#6e4a46', '#4d5068'];
const DVERE = ['#5a3a2c', '#2f4a3c', '#5a2730', '#3a3550'];

const MARKYZY = [
  [B.hot, B.mlecna],
  [B.modra, B.mlecna],
  [B.ruzova, B.hot],
];
// profily říms [z, y]: z dopředu od líce, y od osy římsy
const PROFIL_HLAVNI = [[0, -0.24], [0.05, -0.24], [0.05, -0.17], [0.11, -0.13], [0.16, -0.06], [0.23, -0.02], [0.3, 0], [0.3, 0.1], [0, 0.1]];
const PROFIL_KORDON = [[0, -0.09], [0.05, -0.09], [0.06, -0.04], [0.12, 0], [0.12, 0.07], [0, 0.07]];
const ZAVES = C('#FFF1E0');
const TMA = C('#0a0c26');

// profilovaná římsa podél x (délka L, střed x), líc v z
function rimsa(st, body, L, x, y, z, barva) {
  const s = new Shape();
  body.forEach(([pz, py], i) => (i ? s.lineTo(pz, py) : s.moveTo(pz, py)));
  s.closePath();
  st.pridej(new ExtrudeGeometry(s, { depth: L, bevelEnabled: false }), barva, M(x + L / 2, y, z, -Math.PI / 2));
}

// otvor do fasády (obdélník, nebo s půlkruhovým záklenkem)
function otvor(x0, y0, x1, y1, oblouk = false) {
  const p = new Path();
  p.moveTo(x0, y0);
  p.lineTo(x1, y0);
  if (oblouk) {
    const r = (x1 - x0) / 2;
    p.lineTo(x1, y1 - r);
    p.absarc((x0 + x1) / 2, y1 - r, r, 0, Math.PI, false);
  } else {
    p.lineTo(x1, y1);
    p.lineTo(x0, y1);
  }
  p.closePath();
  return p;
}

// sklo: rozsvícené = teplý pokoj (ke stropu světlejší) se záclonami po stranách, zhasnuté = tmavé s odleskem nebe
function barvaSkla(sviti, barva, u, v) {
  if (sviti) {
    const c = barva.clone().multiplyScalar(0.8 + 0.2 * (v + 0.5));
    return Math.abs(u) > 0.27 ? c.lerp(ZAVES, 0.3) : c;
  }
  const t = v + 0.5;
  return mix('#10155a', '#3043a6', t * t * 0.85 + (u + 0.5) * 0.08);
}

// okno v otvoru fasády (líc v z = 0, otvor hluboký 0,5): zapuštěné sklo, rám s křížem, šambrána, parapet, nadpraží
function okno(st, sv, o) {
  const { x, y, ww, wh, sviti, barva, styl = 0, svetla, ram, kvetiny = false, sambrana = true, zrcadlo = false } = o;
  const y0 = y - wh / 2;
  const y1 = y + wh / 2;
  sv.pridej(new PlaneGeometry(ww, wh, 4, 6), (lx, ly) => barvaSkla(sviti, barva, lx / ww, ly / wh), M(x, y, -0.24));
  const t = 0.06;
  st.v(M(x, y, -0.2), () => {
    st.kvadr(ww, t, 0.06, 0, -wh / 2 + t / 2, 0, ram);
    st.kvadr(ww, t, 0.06, 0, wh / 2 - t / 2, 0, ram);
    st.kvadr(t, wh - 2 * t, 0.06, -ww / 2 + t / 2, 0, 0, ram);
    st.kvadr(t, wh - 2 * t, 0.06, ww / 2 - t / 2, 0, 0, ram);
    st.kvadr(0.045, wh - 2 * t, 0.05, 0, 0, 0, ram);
    st.kvadr(ww - 2 * t, 0.045, 0.05, 0, wh * 0.2, 0, ram);
  });
  const sb = 0.11;
  if (sambrana) {
    st.kvadr(sb, wh + sb, 0.05, x - ww / 2 - sb / 2, y + sb / 2, 0.025, svetla);
    st.kvadr(sb, wh + sb, 0.05, x + ww / 2 + sb / 2, y + sb / 2, 0.025, svetla);
    st.kvadr(ww, sb, 0.05, x, y1 + sb / 2, 0.025, svetla);
  }
  // parapet: venku i v ostění
  st.kvadr(ww + 0.3, 0.07, 0.42, x, y0 - 0.025, -0.03, svetla);
  if (zrcadlo) st.kvadr(ww, 0.3, 0.03, x, y0 - 0.27, 0.015, svetla);
  const yn = y1 + (sambrana ? sb : 0);
  if (styl === 3 || !sambrana) {
    st.kvadr(0.17, 0.26, 0.09, x, y1 + 0.07, 0.045, svetla); // klenák
    if (sambrana) for (const s of [-1, 1]) st.kvadr(0.09, 0.13, 0.05, x + s * (ww / 2 + sb + 0.04), yn - 0.065, 0.025, svetla); // uši šambrány
  } else {
    st.kvadr(ww + 2 * sb, 0.12, 0.035, x, yn + 0.06, 0.0175, svetla); // vlys
    st.kvadr(ww + 0.42, 0.07, 0.16, x, yn + 0.155, 0.08, svetla); // nadokenní římsa
    if (styl === 1 || styl === 2) {
      // trojúhelníkový nebo segmentový frontonek
      const f = new Shape();
      const p = ww / 2 + 0.2;
      f.moveTo(-p, 0);
      f.lineTo(p, 0);
      if (styl === 1) f.lineTo(0, 0.3);
      else f.quadraticCurveTo(0, 0.46, -p, 0);
      f.closePath();
      st.pridej(new ExtrudeGeometry(f, { depth: 0.13, bevelEnabled: false, curveSegments: 8 }), svetla, M(x, yn + 0.19, 0));
    }
  }
  if (kvetiny) {
    st.kvadr(ww + 0.06, 0.17, 0.16, x, y0 + 0.095, 0.1, mix('#b0563f', B.pulnoc, 0.25));
    const kytky = [C(B.hot), C(B.ruzova), C('#e84a5f'), C(B.mlecna), C(B.hot)];
    for (let k = 0; k < 5; k++) {
      const kx = x - ww / 2 + 0.06 + (k * (ww - 0.12)) / 4;
      st.pridej(new IcosahedronGeometry(0.085, 0), mix('#3f7a45', B.pulnoc, 0.3), M(kx, y0 + 0.22, 0.1));
      st.pridej(new IcosahedronGeometry(0.06, 0), kytky[k], M(kx + 0.03, y0 + 0.28, 0.15));
    }
  }
}

// vodorovný pás [x0,x1]×[y0,y1] z kvádrů vystupujících z líce, přerušený u otvorů (sokl, pásová bosáž)
function pas(st, x0, x1, y0, y1, otvory, hl, barva, mezera = 0) {
  let useky = [[x0, x1]];
  for (const o of otvory) {
    if (o.y1 <= y0 || o.y0 >= y1) continue;
    useky = useky.flatMap(([a, b]) => (o.x1 <= a || o.x0 >= b ? [[a, b]] : [[a, o.x0], [o.x1, b]].filter(([p, q]) => q - p > 0.08)));
  }
  for (const [a, b] of useky) st.kvadr(b - a - mezera, y1 - y0 - mezera, hl, (a + b) / 2, (y0 + y1) / 2, hl / 2, barva);
}

// sedlová střecha z řad tašek: průřez v rovině x–y (okapy v ±pol, hřeben ve výšce vys), délka L podél +z
function strecha(st, pol, vys, L, barva, r) {
  const t = new Shape();
  t.moveTo(-pol, 0);
  t.lineTo(pol, 0);
  t.lineTo(0, vys);
  t.closePath();
  st.pridej(new ExtrudeGeometry(t, { depth: L, bevelEnabled: false }), barva.clone().multiplyScalar(0.62));
  const delka = Math.hypot(pol, vys);
  const Ls = delka + 0.15;
  const n = Math.max(4, Math.round(Ls / 0.5));
  for (const s of [-1, 1]) {
    const dx = (-s * pol) / delka; // směr po svahu nahoru
    const dy = vys / delka;
    const nx = (s * vys) / delka; // vnější normála svahu
    const ny = pol / delka;
    const ex = s * pol - dx * 0.15;
    const ey = -dy * 0.15;
    for (let i = 0; i < n; i++) {
      const c = ((i + 0.5) / n) * Ls;
      // řada tašek je o kousek strmější než svah, takže spodní hrana každé řady vystoupí a vrhne stín
      st.pridej(new BoxGeometry(Ls / n + 0.03, 0.05, L + 0.25), barva.clone().multiplyScalar(0.88 + 0.18 * r()), R(ex + dx * c + nx * 0.035, ey + dy * c + ny * 0.035, L / 2, 0, 0, Math.atan2(dy, dx) + s * 0.05));
    }
  }
  st.pridej(new CylinderGeometry(0.1, 0.1, L + 0.3, 6), barva.clone().multiplyScalar(0.78), R(0, vys + 0.05, L / 2, Math.PI / 2, 0, 0));
}

function komin(st, x, y0, y1, z, barva) {
  const vy = y1 - y0;
  st.kvadr(0.46, vy, 0.4, x, y0 + vy / 2, z, barva);
  st.kvadr(0.56, 0.07, 0.5, x, y1 - 0.2, z, barva.clone().multiplyScalar(1.1)); // římsička
  st.kvadr(0.62, 0.08, 0.56, x, y1 + 0.04, z, barva.clone().multiplyScalar(0.72)); // krycí deska
  st.kvadr(0.3, 0.02, 0.24, x, y1 + 0.09, z, TMA); // průduch
}

// vchod s kamenným ostěním a klenákem: dveře s nadsvětlíkem, nebo dvoukřídlá vrata průjezdu
function vstup(st, sv, x, wd, vd, brana, kamen, drevo, svitiNad) {
  const r = wd / 2;
  const ys = vd - r;
  const t = 0.16;
  const s = new Shape();
  s.moveTo(x - r - t, 0);
  s.lineTo(x - r, 0);
  s.lineTo(x - r, ys);
  s.absarc(x, ys, r, Math.PI, 0, true);
  s.lineTo(x + r, 0);
  s.lineTo(x + r + t, 0);
  s.lineTo(x + r + t, ys);
  s.absarc(x, ys, r + t, 0, Math.PI, false);
  s.closePath();
  st.pridej(new ExtrudeGeometry(s, { depth: 0.06, bevelEnabled: false, curveSegments: 10 }), kamen);
  st.kvadr(0.2, 0.3, 0.1, x, vd + 0.06, 0.05, kamen); // klenák
  st.kvadr(wd + 0.3, 0.06, 0.62, x, 0.03, -0.2, kamen); // práh
  if (brana) {
    st.pridej(new ExtrudeGeometry(new Shape(otvor(x - r, 0.04, x + r, vd, true).getPoints(10)), { depth: 0.05, bevelEnabled: false }), drevo, M(0, 0, -0.36));
    st.kvadr(0.035, vd - 0.06, 0.03, x, vd / 2, -0.3, drevo.clone().multiplyScalar(0.55)); // spára mezi křídly
    for (const yy of [0.5, ys * 0.62]) st.kvadr(wd - 0.06, 0.07, 0.03, x, yy, -0.3, drevo.clone().multiplyScalar(1.2)); // svlaky
    sv.pridej(new PlaneGeometry(0.22, 0.32), C(B.teplo, 0.55), M(x + 0.32 * r, 1.25, -0.29)); // okénko ve vratech
  } else {
    st.kvadr(wd, ys - 0.04, 0.05, x, 0.04 + (ys - 0.04) / 2, -0.34, drevo);
    for (const sx of [-1, 1]) for (const yy of [0.55, 0.55 + (ys - 0.62) * 0.6]) st.kvadr(wd / 2 - 0.16, (ys - 0.7) * 0.36, 0.03, x + (sx * wd) / 4, yy + (ys - 0.7) * 0.18, -0.3, drevo.clone().multiplyScalar(1.22)); // výplně
    st.kvadr(wd, 0.07, 0.08, x, ys, -0.3, drevo.clone().multiplyScalar(0.8)); // nadpraží nadsvětlíku
    sv.pridej(new CircleGeometry(r, 12, 0, Math.PI), (lx, ly) => barvaSkla(svitiNad, C(B.teplo, 0.75), lx / wd, ly / r - 0.3), M(x, ys, -0.36));
  }
}

export function dum(st, sv, rnd, w, opts = {}) {
  // --- hlavní náhoda: čerpá se přesně v pořadí původní verze ---
  const h = opts.h ?? 5.6 + rnd() * 2.6;
  const gh = opts.gh ?? 2 + rnd() * 1.6;
  const typ = opts.typ ?? Math.floor(rnd() * 4);
  const zaklad = FASADY[Math.floor(rnd() * FASADY.length)];
  const kominX = rnd() < 0.8 ? (rnd() - 0.5) * (w - 1.4) : null;
  const pater = Math.max(2, Math.round(h / 2.7));
  const sloupcu = Math.max(2, Math.floor(w / 1.55));
  let obchod = null;
  const plan = [];
  for (let p = 0; p < pater; p++) {
    const radek = [];
    for (let s = 0; s < sloupcu; s++) {
      if (p === 0 && rnd() < 0.55) {
        if (s === 0) {
          const jas = 0.55 + rnd() * 0.3;
          obchod = { jas, markyza: rnd() < 0.65 ? MARKYZY[Math.floor(rnd() * MARKYZY.length)] : null };
        }
        radek.push(null);
        continue;
      }
      const sviti = rnd() < 0.5;
      const barva = sviti ? C(OKNA[Math.floor(rnd() * OKNA.length)], 0.75 + rnd() * 0.25) : null;
      radek.push({ sviti, barva, kvetiny: rnd() < 0.2 });
    }
    plan.push(radek);
  }
  const stitSviti = typ !== 3 && rnd() < 0.4;

  // --- vzhled domu (vlastní generátor) ---
  const r = hnd(Math.floor(w * 7919 + h * 104729 + gh * 1299709 + typ * 31));
  const barva = mix(zaklad, B.modra, 0.12);
  const svetla = barva.clone().lerp(C('#FFF7EC'), 0.42); // římsy, šambrány, lizény o tón světlejší než fasáda
  const osteni = barva.clone().multiplyScalar(0.84);
  const ram = mix('#F6F1E7', B.modra, 0.1);
  const kamen = mix('#aaa49c', B.modra, 0.14).multiplyScalar(0.86);
  const strechaB = mix(STRECHY[Math.floor(r() * STRECHY.length)], B.pulnoc, 0.3);
  const drevo = mix(DVERE[Math.floor(r() * DVERE.length)], B.pulnoc, 0.22);
  const styl = Math.floor(r() * 4);
  const bosaz = r() < 0.5; // nárožní bosáž, jinak lizény s hlavicemi
  const rustika = !obchod && r() < 0.5; // pásová bosáž přízemí

  const W = w - 0.08;
  const a = W / 2;
  const yG = Math.min(3.2, Math.max(2.7, h * 0.4)); // výška přízemí
  const dyU = (h - 0.25 - yG) / (pater - 1);
  const krok = (w - 0.9) / sloupcu;
  const xS = (s) => ((s + 0.5) / sloupcu - 0.5) * (w - 0.9);
  const tvar = stit(W, h, gh, typ);
  const obrys = tvar.getPoints(14);
  const otvory = []; // pro sokl a bosáž: {x0, x1, y0, y1}
  const okna = [];

  // přízemí: obchod s výlohou, nebo dveře / průjezd a okna
  let ds = -1;
  let brana = false;
  if (obchod) {
    const vy1 = Math.min(2.45, yG - 0.7);
    const xd1 = a - 0.45;
    const xd0 = xd1 - 0.95;
    const xv0 = -a + 0.5;
    const xv1 = xd0 - 0.32;
    const cx = (xv0 + xv1) / 2;
    tvar.holes.push(otvor(xv0, 0.62, xv1, vy1), otvor(xd0, 0.04, xd1, vy1));
    otvory.push({ x0: xd0 - 0.1, x1: xd1 + 0.1, y0: 0, y1: vy1 });
    const ramO = mix(['#28473d', '#5a2433', '#1f2a5c', '#4a3226'][Math.floor(r() * 4)], B.pulnoc, 0.2);
    const jas = obchod.jas;
    sv.pridej(new PlaneGeometry(xv1 - xv0, vy1 - 0.62, 1, 4), (lx, ly) => C(B.teplo, jas * (0.82 + 0.32 * (ly / (vy1 - 0.62) + 0.5))), M(cx, (0.62 + vy1) / 2, -0.24));
    sv.pridej(new PlaneGeometry(xd1 - xd0, vy1 - 0.55, 1, 3), (lx, ly) => C(B.teplo, jas * (0.75 + 0.25 * (ly / (vy1 - 0.55) + 0.5))), M((xd0 + xd1) / 2, (0.55 + vy1) / 2, -0.24));
    st.kvadr(xd1 - xd0, 0.5, 0.05, (xd0 + xd1) / 2, 0.3, -0.22, ramO); // spodní výplň dveří
    // rámy a příčle výlohy a dveří
    const tabuli = Math.max(2, Math.round((xv1 - xv0) / 0.95));
    st.v(M(0, 0, -0.2), () => {
      for (let k = 0; k <= tabuli; k++) st.kvadr(0.07, vy1 - 0.62, 0.07, xv0 + 0.035 + ((xv1 - xv0 - 0.07) * k) / tabuli, (0.62 + vy1) / 2, 0, ramO);
      st.kvadr(xv1 - xv0, 0.08, 0.07, cx, 0.66, 0, ramO);
      st.kvadr(xv1 - xv0, 0.07, 0.07, cx, vy1 - 0.035, 0, ramO);
      st.kvadr(xv1 - xv0, 0.05, 0.06, cx, vy1 - 0.42, 0, ramO); // nadsvětlík
      for (const xx of [xd0 + 0.04, xd1 - 0.04]) st.kvadr(0.08, vy1, 0.07, xx, vy1 / 2, 0, ramO);
      st.kvadr(xd1 - xd0, 0.08, 0.07, (xd0 + xd1) / 2, vy1 - 0.04, 0, ramO);
    });
    st.kvadr(xv1 - xv0 + 0.3, 0.08, 0.3, cx, 0.6, 0.0, kamen); // parapet výlohy
    // vývěsní štít s písmem
    st.kvadr(xv1 - xv0 + 0.2, 0.34, 0.05, cx, vy1 + 0.4, 0.025, ramO);
    sv.pridej(new PlaneGeometry((xv1 - xv0) * 0.55, 0.11), C('#f0d49a', 0.62), M(cx, vy1 + 0.4, 0.056));
    // pruhovaná markýza nad výlohou
    if (obchod.markyza) {
      const [ca, cb] = obchod.markyza.map((c) => C(c, 0.85));
      const sir = xv1 - xv0 + 0.25;
      const seg = Math.max(2, Math.round(sir / 0.42));
      const pruhy = (lx) => (Math.floor((lx + 20) / 0.42) % 2 ? ca : cb);
      st.pridej(new BoxGeometry(sir, 0.04, 1.0, seg, 1, 1), pruhy, new Matrix4().makeTranslation(cx, vy1 + 0.12, 0.48).multiply(new Matrix4().makeRotationX(0.36)));
      st.pridej(new BoxGeometry(sir, 0.2, 0.02, seg, 1, 1), pruhy, M(cx, vy1 + 0.12 - Math.sin(0.36) * 0.5 - 0.1, 0.48 + Math.cos(0.36) * 0.5));
    }
  } else {
    // dveře nebo průjezd do prvního prázdného sloupce, jinak místo prostředního okna
    ds = plan[0].findIndex((o, s) => s > 0 && o === null);
    brana = ds >= 0;
    if (!brana) ds = Math.floor(sloupcu / 2);
    const xd = xS(ds);
    const wd = Math.min(brana ? 1.5 : 1.0, 2 * (krok - 0.55) - 0.3);
    const vd = brana ? yG - 0.55 : yG - 0.62;
    tvar.holes.push(otvor(xd - wd / 2, 0.04, xd + wd / 2, vd, true));
    otvory.push({ x0: xd - wd / 2 - 0.18, x1: xd + wd / 2 + 0.18, y0: 0, y1: vd + 0.3 });
    vstup(st, sv, xd, wd, vd, brana, kamen, drevo, r() < 0.5);
  }

  // okna podle plánu
  for (let p = 0; p < pater; p++) {
    for (let s = 0; s < sloupcu; s++) {
      const o = plan[p][s];
      if (!o) continue;
      const x = xS(s);
      if (p === 0) {
        if (obchod || (!brana && s === ds)) continue;
        const ww = Math.min(0.8, krok * 0.58);
        const wh = Math.min(1.3, yG * 0.44);
        const y = yG * 0.5 + 0.08;
        tvar.holes.push(otvor(x - ww / 2, y - wh / 2, x + ww / 2, y + wh / 2));
        otvory.push({ x0: x - ww / 2 - 0.04, x1: x + ww / 2 + 0.04, y0: y - wh / 2 - 0.08, y1: y + wh / 2 + 0.22 });
        okna.push({ x, y, ww, wh, ...o, styl: 3, sambrana: !rustika });
      } else {
        const wh = Math.min(1.3, dyU * 0.56);
        const ww = Math.min(0.8, wh * 0.64, krok * 0.58);
        const patro = yG + dyU * (p - 1);
        const y = patro + dyU * 0.47 + 0.04;
        tvar.holes.push(otvor(x - ww / 2, y - wh / 2, x + ww / 2, y + wh / 2));
        okna.push({ x, y, ww, wh, ...o, styl: p === 1 ? styl : styl === 3 ? 3 : 0, zrcadlo: p === 1 && y - wh / 2 - patro > 0.62 });
      }
    }
  }
  // okno ve štítu (u barokního kulaté)
  if (typ !== 3) {
    const yo = h + Math.max(0.82, gh * 0.34);
    const barvaO = C(B.teplo, 0.8);
    if (typ === 2) {
      const ro = 0.32;
      tvar.holes.push(new Path().absarc(0, yo, ro, 0, TAU, false));
      sv.pridej(new CircleGeometry(ro, 20), (lx, ly) => barvaSkla(stitSviti, barvaO, lx / (2 * ro), ly / (2 * ro)), M(0, yo, -0.24));
      st.pridej(new TorusGeometry(ro + 0.05, 0.055, 6, 22), svetla, M(0, yo, 0));
      st.kvadr(0.045, 2 * ro, 0.05, 0, yo, -0.2, ram);
      st.kvadr(2 * ro, 0.045, 0.05, 0, yo, -0.2, ram);
    } else {
      tvar.holes.push(otvor(-0.25, yo - 0.38, 0.25, yo + 0.38));
      okna.push({ x: 0, y: yo, ww: 0.5, wh: 0.76, sviti: stitSviti, barva: barvaO, styl: 3 });
    }
  }

  // fasáda s otvory (boky otvorů = ostění o tón tmavší) a tělo domu
  st.pridej(new ExtrudeGeometry(tvar, { depth: 0.5, bevelEnabled: false, curveSegments: 14 }), (x, y, z) => (z > 0.01 && z < 0.49 ? osteni : barva), M(0, 0, -0.5));
  st.kvadr(W, h, 6, 0, h / 2, -3.5, barva.clone().multiplyScalar(0.8));
  for (const o of okna) okno(st, sv, { ...o, svetla, ram });

  // sokl, pásová bosáž přízemí, kordonová a hlavní římsa
  pas(st, -a, a, 0, 0.5, otvory, 0.06, kamen);
  if (rustika) {
    const n = Math.max(4, Math.round((yG - 0.62) / 0.4));
    const vb = (yG - 0.62) / n;
    for (let i = 0; i < n; i++) pas(st, -a + 0.5, a - 0.5, 0.5 + i * vb, 0.5 + (i + 1) * vb, otvory, 0.04, barva.clone().multiplyScalar(1.04), 0.045);
  }
  rimsa(st, PROFIL_KORDON, W - 0.02, 0, yG, 0, svetla);
  rimsa(st, PROFIL_HLAVNI, W + 0.06, 0, h, 0, svetla);
  // nároží: bosáž, nebo lizény s hlavicí
  if (bosaz) {
    for (let k = 0, yq = 0.5; yq < h - 0.5; k++, yq += 0.38) {
      const wq = k % 2 ? 0.3 : 0.48;
      for (const s of [-1, 1]) st.kvadr(wq, 0.33, 0.05, s * (a - wq / 2), yq + 0.165, 0.025, svetla);
    }
  } else {
    for (const s of [-1, 1]) {
      st.kvadr(0.3, h - 0.87, 0.06, s * (a - 0.17), (0.5 + h - 0.37) / 2, 0.03, svetla);
      st.kvadr(0.4, 0.14, 0.12, s * (a - 0.17), h - 0.3, 0.06, svetla);
    }
  }
  // krycí desky po obrysu štítu
  for (let i = 0; i < obrys.length; i++) {
    const p = obrys[i];
    const q = obrys[(i + 1) % obrys.length];
    if (p.y < h + 0.01 && q.y < h + 0.01) continue;
    const dx = q.x - p.x;
    const dy = q.y - p.y;
    const l = Math.hypot(dx, dy);
    if (l < 1e-3) continue;
    st.pridej(new BoxGeometry(l + 0.05, 0.1, 0.62), svetla, new Matrix4().makeTranslation((p.x + q.x) / 2 + (dy / l) * 0.03, (p.y + q.y) / 2 - (dx / l) * 0.03, -0.25).multiply(new Matrix4().makeRotationZ(Math.atan2(dy, dx))));
  }
  // ozdoby štítu: koule, jehlánky na stupních, vázička na baroku
  const koule = (x, y, rr) => {
    st.kvadr(rr * 1.4, rr * 1.4, rr * 1.4, x, y + rr * 0.7, -0.25, svetla);
    st.pridej(new SphereGeometry(rr, 10, 7), svetla, M(x, y + rr * 2.3, -0.25));
  };
  if (typ === 0) koule(0, h + gh + 0.05, 0.14);
  else if (typ === 1) {
    for (const [u, v] of [[0.74, 0.36], [0.46, 0.7], [0.2, 1]]) for (const s of [-1, 1]) st.pridej(new ConeGeometry(0.12, 0.46, 4), svetla, M(s * (a * u - 0.09), h + gh * v + 0.31, -0.25, Math.PI / 4));
  } else if (typ === 2) {
    koule(0, h + gh + 0.05, 0.15);
    st.pridej(new ConeGeometry(0.05, 0.35, 6), svetla, M(0, h + gh + 0.58, -0.25));
    for (const s of [-1, 1]) koule(s * a * 0.58, h + gh * 0.53 + 0.05, 0.09);
  } else {
    koule(0, h + gh * 0.75 + 0.05, 0.12);
    for (const s of [-1, 1]) st.pridej(new ConeGeometry(0.12, 0.46, 4), svetla, M(s * (a - 0.15), h + gh * 0.3 + 0.31, -0.25, Math.PI / 4));
  }

  // střecha z tašek: u štítových domů hřebenem kolmo do hloubky, u domu s atikou podél fasády
  const vysR = typ === 3 ? gh * 0.8 : typ === 0 ? gh - 0.08 : gh * 0.87;
  st.s([0.72, 0], () => {
    if (typ === 3) st.v(M(-W / 2 - 0.1, h, -3.5, Math.PI / 2), () => strecha(st, 3.0, vysR, W + 0.2, strechaB, r));
    else st.v(M(0, h, -0.5, Math.PI), () => strecha(st, a + 0.02, vysR, 6.1, strechaB, r));
  });
  if (kominX !== null) {
    const cihla = r() < 0.4;
    const kb = cihla ? mix('#8a4a3c', B.pulnoc, 0.3) : barva.clone().multiplyScalar(0.86);
    if (typ === 3) komin(st, kominX, h + vysR * 0.8, h + vysR + 0.55, -3.0, kb);
    else {
      const kx = kominX * 0.3;
      komin(st, kx, h + vysR * (1 - Math.abs(kx) / a) - 0.3, h + vysR + 0.55, -2.4 - r() * 2.6, kb);
    }
  }
}

export function rada(st, sv, rnd, x0, z0, dx, dz, ry, delka) {
  let u = 0;
  while (u < delka) {
    const w = 4.3 + rnd() * 2.4;
    st.v(M(x0 + dx * (u + w / 2), 0, z0 + dz * (u + w / 2), ry), () => dum(st, sv, rnd, w));
    u += w;
  }
}

// báň čtvercového půdorysu: profil [[polovina strany, y], …] zdola nahoru; hladká podél profilu, ostré nárožní hrany
function ban(profil) {
  const pos = [];
  const nor = [];
  const n = profil.length;
  const sklon = profil.map((_, i) => {
    const p = profil[Math.max(0, i - 1)];
    const q = profil[Math.min(n - 1, i + 1)];
    return (q[0] - p[0]) / (q[1] - p[1] || 1e-4);
  });
  for (let k = 0; k < 4; k++) {
    const c = Math.cos((k * Math.PI) / 2);
    const s = Math.sin((k * Math.PI) / 2);
    const P = (x, y, z) => [x * c + z * s, y, -x * s + z * c];
    const N = (i) => {
      const l = Math.hypot(sklon[i], 1);
      return P(0, -sklon[i] / l, 1 / l);
    };
    for (let i = 0; i < n - 1; i++) {
      const [s0, y0] = profil[i];
      const [s1, y1] = profil[i + 1];
      const A = P(-s0, y0, s0);
      const Bv = P(s0, y0, s0);
      const Cv = P(s1, y1, s1);
      const D = P(-s1, y1, s1);
      pos.push(...A, ...Bv, ...Cv, ...A, ...Cv, ...D);
      const n0 = N(i);
      const n1 = N(i + 1);
      nor.push(...n0, ...n0, ...n1, ...n0, ...n1, ...n1);
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new Float32BufferAttribute(nor, 3));
  return g;
}
const BAN_VELKA = [[1.66, 0], [1.6, 0.1], [1.38, 0.32], [1.16, 0.62], [1.0, 0.95], [0.96, 1.12], [1.04, 1.3], [1.12, 1.52], [1.1, 1.74], [0.96, 1.98], [0.72, 2.22], [0.46, 2.44], [0.3, 2.62], [0.27, 2.8]];
const BAN_MALA = [[0.36, 0], [0.42, 0.12], [0.4, 0.3], [0.28, 0.48], [0.12, 0.62], [0.05, 0.72]];

// malé okénko na plné stěně (líc v z = 0): sklo, rám, šambrána a parapet
function okenko(st, sv, ww, wh, barvaS, svetla, ram) {
  sv.pridej(new PlaneGeometry(ww, wh, 2, 4), (lx, ly) => barvaSkla(!!barvaS, barvaS, lx / ww, ly / wh), M(0, 0, 0.012));
  st.kvadr(0.04, wh, 0.03, 0, 0, 0.03, ram);
  st.kvadr(ww, 0.04, 0.03, 0, wh * 0.18, 0.03, ram);
  for (const s of [-1, 1]) st.kvadr(0.1, wh + 0.1, 0.06, s * (ww / 2 + 0.05), 0.05, 0.03, svetla);
  st.kvadr(ww + 0.2, 0.1, 0.06, 0, wh / 2 + 0.05, 0.03, svetla);
  st.kvadr(ww + 0.28, 0.07, 0.16, 0, -wh / 2 - 0.035, 0.08, svetla);
}

export function radnice(st, sv) {
  const kr = mix('#EFDDAE', B.modra, 0.12);
  const krS = kr.clone().lerp(C('#FFF7EC'), 0.45);
  const osteni = kr.clone().multiplyScalar(0.84);
  const ram = mix('#F6F1E7', B.modra, 0.1);
  const vez = mix('#E2CFA2', B.modra, 0.16);
  const med = mix('#4f8f7e', B.pulnoc, 0.38); // měděná báň s patinou
  const w = 21;
  const h = 8;
  // okna: dvanáct v každém patře, prostřední čtyři leží ve štítu (jeho líc je v z = 0,35)
  const fasada = new Shape();
  fasada.moveTo(-w / 2, 0);
  fasada.lineTo(w / 2, 0);
  fasada.lineTo(w / 2, h);
  fasada.lineTo(-w / 2, h);
  fasada.closePath();
  const stitR = stit(8.2, h, 5, 1);
  const okna = [];
  for (let p = 0; p < 2; p++) {
    for (let i = 0; i < 12; i++) {
      const x = -w / 2 + 1.2 + (i * (w - 2.4)) / 11;
      const stred = Math.abs(x) < 4.1;
      const ww = 0.8;
      const wh = p ? 1.6 : 1.25;
      const y = p ? 5.5 : 1.75;
      const e = stred ? 0.02 : 0; // otvor ve fasádě za štítem o kousek větší, ať se ostění nepřekrývají
      fasada.holes.push(otvor(x - ww / 2 - e, y - wh / 2 - e, x + ww / 2 + e, y + wh / 2 + e));
      if (stred) stitR.holes.push(otvor(x - ww / 2, y - wh / 2, x + ww / 2, y + wh / 2));
      okna.push({ x, y, ww, wh, z: stred ? 0.35 : 0, sviti: (i * 7 + p * 3) % 5 < 2, barva: C(B.teplo, 0.85), styl: p ? (i % 2 ? 2 : 1) : 3, zrcadlo: p === 1 });
    }
  }
  // dvě okénka ve štítu po stranách hodin
  for (const x of [-2.35, 2.35]) {
    stitR.holes.push(otvor(x - 0.25, 8.62, x + 0.25, 9.38));
    okna.push({ x, y: 9.0, ww: 0.5, wh: 0.76, z: 0.35, sviti: x > 0, barva: C(B.teplo, 0.8), styl: 3 });
  }
  st.pridej(new ExtrudeGeometry(fasada, { depth: 0.5, bevelEnabled: false }), (x, y, z) => (z > 0.01 && z < 0.49 ? osteni : kr), M(0, 0, -0.5));
  st.kvadr(w, h, 5.5, 0, h / 2, -3.25, kr.clone().multiplyScalar(0.85));
  // střední štít s hodinami (stupně štítu drží žárovky z hero3d.js)
  st.pridej(new ExtrudeGeometry(stitR, { depth: 0.7, bevelEnabled: false }), (x, y, z) => (z > 0.01 && z < 0.69 ? osteni : kr.clone().multiplyScalar(1.06)), M(0, 0, -0.35));
  for (const o of okna) st.v(M(0, 0, o.z), () => okno(st, sv, { ...o, svetla: krS, ram }));
  // krycí desky stupňů štítu
  const ob = stitR.getPoints(1);
  for (let i = 0; i < ob.length; i++) {
    const p = ob[i];
    const q = ob[(i + 1) % ob.length];
    if (p.y < h + 0.01 && q.y < h + 0.01) continue;
    const dx = q.x - p.x;
    const dy = q.y - p.y;
    const l = Math.hypot(dx, dy);
    if (l < 1e-3) continue;
    st.pridej(new BoxGeometry(l + 0.06, 0.1, 0.78), krS, new Matrix4().makeTranslation((p.x + q.x) / 2 + (dy / l) * 0.03, (p.y + q.y) / 2 - (dx / l) * 0.03, 0).multiply(new Matrix4().makeRotationZ(Math.atan2(dy, dx))));
  }
  for (const [x, y] of [[-3.6, h], [3.6, h], [-2.45, h + 1.8], [2.45, h + 1.8], [-1.35, h + 3.5], [1.35, h + 3.5]]) {
    st.kvadr(0.3, 0.2, 0.3, x, y + 0.15, 0, krS);
    st.pridej(new ConeGeometry(0.2, 1.1, 4), krS, M(x, y + 0.8, 0, Math.PI / 4));
  }
  // římsy: hlavní a kordonová přes křídla, na štítu tenčí (žárovky jsou v z = 0,5)
  rimsa(st, PROFIL_HLAVNI, w + 0.2, 0, h, 0, krS);
  rimsa(st, PROFIL_KORDON, w + 0.1, 0, 3.4, 0, krS);
  rimsa(st, PROFIL_KORDON, 8.3, 0, h, 0.35, krS);
  rimsa(st, PROFIL_KORDON, 8.3, 0, 3.4, 0.35, krS);
  // nárožní bosáž křídel
  for (let k = 0, yq = 0.3; yq < h - 0.5; k++, yq += 0.42) {
    const wq = k % 2 ? 0.36 : 0.6;
    for (const s of [-1, 1]) st.kvadr(wq, 0.36, 0.05, s * (w / 2 - wq / 2), yq + 0.18, 0.025, krS);
  }
  // atika s cimbuřím
  for (const s of [-1, 1]) st.kvadr(w / 2 - 4.2, 0.3, 0.42, s * (4.2 + (w / 2 - 4.2) / 2), h + 0.25, -0.22, kr);
  for (let x = -w / 2 + 0.4; x <= w / 2 - 0.3; x += 1.05) {
    if (Math.abs(x) < 4.2) continue;
    st.kvadr(0.6, 0.5, 0.4, x, h + 0.6, -0.2, kr);
    st.kvadr(0.7, 0.07, 0.5, x, h + 0.88, -0.2, krS);
  }
  // střecha radnice
  st.s([0.72, 0], () => st.v(M(-w / 2 + 0.1, h, -3.3, Math.PI / 2), () => strecha(st, 2.8, 2.3, w - 0.2, mix('#7d4236', B.pulnoc, 0.35), hnd(2108))));
  // hodiny
  sv.pridej(new CircleGeometry(1.08, 32), C(B.pulnoc), M(0, h + 2.55, 0.37));
  sv.pridej(new CircleGeometry(0.9, 32), C(B.mlecna, 0.95), M(0, h + 2.55, 0.39));
  st.pridej(new TorusGeometry(1.12, 0.08, 6, 32), krS, M(0, h + 2.55, 0.36));
  // hodinové značky po obvodu ciferníku (čtvrthodiny delší)
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * TAU;
    const dl = i % 3 ? 0.11 : 0.2;
    sv.pridej(new PlaneGeometry(i % 3 ? 0.04 : 0.07, dl), C(B.pulnoc), new Matrix4().makeTranslation(0, h + 2.55, 0.4).multiply(new Matrix4().makeRotationZ(a)).multiply(new Matrix4().makeTranslation(0, 0.8 - dl / 2, 0)));
  }
  sv.pridej(new PlaneGeometry(0.1, 0.72), C(B.pulnoc), new Matrix4().makeTranslation(0.13, h + 2.82, 0.41).multiply(new Matrix4().makeRotationZ(-0.45)));
  sv.pridej(new PlaneGeometry(0.13, 0.48), C(B.pulnoc), new Matrix4().makeTranslation(-0.2, h + 2.62, 0.41).multiply(new Matrix4().makeRotationZ(1.25)));
  sv.pridej(new CircleGeometry(0.07, 10), C(B.hot), M(0, h + 2.55, 0.42));

  // věž: dřík s nárožní bosáží a okénky
  const v = 6.4;
  const zv = -3.4;
  st.kvadr(3.6, v, 3.6, 0, h + v / 2, zv, vez);
  for (let k = 0, yq = h + 0.2; yq < h + v - 0.5; k++, yq += 0.44) {
    const [l1, l2] = k % 2 ? [0.62, 0.36] : [0.36, 0.62];
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) st.kvadr(l1, 0.36, l2, sx * (1.8 - l1 / 2 + 0.04), yq + 0.18, zv + sz * (1.8 - l2 / 2 + 0.04), krS);
  }
  for (let k = 0; k < 3; k++) {
    const ry = (k - 1) * (Math.PI / 2);
    for (const x of [-0.55, 0.55]) st.v(R(Math.sin(ry) * 1.8, h + 5.35, zv + Math.cos(ry) * 1.8, 0, ry, 0).multiply(M(x, 0, 0)), () => okenko(st, sv, 0.42, 0.85, k === 1 && x > 0 ? C(B.teplo, 0.7) : null, krS, ram));
  }
  // římsa a ochoz se zábradlím
  st.kvadr(3.84, 0.14, 3.84, 0, h + v - 0.12, zv, krS);
  st.kvadr(4.2, 0.3, 4.2, 0, h + v + 0.1, zv, krS);
  for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
    for (let k = 0; k < 10; k++) {
      const t = k / 10;
      const [x1, z1] = [a * 2.0, b * 2.0];
      const [x2, z2] = [-b * 2.0, a * 2.0];
      st.pridej(new CylinderGeometry(0.035, 0.045, 0.42, 6), krS, M(x1 + (x2 - x1) * t, h + v + 0.46, zv + z1 + (z2 - z1) * t));
    }
  }
  for (const s of [-1, 1]) {
    st.kvadr(4.1, 0.07, 0.09, 0, h + v + 0.68, zv + s * 2.0, krS);
    st.kvadr(0.09, 0.07, 4.1, s * 2.0, h + v + 0.68, zv, krS);
  }
  // zvonice: stěny s obloukovými otvory, žaluzie a za nimi teplé světlo
  const yb = h + v + 0.25;
  const vb = 2.35;
  for (let k = 0; k < 4; k++) {
    st.v(R(0, 0, zv, 0, (k * Math.PI) / 2, 0), () => {
      const tv = new Shape();
      tv.moveTo(-1.15, 0);
      tv.lineTo(1.15, 0);
      tv.lineTo(1.15, vb);
      tv.lineTo(-1.15, vb);
      tv.closePath();
      tv.holes.push(otvor(-0.46, 0.45, 0.46, 1.95, true));
      st.pridej(new ExtrudeGeometry(tv, { depth: 0.3, bevelEnabled: false, curveSegments: 10 }), (x, y, z) => (z > 0.01 && z < 0.29 ? osteni : vez), M(0, yb, 1.15));
      sv.pridej(new PlaneGeometry(0.92, 1.5), C(B.teplo, 0.62), M(0, yb + 1.2, 1.0));
      for (let j = 0; j < 7; j++) st.pridej(new BoxGeometry(0.92, 0.035, 0.2), mix('#5a4646', B.pulnoc, 0.3), R(0, yb + 0.56 + j * 0.19, 1.3, 0.6, 0, 0));
      st.kvadr(1.2, 0.08, 0.24, 0, yb + 0.42, 1.5, krS); // parapet
      st.kvadr(0.2, 0.26, 0.08, 0, yb + 1.98, 1.48, krS); // klenák
    });
  }
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) st.kvadr(0.44, vb, 0.44, sx * 1.3, yb + vb / 2, zv + sz * 1.3, krS);
  st.kvadr(3.25, 0.14, 3.25, 0, yb + vb + 0.07, zv, krS);
  st.kvadr(3.45, 0.1, 3.45, 0, yb + vb + 0.19, zv, krS);
  // barokní báň s lucernou, malou cibulkou, pozlacenou makovicí a praporkem
  const yB = yb + vb + 0.24;
  st.s([0.45, 0.3], () => {
    st.pridej(ban(BAN_VELKA), med, M(0, yB, zv));
    st.pridej(ban(BAN_MALA), med, M(0, yB + 3.66, zv));
  });
  st.kvadr(0.7, 0.08, 0.7, 0, yB + 2.82, zv, krS);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) st.kvadr(0.1, 0.8, 0.1, sx * 0.3, yB + 3.22, zv + sz * 0.3, krS);
  sv.pridej(new BoxGeometry(0.44, 0.66, 0.44), C(B.teplo, 0.7), M(0, yB + 3.2, zv));
  st.kvadr(0.82, 0.08, 0.82, 0, yB + 3.64, zv, krS);
  st.s([0.35, 0.55], () => st.pridej(new SphereGeometry(0.16, 12, 8), C('#e7c878'), M(0, yB + 4.52, zv)));
  st.pridej(new ConeGeometry(0.05, 0.8, 6), C('#e7c878', 0.85), M(0, yB + 5.0, zv));
  // praporek na špici
  const pr = new Shape();
  pr.moveTo(0, 0);
  pr.lineTo(1.7, 0.32);
  pr.lineTo(0, 0.68);
  pr.closePath();
  st.kvadr(0.04, 1.2, 0.04, 0, h + v + 8.6, zv, ram);
  st.pridej(new ExtrudeGeometry(pr, { depth: 0.03, bevelEnabled: false }), C(B.hot), M(0.03, h + v + 8.45, zv));
}
