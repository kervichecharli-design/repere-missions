"""
Cathédrale Saint-Gatien (Tours) — maquette d'architecte simplifiée, faite à la main.

Lancer :  python blender/cathedrale.py     (module bpy, voir LISEZMOI.md)

Sources :
- Emprise au sol : OpenStreetMap via les tuiles OpenFreeMap (couche building, relevée le 10/12/2026),
  en mètres autour de ORIGIN (blender/data/cathedrale-emprise-osm.json). Aucune hauteur dans les données (5 m par défaut).
- Dimensions publiées : longueur ~100 m, nef ~28 m de large hors tout, voûte ~29 m, tours 68–70 m
  (Wikipédia « Tours Cathedral », structurae.net). Façade : trois portails, rose centrale, tours couronnées
  de lanternons Renaissance (1534–1547).
- Tout le reste (contreforts, arcs-boutants, fenêtres, toitures, lanternons) est une interprétation simplifiée,
  pas un relevé : proportions cohérentes, détails approximatifs.

Repère : mètres. Origine = ORIGIN (lng, lat). Blender X = est, Y = nord, Z = haut (glTF : X est, Y haut, Z sud).
Axe de la nef relevé sur l'emprise : 15,5° au nord de l'est (u = vers le chevet, v = vers le nord).
Sortie : public/scene/cathedrale.glb
"""
import bpy, bmesh, math, json, os
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__))
OUT_GLB = os.path.join(HERE, '..', 'public', 'scene', 'cathedrale.glb')
OUT_BLEND = os.path.join(HERE, 'out', 'cathedrale.blend')
ORIGIN = (0.694478, 47.395595)
FP = [Vector(p) for p in json.load(open(os.path.join(HERE, 'data', 'cathedrale-emprise-osm.json')))]
C = sum(FP, Vector((0, 0))) / len(FP)
ANG = math.radians(15.543)
CA, SA = math.cos(ANG), math.sin(ANG)

def W(u, v, z=0.0):
    return Vector((C.x + u * CA - v * SA, C.y + u * SA + v * CA, z))

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
col = bpy.data.collections.new('Cathedrale'); scene.collection.children.link(col)

def hexc(h): return tuple(int(h[i:i + 2], 16) / 255 for i in (1, 3, 5))
def mat(name, h, rough=0.92, emit=None, es=0.0):
    m = bpy.data.materials.new(name); m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (*[c ** 2.2 for c in hexc(h)], 1)
    b.inputs['Roughness'].default_value = rough
    b.inputs['Specular IOR Level'].default_value = 0.08
    if emit:
        b.inputs['Emission Color'].default_value = (*[c ** 2.2 for c in hexc(emit)], 1)
        b.inputs['Emission Strength'].default_value = es
    return m
MATS = {
    'stone': mat('tuffeau', '#efe7d6'),
    'trim': mat('tuffeau_clair', '#f7f1e4'),
    'shade': mat('tuffeau_ombre', '#ddd2bd'),
    'slate': mat('ardoise', '#7b8392', 0.8),
    'lead': mat('plomb', '#8f98a5', 0.7),
    'glass': mat('vitrail', '#353b4b', 0.75, emit='#ffb565', es=0.0),
    'portal': mat('portail', '#4a443d', 0.9),
}
BM = {k: bmesh.new() for k in MATS}

def face(k, pts):
    bm = BM[k]
    vs = [bm.verts.new(p) for p in pts]
    try: bm.faces.new(vs)
    except ValueError: pass

def quad_uv(k, a, b, c, d):  # points (u, v, z)
    face(k, [W(*a), W(*b), W(*c), W(*d)])

def prism_pts(k, pts, z0, z1, top=True, bottom=False, topk=None):
    """Prisme vertical sur un polygone (u, v) ; orientation corrigée ensuite."""
    n = len(pts)
    for i in range(n):
        (u0, v0), (u1, v1) = pts[i], pts[(i + 1) % n]
        quad_uv(k, (u0, v0, z0), (u1, v1, z0), (u1, v1, z1), (u0, v0, z1))
    if top: face(topk or k, [W(u, v, z1) for u, v in pts])
    if bottom: face(k, [W(u, v, z0) for u, v in reversed(pts)])

def box(k, u0, u1, v0, v1, z0, z1, topk=None):
    prism_pts(k, [(u0, v0), (u1, v0), (u1, v1), (u0, v1)], z0, z1, topk=topk)

def octa(k, cu, cv, r, z0, z1, n=8, top=True, rot=math.pi / 8):
    prism_pts(k, [(cu + r * math.cos(rot + 2 * math.pi * i / n), cv + r * math.sin(rot + 2 * math.pi * i / n)) for i in range(n)], z0, z1, top=top)

def pyramid(k, cu, cv, r, z0, z1, n=4, rot=math.pi / 4):
    ring = [(cu + r * math.cos(rot + 2 * math.pi * i / n), cv + r * math.sin(rot + 2 * math.pi * i / n)) for i in range(n)]
    for i in range(n):
        a, b = ring[i], ring[(i + 1) % n]
        face(k, [W(a[0], a[1], z0), W(b[0], b[1], z0), W(cu, cv, z1)])

def dome(k, cu, cv, r, z0, h, n=16, rings=5):
    prev = [(cu + r * math.cos(2 * math.pi * i / n), cv + r * math.sin(2 * math.pi * i / n), z0) for i in range(n)]
    for j in range(1, rings + 1):
        t = j / rings * math.pi / 2
        rr, zz = r * math.cos(t), z0 + h * math.sin(t)
        cur = [(cu + rr * math.cos(2 * math.pi * i / n), cv + rr * math.sin(2 * math.pi * i / n), zz) for i in range(n)]
        for i in range(n):
            a, b, c, d = prev[i], prev[(i + 1) % n], cur[(i + 1) % n], cur[i]
            if j == rings: face(k, [W(*a), W(*b), W(cu, cv, zz)])
            else: quad_uv(k, a, b, c, d)
        prev = cur

def lancet(k, plane, a, b, z0, z1, off=0.08):
    """Baie en arc brisé sur un mur. plane = ('u', u_const, sens) ou ('v', v_const, sens) ; a..b = étendue horizontale."""
    w = b - a; zs = z1 - w * 0.75
    prof = [(a, z0), (b, z0), (b, zs), ((a + b) / 2, z1), (a, zs)]
    axis, c, s = plane
    pts = []
    for h, z in prof:
        pts.append(W(c + s * off, h, z) if axis == 'u' else W(h, c + s * off, z))
    if (axis == 'u') == (s < 0): pts = list(reversed(pts))
    face(k, pts)

def rose(k, plane, ch, cz, r, off=0.1, n=24):
    axis, c, s = plane
    ring = [(ch + r * math.cos(2 * math.pi * i / n), cz + r * math.sin(2 * math.pi * i / n)) for i in range(n)]
    pts = [W(c + s * off, h, z) if axis == 'u' else W(h, c + s * off, z) for h, z in ring]
    if (axis == 'u') == (s < 0): pts = list(reversed(pts))
    face(k, pts)
    ring2 = [(ch + (r + 0.6) * math.cos(2 * math.pi * i / n), cz + (r + 0.6) * math.sin(2 * math.pi * i / n)) for i in range(n)]
    for i in range(n):  # couronne de pierre claire
        p = [ring[i], ring[(i + 1) % n], ring2[(i + 1) % n], ring2[i]]
        q = [W(c + s * off * 0.6, h, z) if axis == 'u' else W(h, c + s * off * 0.6, z) for h, z in p]
        if (axis == 'u') == (s < 0): q = list(reversed(q))
        face('trim', q)

def gable_roof_u(u0, u1, vh, ze, zr, over=0.5):
    """Toit à deux pans, faîtage selon u."""
    quad_uv('slate', (u0, -vh - over, ze), (u1, -vh - over, ze), (u1, 0, zr), (u0, 0, zr))
    quad_uv('slate', (u1, vh + over, ze), (u0, vh + over, ze), (u0, 0, zr), (u1, 0, zr))

def gable_roof_v(v0, v1, cu, uh, ze, zr, over=0.5):
    quad_uv('slate', (cu + uh + over, v0, ze), (cu + uh + over, v1, ze), (cu, v1, zr), (cu, v0, zr))
    quad_uv('slate', (cu - uh - over, v1, ze), (cu - uh - over, v0, ze), (cu, v0, zr), (cu, v1, zr))

# ------------------------------------------------------------------ 1. Socle : l'emprise OSM réelle, avancée de 0,3 m
def offset_ring(pts, d):
    n = len(pts)
    area = sum(pts[i].x * pts[(i + 1) % n].y - pts[(i + 1) % n].x * pts[i].y for i in range(n)) / 2
    s = 1 if area > 0 else -1
    out = []
    for i in range(n):
        a, b, c = pts[i - 1], pts[i], pts[(i + 1) % n]
        e1, e2 = (b - a), (c - b)
        if e1.length < 1e-6 or e2.length < 1e-6: out.append(b); continue
        e1.normalize(); e2.normalize()
        n1 = Vector((e1.y, -e1.x)) * s; n2 = Vector((e2.y, -e2.x)) * s
        bis = n1 + n2; bis = bis.normalized() if bis.length > 1e-6 else n1
        out.append(b + bis * (d / max(0.35, bis.dot(n1))))
    return out
def to_uv(p):
    d = p - C; return Vector((d.x * CA + d.y * SA, -d.x * SA + d.y * CA))
def from_uv(q): return Vector((C.x + q.x * CA - q.y * SA, C.y + q.x * SA + q.y * CA))
def clip_u(pts, umin):
    out = []
    for i in range(len(pts)):
        a, b = pts[i], pts[(i + 1) % len(pts)]
        ia, ib = a.x >= umin, b.x >= umin
        if ia: out.append(a)
        if ia != ib:
            t = (umin - a.x) / (b.x - a.x); out.append(a + (b - a) * t)
    return out
# la façade et les tours sont modélisées à part : le socle s'arrête derrière elles
base = offset_ring([from_uv(q) for q in clip_u([to_uv(p) for p in FP], -45.0)], 0.3)
BASE_H = 12.5
bm = BM['stone']
lo = [bm.verts.new((p.x, p.y, 0)) for p in base]; hi = [bm.verts.new((p.x, p.y, BASE_H)) for p in base]
for i in range(len(base)):
    j = (i + 1) % len(base)
    bm.faces.new([lo[i], lo[j], hi[j], hi[i]])
bmt = BM['slate']; bmt.faces.new([bmt.verts.new((p.x, p.y, BASE_H)) for p in base])
# corniche des bas-côtés
bmc = BM['trim']
lo2 = [bmc.verts.new((p.x, p.y, BASE_H - 0.6)) for p in offset_ring(FP, 0.65)]; hi2 = [bmc.verts.new((p.x, p.y, BASE_H)) for p in offset_ring(FP, 0.65)]
for i in range(len(lo2)):
    j = (i + 1) % len(lo2); bmc.faces.new([lo2[i], lo2[j], hi2[j], hi2[i]])

# ------------------------------------------------------------------ 2. Vaisseau central (nef + chœur), transept, abside
NV = 6.6          # demi-largeur extérieure du vaisseau central
WALL = 29.5       # haut des murs gouttereaux
RIDGE = 41.5      # faîtage
U_W, U_E = -44.5, 40.0
box('stone', U_W, U_E, -NV, NV, BASE_H - 1, WALL, topk='slate')
gable_roof_u(U_W + 1, U_E, NV, WALL, RIDGE)
# transept
TU0, TU1 = -3.7, 6.3; TC = (TU0 + TU1) / 2; TH = (TU1 - TU0) / 2
box('stone', TU0, TU1, -26.2, 24.2, 0, WALL, topk='slate')
gable_roof_v(-26.2, 24.2, TC, TH, WALL, RIDGE)
for vv, s in ((24.2, 1), (-26.2, -1)):  # pignons + roses des bras du transept
    face('stone', [W(TU0, vv, WALL), W(TU1, vv, WALL), W(TC, vv, RIDGE)] if s > 0 else [W(TU1, vv, WALL), W(TU0, vv, WALL), W(TC, vv, RIDGE)])
    rose('glass', ('v', vv, s), TC, 20.5, 3.6)
    for a in (TU0 + 0.8, TU1 - 2.4): lancet('glass', ('v', vv, s), a, a + 1.6, 6, 14)
    for uu in (TU0 - 0.6, TU1 + 0.6): box('trim', uu - 0.7, uu + 0.7, vv - 1.4 if s > 0 else vv, vv if s > 0 else vv + 1.4, 0, WALL + 4)
    for uu in (TU0 - 0.6, TU1 + 0.6): pyramid('trim', uu, vv - 0.7 * s, 1.0, WALL + 4, WALL + 8)
# abside : demi-octogone
AP = [(U_E + NV * math.cos(a), NV * math.sin(a)) for a in [-math.pi / 2 + i * math.pi / 4 for i in range(5)]]
for i in range(4):
    (u0, v0), (u1, v1) = AP[i], AP[i + 1]
    quad_uv('stone', (u0, v0, BASE_H - 1), (u1, v1, BASE_H - 1), (u1, v1, WALL), (u0, v0, WALL))
    quad_uv('slate', (u0 + (u0 - U_E) * 0.08, v0 * 1.08, WALL), (u1 + (u1 - U_E) * 0.08, v1 * 1.08, WALL), (U_E, 0, RIDGE), (U_E, 0, RIDGE))
    m = ((u0 + u1) / 2, (v0 + v1) / 2)
    # baie haute sur chaque pan
    d = Vector((u1 - u0, v1 - v0)).normalized(); nrm = Vector((d.y, -d.x))
    pts = []
    for h, z in [(-1.1, 18.5), (1.1, 18.5), (1.1, 25), (0, 27), (-1.1, 25)]:
        pts.append(W(m[0] + d.x * h + nrm.x * 0.08, m[1] + d.y * h + nrm.y * 0.08, z))
    face('glass', pts)

# fenêtres hautes de la nef et du chœur + arcs-boutants
BAYS = [-40, -33, -26, -19, -12, 9.5, 16, 22.5, 29, 35.5]
for s in (1, -1):
    for i, u in enumerate(BAYS):
        lancet('glass', ('v', s * NV, s), u - 1.3 + 3.3, u + 1.3 + 3.3, 18.5, 27.3)
        # culée + pinacle au bord du bas-côté
        vo = 14.6 if s > 0 else -15.2
        box('stone', u - 0.75, u + 0.75, vo - 1.0, vo + 1.0, BASE_H - 1, 23)
        pyramid('trim', u, vo, 1.15, 23, 27.5)
        # arc-boutant : poutre inclinée de la culée au mur haut
        a_in, a_out = s * NV, vo - s * 1.0
        for (z0, z1) in ((21.0, 26.0),):
            quad_uv('trim', (u - 0.35, a_out, z0), (u + 0.35, a_out, z0), (u + 0.35, a_in, z1), (u - 0.35, a_in, z1))
            quad_uv('trim', (u + 0.35, a_out, z0 - 1.0), (u - 0.35, a_out, z0 - 1.0), (u - 0.35, a_in, z1 - 1.0), (u + 0.35, a_in, z1 - 1.0))
            quad_uv('trim', (u + 0.35, a_out, z0 - 1.0), (u + 0.35, a_in, z1 - 1.0), (u + 0.35, a_in, z1), (u + 0.35, a_out, z0))
            quad_uv('trim', (u - 0.35, a_in, z1 - 1.0), (u - 0.35, a_out, z0 - 1.0), (u - 0.35, a_out, z0), (u - 0.35, a_in, z1))
    # toits en appentis des bas-côtés
    for (ua, ub) in ((-40.5, TU0), (TU1, U_E)):
        vo = 14.6 if s > 0 else -15.2
        if s > 0: quad_uv('slate', (ua, vo, BASE_H), (ub, vo, BASE_H), (ub, NV, 18), (ua, NV, 18))
        else: quad_uv('slate', (ub, vo, BASE_H), (ua, vo, BASE_H), (ua, -NV, 18), (ub, -NV, 18))
# balustrade en haut des murs gouttereaux
for s in (1, -1): box('trim', U_W + 6, U_E, s * NV - 0.35, s * NV + 0.35, WALL, WALL + 0.9, topk='trim')

# ------------------------------------------------------------------ 3. Façade occidentale et tours
FU = -52.6                 # plan de façade (devant l'emprise OSM : enveloppe le volume générique)
TS = (-15.8, -6.3)         # tour sud (v)
TN = (3.7, 13.2)           # tour nord (v)
TOWER_U = (FU, -40.5)
H_SQ = 46.5                # tours carrées
for (va, vb), h_top in ((TS, 69.5), (TN, 68.5)):
    box('stone', TOWER_U[0], TOWER_U[1], va, vb, 0, H_SQ, topk='trim')
    box('trim', TOWER_U[0] - 0.4, TOWER_U[1] + 0.4, va - 0.4, vb + 0.4, H_SQ - 1.2, H_SQ - 0.2, topk='trim')  # corniche
    cu, cv = (TOWER_U[0] + TOWER_U[1]) / 2, (va + vb) / 2
    # baies de la chambre des cloches (4 faces)
    for k in (-1.6, 1.6):
        lancet('glass', ('u', FU, -1), cv + k - 0.9, cv + k + 0.9, 34, 44.5)
        lancet('glass', ('v', va if va < 0 else vb, -1 if va < 0 else 1), cu + k - 0.9, cu + k + 0.9, 34, 44.5)
    lancet('glass', ('u', FU, -1), cv - 1.0, cv + 1.0, 21, 30)
    for k in (-3.2, -1.6, 0, 1.6, 3.2):  # arcatures aveugles (pierre ombrée) : relief flamboyant simplifié
        lancet('shade', ('u', FU, -1), cv + k - 0.6, cv + k + 0.6, 12.5, 19.5, off=0.05)
        lancet('shade', ('v', va if va < 0 else vb, -1 if va < 0 else 1), cu + k - 0.6, cu + k + 0.6, 12.5, 19.5, off=0.05)
    # contreforts d'angle à pinacles
    for (bu, bv) in ((TOWER_U[0], va), (TOWER_U[0], vb), (TOWER_U[1], va if va < 0 else vb)):
        box('trim', bu - 1.5, bu + 0.9, bv - 0.9, bv + 0.9, 0, H_SQ - 3)
        pyramid('trim', bu, bv, 1.2, H_SQ - 3, H_SQ + 2.5)
    # lanternon Renaissance : octogone ajouré, dôme de plomb, petit lanternon, épi
    octa('stone', cu, cv, 3.9, H_SQ, H_SQ + 9.5, top=False)
    for i in range(8):
        a = math.pi / 8 + 2 * math.pi * i / 8 + math.pi / 8
        pu, pv = cu + 4.0 * math.cos(a), cv + 4.0 * math.sin(a)
        d = Vector((-math.sin(a), math.cos(a)))
        face('glass', [W(pu - d.x * 0.7, pv - d.y * 0.7, H_SQ + 2), W(pu + d.x * 0.7, pv + d.y * 0.7, H_SQ + 2), W(pu + d.x * 0.7, pv + d.y * 0.7, H_SQ + 7.5), W(pu, pv, H_SQ + 8.4), W(pu - d.x * 0.7, pv - d.y * 0.7, H_SQ + 7.5)])
    octa('trim', cu, cv, 4.3, H_SQ + 9.5, H_SQ + 10.3)
    dome('lead', cu, cv, 3.8, H_SQ + 10.3, 5.2)
    octa('stone', cu, cv, 1.15, H_SQ + 15.2, H_SQ + 18.3)
    dome('lead', cu, cv, 1.25, H_SQ + 18.3, 1.3, n=12, rings=3)
    octa('trim', cu, cv, 0.22, H_SQ + 19.4, h_top)
# corps central : du sol au pignon, rose, trois portails à gâbles
box('stone', FU, -44.5, TS[1], TN[0], 0, 36, topk='trim')
face('stone', [W(FU, TS[1], 36), W(FU, TN[0], 36), W(FU, (TS[1] + TN[0]) / 2, 43)][::-1])
face('stone', [W(-44.5, TS[1], 36), W(-44.5, TN[0], 36), W(-44.5, (TS[1] + TN[0]) / 2, 43)])
quad_uv('stone', (FU, TS[1], 36), (-44.5, TS[1], 36), (-44.5, (TS[1] + TN[0]) / 2, 43), (FU, (TS[1] + TN[0]) / 2, 43))
quad_uv('stone', (-44.5, TN[0], 36), (FU, TN[0], 36), (FU, (TS[1] + TN[0]) / 2, 43), (-44.5, (TS[1] + TN[0]) / 2, 43))
VC = (TS[1] + TN[0]) / 2
rose('glass', ('u', FU, -1), VC, 25.0, 3.4)
for cv_, w, h in ((VC, 4.4, 12.5), ((TS[0] + TS[1]) / 2, 3.2, 9.5), ((TN[0] + TN[1]) / 2, 3.2, 9.5)):
    lancet('portal', ('u', FU, -1), cv_ - w / 2, cv_ + w / 2, 0, h, off=0.12)
    # voussures claires + gâble triangulaire en saillie
    face('trim', [W(FU - 0.9, cv_ + w / 2 + 1.1, h - w * 0.55), W(FU - 0.9, cv_ - w / 2 - 1.1, h - w * 0.55), W(FU - 0.9, cv_, h + w * 1.05)])
    pyramid('trim', FU - 0.5, cv_ - w / 2 - 1.3, 0.55, h - 1, h + 3.5)
    pyramid('trim', FU - 0.5, cv_ + w / 2 + 1.3, 0.55, h - 1, h + 3.5)
# galerie ajourée sous la rose
box('trim', FU - 0.5, FU + 0.3, TS[1], TN[0], 17.5, 18.4, topk='trim')
for k in range(9):
    vv = TS[1] + 0.6 + k * (TN[0] - TS[1] - 1.2) / 8
    lancet('glass', ('u', FU, -1), vv - 0.25, vv + 0.25, 15.2, 17.4, off=0.32)

# ------------------------------------------------------------------ objets, normales, export
for k, bm in BM.items():
    if not bm.faces: continue
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=0.001)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new('cath_' + k); bm.to_mesh(me); bm.free()
    me.materials.append(MATS[k])
    ob = bpy.data.objects.new('cath_' + k, me); col.objects.link(ob)
os.makedirs(os.path.dirname(OUT_BLEND), exist_ok=True)
bpy.ops.wm.save_as_mainfile(filepath=OUT_BLEND)
bpy.ops.export_scene.gltf(filepath=OUT_GLB, export_format='GLB', export_apply=True, export_yup=True, export_lights=False, export_cameras=False)
print('OK', OUT_GLB, 'emprise', len(FP), 'sommets, centre', tuple(round(c, 2) for c in C))
