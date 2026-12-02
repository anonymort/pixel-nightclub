import type {
  AcousticZone,
  AudioReactiveState,
  CostumeId,
  HeldDrinkState,
  IntoxicationState,
  MilestoneId,
  NightStats,
  PlayerCombatState,
  PlayerLoadout,
} from '../types';
import type { PaparazziSnapshot } from './paparazzi';
import { findOwnedTouch, moveFloatingStick, startFloatingStick, visualStickCentre } from './touchInput';

export interface UICallbacks {
  onEnter: () => void;
  onResume: () => void;
  onToggleMute: () => boolean;
  onVolumeChange: (v: number) => void;
  onSensitivityChange: (s: number) => void;
  onToggleInvertY: () => boolean;
  onToggleComfortMode: () => boolean;
  onCycleTrack: () => string;
  onToggleQuality: () => boolean;
  onDismissPaparazzi: (wasGameOver: boolean) => void;
  onSelectCostume: (costume: CostumeId) => void;
  onCycleCostume: () => CostumeId;
  onToggleMap: () => void;
  onCloseArcade: (finalScore: number, highScore: number) => void;
  /** Fired as soon as an arcade round ends, so the score is saved even if the cabinet is never closed. */
  onArcadeRoundComplete?: (finalScore: number, highScore: number) => void;
  /** Pause-menu progress controls (MAT-825). */
  onExportProgress?: () => void;
  onImportProgress?: (fileText: string) => void;
  onResetProgress?: () => void;
  onArcadeHitSfx: () => void;
  onPlayAgain: () => void;
  onShakeOffKo: () => void;
  onTouchMove: (x: number, y: number, sprint: boolean) => void;
  onTouchLook: (dx: number, dy: number) => void;
  onTouchGuard: (holding: boolean) => void;
  onTouchProvoke: () => void;
  onTouchSensitivityChange: (s: number) => void;
  onToggleTouchLeftHanded: () => boolean;
  onTouchInteract: () => void;
  onTouchSip: () => void;
  onTouchDance: () => void;
  onTouchPunch: () => void;
  onTouchPause: () => void;
}

interface ActiveToast {
  el: HTMLElement;
  text: string;
  hideTimer: number;
  removeTimer?: number;
}


const MILESTONE_META: ReadonlyArray<{ id: MilestoneId; label: string }> = [
  { id: 'coat-check', label: 'Check Coat at Vestibule' },
  { id: 'vip-access', label: 'Unlock VIP Lounge' },
  { id: 'partner-dance', label: 'Dance with a Partner' },
  { id: 'romance', label: 'Spark a Club Romance' },
  { id: 'dmx-console', label: 'Control Balcony DMX' },
  { id: 'ruby-scratch', label: 'Scratch Ruby Vinyl' },
  { id: 'ramen', label: 'Eat Midnight Ramen' },
  { id: 'vinyl-secret', label: 'Dig Hidden Vinyl Track' },
  { id: 'arcade-play', label: 'Play Neon Arcade' },
  { id: 'all-zones', label: 'Visit All 7 Club Zones' },
];

const ZONE_DIRECTORY: ReadonlyArray<{ id: AcousticZone; name: string; floor: string }> = [
  { id: 'exterior', name: 'City Boulevard & Storefronts', floor: 'L1' },
  { id: 'vestibule', name: 'Soundlock & Coatroom', floor: 'L1' },
  { id: 'interior', name: 'Main Floor, Bar, DJ & VIP', floor: 'L1' },
  { id: 'arcade', name: 'Neon Arcade & Photo Booth', floor: 'L1' },
  { id: 'ruby', name: 'The Ruby Room (Techno Vault)', floor: 'L1' },
  { id: 'backrooms', name: 'Backstage & Restrooms', floor: 'L1' },
  { id: 'mezzanine', name: 'Sky Lounge & DMX Balcony', floor: 'L2' },
];

const COSTUME_NAMES: Record<CostumeId, string> = {
  'midnight-tux': 'Midnight Tux',
  'cyber-rave': 'Cyber Rave',
  'velvet-glamour': 'Velvet Glamour',
  'street-icon': 'Street Icon',
  'after-hours-gold': 'After-Hours Gold',
};

export class ClubUI {
  private readonly root: HTMLElement;
  private readonly landingEl: HTMLElement;
  private readonly hudEl: HTMLElement;
  private readonly reticleEl: HTMLElement;
  private readonly interactEl: HTMLElement;
  private readonly interactLabelEl: HTMLElement;
  private readonly nightClockEl: HTMLElement;
  private readonly nightPhaseEl: HTMLElement;
  private readonly stampToggleEl: HTMLButtonElement;
  private readonly stampCountEl: HTMLElement;
  private readonly stampDrawerEl: HTMLElement;
  private readonly stampListEl: HTMLElement;
  private readonly stampZonesEl: HTMLElement;
  private readonly buzzMeterEl: HTMLElement;
  private readonly buzzTextEl: HTMLElement;
  private readonly buzzStageEl: HTMLElement;
  private readonly buzzFillEl: HTMLElement;
  private readonly buzzSoberEl: HTMLElement;
  private readonly danceBadgeEl: HTMLElement;
  private readonly danceBadgeTextEl: HTMLElement;
  private readonly shadesVisorEl: HTMLElement;
  private readonly costumeBtns: HTMLButtonElement[] = [];
  private readonly loadoutTrayEl: HTMLElement;
  private readonly drinkPillEl: HTMLElement;
  private readonly drinkSwatchEl: HTMLElement;
  private readonly drinkLabelEl: HTMLElement;
  private readonly trackNameEl: HTMLElement;
  private readonly bpmEl: HTMLElement;
  private readonly zoneChipEl: HTMLElement;
  private readonly muteBadgeEl: HTMLElement;
  private readonly eqBars: HTMLElement[] = [];
  private readonly toastStackEl: HTMLElement;
  private readonly pauseEl: HTMLElement;
  private readonly qualityBtnEl: HTMLButtonElement;
  private readonly muteBtnEl: HTMLButtonElement;
  private readonly sensValEl: HTMLElement;
  private readonly invertYBtnEl: HTMLButtonElement;
  private readonly comfortBtnEl: HTMLButtonElement;
  private readonly flashOverlayEl: HTMLElement;
  private readonly paparazziModalEl: HTMLElement;
  private readonly paparazziBadgeEl: HTMLElement;
  private readonly paparazziImgEl: HTMLImageElement;
  private readonly paparazziHeadlineEl: HTMLElement;
  private readonly paparazziCaptionEl: HTMLElement;
  private readonly paparazziSaveEl: HTMLAnchorElement;
  private readonly paparazziCloseBtnEl: HTMLButtonElement;
  private readonly gameOverEl: HTMLElement;
  private readonly gameOverCardEl: HTMLElement;
  private readonly gameOverBadgeEl: HTMLElement;
  private readonly gameOverTitleEl: HTMLElement;
  private readonly gameOverImgEl: HTMLImageElement;
  private readonly gameOverSummaryEl: HTMLElement;
  private readonly gameOverStatsEl: HTMLElement;
  private readonly gameOverItemsEl: HTMLElement;
  private readonly gameOverQuoteEl: HTMLElement;
  private readonly gameOverSaveEl: HTMLAnchorElement;
  private readonly mapModalEl: HTMLElement;
  private readonly mapPlayerDotEl: SVGElement;
  private readonly mapFloorLabelEl: HTMLElement;
  private readonly mapZoneListEl: HTMLElement;
  private readonly arcadeModalEl: HTMLElement;
  private readonly arcadeTitleEl: HTMLElement;
  private readonly arcadeBeatCounterEl: HTMLElement;
  private readonly arcadeScoreEl: HTMLElement;
  private readonly arcadeHighEl: HTMLElement;
  private readonly arcadeCursorEl: HTMLElement;
  private readonly arcadeFeedbackEl: HTMLElement;
  private readonly arcadeHitBtnEl: HTMLButtonElement;
  private readonly arcadeReplayBtnEl: HTMLButtonElement;
  private readonly combatHudEl: HTMLElement;
  private readonly combatStageEl: HTMLElement;
  private readonly combatBlockBadgeEl: HTMLElement;
  private readonly combatPlayerFillEl: HTMLElement;
  private readonly combatPlayerValEl: HTMLElement;
  private readonly combatOppNameEl: HTMLElement;
  private readonly combatOppFillEl: HTMLElement;
  private readonly combatOppValEl: HTMLElement;
  private readonly koModalEl: HTMLElement;
  private readonly koImgEl: HTMLImageElement;
  private readonly koSummaryEl: HTMLElement;
  private readonly koSaveEl: HTMLAnchorElement;
  private readonly touchControlsEl: HTMLElement;
  private resetTouchGestures: () => void = () => {};

  private readonly callbacks: UICallbacks;
  private entered = false;
  private lastInteractPrompt: string | null | undefined;
  private paparazziIsGameOver = false;
  private activeToasts: ActiveToast[] = [];
  private flashTimer: number | null = null;
  private stampOpen = false;
  private comfortMode = false;

  // 5-Beat Arcade Rhythm mini-game state
  private arcadeOpen = false;
  private arcadeFinished = false;
  private arcadeScore = 0;
  private arcadeHighScore = 0;
  private arcadeCombo = 0;
  private arcadeBeatIndex = 0;
  private readonly arcadeTotalBeats = 5;
  private arcadeLastBeatPhase = 0;
  private arcadeFallbackPhase = 0;
  private arcadeLastHitTs = 0;
  private arcadeCabinetName = 'NEON ARCADE';

  private readonly cleanupFns: Array<() => void> = [];

  constructor(root: HTMLElement, callbacks: UICallbacks) {
    this.root = root;
    this.callbacks = callbacks;
    this.root.innerHTML = `
      <div class="vp-landing" id="vp-landing" role="dialog" aria-modal="true" aria-labelledby="vp-landing-title">
        <div class="vp-landing-card">
          <div class="vp-badge">First-Person 3D Nightclub Simulation</div>
          <h1 class="vp-title" id="vp-landing-title">VELVET PULSE</h1>
          <p class="vp-subtitle">
            Step off the rain-slicked city street, explore the main floor, Sky Lounge, Neon Arcade,
            and Ruby Room, dance with clubbers, pace your cocktails, and pose for the paparazzi.
          </p>
          <div class="vp-costume-section">
            <div class="vp-costume-heading">Choose Your Night Costume</div>
            <div class="vp-costume-grid" id="vp-costume-grid">
              <button type="button" class="vp-costume-btn active" data-costume="midnight-tux">
                <span class="vp-costume-swatch" style="background: linear-gradient(135deg, #1b1730 50%, #e8c04d 50%)"></span>
                <span>Midnight Tux</span>
              </button>
              <button type="button" class="vp-costume-btn" data-costume="cyber-rave">
                <span class="vp-costume-swatch" style="background: linear-gradient(135deg, #00e5ff 50%, #ff2a9d 50%)"></span>
                <span>Cyber Rave</span>
              </button>
              <button type="button" class="vp-costume-btn" data-costume="velvet-glamour">
                <span class="vp-costume-swatch" style="background: linear-gradient(135deg, #8b123b 50%, #dca94a 50%)"></span>
                <span>Velvet Glamour</span>
              </button>
              <button type="button" class="vp-costume-btn" data-costume="street-icon">
                <span class="vp-costume-swatch" style="background: linear-gradient(135deg, #0f513e 50%, #f1eadf 50%)"></span>
                <span>Street Icon</span>
              </button>
              <button type="button" class="vp-costume-btn" data-costume="after-hours-gold">
                <span class="vp-costume-swatch" style="background: linear-gradient(135deg, #c8a156 50%, #f7f1e5 50%)"></span>
                <span>After-Hours Gold</span>
              </button>
            </div>
          </div>
          <button type="button" class="vp-enter-btn" id="vp-enter-btn">Enter the Night</button>
          <div class="vp-controls-strip">
            <span><kbd class="vp-key">W A S D</kbd> Move</span>
            <span><kbd class="vp-key">SHIFT</kbd> Sprint</span>
            <span><kbd class="vp-key">E</kbd> Interact</span>
            <span><kbd class="vp-key">V</kbd> Dance</span>
            <span><kbd class="vp-key">F</kbd> Sip</span>
            <span><kbd class="vp-key">TAB</kbd> Map</span>
          </div>
        </div>
      </div>

      <div class="vp-shades-visor" id="vp-shades-visor" aria-hidden="true">
        <div class="vp-visor-frame"></div>
        <div class="vp-visor-tag">NEON VISOR · [G] Toggle</div>
      </div>

      <div class="vp-hud" id="vp-hud">
        <div class="vp-reticle" id="vp-reticle"></div>

        <div class="vp-interact-prompt" id="vp-interact-prompt">
          <span class="vp-interact-key">E</span>
          <span id="vp-interact-label">Interact</span>
        </div>

        <div class="vp-top-left-stack">
          <div class="vp-night-bar">
            <div class="vp-clock-pill">
              <span class="vp-clock-time" id="vp-night-clock">11:00 PM</span>
              <span class="vp-clock-phase" id="vp-night-phase">DOORS</span>
            </div>
            <button type="button" class="vp-stamp-toggle" id="vp-stamp-toggle" aria-expanded="false" aria-controls="vp-stamp-drawer">
              <span id="vp-stamp-count">STAMPS 0/10</span>
              <kbd class="vp-key">B</kbd>
            </button>
          </div>

          <div class="vp-stamp-drawer" id="vp-stamp-drawer" aria-label="Night Bucket List">
            <div class="vp-stamp-drawer-head">
              <span>NIGHT BUCKET LIST</span>
              <span id="vp-stamp-zones">Zones 1/7</span>
            </div>
            <ul class="vp-stamp-list" id="vp-stamp-list"></ul>
          </div>

          <div class="vp-buzz-meter" id="vp-buzz-meter">
            <div class="vp-buzz-header">
              <span class="vp-buzz-count" id="vp-buzz-text">0.0 / 10 DRINKS</span>
              <span class="vp-buzz-stage" id="vp-buzz-stage">SOBER</span>
            </div>
            <div class="vp-buzz-track">
              <div class="vp-buzz-fill" id="vp-buzz-fill"></div>
            </div>
            <div class="vp-buzz-sober" id="vp-buzz-sober">↓ Sobering up...</div>
          </div>
        </div>

        <div class="vp-dance-badge" id="vp-dance-badge">
          <span class="vp-dance-dot"></span>
          <span id="vp-dance-badge-text">DANCING · [V] Stop</span>
        </div>

        <div class="vp-toast-stack" id="vp-toast-stack" role="status" aria-live="polite"></div>

        <div class="vp-combat-hud" id="vp-combat-hud" aria-live="polite">
          <div class="vp-combat-head">
            <span class="vp-combat-stage" id="vp-combat-stage">STREET BRAWL</span>
            <span class="vp-combat-guard" id="vp-combat-guard">GUARDING</span>
          </div>
          <div class="vp-combat-bars">
            <div class="vp-combat-side">
              <div class="vp-combat-row">
                <span>YOUR COMPOSURE</span>
                <span id="vp-combat-player-val">100</span>
              </div>
              <div class="vp-combat-track">
                <div class="vp-combat-fill player" id="vp-combat-player-fill" style="width: 100%"></div>
              </div>
            </div>
            <div class="vp-combat-vs">VS</div>
            <div class="vp-combat-side">
              <div class="vp-combat-row">
                <span id="vp-combat-opp-name">OPPONENT</span>
                <span id="vp-combat-opp-val">100</span>
              </div>
              <div class="vp-combat-track">
                <div class="vp-combat-fill opp" id="vp-combat-opp-fill" style="width: 100%"></div>
              </div>
            </div>
          </div>
          <div class="vp-combat-hints">
            <span><kbd class="vp-key">C</kbd> Punch</span>
            <span><kbd class="vp-key">SPACE</kbd> Hold Block</span>
            <span><kbd class="vp-key">X</kbd> Argue</span>
          </div>
        </div>

        <div class="vp-quick-hints">
          <span><kbd class="vp-key">TAB</kbd> Map</span>
          <span><kbd class="vp-key">V</kbd> Dance</span>
          <span><kbd class="vp-key">T</kbd> Track</span>
          <span><kbd class="vp-key">M</kbd> <span id="vp-mute-badge">Audio On</span></span>
          <span><kbd class="vp-key">Q</kbd> Bloom</span>
          <span><kbd class="vp-key">ESC</kbd> Menu</span>
        </div>

        <div class="vp-now-playing">
          <div class="vp-eq" id="vp-eq">
            <div class="vp-eq-bar"></div>
            <div class="vp-eq-bar"></div>
            <div class="vp-eq-bar"></div>
            <div class="vp-eq-bar"></div>
          </div>
          <div class="vp-track-meta">
            <div class="vp-track-name" id="vp-track-name">Velvet Pulse — Deep House</div>
            <div class="vp-track-sub">
              <span id="vp-bpm">124 BPM</span>
              <span class="vp-zone-chip" id="vp-zone-chip">EXTERIOR</span>
            </div>
          </div>
        </div>

        <div class="vp-right-dock">
          <div class="vp-loadout-tray" id="vp-loadout-tray"></div>
          <div class="vp-drink-pill" id="vp-drink-pill">
            <span class="vp-drink-swatch" id="vp-drink-swatch"></span>
            <span id="vp-drink-label">Holding Cocktail</span>
            <kbd class="vp-key">F</kbd>
          </div>
        </div>

        <div class="vp-touch-controls" id="vp-touch-controls" data-hand="right">
          <div class="vp-touch-move-zone" id="vp-touch-move-zone" aria-hidden="true">
            <div class="vp-touch-stick idle" id="vp-touch-stick">
              <div class="vp-touch-knob" id="vp-touch-knob"></div>
            </div>
          </div>
          <div class="vp-touch-look-zone" id="vp-touch-look-zone" aria-hidden="true">
            <span class="vp-touch-look-hint" id="vp-touch-look-hint">Drag to look</span>
          </div>
          <div class="vp-touch-utility" role="toolbar" aria-label="Menus">
            <button type="button" class="vp-touch-util-btn" id="vp-touch-map" aria-label="Club map">Map</button>
            <button type="button" class="vp-touch-util-btn" id="vp-touch-pause" aria-label="Pause menu">
              <span aria-hidden="true">❚❚</span>
            </button>
          </div>
          <div class="vp-touch-actions" role="group" aria-label="Actions">
            <button type="button" class="vp-touch-btn vp-touch-use" id="vp-touch-interact" aria-label="Interact (nothing nearby)">Use</button>
            <button type="button" class="vp-touch-btn slot-hit" id="vp-touch-punch" aria-label="Punch">Hit</button>
            <button type="button" class="vp-touch-btn slot-guard" id="vp-touch-guard" aria-label="Hold to guard" aria-pressed="false">Guard</button>
            <button type="button" class="vp-touch-btn slot-argue" id="vp-touch-provoke" aria-label="Argue with the nearest patron">Argue</button>
            <button type="button" class="vp-touch-btn slot-dance" id="vp-touch-dance" aria-label="Dance" aria-pressed="false">Dance</button>
            <button type="button" class="vp-touch-btn slot-sip" id="vp-touch-sip" aria-label="Sip your drink">Sip</button>
          </div>
        </div>
      </div>

      <div class="vp-flash-overlay" id="vp-flash-overlay"></div>
      <div class="vp-lights-up" id="vp-lights-up" aria-hidden="true"></div>

      <div class="vp-paparazzi-modal" id="vp-paparazzi-modal" role="dialog" aria-modal="true" aria-labelledby="vp-paparazzi-headline">
        <div class="vp-paparazzi-sheet">
          <div class="vp-paparazzi-badge" id="vp-paparazzi-badge">PAPARAZZI EXCLUSIVE SNAPSHOT</div>
          <div class="vp-polaroid-wrap">
            <img id="vp-paparazzi-img" class="vp-polaroid-img" alt="Velvet Pulse Snapshot" />
          </div>
          <div class="vp-paparazzi-headline" id="vp-paparazzi-headline">CAUGHT LEAVING VELVET PULSE!</div>
          <div class="vp-paparazzi-caption" id="vp-paparazzi-caption"></div>
          <div class="vp-paparazzi-actions">
            <a class="vp-pause-btn" id="vp-paparazzi-save" download="velvet-pulse-snapshot.png" href="#">
              Save Snapshot
            </a>
            <button type="button" class="vp-pause-btn primary" id="vp-paparazzi-close">Back to the Night</button>
          </div>
        </div>
      </div>

      <div class="vp-gameover" id="vp-gameover" role="dialog" aria-modal="true" aria-labelledby="vp-gameover-title">
        <div class="vp-gameover-card" id="vp-gameover-card">
          <div class="vp-gameover-badge" id="vp-gameover-badge">KICKED OUT · 10/10 DRINKS</div>
          <h2 class="vp-gameover-title" id="vp-gameover-title">NIGHT OVER</h2>
          <div class="vp-gameover-thumb-wrap">
            <img id="vp-gameover-img" class="vp-gameover-thumb" alt="Night Snapshot" />
          </div>
          <div class="vp-gameover-summary" id="vp-gameover-summary">
            10.0 / 10 Drinks Consumed
          </div>
          <div class="vp-gameover-stats" id="vp-gameover-stats"></div>
          <div class="vp-gameover-items" id="vp-gameover-items"></div>
          <p class="vp-gameover-quote" id="vp-gameover-quote">
            Security called you a cab. Velvet Pulse will see you next weekend.
          </p>
          <div class="vp-paparazzi-actions">
            <a class="vp-pause-btn" id="vp-gameover-save" download="velvet-pulse-night-recap.png" href="#">
              Save Polaroid
            </a>
            <button type="button" class="vp-enter-btn vp-play-again-btn" id="vp-play-again-btn">Play Again</button>
          </div>
        </div>
      </div>

      <div class="vp-ko-modal" id="vp-ko-modal" role="dialog" aria-modal="true" aria-labelledby="vp-ko-title">
        <div class="vp-ko-card">
          <div class="vp-ko-badge">KNOCKED OUT COLD · SEEING NEON STARS</div>
          <h2 class="vp-ko-title" id="vp-ko-title">LIGHTS OUT</h2>
          <div class="vp-gameover-thumb-wrap">
            <img id="vp-ko-img" class="vp-gameover-thumb" alt="Knockout Polaroid Snapshot" />
          </div>
          <div class="vp-gameover-summary" id="vp-ko-summary">
            Knocked dizzy outside Velvet Pulse.
          </div>
          <p class="vp-gameover-quote">
            The neon street spins around you. Take a breather and shake off the stars, or start a fresh night.
          </p>
          <div class="vp-paparazzi-actions">
            <a class="vp-pause-btn" id="vp-ko-save" download="velvet-pulse-ko.png" href="#">
              Save Polaroid
            </a>
            <button type="button" class="vp-enter-btn vp-play-again-btn" id="vp-ko-shake-btn">Shake It Off</button>
            <button type="button" class="vp-pause-btn" id="vp-ko-restart-btn">Play Again</button>
          </div>
        </div>
      </div>

      <div class="vp-map-modal" id="vp-map-modal" role="dialog" aria-modal="true" aria-labelledby="vp-map-title">
        <div class="vp-map-card">
          <div class="vp-map-head">
            <div>
              <div class="vp-badge" style="margin-bottom: 4px">VELVET PULSE · FLOORPLAN</div>
              <h2 class="vp-map-title" id="vp-map-title">CLUB MAP & ZONE DIRECTORY</h2>
            </div>
            <span class="vp-map-floor-badge" id="vp-map-floor-label">LEVEL 1</span>
          </div>
          <div class="vp-map-body">
            <svg class="vp-map-svg" viewBox="-26.5 -18 53 48" aria-label="Club architectural map">
              <!-- Exterior street & sidewalks -->
              <rect x="-25.5" y="10" width="51" height="18.5" rx="1" fill="#0d0e1a" stroke="#2c3152" stroke-width="0.35" />
              <line x1="-25.5" y1="16" x2="25.5" y2="16" stroke="#3b426b" stroke-width="0.25" stroke-dasharray="1.2 0.8" />
              <line x1="-25.5" y1="25.5" x2="25.5" y2="25.5" stroke="#3b426b" stroke-width="0.25" />
              <text x="0" y="21.5" text-anchor="middle" fill="#6f78a8" font-size="1.7" font-family="Orbitron, sans-serif">BOULEVARD</text>
              <text x="-9" y="27.6" text-anchor="middle" fill="#ff9f43" font-size="1.35">RAMEN</text>
              <text x="9" y="27.6" text-anchor="middle" fill="#a855f7" font-size="1.35">VINYL</text>
              <text x="-12" y="14" text-anchor="middle" fill="#00e5ff" font-size="1.3">CAB STOP</text>

              <!-- Main Hall -->
              <rect x="-14" y="-16" width="28" height="22" rx="0.6" fill="#170c2b" stroke="#ff2a9d" stroke-width="0.45" />
              <!-- Dance Floor -->
              <rect x="-5.5" y="-8" width="11" height="10" fill="rgba(255,42,157,0.16)" stroke="#ff2a9d" stroke-width="0.25" />
              <text x="0" y="-2.5" text-anchor="middle" fill="#ffd6ec" font-size="1.5" font-family="Orbitron, sans-serif">DANCE FLOOR</text>
              <!-- DJ Stage -->
              <rect x="-5.5" y="-15.5" width="11" height="6" fill="rgba(0,229,255,0.16)" stroke="#00e5ff" stroke-width="0.25" />
              <text x="0" y="-12" text-anchor="middle" fill="#00e5ff" font-size="1.5" font-family="Orbitron, sans-serif">DJ STAGE</text>
              <!-- Main Bar & VIP (trimmed north of z = 1.25 for open east-west corridor) -->
              <rect x="-13.5" y="-6" width="5.5" height="7.25" fill="rgba(157,78,221,0.18)" stroke="#9d4edd" stroke-width="0.25" />
              <text x="-10.8" y="-2.0" text-anchor="middle" fill="#e9d5ff" font-size="1.35">BAR</text>
              <rect x="7.5" y="-6" width="6" height="7.25" fill="rgba(255,200,61,0.16)" stroke="#ffc83d" stroke-width="0.25" />
              <text x="10.5" y="-2.0" text-anchor="middle" fill="#ffe599" font-size="1.35">VIP</text>
              <!-- Wide East-West Side-Room Corridor (z = 1.25..4.05) -->
              <rect x="-13.8" y="1.4" width="27.6" height="2.6" fill="rgba(0,229,255,0.06)" />
              <!-- Doorway markers at z = 2.70 -->
              <line x1="-14" y1="1.85" x2="-14" y2="3.55" stroke="#2dd4bf" stroke-width="0.7" />
              <line x1="14" y1="1.85" x2="14" y2="3.55" stroke="#fb7185" stroke-width="0.7" />
              <!-- Vestibule -->
              <rect x="-4" y="6" width="8" height="4" fill="#101a2e" stroke="#00e5ff" stroke-width="0.35" />
              <text x="0" y="8.4" text-anchor="middle" fill="#cffafe" font-size="1.2">COAT</text>

              <!-- Expanded Arcade Lounge (x = -25..-14) -->
              <rect x="-25" y="-6.8" width="11" height="12.4" rx="0.4" fill="#0d2226" stroke="#2dd4bf" stroke-width="0.38" />
              <text x="-19.5" y="-0.4" text-anchor="middle" fill="#99f6e4" font-size="1.45" font-family="Orbitron, sans-serif">ARCADE</text>
              <text x="-19.5" y="1.7" text-anchor="middle" fill="#5eead4" font-size="1.1">&amp; BOOTH</text>

              <!-- Restrooms -->
              <rect x="-21" y="-14.5" width="7" height="7.4" rx="0.4" fill="#1c1926" stroke="#f59e0b" stroke-width="0.35" />
              <text x="-17.5" y="-10.4" text-anchor="middle" fill="#fde68a" font-size="1.25">RESTROOMS</text>

              <!-- Expanded Ruby Room (x = 14..25) -->
              <rect x="14" y="-6.8" width="11" height="12.4" rx="0.4" fill="#2a0b18" stroke="#fb7185" stroke-width="0.38" />
              <text x="19.5" y="-0.4" text-anchor="middle" fill="#fecdd3" font-size="1.45" font-family="Orbitron, sans-serif">RUBY</text>
              <text x="19.5" y="1.7" text-anchor="middle" fill="#fda4af" font-size="1.1">ROOM</text>

              <!-- Backstage -->
              <rect x="14" y="-16.5" width="8" height="9" rx="0.4" fill="#1b1526" stroke="#a855f7" stroke-width="0.35" />
              <text x="18" y="-11.6" text-anchor="middle" fill="#e9d5ff" font-size="1.25">BACKSTAGE</text>

              <!-- Level 2 Mezzanine dashed outline -->
              <path d="M -13.8 5.8 L 13.8 5.8 L 13.8 -7.5 L 8.4 -7.5 L 8.4 1.8 L -8.4 1.8 L -8.4 -7.5 L -13.8 -7.5 Z" fill="none" stroke="#ffc83d" stroke-width="0.28" stroke-dasharray="0.9 0.7" opacity="0.72" />
              <text x="0" y="5.1" text-anchor="middle" fill="#ffe599" font-size="1.1">L2 SKY LOUNGE &amp; STAIRS</text>

              <!-- Live Player Marker -->
              <g id="vp-map-player-dot" transform="translate(0, 14.8)">
                <circle r="1.4" fill="rgba(0,229,255,0.28)" />
                <circle r="0.72" fill="#00e5ff" stroke="#ffffff" stroke-width="0.28" />
              </g>
            </svg>
            <div class="vp-map-directory">
              <div class="vp-map-dir-heading">ZONES EXPLORED</div>
              <ul class="vp-map-zone-list" id="vp-map-zone-list"></ul>
              <button type="button" class="vp-pause-btn primary" id="vp-map-close-btn">Close Map (TAB)</button>
            </div>
          </div>
        </div>
      </div>

      <div class="vp-arcade-modal" id="vp-arcade-modal" role="dialog" aria-modal="true" aria-labelledby="vp-arcade-title">
        <div class="vp-arcade-card">
          <div class="vp-badge" style="margin-bottom: 2px">NEON ARCADE · 5-BEAT RHYTHM CHALLENGE</div>
          <h2 class="vp-arcade-title" id="vp-arcade-title">CYBER BEAT</h2>
          <div class="vp-arcade-scores">
            <span>SCORE: <strong id="vp-arcade-score">0</strong></span>
            <span>BEST: <strong id="vp-arcade-high">${this.arcadeHighScore}</strong></span>
            <span id="vp-arcade-beat-counter">BEAT 1 / 5</span>
          </div>
          <div class="vp-arcade-track">
            <div class="vp-arcade-target-zone"></div>
            <div class="vp-arcade-cursor" id="vp-arcade-cursor"></div>
          </div>
          <div class="vp-arcade-feedback" id="vp-arcade-feedback">Hit SPACE or click when the pulse crosses center!</div>
          <div class="vp-arcade-actions">
            <button type="button" class="vp-enter-btn vp-arcade-hit-btn" id="vp-arcade-hit-btn">HIT BEAT (SPACE)</button>
            <button type="button" class="vp-pause-btn" id="vp-arcade-replay-btn" style="display: none">Play Again</button>
            <button type="button" class="vp-pause-btn" id="vp-arcade-close-btn">Exit Cabinet</button>
          </div>
        </div>
      </div>

      <div class="vp-pause" id="vp-pause" role="dialog" aria-modal="true" aria-labelledby="vp-pause-title">
        <div class="vp-pause-card">
          <div class="vp-pause-title" id="vp-pause-title">VELVET PULSE</div>
          <button type="button" class="vp-pause-btn primary" id="vp-resume-btn">Resume Night</button>
          <div class="vp-pause-row">
            <label for="vp-vol-slider">Master Volume</label>
            <input class="vp-range" id="vp-vol-slider" type="range" min="0" max="1" step="0.02" value="0.82" />
          </div>
          <div class="vp-pause-row">
            <label for="vp-sens-slider">Mouse Sensitivity (<span id="vp-sens-val">1.0×</span>)</label>
            <input class="vp-range" id="vp-sens-slider" type="range" min="0.3" max="2.2" step="0.05" value="1.0" />
          </div>
          <div class="vp-pause-row vp-touch-only">
            <label for="vp-touch-sens-slider">Touch Look Sensitivity (<span id="vp-touch-sens-val">1.0×</span>)</label>
            <input class="vp-range" id="vp-touch-sens-slider" type="range" min="0.3" max="2.2" step="0.05" value="1.0" />
          </div>
          <button type="button" class="vp-pause-btn vp-touch-only" id="vp-touch-hand-btn" aria-pressed="false">Touch Layout: Right-Handed</button>
          <div class="vp-pause-grid">
            <button type="button" class="vp-pause-btn" id="vp-invert-btn">Invert-Y: Off</button>
            <button type="button" class="vp-pause-btn" id="vp-comfort-btn">Comfort Mode: Off</button>
          </div>
          <button type="button" class="vp-pause-btn" id="vp-track-btn">Switch DJ Track (T)</button>
          <button type="button" class="vp-pause-btn" id="vp-mute-btn">Mute Audio (M)</button>
          <button type="button" class="vp-pause-btn" id="vp-quality-btn">Bloom Post-FX: High (Q)</button>
          <div class="vp-pause-grid">
            <button type="button" class="vp-pause-btn" id="vp-costume-swap-btn">Swap Costume</button>
            <button type="button" class="vp-pause-btn" id="vp-open-map-btn">Club Map (TAB)</button>
          </div>
          <section class="vp-progress" aria-labelledby="vp-progress-title">
            <h3 class="vp-progress-title" id="vp-progress-title">Your Velvet Pulse record</h3>
            <p class="vp-progress-summary" id="vp-progress-summary">First night here.</p>
            <div class="vp-pause-grid vp-progress-actions">
              <button type="button" class="vp-pause-btn" id="vp-export-progress-btn">Export Save</button>
              <button type="button" class="vp-pause-btn" id="vp-import-progress-btn">Import Save</button>
            </div>
            <button type="button" class="vp-pause-btn vp-danger-btn" id="vp-reset-progress-btn">Reset Progress</button>
            <input type="file" id="vp-import-progress-file" accept="application/json,.json" hidden />
          </section>
        </div>
      </div>
    `;

    this.landingEl = this.root.querySelector('#vp-landing')!;
    this.hudEl = this.root.querySelector('#vp-hud')!;
    this.reticleEl = this.root.querySelector('#vp-reticle')!;
    this.interactEl = this.root.querySelector('#vp-interact-prompt')!;
    this.interactLabelEl = this.root.querySelector('#vp-interact-label')!;
    this.nightClockEl = this.root.querySelector('#vp-night-clock')!;
    this.nightPhaseEl = this.root.querySelector('#vp-night-phase')!;
    this.stampToggleEl = this.root.querySelector('#vp-stamp-toggle')!;
    this.stampCountEl = this.root.querySelector('#vp-stamp-count')!;
    this.stampDrawerEl = this.root.querySelector('#vp-stamp-drawer')!;
    this.stampListEl = this.root.querySelector('#vp-stamp-list')!;
    this.stampZonesEl = this.root.querySelector('#vp-stamp-zones')!;
    this.buzzMeterEl = this.root.querySelector('#vp-buzz-meter')!;
    this.buzzTextEl = this.root.querySelector('#vp-buzz-text')!;
    this.buzzStageEl = this.root.querySelector('#vp-buzz-stage')!;
    this.buzzFillEl = this.root.querySelector('#vp-buzz-fill')!;
    this.buzzSoberEl = this.root.querySelector('#vp-buzz-sober')!;
    this.danceBadgeEl = this.root.querySelector('#vp-dance-badge')!;
    this.danceBadgeTextEl = this.root.querySelector('#vp-dance-badge-text')!;
    this.shadesVisorEl = this.root.querySelector('#vp-shades-visor')!;
    this.loadoutTrayEl = this.root.querySelector('#vp-loadout-tray')!;
    this.drinkPillEl = this.root.querySelector('#vp-drink-pill')!;
    this.drinkSwatchEl = this.root.querySelector('#vp-drink-swatch')!;
    this.drinkLabelEl = this.root.querySelector('#vp-drink-label')!;
    this.trackNameEl = this.root.querySelector('#vp-track-name')!;
    this.bpmEl = this.root.querySelector('#vp-bpm')!;
    this.zoneChipEl = this.root.querySelector('#vp-zone-chip')!;
    this.muteBadgeEl = this.root.querySelector('#vp-mute-badge')!;
    this.toastStackEl = this.root.querySelector('#vp-toast-stack')!;
    this.pauseEl = this.root.querySelector('#vp-pause')!;
    this.qualityBtnEl = this.root.querySelector('#vp-quality-btn')!;
    this.muteBtnEl = this.root.querySelector('#vp-mute-btn')!;
    this.sensValEl = this.root.querySelector('#vp-sens-val')!;
    this.invertYBtnEl = this.root.querySelector('#vp-invert-btn')!;
    this.comfortBtnEl = this.root.querySelector('#vp-comfort-btn')!;
    this.flashOverlayEl = this.root.querySelector('#vp-flash-overlay')!;
    this.paparazziModalEl = this.root.querySelector('#vp-paparazzi-modal')!;
    this.paparazziBadgeEl = this.root.querySelector('#vp-paparazzi-badge')!;
    this.paparazziImgEl = this.root.querySelector('#vp-paparazzi-img')!;
    this.paparazziHeadlineEl = this.root.querySelector('#vp-paparazzi-headline')!;
    this.paparazziCaptionEl = this.root.querySelector('#vp-paparazzi-caption')!;
    this.paparazziSaveEl = this.root.querySelector('#vp-paparazzi-save')!;
    this.paparazziCloseBtnEl = this.root.querySelector('#vp-paparazzi-close')!;
    this.gameOverEl = this.root.querySelector('#vp-gameover')!;
    this.gameOverCardEl = this.root.querySelector('#vp-gameover-card')!;
    this.gameOverBadgeEl = this.root.querySelector('#vp-gameover-badge')!;
    this.gameOverTitleEl = this.root.querySelector('#vp-gameover-title')!;
    this.gameOverImgEl = this.root.querySelector('#vp-gameover-img')!;
    this.gameOverSummaryEl = this.root.querySelector('#vp-gameover-summary')!;
    this.gameOverStatsEl = this.root.querySelector('#vp-gameover-stats')!;
    this.gameOverItemsEl = this.root.querySelector('#vp-gameover-items')!;
    this.gameOverQuoteEl = this.root.querySelector('#vp-gameover-quote')!;
    this.gameOverSaveEl = this.root.querySelector('#vp-gameover-save')!;
    this.mapModalEl = this.root.querySelector('#vp-map-modal')!;
    this.mapPlayerDotEl = this.root.querySelector('#vp-map-player-dot') as SVGElement;
    this.mapFloorLabelEl = this.root.querySelector('#vp-map-floor-label')!;
    this.mapZoneListEl = this.root.querySelector('#vp-map-zone-list')!;
    this.arcadeModalEl = this.root.querySelector('#vp-arcade-modal')!;
    this.arcadeTitleEl = this.root.querySelector('#vp-arcade-title')!;
    this.arcadeBeatCounterEl = this.root.querySelector('#vp-arcade-beat-counter')!;
    this.arcadeScoreEl = this.root.querySelector('#vp-arcade-score')!;
    this.arcadeHighEl = this.root.querySelector('#vp-arcade-high')!;
    this.arcadeCursorEl = this.root.querySelector('#vp-arcade-cursor')!;
    this.arcadeFeedbackEl = this.root.querySelector('#vp-arcade-feedback')!;
    this.arcadeHitBtnEl = this.root.querySelector('#vp-arcade-hit-btn')!;
    this.arcadeReplayBtnEl = this.root.querySelector('#vp-arcade-replay-btn')!;
    this.combatHudEl = this.root.querySelector('#vp-combat-hud')!;
    this.combatStageEl = this.root.querySelector('#vp-combat-stage')!;
    this.combatBlockBadgeEl = this.root.querySelector('#vp-combat-guard')!;
    this.combatPlayerFillEl = this.root.querySelector('#vp-combat-player-fill')!;
    this.combatPlayerValEl = this.root.querySelector('#vp-combat-player-val')!;
    this.combatOppNameEl = this.root.querySelector('#vp-combat-opp-name')!;
    this.combatOppFillEl = this.root.querySelector('#vp-combat-opp-fill')!;
    this.combatOppValEl = this.root.querySelector('#vp-combat-opp-val')!;
    this.koModalEl = this.root.querySelector('#vp-ko-modal')!;
    this.koImgEl = this.root.querySelector('#vp-ko-img')!;
    this.koSummaryEl = this.root.querySelector('#vp-ko-summary')!;
    this.koSaveEl = this.root.querySelector('#vp-ko-save')!;
    this.touchControlsEl = this.root.querySelector('#vp-touch-controls')!;

    this.root.querySelectorAll('#vp-eq .vp-eq-bar').forEach((el) => {
      this.eqBars.push(el as HTMLElement);
    });

    this.root.querySelectorAll<HTMLButtonElement>('#vp-costume-grid .vp-costume-btn').forEach((btn) => {
      this.costumeBtns.push(btn);
      btn.addEventListener('click', () => {
        const id = btn.dataset.costume as CostumeId | undefined;
        if (!id) return;
        this.setSelectedCostume(id);
        callbacks.onSelectCostume(id);
      });
    });

    const enterBtn = this.root.querySelector('#vp-enter-btn') as HTMLButtonElement;
    enterBtn.addEventListener('click', () => callbacks.onEnter());

    const resumeBtn = this.root.querySelector('#vp-resume-btn') as HTMLButtonElement;
    resumeBtn.addEventListener('click', () => {
      this.setPauseVisible(false);
      callbacks.onResume();
    });

    const volSlider = this.root.querySelector('#vp-vol-slider') as HTMLInputElement;
    volSlider.addEventListener('input', () => {
      callbacks.onVolumeChange(parseFloat(volSlider.value));
    });

    const sensSlider = this.root.querySelector('#vp-sens-slider') as HTMLInputElement;
    sensSlider.addEventListener('input', () => {
      const val = parseFloat(sensSlider.value);
      this.sensValEl.textContent = `${val.toFixed(1)}×`;
      callbacks.onSensitivityChange(val);
    });

    const touchSensSlider = this.root.querySelector('#vp-touch-sens-slider') as HTMLInputElement;
    touchSensSlider.addEventListener('input', () => {
      const val = parseFloat(touchSensSlider.value);
      this.setTouchSensitivityValue(val);
      callbacks.onTouchSensitivityChange(val);
    });

    const touchHandBtn = this.root.querySelector('#vp-touch-hand-btn') as HTMLButtonElement;
    touchHandBtn.addEventListener('click', () => {
      this.setTouchLeftHanded(callbacks.onToggleTouchLeftHanded());
    });

    this.invertYBtnEl.addEventListener('click', () => {
      const inv = callbacks.onToggleInvertY();
      this.setInvertYState(inv);
    });

    this.comfortBtnEl.addEventListener('click', () => {
      const comfort = callbacks.onToggleComfortMode();
      this.setComfortModeState(comfort);
    });

    const trackBtn = this.root.querySelector('#vp-track-btn') as HTMLButtonElement;
    trackBtn.addEventListener('click', () => {
      const next = callbacks.onCycleTrack();
      this.showToast(`Now Playing: ${next}`, 3200);
    });

    this.muteBtnEl.addEventListener('click', () => {
      const muted = callbacks.onToggleMute();
      this.setMutedState(muted);
    });

    this.qualityBtnEl.addEventListener('click', () => {
      const high = callbacks.onToggleQuality();
      this.setQualityState(high);
    });

    const swapCostumeBtn = this.root.querySelector('#vp-costume-swap-btn') as HTMLButtonElement;
    swapCostumeBtn.addEventListener('click', () => {
      const next = callbacks.onCycleCostume();
      this.showToast(`Outfit Swapped: ${COSTUME_NAMES[next]}`, 3200);
    });

    const openMapBtn = this.root.querySelector('#vp-open-map-btn') as HTMLButtonElement;
    openMapBtn.addEventListener('click', () => {
      this.setPauseVisible(false);
      callbacks.onToggleMap();
    });

    this.stampToggleEl.addEventListener('click', () => {
      this.toggleStampDrawer();
    });

    this.paparazziCloseBtnEl.addEventListener('click', () => this.hidePaparazziModal());
    this.paparazziModalEl.addEventListener('click', (e) => {
      if (e.target === this.paparazziModalEl) {
        this.hidePaparazziModal();
      }
    });

    const mapCloseBtn = this.root.querySelector('#vp-map-close-btn') as HTMLButtonElement;
    mapCloseBtn.addEventListener('click', () => callbacks.onToggleMap());
    this.mapModalEl.addEventListener('click', (e) => {
      if (e.target === this.mapModalEl) {
        callbacks.onToggleMap();
      }
    });

    this.arcadeHitBtnEl.addEventListener('click', () => this.handleArcadeHit());
    this.arcadeReplayBtnEl.addEventListener('click', () => {
      this.startArcadeRound(this.arcadeCabinetName);
    });
    const arcadeCloseBtn = this.root.querySelector('#vp-arcade-close-btn') as HTMLButtonElement;
    arcadeCloseBtn.addEventListener('click', () => this.closeArcadeModal());

    const playAgainBtn = this.root.querySelector('#vp-play-again-btn') as HTMLButtonElement;
    playAgainBtn.addEventListener('click', () => {
      this.hideGameOver();
      callbacks.onPlayAgain();
    });

    const koShakeBtn = this.root.querySelector('#vp-ko-shake-btn') as HTMLButtonElement;
    koShakeBtn.addEventListener('click', () => {
      this.hideKoModal();
      callbacks.onShakeOffKo();
    });

    const koRestartBtn = this.root.querySelector('#vp-ko-restart-btn') as HTMLButtonElement;
    koRestartBtn.addEventListener('click', () => {
      this.hideKoModal();
      callbacks.onPlayAgain();
    });

    this.bindProgressControls();

    this.bindTouchControls();
    this.updateNightStats({
      milestones: [],
      visitedZones: ['exterior'],
      drinksConsumed: 0,
      arcadeHighScore: this.arcadeHighScore,
      nightTimeLabel: '11:00 PM',
    });
  }

  private bindTouchControls(): void {
    const controls = this.touchControlsEl;
    const moveZone = this.root.querySelector('#vp-touch-move-zone') as HTMLElement;
    const stick = this.root.querySelector('#vp-touch-stick') as HTMLElement;
    const knob = this.root.querySelector('#vp-touch-knob') as HTMLElement;
    const lookZone = this.root.querySelector('#vp-touch-look-zone') as HTMLElement;
    const lookHint = this.root.querySelector('#vp-touch-look-hint') as HTMLElement;

    // Long-press would otherwise open the iOS callout / Android context menu mid-game.
    controls.addEventListener('contextmenu', (e) => e.preventDefault());

    // Hybrid laptops and tablets that report a fine primary pointer still get the
    // controls as soon as the screen is touched.
    window.addEventListener(
      'touchstart',
      () => {
        controls.classList.add('forced');
        this.root.classList.add('vp-touch-forced');
      },
      { once: true, passive: true }
    );

    // ---- Floating joystick: appears wherever the thumb lands in the move zone ----
    let stickPointer: number | null = null;
    let origin = startFloatingStick(0, 0);
    const stickRadius = () => Math.max(36, stick.offsetWidth * 0.5);

    const placeStick = (x: number, y: number) => {
      const zone = moveZone.getBoundingClientRect();
      const centre = visualStickCentre({ x, y }, zone, stickRadius());
      stick.style.left = `${centre.x - zone.left}px`;
      stick.style.top = `${centre.y - zone.top}px`;
    };
    const releaseStick = () => {
      stickPointer = null;
      stick.classList.add('idle');
      stick.classList.remove('sprint');
      stick.style.left = '';
      stick.style.top = '';
      knob.style.transform = 'translate(-50%, -50%)';
      this.callbacks.onTouchMove(0, 0, false);
    };
    const updateStick = (x: number, y: number) => {
      const r = stickRadius();
      const frame = moveFloatingStick(origin, x, y, r);
      origin = frame.origin;
      placeStick(origin.x, origin.y);
      const reading = frame.reading;
      knob.style.transform = `translate(calc(-50% + ${reading.knobX}px), calc(-50% + ${reading.knobY}px))`;
      stick.classList.toggle('sprint', reading.sprint);
      this.callbacks.onTouchMove(reading.x, reading.y, reading.sprint);
    };

    // Touch Events (not Pointer Events): each finger keeps its own identifier and
    // touchmove keeps arriving at the element the finger started on, which makes
    // two-thumb play (move + look) reliable on iOS Safari and Android Chrome alike.
    moveZone.addEventListener(
      'touchstart',
      (e: TouchEvent) => {
        e.preventDefault();
        if (stickPointer !== null) return;
        const t = e.changedTouches[0];
        if (!t) return;
        stickPointer = t.identifier;
        // Movement starts at the finger; visual clamping must never affect input.
        origin = startFloatingStick(t.clientX, t.clientY);
        stick.classList.remove('idle');
        updateStick(t.clientX, t.clientY);
      },
      { passive: false }
    );
    moveZone.addEventListener(
      'touchmove',
      (e: TouchEvent) => {
        const t = findOwnedTouch(e.changedTouches, stickPointer);
        if (!t) return;
        e.preventDefault();
        updateStick(t.clientX, t.clientY);
      },
      { passive: false }
    );
    const endStick = (e: TouchEvent) => {
      if (findOwnedTouch(e.changedTouches, stickPointer)) releaseStick();
    };
    moveZone.addEventListener('touchend', endStick);
    moveZone.addEventListener('touchcancel', endStick);

    // ---- Drag anywhere on the look side to turn the camera ----
    let lookPointer: number | null = null;
    let lastX = 0;
    let lastY = 0;
    lookZone.addEventListener(
      'touchstart',
      (e: TouchEvent) => {
        e.preventDefault();
        if (lookPointer !== null) return;
        const t = e.changedTouches[0];
        if (!t) return;
        lookPointer = t.identifier;
        lastX = t.clientX;
        lastY = t.clientY;
        lookHint.classList.add('used');
      },
      { passive: false }
    );
    lookZone.addEventListener(
      'touchmove',
      (e: TouchEvent) => {
        const t = findOwnedTouch(e.changedTouches, lookPointer);
        if (!t) return;
        e.preventDefault();
        this.callbacks.onTouchLook(t.clientX - lastX, t.clientY - lastY);
        lastX = t.clientX;
        lastY = t.clientY;
      },
      { passive: false }
    );
    const endLook = (e: TouchEvent) => {
      if (findOwnedTouch(e.changedTouches, lookPointer)) lookPointer = null;
    };
    lookZone.addEventListener('touchend', endLook);
    lookZone.addEventListener('touchcancel', endLook);

    this.resetTouchGestures = () => {
      if (stickPointer !== null) releaseStick();
      lookPointer = null;
    };
    window.addEventListener('blur', () => this.resetTouchGestures());
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) this.resetTouchGestures();
    });

    // ---- Buttons ----
    const onTap = (id: string, fn: () => void) => {
      this.root.querySelector(id)?.addEventListener('click', fn);
    };
    // Actions that can open a modal fire on click (on release), so the lifting
    // finger cannot land on a button inside the dialog that just opened.
    onTap('#vp-touch-interact', () => this.callbacks.onTouchInteract());
    onTap('#vp-touch-sip', () => this.callbacks.onTouchSip());
    onTap('#vp-touch-dance', () => this.callbacks.onTouchDance());
    onTap('#vp-touch-provoke', () => this.callbacks.onTouchProvoke());
    onTap('#vp-touch-map', () => this.callbacks.onToggleMap());
    onTap('#vp-touch-pause', () => this.callbacks.onTouchPause());

    // Punch fires on press: timing matters in a brawl and a tap delay feels laggy.
    // preventDefault on touchstart also stops the emulated click from firing twice.
    const punchBtn = this.root.querySelector('#vp-touch-punch') as HTMLButtonElement;
    punchBtn.addEventListener(
      'touchstart',
      (e) => {
        e.preventDefault();
        punchBtn.classList.add('pressed');
        this.callbacks.onTouchPunch();
      },
      { passive: false }
    );
    const unpress = () => punchBtn.classList.remove('pressed');
    punchBtn.addEventListener('touchend', unpress);
    punchBtn.addEventListener('touchcancel', unpress);
    // Mouse, keyboard and switch access still work through click.
    punchBtn.addEventListener('click', () => this.callbacks.onTouchPunch());

    // Guard is hold-to-block, like holding Space.
    const guardBtn = this.root.querySelector('#vp-touch-guard') as HTMLButtonElement;
    let guardTouch: number | null = null;
    const setGuard = (holding: boolean) => {
      guardBtn.classList.toggle('pressed', holding);
      guardBtn.setAttribute('aria-pressed', String(holding));
      this.callbacks.onTouchGuard(holding);
    };
    guardBtn.addEventListener(
      'touchstart',
      (e) => {
        e.preventDefault();
        const t = e.changedTouches[0];
        if (!t || guardTouch !== null) return;
        guardTouch = t.identifier;
        setGuard(true);
      },
      { passive: false }
    );
    const endGuard = (e: TouchEvent) => {
      if (!findOwnedTouch(e.changedTouches, guardTouch)) return;
      guardTouch = null;
      setGuard(false);
    };
    guardBtn.addEventListener('touchend', endGuard);
    guardBtn.addEventListener('touchcancel', endGuard);
    // Without touch (keyboard / switch access), a click toggles the guard instead.
    guardBtn.addEventListener('click', () => {
      setGuard(guardBtn.getAttribute('aria-pressed') !== 'true');
    });
  }

  /** Light up the on-screen Use button when something can be interacted with. */
  private setTouchInteractTarget(label: string | null): void {
    const btn = this.root.querySelector('#vp-touch-interact') as HTMLButtonElement | null;
    if (!btn) return;
    btn.classList.toggle('ready', Boolean(label));
    btn.setAttribute('aria-label', label ? `Interact: ${label}` : 'Interact (nothing nearby)');
  }

  /** Sync the pause-menu touch sensitivity slider and label. */
  setTouchSensitivityValue(sensitivity: number): void {
    const slider = this.root.querySelector('#vp-touch-sens-slider') as HTMLInputElement | null;
    if (slider) slider.value = String(sensitivity);
    const val = this.root.querySelector('#vp-touch-sens-val');
    if (val) val.textContent = `${sensitivity.toFixed(1)}×`;
  }

  /** Mirror the touch layout for left-handed play. */
  setTouchLeftHanded(leftHanded: boolean): void {
    const hand = leftHanded ? 'left' : 'right';
    if (this.touchControlsEl.dataset.hand !== hand) this.resetTouchGestures();
    this.touchControlsEl.dataset.hand = hand;
    this.hudEl.classList.toggle('touch-left-handed', leftHanded);
    const btn = this.root.querySelector('#vp-touch-hand-btn') as HTMLButtonElement | null;
    if (btn) {
      btn.textContent = leftHanded ? 'Touch Layout: Left-Handed' : 'Touch Layout: Right-Handed';
      btn.setAttribute('aria-pressed', String(leftHanded));
    }
  }

  hideLanding(): void {
    this.entered = true;
    this.landingEl.classList.add('hidden');
    this.hudEl.classList.add('visible');
    this.touchControlsEl.classList.add('active');
  }

  isEntered(): boolean {
    return this.entered;
  }

  setPauseVisible(visible: boolean): void {
    if (!this.entered || this.isGameOverOpen()) return;
    if (visible) this.resetTouchGestures();
    this.pauseEl.classList.toggle('visible', visible);
  }

  isPauseVisible(): boolean {
    return this.pauseEl.classList.contains('visible');
  }

  setInvertYState(inverted: boolean): void {
    this.invertYBtnEl.textContent = inverted ? 'Invert-Y: On' : 'Invert-Y: Off';
  }

  setComfortModeState(enabled: boolean): void {
    this.comfortMode = enabled;
    this.comfortBtnEl.textContent = enabled ? 'Comfort Mode: On' : 'Comfort Mode: Off';
    this.root.classList.toggle('vp-comfort-mode', enabled);
  }

  setShadesVisorActive(active: boolean): void {
    this.shadesVisorEl.classList.toggle('visible', active);
  }

  toggleStampDrawer(forceState?: boolean): boolean {
    this.stampOpen = typeof forceState === 'boolean' ? forceState : !this.stampOpen;
    this.stampDrawerEl.classList.toggle('open', this.stampOpen);
    this.stampToggleEl.setAttribute('aria-expanded', String(this.stampOpen));
    return this.stampOpen;
  }

  updateNightClock(label: string, phase: string): void {
    if (this.nightClockEl.textContent !== label) {
      this.nightClockEl.textContent = label;
    }
    if (this.nightPhaseEl.textContent !== phase) {
      this.nightPhaseEl.textContent = phase;
    }
  }

  updateNightStats(stats: NightStats): void {
    const done = new Set(stats.milestones);
    this.stampCountEl.textContent = `STAMPS ${done.size}/${MILESTONE_META.length}`;
    this.stampZonesEl.textContent = `Zones ${stats.visitedZones.length}/7`;

    this.stampListEl.innerHTML = '';
    for (const m of MILESTONE_META) {
      const li = document.createElement('li');
      const isDone = done.has(m.id);
      li.className = isDone ? 'vp-stamp-item done' : 'vp-stamp-item';
      const check = document.createElement('span');
      check.className = 'vp-stamp-check';
      check.textContent = isDone ? '✓' : '○';
      const label = document.createElement('span');
      label.textContent = m.label;
      li.append(check, label);
      this.stampListEl.appendChild(li);
    }

    // Update map zone directory list as well
    const visited = new Set(stats.visitedZones);
    this.mapZoneListEl.innerHTML = '';
    for (const z of ZONE_DIRECTORY) {
      const li = document.createElement('li');
      const seen = visited.has(z.id);
      li.className = seen ? 'vp-map-zone visited' : 'vp-map-zone';
      li.innerHTML = `<span class="vp-map-zfloor">${z.floor}</span><span class="vp-map-zname">${z.name}</span><span class="vp-map-zcheck">${seen ? '✓' : ''}</span>`;
      this.mapZoneListEl.appendChild(li);
    }
  }

  pulseStampBadge(): void {
    this.stampToggleEl.classList.remove('pulse');
    void this.stampToggleEl.offsetWidth;
    this.stampToggleEl.classList.add('pulse');
  }

  setMapOpen(open: boolean): void {
    if (!this.entered || this.isGameOverOpen()) return;
    if (open) {
      this.setPauseVisible(false);
    }
    this.mapModalEl.classList.toggle('visible', open);
  }

  isMapOpen(): boolean {
    return this.mapModalEl.classList.contains('visible');
  }

  updateMapPlayer(x: number, z: number, floorY: number): void {
    const clampedX = Math.max(-25.4, Math.min(25.4, x));
    const clampedZ = Math.max(-16.8, Math.min(28.4, z));
    this.mapPlayerDotEl.setAttribute(
      'transform',
      `translate(${clampedX.toFixed(2)}, ${clampedZ.toFixed(2)})`
    );
    this.mapFloorLabelEl.textContent = floorY >= 2.2 ? 'LEVEL 2 · SKY LOUNGE' : 'LEVEL 1 · GROUND';
  }

  // ---------- BRAWL COMPOSURE HUD & KO MODAL (STRICTLY ZERO GORE) ----------
  updateCombatHUD(combat: PlayerCombatState, isIndoors: boolean): void {
    const show =
      combat.active && (combat.stage === 'disagreement' || combat.stage === 'brawl');
    this.combatHudEl.classList.toggle('visible', show);
    this.hudEl.classList.toggle('has-combat-hud', show);
    this.touchControlsEl.classList.toggle('in-combat', show);
    // Guard only does anything once the argument has turned into a brawl (as with Space).
    const brawling = show && combat.stage === 'brawl';
    this.touchControlsEl.classList.toggle('in-brawl', brawling);
    if (!brawling) {
      const guardBtn = this.root.querySelector('#vp-touch-guard');
      guardBtn?.classList.remove('pressed');
      guardBtn?.setAttribute('aria-pressed', 'false');
    }
    if (!show) return;

    if (combat.stage === 'disagreement') {
      this.combatStageEl.textContent = 'HEATED ARGUMENT · [X] ESCALATE';
    } else if (isIndoors) {
      this.combatStageEl.textContent = `CLUB BRAWL · SECURITY WARNING (${combat.indoorPunchesThrown}/3)`;
    } else {
      this.combatStageEl.textContent = 'STREET BRAWL · FIGHT TO KO';
    }
    this.combatHudEl.classList.toggle('brawl', combat.stage === 'brawl');
    this.combatBlockBadgeEl.classList.toggle('active', combat.isBlocking);

    const pVal = Math.max(0, Math.min(100, Math.round(combat.playerComposure)));
    const oVal = Math.max(0, Math.min(100, Math.round(combat.opponentComposure)));
    this.combatPlayerValEl.textContent = String(pVal);
    this.combatPlayerFillEl.style.width = `${pVal}%`;
    this.combatOppNameEl.textContent = (combat.opponentName ?? 'RIVAL').toUpperCase();
    this.combatOppValEl.textContent = String(oVal);
    this.combatOppFillEl.style.width = `${oVal}%`;
  }

  showKoModal(snapshot: PaparazziSnapshot, opponentName: string | null): void {
    this.setPauseVisible(false);
    this.setMapOpen(false);
    this.setInteractPrompt(null);
    this.koImgEl.src = snapshot.dataUrl;
    this.koSaveEl.href = snapshot.dataUrl;
    this.koSummaryEl.textContent = opponentName
      ? `Knocked dizzy by ${opponentName} outside Velvet Pulse.`
      : 'Knocked out cold on the Velvet Pulse pavement.';
    this.koModalEl.classList.add('visible');
  }

  hideKoModal(): void {
    this.koModalEl.classList.remove('visible');
  }

  isKoModalOpen(): boolean {
    return this.koModalEl.classList.contains('visible');
  }

  // ---------- 5-BEAT NEON ARCADE RHYTHM MINI-GAME ----------
  getArcadeHighScore(): number {
    return this.arcadeHighScore;
  }

  /** Restore the saved arcade best from the player profile. */
  setArcadeHighScore(score: number): void {
    this.arcadeHighScore = Math.max(0, Math.round(score));
    if (this.arcadeHighEl) this.arcadeHighEl.textContent = String(this.arcadeHighScore);
  }

  openArcadeModal(cabinetName: string): void {
    this.setPauseVisible(false);
    this.setMapOpen(false);
    this.arcadeOpen = true;
    this.startArcadeRound(cabinetName);
    this.arcadeModalEl.classList.add('visible');
  }

  private startArcadeRound(cabinetName: string): void {
    this.arcadeCabinetName = cabinetName;
    this.arcadeFinished = false;
    this.arcadeScore = 0;
    this.arcadeCombo = 0;
    this.arcadeBeatIndex = 0;
    this.arcadeLastHitTs = 0;
    this.arcadeTitleEl.textContent = cabinetName.toUpperCase();
    this.arcadeScoreEl.textContent = '0';
    this.arcadeHighEl.textContent = String(this.arcadeHighScore);
    this.arcadeBeatCounterEl.textContent = `BEAT 1 / ${this.arcadeTotalBeats}`;
    this.arcadeFeedbackEl.textContent = 'Press SPACE or click HIT when the neon pulse hits center!';
    this.arcadeFeedbackEl.className = 'vp-arcade-feedback';
    this.arcadeHitBtnEl.style.display = '';
    this.arcadeReplayBtnEl.style.display = 'none';
  }

  closeArcadeModal(): void {
    if (!this.arcadeOpen) return;
    this.arcadeOpen = false;
    this.arcadeModalEl.classList.remove('visible');
    this.callbacks.onCloseArcade(this.arcadeScore, this.arcadeHighScore);
  }

  isArcadeOpen(): boolean {
    return this.arcadeOpen;
  }

  updateArcadeRhythm(dt: number, audio: AudioReactiveState): void {
    if (!this.arcadeOpen || this.arcadeFinished) return;
    let phase: number;
    if (audio.started && !audio.muted) {
      phase = audio.beatPhase;
    } else {
      const bpm = audio.bpm || 124;
      this.arcadeFallbackPhase = (this.arcadeFallbackPhase + (dt * bpm) / 60) % 1;
      phase = this.arcadeFallbackPhase;
    }
    this.arcadeLastBeatPhase = phase;
    const pct = Math.max(2, Math.min(98, phase * 100));
    this.arcadeCursorEl.style.left = `${pct.toFixed(1)}%`;
  }

  handleArcadeHit(): void {
    if (!this.arcadeOpen || this.arcadeFinished) return;
    const now = performance.now();
    if (now - this.arcadeLastHitTs < 170) return;
    this.arcadeLastHitTs = now;

    this.callbacks.onArcadeHitSfx();
    const dist = Math.abs(this.arcadeLastBeatPhase - 0.5);
    let basePts = 25;
    let label = 'OFF BEAT';
    let tone = 'miss';

    if (dist <= 0.1) {
      basePts = 250;
      this.arcadeCombo++;
      label = `PERFECT! x${this.arcadeCombo}`;
      tone = 'perfect';
    } else if (dist <= 0.2) {
      basePts = 150;
      this.arcadeCombo++;
      label = `GREAT! x${this.arcadeCombo}`;
      tone = 'great';
    } else if (dist <= 0.32) {
      basePts = 80;
      this.arcadeCombo = Math.max(1, this.arcadeCombo);
      label = 'GOOD!';
      tone = 'good';
    } else {
      this.arcadeCombo = 0;
    }

    const earned = Math.round(basePts * (1 + Math.max(0, this.arcadeCombo - 1) * 0.15));
    this.arcadeScore += earned;
    this.arcadeBeatIndex++;
    this.arcadeScoreEl.textContent = String(this.arcadeScore);
    this.arcadeFeedbackEl.textContent = `${label} (+${earned})`;
    this.arcadeFeedbackEl.className = `vp-arcade-feedback ${tone}`;

    if (this.arcadeBeatIndex >= this.arcadeTotalBeats) {
      this.arcadeFinished = true;
      let isNewRecord = false;
      if (this.arcadeScore > this.arcadeHighScore) {
        this.arcadeHighScore = this.arcadeScore;
        this.arcadeHighEl.textContent = String(this.arcadeHighScore);
        isNewRecord = true;
      }
      this.callbacks.onArcadeRoundComplete?.(this.arcadeScore, this.arcadeHighScore);
      this.arcadeBeatCounterEl.textContent = 'ROUND COMPLETE';
      this.arcadeFeedbackEl.textContent = isNewRecord
        ? `NEW HIGH SCORE: ${this.arcadeScore} PTS!`
        : `FINAL SCORE: ${this.arcadeScore} PTS (BEST: ${this.arcadeHighScore})`;
      this.arcadeFeedbackEl.className = 'vp-arcade-feedback perfect';
      this.arcadeHitBtnEl.style.display = 'none';
      this.arcadeReplayBtnEl.style.display = '';
    } else {
      this.arcadeBeatCounterEl.textContent = `BEAT ${this.arcadeBeatIndex + 1} / ${this.arcadeTotalBeats}`;
    }
  }

  // ---------- STANDARD HUD CONTROLS ----------
  setInteractPrompt(label: string | null): void {
    if (label === this.lastInteractPrompt) return;
    this.lastInteractPrompt = label;
    this.setTouchInteractTarget(label);
    if (label) {
      this.interactLabelEl.textContent = label;
      this.interactEl.classList.add('visible');
      this.reticleEl.classList.add('active');
    } else {
      this.interactEl.classList.remove('visible');
      this.reticleEl.classList.remove('active');
    }
  }

  setSelectedCostume(costume: CostumeId): void {
    for (const btn of this.costumeBtns) {
      btn.classList.toggle('active', btn.dataset.costume === costume);
    }
  }

  setDancingIndicator(isDancing: boolean, partnerName?: string | null): void {
    this.danceBadgeEl.classList.toggle('visible', isDancing);
    const danceBtn = this.root.querySelector('#vp-touch-dance');
    danceBtn?.setAttribute('aria-pressed', String(isDancing));
    danceBtn?.classList.toggle('pressed', isDancing);
    if (isDancing) {
      this.danceBadgeTextEl.textContent = partnerName
        ? `DANCING WITH ${partnerName.toUpperCase()} · [V] Stop`
        : 'DANCING SOLO · [V] Stop';
    }
  }

  setIntoxicationHUD(state: IntoxicationState, soberingUp = false): void {
    const visible = state.drinksConsumed > 0.01 || state.isBeingRemoved;
    this.buzzMeterEl.classList.toggle('visible', visible);
    if (!visible) return;

    const drinksFmt = state.drinksConsumed.toFixed(1);
    this.buzzTextEl.textContent = `${drinksFmt} / 10 DRINKS`;

    let stageLabel = 'SOBER';
    let stageClass = 'stage-warmed';
    if (state.isBeingRemoved) {
      stageLabel = 'CUT OFF!';
      stageClass = 'stage-blackout';
    } else if (state.stage === 'warmed-up') {
      stageLabel = 'WARMED UP';
      stageClass = 'stage-warmed';
    } else if (state.stage === 'euphoric') {
      stageLabel = 'EUPHORIC';
      stageClass = 'stage-euphoric';
    } else if (state.stage === 'tipsy') {
      stageLabel = 'TIPSY';
      stageClass = 'stage-tipsy';
    } else if (state.stage === 'sloshed') {
      stageLabel = 'SLOSHED';
      stageClass = 'stage-sloshed';
    } else if (state.stage === 'blackout') {
      stageLabel = 'OVER THE LIMIT';
      stageClass = 'stage-blackout';
    } else {
      stageLabel = 'SOBER';
      stageClass = 'stage-warmed';
    }

    this.buzzStageEl.textContent = stageLabel;
    this.buzzMeterEl.className = `vp-buzz-meter visible ${stageClass}`;
    this.buzzSoberEl.classList.toggle('visible', soberingUp && !state.isBeingRemoved);
    const pct = Math.min(100, Math.max(4, (state.drinksConsumed / 10) * 100));
    this.buzzFillEl.style.width = `${pct.toFixed(1)}%`;
  }

  setDrinkIndicator(drink: HeldDrinkState | null): void {
    const holding = Boolean(drink && drink.sipsRemaining > 0);
    this.touchControlsEl.classList.toggle('has-drink', holding);
    if (!drink || drink.sipsRemaining <= 0) {
      this.drinkPillEl.classList.remove('visible');
      return;
    }
    const sipWord = drink.sipsRemaining === 1 ? '1 sip left' : `${drink.sipsRemaining} sips left`;
    this.drinkLabelEl.textContent = `${drink.name} · ${sipWord}`;
    const cssColor = `#${drink.colorHex.toString(16).padStart(6, '0')}`;
    this.drinkSwatchEl.style.backgroundColor = cssColor;
    this.drinkSwatchEl.style.color = cssColor;
    this.drinkPillEl.classList.add('visible');
  }

  setLoadoutPills(loadout: PlayerLoadout): void {
    this.setDrinkIndicator(loadout.drink);

    const items: Array<{ label: string; color: string }> = [];
    if (loadout.hasVipPass) items.push({ label: 'VIP Pass', color: '#ffc83d' });
    if (loadout.hasBackstagePass) items.push({ label: 'Backstage Pass', color: '#00e5ff' });
    if (loadout.hasGlowstick) {
      items.push({
        label: 'Glowstick',
        color: `#${loadout.glowstickColor.toString(16).padStart(6, '0')}`,
      });
    }
    if (loadout.hasShades) items.push({ label: 'Club Shades [G]', color: '#ff2a9d' });
    if (loadout.coatChecked && loadout.coatTicketNumber !== null) {
      items.push({ label: `Coat Ticket #${loadout.coatTicketNumber}`, color: '#f59e0b' });
    }
    if (loadout.romancePartner) {
      items.push({ label: `♥ ${loadout.romancePartner}`, color: '#ff4d94' });
    }

    this.loadoutTrayEl.innerHTML = '';
    for (const item of items) {
      const chip = document.createElement('span');
      chip.className = 'vp-item-chip';
      const dot = document.createElement('span');
      dot.className = 'vp-item-dot';
      dot.style.backgroundColor = item.color;
      dot.style.boxShadow = `0 0 8px ${item.color}`;
      const label = document.createElement('span');
      label.textContent = item.label;
      chip.append(dot, label);
      this.loadoutTrayEl.appendChild(chip);
    }
  }

  /** Sync the pause-menu volume slider to a value restored from saved settings. */
  setVolumeValue(volume: number): void {
    const slider = this.root.querySelector('#vp-vol-slider') as HTMLInputElement | null;
    if (slider) slider.value = String(volume);
  }

  /** Sync the pause-menu sensitivity slider and label to a restored value. */
  setSensitivityValue(sensitivity: number): void {
    const slider = this.root.querySelector('#vp-sens-slider') as HTMLInputElement | null;
    if (slider) slider.value = String(sensitivity);
    this.sensValEl.textContent = `${sensitivity.toFixed(1)}×`;
  }

  setMutedState(muted: boolean): void {
    this.muteBadgeEl.textContent = muted ? 'Muted' : 'Audio On';
    this.muteBtnEl.textContent = muted ? 'Unmute Audio (M)' : 'Mute Audio (M)';
  }

  setQualityState(highQuality: boolean): void {
    this.qualityBtnEl.textContent = highQuality
      ? 'Bloom Post-FX: High (Q)'
      : 'Bloom Post-FX: Performance (Q)';
  }

  triggerFlashEffect(): void {
    if (this.comfortMode) return;
    if (this.flashTimer !== null) {
      window.clearTimeout(this.flashTimer);
      this.flashTimer = null;
    }
    this.flashOverlayEl.classList.remove('flashing');
    void this.flashOverlayEl.offsetWidth;
    this.flashOverlayEl.classList.add('flashing');
    this.flashTimer = window.setTimeout(() => {
      this.flashOverlayEl.classList.remove('flashing');
      this.flashTimer = null;
    }, 620);
  }

  showPaparazziModal(snapshot: PaparazziSnapshot, options?: { isGameOver?: boolean }): void {
    this.paparazziIsGameOver = Boolean(options?.isGameOver);
    const isBooth = snapshot.mode === 'photobooth';
    this.paparazziBadgeEl.textContent = isBooth
      ? 'NEON ARCADE 4-FRAME PHOTO BOOTH'
      : 'PAPARAZZI EXCLUSIVE SNAPSHOT';
    this.paparazziImgEl.src = snapshot.dataUrl;
    this.paparazziImgEl.classList.toggle('strip', isBooth);
    this.paparazziSaveEl.href = snapshot.dataUrl;
    this.paparazziSaveEl.download = isBooth
      ? 'velvet-pulse-photobooth-strip.png'
      : 'velvet-pulse-snapshot.png';
    this.paparazziHeadlineEl.textContent = snapshot.headline;
    this.paparazziCaptionEl.textContent = snapshot.caption;
    this.paparazziCloseBtnEl.textContent = this.paparazziIsGameOver
      ? 'End Night'
      : 'Back to the Night';
    this.setPauseVisible(false);
    this.setMapOpen(false);
    this.paparazziModalEl.classList.add('visible');
  }

  hidePaparazziModal(): void {
    if (!this.isPaparazziOpen()) return;
    const wasGameOver = this.paparazziIsGameOver;
    this.paparazziIsGameOver = false;
    this.paparazziModalEl.classList.remove('visible');
    this.callbacks.onDismissPaparazzi(wasGameOver);
  }

  isPaparazziOpen(): boolean {
    return this.paparazziModalEl.classList.contains('visible');
  }

  showGameOver(
    snapshot: PaparazziSnapshot,
    loadout: PlayerLoadout,
    stats?: NightStats,
    careerNote?: string
  ): void {
    this.setPauseVisible(false);
    this.setMapOpen(false);
    this.setInteractPrompt(null);
    this.gameOverCardEl.classList.remove('positive');
    this.gameOverBadgeEl.textContent = 'KICKED OUT · 10/10 DRINKS';
    this.gameOverTitleEl.textContent = 'NIGHT OVER';
    this.gameOverImgEl.src = snapshot.dataUrl;
    this.gameOverSaveEl.href = snapshot.dataUrl;
    this.gameOverSaveEl.download = 'velvet-pulse-kickout.png';
    this.gameOverSummaryEl.textContent = '10.0 / 10 Drinks · Escorted Out by Security';

    if (stats) {
      this.gameOverStatsEl.textContent = `Left at ${stats.nightTimeLabel} · ${stats.milestones.length}/10 Stamps · ${stats.visitedZones.length}/7 Zones`;
    } else {
      this.gameOverStatsEl.textContent = `Look: ${COSTUME_NAMES[loadout.costume]}`;
    }
    if (careerNote) this.gameOverStatsEl.textContent += ` · ${careerNote}`;

    const collected = this.collectSouvenirs(loadout);
    this.gameOverItemsEl.textContent =
      collected.length > 0
        ? `Souvenirs kept: ${collected.join(' · ')}`
        : 'Souvenirs kept: Just blurred memories & a tabloid photo';
    this.gameOverQuoteEl.textContent =
      'Security called you a cab. Velvet Pulse will see you next weekend.';
    this.gameOverEl.classList.add('visible');
  }

  showNightRecap(
    snapshot: PaparazziSnapshot,
    loadout: PlayerLoadout,
    stats: NightStats,
    careerNote?: string
  ): void {
    this.setPauseVisible(false);
    this.setMapOpen(false);
    this.setInteractPrompt(null);
    this.gameOverCardEl.classList.add('positive');
    this.gameOverBadgeEl.textContent = `LEFT IN STYLE · ${stats.nightTimeLabel}`;
    this.gameOverTitleEl.textContent = 'NIGHT RECAP';
    this.gameOverImgEl.src = snapshot.dataUrl;
    this.gameOverSaveEl.href = snapshot.dataUrl;
    this.gameOverSaveEl.download = 'velvet-pulse-night-recap.png';
    this.gameOverSummaryEl.textContent = `${COSTUME_NAMES[loadout.costume]} · ${stats.milestones.length}/10 Bucket List Stamps`;

    const statBits = [
      `${stats.visitedZones.length}/7 Zones`,
      `${stats.drinksConsumed.toFixed(1)} Drinks`,
    ];
    if (stats.arcadeHighScore > 0) statBits.push(`Arcade Best: ${stats.arcadeHighScore}`);
    if (loadout.romancePartner) statBits.push(`♥ ${loadout.romancePartner}`);
    if (careerNote) statBits.push(careerNote);
    this.gameOverStatsEl.textContent = statBits.join(' · ');

    const collected = this.collectSouvenirs(loadout);
    this.gameOverItemsEl.textContent =
      collected.length > 0
        ? `Night Souvenirs: ${collected.join(' · ')}`
        : 'Left clean and legendary — cab pulling away into the neon rain.';
    this.gameOverQuoteEl.textContent = loadout.romancePartner
      ? `You and ${loadout.romancePartner} rode off into the city lights after a legendary night at Velvet Pulse.`
      : 'Your cab glides down the neon boulevard. What a night at Velvet Pulse!';
    this.gameOverEl.classList.add('visible');
  }

  // ---------- PERSISTENT PROGRESS (MAT-825) ----------

  private bindProgressControls(): void {
    const exportBtn = this.root.querySelector('#vp-export-progress-btn') as HTMLButtonElement | null;
    const importBtn = this.root.querySelector('#vp-import-progress-btn') as HTMLButtonElement | null;
    const resetBtn = this.root.querySelector('#vp-reset-progress-btn') as HTMLButtonElement | null;
    const fileInput = this.root.querySelector('#vp-import-progress-file') as HTMLInputElement | null;

    exportBtn?.addEventListener('click', () => this.callbacks.onExportProgress?.());
    importBtn?.addEventListener('click', () => fileInput?.click());
    fileInput?.addEventListener('change', () => {
      const file = fileInput.files?.[0];
      fileInput.value = '';
      if (!file) return;
      if (file.size > 200_000) {
        this.showToast('That file is too large to be a Velvet Pulse save.', 3600);
        return;
      }
      file
        .text()
        .then((text) => this.callbacks.onImportProgress?.(text))
        .catch(() => this.showToast('Could not read that save file.', 3200));
    });
    resetBtn?.addEventListener('click', () => {
      let confirmed = false;
      try {
        confirmed = window.confirm(
          'Reset all Velvet Pulse progress? Nights, endings, stamps and unlocks will be wiped. ' +
            'Your settings are kept. Tip: use Export Save first if you might want it back.'
        );
      } catch {
        confirmed = false;
      }
      if (confirmed) this.callbacks.onResetProgress?.();
    });
  }

  /** One-line lifetime summary shown in the Pause Menu. */
  setProgressSummary(text: string): void {
    const el = this.root.querySelector('#vp-progress-summary');
    if (el) el.textContent = text;
  }

  /** Trigger a browser download of a text file (used for Export Save). */
  downloadTextFile(filename: string, text: string, mime = 'application/json'): void {
    try {
      const blob = new Blob([text], { type: mime });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {
      this.showToast('Export failed in this browser.', 3200);
    }
  }

  /** House-lights wash for closing time: 0 = off, 1 = full lights up. */
  setLightsUp(level: number): void {
    const el = this.root.querySelector('#vp-lights-up') as HTMLElement | null;
    if (el) el.style.opacity = String(Math.max(0, Math.min(1, level)) * 0.55);
  }

  /** Closing Time recap (MAT-833): the night ran its full course. */
  showClosingTimeRecap(
    snapshot: PaparazziSnapshot,
    loadout: PlayerLoadout,
    stats: NightStats,
    careerNote?: string
  ): void {
    this.showNightRecap(snapshot, loadout, stats, careerNote);
    this.gameOverBadgeEl.textContent = `CLOSING TIME · ${stats.nightTimeLabel}`;
    this.gameOverTitleEl.textContent = 'LIGHTS UP';
    this.gameOverSaveEl.download = 'velvet-pulse-closing-time.png';
    const collected = this.collectSouvenirs(loadout);
    this.gameOverItemsEl.textContent =
      collected.length > 0
        ? `Night Souvenirs: ${collected.join(' · ')}`
        : 'Last one out, ears ringing, the boulevard still glowing.';
    this.gameOverQuoteEl.textContent = loadout.romancePartner
      ? `The house lights caught you and ${loadout.romancePartner} still on the floor. Velvet Pulse, same time next week?`
      : 'The house lights come up, the DJ waves goodnight and the bouncers usher out the last dancers. You closed the club.';
  }

  hideGameOver(): void {
    this.gameOverEl.classList.remove('visible');
  }

  private collectSouvenirs(loadout: PlayerLoadout): string[] {
    const collected: string[] = [];
    if (loadout.hasVipPass) collected.push('VIP Pass');
    if (loadout.hasBackstagePass) collected.push('Backstage Artist Pass');
    if (loadout.hasGlowstick) collected.push('Neon Glowstick');
    if (loadout.hasShades) collected.push('Club Shades');
    if (loadout.coatChecked && loadout.coatTicketNumber !== null) {
      collected.push(`Coat Ticket #${loadout.coatTicketNumber}`);
    }
    if (loadout.romancePartner) {
      collected.push(`♥ ${loadout.romancePartner}`);
    }
    return collected;
  }

  isGameOverOpen(): boolean {
    return this.gameOverEl.classList.contains('visible');
  }

  isAnyModalOpen(): boolean {
    return (
      this.isPauseVisible() ||
      this.isPaparazziOpen() ||
      this.isGameOverOpen() ||
      this.isKoModalOpen() ||
      this.isMapOpen() ||
      this.isArcadeOpen()
    );
  }

  private removeToastRecord(record: ActiveToast): void {
    window.clearTimeout(record.hideTimer);
    if (record.removeTimer !== undefined) {
      window.clearTimeout(record.removeTimer);
    }
    record.el.remove();
    const idx = this.activeToasts.indexOf(record);
    if (idx !== -1) this.activeToasts.splice(idx, 1);
  }

  private scheduleToastDismiss(record: ActiveToast, ms: number): void {
    window.clearTimeout(record.hideTimer);
    if (record.removeTimer !== undefined) {
      window.clearTimeout(record.removeTimer);
      record.removeTimer = undefined;
    }
    record.el.classList.remove('leaving');
    record.hideTimer = window.setTimeout(() => {
      record.el.classList.add('leaving');
      record.removeTimer = window.setTimeout(() => {
        this.removeToastRecord(record);
      }, 280);
    }, ms);
  }

  private renderToastContent(el: HTMLElement, text: string): void {
    el.innerHTML = '';
    const match = /^([^:]{2,30}):\s+(.+)$/.exec(text);
    if (match) {
      el.classList.add('vp-toast-dialogue');
      const speaker = document.createElement('span');
      speaker.className = 'vp-toast-speaker';
      speaker.textContent = match[1];
      const body = document.createElement('span');
      body.className = 'vp-toast-body';
      body.textContent = match[2];
      el.append(speaker, body);
    } else {
      el.classList.remove('vp-toast-dialogue');
      el.textContent = text;
    }
  }

  showToast(text: string, durationMs = 4200): void {
    let ms = Number.isFinite(durationMs) ? durationMs : 4200;
    if (ms > 0 && ms < 60) {
      ms = ms * 1000;
    }
    ms = Math.max(ms, 3200);

    const existing = this.activeToasts.find((t) => t.text === text);
    if (existing) {
      existing.el.classList.remove('leaving', 'vp-toast-pop');
      void existing.el.offsetWidth;
      existing.el.classList.add('vp-toast-pop');
      this.scheduleToastDismiss(existing, ms);
      return;
    }

    while (this.activeToasts.length >= 2) {
      this.removeToastRecord(this.activeToasts[0]);
    }

    const toastEl = document.createElement('div');
    toastEl.className = 'vp-toast';
    this.renderToastContent(toastEl, text);
    this.toastStackEl.appendChild(toastEl);

    const record: ActiveToast = {
      el: toastEl,
      text,
      hideTimer: 0,
    };
    this.activeToasts.push(record);
    this.scheduleToastDismiss(record, ms);
  }

  updateAudioHUD(audio: AudioReactiveState): void {
    if (this.trackNameEl.textContent !== audio.trackName) this.trackNameEl.textContent = audio.trackName;
    const bpm = `${audio.bpm} BPM`;
    if (this.bpmEl.textContent !== bpm) this.bpmEl.textContent = bpm;

    const zoneLabel =
      audio.acousticZone === 'interior'
        ? 'MAIN FLOOR'
        : audio.acousticZone === 'mezzanine'
          ? 'SKY LOUNGE'
          : audio.acousticZone === 'arcade'
            ? 'ARCADE LOUNGE'
            : audio.acousticZone === 'ruby'
              ? 'THE RUBY ROOM'
              : audio.acousticZone === 'vestibule'
                ? 'SOUNDLOCK'
                : audio.acousticZone === 'backrooms'
                  ? 'BACK ROOMS'
                  : 'EXTERIOR';
    if (this.zoneChipEl.textContent !== zoneLabel) {
      this.zoneChipEl.textContent = zoneLabel;
      this.zoneChipEl.className = `vp-zone-chip ${audio.acousticZone}`;
    }

    const levels = audio.muted
      ? [0.12, 0.12, 0.12, 0.12]
      : [
          Math.max(0.18, audio.bass),
          Math.max(0.18, audio.mid * 0.95 + audio.bass * 0.25),
          Math.max(0.18, audio.high * 0.85 + audio.mid * 0.35),
          Math.max(0.18, audio.energy),
        ];

    for (let i = 0; i < this.eqBars.length; i++) {
      const pct = Math.round(Math.min(1, levels[i]) * 100);
      this.eqBars[i].style.height = `${pct}%`;
    }
  }

  dispose(): void {
    if (this.flashTimer !== null) {
      window.clearTimeout(this.flashTimer);
      this.flashTimer = null;
    }
    while (this.activeToasts.length > 0) {
      this.removeToastRecord(this.activeToasts[0]);
    }
    for (const fn of this.cleanupFns) fn();
    this.cleanupFns.length = 0;
    this.root.innerHTML = '';
  }
}
