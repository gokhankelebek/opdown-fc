// The cup, end to end in a browser: CUP on the title screen opens the bracket; Play goes to the
// line-up against your quarter-final opponent (their name, their kit colour); a win at full time
// takes you back to the bracket in the semi-final; a suspended man is swapped out of your line-up.
// Screenshots of the bracket, the line-up and the match.
//   node tools/cup.mjs [outdir]
import { spawn, execSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';

const out = process.argv[2] ?? '/tmp/cup';
mkdirSync(out, { recursive: true });
const require = createRequire(import.meta.url);
let pw;
try { pw = require('playwright'); } catch { pw = require(execSync('npm root -g').toString().trim() + '/playwright'); }
let bad = 0;
const check = (ok, what) => { console.log((ok ? 'OK  ' : 'BAD ') + what); if (!ok) bad++; };
const port = 5900 + Math.floor(Math.random() * 200);
const vite = spawn('npx', ['vite', '--port', String(port), '--strictPort'], { stdio: 'ignore', detached: true, cwd: new URL('..', import.meta.url).pathname });
await new Promise((r) => setTimeout(r, 6000));
try {
  const browser = await pw.chromium.launch({ args: ['--use-gl=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'] });
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  page.on('pageerror', (e) => { console.log('  page error:', e.message); bad++; });
  await page.addInitScript(() => {
    if (!sessionStorage.getItem('seeded')) {
      sessionStorage.setItem('seeded', '1');
      localStorage.setItem('tfc.helpSeen', '1'); localStorage.setItem('tfc.quality', 'low');
      localStorage.removeItem('tfc.cup'); localStorage.removeItem('tfc.settings'); localStorage.removeItem('tfc.lineup');
    }
  });
  await page.goto(`http://localhost:${port}/`, { waitUntil: 'networkidle' });
  await page.waitForSelector('.mainmenu.on', { timeout: 20000 });
  const rows = await page.$$eval('.mm-item span:first-child', (els) => els.map((e) => e.textContent));
  check(rows[1] === 'CUP', `the title screen has CUP under Quick match (${rows.join(' · ')})`);
  await page.click('.mm-item[data-key="cup"]');
  await page.waitForSelector('.cupview.on', { timeout: 5000 });
  const ties = await page.$$eval('.cv-col:first-child .cv-tie', (els) => els.length);
  const next = await page.$eval('.cv-tie.next', (e) => e.textContent).catch(() => '');
  const opp = await page.$eval('.cv-vs b:last-child', (e) => e.textContent).catch(() => '');
  check(ties === 4 && next.includes('Topdown FC'), `the bracket: four quarter-finals, yours highlighted (vs ${opp})`);
  await page.screenshot({ path: `${out}/bracket.png` });
  await page.click('.cv-btn[data-act="play"]');
  await page.waitForSelector('.teamsheet.on .kickoff', { timeout: 15000 });
  const when = await page.$eval('.teamsheet.on .when', (e) => e.textContent);
  const w0 = await page.evaluate(() => ({ name: window.world.oppName, short: window.world.oppShort, kit: window.world.oppKit.shirt, away: getComputedStyle(document.documentElement).getPropertyValue('--away') }));
  check(opp.toUpperCase() === w0.name.toUpperCase() && when.includes(w0.short), `the line-up is against them (${when})`);
  check(w0.away.trim() === '#' + w0.kit.toString(16).padStart(6, '0'), `their colours on the scoreboard (${w0.away.trim()})`);
  await page.screenshot({ path: `${out}/lineup.png` });
  await page.click('.teamsheet.on .kickoff');
  await page.waitForTimeout(1200);
  await page.keyboard.press('Space'); // skip the intro
  await page.waitForTimeout(2500);
  await page.screenshot({ path: `${out}/match.png` });
  const score = await page.$eval('.score', (e) => e.textContent);
  check(score.includes(w0.short), `the scoreboard says who you're playing (${score.slice(0, 30)})`);
  // full time, 2–0 to you
  await page.evaluate(() => { const w = window.world; w.goals = 2; w.against = 0; w.phase = 'full'; });
  await page.waitForTimeout(1800);
  await page.keyboard.press('Space');
  await page.waitForTimeout(800);
  if (!(await page.isVisible('.cupview.on'))) { await page.click('.statsview .close, .stats .close, [data-act="close"]').catch(() => {}); await page.waitForTimeout(800); }
  const vis = await page.isVisible('.cupview.on');
  const head = vis ? await page.$eval('.cv-side .cv-h', (e) => e.textContent) : '';
  check(vis && head.includes('SEMI-FINAL'), `a win takes you back to the cup, into the semi-final (${head})`);
  await page.screenshot({ path: `${out}/semi.png` });
  // a suspended striker: swapped out of the line-up for the next match
  const st = await page.evaluate(() => {
    const s = JSON.parse(localStorage.getItem('tfc.cup'));
    const name = window.world.team.find((p) => p.slot === 9).profile.name;
    s.out = { [name]: 'suspended (red card)' }; s.news = [`${name} is suspended for the next match (red card)`];
    localStorage.setItem('tfc.cup', JSON.stringify(s));
    return name;
  });
  await page.click('.cv-btn[data-act="back"]');
  await page.waitForSelector('.mainmenu.on', { timeout: 5000 });
  await page.click('.mm-item[data-key="cup"]');
  await page.waitForSelector('.cupview.on', { timeout: 5000 });
  const news = await page.$eval('.cv-news', (e) => e.textContent).catch(() => '');
  check(news.includes(st.split(' ').pop()), 'the team news says who is missing');
  await page.click('.cv-btn[data-act="play"]');
  await page.waitForSelector('.teamsheet.on .kickoff', { timeout: 15000 });
  const note = await page.$eval('.teamsheet.on .tsfoot .hint', (e) => e.textContent);
  const inXI = await page.$$eval('.teamsheet.on .pchip span', (els, n) => els.some((e) => e.textContent === n.split(' ').pop()), st);
  const kickOk = await page.$eval('.teamsheet.on .kickoff', (e) => !e.disabled);
  check(!inXI && kickOk && note.includes('Missing'), `the suspended man is swapped out and you can kick off (${note.slice(0, 90)})`);
  await page.screenshot({ path: `${out}/lineup-ban.png` });
  await browser.close();
} finally { try { process.kill(-vite.pid); } catch {} }
process.exit(bad ? 1 : 0);
