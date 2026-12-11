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

const PINS = `GET /repos/${REPO}/deployments?environment=${PIN_ENV}&per_page=30`;
const OTHER_SHA = 'b'.repeat(40);
/** A `Preview pin` Deployment as recordPin writes it, created by the workflow token. */
const pinRecord = (payload = {}, overrides = {}) => ({
    id: 900,
    sha: SHA,
    environment: 'Preview pin – app-preview.chipin.one',
    creator: { login: 'github-actions[bot]' },
    payload: { worker: 'chipin-app-preview', version_id: VERSION, pr: null, ...payload },
    ...overrides,
});
const RUN = `GET /repos/${REPO}/actions/runs/31`;
const prepareRun = status => ({ path: '.github/workflows/prepare-release-qa.yml', status });

describe('the release QA lock', () => {
    test('an open release QA pin is refused without force and returned with it', async () => {
        const routes = {
            [PINS]: [pinRecord({ source: 'release-qa', run_id: 31, issue: 77 })],
            [`GET /repos/${REPO}/issues/77`]: { state: 'open' },
        };
        await expect(
            checkReleaseQaPin({ github: fakeGitHub(routes), repository: REPO, force: false }),
        ).rejects.toThrow(/#77/u);
        expect(
            await checkReleaseQaPin({ github: fakeGitHub(routes), repository: REPO, force: true }),
        ).toBe(77);
    });

    test('a release QA pin without an Issue locks while its prepare run is in progress', async () => {
        for (const status of ['queued', 'in_progress', 'waiting']) {
            const routes = {
                [PINS]: [pinRecord({ source: 'release-qa', run_id: 31 })],
                [RUN]: prepareRun(status),
            };
            await expect(
                checkReleaseQaPin({ github: fakeGitHub(routes), repository: REPO, force: false }),
            ).rejects.toThrow(/round in progress \(run 31\)/u);
            const warn = vi.fn();
            expect(
                await checkReleaseQaPin({
                    github: fakeGitHub(routes),
                    repository: REPO,
                    force: true,
                    warn,
                }),
            ).toBeNull();
            expect(warn).toHaveBeenCalledWith(expect.stringMatching(/run 31/u));
        }
    });

    test('a release QA pin without an Issue does not lock once its run completed or when the run is not prepare-release-qa.yml', async () => {
        for (const run of [
            prepareRun('completed'),
            { path: '.github/workflows/other.yml', status: 'in_progress' },
            {},
        ]) {
            expect(
                await checkReleaseQaPin({
                    github: fakeGitHub({
                        [PINS]: [pinRecord({ source: 'release-qa', run_id: 31 })],
                        [RUN]: run,
                    }),
                    repository: REPO,
                    force: false,
                }),
            ).toBeNull();
        }
        // No run id and no Issue: nothing to protect.
        expect(
            await checkReleaseQaPin({
                github: fakeGitHub({ [PINS]: [pinRecord({ source: 'release-qa' })] }),
                repository: REPO,
                force: false,
            }),
        ).toBeNull();
    });

    test('a manual pin, a closed QA Issue or no pin do not lock', async () => {
        expect(
            await checkReleaseQaPin({
                github: fakeGitHub({ [PINS]: [pinRecord({ source: 'manual' })] }),
                repository: REPO,
                force: false,
            }),
        ).toBeNull();
        expect(
            await checkReleaseQaPin({
                github: fakeGitHub({
                    [PINS]: [pinRecord({ source: 'release-qa', issue: 8 })],
                    [`GET /repos/${REPO}/issues/8`]: { state: 'closed' },
                }),
                repository: REPO,
                force: false,
            }),
        ).toBeNull();
        expect(
            await checkReleaseQaPin({
                github: fakeGitHub({ [PINS]: [] }),
                repository: REPO,
                force: false,
            }),
        ).toBeNull();
    });

    test('only a github-actions[bot] record with the worker and a UUID version counts', async () => {
        const locked = pinRecord({ source: 'release-qa', issue: 77 });
        const routes = forged => ({
            [PINS]: [forged, locked],
            [`GET /repos/${REPO}/issues/77`]: { state: 'open' },
        });
        // A newer look-alike record never drops the lock: the newest valid record is still the QA pin.
        for (const forged of [
            pinRecord({ source: 'manual' }, { creator: { login: 'someone' } }),
            pinRecord({ source: 'manual' }, { creator: undefined }),
            pinRecord({ source: 'manual', worker: 'chipin-app' }),
            pinRecord({ source: 'manual', version_id: 'not-a-uuid' }),
            pinRecord({ source: 'manual' }, { environment: 'Preview' }),
            pinRecord({ source: 'manual' }, { sha: 'main' }),
        ]) {
            await expect(
                checkReleaseQaPin({
                    github: fakeGitHub(routes(forged)),
                    repository: REPO,
                    force: false,
                }),
            ).rejects.toThrow(/#77/u);
        }
        // A look-alike QA record never locks.
        expect(
            await checkReleaseQaPin({
                github: fakeGitHub({
                    [PINS]: [
                        pinRecord(
                            { source: 'release-qa', issue: 77 },
                            { creator: { login: 'someone' } },
                        ),
                    ],
                }),
                repository: REPO,
                force: false,
            }),
        ).toBeNull();
    });
});

describe('recordPin for a release QA round', () => {
    test('the pin job records the round with its run id and no Issue, which checkReleaseQaPin then protects', async () => {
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
            runId: '31',
        });
        // No lookup before the first record: the pin job holds the pin group.
        expect(github.calls.map(call => call.method)).toEqual(['POST', 'POST']);
        expect(github.calls[0].body.payload).toEqual({
            worker: 'chipin-app-preview',
            version_id: VERSION,
            source: 'release-qa',
            pr: null,
            run_id: 31,
        });
    });

    test('record-pin adds the Issue only while the newest pin record is this run’s pin of the same SHA and version', async () => {
        const ours = pinRecord({ source: 'release-qa', run_id: 31 });
        const github = fakeGitHub({
            [PINS]: [ours],
            [`POST /repos/${REPO}/deployments`]: { id: 6 },
            [`POST /repos/${REPO}/deployments/6/statuses`]: {},
        });
        const args = {
            repository: REPO,
            sha: SHA,
            pr: '',
            versionId: VERSION,
            logUrl: 'u',
            source: 'release-qa',
            runId: '31',
            issue: '50',
        };
        await recordPin({ github, ...args });
        expect(github.calls[1].body.payload).toEqual({
            worker: 'chipin-app-preview',
            version_id: VERSION,
            source: 'release-qa',
            pr: null,
            run_id: 31,
            issue: 50,
        });
        for (const newest of [
            pinRecord({ source: 'manual', pr: '12' }, { sha: OTHER_SHA }),
            pinRecord({ source: 'release-qa', run_id: 32 }),
            pinRecord({ source: 'release-qa', run_id: 31, version_id: VERSION.replace('1', '2') }),
            pinRecord({ source: 'release-qa', run_id: 31 }, { sha: OTHER_SHA }),
        ]) {
            const replaced = fakeGitHub({ [PINS]: [newest, ours] });
            await expect(recordPin({ github: replaced, ...args })).rejects.toThrow(
                /re-pinned during the round/u,
            );
            expect(replaced.calls.every(call => call.method === 'GET')).toBe(true);
        }
        await expect(recordPin({ github: fakeGitHub({ [PINS]: [] }), ...args })).rejects.toThrow(
            /re-pinned during the round/u,
        );
    });

    test('refuses a malformed run id, Issue, source, SHA or version', async () => {
        const base = {
            repository: REPO,
            sha: SHA,
            pr: '',
            versionId: VERSION,
            logUrl: 'u',
            source: 'release-qa',
            runId: '31',
            issue: '',
        };
        for (const [change, message] of [
            [{ runId: '' }, /RUN_ID/u],
            [{ runId: '0' }, /RUN_ID/u],
            [{ runId: '31\n' }, /RUN_ID/u],
            [{ issue: '0' }, /ISSUE/u],
            [{ issue: '5\n' }, /ISSUE/u],
            [{ source: 'other' }, /SOURCE/u],
            [{ sha: 'main' }, /SHA/u],
            [{ versionId: 'v1' }, /VERSION_ID/u],
        ]) {
            await expect(recordPin({ github: fakeGitHub({}), ...base, ...change })).rejects.toThrow(
                message,
            );
        }
    });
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
