import type {
  AudioReactiveState,
  CostumeId,
  HeldDrinkState,
  IntoxicationState,
  PlayerLoadout,
} from '../types';
import type { PaparazziSnapshot } from './paparazzi';

export interface UICallbacks {
  onEnter: () => void;
  onResume: () => void;
  onToggleMute: () => boolean;
  onVolumeChange: (v: number) => void;
  onCycleTrack: () => string;
  onToggleQuality: () => boolean;
  onDismissPaparazzi: (wasGameOver: boolean) => void;
  onSelectCostume: (costume: CostumeId) => void;
}

interface ActiveToast {
  el: HTMLElement;
  text: string;
  hideTimer: number;
  removeTimer?: number;
}

export class ClubUI {
  private readonly root: HTMLElement;
  private readonly landingEl: HTMLElement;
  private readonly hudEl: HTMLElement;
  private readonly reticleEl: HTMLElement;
  private readonly interactEl: HTMLElement;
  private readonly interactLabelEl: HTMLElement;
  private readonly buzzMeterEl: HTMLElement;
  private readonly buzzTextEl: HTMLElement;
  private readonly buzzStageEl: HTMLElement;
  private readonly buzzFillEl: HTMLElement;
  private readonly buzzSoberEl: HTMLElement;
  private readonly danceBadgeEl: HTMLElement;
  private readonly danceBadgeTextEl: HTMLElement;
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
  private readonly flashOverlayEl: HTMLElement;
  private readonly paparazziModalEl: HTMLElement;
  private readonly paparazziImgEl: HTMLImageElement;
  private readonly paparazziHeadlineEl: HTMLElement;
  private readonly paparazziCaptionEl: HTMLElement;
  private readonly paparazziSaveEl: HTMLAnchorElement;
  private readonly paparazziCloseBtnEl: HTMLButtonElement;
  private readonly gameOverEl: HTMLElement;
  private readonly gameOverImgEl: HTMLImageElement;
  private readonly gameOverSummaryEl: HTMLElement;
  private readonly gameOverItemsEl: HTMLElement;

  private readonly callbacks: UICallbacks;
  private entered = false;
  private paparazziIsGameOver = false;
  private activeToasts: ActiveToast[] = [];
  private flashTimer: number | null = null;

  constructor(root: HTMLElement, callbacks: UICallbacks) {
    this.root = root;
    this.callbacks = callbacks;
    this.root.innerHTML = `
      <div class="vp-landing" id="vp-landing">
        <div class="vp-landing-card">
          <div class="vp-badge">First-Person 3D Nightclub Simulation</div>
          <h1 class="vp-title">VELVET PULSE</h1>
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
          <button class="vp-enter-btn" id="vp-enter-btn">Enter the Night</button>
          <div class="vp-controls-strip">
            <span><kbd class="vp-key">W A S D</kbd> Move</span>
            <span><kbd class="vp-key">SHIFT</kbd> Sprint</span>
            <span><kbd class="vp-key">E</kbd> Interact</span>
            <span><kbd class="vp-key">V</kbd> Dance</span>
            <span><kbd class="vp-key">F</kbd> Sip</span>
            <span><kbd class="vp-key">T</kbd> Track</span>
          </div>
        </div>
      </div>

      <div class="vp-hud" id="vp-hud">
        <div class="vp-reticle" id="vp-reticle"></div>

        <div class="vp-interact-prompt" id="vp-interact-prompt">
          <span class="vp-interact-key">E</span>
          <span id="vp-interact-label">Interact</span>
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

        <div class="vp-dance-badge" id="vp-dance-badge">
          <span class="vp-dance-dot"></span>
          <span id="vp-dance-badge-text">DANCING · [V] Stop</span>
        </div>

        <div class="vp-toast-stack" id="vp-toast-stack"></div>

        <div class="vp-quick-hints">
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
      </div>

      <div class="vp-flash-overlay" id="vp-flash-overlay"></div>

      <div class="vp-paparazzi-modal" id="vp-paparazzi-modal">
        <div class="vp-paparazzi-sheet">
          <div class="vp-paparazzi-badge">PAPARAZZI EXCLUSIVE SNAPSHOT</div>
          <div class="vp-polaroid-wrap">
            <img id="vp-paparazzi-img" class="vp-polaroid-img" alt="Velvet Pulse Paparazzi Snapshot" />
          </div>
          <div class="vp-paparazzi-headline" id="vp-paparazzi-headline">CAUGHT LEAVING VELVET PULSE!</div>
          <div class="vp-paparazzi-caption" id="vp-paparazzi-caption"></div>
          <div class="vp-paparazzi-actions">
            <a class="vp-pause-btn" id="vp-paparazzi-save" download="velvet-pulse-snapshot.png" href="#">
              Save Snapshot
            </a>
            <button class="vp-pause-btn primary" id="vp-paparazzi-close">Back to the Night</button>
          </div>
        </div>
      </div>

      <div class="vp-gameover" id="vp-gameover">
        <div class="vp-gameover-card">
          <div class="vp-gameover-badge">KICKED OUT · 10/10 DRINKS</div>
          <h2 class="vp-gameover-title">NIGHT OVER</h2>
          <div class="vp-gameover-thumb-wrap">
            <img id="vp-gameover-img" class="vp-gameover-thumb" alt="Kicked Out Polaroid Snapshot" />
          </div>
          <div class="vp-gameover-summary" id="vp-gameover-summary">
            10.0 / 10 Drinks Consumed
          </div>
          <div class="vp-gameover-items" id="vp-gameover-items"></div>
          <p class="vp-gameover-quote">
            Security called you a cab. Velvet Pulse will see you next weekend.
          </p>
          <button class="vp-enter-btn vp-play-again-btn" id="vp-play-again-btn">Play Again</button>
        </div>
      </div>

      <div class="vp-pause" id="vp-pause">
        <div class="vp-pause-card">
          <div class="vp-pause-title">VELVET PULSE</div>
          <button class="vp-pause-btn primary" id="vp-resume-btn">Resume Night</button>
          <div class="vp-pause-row">
            <span>Master Volume</span>
            <input class="vp-range" id="vp-vol-slider" type="range" min="0" max="1" step="0.02" value="0.82" />
          </div>
          <button class="vp-pause-btn" id="vp-track-btn">Switch DJ Track (T)</button>
          <button class="vp-pause-btn" id="vp-mute-btn">Mute Audio (M)</button>
          <button class="vp-pause-btn" id="vp-quality-btn">Bloom Post-FX: High (Q)</button>
        </div>
      </div>
    `;

    this.landingEl = this.root.querySelector('#vp-landing')!;
    this.hudEl = this.root.querySelector('#vp-hud')!;
    this.reticleEl = this.root.querySelector('#vp-reticle')!;
    this.interactEl = this.root.querySelector('#vp-interact-prompt')!;
    this.interactLabelEl = this.root.querySelector('#vp-interact-label')!;
    this.buzzMeterEl = this.root.querySelector('#vp-buzz-meter')!;
    this.buzzTextEl = this.root.querySelector('#vp-buzz-text')!;
    this.buzzStageEl = this.root.querySelector('#vp-buzz-stage')!;
    this.buzzFillEl = this.root.querySelector('#vp-buzz-fill')!;
    this.buzzSoberEl = this.root.querySelector('#vp-buzz-sober')!;
    this.danceBadgeEl = this.root.querySelector('#vp-dance-badge')!;
    this.danceBadgeTextEl = this.root.querySelector('#vp-dance-badge-text')!;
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
    this.flashOverlayEl = this.root.querySelector('#vp-flash-overlay')!;
    this.paparazziModalEl = this.root.querySelector('#vp-paparazzi-modal')!;
    this.paparazziImgEl = this.root.querySelector('#vp-paparazzi-img')!;
    this.paparazziHeadlineEl = this.root.querySelector('#vp-paparazzi-headline')!;
    this.paparazziCaptionEl = this.root.querySelector('#vp-paparazzi-caption')!;
    this.paparazziSaveEl = this.root.querySelector('#vp-paparazzi-save')!;
    this.paparazziCloseBtnEl = this.root.querySelector('#vp-paparazzi-close')!;
    this.gameOverEl = this.root.querySelector('#vp-gameover')!;
    this.gameOverImgEl = this.root.querySelector('#vp-gameover-img')!;
    this.gameOverSummaryEl = this.root.querySelector('#vp-gameover-summary')!;
    this.gameOverItemsEl = this.root.querySelector('#vp-gameover-items')!;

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

    this.paparazziCloseBtnEl.addEventListener('click', () => this.hidePaparazziModal());
    this.paparazziModalEl.addEventListener('click', (e) => {
      if (e.target === this.paparazziModalEl) {
        this.hidePaparazziModal();
      }
    });

    const playAgainBtn = this.root.querySelector('#vp-play-again-btn') as HTMLButtonElement;
    playAgainBtn.addEventListener('click', () => {
      window.location.reload();
    });
  }

  hideLanding(): void {
    this.entered = true;
    this.landingEl.classList.add('hidden');
    this.hudEl.classList.add('visible');
  }

  isEntered(): boolean {
    return this.entered;
  }

  setPauseVisible(visible: boolean): void {
    if (!this.entered || this.isGameOverOpen()) return;
    this.pauseEl.classList.toggle('visible', visible);
  }

  isPauseVisible(): boolean {
    return this.pauseEl.classList.contains('visible');
  }

  setInteractPrompt(label: string | null): void {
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
    if (loadout.hasShades) items.push({ label: 'Club Shades', color: '#ff2a9d' });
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
    this.paparazziImgEl.src = snapshot.dataUrl;
    this.paparazziSaveEl.href = snapshot.dataUrl;
    this.paparazziHeadlineEl.textContent = snapshot.headline;
    this.paparazziCaptionEl.textContent = snapshot.caption;
    this.paparazziCloseBtnEl.textContent = this.paparazziIsGameOver
      ? 'End Night'
      : 'Back to the Night';
    this.setPauseVisible(false);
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

  showGameOver(snapshot: PaparazziSnapshot, loadout: PlayerLoadout): void {
    this.setPauseVisible(false);
    this.setInteractPrompt(null);
    this.gameOverImgEl.src = snapshot.dataUrl;
    this.gameOverSummaryEl.textContent = '10.0 / 10 Drinks · Escorted Out by Security';

    const collected: string[] = [];
    if (loadout.hasVipPass) collected.push('VIP Pass');
    if (loadout.hasBackstagePass) collected.push('Backstage Artist Pass');
    if (loadout.hasGlowstick) collected.push('Neon Glowstick');
    if (loadout.hasShades) collected.push('Club Shades');
    if (loadout.coatChecked && loadout.coatTicketNumber !== null) {
      collected.push(`Coat Ticket #${loadout.coatTicketNumber}`);
    }

    this.gameOverItemsEl.textContent =
      collected.length > 0
        ? `Souvenirs kept: ${collected.join(' · ')}`
        : 'Souvenirs kept: Just blurred memories & a tabloid photo';

    this.gameOverEl.classList.add('visible');
  }

  isGameOverOpen(): boolean {
    return this.gameOverEl.classList.contains('visible');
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
    this.trackNameEl.textContent = audio.trackName;
    this.bpmEl.textContent = `${audio.bpm} BPM`;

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
}
