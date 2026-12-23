import { describe, expect, it } from 'vitest';
import {
  FlightRecorder,
  renderDebriefTelemetryChartSvg,
} from './FlightRecorder';

function makeTelemetry(altM: number, airspeedMps: number, vyMps = 0) {
  return {
    altitude: altM,
    airspeed: airspeedMps,
    velocity: { x: 0, y: vyMps, z: -airspeedMps },
  };
}

describe('FlightRecorder', () => {
  it('samples at 2 Hz cadence starting at initial tick', () => {
    const recorder = new FlightRecorder(0.5, 10);
    recorder.record(0, makeTelemetry(100, 100, 5));
    expect(recorder.getSamples()).toHaveLength(1);

    recorder.record(0.25, makeTelemetry(110, 105, 5));
    expect(recorder.getSamples()).toHaveLength(1);

    recorder.record(0.25, makeTelemetry(120, 110, 6));
    const samples = recorder.getSamples();
    expect(samples).toHaveLength(2);
    expect(samples[0].timeS).toBe(0);
    expect(samples[1].timeS).toBe(0.5);
    expect(samples[1].altitudeFt).toBeCloseTo(120 * 3.280839895, 2);
    expect(samples[1].airspeedKt).toBeCloseTo(110 * 1.943844492, 2);
    expect(samples[1].verticalSpeedFpm).toBeCloseTo(6 * 196.8503937, 1);
  });

  it('caps stored samples using a ring buffer in chronological order', () => {
    const recorder = new FlightRecorder(0.5, 4);
    for (let i = 0; i < 7; i += 1) {
      recorder.record(0.5, makeTelemetry(100 + i * 10, 50 + i * 5, i));
    }

    const samples = recorder.getSamples();
    expect(samples).toHaveLength(4);
    expect(samples.map((s) => s.timeS)).toEqual([2, 2.5, 3, 3.5]);
    expect(samples[0].altitudeFt).toBeCloseTo(130 * 3.280839895, 2);
    expect(samples[3].altitudeFt).toBeCloseTo(160 * 3.280839895, 2);
  });

  it('resets buffer and clock cleanly', () => {
    const recorder = new FlightRecorder(0.5, 10);
    recorder.record(0, makeTelemetry(50, 80, 0));
    recorder.record(0.5, makeTelemetry(90, 95, 2));
    expect(recorder.getSamples()).toHaveLength(2);

    recorder.reset();
    expect(recorder.getSamples()).toHaveLength(0);

    recorder.record(0, makeTelemetry(15, 0, 0));
    const samples = recorder.getSamples();
    expect(samples).toHaveLength(1);
    expect(samples[0].timeS).toBe(0);
  });

  it('ignores negative dt and non-finite telemetry values', () => {
    const recorder = new FlightRecorder(0.5, 10);
    recorder.record(0, makeTelemetry(100, 100, 0));
    recorder.record(-0.2, makeTelemetry(150, 120, 0));
    recorder.record(Number.NaN, makeTelemetry(150, 120, 0));
    recorder.record(0.5, makeTelemetry(Number.NaN, 120, 0));
    recorder.record(0.5, makeTelemetry(150, Number.POSITIVE_INFINITY, 0));
    recorder.record(0.5, makeTelemetry(150, 120, Number.NaN));

    expect(recorder.getSamples()).toHaveLength(1);

    recorder.record(0.5, makeTelemetry(200, 140, 10));
    expect(recorder.getSamples()).toHaveLength(2);
    expect(recorder.getSamples()[1].timeS).toBe(0.5);
  });

  it('renders empty state when < 2 samples and dual-trace SVG otherwise', () => {
    const emptyMarkup = renderDebriefTelemetryChartSvg([]);
    expect(emptyMarkup).toContain('data-debrief-chart-empty');
    expect(emptyMarkup).not.toContain('<svg');

    const singleMarkup = renderDebriefTelemetryChartSvg([
      { timeS: 0, altitudeFt: 50, airspeedKt: 0, verticalSpeedFpm: 0 },
    ]);
    expect(singleMarkup).toContain('data-debrief-chart-empty');

    const chartMarkup = renderDebriefTelemetryChartSvg([
      { timeS: 0, altitudeFt: 48, airspeedKt: 0, verticalSpeedFpm: 0 },
      { timeS: 5, altitudeFt: 650, airspeedKt: 210, verticalSpeedFpm: 2400 },
      { timeS: 10, altitudeFt: 1400, airspeedKt: 320, verticalSpeedFpm: 1800 },
    ]);
    expect(chartMarkup).toContain('data-debrief-chart');
    expect(chartMarkup).toContain('class="debrief-chart-svg"');
    expect(chartMarkup).toContain('class="chart-alt-line"');
    expect(chartMarkup).toContain('class="chart-spd-line"');
  });
});
