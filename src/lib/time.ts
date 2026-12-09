/** Fuseau horaire IANA de l'appareil. */
export const deviceTimeZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';

/** Décalage (ms) du fuseau `tz` à l'instant `utcMs`. */
function tzOffset(utcMs: number, tz: string): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit',
  }).formatToParts(new Date(utcMs));
  const g = (t: string) => Number(parts.find((p) => p.type === t)?.value);
  const asUtc = Date.UTC(g('year'), g('month') - 1, g('day'), g('hour'), g('minute'), g('second'));
  return asUtc - Math.floor(utcMs / 1000) * 1000;
}

/** Convertit une date + heure « murale » d'un fuseau donné en instant ISO UTC. */
export function wallTimeToIso(date: string, time: string, tz: string): string {
  const [y, m, d] = date.split('-').map(Number);
  const [hh, mm] = time.split(':').map(Number);
  const guess = Date.UTC(y, m - 1, d, hh, mm);
  let utc = guess - tzOffset(guess, tz);
  utc = guess - tzOffset(utc, tz); // second passage pour les changements d'heure
  return new Date(utc).toISOString();
}

/** « jeudi 10 décembre 2026 » — calculé sur la date saisie, sans dérive de fuseau. */
export function formatDateFr(date: string): string {
  const [y, m, d] = date.split('-').map(Number);
  const s = new Intl.DateTimeFormat('fr-FR', {
    weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC',
  }).format(new Date(Date.UTC(y, m - 1, d, 12)));
  return s.charAt(0).toUpperCase() + s.slice(1);
}

export function formatDateShortFr(date: string): string {
  const [y, m, d] = date.split('-').map(Number);
  return new Intl.DateTimeFormat('fr-FR', {
    weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC',
  }).format(new Date(Date.UTC(y, m - 1, d, 12)));
}

/** « 17 h » ou « 17 h 30 » */
export function formatTimeFr(time: string): string {
  const [h, m] = time.split(':');
  return m === '00' ? `${Number(h)} h` : `${Number(h)} h ${m}`;
}

/** Date locale du jour au format AAAA-MM-JJ (jamais toISOString). */
export function todayLocal(): string {
  const n = new Date();
  const p = (x: number) => String(x).padStart(2, '0');
  return `${n.getFullYear()}-${p(n.getMonth() + 1)}-${p(n.getDate())}`;
}

/** « Aujourd'hui », « Demain » ou « jeu. 10 déc. » par rapport à la date locale de l'appareil. */
export function dayLabel(date: string, today = todayLocal()): string {
  if (date === today) return 'Aujourd’hui';
  const [y, m, d] = today.split('-').map(Number);
  const t = new Date(y, m - 1, d + 1);
  const p = (x: number) => String(x).padStart(2, '0');
  if (date === `${t.getFullYear()}-${p(t.getMonth() + 1)}-${p(t.getDate())}`) return 'Demain';
  const [yy, mm, dd] = date.split('-').map(Number);
  const diff = Math.round((Date.UTC(yy, mm - 1, dd) - Date.UTC(y, m - 1, d)) / 86_400_000);
  if (diff > 1 && diff < 7) {
    // Dans la semaine qui vient : le jour en toutes lettres (« Vendredi »), comme on le dit à l'oral.
    const w = new Intl.DateTimeFormat('fr-FR', { weekday: 'long', timeZone: 'UTC' }).format(new Date(Date.UTC(yy, mm - 1, dd, 12)));
    return w.charAt(0).toUpperCase() + w.slice(1);
  }
  const s = formatDateShortFr(date);
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/** « Dans 2 jours », « Dans 3 h », « Il y a 2 jours »… pour l'en-tête de la fiche. */
export function relativeFr(startsAt: string, now = Date.now()): string {
  const ms = Date.parse(startsAt) - now;
  const abs = Math.abs(ms);
  const h = Math.round(abs / 3_600_000);
  const d = Math.round(abs / 86_400_000);
  const txt = abs < 3_600_000 ? `${Math.max(1, Math.round(abs / 60_000))} min` : h < 24 ? `${h} h` : `${d} jour${d > 1 ? 's' : ''}`;
  return ms >= 0 ? `Dans ${txt}` : `Il y a ${txt}`;
}

/** Morceaux pour la vignette calendrier : « JEU », « 10 », « DÉC ». */
export function dateTile(date: string) {
  const [y, m, d] = date.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d, 12));
  const f = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('fr-FR', { ...o, timeZone: 'UTC' }).format(dt).replace('.', '');
  return { wd: f({ weekday: 'short' }), day: String(d), month: f({ month: 'short' }) };
}
