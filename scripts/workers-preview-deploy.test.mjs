import { describe, expect, test, vi } from 'vitest';

import {
    activeVersion,
    aliasMessage,
    aliasSha,
    createGitHub,
    liveIsDescendant,
    lookupPullRequest,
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
    head: { sha: SHA, repo: { full_name: REPO } },
    base: { repo: { full_name: REPO } },
    ...overrides,
});

describe('resolveEvent', () => {
    test('a same-repository pull request takes SHA and PR from the event', async () => {
        const github = fakeGitHub();
        const result = await resolveEvent({
            env: baseEnv({ PULL_REQUESTS: JSON.stringify([eventPull(12)]) }),
            github,
        });
        expect(result).toEqual({ kind: 'pr', sha: SHA, pr: '12' });
        expect(github.calls).toEqual([]);
    });

    test('without event pull requests it looks the single open PR up by SHA', async () => {
        const github = fakeGitHub({
            [`GET /repos/${REPO}/commits/${SHA}/pulls?per_page=100`]: [
                apiPull(5),
                apiPull(6, { state: 'closed' }),
                apiPull(7, { head: { sha: SHA, repo: { full_name: 'fork/x' } } }),
            ],
        });
        expect(await resolveEvent({ env: baseEnv(), github })).toMatchObject({ pr: '5' });
    });

    test('refuses more than one open PR with that head (event or API) and none', async () => {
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
        const none = fakeGitHub({ [`GET /repos/${REPO}/commits/${SHA}/pulls?per_page=100`]: [] });
        await expect(resolveEvent({ env: baseEnv(), github: none })).rejects.toThrow(/No open/u);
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
        ).resolves.toBe('9');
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

    test('a failed build and another workflow file are refused', async () => {
        expect(
            await resolveEvent({ env: baseEnv({ CONCLUSION: 'failure' }), github: fakeGitHub() }),
        ).toMatchObject({ kind: 'skip' });
        await expect(
            resolveEvent({
                env: baseEnv({ WORKFLOW_PATH: '.github/workflows/evil.yml' }),
                github: fakeGitHub(),
            }),
        ).rejects.toThrow(/not \.github/u);
        await expect(
            resolveEvent({ env: baseEnv({ HEAD_SHA: 'abc' }), github: fakeGitHub() }),
        ).rejects.toThrow(/full SHA/u);
    });

    describe('master', () => {
        test('only a same-repository push to master deploys -dev', async () => {
            expect(
                await resolveEvent({
                    env: baseEnv({ EVENT: 'push', HEAD_BRANCH: 'master' }),
                    github: fakeGitHub(),
                }),
            ).toEqual({ kind: 'master', sha: SHA, pr: '' });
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
                    github: fakeGitHub(),
                }),
            ).toMatchObject({ kind: 'pr' });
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
        const pullRoute = pull => ({ [`GET /repos/${REPO}/pulls/42`]: pull });
        const forkPull = (overrides = {}) =>
            apiPull(42, {
                head: { sha: SHA, repo: { full_name: 'fork/chipin-frontend' } },
                ...overrides,
            });

        test('takes PR and SHA from display_title, not head_sha, after the API checks', async () => {
            expect(
                await resolveEvent({
                    env: dispatchEnv(),
                    github: fakeGitHub(pullRoute(forkPull())),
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
                    github: fakeGitHub(pullRoute(forkPull())),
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
                resolveEvent({ env: dispatchEnv(), github: fakeGitHub(pullRoute(pull)) }),
            ).rejects.toThrow();
        });

        test('a pull_request run with a dispatch-looking title is an ordinary PR run', async () => {
            expect(
                await resolveEvent({
                    env: baseEnv({
                        DISPLAY_TITLE: `preview-dispatch pr-1 ${OTHER}`,
                        PULL_REQUESTS: JSON.stringify([eventPull(12)]),
                    }),
                    github: fakeGitHub(),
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
        });
        expect(github.calls[0].body.environment).toBe('Workers Preview – chipin-site');
        expect(github.calls[1].body).not.toHaveProperty('environment_url');
        expect(github.calls[1].body.state).toBe('failure');
    });
});

test('createGitHub sends the token and fails on an HTTP error', async () => {
    const fetchImpl = vi.fn(async () => ({ ok: false, status: 404 }));
    const github = createGitHub({ token: 't', fetchImpl });
    await expect(github.get('/x')).rejects.toThrow(/HTTP 404/u);
    expect(fetchImpl.mock.calls[0][1].headers.authorization).toBe('Bearer t');
});
