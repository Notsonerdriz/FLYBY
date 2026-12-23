import * as THREE from 'three';
import type { ApproachGuidance } from '../avionics/ApproachGuidance';
import type { QaTelemetrySnapshot } from '../core/qaTelemetry';
import { computeGlassCockpitViewModel } from './hudModel';
import type { StealthState } from '../stealth/StealthSystem';
import type { OpposingSensorAssessment } from '../radar/SensorModel';

const SVG_NS = 'http://www.w3.org/2000/svg';

const AIRSPEED_TAPE_ROWS = 9;
const AIRSPEED_STEP_KT = 50;
const AIRSPEED_PX_PER_KT = 0.52;
const TAPE_CENTER_Y = 66;

const ALTITUDE_TAPE_ROWS = 13;
const ALTITUDE_STEP_FT = 100;
const ALTITUDE_PX_PER_FT = 0.13;

const HEADING_TAPE_ROWS = 11;
const HEADING_STEP_DEG = 10;
const HEADING_PX_PER_DEG = 2.4;
const HEADING_CENTER_X = 110;

const PITCH_PX_PER_DEG = 1.65;

interface TapeTick {
  group: SVGGElement;
  line: SVGLineElement;
  label: SVGTextElement;
}

function createSvgElement<K extends keyof SVGElementTagNameMap>(
  tag: K,
  attrs: Record<string, string | number>,
): SVGElementTagNameMap[K] {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    el.setAttribute(k, String(v));
  }
  return el;
}

function buildPitchLadderSvg(): string {
  const rungs: string[] = [];
  for (const deg of [-30, -20, -10, 10, 20, 30]) {
    const y = 100 - deg * PITCH_PX_PER_DEG;
    const negative = deg < 0;
    const dash = negative ? ' stroke-dasharray="4 3"' : '';
    const halfSpan = Math.abs(deg) === 10 ? 22 : 30;
    const gap = 8;
    const label = Math.abs(deg);
    const tipY = negative ? y - 4 : y + 4;

    rungs.push(
      `<line class="adi-ladder-line" x1="${100 - halfSpan}" y1="${y}" x2="${100 - gap}" y2="${y}"${dash} />`,
      `<line class="adi-ladder-line" x1="${100 - halfSpan}" y1="${y}" x2="${100 - halfSpan}" y2="${tipY}" />`,
      `<line class="adi-ladder-line" x1="${100 + gap}" y1="${y}" x2="${100 + halfSpan}" y2="${y}"${dash} />`,
      `<line class="adi-ladder-line" x1="${100 + halfSpan}" y1="${y}" x2="${100 + halfSpan}" y2="${tipY}" />`,
      `<text class="adi-ladder-text" x="${100 - halfSpan - 4}" y="${y + 2.5}" text-anchor="end">${label}</text>`,
      `<text class="adi-ladder-text" x="${100 + halfSpan + 4}" y="${y + 2.5}" text-anchor="start">${label}</text>`,
    );
  }
  return `<svg class="adi-ladder-svg" viewBox="0 0 200 200" aria-hidden="true">${rungs.join('')}</svg>`;
}

function buildBankScaleSvg(): string {
  const ticks: string[] = [];
  for (const deg of [-60, -45, -30, -20, -10, 0, 10, 20, 30, 45, 60]) {
    const major = deg === 0 || Math.abs(deg) === 30 || Math.abs(deg) === 60;
    const y1 = major ? 6 : 8;
    const y2 = 13;
    ticks.push(
      `<line class="adi-bank-tick${major ? ' adi-bank-tick-major' : ''}" x1="72" y1="${y1}" x2="72" y2="${y2}" transform="rotate(${deg} 72 72)" />`,
    );
  }
  return `<svg class="adi-bank-svg" viewBox="0 0 144 144" aria-hidden="true">
    ${ticks.join('')}
    <polygon class="adi-roll-pointer" data-el="roll-pointer" points="72,14 68,21 76,21" />
  </svg>`;
}

function formatAltitudeTickLabel(feet: number): string {
  if (Math.abs(feet) >= 10000) {
    return `${(feet / 1000).toFixed(1)}k`;
  }
  return String(Math.round(feet));
}

function formatHeadingTickLabel(deg: number): string {
  const wrapped = ((deg % 360) + 360) % 360;
  if (wrapped === 0) return 'N';
  if (wrapped === 90) return 'E';
  if (wrapped === 180) return 'S';
  if (wrapped === 270) return 'W';
  return String(Math.round(wrapped / 10)).padStart(2, '0');
}

export class FlightHud {
  private readonly root: HTMLDivElement;
  private readonly values = new Map<string, HTMLElement>();
  private readonly speedTicks: TapeTick[] = [];
  private readonly altTicks: TapeTick[] = [];
  private readonly headingTicks: TapeTick[] = [];
  private readonly attitudeScene: HTMLElement | null;
  private readonly rollPointer: SVGElement | null;
  private readonly machBox: HTMLElement | null;
  private readonly statePill: HTMLElement | null;
  private readonly engineBadge: HTMLElement | null;
  private readonly abRow: HTMLElement | null;
  private readonly fuelCard: HTMLElement | null;
  private readonly stealthPill: HTMLElement | null;
  private readonly ilsOverlay: HTMLElement | null;
  private readonly ilsLocLine: HTMLElement | null;
  private readonly ilsLocDiamond: HTMLElement | null;
  private readonly ilsGsLine: HTMLElement | null;
  private readonly ilsGsDiamond: HTMLElement | null;
  private readonly ilsReadout: HTMLElement | null;

  constructor(container: HTMLElement) {
    this.root = document.createElement('div');
    this.root.className = 'flyby-hud';
    this.root.setAttribute('aria-label', 'Advanced glass cockpit HUD');
    this.root.innerHTML = `
      <header class="hud-topline">
        <div class="hud-brand">FLYBY <span>GLASS COCKPIT</span></div>
        <div class="hud-heading-module" aria-label="Heading tape">
          <svg class="heading-tape-svg" data-tape="heading" viewBox="0 0 220 28" aria-hidden="true">
            <line class="tape-baseline" x1="0" y1="22" x2="220" y2="22" />
            <polygon class="heading-lubber" points="110,27 106,22 114,22" />
          </svg>
          <div class="heading-box"><span>HDG</span><strong data-value="heading">---</strong><small>°</small></div>
        </div>
        <div class="hud-top-right">
          <div class="hud-stealth-pill" data-el="stealth-pill" title="Toggle stealth mode (G)">
            <span class="stealth-dot"></span>
            <strong data-value="stealth-mode">NORMAL</strong>
            <small data-value="stealth-sig">SIG --%</small>
          </div>
          <div class="hud-flight-pill" data-el="flight-pill">
            <span class="flight-dot"></span>
            <strong data-value="state">--</strong>
            <small data-value="surface">--</small>
          </div>
          <div class="hud-status-sr" data-value="status">--</div>
        </div>
      </header>

      <section class="hud-pfd" aria-label="Primary flight display">
        <div class="pfd-tape-col">
          <div class="pfd-col-label">AIRSPEED</div>
          <div class="pfd-tape-window">
            <svg class="pfd-tape-svg" data-tape="airspeed" viewBox="0 0 64 132" preserveAspectRatio="xMaxYMid meet" aria-hidden="true"></svg>
            <div class="pfd-readout-box pfd-readout-left">
              <strong data-value="airspeed">--</strong>
              <small>KT</small>
            </div>
          </div>
          <div class="pfd-sub-box pfd-mach-box" data-el="mach-box">
            <span class="sub-label">MACH</span>
            <strong data-value="mach">M -.--</strong>
          </div>
          <div class="pfd-sub-metrics">
            <span>GS <b data-value="speed">--</b> KT</span>
            <span>FWD <b data-value="forward">--</b></span>
          </div>
        </div>

        <div class="pfd-adi-col">
          <div class="pfd-col-label">ATTITUDE</div>
          <div class="adi-bezel">
            <div class="attitude-scene" data-el="attitude-scene">
              <div class="attitude-sky"></div>
              <div class="attitude-ground"></div>
              <div class="attitude-horizon-line"></div>
              ${buildPitchLadderSvg()}
            </div>
            ${buildBankScaleSvg()}
            <div class="adi-boresight" aria-hidden="true"><i></i><b></b><i></i></div>
            <div class="adi-ils-overlay" data-el="ils-overlay" hidden aria-hidden="true">
              <div class="ils-loc-line" data-el="ils-loc-line"></div>
              <div class="ils-gs-line" data-el="ils-gs-line"></div>
              <div class="ils-loc-scale"><i></i><i></i><b></b><i></i><i></i></div>
              <div class="ils-gs-scale"><i></i><i></i><b></b><i></i><i></i></div>
              <div class="ils-diamond ils-loc-diamond" data-el="ils-loc-diamond"></div>
              <div class="ils-diamond ils-gs-diamond" data-el="ils-gs-diamond"></div>
            </div>
          </div>
          <div class="attitude-readout">
            PITCH <b data-value="pitch">--</b>° <span>/</span> BANK <b data-value="roll">--</b>°
          </div>
          <div class="ils-readout" data-el="ils-readout" hidden>
            <span>ILS</span> <strong data-value="ils-label">--</strong>
          </div>
        </div>

        <div class="pfd-tape-col">
          <div class="pfd-col-label">ALTITUDE</div>
          <div class="pfd-tape-window">
            <svg class="pfd-tape-svg" data-tape="altitude" viewBox="0 0 68 132" preserveAspectRatio="xMinYMid meet" aria-hidden="true"></svg>
            <div class="pfd-readout-box pfd-readout-right">
              <strong data-value="altitude">--</strong>
              <small>FT</small>
            </div>
          </div>
          <div class="pfd-sub-box">
            <span class="sub-label">AGL</span>
            <strong><b data-value="agl">--</b> <small>FT</small></strong>
          </div>
          <div class="pfd-vsi-box">
            <div class="vsi-head">
              <span>VSI</span>
              <strong data-value="vs">--</strong>
              <small>FPM</small>
            </div>
            <div class="vsi-track" aria-hidden="true">
              <div class="vsi-center-mark"></div>
              <div class="vsi-fill" data-value="vsi-bar"></div>
            </div>
          </div>
        </div>
      </section>

      <section class="hud-systems" aria-label="Propulsion and fuel status">
        <div class="sys-card sys-propulsion">
          <div class="sys-head">
            <span>PROPULSION</span>
            <strong class="engine-mode-badge" data-value="engine-mode" data-el="engine-badge">--</strong>
          </div>
          <div class="sys-meter-row">
            <div class="sys-meter-label">
              <span>THROTTLE</span>
              <strong><b data-value="throttle">--</b>%</strong>
            </div>
            <div class="meter-track"><i data-value="throttle-bar"></i></div>
          </div>
          <div class="sys-meter-row">
            <div class="sys-meter-label">
              <span>SPOOL</span>
              <strong data-value="engine-spool">--</strong>
            </div>
            <div class="meter-track meter-track-spool"><i data-value="spool-bar"></i></div>
          </div>
          <div class="sys-meter-row sys-ab-row" data-el="ab-row">
            <div class="sys-meter-label">
              <span>AFTERBURNER</span>
              <strong data-value="ab-status">--</strong>
            </div>
            <div class="meter-track meter-track-ab"><i data-value="ab-bar"></i></div>
          </div>
        </div>

        <div class="sys-card sys-fuel" data-el="fuel-card">
          <div class="sys-head">
            <span>FUEL REMAINING</span>
            <strong><b data-value="fuel">--</b>%</strong>
          </div>
          <div class="fuel-mass-row">
            <strong data-value="fuel-kg">--</strong>
            <small>KG</small>
          </div>
          <div class="meter-track meter-track-fuel"><i data-value="fuel-bar"></i></div>
        </div>
      </section>
    `;

    container.appendChild(this.root);

    this.root.querySelectorAll<HTMLElement>('[data-value]').forEach((el) => {
      const key = el.dataset.value;
      if (key) this.values.set(key, el);
    });

    this.attitudeScene = this.root.querySelector('[data-el="attitude-scene"]');
    this.rollPointer = this.root.querySelector('[data-el="roll-pointer"]');
    this.machBox = this.root.querySelector('[data-el="mach-box"]');
    this.statePill = this.root.querySelector('[data-el="flight-pill"]');
    this.engineBadge = this.root.querySelector('[data-el="engine-badge"]');
    this.abRow = this.root.querySelector('[data-el="ab-row"]');
    this.fuelCard = this.root.querySelector('[data-el="fuel-card"]');
    this.stealthPill = this.root.querySelector('[data-el="stealth-pill"]');
    this.ilsOverlay = this.root.querySelector('[data-el="ils-overlay"]');
    this.ilsLocLine = this.root.querySelector('[data-el="ils-loc-line"]');
    this.ilsLocDiamond = this.root.querySelector('[data-el="ils-loc-diamond"]');
    this.ilsGsLine = this.root.querySelector('[data-el="ils-gs-line"]');
    this.ilsGsDiamond = this.root.querySelector('[data-el="ils-gs-diamond"]');
    this.ilsReadout = this.root.querySelector('[data-el="ils-readout"]');

    this.initVerticalTape('airspeed', AIRSPEED_TAPE_ROWS, 'right', this.speedTicks);
    this.initVerticalTape('altitude', ALTITUDE_TAPE_ROWS, 'left', this.altTicks);
    this.initHeadingTape();
  }

  private initVerticalTape(
    tapeName: 'airspeed' | 'altitude',
    count: number,
    align: 'left' | 'right',
    store: TapeTick[],
  ): void {
    const svg = this.root.querySelector<SVGSVGElement>(
      `[data-tape="${tapeName}"]`,
    );
    if (!svg) return;

    const width = tapeName === 'airspeed' ? 64 : 68;
    const x1 = align === 'right' ? width - 10 : 0;
    const x2 = align === 'right' ? width : 10;
    const textX = align === 'right' ? width - 16 : 15;
    const anchor = align === 'right' ? 'end' : 'start';

    for (let i = 0; i < count; i += 1) {
      const group = createSvgElement('g', { class: 'tape-tick-group' });
      const line = createSvgElement('line', {
        class: 'tape-tick',
        x1,
        y1: 0,
        x2,
        y2: 0,
      });
      const label = createSvgElement('text', {
        class: 'tape-label',
        x: textX,
        y: 3,
        'text-anchor': anchor,
      });
      group.appendChild(line);
      group.appendChild(label);
      svg.appendChild(group);
      store.push({ group, line, label });
    }
  }

  private initHeadingTape(): void {
    const svg = this.root.querySelector<SVGSVGElement>('[data-tape="heading"]');
    if (!svg) return;

    for (let i = 0; i < HEADING_TAPE_ROWS; i += 1) {
      const group = createSvgElement('g', { class: 'tape-tick-group' });
      const line = createSvgElement('line', {
        class: 'tape-tick',
        x1: 0,
        y1: 16,
        x2: 0,
        y2: 22,
      });
      const label = createSvgElement('text', {
        class: 'tape-label heading-tape-label',
        x: 0,
        y: 12,
        'text-anchor': 'middle',
      });
      group.appendChild(line);
      group.appendChild(label);
      svg.appendChild(group);
      this.headingTicks.push({ group, line, label });
    }
  }

  update(data: QaTelemetrySnapshot): void {
    const vm = computeGlassCockpitViewModel(data);

    // Top bar & flight phase status
    this.setText('heading', vm.headingText);
    this.setText('state', vm.flightPhase);
    this.setText('status', vm.flightPhase);
    this.setText('surface', vm.surfaceLabel);

    if (this.statePill) {
      this.statePill.classList.toggle('is-airborne', !data.grounded);
      this.statePill.classList.toggle('is-grounded', data.grounded);
      this.statePill.classList.toggle('is-water', vm.waterContact);
    }

    // Airspeed, Mach & ground speed
    this.setText('airspeed', vm.airspeedText);
    this.setText('mach', vm.machText);
    this.setText('speed', vm.groundSpeedText);
    this.setText('forward', vm.forwardSpeedText);

    if (this.machBox) {
      this.machBox.classList.toggle('is-transonic', vm.machRegime === 'transonic');
      this.machBox.classList.toggle('is-supersonic', vm.machRegime === 'supersonic');
    }

    // Altitude & VSI
    this.setText('altitude', vm.altitudeText);
    this.setText('agl', vm.aglText);
    this.setText('vs', vm.verticalSpeedText);

    const vsiBar = this.values.get('vsi-bar');
    if (vsiBar) {
      const pct = Math.abs(vm.vsiRatio) * 50;
      vsiBar.style.height = `${pct.toFixed(1)}%`;
      vsiBar.style.top = vm.vsiRatio >= 0 ? `${(50 - pct).toFixed(1)}%` : '50%';
      vsiBar.classList.toggle('is-climb', vm.vsiRatio >= 0.02);
      vsiBar.classList.toggle('is-sink', vm.vsiRatio <= -0.02);
    }

    // Artificial horizon & roll scale
    this.setText('pitch', vm.pitchText);
    this.setText('roll', vm.rollText);

    if (this.attitudeScene) {
      const pitchPx = THREE.MathUtils.clamp(
        vm.attitude.pitchDeg * PITCH_PX_PER_DEG,
        -56,
        56,
      );
      this.attitudeScene.style.transform =
        `rotate(${vm.attitude.rollDeg.toFixed(2)}deg) translateY(${pitchPx.toFixed(2)}px)`;
    }

    if (this.rollPointer) {
      const clampedRoll = THREE.MathUtils.clamp(vm.attitude.rollDeg, -65, 65);
      this.rollPointer.setAttribute(
        'transform',
        `rotate(${clampedRoll.toFixed(2)} 72 72)`,
      );
    }

    // Moving SVG tapes
    this.updateAirspeedTape(vm.airspeedKt);
    this.updateAltitudeTape(vm.altitudeFt);
    this.updateHeadingTape(vm.attitude.headingDeg);

    // Propulsion, afterburner & fuel
    this.setText('throttle', vm.throttleText);
    this.setWidth('throttle-bar', vm.throttlePercent);

    this.setText('engine-spool', `${vm.spoolText}%`);
    this.setWidth('spool-bar', vm.spoolPercent);

    this.setText('engine-mode', vm.engineMode);
    if (this.engineBadge) {
      this.engineBadge.classList.toggle('mode-idle', vm.engineMode === 'IDLE');
      this.engineBadge.classList.toggle('mode-mil', vm.engineMode === 'MIL');
      this.engineBadge.classList.toggle('mode-ab', vm.engineMode === 'AB');
    }

    this.setText('ab-status', vm.afterburnerText);
    this.setWidth('ab-bar', vm.afterburnerPercent);
    if (this.abRow) {
      this.abRow.classList.toggle('is-ab-active', vm.afterburnerActive);
    }

    this.setText('fuel', vm.fuelPercentText);
    this.setText('fuel-kg', vm.fuelKgText);
    this.setWidth('fuel-bar', vm.fuelPercent);
    if (this.fuelCard) {
      this.fuelCard.classList.toggle('is-low', vm.fuelState === 'low');
      this.fuelCard.classList.toggle('is-critical', vm.fuelState === 'critical');
    }
  }

  private updateAirspeedTape(airspeedKt: number): void {
    const base = Math.floor(airspeedKt / AIRSPEED_STEP_KT) * AIRSPEED_STEP_KT;
    const half = Math.floor(AIRSPEED_TAPE_ROWS / 2);

    for (let i = 0; i < this.speedTicks.length; i += 1) {
      const value = base + (i - half) * AIRSPEED_STEP_KT;
      const tick = this.speedTicks[i];
      if (value < 0) {
        tick.group.style.display = 'none';
        continue;
      }
      const y = TAPE_CENTER_Y - (value - airspeedKt) * AIRSPEED_PX_PER_KT;
      tick.group.style.display = '';
      tick.group.setAttribute('transform', `translate(0, ${y.toFixed(2)})`);
      const isMajor = value % 100 === 0;
      tick.line.setAttribute('x1', isMajor ? '50' : '56');
      tick.label.textContent = isMajor ? String(value) : '';
    }
  }

  private updateAltitudeTape(altitudeFt: number): void {
    const base = Math.floor(altitudeFt / ALTITUDE_STEP_FT) * ALTITUDE_STEP_FT;
    const half = Math.floor(ALTITUDE_TAPE_ROWS / 2);

    for (let i = 0; i < this.altTicks.length; i += 1) {
      const value = base + (i - half) * ALTITUDE_STEP_FT;
      const tick = this.altTicks[i];
      const y = TAPE_CENTER_Y - (value - altitudeFt) * ALTITUDE_PX_PER_FT;
      tick.group.setAttribute('transform', `translate(0, ${y.toFixed(2)})`);
      const isMajor = Math.abs(value) % 200 === 0;
      tick.line.setAttribute('x2', isMajor ? '12' : '7');
      tick.label.textContent = isMajor ? formatAltitudeTickLabel(value) : '';
    }
  }

  private updateHeadingTape(headingDeg: number): void {
    const base = Math.floor(headingDeg / HEADING_STEP_DEG) * HEADING_STEP_DEG;
    const half = Math.floor(HEADING_TAPE_ROWS / 2);

    for (let i = 0; i < this.headingTicks.length; i += 1) {
      const deg = base + (i - half) * HEADING_STEP_DEG;
      const delta = ((deg - headingDeg + 540) % 360) - 180;
      const x = HEADING_CENTER_X + delta * HEADING_PX_PER_DEG;
      const tick = this.headingTicks[i];
      tick.group.setAttribute('transform', `translate(${x.toFixed(2)}, 0)`);
      const wrapped = ((deg % 360) + 360) % 360;
      const isMajor = wrapped % 30 === 0;
      tick.line.setAttribute('y1', isMajor ? '14' : '18');
      tick.label.textContent = isMajor ? formatHeadingTickLabel(wrapped) : '';
    }
  }

  updateStealth(
    state: StealthState,
    sensors?: OpposingSensorAssessment,
  ): void {
    this.setText('stealth-mode', state.mode);
    const sigText = sensors
      ? `SIG ${state.signaturePercent}% · ${sensors.status}${sensors.confidencePercent > 0 ? ` ${sensors.confidencePercent}%` : ''}`
      : `SIG ${state.signaturePercent}%`;
    this.setText('stealth-sig', sigText);
    if (this.stealthPill) {
      this.stealthPill.classList.toggle('is-stealth', state.enabled);
      this.stealthPill.classList.toggle(
        'is-exposed',
        state.status === 'AB EXPOSED' || sensors?.status === 'DETECTED',
      );
    }
  }

  setVisible(visible: boolean): void {
    this.root.hidden = !visible;
  }

  updateApproachGuidance(guidance: ApproachGuidance | null): void {
    if (!this.ilsOverlay || !this.ilsReadout) return;
    if (!guidance) {
      this.ilsOverlay.hidden = true;
      this.ilsReadout.hidden = true;
      return;
    }

    this.ilsOverlay.hidden = false;
    this.ilsReadout.hidden = false;

    const maxOffsetPx = 38;
    const locPx = (-guidance.localizerDeviation * maxOffsetPx).toFixed(1);
    const gsPx = (guidance.glideslopeDeviation * maxOffsetPx).toFixed(1);

    if (this.ilsLocDiamond) {
      this.ilsLocDiamond.style.transform = `translate(calc(-50% + ${locPx}px), -50%) rotate(45deg)`;
    }
    if (this.ilsLocLine) {
      this.ilsLocLine.style.transform = `translateX(${locPx}px)`;
    }
    if (this.ilsGsDiamond) {
      this.ilsGsDiamond.style.transform = `translate(-50%, calc(-50% + ${gsPx}px)) rotate(45deg)`;
    }
    if (this.ilsGsLine) {
      this.ilsGsLine.style.transform = `translateY(${gsPx}px)`;
    }

    this.setText(
      'ils-label',
      `${guidance.shortCode} RWY ${guidance.runwayDesignator} · ${guidance.distanceNm.toFixed(1)} NM`,
    );
  }

  dispose(): void {
    this.root.remove();
  }

  private setText(key: string, value: string): void {
    const element = this.values.get(key);
    if (element && element.textContent !== value) {
      element.textContent = value;
    }
  }

  private setWidth(key: string, percent: number): void {
    const element = this.values.get(key);
    if (element) {
      element.style.width = `${THREE.MathUtils.clamp(percent, 0, 100).toFixed(1)}%`;
    }
  }
}
