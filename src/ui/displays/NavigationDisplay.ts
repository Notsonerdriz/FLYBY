import { METERS_PER_NM } from '../../radar/RadarModel';
import type { NavigationDisplaySnapshot } from '../../avionics/DisplayState';

const SVG_NS = 'http://www.w3.org/2000/svg';
const MAP_CENTER = 100;
const MAP_RADIUS = 80;
const DEFAULT_MAP_RANGE_NM = 8;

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

function formatEta(seconds: number | null): string {
  if (seconds === null || !Number.isFinite(seconds)) return '--:--';
  const total = Math.max(0, Math.round(seconds));
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export class NavigationDisplay {
  readonly root: HTMLElement;
  private readonly routeLine: SVGPolylineElement;
  private readonly waypointsGroup: SVGGElement;
  private readonly contactsGroup: SVGGElement;
  private readonly wpNodes: Array<{ group: SVGGElement; marker: SVGCircleElement; label: SVGTextElement }> = [];
  private readonly contactPool = new Map<string, SVGCircleElement>();
  private readonly wpNameEl: HTMLElement;
  private readonly brgEl: HTMLElement;
  private readonly distEl: HTMLElement;
  private readonly etaEl: HTMLElement;
  private readonly altEl: HTMLElement;

  constructor(onCycleWaypoint: () => void) {
    this.root = document.createElement('div');
    this.root.className = 'mfd-page mfd-nav-page';
    this.root.innerHTML = `
      <div class="mfd-nav-head">
        <strong data-nav="wp-name">--</strong>
        <button type="button" class="mfd-mini-btn" data-nav-action="next-wp" title="Next waypoint (N)">NEXT WP</button>
      </div>
      <svg class="mfd-nav-svg" viewBox="0 0 200 176" aria-hidden="true">
        <circle cx="100" cy="88" r="78" class="mfd-nav-ring" />
        <circle cx="100" cy="88" r="39" class="mfd-nav-ring" />
        <polyline data-nav-route class="mfd-nav-route" points="" />
        <g data-nav-contacts></g>
        <g data-nav-waypoints></g>
        <polygon points="100,81 95,93 100,90 105,93" class="mfd-nav-player" />
      </svg>
      <div class="mfd-nav-stats">
        <div><span>BRG</span><b data-nav="brg">---°</b></div>
        <div><span>DIST</span><b data-nav="dist">-- NM</b></div>
        <div><span>ETA</span><b data-nav="eta">--:--</b></div>
        <div><span>TGT</span><b data-nav="alt">---- FT</b></div>
      </div>
    `;

    this.routeLine = this.root.querySelector('[data-nav-route]')!;
    this.waypointsGroup = this.root.querySelector('[data-nav-waypoints]')!;
    this.contactsGroup = this.root.querySelector('[data-nav-contacts]')!;
    this.wpNameEl = this.root.querySelector('[data-nav="wp-name"]')!;
    this.brgEl = this.root.querySelector('[data-nav="brg"]')!;
    this.distEl = this.root.querySelector('[data-nav="dist"]')!;
    this.etaEl = this.root.querySelector('[data-nav="eta"]')!;
    this.altEl = this.root.querySelector('[data-nav="alt"]')!;

    this.root
      .querySelector('[data-nav-action="next-wp"]')
      ?.addEventListener('click', onCycleWaypoint);
  }

  update(nav: NavigationDisplaySnapshot): void {
    const wp = nav.activeWaypoint;
    this.wpNameEl.textContent = wp ? `WP ${wp.label}` : 'NO ROUTE';
    this.brgEl.textContent =
      nav.bearingToWaypointDeg !== null
        ? `${String(Math.round(nav.bearingToWaypointDeg) % 360).padStart(3, '0')}°`
        : '---°';
    this.distEl.textContent =
      nav.distanceToWaypointNm !== null
        ? `${nav.distanceToWaypointNm.toFixed(1)} NM`
        : '-- NM';
    this.etaEl.textContent = formatEta(nav.etaSeconds);
    this.altEl.textContent = wp ? `${wp.targetAltitudeFt.toLocaleString('en-US')} FT` : '---- FT';

    // Ensure pooled waypoint markers match route length
    while (this.wpNodes.length < nav.route.length) {
      const group = createSvg('g', { class: 'mfd-nav-wp' });
      const marker = createSvg('circle', { r: 3.2, class: 'mfd-nav-wp-dot' });
      const label = createSvg('text', { x: 6, y: 2, class: 'mfd-nav-wp-label' });
      group.appendChild(marker);
      group.appendChild(label);
      this.waypointsGroup.appendChild(group);
      this.wpNodes.push({ group, marker, label });
    }

    const hdgRad = (nav.playerHeadingDeg * Math.PI) / 180;
    const cosH = Math.cos(hdgRad);
    const sinH = Math.sin(hdgRad);
    const mapRangeM = DEFAULT_MAP_RANGE_NM * METERS_PER_NM;
    const points: string[] = [];

    for (let i = 0; i < this.wpNodes.length; i += 1) {
      const node = this.wpNodes[i];
      const item = nav.route[i];
      if (!item) {
        node.group.style.display = 'none';
        continue;
      }

      const dx = item.x - nav.playerX;
      const dz = item.z - nav.playerZ;
      // Rotate into player HDG-UP screen frame (+Y down, forward = -Z -> -Y)
      const relX = dx * cosH + dz * sinH;
      const relZ = -dx * sinH + dz * cosH;
      const sx = MAP_CENTER + (relX / mapRangeM) * MAP_RADIUS;
      const sy = 88 + (relZ / mapRangeM) * (MAP_RADIUS - 6);

      points.push(`${sx.toFixed(1)},${sy.toFixed(1)}`);
      node.group.style.display = '';
      node.group.setAttribute('transform', `translate(${sx.toFixed(1)}, ${sy.toFixed(1)})`);
      node.group.classList.toggle('is-active', i === nav.activeWaypointIndex);
      node.label.textContent = item.label;
    }

    this.routeLine.setAttribute('points', points.join(' '));

    // Reuse detected radar contacts directly (zero duplicated radar/traffic logic).
    const activeIds = new Set<string>();
    const contacts = nav.radarFrame?.contacts ?? [];
    for (const c of contacts) {
      if (!c.detected) continue;
      activeIds.add(c.id);
      let dot = this.contactPool.get(c.id);
      if (!dot) {
        dot = createSvg('circle', { r: 2.6, class: 'mfd-nav-contact' });
        this.contactPool.set(c.id, dot);
        this.contactsGroup.appendChild(dot);
      }
      const scale = (nav.radarFrame?.rangeNm ?? DEFAULT_MAP_RANGE_NM) / DEFAULT_MAP_RANGE_NM;
      const cx = MAP_CENTER + c.screenX * scale * MAP_RADIUS;
      const cy = 88 + c.screenY * scale * (MAP_RADIUS - 6);
      dot.setAttribute('cx', cx.toFixed(1));
      dot.setAttribute('cy', cy.toFixed(1));
      dot.style.display = '';
    }
    for (const [id, dot] of this.contactPool.entries()) {
      if (!activeIds.has(id)) dot.style.display = 'none';
    }
  }
}
