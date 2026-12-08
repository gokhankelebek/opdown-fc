// Screenshots of the game for before/after comparisons of the graphics, plus a rough frame-rate
// figure. Starts the dev server, opens the game in headless Chromium, lets the CPU play both sides,
// and captures: the top-down camera (high and low quality), two close-ups of the models, and a phone in portrait.
//   node tools/screens.mjs <outdir>        (needs Playwright: npm i -g playwright)
// The frame rate is from software WebGL here, so compare runs with each other, not with your Mac.
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';

const out = process.argv[2] ?? '/tmp/screens';
mkdirSync(out, { recursive: true });
const require = createRequire(import.meta.url);
let pw;
try { pw = require('playwright'); } catch { pw = require(execSync('npm root -g').toString().trim() + '/playwright'); }

const port = 5200 + Math.floor(Math.random() * 300);
const vite = spawn('npx', ['vite', '--port', String(port), '--strictPort'], { stdio: 'ignore', detached: true });
await new Promise((r) => setTimeout(r, 6000));
try {
  const browser = await pw.chromium.launch({ args: ['--use-gl=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'] });
  const shoot = async (name, viewport, steps, quality = 'high') => {
    const page = await browser.newPage({ viewport });
    await page.addInitScript((q) => { localStorage.setItem('tfc.helpSeen', '1'); localStorage.setItem('tfc.quality', q); }, quality);
    await page.goto(`http://localhost:${port}/`, { waitUntil: 'networkidle' });
    await page.waitForTimeout(2000);
    // skip the match intro (once it has started: the first frame can be slow to come)
    // (the matchday squad comes first: kick off with the usual XI)
    // (the title screen first: Quick match, then the line-up)
    await page.waitForSelector('.mainmenu.on', { timeout: 30000 }).then(() => page.click('.mm-item[data-key="quick"]')).catch(() => {});
    await page.waitForSelector('.teamsheet.on .kickoff', { timeout: 30000 }).then(() => page.click('.teamsheet.on .kickoff')).catch(() => {});
    await page.waitForFunction(() => document.getElementById('hud')?.classList.contains('introing'), null, { timeout: 30000 }).catch(() => {});
    await page.keyboard.press('Escape');
    await page.keyboard.press('c'); // CPU vs CPU: play goes on by itself
    await page.waitForTimeout(8000);
    // frames drawn in 4 s, in the match camera
    const measure = () => page.evaluate(() => new Promise((res) => { let n = 0; const t0 = performance.now(); const f = () => { n++; if (performance.now() - t0 < 4000) requestAnimationFrame(f); else res(n / 4); }; requestAnimationFrame(f); }));
    const live = await measure();
    for (const [photo, file] of steps) {
      // (the close-up cameras are a tool for checking the models, no longer in the game)
      if (photo !== null) { await page.evaluate((m) => { window.scene.photoMode = m; }, photo); await page.waitForTimeout(1500); }
      await page.screenshot({ path: `${out}/${file}.png` });
    }
    await page.close();
    return live;
  };
  const fpsDesk = await shoot('desk', { width: 1280, height: 760 }, [[null, 'topdown'], [1, 'photo1'], [2, 'photo2']]);
  const fpsLow = await shoot('desk', { width: 1280, height: 760 }, [[null, 'topdown-low']], 'low');
  const fpsPhone = await shoot('phone', { width: 390, height: 844 }, [[null, 'phone']], 'low');
  console.log(`saved to ${out}: topdown, photo1, photo2, topdown-low, phone · frames per second in the match camera (software WebGL): desktop high ${fpsDesk.toFixed(1)}, desktop low ${fpsLow.toFixed(1)}, phone low ${fpsPhone.toFixed(1)}`);
  await browser.close();
} finally {
  try { process.kill(-vite.pid); } catch {}
}
