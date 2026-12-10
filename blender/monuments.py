"""
Monuments secondaires de Tours, générés avec blender/kit.py à partir de l'emprise OpenStreetMap réelle
(blender/data/<nom>-emprise-osm.json, ODbL) et de quelques réglages par monument.

Lancer :  python blender/monuments.py [nom ...]      → public/scene/<nom>.glb

Réel : emprise au sol, position, orientation ; hauteurs OSM quand elles existent (tour Charlemagne 48 m,
tour de l'Horloge 50 m). Interprété : tout le reste (corniches, toits, dômes, baies), silhouette seulement,
sans sculpture. Repère : origine = centre de l'emprise (champ « origin »), X est, Y nord, Z haut.
"""
import sys, os, json, math
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import kit
from kit import face, quad_uv, box, octa, pyramid, dome, offset_ring, W, extrude, ring_roof, cone, cyl, wall_windows, arch_win, ring_of
from mathutils import Vector
HERE = os.path.dirname(os.path.abspath(__file__))
def load(n): return json.load(open(os.path.join(HERE, 'data', f'{n}-emprise-osm.json')))

def charlemagne():
    """Tour Charlemagne (XIe–XIIe s.) : tour romane massive, reste de l'ancienne collégiale. Hauteur OSM 48 m."""
    fp = ring_of(load('charlemagne'))
    kit.set_frame((3.7, 0.5), 13.9)
    base = offset_ring(fp, 0.3)
    extrude(base, 0, 9, 'shade', top='slate')              # vestiges et chapelles basses autour
    box('stone', -6.0, 6.0, -5.2, 5.2, 0, 44.0, topk='trim')  # la tour (≈ 12 × 10 m), corniche à 44 m
    for z0 in (14.0, 24.0, 33.5):
        box('trim', -6.25, 6.25, -5.45, 5.45, z0, z0 + 0.5, topk='trim')
    for side in (-1, 1):
        for u in (-3.4, 0, 3.4):
            arch_win('glass', u - 0.9, u + 0.9, side * 5.28, 26.0, 31.5) if side < 0 else None
            arch_win('portal', u - 1.1, u + 1.1, -5.28, 16.0, 22.0) if side > 0 else None
            arch_win('glass', u - 0.9, u + 0.9, -5.28, 35.5, 41.5) if side > 0 else None
    for v in (-2.4, 2.4):
        face('glass', [W(-6.08, v - 0.8, 35.5), W(-6.08, v + 0.8, 35.5), W(-6.08, v + 0.8, 41.0), W(-6.08, v - 0.8, 41.0)])
        face('glass', [W(6.08, v + 0.8, 35.5), W(6.08, v - 0.8, 35.5), W(6.08, v - 0.8, 41.0), W(6.08, v + 0.8, 41.0)])
    for (pu, pv) in ((-6, -5.2), (6, -5.2), (-6, 5.2), (6, 5.2)):
        box('stone', pu - 0.8, pu + 0.8, pv - 0.8, pv + 0.8, 0, 41.0, topk='trim')   # contreforts d'angle
    pyramid('slate', 0, 0, 7.4, 44.0, 48.0)
    return 'tour-charlemagne'

def horloge():
    """Tour de l'Horloge (ancienne tour de la collégiale Saint-Martin), couronnée d'un dôme. Hauteur OSM 50 m."""
    fp = ring_of(load('horloge'))
    kit.set_frame((0.5, 1.0), 11.5)
    extrude(offset_ring(fp, 0.3), 0, 37.5, 'stone', top='trim')
    for z0 in (11.0, 22.0, 31.0):
        extrude(offset_ring(fp, 0.55), z0, z0 + 0.6, 'trim', top='trim')
    wall_windows(offset_ring(fp, 0.3), [(24.0, 29.5), (32.5, 36.5)], step=4.2, wfrac=0.38, arch=True)
    wall_windows(offset_ring(fp, 0.3), [(0.0, 6.5)], k='portal', step=6.0, wfrac=0.4, arch=True, min_len=8)
    octa('trim', 0, 0, 5.2, 37.5, 39.0, n=8)
    dome('slate', 0, 0, 5.0, 39.0, 6.5, n=20)
    octa('trim', 0, 0, 1.3, 45.5, 48.2, n=8)
    dome('lead', 0, 0, 1.45, 48.2, 1.4, n=12, rings=3)
    octa('trim', 0, 0, 0.15, 49.6, 51.0, n=6)
    # cadran de l'horloge, côté rue des Halles (sud)
    n = 24
    face('portal', [W(1.8 * math.cos(2 * math.pi * i / n), -6.5, 33.8 + 1.8 * math.sin(2 * math.pi * i / n)) for i in range(n)])
    return 'tour-horloge'

def saint_martin():
    """Basilique Saint-Martin (Laloux, 1886–1924), néo-byzantine : nef couverte, dôme sur tambour, statue de saint Martin."""
    fp = ring_of(load('saint-martin'))
    kit.set_frame((0.0, 0.0), 80.2)   # u = axe long (vers le nord-nord-est), v = travers
    base = offset_ring(fp, 0.3)
    extrude(base, 0, 13.0, 'stone')
    extrude(offset_ring(fp, 0.7), 12.4, 13.3, 'trim')
    ring_roof(offset_ring(fp, 0.5), 13.3, 15.0, 2.2, 'lead')
    wall_windows(base, [(6.0, 11.0)], step=4.5, wfrac=0.36, arch=True)
    # nef haute couverte en berceau (plomb), de la façade au chevet
    box('stone', -28.0, 26.0, -6.2, 6.2, 13.0, 21.0, topk='trim')
    for i in range(10):
        a0, a1 = math.pi * i / 10, math.pi * (i + 1) / 10
        quad_uv('lead', (-28.0, -6.4 * math.cos(a0), 21.0 + 3.4 * math.sin(a0)), (26.0, -6.4 * math.cos(a0), 21.0 + 3.4 * math.sin(a0)),
                (26.0, -6.4 * math.cos(a1), 21.0 + 3.4 * math.sin(a1)), (-28.0, -6.4 * math.cos(a1), 21.0 + 3.4 * math.sin(a1)))
    for u in range(-24, 24, 5):
        arch_win('glass', u - 1.0, u + 1.0, -6.28, 14.5, 19.5); arch_win('glass', u + 1.0, u - 1.0, 6.28, 14.5, 19.5)
    # façade : grand arc d'entrée
    face('portal', [W(-28.1, v, z) for v, z in [(-3.2, 0), (3.2, 0)] + [(3.2 * math.cos(math.pi * q / 10), 7.0 + 3.2 * math.sin(math.pi * q / 10)) for q in range(11)]][::-1])
    # croisée : tambour à baies, dôme, lanternon, statue (volume)
    CU = 2.0
    cyl('stone', CU, 0, 8.2, 21.0, 30.0, n=24)
    for i in range(12):
        a = 2 * math.pi * i / 12; d = Vector((-math.sin(a), math.cos(a)))
        pu, pv = CU + 8.27 * math.cos(a), 8.27 * math.sin(a)
        face('glass', [W(pu - d.x * 0.9, pv - d.y * 0.9, 23.0), W(pu + d.x * 0.9, pv + d.y * 0.9, 23.0), W(pu + d.x * 0.9, pv + d.y * 0.9, 27.5), W(pu, pv, 28.4), W(pu - d.x * 0.9, pv - d.y * 0.9, 27.5)])
    cyl('trim', CU, 0, 8.7, 30.0, 31.0, n=24)
    dome('lead', CU, 0, 8.3, 31.0, 9.0, n=24, rings=7)
    cyl('trim', CU, 0, 1.8, 40.0, 43.5, n=10)
    dome('lead', CU, 0, 2.0, 43.5, 1.6, n=12, rings=3)
    cyl('shade', CU, 0, 0.55, 45.1, 48.6, n=8)           # saint Martin (silhouette)
    return 'basilique-saint-martin'

def chateau():
    """Château de Tours : logis des Gouverneurs (XVe s.) et deux tours rondes à toits coniques."""
    fp = ring_of(load('chateau'))
    kit.set_frame((0, 0), 96.8)
    # logis : emprise sans les tours (côtés longs), toit d'ardoise très pentu
    logis = [Vector(p) for p in [(-16.79, 20.26), (-11.63, -22.93), (-1.64, -21.71), (2.46, -17.14), (-1.57, 15.73), (-6.93, 21.28)]]
    extrude(offset_ring(logis, 0.3), 0, 11.0, 'stone')
    extrude(offset_ring(logis, 0.6), 10.5, 11.2, 'trim')
    ring_roof(offset_ring(logis, 0.5), 11.2, 21.0, 3.6)
    wall_windows(offset_ring(logis, 0.3), [(1.2, 4.2), (6.0, 9.6)], step=4.0, wfrac=0.34)
    for (cx, cy, r, h) in ((2.7, -21.3, 4.6, 19.0), (-2.6, 22.2, 4.9, 22.0)):
        p = Vector((cx, cy)); bm = kit.BM['stone']
        o = [(cx + (r + 0.3) * math.cos(2 * math.pi * i / 20), cy + (r + 0.3) * math.sin(2 * math.pi * i / 20)) for i in range(20)]
        extrude([Vector(q) for q in o], 0, h, 'stone')
        extrude([Vector((cx + (r + 0.9) * math.cos(2 * math.pi * i / 20), cy + (r + 0.9) * math.sin(2 * math.pi * i / 20))) for i in range(20)], h - 1.2, h, 'trim', top='trim')  # mâchicoulis
        bmv = kit.BM['slate']; ring = [bmv.verts.new((cx + (r + 1.0) * math.cos(2 * math.pi * i / 20), cy + (r + 1.0) * math.sin(2 * math.pi * i / 20), h)) for i in range(20)]
        tip = bmv.verts.new((cx, cy, h + 2.1 * r))
        for i in range(20): bmv.faces.new([ring[i], ring[(i + 1) % 20], tip])
    return 'chateau-de-tours'

def gare():
    """Gare de Tours (Laloux, 1898) : façade à deux grandes verrières en arc entre trois pavillons à statues, halles voûtées."""
    fp = ring_of(load('gare'))
    kit.set_frame((-7.6, 8.5), 36.8)   # u le long de la façade (place du Général-Leclerc), v vers la place (−v : les quais)
    extrude(offset_ring(fp, 0.3), 0, 11.6, 'stone', top='lead')   # englobe le volume générique (11 m)
    for c, w in ((-17.5, 22.0), (17.5, 22.0)):
        u0, u1 = c - w / 2, c + w / 2
        # halle voûtée (verre et métal) jusqu'au fond des quais
        for i in range(12):
            a0, a1 = math.pi * i / 12, math.pi * (i + 1) / 12
            quad_uv('lead', (u0 + w / 2 * (1 - math.cos(a0)), -1.0, 11.6 + 11.0 * math.sin(a0)), (u0 + w / 2 * (1 - math.cos(a1)), -1.0, 11.6 + 11.0 * math.sin(a1)),
                    (u0 + w / 2 * (1 - math.cos(a1)), -95.0, 11.6 + 11.0 * math.sin(a1)), (u0 + w / 2 * (1 - math.cos(a0)), -95.0, 11.6 + 11.0 * math.sin(a0)))
        # pignon de la façade : grande verrière en plein cintre dans un mur de pierre
        pts = [(u0, 11.6)] + [(c - w / 2 * math.cos(math.pi * q / 12), 11.6 + 11.0 * math.sin(math.pi * q / 12)) for q in range(13)]
        face('stone', [W(u, -0.6, z) for u, z in pts])
        kit.arch_win('glass', u0 + 1.5, u1 - 1.5, 0.15, 1.0, 21.0, n=12)
        box('trim', u0, u1, -0.6, 0.6, 11.0, 11.9, topk='trim')
    for c, h in ((-35.0, 22.0), (0.0, 26.0), (35.0, 22.0)):
        box('stone', c - 6.0, c + 6.0, -6.0, 1.2, 0, h, topk='slate')
        box('trim', c - 6.4, c + 6.4, -6.4, 1.6, h - 1.2, h, topk='slate')
        kit.arch_win('portal', c - 2.2, c + 2.2, 1.27, 0, 7.0)
        for du in (-4.2, 4.2):
            box('shade', c + du - 0.8, c + du + 0.8, 0.9, 1.9, h, h + 4.2, topk='trim')   # statues des villes (volumes)
    n = 24
    face('portal', [W(2.3 * math.cos(2 * math.pi * i / n), 1.28, 19.5 + 2.3 * math.sin(2 * math.pi * i / n)) for i in range(n)])
    face('trim', [W(1.8 * math.cos(2 * math.pi * i / n), 1.33, 19.5 + 1.8 * math.sin(2 * math.pi * i / n)) for i in range(n)])
    return 'gare-de-tours'

ALL = {'gare': gare, 'charlemagne': charlemagne, 'horloge': horloge, 'saint-martin': saint_martin, 'chateau': chateau}
for name in (sys.argv[1:] or ALL):
    kit.reset()
    out = ALL[name]()
    kit.export(out, os.path.join(HERE, '..', 'public', 'scene', f'{out}.glb'), os.path.join(HERE, 'out', f'{out}.blend'))
    print('OK', out)
