import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parse } from 'yaml';
import { describe, expect, test, vi } from 'vitest';

import {
    designLink,
    escapeCommand,
    evaluate,
    hasDesignLink,
    isUiFile,
    parseTaskIdentity,
    retrigger,
    run,
    stickyBody,
    stickyCheckedAt,
    uiFiles,
} from './design-gate.mjs';

const IDENTITY = { owner: 'ChipIn-one', repo: 'chipin-frontend', number: 42 };
const GATE_SINCE = '2026-11-28T10:00:00Z';
const UI_FILE = { filename: 'apps/app/src/pages/home/Home.tsx', status: 'modified' };
const DOC_FILE = { filename: 'docs/design-system/process.md', status: 'modified' };
const DESIGN = 'Design: https://claude.ai/artifact/abc123';
const approvedIssue = { labels: [{ name: 'design-approved' }], body: `Goal\n\n${DESIGN}\n` };
const input = (overrides = {}) => ({
    repository: 'ChipIn-one/chipin-frontend',
    prLabels: [],
    prCreatedAt: '2026-11-29T10:00:00Z',
    gateSince: GATE_SINCE,
    files: [UI_FILE],
    identity: IDENTITY,
    issue: approvedIssue,
    ...overrides,
});

describe('escapeCommand', () => {
    test('a file name with a newline cannot start another workflow command', () => {
        expect(escapeCommand('x\n::notice::fake.module.css 100%\r')).toBe(
            'x%0A::notice::fake.module.css 100%25%0D',
        );
    });
});

describe('isUiFile', () => {
    test.each([
        'apps/app/src/pages/home/Home.tsx',
        'apps/app/src/basics/numbers/amount/Amount.module.css',
        'apps/site/src/components/Hero.module.css',
        'apps/site/src/pages/index.astro',
        'apps/site/src/i18n/locales/en/common.json',
        'apps/app/src/i18n/locales/ru/common.json',
        'apps/app/src/index.css',
        'apps/app/src/features/landing/cta-section/styled.ts',
        'apps/site/src/components/hero/styled.tsx',
        'packages/ui/Button.module.css',
        'packages/i18n-content/common/en.json',
    ])('%s is UI', path => expect(isUiFile(path)).toBe(true));

    test.each([
        'apps/app/src/pages/home/Home.test.tsx',
        'apps/app/src/pages/home/Home.spec.tsx',
        'apps/app/src/pages/home/Home.stories.tsx',
        'apps/app/src/pages/home/__tests__/Home.tsx',
        'apps/app/src/test/renderWithProviders.tsx',
        'apps/site/src/components/Hero.test.ts',
        'apps/app/src/helpers/numbers.ts',
        'apps/app/e2e/specs/money/flow.tsx',
        'packages/tokens/tokens.css',
        'packages/i18n-content/src/locales.ts',
        'apps/app/src/test/styles.css',
        'apps/app/src/pages/home/Home.module.test.css',
        'docs/design-system/process.md',
        '',
        undefined,
    ])('%s is not UI', path => expect(isUiFile(path)).toBe(false));

    test('a rename counts when either side is UI, and a removed file counts', () => {
        expect(
            uiFiles([
                {
                    filename: 'apps/app/src/helpers/old.ts',
                    previous_filename: 'apps/app/src/pages/Old.tsx',
                    status: 'renamed',
                },
                { filename: 'apps/app/src/pages/Gone.module.css', status: 'removed' },
                DOC_FILE,
            ]),
        ).toEqual(['apps/app/src/pages/Old.tsx', 'apps/app/src/pages/Gone.module.css']);
    });
});

describe('parseTaskIdentity', () => {
    test('reads the create-pr.mjs line', () => {
        expect(
            parseTaskIdentity('Task identity: ChipIn-one/chipin-frontend#42\n\n## Summary'),
        ).toEqual(IDENTITY);
    });

    test('accepts the same line twice and CRLF bodies', () => {
        expect(
            parseTaskIdentity(
                'Task identity: ChipIn-one/chipin-frontend#42\r\ntext\r\nTask identity: ChipIn-one/chipin-frontend#42\r\n',
            ),
        ).toEqual(IDENTITY);
    });

    test.each([
        ['missing', '## Summary\nnothing'],
        ['empty body', null],
        [
            'conflicting',
            'Task identity: ChipIn-one/chipin-frontend#42\nTask identity: ChipIn-one/chipin-frontend#43',
        ],
        ['malformed', 'Task identity: chipin-frontend#42'],
        ['zero', 'Task identity: ChipIn-one/chipin-frontend#0'],
        ['not at line start', 'See Task identity: ChipIn-one/chipin-frontend#42'],
        ['value on the next line', 'Task identity:\nChipIn-one/chipin-frontend#42'],
    ])('%s → null', (_, body) => expect(parseTaskIdentity(body)).toBeNull());
});

describe('hasDesignLink', () => {
    test.each([
        DESIGN,
        'Design: <https://claude.ai/artifact/abc123>',
        'Design: [ChipIn home](https://claude.ai/artifact/abc123)',
        `Goal\r\n${DESIGN}\r\nMore`,
        'Design: https://claude.ai/artifact/abc123 (panel 3, approved 2026-11-30)',
        'Design: [ChipIn home](https://claude.ai/artifact/abc123) — dark panel',
        'Design: <https://claude.ai/artifact/abc123>\tsee panel 2',
    ])('%s has a link', body => expect(hasDesignLink(body)).toBe(true));

    test.each([
        'Design: http://claude.ai/artifact/abc123',
        'Design: pending',
        'Design:',
        'The Design: https://claude.ai/artifact/abc123',
        'design: https://claude.ai/artifact/abc123',
        'Design: pending https://claude.ai/artifact/abc123',
        null,
    ])('%s has no link', body => expect(hasDesignLink(body)).toBe(false));
});

describe('designLink', () => {
    const URL = 'https://claude.ai/artifact/abc123';
    test.each([
        [DESIGN, URL],
        [`Design: <${URL}>`, URL],
        [`Design: [ChipIn home](${URL})`, URL],
        [`Goal\r\n${DESIGN}\r\nMore`, URL],
        [`Design: ${URL} (panel 3, approved 2026-11-30)`, URL],
        [`Design: [ChipIn home](${URL}) — dark panel`, URL],
        [`  Design: ${URL}?p=2#x`, `${URL}?p=2#x`],
        [`${DESIGN}\nDesign: https://claude.ai/artifact/second`, URL],
    ])('%s gives its link', (body, link) => expect(designLink(body)).toBe(link));

    test.each([
        `- Design: ${URL}`,
        'Design: http://claude.ai/artifact/abc123',
        'Design: pending',
        'design: https://claude.ai/artifact/abc123',
        undefined,
    ])('%s gives null', body => expect(designLink(body)).toBeNull());
});

describe('evaluate', () => {
    test('a UI change whose Issue lacks design-approved fails and says what to do', () => {
        const result = evaluate(input({ issue: { labels: [], body: DESIGN } }));
        expect(result.ok).toBe(false);
        expect(result.reason).toContain('`design-approved`');
        expect(result.reason).toContain('ChipIn-one/chipin-frontend#42');
        expect(result.reason).toContain('no-design-needed');
        expect(result.action).toContain('adds `design-approved` to ChipIn-one/chipin-frontend#42');
        expect(result.reason).toContain(result.action);
    });

    test('design-approved on the PR plus a Design line in the PR body passes without the Issue', () => {
        const result = evaluate(
            input({
                prLabels: [{ name: 'design-approved' }],
                prBody: `Task identity: x\n\n${DESIGN} (panel 2)`,
                identity: null,
                issue: undefined,
            }),
        );
        expect(result).toEqual({ ok: true, reason: expect.stringContaining('This PR has') });
    });

    test('design-approved on the PR plus a Design line in the Issue body passes', () => {
        expect(
            evaluate(input({ prLabels: ['design-approved'], issue: { labels: [], body: DESIGN } }))
                .ok,
        ).toBe(true);
    });

    test('design-approved on the Issue plus a Design line in the PR body passes', () => {
        expect(
            evaluate(
                input({
                    prBody: DESIGN,
                    issue: { labels: [{ name: 'design-approved' }], body: 'Goal' },
                }),
            ).ok,
        ).toBe(true);
    });

    test('design-approved on the PR without any Design line fails and asks for the line', () => {
        const result = evaluate(
            input({ prLabels: ['design-approved'], issue: { labels: [], body: 'Goal' } }),
        );
        expect(result.ok).toBe(false);
        expect(result.action).toContain('add a `Design: <https link');
        expect(result.action).toContain('or to this PR body');
    });

    test('neither label nor line asks for both', () => {
        const result = evaluate(input({ issue: { labels: [], body: 'Goal' } }));
        expect(result.ok).toBe(false);
        expect(result.action).toContain('`design-approved`');
        expect(result.action).toContain('add a `Design: <https link');
    });

    test('a Design line in the PR body alone does not pass', () => {
        expect(evaluate(input({ prBody: DESIGN, issue: { labels: [], body: '' } })).ok).toBe(false);
    });

    test('design-approved without a Design line fails', () => {
        const result = evaluate(input({ issue: { labels: ['design-approved'], body: 'Goal' } }));
        expect(result.ok).toBe(false);
        expect(result.reason).toContain('no `Design: <https link>` line');
        expect(result.action).toContain('or to this PR body');
    });

    test('design-approved with a Design line passes', () => {
        expect(evaluate(input()).ok).toBe(true);
    });

    test('the owner label no-design-needed passes without an Issue', () => {
        expect(
            evaluate(
                input({ prLabels: [{ name: 'no-design-needed' }], identity: null, issue: null }),
            ).ok,
        ).toBe(true);
    });

    test('a PR without UI files passes', () => {
        expect(evaluate(input({ files: [DOC_FILE], identity: null, issue: null })).ok).toBe(true);
    });

    test('a PR opened before the gate landed passes', () => {
        const result = evaluate(
            input({ prCreatedAt: '2026-11-27T10:00:00Z', identity: null, issue: null }),
        );
        expect(result).toEqual({ ok: true, reason: expect.stringContaining('exempt') });
    });

    test('no gate on master yet passes', () => {
        expect(evaluate(input({ gateSince: null, identity: null, issue: null })).ok).toBe(true);
    });

    test('a Task identity of another repository fails (case-insensitive match passes)', () => {
        const foreign = evaluate(input({ identity: { ...IDENTITY, repo: 'chipin-backend' } }));
        expect(foreign.ok).toBe(false);
        expect(foreign.reason).toContain('not an Issue of ChipIn-one/chipin-frontend');
        expect(evaluate(input({ repository: 'chipin-one/CHIPIN-frontend' })).ok).toBe(true);
    });

    test('a Task identity that is a pull request fails', () => {
        const result = evaluate(input({ issue: { ...approvedIssue, pull_request: { url: 'x' } } }));
        expect(result.ok).toBe(false);
        expect(result.reason).toContain('is a pull request');
    });

    test('asks for the Issue only when the decision depends on it', () => {
        expect(evaluate(input({ issue: undefined }))).toMatchObject({ needsIssue: true });
        expect(evaluate(input({ issue: undefined, gateSince: null })).needsIssue).toBeUndefined();
    });

    test('without a Task identity, a PR that already has half the PR route is told the other half', () => {
        const labelled = evaluate(input({ prLabels: ['design-approved'], identity: null }));
        expect(labelled.action).toContain('add a `Design: <https link');
        const linked = evaluate(input({ prBody: DESIGN, identity: null }));
        expect(linked.action).toContain('the owner adds `design-approved` to this PR');
    });

    test('a UI change without a Task identity fails', () => {
        const result = evaluate(input({ identity: null, issue: null }));
        expect(result.ok).toBe(false);
        expect(result.reason).toContain('Task identity');
    });
});

const API = 'https://api.github.com';
const REPO = 'ChipIn-one/chipin-frontend';
const ok = (body, status = 200) =>
    Promise.resolve({
        ok: true,
        status,
        text: () => Promise.resolve(body === null ? '' : JSON.stringify(body)),
    });
const commentsRoute = page => `/repos/${REPO}/issues/7/comments?per_page=100&page=${page}`;
// Routes are keyed by path (GET) or `METHOD path`; PR comments default to none.
const fakeFetch = routes =>
    vi.fn((url, init) => {
        const path = url.slice(API.length);
        const method = init?.method ?? 'GET';
        const all = { [commentsRoute(1)]: [], ...routes };
        const key = method === 'GET' ? path : `${method} ${path}`;
        if (!(key in all)) return Promise.resolve({ ok: false, status: 404 });
        return all[key] === null ? ok(null, 204) : ok(all[key]);
    });
const calls = fetch =>
    fetch.mock.calls.map(([url, init]) => `${init?.method ?? 'GET'} ${url.slice(API.length)}`);
const prRoute = `/repos/${REPO}/pulls/7`;
const filesRoute = page => `/repos/${REPO}/pulls/7/files?per_page=100&page=${page}`;
const commitsRoute = page =>
    `/repos/${REPO}/commits?sha=master&path=scripts%2Fdesign-gate.mjs&per_page=100&page=${page}`;
const issueRoute = `/repos/${REPO}/issues/42`;
const gateCommits = [
    { commit: { committer: { date: '2026-11-30T10:00:00Z' } } },
    { commit: { committer: { date: GATE_SINCE } } },
];
const pr = (overrides = {}) => ({
    body: 'Task identity: ChipIn-one/chipin-frontend#42\n\n## Summary',
    labels: [],
    created_at: '2026-11-29T10:00:00Z',
    ...overrides,
});
const env = extra => ({
    GITHUB_REPOSITORY: REPO,
    PR_NUMBER: '7',
    GITHUB_TOKEN: 'test-token',
    ...extra,
});

describe('run', () => {
    test('fails a UI PR whose Issue has no approved design, and writes the step summary', async () => {
        const summary = join(mkdtempSync(join(tmpdir(), 'design-gate-')), 'summary.md');
        const fetch = fakeFetch({
            [prRoute]: pr(),
            [filesRoute(1)]: [UI_FILE],
            [commitsRoute(1)]: gateCommits,
            [issueRoute]: { labels: [], body: 'Goal' },
        });
        const log = vi.fn();
        await expect(run({ env: env({ GITHUB_STEP_SUMMARY: summary }), fetch, log })).resolves.toBe(
            1,
        );
        expect(log).toHaveBeenCalledWith(expect.stringContaining('::warning::'));
        expect(log).toHaveBeenCalledWith(expect.stringMatching(/^::error::.*design-approved/u));
        expect(readFileSync(summary, 'utf8')).toMatch(/^## Design gate: failed\n/u);
        expect(fetch.mock.calls[0][1].headers.Authorization).toBe('Bearer test-token');
    });

    test('passes a no-design-needed PR without reading the Issue', async () => {
        const fetch = fakeFetch({
            [prRoute]: pr({ labels: [{ name: 'no-design-needed' }] }),
            [filesRoute(1)]: [UI_FILE],
            [commitsRoute(1)]: gateCommits,
        });
        await expect(run({ env: env(), fetch, log: vi.fn() })).resolves.toBe(0);
        expect(fetch.mock.calls.map(([url]) => url)).not.toContain(`${API}${issueRoute}`);
    });

    test('reads every page of PR files', async () => {
        const docs = Array.from({ length: 100 }, (_, index) => ({ filename: `docs/${index}.md` }));
        const fetch = fakeFetch({
            [prRoute]: pr(),
            [filesRoute(1)]: docs,
            [filesRoute(2)]: [UI_FILE],
            [commitsRoute(1)]: gateCommits,
            [issueRoute]: { labels: [], body: DESIGN },
        });
        await expect(run({ env: env(), fetch, log: vi.fn() })).resolves.toBe(1);
        expect(fetch.mock.calls.map(([url]) => url)).toContain(`${API}${filesRoute(2)}`);
    });

    test('a PR opened before the gate passes without reading the Issue', async () => {
        const fetch = fakeFetch({
            [prRoute]: pr({ created_at: '2026-11-27T10:00:00Z' }),
            [filesRoute(1)]: [UI_FILE],
            [commitsRoute(1)]: gateCommits,
        });
        await expect(run({ env: env(), fetch, log: vi.fn() })).resolves.toBe(0);
        expect(fetch.mock.calls.map(([url]) => url)).not.toContain(`${API}${issueRoute}`);
    });

    test('no gate commits on master passes', async () => {
        const fetch = fakeFetch({
            [prRoute]: pr(),
            [filesRoute(1)]: [UI_FILE],
            [commitsRoute(1)]: [],
        });
        await expect(run({ env: env(), fetch, log: vi.fn() })).resolves.toBe(0);
    });

    test('a foreign Task identity fails without reading the Issue', async () => {
        const fetch = fakeFetch({
            [prRoute]: pr({ body: 'Task identity: ChipIn-one/chipin-backend#42' }),
            [filesRoute(1)]: [UI_FILE],
            [commitsRoute(1)]: gateCommits,
        });
        const log = vi.fn();
        await expect(run({ env: env(), fetch, log })).resolves.toBe(1);
        expect(log).toHaveBeenCalledWith(expect.stringContaining('not an Issue of'));
        expect(calls(fetch)).not.toContain(`GET ${issueRoute}`);
    });

    test('passes a UI PR whose Issue has an approved design', async () => {
        const fetch = fakeFetch({
            [prRoute]: pr(),
            [filesRoute(1)]: [UI_FILE],
            [commitsRoute(1)]: gateCommits,
            [issueRoute]: approvedIssue,
        });
        await expect(run({ env: env(), fetch, log: vi.fn() })).resolves.toBe(0);
    });

    test('a 30th full page of files fails closed', async () => {
        const page = Array.from({ length: 100 }, (_, index) => ({ filename: `docs/${index}.md` }));
        const fetch = vi.fn(url =>
            url.includes('/files?') ? ok(page) : ok(url.endsWith('/pulls/7') ? pr() : []),
        );
        await expect(run({ env: env(), fetch, log: vi.fn() })).rejects.toThrow(
            /more than 30 pages/u,
        );
    });

    test('a GitHub API error throws (fail closed)', async () => {
        const fetch = fakeFetch({ [prRoute]: pr() });
        await expect(run({ env: env(), fetch, log: vi.fn() })).rejects.toThrow(/HTTP 404/u);
    });
});

const NOW = new Date('2026-12-01T10:00:00Z');
const BOT = { login: 'github-actions[bot]' };
const failing = {
    [prRoute]: pr(),
    [filesRoute(1)]: [UI_FILE],
    [commitsRoute(1)]: gateCommits,
    [issueRoute]: { labels: [], body: 'Goal' },
};

describe('sticky comment', () => {
    test('stickyBody records the read time that stickyCheckedAt reads back', () => {
        const body = stickyBody({ ok: false, reason: 'Missing label.' }, NOW.toISOString());
        expect(stickyCheckedAt(body)).toBe(NOW.toISOString());
        expect(body).toContain('Missing label.');
        expect(stickyCheckedAt('Design gate failed')).toBeNull();
    });

    test('a failure posts one comment that names the action', async () => {
        const fetch = fakeFetch({
            ...failing,
            [`POST /repos/${REPO}/issues/7/comments`]: { id: 1 },
        });
        const log = vi.fn();
        await expect(run({ env: env(), fetch, log, now: () => NOW })).resolves.toBe(1);
        const post = fetch.mock.calls.find(([, init]) => init?.method === 'POST');
        const { body } = JSON.parse(post[1].body);
        expect(body).toContain('adds `design-approved` to ChipIn-one/chipin-frontend#42');
        expect(stickyCheckedAt(body)).toBe(NOW.toISOString());
        expect(log).toHaveBeenCalledWith('Sticky comment: created.');
    });

    test('a rerun updates the existing comment in place and removes duplicates', async () => {
        const old = stickyBody({ ok: false, reason: 'old' }, '2026-11-30T10:00:00Z');
        const fetch = fakeFetch({
            ...failing,
            [commentsRoute(1)]: [
                { id: 5, user: BOT, body: old },
                { id: 6, user: BOT, body: old },
                { id: 9, user: { login: 'syllik' }, body: old },
            ],
            [`PATCH /repos/${REPO}/issues/comments/6`]: { id: 6 },
            [`DELETE /repos/${REPO}/issues/comments/5`]: null,
        });
        await expect(run({ env: env(), fetch, log: vi.fn(), now: () => NOW })).resolves.toBe(1);
        expect(calls(fetch)).toEqual(
            expect.arrayContaining([
                `PATCH /repos/${REPO}/issues/comments/6`,
                `DELETE /repos/${REPO}/issues/comments/5`,
            ]),
        );
        expect(calls(fetch).some(call => call.includes('comments/9'))).toBe(false);
        expect(calls(fetch).some(call => call.startsWith('POST'))).toBe(false);
    });

    test('a pass turns the comment into a passed note', async () => {
        const fetch = fakeFetch({
            [prRoute]: pr(),
            [filesRoute(1)]: [UI_FILE],
            [commitsRoute(1)]: gateCommits,
            [issueRoute]: approvedIssue,
            [commentsRoute(1)]: [
                { id: 5, user: BOT, body: stickyBody({ reason: 'x' }, '2026-11-30T10:00:00Z') },
            ],
            [`PATCH /repos/${REPO}/issues/comments/5`]: { id: 5 },
        });
        await expect(run({ env: env(), fetch, log: vi.fn(), now: () => NOW })).resolves.toBe(0);
        const patch = fetch.mock.calls.find(([, init]) => init?.method === 'PATCH');
        const { body } = JSON.parse(patch[1].body);
        expect(body).toContain('### Design gate: passed');
        expect(stickyCheckedAt(body)).toBe(NOW.toISOString());
    });

    test('a pass with no comment posts nothing', async () => {
        const fetch = fakeFetch({
            [prRoute]: pr(),
            [filesRoute(1)]: [UI_FILE],
            [commitsRoute(1)]: gateCommits,
            [issueRoute]: approvedIssue,
        });
        const log = vi.fn();
        await expect(run({ env: env(), fetch, log, now: () => NOW })).resolves.toBe(0);
        expect(calls(fetch).filter(call => !call.startsWith('GET'))).toEqual([]);
        expect(log).toHaveBeenCalledWith('Sticky comment: none.');
    });

    test('racing stickies: the newest wins, the others are deleted', async () => {
        const newer = stickyBody({ ok: false, reason: 'n' }, '2026-11-30T12:00:00Z');
        const older = stickyBody({ ok: false, reason: 'o' }, '2026-11-30T10:00:00Z');
        const fetch = fakeFetch({
            ...failing,
            [commentsRoute(1)]: [
                { id: 5, user: BOT, body: older },
                { id: 6, user: BOT, body: newer },
            ],
            [`PATCH /repos/${REPO}/issues/comments/6`]: { id: 6 },
            [`DELETE /repos/${REPO}/issues/comments/5`]: null,
        });
        await expect(run({ env: env(), fetch, log: vi.fn(), now: () => NOW })).resolves.toBe(1);
        expect(calls(fetch).filter(call => !call.startsWith('GET'))).toEqual([
            `DELETE /repos/${REPO}/issues/comments/5`,
            `PATCH /repos/${REPO}/issues/comments/6`,
        ]);
    });

    test('a run whose Issue got design-approved after it read it writes nothing (a newer run follows)', async () => {
        let issueReads = 0;
        const fetch = vi.fn((url, init) => {
            const path = url.slice(API.length);
            if (init?.method !== 'GET') return Promise.resolve({ ok: false, status: 500 });
            if (path === issueRoute) {
                issueReads += 1;
                return ok({
                    labels: issueReads > 1 ? [{ name: 'design-approved' }] : [],
                    body: 'Goal',
                });
            }
            const routes = { ...failing, [commentsRoute(1)]: [] };
            return path in routes ? ok(routes[path]) : Promise.resolve({ ok: false, status: 404 });
        });
        const log = vi.fn();
        await expect(run({ env: env(), fetch, log, now: () => NOW })).resolves.toBe(1);
        expect(log).toHaveBeenCalledWith('Sticky comment: stale.');
    });

    test.each([
        ['the PR', { [prRoute]: pr({ updated_at: 'later', comments: 3 }) }],
        ['the Issue', { [issueRoute]: { labels: [], body: 'Goal', updated_at: 'later' } }],
    ])(
        'a comment or title edit on %s after the read does not block the write',
        async (_, fresh) => {
            const reads = {};
            const fetch = vi.fn((url, init) => {
                const path = url.slice(API.length);
                if (init?.method === 'POST') return ok({ id: 1 }, 201);
                reads[path] = (reads[path] ?? 0) + 1;
                const routes = { ...failing, [commentsRoute(1)]: [] };
                if (reads[path] > 1 && path in fresh) return ok(fresh[path]);
                return path in routes
                    ? ok(routes[path])
                    : Promise.resolve({ ok: false, status: 404 });
            });
            const log = vi.fn();
            await expect(run({ env: env(), fetch, log, now: () => NOW })).resolves.toBe(1);
            expect(log).toHaveBeenCalledWith('Sticky comment: created.');
        },
    );

    test('a backtick in a file name cannot break out of the code span', () => {
        const result = evaluate(
            input({
                files: [{ filename: 'apps/site/src/x` @someone [a](https://e.x) `y.tsx' }],
                issue: { labels: [], body: '' },
            }),
        );
        expect(result.reason).toContain('`apps/site/src/x? @someone [a](https://e.x) ?y.tsx`');
    });

    test('an older run leaves a newer verdict alone', async () => {
        const fetch = fakeFetch({
            ...failing,
            [commentsRoute(1)]: [
                { id: 5, user: BOT, body: stickyBody({ reason: 'x' }, '2026-12-02T10:00:00Z') },
            ],
        });
        const log = vi.fn();
        await expect(run({ env: env(), fetch, log, now: () => NOW })).resolves.toBe(1);
        expect(calls(fetch).filter(call => !call.startsWith('GET'))).toEqual([]);
        expect(log).toHaveBeenCalledWith('Sticky comment: newer.');
    });

    test('a comment error warns and keeps the verdict', async () => {
        const fetch = fakeFetch({
            [prRoute]: pr(),
            [filesRoute(1)]: [UI_FILE],
            [commitsRoute(1)]: gateCommits,
            [issueRoute]: approvedIssue,
            [commentsRoute(1)]: [
                { id: 5, user: BOT, body: stickyBody({ reason: 'x' }, '2026-11-30T10:00:00Z') },
            ],
        });
        const log = vi.fn();
        await expect(run({ env: env(), fetch, log, now: () => NOW })).resolves.toBe(0);
        expect(log).toHaveBeenCalledWith(expect.stringMatching(/^::warning::.*HTTP 404/u));
    });
});

describe('retrigger', () => {
    const pullsRoute = `/repos/${REPO}/pulls?state=open&base=master&per_page=100&page=1`;
    const runsRoute = sha =>
        `/repos/${REPO}/actions/workflows/design-gate.yml/runs?event=pull_request_target&head_sha=${sha}&per_page=1`;
    const renv = { GITHUB_REPOSITORY: REPO, ISSUE_NUMBER: '42', GITHUB_TOKEN: 'test-token' };
    const pulls = [
        { number: 7, body: 'Task identity: ChipIn-one/chipin-frontend#42', head: { sha: 'aaa' } },
        { number: 8, body: 'Task identity: ChipIn-one/chipin-frontend#43', head: { sha: 'bbb' } },
        { number: 9, body: 'Task identity: ChipIn-one/chipin-backend#42', head: { sha: 'ccc' } },
        { number: 10, body: null, head: { sha: 'ddd' } },
    ];

    test('re-runs the latest design-gate run of each open PR that names the Issue', async () => {
        const fetch = fakeFetch({
            [pullsRoute]: pulls,
            [runsRoute('aaa')]: { workflow_runs: [{ id: 11, status: 'completed' }] },
            [`POST /repos/${REPO}/actions/runs/11/rerun`]: null,
        });
        await expect(retrigger({ env: renv, fetch, log: vi.fn() })).resolves.toBe(0);
        expect(calls(fetch)).toEqual([
            `GET ${pullsRoute}`,
            `GET ${runsRoute('aaa')}`,
            `POST /repos/${REPO}/actions/runs/11/rerun`,
        ]);
    });

    test('waits for a run in progress before re-running it', async () => {
        const fetch = fakeFetch({
            [pullsRoute]: pulls.slice(0, 1),
            [runsRoute('aaa')]: { workflow_runs: [{ id: 11, status: 'in_progress' }] },
            [`/repos/${REPO}/actions/runs/11`]: { id: 11, status: 'completed' },
            [`POST /repos/${REPO}/actions/runs/11/rerun`]: null,
        });
        const sleep = vi.fn(() => Promise.resolve());
        await expect(retrigger({ env: renv, fetch, log: vi.fn(), sleep })).resolves.toBe(0);
        expect(sleep).toHaveBeenCalledTimes(1);
        expect(calls(fetch).at(-1)).toBe(`POST /repos/${REPO}/actions/runs/11/rerun`);
    });

    test('a run that never finishes fails the retrigger without a rerun', async () => {
        const fetch = fakeFetch({
            [pullsRoute]: pulls.slice(0, 1),
            [runsRoute('aaa')]: { workflow_runs: [{ id: 11, status: 'queued' }] },
            [`/repos/${REPO}/actions/runs/11`]: { id: 11, status: 'queued' },
        });
        const log = vi.fn();
        await expect(
            retrigger({ env: renv, fetch, log, sleep: () => Promise.resolve() }),
        ).resolves.toBe(1);
        expect(calls(fetch).some(call => call.startsWith('POST'))).toBe(false);
        expect(log).toHaveBeenCalledWith(expect.stringMatching(/^::error::PR #7/u));
    });

    test('a PR without a gate run is skipped', async () => {
        const fetch = fakeFetch({
            [pullsRoute]: pulls.slice(0, 1),
            [runsRoute('aaa')]: { workflow_runs: [] },
        });
        await expect(retrigger({ env: renv, fetch, log: vi.fn() })).resolves.toBe(0);
        expect(calls(fetch).some(call => call.startsWith('POST'))).toBe(false);
    });

    test('an API error on one PR does not stop the others', async () => {
        const fetch = fakeFetch({
            [pullsRoute]: [pulls[0], { ...pulls[0], number: 12, head: { sha: 'eee' } }],
            [runsRoute('aaa')]: { workflow_runs: [{ id: 11, status: 'completed' }] },
            [runsRoute('eee')]: { workflow_runs: [{ id: 13, status: 'completed' }] },
            [`POST /repos/${REPO}/actions/runs/13/rerun`]: null,
        });
        const log = vi.fn();
        await expect(retrigger({ env: renv, fetch, log })).resolves.toBe(1);
        expect(log).toHaveBeenCalledWith(expect.stringMatching(/^::error::PR #7: .*HTTP 404/u));
        expect(calls(fetch)).toContain(`POST /repos/${REPO}/actions/runs/13/rerun`);
    });

    test('an empty 201 body from the rerun counts as success', async () => {
        const fetch = vi.fn((url, init) => {
            const path = url.slice(API.length);
            if (init?.method === 'POST')
                return Promise.resolve({ ok: true, status: 201, text: () => Promise.resolve('') });
            if (path === pullsRoute) return ok(pulls.slice(0, 1));
            return ok({ workflow_runs: [{ id: 11, status: 'completed' }] });
        });
        await expect(retrigger({ env: renv, fetch, log: vi.fn() })).resolves.toBe(0);
    });

    test('rejects a non-numeric Issue number', async () => {
        await expect(
            retrigger({ env: { ...renv, ISSUE_NUMBER: '4x' }, fetch: vi.fn(), log: vi.fn() }),
        ).rejects.toThrow(/positive integer/u);
    });
});

describe('design-gate workflow', () => {
    const text = readFileSync('.github/workflows/design-gate.yml', 'utf8');
    const workflow = parse(text);
    const ci = parse(readFileSync('.github/workflows/frontend-ci.yml', 'utf8'));
    const job = workflow.jobs['design-gate'];
    const ciUses = Object.values(ci.jobs)
        .flatMap(item => item.steps ?? [])
        .map(step => step.uses)
        .filter(Boolean);

    test('runs on pull_request_target to master without secrets or cancelled runs', () => {
        expect(Object.keys(workflow.on)).toEqual(['pull_request_target']);
        expect(workflow.on.pull_request_target.branches).toEqual(['master']);
        expect(workflow.on.pull_request_target.types).toEqual(
            expect.arrayContaining(['opened', 'edited', 'synchronize', 'labeled', 'unlabeled']),
        );
        expect(workflow.permissions).toEqual({
            contents: 'read',
            'pull-requests': 'write',
            issues: 'read',
        });
        expect(workflow.concurrency).toBeUndefined();
        expect(job.name).toBe('design-gate');
        expect(job.if).toBe("github.event.pull_request.user.login != 'dependabot[bot]'");
        expect(text).not.toContain('secrets.');
        expect(text).not.toMatch(/github\.event\.pull_request\.head\./u);
    });

    test('runs master code with the same pinned actions as frontend-ci', () => {
        const checkout = job.steps.find(step => step.uses?.startsWith('actions/checkout@'));
        expect(checkout.with).toEqual({
            ref: '${{ github.event.pull_request.base.ref }}',
            'persist-credentials': false,
        });
        for (const step of job.steps.filter(item => item.uses)) expect(ciUses).toContain(step.uses);
        const runStep = job.steps.find(step => step.run);
        expect(runStep.run).toContain('node scripts/design-gate.mjs');
        expect(runStep.env.GITHUB_TOKEN).toBe('${{ github.token }}');
    });
});

describe('design-gate-retrigger workflow', () => {
    const text = readFileSync('.github/workflows/design-gate-retrigger.yml', 'utf8');
    const workflow = parse(text);
    const job = workflow.jobs.retrigger;

    test('runs only on Issue events with actions: write and read scopes, no secrets', () => {
        expect(workflow.on).toEqual({ issues: { types: ['labeled', 'unlabeled', 'edited'] } });
        expect(workflow.permissions).toEqual({
            actions: 'write',
            contents: 'read',
            'pull-requests': 'read',
        });
        expect(text).not.toContain('secrets.');
        expect(text).not.toMatch(/pull_request_target|head\.(?:ref|sha)/u);
        expect(job.if).toContain("github.event.label.name == 'design-approved'");
        expect(job.if).toContain('github.event.changes.body');
        expect(job.if).toContain('!github.event.issue.pull_request');
    });

    test('checks out the default branch and passes only the Issue number to the script', () => {
        const checkout = job.steps.find(step => step.uses?.startsWith('actions/checkout@'));
        expect(checkout.with).toEqual({
            ref: '${{ github.event.repository.default_branch }}',
            'persist-credentials': false,
        });
        const runStep = job.steps.find(step => step.run);
        expect(runStep.run).toBe('node scripts/design-gate.mjs --retrigger');
        expect(runStep.env).toEqual({
            GITHUB_TOKEN: '${{ github.token }}',
            ISSUE_NUMBER: '${{ github.event.issue.number }}',
        });
    });
});
