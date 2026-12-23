import {
  RADAR_RANGE_OPTIONS_NM,
  type RadarFrame,
  type RadarOrientationMode,
  type RadarRangeNm,
  type RadarSignalState,
} from '../radar/RadarModel';
import {
  projectSurfaceBeacons,
  type ProjectedSurfaceBeacon,
} from '../radar/SurfaceBeacons';

const SVG_NS = 'http://www.w3.org/2000/svg';
const SCOPE_RADIUS = 84;
const CENTER = 100;
const RADAR_UI_INTERVAL_MS = 80;

function createSvg<K extends keyof SVGElementTagNameMap>(
  tag: K,
  attrs: Record<string, string | number>,
): SVGElementTagNameMap[K] {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    el.setAttribute(k, String(v));
  }
  return el;
}

function formatAltDelta(deltaFt: number): string {
  const thousands = deltaFt / 1000;
  const sign = deltaFt >= 0 ? '+' : '';
  return `${sign}${thousands.toFixed(1)}k`;
}

interface PooledContactNode {
  group: SVGGElement;
  blip: SVGElement;
  label: SVGTextElement;
  alt: SVGTextElement;
  state: RadarSignalState;
}

interface PooledBeaconNode {
  group: SVGGElement;
  icon: SVGElement;
  label: SVGTextElement;
  inScope: boolean;
}

export class RadarHud {
  private readonly root: HTMLElement;
  private readonly contactsGroup: SVGGElement;
  private readonly beaconsGroup: SVGGElement;
  private readonly bearingLine: SVGLineElement;
  private readonly stealthRing: SVGCircleElement;
  private readonly cardinalsGroup: SVGGElement;
  private readonly cardinalLabels = new Map<string, SVGTextElement>();
  private readonly contactPool = new Map<string, PooledContactNode>();
  private readonly beaconPool = new Map<string, PooledBeaconNode>();
  private readonly lastStates = new Map<string, RadarSignalState>();
  private readonly playerChevron: SVGPolygonElement;
  private readonly rangeLabel: HTMLElement;
  private readonly modeBtn: HTMLButtonElement;
  private readonly debugBtn: HTMLButtonElement;
  private readonly countEl: HTMLElement;
  private readonly stealthTag: HTMLElement;

  private rangeIndex = 1; // Default 5 NM
  private orientationMode: RadarOrientationMode = 'HDG_UP';
  private showDebugContacts = false;
  private lastRenderTimeMs = 0;

  constructor(container: HTMLElement) {
    this.root = document.createElement('section');
    this.root.className = 'flyby-radar';
    this.root.setAttribute('aria-label', 'Tactical radar display');
    this.root.innerHTML = `
      <div class="radar-head">
        <span class="radar-title">RADAR <small data-radar-stealth>NORM</small></span>
        <span class="radar-count" data-radar-count>0</span>
      </div>
      <div class="radar-scope-wrap">
        <svg class="radar-scope-svg" viewBox="0 0 200 200" aria-hidden="true">
          <defs>
            <radialGradient id="flyby-radar-bg" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stop-color="rgba(16, 44, 58, 0.94)" />
              <stop offset="100%" stop-color="rgba(6, 16, 24, 0.96)" />
            </radialGradient>
            <clipPath id="flyby-radar-clip">
              <circle cx="100" cy="100" r="85" />
            </clipPath>
          </defs>
          <circle cx="100" cy="100" r="86" fill="url(#flyby-radar-bg)" class="radar-outer-ring" />
          <circle cx="100" cy="100" r="56" class="radar-ring" />
          <circle cx="100" cy="100" r="28" class="radar-ring" />
          <circle data-radar-stealth-ring cx="100" cy="100" r="84" class="radar-stealth-ring" />
          <line x1="16" y1="100" x2="184" y2="100" class="radar-crosshair" />
          <line x1="100" y1="16" x2="100" y2="184" class="radar-crosshair" />
          <line data-radar-bearing x1="100" y1="100" x2="100" y2="100" class="radar-bearing-line" style="display:none" />
          <g data-radar-cardinals></g>
          <g data-radar-beacons></g>
          <g data-radar-contacts clip-path="url(#flyby-radar-clip)"></g>
          <polygon data-radar-player points="100,93 95,105 100,102 105,105" class="radar-player-icon" />
        </svg>
        <div class="radar-range-badge" data-radar-range>5 NM</div>
      </div>
      <div class="radar-controls">
        <button type="button" data-radar-action="range-down" title="Decrease range">−</button>
        <button type="button" data-radar-action="range-up" title="Increase range">+</button>
        <button type="button" data-radar-action="mode" title="Toggle heading mode (H)">HDG</button>
        <button type="button" data-radar-action="debug" title="Debug: show undetected contacts">DBG</button>
      </div>
    `;

    container.appendChild(this.root);

    this.contactsGroup = this.root.querySelector('[data-radar-contacts]')!;
    this.beaconsGroup = this.root.querySelector('[data-radar-beacons]')!;
    this.bearingLine = this.root.querySelector('[data-radar-bearing]')!;
    this.stealthRing = this.root.querySelector('[data-radar-stealth-ring]')!;
    this.cardinalsGroup = this.root.querySelector('[data-radar-cardinals]')!;
    this.playerChevron = this.root.querySelector('[data-radar-player]')!;
    this.rangeLabel = this.root.querySelector('[data-radar-range]')!;
    this.modeBtn = this.root.querySelector('[data-radar-action="mode"]')!;
    this.debugBtn = this.root.querySelector('[data-radar-action="debug"]')!;
    this.countEl = this.root.querySelector('[data-radar-count]')!;
    this.stealthTag = this.root.querySelector('[data-radar-stealth]')!;

    for (const text of ['N', 'E', 'S', 'W']) {
      const el = createSvg('text', {
        x: CENTER,
        y: CENTER,
        'text-anchor': 'middle',
        class: text === 'N' ? 'radar-cardinal radar-cardinal-n' : 'radar-cardinal',
      });
      el.textContent = text;
      this.cardinalsGroup.appendChild(el);
      this.cardinalLabels.set(text, el);
    }

    this.root.addEventListener('click', this.handleClick);
  }

  getElement(): HTMLElement {
    return this.root;
  }

  get currentRangeNm(): RadarRangeNm {
    return RADAR_RANGE_OPTIONS_NM[this.rangeIndex];
  }

  get currentOrientationMode(): RadarOrientationMode {
    return this.orientationMode;
  }

  get previousContactStates(): ReadonlyMap<string, RadarSignalState> {
    return this.lastStates;
  }

  cycleRange(): RadarRangeNm {
    this.rangeIndex = (this.rangeIndex + 1) % RADAR_RANGE_OPTIONS_NM.length;
    this.lastRenderTimeMs = 0;
    return this.currentRangeNm;
  }

  stepRange(direction: -1 | 1): RadarRangeNm {
    this.rangeIndex = Math.max(
      0,
      Math.min(RADAR_RANGE_OPTIONS_NM.length - 1, this.rangeIndex + direction),
    );
    this.lastRenderTimeMs = 0;
    return this.currentRangeNm;
  }

  toggleOrientationMode(): RadarOrientationMode {
    this.orientationMode =
      this.orientationMode === 'HDG_UP' ? 'NORTH_UP' : 'HDG_UP';
    this.modeBtn.textContent =
      this.orientationMode === 'HDG_UP' ? 'HDG' : 'N ↑';
    this.lastRenderTimeMs = 0;
    return this.orientationMode;
  }

  update(
    frame: RadarFrame,
    force = false,
    playerPosition?: { x: number; z: number },
    targetBeaconId?: string | null,
  ): void {
    this.lastStates.clear();
    for (const contact of frame.contacts) {
      this.lastStates.set(contact.id, contact.signalState);
    }

    const stealthChanged =
      this.root.classList.contains('is-stealth') !==
      (frame.playerStealthMode === 'STEALTH');
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (
      !force &&
      !stealthChanged &&
      this.lastRenderTimeMs > 0 &&
      now - this.lastRenderTimeMs < RADAR_UI_INTERVAL_MS
    ) {
      return;
    }
    this.lastRenderTimeMs = now;

    this.rangeLabel.textContent = `${frame.rangeNm} NM`;
    this.countEl.textContent = this.showDebugContacts
      ? `${frame.detectedCount} / ${frame.totalCount}`
      : `${frame.detectedCount} DET`;

    const stealthOn = frame.playerStealthMode === 'STEALTH';
    this.stealthTag.textContent = stealthOn ? 'STLH 68%' : 'NORM';
    this.root.classList.toggle('is-stealth', stealthOn);
    this.stealthRing.setAttribute(
      'r',
      (stealthOn ? SCOPE_RADIUS * 0.68 : SCOPE_RADIUS).toFixed(1),
    );
    this.stealthRing.classList.toggle('is-stealth', stealthOn);

    const chevronRot =
      frame.orientationMode === 'HDG_UP' ? 0 : frame.playerHeadingDeg;
    this.playerChevron.setAttribute(
      'transform',
      `rotate(${chevronRot.toFixed(1)} ${CENTER} ${CENTER})`,
    );

    this.updateCardinals(frame);

    if (playerPosition) {
      const beacons = projectSurfaceBeacons(
        playerPosition.x,
        playerPosition.z,
        frame.playerHeadingDeg,
        frame.rangeNm,
        frame.orientationMode,
        targetBeaconId,
      );
      this.updateBeacons(beacons, frame);
    }

    this.updateContacts(frame);
  }

  dispose(): void {
    this.root.removeEventListener('click', this.handleClick);
    this.contactPool.clear();
    this.beaconPool.clear();
    this.lastStates.clear();
    this.root.remove();
  }

  private updateCardinals(frame: RadarFrame): void {
    const offsetDeg =
      frame.orientationMode === 'HDG_UP' ? -frame.playerHeadingDeg : 0;
    const labels: ReadonlyArray<[string, number]> = [
      ['N', 0],
      ['E', 90],
      ['S', 180],
      ['W', 270],
    ];

    for (const [text, deg] of labels) {
      const el = this.cardinalLabels.get(text);
      if (!el) continue;
      const rad = ((deg + offsetDeg) * Math.PI) / 180;
      const x = CENTER + Math.sin(rad) * (SCOPE_RADIUS + 8);
      const y = CENTER - Math.cos(rad) * (SCOPE_RADIUS + 8) + 3;
      el.setAttribute('x', x.toFixed(1));
      el.setAttribute('y', y.toFixed(1));
    }
  }

  private updateBeacons(
    beacons: readonly ProjectedSurfaceBeacon[],
    frame: RadarFrame,
  ): void {
    let targetLineBeacon: ProjectedSurfaceBeacon | null = null;

    for (const b of beacons) {
      let node = this.beaconPool.get(b.id);
      if (!node || node.inScope !== b.inScope) {
        if (node) this.beaconsGroup.removeChild(node.group);
        node = this.createBeaconNode(b);
        this.beaconPool.set(b.id, node);
        this.beaconsGroup.appendChild(node.group);
      }

      const x = CENTER + (b.inScope ? b.screenX : b.clampedX) * SCOPE_RADIUS;
      const y = CENTER + (b.inScope ? b.screenY : b.clampedY) * SCOPE_RADIUS;
      node.group.setAttribute('transform', `translate(${x.toFixed(1)}, ${y.toFixed(1)})`);
      node.group.classList.toggle('is-target', b.isTarget);
      node.group.classList.toggle('is-carrier', b.kind === 'CARRIER');

      if (b.inScope) {
        const iconRot =
          frame.orientationMode === 'HDG_UP'
            ? b.runwayHeadingDeg - frame.playerHeadingDeg
            : b.runwayHeadingDeg;
        node.icon.setAttribute('transform', `rotate(${iconRot.toFixed(1)})`);
        node.label.textContent = `${b.shortCode}`;
      } else {
        node.icon.removeAttribute('transform');
        node.label.textContent = `${b.shortCode} ${b.rangeNm.toFixed(0)}`;
      }

      if (b.isTarget) targetLineBeacon = b;
    }

    if (targetLineBeacon) {
      const tx =
        CENTER +
        (targetLineBeacon.inScope
          ? targetLineBeacon.screenX
          : targetLineBeacon.clampedX) *
          SCOPE_RADIUS;
      const ty =
        CENTER +
        (targetLineBeacon.inScope
          ? targetLineBeacon.screenY
          : targetLineBeacon.clampedY) *
          SCOPE_RADIUS;
      this.bearingLine.setAttribute('x2', tx.toFixed(1));
      this.bearingLine.setAttribute('y2', ty.toFixed(1));
      this.bearingLine.style.display = '';
    } else {
      this.bearingLine.style.display = 'none';
    }
  }

  private createBeaconNode(b: ProjectedSurfaceBeacon): PooledBeaconNode {
    const group = createSvg('g', {
      class: `radar-beacon ${b.inScope ? 'is-in-scope' : 'is-rim'}`,
    });

    const icon = b.inScope
      ? createSvg('rect', {
          x: -2.4,
          y: -5.2,
          width: 4.8,
          height: 10.4,
          rx: 1,
          class: 'radar-beacon-runway',
        })
      : createSvg('polygon', {
          points: '0,-3.8 3.6,0 0,3.8 -3.6,0',
          class: 'radar-beacon-rim',
        });

    const label = createSvg('text', {
      x: b.inScope ? 6 : 0,
      y: b.inScope ? 2 : -6,
      'text-anchor': b.inScope ? 'start' : 'middle',
      class: 'radar-beacon-label',
    });

    group.appendChild(icon);
    group.appendChild(label);
    return { group, icon, label, inScope: b.inScope };
  }

  private updateContacts(frame: RadarFrame): void {
    const activeIds = new Set<string>();

    for (const contact of frame.contacts) {
      if (!contact.inScope) continue;
      if (contact.signalState === 'UNDETECTED' && !this.showDebugContacts) continue;

      activeIds.add(contact.id);
      let node = this.contactPool.get(contact.id);

      if (!node || node.state !== contact.signalState) {
        if (node) {
          this.contactsGroup.removeChild(node.group);
        }
        node = this.createContactNode(contact.signalState);
        this.contactPool.set(contact.id, node);
        this.contactsGroup.appendChild(node.group);
      }

      const x = CENTER + contact.screenX * SCOPE_RADIUS;
      const y = CENTER + contact.screenY * SCOPE_RADIUS;
      node.group.setAttribute(
        'transform',
        `translate(${x.toFixed(1)}, ${y.toFixed(1)})`,
      );
      node.group.style.display = '';

      if (contact.signalState === 'DETECTED') {
        node.label.textContent = contact.callsign;
        node.alt.textContent = formatAltDelta(contact.altitudeDeltaFt);
      } else if (contact.signalState === 'WEAK') {
        node.label.textContent = `${contact.rangeNm.toFixed(1)}`;
        node.alt.textContent = '';
      } else {
        node.label.textContent = '';
        node.alt.textContent = '';
      }
    }

    for (const [id, node] of this.contactPool.entries()) {
      if (!activeIds.has(id)) {
        node.group.style.display = 'none';
      }
    }
  }

  private createContactNode(state: RadarSignalState): PooledContactNode {
    const group = createSvg('g', {
      class: `radar-contact is-${state.toLowerCase()}`,
    });

    let blip: SVGElement;
    if (state === 'DETECTED') {
      blip = createSvg('circle', { r: 3.4, class: 'radar-blip' });
    } else if (state === 'WEAK') {
      blip = createSvg('polygon', {
        points: '0,-4.2 4.2,0 0,4.2 -4.2,0',
        class: 'radar-blip-weak',
      });
    } else {
      blip = createSvg('circle', { r: 2.6, class: 'radar-blip-undetected' });
    }

    const label = createSvg('text', {
      x: 6,
      y: state === 'DETECTED' ? -3 : 2,
      class: state === 'DETECTED' ? 'radar-blip-label' : 'radar-blip-alt',
    });
    const alt = createSvg('text', {
      x: 6,
      y: 6,
      class: 'radar-blip-alt',
    });

    group.appendChild(blip);
    group.appendChild(label);
    group.appendChild(alt);

    return { group, blip, label, alt, state };
  }

  private handleClick = (event: MouseEvent): void => {
    const btn = (event.target as HTMLElement).closest<HTMLElement>(
      '[data-radar-action]',
    );
    if (!btn) return;
    const action = btn.dataset.radarAction;
    if (action === 'range-down') this.stepRange(-1);
    else if (action === 'range-up') this.stepRange(1);
    else if (action === 'mode') this.toggleOrientationMode();
    else if (action === 'debug') {
      this.showDebugContacts = !this.showDebugContacts;
      this.debugBtn.classList.toggle('is-on', this.showDebugContacts);
      this.lastRenderTimeMs = 0;
    }
  };
}
