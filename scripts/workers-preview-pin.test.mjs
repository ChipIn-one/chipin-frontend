import { describe, expect, test, vi } from 'vitest';

import {
    checkReleaseQaPin,
    findPreviewVersion,
    recordPin,
    resolveTarget,
    verifyVersion,
} from './workers-preview-pin.mjs';

const REPO = 'ChipIn-one/chipin-frontend';
const SHA = 'a'.repeat(40);
const VERSION = '1234abcd-0000-4000-8000-000000000001';
const PREVIEW_ENV = encodeURIComponent('Workers Preview – chipin-app');
const PIN_ENV = encodeURIComponent('Preview pin – app-preview.chipin.one');

const fakeGitHub = (routes = {}) => {
    const calls = [];
    const handle = (method, path, body) => {
        calls.push({ method, path, body });
        const route = routes[`${method} ${path}`];
        if (route === undefined) throw new Error(`unexpected ${method} ${path}`);
        return Promise.resolve(route);
    };
    return {
        calls,
        get: path => handle('GET', path),
        post: (path, body) => handle('POST', path, body),
    };
};

const onBranch = vi.fn(() => '  origin/feat/x\n');
const onNoBranch = vi.fn(() => '');

describe('resolveTarget', () => {
    test('a same-repository PR pins its head', async () => {
        const github = fakeGitHub({
            [`GET /repos/${REPO}/pulls/12`]: { head: { sha: SHA, repo: { full_name: REPO } } },
        });
        expect(
            await resolveTarget({ target: '12', github, repository: REPO, git: onBranch }),
        ).toEqual({ sha: SHA, pr: '12' });
        expect(onBranch).toHaveBeenCalledWith(['branch', '--remotes', '--contains', SHA]);
    });

    test('refuses a fork PR, a SHA on no branch and a malformed target', async () => {
        const fork = fakeGitHub({
            [`GET /repos/${REPO}/pulls/12`]: { head: { sha: SHA, repo: { full_name: 'fork/x' } } },
        });
        await expect(
            resolveTarget({ target: '12', github: fork, repository: REPO, git: onBranch }),
        ).rejects.toThrow(/fork/u);
        await expect(
            resolveTarget({ target: SHA, github: fakeGitHub(), repository: REPO, git: onNoBranch }),
        ).rejects.toThrow(/no branch/u);
        await expect(
            resolveTarget({
                target: 'main',
                github: fakeGitHub(),
                repository: REPO,
                git: onBranch,
            }),
        ).rejects.toThrow(/target must be/u);
    });
});

describe('findPreviewVersion', () => {
    const deployment = (id, overrides = {}) => ({
        id,
        sha: SHA,
        environment: 'Workers Preview – chipin-app',
        created_at: `2026-12-10T00:00:0${id}Z`,
        payload: { worker: 'chipin-app-preview', version_id: VERSION },
        ...overrides,
    });
    const list = `GET /repos/${REPO}/deployments?sha=${SHA}&environment=${PREVIEW_ENV}&per_page=100`;
    const status = (id, value) => ({
        [`GET /repos/${REPO}/deployments/${id}/statuses?per_page=1`]: [value],
    });
    const ok = {
        state: 'success',
        // `olegbalah` must equal WORKERS_DEV_SUBDOMAIN of apps/app/cloudflare/hostClass.ts once PR 1 is on master.
        environment_url: 'https://1234abcd-chipin-app-preview.olegbalah.workers.dev',
    };

    test('takes the newest successful Deployment with the exact URL and payload shape', async () => {
        const github = fakeGitHub({
            [list]: [
                deployment(1),
                deployment(2, { payload: { worker: 'chipin-app', version_id: VERSION } }),
                deployment(3),
            ],
            ...status(3, { state: 'failure' }),
            ...status(1, ok),
        });
        expect(await findPreviewVersion({ github, repository: REPO, sha: SHA })).toBe(VERSION);
    });

    test('prefers a master or dispatched build over a newer pull request build of the SHA', async () => {
        const OTHER_VERSION = 'abcdef12-0000-4000-8000-000000000002';
        const github = fakeGitHub({
            [list]: [
                deployment(1, {
                    payload: {
                        worker: 'chipin-app-preview',
                        version_id: VERSION,
                        source: 'master',
                    },
                }),
                deployment(2, {
                    payload: {
                        worker: 'chipin-app-preview',
                        version_id: OTHER_VERSION,
                        source: 'pr',
                    },
                }),
            ],
            ...status(1, ok),
            ...status(2, {
                ...ok,
                environment_url: 'https://abcdef12-chipin-app-preview.olegbalah.workers.dev',
            }),
        });
        expect(await findPreviewVersion({ github, repository: REPO, sha: SHA })).toBe(VERSION);
        expect(github.calls.map(call => call.path)).not.toContain(
            `/repos/${REPO}/deployments/2/statuses?per_page=1`,
        );
    });

    test.each([
        ['an app.chipin.one URL', { state: 'success', environment_url: 'https://app.chipin.one' }],
        [
            'a URL of another version',
            { ...ok, environment_url: 'https://ffffffff-chipin-app-preview.olegbalah.workers.dev' },
        ],
        [
            'another workers.dev subdomain',
            { ...ok, environment_url: 'https://1234abcd-chipin-app-preview.sub.workers.dev' },
        ],
        [
            'an extra label',
            { ...ok, environment_url: 'https://1234abcd-chipin-app-preview.a.b.workers.dev' },
        ],
    ])('refuses %s', async (_, value) => {
        const github = fakeGitHub({ [list]: [deployment(1)], ...status(1, value) });
        await expect(findPreviewVersion({ github, repository: REPO, sha: SHA })).rejects.toThrow(
            /No successful/u,
        );
    });
});

describe('verifyVersion (Cloudflare)', () => {
    const view = (overrides = {}) =>
        JSON.stringify({
            id: VERSION,
            annotations: { 'workers/tag': SHA.slice(0, 12), 'workers/message': `PR #3 ${SHA}` },
            ...overrides,
        });

    test('accepts the expected id, tag and message', () => {
        expect(() => verifyVersion(view(), { versionId: VERSION, sha: SHA })).not.toThrow();
    });

    test.each([
        ['another id', { id: 'x' }],
        [
            'another tag',
            { annotations: { 'workers/tag': 'bbbbbbbbbbbb', 'workers/message': `PR #3 ${SHA}` } },
        ],
        [
            'a message without the SHA',
            { annotations: { 'workers/tag': SHA.slice(0, 12), 'workers/message': 'PR #3' } },
        ],
        [
            'a message with a longer hex',
            { annotations: { 'workers/tag': SHA.slice(0, 12), 'workers/message': `${SHA}0` } },
        ],
    ])('refuses %s', (_, overrides) => {
        expect(() => verifyVersion(view(overrides), { versionId: VERSION, sha: SHA })).toThrow();
    });
});

describe('the release QA lock', () => {
    const pins = `GET /repos/${REPO}/deployments?environment=${PIN_ENV}&per_page=1`;

    test('an open release QA pin is refused without force and returned with it', async () => {
        const routes = {
            [pins]: [{ payload: { source: 'release-qa', issue: 77 } }],
            [`GET /repos/${REPO}/issues/77`]: { state: 'open' },
        };
        await expect(
            checkReleaseQaPin({ github: fakeGitHub(routes), repository: REPO, force: false }),
        ).rejects.toThrow(/#77/u);
        expect(
            await checkReleaseQaPin({ github: fakeGitHub(routes), repository: REPO, force: true }),
        ).toBe(77);
    });

    test('a manual pin, a closed QA Issue or no pin do not lock', async () => {
        expect(
            await checkReleaseQaPin({
                github: fakeGitHub({ [pins]: [{ payload: { source: 'manual' } }] }),
                repository: REPO,
                force: false,
            }),
        ).toBeNull();
        expect(
            await checkReleaseQaPin({
                github: fakeGitHub({
                    [pins]: [{ payload: { source: 'release-qa', issue: 8 } }],
                    [`GET /repos/${REPO}/issues/8`]: { state: 'closed' },
                }),
                repository: REPO,
                force: false,
            }),
        ).toBeNull();
        expect(
            await checkReleaseQaPin({
                github: fakeGitHub({ [pins]: [] }),
                repository: REPO,
                force: false,
            }),
        ).toBeNull();
    });
});

test('recordPin records a release QA pin with its Issue, which checkReleaseQaPin then protects', async () => {
    const github = fakeGitHub({
        [`POST /repos/${REPO}/deployments`]: { id: 5 },
        [`POST /repos/${REPO}/deployments/5/statuses`]: {},
    });
    await recordPin({
        github,
        repository: REPO,
        sha: SHA,
        pr: '',
        versionId: VERSION,
        logUrl: 'u',
        source: 'release-qa',
        issue: '50',
    });
    expect(github.calls[0].body.payload).toEqual({
        worker: 'chipin-app-preview',
        version_id: VERSION,
        source: 'release-qa',
        pr: null,
        issue: 50,
    });
    for (const [source, issue] of [
        ['release-qa', ''],
        ['release-qa', '0'],
        ['release-qa', '5\n'],
        ['other', '50'],
    ]) {
        await expect(
            recordPin({
                github: fakeGitHub({}),
                repository: REPO,
                sha: SHA,
                pr: '',
                versionId: VERSION,
                logUrl: 'u',
                source,
                issue,
            }),
        ).rejects.toThrow(/ISSUE|SOURCE/);
    }
});

test('recordPin writes the Preview pin Deployment of the SHA', async () => {
    const github = fakeGitHub({
        [`POST /repos/${REPO}/deployments`]: { id: 4 },
        [`POST /repos/${REPO}/deployments/4/statuses`]: {},
    });
    await recordPin({
        github,
        repository: REPO,
        sha: SHA,
        pr: '',
        versionId: VERSION,
        logUrl: 'u',
    });
    expect(github.calls[0].body).toMatchObject({
        ref: SHA,
        environment: 'Preview pin – app-preview.chipin.one',
        production_environment: false,
        auto_merge: false,
        payload: { worker: 'chipin-app-preview', version_id: VERSION, source: 'manual', pr: null },
    });
    expect(github.calls[1].body).toMatchObject({
        state: 'success',
        environment_url: 'https://app-preview.chipin.one',
    });
});
