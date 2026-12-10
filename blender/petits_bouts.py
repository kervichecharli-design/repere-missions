"""
Deux « petits bouts » d'après la planche validée : le jaune (mochi rond) et le lilas (à mèche).
Lancer :  python blender/petits_bouts.py
Sorties : blender/out/petits-bouts.blend (source) et public/scene/petits-bouts.glb.

Échelle réelle : ~0,42 m de haut (à peu près la hauteur d'une assise de chaise).
Regard vers −Y dans Blender (= +Z dans three.js).
Animations (pistes NLA, exportées en clips glTF « <nom>.<clip> ») :
  walk  : cycle de marche sur place, 2 pas en 0,6 s, pas de 0,11 m → vitesse nominale 0,367 m/s.
          Le pied d'appui recule en ligne droite à cette vitesse : si l'appli avance le personnage
          à v et joue le clip à v / 0,367, les pieds ne glissent pas.
  idle  : pose d'arrêt (respiration, clignement).
  stop  : transition marche → arrêt (tassement puis rebond).
  hop   : petit bond ponctuel.
"""
import bpy, bmesh, math, os
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__))
OUT_BLEND = os.path.join(HERE, 'out', 'petits-bouts.blend')
OUT_GLB = os.path.join(HERE, '..', 'public', 'scene', 'petits-bouts.glb')
FPS = 30
STRIDE = 0.11          # longueur d'un pas (m)
CYCLE = 18             # images pour 2 pas
V_NOMINAL = 2 * STRIDE / (CYCLE / FPS)

bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
sc.render.fps = FPS

def hexc(h): return tuple(int(h[i:i + 2], 16) / 255 for i in (1, 3, 5))
def mat(name, rgb, rough=1.0, sheen=0.0, sheen_tint=None):
    m = bpy.data.materials.new(name); m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (*[c ** 2.2 for c in rgb], 1)
    b.inputs['Roughness'].default_value = rough
    b.inputs['Specular IOR Level'].default_value = 0.15
    if sheen:
        b.inputs['Sheen Weight'].default_value = sheen
        b.inputs['Sheen Roughness'].default_value = 0.6
        if sheen_tint: b.inputs['Sheen Tint'].default_value = (*sheen_tint, 1)
    return m

INK = mat('encre_yeux', hexc('#2a1f1c'), 0.35)
SHINE = mat('reflet_yeux', hexc('#ffffff'), 0.5)
BLUSH = mat('joues', hexc('#f2a0a6'), 1.0)

def mesh_obj(name, bm, material, parent=None, smooth=True):
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    if smooth:
        for p in me.polygons: p.use_smooth = True
    ob = bpy.data.objects.new(name, me); sc.collection.objects.link(ob)
    me.materials.append(material)
    if parent: ob.parent = parent
    return ob

def empty(name, parent=None, loc=(0, 0, 0)):
    ob = bpy.data.objects.new(name, None); sc.collection.objects.link(ob)
    ob.location = loc
    if parent: ob.parent = parent
    return ob

def ellipsoid(name, r, c, material, parent=None, seg=24, flat_bottom=None):
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=seg, v_segments=seg // 2, radius=1.0)
    for v in bm.verts:
        x, y, z = v.co
        if flat_bottom is not None and z < flat_bottom:
            # dessous aplati et arrondi (corps posé, moelleux)
            z = flat_bottom + (z - flat_bottom) * 0.25
        v.co = Vector((x * r[0], y * r[1], z * r[2])) + Vector(c)
    return mesh_obj(name, bm, material, parent)

def build(name, color, foot_color, size, shape='mochi'):
    """Crée un personnage ; renvoie les nœuds animés."""
    W, D, H = size  # largeur, profondeur, hauteur du corps (m)
    body_mat = mat(name + '_feutre', hexc(color), 1.0, sheen=0.7, sheen_tint=(1, 1, 1))
    foot_mat = mat(name + '_pattes', hexc(foot_color), 1.0, sheen=0.5)
    root = empty(name)
    rig = empty(name + '_rig', root)
    body = empty(name + '_corps', rig, (0, 0, 0.045))  # pivot au sol du corps : écrasement depuis le bas
    flat = -0.55 if shape == 'mochi' else -0.7
    zc = H / 2 * (1 - (1 + flat) * 0.0)
    shell = ellipsoid(name + '_peau', (W / 2, D / 2, H / 2), (0, 0, H / 2 * 0.96), body_mat, body, flat_bottom=flat)
    if shape == 'meche':
        # mèche enroulée sur le dessus (planche : lilas à mèche)
        bm = bmesh.new()
        bmesh.ops.create_cone(bm, cap_ends=True, segments=16, radius1=0.055, radius2=0.0, depth=0.12)
        for v in bm.verts:
            t = (v.co.z + 0.06) / 0.12
            v.co.y += 0.05 * t * t  # recourbée vers l'arrière
            v.co.x += 0.015 * math.sin(t * 3)
        bmesh.ops.translate(bm, verts=bm.verts, vec=(0.01, 0.02, H * 0.96 + 0.035))
        mesh_obj(name + '_meche', bm, body_mat, body)
    # visage (enfants du corps : suit le rebond et l'écrasement)
    ez = H * 0.56; ex = W * 0.16; ey = -D / 2 * 0.93
    eyes = []
    for s in (-1, 1):
        e = ellipsoid(name + '_oeil_' + ('g' if s < 0 else 'd'), (0.03, 0.02, 0.036), (s * ex, ey, ez), INK, body, seg=16)
        ellipsoid(name + '_reflet_' + ('g' if s < 0 else 'd'), (0.009, 0.006, 0.009), (s * ex + 0.01, ey - 0.018, ez + 0.013), SHINE, body, seg=8)
        ellipsoid(name + '_joue_' + ('g' if s < 0 else 'd'), (0.03, 0.01, 0.018), (s * W * 0.3, ey * 0.86, ez - 0.05), BLUSH, body, seg=12)
        eyes.append(e)
    # sourire : arc de tore
    bm = bmesh.new()
    seg = 10
    for i in range(seg + 1):
        a = math.pi * (0.15 + 0.7 * i / seg)
        c = Vector((math.cos(a) * 0.022, ey - 0.004, ez - 0.035 - math.sin(a) * 0.012))
        r = bmesh.ops.create_icosphere(bm, subdivisions=1, radius=0.0055)
        bmesh.ops.translate(bm, verts=r['verts'], vec=c)
    mesh_obj(name + '_sourire', bm, INK, body)
    feet = []
    for s in (-1, 1):
        f = ellipsoid(name + '_patte_' + ('g' if s < 0 else 'd'), (0.042, 0.052, 0.03), (0, 0, 0.03), foot_mat, rig, seg=14)
        f.location = (s * W * 0.22, 0, 0)
        feet.append(f)
    return dict(root=root, rig=rig, body=body, feet=feet, eyes=eyes, W=W)

def key(ob, path, frame, value, index=-1):
    if path == 'location': ob.location = value
    elif path == 'rotation_euler': ob.rotation_euler = value
    elif path == 'scale': ob.scale = value
    ob.keyframe_insert(data_path=path, frame=frame)

def push(ob, clip):
    """Range l'action courante de l'objet dans une piste NLA nommée clip."""
    ad = ob.animation_data
    if not ad or not ad.action: return
    act = ad.action; act.name = ob.name + '|' + clip
    for fc in getattr(act, 'fcurves', []):
        for kp in fc.keyframe_points: kp.interpolation = 'LINEAR'
    tr = ad.nla_tracks.new(); tr.name = clip
    st = tr.strips.new(clip, int(act.frame_range[0]), act)
    ad.action = None

def linearize(ob):
    ad = ob.animation_data
    if not ad or not ad.action: return
    act = ad.action
    curves = []
    if hasattr(act, 'layers') and len(act.layers):
        for layer in act.layers:
            for strip in layer.strips:
                for bag in strip.channelbags:
                    curves += list(bag.fcurves)
    else:
        curves = list(act.fcurves)
    for fc in curves:
        for kp in fc.keyframe_points: kp.interpolation = 'LINEAR'

def neutral(c):
    for i, f in enumerate(c['feet']):
        f.location = ((-1 if i == 0 else 1) * c['W'] * 0.22, 0, 0)
    c['body'].location = (0, 0, 0.045); c['body'].rotation_euler = (0, 0, 0); c['body'].scale = (1, 1, 1)
    c['rig'].location = (0, 0, 0)
    for e in c['eyes']: e.scale = (1, 1, 1)

def anim_walk(c, name):
    neutral(c)
    L = STRIDE
    for fr in range(CYCLE + 1):
        ph = fr / CYCLE  # 0..1 pour 2 pas
        for i, f in enumerate(c['feet']):
            p = (ph + (0.5 if i else 0.0)) % 1.0
            if p < 0.5:  # appui : recule linéairement (vers +Y = arrière), au sol
                y = -L / 2 + L * (p / 0.5); z = 0.0
            else:        # envol : revient devant avec un petit lever
                q = (p - 0.5) / 0.5; s = q * q * (3 - 2 * q)
                y = L / 2 - L * s; z = 0.032 * math.sin(math.pi * q)
            key(f, 'location', fr + 1, ((-1 if i == 0 else 1) * c['W'] * 0.22, y, z))
        a = 2 * math.pi * ph
        bob = 0.012 * abs(math.sin(a))        # haut au milieu de chaque appui
        key(c['body'], 'location', fr + 1, (0, 0, 0.045 + bob))
        key(c['body'], 'rotation_euler', fr + 1, (0.07, math.sin(a) * 0.07, math.sin(a) * 0.03))
        sq = 1 - 0.035 * abs(math.cos(a))     # léger tassement au contact
        key(c['body'], 'scale', fr + 1, (1 + (1 - sq) * 0.6, 1 + (1 - sq) * 0.6, sq))
    for ob in [c['body']] + c['feet']: linearize(ob); push(ob, name + '.walk')

def anim_idle(c, name):
    neutral(c)
    N = 90
    for fr in (1, 23, 46, 68, 91):
        t = (fr - 1) / N
        s = 1 + 0.022 * math.sin(2 * math.pi * t)
        key(c['body'], 'scale', fr, (1 - (s - 1) * 0.5, 1 - (s - 1) * 0.5, s))
    for e in c['eyes']:
        for fr, k in ((1, 1), (58, 1), (60, 0.12), (62, 1), (91, 1)):
            key(e, 'scale', fr, (1, 1, k))
    for i, f in enumerate(c['feet']):
        key(f, 'location', 1, ((-1 if i == 0 else 1) * c['W'] * 0.22, 0, 0)); key(f, 'location', 91, ((-1 if i == 0 else 1) * c['W'] * 0.22, 0, 0))
    key(c['body'], 'location', 1, (0, 0, 0.045)); key(c['body'], 'location', 91, (0, 0, 0.045))
    key(c['body'], 'rotation_euler', 1, (0, 0, 0)); key(c['body'], 'rotation_euler', 91, (0, 0, 0))
    for ob in [c['body']] + c['feet'] + c['eyes']: push(ob, name + '.idle')

def anim_stop(c, name):
    neutral(c)
    seq = ((1, 1.0, 0.05), (4, 0.9, 0.0), (8, 1.03, -0.02), (12, 1.0, 0.0))
    for fr, s, lean in seq:
        key(c['body'], 'scale', fr, (1 + (1 - s) * 0.6, 1 + (1 - s) * 0.6, s))
        key(c['body'], 'rotation_euler', fr, (lean, 0, 0))
    for ob in [c['body']]: push(ob, name + '.stop')

def anim_hop(c, name):
    neutral(c)
    seq = ((1, 0.0, 1.0), (4, 0.0, 0.86), (8, 0.11, 1.08), (11, 0.05, 1.02), (13, 0.0, 0.9), (16, 0.0, 1.0))
    for fr, z, s in seq:
        key(c['rig'], 'location', fr, (0, 0, z))
        key(c['body'], 'scale', fr, (1 + (1 - s) * 0.6, 1 + (1 - s) * 0.6, s))
    for ob in (c['rig'], c['body']): push(ob, name + '.hop')

chars = {
    'jaune': build('jaune', '#f3d36b', '#e3bd4f', (0.46, 0.42, 0.36), 'mochi'),
    'lilas': build('lilas', '#c5b0e4', '#ad97d4', (0.4, 0.38, 0.38), 'meche'),
}
chars['lilas']['root'].location = (0.8, 0, 0)
for n, c in chars.items():
    anim_walk(c, n); anim_idle(c, n); anim_stop(c, n); anim_hop(c, n)
    neutral(c)

os.makedirs(os.path.dirname(OUT_BLEND), exist_ok=True); os.makedirs(os.path.dirname(OUT_GLB), exist_ok=True)
bpy.ops.wm.save_as_mainfile(filepath=OUT_BLEND)
bpy.ops.export_scene.gltf(filepath=OUT_GLB, export_format='GLB', export_yup=True, export_animations=True,
                          export_animation_mode='NLA_TRACKS', export_force_sampling=True, export_frame_step=1,
                          export_optimize_animation_size=False, export_lights=False, export_cameras=False)
print('OK', OUT_GLB, 'vitesse nominale', round(V_NOMINAL, 3), 'm/s')
