// Domy kolem náměstí a radnice s věží (statická geometrie skládaná do Stavby, viz hero3d-spolecne.js).
// st = osvětlená stavba (MeshStandardMaterial, barva + drsnost/kovovost ve vrcholech: st.s([drsnost, kovovost], fn)),
// sv = svítící stavba (MeshBasicMaterial: okna, hodiny). Lokální souřadnice domu: x podél fasády, y nahoru,
// z = 0 je líc fasády, +z míří do náměstí (k divákovi).
import { BoxGeometry, CircleGeometry, ConeGeometry, CylinderGeometry, ExtrudeGeometry, IcosahedronGeometry, LatheGeometry, Matrix4, PlaneGeometry, Shape, SphereGeometry, TorusGeometry, Vector2, Vector3 } from 'three';
import { B, TAU, C, mix, M, R, tycGeo } from './hero3d-spolecne.js';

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
    s.lineTo(a * 0.92, h);
    s.quadraticCurveTo(a * 0.9, h + gh * 0.5, a * 0.5, h + gh * 0.52);
    s.lineTo(a * 0.5, h + gh * 0.7);
    s.quadraticCurveTo(a * 0.45, h + gh, 0, h + gh);
    s.quadraticCurveTo(-a * 0.45, h + gh, -a * 0.5, h + gh * 0.7);
    s.lineTo(-a * 0.5, h + gh * 0.52);
    s.quadraticCurveTo(-a * 0.9, h + gh * 0.5, -a * 0.92, h);
  } else {
    s.lineTo(a, h + gh * 0.3);
    s.lineTo(a * 0.5, h + gh * 0.3);
    s.lineTo(0, h + gh * 0.75);
    s.lineTo(-a * 0.5, h + gh * 0.3);
    s.lineTo(-a, h + gh * 0.3);
  }
  s.lineTo(-a, h);
  s.closePath();
  return s;
}
const FASADY = ['#F3E3A8', '#F6B8C8', '#BFE0C2', '#F0C9A0', '#CFD8F7', '#F4EFE6', '#E8D38A', '#F2A9C4', '#D9C7F2'];
const OKNA = ['#FFD08A', '#FFC2E2', '#FFE2B0', '#FFD08A'];

const MARKYZY = [
  [B.hot, B.mlecna],
  [B.modra, B.mlecna],
  [B.ruzova, B.hot],
];

export function dum(st, sv, rnd, w, opts = {}) {
  const h = opts.h ?? 5.6 + rnd() * 2.6;
  const gh = opts.gh ?? 2 + rnd() * 1.6;
  const typ = opts.typ ?? Math.floor(rnd() * 4);
  const barva = mix(FASADY[Math.floor(rnd() * FASADY.length)], B.modra, 0.3);
  const svetla = barva.clone().lerp(C(B.mlecna), 0.4); // římsy, šambrány a pilastry o tón světlejší než fasáda
  const strecha = mix('#7a3b4e', B.pulnoc, 0.45);
  const ram = C('#262c7c'); // příčle oken
  const hl = 6;
  const g = new ExtrudeGeometry(stit(w - 0.08, h, gh, typ), { depth: 0.5, bevelEnabled: false, curveSegments: 5 });
  st.pridej(g, barva, M(0, 0, -0.5));
  st.kvadr(w - 0.08, h, hl, 0, h / 2, -0.5 - hl / 2, barva.clone().multiplyScalar(0.8));
  // sedlová střecha s hřebenem podél fasády
  const tr = new Shape();
  tr.moveTo(0, 0);
  tr.lineTo(hl, 0);
  tr.lineTo(hl / 2, gh * 0.8);
  tr.closePath();
  st.pridej(new ExtrudeGeometry(tr, { depth: w - 0.08, bevelEnabled: false }), strecha, M(-(w - 0.08) / 2, h, -0.5, Math.PI / 2));
  st.kvadr(w + 0.06, 0.16, 0.2, 0, h, 0.02, mix(B.mlecna, B.modra, 0.25));
  // nárožní pilastry, sokl a komín
  for (const s of [-1, 1]) st.kvadr(0.26, h, 0.12, s * (w / 2 - 0.2), h / 2, 0.04, svetla);
  st.kvadr(w - 0.1, 0.5, 0.1, 0, 0.25, 0.03, barva.clone().multiplyScalar(0.7));
  if (rnd() < 0.8) st.kvadr(0.42, gh * 0.75 + 0.6, 0.42, (rnd() - 0.5) * (w - 1.4), h + gh * 0.42, -2.6, mix('#8a4a52', B.pulnoc, 0.35));
  // ozdoba na vrcholu štítu
  if (typ !== 3) st.pridej(new ConeGeometry(0.11, 0.55, 6), svetla, M(0, h + gh + 0.27, -0.25));
  // okna: šambrána (parapet + nadokenní římsa), kříž příčlí, tu a tam truhlík s květinami
  const pater = Math.max(2, Math.round(h / 2.7));
  const sloupcu = Math.max(2, Math.floor(w / 1.55));
  const dy = (h - 1.6) / pater;
  for (let p = 0; p < pater; p++) {
    const y = 1.5 + p * dy;
    if (p < pater - 1) st.kvadr(w - 0.12, 0.1, 0.16, 0, y + dy / 2 + 0.04, 0.07, svetla); // kordonová římsa mezi patry
    for (let s = 0; s < sloupcu; s++) {
      const x = ((s + 0.5) / sloupcu - 0.5) * (w - 0.9);
      if (p === 0 && rnd() < 0.55) {
        if (s === 0) {
          sv.pridej(new PlaneGeometry(w - 1.3, 1.5), C(B.teplo, 0.55 + rnd() * 0.3), M(0, 1.15, 0.03));
          // pruhovaná markýza nad výlohou
          if (rnd() < 0.65) {
            const [a, b] = MARKYZY[Math.floor(rnd() * MARKYZY.length)].map((c) => C(c, 0.85));
            const segmentu = Math.max(2, Math.round((w - 1.1) / 0.42));
            st.pridej(
              new BoxGeometry(w - 1.1, 0.05, 1.05, segmentu, 1, 1),
              (lx) => (Math.floor((lx + 20) / 0.42) % 2 ? a : b),
              new Matrix4().makeTranslation(0, 2.2, 0.46).multiply(new Matrix4().makeRotationX(0.34)),
            );
          }
        }
        continue;
      }
      const sviti = rnd() < 0.5;
      sv.pridej(new PlaneGeometry(0.52, 0.86), sviti ? C(OKNA[Math.floor(rnd() * OKNA.length)], 0.75 + rnd() * 0.25) : C('#1b2176'), M(x, y, 0.03));
      sv.pridej(new PlaneGeometry(0.045, 0.86), ram, M(x, y, 0.08));
      sv.pridej(new PlaneGeometry(0.52, 0.045), ram, M(x, y + 0.16, 0.08));
      st.kvadr(0.72, 0.07, 0.18, x, y - 0.47, 0.09, svetla);
      st.kvadr(0.66, 0.11, 0.1, x, y + 0.5, 0.06, svetla);
      if (rnd() < 0.2) {
        st.kvadr(0.6, 0.14, 0.18, x, y - 0.4, 0.2, C(B.hot, 0.72));
        for (let k = 0; k < 4; k++) st.kvadr(0.11, 0.11, 0.11, x - 0.22 + k * 0.147, y - 0.29, 0.22, k % 2 ? C(B.ruzova) : C(B.mlecna));
      }
    }
  }
  if (typ !== 3) sv.pridej(typ === 2 ? new CircleGeometry(0.32, 16) : new PlaneGeometry(0.46, 0.7), rnd() < 0.4 ? C(B.teplo, 0.8) : C('#1b2176'), M(0, h + gh * 0.32, 0.03));
}

export function rada(st, sv, rnd, x0, z0, dx, dz, ry, delka) {
  let u = 0;
  while (u < delka) {
    const w = 4.3 + rnd() * 2.4;
    st.v(M(x0 + dx * (u + w / 2), 0, z0 + dz * (u + w / 2), ry), () => dum(st, sv, rnd, w));
    u += w;
  }
}

export function radnice(st, sv) {
  const kr = mix('#F3E3A8', B.modra, 0.14);
  const tm = mix('#3a3566', B.pulnoc, 0.3);
  const w = 21;
  const h = 8;
  st.kvadr(w, h, 6, 0, h / 2, -3, kr);
  // cimbuří
  for (let x = -w / 2 + 0.4; x <= w / 2 - 0.3; x += 1.05) {
    if (Math.abs(x) < 4.2) continue;
    st.kvadr(0.6, 0.55, 0.4, x, h + 0.27, -0.2, kr);
  }
  // střední štít s hodinami
  st.pridej(new ExtrudeGeometry(stit(8.2, h, 5, 1), { depth: 0.7, bevelEnabled: false }), kr.clone().multiplyScalar(1.06), M(0, 0, -0.35));
  for (const [x, y] of [[-3.6, h], [3.6, h], [-2.45, h + 1.8], [2.45, h + 1.8], [-1.35, h + 3.5], [1.35, h + 3.5]]) {
    st.pridej(new ConeGeometry(0.2, 1.1, 4), kr, M(x, y + 0.55, 0));
  }
  st.kvadr(w + 0.2, 0.22, 0.3, 0, h, 0.05, mix(B.mlecna, B.modra, 0.2));
  st.kvadr(w + 0.2, 0.22, 0.3, 0, 3.4, 0.05, mix(B.mlecna, B.modra, 0.2));
  sv.pridej(new CircleGeometry(1.08, 24), C(B.pulnoc), M(0, h + 2.55, 0.37));
  sv.pridej(new CircleGeometry(0.9, 24), C(B.mlecna, 0.95), M(0, h + 2.55, 0.39));
  // hodinové značky po obvodu ciferníku (čtvrthodiny delší)
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * TAU;
    const dl = i % 3 ? 0.11 : 0.2;
    sv.pridej(new PlaneGeometry(i % 3 ? 0.04 : 0.07, dl), C(B.pulnoc), new Matrix4().makeTranslation(0, h + 2.55, 0.4).multiply(new Matrix4().makeRotationZ(a)).multiply(new Matrix4().makeTranslation(0, 0.8 - dl / 2, 0)));
  }
  sv.pridej(new PlaneGeometry(0.1, 0.72), C(B.pulnoc), new Matrix4().makeTranslation(0.13, h + 2.82, 0.41).multiply(new Matrix4().makeRotationZ(-0.45)));
  sv.pridej(new PlaneGeometry(0.13, 0.48), C(B.pulnoc), new Matrix4().makeTranslation(-0.2, h + 2.62, 0.41).multiply(new Matrix4().makeRotationZ(1.25)));
  sv.pridej(new CircleGeometry(0.07, 10), C(B.hot), M(0, h + 2.55, 0.42));
  // okna se šambránou
  const sv2 = mix(B.mlecna, B.modra, 0.15);
  for (let p = 0; p < 2; p++) {
    for (let i = 0; i < 12; i++) {
      const x = -w / 2 + 1.2 + (i * (w - 2.4)) / 11;
      const z = 0.42 * (Math.abs(x) < 4.1 ? 1 : 0.1);
      const vy = p ? 1.5 : 1.2;
      const y = p ? 5.5 : 1.7;
      sv.pridej(new PlaneGeometry(0.62, vy), (i * 7 + p * 3) % 5 < 2 ? C(B.teplo, 0.85) : C('#1b2176'), M(x, y, z));
      sv.pridej(new PlaneGeometry(0.05, vy), C('#262c7c'), M(x, y, z + 0.05));
      st.kvadr(0.84, 0.08, 0.2, x, y - vy / 2 - 0.05, z + 0.08, sv2);
      st.kvadr(0.78, 0.14, 0.12, x, y + vy / 2 + 0.1, z + 0.05, sv2);
    }
  }
  // věž
  const v = 6.4;
  st.kvadr(3.6, v, 3.6, 0, h + v / 2, -3.4, tm);
  st.kvadr(4.2, 0.3, 4.2, 0, h + v + 0.1, -3.4, kr);
  // ochoz se zábradlím kolem věže
  for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
    for (let k = 0; k < 10; k++) {
      const t = k / 10;
      const [x1, z1] = [a * 2.0, b * 2.0];
      const [x2, z2] = [-b * 2.0, a * 2.0];
      st.kvadr(0.06, 0.42, 0.06, x1 + (x2 - x1) * t, h + v + 0.46, -3.4 + z1 + (z2 - z1) * t, kr);
    }
  }
  for (const s of [-1, 1]) {
    st.kvadr(4.1, 0.07, 0.07, 0, h + v + 0.68, -3.4 + s * 2.0, kr);
    st.kvadr(0.07, 0.07, 4.1, s * 2.0, h + v + 0.68, -3.4, kr);
  }
  st.kvadr(2.9, 2.4, 2.9, 0, h + v + 1.4, -3.4, tm);
  for (const x of [-0.6, 0.6]) sv.pridej(new PlaneGeometry(0.5, 1.3), C(B.teplo, 0.7), M(x, h + v + 1.4, -1.93));
  for (const s of [-1, 1]) for (const z of [-0.6, 0.6]) sv.pridej(new PlaneGeometry(0.5, 1.3), C(B.teplo, 0.55), new Matrix4().makeTranslation(s * 1.47, h + v + 1.4, -3.4 + z).multiply(new Matrix4().makeRotationY((s * Math.PI) / 2)));
  st.pridej(new ConeGeometry(2.7, 4, 4), tm.clone().multiplyScalar(0.8), M(0, h + v + 4.6, -3.4, Math.PI / 4));
  st.pridej(new ConeGeometry(0.16, 2, 6), kr, M(0, h + v + 7.2, -3.4));
  st.pridej(new IcosahedronGeometry(0.2, 1), C('#e7c878'), M(0, h + v + 6.9, -3.4));
  // praporek na špici
  const pr = new Shape();
  pr.moveTo(0, 0);
  pr.lineTo(1.7, 0.32);
  pr.lineTo(0, 0.68);
  pr.closePath();
  st.kvadr(0.04, 1.2, 0.04, 0, h + v + 8.6, -3.4, kr);
  st.pridej(new ExtrudeGeometry(pr, { depth: 0.03, bevelEnabled: false }), C(B.hot), M(0.03, h + v + 8.45, -3.4));
}
