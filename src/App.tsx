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

type View =
  | { kind: 'none' }
  | { kind: 'detail'; id: string }
  | { kind: 'flying'; id: string }
  | { kind: 'list'; tab?: ListTab }
  | { kind: 'menu' }
  | { kind: 'group'; ids: string[] }
  | { kind: 'form'; editId: string | null };

const byStart = (a: Mission, b: Mission) => a.startsAt.localeCompare(b.startsAt) || a.createdAt.localeCompare(b.createdAt);

/** Anciennes versions : la démo était écrite dans IndexedDB. On la retire des vraies données. */
async function purgeLegacyDemo(all: Mission[]): Promise<Mission[]> {
  if (!all.some(isDemo)) return all;
  try { await deleteMission(DEMO_ID); localStorage.removeItem('repere:demo'); } catch { /* ignore */ }
  return all.filter((m) => !isDemo(m));
}

export default function App() {
  const [missions, setMissions] = useState<Mission[]>([]);
  const [, setLoaded] = useState(false);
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
  const pushed = useRef(false);
  useEffect(() => {
    const open = view.kind !== 'none' && view.kind !== 'flying';
    if (open && !pushed.current) {
      history.pushState({ repere: 'vue' }, '');
      pushed.current = true;
    } else if (!open && pushed.current) {
      pushed.current = false;
      if (history.state?.repere === 'vue') history.back();
    }
  }, [view.kind]);
  useEffect(() => {
    const onPop = () => {
      if (!pushed.current) return;
      const v = viewRef.current;
      if (v.kind === 'form' && formGuard.current && !formGuard.current()) {
        history.pushState({ repere: 'vue' }, ''); // saisie en cours : on reste, le formulaire demande confirmation
        return;
      }
      pushed.current = false;
      setView(v.kind === 'form' && v.editId ? { kind: 'detail', id: v.editId } : { kind: 'none' });
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  useEffect(() => {
    loadMissions()
      .then(async (m) => {
        const real = await purgeLegacyDemo(m);
        setMissions(demoHidden() ? real : [...real, demoMission()]);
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
    pendingFocus.current = m.id;
    setView({ kind: 'detail', id: m.id });
  }, []);

  /** Trajet continu vers la mission (globe → quartier), puis la fiche remonte. */
  const SHEET_GUESS = 330; // hauteur approximative de la fiche, pour cadrer le lieu au-dessus
  const flyTo = useCallback((m: Mission) => {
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

  const editing = view.kind === 'form' && view.editId ? missions.find((m) => m.id === view.editId) ?? null : null;
  const groupMissions = view.kind === 'group' ? missions.filter((m) => view.ids.includes(m.id)).sort(byStart) : [];

  return (
    <div className="app" style={{ ['--dock' as string]: `${dockH}px` }}>
      <MapView ref={mapRef} missions={onMap} selectedId={selectedId} nextId={upcoming[0]?.id ?? null} bottomInset={dockH + 92} getTopInset={getTopInset} onSelect={onMarker}
        onStatus={useCallback((s: { mapError: boolean }) => setMapError(s.mapError), [])} onTilt={setTilted} />

      <div className="topleft">
        <Upcoming ref={panelRef} missions={upcoming} collapsed={panelCollapsed} onToggle={togglePanel} today={today}
          onOpen={flyTo} onSeeAll={() => setView({ kind: 'list', tab: 'upcoming' })} onNew={() => setView({ kind: 'form', editId: null })} />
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

      <button type="button" className={`optbtn${view.kind === 'menu' ? ' is-on' : ''}`} aria-haspopup="dialog" aria-expanded={view.kind === 'menu'}
        onClick={() => setView(view.kind === 'menu' ? { kind: 'none' } : { kind: 'menu' })}>
        <UiIcon name="more" size={18} /><span>Options</span>
      </button>

      <div className={`mapctl${view.kind === 'none' ? '' : ' is-hidden'}`} role="group" aria-label="Commandes de la carte">
        <button type="button" className="mapctl__btn" onClick={() => mapRef.current?.recenter()} aria-label="Recentrer sur Tours et Ballan-Miré">
          <UiIcon name="target" size={18} /><span>Recentrer</span>
        </button>
        <button type="button" className={`mapctl__btn${tilted ? ' is-on' : ''}`} onClick={() => mapRef.current?.toggleTilt()} aria-pressed={tilted}
          aria-label={tilted ? 'Revenir à la vue à plat' : 'Incliner la vue (bâtiments en volume)'}>
          <UiIcon name={tilted ? 'flat' : 'tilt'} size={18} /><span>{tilted ? 'À plat' : '3D'}</span>
        </button>
        <button type="button" className="mapctl__btn" onClick={() => mapRef.current?.globe()} aria-label="Revenir au globe">
          <UiIcon name="globe" size={18} /><span>Globe</span>
        </button>
      </div>

      <nav className={`dock${view.kind === 'none' ? '' : ' dock--under'}`} aria-label="Action principale">
        <button type="button" className="cta" onClick={() => setView({ kind: 'form', editId: null })}>
          <span className="cta__plus" aria-hidden="true"><UiIcon name="plus" size={18} /></span><span>Nouvelle mission</span>
        </button>
      </nav>

      {view.kind === 'flying' && selected && <FlightHud m={selected} />}
      {detailOpen && selected && <Tether />}
      {detailOpen && selected && (
        <MissionDetail key={selected.id} m={selected} onClose={() => setView({ kind: 'none' })} onHeight={onDetailHeight}
          onEdit={() => setView({ kind: 'form', editId: selected.id })}
          onDone={() => handleDone(selected)} onDelete={() => setConfirmDel(selected)} />
      )}
      {view.kind === 'list' && (
        <MissionList upcoming={upcoming} past={active.filter((m) => m.startsAt < nowIso).reverse()} done={done} initialTab={view.tab ?? 'upcoming'}
          onClose={() => setView({ kind: 'none' })} onOpen={flyTo} onNew={() => setView({ kind: 'form', editId: null })} />
      )}
      {view.kind === 'menu' && (
        <OptionsMenu onClose={() => setView({ kind: 'none' })}
          onAll={() => setView({ kind: 'list', tab: 'upcoming' })} onHistory={() => setView({ kind: 'list', tab: 'done' })} />
      )}
      {view.kind === 'group' && (
        <GroupList missions={groupMissions} onClose={() => setView({ kind: 'none' })} onOpen={flyTo} />
      )}


      {view.kind === 'form' && (
        <MissionForm key={view.editId ?? 'new'} initial={editing} guard={formGuard}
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
