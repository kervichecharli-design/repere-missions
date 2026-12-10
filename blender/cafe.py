"""
Décor « Au Temps des Rois », 3 place Plumereau, Tours — maquette d'architecte.

Lancer :  python blender/cafe.py [--blockout]
(avec le module bpy : pip install bpy, ou  blender -b -P blender/cafe.py -- --blockout)

Repère : mètres réels. Origine = seuil de la porte du café (point géolocalisé, voir ORIGIN_LNGLAT).
Axes Blender : X = est, Y = nord, Z = haut. (glTF : X est, Y haut, Z sud.)
Emprises : couche building d'OpenFreeMap (OSM), relevées le 10/12/2026 autour du point OSM du bar.
Hauteurs : absentes des données (5 m par défaut) → estimées (R+2 + combles, typique du Vieux-Tours).
Sorties : blender/out/cafe.blend (source retouchable) et public/scene/cafe.glb (export).
"""
import bpy, bmesh, math, random, sys, os
from mathutils import Vector, Matrix

BLOCKOUT = '--blockout' in sys.argv
HERE = os.path.dirname(os.path.abspath(__file__))
OUT_BLEND = os.path.join(HERE, 'out', 'cafe-blockout.blend' if BLOCKOUT else 'cafe.blend')
OUT_GLB = os.path.join(HERE, '..', 'public', 'scene', 'cafe-blockout.glb' if BLOCKOUT else 'cafe.glb')
random.seed(7)

# Point OSM du bar (P) et seuil de la porte (O), en mètres depuis P (est, nord).
P_LNGLAT = (0.681882, 47.394627)
O = Vector((1.48, -1.42))
# ORIGIN_LNGLAT = P + O  → calculé dans l'appli (src/lib/cafeScene.ts) ; à ajuster si l'entrée réelle diffère.

def L(x, y):
    return Vector((x, y)) - O

# Emprises (mètres depuis P), sens horaire depuis l'angle sud-ouest de la façade.
FP = {
    'cafe':   [L(-1.7, -1.9), L(-4.5, 11.4), L(1.2, 12.6), L(3.6, -1.1)],
    'angle':  [L(3.6, -1.1), L(1.2, 12.6), L(10.9, 12.6), L(8.8, 0.1)],
    'ouest1': [L(-6.5, -2.7), L(-9.8, 10.6), L(-4.5, 11.4), L(-1.7, -1.9)],
    'ouest2': [L(-18.7, -4.7), L(-20.6, 8.6), L(-9.4, 9.8), L(-6.5, -2.7)],
}
HEIGHT = {'cafe': 10.35, 'angle': 11.2, 'ouest1': 9.7, 'ouest2': 10.6}
# Fronts sur rue : (bâtiment, index du sommet de départ, index d'arrivée)
FRONTS = [('ouest2', 0, 3), ('ouest1', 0, 3), ('cafe', 0, 3), ('angle', 0, 3), ('angle', 3, 2)]

# Les bâtiments génériques de la carte (extrusions de 5 m sur ces mêmes emprises) restent dessinés par MapLibre :
# nos murs sont avancés de WALLOFF pour que les creux des fenêtres et la devanture restent DEVANT eux.
WALLOFF = 0.45
SHIFT = WALLOFF - 0.06  # décalage du mobilier, placé à l'origine par rapport à un mur à 6 cm de l'emprise

# ---------------------------------------------------------------- scène vide
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.unit_settings.system = 'METRIC'
col_root = bpy.data.collections.new('Decor'); scene.collection.children.link(col_root)

# ---------------------------------------------------------------- matériaux mats
MATS = {}
def mat(name, rgb, rough=0.92, emit=None, emit_strength=0.0, sheen=0.0):
    if name in MATS: return MATS[name]
    m = bpy.data.materials.new(name); m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (*[c ** 2.2 for c in rgb], 1)
    b.inputs['Roughness'].default_value = rough
    b.inputs['Specular IOR Level'].default_value = 0.08  # mat : pas de reflets plastiques
    if emit:
        b.inputs['Emission Color'].default_value = (*[c ** 2.2 for c in emit], 1)
        b.inputs['Emission Strength'].default_value = emit_strength
    if sheen:
        b.inputs['Sheen Weight'].default_value = sheen
    MATS[name] = m
    return m

def hexc(h): return tuple(int(h[i:i + 2], 16) / 255 for i in (1, 3, 5))
STONE = {'cafe': '#ecdfc6', 'angle': '#e6d8bd', 'ouest1': '#efe5d2', 'ouest2': '#e2d3b8'}
M = {
    'trim': mat('pierre_claire', hexc('#f4ecdc')),
    'slate': mat('ardoise', hexc('#5e6571'), 0.8),
    'slate_dark': mat('ardoise_sombre', hexc('#4b515c'), 0.8),
    'shop': mat('devanture_bois', hexc('#7a3a2d'), 0.75),
    'glass': mat('vitre', hexc('#3b4550'), 0.8),
    'shopglass': mat('vitrine_ambre', hexc('#33261f'), 0.8, emit=hexc('#ff9a48'), emit_strength=0.16),
    'shop_sage': mat('devanture_sauge', hexc('#6f8a76'), 0.8),
    'shop_navy': mat('devanture_marine', hexc('#3e4c63'), 0.8),
    'shop_cream': mat('devanture_creme', hexc('#cbb994'), 0.8),
    'interior': mat('interieur_ambre', hexc('#4a3326'), 0.9, emit=hexc('#ffb05a'), emit_strength=0.55),
    'lamp': mat('lampe', hexc('#ffd49a'), 0.6, emit=hexc('#ffc278'), emit_strength=3.0),
    'canvas': mat('toile_terracotta', hexc('#c9694e'), 0.95),
    'canvas_in': mat('toile_dessous', hexc('#a8533f'), 0.95),
    'wood': mat('bois_bac', hexc('#8b6a4a'), 0.9),
    'iron': mat('fer_forge', hexc('#2e2e33'), 0.7),
    'rattan': mat('rotin', hexc('#c79d63'), 0.9),
    'marble': mat('plateau_marbre', hexc('#efe8dc'), 0.6),
    'leaf': mat('feuillage', hexc('#7da068'), 0.95),
    'leaf2': mat('feuillage_clair', hexc('#98b77a'), 0.95),
    'lavender': mat('lavande', hexc('#9a85c8'), 0.95),
    'pink': mat('fleur_rose', hexc('#eaa3b3'), 0.95),
    'white': mat('fleur_blanche', hexc('#f5f0e6'), 0.95),
    'pave': mat('trottoir', hexc('#e6ddcc'), 0.95),
    'curb': mat('bordure', hexc('#c4bba8'), 0.95),
    'board': mat('ardoise_menu', hexc('#33383a'), 0.9),
    'soil': mat('terre', hexc('#5b4636'), 1.0),
}
for k, v in STONE.items(): M['stone_' + k] = mat('pierre_' + k, hexc(v))

def new_obj(name, bm, material, parent=None, smooth=False):
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    if smooth:
        for p in me.polygons: p.use_smooth = True
    ob = bpy.data.objects.new(name, me); col_root.objects.link(ob)
    if isinstance(material, (list, tuple)):
        for mm in material: me.materials.append(mm)
    else:
        me.materials.append(material)
    if parent: ob.parent = parent
    return ob

def box_bm(bm, sx, sy, sz, c, rot=0.0):
    """Ajoute une boîte (dimensions, centre de la base en c) à un bmesh."""
    r = bmesh.ops.create_cube(bm, size=1.0)
    vs = r['verts']
    for v in vs:
        v.co.x *= sx; v.co.y *= sy; v.co.z = v.co.z * sz + sz / 2
    if rot: bmesh.ops.rotate(bm, verts=vs, cent=(0, 0, 0), matrix=Matrix.Rotation(rot, 3, 'Z'))
    bmesh.ops.translate(bm, verts=vs, vec=Vector(c))
    return vs

def box(name, sx, sy, sz, c, material, parent=None, rot=0.0):
    bm = bmesh.new(); box_bm(bm, sx, sy, sz, c, rot); return new_obj(name, bm, material, parent)

def cyl(name, r, h, c, material, parent=None, seg=16, r2=None):
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, segments=seg, radius1=r, radius2=r if r2 is None else r2, depth=h)
    bmesh.ops.translate(bm, verts=bm.verts, vec=Vector(c) + Vector((0, 0, h / 2)))
    return new_obj(name, bm, material, parent, smooth=True)

def sphere(name, r, c, material, parent=None, scale=(1, 1, 1), seg=12):
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=seg, v_segments=max(6, seg // 2), radius=r)
    for v in bm.verts: v.co = Vector((v.co.x * scale[0], v.co.y * scale[1], v.co.z * scale[2])) + Vector(c)
    return new_obj(name, bm, material, parent, smooth=True)

def offset_poly(pts, d):
    """Décale un polygone (sens horaire) vers l'extérieur de d mètres."""
    n = len(pts); out = []
    area = sum(pts[i].x * pts[(i + 1) % n].y - pts[(i + 1) % n].x * pts[i].y for i in range(n))
    s = -1 if area > 0 else 1  # orientation
    for i in range(n):
        a, b, c = pts[i - 1], pts[i], pts[(i + 1) % n]
        e1 = (b - a).normalized(); e2 = (c - b).normalized()
        n1 = Vector((e1.y, -e1.x)) * -s; n2 = Vector((e2.y, -e2.x)) * -s
        bis = (n1 + n2); bis = bis.normalized() if bis.length > 1e-6 else n1
        k = d / max(0.3, bis.dot(n1))
        out.append(b + bis * k)
    return out

def prism(name, pts, z0, z1, material):
    bm = bmesh.new()
    lo = [bm.verts.new((p.x, p.y, z0)) for p in pts]
    hi = [bm.verts.new((p.x, p.y, z1)) for p in pts]
    n = len(pts)
    bm.faces.new(list(reversed(lo))); bm.faces.new(hi)
    for i in range(n):
        j = (i + 1) % n
        bm.faces.new([lo[i], lo[j], hi[j], hi[i]])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return new_obj(name, bm, material)

def hip_roof(name, pts, z0, rise, shrink, material, eave=0.18):
    """Toit à croupes d'ardoise (mansardé simplifié) : anneau bas = emprise + débord, anneau haut = emprise réduite."""
    base = offset_poly(pts, eave)
    cx = sum(p.x for p in pts) / len(pts); cy = sum(p.y for p in pts) / len(pts)
    top = [Vector((cx + (p.x - cx) * shrink, cy + (p.y - cy) * shrink)) for p in pts]
    bm = bmesh.new()
    b0 = [bm.verts.new((p.x, p.y, z0)) for p in base]
    b1 = [bm.verts.new((p.x, p.y, z0 + 0.12)) for p in base]
    t = [bm.verts.new((p.x, p.y, z0 + rise)) for p in top]
    n = len(pts)
    bm.faces.new(list(reversed(b0)))
    for i in range(n):
        j = (i + 1) % n
        bm.faces.new([b0[i], b0[j], b1[j], b1[i]])
        bm.faces.new([b1[i], b1[j], t[j], t[i]])
    bm.faces.new(t)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return new_obj(name, bm, material)

def frame_of(a, b):
    """Repère d'une façade : origine a, axe u le long de a→b, axe n vers la rue (extérieur)."""
    u = (b - a).normalized()
    n = Vector((u.y, -u.x))  # emprises en sens horaire : la droite du segment est l'extérieur
    return u, n

def apply_bool(target, cutters_bm, name='cut'):
    cut = new_obj(name, cutters_bm, M['trim'])
    mod = target.modifiers.new('ouvertures', 'BOOLEAN')
    mod.operation = 'DIFFERENCE'; mod.solver = 'EXACT'; mod.object = cut
    bpy.context.view_layer.objects.active = target
    with bpy.context.temp_override(object=target, active_object=target):
        bpy.ops.object.modifier_apply(modifier=mod.name)
    bpy.data.objects.remove(cut, do_unlink=True)

def tint_faces(ob, amp=0.05):
    """Légères variations de teinte par face (pierre), via un attribut de couleur exporté en COLOR_0."""
    me = ob.data
    attr = me.color_attributes.new('Col', 'BYTE_COLOR', 'CORNER')
    for poly in me.polygons:
        k = 1 - amp + random.random() * amp * 2
        for li in poly.loop_indices: attr.data[li].color = (k, k, k * 0.99, 1)

def local_place(ob, a, u, n, along, out, z):
    """Place un objet construit en repère façade (x = le long, y = vers l'intérieur) sur la façade a/u/n."""
    rot = math.atan2(u.y, u.x)
    out += SHIFT
    ob.matrix_world = Matrix.Translation((a.x + u.x * along + n.x * out, a.y + u.y * along + n.y * out, z)) @ Matrix.Rotation(rot, 4, 'Z')

# ---------------------------------------------------------------- volumes
bodies = {}
for k, pts in FP.items():
    ob = prism('bat_' + k, offset_poly(pts, WALLOFF), 0, HEIGHT[k], M['stone_' + k])
    bodies[k] = ob
    hip_roof('toit_' + k, offset_poly(pts, WALLOFF), HEIGHT[k], 3.0 if k != 'ouest1' else 2.7, 0.62, M['slate'])

def sidewalk():
    """Trottoir 2,6 m le long des fronts sud + retour le long de la rue à l'est, bordure 12 cm."""
    line = [FP['ouest2'][0], FP['ouest1'][0], FP['cafe'][0], FP['angle'][0], FP['angle'][3], FP['angle'][2]]
    W, H = 3.05, 0.12
    outer = []
    for i, p in enumerate(line):
        a = line[max(0, i - 1)]; b = line[min(len(line) - 1, i + 1)]
        u = (b - a).normalized(); n = Vector((u.y, -u.x))
        if 0 < i < len(line) - 1:
            u1 = (p - line[i - 1]).normalized(); u2 = (line[i + 1] - p).normalized()
            n1 = Vector((u1.y, -u1.x)); n2 = Vector((u2.y, -u2.x)); bis = (n1 + n2).normalized()
            outer.append(p + bis * (W / max(0.4, bis.dot(n1))))
        else:
            outer.append(p + n * W)
    inner = [p for p in line]
    bm = bmesh.new()
    ti = [bm.verts.new((p.x, p.y, H)) for p in inner]
    to = [bm.verts.new((p.x, p.y, H)) for p in outer]
    bo = [bm.verts.new((p.x, p.y, 0.0)) for p in outer]
    for i in range(len(line) - 1):
        bm.faces.new([ti[i], to[i], to[i + 1], ti[i + 1]])
        bm.faces.new([to[i], bo[i], bo[i + 1], to[i + 1]])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    for f in bm.faces:
        if f.normal.z < -0.5: f.normal_flip()
    ob = new_obj('trottoir', bm, M['pave'])
    # bordure de pierre (bande plus claire au bord)
    bm = bmesh.new()
    for i in range(len(line) - 1):
        a, b = outer[i], outer[i + 1]
        ai, bi = a + (inner[i] - a).normalized() * 0.18, b + (inner[i + 1] - b).normalized() * 0.18
        v = [bm.verts.new((q.x, q.y, H + 0.004)) for q in (a, b, bi, ai)]
        bm.faces.new(v)
    new_obj('bordure', bm, M['curb'])
    return line, outer

FRONT_LINE, CURB_LINE = sidewalk()

# ---------------------------------------------------------------- façades des voisins (ouvertures simples)
def neighbour_front(k, ia, ib, floors, z0=0.0, shop=True):
    pts = FP[k]; a, b = pts[ia], pts[ib]
    u, n = frame_of(a, b); length = (b - a).length
    nwin = max(1, int(length // 2.3))
    step = length / nwin
    bm = bmesh.new(); trims = bmesh.new()
    rot = math.atan2(u.y, u.x)
    def at(along, z, d=0.0):
        d += SHIFT
        return Vector((a.x + u.x * along + n.x * d, a.y + u.y * along + n.y * d, z))
    for i in range(nwin):
        c = step * (i + 0.5)
        for f, (zb, h) in enumerate(floors):
            w = 0.95
            box_bm(bm, w, 0.5, h, at(c, zb, 0.06), rot)  # creux de 0,2 m (la boîte traverse la façade)
            # appui saillant
            box_bm(trims, w + 0.24, 0.16, 0.08, at(c, zb - 0.08, 0.1), rot)
            # linteau
            box_bm(trims, w + 0.18, 0.1, 0.16, at(c, zb + h, 0.06), rot)
        if shop:
            box_bm(bm, step * 0.62, 0.6, 2.5, at(c, 0.0, 0.06), rot)
    if not BLOCKOUT:
        apply_bool(bodies[k], bm, 'cut_' + k)
        # cordon de pierre au-dessus du rez-de-chaussée et corniche
        box_bm(trims, length + 0.1, 0.14, 0.16, at(length / 2, 3.45, 0.06), rot)
        box_bm(trims, length + 0.2, 0.3, 0.22, at(length / 2, HEIGHT[k] - 0.22, 0.12), rot)
        new_obj('modenature_%s_%d' % (k, ia), trims, M['trim'])
        # vitres au fond des creux
        gl = bmesh.new()
        for i in range(nwin):
            c = step * (i + 0.5)
            for (zb, h) in floors:
                box_bm(gl, 0.95, 0.03, h, at(c, zb, -0.1), rot)
        new_obj('vitres_%s_%d' % (k, ia), gl, M['glass'])
        if shop:
            sg = bmesh.new(); sf = bmesh.new()
            for i in range(nwin):
                c = step * (i + 0.5); w = step * 0.62
                box_bm(sg, w, 0.03, 2.5, at(c, 0.0, -0.16), rot)
                box_bm(sf, w, 0.1, 0.5, at(c, 0.0, -0.1), rot)  # soubassement
                box_bm(sf, w, 0.1, 0.1, at(c, 2.4, -0.1), rot)
                for x in (c - w / 2 + 0.05, c, c + w / 2 - 0.05):
                    box_bm(sf, 0.08, 0.1, 2.5, at(x, 0.0, -0.1), rot)
            new_obj('vitrines_%s_%d' % (k, ia), sg, M['shopglass'])
            new_obj('devanture_%s_%d' % (k, ia), sf, M[{'ouest2': 'shop_sage', 'ouest1': 'shop_navy', 'angle': 'shop_cream'}[k]])
    else:
        bm.free(); trims.free()

UP = [(4.3, 1.75), (7.25, 1.6)]
neighbour_front('ouest2', 0, 3, UP)
neighbour_front('ouest1', 0, 3, [(4.1, 1.7), (6.9, 1.55)])
neighbour_front('angle', 0, 3, [(4.4, 1.8), (7.6, 1.7)])
neighbour_front('angle', 3, 2, [(4.4, 1.8), (7.6, 1.7)], shop=False)

# ---------------------------------------------------------------- le café (soin maximal)
a, b = FP['cafe'][0], FP['cafe'][3]
u, n = frame_of(a, b)
W = (b - a).length
door_u = (-a).dot(u)  # position de l'origine (seuil) le long de la façade
ROT = math.atan2(u.y, u.x)
def F(along, z, d=0.0):
    """Point en repère façade : along depuis l'angle ouest, d vers la rue (0 = nu du mur, qui est à 6 cm de l'emprise)."""
    d += WALLOFF
    return Vector((a.x + u.x * along + n.x * d, a.y + u.y * along + n.y * d, z))

cut = bmesh.new(); trim = bmesh.new(); glass = bmesh.new(); sglass = bmesh.new(); shop = bmesh.new(); inner = bmesh.new(); iron = bmesh.new()
# Rez-de-chaussée : grande baie de devanture en creux de 0,35 m.
SH0, SH1 = 0.30, W - 0.26
box_bm(cut, SH1 - SH0, 0.82, 3.2, F((SH0 + SH1) / 2, 0.0, -0.06), ROT)
# Étages : 2 × 2 fenêtres en creux, encadrements, appuis, garde-corps.
WIN = [W * 0.27, W * 0.73]
FLO = [(4.25, 1.85), (7.35, 1.65)]
for wu in WIN:
    for fi, (zb, h) in enumerate(FLO):
        box_bm(cut, 1.02, 0.5, h, F(wu, zb, 0.03), ROT)
        # encadrement en pierre claire (4 côtés), saillie 4 cm
        box_bm(trim, 0.14, 0.08, h + 0.14, F(wu - 0.58, zb - 0.07, 0.04), ROT)
        box_bm(trim, 0.14, 0.08, h + 0.14, F(wu + 0.58, zb - 0.07, 0.04), ROT)
        box_bm(trim, 1.3, 0.1, 0.2, F(wu, zb + h, 0.05), ROT)  # linteau
        box_bm(trim, 0.3, 0.12, 0.26, F(wu, zb + h - 0.04, 0.06), ROT)  # clé
        box_bm(trim, 1.42, 0.2, 0.08, F(wu, zb - 0.1, 0.1), ROT)  # appui
        # vitre et petit bois (croisillon) au fond du creux
        box_bm(glass, 1.0, 0.03, h, F(wu, zb, -0.2), ROT)
        box_bm(shop, 0.05, 0.05, h, F(wu, zb, -0.17), ROT)
        box_bm(shop, 1.0, 0.05, 0.05, F(wu, zb + h * 0.62, -0.17), ROT)
        box_bm(shop, 1.02, 0.06, 0.06, F(wu, zb, -0.17), ROT)
        if fi == 0:
            # garde-corps en fer forgé et jardinière fleurie
            box_bm(iron, 1.06, 0.03, 0.03, F(wu, zb + 0.82, 0.2), ROT)
            for j in range(9):
                box_bm(iron, 0.018, 0.018, 0.82, F(wu - 0.48 + j * 0.12, zb, 0.2), ROT)
# cordons et corniche
box_bm(trim, W + 0.12, 0.16, 0.2, F(W / 2, 3.5, 0.08), ROT)
box_bm(trim, W + 0.08, 0.12, 0.14, F(W / 2, 7.05, 0.06), ROT)
box_bm(trim, W + 0.3, 0.36, 0.26, F(W / 2, HEIGHT['cafe'] - 0.26, 0.16), ROT)
box_bm(trim, W + 0.16, 0.24, 0.12, F(W / 2, HEIGHT['cafe'] - 0.38, 0.1), ROT)
# chaînes d'angle (harpes) : blocs alternés aux deux bords
for edge in (0.12, W - 0.12):
    for i in range(20):
        z = 3.72 + i * 0.5
        if z > HEIGHT['cafe'] - 0.7: break
        w = 0.34 if i % 2 else 0.22
        x = edge + (w / 2 - 0.11) * (1 if edge < 1 else -1)
        box_bm(trim, w, 0.06, 0.46, F(x, z, 0.03), ROT)

# Devanture en bois (dans le creux) : soubassement, montants, imposte, enseigne, porte vitrée et marche.
D0, D1 = door_u - 0.45, door_u + 0.45  # porte de 0,8 m utiles + cadre
z_sill = 0.62
box_bm(shop, SH1 - SH0 + 0.16, 0.12, 0.16, F((SH0 + SH1) / 2, 3.04, 0.02), ROT)  # bandeau haut
box_bm(shop, SH1 - SH0 + 0.2, 0.2, 0.55, F((SH0 + SH1) / 2, 2.5, -0.02), ROT)  # enseigne / imposte pleine
for x in (SH0 + 0.06, D0, D1, SH1 - 0.06):
    box_bm(shop, 0.12, 0.16, 2.5, F(x, 0.0, -0.1), ROT)  # montants
for x0, x1 in ((SH0 + 0.12, D0 - 0.06), (D1 + 0.06, SH1 - 0.12)):
    box_bm(shop, x1 - x0, 0.14, z_sill, F((x0 + x1) / 2, 0.0, -0.12), ROT)  # soubassement à panneaux
    box_bm(shop, x1 - x0 - 0.12, 0.04, z_sill - 0.2, F((x0 + x1) / 2, 0.1, -0.04), ROT)  # panneau en relief
    box_bm(shop, x1 - x0 + 0.06, 0.2, 0.06, F((x0 + x1) / 2, z_sill, -0.08), ROT)  # tablette
    box_bm(sglass, x1 - x0, 0.02, 2.5 - z_sill - 0.06, F((x0 + x1) / 2, z_sill + 0.06, -0.2), ROT)
    # petits bois verticaux de la vitrine
    k = max(1, int((x1 - x0) // 0.62))
    for j in range(1, k + 1):
        if j < k + 1 and (x0 + j * (x1 - x0) / (k + 1)) < x1:
            box_bm(shop, 0.045, 0.05, 2.5 - z_sill, F(x0 + j * (x1 - x0) / (k + 1), z_sill, -0.17), ROT)
# porte vitrée (80 cm utiles), poignée, seuil et marche (l'entrée a une marche montante)
box_bm(shop, 0.9, 0.06, 0.1, F(door_u, 2.36, -0.22), ROT)
box_bm(shop, 0.1, 0.06, 2.2, F(door_u - 0.4, 0.16, -0.22), ROT)
box_bm(shop, 0.1, 0.06, 2.2, F(door_u + 0.4, 0.16, -0.22), ROT)
box_bm(shop, 0.8, 0.06, 0.32, F(door_u, 0.16, -0.22), ROT)
box_bm(sglass, 0.72, 0.02, 1.86, F(door_u, 0.48, -0.24), ROT)
box_bm(iron, 0.03, 0.05, 0.4, F(door_u + 0.3, 1.0, -0.16), ROT)
box_bm(trim, 1.1, 0.42, 0.16, F(door_u, 0.0, 0.05), ROT)  # marche en pierre
box_bm(trim, 1.0, 0.3, 0.16, F(door_u, 0.0, -0.3), ROT)  # seuil sous la porte
# intérieur chaud (lueur ambre discrète) : fond, comptoir, lampes
box_bm(inner, SH1 - SH0, 0.1, 3.0, F((SH0 + SH1) / 2, 0.0, -2.4), ROT)
box_bm(inner, SH1 - SH0 - 0.6, 0.6, 1.05, F((SH0 + SH1) / 2 - 0.3, 0.0, -1.9), ROT)
apply_bool(bodies['cafe'], cut, 'cut_cafe') if not BLOCKOUT else cut.free()
cafe_objs = []
if not BLOCKOUT:
    cafe_objs += [new_obj('cafe_modenature', trim, M['trim']), new_obj('cafe_vitres', glass, M['glass']), new_obj('cafe_vitrine', sglass, M['shopglass']),
                  new_obj('cafe_devanture', shop, M['shop']), new_obj('cafe_interieur', inner, M['interior']),
                  new_obj('cafe_fer', iron, M['iron'])]
    for i, x in enumerate((SH0 + 0.8, door_u - 0.9, D1 + 0.45)):
        sphere('cafe_lampe_%d' % i, 0.09, F(x, 2.15, -1.2), M['lamp'], seg=10)
else:
    for bm_ in (trim, glass, sglass, shop, inner, iron): bm_.free()

# ---------------------------------------------------------------- stores (toile bombée, épaisseur, lambrequin festonné)
def awning(name, u0, u1, z_top=3.18, depth=1.55, drop=0.62, valance=0.2):
    bm = bmesh.new()
    nu, nv = 14, 10
    th = 0.025
    rows = []
    for j in range(nv + 1):
        t = j / nv
        d = depth * t
        z = z_top - drop * (t ** 1.35) + 0.07 * math.sin(math.pi * t)  # légère courbure (bombé)
        row = []
        for i in range(nu + 1):
            x = u0 + (u1 - u0) * i / nu
            row.append((F(x, z, d), F(x, z - th, d)))
        rows.append(row)
    top = [[bm.verts.new(p[0]) for p in r] for r in rows]
    bot = [[bm.verts.new(p[1]) for p in r] for r in rows]
    for j in range(nv):
        for i in range(nu):
            bm.faces.new([top[j][i], top[j][i + 1], top[j + 1][i + 1], top[j + 1][i]])
            bm.faces.new([bot[j][i], bot[j + 1][i], bot[j + 1][i + 1], bot[j][i + 1]])
    # joues latérales
    for i in (0, nu):
        for j in range(nv):
            f = [top[j][i], top[j + 1][i], bot[j + 1][i], bot[j][i]]
            bm.faces.new(f if i == 0 else list(reversed(f)))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    ob = new_obj(name, bm, M['canvas'], smooth=True)
    # lambrequin festonné à l'avant
    bm = bmesh.new()
    zf = rows[-1][0][0].z
    nsc = max(4, int((u1 - u0) / 0.32))
    for s in range(nsc):
        x0 = u0 + (u1 - u0) * s / nsc; x1 = u0 + (u1 - u0) * (s + 1) / nsc
        pts = [F(x0, zf, depth + 0.005), F(x1, zf, depth + 0.005)]
        for k in range(7, -1, -1):
            t = k / 7
            pts.append(F(x0 + (x1 - x0) * t, zf - valance + 0.07 * (1 - math.sin(math.pi * t)) - 0.0, depth + 0.005))
        vs = [bm.verts.new(p) for p in pts]
        bm.faces.new(vs)
        vs2 = [bm.verts.new(p + Vector((n.x, n.y, 0)) * 0.012) for p in pts]
        bm.faces.new(list(reversed(vs2)))
    new_obj(name + '_feston', bm, M['canvas'])
    # bras du store
    for x in (u0 + 0.05, u1 - 0.05):
        bmi = bmesh.new()
        p0 = F(x, z_top - 0.9, 0.02); p1 = rows[-1][0][0]
        p1 = F(x, rows[-1][0][0].z - 0.02, depth - 0.02)
        mid = (p0 + p1) / 2; d = p1 - p0
        vs = box_bm(bmi, 0.025, 0.025, d.length, (0, 0, 0))
        bmesh.ops.translate(bmi, verts=vs, vec=(0, 0, -d.length / 2))
        rot = d.to_track_quat('Z', 'Y').to_matrix().to_4x4()
        bmesh.ops.transform(bmi, verts=vs, matrix=Matrix.Translation(mid) @ rot)
        new_obj(name + '_bras', bmi, M['iron'])
    return ob

if not BLOCKOUT:
    awning('store_gauche', SH0 - 0.05, door_u - 0.55)
    awning('store_droit', door_u - 0.5, SH1 + 0.05, z_top=3.18, depth=1.35)

# ---------------------------------------------------------------- terrasse : 2 tables, chaises, bac à fleurs, ardoise, bornes
def chair(name, along, out, face):
    """Chaise bistrot en rotin : assise 0,45 m, dossier arrondi, pieds fins."""
    bm = bmesh.new(); bmi = bmesh.new()
    seat = bmesh.ops.create_cone(bm, cap_ends=True, segments=14, radius1=0.2, radius2=0.2, depth=0.05)['verts']
    bmesh.ops.translate(bm, verts=seat, vec=(0, 0, 0.45))
    for k in range(7):  # barreaux du dossier
        ang = math.pi * (0.15 + 0.7 * k / 6)
        box_bm(bm, 0.03, 0.03, 0.4, (math.cos(ang) * 0.19, math.sin(ang) * 0.19, 0.47))
    for k in range(9):  # dossier arrondi (lisse supérieure)
        ang = math.pi * (0.1 + 0.8 * k / 8)
        box_bm(bm, 0.09, 0.04, 0.05, (math.cos(ang) * 0.19, math.sin(ang) * 0.19, 0.86), rot=ang + math.pi / 2)
    for (x, y) in ((0.13, 0.13), (-0.13, 0.13), (0.13, -0.13), (-0.13, -0.13)):
        box_bm(bmi, 0.025, 0.025, 0.45, (x, y, 0.0))
    ob = new_obj(name, bm, M['rattan']); ob2 = new_obj(name + '_pieds', bmi, M['iron'])
    for o in (ob, ob2):
        local_place(o, a, u, n, along, out, 0.12)
        o.matrix_world = o.matrix_world @ Matrix.Rotation(face, 4, 'Z')
    return ob

def table(name, along, out):
    bm = bmesh.new(); bmi = bmesh.new()
    t = bmesh.ops.create_cone(bm, cap_ends=True, segments=24, radius1=0.31, radius2=0.31, depth=0.03)['verts']
    bmesh.ops.translate(bm, verts=t, vec=(0, 0, 0.73))
    c = bmesh.ops.create_cone(bmi, cap_ends=True, segments=10, radius1=0.03, radius2=0.03, depth=0.7)['verts']
    bmesh.ops.translate(bmi, verts=c, vec=(0, 0, 0.37))
    d = bmesh.ops.create_cone(bmi, cap_ends=True, segments=16, radius1=0.2, radius2=0.16, depth=0.03)['verts']
    bmesh.ops.translate(bmi, verts=d, vec=(0, 0, 0.015))
    ob = new_obj(name, bm, M['marble']); ob2 = new_obj(name + '_pied', bmi, M['iron'])
    for o in (ob, ob2): local_place(o, a, u, n, along, out, 0.12)
    # deux verres posés (échelle)
    for k, (dx, dy) in enumerate(((0.1, 0.05), (-0.08, -0.1))):
        g = cyl(name + '_verre%d' % k, 0.03, 0.1, (0, 0, 0), M['lamp'] if k == 0 else M['white'], seg=8)
        local_place(g, a, u, n, along + dx, out + dy, 0.12 + 0.745)

def planter(name, along, out, length=1.05):
    bm = bmesh.new()
    box_bm(bm, length, 0.42, 0.46, (0, 0, 0))
    for i in range(5):
        box_bm(bm, 0.03, 0.44, 0.46, (-length / 2 + 0.05 + i * (length - 0.1) / 4, 0, 0))
    ob = new_obj(name, bm, M['wood']); local_place(ob, a, u, n, along, out, 0.12)
    s = box(name + '_terre', length - 0.06, 0.36, 0.02, (0, 0, 0.45), M['soil']); local_place(s, a, u, n, along, out, 0.12 + 0.44)
    # lavande : touffes ovales + épis
    for i in range(16):
        x = -length / 2 + 0.08 + random.random() * (length - 0.16); y = -0.14 + random.random() * 0.28
        h = 0.32 + random.random() * 0.16
        o = sphere(name + '_touffe%d' % i, 0.09, (0, 0, 0), M['leaf'], scale=(1, 1, 1.2), seg=8); local_place(o, a, u, n, along + x, out + y, 0.12 + 0.5)
        o = sphere(name + '_epi%d' % i, 0.04, (0, 0, 0), M['lavender'], scale=(1, 1, 3.2), seg=8); local_place(o, a, u, n, along + x, out + y, 0.12 + 0.5 + h * 0.55)

def pot(name, along, out):
    o = cyl(name, 0.2, 0.42, (0, 0, 0), M['curb'], seg=16, r2=0.24); local_place(o, a, u, n, along, out, 0.12)
    for i in range(9):
        ang = i * 2.4; r = 0.11 * (i % 3) / 2
        c = sphere(name + '_f%d' % i, 0.08, (0, 0, 0), M['pink'] if i % 3 else M['white'], seg=8)
        local_place(c, a, u, n, along + math.cos(ang) * r, out + math.sin(ang) * r, 0.12 + 0.48 + (i % 2) * 0.06)
    l = sphere(name + '_feuilles', 0.2, (0, 0, 0), M['leaf2'], scale=(1, 1, 0.55), seg=10); local_place(l, a, u, n, along, out, 0.12 + 0.44)

def window_box(name, wu, zb):
    o = box(name, 1.0, 0.2, 0.16, (0, 0, 0), M['wood']); local_place(o, a, u, n, wu, 0.2, zb + 0.02)
    for i in range(7):
        c = sphere(name + '_f%d' % i, 0.07, (0, 0, 0), [M['pink'], M['white'], M['leaf']][i % 3], seg=8)
        local_place(c, a, u, n, wu - 0.42 + i * 0.14, 0.2 + (i % 2) * 0.05, zb + 0.22)

def a_board(name, along, out):
    for s in (1, -1):
        bm = bmesh.new(); box_bm(bm, 0.5, 0.025, 0.78, (0, 0, 0))
        o = new_obj(name + ('a' if s > 0 else 'b'), bm, M['board'])
        local_place(o, a, u, n, along, out, 0.12)
        o.matrix_world = o.matrix_world @ Matrix.Translation((0, s * 0.11, 0)) @ Matrix.Rotation(s * 0.2, 4, 'X')
        bm = bmesh.new(); box_bm(bm, 0.56, 0.03, 0.05, (0, 0, 0.76)); box_bm(bm, 0.56, 0.03, 0.05, (0, 0, 0.0))
        box_bm(bm, 0.05, 0.03, 0.8, (0.27, 0, 0)); box_bm(bm, 0.05, 0.03, 0.8, (-0.27, 0, 0))
        f = new_obj(name + ('fa' if s > 0 else 'fb'), bm, M['wood'])
        f.matrix_world = o.matrix_world @ Matrix.Translation((0, s * 0.004, 0))

def bollard(name, p):
    o = cyl(name, 0.07, 0.75, (p.x, p.y, 0.0), M['iron'], seg=12)
    sphere(name + '_t', 0.075, (p.x, p.y, 0.77), M['iron'], seg=10)

def lantern(name, along):
    """Lanterne murale : potence en fer depuis le mur, lanterne suspendue."""
    bm = bmesh.new()
    box_bm(bm, 0.12, 0.06, 0.3, F(along, 3.75, 0.03), ROT)  # platine
    box_bm(bm, 0.03, 0.62, 0.03, F(along, 3.98, 0.31), ROT)  # potence
    box_bm(bm, 0.02, 0.02, 0.12, F(along, 3.86, 0.58), ROT)
    box_bm(bm, 0.22, 0.22, 0.04, F(along, 3.84, 0.58), ROT)  # chapeau
    box_bm(bm, 0.16, 0.16, 0.03, F(along, 3.5, 0.58), ROT)  # fond
    new_obj(name, bm, M['iron'])
    sphere(name + '_verre', 0.075, F(along, 3.67, 0.58), M['lamp'], scale=(1, 1, 1.5), seg=10)

if not BLOCKOUT:
    # Terrasse devant la vitrine de gauche (ouest), table + 3 chaises, table + 2 chaises.
    table('table_1', door_u - 2.25, 1.2)
    chair('chaise_1a', door_u - 2.25 - 0.48, 1.15, math.pi / 2 + 0.2)
    chair('chaise_1b', door_u - 2.25 + 0.48, 1.25, -math.pi / 2 - 0.1)
    chair('chaise_1c', door_u - 2.25, 1.75, math.pi)
    table('table_2', door_u - 1.05, 1.55)
    chair('chaise_2a', door_u - 1.05 - 0.46, 1.6, math.pi / 2)
    chair('chaise_2b', door_u - 1.05 + 0.25, 2.0, math.pi * 0.8)
    planter('bac_fleurs', door_u + 1.2, 0.42)
    pot('pot_gauche', -0.7, 0.38)
    a_board('ardoise', door_u + 0.72, 1.05)
    for wu in WIN: window_box('jardiniere_%d' % int(wu * 10), wu, FLO[0][0])
    lantern('lanterne', W - 0.1)
    for t in (0.18, 0.42, 0.66, 0.9):
        i = min(len(CURB_LINE) - 2, int(t * (len(CURB_LINE) - 1)))
        p = CURB_LINE[2] + (CURB_LINE[3] - CURB_LINE[2]) * t
        q = p + (FRONT_LINE[2] + (FRONT_LINE[3] - FRONT_LINE[2]) * t - p).normalized() * 0.32
        bollard('borne_%d' % int(t * 100), q)
    # bornes au-delà de l'angle
    for t in (0.35, 0.8):
        p = CURB_LINE[3] + (CURB_LINE[4] - CURB_LINE[3]) * t
        q = p + (FRONT_LINE[3] + (FRONT_LINE[4] - FRONT_LINE[3]) * t - p).normalized() * 0.32
        bollard('borne_angle_%d' % int(t * 100), q)
    # cheminées
    for k, s in (('cafe', 0.4), ('angle', 0.55), ('ouest1', 0.45), ('ouest2', 0.5)):
        pts = FP[k]; cx = sum(p.x for p in pts) / 4; cy = sum(p.y for p in pts) / 4
        box('cheminee_' + k, 0.7, 0.45, 2.0, (cx + random.uniform(-1, 1), cy + 2.0, HEIGHT[k] + 1.9), M['stone_' + k])
    # lucarne du café
    lu = box('lucarne', 1.0, 1.2, 1.35, (0, 0, 0), M['trim']); lu.matrix_world = Matrix.Translation(F(W * 0.5, HEIGHT['cafe'] + 0.55, -0.85)) @ Matrix.Rotation(ROT, 4, 'Z')
    lg = box('lucarne_vitre', 0.62, 0.05, 0.8, (0, 0, 0), M['glass']); lg.matrix_world = Matrix.Translation(F(W * 0.5, HEIGHT['cafe'] + 0.75, -0.25)) @ Matrix.Rotation(ROT, 4, 'Z')
    bm = bmesh.new()
    p0 = F(W * 0.5 - 0.62, HEIGHT['cafe'] + 1.88, -0.22); p1 = F(W * 0.5 + 0.62, HEIGHT['cafe'] + 1.88, -0.22); p2 = F(W * 0.5, HEIGHT['cafe'] + 2.45, -0.22)
    q0, q1, q2 = p0 + Vector((-n.x * 1.4, -n.y * 1.4, 0)), p1 + Vector((-n.x * 1.4, -n.y * 1.4, 0)), p2 + Vector((-n.x * 1.4, -n.y * 1.4, 0))
    vs = [bm.verts.new(p) for p in (p0, p1, p2, q0, q1, q2)]
    bm.faces.new([vs[0], vs[1], vs[2]]); bm.faces.new([vs[0], vs[2], vs[5], vs[3]]); bm.faces.new([vs[1], vs[4], vs[5], vs[2]])
    new_obj('lucarne_toit', bm, M['slate_dark'])

# légères variations de teinte de la pierre
for k, ob in bodies.items(): tint_faces(ob, 0.04)

# ---------------------------------------------------------------- repère « ancre » (seuil) + export
anchor = bpy.data.objects.new('ancre_seuil', None); col_root.objects.link(anchor)
anchor['lnglat_hint'] = 'P + O, voir src/lib/cafeScene.ts'
os.makedirs(os.path.dirname(OUT_BLEND), exist_ok=True); os.makedirs(os.path.dirname(OUT_GLB), exist_ok=True)
bpy.ops.wm.save_as_mainfile(filepath=OUT_BLEND)
bpy.ops.export_scene.gltf(filepath=OUT_GLB, export_format='GLB', export_apply=True, export_yup=True,
                          export_vertex_color='ACTIVE', export_lights=False, export_cameras=False)
print('OK', OUT_GLB, 'facade', round(W, 2), 'm, porte à', round(door_u, 2), 'm de l’angle ouest, rot', round(math.degrees(ROT), 1))
