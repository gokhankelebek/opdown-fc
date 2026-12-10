// The scouting tab before kick-off: their XI by line, how they play, the men to watch, the bench,
// and a player's card when you tap him.   node tools/scout.mjs [outdir]
import { spawn, execSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
const out = process.argv[2] ?? '/tmp/scout';
mkdirSync(out, { recursive: true });
const require = createRequire(import.meta.url);
let pw; try { pw = require('playwright'); } catch { pw = require(execSync('npm root -g').toString().trim() + '/playwright'); }
const port = 7400 + Math.floor(Math.random() * 200);
const vite = spawn('npx', ['vite', '--port', String(port), '--strictPort'], { stdio: 'ignore', detached: true, cwd: new URL('..', import.meta.url).pathname });
await new Promise((r) => setTimeout(r, 6000));
let bad = 0;
const check = (ok, what) => { console.log(`${ok ? 'OK ' : 'BAD'} ${what}`); if (!ok) bad++; };
try {
  const b = await pw.chromium.launch({ args: ['--use-gl=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'] });
  for (const vp of [{ width: 1280, height: 720 }, { width: 390, height: 844 }]) {
    const page = await b.newPage({ viewport: vp });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.addInitScript(() => { localStorage.setItem('tfc.helpSeen', '1'); });
    await page.goto(`http://localhost:${port}/`, { waitUntil: 'networkidle' });
    await page.waitForSelector('.mainmenu.on', { timeout: 30000 });
    await page.click('.mm-item[data-key="quick"]');
    await page.waitForSelector('.teamsheet.on .kickoff', { timeout: 30000 });
    const tag = vp.width < 600 ? 'phone' : 'desktop';
    await page.click('.teamsheet.on [data-act="ltab"][data-side="them"]');
    await page.waitForTimeout(300);
    const txt = await page.textContent('.teamsheet.on .tspanel');
    check(/scouting report/.test(txt) && /How they play/.test(txt) && /Men to watch/.test(txt), `${tag}: their tab: how they play, men to watch`);
    const rows = await page.$$eval('.teamsheet.on [data-act="scout"].row', (r) => r.length);
    check(rows >= 14, `${tag}: their XI and bench listed (${rows} players)`);
    await page.click('.teamsheet.on .wcard');
    await page.waitForTimeout(200);
    const card = await page.textContent('.teamsheet.on .tscol.prof');
    check(/Attributes/.test(card) && /Traits/.test(card), `${tag}: tap a man to watch: his card`);
    await page.screenshot({ path: `${out}/scout-${tag}.png` });
    await page.click('.teamsheet.on .tshead [data-act="ltab"][data-side="us"]');
    await page.waitForTimeout(200);
    check(/MATCHDAY SQUAD/.test(await page.textContent('.teamsheet.on .tspanel')), `${tag}: back to your side`);
    await page.click('.teamsheet.on .kickoff');
    await page.waitForTimeout(800);
    check(!(await page.$('.teamsheet.on')), `${tag}: and kick off`);
    check(errors.length === 0, `${tag}: no page errors (${errors.join(' | ')})`);
    await page.close();
  }
  await b.close();
} finally { process.kill(-vite.pid); }
process.exit(bad ? 1 : 0);
