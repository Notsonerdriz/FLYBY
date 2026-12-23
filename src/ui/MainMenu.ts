import type {
  CloudDensity,
  GraphicsQuality,
  TimeOfDay,
  VisualSettings,
} from '../world/timeOfDay';

export interface MainMenuCallbacks {
  readonly initialSettings: VisualSettings;
  readonly onPlay: () => void;
  readonly onOpenMissions: () => void;
  readonly onOpenFlightSchool: () => void;
  readonly onSettingsChange: (next: VisualSettings) => void;
}

/**
 * Cinematic launch menu and visual/audio settings overlay sitting over the
 * live 3D ocean, carrier deck, clouds, and FX-01 orbit preview.
 */
export class MainMenu {
  private readonly root: HTMLElement;
  private readonly settingsDrawer: HTMLElement;
  private settings: VisualSettings;
  private opened = true;
  private settingsOpened = false;

  constructor(
    container: HTMLElement,
    private readonly callbacks: MainMenuCallbacks,
  ) {
    this.settings = callbacks.initialSettings;

    this.root = document.createElement('section');
    this.root.className = 'flyby-main-menu';
    this.root.setAttribute('aria-label', 'FLYBY Main Menu');
    this.root.innerHTML = `
      <div class="menu-scrim" aria-hidden="true"></div>
      <div class="menu-shell">
        <div class="menu-hero">
          <div class="menu-eyebrow">AUREL Aerospace · FX-01 "Wraith"</div>
          <h1 class="menu-wordmark">FLYBY</h1>
          <p class="menu-tagline">Carrier-launched transonic flight simulator · Live 3D ocean &amp; airspace</p>

          <nav class="menu-actions" aria-label="Main actions">
            <button type="button" class="menu-btn menu-btn-primary" data-menu-action="play">PLAY</button>
            <button type="button" class="menu-btn" data-menu-action="missions">MISSIONS</button>
            <button type="button" class="menu-btn" data-menu-action="school">FLIGHT SCHOOL</button>
            <button type="button" class="menu-btn" data-menu-action="settings">SETTINGS</button>
          </nav>

          <div class="menu-shortcuts" aria-hidden="true">
            <span><kbd>T</kbd> Time of Day</span>
            <span><kbd>V</kbd> Camera</span>
            <span><kbd>TAB</kbd> Controls</span>
            <span><kbd>ESC</kbd> Menu</span>
          </div>
        </div>

        <aside class="menu-settings-drawer" data-menu-settings hidden aria-label="Visual and Audio Settings">
          <div class="menu-settings-head">
            <div>
              <span class="menu-settings-kicker">ENVIRONMENT &amp; DISPLAY</span>
              <h2>Visual &amp; Audio Settings</h2>
            </div>
            <button type="button" class="menu-settings-close" data-menu-action="close-settings" aria-label="Close settings">×</button>
          </div>

          <div class="menu-setting-group">
            <span class="menu-setting-label">Time of Day</span>
            <div class="menu-segmented" role="group" aria-label="Time of Day">
              <button type="button" data-setting-tod="DAY">DAY</button>
              <button type="button" data-setting-tod="SUNSET">SUNSET</button>
              <button type="button" data-setting-tod="NIGHT">NIGHT</button>
            </div>
          </div>

          <div class="menu-setting-group">
            <span class="menu-setting-label">Graphics Quality (Pixel Ratio)</span>
            <div class="menu-segmented" role="group" aria-label="Graphics Quality">
              <button type="button" data-setting-quality="LOW">LOW · 1.0x</button>
              <button type="button" data-setting-quality="MEDIUM">MEDIUM · 1.5x</button>
              <button type="button" data-setting-quality="HIGH">HIGH · MAX</button>
            </div>
          </div>

          <div class="menu-setting-group">
            <span class="menu-setting-label">Cloud Layer Density</span>
            <div class="menu-segmented" role="group" aria-label="Cloud Layer Density">
              <button type="button" data-setting-clouds="LOW">LOW</button>
              <button type="button" data-setting-clouds="FULL">FULL</button>
            </div>
          </div>

          <div class="menu-setting-row">
            <span class="menu-setting-label">Fog / Atmospheric Haze</span>
            <div class="menu-segmented menu-segmented-compact" role="group" aria-label="Fog / Atmospheric Haze">
              <button type="button" data-setting-fog="true">ON</button>
              <button type="button" data-setting-fog="false">OFF</button>
            </div>
          </div>

          <div class="menu-setting-row">
            <span class="menu-setting-label">Audio SFX</span>
            <div class="menu-segmented menu-segmented-compact" role="group" aria-label="Audio SFX">
              <button type="button" data-setting-audio="true">ON</button>
              <button type="button" data-setting-audio="false">OFF</button>
            </div>
          </div>

          <button type="button" class="menu-btn menu-settings-done" data-menu-action="close-settings">DONE</button>
        </aside>
      </div>
    `;

    container.appendChild(this.root);
    this.settingsDrawer = this.root.querySelector('[data-menu-settings]')!;
    this.root.addEventListener('click', this.handleClick);
    this.syncSettings(this.settings);
  }

  open(showSettings = false): void {
    this.opened = true;
    this.root.hidden = false;
    this.settingsOpened = showSettings;
    this.settingsDrawer.hidden = !showSettings;
    this.syncSettings(this.settings);
  }

  close(): void {
    this.opened = false;
    this.settingsOpened = false;
    this.settingsDrawer.hidden = true;
    this.root.hidden = true;
  }

  isOpen(): boolean {
    return this.opened;
  }

  isSettingsOpen(): boolean {
    return this.opened && this.settingsOpened;
  }

  closeSettings(): void {
    this.settingsOpened = false;
    this.settingsDrawer.hidden = true;
  }

  syncSettings(next: VisualSettings): void {
    this.settings = next;

    this.root.querySelectorAll<HTMLButtonElement>('[data-setting-tod]').forEach((btn) => {
      const active = btn.dataset.settingTod === next.timeOfDay;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', String(active));
    });

    this.root.querySelectorAll<HTMLButtonElement>('[data-setting-quality]').forEach((btn) => {
      const active = btn.dataset.settingQuality === next.graphicsQuality;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', String(active));
    });

    this.root.querySelectorAll<HTMLButtonElement>('[data-setting-clouds]').forEach((btn) => {
      const active = btn.dataset.settingClouds === next.cloudDensity;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', String(active));
    });

    this.root.querySelectorAll<HTMLButtonElement>('[data-setting-fog]').forEach((btn) => {
      const active = btn.dataset.settingFog === String(next.fogEnabled);
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', String(active));
    });

    this.root.querySelectorAll<HTMLButtonElement>('[data-setting-audio]').forEach((btn) => {
      const active = btn.dataset.settingAudio === String(next.audioEnabled);
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', String(active));
    });

    const settingsBtn = this.root.querySelector<HTMLButtonElement>('[data-menu-action="settings"]');
    settingsBtn?.classList.toggle('is-active', this.settingsOpened);
  }

  dispose(): void {
    this.root.removeEventListener('click', this.handleClick);
    this.root.remove();
  }

  private updateSettings(patch: Partial<VisualSettings>): void {
    const next: VisualSettings = {
      ...this.settings,
      ...patch,
    };
    this.syncSettings(next);
    this.callbacks.onSettingsChange(next);
  }

  private handleClick = (event: MouseEvent): void => {
    const target = event.target as HTMLElement;

    const actionBtn = target.closest<HTMLElement>('[data-menu-action]');
    if (actionBtn?.dataset.menuAction) {
      const action = actionBtn.dataset.menuAction;
      if (action === 'play') {
        this.close();
        this.callbacks.onPlay();
      } else if (action === 'missions') {
        this.close();
        this.callbacks.onOpenMissions();
      } else if (action === 'school') {
        this.close();
        this.callbacks.onOpenFlightSchool();
      } else if (action === 'settings') {
        this.settingsOpened = !this.settingsOpened;
        this.settingsDrawer.hidden = !this.settingsOpened;
        this.syncSettings(this.settings);
      } else if (action === 'close-settings') {
        this.closeSettings();
        this.syncSettings(this.settings);
      }
      return;
    }

    const todBtn = target.closest<HTMLElement>('[data-setting-tod]');
    if (todBtn?.dataset.settingTod) {
      this.updateSettings({ timeOfDay: todBtn.dataset.settingTod as TimeOfDay });
      return;
    }

    const qualityBtn = target.closest<HTMLElement>('[data-setting-quality]');
    if (qualityBtn?.dataset.settingQuality) {
      this.updateSettings({
        graphicsQuality: qualityBtn.dataset.settingQuality as GraphicsQuality,
      });
      return;
    }

    const cloudsBtn = target.closest<HTMLElement>('[data-setting-clouds]');
    if (cloudsBtn?.dataset.settingClouds) {
      this.updateSettings({
        cloudDensity: cloudsBtn.dataset.settingClouds as CloudDensity,
      });
      return;
    }

    const fogBtn = target.closest<HTMLElement>('[data-setting-fog]');
    if (fogBtn?.dataset.settingFog !== undefined) {
      this.updateSettings({ fogEnabled: fogBtn.dataset.settingFog === 'true' });
      return;
    }

    const audioBtn = target.closest<HTMLElement>('[data-setting-audio]');
    if (audioBtn?.dataset.settingAudio !== undefined) {
      this.updateSettings({ audioEnabled: audioBtn.dataset.settingAudio === 'true' });
    }
  };
}
