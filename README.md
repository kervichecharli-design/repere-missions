# Repère – carte de missions (V1)

Application web installable (PWA) qui place vos rendez-vous et sorties sur une vraie carte.
React + TypeScript + Vite + MapLibre GL JS. Données stockées uniquement sur l'appareil (IndexedDB).

## Lancer le projet

Prérequis : Node.js 20 ou plus récent.

```bash
npm install
npm run dev        # développement : http://localhost:5173 (et l'adresse réseau affichée)
npm run build      # build de production dans dist/
npm run preview    # sert dist/ : http://localhost:4173
npm run e2e        # parcours complet automatisé (nécessite `npm run preview` lancé et Chromium : npx playwright install chromium)
```

## Variables (toutes optionnelles)

Aucune clé n'est nécessaire. Copiez `.env.example` en `.env` pour changer de fournisseur :

| Variable | Défaut | Rôle |
|---|---|---|
| `VITE_TILEJSON_URL` | `https://tiles.openfreemap.org/planet` | Tuiles vectorielles (schéma OpenMapTiles) |
| `VITE_GLYPHS_URL` | `https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf` | Polices des étiquettes |
| `VITE_MAP_STYLE_URL` | vide | Style MapLibre complet qui remplace le style intégré |
| `VITE_GEOCODER_URL` | `https://data.geopf.fr/geocodage/search` | Géocodeur (format API Adresse) |

Le style « Repère » est dans `src/lib/mapStyle.ts` (palette, épaisseurs, typo, ordre des couches).

## Services externes et conditions d'usage

- **Fond de carte : OpenFreeMap** (tuiles dérivées d'OpenStreetMap, schéma OpenMapTiles, monde entier, détail jusqu'au zoom 14 puis agrandi).
  Gratuit, sans clé, sans garantie de service. Attribution affichée en bas à droite :
  « OpenFreeMap © OpenMapTiles Data from OpenStreetMap ». Leurs conditions limitent les téléchargements
  hors ligne en masse : l'appli ne met donc pas les tuiles en cache dans le service worker.
  https://openfreemap.org/tos/ · https://www.openstreetmap.org/copyright
- **Géocodeur : Géoplateforme IGN** (reprise de l'API Adresse / Base Adresse Nationale). France uniquement,
  sans clé, saisie assistée autorisée ; limite observée : 50 requêtes/s par IP. L'appli temporise
  la saisie (350 ms, 3 caractères minimum) et propose aussi un bouton « Rechercher ».
  Mention affichée sous le champ de recherche.

## Ouvrir l'appli sur le téléphone

**Pourquoi HTTPS ?** Le service worker (installation, mode hors ligne) n'est accepté par les navigateurs
qu'en HTTPS, ou sur `localhost` de la machine elle-même. Conséquence :

- `npm run dev` puis ouvrir `http://192.168.x.x:5173` sur le téléphone (même Wi-Fi) permet de **tester**
  la carte et les missions, mais **pas d'installer** l'appli correctement ni de l'utiliser hors ligne.
- Pour l'usage réel, publiez le dossier `dist/` sur un hébergement HTTPS.

**Hébergement le plus simple (Netlify Drop, compte gratuit)** : `npm run build`, puis glissez le dossier
`dist/` sur https://app.netlify.com/drop. Vous obtenez une adresse `https://….netlify.app`.

**Publication actuelle : GitHub Pages** → https://kervichecharli-design.github.io/repere-missions/
Le workflow `.github/workflows/pages.yml` reconstruit l'appli et la pousse sur la branche `gh-pages`
à chaque push sur `main` (Pages sert la branche `gh-pages`).
(Sur un compte GitHub gratuit, Pages exige un dépôt public ; l'appli ne contient aucune donnée
personnelle, les missions restent sur le téléphone.)

### Android (Chrome)
1. Ouvrez l'adresse HTTPS dans Chrome.
2. Menu ⋮ > « Installer l'application » (ou « Ajouter à l'écran d'accueil »).
3. Lancez « Repère » depuis l'écran d'accueil : il s'ouvre en plein écran, sans barre d'adresse.

### iPhone (Safari obligatoire)
1. Ouvrez l'adresse HTTPS dans **Safari**.
2. Bouton Partager > « Sur l'écran d'accueil » > Ajouter.
3. Lancez « Repère » depuis l'écran d'accueil.
4. Important : sur iPhone, les données de l'icône installée sont séparées de celles de Safari.
   Créez vos missions depuis l'icône installée.

## Données et sauvegarde

- Base IndexedDB `repere`, magasin `missions`. L'appli demande au navigateur un stockage persistant.
- Chaque mission : `id` (UUID stable), titre, lieu (libellé, nom, commune, code postal, code INSEE,
  coordonnées, précision `commune`/`adresse`, identifiant BAN), date et heure locales, fuseau IANA,
  instant UTC (tri), catégorie, icône, phrase, statut, visibilité, dates de création/modification/fin.
- Les données restent sur l'appareil : désinstaller l'appli ou effacer les données du site les supprime.
  Il n'y a pas encore d'export ni de synchronisation.

## Hors connexion

La coquille de l'appli est en cache : liste, fiches et formulaire restent accessibles. La carte et la
recherche d'adresse ont besoin du réseau ; un bandeau l'indique.

## Préparé pour la V2 (missions de groupe)

`src/lib/types.ts` : identifiants UUID générés sur l'appareil (réutilisables côté serveur),
`schemaVersion`, champ `visibility` (toujours `private` en V1). La V2 ajoutera un serveur de
synchronisation, `visibility: 'shared'` mission par mission, `ownerId`, `participants`, des liens
d'invitation et des droits d'accès. Les missions privées ne quitteront jamais l'appareil.
