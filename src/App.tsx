import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { isSimulated, lightNow, onLightChange } from './lib/sun';
import { MapView, type MapHandle } from './components/MapView';
import { MissionForm } from './components/MissionForm';
import { Confirm, GroupList, MissionDetail, MissionList, type ListTab } from './components/Sheets';
import { OptionsMenu } from './components/OptionsMenu';
import { UiIcon } from './components/Icon';
import { Upcoming } from './components/Upcoming';
import { todayLocal } from './lib/time';
import { deleteMission, loadMissions, requestPersistence, saveMission } from './lib/db';
import type { Mission } from './lib/types';
import { DEMO_ID, demoHidden, demoMission, hideDemo, isDemo } from './lib/demo';
import { Tether, FlightHud } from './components/Tether';
import { Agenda } from './components/Agenda';
import { Friends } from './components/Friends';
import { PlaceSearch, type SearchZone } from './components/PlaceSearch';
import { PlaceSheet } from './components/PlaceSheet';
import { inviteFromUrl } from './lib/friends';
import { placeToMission, reverse, type PlaceResult } from './lib/poi';
import { homeCity, onHomeCity } from './lib/home';
import type { Category, IconId, MissionPlace } from './lib/types';
import { missionIconForPlace } from './lib/poiIcons';

type Tab = 'map' | 'agenda' | 'friends';

/** Lien direct vers une mission : ?m=<id> ou #m=<id>. */
function missionFromUrl(): string | null {
  const u = new URL(location.href);
  return u.searchParams.get('m') || new URLSearchParams(u.hash.slice(1)).get('m');
}
function clearUrlParam(k: string) {
  const u = new URL(location.href);
  u.searchParams.delete(k);
  if (u.hash.startsWith(`#${k}=`)) u.hash = '';
  history.replaceState(history.state, '', u.toString());
}

type View =
  | { kind: 'none' }
  | { kind: 'detail'; id: string }
  | { kind: 'flying'; id: string }
  | { kind: 'list'; tab?: ListTab }
  | { kind: 'menu' }
  | { kind: 'group'; ids: string[] }
  | { kind: 'form'; editId: string | null; date?: string; place?: MissionPlace; title?: string; category?: Category; icon?: IconId }
  | { kind: 'search' }
  | { kind: 'place'; p: PlaceResult };

const byStart = (a: Mission, b: Mission) => a.startsAt.localeCompare(b.startsAt) || a.createdAt.localeCompare(b.createdAt);

/** Anciennes versions : la démo était écrite dans IndexedDB. On la retire des vraies données. */
async function purgeLegacyDemo(all: Mission[]): Promise<Mission[]> {
  if (!all.some(isDemo)) return all;
  try { await deleteMission(DEMO_ID); localStorage.removeItem('repere:demo'); } catch { /* ignore */ }
  return all.filter((m) => !isDemo(m));
}

export default function App() {
  const [missions, setMissions] = useState<Mission[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [tab, setTab] = useState<Tab>(() => (inviteFromUrl() ? 'friends' : 'map'));
  const [incoming, setIncoming] = useState<string | null>(() => inviteFromUrl());
  const [deepLink] = useState(missionFromUrl);
  const [initialFocus, setInitialFocus] = useState<{ lng: number; lat: number; zoom: number } | null>(null);
  const [places, setPlaces] = useState<PlaceResult[]>([]);
  const [placeAddrLoading, setPlaceAddrLoading] = useState(false);
  const [city, setCity] = useState(() => homeCity().name);
  useEffect(() => onHomeCity((c) => setCity(c.name)), []);
  const [dbError, setDbError] = useState('');
  const [view, setView] = useState<View>({ kind: 'none' });
  const [confirmDel, setConfirmDel] = useState<Mission | null>(null);
  const [online, setOnline] = useState(navigator.onLine);
  const [mapError, setMapError] = useState(false);
  const [toast, setToast] = useState('');
  const [tilted, setTilted] = useState(false);
  const [dockH, setDockH] = useState(8);
  const mapRef = useRef<MapHandle>(null);
  const pendingFocus = useRef<string | null>(null);
  const panelRef = useRef<HTMLElement>(null);
  const [now, setNow] = useState(() => Date.now());
  const [userCollapsed, setUserCollapsed] = useState(() => {
    try { return localStorage.getItem('repere:upCollapsed') === '1'; } catch { return false; }
  });
  const [peek, setPeek] = useState(false);
  const simLabel = () => (isSimulated() ? lightNow().toISOString().slice(11, 16) + ' UTC' : '');
  const [sim, setSim] = useState(simLabel);
  useEffect(() => onLightChange(() => setSim(simLabel())), []);
  const getTopInset = useCallback(() => panelRef.current?.getBoundingClientRect().bottom ?? 0, []);

  // Horloge : le panneau « à venir » se met à jour toute seule (missions qui deviennent passées, Aujourd'hui/Demain).
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(t);
  }, []);
  useEffect(() => setPeek(false), [view.kind]);

  // ---- Retour Android / navigateur : ferme d'abord la vue au premier plan ----
  const formGuard = useRef<(() => boolean) | null>(null); // false = le formulaire garde la main (saisie à confirmer)
  const viewRef = useRef(view);
  viewRef.current = view;
  const tabRef = useRef(tab);
  tabRef.current = tab;
  const pushed = useRef(0);   // entrées d'historique posées par l'appli (onglet, puis vue au premier plan)
  const ignorePop = useRef(0);
  const viewOpen = view.kind !== 'none' && view.kind !== 'flying';
  const depth = (tab !== 'map' ? 1 : 0) + (viewOpen ? 1 : 0);
  useEffect(() => {
    if (depth > pushed.current) {
      for (let i = pushed.current; i < depth; i++) history.pushState({ repere: 'vue' }, '');
      pushed.current = depth;
    } else if (depth < pushed.current) {
      const n = pushed.current - depth;
      pushed.current = depth;
      if (history.state?.repere === 'vue') { ignorePop.current++; history.go(-n); }
    }
  }, [depth]);
  useEffect(() => {
    const onPop = () => {
      if (ignorePop.current > 0) { ignorePop.current--; return; }
      if (pushed.current === 0) return;
      pushed.current--;
      const v = viewRef.current;
      const open = v.kind !== 'none' && v.kind !== 'flying';
      if (open) {
        if (v.kind === 'form' && formGuard.current && !formGuard.current()) {
          history.pushState({ repere: 'vue' }, ''); // saisie en cours : on reste, le formulaire demande confirmation
          pushed.current++;
          return;
        }
        setView(v.kind === 'form' && v.editId ? { kind: 'detail', id: v.editId } : { kind: 'none' });
      } else if (tabRef.current !== 'map') setTab('map');
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  useEffect(() => {
    loadMissions()
      .then(async (m) => {
        const real = await purgeLegacyDemo(m);
        const all = demoHidden() ? real : [...real, demoMission()];
        setMissions(all);
        // Lien direct vers une mission : la carte démarre sur elle (pas de passage par la ville ni le globe).
        const target = deepLink ? all.find((x) => x.id === deepLink) : null;
        if (target) {
          setInitialFocus({ lng: target.place.lng, lat: target.place.lat, zoom: target.place.precision === 'commune' ? 13 : 16 });
          pendingFocus.current = target.id;
          setView({ kind: 'detail', id: target.id });
        } else if (deepLink) setToast('Cette mission n’existe pas sur cet appareil.');
        if (deepLink) clearUrlParam('m');
      })
      .catch((e) => setDbError(`Stockage local indisponible : ${(e as Error).message}`))
      .finally(() => setLoaded(true));
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', off);
    };
  }, []);

  useLayoutEffect(() => {
    // Les feuilles se posent en bas de l'écran : on ne réserve que la marge et la zone de sécurité.
    const probe = document.createElement('div');
    probe.style.cssText = 'position:fixed;visibility:hidden;padding-bottom:env(safe-area-inset-bottom,0px)';
    document.body.appendChild(probe);
    const sab = parseFloat(getComputedStyle(probe).paddingBottom) || 0;
    probe.remove();
    setDockH(8 + sab);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(''), 3200);
    return () => window.clearTimeout(t);
  }, [toast]);

  const active = useMemo(() => missions.filter((m) => m.status === 'active').sort(byStart), [missions]);
  const done = useMemo(
    () => missions.filter((m) => m.status === 'done').sort((a, b) => (b.completedAt ?? '').localeCompare(a.completedAt ?? '')),
    [missions],
  );
  const nowIso = new Date(now).toISOString();
  const upcoming = useMemo(() => active.filter((m) => m.startsAt >= nowIso), [active, nowIso]);
  const today = todayLocal();
  // Sur téléphone, le panneau se replie quand une fiche ou une liste est ouverte, pour laisser voir la carte.
  const panelCollapsed = view.kind === 'none' ? userCollapsed : !peek;
  function togglePanel() {
    if (view.kind === 'none') {
      const v = !userCollapsed;
      setUserCollapsed(v);
      try { localStorage.setItem('repere:upCollapsed', v ? '1' : '0'); } catch { /* ignore */ }
    } else setPeek((p) => !p);
  }
  const selectedId = view.kind === 'detail' || view.kind === 'flying' ? view.id : null;
  const selected = missions.find((m) => m.id === selectedId) ?? null;
  const detailOpen = view.kind === 'detail';
  const onMap = useMemo(
    () => (selected && selected.status === 'done' ? [...active, selected] : active),
    [active, selected],
  );

  const openDetail = useCallback((m: Mission) => {
    pendingFocus.current = tabRef.current === 'map' ? m.id : null; // depuis l'agenda, la carte ne bouge pas
    setView({ kind: 'detail', id: m.id });
  }, []);

  /** Trajet continu vers la mission (globe → quartier), puis la fiche remonte. */
  const SHEET_GUESS = 330; // hauteur approximative de la fiche, pour cadrer le lieu au-dessus
  const flyTo = useCallback((m: Mission) => {
    setTab('map');
    const map = mapRef.current;
    if (!map) return openDetail(m);
    setView({ kind: 'flying', id: m.id });
    const top = (document.querySelector('.up')?.getBoundingClientRect().top ?? 10) + 52;
    map.fly(m, SHEET_GUESS + dockH, top,
      () => {
        // Arrivée : la balise fait un petit saut, puis la fiche remonte (tout de suite si mouvement réduit).
        const pin = document.querySelector('.pin--sel');
        const calm = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
        if (!pin || calm) return openDetail(m);
        pin.classList.add('pin--land');
        window.setTimeout(() => pin.classList.remove('pin--land'), 950);
        window.setTimeout(() => { const v = viewRef.current; if (v.kind === 'flying' && v.id === m.id) openDetail(m); }, 260);
      },
      () => setView((v) => (v.kind === 'flying' ? { kind: 'none' } : v)));
  }, [openDetail, dockH]);

  const onDetailHeight = useCallback(
    (h: number) => {
      if (selected && pendingFocus.current === selected.id && h > 0) {
        pendingFocus.current = null;
        mapRef.current?.focus(selected, h + dockH, getTopInset() + 12);
      }
    },
    [selected, dockH, getTopInset],
  );

  async function persist(m: Mission) {
    setMissions((all) => [...all.filter((x) => x.id !== m.id), m]);
    if (isDemo(m)) return; // l'exemple ne touche jamais au stockage
    try {
      await saveMission(m);
      requestPersistence();
    } catch (e) {
      setDbError(`La mission n’a pas pu être sauvegardée sur l’appareil : ${(e as Error).message}`);
    }
  }

  async function handleSave(m: Mission, isNew: boolean) {
    await persist(m);
    setToast(isNew ? 'Mission enregistrée' : 'Modifications enregistrées');
    showPlaces([]);
    if (tabRef.current === 'agenda') { openDetail(m); return; } // on reste dans l'agenda, la fiche s'ouvre
    flyTo(m); // le formulaire se ferme, la carte rejoint le lieu, puis la fiche s'ouvre
  }

  async function handleDone(m: Mission) {
    const now = new Date().toISOString();
    await persist({ ...m, status: 'done', completedAt: now, updatedAt: now });
    setView({ kind: 'none' });
    setToast('Mission terminée. Elle reste consultable dans « Terminées ».');
  }

  async function handleDelete(m: Mission) {
    setConfirmDel(null);
    setMissions((all) => all.filter((x) => x.id !== m.id));
    setView({ kind: 'none' });
    if (isDemo(m)) {
      hideDemo();
      setToast('Exemple masqué.');
      return;
    }
    try {
      await deleteMission(m.id);
      setToast('Mission supprimée.');
    } catch (e) {
      setDbError(`Suppression impossible : ${(e as Error).message}`);
    }
  }

  function onMarker(ids: string[]) {
    if (ids.length === 1) {
      const m = missions.find((x) => x.id === ids[0]);
      if (m) flyTo(m);
    } else setView({ kind: 'group', ids });
  }

  const onMapStatus = useCallback((s: { mapError: boolean }) => setMapError(s.mapError), []);
  // ---- Lieux publics ----
  const showPlaces = useCallback((list: PlaceResult[], sel: string | null = null) => {
    setPlaces(list);
    mapRef.current?.setPlaces(list, sel);
  }, []);
  const zone = useCallback((): SearchZone => {
    const v = mapRef.current?.view() ?? { lng: homeCity().lng, lat: homeCity().lat, zoom: 12 };
    return { ...v, label: v.zoom >= 9 ? 'la zone affichée' : 'la région affichée' };
  }, []);
  const openPlace = useCallback((p: PlaceResult) => {
    setView({ kind: 'place', p });
    mapRef.current?.setPlaces(places.some((x) => x.id === p.id) ? places : [...places, p], p.id);
    mapRef.current?.flyToPoint(p.lng, p.lat, Math.max(mapRef.current.view().zoom, p.kind === 'city' ? 12 : 16), -(SHEET_GUESS - 60) / 2);
    if (!p.address && p.kind !== 'city') {
      setPlaceAddrLoading(true);
      reverse(p.lng, p.lat)
        .then((r) => {
          if (!r) return;
          const address = r.kind === 'address' ? [r.name, r.address].filter(Boolean).join(', ') : r.address || r.name;
          setView((v) => (v.kind === 'place' && v.p.id === p.id ? { kind: 'place', p: { ...v.p, address: address || r.name, city: r.city, postcode: r.postcode, country: r.country } } : v));
        })
        .catch(() => { /* l'adresse reste « non fournie » */ })
        .finally(() => setPlaceAddrLoading(false));
    }
  }, [places]);
  /** Résultat choisi : ville → cadrage ; adresse → centrage (repère posé) ; enseigne → sa fiche, comme au clic. */
  const pickResult = (p: PlaceResult) => {
    if (p.kind === 'poi') return openPlace(p);
    showPlaces(p.kind === 'address' ? [p] : [], p.id);
    setView({ kind: 'none' });
    mapRef.current?.frame(p);
  };
  const closeSearch = () => { showPlaces([]); setView({ kind: 'none' }); };
  const newMission = (date?: string, place?: MissionPlace, title?: string, category?: Category, icon?: IconId) => setView({ kind: 'form', editId: null, date, place, title, category, icon });
  /** Type de mission suggéré par la catégorie du lieu (modifiable dans le formulaire). */
  const categoryForPlace = (p: PlaceResult): Category | undefined => {
    const c = p.category.toLowerCase();
    if (/restaura|bar|café|pub|brasserie|glacier|boîte|traiteur|aire de restauration/.test(c)) return 'sortie';
    if (/sport|piscine|stade|terrain|golf|fitness/.test(c)) return 'sport';
    if (/musée|galerie|point de vue|monument|château|parc|jardin|zoo/.test(c)) return 'photo';
    return undefined;
  };

  const editing = view.kind === 'form' && view.editId ? missions.find((m) => m.id === view.editId) ?? null : null;
  const groupMissions = view.kind === 'group' ? missions.filter((m) => view.ids.includes(m.id)).sort(byStart) : [];

  const onMapTab = tab === 'map';
  const searchOpen = view.kind === 'search';
  const quiet = view.kind === 'none' && onMapTab; // carte « au repos » : commandes visibles

  return (
    <div className={`app app--${tab}`} style={{ ['--dock' as string]: `${dockH}px` }}>
      {loaded && (
        <MapView ref={mapRef} missions={onMap} selectedId={onMapTab ? selectedId : null} nextId={upcoming[0]?.id ?? null} bottomInset={dockH + 92} getTopInset={getTopInset} onSelect={onMarker}
          onStatus={onMapStatus} onTilt={setTilted}
          onPlace={openPlace} initialFocus={initialFocus} />
      )}

      {onMapTab && !searchOpen && (
        <div className="topleft">
          <Upcoming ref={panelRef} missions={upcoming} collapsed={panelCollapsed} onToggle={togglePanel} today={today}
            onOpen={flyTo} onSeeAll={() => setView({ kind: 'list', tab: 'upcoming' })} onNew={() => newMission()} />
          {sim && (
            <span className="status-chip status-chip--dev" role="status" data-testid="sim-chip">
              <UiIcon name="auto" size={14} /> Lumière simulée · {sim}
            </span>
          )}
          {(!online || mapError) && (
            <span className="status-chip" role="status" data-testid="net-status">
              <UiIcon name="wifiOff" size={16} />
              {!online ? 'Hors connexion : carte et recherche indisponibles. Vos missions restent accessibles.' : 'Carte indisponible pour le moment. Vos missions restent accessibles.'}
            </span>
          )}
        </div>
      )}

      {onMapTab && !searchOpen && (
        <div className="searchbar" role="search">
          <button type="button" className="searchbar__field" onClick={() => setView({ kind: 'search' })} data-testid="open-search" aria-label="Rechercher un lieu, une adresse ou une ville">
            <UiIcon name="search" size={18} /><span>Rechercher un lieu, une adresse…</span>
          </button>
          <button type="button" className={`searchbar__opt${view.kind === 'menu' ? ' is-on' : ''}`} aria-haspopup="dialog" aria-expanded={view.kind === 'menu'}
            aria-label="Options" onClick={() => setView(view.kind === 'menu' ? { kind: 'none' } : { kind: 'menu' })}>
            <UiIcon name="more" size={18} />
          </button>
        </div>
      )}

      {searchOpen && (
        <PlaceSearch zone={zone} onClose={closeSearch} onPick={pickResult} onResults={(l) => showPlaces(l)} findLocal={(q) => mapRef.current?.findByName(q) ?? []}
          onCategory={(cat, where) => mapRef.current ? mapRef.current.categoryIn(cat, where) : Promise.resolve({ places: [], zoneLabel: '' })} />
      )}

      <div className={`mapctl${quiet || searchOpen ? '' : ' is-hidden'}`} role="group" aria-label="Commandes de la carte">
        <button type="button" className="mapctl__btn" onClick={() => mapRef.current?.recenter()} aria-label={`Recentrer sur ${city}`} data-testid="home-btn">
          <UiIcon name="home" size={18} /><span>Ma ville</span>
        </button>
        <button type="button" className={`mapctl__btn${tilted ? ' is-on' : ''}`} onClick={() => mapRef.current?.toggleTilt()} aria-pressed={tilted}
          aria-label={tilted ? 'Revenir à la vue à plat' : 'Incliner la vue (bâtiments en volume)'}>
          <UiIcon name={tilted ? 'flat' : 'tilt'} size={18} /><span>{tilted ? 'À plat' : '3D'}</span>
        </button>
        <button type="button" className="mapctl__btn" onClick={() => mapRef.current?.globe()} aria-label="Revenir au globe">
          <UiIcon name="globe" size={18} /><span>Globe</span>
        </button>
      </div>

      <div className={`dock${quiet ? '' : ' dock--under'}`}>
        <button type="button" className="cta" onClick={() => newMission()}>
          <span className="cta__plus" aria-hidden="true"><UiIcon name="plus" size={18} /></span><span>Nouvelle mission</span>
        </button>
      </div>

      {tab === 'agenda' && (
        <Agenda missions={missions} onOpen={openDetail} onNew={(d) => newMission(d)} />
      )}
      {tab === 'friends' && (
        <Friends incoming={incoming} onIncomingDone={() => { setIncoming(null); clearUrlParam('invite'); }} toast={setToast} />
      )}

      <nav className={`tabbar${viewOpen && view.kind !== 'menu' ? ' tabbar--under' : ''}`} aria-label="Navigation principale"
        style={{ ['--i' as string]: ['map', 'agenda', 'friends'].indexOf(tab) }}>
        <span className="tabbar__ind" aria-hidden="true" />
        {([['map', 'Carte', 'map'], ['agenda', 'Agenda', 'calendar'], ['friends', 'Amis', 'users']] as const).map(([id, label, icon]) => (
          <button key={id} type="button" className={`tabbar__btn${tab === id ? ' is-on' : ''}`} aria-current={tab === id ? 'page' : undefined}
            data-testid={`tab-${id}`} onClick={() => { setView({ kind: 'none' }); if (id !== 'map') showPlaces([]); setTab(id); }}>
            <UiIcon name={icon} size={20} /><span>{label}</span>
          </button>
        ))}
      </nav>

      {view.kind === 'flying' && selected && <FlightHud m={selected} />}
      {detailOpen && selected && onMapTab && <Tether />}
      {detailOpen && selected && (
        <MissionDetail key={selected.id} m={selected} onClose={() => setView({ kind: 'none' })} onHeight={onDetailHeight}
          onEdit={() => setView({ kind: 'form', editId: selected.id })}
          onShowMap={onMapTab ? undefined : () => flyTo(selected)}
          onDone={() => handleDone(selected)} onDelete={() => setConfirmDel(selected)} />
      )}
      {view.kind === 'place' && (
        <PlaceSheet key={view.p.id} p={view.p} loadingAddress={placeAddrLoading} onHeight={() => {}}
          onClose={() => { mapRef.current?.setPlaces(places, null); setView(places.length ? { kind: 'search' } : { kind: 'none' }); }}
          onCreate={() => newMission(undefined, placeToMission(view.p), undefined, categoryForPlace(view.p), missionIconForPlace(view.p))} />
      )}
      {view.kind === 'list' && (
        <MissionList upcoming={upcoming} past={active.filter((m) => m.startsAt < nowIso).reverse()} done={done} initialTab={view.tab ?? 'upcoming'}
          onClose={() => setView({ kind: 'none' })} onOpen={flyTo} onNew={() => newMission()} />
      )}
      {view.kind === 'menu' && (
        <OptionsMenu onClose={() => setView({ kind: 'none' })} onHome={() => mapRef.current?.recenter()}
          onAll={() => setView({ kind: 'list', tab: 'upcoming' })} onHistory={() => setView({ kind: 'list', tab: 'done' })} />
      )}
      {view.kind === 'group' && (
        <GroupList missions={groupMissions} onClose={() => setView({ kind: 'none' })} onOpen={flyTo} />
      )}

      {view.kind === 'form' && (
        <MissionForm key={view.editId ?? 'new'} initial={editing} guard={formGuard} prefill={view.editId ? null : { date: view.date, place: view.place, title: view.title, category: view.category, icon: view.icon }}
          onCancel={() => setView(editing ? { kind: 'detail', id: editing.id } : { kind: 'none' })} onSave={handleSave} />
      )}

      {confirmDel && (
        <Confirm title={isDemo(confirmDel) ? 'Masquer l’exemple ?' : 'Supprimer cette mission ?'}
          text={isDemo(confirmDel) ? 'La mission d’exemple disparaîtra de la carte et de la liste. Vos missions ne sont pas touchées.' : `« ${confirmDel.title} » sera retirée de la liste et de la carte. Cette action est définitive.`}
          confirm={isDemo(confirmDel) ? 'Masquer' : 'Supprimer'} onCancel={() => setConfirmDel(null)} onConfirm={() => handleDelete(confirmDel)} />
      )}

      {(toast || dbError) && (
        <div className={`toast${dbError ? ' toast--err' : ''}`} role="status" onClick={() => setDbError('')}>
          {dbError || toast}
        </div>
      )}
    </div>
  );
}
