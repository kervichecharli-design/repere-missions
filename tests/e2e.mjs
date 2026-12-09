// Parcours complet sur Chrome (profil iPhone 13), avec les vrais services de carte et de géocodage.
import { chromium, devices } from '@playwright/test';
const URL0 = process.env.APP_URL || 'http://localhost:4173/';
const OUT = process.env.SHOTS || 'test-results/e2e';
const log = (...a) => console.log('•', ...a);
const ok = (c, msg) => { console.log(c ? 'PASS' : 'FAIL', msg); if (!c) process.exitCode = 1; };
const browser = await chromium.launch({
  channel: process.env.PW_CHANNEL || undefined,
  ...(process.env.HTTPS_PROXY ? { proxy: { server: process.env.HTTPS_PROXY, bypass: 'localhost,127.0.0.1' } } : {}),
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
});
const ctx = await browser.newContext({ ...devices['iPhone 13'], locale: 'fr-FR', timezoneId: 'Europe/Paris' });
const page = await ctx.newPage();
page.on('pageerror', (e) => console.log('[pageerror]', e.message));
page.on('console', (m) => { if (m.type() === 'error') console.log('[console]', m.text()); });
const idle = () => page.waitForFunction(() => window.__map && window.__map.loaded() && window.__map.areTilesLoaded(), null, { timeout: 30000 }).catch(() => log('tiles timeout'));
const shot = (n) => page.screenshot({ path: `${OUT}-${n}.png` });

await page.goto(URL0);
await idle(); await page.waitForTimeout(1500);
await shot('00-globe');
ok(await page.evaluate(() => window.__map.getProjection()?.type === 'globe' && window.__map.getZoom() < 2), 'Ouverture sur le globe');
// L'appli s'ouvre sur le globe : « Recentrer » ramène au cadrage Tours – Ballan-Miré.
await page.getByRole('button', { name: /^Recentrer/ }).click();
await page.waitForTimeout(1500); await idle(); await page.waitForTimeout(1000);
await shot('01-home');

// 1. Tours et Ballan-Miré visibles au-dessus de la barre de commandes
const vis = await page.evaluate(() => {
  const m = window.__map; const dock = innerHeight - 24; // commandes flottantes à droite : la carte occupe toute la hauteur
  const pts = { Tours: [0.6889, 47.3941], 'Ballan-Miré': [0.610546, 47.342741] };
  return Object.fromEntries(Object.entries(pts).map(([k, p]) => { const s = m.project(p); return [k, { x: Math.round(s.x), y: Math.round(s.y), inside: s.x > 0 && s.x < innerWidth && s.y > 60 && s.y < dock }]; }));
});
log('positions écran', JSON.stringify(vis));
ok(vis.Tours.inside && vis['Ballan-Miré'].inside, 'Tours et Ballan-Miré visibles au lancement (390×844)');
const labels = await page.evaluate(() => window.__map.queryRenderedFeatures({ layers: ['place-city', 'place-town', 'place-village'] }).map((f) => f.properties['name:fr'] || f.properties.name));
ok(labels.includes('Tours') && labels.includes('Ballan-Miré'), `Étiquettes rendues : ${labels.filter((l) => /Tours|Ballan/.test(l)).join(', ')}`);

// 2. Rue Nationale et place Jean-Jaurès
await page.evaluate(() => window.__map.jumpTo({ center: [0.6885, 47.3905], zoom: 16 }));
await idle(); await page.waitForTimeout(1500);
await shot('02-tours-centre');
const names = await page.evaluate(() => [...new Set(window.__map.queryRenderedFeatures().filter((f) => f.layer.type === 'symbol').map((f) => f.properties['name:fr'] || f.properties.name).filter(Boolean))]);
log('noms visibles', names.slice(0, 40).join(' | '));
ok(names.some((n) => /Rue Nationale/i.test(n)), 'Rue Nationale étiquetée au zoom 16');
ok(names.some((n) => /Jean[- ]Jaur/i.test(n)), 'Place Jean-Jaurès étiquetée au zoom 16');
const where = await page.evaluate(() => {
  const fs = window.__map.querySourceFeatures('omt', { sourceLayer: 'transportation_name' }).filter((f) => /Rue Nationale|Jean[- ]Jaur/i.test(f.properties.name || ''));
  return fs.slice(0, 6).map((f) => ({ n: f.properties.name, c: f.properties.class, sub: f.properties.subclass, g: JSON.stringify(f.geometry.coordinates).slice(0, 80) }));
});
log('géométries source', JSON.stringify(where));

// 3. Autre ville + monde
await page.evaluate(() => window.__map.jumpTo({ center: [4.835, 45.764], zoom: 13 }));
await idle(); await page.waitForTimeout(1000); await shot('03-lyon');
await page.evaluate(() => window.__map.jumpTo({ center: [10, 30], zoom: 0.3 }));
await idle(); await page.waitForTimeout(1000); await shot('04-monde');
ok(await page.evaluate(() => window.__map.getZoom() < 1), 'Dézoom jusqu’à l’échelle mondiale');

// Recentrer
await page.getByRole('button', { name: /^Recentrer/ }).click();
await page.waitForTimeout(1500);
const c = await page.evaluate(() => window.__map.getCenter());
ok(Math.abs(c.lng - 0.65) < 0.05 && Math.abs(c.lat - 47.375) < 0.05, `Recentrer revient au cadrage (${c.lng.toFixed(3)}, ${c.lat.toFixed(3)})`);

// 4. Mission « Ballan-Miré » seul
async function createMission({ title, query, pickText, date, time, cat, icon, note }) {
  await page.locator('.dock').getByRole('button', { name: 'Nouvelle mission' }).click();
  await page.locator('#f-title').fill(title);
  await page.locator('#f-place').fill(query);
  const opt = page.getByRole('option').filter({ hasText: pickText }).first();
  await opt.waitFor({ timeout: 10000 });
  await opt.click();
  await page.locator('#f-date').fill(date);
  await page.locator('#f-time').fill(time);
  if (cat) await page.getByRole('button', { name: cat, exact: true }).click();
  if (icon) await page.getByRole('button', { name: icon, exact: true }).click();
  if (note) await page.locator('textarea').fill(note);
  await page.getByRole('button', { name: 'Enregistrer la mission' }).click();
  await page.getByTestId('mission-detail').waitFor();
  await page.waitForTimeout(1200);
}
await createMission({ title: 'Balade', query: 'Ballan-Miré', pickText: 'Commune', date: '2026-12-12', time: '15:00', cat: 'Sortie' });
await idle();
await shot('05-mission-commune');
const m1 = await page.evaluate(async () => {
  const req = indexedDB.open('repere'); await new Promise((r) => (req.onsuccess = r));
  const all = await new Promise((r) => { const q = req.result.transaction('missions').objectStore('missions').getAll(); q.onsuccess = () => r(q.result); });
  return all;
});
const balade = m1.find((m) => m.title === 'Balade');
ok(balade && balade.place.precision === 'commune' && balade.place.lng === 0.610546 && balade.place.lat === 47.342741, `Commune seule → point de la commune renvoyé (${balade?.place.lng}, ${balade?.place.lat}, ${balade?.place.precision})`);
ok((await page.getByTestId('mission-detail').textContent()).includes('Commune'), 'La fiche affiche « Commune »');
await page.getByRole('button', { name: 'Fermer' }).click();

// 5. Mission coiffeur à une adresse complète
await createMission({ title: 'Passage chez le coiffeur', query: '10 rue de Miré Ballan', pickText: '10 Rue de Miré', date: '2026-12-10', time: '17:00', cat: 'Rendez-vous', icon: 'Ciseaux', note: 'Clara appréciera cette action.' });
await idle();
await shot('06-fiche-coiffeur');
const detail = await page.getByTestId('mission-detail').textContent();
log('fiche', detail);
ok(/Passage chez le coiffeur/.test(detail) && /Adresse/.test(detail) && /10 Rue de Miré 37510 Ballan-Miré/.test(detail) && /Jeudi 10 décembre 2026/.test(detail) && /17 h/.test(detail) && /Clara appréciera cette action\./.test(detail), 'Fiche : titre, lieu, précision, date, heure, phrase');
// Le repère sélectionné reste visible au-dessus de la fiche
const geom = await page.evaluate(() => {
  const pin = document.querySelector('.pin--sel').getBoundingClientRect();
  const sheet = document.querySelector('.sheet').getBoundingClientRect();
  const s = window.__map.project([0.605767, 47.334684]);
  return { pinBottom: Math.round(pin.bottom), pinTop: Math.round(pin.top), sheetTop: Math.round(sheet.top), pointY: Math.round(s.y), icon: document.querySelector('.pin--sel').innerHTML.includes('M14.2 14.6') };
});
log('géométrie', JSON.stringify(geom));
ok(geom.pinBottom < geom.sheetTop && geom.pinTop > 50, 'Le repère sélectionné est visible au-dessus de la fiche');
ok(geom.icon, 'Le repère porte l’icône ciseaux');
ok(Math.abs(geom.pinBottom - geom.pointY) <= 3, 'La pointe du repère est sur les coordonnées renvoyées');
const coif = (await page.evaluate(async () => { const req = indexedDB.open('repere'); await new Promise((r) => (req.onsuccess = r)); return new Promise((r) => { const q = req.result.transaction('missions').objectStore('missions').getAll(); q.onsuccess = () => r(q.result); }); })).find((m) => m.title.startsWith('Passage'));
log('enregistrement', JSON.stringify(coif));
ok(coif.place.lng === 0.605767 && coif.place.lat === 47.334684 && coif.place.precision === 'adresse', 'Adresse complète → coordonnées renvoyées pour l’adresse');
ok(coif.timeZone === 'Europe/Paris' && coif.startsAt === '2026-12-10T16:00:00.000Z', `Fuseau et instant (${coif.timeZone}, ${coif.startsAt})`);
await page.getByRole('button', { name: 'Fermer' }).click();
await page.waitForTimeout(400);

// 6. Ouvrir depuis le repère
await page.evaluate(() => window.__map.jumpTo({ center: [0.605767, 47.334684], zoom: 15 }));
await page.waitForTimeout(800);
await page.locator('.pin[aria-label="Mission : Passage chez le coiffeur"]').click();
await page.getByTestId('mission-detail').waitFor();
ok((await page.getByTestId('mission-detail').textContent()).includes('Passage chez le coiffeur'), 'Fiche ouverte depuis le repère');
await page.getByRole('button', { name: 'Fermer' }).click();

// 7. Depuis la liste (tri par date)
await page.getByRole('button', { name: 'Toutes les missions' }).click();
const rows = await page.getByTestId('list-active').locator('.row__title').allTextContents();
ok(rows.filter((r) => r !== 'Un verre avec Clara').join('|') === 'Passage chez le coiffeur|Balade' && rows.includes('Un verre avec Clara'), `Liste triée par date : ${rows.join(' → ')}`);
const stored = await page.evaluate(async () => {
  const req = indexedDB.open('repere'); await new Promise((r) => (req.onsuccess = r));
  return await new Promise((r) => { const q = req.result.transaction('missions').objectStore('missions').getAll(); q.onsuccess = () => r(q.result.map((m) => m.id)); });
});
ok(!stored.includes('demo-un-verre-avec-clara') && stored.length >= 2, `Mission d’exemple absente du stockage (${stored.length} vraies missions enregistrées)`);
await shot('07-liste');
await page.getByTestId('list-active').getByText('Passage chez le coiffeur').click();
await page.getByTestId('mission-detail').waitFor();
ok(await page.locator('.sheet--list').count() === 0, 'La liste se ferme et la fiche s’ouvre');

// 8. Modifier uniquement l'heure
await page.getByRole('button', { name: 'Modifier' }).click();
ok(await page.getByTestId('picked-place').isVisible(), 'En modification, le lieu sélectionné est conservé');
await page.locator('#f-time').fill('18:30');
await page.getByRole('button', { name: 'Enregistrer la mission' }).click();
await page.getByTestId('mission-detail').waitFor();
ok(/18 h 30/.test(await page.getByTestId('detail-when').textContent()), 'Heure modifiée (18 h 30)');

// 9. Rechargement
await page.reload();
await idle();
await page.getByRole('button', { name: 'Toutes les missions' }).click();
const afterReload = await page.getByTestId('list-active').locator('.row').allTextContents();
log('après rechargement', afterReload.join(' / '));
ok(afterReload.some((t) => /Passage chez le coiffeur.*18 h 30/.test(t)), 'Mission retrouvée après rechargement avec la nouvelle heure');
ok(await page.locator('.pin').count() >= 2, 'Repères présents après rechargement');
await page.getByRole('button', { name: 'Fermer' }).click();

// 10. Modifier le texte de recherche invalide la sélection
await page.locator('.dock').getByRole('button', { name: 'Nouvelle mission' }).click();
await page.locator('#f-title').fill('Test');
await page.locator('#f-place').fill('Tours');
await page.getByRole('option').filter({ hasText: 'Commune' }).first().click();
await page.locator('#f-place').fill('Tours centre');
ok(await page.getByTestId('picked-place').count() === 0, 'Modifier le texte annule la sélection');
await page.getByRole('button', { name: 'Enregistrer la mission' }).click();
ok(await page.getByText('Choisissez un lieu dans les résultats de recherche.').isVisible(), 'Enregistrement refusé sans nouveau résultat sélectionné');
await page.locator('#f-place').fill('zzqxwvv');
await page.getByText(/Aucun résultat pour/).waitFor({ timeout: 8000 });
ok(await page.locator('#f-title').inputValue() === 'Test', 'Aucun résultat : message clair, formulaire conservé');
await shot('08-aucun-resultat');
await page.getByRole('button', { name: 'Annuler' }).click();
ok(await page.getByRole('alertdialog').getByText('Quitter sans enregistrer ?').isVisible(), 'Saisie en cours : on propose de continuer ou de quitter');
await page.getByRole('alertdialog').getByRole('button', { name: 'Quitter' }).click();
ok(await page.locator('.modal').count() === 0, 'Quitter ferme le formulaire');

// 11. Deux missions au même endroit → repère groupé
await createMission({ title: 'Brushing', query: '10 rue de Miré Ballan', pickText: '10 Rue de Miré', date: '2026-12-20', time: '10:00', cat: 'Rendez-vous', icon: 'Ciseaux' });
await page.getByRole('button', { name: 'Fermer' }).click();
await page.waitForTimeout(400);
const grp = page.locator('.pin[aria-label="2 missions à cet endroit"]');
ok(await grp.count() === 1, 'Deux missions au même lieu → un repère groupé');
await grp.click();
ok((await page.getByTestId('group-list').locator('.row__title').allTextContents()).length === 2, 'Le repère groupé ouvre la liste correspondante');
await shot('09-groupe');
await page.getByTestId('group-list').getByText('Brushing').click();

// 12. Terminer
await page.getByRole('button', { name: 'Terminer' }).click();
await page.getByRole('button', { name: 'Toutes les missions' }).click();
ok(!(await page.getByTestId('list-active').textContent()).includes('Brushing'), 'Terminée : retirée des missions en cours');
await page.getByRole('tab', { name: /Terminées/ }).click();
ok((await page.getByTestId('list-done').textContent()).includes('Brushing'), 'Terminée : visible dans « Terminées »');
await page.getByRole('button', { name: 'Fermer' }).click();

// 13. Supprimer avec confirmation
await page.getByRole('button', { name: 'Toutes les missions' }).click();
await page.getByTestId('list-active').getByText('Balade').click();
await page.getByRole('button', { name: 'Autres actions pour cette mission' }).click();
await page.getByRole('menuitem', { name: 'Supprimer la mission' }).click();
ok(await page.getByRole('alertdialog').isVisible(), 'Confirmation demandée avant suppression');
await shot('10-confirmation');
await page.getByRole('alertdialog').getByRole('button', { name: 'Supprimer' }).click();
await page.waitForTimeout(300);
ok(await page.locator('.pin[aria-label="Mission : Balade"]').count() === 0, 'Supprimée : retirée de la carte');
await page.getByRole('button', { name: 'Toutes les missions' }).click();
ok(!(await page.getByTestId('list-active').textContent()).includes('Balade'), 'Supprimée : retirée de la liste');
await page.getByRole('button', { name: 'Fermer' }).click();

// 14. Hors connexion : missions accessibles
await ctx.setOffline(true);
await page.reload();
await page.waitForTimeout(2500);
const offlineChip = await page.getByTestId('net-status').textContent().catch(() => '');
await page.getByRole('button', { name: 'Toutes les missions' }).click();
const offRows = await page.getByTestId('list-active').locator('.row__title').allTextContents().catch(() => []);
ok(/Hors connexion/.test(offlineChip) && offRows.includes('Passage chez le coiffeur'), `Hors ligne après rechargement : « ${offlineChip.slice(0, 40)}… », missions : ${offRows.join(', ')}`);
await shot('11-hors-ligne');
await ctx.setOffline(false);
await browser.close();
