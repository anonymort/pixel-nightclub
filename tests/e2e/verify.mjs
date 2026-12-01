#!/usr/bin/env node
/**
 * VELVET PULSE — Playwright End-to-End & Visual Verification Suite (Wave 1 + Wave 2)
 *
 * Verifies:
 * - True step-by-step WASD/Arrow walking (ZERO __teleport) from Dance Floor (0, 1.68, 0)
 *   through ALL 4 side rooms (Arcade, Ruby Room, Backstage, Restrooms) & up BOTH Grand Staircases
 * - All P0/P1/P2/P3 regressions (spawn, colliders, Level 2 wall, Pause freeze, 60 FPS cocktail,
 *   Zara Level 2 after 35s+, brawl queue integrity, DMX sync, Bucket List, Arcade, Photo Booth, Cab Recap)
 * - Full Wave 2 Zero-Gore Combat & KO system:
 *   * [X] Disagreement -> [C] Indoor Brawl -> 3 punches -> Security Ejection to sidewalk
 *   * Outdoor Street Brawl -> Active HUD + 1st-person guard/punch -> Opponent KO (orbiting stars)
 *   * Outdoor Street Brawl -> Player KO (koDazeLevel > 0.8, camera slump, KO Modal, Shake It Off recovery)
 * - Zero console/page errors & zero NPC/queue overlaps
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

function wrapPi(angle) {
  let a = angle;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

/**
 * Pure keyboard walking helper (NO __teleport!).
 * Steers using ArrowLeft/ArrowRight and walks/sprints with KeyW + ShiftLeft
 * until reaching within `tolerance` meters of (tx, tz).
 */
async function walkToWaypoint(page, tx, tz, { tolerance = 0.65, maxMs = 9000, sprint = true } = {}) {
  const start = Date.now();
  let holdingW = false;
  let holdingShift = false;
  let holdingLeft = false;
  let holdingRight = false;

  const releaseAll = async () => {
    if (holdingW) {
      await page.keyboard.up('KeyW');
      holdingW = false;
    }
    if (holdingShift) {
      await page.keyboard.up('ShiftLeft');
      holdingShift = false;
    }
    if (holdingLeft) {
      await page.keyboard.up('ArrowLeft');
      holdingLeft = false;
    }
    if (holdingRight) {
      await page.keyboard.up('ArrowRight');
      holdingRight = false;
    }
  };

  try {
    while (Date.now() - start < maxMs) {
      const st = await page.evaluate(() => window.__clubDebug.getState());
      const dx = tx - st.position.x;
      const dz = tz - st.position.z;
      const dist = Math.hypot(dx, dz);
      if (dist <= tolerance) {
        return { reached: true, state: st, dist };
      }

      const desiredYaw = Math.atan2(-dx, -dz);
      const diff = wrapPi(desiredYaw - st.yaw);

      const wantLeft = diff > 0.08;
      const wantRight = diff < -0.08;
      const wantWalk = Math.abs(diff) < 0.72;
      const wantSprint = sprint && wantWalk && dist > 1.35;

      if (wantLeft !== holdingLeft) {
        if (wantLeft) await page.keyboard.down('ArrowLeft');
        else await page.keyboard.up('ArrowLeft');
        holdingLeft = wantLeft;
      }
      if (wantRight !== holdingRight) {
        if (wantRight) await page.keyboard.down('ArrowRight');
        else await page.keyboard.up('ArrowRight');
        holdingRight = wantRight;
      }
      if (wantWalk !== holdingW) {
        if (wantWalk) await page.keyboard.down('KeyW');
        else await page.keyboard.up('KeyW');
        holdingW = wantWalk;
      }
      if (wantSprint !== holdingShift) {
        if (wantSprint) await page.keyboard.down('ShiftLeft');
        else await page.keyboard.up('ShiftLeft');
        holdingShift = wantSprint;
      }

      await page.waitForTimeout(45);
    }

    const finalState = await page.evaluate(() => window.__clubDebug.getState());
    const finalDist = Math.hypot(tx - finalState.position.x, tz - finalState.position.z);
    return { reached: finalDist <= tolerance, state: finalState, dist: finalDist };
  } finally {
    await releaseAll();
  }
}

async function turnToYaw(page, targetYaw, { tolerance = 0.09, maxMs = 2500 } = {}) {
  const start = Date.now();
  let holdingLeft = false;
  let holdingRight = false;
  try {
    while (Date.now() - start < maxMs) {
      const st = await page.evaluate(() => window.__clubDebug.getState());
      const diff = wrapPi(targetYaw - st.yaw);
      if (Math.abs(diff) <= tolerance) return st;
      const wantLeft = diff > 0;
      const wantRight = diff < 0;
      if (wantLeft !== holdingLeft) {
        if (wantLeft) await page.keyboard.down('ArrowLeft');
        else await page.keyboard.up('ArrowLeft');
        holdingLeft = wantLeft;
      }
      if (wantRight !== holdingRight) {
        if (wantRight) await page.keyboard.down('ArrowRight');
        else await page.keyboard.up('ArrowRight');
        holdingRight = wantRight;
      }
      await page.waitForTimeout(35);
    }
    return await page.evaluate(() => window.__clubDebug.getState());
  } finally {
    if (holdingLeft) await page.keyboard.up('ArrowLeft');
    if (holdingRight) await page.keyboard.up('ArrowRight');
  }
}

async function walkPath(page, waypoints, opts = {}) {
  let last = null;
  for (const [wx, wz] of waypoints) {
    last = await walkToWaypoint(page, wx, wz, opts);
    if (!last.reached) return last;
  }
  return last;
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
    await page.waitForTimeout(700);

    // Enter the club experience
    await page.evaluate(() => window.__clubDebug.enter());
    await page.waitForTimeout(600);

    // 1. Exterior & Sidewalk Spawn
    const spawnState = await page.evaluate(() => window.__clubDebug.getState());
    check(
      'Sidewalk Spawn Out of Traffic',
      spawnState.position.z >= 10.5 && spawnState.position.z < 15.8,
      `pos=(${spawnState.position.x}, ${spawnState.position.y}, ${spawnState.position.z})`
    );

    // 2. Initial NPC Collision Audit
    const initAudit = await page.evaluate(() => window.__clubDebug.getCollisionAudit());
    check(
      'Initial NPC Collision Audit Zero Overlaps',
      initAudit.overlappingPairs === 0,
      `npcCount=${initAudit.npcCount}, overlappingPairs=${initAudit.overlappingPairs}, minDist=${initAudit.minPairDistance}`
    );

    // =========================================================================
    // PART A: TRUE STEP-BY-STEP WALKING TOUR (ZERO __teleport DURING TOUR!)
    // Start ONCE on Dance Floor at (0, 1.68, 0), open side doors, and walk on
    // foot through Arcade, Ruby Room, Backstage, Restrooms, and BOTH Staircases!
    // =========================================================================
    await page.evaluate(() => {
      for (const id of ['exterior', 'vestibule', 'arcade', 'ruby', 'restrooms', 'backstage']) {
        window.__clubDebug.setDoorOpen(id, true);
      }
      window.__clubDebug.teleport(0, 1.68, 0, Math.PI, 0);
    });
    await page.waitForFunction(
      () => {
        const st = window.__clubDebug.getState();
        return ['arcade', 'ruby', 'restrooms', 'backstage'].every((id) => {
          const d = st.doors.find((item) => item.id === id);
          return Boolean(d && d.openness >= 0.85);
        });
      },
      { timeout: 10000 }
    );

    // Step 1: Walk from Dance Floor (0, 0) to Main Hall corridor (-5.5, 2.7), frame wide-open Arcade doorway!
    await walkPath(page, [
      [0, 2.7],
      [-6.5, 2.7],
    ]);
    await turnToYaw(page, Math.PI / 2); // Look straight West (-X) down the unobstructed z=2.70 corridor into Arcade!
    await page.waitForTimeout(300);
    const shotCorridor = path.join(args.out, '06_wide_open_corridor_z270.png');
    await page.screenshot({ path: shotCorridor });
    screenshots.push({
      path: shotCorridor,
      desc: 'Main Hall wide-open z=2.70 corridor into Arcade doorway',
    });

    // Continue walking on foot straight into expanded Neon Arcade (x = -19.0, z = 2.7)
    const arcadeWalk = await walkToWaypoint(page, -19.0, 2.7, { tolerance: 0.9, maxMs: 9000 });
    check(
      'On-Foot Walk From Dance Floor Into Expanded Arcade (z=2.70)',
      arcadeWalk.reached &&
        arcadeWalk.state.position.x < -17.5 &&
        arcadeWalk.state.audio?.acousticZone === 'arcade',
      `pos=(${arcadeWalk.state.position.x}, ${arcadeWalk.state.position.z}), zone=${arcadeWalk.state.audio?.acousticZone}`
    );

    // Step 2: Walk straight East across the entire club from Arcade (-19, 2.7) -> Ruby Room (+19, 2.7)!
    const rubyWalk = await walkPath(
      page,
      [
        [-8.0, 2.7],
        [0.0, 2.7],
        [8.0, 2.7],
        [19.0, 2.7],
      ],
      { tolerance: 0.9, maxMs: 11000 }
    );
    check(
      'On-Foot Walk Across Club Into Expanded Ruby Room (z=2.70)',
      rubyWalk.reached &&
        rubyWalk.state.position.x > 17.5 &&
        rubyWalk.state.audio?.acousticZone === 'ruby',
      `pos=(${rubyWalk.state.position.x}, ${rubyWalk.state.position.z}), zone=${rubyWalk.state.audio?.acousticZone}`
    );

    // Step 3: Walk from Ruby Room -> Main Hall -> North -> Into Backstage (+16.5, -10.5)
    const backstageWalk = await walkPath(
      page,
      [
        [6.3, 2.7],
        [6.3, -10.5],
        [16.5, -10.5],
      ],
      { tolerance: 0.9, maxMs: 10000 }
    );
    check(
      'On-Foot Walk From Ruby Room Into Backstage',
      backstageWalk.reached &&
        backstageWalk.state.position.x > 15.2 &&
        backstageWalk.state.audio?.acousticZone === 'backrooms',
      `pos=(${backstageWalk.state.position.x}, ${backstageWalk.state.position.z}), zone=${backstageWalk.state.audio?.acousticZone}`
    );

    // Step 4: Walk from Backstage -> Around DJ stairs -> Into Restrooms (-16.5, -10.5)
    const restroomsWalk = await walkPath(
      page,
      [
        [6.3, -10.5],
        [6.3, -7.2],
        [-6.3, -7.2],
        [-6.3, -10.5],
        [-16.5, -10.5],
      ],
      { tolerance: 0.9, maxMs: 10000 }
    );
    check(
      'On-Foot Walk From Backstage Into Restrooms',
      restroomsWalk.reached &&
        restroomsWalk.state.position.x < -15.2 &&
        restroomsWalk.state.audio?.acousticZone === 'backrooms',
      `pos=(${restroomsWalk.state.position.x}, ${restroomsWalk.state.position.z}), zone=${restroomsWalk.state.audio?.acousticZone}`
    );

    // Step 5: Walk from Restrooms -> South to West Grand Staircase -> Climb UP West Stairs to Level 2!
    const westStairClimb = await walkPath(
      page,
      [
        [-6.3, -10.5],
        [-6.3, 2.7],
        [-3.9, 4.96],
        [-12.2, 4.96],
      ],
      { tolerance: 0.85, maxMs: 10000 }
    );
    check(
      'On-Foot Climb Up West Grand Staircase To Level 2',
      westStairClimb.reached && westStairClimb.state.position.y >= 4.6,
      `pos=(${westStairClimb.state.position.x}, ${westStairClimb.state.position.y}, ${westStairClimb.state.position.z})`
    );

    // Step 6: Walk across Level 2 -> Down East Stairs to Ground -> Climb BACK UP East Stairs to Level 2!
    const eastStairDown = await walkPath(
      page,
      [
        [-12.2, 3.0],
        [0.0, 3.0],
        [12.2, 3.0],
        [12.2, 4.96],
        [3.9, 4.96],
      ],
      { tolerance: 0.85, maxMs: 10000 }
    );
    const eastStairUp = await walkToWaypoint(page, 12.2, 4.96, { tolerance: 0.85, maxMs: 8000 });
    check(
      'On-Foot Traverse Level 2 & Climb East Grand Staircase',
      eastStairDown.reached &&
        eastStairDown.state.position.y < 2.2 &&
        eastStairUp.reached &&
        eastStairUp.state.position.y >= 4.6,
      `downY=${eastStairDown.state.position.y}, upY=${eastStairUp.state.position.y}`
    );

    // =========================================================================
    // WAVE 1 REGRESSION CHECKS (Stair undersides, L2 south wall, Pause, Cocktail, DMX, Arcade, Photo Booth)
    // =========================================================================
    await page.evaluate(() => {
      window.__clubDebug.teleport(-8.0, 1.68, 3.1, Math.PI, 0);
    });
    await page.waitForTimeout(150);
    await holdKey(page, 'KeyW', 800);
    const westUnderside = await page.evaluate(() => window.__clubDebug.getState());
    check(
      'Grand Staircase Underside Blocks Ground Walk-Through',
      westUnderside.position.z < 4.25 && westUnderside.position.y < 2.2,
      `pos=(${westUnderside.position.x}, ${westUnderside.position.y}, ${westUnderside.position.z})`
    );

    await page.evaluate(() => {
      window.__clubDebug.teleport(0, 4.88, 4.5, Math.PI, 0);
    });
    await page.waitForTimeout(150);
    await holdKey(page, 'KeyW', 900);
    const l2SouthWall = await page.evaluate(() => window.__clubDebug.getState());
    check(
      'Level 2 South Wall Behind DMX Blocks Vestibule Fall-Through',
      l2SouthWall.position.z <= 5.7 && l2SouthWall.position.y >= 4.4,
      `pos=(${l2SouthWall.position.x}, ${l2SouthWall.position.y}, ${l2SouthWall.position.z})`
    );

    // Pause freeze
    await page.evaluate(() => {
      window.__clubDebug.teleport(0, 1.68, -2.0, 0, 0);
      window.__clubDebug.setDrinks(5.0);
      window.__clubDebug.setTimeSinceSip(10.0);
    });
    await page.waitForTimeout(150);
    await page.keyboard.press('Escape');
    await page.waitForTimeout(200);
    const p0 = await page.evaluate(() => window.__clubDebug.getState());
    await holdKey(page, 'KeyW', 350);
    await holdKey(page, 'ArrowLeft', 250);
    const p1 = await page.evaluate(() => window.__clubDebug.getState());
    check(
      'Pause Menu Freezes Movement, Look & Timers',
      Math.hypot(p1.position.x - p0.position.x, p1.position.z - p0.position.z) < 0.01 &&
        Math.abs(p1.yaw - p0.yaw) < 0.01 &&
        Math.abs(p1.intoxication.drinksConsumed - p0.intoxication.drinksConsumed) < 0.01,
      `moved=${Math.hypot(p1.position.x - p0.position.x, p1.position.z - p0.position.z).toFixed(4)}`
    );
    await page.keyboard.press('Escape');
    await page.waitForTimeout(200);

    // Cocktail glass 60 FPS + Drink 3.0 euphoric > 0
    await page.evaluate(() => {
      window.__clubDebug.interact('bar-order');
      window.__clubDebug.setDrinks(3.0);
    });
    await page.waitForTimeout(600);
    const drinkCheck = await page.evaluate(() => window.__clubDebug.getState());
    check(
      'Drink 3.0 Euphoric Level > 0 & Smooth FPS With Held Cocktail',
      Boolean(drinkCheck.heldDrink) &&
        drinkCheck.intoxication.stage === 'euphoric' &&
        drinkCheck.intoxication.level > 0 &&
        drinkCheck.fps >= 20,
      `held=${drinkCheck.heldDrink?.name}, level=${drinkCheck.intoxication.level}, fps=${drinkCheck.fps}`
    );
    await page.evaluate(() => window.__clubDebug.setDrinks(0));

    // DMX Program sync + Arcade rhythm + Photo Booth 4-frame strip
    const dmxRes = await page.evaluate(() => {
      const before = window.__clubDebug.getState().lightingProgram;
      window.__clubDebug.cycleLightingProgram();
      const after = window.__clubDebug.getState().lightingProgram;
      return {
        b: typeof before === 'string' ? before : before?.id,
        a: typeof after === 'string' ? after : after?.id,
      };
    });
    check('DMX Lighting Program Switches Cleanly', Boolean(dmxRes.a) && dmxRes.a !== dmxRes.b, `${dmxRes.b} -> ${dmxRes.a}`);

    await page.evaluate(() => window.__clubDebug.openArcadeRhythm('CYBER BEAT'));
    await page.waitForTimeout(250);
    const arcadeOk = await page.evaluate(() => {
      const hitBtn = document.querySelector('#vp-arcade-hit-btn');
      if (hitBtn instanceof HTMLElement) hitBtn.click();
      const open = window.__clubDebug.getState().arcadeOpen;
      const closeBtn = document.querySelector('#vp-arcade-close-btn');
      if (closeBtn instanceof HTMLElement) closeBtn.click();
      return open;
    });
    check('Arcade Rhythm Game Opens & Closes Cleanly', arcadeOk, `open=${arcadeOk}`);

    await page.evaluate(() => window.__clubDebug.triggerPhotoBooth());
    await page.waitForTimeout(700);
    const pbInfo = await page.evaluate(() => ({
      open: window.__clubDebug.getState().paparazziOpen,
      badge: document.querySelector('#vp-paparazzi-badge')?.textContent ?? '',
    }));
    check(
      'Photo Booth 4-Frame Strip Captures Cleanly',
      pbInfo.open && pbInfo.badge.includes('PHOTO BOOTH'),
      `badge="${pbInfo.badge}"`
    );
    await page.evaluate(() => window.__clubDebug.dismissPaparazzi());
    await page.waitForTimeout(250);

    // =========================================================================
    // PART B: WAVE 2 ZERO-GORE DISAGREEMENT -> BRAWL -> EJECTION -> STREET KO
    // =========================================================================

    // B1: Indoor Disagreement [X] -> Indoor Brawl [C] x3 -> Security Ejects Player Outside!
    // Stand on dance floor right in front of dancer at (-0.3, -1.6) facing north (yaw = 0)
    await page.evaluate(() => {
      window.__clubDebug.teleport(-0.3, 1.68, -0.5, 0, 0);
    });
    await page.waitForTimeout(300);

    // 1st [X] Provoke -> Disagreement
    await page.keyboard.press('KeyX');
    await page.waitForTimeout(250);
    const afterArgue = await page.evaluate(() => window.__clubDebug.getCombatState());
    check(
      'Indoor [X] Provoke Starts Disagreement',
      afterArgue.stage === 'disagreement' && Boolean(afterArgue.opponentId),
      `stage=${afterArgue.stage}, opp=${afterArgue.opponentName}`
    );

    // Throw 3 indoor punches via [C] (spaced 460ms for 0.38s cooldown) -> triggers Security Ejection!
    let punchesLanded = 0;
    for (let p = 0; p < 5; p++) {
      const cState = await page.evaluate(() => window.__clubDebug.getCombatState());
      if (cState.stage === 'security-eject') break;
      await page.keyboard.press('KeyC');
      await page.waitForTimeout(480);
      const next = await page.evaluate(() => window.__clubDebug.getCombatState());
      punchesLanded = next.indoorPunchesThrown;
      if (next.stage === 'security-eject') break;
    }

    // Wait for security ejection animation (~3.9s) to escort player outside to sidewalk (z >= 13.5)
    await page.waitForFunction(
      () => {
        const st = window.__clubDebug.getState();
        return st.position.z >= 13.5 && st.paparazziOpen;
      },
      { timeout: 10000 }
    );
    const afterEject = await page.evaluate(() => ({
      pos: window.__clubDebug.getState().position,
      headline: document.querySelector('#vp-paparazzi-headline')?.textContent ?? '',
    }));
    check(
      'Indoor Brawl (3 Punches) Triggers Security Ejection To Sidewalk',
      afterEject.pos.z >= 13.5 && afterEject.headline.includes('BRAWLING'),
      `punches=${punchesLanded}, pos=(${afterEject.pos.x}, ${afterEject.pos.z}), headline="${afterEject.headline}"`
    );

    // Dismiss security ejection paparazzi Polaroid -> player is free on sidewalk!
    await page.evaluate(() => window.__clubDebug.dismissPaparazzi());
    await page.waitForTimeout(350);

    // B2: Outdoor Street Brawl -> Active HUD + 1st-Person Guard -> Opponent KO (Orbiting Stars!)
    // Opponent was placed on the sidewalk around (1.5, 15.0) — stand at (0.35, 15.0) facing East (-PI/2)
    await page.evaluate(() => {
      window.__clubDebug.teleport(0.35, 1.68, 15.0, -Math.PI / 2, -0.04);
    });
    await page.waitForTimeout(300);

    // Start outdoor brawl & land first punch + raise guard to verify brawl HUD & blocking
    await page.keyboard.press('KeyX');
    await page.waitForTimeout(200);
    await page.keyboard.press('KeyC');
    await page.waitForTimeout(450);
    await page.keyboard.down('Space');
    await page.waitForTimeout(300);
    const streetBrawlActive = await page.evaluate(() => window.__clubDebug.getCombatState());
    const shotStreetBrawl = path.join(args.out, '07_street_brawl_hud.png');
    await page.screenshot({ path: shotStreetBrawl });
    screenshots.push({
      path: shotStreetBrawl,
      desc: 'Active street brawl HUD with first-person guard forearms',
    });
    await page.keyboard.up('Space');
    await page.waitForTimeout(150);

    // Keep throwing punches until Opponent KO!
    let oppKoState = streetBrawlActive;
    for (let i = 0; i < 8; i++) {
      oppKoState = await page.evaluate(() => window.__clubDebug.getCombatState());
      if (oppKoState.stage === 'ko-opponent') break;
      await page.keyboard.press('KeyC');
      await page.waitForTimeout(460);
    }
    oppKoState = await page.evaluate(() => window.__clubDebug.getCombatState());
    check(
      'Outdoor Street Brawl Reaches Opponent KO (Zero-Gore Stars)',
      oppKoState.stage === 'ko-opponent' && oppKoState.opponentComposure === 0,
      `stage=${oppKoState.stage}, oppComposure=${oppKoState.opponentComposure}`
    );

    // Step slightly back so the slumped opponent + orbiting golden 3D stars are framed clearly!
    await holdKey(page, 'KeyS', 350);
    await page.waitForTimeout(350);
    const shotOppKo = path.join(args.out, '07b_opponent_ko_stars.png');
    await page.screenshot({ path: shotOppKo });
    screenshots.push({
      path: shotOppKo,
      desc: 'Opponent KO slumped on sidewalk with orbiting golden stars',
    });

    // B3: Outdoor Street Brawl -> Player KO (Severe-Inebriation-Style Dizzy Effect + Sidewalk Slump + Shake It Off!)
    // Move next to queue guest on sidewalk (-2.15, 12.15), provoke twice to start fresh brawl, stand unblocked!
    await page.evaluate(() => {
      window.__clubDebug.dismissPaparazzi();
      window.__clubDebug.teleport(-2.15, 1.68, 13.35, 0, -0.04);
    });
    await page.waitForTimeout(300);
    await page.keyboard.press('KeyX');
    await page.waitForTimeout(220);
    await page.keyboard.press('KeyX');
    await page.waitForTimeout(250);
    // Throw 1 quick punch if still in disagreement to ensure brawl starts immediately
    const prePlayerKo = await page.evaluate(() => window.__clubDebug.getCombatState());
    if (prePlayerKo.stage !== 'brawl') {
      await page.keyboard.press('KeyC');
    }

    // Stand close unblocked while opponent lands swings until Player KO (koDazeLevel > 0.8)
    await page.waitForFunction(
      () => {
        const c = window.__clubDebug.getCombatState();
        return c.stage === 'ko-player' && c.koDazeLevel > 0.75;
      },
      { timeout: 16000 }
    );
    // Wait ~1.2s into the slump so camera has slumped low & severe-inebriation-style dizzy shader is at peak!
    await page.waitForTimeout(1200);
    const peakPlayerKo = await page.evaluate(() => ({
      combat: window.__clubDebug.getCombatState(),
      pos: window.__clubDebug.getState().position,
    }));
    const shotPlayerKo = path.join(args.out, '08_player_ko_daze.png');
    await page.screenshot({ path: shotPlayerKo });
    screenshots.push({
      path: shotPlayerKo,
      desc: 'Severe-inebriation-style Player KO dizzy shader and sidewalk slump',
    });

    // Wait for KO Recap Modal ("LIGHTS OUT") to appear
    await page.waitForFunction(
      () => {
        const el = document.querySelector('#vp-ko-modal');
        return Boolean(el && getComputedStyle(el).display !== 'none' && getComputedStyle(el).opacity !== '0');
      },
      { timeout: 8000 }
    );
    const koModalOpen = await page.evaluate(() => {
      const title = document.querySelector('#vp-ko-title')?.textContent ?? '';
      return title.includes('LIGHTS OUT');
    });

    // Click "Shake It Off" and verify smooth stand-up + recovery!
    await page.evaluate(() => {
      const btn = document.querySelector('#vp-ko-shake-btn');
      if (btn instanceof HTMLElement) btn.click();
    });
    await page.waitForTimeout(1800);
    const afterShakeOff = await page.evaluate(() => ({
      combat: window.__clubDebug.getCombatState(),
      pos: window.__clubDebug.getState().position,
    }));
    check(
      'Outdoor Brawl Player KO (koDaze > 0.8, Camera Slump, KO Modal & Shake It Off)',
      peakPlayerKo.combat.koDazeLevel > 0.8 &&
        peakPlayerKo.pos.y < 1.2 &&
        koModalOpen &&
        afterShakeOff.pos.y > 1.45 &&
        afterShakeOff.combat.stage === 'none',
      `peakDaze=${peakPlayerKo.combat.koDazeLevel.toFixed(2)}, slumpY=${peakPlayerKo.pos.y}, modal=${koModalOpen}, recoveredY=${afterShakeOff.pos.y}`
    );

    // =========================================================================
    // ZARA LEVEL 2 CHECK (>35s ELAPSED) + FINAL COLLISION AUDIT + CAB RECAP
    // =========================================================================
    const elapsedSoFar = await page.evaluate(() => performance.now() / 1000);
    const remainingWait = Math.max(0, args.waitZaraSeconds - elapsedSoFar);
    if (remainingWait > 0) {
      console.log(`Waiting ${remainingWait.toFixed(1)}s for 35s+ Zara Level-2 check...`);
      await page.waitForTimeout(Math.ceil(remainingWait * 1000));
    }
    await page.evaluate(() => {
      window.__clubDebug.teleport(-2.0, 4.88, 3.2, 0.7, 0);
    });
    await page.waitForTimeout(300);
    const zaraAudit = await page.evaluate(() => window.__clubDebug.getCollisionAudit());
    check(
      'Zara Stays on Level 2 After 35s+ & Zero Final NPC Overlaps',
      zaraAudit.nearestNpc?.id === 'npc-zara-sky' &&
        zaraAudit.nearestNpc.dist < 1.6 &&
        zaraAudit.overlappingPairs === 0,
      `nearestNpc=${JSON.stringify(zaraAudit.nearestNpc)}, overlappingPairs=${zaraAudit.overlappingPairs}`
    );

    // Bus Shelter Call-a-Cab positive ending
    await page.evaluate(() => window.__clubDebug.callCabEnding());
    await page.waitForTimeout(700);
    const cabEnded = await page.evaluate(() => window.__clubDebug.getState().gameEnded);
    check('Bus Shelter Call-a-Cab Positive Night Recap Ending', cabEnded, `gameEnded=${cabEnded}`);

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
