import type { QaTelemetrySnapshot } from '../core/qaTelemetry';
import {
  METERS_PER_SECOND_TO_FEET_PER_MINUTE,
  METERS_PER_SECOND_TO_KNOTS,
  METERS_TO_FEET,
} from '../ui/hudModel';

export interface FlightSample {
  readonly timeS: number;
  readonly altitudeFt: number;
  readonly airspeedKt: number;
  readonly verticalSpeedFpm: number;
}

export const DEFAULT_SAMPLE_INTERVAL_S = 0.5;
export const DEFAULT_MAX_SAMPLES = 600;

/**
 * Bounded 2 Hz ring-buffer telemetry recorder active during mission sorties.
 * Captures real telemetry only; non-finite inputs are safely ignored.
 */
export class FlightRecorder {
  private readonly sampleIntervalS: number;
  private readonly maxSamples: number;
  private readonly buffer: (FlightSample | undefined)[];
  private writeIndex = 0;
  private count = 0;
  private elapsedTimeS = 0;
  private accumulatorS = 0;
  private hasInitialSample = false;

  constructor(
    sampleIntervalS = DEFAULT_SAMPLE_INTERVAL_S,
    maxSamples = DEFAULT_MAX_SAMPLES,
  ) {
    this.sampleIntervalS =
      Number.isFinite(sampleIntervalS) && sampleIntervalS > 0
        ? sampleIntervalS
        : DEFAULT_SAMPLE_INTERVAL_S;
    this.maxSamples =
      Number.isFinite(maxSamples) && maxSamples >= 1
        ? Math.floor(maxSamples)
        : DEFAULT_MAX_SAMPLES;
    this.buffer = new Array<FlightSample | undefined>(this.maxSamples);
  }

  reset(): void {
    this.buffer.fill(undefined);
    this.writeIndex = 0;
    this.count = 0;
    this.elapsedTimeS = 0;
    this.accumulatorS = 0;
    this.hasInitialSample = false;
  }

  record(
    dtSeconds: number,
    telemetry: Pick<QaTelemetrySnapshot, 'altitude' | 'airspeed' | 'velocity'>,
  ): void {
    if (!Number.isFinite(dtSeconds) || dtSeconds < 0) return;

    const altM = telemetry.altitude;
    const airspeedMps = telemetry.airspeed;
    const vyMps = telemetry.velocity?.y;
    if (
      !Number.isFinite(altM) ||
      !Number.isFinite(airspeedMps) ||
      !Number.isFinite(vyMps)
    ) {
      return;
    }

    this.elapsedTimeS += dtSeconds;

    if (!this.hasInitialSample) {
      this.hasInitialSample = true;
      this.pushSample(altM, airspeedMps, vyMps);
      this.accumulatorS = dtSeconds;
      return;
    }

    this.accumulatorS += dtSeconds;
    if (this.accumulatorS + 1e-9 < this.sampleIntervalS) {
      return;
    }

    while (this.accumulatorS + 1e-9 >= this.sampleIntervalS) {
      this.accumulatorS = Math.max(0, this.accumulatorS - this.sampleIntervalS);
    }
    this.pushSample(altM, airspeedMps, vyMps);
  }

  getSamples(): readonly FlightSample[] {
    if (this.count === 0) return [];
    const out: FlightSample[] = [];
    const startIndex =
      this.count < this.maxSamples ? 0 : this.writeIndex;
    for (let i = 0; i < this.count; i += 1) {
      const idx = (startIndex + i) % this.maxSamples;
      const sample = this.buffer[idx];
      if (sample) out.push(sample);
    }
    return out;
  }

  private pushSample(
    altM: number,
    airspeedMps: number,
    vyMps: number,
  ): void {
    const sample: FlightSample = Object.freeze({
      timeS: Number(this.elapsedTimeS.toFixed(2)),
      altitudeFt: altM * METERS_TO_FEET,
      airspeedKt: airspeedMps * METERS_PER_SECOND_TO_KNOTS,
      verticalSpeedFpm: vyMps * METERS_PER_SECOND_TO_FEET_PER_MINUTE,
    });
    this.buffer[this.writeIndex] = sample;
    this.writeIndex = (this.writeIndex + 1) % this.maxSamples;
    if (this.count < this.maxSamples) {
      this.count += 1;
    }
  }
}

export function renderDebriefTelemetryChartSvg(
  samples: readonly FlightSample[],
): string {
  if (samples.length < 2) {
    return `
      <div class="debrief-chart-empty" data-debrief-chart-empty>
        Telemetry profile unavailable — fewer than 2 samples recorded during sortie.
      </div>
    `;
  }

  const width = 560;
  const height = 186;
  const padLeft = 52;
  const padRight = 52;
  const padTop = 22;
  const padBottom = 30;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const firstTime = samples[0].timeS;
  const lastTime = samples[samples.length - 1].timeS;
  const timeSpan = Math.max(0.5, lastTime - firstTime);

  let minAlt = Infinity;
  let maxAlt = -Infinity;
  let minSpd = Infinity;
  let maxSpd = -Infinity;

  for (const s of samples) {
    if (s.altitudeFt < minAlt) minAlt = s.altitudeFt;
    if (s.altitudeFt > maxAlt) maxAlt = s.altitudeFt;
    if (s.airspeedKt < minSpd) minSpd = s.airspeedKt;
    if (s.airspeedKt > maxSpd) maxSpd = s.airspeedKt;
  }

  const altMin = Math.floor(Math.min(0, minAlt) / 100) * 100;
  const altMax = Math.max(altMin + 200, Math.ceil((maxAlt * 1.08) / 100) * 100);
  const altSpan = altMax - altMin;

  const spdMin = 0;
  const spdMax = Math.max(60, Math.ceil((maxSpd * 1.1) / 20) * 20);
  const spdSpan = spdMax - spdMin;

  const altPoints: string[] = [];
  const spdPoints: string[] = [];

  for (const s of samples) {
    const x = padLeft + ((s.timeS - firstTime) / timeSpan) * plotW;
    const altY = padTop + (1 - (s.altitudeFt - altMin) / altSpan) * plotH;
    const spdY = padTop + (1 - (s.airspeedKt - spdMin) / spdSpan) * plotH;
    altPoints.push(`${x.toFixed(1)},${altY.toFixed(1)}`);
    spdPoints.push(`${x.toFixed(1)},${spdY.toFixed(1)}`);
  }

  const midTime = Math.round((firstTime + lastTime) * 0.5);
  const altAreaPoints = [
    `${padLeft.toFixed(1)},${(padTop + plotH).toFixed(1)}`,
    ...altPoints,
    `${(padLeft + plotW).toFixed(1)},${(padTop + plotH).toFixed(1)}`,
  ].join(' ');

  return `
    <div class="debrief-chart-wrap" data-debrief-chart>
      <div class="debrief-chart-head">
        <span>FLIGHT PROFILE (${samples.length} SAMPLES)</span>
        <div class="debrief-chart-legend">
          <span class="legend-alt"><i></i>ALT (FT)</span>
          <span class="legend-spd"><i></i>AIRSPEED (KT)</span>
        </div>
      </div>
      <svg class="debrief-chart-svg" viewBox="0 0 ${width} ${height}" role="img" aria-label="Altitude and airspeed over mission time">
        <line x1="${padLeft}" y1="${padTop}" x2="${padLeft + plotW}" y2="${padTop}" class="chart-grid" />
        <line x1="${padLeft}" y1="${padTop + plotH * 0.5}" x2="${padLeft + plotW}" y2="${padTop + plotH * 0.5}" class="chart-grid" />
        <line x1="${padLeft}" y1="${padTop + plotH}" x2="${padLeft + plotW}" y2="${padTop + plotH}" class="chart-axis" />
        <polygon points="${altAreaPoints}" class="chart-alt-area" />
        <polyline points="${altPoints.join(' ')}" class="chart-alt-line" />
        <polyline points="${spdPoints.join(' ')}" class="chart-spd-line" />
        <text x="${padLeft - 6}" y="${padTop + 4}" text-anchor="end" class="chart-label-alt">${Math.round(altMax)}</text>
        <text x="${padLeft - 6}" y="${padTop + plotH + 3}" text-anchor="end" class="chart-label-alt">${Math.round(altMin)}</text>
        <text x="${padLeft + plotW + 6}" y="${padTop + 4}" text-anchor="start" class="chart-label-spd">${Math.round(spdMax)}KT</text>
        <text x="${padLeft + plotW + 6}" y="${padTop + plotH + 3}" text-anchor="start" class="chart-label-spd">${Math.round(spdMin)}KT</text>
        <text x="${padLeft}" y="${height - 8}" text-anchor="start" class="chart-label-time">${Math.round(firstTime)}s</text>
        <text x="${padLeft + plotW * 0.5}" y="${height - 8}" text-anchor="middle" class="chart-label-time">${midTime}s</text>
        <text x="${padLeft + plotW}" y="${height - 8}" text-anchor="end" class="chart-label-time">${Math.round(lastTime)}s</text>
      </svg>
    </div>
  `;
}
