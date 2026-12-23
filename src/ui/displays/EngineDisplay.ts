import type {
  AvionicsWarning,
  EngineDisplaySnapshot,
} from '../../avionics/DisplayState';

export class EngineDisplay {
  readonly root: HTMLElement;
  private readonly modeEl: HTMLElement;
  private readonly throttleEl: HTMLElement;
  private readonly throttleBar: HTMLElement;
  private readonly spoolEl: HTMLElement;
  private readonly spoolBar: HTMLElement;
  private readonly abEl: HTMLElement;
  private readonly abBar: HTMLElement;
  private readonly fuelPctEl: HTMLElement;
  private readonly fuelKgEl: HTMLElement;
  private readonly fuelBar: HTMLElement;
  private readonly noteEl: HTMLElement;

  constructor() {
    this.root = document.createElement('div');
    this.root.className = 'mfd-page mfd-eng-page';
    this.root.innerHTML = `
      <div class="mfd-section-head">
        <span>PROPULSION</span>
        <strong class="mfd-badge" data-eng="mode">IDLE</strong>
      </div>
      <div class="mfd-meter">
        <div><span>THROTTLE</span><b data-eng="throttle">0%</b></div>
        <div class="mfd-bar"><i data-eng="throttle-bar"></i></div>
      </div>
      <div class="mfd-meter">
        <div><span>SPOOL</span><b data-eng="spool">0%</b></div>
        <div class="mfd-bar mfd-bar-spool"><i data-eng="spool-bar"></i></div>
      </div>
      <div class="mfd-meter">
        <div><span>AFTERBURNER</span><b data-eng="ab">OFF</b></div>
        <div class="mfd-bar mfd-bar-ab"><i data-eng="ab-bar"></i></div>
      </div>
      <div class="mfd-meter">
        <div><span>FUEL</span><b><span data-eng="fuel-pct">100</span>% · <span data-eng="fuel-kg">1000</span> KG</b></div>
        <div class="mfd-bar mfd-bar-fuel"><i data-eng="fuel-bar"></i></div>
      </div>
      <div class="mfd-footnote" data-eng="note">Live EngineModel telemetry only</div>
    `;

    this.modeEl = this.root.querySelector('[data-eng="mode"]')!;
    this.throttleEl = this.root.querySelector('[data-eng="throttle"]')!;
    this.throttleBar = this.root.querySelector('[data-eng="throttle-bar"]')!;
    this.spoolEl = this.root.querySelector('[data-eng="spool"]')!;
    this.spoolBar = this.root.querySelector('[data-eng="spool-bar"]')!;
    this.abEl = this.root.querySelector('[data-eng="ab"]')!;
    this.abBar = this.root.querySelector('[data-eng="ab-bar"]')!;
    this.fuelPctEl = this.root.querySelector('[data-eng="fuel-pct"]')!;
    this.fuelKgEl = this.root.querySelector('[data-eng="fuel-kg"]')!;
    this.fuelBar = this.root.querySelector('[data-eng="fuel-bar"]')!;
    this.noteEl = this.root.querySelector('[data-eng="note"]')!;
  }

  update(engine: EngineDisplaySnapshot, warnings: readonly AvionicsWarning[]): void {
    this.modeEl.textContent = engine.engineMode;
    this.modeEl.className = `mfd-badge mode-${engine.engineMode.toLowerCase()}`;

    this.throttleEl.textContent = `${Math.round(engine.throttlePercent)}%`;
    this.throttleBar.style.width = `${Math.max(0, Math.min(100, engine.throttlePercent)).toFixed(1)}%`;

    this.spoolEl.textContent = `${Math.round(engine.spoolPercent)}%`;
    this.spoolBar.style.width = `${Math.max(0, Math.min(100, engine.spoolPercent)).toFixed(1)}%`;

    this.abEl.textContent = engine.afterburnerText;
    this.abBar.style.width = `${Math.max(0, Math.min(100, engine.afterburnerPercent)).toFixed(1)}%`;

    this.fuelPctEl.textContent = String(Math.round(engine.fuelPercent));
    this.fuelKgEl.textContent = Math.round(engine.fuelKg).toLocaleString('en-US');
    this.fuelBar.style.width = `${Math.max(0, Math.min(100, engine.fuelPercent)).toFixed(1)}%`;

    const engineWarn = warnings.find(
      (w) => w.id === 'fuel-crit' || w.id === 'fuel-low' || w.id === 'ab-active',
    );
    this.noteEl.textContent = engineWarn
      ? `${engineWarn.severity}: ${engineWarn.label}`
      : 'NOMINAL · LIVE TELEMETRY';
    this.noteEl.classList.toggle('is-warn', Boolean(engineWarn));
  }
}
