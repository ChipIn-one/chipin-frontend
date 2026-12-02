// The CI screen capture (#998, docs/e2e-tests.md "Screen captures"): one test per non-manual row of
// the screen manifest. Each test provisions its row's scenario under the run id (purged by the
// global teardown), opens the row's context, installs its mocks, then for every width opens the
// row's state with its recipe and takes a full-page PNG per theme. Runs only through
// playwright.capture.config.ts, which refuses to run outside CI.
import { readdir, rm } from 'node:fs/promises';
import path from 'node:path';

import type { Browser, BrowserContext, Locator, Page } from '@playwright/test';

import type { ScreenEntry, ScreenMock } from '../../src/test/screenManifest';
import { expect, test } from '../support/fixtures';
import type { ProvisionedUser, ProvisioningClient } from '../support/provisioning';
import { visibleOne } from '../support/ui';

import { CAPTURE_OUTPUT_DIR, readScreenManifest } from './captureFiles';
import {
    autoRows,
    CAPTURE_ATTACHMENT,
    CAPTURE_DEADLINE_VARIABLE,
    CAPTURE_NOT_REACHED,
    CAPTURE_SITE_ORIGIN,
    CAPTURE_VARIANTS_VARIABLE,
    captureFileName,
    type CaptureTheme,
    type CaptureWidth,
    computeRecipeCoverage,
    isMockableApiRequest,
    isPastCaptureDeadline,
    mockMatchesMethod,
    parseCaptureDeadline,
    parseCaptureFixture,
    parseCaptureSelection,
    recipeCoverageProblems,
    resolveCapturePath,
    rowTimeoutMs,
    sanitizeReason,
    SCREEN_ID_ANNOTATION,
    selectedVariants,
    SITE_STATS_BODY,
    siteJoinRewrite,
    TIME_TEXT_RULES,
    TIME_TEXT_SKIP_SELECTOR,
} from './captureModel';
import { type CaptureContext, RECIPES } from './recipes';
import { type ScenarioData, SCENARIOS } from './scenarios';

const manifest = readScreenManifest();
// A PR run (screen-capture-pr.yml) takes only some variants (`light:390`); unset, every variant. Its
// rows are chosen by the workflow's `--grep`.
const variantFilter = parseCaptureSelection(
    undefined,
    process.env[CAPTURE_VARIANTS_VARIABLE],
).variants;

// A phone and a desktop window; the PNG is full-page, so only the width shapes the layout.
const VIEWPORT_HEIGHT: Record<CaptureWidth, number> = { 390: 844, 1440: 900 };
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
// Enough of a Playwright error (message and call log) to debug from the CI log.
const ERROR_LINES = 15;

const provisionScenario = (
    id: string | undefined,
    client: ProvisioningClient,
): Promise<ScenarioData> => {
    if (id === undefined) {
        return Promise.resolve({ users: {} });
    }

    const provision = SCENARIOS[id];
    if (!provision) {
        throw new Error(`no provisioning for scenario '${id}'`);
    }

    return provision(client);
};

/** The row's page: anonymous, signed in as a scenario user, or with its own user agent. */
const openRowPage = async (
    row: ScreenEntry,
    scenario: ScenarioData,
    browser: Browser,
    signIn: (user: ProvisionedUser) => Promise<Page>,
    ownContexts: BrowserContext[],
): Promise<Page> => {
    const fixture = parseCaptureFixture(row.setup);

    if (fixture.kind === 'signed-in') {
        const user = scenario.users[fixture.user];
        if (!user) {
            throw new Error(`scenario '${row.setup.scenario ?? ''}' has no user ${fixture.user}`);
        }

        return signIn(user);
    }

    // `browser.newContext` takes the config's `use` options (baseURL, locale, service workers).
    const context = await browser.newContext(
        fixture.kind === 'user-agent' ? { userAgent: fixture.userAgent } : {},
    );
    ownContexts.push(context);

    return context.newPage();
};

/** Counts requests that a `hang` mock holds, so a loading state is taken only once it shows. */
class HeldRequests {
    private count = 0;

    hold(): void {
        this.count += 1;
    }

    reset(): void {
        this.count = 0;
    }

    async waitForAny(): Promise<void> {
        await expect
            .poll(() => this.count, { message: 'a hang mock held a request' })
            .toBeGreaterThan(0);
    }
}

/** The manifest mocks of a row, on the whole context and only for API requests. */
const installMocks = async (
    context: BrowserContext,
    mocks: readonly ScreenMock[],
    appOrigin: string,
    held: HeldRequests,
): Promise<void> => {
    for (const mock of mocks) {
        await context.route(mock.url, async route => {
            const request = route.request();
            if (
                !mockMatchesMethod(mock, request.method()) ||
                !isMockableApiRequest(request.url(), appOrigin)
            ) {
                await route.fallback();

                return;
            }

            switch (mock.action) {
                case 'hang':
                    // Never answered: the request stays pending until the context closes.
                    held.hold();

                    return;
                case 'abort':
                    await route.abort();

                    return;
                case 'fulfill':
                    await route.fulfill({
                        status: mock.status ?? 200,
                        headers: mock.headers,
                        contentType: 'application/json',
                        body: mock.body === undefined ? '' : JSON.stringify(mock.body),
                    });
            }
        });
    }
};

/** The site's `vercel.json` behaviour that `astro preview` lacks: the join rewrite and `/api/stats`. */
const installSiteRoutes = async (context: BrowserContext): Promise<void> => {
    await context.route(`${CAPTURE_SITE_ORIGIN}/api/stats`, route =>
        route.fulfill({ status: 200, json: SITE_STATS_BODY }),
    );
    await context.route(`${CAPTURE_SITE_ORIGIN}/join/**`, async route => {
        const rewritten = siteJoinRewrite(route.request().url());
        if (!rewritten) {
            await route.fallback();

            return;
        }

        await route.fulfill({ response: await route.fetch({ url: rewritten }) });
    });
};

// The theme class is set at load (packages/tokens theme-init script); the app also follows later
// changes, the site does not. The scheme is emulated before the page opens, so this is quick.
const THEME_TIMEOUT = 10_000;
// `page.evaluate` has no timeout of its own: a page whose main thread is stuck would hang the row
// until its test timeout, with no hint of where.
const EVALUATE_TIMEOUT = 10_000;
// Chromium's limit for one screenshot side is far above this; a taller page is cut here.
const MAX_PAGE_HEIGHT = 16_000;

const withTimeout = <T>(promise: Promise<T>, what: string): Promise<T> => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<never>((_resolve, reject) => {
        timer = setTimeout(
            () => reject(new Error(`${what} within ${EVALUATE_TIMEOUT / 1000} s`)),
            EVALUATE_TIMEOUT,
        );
    });

    return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
};

/** Waits until the page shows the emulated colour scheme: `<html class="light|dark">`. */
const waitForTheme = async (page: Page, theme: CaptureTheme): Promise<void> => {
    try {
        await page.waitForFunction(
            expected => document.documentElement.classList.contains(expected),
            theme,
            { timeout: THEME_TIMEOUT },
        );
    } catch {
        throw new Error(
            `the page did not apply the ${theme} theme within ${THEME_TIMEOUT / 1000} s (no '${theme}' class on <html>)`,
        );
    }
    await withTimeout(
        page.evaluate(() => document.fonts.ready.then(() => undefined)),
        'the fonts did not finish loading',
    );
};

/**
 * Replaces date and time texts of the content (feed and activity dates, relative times) with fixed
 * ones (captureModel.ts `TIME_TEXT_RULES`), so a PNG does not change from run to run because of
 * the date. Whole text nodes only, and never inside a control (`TIME_TEXT_SKIP_SELECTOR`: the time
 * format options of the settings show real examples). The next render may put the real text back,
 * after the PNG.
 */
const fixTimeTexts = (page: Page): Promise<void> =>
    withTimeout(
        page.evaluate(
            ({ rules, skip }) => {
                const patterns = rules.map(rule => ({
                    pattern: new RegExp(rule.source, rule.flags),
                    replacement: rule.replacement,
                }));
                const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
                for (let node = walker.nextNode(); node; node = walker.nextNode()) {
                    if (node.parentElement?.closest(skip)) {
                        continue;
                    }
                    const text = node.nodeValue?.trim() ?? '';
                    const rule = patterns.find(candidate => candidate.pattern.test(text));
                    if (rule) {
                        node.nodeValue = rule.replacement;
                    }
                }
            },
            { rules: TIME_TEXT_RULES, skip: TIME_TEXT_SKIP_SELECTOR },
        ),
        'the date and time texts could not be fixed',
    );

/**
 * The viewport for the PNG. A modal row and a feed row keep the phone or desktop window: a modal's
 * overlay and sheet are fixed to it, and a feed loads its next page when its end comes on screen.
 * Any other row grows the viewport to the page's height, so fixed bars (the phone tab bar) sit at
 * the real bottom; a `fullPage` PNG would draw them where the window ended. Growing can change the
 * height again (`100vh` blocks), so it is measured after each resize, up to three times; a height
 * that has not settled by then falls back to the window, so the PNG stays deterministic.
 */
const fitViewport = async (
    page: Page,
    row: ScreenEntry,
    isFeed: boolean,
    width: CaptureWidth,
    holdsRequests: boolean,
): Promise<void> => {
    const base = VIEWPORT_HEIGHT[width];
    if (row.kind === 'modal' || isFeed) {
        return;
    }

    let height = base;
    for (let attempt = 0; attempt < 3; attempt += 1) {
        const pageHeight = await withTimeout(
            page.evaluate(() =>
                Math.max(document.documentElement.scrollHeight, document.body.scrollHeight),
            ),
            'the page height could not be read',
        );
        const next = Math.min(Math.max(base, pageHeight), MAX_PAGE_HEIGHT);
        if (next === height) {
            return;
        }
        height = next;
        await page.setViewportSize({ width, height });
        await settle(page, holdsRequests);
    }

    await page.setViewportSize({ width, height: base });
    await settle(page, holdsRequests);
};

/** Deletes the row's PNGs of an earlier attempt, so a retry never leaves a stale one behind. */
const removeRowPngs = async (id: string): Promise<void> => {
    const folder = path.join(CAPTURE_OUTPUT_DIR, 'png');
    const prefix = `${id}__`;
    const files = await readdir(folder).catch(() => []);
    await Promise.all(
        files
            .filter(file => file.startsWith(prefix))
            .map(file => rm(path.join(folder, file), { force: true })),
    );
};

/**
 * Lets late reads settle before a PNG. With a held request the network never goes idle, and a page
 * polling in the background may not either: the idle wait is best effort, the recipe has already
 * waited for its state.
 */
const settle = async (page: Page, holdsRequests: boolean): Promise<void> => {
    if (holdsRequests) {
        return;
    }

    try {
        await page.waitForLoadState('networkidle', { timeout: 5_000 });
    } catch {
        // Best effort only (see above): the state is already on screen.
    }
};

/** What leaves CI masked: QR codes (canvas), invite tokens and links, emails. */
const masks = (page: Page, scenario: ScenarioData): Locator[] => [
    page.locator('canvas'),
    // A date and time field shows today's date: a fixed text cannot replace an input's value.
    page.locator('input[type="datetime-local"]'),
    page.getByText(/\/join\//),
    // getByText misses input values: the InviteSheet's read-only link field from sm (#1036).
    page.locator('input[value*="/join/"]'),
    page.getByText(EMAIL),
    ...(scenario.inviteToken ? [page.getByText(scenario.inviteToken)] : []),
];

const errorMessage = (error: unknown): string =>
    error instanceof Error ? error.message : String(error);

test.describe('screen capture', () => {
    // The registry is checked as one named test, so a row added without a recipe (or a recipe left
    // for a renamed row) fails the run by name before any PNG; the row's own test fails too.
    test('every manifest row has a capture recipe', () => {
        expect(
            recipeCoverageProblems(computeRecipeCoverage(manifest, Object.keys(RECIPES))),
        ).toEqual([]);
    });

    for (const row of autoRows(manifest)) {
        test(
            row.id,
            { annotation: { type: SCREEN_ID_ANNOTATION, description: row.id } },
            async ({ browser, baseURL, provisioning, signIn }, testInfo) => {
                const recipe = RECIPES[row.id];
                const secrets: string[] = [];
                // Named in the failure, so a timeout says where the row stopped.
                let stage = 'setup';
                const ownContexts: BrowserContext[] = [];

                const variants = selectedVariants(manifest, row, variantFilter);
                testInfo.setTimeout(rowTimeoutMs(variants.length));

                try {
                    await removeRowPngs(row.id);
                    // A PR run's variant filter can leave a row none (a 1440-only row under
                    // `light:390`): it passes without a PNG, and the index expects none.
                    if (variants.length === 0) {
                        return;
                    }
                    // A row that starts after the soft budget fails at once, so the run ends in
                    // time for the teardown's purge (playwright.capture.config.ts).
                    if (
                        isPastCaptureDeadline(
                            parseCaptureDeadline(process.env[CAPTURE_DEADLINE_VARIABLE]),
                            Date.now(),
                        )
                    ) {
                        throw new Error(CAPTURE_NOT_REACHED);
                    }
                    if (!recipe) {
                        throw new Error('no capture recipe for this manifest row');
                    }
                    if (!baseURL) {
                        throw new Error('baseURL is not configured');
                    }

                    stage = 'provisioning';
                    const scenario = await provisionScenario(row.setup.scenario, provisioning);
                    secrets.push(
                        ...[scenario.inviteToken, scenario.groupId].filter(
                            (value): value is string => Boolean(value),
                        ),
                        ...Object.values(scenario.users).map(user => user.id),
                    );

                    stage = 'opening the context';
                    const page = await openRowPage(row, scenario, browser, signIn, ownContexts);
                    const context = page.context();
                    const held = new HeldRequests();
                    const params: Record<string, string> = {};
                    const origin = row.app === 'site' ? CAPTURE_SITE_ORIGIN : '';
                    const captureContext: CaptureContext = {
                        page,
                        row,
                        scenario,
                        params,
                        path: () =>
                            origin +
                            resolveCapturePath(row.path, {
                                groupId: scenario.groupId,
                                inviteToken: scenario.inviteToken,
                                ...params,
                            }),
                        waitForHeldRequest: () => held.waitForAny(),
                    };
                    if (row.app === 'site') {
                        await installSiteRoutes(context);
                    }

                    stage = 'prepare';
                    await recipe.prepare?.(captureContext);
                    const mocks = row.setup.mocks ?? [];
                    await installMocks(context, mocks, new URL(baseURL).origin, held);
                    const holdsRequests = mocks.some(mock => mock.action === 'hang');

                    // Every variant is opened on its own, with its width and colour scheme set
                    // first: the site applies the theme only at load, and layouts swap controls
                    // between phone and desktop. Steps that write run once, in `prepare`.
                    for (const { theme, width } of variants) {
                        await context.setOffline(false);
                        await page.setViewportSize({ width, height: VIEWPORT_HEIGHT[width] });
                        await page.emulateMedia({ colorScheme: theme });
                        held.reset();
                        stage = `open ${theme} ${width}`;
                        await recipe.open(captureContext);
                        if (row.setup.offline) {
                            stage = `offline ${theme} ${width}`;
                            await context.setOffline(true);
                            await expect(visibleOne(page.getByText(/^No network/))).toBeVisible();
                        }
                        // The page's own values (the details id) leave CI only as placeholders.
                        secrets.push(...Object.values(params));

                        stage = `theme ${theme} ${width}`;
                        await waitForTheme(page, theme);
                        await settle(page, holdsRequests);
                        stage = `png ${theme} ${width}`;
                        await fitViewport(page, row, Boolean(recipe.feed), width, holdsRequests);
                        await fixTimeTexts(page);
                        const file = captureFileName(row.id, { theme, width });
                        await page.screenshot({
                            path: path.join(CAPTURE_OUTPUT_DIR, file),
                            animations: 'disabled',
                            caret: 'hide',
                            mask: masks(page, scenario),
                        });
                        await testInfo.attach(CAPTURE_ATTACHMENT, {
                            body: JSON.stringify({ theme, width, file }),
                            contentType: 'application/json',
                        });
                    }
                } catch (error) {
                    // The message reaches the log, the index and the job summary: no token or id.
                    // eslint-disable-next-line preserve-caught-error -- a cause would print the unsanitized message.
                    throw new Error(
                        sanitizeReason(`${stage}: ${errorMessage(error)}`, secrets, ERROR_LINES),
                    );
                } finally {
                    await Promise.all(ownContexts.map(context => context.close()));
                }
            },
        );
    }
});
