"""Outils communs des monuments faits main (cadre local u/v, matériaux mats, primitives). Voir cathedrale.py."""
import bpy, bmesh, math, os
from mathutils import Vector
C = Vector((0, 0)); CA, SA = 1.0, 0.0
def set_frame(c, ang_deg):
    global C, CA, SA
    C = Vector(c); CA, SA = math.cos(math.radians(ang_deg)), math.sin(math.radians(ang_deg))
def W(u, v, z=0.0):
    return Vector((C.x + u * CA - v * SA, C.y + u * SA + v * CA, z))

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene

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
def make_mats():
  return {
    'stone': mat('tuffeau', '#efe7d6'),
    'trim': mat('tuffeau_clair', '#f7f1e4'),
    'shade': mat('tuffeau_ombre', '#ddd2bd'),
    'slate': mat('ardoise', '#7b8392', 0.8),
    'lead': mat('plomb', '#8f98a5', 0.7),
    'glass': mat('vitrail', '#353b4b', 0.75, emit='#ffb565', es=0.0),
    'portal': mat('portail', '#4a443d', 0.9),
}
MATS = make_mats()
BM = {k: bmesh.new() for k in MATS}
def reset():
    global MATS, BM
    bpy.ops.wm.read_factory_settings(use_empty=True)
    MATS = make_mats(); BM = {k: bmesh.new() for k in MATS}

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
def export(name, out_glb, out_blend):
    col = bpy.data.collections.new(name); bpy.context.scene.collection.children.link(col)
    for k, bm in BM.items():
        if not bm.faces: continue
        bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=0.001)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        me = bpy.data.meshes.new(name + '_' + k); bm.to_mesh(me); bm.free()
        me.materials.append(MATS[k])
        ob = bpy.data.objects.new(name + '_' + k, me); col.objects.link(ob)
    os.makedirs(os.path.dirname(out_blend), exist_ok=True)
    bpy.ops.wm.save_as_mainfile(filepath=out_blend)
    bpy.ops.export_scene.gltf(filepath=out_glb, export_format='GLB', export_apply=True, export_yup=True, export_lights=False, export_cameras=False)

# ---- volumes génériques (emprise réelle en mètres) ----
def extrude(pts, z0, z1, k='stone', top=None):
    bm = BM[k]
    lo = [bm.verts.new((p.x, p.y, z0)) for p in pts]; hi = [bm.verts.new((p.x, p.y, z1)) for p in pts]
    for i in range(len(pts)):
        j = (i + 1) % len(pts); bm.faces.new([lo[i], lo[j], hi[j], hi[i]])
    if top: BM[top].faces.new([BM[top].verts.new((p.x, p.y, z1)) for p in pts])
def ring_roof(pts, z0, z1, inset, k='slate'):
    """Toit à pans réguliers (Mansart ou croupe) : de l'emprise à z0 vers l'emprise rentrée à z1."""
    inner = offset_ring(pts, -inset)
    bm = BM[k]
    lo = [bm.verts.new((p.x, p.y, z0)) for p in pts]; hi = [bm.verts.new((p.x, p.y, z1)) for p in inner]
    for i in range(len(pts)):
        j = (i + 1) % len(pts); bm.faces.new([lo[i], lo[j], hi[j], hi[i]])
    bm.faces.new([bm.verts.new((p.x, p.y, z1)) for p in inner])
def cone(k, cu, cv, r, z0, z1, n=20):
    pyramid(k, cu, cv, r, z0, z1, n=n, rot=0)
def cyl(k, cu, cv, r, z0, z1, n=20, top=True):
    octa(k, cu, cv, r, z0, z1, n=n, top=top, rot=0)
def arch_win(k, u0, u1, vw, z0, z1, n=8):
    r = (u1 - u0) / 2; cu = (u0 + u1) / 2; zs = z1 - r
    pts = [(u0, z0), (u1, z0)] + [(cu + r * math.cos(math.pi * i / n), zs + r * math.sin(math.pi * i / n)) for i in range(n + 1)]
    face(k, [W(u, vw, z) for u, z in pts])
def rect_win(k, u0, u1, vw, z0, z1):
    face(k, [W(u0, vw, z0), W(u1, vw, z0), W(u1, vw, z1), W(u0, vw, z1)])
def wall_windows(pts, z_rows, k='glass', step=3.6, wfrac=0.42, arch=False, off=0.06, min_len=4.0):
    """Baies régulières sur chaque côté de l'emprise (posées juste devant le mur)."""
    n = len(pts); area = sum(pts[i].x * pts[(i + 1) % n].y - pts[(i + 1) % n].x * pts[i].y for i in range(n)) / 2
    s = 1 if area > 0 else -1
    for i in range(n):
        a, b = pts[i], pts[(i + 1) % n]; e = b - a; L = e.length
        if L < min_len: continue
        t = e / L; nrm = Vector((t.y, -t.x)) * s * off
        m = max(1, int(L // step)); sp = L / m
        for j in range(m):
            c = a + t * (sp * (j + 0.5)); hw = sp * wfrac / 2
            for z0, z1 in z_rows:
                p0, p1 = c - t * hw + nrm, c + t * hw + nrm
                if arch:
                    r = hw; zs = z1 - r; pp = [(p0, z0), (p1, z0)] + [(c + t * (r * math.cos(math.pi * q / 8)) + nrm, zs + r * math.sin(math.pi * q / 8)) for q in range(9)]
                    vs = [Vector((p.x, p.y, z)) for p, z in pp]
                else:
                    vs = [Vector((p0.x, p0.y, z0)), Vector((p1.x, p1.y, z0)), Vector((p1.x, p1.y, z1)), Vector((p0.x, p0.y, z1))]
                bm = BM[k]
                try: bm.faces.new([bm.verts.new(v) for v in vs])
                except ValueError: pass
def ring_of(data):
    r = [Vector(p) for p in data['ring']]
    if (r[0] - r[-1]).length < 1e-6: r = r[:-1]
    return r
