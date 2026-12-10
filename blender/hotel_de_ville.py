"""
Hôtel de ville de Tours (Victor Laloux, 1904) — maquette d'architecte simplifiée, faite avec blender/kit.py.

Lancer :  python blender/hotel_de_ville.py

Sources : emprise OpenStreetMap (blender/data/hotel-de-ville-emprise-osm.json, ODbL), façade ~69 m sur la place
Jean-Jaurès, corps central à balcon et campanile à horloge, deux pavillons d'angle (Wikipédia « Hôtel de Ville, Tours »).
Interprété (aucune hauteur publiée trouvée) : corniche 17 m, pavillons 20 m, campanile ~46 m avec dôme et lanternon,
rythme des baies, toits à la Mansart. Pas de sculptures (atlantes, allégories) : seulement les volumes.
Repère local : u le long de la façade (vers l'est), v vers l'arrière (nord). Sortie : public/scene/hotel-de-ville.glb
"""
import sys, os, json, math
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import kit
from kit import face, quad_uv, box, octa, pyramid, dome, offset_ring, W
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__))
D = json.load(open(os.path.join(HERE, 'data', 'hotel-de-ville-emprise-osm.json')))
FP = [Vector(p) for p in D['ring'][:-1]]
kit.set_frame((3.435, -15.375), 11.12)

def ring_mansard(pts, z0, z1, inset, k='slate'):
    inner = offset_ring(pts, -inset)
    bm = kit.BM[k]
    lo = [bm.verts.new((p.x, p.y, z0)) for p in pts]; hi = [bm.verts.new((p.x, p.y, z1)) for p in inner]
    for i in range(len(pts)):
        j = (i + 1) % len(pts); bm.faces.new([lo[i], lo[j], hi[j], hi[i]])
    bm.faces.new([bm.verts.new((p.x, p.y, z1)) for p in inner])

def extrude(pts, z0, z1, k='stone', top=None):
    bm = kit.BM[k]
    lo = [bm.verts.new((p.x, p.y, z0)) for p in pts]; hi = [bm.verts.new((p.x, p.y, z1)) for p in pts]
    for i in range(len(pts)):
        j = (i + 1) % len(pts); bm.faces.new([lo[i], lo[j], hi[j], hi[i]])
    if top: kit.BM[top].faces.new([kit.BM[top].verts.new((p.x, p.y, z1)) for p in pts])

# 1. corps : emprise réelle avancée de 0,3 m (englobe le volume générique de 11 m), corniche 17 m, toit à la Mansart
base = offset_ring(FP, 0.3)
extrude(base, 0, 17)
extrude(offset_ring(FP, 0.75), 16.2, 17.2, 'trim')
ring_mansard(offset_ring(FP, 0.45), 17.2, 22.5, 2.6)

# 2. façade sur la place : segments (u0, u1, v du mur)
SEG = [(-36.3, -23.0, -1.1), (-21.8, -12.7, 1.0), (-9.6, 10.2, 0.2), (10.3, 21.0, 0.9), (22.6, 37.7, -0.5)]
def arch_win(k, u0, u1, vw, z0, z1, n=8):
    """Baie en plein cintre posée devant le mur (v = vw)."""
    r = (u1 - u0) / 2; cu = (u0 + u1) / 2; zs = z1 - r
    pts = [(u0, z0), (u1, z0)] + [(cu + r * math.cos(math.pi * i / n), zs + r * math.sin(math.pi * i / n)) for i in range(n + 1)]
    face(k, [W(u, vw, z) for u, z in pts])
def rect_win(k, u0, u1, vw, z0, z1):
    face(k, [W(u0, vw, z0), W(u1, vw, z0), W(u1, vw, z1), W(u0, vw, z1)])
for u0, u1, v in SEG:
    vw = v - 0.3 - 0.06
    n = max(1, round((u1 - u0) / 3.7)); step = (u1 - u0) / n
    box('shade', u0, u1, vw - 0.25, vw + 0.05, 0, 5.6, topk='trim')           # soubassement à refends
    box('trim', u0, u1, vw - 0.5, vw + 0.05, 6.0, 6.6, topk='trim')            # bandeau du 1er étage
    for i in range(n):
        a = u0 + i * step + step * 0.27; b = u0 + (i + 1) * step - step * 0.27
        arch_win('glass', a, b, vw - 0.27, 1.0, 4.9)
        rect_win('glass', a, b, vw - 0.02, 7.6, 12.4)
        face('trim', [W(a - 0.35, vw - 0.12, 12.4), W(b + 0.35, vw - 0.12, 12.4), W((a + b) / 2, vw - 0.12, 13.4)])  # fronton
        rect_win('glass', a + 0.15, b - 0.15, vw - 0.02, 14.0, 15.6)
# lucarnes sur le toit de façade
for u in [x * 3.7 for x in range(-9, 10)]:
    if -11 < u < 12: continue
    box('stone', u - 0.7, u + 0.7, 2.2, 3.2, 17.2, 20.0, topk='slate')
    rect_win('glass', u - 0.45, u + 0.45, 2.15, 17.8, 19.4)

# 3. pavillons d'angle : plus hauts, haut toit d'ardoise tronqué, fronton sculpté (volume seulement)
for (u0, u1) in ((-40.4, -22.0), (21.0, 39.0)):
    box('stone', u0, u1, -1.6, 13.0, 0, 20.5, topk='slate')
    box('trim', u0 - 0.4, u1 + 0.4, -2.0, 13.4, 19.6, 20.6, topk='slate')
    quad_uv('slate', (u0, -1.6, 20.6), (u1, -1.6, 20.6), (u1 - 3.5, 2.4, 29.5), (u0 + 3.5, 2.4, 29.5))
    quad_uv('slate', (u1, 13.0, 20.6), (u0, 13.0, 20.6), (u0 + 3.5, 9.0, 29.5), (u1 - 3.5, 9.0, 29.5))
    quad_uv('slate', (u1, -1.6, 20.6), (u1, 13.0, 20.6), (u1 - 3.5, 9.0, 29.5), (u1 - 3.5, 2.4, 29.5))
    quad_uv('slate', (u0, 13.0, 20.6), (u0, -1.6, 20.6), (u0 + 3.5, 2.4, 29.5), (u0 + 3.5, 9.0, 29.5))
    face('slate', [W(u0 + 3.5, 2.4, 29.5), W(u1 - 3.5, 2.4, 29.5), W(u1 - 3.5, 9.0, 29.5), W(u0 + 3.5, 9.0, 29.5)])
    cu = (u0 + u1) / 2
    face('trim', [W(cu - 6.5, -2.05, 20.6), W(cu + 6.5, -2.05, 20.6), W(cu, -2.05, 24.8)])   # fronton à statues
    arch_win('glass', cu - 1.6, cu + 1.6, -2.1, 15.0, 19.0, n=10)                           # grande baie en plein cintre
    for du in (-4.5, 4.5):
        rect_win('glass', cu + du - 1.0, cu + du + 1.0, -1.7, 7.6, 12.4)
        rect_win('glass', cu + du - 1.0, cu + du + 1.0, -1.7, 14.0, 17.8)
        arch_win('glass', cu + du - 1.0, cu + du + 1.0, -1.7, 1.0, 4.9)
    box('trim', cu - 1.0, cu + 1.0, -1.9, -1.6, 0, 5.4)                                   # porte d'angle

# 4. corps central : balcon sur atlantes, campanile à horloge, dôme et lanternon
box('stone', -9.9, 10.5, -0.4, 14.0, 0, 21.5, topk='trim')
box('trim', -10.3, 10.9, -0.8, 14.4, 20.8, 21.6, topk='slate')
box('trim', -6.0, 6.6, -2.4, -0.4, 6.0, 6.7, topk='trim')                                    # balcon
for u in (-5.2, -2.0, 2.6, 5.8):
    box('shade', u - 0.35, u + 0.35, -1.8, -1.1, 0, 6.0, topk='trim')                         # les quatre atlantes (volumes)
for u in (-4.0, 0.3, 4.6):
    arch_win('portal', u - 1.4, u + 1.4, -0.47, 0, 5.0)                                        # trois portes
    arch_win('glass', u - 1.1, u + 1.1, -0.47, 7.4, 13.0)
quad_uv('slate', (-10.3, -0.8, 21.6), (10.9, -0.8, 21.6), (8.0, 2.5, 25.5), (-7.4, 2.5, 25.5))
CU, CV = 0.3, 6.5
box('stone', CU - 4.2, CU + 4.2, CV - 4.2, CV + 4.2, 21.6, 34.0, topk='trim')
box('trim', CU - 4.7, CU + 4.7, CV - 4.7, CV + 4.7, 33.4, 34.4, topk='lead')
for (pu, pv) in ((CU - 4.2, CV - 4.2), (CU + 4.2, CV - 4.2), (CU - 4.2, CV + 4.2), (CU + 4.2, CV + 4.2)):
    box('trim', pu - 0.7, pu + 0.7, pv - 0.7, pv + 0.7, 21.6, 34.0, topk='trim')              # chaînes d'angle
# horloge (avant) : cadran clair dans un cercle sombre, entre Le Jour et La Nuit (volumes)
def disc(k, cu, vw, cz, r, n=24):
    face(k, [W(cu + r * math.cos(2 * math.pi * i / n), vw, cz + r * math.sin(2 * math.pi * i / n)) for i in range(n)])
disc('portal', CU, CV - 4.28, 28.8, 2.4); disc('trim', CU, CV - 4.34, 28.8, 1.9)
for du in (-3.1, 3.1): box('shade', CU + du - 0.4, CU + du + 0.4, CV - 4.9, CV - 4.2, 25.5, 31.0, topk='trim')
for side in ((CV + 4.28, 1),):
    disc('portal', CU, side[0], 28.8, 2.4)
dome('lead', CU, CV, 4.4, 34.4, 6.5, n=20)
octa('trim', CU, CV, 1.5, 40.6, 44.2)
dome('lead', CU, CV, 1.7, 44.2, 1.8, n=12, rings=3)
octa('trim', CU, CV, 0.18, 45.8, 48.5)

kit.export('hdv', os.path.join(HERE, '..', 'public', 'scene', 'hotel-de-ville.glb'), os.path.join(HERE, 'out', 'hotel-de-ville.blend'))
print('OK hôtel de ville', len(FP), 'sommets')
