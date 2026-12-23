import { test, expect } from '@playwright/test';
import '../../src/core/qaTelemetry';

test.describe('Phase 2D — Advanced Glass Cockpit HUD', () => {
  test('connects all instruments to live telemetry and updates dynamically on input', async ({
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
    const hud = page.locator('.flyby-hud');
    await expect(hud).toBeVisible();

    // Wait a couple of frames so live telemetry populates
    await page.evaluate(
      () =>
        new Promise<void>((resolve) => {
          let frames = 0;
          const step = () => {
            frames++;
            if (frames >= 2) resolve();
            else requestAnimationFrame(step);
          };
          requestAnimationFrame(step);
        }),
    );

    // Check initial glass cockpit readouts match live telemetry
    const initialTelemetry = await page.evaluate(() =>
      window.__FLYBY_QA__!.getTelemetry(),
    );

    await expect(hud.locator('[data-value="state"]')).toHaveText('ON GROUND');
    await expect(hud.locator('[data-value="engine-mode"]')).toHaveText('IDLE');
    await expect(hud.locator('[data-value="ab-status"]')).toHaveText('OFF');
    await expect(hud.locator('[data-value="mach"]')).toHaveText(/^M \d+\.\d{2}$/);
    await expect(hud.locator('[data-value="airspeed"]')).toHaveText(/^\d[\d,]*$/);
    await expect(hud.locator('[data-value="altitude"]')).toHaveText(/^-?\d[\d,]*$/);
    await expect(hud.locator('[data-value="vs"]')).toHaveText(/^[+-]?\d[\d,]*$/);
    await expect(hud.locator('[data-value="fuel"]')).toHaveText(
      String(Math.round(initialTelemetry.fuelPercent)),
    );

    // Engage throttle via keyboard until engine spools into MIL mode and aircraft accelerates.
    // Wait on live telemetry state rather than fixed wall-clock sleep so both GPU and slow software WebGL pass deterministically.
    const box = await page.evaluate(() => {
      const el = document.querySelector('#app canvas');
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { x: r.left, y: r.top, width: r.width, height: r.height };
    });
    expect(box).not.toBeNull();
    await page.mouse.click(box!.x + box!.width / 2, box!.y + box!.height / 2);

    await page.keyboard.down('ShiftLeft');
    await page.waitForFunction(() => {
      const t = window.__FLYBY_QA__?.getTelemetry();
      return Boolean(t && t.engineMode !== 'IDLE' && t.airspeed > 0.05);
    });
    await page.keyboard.up('ShiftLeft');

    // Wait one more animation frame so HUD renders the latest telemetry snapshot
    await page.evaluate(
      () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve())),
    );

    const activeTelemetry = await page.evaluate(() =>
      window.__FLYBY_QA__!.getTelemetry(),
    );

    expect(activeTelemetry.throttle).toBeGreaterThan(0.03);
    expect(activeTelemetry.engineMode).toBe('MIL');
    expect(activeTelemetry.airspeed).toBeGreaterThan(initialTelemetry.airspeed);
    expect(activeTelemetry.fuelKg).toBeLessThan(initialTelemetry.fuelKg);

    await expect(hud.locator('[data-value="engine-mode"]')).toHaveText('MIL');
    await expect(hud.locator('[data-value="throttle"]')).toHaveText(
      String(Math.round(activeTelemetry.throttle * 100)),
    );
    await expect(hud.locator('[data-value="engine-spool"]')).toHaveText(
      `${Math.round(activeTelemetry.engineSpool * 100)}%`,
    );
    expect(
      Number(
        (await hud.locator('[data-value="airspeed"]').textContent())?.replace(
          /,/g,
          '',
        ),
      ),
    ).toBeGreaterThan(0);

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('renders a responsive layout without overflow on desktop and mobile viewports', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.goto('/');
    await expect(page.locator('.flyby-main-menu')).toBeVisible();
    const menuDesktopOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    );
    expect(menuDesktopOverflow).toBe(true);

    await page.locator('[data-menu-action="play"]').click();
    await expect(page.locator('.hud-pfd')).toBeVisible();
    await expect(page.locator('.hud-systems')).toBeVisible();

    const desktopBounds = await page.evaluate(() => {
      const pfd = document.querySelector('.hud-pfd')?.getBoundingClientRect();
      const sys = document.querySelector('.hud-systems')?.getBoundingClientRect();
      return {
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
        pfdRight: pfd?.right ?? 0,
        sysLeft: sys?.left ?? 0,
      };
    });
    expect(desktopBounds.scrollWidth).toBeLessThanOrEqual(
      desktopBounds.innerWidth,
    );
    expect(desktopBounds.pfdRight).toBeLessThan(desktopBounds.sysLeft);

    await page.setViewportSize({ width: 390, height: 844 });
    await expect(page.locator('.hud-pfd')).toBeVisible();
    await expect(page.locator('.hud-systems')).toBeVisible();

    const mobileBounds = await page.evaluate(() => {
      const pfd = document.querySelector('.hud-pfd')?.getBoundingClientRect();
      const sys = document.querySelector('.hud-systems')?.getBoundingClientRect();
      return {
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
        pfdBottom: pfd?.bottom ?? 0,
        sysTop: sys?.top ?? 0,
      };
    });
    expect(mobileBounds.scrollWidth).toBeLessThanOrEqual(
      mobileBounds.innerWidth,
    );
    expect(mobileBounds.pfdBottom).toBeLessThan(mobileBounds.sysTop);

    // Also verify Main Menu + Settings drawer fit mobile 390x844 cleanly
    await page.locator('[data-quick="menu"]').click();
    await expect(page.locator('.flyby-main-menu')).toBeVisible();
    await page.locator('[data-menu-action="settings"]').click();
    await expect(page.locator('[data-menu-settings]')).toBeVisible();
    const menuMobileOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    );
    expect(menuMobileOverflow).toBe(true);
  });
});
