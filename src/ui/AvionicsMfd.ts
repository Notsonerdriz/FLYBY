import {
  MFD_PAGE_META,
  type AvionicsSnapshot,
  type MfdPage,
} from '../avionics/DisplayState';
import type { MFDController } from '../avionics/MFDController';
import { AircraftStatusDisplay } from './displays/AircraftStatusDisplay';
import { EngineDisplay } from './displays/EngineDisplay';
import { NavigationDisplay } from './displays/NavigationDisplay';

/**
 * Page-based cockpit Multifunction Display (MFD) hosting:
 * FLIGHT, NAVIGATION, ENGINE, RADAR (reusing existing RadarHud), and STATUS.
 */
export class AvionicsMfd {
  private readonly root: HTMLElement;
  private readonly tabButtons = new Map<MfdPage, HTMLButtonElement>();
  private readonly flightPage: HTMLElement;
  private readonly navDisplay: NavigationDisplay;
  private readonly engineDisplay: EngineDisplay;
  private readonly radarSlot: HTMLElement;
  private readonly statusDisplay: AircraftStatusDisplay;
  private readonly unsubscribe: () => void;

  private readonly fdSpeedEl: HTMLElement;
  private readonly fdAltEl: HTMLElement;
  private readonly fdHdgEl: HTMLElement;
  private readonly fdVsiEl: HTMLElement;
  private readonly fdCueBankEl: HTMLElement;
  private readonly fdCuePitchEl: HTMLElement;
  private readonly fdTargetEl: HTMLElement;

  constructor(
    container: HTMLElement,
    private readonly controller: MFDController,
    radarElement: HTMLElement,
    onCycleWaypoint: () => void,
  ) {
    this.root = document.createElement('section');
    this.root.className = 'flyby-mfd';
    this.root.setAttribute('aria-label', 'Multifunction Display');

    const tabs = document.createElement('div');
    tabs.className = 'mfd-tabs';
    for (const meta of MFD_PAGE_META) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'mfd-tab';
      btn.dataset.mfdPage = meta.id;
      btn.title = `${meta.id} (${meta.keyHint})`;
      btn.textContent = meta.shortLabel;
      btn.addEventListener('click', () => this.controller.setPage(meta.id));
      tabs.appendChild(btn);
      this.tabButtons.set(meta.id, btn);
    }

    const body = document.createElement('div');
    body.className = 'mfd-body';

    this.flightPage = document.createElement('div');
    this.flightPage.className = 'mfd-page mfd-flight-page';
    this.flightPage.innerHTML = `
      <div class="mfd-section-head"><span>FLIGHT DIRECTOR</span><b data-fd="target">NAV</b></div>
      <div class="mfd-grid-2">
        <div><span>IAS</span><b data-fd="ias">-- KT</b></div>
        <div><span>ALT</span><b data-fd="alt">-- FT</b></div>
        <div><span>HDG</span><b data-fd="hdg">---°</b></div>
        <div><span>VSI</span><b data-fd="vsi">--</b></div>
      </div>
      <div class="mfd-fd-cues">
        <div><span>BANK CUE</span><b data-fd="cue-bank">--°</b></div>
        <div><span>PITCH CUE</span><b data-fd="cue-pitch">--°</b></div>
      </div>
    `;
    this.fdSpeedEl = this.flightPage.querySelector('[data-fd="ias"]')!;
    this.fdAltEl = this.flightPage.querySelector('[data-fd="alt"]')!;
    this.fdHdgEl = this.flightPage.querySelector('[data-fd="hdg"]')!;
    this.fdVsiEl = this.flightPage.querySelector('[data-fd="vsi"]')!;
    this.fdCueBankEl = this.flightPage.querySelector('[data-fd="cue-bank"]')!;
    this.fdCuePitchEl = this.flightPage.querySelector('[data-fd="cue-pitch"]')!;
    this.fdTargetEl = this.flightPage.querySelector('[data-fd="target"]')!;

    this.navDisplay = new NavigationDisplay(onCycleWaypoint);
    this.engineDisplay = new EngineDisplay();

    this.radarSlot = document.createElement('div');
    this.radarSlot.className = 'mfd-page mfd-radar-slot';
    // Mount existing RadarHud directly inside MFD RADAR page (zero duplication).
    radarElement.classList.add('is-embedded-mfd');
    this.radarSlot.appendChild(radarElement);

    this.statusDisplay = new AircraftStatusDisplay();

    body.appendChild(this.flightPage);
    body.appendChild(this.navDisplay.root);
    body.appendChild(this.engineDisplay.root);
    body.appendChild(this.radarSlot);
    body.appendChild(this.statusDisplay.root);

    this.root.appendChild(body);
    this.root.appendChild(tabs);
    container.appendChild(this.root);

    this.unsubscribe = this.controller.subscribe((page) => this.applyActivePage(page));
    this.applyActivePage(this.controller.activePage);
  }

  update(snapshot: AvionicsSnapshot): void {
    const page = snapshot.activePage;
    if (page === 'FLIGHT') {
      this.fdSpeedEl.textContent = `${Math.round(snapshot.flight.airspeedKt)} KT`;
      this.fdAltEl.textContent = `${Math.round(snapshot.flight.altitudeFt).toLocaleString('en-US')} FT`;
      this.fdHdgEl.textContent = `${String(Math.round(snapshot.flight.headingDeg) % 360).padStart(3, '0')}°`;
      this.fdVsiEl.textContent = `${Math.round(snapshot.flight.verticalSpeedFpm)}`;
      const cue = snapshot.flight.flightDirector;
      this.fdTargetEl.textContent = snapshot.navigation.activeWaypoint?.label ?? 'NAV';
      this.fdCueBankEl.textContent = cue
        ? `${cue.bankCueDeg >= 0 ? '+' : ''}${cue.bankCueDeg.toFixed(1)}°`
        : '--°';
      this.fdCuePitchEl.textContent = cue
        ? `${cue.pitchCueDeg >= 0 ? '+' : ''}${cue.pitchCueDeg.toFixed(1)}°`
        : '--°';
    } else if (page === 'NAVIGATION') {
      this.navDisplay.update(snapshot.navigation);
    } else if (page === 'ENGINE') {
      this.engineDisplay.update(snapshot.engine, snapshot.warnings);
    } else if (page === 'STATUS') {
      this.statusDisplay.update(snapshot.status, snapshot.warnings);
    }
  }

  setVisible(visible: boolean): void {
    this.root.hidden = !visible;
  }

  dispose(): void {
    this.unsubscribe();
    this.root.remove();
  }

  private applyActivePage(page: MfdPage): void {
    this.flightPage.hidden = page !== 'FLIGHT';
    this.navDisplay.root.hidden = page !== 'NAVIGATION';
    this.engineDisplay.root.hidden = page !== 'ENGINE';
    this.radarSlot.hidden = page !== 'RADAR';
    this.statusDisplay.root.hidden = page !== 'STATUS';

    for (const [id, btn] of this.tabButtons.entries()) {
      btn.classList.toggle('is-active', id === page);
    }
  }
}
