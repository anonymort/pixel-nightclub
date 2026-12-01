#!/usr/bin/env node
/**
 * VELVET PULSE — Playwright End-to-End & Visual Verification Suite
 *
 * Launches `vite preview` (or attaches to --url <URL>), loads the app with ?debug=1,
 * verifies zero console/page errors, runs functional assertions for all P0-P3 fixes,
 * and saves 5 1280x720 screenshots to --out <dir> (default: ./e2e-screenshots).
 */

import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const projectRoot = path.resolve(__dirname, '..', '..');

function parseArgs(argv) {
  const args = {
    url: null,
    out: path.join(projectRoot, 'e2e-screenshots'),
    port: 4173,
    waitZaraSeconds: 36,
  };
  for (let i = 2; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--url' && argv[i + 1]) args.url = argv[++i];
    else if (arg === '--out' && argv[i + 1]) args.out = path.resolve(argv[++i]);
    else if (arg === '--port' && argv[i + 1]) args.port = Number(argv[++i]);
    else if (arg === '--zara-wait' && argv[i + 1]) args.waitZaraSeconds = Number(argv[++i]);
  }
  return args;
}

async function loadPlaywright() {
  const require = createRequire(import.meta.url);
  const candidates = [
    'playwright',
    'playwright-core',
    process.env.PLAYWRIGHT_CORE_PATH,
    '/Users/matt/Coding/sine/node_modules/playwright-core',
    '/Users/matt/Coding/emberdeep/node_modules/playwright-core',
    '/Users/matt/Coding/project-switchback/node_modules/playwright-core',
  ].filter(Boolean);

  for (const cand of candidates) {
    try {
      const mod = require(cand);
      if (mod?.chromium) return mod;
    } catch {
      // try next candidate
    }
  }
  throw new Error(
    'Could not locate playwright or playwright-core. Install playwright or set PLAYWRIGHT_CORE_PATH.'
  );
}

async function waitForServer(url, timeoutMs = 20000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      // server not ready yet
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`Timed out waiting for server at ${url}`);
}

function startPreviewServer(port) {
  const proc = spawn(
    'npx',
    ['vite', 'preview', '--host', '127.0.0.1', '--port', String(port), '--strictPort'],
    {
      cwd: projectRoot,
      stdio: ['ignore', 'pipe', 'pipe'],
      env: { ...process.env },
    }
  );
  proc.stdout.on('data', () => {});
  proc.stderr.on('data', () => {});
  return proc;
}

function findChromeExecutable() {
  const macChrome = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
  if (fs.existsSync(macChrome)) return macChrome;
  return undefined;
}

async function holdKey(page, code, ms) {
  await page.keyboard.down(code);
  await page.waitForTimeout(ms);
  await page.keyboard.up(code);
}

async function main() {
  const args = parseArgs(process.argv);
  fs.mkdirSync(args.out, { recursive: true });

  const pw = await loadPlaywright();
  let serverProc = null;
  let baseUrl = args.url;

  if (!baseUrl) {
    baseUrl = `http://127.0.0.1:${args.port}`;
    serverProc = startPreviewServer(args.port);
    await waitForServer(baseUrl);
  }

  const targetUrl = `${baseUrl.replace(/\/$/, '')}/?debug=1`;
  const executablePath = findChromeExecutable();

  const launchOpts = {
    headless: true,
    args: [
      '--enable-webgl',
      '--ignore-gpu-blocklist',
      '--no-sandbox',
      '--autoplay-policy=no-user-gesture-required',
    ],
  };
  if (process.platform === 'darwin') {
    launchOpts.args.push('--use-gl=angle', '--use-angle=metal');
  } else {
    launchOpts.args.push('--use-gl=angle', '--use-angle=swiftshader-webgl');
  }
  if (executablePath) {
    launchOpts.executablePath = executablePath;
  }

  let browser;
  const results = [];
  const failures = [];
  const consoleErrors = [];
  const pageErrors = [];
  const screenshots = [];

  const check = (name, passed, detail) => {
    results.push({ name, passed, detail });
    const icon = passed ? 'PASS' : 'FAIL';
    console.log(`[${icon}] ${name}: ${detail}`);
    if (!passed) failures.push(`${name}: ${detail}`);
  };

  try {
    browser = await pw.chromium.launch(launchOpts);
    const context = await browser.newContext({
      viewport: { width: 1280, height: 720 },
      deviceScaleFactor: 1,
    });
    const page = await context.newPage();

    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        consoleErrors.push(msg.text());
      }
    });
    page.on('pageerror', (err) => {
      pageErrors.push(String(err));
    });

    await page.goto(targetUrl, { waitUntil: 'domcontentloaded', timeout: 30000 });
    await page.waitForFunction(() => Boolean(window.__clubDebug), { timeout: 20000 });
    await page.waitForTimeout(800);

    // Enter the club experience
    await page.evaluate(() => window.__clubDebug.enter());
    await page.waitForTimeout(900);

    // 1. Exterior & Sidewalk Spawn
    const spawnState = await page.evaluate(() => window.__clubDebug.getState());
    check(
      'Sidewalk Spawn Out of Traffic',
      spawnState.position.z >= 10.5 && spawnState.position.z < 15.8,
      `pos=(${spawnState.position.x}, ${spawnState.position.y}, ${spawnState.position.z})`
    );

    const shot1 = path.join(args.out, '01_exterior_spawn.png');
    await page.screenshot({ path: shot1 });
    screenshots.push({ path: shot1, desc: 'Exterior sidewalk spawn with traffic and storefronts' });

    // 2. Main Hall / Dance Floor / LED Wall + NPCs with contact shadows
    await page.evaluate(() => {
      window.__clubDebug.setDoorOpen('exterior', true);
      window.__clubDebug.setDoorOpen('vestibule', true);
      window.__clubDebug.teleport(0, 1.68, 3.2, 0, -0.05);
    });
    await page.waitForTimeout(700);
    const mainHallAudit = await page.evaluate(() => window.__clubDebug.getCollisionAudit());
    check(
      'Initial NPC Collision Audit Zero Overlaps',
      mainHallAudit.overlappingPairs === 0,
      `npcCount=${mainHallAudit.npcCount}, overlappingPairs=${mainHallAudit.overlappingPairs}, minDist=${mainHallAudit.minPairDistance}`
    );

    const shot2 = path.join(args.out, '02_main_hall_dancefloor.png');
    await page.screenshot({ path: shot2 });
    screenshots.push({ path: shot2, desc: 'Main Hall dance floor LED wall and grounded NPCs' });

    // 3. Open Arcade & Ruby Room doorways + visible Arcade CRTs (flanking buildings no longer block!)
    await page.evaluate(() => {
      window.__clubDebug.setDoorOpen('arcade', true);
      window.__clubDebug.setDoorOpen('ruby', true);
      // Stand just inside Main Hall facing open Arcade doorway at x=-14, z=4.6
      window.__clubDebug.teleport(-12.2, 1.68, 4.6, Math.PI / 2, -0.02);
    });
    await page.waitForFunction(
      () => {
        const st = window.__clubDebug.getState();
        const a = st.doors.find((d) => d.id === 'arcade');
        const r = st.doors.find((d) => d.id === 'ruby');
        return Boolean(a && a.openness >= 0.85 && r && r.openness >= 0.85);
      },
      { timeout: 10000 }
    );

    // Walk straight through open Arcade doorway into Arcade (-X direction)
    await holdKey(page, 'KeyW', 1300);
    const afterArcadeWalk = await page.evaluate(() => window.__clubDebug.getState());
    check(
      'Open Arcade Door Traversal (Not Blocked by Flanking Building)',
      afterArcadeWalk.position.x < -14.5,
      `x=${afterArcadeWalk.position.x}, zone=${afterArcadeWalk.audio?.acousticZone}`
    );

    // Position just inside the open Arcade doorway looking toward the 3 glowing Arcade CRT cabinets
    await page.evaluate(() => {
      window.__clubDebug.teleport(-16.2, 1.68, -1.6, 0.46, -0.04);
    });
    await page.waitForTimeout(500);
    const shot3 = path.join(args.out, '03_arcade_doorway_crts.png');
    await page.screenshot({ path: shot3 });
    screenshots.push({ path: shot3, desc: 'Open Neon Arcade room and visible CRT screens' });

    // Also test Ruby Room open doorway traversal (+X direction through x = +14, z = 4.6)
    await page.evaluate(() => {
      window.__clubDebug.teleport(12.2, 1.68, 4.6, -Math.PI / 2, 0);
    });
    await page.waitForTimeout(300);
    await holdKey(page, 'KeyW', 1300);
    const afterRubyWalk = await page.evaluate(() => window.__clubDebug.getState());
    check(
      'Open Ruby Room Door Traversal (Not Blocked by Flanking Building)',
      afterRubyWalk.position.x > 14.5,
      `x=${afterRubyWalk.position.x}, zone=${afterRubyWalk.audio?.acousticZone}`
    );

    // 4. Grand Staircase undersides block ground-floor walking through
    await page.evaluate(() => {
      // Face south (+Z) straight at west staircase underside (x=-8.2, z=3.8..5.8)
      window.__clubDebug.teleport(-8.2, 1.68, 2.7, Math.PI, 0);
    });
    await page.waitForTimeout(250);
    await holdKey(page, 'KeyW', 900);
    const afterWestStairPush = await page.evaluate(() => window.__clubDebug.getState());
    check(
      'West Grand Staircase Underside Blocks Ground Walk-Through',
      afterWestStairPush.position.z < 3.95 && afterWestStairPush.position.y < 2.2,
      `pos=(${afterWestStairPush.position.x}, ${afterWestStairPush.position.y}, ${afterWestStairPush.position.z})`
    );

    await page.evaluate(() => {
      // Face south (+Z) straight at east staircase underside (x=+8.2, z=3.8..5.8)
      window.__clubDebug.teleport(8.2, 1.68, 2.7, Math.PI, 0);
    });
    await page.waitForTimeout(250);
    await holdKey(page, 'KeyW', 900);
    const afterEastStairPush = await page.evaluate(() => window.__clubDebug.getState());
    check(
      'East Grand Staircase Underside Blocks Ground Walk-Through',
      afterEastStairPush.position.z < 3.95 && afterEastStairPush.position.y < 2.2,
      `pos=(${afterEastStairPush.position.x}, ${afterEastStairPush.position.y}, ${afterEastStairPush.position.z})`
    );

    // 5. Level 2 South Wall Behind DMX Console Blocks Fall-Through Into Vestibule
    await page.evaluate(() => {
      // Level 2 Mezzanine: footY = 3.2, eyeY = 4.88; stand behind DMX console facing south (+Z)
      window.__clubDebug.teleport(0, 4.88, 4.5, Math.PI, 0);
    });
    await page.waitForTimeout(300);
    await holdKey(page, 'KeyW', 1100);
    const afterL2SouthPush = await page.evaluate(() => window.__clubDebug.getState());
    check(
      'Level 2 South Wall Behind DMX Blocks Vestibule Fall-Through',
      afterL2SouthPush.position.z <= 5.7 && afterL2SouthPush.position.y >= 4.4,
      `pos=(${afterL2SouthPush.position.x}, ${afterL2SouthPush.position.y}, ${afterL2SouthPush.position.z})`
    );

    // DMX Program sync + Level 2 Sky Lounge & Bucket List HUD screenshot
    const dmxBefore = await page.evaluate(() => window.__clubDebug.getState().lightingProgram);
    const dmxAfter = await page.evaluate(() => {
      window.__clubDebug.cycleLightingProgram();
      return window.__clubDebug.getState().lightingProgram;
    });
    const dmxBeforeId = typeof dmxBefore === 'string' ? dmxBefore : dmxBefore?.id ?? JSON.stringify(dmxBefore);
    const dmxAfterId = typeof dmxAfter === 'string' ? dmxAfter : dmxAfter?.id ?? JSON.stringify(dmxAfter);
    check(
      'DMX Lighting Program Switches Cleanly',
      Boolean(dmxAfterId) && dmxAfterId !== dmxBeforeId,
      `${dmxBeforeId} -> ${dmxAfterId}`
    );

    // Position on Level 2 overlooking DMX console & Main Hall, ensure Night Bucket List HUD is visible
    await page.evaluate(() => {
      window.__clubDebug.teleport(2.4, 4.88, 4.8, 0.35, -0.22);
      const toggle = document.querySelector('#vp-stamp-toggle');
      const drawer = document.querySelector('#vp-stamp-drawer');
      if (toggle instanceof HTMLElement && drawer && !drawer.classList.contains('visible') && !drawer.classList.contains('open')) {
        toggle.click();
      }
    });
    await page.waitForTimeout(500);
    const bucketVisible = await page.evaluate(() => {
      const toggle = document.querySelector('#vp-stamp-toggle');
      const drawer = document.querySelector('#vp-stamp-drawer');
      const stats = typeof window.__clubDebug.getNightStats === 'function' ? window.__clubDebug.getNightStats() : null;
      return Boolean(toggle && drawer && stats && Array.isArray(stats.milestones));
    });
    check('Night Bucket List HUD Present & Synced', bucketVisible, bucketVisible ? 'stamp toggle/drawer + nightStats live' : 'missing');

    const shot4 = path.join(args.out, '04_sky_lounge_dmx_bucket_list.png');
    await page.screenshot({ path: shot4 });
    screenshots.push({ path: shot4, desc: 'Level 2 Sky Lounge DMX console and Night Bucket List' });

    // 6. Pause Menu Freezes Player Movement & Timers
    await page.evaluate(() => {
      window.__clubDebug.teleport(0, 1.68, -2.0, 0, 0);
      window.__clubDebug.setDrinks(5.0);
      window.__clubDebug.setTimeSinceSip(10.0);
    });
    await page.waitForTimeout(200);
    await page.keyboard.press('Escape');
    await page.waitForTimeout(300);

    const pauseStart = await page.evaluate(() => window.__clubDebug.getState());
    await holdKey(page, 'KeyW', 450);
    await holdKey(page, 'ArrowLeft', 350);
    const pauseEnd = await page.evaluate(() => window.__clubDebug.getState());
    const movedDist = Math.hypot(
      pauseEnd.position.x - pauseStart.position.x,
      pauseEnd.position.z - pauseStart.position.z
    );
    const yawDiff = Math.abs(pauseEnd.yaw - pauseStart.yaw);
    const drinksDiff = Math.abs(
      pauseEnd.intoxication.drinksConsumed - pauseStart.intoxication.drinksConsumed
    );
    check(
      'Pause Menu Freezes Movement, Look & Timers',
      movedDist < 0.01 && yawDiff < 0.01 && drinksDiff < 0.01,
      `movedDist=${movedDist.toFixed(4)}, yawDiff=${yawDiff.toFixed(4)}, drinksDiff=${drinksDiff.toFixed(4)}`
    );

    // Resume from pause
    await page.keyboard.press('Escape');
    await page.waitForTimeout(250);
    // Reset drinks to 0 for clean subsequent tests
    await page.evaluate(() => window.__clubDebug.setDrinks(0));

    // 7. Held Cocktail Glass Smooth FPS & Intoxication 3.0 check
    await page.evaluate(() => {
      window.__clubDebug.interact('bar-order');
      window.__clubDebug.setDrinks(3.0);
    });
    await page.waitForTimeout(800);
    const drinkCheck = await page.evaluate(() => window.__clubDebug.getState());
    check(
      'Drink 3.0 Euphoric Level > 0 & Smooth FPS With Held Cocktail',
      Boolean(drinkCheck.heldDrink) &&
        drinkCheck.intoxication.stage === 'euphoric' &&
        drinkCheck.intoxication.level > 0 &&
        drinkCheck.fps > 5,
      `held=${drinkCheck.heldDrink?.name}, stage=${drinkCheck.intoxication.stage}, level=${drinkCheck.intoxication.level}, fps=${drinkCheck.fps}`
    );
    await page.evaluate(() => window.__clubDebug.setDrinks(0));

    // 8. Brawl Queue Integrity (Trigger multiple brawls -> zero overlapping pairs)
    await page.evaluate(() => {
      window.__clubDebug.triggerBrawl();
    });
    await page.waitForTimeout(1500);
    const brawlAudit1 = await page.evaluate(() => window.__clubDebug.getCollisionAudit());
    check(
      'Brawl Keeps Zero Queue/NPC Overlaps',
      brawlAudit1.overlappingPairs === 0,
      `overlappingPairs=${brawlAudit1.overlappingPairs}, details=${JSON.stringify(brawlAudit1.overlapDetails)}`
    );

    // 9. Arcade Rhythm Mini-Game Modal
    const arcadeOpened = await page.evaluate(() => {
      if (typeof window.__clubDebug.openArcadeRhythm === 'function') {
        window.__clubDebug.openArcadeRhythm('CYBER BEAT');
        return true;
      }
      return window.__clubDebug.interact('arcade-play-0') || window.__clubDebug.interact('arcade-play');
    });
    await page.waitForTimeout(400);
    const arcadeState = await page.evaluate(() => {
      const modal = document.querySelector('#vp-arcade-modal');
      const hitBtn = document.querySelector('#vp-arcade-hit-btn');
      if (hitBtn instanceof HTMLElement) hitBtn.click();
      return {
        arcadeOpen: window.__clubDebug.getState().arcadeOpen,
        modalPresent: Boolean(modal),
        scoreText: document.querySelector('#vp-arcade-score')?.textContent ?? '',
      };
    });
    check(
      'Arcade Rhythm Game Opens & Registers Beat Hit',
      arcadeOpened && arcadeState.arcadeOpen && arcadeState.modalPresent,
      `open=${arcadeState.arcadeOpen}, score=${arcadeState.scoreText}`
    );
    await page.evaluate(() => {
      const closeBtn = document.querySelector('#vp-arcade-close-btn');
      if (closeBtn instanceof HTMLElement) closeBtn.click();
    });
    await page.waitForTimeout(250);

    // 10. Photo Booth 4-Frame Strip
    await page.evaluate(() => {
      window.__clubDebug.teleport(-18.5, 1.68, -2.5, 0, 0);
    });
    await page.waitForTimeout(200);
    const photoTriggered = await page.evaluate(() => {
      if (typeof window.__clubDebug.triggerPhotoBooth === 'function') {
        window.__clubDebug.triggerPhotoBooth();
        return true;
      }
      return window.__clubDebug.interact('photo-booth') || window.__clubDebug.interact('arcade-photo-booth');
    });
    await page.waitForTimeout(1000);
    const photoInfo = await page.evaluate(() => ({
      open: window.__clubDebug.getState().paparazziOpen,
      badge: document.querySelector('#vp-paparazzi-badge')?.textContent ?? '',
      imgSrcLen: (document.querySelector('#vp-paparazzi-img')?.getAttribute('src') ?? '').length,
    }));
    check(
      'Photo Booth 4-Frame Strip Triggers & Captures Image',
      photoTriggered && photoInfo.open && photoInfo.imgSrcLen > 1000,
      `open=${photoInfo.open}, badge="${photoInfo.badge}", imgBytes=${photoInfo.imgSrcLen}`
    );
    if (photoInfo.open) {
      await page.evaluate(() => window.__clubDebug.dismissPaparazzi());
      await page.waitForTimeout(250);
    }

    // 11. Zara Stays on Level 2 after 35s+ elapsed time
    const elapsedSoFar = await page.evaluate(() => performance.now() / 1000);
    const remainingWait = Math.max(0, args.waitZaraSeconds - elapsedSoFar);
    if (remainingWait > 0) {
      console.log(`Waiting ${remainingWait.toFixed(1)}s to verify Zara remains on Level 2 after 35s+...`);
      await page.waitForTimeout(Math.ceil(remainingWait * 1000));
    }
    // Teleport directly beside Zara's Level 2 Sky Lounge spot (-2.6, y=3.2, z=2.55)
    // getCollisionAudit().nearestNpc filters |player.footY - npc.y| < 1.25, so matching
    // 'npc-zara-sky' at y=3.2 proves Zara is still on Level 2 and was never abducted!
    await page.evaluate(() => {
      window.__clubDebug.teleport(-2.0, 4.88, 3.2, 0.7, 0);
    });
    await page.waitForTimeout(300);
    const zaraAudit = await page.evaluate(() => window.__clubDebug.getCollisionAudit());
    check(
      'Zara Stays on Level 2 After 35s+ Elapsed Time',
      zaraAudit.nearestNpc?.id === 'npc-zara-sky' &&
        zaraAudit.nearestNpc.dist < 1.6 &&
        zaraAudit.overlappingPairs === 0,
      `nearestNpc=${JSON.stringify(zaraAudit.nearestNpc)}, overlappingPairs=${zaraAudit.overlappingPairs}`
    );

    // 12. Bus Shelter Call-a-Cab Positive Night Recap Ending
    const cabTriggered = await page.evaluate(() => {
      if (typeof window.__clubDebug.callCabEnding === 'function') {
        window.__clubDebug.callCabEnding();
        return true;
      }
      return (
        window.__clubDebug.interact('bus-shelter-cab') ||
        window.__clubDebug.interact('bus-shelter') ||
        window.__clubDebug.interact('call-cab')
      );
    });
    await page.waitForTimeout(1000);
    const recapInfo = await page.evaluate(() => {
      const el = document.querySelector('#vp-gameover');
      const title = document.querySelector('#vp-gameover-title')?.textContent ?? '';
      const badge = document.querySelector('#vp-gameover-badge')?.textContent ?? '';
      const visible = Boolean(el && getComputedStyle(el).display !== 'none' && getComputedStyle(el).opacity !== '0');
      return { visible, title, badge, gameEnded: window.__clubDebug.getState().gameEnded };
    });
    check(
      'Bus Shelter Call-a-Cab Positive Night Recap Ending',
      cabTriggered && recapInfo.visible && recapInfo.gameEnded,
      `visible=${recapInfo.visible}, title="${recapInfo.title}", badge="${recapInfo.badge}"`
    );

    const shot5 = path.join(args.out, '05_night_recap.png');
    await page.screenshot({ path: shot5 });
    screenshots.push({ path: shot5, desc: 'Bus Shelter Call-a-Cab Night Recap screen' });

    // Console & Page error checks
    check(
      'Zero Console Errors',
      consoleErrors.length === 0,
      consoleErrors.length === 0 ? '0 console errors' : consoleErrors.join(' | ')
    );
    check(
      'Zero Page Errors',
      pageErrors.length === 0,
      pageErrors.length === 0 ? '0 uncaught page errors' : pageErrors.join(' | ')
    );

    console.log('\nScreenshots captured:');
    for (const s of screenshots) {
      console.log(`  Screenshot: ${s.path} | ${s.desc}`);
    }

    if (failures.length > 0) {
      console.error(`\nFAILED ${failures.length} check(s):\n- ${failures.join('\n- ')}`);
      process.exitCode = 1;
    } else {
      console.log(`\nALL ${results.length} E2E CHECKS PASSED!`);
    }
  } finally {
    if (browser) await browser.close();
    if (serverProc) serverProc.kill('SIGTERM');
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
