import { test, expect } from '@playwright/test';
import '../../src/core/qaTelemetry';

test.describe('Phase 1 — Radar, Stealth & Regional Traffic E2E', () => {
  test('renders radar display, toggles stealth mode (G), range (R), and orientation (H) without errors', async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.goto('/');

    await page.locator('[data-menu-action="play"]').click();

    const radar = page.locator('.flyby-radar');
    const stealthPill = page.locator('[data-el="stealth-pill"]');
    await expect(radar).toBeVisible();
    await expect(stealthPill).toBeVisible();

    // Wait a couple of animation frames
    await page.evaluate(
      () =>
        new Promise<void>((resolve) => {
          requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
        }),
    );

    // Check dev-only QA state reports live independent AI traffic
    const trafficCount = await page.evaluate(
      () => window.__FLYBY_QA__?.getTrafficCount?.() ?? 0,
    );
    expect(trafficCount).toBeGreaterThanOrEqual(6);

    // Initial stealth mode is NORMAL
    await expect(stealthPill.locator('[data-value="stealth-mode"]')).toHaveText('NORMAL');

    // Toggle stealth mode with G
    await page.keyboard.press('KeyG');
    await page.waitForFunction(
      () => window.__FLYBY_QA__?.getStealth?.().mode === 'STEALTH',
    );
    await expect(stealthPill.locator('[data-value="stealth-mode"]')).toHaveText('STEALTH');
    await expect(radar).toHaveClass(/is-stealth/);

    // Cycle radar range with R (default 5 NM -> 10 NM)
    await expect(radar.locator('[data-radar-range]')).toHaveText('5 NM');
    await page.keyboard.press('KeyR');
    await expect(radar.locator('[data-radar-range]')).toHaveText('10 NM');

    // Toggle radar orientation mode with H (default HDG -> N ↑)
    const modeBtn = radar.locator('[data-radar-action="mode"]');
    await expect(modeBtn).toHaveText('HDG');
    await page.keyboard.press('KeyH');
    await expect(modeBtn).toHaveText('N ↑');

    // Toggle stealth back off
    await page.keyboard.press('KeyG');
    await page.waitForFunction(
      () => window.__FLYBY_QA__?.getStealth?.().mode === 'NORMAL',
    );
    await expect(stealthPill.locator('[data-value="stealth-mode"]')).toHaveText('NORMAL');

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });
});
