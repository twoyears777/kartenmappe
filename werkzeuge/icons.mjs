// Erzeugt die PNG-Icons aus icons/icon.svg: node werkzeuge/icons.mjs
import { createRequire } from 'node:module';
import { readFile } from 'node:fs/promises';
const { chromium } = createRequire(import.meta.url)('playwright');
const svg = await readFile('icons/icon.svg', 'utf8');
const browser = await chromium.launch();
for (const [name, px] of [['icon-512', 512], ['icon-192', 192], ['apple-touch-icon', 180]]) {
  const seite = await browser.newPage({ viewport: { width: px, height: px } });
  await seite.setContent(`<style>html,body{margin:0}svg{display:block;width:${px}px;height:${px}px}</style>${svg}`);
  await seite.screenshot({ path: `icons/${name}.png` });
  await seite.close();
}
await browser.close();
