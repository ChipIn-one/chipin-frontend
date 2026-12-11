import { mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parse } from 'yaml';
import { describe, expect, test, vi } from 'vitest';

import {
    ATTEMPTS,
    buildPayload,
    collectUrls,
    escapeCommandData,
    INDEXNOW_ENDPOINT,
    isSiteUrl,
    KEY_DIR,
    main,
    MAX_URLS,
    parseLocs,
    readKey,
    SITEMAP_INDEX_URL,
    submit,
    RETRY_DELAY_MS,
    verifyKeyFile,
    withRetries,
} from './indexnow-ping.mjs';
import { siteEnvironmentCondition } from './deployment-environments.mjs';

// chipin-frontend#499 item 7.
const KEY = '0123456789abcdef0123456789abcdef';

const keyDir = (files = { [`${KEY}.txt`]: KEY }) => {
    const dir = mkdtempSync(join(tmpdir(), 'indexnow-'));
    for (const [name, body] of Object.entries(files)) writeFileSync(join(dir, name), body);
    return dir;
};

const INDEX = `<?xml version="1.0" encoding="UTF-8"?>
<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <sitemap><loc>https://chipin.one/sitemap-0.xml</loc></sitemap>
  <sitemap><loc>https://evil.example/sitemap-0.xml</loc></sitemap>
</sitemapindex>`;

const SITEMAP = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url><loc>https://chipin.one/</loc></url>
  <url><loc> https://chipin.one/ru/ </loc></url>
  <url><loc>https://chipin.one/privacy?a=1&amp;b=2</loc></url>
  <url><loc>https://chipin.one/</loc></url>
  <url><loc>http://chipin.one/terms</loc></url>
  <url><loc>https://www.chipin.one/terms</loc></url>
  <url><loc>https://chipin.one.evil.example/terms</loc></url>
</urlset>`;

const response = (status, body = '') => ({
    status,
    ok: status >= 200 && status < 300,
    text: () => Promise.resolve(body),
});

/** A fetch that answers GETs from `pages` (404 otherwise) and POSTs with `postStatus`. */
const site = ({ pages = {}, postStatus = 202, postBody = '' } = {}) =>
    vi.fn((url, init) =>
        Promise.resolve(
            init?.method === 'POST'
                ? response(postStatus, postBody)
                : url in pages
                  ? response(200, pages[url])
                  : response(404, 'not found'),
        ),
    );

// Retries without waiting, so the failure paths stay instant.
const noSleep = vi.fn(() => Promise.resolve());
const NO_WAIT = { sleep: noSleep };

const LIVE = {
    [`https://chipin.one/${KEY}.txt`]: KEY,
    [SITEMAP_INDEX_URL]: INDEX,
    'https://chipin.one/sitemap-0.xml': SITEMAP,
};

describe('the key file', () => {
    test('the repository has exactly one key file, whose body is its key', () => {
        const files = readdirSync(KEY_DIR).filter(name => /^[0-9a-f]{32}\.txt$/u.test(name));
        expect(files).toHaveLength(1);
        const key = readKey();
        expect(files).toEqual([`${key}.txt`]);
        expect(readFileSync(join(KEY_DIR, `${key}.txt`), 'utf8').trim()).toBe(key);
    });

    test('readKey accepts a trailing newline and rejects a missing, second or wrong file', () => {
        expect(readKey(keyDir({ [`${KEY}.txt`]: `${KEY}\n`, 'robots.txt': 'x' }))).toBe(KEY);
        expect(() => readKey(keyDir({}))).toThrow(/found 0/u);
        expect(() =>
            readKey(keyDir({ [`${KEY}.txt`]: KEY, [`${'f'.repeat(32)}.txt`]: 'f'.repeat(32) })),
        ).toThrow(/found 2/u);
        expect(() => readKey(keyDir({ [`${KEY}.txt`]: 'other' }))).toThrow(/exactly its key/u);
        expect(() => readKey(keyDir({ [`${KEY.toUpperCase()}.txt`]: KEY }))).toThrow(/found 0/u);
    });

    test('verifyKeyFile requires the live file to answer the key', async () => {
        await expect(
            verifyKeyFile(KEY, { retry: NO_WAIT, fetchImpl: site({ pages: LIVE }) }),
        ).resolves.toBeUndefined();
        await expect(
            verifyKeyFile(KEY, {
                retry: NO_WAIT,
                fetchImpl: site({ pages: { [`https://chipin.one/${KEY}.txt`]: `${KEY}\n` } }),
            }),
        ).resolves.toBeUndefined();
        await expect(verifyKeyFile(KEY, { retry: NO_WAIT, fetchImpl: site() })).rejects.toThrow(
            /HTTP 404/u,
        );
        await expect(
            verifyKeyFile(KEY, {
                retry: NO_WAIT,
                fetchImpl: site({ pages: { [`https://chipin.one/${KEY}.txt`]: '<html>' } }),
            }),
        ).rejects.toThrow(/does not answer the key/u);
    });
});

describe('sitemap parsing', () => {
    test('parseLocs reads every <loc>, trimmed and entity-decoded', () => {
        expect(parseLocs(SITEMAP)).toEqual([
            'https://chipin.one/',
            'https://chipin.one/ru/',
            'https://chipin.one/privacy?a=1&b=2',
            'https://chipin.one/',
            'http://chipin.one/terms',
            'https://www.chipin.one/terms',
            'https://chipin.one.evil.example/terms',
        ]);
        expect(parseLocs('<urlset></urlset>')).toEqual([]);
    });

    test.each([
        ['https://chipin.one/', true],
        ['https://chipin.one/ru/privacy', true],
        ['http://chipin.one/', false],
        ['https://www.chipin.one/', false],
        ['https://chipin.one:8443/', false],
        ['https://user@chipin.one/', false],
        ['https://chipin.one.evil.example/', false],
        ['/relative', false],
        ['not a url', false],
        ['https://chipin.one/a\nb', false],
        ['https://chipin.one/a\tb', false],
    ])('isSiteUrl(%j) is %s', (url, expected) => {
        expect(isSiteUrl(url)).toBe(expected);
    });

    test('collectUrls follows same-origin sitemaps and keeps same-origin pages once', async () => {
        const fetchImpl = site({ pages: LIVE });
        const warn = vi.fn();
        await expect(collectUrls({ retry: NO_WAIT, fetchImpl, warn })).resolves.toEqual([
            'https://chipin.one/',
            'https://chipin.one/ru/',
            'https://chipin.one/privacy?a=1&b=2',
        ]);
        expect(fetchImpl.mock.calls.map(([url]) => url)).toEqual([
            SITEMAP_INDEX_URL,
            'https://chipin.one/sitemap-0.xml',
        ]);
        expect(warn).toHaveBeenCalledWith(expect.stringContaining('evil.example'));
    });

    test(`collectUrls keeps at most ${MAX_URLS} URLs`, async () => {
        const many = Array.from(
            { length: MAX_URLS + 5 },
            (_, i) => `<loc>https://chipin.one/p${i}</loc>`,
        );
        const urls = await collectUrls({
            retry: NO_WAIT,
            fetchImpl: site({
                pages: { ...LIVE, 'https://chipin.one/sitemap-0.xml': many.join('') },
            }),
        });
        expect(urls).toHaveLength(MAX_URLS);
        expect(urls.at(-1)).toBe(`https://chipin.one/p${MAX_URLS - 1}`);
    });

    test('collectUrls fails on a missing index, an index without site sitemaps or no pages', async () => {
        await expect(collectUrls({ retry: NO_WAIT, fetchImpl: site() })).rejects.toThrow(
            /sitemap-index\.xml returned HTTP 404/u,
        );
        await expect(
            collectUrls({
                retry: NO_WAIT,
                fetchImpl: site({
                    pages: { [SITEMAP_INDEX_URL]: '<loc>https://evil.example/s.xml</loc>' },
                }),
            }),
        ).rejects.toThrow(/lists no sitemap/u);
        await expect(
            collectUrls({
                retry: NO_WAIT,
                fetchImpl: site({
                    pages: { ...LIVE, 'https://chipin.one/sitemap-0.xml': '<urlset/>' },
                }),
            }),
        ).rejects.toThrow(/list no page/u);
    });
});

describe('submit', () => {
    test('buildPayload is the IndexNow JSON body', () => {
        expect(buildPayload(KEY, ['https://chipin.one/'])).toEqual({
            host: 'chipin.one',
            key: KEY,
            keyLocation: `https://chipin.one/${KEY}.txt`,
            urlList: ['https://chipin.one/'],
        });
    });

    test.each([200, 202])('HTTP %i is success', async status => {
        const fetchImpl = site({ postStatus: status });
        const payload = buildPayload(KEY, ['https://chipin.one/']);
        await expect(submit(payload, { fetchImpl })).resolves.toBe(status);
        const [url, init] = fetchImpl.mock.calls[0];
        expect(url).toBe(INDEXNOW_ENDPOINT);
        expect(url).toBe('https://api.indexnow.org/indexnow');
        expect(init.method).toBe('POST');
        expect(init.headers).toEqual({ 'Content-Type': 'application/json; charset=utf-8' });
        expect(JSON.parse(init.body)).toEqual(payload);
        expect(init.signal).toBeInstanceOf(AbortSignal);
    });

    test.each([204, 400, 403, 422, 429, 500])('HTTP %i fails with a body excerpt', async status => {
        const fetchImpl = site({ postStatus: status, postBody: `reason ${'x'.repeat(600)}` });
        await expect(submit(buildPayload(KEY, []), { fetchImpl })).rejects.toThrow(
            new RegExp(`HTTP ${status}: reason x{493}…$`, 'u'),
        );
    });

    test('a failed request rejects', async () => {
        const fetchImpl = vi.fn(() => Promise.reject(new Error('timeout')));
        await expect(submit(buildPayload(KEY, []), { fetchImpl })).rejects.toThrow('timeout');
    });
});

describe('main', () => {
    test('checks the key file, reads the sitemaps and sends one POST', async () => {
        const fetchImpl = site({ pages: LIVE, postStatus: 200 });
        const write = vi.fn();
        const result = await main([], { fetchImpl, keyDir: keyDir(), sleep: noSleep, write });
        expect(result).toMatchObject({ status: 'sent', httpStatus: 200 });
        expect(fetchImpl.mock.calls.map(([url, init]) => [init?.method ?? 'GET', url])).toEqual([
            ['GET', `https://chipin.one/${KEY}.txt`],
            ['GET', SITEMAP_INDEX_URL],
            ['GET', 'https://chipin.one/sitemap-0.xml'],
            ['POST', INDEXNOW_ENDPOINT],
        ]);
        expect(JSON.parse(fetchImpl.mock.calls[3][1].body)).toEqual(
            buildPayload(KEY, [
                'https://chipin.one/',
                'https://chipin.one/ru/',
                'https://chipin.one/privacy?a=1&b=2',
            ]),
        );
        expect(write).toHaveBeenCalledWith(expect.stringContaining('HTTP 200'));
    });

    test('--dry-run prints the payload and sends nothing', async () => {
        const fetchImpl = site({ pages: LIVE });
        const write = vi.fn();
        const result = await main(['--dry-run'], {
            fetchImpl,
            keyDir: keyDir(),
            sleep: noSleep,
            write,
        });
        expect(result.status).toBe('dry-run');
        expect(fetchImpl.mock.calls.some(([, init]) => init?.method === 'POST')).toBe(false);
        const output = write.mock.calls.map(([text]) => text).join('');
        expect(output).toContain('Dry run: 3 URLs');
        expect(output).toContain(`"keyLocation": "https://chipin.one/${KEY}.txt"`);
    });

    test('sends nothing when the live key file does not match', async () => {
        const fetchImpl = site({ pages: { ...LIVE, [`https://chipin.one/${KEY}.txt`]: 'old' } });
        await expect(
            main([], { fetchImpl, keyDir: keyDir(), sleep: noSleep, write: vi.fn() }),
        ).rejects.toThrow(/does not answer the key/u);
        expect(fetchImpl).toHaveBeenCalledTimes(ATTEMPTS);
        expect(fetchImpl.mock.calls.every(([url]) => url === `https://chipin.one/${KEY}.txt`)).toBe(
            true,
        );
    });

    test('rejects unknown arguments', async () => {
        await expect(
            main(['--force'], {
                fetchImpl: site(),
                keyDir: keyDir(),
                sleep: noSleep,
                write: vi.fn(),
            }),
        ).rejects.toThrow(/Unknown arguments: --force/u);
    });
});

describe('indexnow workflow', () => {
    const text = readFileSync('.github/workflows/indexnow.yml', 'utf8');
    const workflow = parse(text);
    const job = workflow.jobs.ping;

    test('runs on a site Production deployment_status, by hand or from release-followup.yml, never on push or pull_request', () => {
        expect(Object.keys(workflow.on).sort()).toEqual([
            'deployment_status',
            'workflow_call',
            'workflow_dispatch',
        ]);
        for (const trigger of ['workflow_dispatch', 'workflow_call']) {
            expect(workflow.on[trigger].inputs.dry_run).toMatchObject({
                type: 'boolean',
                default: false,
            });
        }
        expect(job.if).toContain("github.repository_owner == 'ChipIn-one'");
        expect(job.if).toContain("github.event_name == 'workflow_dispatch'");
        expect(job.if).toContain(siteEnvironmentCondition('Production'));
        expect(job.if).toContain("github.event.deployment_status.state == 'success'");
        expect(job.if).toContain("github.event.deployment.creator.login == 'vercel[bot]'");
        expect(job.if).toContain("github.event.deployment_status.creator.login == 'vercel[bot]'");
    });

    test('has least privilege, a job-level group, pinned actions and no secrets', () => {
        expect(workflow.permissions).toEqual({});
        expect(workflow.concurrency).toBeUndefined();
        expect(job.permissions).toEqual({ contents: 'read' });
        // Per calling workflow: the release-followup.yml call is never cancelled by a direct ping (review 1325 finding 8).
        expect(job.concurrency).toEqual({
            group: 'indexnow-${{ github.workflow }}',
            'cancel-in-progress': true,
        });
        expect(job['timeout-minutes']).toBe(5);
        for (const step of job.steps.filter(entry => entry.uses))
            expect(step.uses).toMatch(/@[0-9a-f]{40}$/u);
        expect(job.steps[0].with).toEqual({
            ref: '${{ github.sha }}',
            'persist-credentials': false,
        });
        expect(text).not.toMatch(/secrets\./u);
    });

    test('event fields reach run: only through env', () => {
        for (const step of job.steps.filter(entry => entry.run))
            expect(step.run).not.toContain('${{');
        expect(job.steps.at(-1).run).toContain('node scripts/indexnow-ping.mjs --dry-run');
    });
});

describe('retries and workflow commands', () => {
    test(`withRetries tries ${ATTEMPTS} times, ${RETRY_DELAY_MS} ms apart, then rethrows`, async () => {
        const sleep = vi.fn(() => Promise.resolve());
        const onRetry = vi.fn();
        const attempt = vi.fn(() => Promise.reject(new Error('down')));
        await expect(withRetries(attempt, { sleep, onRetry })).rejects.toThrow('down');
        expect(attempt).toHaveBeenCalledTimes(3);
        expect(sleep.mock.calls).toEqual([[20_000], [20_000]]);
        expect(onRetry.mock.calls.map(([, n]) => n)).toEqual([1, 2]);
    });

    test('the retry budget fits the 5-minute job with 15 s per request', () => {
        const perFetch = ATTEMPTS * 15_000 + (ATTEMPTS - 1) * RETRY_DELAY_MS;
        // Key file and sitemap index with retries, one round of sitemaps, the POST, 60 s for setup.
        expect(2 * perFetch + 2 * 15_000 + 60_000).toBeLessThanOrEqual(5 * 60_000);
    });

    test('main recovers when the key file and the sitemap index answer on a later attempt', async () => {
        const live = site({ pages: LIVE, postStatus: 202 });
        let keyFailures = 1;
        let indexFailures = 2;
        const fetchImpl = vi.fn((url, init) => {
            if (url === `https://chipin.one/${KEY}.txt` && keyFailures-- > 0)
                return Promise.reject(new Error('fetch failed'));
            if (url === SITEMAP_INDEX_URL && indexFailures-- > 0)
                return Promise.resolve(response(503, 'busy'));
            return live(url, init);
        });
        const write = vi.fn();
        const sleep = vi.fn(() => Promise.resolve());
        await expect(
            main([], { fetchImpl, keyDir: keyDir(), sleep, write }),
        ).resolves.toMatchObject({
            status: 'sent',
            httpStatus: 202,
        });
        expect(sleep).toHaveBeenCalledTimes(3);
        const output = write.mock.calls.map(([text]) => text).join('');
        expect(output).toContain('::warning::Attempt 1 of 3 failed, retrying: fetch failed');
        expect(output).toContain(
            '::warning::Attempt 2 of 3 failed, retrying: GET https://chipin.one/sitemap-index.xml returned HTTP 503: busy',
        );
    });

    test('escapeCommandData escapes %, CR and LF as @actions/core does', () => {
        expect(escapeCommandData('100% done\r\nnext::error::x')).toBe(
            '100%25 done%0D%0Anext::error::x',
        );
        expect(escapeCommandData(42)).toBe('42');
    });

    test('warnings written by main are escaped', async () => {
        const write = vi.fn();
        const fetchImpl = site({
            pages: {
                ...LIVE,
                [SITEMAP_INDEX_URL]: `${INDEX}<loc>https://evil.example/a%0A\n::error::x</loc>`,
            },
        });
        await main(['--dry-run'], { fetchImpl, keyDir: keyDir(), sleep: noSleep, write });
        const warnings = write.mock.calls
            .map(([text]) => text)
            .filter(text => text.startsWith('::warning::'));
        expect(warnings).toContain(
            '::warning::Skipped the sitemap https://evil.example/a%250A%0A::error::x: not on https://chipin.one.\n',
        );
        for (const text of warnings) expect(text.slice(0, -1)).not.toContain('\n');
    });
});
