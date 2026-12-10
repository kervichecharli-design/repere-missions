"""Aperçu Cycles du décor (vérification visuelle) : python blender/preview.py <fichier.blend> <sortie.png> [az_soleil alt_soleil]"""
import bpy, sys, math
from mathutils import Vector
args = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else sys.argv[1:]
bpy.ops.wm.open_mainfile(filepath=args[0])
sc = bpy.context.scene
az = float(args[2]) if len(args) > 2 else 225.0; alt = float(args[3]) if len(args) > 3 else 8.0
cam_d = bpy.data.cameras.new('cam'); cam_d.lens = 32; cam_d.clip_end = 2000
cam = bpy.data.objects.new('cam', cam_d); sc.collection.objects.link(cam)
target = Vector((-1.0, 0.5, 1.6)) if len(args) <= 5 else Vector(tuple(map(float, args[5].split(','))))
pos = Vector((6.5, -10.5, 6.0)) if len(args) <= 4 else Vector(tuple(map(float, args[4].split(','))))
cam.location = pos
cam.rotation_euler = (target - pos).to_track_quat('-Z', 'Y').to_euler()
sc.camera = cam
sun_d = bpy.data.lights.new('sun', 'SUN'); sun_d.energy = 4.0; sun_d.angle = math.radians(3); sun_d.color = (1.0, 0.82, 0.62)
sun = bpy.data.objects.new('sun', sun_d); sc.collection.objects.link(sun)
# azimut compté depuis le nord, sens horaire ; la lumière vient de cette direction
a = math.radians(az); h = math.radians(alt)
d = Vector((math.sin(a) * math.cos(h), math.cos(a) * math.cos(h), math.sin(h)))
sun.rotation_euler = (-d).to_track_quat('-Z', 'Y').to_euler()
w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True
w.node_tree.nodes['Background'].inputs[0].default_value = (0.62, 0.68, 0.78, 1); w.node_tree.nodes['Background'].inputs[1].default_value = 0.9
# sol de la place
bpy.ops.mesh.primitive_plane_add(size=80 if len(args) <= 5 else 400, location=(0, 0, -0.005))
g = bpy.context.active_object; m = bpy.data.materials.new('sol'); m.use_nodes = True
m.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (0.62, 0.58, 0.52, 1); g.data.materials.append(m)
sc.render.engine = 'CYCLES'; sc.cycles.samples = 24; sc.cycles.use_denoising = True
sc.render.resolution_x = 900; sc.render.resolution_y = 1100
sc.view_settings.view_transform = 'AgX'
sc.render.filepath = args[1]
bpy.ops.render.render(write_still=True)
print('rendu', args[1])
