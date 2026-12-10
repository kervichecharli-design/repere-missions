/// <reference lib="webworker" />
/**
 * Maquette automatique de la ville (option « 1 ») : générée en arrière-plan à partir des tuiles
 * vectorielles OpenFreeMap (emprises et hauteurs OSM, commerces de la couche poi).
 *
 * Ce qui est réel : la forme de chaque bâtiment, sa hauteur quand OSM la connaît, l'emplacement des
 * commerces. Ce qui est interprété : pierre, fenêtres, toits à la Mansart, devantures, stores.
 * Les fenêtres ne sont PAS les vraies : aucune source ouverte ne décrit les façades.
 *
 * Messages : { type: 'cell', key, url, z, x, y, ci, cj, X0, Y0, s, skip, old } → géométrie d'une cellule (¼ × ¼ de tuile).
 */
import earcut from 'earcut';
import { VectorTile, classifyRings } from '@mapbox/vector-tile';
import { PbfReader } from 'pbf';

type Pt = [number, number]; // mètres locaux : x vers l'est, z vers le sud
const EXT = 4096;
export const CELLS = 4; // cellules par côté de tuile

/** Matériaux (index des groupes de géométrie, même ordre que dans townModel.ts). */
export const MAT = { upper: 0, shutters: 1, timber: 2, ground: 3, shop: 4, slope: 5, top: 6, awning: 7, plain: 8,
  marked: 9, asphalt: 10, cobbles: 11, paving: 12, water: 13, lamp: 14, glow: 15, lot: 16, grass: 17 } as const;
const NMAT = 18;

const BAY = 2.6;       // largeur d'une travée (m)
const STOREY = 3.0;    // hauteur d'étage (m)
const GROUND = 3.6;    // rez-de-chaussée (m)
const PUSH = 0.2;      // murs avancés : les volumes génériques de la carte restent cachés dedans
const GENERIC_ROOF = 0.7; // dalle d'ardoise générique posée au sommet (mapStyle.ts)

interface Shop { edge: number; t: number; w: number; color: number[]; awning: number[] | null }
interface Bld {
  outer: Pt[]; outerCut: boolean[]; holes: Pt[][]; holesCut: boolean[][];
  h: number; unknown: boolean; area: number; cx: number; cz: number; seed: number; shops: Shop[];
}
interface Line { pts: Pt[]; cls: string; sub: string; surface: string; bridge: boolean; tunnel: boolean }
interface Area { outer: Pt[]; outerCut: boolean[]; holes: Pt[][]; holesCut: boolean[][]; kind: string }
interface Streets { lines: Line[]; junctions: Map<string, number>; areas: Area[]; blds: Bld[]; grid: Map<string, Bld[]>; toL: (x: number, y: number) => Pt }
interface Tile { cells: Map<string, Bld[]>; streets: Streets }
interface Req { type: 'cell'; key: string; url: string; z: number; x: number; y: number; ci: number; cj: number; X0: number; Y0: number; s: number; skip: { x: number; z: number; r: number; maxArea?: number }[]; old: { x: number; z: number; r: number } }

const tiles = new Map<string, Promise<Tile>>();

// ---------- petits outils ----------
const lin = (c: number) => { const v = c / 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
const rgb = (hex: number) => [lin((hex >> 16) & 255), lin((hex >> 8) & 255), lin(hex & 255)];
function hash(a: number, b: number) {
  let h = Math.imul((a * 73856093) ^ (b * 19349663), 0x9e3779b1);
  h ^= h >>> 15; h = Math.imul(h, 0x85ebca6b); h ^= h >>> 13;
  return (h >>> 0) / 4294967296;
}
const rnd = (seed: number, k: number) => hash(Math.floor(seed * 1e6) + k * 7919, k * 104729 + 17);
function signedArea(r: Pt[]) { let a = 0; for (let i = 0; i < r.length; i++) { const p = r[i], q = r[(i + 1) % r.length]; a += p[0] * q[1] - q[0] * p[1]; } return a / 2; }
function inside(p: Pt, r: Pt[]) {
  let c = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const a = r[i], b = r[j];
    if ((a[1] > p[1]) !== (b[1] > p[1]) && p[0] < ((b[0] - a[0]) * (p[1] - a[1])) / (b[1] - a[1]) + a[0]) c = !c;
  }
  return c;
}
function segDist(p: Pt, a: Pt, b: Pt) {
  const dx = b[0] - a[0], dz = b[1] - a[1], L2 = dx * dx + dz * dz || 1e-9;
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / L2));
  return { d: Math.hypot(a[0] + t * dx - p[0], a[1] + t * dz - p[1]), t: t * Math.sqrt(L2) };
}

/** Découpe un anneau (coordonnées de tuile) au carré [0, EXT] ; marque les arêtes posées sur le bord (coupes de tuile). */
function clipRing(ring: { x: number; y: number }[]): { pts: Pt[]; cut: boolean[] } | null {
  let pts: Pt[] = ring.map((p) => [p.x, p.y]);
  if (pts.length > 1 && pts[0][0] === pts[pts.length - 1][0] && pts[0][1] === pts[pts.length - 1][1]) pts.pop();
  const planes: [number, number, number][] = [[0, 1, 0], [0, -1, EXT], [1, 1, 0], [1, -1, EXT]]; // [axe, signe, valeur]
  for (const [ax, sg, v] of planes) {
    const out: Pt[] = [];
    const inS = (p: Pt) => sg * (p[ax] - v) >= 0;
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i], b = pts[(i + 1) % pts.length];
      const ia = inS(a), ib = inS(b);
      if (ia) out.push(a);
      if (ia !== ib) {
        const t = (v - a[ax]) / (b[ax] - a[ax]);
        const q: Pt = [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])];
        q[ax] = v;
        out.push(q);
      }
    }
    pts = out;
    if (pts.length < 3) return null;
  }
  const onB = (a: Pt, b: Pt) => (a[0] === b[0] && (a[0] === 0 || a[0] === EXT)) || (a[1] === b[1] && (a[1] === 0 || a[1] === EXT));
  const cut = pts.map((a, i) => onB(a, pts[(i + 1) % pts.length]));
  return { pts, cut };
}

/** Décale chaque arête de d[i] vers l'extérieur de la matière (négatif = vers l'intérieur), sommets en onglet bornés. */
function offsetRing(r: Pt[], d: number[]): Pt[] {
  const n = r.length;
  const nor = r.map((a, i) => { const b = r[(i + 1) % n]; const dx = b[0] - a[0], dz = b[1] - a[1], L = Math.hypot(dx, dz) || 1; return [dz / L, -dx / L] as Pt; });
  const out: Pt[] = [];
  for (let i = 0; i < n; i++) {
    const j = (i - 1 + n) % n;
    const n1 = nor[j], n2 = nor[i], d1 = d[j], d2 = d[i], p = r[i];
    const det = n1[0] * n2[1] - n1[1] * n2[0];
    let q: Pt;
    if (Math.abs(det) < 0.08) q = [p[0] + n2[0] * d2, p[1] + n2[1] * d2];
    else {
      // n1·(q−p) = d1, n2·(q−p) = d2
      const ox = (d1 * n2[1] - d2 * n1[1]) / det, oz = (n1[0] * d2 - n2[0] * d1) / det;
      const m = Math.hypot(ox, oz), lim = 2.5 * Math.max(Math.abs(d1), Math.abs(d2));
      const k = m > lim ? lim / m : 1;
      q = [p[0] + ox * k, p[1] + oz * k];
    }
    out.push(q);
  }
  return out;
}

const COMMERCE = new Set(['shop', 'grocery', 'clothing_store', 'cafe', 'bar', 'restaurant', 'fast_food', 'bakery', 'ice_cream', 'beer', 'alcohol_shop',
  'pharmacy', 'bank', 'hairdresser', 'jewelry', 'books', 'florist', 'butcher', 'deli', 'gift', 'shoes', 'optician', 'music', 'art_gallery',
  'laundry', 'post', 'cinema', 'theatre', 'lodging', 'car', 'mobile_phone', 'furniture', 'hardware', 'pet', 'toys', 'stationery', 'sports', 'cosmetics', 'chocolate', 'confectionery', 'wine', 'tobacco', 'travel_agency']);
const SHOP_COLORS = [0x7c2e37, 0x2f5a47, 0x2c3e5c, 0x34343a, 0x7d9a83, 0xb88a42, 0xe6dcc6, 0xa9573f, 0x2f6470, 0x5b3b52].map(rgb);
const AWNINGS = [0xc9694e, 0x3f6e5a, 0x2f4a6b, 0xb23a3a, 0xd8b45a, 0x7c2e37, 0x46525e].map(rgb);
const STONES = [0xfaf5ea, 0xf5eedf, 0xfbf8f1, 0xf2eadb, 0xeeeae2, 0xf6ecdc, 0xf8f0e4].map(rgb); // tuffeau clair
const BRICK = rgb(0x9c6450);

async function loadTile(r: Req): Promise<Tile> {
  const res = await fetch(r.url.replace('{z}', String(r.z)).replace('{x}', String(r.x)).replace('{y}', String(r.y)));
  if (!res.ok) throw new Error('tuile ' + res.status);
  const vt = new VectorTile(new PbfReader(new Uint8Array(await res.arrayBuffer())));
  const n = 2 ** r.z;
  const toL = (px: number, py: number): Pt => [((r.x * EXT + px) / (EXT * n) - r.X0) / r.s, ((r.y * EXT + py) / (EXT * n) - r.Y0) / r.s];
  const blds: Bld[] = [];
  const L = vt.layers.building;
  for (let i = 0; L && i < L.length; i++) {
    const f = L.feature(i);
    if (f.properties.hide_3d === true) continue;
    const h = Number(f.properties.render_height ?? 5);
    const minH = Number(f.properties.render_min_height ?? 0);
    if (minH > 0.5) continue; // parties surélevées (passages, porches) : laissées à la carte
    for (const poly of classifyRings(f.loadGeometry())) {
      const o = clipRing(poly[0]);
      if (!o) continue;
      let outer = o.pts.map(([px, py]) => toL(px, py)), outerCut = o.cut;
      let area = signedArea(outer);
      if (area < 0) { outer = outer.reverse(); outerCut = reverseCut(outerCut); area = -area; }
      if (area < 6) continue;
      const holes: Pt[][] = [], holesCut: boolean[][] = [];
      for (let k = 1; k < poly.length; k++) {
        const c = clipRing(poly[k]);
        if (!c) continue;
        let hr = c.pts.map(([px, py]) => toL(px, py)), hc = c.cut;
        if (signedArea(hr) > 0) { hr = hr.reverse(); hc = reverseCut(hc); }
        if (Math.abs(signedArea(hr)) < 4) continue;
        holes.push(hr); holesCut.push(hc);
      }
      let cx = 0, cz = 0; for (const p of outer) { cx += p[0]; cz += p[1]; } cx /= outer.length; cz /= outer.length;
      if (r.skip.some((s) => Math.hypot(cx - s.x, cz - s.z) < s.r && area < (s.maxArea ?? 700))) continue; // lieux faits main
      blds.push({ outer, outerCut, holes, holesCut, h, unknown: h === 5, area, cx, cz, seed: hash(Math.round(cx * 10), Math.round(cz * 10)), shops: [] });
    }
  }
  // Commerces réels → devanture sur l'arête la plus proche.
  const P = vt.layers.poi;
  for (let i = 0; P && i < P.length; i++) {
    const f = P.feature(i);
    if (!COMMERCE.has(String(f.properties.class))) continue;
    const g = f.loadGeometry()[0]?.[0];
    if (!g || g.x < 0 || g.y < 0 || g.x > EXT || g.y > EXT) continue;
    const p = toL(g.x, g.y);
    let best: { b: Bld; e: number; t: number; d: number } | null = null;
    for (const b of blds) {
      if (Math.abs(b.cx - p[0]) > 80 || Math.abs(b.cz - p[1]) > 80) continue;
      const inB = inside(p, b.outer);
      for (let e = 0; e < b.outer.length; e++) {
        if (b.outerCut[e]) continue;
        const s = segDist(p, b.outer[e], b.outer[(e + 1) % b.outer.length]);
        const d = inB ? s.d : s.d + 3; // préférer le bâtiment qui contient le point
        if (d < (best?.d ?? (inB ? 1e9 : 7))) best = { b, e, t: s.t, d };
      }
    }
    if (!best) continue;
    const a = best.b.outer[best.e], c = best.b.outer[(best.e + 1) % best.b.outer.length];
    const len = Math.hypot(c[0] - a[0], c[1] - a[1]);
    if (len < 2.2) continue;
    const name = String(f.properties.name ?? f.properties.class);
    let hs = 0; for (let k = 0; k < name.length; k++) hs = (hs * 31 + name.charCodeAt(k)) | 0;
    const u = hash(hs, 7);
    const w = Math.min(len - 0.6, 3.2 + u * 2.6);
    best.b.shops.push({ edge: best.e, t: Math.max(0.3 + w / 2, Math.min(len - 0.3 - w / 2, best.t)), w, color: SHOP_COLORS[Math.floor(u * SHOP_COLORS.length)], awning: hash(hs, 11) < 0.55 ? AWNINGS[Math.floor(hash(hs, 13) * AWNINGS.length)] : null });
  }
  const cells = new Map<string, Bld[]>();
  const n2 = 2 ** r.z;
  for (const b of blds) {
    // cellule d'après le centre, en coordonnées de tuile
    const tx = ((b.cx * r.s + r.X0) * n2 - r.x) * CELLS, ty = ((b.cz * r.s + r.Y0) * n2 - r.y) * CELLS;
    const k = `${Math.max(0, Math.min(CELLS - 1, Math.floor(tx)))},${Math.max(0, Math.min(CELLS - 1, Math.floor(ty)))}`;
    (cells.get(k) ?? cells.set(k, []).get(k)!).push(b);
  }
  return { cells, streets: readStreets(vt, toL, blds, r) };
}
function reverseCut(c: boolean[]) {
  // arête i = (p_i, p_i+1) ; après inversion, l'arête (q_j, q_j+1) correspond à l'ancienne (p_{n−2−j}, p_{n−1−j})
  const n = c.length; return c.map((_, j) => c[(2 * n - 2 - j) % n]);
}

// ---------- géométrie ----------
class Buf { p: number[] = []; n: number[] = []; u: number[] = []; c: number[] = []; i: number[] = []; }
let B: Buf[] = [];
type V3 = [number, number, number];
function quad(m: number, a: V3, b: V3, c: V3, d: V3, uv: [number, number][], col: number[]) {
  const e1 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], e2 = [d[0] - a[0], d[1] - a[1], d[2] - a[2]];
  let nx = e1[1] * e2[2] - e1[2] * e2[1], ny = e1[2] * e2[0] - e1[0] * e2[2], nz = e1[0] * e2[1] - e1[1] * e2[0];
  const L = Math.hypot(nx, ny, nz); if (L < 1e-9) return; nx /= L; ny /= L; nz /= L;
  const o = B[m], base = o.p.length / 3;
  for (const [k, v] of [a, b, c, d].entries()) { o.p.push(v[0], v[1], v[2]); o.n.push(nx, ny, nz); o.u.push(uv[k][0], uv[k][1]); o.c.push(col[0], col[1], col[2]); }
  o.i.push(base, base + 1, base + 2, base, base + 2, base + 3);
}
/** Dalle horizontale (avec trous) à la hauteur y ; triangles tournés vers le haut. */
function cap(m: number, outer: Pt[], holes: Pt[][], y: number, col: number[], uvScale: number) {
  const flat: number[] = [], hi: number[] = [];
  for (const p of outer) flat.push(p[0], p[1]);
  for (const h of holes) { hi.push(flat.length / 2); for (const p of h) flat.push(p[0], p[1]); }
  const tri = earcut(flat, hi.length ? hi : undefined, 2);
  const o = B[m], base = o.p.length / 3;
  for (let k = 0; k < flat.length; k += 2) { o.p.push(flat[k], y, flat[k + 1]); o.n.push(0, 1, 0); o.u.push(flat[k] / uvScale, flat[k + 1] / uvScale); o.c.push(col[0], col[1], col[2]); }
  for (let k = 0; k < tri.length; k += 3) {
    const [i0, i1, i2] = [tri[k], tri[k + 1], tri[k + 2]];
    // normale vers le haut : (p1−p0)×(p2−p0) en y > 0
    const cr = (flat[i1 * 2 + 1] - flat[i0 * 2 + 1]) * (flat[i2 * 2] - flat[i0 * 2]) - (flat[i1 * 2] - flat[i0 * 2]) * (flat[i2 * 2 + 1] - flat[i0 * 2 + 1]);
    if (cr >= 0) o.i.push(base + i0, base + i1, base + i2); else o.i.push(base + i0, base + i2, base + i1);
  }
}
function box(m: number, x: number, z: number, wx: number, wz: number, y0: number, y1: number, col: number[]) {
  const P: Pt[] = [[x - wx, z - wz], [x + wx, z - wz], [x + wx, z + wz], [x - wx, z + wz]];
  for (let i = 0; i < 4; i++) {
    const p0 = P[i], p1 = P[(i + 1) % 4];
    quad(m, [p1[0], y0, p1[1]], [p0[0], y0, p0[1]], [p0[0], y1, p0[1]], [p1[0], y1, p1[1]], [[0, 0], [1, 0], [1, 1], [0, 1]], col);
  }
  cap(m, P, [], y1, col, 1);
}

/** Murs d'un anneau. Vu de l'extérieur, la gauche est p1 et la droite p0. */
function walls(ring: Pt[], cut: boolean[], E: number, G: number, upperMat: number, col: number[], shops: Shop[], seed: number, orig: Pt[]) {
  const nUp = Math.max(0, Math.round((E - G) / STOREY));
  const sh = nUp ? (E - G) / nUp : 1;
  for (let e = 0; e < ring.length; e++) {
    if (cut[e]) continue;
    const p0 = ring[e], p1 = ring[(e + 1) % ring.length];
    const L = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]);
    if (L < 0.05) continue;
    const nb = Math.max(1, Math.round(L / BAY));
    const plain = L < 1.6;
    const u0 = Math.floor(rnd(seed, e) * 4) / 4;
    const span = plain ? 0 : nb / 4;
    const U = (t: number) => (plain ? 0.008 : u0 + (span * t) / L); // t mesuré depuis p1 (gauche)
    const at = (t: number, y: number): V3 => { const k = t / L; return [p1[0] + (p0[0] - p1[0]) * k, y, p1[1] + (p0[1] - p1[1]) * k]; };
    // étages
    if (E > G + 0.01) {
      const windows = nUp > 0 && sh >= 2.6; // sinon simple bandeau de pierre (attique, appentis)
      const v1 = windows ? (E - G) / (2 * sh) : 0.02;
      const m = windows ? upperMat : MAT.upper;
      const uu = windows ? U : () => 0.008;
      quad(m, at(0, G), at(L, G), at(L, E), at(0, E), [[uu(0), 0], [uu(L), 0], [uu(L), v1], [uu(0), v1]], col);
    }
    // rez-de-chaussée : devantures sur les commerces de cette arête, pierre ailleurs
    const mine = shops.filter((s) => s.edge === e && orig).map((s) => {
      // t de la boutique est mesuré depuis orig[e] (= p0 ici) ; ici t part de p1
      const Lo = Math.hypot(orig[(e + 1) % orig.length][0] - orig[e][0], orig[(e + 1) % orig.length][1] - orig[e][1]) || L;
      const c = L - (s.t / Lo) * L;
      return { a: Math.max(0, c - s.w / 2), b: Math.min(L, c + s.w / 2), s };
    }).sort((x, y) => x.a - y.a);
    let t = 0;
    const g1 = Math.min(G, E);
    const groundPiece = (a: number, b: number) => { if (b - a > 0.02) quad(MAT.ground, at(a, 0), at(b, 0), at(b, g1), at(a, g1), [[U(a), 0], [U(b), 0], [U(b), 1], [U(a), 1]], col); };
    for (const m of mine) {
      if (m.a < t) continue;
      groundPiece(t, m.a);
      quad(MAT.shop, at(m.a, 0), at(m.b, 0), at(m.b, g1), at(m.a, g1), [[0, 0], [1, 0], [1, 1], [0, 1]], m.s.color);
      if (m.s.awning) awning(p0, p1, L, m.a + 0.12, m.b - 0.12, g1, m.s.awning);
      t = m.b;
    }
    groundPiece(t, L);
  }
}
function awning(p0: Pt, p1: Pt, L: number, a: number, b: number, G: number, col: number[]) {
  const dx = (p0[0] - p1[0]) / L, dz = (p0[1] - p1[1]) / L; // de gauche à droite
  const nx = -dz, nz = dx; // vers l'extérieur (gauche→droite vue de dehors : normale = (−dz, dx))
  const P = (t: number, out: number, y: number): V3 => [p1[0] + dx * t + nx * out, y, p1[1] + dz * t + nz * out];
  const yTop = G - 0.3, yLow = G - 0.95, depth = 1.15;
  const ua = a / 0.5, ub = b / 0.5; // rayures de 25 cm
  quad(MAT.awning, P(a, depth, yLow), P(b, depth, yLow), P(b, 0.03, yTop), P(a, 0.03, yTop), [[ua, 0], [ub, 0], [ub, 1], [ua, 1]], col);
  quad(MAT.awning, P(a, depth, yLow - 0.24), P(b, depth, yLow - 0.24), P(b, depth, yLow), P(a, depth, yLow), [[ua, 0], [ub, 0], [ub, 1], [ua, 1]], col);
}

function building(b: Bld, old: Req['old']) {
  const s = b.seed;
  const genericTop = Math.max(3, b.h) + GENERIC_ROOF;
  let E: number, flat = false;
  if (b.unknown) {
    if (b.area < 35) { E = genericTop + 0.15; flat = true; }
    else {
      const r = rnd(s, 1);
      const floors = b.area < 120 ? 2 + Math.floor(r * 2) : b.area < 400 ? 3 + Math.floor(r * 2) : b.area < 1500 ? 3 + Math.floor(r * 3) : 2;
      if (b.area >= 1500) flat = true;
      E = GROUND + (floors - 1) * STOREY;
    }
  } else E = genericTop + 0.15;
  if (b.holes.length) flat = true;
  const G = E > GROUND + 0.5 ? GROUND : E;
  const isOld = Math.hypot(b.cx - old.x, b.cz - old.z) < old.r;
  const r2 = rnd(s, 2);
  const upperMat = isOld && E < 14 && b.area < 260 && r2 < 0.3 ? MAT.timber : r2 > 0.62 ? MAT.shutters : MAT.upper;
  const col = upperMat === MAT.timber ? rgb(0xfbf6ec) : STONES[Math.floor(rnd(s, 3) * STONES.length)];
  // murs avancés (sauf sur les coupes de tuile)
  const ring = offsetRing(b.outer, b.outerCut.map((c) => (c ? 0 : PUSH)));
  walls(ring, b.outerCut, E, G, upperMat, col, b.shops, s, b.outer);
  const holes = b.holes.map((h, k) => offsetRing(h, b.holesCut[k].map((c) => (c ? 0 : PUSH))));
  holes.forEach((h, k) => walls(h, b.holesCut[k], E, G, upperMat, col, [], s + k, h));
  const slate = r2 > 0.5 ? [1, 1, 1] : [0.9, 0.93, 0.97]; // teinte de l’ardoise dans la texture
  if (flat) {
    cap(MAT.top, ring, holes, E, slate, 4);
    return;
  }
  // toit à la Mansart : brisis incliné sur chaque arête, terrasson au sommet
  const D = Math.min(1.25, 0.16 * Math.sqrt(b.area));
  const R = D * (1.6 + rnd(s, 4) * 0.5);
  const top = offsetRing(ring, b.outerCut.map((c) => (c ? 0 : -D)));
  for (let e = 0; e < ring.length; e++) {
    if (b.outerCut[e]) continue;
    const p0 = ring[e], p1 = ring[(e + 1) % ring.length], q0 = top[e], q1 = top[(e + 1) % ring.length];
    const L = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]);
    if (L < 0.05) continue;
    const nb = Math.max(1, Math.round(L / BAY)), span = L < 1.6 ? 0 : nb / 4;
    const u0 = Math.floor(rnd(s, e + 50) * 2) / 2;
    const dx = (p0[0] - p1[0]) / L, dz = (p0[1] - p1[1]) / L;
    const U = (q: Pt) => u0 + (span * ((q[0] - p1[0]) * dx + (q[1] - p1[1]) * dz)) / L;
    quad(MAT.slope, [p1[0], E, p1[1]], [p0[0], E, p0[1]], [q0[0], E + R, q0[1]], [q1[0], E + R, q1[1]], [[U(p1), 0], [U(p0), 0], [U(q0), 1], [U(q1), 1]], slate);
  }
  cap(MAT.top, top, [], E + R, slate, 4);
  // cheminées
  if (b.area > 45) {
    const nC = b.area > 220 ? 2 : 1;
    for (let k = 0; k < nC; k++) {
      const a = top[Math.floor(rnd(s, 20 + k) * top.length)];
      const c: Pt = [a[0] * 0.6 + b.cx * 0.4, a[1] * 0.6 + b.cz * 0.4];
      if (!inside(c, top)) continue;
      box(MAT.plain, c[0], c[1], 0.38, 0.26, E + R - 0.2, E + R + 0.9, rnd(s, 30 + k) < 0.35 ? BRICK : col);
    }
  }
}

function pack() {
  let nv = 0, ni = 0; for (const o of B) { nv += o.p.length / 3; ni += o.i.length; }
  const pos = new Float32Array(nv * 3), nor = new Int8Array(nv * 3), uv = new Float32Array(nv * 2), col = new Uint8Array(nv * 3);
  const idx = nv > 65535 ? new Uint32Array(ni) : new Uint16Array(ni);
  const groups: { start: number; count: number; mat: number }[] = [];
  let v = 0, k = 0;
  let minX = 1e9, minY = 1e9, minZ = 1e9, maxX = -1e9, maxY = -1e9, maxZ = -1e9;
  B.forEach((o, m) => {
    const n = o.p.length / 3;
    for (let j = 0; j < n * 3; j++) { pos[v * 3 + j] = o.p[j]; nor[v * 3 + j] = Math.round(o.n[j] * 127); col[v * 3 + j] = Math.round(Math.min(1, o.c[j]) * 255); }
    for (let j = 0; j < n; j++) {
      const x = o.p[j * 3], y = o.p[j * 3 + 1], z = o.p[j * 3 + 2];
      if (x < minX) minX = x; if (x > maxX) maxX = x; if (y < minY) minY = y; if (y > maxY) maxY = y; if (z < minZ) minZ = z; if (z > maxZ) maxZ = z;
    }
    uv.set(o.u, v * 2);
    if (o.i.length) groups.push({ start: k, count: o.i.length, mat: m });
    for (const i of o.i) idx[k++] = i + v;
    v += n;
  });
  return { pos, nor, uv, col, idx, groups, box: [minX, minY, minZ, maxX, maxY, maxZ] };
}

// ======================= Rues, arbres, réverbères, Loire =======================
/** Largeur de chaussée (m) par classe ; null = pas de chaussée dessinée. */
const ROAD_W: Record<string, number> = { motorway: 14, trunk: 12, primary: 11, secondary: 9, tertiary: 8, minor: 6, service: 3.6, pedestrian: 5, footway: 2.2, cycleway: 2.2, path: 1.6 };
const WALK_W: Record<string, number> = { primary: 2.6, secondary: 2.3, tertiary: 2.0, minor: 1.6 }; // trottoirs (inventés : absents des données)
const CURB = 0.12;
const keyOf = (x: number, y: number) => x + ',' + y;
function roadClass(l: { cls: string; sub: string }) { return l.cls === 'path' ? l.sub : l.cls; }

function clipLine(pts: { x: number; y: number }[]): { x: number; y: number }[][] {
  const out: { x: number; y: number }[][] = []; let cur: { x: number; y: number }[] = [];
  const ins = (p: { x: number; y: number }) => p.x >= 0 && p.x <= EXT && p.y >= 0 && p.y <= EXT;
  for (let i = 0; i + 1 < pts.length; i++) {
    let a = pts[i], b = pts[i + 1];
    // Liang–Barsky
    let t0 = 0, t1 = 1; const dx = b.x - a.x, dy = b.y - a.y;
    const tests: [number, number][] = [[-dx, a.x], [dx, EXT - a.x], [-dy, a.y], [dy, EXT - a.y]];
    let ok = true;
    for (const [p, q] of tests) {
      if (p === 0) { if (q < 0) { ok = false; break; } continue; }
      const t = q / p; if (p < 0) { if (t > t1) { ok = false; break; } if (t > t0) t0 = t; } else { if (t < t0) { ok = false; break; } if (t < t1) t1 = t; }
    }
    if (!ok) { if (cur.length > 1) out.push(cur); cur = []; continue; }
    const A = { x: a.x + dx * t0, y: a.y + dy * t0 }, Bp = { x: a.x + dx * t1, y: a.y + dy * t1 };
    if (!cur.length || t0 > 0) { if (cur.length > 1) out.push(cur); cur = [A]; }
    cur.push(Bp);
    if (t1 < 1) { out.push(cur); cur = []; }
    void ins; a = b;
  }
  if (cur.length > 1) out.push(cur);
  return out;
}

function readStreets(vt: VectorTile, toL: (x: number, y: number) => Pt, blds: Bld[], r: Req): Streets {
  const lines: Line[] = [], areas: Area[] = [];
  const count = new Map<string, number>();
  const T = vt.layers.transportation;
  for (let i = 0; T && i < T.length; i++) {
    const f = T.feature(i), pr = f.properties;
    const cls = String(pr.class ?? ''), sub = String(pr.subclass ?? ''), brunnel = String(pr.brunnel ?? '');
    if (f.type === 3) {
      const kind = cls === 'bridge' ? 'bridge' : cls === 'path' && sub === 'pedestrian' ? 'pedestrian' : cls === 'path' && sub === 'platform' ? 'platform' : '';
      if (kind && brunnel !== 'tunnel') pushAreas(areas, f.loadGeometry(), toL, kind);
      continue;
    }
    if (f.type !== 2 || brunnel === 'tunnel' || Number(pr.level ?? 0) < 0) continue;
    const rc = roadClass({ cls, sub });
    if (!(rc in ROAD_W) && !(cls === 'transit' && sub === 'tram') && cls !== 'rail') continue;
    for (const raw of f.loadGeometry()) {
      for (const part of clipLine(raw)) {
        for (const p of part) { const k = keyOf(Math.round(p.x), Math.round(p.y)); count.set(k, (count.get(k) ?? 0) + 1); }
        lines.push({ pts: part.map((p) => toL(p.x, p.y)), cls, sub, surface: String(pr.surface ?? ''), bridge: brunnel === 'bridge', tunnel: false });
        (lines[lines.length - 1] as Line & { raw?: { x: number; y: number }[] }).raw = part;
      }
    }
  }
  // Carrefours : sommets partagés par au moins deux tronçons de chaussée → rayon = plus large demi-chaussée + trottoir.
  const junctions = new Map<string, number>();
  for (const l of lines as (Line & { raw: { x: number; y: number }[] })[]) {
    const rc = roadClass(l); if (!(rc in WALK_W) && rc !== 'service' && rc !== 'pedestrian') continue;
    const rad = (ROAD_W[rc] ?? 4) / 2 + (WALK_W[rc] ?? 0.8) + 0.4;
    for (const p of l.raw) { const k = keyOf(Math.round(p.x), Math.round(p.y)); if ((count.get(k) ?? 0) >= 2) junctions.set(k, Math.max(junctions.get(k) ?? 0, rad)); }
  }
  const W = vt.layers.water;
  for (let i = 0; W && i < W.length; i++) {
    const f = W.feature(i); const c = String(f.properties.class);
    if (f.type === 3 && (c === 'river' || c === 'lake' || c === 'pond')) pushAreas(areas, f.loadGeometry(), toL, c === 'river' ? 'river' : 'pond');
  }
  const LC = vt.layers.landcover;
  for (let i = 0; LC && i < LC.length; i++) {
    const f = LC.feature(i); const sc = String(f.properties.subclass ?? f.properties.class);
    const kind = ['wood', 'forest'].includes(sc) ? 'wood' : ['park', 'village_green', 'garden', 'grass', 'recreation_ground'].includes(sc) ? 'green' : '';
    if (f.type === 3 && kind) pushAreas(areas, f.loadGeometry(), toL, kind);
  }
  const PK = vt.layers.park;
  for (let i = 0; PK && i < PK.length; i++) { const f = PK.feature(i); if (f.type === 3 && String(f.properties.class) === 'park') pushAreas(areas, f.loadGeometry(), toL, 'green'); }
  // grille des bâtiments (tests « dans un bâtiment » des arbres et réverbères)
  const grid = new Map<string, Bld[]>();
  for (const b of blds) {
    let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
    for (const p of b.outer) { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); z0 = Math.min(z0, p[1]); z1 = Math.max(z1, p[1]); }
    for (let gx = Math.floor(x0 / 25); gx <= Math.floor(x1 / 25); gx++) for (let gz = Math.floor(z0 / 25); gz <= Math.floor(z1 / 25); gz++) {
      const k = gx + ',' + gz; (grid.get(k) ?? grid.set(k, []).get(k)!).push(b);
    }
  }
  void r;
  // carrefours en mètres locaux
  const jm = new Map<string, number>();
  for (const [k, rad] of junctions) { const [x, y] = k.split(',').map(Number); const p = toL(x, y); jm.set(p[0].toFixed(2) + ',' + p[1].toFixed(2), rad); }
  return { lines, junctions: jm, areas, blds, grid, toL };
}
function pushAreas(areas: Area[], rings: { x: number; y: number }[][], toL: (x: number, y: number) => Pt, kind: string) {
  for (const poly of classifyRings(rings as Parameters<typeof classifyRings>[0])) {
    const o = clipRing(poly[0]); if (!o) continue;
    let outer = o.pts.map(([x, y]) => toL(x, y)), outerCut = o.cut;
    if (signedArea(outer) < 0) { outer = outer.reverse(); outerCut = reverseCut(outerCut); }
    const holes: Pt[][] = [], holesCut: boolean[][] = [];
    for (let k = 1; k < poly.length; k++) {
      const c = clipRing(poly[k]); if (!c) continue;
      let h = c.pts.map(([x, y]) => toL(x, y)), hc = c.cut;
      if (signedArea(h) > 0) { h = h.reverse(); hc = reverseCut(hc); }
      holes.push(h); holesCut.push(hc);
    }
    areas.push({ outer, outerCut, holes, holesCut, kind });
  }
}

/** Filtre de cellule : seules les pièces dont le centre tombe dans la cellule sont émises (rues continues entre cellules). */
let CELL: { x0: number; x1: number; z0: number; z1: number } | null = null;
const inCell = (x: number, z: number) => !CELL || (x >= CELL.x0 && x < CELL.x1 && z >= CELL.z0 && z < CELL.z1);
function insideBld(S: Streets, p: Pt, margin: number) {
  const list = S.grid.get(Math.floor(p[0] / 25) + ',' + Math.floor(p[1] / 25)); if (!list) return false;
  for (const b of list) {
    if (inside(p, b.outer)) return true;
    if (margin > 0) for (let e = 0; e < b.outer.length; e++) if (segDist(p, b.outer[e], b.outer[(e + 1) % b.outer.length]).d < margin) return true;
  }
  return false;
}
/** Quad horizontal orienté vers le haut. */
function flat(m: number, a: V3, b: V3, c: V3, d: V3, uv: [number, number][], col: number[]) {
  const cx = (a[0] + b[0] + c[0] + d[0]) / 4, cz = (a[2] + b[2] + c[2] + d[2]) / 4;
  if (!inCell(cx, cz)) return;
  const ny = (b[2] - a[2]) * (d[0] - a[0]) - (b[0] - a[0]) * (d[2] - a[2]);
  if (ny >= 0) quad(m, a, b, c, d, uv, col); else quad(m, a, d, c, b, [uv[0], uv[3], uv[2], uv[1]], col);
}
function wallQ(m: number, a: V3, b: V3, c: V3, d: V3, uv: [number, number][], col: number[]) {
  if (!inCell((a[0] + b[0]) / 2, (a[2] + b[2]) / 2)) return;
  quad(m, a, b, c, d, uv, col);
}
function tri(m: number, a: V3, b: V3, c: V3, col: number[]) {
  const e1 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], e2 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
  let nx = e1[1] * e2[2] - e1[2] * e2[1], ny = e1[2] * e2[0] - e1[0] * e2[2], nz = e1[0] * e2[1] - e1[1] * e2[0];
  const L = Math.hypot(nx, ny, nz); if (L < 1e-12) return; nx /= L; ny /= L; nz /= L;
  const o = B[m], base = o.p.length / 3;
  for (const v of [a, b, c]) { o.p.push(v[0], v[1], v[2]); o.n.push(nx, ny, nz); o.u.push(0, 0); o.c.push(col[0], col[1], col[2]); }
  o.i.push(base, base + 1, base + 2);
}

/** Décalages (miter) d'une polyligne : pour chaque sommet, normale gauche mise à l'échelle. */
function normals(pts: Pt[]): Pt[] {
  const n = pts.length; const out: Pt[] = [];
  for (let i = 0; i < n; i++) {
    const a = pts[Math.max(0, i - 1)], b = pts[i], c = pts[Math.min(n - 1, i + 1)];
    const d1 = norm2([b[0] - a[0], b[1] - a[1]]), d2 = norm2([c[0] - b[0], c[1] - b[1]]);
    const l1: Pt = i === 0 ? [d2[1], -d2[0]] : [d1[1], -d1[0]], l2: Pt = i === n - 1 ? l1 : [d2[1], -d2[0]];
    let m: Pt = [l1[0] + l2[0], l1[1] + l2[1]]; const ml = Math.hypot(m[0], m[1]) || 1; m = [m[0] / ml, m[1] / ml];
    const cos = Math.max(0.5, m[0] * l1[0] + m[1] * l1[1]);
    out.push([m[0] / cos, m[1] / cos]);
  }
  return out;
}
function norm2(v: Pt): Pt { const l = Math.hypot(v[0], v[1]) || 1; return [v[0] / l, v[1] / l]; }
function cumLen(pts: Pt[]) { const c = [0]; for (let i = 1; i < pts.length; i++) c.push(c[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1])); return c; }
/** Morceau de polyligne entre les abscisses s0 et s1. */
function sub(pts: Pt[], cum: number[], s0: number, s1: number): Pt[] {
  const at = (s: number): Pt => { let i = 1; while (i < cum.length - 1 && cum[i] < s) i++; const t = (s - cum[i - 1]) / ((cum[i] - cum[i - 1]) || 1); return [pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * t, pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * t]; };
  const out: Pt[] = [at(s0)];
  for (let i = 0; i < pts.length; i++) if (cum[i] > s0 && cum[i] < s1) out.push(pts[i]);
  out.push(at(s1));
  return out;
}
/** Ruban entre les décalages a < b (vers la gauche du sens de tracé), à la hauteur y. uvMode : 'world' (m/échelle) ou 'across' (u 0→1 en travers). */
function ribbon(m: number, pts: Pt[], a: number, b: number, y: number, col: number[], uvMode: 'world' | 'across', scale: number) {
  if (pts.length < 2) return;
  const N = normals(pts), cum = cumLen(pts);
  for (let i = 0; i + 1 < pts.length; i++) {
    const p = pts[i], q = pts[i + 1], np = N[i], nq = N[i + 1];
    const A: V3 = [p[0] + np[0] * a, y, p[1] + np[1] * a], Bq: V3 = [q[0] + nq[0] * a, y, q[1] + nq[1] * a];
    const C: V3 = [q[0] + nq[0] * b, y, q[1] + nq[1] * b], D: V3 = [p[0] + np[0] * b, y, p[1] + np[1] * b];
    const uv: [number, number][] = uvMode === 'across'
      ? [[0, cum[i] / scale], [0, cum[i + 1] / scale], [1, cum[i + 1] / scale], [1, cum[i] / scale]]
      : [[A[0] / scale, A[2] / scale], [Bq[0] / scale, Bq[2] / scale], [C[0] / scale, C[2] / scale], [D[0] / scale, D[2] / scale]];
    flat(m, A, Bq, C, D, uv, col);
  }
}
/** Bordure : face verticale le long du décalage `off`, tournée vers `face` (+1 gauche, −1 droite). */
function curb(pts: Pt[], off: number, face: number, y0: number, y1: number, col: number[]) {
  const N = normals(pts);
  for (let i = 0; i + 1 < pts.length; i++) {
    const p = pts[i], q = pts[i + 1];
    const P: Pt = [p[0] + N[i][0] * off, p[1] + N[i][1] * off], Q: Pt = [q[0] + N[i + 1][0] * off, q[1] + N[i + 1][1] * off];
    // vu depuis le côté « face », la gauche du mur doit être… on oriente par la normale calculée dans quad
    const [l, rr] = face > 0 ? [Q, P] : [P, Q];
    wallQ(MAT.plain, [l[0], y0, l[1]], [rr[0], y0, rr[1]], [rr[0], y1, rr[1]], [l[0], y1, l[1]], [[0, 0], [1, 0], [1, 1], [0, 1]], col);
  }
}
function polyIn(p: Pt, a: Area) { if (!inside(p, a.outer)) return false; for (const h of a.holes) if (inside(p, h)) return false; return true; }

const C_ASPH = [1, 1, 1], C_CURB = rgb(0xb9b4ab), C_WHITE = rgb(0xf2f0ea), C_RAIL = rgb(0x8d9298), C_QUAY = rgb(0xd9cfbd), C_TRUNK = rgb(0x6b5646), C_POLE = rgb(0x3a3e44), C_BRIDGE = rgb(0xe0d6c4);
const LEAVES = [0x6f9a57, 0x7ea862, 0x5f8a4e, 0x88ad5f, 0x6b9460].map(rgb);

function tree(x: number, z: number, s: number, seed: number) {
  if (!inCell(x, z)) return;
  const h = 3.2 * s, r = (1.9 + rnd(seed, 1) * 0.8) * s;
  // tronc (prisme à 4 pans)
  const t = 0.16 * s;
  for (let k = 0; k < 4; k++) {
    const a0 = (k / 4) * Math.PI * 2, a1 = ((k + 1) / 4) * Math.PI * 2;
    const p0: Pt = [x + Math.cos(a0) * t, z + Math.sin(a0) * t], p1: Pt = [x + Math.cos(a1) * t, z + Math.sin(a1) * t];
    quad(MAT.plain, [p1[0], 0, p1[1]], [p0[0], 0, p0[1]], [p0[0], h, p0[1]], [p1[0], h, p1[1]], [[0, 0], [1, 0], [1, 1], [0, 1]], C_TRUNK);
  }
  // houppier : icosaèdre aplati, teinte variée
  const col = LEAVES[Math.floor(rnd(seed, 2) * LEAVES.length)];
  const cy = h + r * 0.75;
  const ph = (1 + Math.sqrt(5)) / 2;
  const V: V3[] = [[-1, ph, 0], [1, ph, 0], [-1, -ph, 0], [1, -ph, 0], [0, -1, ph], [0, 1, ph], [0, -1, -ph], [0, 1, -ph], [ph, 0, -1], [ph, 0, 1], [-ph, 0, -1], [-ph, 0, 1]]
    .map(([a, b, c]) => { const l = Math.hypot(a, b, c); const j = 0.88 + rnd(seed, a * 7 + b * 13 + c * 17 + 40) * 0.24; return [x + (a / l) * r * j, cy + (b / l) * r * 0.82 * j, z + (c / l) * r * j] as V3; });
  const F = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]];
  for (const [a, b, c] of F) tri(MAT.plain, V[a], V[b], V[c], col);
}
function lamp(x: number, z: number) {
  if (!inCell(x, z)) return;
  box(MAT.plain, x, z, 0.06, 0.06, 0, 4.3, C_POLE);
  box(MAT.lamp, x, z, 0.16, 0.16, 4.3, 4.7, [1, 1, 1]);
  const g = 3.2;
  quad(MAT.glow, [x - g, 0.16, z + g], [x + g, 0.16, z + g], [x + g, 0.16, z - g], [x - g, 0.16, z - g], [[0, 0], [1, 0], [1, 1], [0, 1]], [1, 1, 1]);
}

function streets(S: Streets, old: Req['old']) {
  const jlist = [...S.junctions].map(([k, rad]) => { const [x, z] = k.split(',').map(Number); return { x, z, rad }; });
  const isOld = (p: Pt) => Math.hypot(p[0] - old.x, p[1] - old.z) < old.r * 1.6;
  // 0) Sol de la cellule (cours, arrière-cours, terrains) : dessiné en premier, sans écrire la profondeur,
  //    pour que l'eau en contrebas et tout le reste passent devant.
  if (CELL) {
    const c = CELL, k = 4;
    quad(MAT.lot, [c.x0, 0, c.z1], [c.x1, 0, c.z1], [c.x1, 0, c.z0], [c.x0, 0, c.z0], [[c.x0 / k, c.z1 / k], [c.x1 / k, c.z1 / k], [c.x1 / k, c.z0 / k], [c.x0 / k, c.z0 / k]], C_ASPH);
  }
  for (const a of S.areas) if (a.kind === 'green' || a.kind === 'wood') capCell(MAT.grass, a.outer, a.holes, 0.006, a.kind === 'wood' ? [0.82, 0.9, 0.8] : C_ASPH, 5);
  // 1) Surfaces : places piétonnes, quais de tram, eau, ponts
  for (const a of S.areas) {
    if (a.kind === 'pedestrian') {
      const m = isOld(a.outer[0]) ? MAT.cobbles : MAT.paving;
      capCell(m, a.outer, a.holes, 0.02, C_ASPH, m === MAT.cobbles ? 2 : 3);
    } else if (a.kind === 'platform') {
      capCell(MAT.paving, a.outer, a.holes, 0.28, C_ASPH, 3);
      ringWalls(a.outer, a.outerCut, 0, 0.28, C_CURB, false);
    } else if (a.kind === 'river' || a.kind === 'pond') {
      const depth = a.kind === 'river' ? 1.7 : 0.35;
      capCell(MAT.water, a.outer, a.holes, -depth, C_ASPH, 24);
      // quais : murs de pierre tournés vers l'eau (la matière est la terre ferme, hors du polygone)
      ringWalls(a.outer, a.outerCut, -depth, 0, C_QUAY, true);
      a.holes.forEach((h, k) => ringWalls(h, a.holesCut[k], -depth, 0, C_QUAY, true));
    } else if (a.kind === 'bridge') {
      capCell(MAT.paving, a.outer, a.holes, 0.05, C_BRIDGE.map((v) => v * 1.05), 3);
      ringWalls(a.outer, a.outerCut, -1.1, 0.05, C_BRIDGE, false);
      // parapets sur les grands côtés
      for (let e = 0; e < a.outer.length; e++) {
        if (a.outerCut[e]) continue;
        const p = a.outer[e], q = a.outer[(e + 1) % a.outer.length];
        if (Math.hypot(q[0] - p[0], q[1] - p[1]) < 14) continue;
        const inn = offsetRing(a.outer, a.outer.map(() => -0.35));
        const pi = inn[e], qi = inn[(e + 1) % a.outer.length];
        wallQ(MAT.plain, [q[0], 0.05, q[1]], [p[0], 0.05, p[1]], [p[0], 1.0, p[1]], [q[0], 1.0, q[1]], [[0, 0], [1, 0], [1, 1], [0, 1]], C_BRIDGE);
        wallQ(MAT.plain, [pi[0], 0.05, pi[1]], [qi[0], 0.05, qi[1]], [qi[0], 1.0, qi[1]], [pi[0], 1.0, pi[1]], [[0, 0], [1, 0], [1, 1], [0, 1]], C_BRIDGE);
        flat(MAT.plain, [p[0], 1.0, p[1]], [q[0], 1.0, q[1]], [qi[0], 1.0, qi[1]], [pi[0], 1.0, pi[1]], [[0, 0], [1, 0], [1, 1], [0, 1]], C_BRIDGE);
      }
    }
  }
  // 2) Chaussées, trottoirs, rails, réverbères, arbres d'alignement
  const order = ['path', 'service', 'minor', 'tertiary', 'secondary', 'primary', 'trunk', 'motorway'];
  for (const l of S.lines) {
    const rc = roadClass(l);
    const cum = cumLen(l.pts), L = cum[cum.length - 1];
    if (L < 0.5) continue;
    if (l.cls === 'rail') {
      ribbon(MAT.paving, l.pts, -1.5, 1.5, 0.03, rgb(0x9c948a), 'world', 3);
      for (const o of [-0.72, 0.72]) ribbon(MAT.plain, l.pts, o - 0.04, o + 0.04, 0.06, C_RAIL, 'world', 1);
      continue;
    }
    if (l.cls === 'transit' && l.sub === 'tram') {
      ribbon(MAT.asphalt, l.pts, -1.6, 1.6, 0.035, rgb(0xb8bcbf), 'world', 4);
      for (const o of [-0.72, 0.72]) ribbon(MAT.plain, l.pts, o - 0.04, o + 0.04, 0.05, C_RAIL, 'world', 1);
      continue;
    }
    const w = ROAD_W[rc]; if (!w) continue;
    const lvl = Math.max(0, order.indexOf(l.cls));
    const footish = rc === 'footway' || rc === 'cycleway' || rc === 'path';
    const cob = rc === 'pedestrian' || /sett|paving|cobble/.test(l.surface) || (rc === 'minor' && isOld(l.pts[0]));
    const m = footish ? MAT.paving : cob ? MAT.cobbles : (rc === 'primary' || rc === 'secondary' || rc === 'trunk') ? MAT.marked : MAT.asphalt;
    const y = footish ? 0.03 : 0.02 + lvl * 0.002;
    if (m === MAT.marked) ribbon(m, l.pts, -w / 2, w / 2, y, C_ASPH, 'across', 6);
    else ribbon(m, l.pts, -w / 2, w / 2, y, C_ASPH, 'world', m === MAT.cobbles ? 2 : m === MAT.paving ? 3 : 4);
    // trottoirs, coupés aux carrefours
    const sw = WALK_W[rc];
    if (sw && !cob) {
      const cuts: [number, number][] = [];
      for (let i = 0; i < l.pts.length; i++) {
        const p = l.pts[i];
        for (const j of jlist) if (Math.abs(j.x - p[0]) < 0.02 && Math.abs(j.z - p[1]) < 0.02) cuts.push([cum[i] - j.rad, cum[i] + j.rad]);
      }
      cuts.sort((a, b) => a[0] - b[0]);
      const keep: [number, number][] = []; let s0 = 0;
      for (const [a, b] of cuts) { if (a > s0 + 0.5) keep.push([s0, Math.min(a, L)]); s0 = Math.max(s0, b); }
      if (s0 < L - 0.5) keep.push([s0, L]);
      for (const [a, b] of keep) {
        if (b - a < 1) continue;
        const part = sub(l.pts, cum, a, b);
        ribbon(MAT.paving, part, w / 2, w / 2 + sw, CURB, C_ASPH, 'world', 3);
        ribbon(MAT.paving, part, -w / 2 - sw, -w / 2, CURB, C_ASPH, 'world', 3);
        curb(part, w / 2, -1, 0, CURB, C_CURB);
        curb(part, -w / 2, 1, 0, CURB, C_CURB);
      }
      // passages piétons inventés à l'entrée des carrefours des grands axes
      if (lvl >= 3) for (const [a, b] of cuts) for (const s of [a + 0.6, b - 2.6]) {
        if (s < 0.5 || s + 2 > L - 0.5) continue;
        const part = sub(l.pts, cum, s, s + 2.0);
        for (let k = 0; k < Math.floor(w / 1.0); k++) { const o = -w / 2 + 0.25 + k * 1.0; ribbon(MAT.plain, part, o, o + 0.5, y + 0.004, C_WHITE, 'world', 1); }
      }
    }
    // réverbères (un côté sur deux, tous les ~24 m) ; arbres d'alignement sur les boulevards
    if (!footish && rc !== 'service') {
      const N = normals(l.pts);
      const off = cob ? w / 2 - 0.4 : w / 2 + (sw ?? 1) - 0.35;
      for (let s = 8 + rnd(L, 3) * 6, k = 0; s < L - 4; s += 24, k++) {
        const side = k % 2 ? 1 : -1;
        const i = Math.max(0, cum.findIndex((c) => c >= s) - 1);
        const t = (s - cum[i]) / ((cum[i + 1] - cum[i]) || 1);
        const p: Pt = [l.pts[i][0] + (l.pts[i + 1][0] - l.pts[i][0]) * t + N[i][0] * off * side, l.pts[i][1] + (l.pts[i + 1][1] - l.pts[i][1]) * t + N[i][1] * off * side];
        if (jlist.some((j) => Math.hypot(j.x - p[0], j.z - p[1]) < j.rad)) continue;
        if (!insideBld(S, p, 0.3)) lamp(p[0], p[1]);
      }
      if ((rc === 'primary' || rc === 'secondary' || rc === 'trunk') && sw) {
        for (let s = 5, k = 0; s < L - 3; s += 8.5, k++) {
          const i = Math.max(0, cum.findIndex((c) => c >= s) - 1);
          const t = (s - cum[i]) / ((cum[i + 1] - cum[i]) || 1);
          for (const side of [1, -1]) {
            const o = w / 2 + sw * 0.55;
            const p: Pt = [l.pts[i][0] + (l.pts[i + 1][0] - l.pts[i][0]) * t + N[i][0] * o * side, l.pts[i][1] + (l.pts[i + 1][1] - l.pts[i][1]) * t + N[i][1] * o * side];
            if (jlist.some((j) => Math.hypot(j.x - p[0], j.z - p[1]) < j.rad + 1)) continue;
            if (insideBld(S, p, 2.2)) continue;
            tree(p[0], p[1], 1.25, hash(Math.round(p[0] * 10), Math.round(p[1] * 10)));
          }
        }
      }
    }
  }
  // 3) Arbres des parcs et jardins (semis stable, indépendant des cellules)
  for (const a of S.areas) {
    if (a.kind !== 'green' && a.kind !== 'wood') continue;
    const step = a.kind === 'wood' ? 6 : 11;
    let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
    for (const p of a.outer) { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); z0 = Math.min(z0, p[1]); z1 = Math.max(z1, p[1]); }
    if ((x1 - x0) * (z1 - z0) < 150) continue;
    if (CELL && (x1 < CELL.x0 || x0 > CELL.x1 || z1 < CELL.z0 || z0 > CELL.z1)) continue;
    for (let gx = Math.floor(x0 / step); gx <= Math.ceil(x1 / step); gx++) for (let gz = Math.floor(z0 / step); gz <= Math.ceil(z1 / step); gz++) {
      const hsh = hash(gx * 3 + 1, gz * 5 + 2);
      if (a.kind === 'green' && hsh > 0.55) continue;
      const p: Pt = [(gx + 0.2 + hash(gx, gz) * 0.6) * step, (gz + 0.2 + hash(gz, gx + 9) * 0.6) * step];
      if (!inCell(p[0], p[1]) || !polyIn(p, a) || insideBld(S, p, 1.8)) continue;
      tree(p[0], p[1], 0.85 + hsh * 0.6, hsh);
    }
  }
}
/** Dalle d'un polygone (avec trous) : triangulée en entier, seuls les triangles dont le centre est dans la cellule sont émis. */
function capCell(m: number, outer: Pt[], holes: Pt[][], y: number, col: number[], uvScale: number) {
  if (CELL) {
    let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
    for (const p of outer) { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); z0 = Math.min(z0, p[1]); z1 = Math.max(z1, p[1]); }
    if (x1 < CELL.x0 || x0 > CELL.x1 || z1 < CELL.z0 || z0 > CELL.z1) return;
  }
  const flat: number[] = [], hi: number[] = [];
  for (const p of outer) flat.push(p[0], p[1]);
  for (const h of holes) { hi.push(flat.length / 2); for (const p of h) flat.push(p[0], p[1]); }
  const tri = earcut(flat, hi.length ? hi : undefined, 2);
  const o = B[m];
  for (let k = 0; k < tri.length; k += 3) {
    let [i0, i1, i2] = [tri[k], tri[k + 1], tri[k + 2]];
    const cx = (flat[i0 * 2] + flat[i1 * 2] + flat[i2 * 2]) / 3, cz = (flat[i0 * 2 + 1] + flat[i1 * 2 + 1] + flat[i2 * 2 + 1]) / 3;
    if (!inCell(cx, cz)) continue;
    const cr = (flat[i1 * 2 + 1] - flat[i0 * 2 + 1]) * (flat[i2 * 2] - flat[i0 * 2]) - (flat[i1 * 2] - flat[i0 * 2]) * (flat[i2 * 2 + 1] - flat[i0 * 2 + 1]);
    if (cr < 0) [i1, i2] = [i2, i1];
    const base = o.p.length / 3;
    for (const i of [i0, i1, i2]) { o.p.push(flat[i * 2], y, flat[i * 2 + 1]); o.n.push(0, 1, 0); o.u.push(flat[i * 2] / uvScale, flat[i * 2 + 1] / uvScale); o.c.push(col[0], col[1], col[2]); }
    o.i.push(base, base + 1, base + 2);
  }
}
/** Murs le long d'un anneau. toWater : faces tournées vers l'intérieur du polygone (quais), sinon vers l'extérieur. */
function ringWalls(r: Pt[], cut: boolean[], y0: number, y1: number, col: number[], toWater: boolean) {
  for (let e = 0; e < r.length; e++) {
    if (cut[e]) continue;
    const p0 = r[e], p1 = r[(e + 1) % r.length];
    const [l, rr] = toWater ? [p0, p1] : [p1, p0];
    wallQ(MAT.plain, [l[0], y0, l[1]], [rr[0], y0, rr[1]], [rr[0], y1, rr[1]], [l[0], y1, l[1]], [[0, 0], [1, 0], [1, 1], [0, 1]], col);
  }
}

self.onmessage = async (ev: MessageEvent<Req>) => {
  const r = ev.data;
  const tk = `${r.z}/${r.x}/${r.y}`;
  try {
    let t = tiles.get(tk);
    if (!t) { t = loadTile(r); tiles.set(tk, t); t.catch(() => tiles.delete(tk)); }
    const tile = await t;
    const list = tile.cells.get(`${r.ci},${r.cj}`) ?? [];
    B = Array.from({ length: NMAT }, () => new Buf());
    for (const b of list) building(b, r.old);
    const n = 2 ** r.z, q = EXT / CELLS;
    const a = tile.streets.toL(r.ci * q, r.cj * q), b2 = tile.streets.toL((r.ci + 1) * q, (r.cj + 1) * q);
    CELL = { x0: a[0], x1: b2[0], z0: a[1], z1: b2[1] };
    streets(tile.streets, r.old);
    CELL = null; void n;
    const g = pack();
    B = [];
    (self as unknown as Worker).postMessage({ type: 'cell', key: r.key, count: list.length, ...g }, [g.pos.buffer, g.nor.buffer, g.uv.buffer, g.col.buffer, g.idx.buffer]);
  } catch (e) {
    (self as unknown as Worker).postMessage({ type: 'error', key: r.key, message: String((e as Error)?.message ?? e) });
  }
};
