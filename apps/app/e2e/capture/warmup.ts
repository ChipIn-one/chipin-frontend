// Second global setup of the screen capture (playwright.capture.config.ts), after the e2e one: the
// Vite dev server compiles the app on its first request, which would otherwise land in the first
// rows of every worker and outlast their waits. One signed-out browser opens the app's entry
// routes once, so the shared module graph is compiled before any row starts. Best effort: a slow
// or failed warm-up only costs time, the rows still wait for themselves.
import { chromium, type FullConfig } from '@playwright/test';

const WARM_PATHS = ['/login', '/dashboard', '/activity', '/friends', '/settings', '/not-found'];
const NAVIGATION_TIMEOUT = 120_000;
const IDLE_TIMEOUT = 5_000;

const log = (message: string): void => {
    process.stdout.write(`[capture] ${message}\n`);
};

const warmUp = async (config: FullConfig): Promise<void> => {
    const baseURL = config.projects[0]?.use.baseURL;
    if (!baseURL) {
        throw new Error('playwright.capture.config.ts must set use.baseURL');
    }

    const started = Date.now();
    const browser = await chromium.launch();
    try {
        const page = await browser.newPage({ baseURL, serviceWorkers: 'block' });
        for (const path of WARM_PATHS) {
            await page.goto(path, { waitUntil: 'load', timeout: NAVIGATION_TIMEOUT });
            try {
                await page.waitForLoadState('networkidle', { timeout: IDLE_TIMEOUT });
            } catch {
                // Best effort (see above): the page is loaded, its late requests do not matter.
            }
        }
        log(`dev server warmed up in ${Math.round((Date.now() - started) / 1000)} s`);
    } catch (error) {
        log(
            `dev server warm-up did not finish (${error instanceof Error ? error.message.split('\n')[0] : String(error)}); the rows go on`,
        );
    } finally {
        await browser.close();
    }
};

// eslint-disable-next-line import-x/no-default-export -- Playwright loads globalSetup by its default export.
export default warmUp;
