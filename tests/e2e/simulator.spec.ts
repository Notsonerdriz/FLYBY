import path from 'node:path';
import { test, expect, type Page } from '@playwright/test';
import {
  QA_ARTIFACTS_DIR,
  analyzePngBuffer,
  attachQaLoggers,
  ensureQaArtifactsDir,
  writeQaArtifactJson,
} from './qaHelpers';

interface QaRunReport {
  timestamp: string;
  url: string;
  startup: {
    title: string;
    webglActive: boolean;
    canvasWidth: number;
    canvasHeight: number;
  } | null;
  rendering: {
    boundingBox: { width: number; height: number } | null;
    initialAnalysis: ReturnType<typeof analyzePngBuffer> | null;
  };
  interaction: {
    rafFramesDuringWindow: number;
    windowMs: number;
    canvasChangedBytes: boolean;
  };
  stability: {
    durationMs: number;
    rafFrames: number;
    finalAnalysis: ReturnType<typeof analyzePngBuffer> | null;
  };
  consoleErrors: string[];
  pageErrors: string[];
  crashes: string[];
  screenshots: string[];
}

async function runAnimationLoop(
  page: Page,
  minFrames: number,
  minDurationMs = 0,
): Promise<{ frames: number; elapsedMs: number }> {
  return page.evaluate(
    ({ requiredFrames, requiredMs }) =>
      new Promise<{ frames: number; elapsedMs: number }>((resolve) => {
        let frames = 0;
        const start = performance.now();
        const step = () => {
          frames++;
          const elapsedMs = performance.now() - start;
          if (frames >= requiredFrames && elapsedMs >= requiredMs) {
            resolve({ frames, elapsedMs });
          } else {
            requestAnimationFrame(step);
          }
        };
        requestAnimationFrame(step);
      }),
    { requiredFrames: minFrames, requiredMs: minDurationMs },
  );
}

test.describe.serial('FLYBY baseline browser QA', () => {
  const report: QaRunReport = {
    timestamp: new Date().toISOString(),
    url: 'http://127.0.0.1:5173/',
    startup: null,
    rendering: {
      boundingBox: null,
      initialAnalysis: null,
    },
    interaction: {
      rafFramesDuringWindow: 0,
      windowMs: 500,
      canvasChangedBytes: false,
    },
    stability: {
      durationMs: 2000,
      rafFrames: 0,
      finalAnalysis: null,
    },
    consoleErrors: [],
    pageErrors: [],
    crashes: [],
    screenshots: [],
  };

  test.afterAll(() => {
    writeQaArtifactJson('qa-evidence.json', report);
  });

  test('A. Application startup: page loads, WebGL initializes, and no runtime errors occur', async ({
    page,
  }) => {
    ensureQaArtifactsDir();
    const loggers = attachQaLoggers(page);

    try {
      const response = await page.goto('/');
      expect(response).not.toBeNull();
      expect(response?.ok()).toBe(true);
      await expect(page).toHaveTitle('FLYBY');

      const appContainer = page.locator('#app');
      await expect(appContainer).toBeVisible();
      await expect(appContainer).not.toContainText('WebGL may be unavailable');

      const canvas = page.locator('#app canvas');
      await expect(canvas).toBeVisible();

      const webglState = await page.evaluate(() => {
        const el = document.querySelector('#app canvas') as HTMLCanvasElement | null;
        if (!el) {
          return { exists: false, hasWebgl: false, width: 0, height: 0 };
        }
        const gl = el.getContext('webgl2') || el.getContext('webgl');
        return {
          exists: true,
          hasWebgl: gl !== null && !gl.isContextLost(),
          width: el.width,
          height: el.height,
        };
      });

      expect(webglState.exists).toBe(true);
      expect(webglState.hasWebgl).toBe(true);
      expect(webglState.width).toBeGreaterThan(0);
      expect(webglState.height).toBeGreaterThan(0);

      report.startup = {
        title: await page.title(),
        webglActive: webglState.hasWebgl,
        canvasWidth: webglState.width,
        canvasHeight: webglState.height,
      };

      expect(loggers.crashes).toEqual([]);
      expect(loggers.pageErrors).toEqual([]);
      expect(loggers.consoleErrors).toEqual([]);
    } finally {
      report.consoleErrors.push(...loggers.consoleErrors);
      report.pageErrors.push(...loggers.pageErrors);
      report.crashes.push(...loggers.crashes);
      loggers.dispose();
    }
  });

  test('B. Rendering: canvas has non-zero dimensions and passes non-blank pixel check', async ({
    page,
  }) => {
    ensureQaArtifactsDir();
    const loggers = attachQaLoggers(page);

    try {
      await page.goto('/');
      await page.locator('[data-menu-action="play"]').click();
      const canvas = page.locator('#app canvas');
      await expect(canvas).toBeVisible();

      const box = await canvas.boundingBox();
      expect(box).not.toBeNull();
      expect(box!.width).toBeGreaterThan(0);
      expect(box!.height).toBeGreaterThan(0);

      // Wait for at least 3 animation frames before capturing the initial render
      await runAnimationLoop(page, 3);

      const initialShotPath = path.join(QA_ARTIFACTS_DIR, '01-initial-state.png');
      const initialBuffer = await page.screenshot({ path: initialShotPath });
      report.screenshots.push(initialShotPath);

      const initialAnalysis = analyzePngBuffer(initialBuffer);
      report.rendering = {
        boundingBox: { width: box!.width, height: box!.height },
        initialAnalysis,
      };

      expect(initialAnalysis.uniqueColors).toBeGreaterThan(4);
      expect(initialAnalysis.luminanceRange).toBeGreaterThan(20);

      expect(loggers.crashes).toEqual([]);
      expect(loggers.pageErrors).toEqual([]);
      expect(loggers.consoleErrors).toEqual([]);
    } finally {
      report.consoleErrors.push(...loggers.consoleErrors);
      report.pageErrors.push(...loggers.pageErrors);
      report.crashes.push(...loggers.crashes);
      loggers.dispose();
    }
  });

  test('C. Basic interaction: keyboard input is accepted and canvas render loop remains responsive', async ({
    page,
  }) => {
    ensureQaArtifactsDir();
    const loggers = attachQaLoggers(page);

    try {
      await page.goto('/');
      await page.locator('[data-menu-action="play"]').click();
      const canvas = page.locator('#app canvas');
      await expect(canvas).toBeVisible();

      // Ensure at least 2 rendered frames and read canvas bounds in one round-trip
      // before capturing the baseline viewport screenshot. Use page.screenshot()
      // rather than locator.screenshot() so Playwright does not stall waiting for
      // element paint stability on a continuously repainting WebGL canvas.
      await runAnimationLoop(page, 2);
      const box = await page.evaluate(() => {
        const el = document.querySelector('#app canvas') as HTMLCanvasElement | null;
        if (!el) return null;
        const rect = el.getBoundingClientRect();
        return {
          x: rect.left,
          y: rect.top,
          width: rect.width,
          height: rect.height,
        };
      });
      expect(box).not.toBeNull();
      expect(box!.width).toBeGreaterThan(0);
      expect(box!.height).toBeGreaterThan(0);

      const beforeBuffer = await page.screenshot();

      // Click canvas coordinates directly to focus without element-stability blocking.
      await page.mouse.click(
        box!.x + box!.width / 2,
        box!.y + box!.height / 2,
      );

      await page.keyboard.down('ShiftLeft');
      await page.waitForTimeout(350);
      await page.keyboard.press('KeyW');
      await page.keyboard.press('KeyE');
      const { frames: rafFrames } = await runAnimationLoop(
        page,
        2,
        report.interaction.windowMs,
      );
      await page.keyboard.up('ShiftLeft');

      const interactionShotPath = path.join(
        QA_ARTIFACTS_DIR,
        '02-after-input.png',
      );
      const afterBuffer = await page.screenshot({ path: interactionShotPath });
      report.screenshots.push(interactionShotPath);

      report.interaction.rafFramesDuringWindow = rafFrames;
      report.interaction.canvasChangedBytes = !beforeBuffer.equals(afterBuffer);

      // Confirm render loop remained alive and rendered multiple frames after keyboard input
      expect(rafFrames).toBeGreaterThanOrEqual(2);
      expect(report.interaction.canvasChangedBytes).toBe(true);

      expect(loggers.crashes).toEqual([]);
      expect(loggers.pageErrors).toEqual([]);
      expect(loggers.consoleErrors).toEqual([]);
    } finally {
      report.consoleErrors.push(...loggers.consoleErrors);
      report.pageErrors.push(...loggers.pageErrors);
      report.crashes.push(...loggers.crashes);
      loggers.dispose();
    }
  });

  test('D. Runtime stability: simulator stays alive without crashes or uncaught errors', async ({
    page,
  }) => {
    ensureQaArtifactsDir();
    const loggers = attachQaLoggers(page);

    try {
      await page.goto('/');
      await page.locator('[data-menu-action="play"]').click();
      const canvas = page.locator('#app canvas');
      await expect(canvas).toBeVisible();

      const { frames: stabilityFrames, elapsedMs } = await runAnimationLoop(
        page,
        3,
        report.stability.durationMs,
      );
      report.stability.rafFrames = stabilityFrames;

      const stabilityShotPath = path.join(
        QA_ARTIFACTS_DIR,
        '03-runtime-stability.png',
      );
      const stabilityBuffer = await page.screenshot({ path: stabilityShotPath });
      report.screenshots.push(stabilityShotPath);

      const stabilityAnalysis = analyzePngBuffer(stabilityBuffer);
      report.stability.finalAnalysis = stabilityAnalysis;

      expect(elapsedMs).toBeGreaterThanOrEqual(report.stability.durationMs - 50);
      expect(stabilityFrames).toBeGreaterThanOrEqual(3);
      expect(stabilityAnalysis.uniqueColors).toBeGreaterThan(4);

      expect(loggers.crashes).toEqual([]);
      expect(loggers.pageErrors).toEqual([]);
      expect(loggers.consoleErrors).toEqual([]);
    } finally {
      report.consoleErrors.push(...loggers.consoleErrors);
      report.pageErrors.push(...loggers.pageErrors);
      report.crashes.push(...loggers.crashes);
      loggers.dispose();
    }
  });

  test('E. Main Menu: renders FLYBY wordmark, Visual Settings drawer, and Time-of-Day toggle', async ({
    page,
  }) => {
    const loggers = attachQaLoggers(page);

    try {
      await page.goto('/');
      const menu = page.locator('.flyby-main-menu');
      await expect(menu).toBeVisible();
      await expect(menu.locator('.menu-wordmark')).toHaveText('FLYBY');
      await expect(menu).toContainText('AUREL Aerospace');

      // Open Visual & Audio Settings drawer and switch Time of Day to SUNSET
      await menu.locator('[data-menu-action="settings"]').click();
      const drawer = menu.locator('[data-menu-settings]');
      await expect(drawer).toBeVisible();
      await drawer.locator('[data-setting-tod="SUNSET"]').click();
      await expect(drawer.locator('[data-setting-tod="SUNSET"]')).toHaveClass(/is-active/);

      // Enter simulation via PLAY and confirm quick bar displays SUNSET and HUD is live
      await menu.locator('[data-menu-action="play"]').click();
      await expect(menu).toBeHidden();
      await expect(page.locator('.flyby-hud')).toBeVisible();
      await expect(page.locator('[data-quick="tod"]')).toHaveText('SUNSET');

      // Press KeyT to cycle SUNSET -> NIGHT, then return to DAY cleanly
      await page.keyboard.press('KeyT');
      await expect(page.locator('[data-quick="tod"]')).toHaveText('NIGHT');
      await page.keyboard.press('KeyT');
      await expect(page.locator('[data-quick="tod"]')).toHaveText('DAY');

      // Verify Esc re-opens Main Menu when no other overlay is active
      await page.keyboard.press('Escape');
      await expect(menu).toBeVisible();

      expect(loggers.crashes).toEqual([]);
      expect(loggers.pageErrors).toEqual([]);
      expect(loggers.consoleErrors).toEqual([]);
    } finally {
      report.consoleErrors.push(...loggers.consoleErrors);
      report.pageErrors.push(...loggers.pageErrors);
      report.crashes.push(...loggers.crashes);
      loggers.dispose();
    }
  });
});
