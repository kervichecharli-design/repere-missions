# Décor 3D « Au Temps des Rois » et petits bouts

- `cafe.py` : décor (café, trottoir, terrasse, voisins). `python blender/cafe.py` (module `bpy`, ou `blender -b -P blender/cafe.py`).
  `--blockout` : volumes simples pour vérifier le calage.
- `petits_bouts.py` : le jaune et le lilas + clips `walk`, `idle`, `stop`, `hop`.
- Sources retouchables : `out/cafe.blend`, `out/petits-bouts.blend` (régénérées par les scripts : retouche à la main = ne plus relancer le script, ou reporter la retouche dans le script).
- Exports lus par l'appli : `public/scene/cafe.glb`, `public/scene/petits-bouts.glb`.
- `preview.py` : aperçu Cycles d'un .blend (contrôle visuel).

Repère : mètres réels, X = est, Y = nord, Z = haut ; origine = point de l'emprise OSM au droit de la porte.
Géolocalisation et cadrage : `src/lib/cafeScene.ts` (`DOOR_OFFSET_M` pour déplacer la porte si l'entrée réelle diffère).
Si on retouche la vitesse ou la longueur des pas dans `petits_bouts.py`, reporter `V_NOMINAL` dans `cafeScene.ts`.
