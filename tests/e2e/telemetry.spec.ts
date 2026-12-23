import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { test, expect } from '@playwright/test';
import '../../src/core/qaTelemetry';

function assertFiniteNumber(value: unknown, label: string): void {
  expect(typeof value, `${label} should be a number`).toBe('number');
  expect(Number.isFinite(value as number), `${label} should be finite`).toBe(
    true,
  );
}

async function runCommand(
  command: string,
  args: string[],
  cwd: string,
): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    const child = spawn(command, args, {
      cwd,
      shell: true,
      stdio: 'pipe',
    });
    let stderr = '';
    child.stderr.on('data', (chunk) => {
      stderr += chunk.toString();
    });
    child.on('exit', (code) => {
      if (code === 0) resolve();
      else reject(new Error(`${command} ${args.join(' ')} exited ${code}: ${stderr}`));
    });
  });
}

async function waitForHttpReady(url: string, timeoutMs = 15_000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      // Server not listening yet
    }
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error(`Timed out waiting for ${url}`);
}

test.describe('FLYBY QA Phase 2A — Read-only Telemetry Interface', () => {
  test('1 & 2. QA interface exists in dev mode and exposes finite telemetry values', async ({
    page,
  }) => {
    await page.goto('/');

    // Wait for a few animation frames so physicsSteps > 0
    await page.evaluate(
      () =>
        new Promise<void>((resolve) => {
          let frames = 0;
          const step = () => {
            frames++;
            if (frames >= 3) resolve();
            else requestAnimationFrame(step);
          };
          requestAnimationFrame(step);
        }),
    );

    const hasInterface = await page.evaluate(
      () =>
        typeof window.__FLYBY_QA__ === 'object' &&
        window.__FLYBY_QA__ !== null &&
        typeof window.__FLYBY_QA__.getTelemetry === 'function',
    );
    expect(hasInterface).toBe(true);

    const snapshot = await page.evaluate(() =>
      window.__FLYBY_QA__!.getTelemetry(),
    );

    assertFiniteNumber(snapshot.position.x, 'position.x');
    assertFiniteNumber(snapshot.position.y, 'position.y');
    assertFiniteNumber(snapshot.position.z, 'position.z');
    assertFiniteNumber(snapshot.velocity.x, 'velocity.x');
    assertFiniteNumber(snapshot.velocity.y, 'velocity.y');
    assertFiniteNumber(snapshot.velocity.z, 'velocity.z');
    assertFiniteNumber(snapshot.orientation.x, 'orientation.x');
    assertFiniteNumber(snapshot.orientation.y, 'orientation.y');
    assertFiniteNumber(snapshot.orientation.z, 'orientation.z');
    assertFiniteNumber(snapshot.orientation.w, 'orientation.w');
    assertFiniteNumber(snapshot.angularVelocity.x, 'angularVelocity.x');
    assertFiniteNumber(snapshot.angularVelocity.y, 'angularVelocity.y');
    assertFiniteNumber(snapshot.angularVelocity.z, 'angularVelocity.z');
    assertFiniteNumber(snapshot.airspeed, 'airspeed');
    assertFiniteNumber(snapshot.mach, 'mach');
    assertFiniteNumber(snapshot.speedOfSoundMps, 'speedOfSoundMps');
    assertFiniteNumber(snapshot.groundSpeed, 'groundSpeed');
    assertFiniteNumber(snapshot.forwardGroundSpeed, 'forwardGroundSpeed');
    assertFiniteNumber(snapshot.altitude, 'altitude');
    assertFiniteNumber(snapshot.altitudeAGL, 'altitudeAGL');
    assertFiniteNumber(snapshot.throttle, 'throttle');
    assertFiniteNumber(snapshot.physicsSteps, 'physicsSteps');
    assertFiniteNumber(snapshot.simulationTime, 'simulationTime');
    expect(typeof snapshot.grounded).toBe('boolean');
    expect(typeof snapshot.onRunway).toBe('boolean');
  });

  test('3. Position and telemetry values update as simulation progresses', async ({
    page,
  }) => {
    await page.goto('/');
    await page.locator('[data-menu-action="play"]').click();
    const canvas = page.locator('#app canvas');
    await expect(canvas).toBeVisible();
    const box = await canvas.boundingBox();
    expect(box).not.toBeNull();
    await page.mouse.click(box!.x + box!.width / 2, box!.y + box!.height / 2);

    const initial = await page.evaluate(() =>
      window.__FLYBY_QA__!.getTelemetry(),
    );

    await page.keyboard.down('ShiftLeft');
    await page.waitForFunction(() => {
      const t = window.__FLYBY_QA__?.getTelemetry();
      return Boolean(t && t.throttle > 0.05 && Math.abs(t.position.z - 340) > 0.05);
    });
    await page.keyboard.up('ShiftLeft');

    const later = await page.evaluate(() =>
      window.__FLYBY_QA__!.getTelemetry(),
    );

    expect(later.physicsSteps).toBeGreaterThan(initial.physicsSteps);
    expect(later.simulationTime).toBeGreaterThan(initial.simulationTime);
    expect(later.throttle).toBeGreaterThan(initial.throttle);
    expect(later.position.z).not.toBe(initial.position.z);
  });

  test('4. Returned snapshots do not allow mutation of internal state', async ({
    page,
  }) => {
    await page.goto('/');

    const result = await page.evaluate(() => {
      'use strict';
      const snap = window.__FLYBY_QA__!.getTelemetry();
      const topFrozen = Object.isFrozen(snap);
      const posFrozen = Object.isFrozen(snap.position);
      const beforeX = snap.position.x;
      const beforeThrottle = snap.throttle;

      let threwOnMutate = false;
      try {
        (snap.position as { x: number }).x = 99999;
        (snap as { throttle: number }).throttle = 0.99;
      } catch {
        threwOnMutate = true;
      }

      const next = window.__FLYBY_QA__!.getTelemetry();
      return {
        topFrozen,
        posFrozen,
        threwOnMutate,
        beforeX,
        afterX: next.position.x,
        beforeThrottle,
        afterThrottle: next.throttle,
        sameReference: snap === next || snap.position === next.position,
      };
    });

    expect(result.topFrozen).toBe(true);
    expect(result.posFrozen).toBe(true);
    expect(result.threwOnMutate).toBe(true);
    expect(result.sameReference).toBe(false);
    expect(result.afterX).toBe(result.beforeX);
    expect(result.afterThrottle).toBe(result.beforeThrottle);
  });

  test('5. QA interface does not appear in the production build', async ({
    page,
  }) => {
    const projectRoot = process.cwd();
    await runCommand('npx', ['vite', 'build'], projectRoot);

    const distAssetsDir = path.join(projectRoot, 'dist', 'assets');
    const jsFiles = fs
      .readdirSync(distAssetsDir)
      .filter((name) => name.endsWith('.js'));
    expect(jsFiles.length).toBeGreaterThan(0);

    for (const file of jsFiles) {
      const content = fs.readFileSync(path.join(distAssetsDir, file), 'utf8');
      expect(content).not.toContain('__FLYBY_QA__');
    }

    const preview = spawn(
      'npx',
      ['vite', 'preview', '--host', '127.0.0.1', '--port', '4173', '--strictPort'],
      { cwd: projectRoot, shell: true, stdio: 'pipe' },
    );

    try {
      await waitForHttpReady('http://127.0.0.1:4173/');
      await page.goto('http://127.0.0.1:4173/');
      await expect(page.locator('#app canvas')).toBeVisible();

      const qaDefined = await page.evaluate(
        () => typeof window.__FLYBY_QA__ !== 'undefined',
      );
      expect(qaDefined).toBe(false);
    } finally {
      if (process.platform === 'win32' && preview.pid) {
        await runCommand('taskkill', ['/pid', String(preview.pid), '/T', '/F'], projectRoot).catch(() => {});
      } else {
        preview.kill();
      }
    }
  });
});
