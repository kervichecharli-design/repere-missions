// Génère les icônes PNG de la PWA à partir du SVG de marque (via Chromium/Playwright).
import { chromium } from '@playwright/test';
import { readFileSync } from 'node:fs';
const svg = readFileSync(new URL('../public/icons/favicon.svg', import.meta.url), 'utf8');
const out = (f) => new URL(`../public/icons/${f}`, import.meta.url).pathname;
const browser = await chromium.launch({ channel: process.env.PW_CHANNEL || undefined });
const page = await browser.newPage();
async function shot(file, size, { pad = 0, bg = 'transparent', round = true } = {}) {
  const inner = round ? svg : svg.replace('rx="14"', 'rx="0"');
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(`<html><body style="margin:0;background:${bg}"><div style="width:${size}px;height:${size}px;display:grid;place-items:center">
    <div style="width:${size - 2 * pad}px;height:${size - 2 * pad}px">${inner.replace('<svg ', '<svg width="100%" height="100%" ')}</div></div></body></html>`);
  await page.screenshot({ path: out(file), omitBackground: bg === 'transparent' });
}
await shot('icon-192.png', 192);
await shot('icon-512.png', 512);
await shot('icon-maskable-512.png', 512, { pad: 0, bg: '#0f1b2d', round: false });
await shot('apple-touch-icon.png', 180, { bg: '#0f1b2d', round: false });
await browser.close();
console.log('icônes générées');
