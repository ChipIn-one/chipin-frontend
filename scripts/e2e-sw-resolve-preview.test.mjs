import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parse } from 'yaml';
import { describe, expect, test, vi } from 'vitest';

import { resolveE2eTarget } from '../apps/app/e2e/support/config.ts';
import {
    assertPreviewOrigin,
    createBranchCheck,
    createGitHubClient,
    isDependabotPull,
    main,
    pickPreview,
    PreviewRefusedError,
    previewCandidates,
    pullBuildsApp,
    readPrHeadSha,
    readPullNumber,
    resolveTargetSha,
    retryTransient,
    TransientGitHubError,
    waitForCandidatePreview,
    waitForPreview,
} from './e2e-sw-resolve-preview.mjs';

const SHA = '8f64575641c5dc7ee9764d7181f8a15bb1214e67';
const OTHER_SHA = 'b8d1cd3f87b6d81c78c598fa6b6cc4e337148b03';
const VERSION_ID = '1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d';
const PREVIEW = 'https://1a2b3c4d-chipin-app-preview.olegbalah.workers.dev';
const ENVIRONMENT = 'Workers Preview – chipin-app';
const BOT = 'github-actions[bot]';

const entry = ({
    id = 1,
    sha = SHA,
    login = BOT,
    environment = ENVIRONMENT,
    worker = 'chipin-app-preview',
    versionId = VERSION_ID,
    states = [],
    statusLogin = BOT,
    url = PREVIEW,
    description = 'Workers upload failed',
}) => ({
    deployment: {
        id,
        sha,
        ref: sha,
        environment,
        creator: { login },
        payload: { worker, version_id: versionId, alias_url: null, source: 'pr' },
    },
    statuses: states.map(state => ({
        state,
        creator: { login: statusLogin },
        description,
        environment_url: state === 'success' || state === 'inactive' ? url : '',
    })),
});

describe('assertPreviewOrigin', () => {
    test('accepts a version or alias host of chipin-app-preview and returns its origin', () => {
        expect(assertPreviewOrigin(PREVIEW)).toBe(PREVIEW);
        expect(assertPreviewOrigin(`${PREVIEW}/`)).toBe(PREVIEW);
        expect(
            assertPreviewOrigin('https://pr-1215-chipin-app-preview.olegbalah.workers.dev'),
        ).toBe('https://pr-1215-chipin-app-preview.olegbalah.workers.dev');
    });

    test.each([
        'https://chipin.one',
        'https://app.chipin.one',
        'https://app-preview.chipin.one',
        'http://1a2b3c4d-chipin-app-preview.olegbalah.workers.dev',
        'https://1a2b3c4d-chipin-app-preview.olegbalah.workers.dev:8443',
        'https://1a2b3c4d-chipin-app-preview.olegbalah.workers.dev/dashboard',
        'https://1a2b3c4d-chipin-app-preview.olegbalah.workers.dev/?x=1',
        'https://1a2b3c4d-chipin-app-preview.other.workers.dev',
        'https://1a2b3c4d-chipin-site-preview.olegbalah.workers.dev',
        'https://chipin-app-preview.olegbalah.workers.dev',
        'https://a.1a2b3c4d-chipin-app-preview.olegbalah.workers.dev',
        'https://1a2b3c4d-chipin-app-preview.olegbalah.workers.dev.evil.com',
        'https://chipin-frontend-ap0y7h1ua-sylliks-projects.vercel.app',
        'not a url',
        '',
    ])('rejects %s', url => {
        expect(() => assertPreviewOrigin(url)).toThrow();
    });

    // The e2e config checks the target again; both must agree on every Workers candidate.
    test.each([
        PREVIEW,
        'https://pr-12-chipin-app-preview.olegbalah.workers.dev',
        'https://-chipin-app-preview.olegbalah.workers.dev',
        'https://ABC-chipin-app-preview.olegbalah.workers.dev',
        'https://a_b-chipin-app-preview.olegbalah.workers.dev',
        'https://x-chipin-app-preview.other.workers.dev',
        'https://app-preview.chipin.one',
        'https://chipin.one',
    ])('agrees with resolveE2eTarget on %s', url => {
        const accepted = (() => {
            try {
                return resolveE2eTarget({ CHIPIN_E2E_BASE_URL: url }).kind === 'workers-preview';
            } catch {
                return false;
            }
        })();
        if (accepted) {
            expect(assertPreviewOrigin(url)).toBe(new URL(url).origin);
        } else {
            expect(() => assertPreviewOrigin(url)).toThrow();
        }
    });
});

describe('pickPreview', () => {
    test('waits while there is no deployment yet', () => {
        expect(pickPreview([], SHA)).toMatchObject({ status: 'waiting', noDeployment: true });
    });

    test('takes the version URL of our Workers Preview of the commit', () => {
        expect(pickPreview([entry({ states: ['success'] })], SHA)).toEqual({
            status: 'ready',
            url: PREVIEW,
        });
    });

    test('ignores other creators, environments, Workers and commits', () => {
        const untrusted = [
            entry({ id: 5, login: 'someone', states: ['success'] }),
            entry({ id: 6, environment: 'Preview', states: ['success'] }),
            entry({ id: 7, sha: OTHER_SHA, states: ['success'] }),
            entry({ id: 8, environment: 'Workers Preview – chipin-site', states: ['success'] }),
            entry({ id: 9, environment: 'Preview – chipin-frontend', states: ['success'] }),
            entry({ id: 10, worker: 'chipin-app-dev', states: ['success'] }),
        ];
        expect(pickPreview(untrusted, SHA)).toMatchObject({
            status: 'waiting',
            noDeployment: true,
        });
    });

    test('counts only statuses posted by github-actions[bot]', () => {
        expect(pickPreview([entry({ states: ['success'], statusLogin: 'someone' })], SHA)).toEqual({
            status: 'waiting',
            reason: `${ENVIRONMENT} none`,
        });
        const forged = entry({ states: ['success'] });
        forged.statuses.unshift({
            state: 'success',
            creator: { login: 'someone' },
            environment_url: 'https://9a9a9a9a-chipin-app-preview.olegbalah.workers.dev',
        });
        expect(pickPreview([forged], SHA)).toEqual({ status: 'ready', url: PREVIEW });
    });

    test('needs the version URL of the payload version id', () => {
        expect(
            pickPreview(
                [
                    entry({
                        states: ['success'],
                        url: 'https://9a9a9a9a-chipin-app-preview.olegbalah.workers.dev',
                    }),
                ],
                SHA,
            ).status,
        ).toBe('waiting');
        expect(
            pickPreview(
                [
                    entry({
                        states: ['success'],
                        url: 'https://pr-1-chipin-app-preview.olegbalah.workers.dev',
                    }),
                ],
                SHA,
            ).status,
        ).toBe('waiting');
        expect(pickPreview([entry({ states: ['success'], versionId: null })], SHA).status).toBe(
            'waiting',
        );
        expect(
            pickPreview([entry({ states: ['success'], url: 'https://chipin.one' })], SHA).status,
        ).toBe('waiting');
    });

    test('waits for a deployment without a status', () => {
        expect(pickPreview([entry({ states: [] })], SHA).status).toBe('waiting');
    });

    test.each(['failure', 'error'])('refuses a commit whose upload ended as %s', state => {
        expect(pickPreview([entry({ states: [state] })], SHA)).toEqual({
            status: 'refused',
            reason: `${ENVIRONMENT} ${state}: Workers upload failed`,
        });
    });

    test('keeps the URL of a success that a newer deployment made inactive', () => {
        expect(pickPreview([entry({ states: ['inactive', 'success'] })], SHA)).toEqual({
            status: 'ready',
            url: PREVIEW,
        });
    });

    test('a later successful upload of the same commit wins over a failed one', () => {
        const older = entry({ id: 1, states: ['failure'] });
        expect(pickPreview([older, entry({ id: 2, states: ['success'] })], SHA).status).toBe(
            'ready',
        );
        expect(pickPreview([older, entry({ id: 2, states: [] })], SHA).status).toBe('waiting');
    });
});

describe('waitForPreview', () => {
    test('polls until the preview is ready', async () => {
        const readDeployments = vi
            .fn()
            .mockResolvedValueOnce([])
            .mockResolvedValueOnce([entry({ states: [] })])
            .mockResolvedValueOnce([entry({ states: ['success'] })]);
        const sleep = vi.fn(() => Promise.resolve());

        await expect(
            waitForPreview({ sha: SHA, readDeployments, sleep, now: () => 0 }),
        ).resolves.toBe(PREVIEW);
        expect(readDeployments).toHaveBeenCalledTimes(3);
        expect(sleep).toHaveBeenCalledTimes(2);
    });

    test('stops at once on a failed upload', async () => {
        const readDeployments = vi.fn().mockResolvedValue([entry({ states: ['error'] })]);
        const error = await waitForPreview({
            sha: SHA,
            readDeployments,
            sleep: vi.fn(),
            now: () => 0,
        }).catch(caught => caught);
        expect(error).toBeInstanceOf(PreviewRefusedError);
        expect(error.message).toMatch(/upload of .* failed: Workers Preview – chipin-app error/);
    });

    test('stops when the wait runs out', async () => {
        let time = 0;
        const sleep = vi.fn(ms => {
            time += ms;
            return Promise.resolve();
        });
        const readDeployments = vi.fn().mockResolvedValue([]);
        await expect(
            waitForPreview({
                sha: SHA,
                readDeployments,
                sleep,
                now: () => time,
                timeoutMs: 60_000,
                intervalMs: 20_000,
            }),
        ).rejects.toThrow(/No successful Workers preview .* after 1 min/);
        // Reads at 0, 20, 40 and 60 s; one more wait would pass the deadline.
        expect(readDeployments).toHaveBeenCalledTimes(4);
    });

    test('keeps waiting through a transient GitHub error', async () => {
        const readDeployments = vi
            .fn()
            .mockRejectedValueOnce(new TransientGitHubError('GitHub GET /x returned HTTP 502.'))
            .mockResolvedValueOnce([entry({ states: ['success'] })]);
        const log = vi.fn();
        await expect(
            waitForPreview({ sha: SHA, readDeployments, sleep: vi.fn(), now: () => 0, log }),
        ).resolves.toBe(PREVIEW);
        expect(log).toHaveBeenCalledWith(expect.stringContaining('HTTP 502'));
    });

    test('fails at once on any other error', async () => {
        const readDeployments = vi
            .fn()
            .mockRejectedValue(new Error('GitHub GET /x returned HTTP 403.'));
        const sleep = vi.fn();
        await expect(
            waitForPreview({ sha: SHA, readDeployments, sleep, now: () => 0 }),
        ).rejects.toThrow(/HTTP 403/);
        expect(sleep).not.toHaveBeenCalled();
    });

    test('rejects a short or uppercase SHA', async () => {
        const readDeployments = vi.fn();
        await expect(waitForPreview({ sha: 'abc123', readDeployments })).rejects.toThrow(
            /full 40-character/,
        );
        await expect(waitForPreview({ sha: SHA.toUpperCase(), readDeployments })).rejects.toThrow(
            /full 40-character/,
        );
        expect(readDeployments).not.toHaveBeenCalled();
    });
});

// chipin-frontend#1114: the app preview of a commit without app inputs may be missing.
const EARLIER = 'c'.repeat(40);
const EARLIEST = 'd'.repeat(40);
const OLDEST = 'e'.repeat(40);

describe('previewCandidates', () => {
    const commits = [OLDEST, EARLIEST, EARLIER, SHA].map(sha => ({ sha }));
    const compare = filesByBase =>
        vi.fn(base =>
            Promise.resolve({ status: 'ahead', complete: true, paths: filesByBase[base] ?? [] }),
        );

    test('adds earlier commits while their diff to the head has no app input', async () => {
        const compareFiles = compare({
            [EARLIER]: ['docs/e2e-tests.md'],
            [EARLIEST]: ['docs/e2e-tests.md', '.github/workflows/ci.yml'],
            [OLDEST]: ['docs/e2e-tests.md', 'apps/app/src/app/pwa/sw.ts'],
        });
        await expect(previewCandidates({ head: SHA, commits, compareFiles })).resolves.toEqual([
            SHA,
            EARLIER,
            EARLIEST,
        ]);
        expect(compareFiles).toHaveBeenCalledTimes(3);
        expect(compareFiles).toHaveBeenCalledWith(EARLIER, SHA);
    });

    test('stops at the first app input, a truncated file list or the limit', async () => {
        await expect(
            previewCandidates({
                head: SHA,
                commits,
                compareFiles: compare({ [EARLIER]: ['apps/app/e2e/sw.spec.ts'] }),
            }),
        ).resolves.toEqual([SHA]);
        await expect(
            previewCandidates({
                head: SHA,
                commits,
                compareFiles: vi.fn(() =>
                    Promise.resolve({ status: 'ahead', complete: false, paths: [] }),
                ),
            }),
        ).resolves.toEqual([SHA]);
        // A force-push: the earlier commit is no longer an ancestor of the head.
        await expect(
            previewCandidates({
                head: SHA,
                commits,
                compareFiles: vi.fn(() =>
                    Promise.resolve({ status: 'diverged', complete: true, paths: [] }),
                ),
            }),
        ).resolves.toEqual([SHA]);
        await expect(
            previewCandidates({ head: SHA, commits, compareFiles: compare({}), max: 2 }),
        ).resolves.toEqual([SHA, EARLIER]);
    });

    test('is only the head when the head is not among the commits', async () => {
        const compareFiles = vi.fn();
        await expect(
            previewCandidates({ head: SHA, commits: [{ sha: OLDEST }], compareFiles }),
        ).resolves.toEqual([SHA]);
        expect(compareFiles).not.toHaveBeenCalled();
    });
});

describe('waitForCandidatePreview', () => {
    const byCommit = entries => vi.fn(sha => Promise.resolve(entries[sha] ?? []));

    test('takes an earlier commit preview when the head has none', async () => {
        const readDeployments = byCommit({
            [EARLIER]: [entry({ sha: EARLIER, states: ['success'] })],
        });
        await expect(
            waitForCandidatePreview({
                candidates: [SHA, EARLIER],
                readDeployments,
                sleep: vi.fn(),
                now: () => 0,
            }),
        ).resolves.toEqual({ sha: EARLIER, url: PREVIEW });
    });

    test('prefers the head when both are ready', async () => {
        const readDeployments = byCommit({
            [SHA]: [entry({ states: ['success'] })],
            [EARLIER]: [entry({ sha: EARLIER, states: ['success'] })],
        });
        await expect(
            waitForCandidatePreview({ candidates: [SHA, EARLIER], readDeployments }),
        ).resolves.toEqual({ sha: SHA, url: PREVIEW });
        expect(readDeployments).toHaveBeenCalledTimes(1);
    });

    test('a failed head upload does not stop the wait while another candidate has none yet', async () => {
        const readDeployments = vi
            .fn()
            .mockResolvedValueOnce([entry({ states: ['failure'] })])
            .mockResolvedValueOnce([])
            .mockResolvedValueOnce([entry({ states: ['failure'] })])
            .mockResolvedValueOnce([entry({ sha: EARLIER, states: ['success'] })]);
        const sleep = vi.fn(() => Promise.resolve());
        await expect(
            waitForCandidatePreview({
                candidates: [SHA, EARLIER],
                readDeployments,
                sleep,
                now: () => 0,
            }),
        ).resolves.toEqual({ sha: EARLIER, url: PREVIEW });
        expect(sleep).toHaveBeenCalledTimes(1);
    });

    test.each(['failure', 'error'])(
        'stops at once when the upload of every candidate failed (%s)',
        async state => {
            const sleep = vi.fn();
            const error = await waitForCandidatePreview({
                candidates: [SHA, EARLIER],
                readDeployments: byCommit({
                    [SHA]: [entry({ states: [state] })],
                    [EARLIER]: [entry({ sha: EARLIER, states: ['failure'] })],
                }),
                sleep,
                now: () => 0,
            }).catch(caught => caught);
            expect(error).toBeInstanceOf(PreviewRefusedError);
            expect(error.message).toContain(
                `or an earlier commit with the same app inputs (${EARLIER}) failed: ${ENVIRONMENT} ${state}: Workers upload failed`,
            );
            expect(sleep).not.toHaveBeenCalled();
        },
    );

    test('a failure without a description says so', async () => {
        const error = await waitForCandidatePreview({
            candidates: [SHA],
            readDeployments: byCommit({
                [SHA]: [entry({ states: ['failure'], description: null })],
            }),
            sleep: vi.fn(),
            now: () => 0,
        }).catch(caught => caught);
        expect(error).toBeInstanceOf(PreviewRefusedError);
        expect(error.message).toContain(`${ENVIRONMENT} failure: no description`);
    });

    test('no Deployment waits until the wait runs out', async () => {
        let time = 0;
        const sleep = vi.fn(ms => {
            time += ms;
            return Promise.resolve();
        });
        await expect(
            waitForCandidatePreview({
                candidates: [SHA],
                readDeployments: byCommit({}),
                sleep,
                now: () => time,
                timeoutMs: 60_000,
                intervalMs: 20_000,
            }),
        ).rejects.toThrow(/No successful Workers preview .* after 1 min/);
    });

    test('rejects an empty or malformed candidate list', async () => {
        await expect(
            waitForCandidatePreview({ candidates: [], readDeployments: vi.fn() }),
        ).rejects.toThrow(/No commit/);
        await expect(
            waitForCandidatePreview({ candidates: [SHA, 'abc'], readDeployments: vi.fn() }),
        ).rejects.toThrow(/full 40-character/);
    });
});

describe('readPullNumber', () => {
    test('reads the event on pull_request and the dispatched number, not a SHA', async () => {
        const readEvent = vi.fn(() => Promise.resolve({ pull_request: { number: 1114 } }));
        await expect(
            readPullNumber({ EVENT_NAME: 'pull_request', GITHUB_EVENT_PATH: 'e' }, readEvent),
        ).resolves.toBe('1114');
        await expect(
            readPullNumber(
                { EVENT_NAME: 'pull_request', GITHUB_EVENT_PATH: 'e' },
                vi.fn(() => Promise.resolve({ pull_request: { number: '1; x' } })),
            ),
        ).resolves.toBeUndefined();
        await expect(
            readPullNumber({ EVENT_NAME: 'workflow_dispatch', INPUT_TARGET: ' 780 ' }),
        ).resolves.toBe('780');
        await expect(
            readPullNumber({ EVENT_NAME: 'workflow_dispatch', INPUT_TARGET: SHA }),
        ).resolves.toBeUndefined();
    });
});

const REPO = 'ChipIn-one/chipin-frontend';
const ok = body => Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve(body) });
const ENVIRONMENT_QUERY = encodeURIComponent(ENVIRONMENT);
const deploymentsApi = (
    statuses = [{ state: 'success', creator: { login: BOT }, environment_url: PREVIEW }],
) =>
    vi.fn(url =>
        url.includes('/statuses')
            ? ok(statuses)
            : ok([
                  {
                      id: 7913122560,
                      sha: SHA,
                      environment: ENVIRONMENT,
                      creator: { login: BOT },
                      payload: { worker: 'chipin-app-preview', version_id: VERSION_ID },
                  },
              ]),
    );

describe('createGitHubClient', () => {
    const client = fetchImpl =>
        createGitHubClient({ repository: REPO, token: 'test-token', fetchImpl });

    test('reads the commit Preview deployments and their statuses with the token and a timeout', async () => {
        const fetchImpl = deploymentsApi();
        await expect(client(fetchImpl).readDeployments(SHA)).resolves.toHaveLength(1);
        expect(fetchImpl.mock.calls.map(([url]) => url)).toEqual([
            `https://api.github.com/repos/${REPO}/deployments?sha=${SHA}&environment=${ENVIRONMENT_QUERY}&per_page=100`,
            `https://api.github.com/repos/${REPO}/deployments/7913122560/statuses?per_page=100`,
        ]);
        const [, init] = fetchImpl.mock.calls[0];
        expect(init.headers.Authorization).toBe('Bearer test-token');
        expect(init.signal).toBeInstanceOf(AbortSignal);
    });

    test.each([429, 500, 502, 503])('HTTP %i is transient', async status => {
        const fetchImpl = vi.fn(() => Promise.resolve({ ok: false, status }));
        const error = await client(fetchImpl)
            .readDeployments(SHA)
            .catch(caught => caught);
        expect(error).toBeInstanceOf(TransientGitHubError);
        expect(error.message).toContain(`HTTP ${status}`);
    });

    test.each([
        ['a network error', new TypeError('fetch failed')],
        ['a timeout', new DOMException('The operation timed out.', 'TimeoutError')],
    ])('%s is transient', async (_, failure) => {
        const fetchImpl = vi.fn(() => Promise.reject(failure));
        await expect(client(fetchImpl).readDeployments(SHA)).rejects.toBeInstanceOf(
            TransientGitHubError,
        );
    });

    test.each([401, 403, 404, 422])(
        'HTTP %i fails for good, without echoing the body',
        async status => {
            const fetchImpl = vi.fn(() =>
                Promise.resolve({ ok: false, status, text: () => 'secret' }),
            );
            const error = await client(fetchImpl)
                .readDeployments(SHA)
                .catch(caught => caught);
            expect(error).not.toBeInstanceOf(TransientGitHubError);
            expect(error.message).toBe(
                `GitHub GET /deployments?sha=${SHA}&environment=${ENVIRONMENT_QUERY}&per_page=100 returned HTTP ${status}.`,
            );
        },
    );

    test('reads the pull request commits and the compared files, renames included', async () => {
        const fetchImpl = vi.fn(url =>
            url.includes('/compare/')
                ? ok({
                      status: 'ahead',
                      files: [
                          { filename: 'docs/a.md' },
                          { filename: 'docs/b.md', previous_filename: 'apps/app/b.md' },
                      ],
                  })
                : ok([{ sha: SHA }]),
        );
        const github = client(fetchImpl);
        await expect(github.readPullCommits('780')).resolves.toEqual([{ sha: SHA }]);
        await expect(github.compareFiles(EARLIER, SHA)).resolves.toEqual({
            status: 'ahead',
            complete: true,
            paths: ['docs/a.md', 'docs/b.md', 'apps/app/b.md'],
        });
        expect(fetchImpl.mock.calls.map(([url]) => url)).toEqual([
            `https://api.github.com/repos/${REPO}/pulls/780/commits?per_page=100`,
            `https://api.github.com/repos/${REPO}/compare/${EARLIER}...${SHA}`,
        ]);
        const many = vi.fn(() =>
            ok({ files: Array.from({ length: 300 }, (_, i) => ({ filename: `docs/${i}.md` })) }),
        );
        await expect(client(many).compareFiles(EARLIER, SHA)).resolves.toMatchObject({
            complete: false,
        });
        await expect(client(vi.fn(() => ok({}))).compareFiles(EARLIER, SHA)).rejects.toThrow(
            /no file list/,
        );
    });

    test('requires a repository and a token', () => {
        expect(() => createGitHubClient({ repository: 'x', token: 't' })).toThrow();
        expect(() => createGitHubClient({ repository: 'a/b', token: '' })).toThrow();
    });
});

describe('resolveTargetSha', () => {
    const base = {
        repository: REPO,
        readPull: vi.fn(),
        isOnBranch: vi.fn(),
    };

    test('takes the pull request head on pull_request', async () => {
        await expect(
            resolveTargetSha({ ...base, eventName: 'pull_request', prHeadSha: SHA }),
        ).resolves.toBe(SHA);
        await expect(
            resolveTargetSha({ ...base, eventName: 'pull_request', prHeadSha: 'main' }),
        ).rejects.toThrow(/full 40-character/);
    });

    test('takes the head of a dispatched pull request of this repository', async () => {
        const readPull = vi.fn(() =>
            Promise.resolve({ head: { sha: SHA, repo: { full_name: REPO } } }),
        );
        await expect(
            resolveTargetSha({
                ...base,
                readPull,
                eventName: 'workflow_dispatch',
                target: ' 780 ',
            }),
        ).resolves.toBe(SHA);
        expect(readPull).toHaveBeenCalledWith('780');
    });

    test('refuses a dispatched pull request from a fork', async () => {
        const readPull = vi.fn(() =>
            Promise.resolve({ head: { sha: SHA, repo: { full_name: 'someone/chipin-frontend' } } }),
        );
        await expect(
            resolveTargetSha({ ...base, readPull, eventName: 'workflow_dispatch', target: '780' }),
        ).rejects.toThrow(/does not come from ChipIn-one\/chipin-frontend/);
    });

    test('takes a dispatched SHA only when a branch contains it', async () => {
        const dispatch = isOnBranch =>
            resolveTargetSha({ ...base, isOnBranch, eventName: 'workflow_dispatch', target: SHA });
        await expect(dispatch(vi.fn(() => Promise.resolve(true)))).resolves.toBe(SHA);
        await expect(dispatch(vi.fn(() => Promise.resolve(false)))).rejects.toThrow(
            /not reachable from a branch/,
        );
    });

    test.each(['', 'abc123', SHA.toUpperCase(), '0', '#780', '780; rm -rf /'])(
        'refuses the dispatch target %j',
        async target => {
            await expect(
                resolveTargetSha({ ...base, eventName: 'workflow_dispatch', target }),
            ).rejects.toThrow(/pull request number or a full/);
        },
    );

    test('refuses other events', async () => {
        await expect(resolveTargetSha({ ...base, eventName: 'push' })).rejects.toThrow(
            /Unsupported event/,
        );
    });
});

describe('retryTransient', () => {
    test('retries transient errors and returns the first answer', async () => {
        const read = vi
            .fn()
            .mockRejectedValueOnce(new TransientGitHubError('HTTP 503'))
            .mockResolvedValueOnce('pull');
        const sleep = vi.fn(() => Promise.resolve());
        await expect(retryTransient(read, { sleep, now: () => 0 })).resolves.toBe('pull');
        expect(read).toHaveBeenCalledTimes(2);
        expect(sleep).toHaveBeenCalledTimes(1);
    });

    test('rethrows any other error at once', async () => {
        const read = vi.fn().mockRejectedValue(new Error('HTTP 404'));
        const sleep = vi.fn();
        await expect(retryTransient(read, { sleep, now: () => 0 })).rejects.toThrow('HTTP 404');
        expect(sleep).not.toHaveBeenCalled();
    });

    test('gives up after its time limit', async () => {
        let time = 0;
        const sleep = vi.fn(ms => {
            time += ms;
            return Promise.resolve();
        });
        const read = vi.fn().mockRejectedValue(new TransientGitHubError('HTTP 502'));
        await expect(
            retryTransient(read, { sleep, now: () => time, timeoutMs: 40_000, intervalMs: 20_000 }),
        ).rejects.toBeInstanceOf(TransientGitHubError);
        expect(read).toHaveBeenCalledTimes(3);
    });
});

describe('createBranchCheck', () => {
    test('asks git which remote branches contain the commit', async () => {
        const git = vi.fn(() => Promise.resolve('  origin/master\n'));
        await expect(createBranchCheck(git)(SHA)).resolves.toBe(true);
        expect(git).toHaveBeenCalledWith(['branch', '--remotes', '--contains', SHA]);
    });

    test('is false when no branch contains it or git does not know it', async () => {
        await expect(createBranchCheck(() => Promise.resolve(''))(SHA)).resolves.toBe(false);
        await expect(
            createBranchCheck(() => Promise.reject(new Error('malformed object name')))(SHA),
        ).resolves.toBe(false);
    });
});

describe('main', () => {
    const outputFile = () => join(mkdtempSync(join(tmpdir(), 'e2e-sw-')), 'output');
    const env = overrides => ({
        GITHUB_OUTPUT: outputFile(),
        GITHUB_REPOSITORY: REPO,
        GITHUB_TOKEN: 'test-token',
        ...overrides,
    });
    const prEvent = (sha = SHA) => {
        const path = join(mkdtempSync(join(tmpdir(), 'e2e-sw-event-')), 'event.json');
        writeFileSync(path, JSON.stringify({ pull_request: { head: { sha } } }));
        return path;
    };

    test('reads the pull request head from the event payload, only on pull_request', async () => {
        await expect(
            readPrHeadSha({ EVENT_NAME: 'pull_request', GITHUB_EVENT_PATH: prEvent() }),
        ).resolves.toBe(SHA);
        await expect(readPrHeadSha({ EVENT_NAME: 'pull_request' })).rejects.toThrow(
            /GITHUB_EVENT_PATH/,
        );
        const readEvent = vi.fn();
        await expect(
            readPrHeadSha({ EVENT_NAME: 'workflow_dispatch', GITHUB_EVENT_PATH: 'x' }, readEvent),
        ).resolves.toBeUndefined();
        expect(readEvent).not.toHaveBeenCalled();
    });

    test('the workflow passes no pull request head expression to the resolver', () => {
        expect(readFileSync('.github/workflows/e2e-sw.yml', 'utf8')).not.toMatch(
            /PR_HEAD_SHA|pull_request\.head\.sha/,
        );
    });

    test('resolves the pull request head and its Preview through the GitHub API', async () => {
        const vars = env({ EVENT_NAME: 'pull_request', GITHUB_EVENT_PATH: prEvent() });
        await expect(main({ env: vars, fetchImpl: deploymentsApi() })).resolves.toEqual({
            sha: SHA,
            url: PREVIEW,
        });
        expect(readFileSync(vars.GITHUB_OUTPUT, 'utf8')).toBe(
            `skip=false\nrevision=${SHA}\nurl=${PREVIEW}\n`,
        );
    });

    test('a dispatch override is allowlisted, warned about and skips the deployment lookup', async () => {
        const vars = env({
            EVENT_NAME: 'workflow_dispatch',
            INPUT_TARGET: SHA,
            PREVIEW_URL: ` ${PREVIEW}/ `,
        });
        const fetchImpl = vi.fn();
        const log = vi.fn();
        await main({ env: vars, fetchImpl, git: () => Promise.resolve('origin/master'), log });
        expect(readFileSync(vars.GITHUB_OUTPUT, 'utf8')).toBe(
            `skip=false\nrevision=${SHA}\nurl=${PREVIEW}\n`,
        );
        expect(fetchImpl).not.toHaveBeenCalled();
        expect(log).toHaveBeenCalledWith(expect.stringMatching(/^::warning .*not checked against/));
    });

    test('refuses an override outside the allowlist', async () => {
        await expect(
            main({
                env: env({
                    EVENT_NAME: 'workflow_dispatch',
                    INPUT_TARGET: SHA,
                    PREVIEW_URL: 'https://app.chipin.one',
                }),
                git: () => Promise.resolve('origin/master'),
            }),
        ).rejects.toThrow(/not allowlisted/);
    });

    test('retries a transient error while reading a dispatched pull request', async () => {
        const vars = env({ EVENT_NAME: 'workflow_dispatch', INPUT_TARGET: '780' });
        let pullReads = 0;
        const api = deploymentsApi();
        const fetchImpl = vi.fn((url, init) => {
            if (url.endsWith('/pulls/780')) {
                pullReads += 1;
                return pullReads === 1
                    ? Promise.resolve({ ok: false, status: 502 })
                    : ok({ head: { sha: SHA, repo: { full_name: REPO } } });
            }
            return api(url, init);
        });
        const sleep = vi.fn(() => Promise.resolve());
        await expect(main({ env: vars, fetchImpl, sleep })).resolves.toEqual({
            sha: SHA,
            url: PREVIEW,
        });
        expect(pullReads).toBe(2);
        expect(sleep).toHaveBeenCalledTimes(1);
    });

    test('tests an earlier pull request commit when the head has no preview', async () => {
        const path = join(mkdtempSync(join(tmpdir(), 'e2e-sw-event-')), 'event.json');
        writeFileSync(path, JSON.stringify({ pull_request: { number: 1114, head: { sha: SHA } } }));
        const vars = env({ EVENT_NAME: 'pull_request', GITHUB_EVENT_PATH: path });
        const fetchImpl = vi.fn(url => {
            if (url.endsWith('/pulls/1114/commits?per_page=100')) {
                return ok([{ sha: EARLIER }, { sha: SHA }]);
            }
            if (url.includes('/compare/')) {
                return ok({ status: 'ahead', files: [{ filename: 'docs/e2e-tests.md' }] });
            }
            if (url.includes(`/deployments?sha=${EARLIER}`)) {
                return ok([entry({ id: 2, sha: EARLIER }).deployment]);
            }
            if (url.includes('/deployments/2/statuses')) {
                return ok(entry({ id: 2, sha: EARLIER, states: ['success'] }).statuses);
            }
            return ok([]);
        });
        const log = vi.fn();
        await expect(main({ env: vars, fetchImpl, log })).resolves.toEqual({
            sha: EARLIER,
            url: PREVIEW,
        });
        expect(readFileSync(vars.GITHUB_OUTPUT, 'utf8')).toBe(
            `skip=false\nrevision=${EARLIER}\nurl=${PREVIEW}\n`,
        );
        expect(log).toHaveBeenCalledWith(
            expect.stringMatching(/^::notice title=Earlier Preview::/),
        );
    });

    test('falls back to the head alone when the pull request commits cannot be read', async () => {
        const path = join(mkdtempSync(join(tmpdir(), 'e2e-sw-event-')), 'event.json');
        writeFileSync(path, JSON.stringify({ pull_request: { number: 1114, head: { sha: SHA } } }));
        const api = deploymentsApi();
        const fetchImpl = vi.fn((url, init) =>
            url.includes('/pulls/') ? Promise.resolve({ ok: false, status: 403 }) : api(url, init),
        );
        const log = vi.fn();
        await expect(
            main({
                env: env({ EVENT_NAME: 'pull_request', GITHUB_EVENT_PATH: path }),
                fetchImpl,
                log,
            }),
        ).resolves.toEqual({ sha: SHA, url: PREVIEW });
        expect(log).toHaveBeenCalledWith(expect.stringMatching(/^::warning title=Only the head/));
    });

    // The upload failed: our Deployment's newest status is `failure`.
    const refusedApi = (description = 'Workers upload failed') => {
        const failed = entry({ states: ['failure'], description });
        return vi.fn(url =>
            url.includes('/statuses')
                ? ok(failed.statuses)
                : url.includes(`/deployments?sha=${SHA}`)
                  ? ok([failed.deployment])
                  : ok([]),
        );
    };

    test('a pull request whose upload failed ends with skip and a warning', async () => {
        const vars = env({ EVENT_NAME: 'pull_request', GITHUB_EVENT_PATH: prEvent() });
        const log = vi.fn();
        const sleep = vi.fn();
        await expect(main({ env: vars, fetchImpl: refusedApi(), sleep, log })).resolves.toEqual({
            sha: SHA,
            url: undefined,
            skipped: true,
        });
        expect(readFileSync(vars.GITHUB_OUTPUT, 'utf8')).toBe(`skip=true\nrevision=${SHA}\nurl=\n`);
        expect(log).toHaveBeenCalledWith(
            expect.stringMatching(
                /^::warning title=No app Preview::.*Workers Preview – chipin-app failure: Workers upload failed/,
            ),
        );
        expect(sleep).not.toHaveBeenCalled();
    });

    test('the warning keeps the description on one line and escapes it', async () => {
        const vars = env({ EVENT_NAME: 'pull_request', GITHUB_EVENT_PATH: prEvent() });
        const log = vi.fn();
        await main({ env: vars, fetchImpl: refusedApi('100% used\r\n::error::x'), log });
        const warning = log.mock.calls
            .map(([line]) => line)
            .find(line => line.startsWith('::warning'));
        expect(warning).toContain('100%25 used : :error: :x');
        expect(warning).not.toMatch(/[\r\n]/);
    });

    test('a dispatched run whose upload failed fails at once', async () => {
        const vars = env({ EVENT_NAME: 'workflow_dispatch', INPUT_TARGET: SHA });
        const sleep = vi.fn();
        await expect(
            main({
                env: vars,
                fetchImpl: refusedApi(),
                git: () => Promise.resolve('origin/master'),
                sleep,
            }),
        ).rejects.toThrow(/upload of .* failed: Workers Preview – chipin-app failure/);
        expect(readFileSync(vars.GITHUB_OUTPUT, { encoding: 'utf8', flag: 'a+' })).toBe('');
        expect(sleep).not.toHaveBeenCalled();
    });

    // §5.1: a Dependabot pull request gets a preview only by maintainer dispatch.
    test.each([
        { user: { login: 'dependabot[bot]' }, head: { sha: SHA, ref: 'deps/x' } },
        {
            user: { login: 'syllik' },
            head: { sha: SHA, ref: 'dependabot/npm_and_yarn/vite-8.1.0' },
        },
    ])('refuses a Dependabot pull request at once with skip', async pullRequest => {
        expect(isDependabotPull(pullRequest)).toBe(true);
        const path = join(mkdtempSync(join(tmpdir(), 'e2e-sw-event-')), 'event.json');
        writeFileSync(path, JSON.stringify({ pull_request: pullRequest }));
        const vars = env({ EVENT_NAME: 'pull_request', GITHUB_EVENT_PATH: path });
        const fetchImpl = vi.fn();
        const log = vi.fn();
        await expect(main({ env: vars, fetchImpl, log })).resolves.toEqual({
            sha: SHA,
            url: undefined,
            skipped: true,
        });
        expect(readFileSync(vars.GITHUB_OUTPUT, 'utf8')).toBe(`skip=true\nrevision=${SHA}\nurl=\n`);
        expect(fetchImpl).not.toHaveBeenCalled();
        expect(log).toHaveBeenCalledWith(expect.stringMatching(/^::notice .*maintainer dispatch/));
    });

    test('a pull request of a person is not Dependabot', () => {
        expect(
            isDependabotPull({ user: { login: 'syllik' }, head: { ref: 'feat/issue-1-x' } }),
        ).toBe(false);
        expect(isDependabotPull(undefined)).toBe(false);
    });

    test('ignores PREVIEW_URL on pull_request', async () => {
        const vars = env({
            EVENT_NAME: 'pull_request',
            GITHUB_EVENT_PATH: prEvent(),
            PREVIEW_URL: 'https://app.chipin.one',
        });
        await expect(main({ env: vars, fetchImpl: deploymentsApi() })).resolves.toEqual({
            sha: SHA,
            url: PREVIEW,
        });
    });
});

// The pull request check (chipin-frontend#1114): the run ends when the pull request as a whole
// builds no app preview, by the same rule the Workers build runs (scripts/deploy-scope.mjs).
const BASE_SHA = 'f'.repeat(40);
const MERGE_BASE = '1'.repeat(40);
const realLockfile = readFileSync('package-lock.json', 'utf8');
const realManifest = readFileSync('package.json', 'utf8');

/** The lockfile with the installed version of `name` bumped. */
const bumped = name => {
    const lockfile = JSON.parse(realLockfile);
    const entry = lockfile.packages[`node_modules/${name}`];
    lockfile.packages[`node_modules/${name}`] = {
        ...entry,
        version: `${entry.version}-next`,
        integrity: 'sha512-next',
    };
    return JSON.stringify(lockfile);
};

const pullGit = ({ changed, headLockfile = realLockfile, failMergeBase = false }) =>
    vi.fn(args => {
        const [command] = args;
        if (command === 'merge-base') {
            if (failMergeBase) throw new Error('unknown revision');
            return `${MERGE_BASE}\n`;
        }
        if (command === 'diff') return changed.map(path => `${path}\0`).join('');
        if (command === 'rev-parse') return '';
        if (command === 'log') return 'chore(deps): bump\n';
        if (command === 'show') {
            const [rev, path] = args[1].split(':');
            if (path === 'package.json') return realManifest;
            if (path === 'package-lock.json') return rev === SHA ? headLockfile : realLockfile;
        }
        throw new Error(`unexpected git ${args.join(' ')}`);
    });

describe('pullBuildsApp', () => {
    const decide = (git, headRef = 'feat/issue-1-x') =>
        pullBuildsApp({ baseSha: BASE_SHA, head: SHA, headRef, git });

    test('a test file under a globbed filter directory builds no app Preview', () => {
        const git = pullGit({ changed: ['apps/app/src/app/pwa/registerSW.test.ts'] });
        expect(decide(git)).toMatchObject({ build: false });
        expect(git).toHaveBeenCalledWith(['merge-base', BASE_SHA, SHA]);
        expect(git).toHaveBeenCalledWith(['log', '-1', '--format=%B', SHA]);
        expect(git).toHaveBeenCalledWith([
            'diff',
            '--name-only',
            '-z',
            '--no-renames',
            MERGE_BASE,
            SHA,
        ]);
    });

    test('a Dependabot bump of a tool the app build does not load builds no app Preview', () => {
        const git = pullGit({
            changed: ['package.json', 'package-lock.json'],
            headLockfile: bumped('prettier'),
        });
        expect(decide(git, 'dependabot/npm_and_yarn/prettier-3.10.2')).toMatchObject({
            build: false,
        });
    });

    test('a Dependabot bump of a package the app build loads builds it', () => {
        const git = pullGit({
            changed: ['package-lock.json'],
            headLockfile: bumped('react'),
        });
        expect(decide(git, 'dependabot/npm_and_yarn/react-19.4.0')).toMatchObject({
            build: true,
            reason: expect.stringMatching(/react/),
        });
    });

    test('an app source change or a Worker file builds it, an undecidable case builds too', () => {
        expect(decide(pullGit({ changed: ['apps/app/src/app/pwa/sw.ts'] })).build).toBe(true);
        expect(decide(pullGit({ changed: ['apps/app/cloudflare/worker.ts'] })).build).toBe(true);
        expect(decide(pullGit({ changed: [], failMergeBase: true }))).toMatchObject({
            build: true,
            reason: expect.stringMatching(/cannot decide/),
        });
    });

    test('a malformed base or head throws (the caller then waits)', () => {
        expect(() =>
            pullBuildsApp({
                baseSha: 'abc',
                head: SHA,
                headRef: 'x',
                git: pullGit({ changed: [] }),
            }),
        ).toThrow(/full 40-character/);
    });
});

describe('main with the pull request check', () => {
    const outputFile = () => join(mkdtempSync(join(tmpdir(), 'e2e-sw-')), 'output');
    const prEnv = () => {
        const path = join(mkdtempSync(join(tmpdir(), 'e2e-sw-event-')), 'event.json');
        writeFileSync(
            path,
            JSON.stringify({
                pull_request: {
                    number: 1114,
                    base: { sha: BASE_SHA },
                    head: { sha: SHA, ref: 'feat/issue-1114-prettier' },
                },
            }),
        );
        return {
            GITHUB_OUTPUT: outputFile(),
            GITHUB_REPOSITORY: REPO,
            GITHUB_TOKEN: 'test-token',
            EVENT_NAME: 'pull_request',
            GITHUB_EVENT_PATH: path,
        };
    };

    test('ends without a Preview when the pull request builds no app Preview', async () => {
        const vars = prEnv();
        const fetchImpl = vi.fn();
        const log = vi.fn();
        const gitSync = pullGit({ changed: ['apps/app/src/app/pwa/registerSW.test.ts'] });
        await expect(main({ env: vars, fetchImpl, gitSync, log })).resolves.toEqual({
            sha: SHA,
            url: undefined,
            skipped: true,
        });
        expect(readFileSync(vars.GITHUB_OUTPUT, 'utf8')).toBe(`skip=true\nrevision=${SHA}\nurl=\n`);
        expect(fetchImpl).not.toHaveBeenCalled();
        expect(log).toHaveBeenCalledWith(expect.stringMatching(/^::notice title=No app Preview::/));
    });

    test('waits for the Preview when the pull request builds the app', async () => {
        const vars = prEnv();
        const gitSync = pullGit({ changed: ['package-lock.json'], headLockfile: bumped('react') });
        await expect(main({ env: vars, fetchImpl: deploymentsApi(), gitSync })).resolves.toEqual({
            sha: SHA,
            url: PREVIEW,
        });
        expect(readFileSync(vars.GITHUB_OUTPUT, 'utf8')).toBe(
            `skip=false\nrevision=${SHA}\nurl=${PREVIEW}\n`,
        );
    });

    test('an undecidable check falls through to the wait, never to a skip', async () => {
        const vars = prEnv();
        const gitSync = pullGit({ changed: [], failMergeBase: true });
        await expect(main({ env: vars, fetchImpl: deploymentsApi(), gitSync })).resolves.toEqual({
            sha: SHA,
            url: PREVIEW,
        });
    });

    test('a malformed pull request base falls through to the wait, never to a skip', async () => {
        const vars = prEnv();
        const log = vi.fn();
        const gitSync = vi.fn(() => {
            throw new Error('git is gone');
        });
        const readEvent = path =>
            Promise.resolve(JSON.parse(readFileSync(path, 'utf8'))).then(event => ({
                pull_request: { ...event.pull_request, base: { sha: 'not-a-sha' } },
            }));
        await expect(
            main({ env: vars, fetchImpl: deploymentsApi(), gitSync, log, readEvent }),
        ).resolves.toEqual({ sha: SHA, url: PREVIEW });
        expect(gitSync).not.toHaveBeenCalled();
    });

    test('warns when the pull request has more commits than one page', async () => {
        const vars = prEnv();
        const log = vi.fn();
        const gitSync = pullGit({ changed: ['apps/app/src/app/pwa/sw.ts'] });
        const api = deploymentsApi();
        const fetchImpl = vi.fn((url, init) =>
            url.includes('/pulls/1114/commits')
                ? ok(Array.from({ length: 100 }, () => ({ sha: OLDEST })))
                : api(url, init),
        );
        await expect(main({ env: vars, fetchImpl, gitSync, log })).resolves.toEqual({
            sha: SHA,
            url: PREVIEW,
        });
        expect(log).toHaveBeenCalledWith(
            expect.stringMatching(/^::warning title=Long pull request::/),
        );
    });
});

describe('e2e-sw workflow', () => {
    const text = readFileSync('.github/workflows/e2e-sw.yml', 'utf8');
    const workflow = parse(text);
    const { resolve, 'e2e-sw': e2e } = workflow.jobs;
    const allSteps = [...resolve.steps, ...e2e.steps];
    const minutes = job => job.steps.reduce((sum, step) => sum + step['timeout-minutes'], 0);

    test('runs on pull requests into master for the service worker paths and by hand', () => {
        expect(Object.keys(workflow.on)).toEqual(['pull_request', 'workflow_dispatch']);
        expect(workflow.on.pull_request.branches).toEqual(['master']);
        expect(workflow.on.pull_request.paths).toEqual([
            'apps/app/src/app/pwa/**',
            'apps/app/pwa.config.ts',
            'apps/app/cloudflare/**',
            'apps/app/wrangler.jsonc',
            'apps/app/vite.config.ts',
            'apps/app/scripts/private-spa-navigation.ts',
            'apps/app/index.html',
            'apps/app/src/helpers/appUpdate.ts',
            'apps/app/src/shared/offline/network.ts',
            'apps/app/package.json',
            'package-lock.json',
            'apps/app/e2e/sw.spec.ts',
            'apps/app/playwright.sw.config.ts',
            'apps/app/e2e/support/config.ts',
            'scripts/e2e-sw-resolve-preview.mjs',
            'scripts/deployment-environments.mjs',
            'scripts/deploy-scope.mjs',
            'scripts/workers-artifact.mjs',
            '.github/workflows/e2e-sw.yml',
        ]);
        expect(Object.keys(workflow.on.workflow_dispatch.inputs)).toEqual([
            'target',
            'preview_url',
        ]);
    });

    test('has read-only permissions, the pull request and deployment reads only in resolve, and no secret', () => {
        expect(workflow.permissions).toEqual({});
        expect(resolve.permissions).toEqual({
            contents: 'read',
            deployments: 'read',
            'pull-requests': 'read',
        });
        expect(e2e.permissions).toEqual({ contents: 'read' });
        expect(text).not.toContain('secrets.');
        expect(text).not.toContain('pull_request_target');
    });

    test('runs the resolver from the workflow ref and the tests from the resolved commit', () => {
        const [trusted] = resolve.steps;
        expect(trusted.uses).toMatch(/^actions\/checkout@/);
        expect(trusted.with.ref).toBe('${{ github.sha }}');
        expect(trusted.with['fetch-depth']).toBe(0);
        // The sparse checkout writes the resolver and every local module it imports, nothing else; a
        // missing import fails the job with ERR_MODULE_NOT_FOUND (#801).
        const localImports = [
            ...readFileSync('scripts/e2e-sw-resolve-preview.mjs', 'utf8').matchAll(
                /from '\.\/([^']+)'/gu,
            ),
        ].map(([, file]) => `scripts/${file}`);
        expect(localImports).toEqual([
            'scripts/deployment-environments.mjs',
            'scripts/deploy-scope.mjs',
            'scripts/workers-artifact.mjs',
        ]);
        expect(trusted.with['sparse-checkout'].trim().split('\n')).toEqual([
            'scripts/e2e-sw-resolve-preview.mjs',
            ...localImports,
        ]);
        expect(workflow.on.pull_request.paths).toEqual(expect.arrayContaining(localImports));
        expect(
            readFileSync('scripts/deployment-environments.mjs', 'utf8').match(/^import /mu),
        ).toBeNull();
        // deploy-scope.mjs and workers-artifact.mjs import only Node built-ins, so nothing else needs
        // checking out.
        for (const file of ['scripts/deploy-scope.mjs', 'scripts/workers-artifact.mjs']) {
            expect(readFileSync(file, 'utf8').match(/^import .* from '\./mu), file).toBeNull();
        }
        expect(resolve.steps.map(step => step.run).filter(Boolean)).toEqual([
            'node scripts/e2e-sw-resolve-preview.mjs',
        ]);
        expect(e2e.needs).toBe('resolve');
        // The pull request check ends the run when no app Preview is built.
        expect(resolve.outputs.skip).toBe('${{ steps.preview.outputs.skip }}');
        expect(e2e.if).toBe("needs.resolve.outputs.skip != 'true'");
        expect(e2e.steps[0].with.ref).toBe('${{ needs.resolve.outputs.revision }}');
        const verify = e2e.steps[1];
        expect(verify.name).toBe('Verify the checked-out commit');
        expect(verify.env.RESOLVED_SHA).toBe('${{ needs.resolve.outputs.revision }}');
        expect(verify.run).toContain('git rev-parse HEAD');
        const names = e2e.steps.map(step => step.name);
        expect(names.indexOf('Verify the checked-out commit')).toBeLessThan(
            names.indexOf('Install dependencies'),
        );
    });

    test('hands the token only to the resolver step', () => {
        const withToken = allSteps.filter(step => JSON.stringify(step).includes('github.token'));
        expect(withToken.map(step => step.name)).toEqual(['Resolve the commit and its Preview']);
    });

    test('pins every action by full SHA and caps every step inside its job', () => {
        for (const step of allSteps) {
            expect(step['timeout-minutes']).toBeGreaterThan(0);
            if (step.uses) {
                expect(step.uses).toMatch(/@[0-9a-f]{40}(?:$| )/);
            }
            if (step.uses?.startsWith('actions/checkout')) {
                expect(step.with['persist-credentials']).toBe(false);
            }
            if (step.uses?.startsWith('actions/setup-node')) {
                expect(step.with['package-manager-cache']).toBe(false);
            }
        }
        expect(minutes(resolve)).toBeLessThanOrEqual(resolve['timeout-minutes']);
        expect(minutes(e2e)).toBeLessThanOrEqual(e2e['timeout-minutes']);
    });

    test('never interpolates an expression into a run script', () => {
        expect(allSteps.map(step => step.run ?? '').join('\n')).not.toContain('${{');
    });
});
