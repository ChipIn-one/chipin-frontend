import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { describe, expect, test, vi } from 'vitest';

import {
    activeVersion,
    aliasDeploymentSha,
    aliasLive,
    aliasMessage,
    aliasSha,
    createGitHub,
    DEPLOY_RETRY,
    deployRetry,
    isOnMaster,
    liveIsDescendant,
    lookupPullRequest,
    main,
    resolveEvent,
    runArtifacts,
    versionSha,
    writePreviewDeployment,
} from './workers-preview-deploy.mjs';

const REPO = 'ChipIn-one/chipin-frontend';
const SHA = 'a'.repeat(40);
const OTHER = 'b'.repeat(40);
const API = `https://api.github.com/repos/${REPO}`;

/** A fake GitHub: `routes` maps `GET <path>` / `POST <path>` to a response or a function of the body. */
const fakeGitHub = (routes = {}) => {
    const calls = [];
    const handle = (method, path, body) => {
        calls.push({ method, path, body });
        const route = routes[`${method} ${path}`];
        if (route === undefined) throw new Error(`unexpected ${method} ${path}`);
        return Promise.resolve(typeof route === 'function' ? route(body) : route);
    };
    return {
        calls,
        get: path => handle('GET', path),
        post: (path, body) => handle('POST', path, body),
    };
};

const baseEnv = (overrides = {}) => ({
    REPOSITORY: REPO,
    WORKFLOW_PATH: '.github/workflows/workers-preview.yml',
    CONCLUSION: 'success',
    EVENT: 'pull_request',
    HEAD_SHA: SHA,
    HEAD_BRANCH: 'feat/x',
    HEAD_REPOSITORY: REPO,
    ACTOR: 'syllik',
    TRIGGERING_ACTOR: 'syllik',
    DISPLAY_TITLE: 'feat: x',
    PULL_REQUESTS: '[]',
    ...overrides,
});

const eventPull = (number, sha = SHA) => ({
    number,
    head: { sha, ref: 'feat/x', repo: { url: API } },
    base: { sha: OTHER, ref: 'master', repo: { url: API } },
});

const apiPull = (number, overrides = {}) => ({
    number,
    state: 'open',
    user: { login: 'syllik' },
    head: { sha: SHA, repo: { full_name: REPO } },
    base: { repo: { full_name: REPO } },
    ...overrides,
});

/** The `GET /pulls/<n>` route of the PR author and head check. */
const pullRoute = (number, overrides = {}) => ({
    [`GET /repos/${REPO}/pulls/${number}`]: apiPull(number, overrides),
});
const commitPulls = `GET /repos/${REPO}/commits/${SHA}/pulls?per_page=100`;

describe('resolveEvent', () => {
    test('a same-repository pull request takes SHA and PR from the event', async () => {
        const github = fakeGitHub(pullRoute(12));
        const result = await resolveEvent({
            env: baseEnv({ PULL_REQUESTS: JSON.stringify([eventPull(12)]) }),
            github,
        });
        expect(result).toEqual({ kind: 'pr', sha: SHA, pr: '12' });
        // Only the author and head check of that PR.
        expect(github.calls.map(call => call.path)).toEqual([`/repos/${REPO}/pulls/12`]);
    });

    test('without event pull requests it looks the single open PR up by SHA', async () => {
        const github = fakeGitHub({
            [commitPulls]: [
                apiPull(5),
                apiPull(6, { state: 'closed' }),
                apiPull(7, { head: { sha: SHA, repo: { full_name: 'fork/x' } } }),
            ],
            ...pullRoute(5),
        });
        expect(await resolveEvent({ env: baseEnv(), github })).toMatchObject({ pr: '5' });
    });

    test('a PR whose head moved on, or that closed, is skipped with a notice (review L2)', async () => {
        const moved = fakeGitHub({
            [commitPulls]: [apiPull(5, { head: { sha: OTHER, repo: { full_name: REPO } } })],
        });
        expect(await resolveEvent({ env: baseEnv(), github: moved })).toEqual({
            kind: 'skip',
            reason: expect.stringMatching(/#5 moved on/u),
        });
        // The event names the PR with this head, but the API shows it moved since.
        const movedSince = fakeGitHub(
            pullRoute(12, { head: { sha: OTHER, repo: { full_name: REPO } } }),
        );
        expect(
            await resolveEvent({
                env: baseEnv({ PULL_REQUESTS: JSON.stringify([eventPull(12)]) }),
                github: movedSince,
            }),
        ).toMatchObject({ kind: 'skip', reason: expect.stringMatching(/moved on/u) });
        const closed = fakeGitHub(pullRoute(12, { state: 'closed' }));
        expect(
            await resolveEvent({
                env: baseEnv({ PULL_REQUESTS: JSON.stringify([eventPull(12)]) }),
                github: closed,
            }),
        ).toMatchObject({ kind: 'skip' });
        const none = fakeGitHub({ [commitPulls]: [] });
        expect(await resolveEvent({ env: baseEnv(), github: none })).toMatchObject({
            kind: 'skip',
            reason: expect.stringMatching(/no open pull request/u),
        });
    });

    test('refuses more than one open PR with that head (event or API)', async () => {
        await expect(
            resolveEvent({
                env: baseEnv({ PULL_REQUESTS: JSON.stringify([eventPull(1), eventPull(2)]) }),
                github: fakeGitHub(),
            }),
        ).rejects.toThrow(/More than one/u);
        const two = fakeGitHub({
            [`GET /repos/${REPO}/commits/${SHA}/pulls?per_page=100`]: [apiPull(1), apiPull(2)],
        });
        await expect(resolveEvent({ env: baseEnv(), github: two })).rejects.toThrow(
            /More than one open/u,
        );
    });

    test('an event pull request of another head or repository does not count', async () => {
        await expect(
            lookupPullRequest({
                github: fakeGitHub({
                    [`GET /repos/${REPO}/commits/${SHA}/pulls?per_page=100`]: [apiPull(9)],
                }),
                repository: REPO,
                sha: SHA,
                eventPulls: [
                    eventPull(1, OTHER),
                    {
                        ...eventPull(2),
                        head: { sha: SHA, repo: { url: 'https://x/repos/fork/x' } },
                    },
                ],
            }),
        ).resolves.toEqual({ pr: '9' });
    });

    test('a fork pull request and a Dependabot run are skipped with a reason', async () => {
        expect(
            await resolveEvent({
                env: baseEnv({ HEAD_REPOSITORY: 'someone/chipin-frontend' }),
                github: fakeGitHub(),
            }),
        ).toMatchObject({ kind: 'skip', reason: expect.stringMatching(/fork/u) });
        expect(
            await resolveEvent({
                env: baseEnv({ ACTOR: 'dependabot[bot]', TRIGGERING_ACTOR: 'dependabot[bot]' }),
                github: fakeGitHub(),
            }),
        ).toMatchObject({ kind: 'skip', reason: expect.stringMatching(/Dependabot/u) });
        expect(
            await resolveEvent({
                env: baseEnv({ TRIGGERING_ACTOR: 'dependabot[bot]' }),
                github: fakeGitHub(),
            }),
        ).toMatchObject({ kind: 'skip' });
    });

    test('a Dependabot branch pushed by a person and a Dependabot-authored PR are skipped (review L6)', async () => {
        expect(
            await resolveEvent({
                env: baseEnv({
                    HEAD_BRANCH: 'dependabot/npm_and_yarn/vite-8.0.1',
                    PULL_REQUESTS: JSON.stringify([eventPull(12)]),
                }),
                github: fakeGitHub(),
            }),
        ).toMatchObject({ kind: 'skip', reason: expect.stringMatching(/Dependabot/u) });
        expect(
            await resolveEvent({
                env: baseEnv({ PULL_REQUESTS: JSON.stringify([eventPull(12)]) }),
                github: fakeGitHub(pullRoute(12, { user: { login: 'dependabot[bot]' } })),
            }),
        ).toMatchObject({ kind: 'skip', reason: expect.stringMatching(/Dependabot/u) });
    });

    test('a failed build and another workflow file are skipped, a malformed SHA refused', async () => {
        expect(
            await resolveEvent({ env: baseEnv({ CONCLUSION: 'failure' }), github: fakeGitHub() }),
        ).toMatchObject({ kind: 'skip' });
        // Any workflow named "Workers preview" triggers the run: a notice, not a red run.
        expect(
            await resolveEvent({
                env: baseEnv({ WORKFLOW_PATH: '.github/workflows/evil.yml' }),
                github: fakeGitHub(),
            }),
        ).toEqual({ kind: 'skip', reason: expect.stringMatching(/not \.github/u) });
        await expect(
            resolveEvent({ env: baseEnv({ HEAD_SHA: 'abc' }), github: fakeGitHub() }),
        ).rejects.toThrow(/full SHA/u);
    });

    describe('master', () => {
        const TIP = 'd'.repeat(40);
        const masterRef = { ref: 'refs/heads/master', object: { sha: TIP, type: 'commit' } };
        const compareMaster = status => ({
            [`GET /repos/${REPO}/git/ref/heads/master`]: masterRef,
            [`GET /repos/${REPO}/compare/${TIP}...${SHA}`]: { status },
        });

        test('only a same-repository push to master deploys -dev', async () => {
            expect(
                await resolveEvent({
                    env: baseEnv({ EVENT: 'push', HEAD_BRANCH: 'master' }),
                    github: fakeGitHub(compareMaster('identical')),
                }),
            ).toEqual({ kind: 'master', sha: SHA, pr: '' });
            expect(
                await resolveEvent({
                    env: baseEnv({ EVENT: 'push', HEAD_BRANCH: 'master' }),
                    github: fakeGitHub(compareMaster('behind')),
                }),
            ).toMatchObject({ kind: 'master' });
            // A fork's branch named master has the same head_branch.
            expect(
                await resolveEvent({
                    env: baseEnv({
                        EVENT: 'push',
                        HEAD_BRANCH: 'master',
                        HEAD_REPOSITORY: 'fork/chipin-frontend',
                    }),
                    github: fakeGitHub(),
                }),
            ).toMatchObject({ kind: 'skip' });
            expect(
                await resolveEvent({
                    env: baseEnv({ EVENT: 'push', HEAD_BRANCH: 'feat/x' }),
                    github: fakeGitHub(),
                }),
            ).toMatchObject({ kind: 'skip' });
            // A pull request from a branch named master is a preview, never -dev.
            expect(
                await resolveEvent({
                    env: baseEnv({
                        HEAD_BRANCH: 'master',
                        PULL_REQUESTS: JSON.stringify([eventPull(3)]),
                    }),
                    github: fakeGitHub(pullRoute(3)),
                }),
            ).toMatchObject({ kind: 'pr' });
        });

        test.each([
            ['ahead of master', compareMaster('ahead')],
            ['diverged from master', compareMaster('diverged')],
        ])('a push whose SHA is %s is skipped (review L7)', async (_, routes) => {
            expect(
                await resolveEvent({
                    env: baseEnv({ EVENT: 'push', HEAD_BRANCH: 'master' }),
                    github: fakeGitHub(routes),
                }),
            ).toEqual({ kind: 'skip', reason: `${SHA} is not on master` });
        });

        test('isOnMaster compares with the branch tip SHA, never the name master (review r2 L1)', async () => {
            const github = fakeGitHub(compareMaster('identical'));
            expect(await isOnMaster({ github, repository: REPO, sha: SHA })).toBe(true);
            expect(github.calls.map(call => call.path)).toEqual([
                `/repos/${REPO}/git/ref/heads/master`,
                `/repos/${REPO}/compare/${TIP}...${SHA}`,
            ]);
            expect(github.calls.some(call => call.path.includes('compare/master'))).toBe(false);
        });

        test('isOnMaster refuses a missing or malformed branch tip', async () => {
            for (const ref of [
                null,
                { ref: 'refs/heads/master', object: { sha: 'abc' } },
                { ref: 'refs/tags/master', object: { sha: TIP } },
            ]) {
                await expect(
                    isOnMaster({
                        github: fakeGitHub({ [`GET /repos/${REPO}/git/ref/heads/master`]: ref }),
                        repository: REPO,
                        sha: SHA,
                    }),
                ).rejects.toThrow(/master branch tip/u);
            }
        });

        test('isOnMaster treats an unknown SHA (404, 422) as not on master', async () => {
            const failing = status => ({
                get: path =>
                    path.endsWith('/git/ref/heads/master')
                        ? Promise.resolve(masterRef)
                        : Promise.reject(Object.assign(new Error('x'), { status })),
            });
            expect(await isOnMaster({ github: failing(404), repository: REPO, sha: SHA })).toBe(
                false,
            );
            expect(await isOnMaster({ github: failing(422), repository: REPO, sha: SHA })).toBe(
                false,
            );
            await expect(
                isOnMaster({ github: failing(500), repository: REPO, sha: SHA }),
            ).rejects.toThrow();
        });
    });

    describe('maintainer dispatch', () => {
        const dispatchEnv = (overrides = {}) =>
            baseEnv({
                EVENT: 'workflow_dispatch',
                HEAD_BRANCH: 'master',
                HEAD_SHA: OTHER,
                DISPLAY_TITLE: `preview-dispatch pr-42 ${SHA}`,
                ...overrides,
            });
        const dispatchPull = pull => ({ [`GET /repos/${REPO}/pulls/42`]: pull });
        const forkPull = (overrides = {}) =>
            apiPull(42, {
                head: { sha: SHA, repo: { full_name: 'fork/chipin-frontend' } },
                ...overrides,
            });

        test('takes PR and SHA from display_title, not head_sha, after the API checks', async () => {
            expect(
                await resolveEvent({
                    env: dispatchEnv(),
                    github: fakeGitHub(dispatchPull(forkPull())),
                }),
            ).toEqual({
                kind: 'dispatch',
                sha: SHA,
                pr: '42',
                headRepository: 'fork/chipin-frontend',
            });
        });

        test.each([
            ['another actor', { ACTOR: 'someone' }],
            ['another triggering actor', { TRIGGERING_ACTOR: 'someone' }],
            ['another branch', { HEAD_BRANCH: 'feat/x' }],
            ['a fork repository', { HEAD_REPOSITORY: 'fork/chipin-frontend' }],
            ['a malformed title', { DISPLAY_TITLE: `preview-dispatch pr-42 ${SHA} x` }],
            ['a short SHA', { DISPLAY_TITLE: 'preview-dispatch pr-42 abc' }],
            ['a leading-zero PR', { DISPLAY_TITLE: `preview-dispatch pr-042 ${SHA}` }],
        ])('refuses %s', async (_, overrides) => {
            await expect(
                resolveEvent({
                    env: dispatchEnv(overrides),
                    github: fakeGitHub(dispatchPull(forkPull())),
                }),
            ).rejects.toThrow();
        });

        test.each([
            ['a closed PR', forkPull({ state: 'closed' })],
            ['a moved head', forkPull({ head: { sha: OTHER, repo: { full_name: 'fork/x' } } })],
            ['a deleted fork', forkPull({ head: { sha: SHA, repo: null } })],
            ['a PR to another repository', forkPull({ base: { repo: { full_name: 'x/y' } } })],
        ])('refuses %s', async (_, pull) => {
            await expect(
                resolveEvent({ env: dispatchEnv(), github: fakeGitHub(dispatchPull(pull)) }),
            ).rejects.toThrow();
        });

        test('a pull_request run with a dispatch-looking title is an ordinary PR run', async () => {
            expect(
                await resolveEvent({
                    env: baseEnv({
                        DISPLAY_TITLE: `preview-dispatch pr-1 ${OTHER}`,
                        PULL_REQUESTS: JSON.stringify([eventPull(12)]),
                    }),
                    github: fakeGitHub(pullRoute(12)),
                }),
            ).toEqual({ kind: 'pr', sha: SHA, pr: '12' });
        });
    });
});

describe('Wrangler JSON', () => {
    const version = (message, created = '2026-12-10T00:00:00Z') => ({
        id: 'x',
        metadata: { created_on: created },
        annotations: { 'workers/message': message, 'workers/tag': SHA.slice(0, 12) },
    });

    test('versionSha reads the full SHA of the message', () => {
        expect(versionSha(version(`PR #3 ${SHA}`))).toBe(SHA);
        expect(versionSha(version('pin'))).toBe('');
        expect(versionSha({})).toBe('');
    });

    test('activeVersion is the single version at 100%', () => {
        expect(
            activeVersion(JSON.stringify({ versions: [{ version_id: 'v', percentage: 100 }] })),
        ).toBe('v');
        expect(
            activeVersion(
                JSON.stringify({
                    versions: [
                        { version_id: 'v', percentage: 90 },
                        { version_id: 'w', percentage: 10 },
                    ],
                }),
            ),
        ).toBe('');
    });

    test('aliasSha takes the newest version marked for the alias', () => {
        const list = [
            version(aliasMessage(`PR #3 ${OTHER}`, 'pr-3'), '2026-12-09T00:00:00Z'),
            version(aliasMessage(`PR #3 ${SHA}`, 'pr-3'), '2026-12-10T00:00:00Z'),
            version(aliasMessage(`PR #31 ${OTHER}`, 'pr-31'), '2026-12-11T00:00:00Z'),
            version(`PR #3 ${OTHER}`, '2026-12-12T00:00:00Z'),
        ];
        expect(aliasSha(JSON.stringify(list), 'pr-3')).toBe(SHA);
        expect(aliasSha(JSON.stringify(list), 'master')).toBe('');
    });

    describe('aliasDeploymentSha (the alias marker fell out of the version list, review L3)', () => {
        const env = encodeURIComponent('Workers Preview – chipin-app');
        const list = `GET /repos/${REPO}/deployments?environment=${env}&per_page=100`;
        const THIRD = 'c'.repeat(40);
        const deployment = (sha, created, overrides = {}) => ({
            sha,
            environment: 'Workers Preview – chipin-app',
            created_at: created,
            payload: {
                worker: 'chipin-app-preview',
                version_id: '1234abcd-0000-4000-8000-000000000001',
                alias_url: 'https://pr-3-chipin-app-preview.olegbalah.workers.dev',
                source: 'pr',
            },
            ...overrides,
        });
        const find = (deployments, sha = SHA) =>
            aliasDeploymentSha({
                github: fakeGitHub({ [list]: deployments }),
                repository: REPO,
                worker: 'chipin-app-preview',
                alias: 'pr-3',
                sha,
            });

        test('takes the newest other successful upload for the alias', async () => {
            expect(
                await find([
                    deployment(OTHER, '2026-12-10T00:00:01Z'),
                    deployment(THIRD, '2026-12-10T00:00:03Z'),
                    deployment(SHA, '2026-12-10T00:00:09Z'),
                    // A failed upload, another alias (pr-31 shares the prefix pr-3 without the dash).
                    deployment(OTHER, '2026-12-10T00:00:05Z', {
                        payload: { worker: 'chipin-app-preview', version_id: null },
                    }),
                    deployment(OTHER, '2026-12-10T00:00:06Z', {
                        payload: {
                            worker: 'chipin-app-preview',
                            version_id: 'v',
                            alias_url: 'https://pr-31-chipin-app-preview.olegbalah.workers.dev',
                        },
                    }),
                ]),
            ).toBe(THIRD);
        });

        test('is empty when there is no other upload for the alias', async () => {
            expect(await find([deployment(SHA, '2026-12-10T00:00:01Z')])).toBe('');
            expect(await find([])).toBe('');
        });

        test('aliasLive skips only on a marked move; the fallback is reported, the move goes ahead (review r2 L2)', async () => {
            const marked = JSON.stringify([
                {
                    annotations: { 'workers/message': aliasMessage(`PR #3 ${OTHER}`, 'pr-3') },
                    metadata: { created_on: '2026-12-10T00:00:00Z' },
                },
            ]);
            const args = {
                alias: 'pr-3',
                repository: REPO,
                worker: 'chipin-app-preview',
                sha: SHA,
            };
            // A marked move: no Deployments lookup.
            expect(await aliasLive({ ...args, text: marked, github: fakeGitHub() })).toEqual({
                liveSha: OTHER,
                fallbackSha: '',
            });
            // No marked move: the newer upload's own move may have been cancelled, so it must not skip this one.
            const fallback = await aliasLive({
                ...args,
                text: '[]',
                github: fakeGitHub({ [list]: [deployment(OTHER, '2026-12-10T00:00:05Z')] }),
            });
            expect(fallback).toEqual({ liveSha: '', fallbackSha: OTHER });
            expect(
                await liveIsDescendant({
                    github: fakeGitHub(),
                    repository: REPO,
                    sha: SHA,
                    liveSha: fallback.liveSha,
                }),
            ).toBe(false);
        });

        test('the alias-sha command outputs an empty live_sha and the fallback_sha', async () => {
            const dir = mkdtempSync(join(tmpdir(), 'alias-sha-'));
            const versions = join(dir, 'versions.json');
            const output = join(dir, 'output');
            writeFileSync(versions, '[]');
            writeFileSync(output, '');
            const write = vi.spyOn(process.stdout, 'write').mockReturnValue(true);
            try {
                const live = await main({
                    argv: ['alias-sha', versions, 'pr-3'],
                    env: {
                        REPOSITORY: REPO,
                        WORKER: 'chipin-app-preview',
                        SHA,
                        GITHUB_OUTPUT: output,
                    },
                    github: fakeGitHub({ [list]: [deployment(OTHER, '2026-12-10T00:00:05Z')] }),
                });
                expect(live).toBe('');
                expect(write).toHaveBeenCalledWith(expect.stringContaining('moving anyway'));
            } finally {
                write.mockRestore();
            }
            expect(readFileSync(output, 'utf8')).toBe(`live_sha=\nfallback_sha=${OTHER}\n`);
        });

        test('refuses a Worker that is not a preview Worker and a malformed alias', async () => {
            await expect(
                aliasDeploymentSha({
                    github: fakeGitHub(),
                    repository: REPO,
                    worker: 'chipin-app-dev',
                    alias: 'pr-3',
                    sha: SHA,
                }),
            ).rejects.toThrow(/not a preview Worker/u);
            await expect(
                aliasDeploymentSha({
                    github: fakeGitHub(),
                    repository: REPO,
                    worker: 'chipin-app-preview',
                    alias: 'pr-3.evil',
                    sha: SHA,
                }),
            ).rejects.toThrow(/Malformed alias/u);
        });
    });
});

describe('deploy retry (#1328)', () => {
    const NOT_FOUND =
        '✘ [ERROR] A request to the Cloudflare API (/accounts/x/workers/scripts/chipin-app-dev/versions/v) failed.\n' +
        '  The requested Worker version could not be found, please check the ID being passed and try again. [code: 100146]\n';

    test('retries only Cloudflare error 100146, at most 3 attempts in all', () => {
        expect(DEPLOY_RETRY).toEqual({ code: 100146, attempts: 3, delaySeconds: 10 });
        expect(deployRetry(NOT_FOUND, 1)).toBe(true);
        expect(deployRetry(NOT_FOUND, 2)).toBe(true);
        expect(deployRetry(NOT_FOUND, 3)).toBe(false);
        expect(deployRetry(NOT_FOUND, 0)).toBe(false);
        expect(deployRetry(NOT_FOUND, Number.NaN)).toBe(false);
    });

    test('any other failure is not retried', () => {
        expect(deployRetry('✘ [ERROR] Authentication error [code: 10000]', 1)).toBe(false);
        expect(deployRetry('[code: 1001460]', 1)).toBe(false);
        expect(deployRetry('[code: 2100146]', 1)).toBe(false);
        expect(deployRetry('', 1)).toBe(false);
        expect(deployRetry(undefined, 1)).toBe(false);
    });

    test('the deploy-retry command reads the log and outputs retry', async () => {
        const dir = mkdtempSync(join(tmpdir(), 'deploy-retry-'));
        const log = join(dir, 'deploy.log');
        writeFileSync(log, NOT_FOUND);
        const write = vi.spyOn(process.stdout, 'write').mockReturnValue(true);
        try {
            expect(await main({ argv: ['deploy-retry', log, '1'], env: {} })).toBe(true);
            expect(await main({ argv: ['deploy-retry', log, '3'], env: {} })).toBe(false);
            expect(write).toHaveBeenCalledWith('retry=true\n');
            expect(write).toHaveBeenCalledWith('retry=false\n');
        } finally {
            write.mockRestore();
        }
    });
});

describe('ordering', () => {
    test('skips when the live SHA is this one or a descendant', async () => {
        const github = fakeGitHub({
            [`GET /repos/${REPO}/compare/${SHA}...${OTHER}`]: { status: 'ahead' },
        });
        expect(await liveIsDescendant({ github, repository: REPO, sha: SHA, liveSha: OTHER })).toBe(
            true,
        );
        expect(await liveIsDescendant({ github, repository: REPO, sha: SHA, liveSha: SHA })).toBe(
            true,
        );
        expect(await liveIsDescendant({ github, repository: REPO, sha: SHA, liveSha: '' })).toBe(
            false,
        );
        const behind = fakeGitHub({
            [`GET /repos/${REPO}/compare/${SHA}...${OTHER}`]: { status: 'diverged' },
        });
        expect(
            await liveIsDescendant({ github: behind, repository: REPO, sha: SHA, liveSha: OTHER }),
        ).toBe(false);
    });

    test.each([404, 422])(
        'a compare HTTP %i is "not a descendant" with a warning (review L4)',
        async status => {
            const warn = vi.fn();
            const github = {
                get: () => Promise.reject(Object.assign(new Error('x'), { status })),
            };
            expect(
                await liveIsDescendant({
                    github,
                    repository: REPO,
                    sha: SHA,
                    liveSha: OTHER,
                    warn,
                }),
            ).toBe(false);
            expect(warn).toHaveBeenCalledWith(expect.stringContaining(`HTTP ${status}`));
        },
    );

    test('another compare error still fails the step', async () => {
        const github = {
            get: () => Promise.reject(Object.assign(new Error('x'), { status: 500 })),
        };
        await expect(
            liveIsDescendant({ github, repository: REPO, sha: SHA, liveSha: OTHER, warn: vi.fn() }),
        ).rejects.toThrow();
    });

    test('finds the artifacts of the build run', async () => {
        const github = fakeGitHub({
            [`GET /repos/${REPO}/actions/runs/7/artifacts?per_page=100`]: {
                artifacts: [
                    { name: `workers-preview-${SHA}` },
                    { name: `workers-development-${OTHER}` },
                ],
            },
        });
        expect(await runArtifacts({ github, repository: REPO, runId: '7', sha: SHA })).toEqual({
            preview: true,
            development: false,
        });
    });
});

describe('writePreviewDeployment', () => {
    test('writes a transient, non-production Deployment and a success status with the version URL', async () => {
        const github = fakeGitHub({
            [`POST /repos/${REPO}/deployments`]: { id: 99 },
            [`POST /repos/${REPO}/deployments/99/statuses`]: {},
        });
        await writePreviewDeployment({
            github,
            repository: REPO,
            app: 'app',
            sha: SHA,
            worker: 'chipin-app-preview',
            versionId: 'v-1',
            previewUrl: 'https://12345678-chipin-app-preview.s.workers.dev',
            aliasUrl: 'https://pr-3-chipin-app-preview.s.workers.dev',
            state: 'success',
            logUrl: 'https://github.com/run',
            source: 'pr',
        });
        expect(github.calls[0].body).toEqual({
            ref: SHA,
            environment: 'Workers Preview – chipin-app',
            transient_environment: true,
            production_environment: false,
            required_contexts: [],
            auto_merge: false,
            description: 'chipin-app-preview v-1',
            payload: {
                worker: 'chipin-app-preview',
                version_id: 'v-1',
                alias_url: 'https://pr-3-chipin-app-preview.s.workers.dev',
                source: 'pr',
            },
        });
        expect(github.calls[1].body).toMatchObject({
            state: 'success',
            environment_url: 'https://12345678-chipin-app-preview.s.workers.dev',
        });
    });

    test('a failed upload posts failure without a URL', async () => {
        const github = fakeGitHub({
            [`POST /repos/${REPO}/deployments`]: { id: 5 },
            [`POST /repos/${REPO}/deployments/5/statuses`]: {},
        });
        await writePreviewDeployment({
            github,
            repository: REPO,
            app: 'site',
            sha: SHA,
            worker: 'chipin-site-preview',
            versionId: '',
            previewUrl: '',
            aliasUrl: '',
            state: 'failure',
            logUrl: 'u',
            source: 'master',
        });
        expect(github.calls[0].body.environment).toBe('Workers Preview – chipin-site');
        expect(github.calls[1].body).not.toHaveProperty('environment_url');
        expect(github.calls[1].body.state).toBe('failure');
        expect(github.calls[0].body.payload.source).toBe('master');
    });

    test('refuses an unknown source (review L8)', async () => {
        await expect(
            writePreviewDeployment({
                github: fakeGitHub(),
                repository: REPO,
                app: 'app',
                sha: SHA,
                worker: 'chipin-app-preview',
                versionId: 'v',
                previewUrl: '',
                aliasUrl: '',
                state: 'success',
                logUrl: 'u',
                source: 'skip',
            }),
        ).rejects.toThrow(/Unknown source/u);
    });
});

test('createGitHub sends the token and fails on an HTTP error', async () => {
    const fetchImpl = vi.fn(async () => ({ ok: false, status: 404 }));
    const github = createGitHub({ token: 't', fetchImpl });
    await expect(github.get('/x')).rejects.toMatchObject({
        message: expect.stringMatching(/HTTP 404/u),
        status: 404,
    });
    expect(fetchImpl.mock.calls[0][1].headers.authorization).toBe('Bearer t');
});
