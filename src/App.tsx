import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { MapView, type MapHandle } from './components/MapView';
import { MissionForm } from './components/MissionForm';
import { Confirm, GroupList, MissionDetail, MissionList } from './components/Sheets';
import { UiIcon } from './components/Icon';
import { deleteMission, loadMissions, requestPersistence, saveMission } from './lib/db';
import type { Mission } from './lib/types';

type View =
  | { kind: 'none' }
  | { kind: 'detail'; id: string }
  | { kind: 'list' }
  | { kind: 'group'; ids: string[] }
  | { kind: 'form'; editId: string | null };

const byStart = (a: Mission, b: Mission) => a.startsAt.localeCompare(b.startsAt) || a.createdAt.localeCompare(b.createdAt);

export default function App() {
  const [missions, setMissions] = useState<Mission[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [dbError, setDbError] = useState('');
  const [view, setView] = useState<View>({ kind: 'none' });
  const [confirmDel, setConfirmDel] = useState<Mission | null>(null);
  const [online, setOnline] = useState(navigator.onLine);
  const [mapError, setMapError] = useState(false);
  const [toast, setToast] = useState('');
  const [dockH, setDockH] = useState(96);
  const mapRef = useRef<MapHandle>(null);
  const dockRef = useRef<HTMLElement>(null);
  const pendingFocus = useRef<string | null>(null);

  useEffect(() => {
    loadMissions()
      .then((m) => setMissions(m))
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
    const el = dockRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setDockH(el.getBoundingClientRect().height));
    ro.observe(el);
    return () => ro.disconnect();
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
  const selectedId = view.kind === 'detail' ? view.id : null;
  const selected = missions.find((m) => m.id === selectedId) ?? null;
  const onMap = useMemo(
    () => (selected && selected.status === 'done' ? [...active, selected] : active),
    [active, selected],
  );

  const openDetail = useCallback((m: Mission) => {
    pendingFocus.current = m.id;
    setView({ kind: 'detail', id: m.id });
  }, []);

  const onDetailHeight = useCallback(
    (h: number) => {
      if (selected && pendingFocus.current === selected.id && h > 0) {
        pendingFocus.current = null;
        mapRef.current?.focus(selected, h + dockH);
      }
    },
    [selected, dockH],
  );

  async function persist(m: Mission) {
    setMissions((all) => [...all.filter((x) => x.id !== m.id), m]);
    try {
      await saveMission(m);
      requestPersistence();
    } catch (e) {
      setDbError(`La mission n’a pas pu être sauvegardée sur l’appareil : ${(e as Error).message}`);
    }
  }

  async function handleSave(m: Mission) {
    await persist(m);
    openDetail(m);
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
      if (m) openDetail(m);
    } else setView({ kind: 'group', ids });
  }

  const editing = view.kind === 'form' && view.editId ? missions.find((m) => m.id === view.editId) ?? null : null;
  const groupMissions = view.kind === 'group' ? missions.filter((m) => view.ids.includes(m.id)).sort(byStart) : [];

  return (
    <div className="app" style={{ ['--dock' as string]: `${dockH}px` }}>
      <MapView ref={mapRef} missions={onMap} selectedId={selectedId} bottomInset={dockH} onSelect={onMarker}
        onStatus={useCallback((s: { mapError: boolean }) => setMapError(s.mapError), [])} />

      <div className="topbar">
        <span className="brand" aria-label="Repère">
          <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M12 2.5 20 7v10l-8 4.5L4 17V7z" fill="#ff6f61"/><path d="M12 7.5 16 10v4.5l-4 2.3-4-2.3V10z" fill="#0f1b2d"/></svg>
          Repère
        </span>
        {(!online || mapError) && (
          <span className="status-chip" role="status" data-testid="net-status">
            <UiIcon name="wifiOff" size={16} />
            {!online ? 'Hors connexion : carte et recherche indisponibles. Vos missions restent accessibles.' : 'Carte indisponible pour le moment. Vos missions restent accessibles.'}
          </span>
        )}
      </div>

      {loaded && active.length === 0 && view.kind === 'none' && (
        <div className="hint" data-testid="empty-hint">
          <p>Aucune mission en cours. Placez votre premier objectif sur la carte.</p>
        </div>
      )}

      {view.kind === 'detail' && selected && (
        <MissionDetail key={selected.id} m={selected} onClose={() => setView({ kind: 'none' })} onHeight={onDetailHeight}
          onEdit={() => setView({ kind: 'form', editId: selected.id })}
          onDone={() => handleDone(selected)} onDelete={() => setConfirmDel(selected)} />
      )}
      {view.kind === 'list' && (
        <MissionList active={active} done={done} onClose={() => setView({ kind: 'none' })} onOpen={openDetail}
          onNew={() => setView({ kind: 'form', editId: null })} />
      )}
      {view.kind === 'group' && (
        <GroupList missions={groupMissions} onClose={() => setView({ kind: 'none' })} onOpen={openDetail} />
      )}

      <nav ref={dockRef} className="dock" aria-label="Commandes">
        <button type="button" className={`dockbtn${view.kind === 'list' ? ' is-on' : ''}`} onClick={() => setView(view.kind === 'list' ? { kind: 'none' } : { kind: 'list' })}>
          <UiIcon name="list" size={22} />
          <span>Missions{active.length ? ` (${active.length})` : ''}</span>
        </button>
        <button type="button" className="dockbtn dockbtn--main" onClick={() => setView({ kind: 'form', editId: null })}>
          <UiIcon name="plus" size={24} />
          <span>Nouvelle mission</span>
        </button>
        <button type="button" className="dockbtn" onClick={() => mapRef.current?.recenter()}>
          <UiIcon name="target" size={22} />
          <span>Recentrer</span>
        </button>
      </nav>

      {view.kind === 'form' && (
        <MissionForm key={view.editId ?? 'new'} initial={editing} onCancel={() => setView(editing ? { kind: 'detail', id: editing.id } : { kind: 'none' })} onSave={handleSave} />
      )}

      {confirmDel && (
        <Confirm title="Supprimer cette mission ?" text={`« ${confirmDel.title} » sera retirée de la liste et de la carte. Cette action est définitive.`}
          confirm="Supprimer" onCancel={() => setConfirmDel(null)} onConfirm={() => handleDelete(confirmDel)} />
      )}

      {(toast || dbError) && (
        <div className={`toast${dbError ? ' toast--err' : ''}`} role="status" onClick={() => setDbError('')}>
          {dbError || toast}
        </div>
      )}
    </div>
  );
}
