// Kleiner lokaler Webserver zum Ausprobieren: npm start → http://localhost:8123
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const wurzel = join(fileURLToPath(import.meta.url), '..', '..');
const TYPEN = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml' };
const port = Number(process.env.PORT) || 8123;

createServer(async (anfrage, antwort) => {
  let pfad = normalize(decodeURIComponent(new URL(anfrage.url, 'http://x').pathname));
  if (pfad.endsWith('/')) pfad += 'index.html';
  const datei = join(wurzel, pfad);
  if (!datei.startsWith(wurzel)) return antwort.writeHead(403).end();
  try {
    const inhalt = await readFile(datei);
    antwort.writeHead(200, { 'content-type': TYPEN[extname(datei)] || 'application/octet-stream', 'cache-control': 'no-store' }).end(inhalt);
  } catch {
    antwort.writeHead(404).end('Nicht gefunden');
  }
}).listen(port, () => console.log(`Kartenmappe läuft auf http://localhost:${port}`));
