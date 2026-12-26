/* global process, console, fetch, WebSocket, Buffer, URL */
// Prints the site's own résumé page to public/Aayush-Thapa-Resume.pdf and notes what it was made from.
//   npm run resume:pdf      after any change to the résumé's facts or its print rules, then commit both files
// CHROME=path overrides the browser.
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { build, preview } from 'vite';
import { printedLines, printRules } from './resume-facts.ts';

const PDF = 'public/Aayush-Thapa-Resume.pdf';
const NOTE = 'scripts/resume-pdf.json';
const TITLE = 'Aayush Thapa Résumé';
const PAGES = 2;
const chromePath = process.env.CHROME ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const sha = (data) => createHash('sha256').update(data).digest('hex');

const profile = mkdtempSync(join(tmpdir(), 'fa-resume-'));
const site = join(profile, 'site');
let server;
let chrome;
try {
  // Built apart from dist/, which may hold a build that is waiting to be released.
  await build({ logLevel: 'error', build: { outDir: site, emptyOutDir: true } });
  server = await preview({ logLevel: 'error', build: { outDir: site }, preview: { host: '127.0.0.1', port: 0 } });
  const { port } = server.httpServer.address();
  chrome = spawn(chromePath, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${join(profile, 'chrome')}`, '--no-first-run', '--no-default-browser-check', 'about:blank'], { stdio: 'ignore' });
  const portFile = join(profile, 'chrome', 'DevToolsActivePort');
  for (let i = 0; i < 200 && !(existsSync(portFile) && readFileSync(portFile, 'utf8').trim()); i++) await sleep(100);
  const debug = readFileSync(portFile, 'utf8').split('\n')[0];
  const target = await (await fetch(`http://127.0.0.1:${debug}/json/new?about:blank`, { method: 'PUT' })).json();
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((res, rej) => ((ws.onopen = res), (ws.onerror = rej)));
  let seq = 0;
  const pending = new Map();
  ws.onmessage = (ev) => {
    const m = JSON.parse(ev.data);
    const p = pending.get(m.id);
    pending.delete(m.id);
    if (p) m.error ? p.rej(new Error(m.error.message)) : p.res(m.result);
  };
  const send = (method, params = {}) => new Promise((res, rej) => (pending.set(++seq, { res, rej }), ws.send(JSON.stringify({ id: seq, method, params }))));
  const js = async (expression) => {
    const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
    return r.result.value;
  };

  await send('Page.enable');
  await send('Page.navigate', { url: `http://127.0.0.1:${port}/#resume` });
  for (let i = 0; i < 100 && !(await js(`!!document.querySelector('.cv h1')`)); i++) await sleep(100);
  // Print styles first, so the fonts of the printed page are the ones waited for.
  await send('Emulation.setEmulatedMedia', { media: 'print' });
  await js(`document.fonts.ready.then(() => { document.title = ${JSON.stringify(TITLE)}; document.documentElement.lang = 'en'; })`);
  const lines = await js(`(${printedLines})(document.querySelector('.cv'))`);
  const { data } = await send('Page.printToPDF', { printBackground: false, preferCSSPageSize: false, paperWidth: 8.27, paperHeight: 11.69, generateTaggedPDF: true, ...margins() });
  const pdf = Buffer.from(data, 'base64');

  const pages = (pdf.toString('latin1').match(/\/Type\s*\/Page\b/g) ?? []).length;
  if (pages !== PAGES) throw new Error(`the résumé prints on ${pages} pages, not ${PAGES}: nothing was written`);
  writeFileSync(PDF, pdf);
  const note = { made_from: sha(JSON.stringify(lines)), print_rules: sha(printRules(readFileSync('src/styles/global.css', 'utf8'))), pdf: sha(pdf) };
  writeFileSync(NOTE, JSON.stringify(note, null, 2) + '\n');
  console.log(`${PDF}: ${pages} pages, ${Math.round(pdf.length / 1024)} KB, ${lines.filter((l) => l.href).length} links`);
} finally {
  chrome?.kill();
  await server?.close();
  await sleep(400);
  try {
    rmSync(profile, { recursive: true, force: true });
  } catch {
    /* Chrome may still hold a file on Windows */
  }
}

/** The page margins of the print rules, in inches: printToPDF has its own unless told. */
function margins() {
  const m = printRules(readFileSync('src/styles/global.css', 'utf8')).match(/margin: (\d+)mm (\d+)mm;/);
  if (!m) throw new Error('no @page margin in the print rules');
  const [y, x] = [m[1] / 25.4, m[2] / 25.4];
  return { marginTop: y, marginBottom: y, marginLeft: x, marginRight: x };
}
