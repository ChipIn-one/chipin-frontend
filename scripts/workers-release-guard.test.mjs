import { describe, expect, test } from 'vitest';

import { guardExistingTag, guardRelease, main } from './workers-release-guard.mjs';
import { serializeRecord } from './workers-release.mjs';

// chipin-frontend#1215, docs/architecture/workers-release-flow.md §6.2 job 1 (guard of release.yml).

const SHA = 'a'.repeat(40);
const OTHER = 'b'.repeat(40);
const NEWEST = 'c'.repeat(40);
const REPO = '/repos/ChipIn-one/chipin-frontend';
const V1 = '11111111-1111-4111-8111-111111111111';
const D1 = 'd'.repeat(64);

/**
 * A fake git: `ancestors` lists `[ancestor, descendant]` pairs that pass merge-base, `tags` maps a tag to its commit,
 * `workflowsDiffer` the SHAs whose .github/workflows differ from master.
 */
const fakeGit =
    ({ known = [SHA, OTHER, NEWEST], ancestors = [], tags = {}, workflowsDiffer = [] } = {}) =>
    (args, { allowFail = false } = {}) => {
        const fail = () => {
            if (allowFail) return null;
            throw new Error(`git ${args.join(' ')} failed`);
        };
        const [command, ...rest] = args;
        if (command === 'cat-file')
            return known.includes(rest[1].replace('^{commit}', '')) ? '' : fail();
        if (command === 'merge-base') {
            const [, ancestor, descendant] = rest.map(ref => tags[ref] ?? ref);
            return ancestor === descendant ||
                ancestors.some(([a, d]) => a === ancestor && d === descendant)
                ? ''
                : fail();
        }
        if (command === 'tag' && rest[0] === '--list') return Object.keys(tags).join('\n');
        if (command === 'tag' && rest[0] === '--points-at') {
            return Object.entries(tags)
                .filter(([, sha]) => sha === rest[1])
                .map(([tag]) => tag)
                .join('\n');
        }
        if (command === 'diff-tree') return workflowsDiffer.includes(rest[2]) ? fail() : '';
        if (command === 'rev-parse') {
            const tag = rest.at(-1).replace('refs/tags/', '').replace('^{commit}', '');
            return tags[tag] ?? fail();
        }
        throw new Error(`unexpected git ${args.join(' ')}`);
    };

const ciRun = (sha, conclusion = 'success') => ({
    id: 1,
    head_sha: sha,
    head_branch: 'master',
    path: '.github/workflows/frontend-ci.yml',
    event: 'push',
    status: 'completed',
    conclusion,
});

const qaIssue = sha => ({
    number: 77,
    title: `Release QA ${sha}`,
    body: `<!-- chipin-release-qa:v1 repo=ChipIn-one/chipin-frontend sha=${sha} deployment=5 -->\n`,
    assignees: [{ login: 'syllik' }],
});

const comment = (body, at, overrides = {}) => ({
    id: Date.parse(at),
    body,
    created_at: at,
    updated_at: at,
    user: { login: 'syllik', type: 'User' },
    ...overrides,
});

/** A fake API over a route table: `list`, `listObject`, `request`, `bytes` (path → value). */
const fakeApi = routes => {
    const get = path => {
        if (!(path in routes)) throw new Error(`unexpected GET ${path}`);
        return routes[path];
    };
    return {
        list: async path => get(path),
        listObject: async (path, key) => get(path)[key],
        request: async (path, { allow404 = false } = {}) => {
            if (!(path in routes) && allow404) return null;
            return get(path);
        },
        bytes: async path => get(path),
    };
};

const ciRoute = sha => `${REPO}/actions/workflows/frontend-ci.yml/runs?head_sha=${sha}`;
const issuesRoute = `${REPO}/issues?state=open`;
const vercelRoute = `${REPO}/actions/workflows/release-on-production.yml`;

describe('mode=release', () => {
    const base = ({
        comments = [comment('QA PASS', '2026-12-10T10:00:00Z')],
        ci = 'success',
    } = {}) =>
        fakeApi({
            [ciRoute(SHA)]: { workflow_runs: [ciRun(SHA, ci)] },
            [issuesRoute]: [qaIssue(SHA)],
            [`${REPO}/issues/77/comments`]: comments,
        });
    const git = fakeGit({
        ancestors: [
            [SHA, 'origin/master'],
            [NEWEST, SHA],
        ],
        tags: { 'v1.0.0': NEWEST },
    });

    test('passes a master SHA past the newest tag with green CI and QA PASS', async () => {
        await expect(
            guardRelease({ git, api: base(), sha: SHA, skipQaCheck: false, log: () => {} }),
        ).resolves.toEqual({
            verifiedSha: SHA,
            tag: '',
            newestTag: 'v1.0.0',
            alreadyTagged: '',
        });
    });

    test('refuses a SHA off master, behind the newest tag, or with other workflow files', async () => {
        const off = fakeGit({ ancestors: [[NEWEST, SHA]], tags: { 'v1.0.0': NEWEST } });
        await expect(
            guardRelease({ git: off, api: base(), sha: SHA, log: () => {} }),
        ).rejects.toThrow(/not on master/u);
        const behind = fakeGit({ ancestors: [[SHA, 'origin/master']], tags: { 'v1.0.0': NEWEST } });
        await expect(
            guardRelease({ git: behind, api: base(), sha: SHA, log: () => {} }),
        ).rejects.toThrow(/behind the newest tag/u);
        const workflows = fakeGit({
            ancestors: [
                [SHA, 'origin/master'],
                [NEWEST, SHA],
            ],
            tags: { 'v1.0.0': NEWEST },
            workflowsDiffer: [SHA],
        });
        await expect(
            guardRelease({ git: workflows, api: base(), sha: SHA, log: () => {} }),
        ).rejects.toThrow(/#838/u);
        await expect(guardRelease({ git, api: base(), sha: 'abc', log: () => {} })).rejects.toThrow(
            /full lowercase/u,
        );
    });

    test('a tagged SHA skips the newest-tag and workflow rules (the engine reports ALREADY_RELEASED)', async () => {
        const tagged = fakeGit({
            ancestors: [[SHA, 'origin/master']],
            tags: { 'v1.0.0': SHA, 'v1.1.0': NEWEST },
            workflowsDiffer: [SHA],
        });
        await expect(
            guardRelease({ git: tagged, api: base(), sha: SHA, log: () => {} }),
        ).resolves.toMatchObject({
            alreadyTagged: 'v1.0.0',
        });
    });

    test('refuses red frontend-ci', async () => {
        await expect(
            guardRelease({ git, api: base({ ci: 'failure' }), sha: SHA, log: () => {} }),
        ).rejects.toThrow(/frontend-ci is not green/u);
    });

    test('the newest valid result decides; edited, foreign and other-SHA comments do not count', async () => {
        const failAfterPass = base({
            comments: [
                comment('QA PASS', '2026-12-10T10:00:00Z'),
                comment('QA FAIL', '2026-12-10T11:00:00Z'),
            ],
        });
        await expect(
            guardRelease({ git, api: failAfterPass, sha: SHA, log: () => {} }),
        ).rejects.toThrow(/QA FAIL/u);
        const ignored = base({
            comments: [
                comment('QA PASS', '2026-12-10T10:00:00Z', { updated_at: '2026-12-10T10:05:00Z' }),
                comment('QA PASS', '2026-12-10T10:00:00Z', {
                    user: { login: 'someone', type: 'User' },
                }),
                comment('looks good', '2026-12-10T12:00:00Z'),
            ],
        });
        await expect(guardRelease({ git, api: ignored, sha: SHA, log: () => {} })).rejects.toThrow(
            /missing/u,
        );
    });

    test('without a QA Issue it refuses unless skip_qa_check, which is logged', async () => {
        const noIssue = fakeApi({
            [ciRoute(SHA)]: { workflow_runs: [ciRun(SHA)] },
            [issuesRoute]: [],
        });
        await expect(guardRelease({ git, api: noIssue, sha: SHA, log: () => {} })).rejects.toThrow(
            /NO_MANUAL_QA_REQUIRED/u,
        );
        const logs = [];
        await expect(
            guardRelease({
                git,
                api: noIssue,
                sha: SHA,
                skipQaCheck: true,
                log: line => logs.push(line),
            }),
        ).resolves.toMatchObject({ verifiedSha: SHA });
        expect(logs).toEqual([expect.stringContaining('skip_qa_check is set')]);
    });

    test('is refused while release-on-production.yml is enabled, except a dry run (PR #1322 review)', async () => {
        const withVercel = state =>
            fakeApi({
                [vercelRoute]: {
                    id: 9,
                    path: '.github/workflows/release-on-production.yml',
                    state,
                },
                [ciRoute(SHA)]: { workflow_runs: [ciRun(SHA)] },
                [issuesRoute]: [qaIssue(SHA)],
                [`${REPO}/issues/77/comments`]: [comment('QA PASS', '2026-12-10T10:00:00Z')],
            });
        await expect(
            guardRelease({ git, api: withVercel('active'), sha: SHA, log: () => {} }),
        ).rejects.toThrow(/release-on-production\.yml is enabled.*mode=deploy_existing_tag/u);
        const logs = [];
        await expect(
            guardRelease({
                git,
                api: withVercel('active'),
                sha: SHA,
                dryRun: true,
                log: line => logs.push(line),
            }),
        ).resolves.toMatchObject({ verifiedSha: SHA });
        expect(logs).toEqual([expect.stringContaining('only a dry run')]);
        await expect(
            guardRelease({ git, api: withVercel('disabled_manually'), sha: SHA, log: () => {} }),
        ).resolves.toMatchObject({ verifiedSha: SHA });
        // Deleted (PR 6): the route is missing, the API answers 404.
        await expect(
            guardRelease({ git, api: base(), sha: SHA, log: () => {} }),
        ).resolves.toMatchObject({ verifiedSha: SHA });
    });
});

describe('mode=deploy_existing_tag', () => {
    const record = (sha = SHA) =>
        serializeRecord({
            tag: 'v1.0.0',
            sha,
            run_id: '900',
            run_attempt: 1,
            workers: { 'chipin-app': V1 },
            assets_sha256: { 'chipin-app': D1 },
        });
    const releaseRun = (overrides = {}) => ({
        id: 900,
        path: '.github/workflows/release.yml',
        event: 'workflow_dispatch',
        head_branch: 'master',
        status: 'completed',
        conclusion: 'success',
        run_attempt: 1,
        head_repository: { full_name: 'ChipIn-one/chipin-frontend' },
        actor: { login: 'syllik' },
        triggering_actor: { login: 'syllik' },
        ...overrides,
    });
    const routes = ({
        remote = SHA,
        recordText = record(),
        run = releaseRun(),
        vercel = [],
    } = {}) => ({
        [`${REPO}/git/ref/tags/v1.0.0`]: { object: { type: 'commit', sha: remote } },
        [`${REPO}/actions/workflows/release.yml/runs`]: { workflow_runs: [run] },
        [`${REPO}/actions/runs/900/artifacts`]: {
            artifacts: [
                { id: 1, name: 'release-versions-1', expired: false },
                { id: 2, name: 'workers-release-x', expired: false },
            ],
        },
        [`${REPO}/actions/artifacts/1/zip`]: recordText,
        [`${REPO}/deployments?environment=${encodeURIComponent('Workers Production – chipin-app')}`]:
            [],
        [`${REPO}/deployments?environment=${encodeURIComponent('Workers Production – chipin-site')}`]:
            [],
        [`${REPO}/deployments?environment=${encodeURIComponent('Workers Production – chipin-www')}`]:
            [],
        [`${REPO}/deployments?environment=${encodeURIComponent('Production – chipin-frontend')}&sha=${SHA}`]:
            vercel,
        [ciRoute(SHA)]: { workflow_runs: [ciRun(SHA)] },
    });
    const git = fakeGit({ ancestors: [[SHA, 'origin/master']], tags: { 'v1.0.0': SHA } });
    const unzip = bytes => bytes;

    test('passes a released tag on master and outputs the tag commit as verified_sha', async () => {
        await expect(
            guardExistingTag({ git, api: fakeApi(routes()), tag: 'v1.0.0', unzip, log: () => {} }),
        ).resolves.toEqual({
            verifiedSha: SHA,
            tag: 'v1.0.0',
            evidence: ['release.yml run 900 (attempt 1)'],
        });
    });

    test('refuses a tag whose local and remote commits differ, or a moved tag', async () => {
        await expect(
            guardExistingTag({
                git,
                api: fakeApi(routes({ remote: OTHER })),
                tag: 'v1.0.0',
                unzip,
                log: () => {},
            }),
        ).rejects.toThrow(/locally and/u);
        await expect(
            guardExistingTag({
                git,
                api: fakeApi(routes({ recordText: record(OTHER) })),
                tag: 'v1.0.0',
                unzip,
                log: () => {},
            }),
        ).rejects.toThrow(/moved tag/u);
    });

    test('a record of a run that fails the run rules is no evidence', async () => {
        await expect(
            guardExistingTag({
                git,
                api: fakeApi(routes({ run: releaseRun({ head_branch: 'feature' }) })),
                tag: 'v1.0.0',
                unzip,
                log: () => {},
            }),
        ).rejects.toThrow(/never released/u);
    });

    test('a malformed record fails a qualifying run and is only reported for another run', async () => {
        await expect(
            guardExistingTag({
                git,
                api: fakeApi(routes({ recordText: '{}' })),
                tag: 'v1.0.0',
                unzip,
                log: () => {},
            }),
        ).rejects.toThrow(/Run 900 release-versions-1/u);
        const logs = [];
        await expect(
            guardExistingTag({
                git,
                api: fakeApi(
                    routes({
                        recordText: '{}',
                        run: releaseRun({ conclusion: 'failure' }),
                        vercel: [
                            {
                                id: 3,
                                environment: 'Production – chipin-frontend',
                                creator: { login: 'vercel[bot]' },
                                sha: SHA,
                            },
                        ],
                    }),
                ),
                tag: 'v1.0.0',
                unzip,
                log: line => logs.push(line),
            }),
        ).resolves.toMatchObject({ evidence: ['Vercel Production Deployment 3'] });
        expect(logs).toEqual([expect.stringContaining('Ignored release-versions-1 of run 900')]);
    });

    test('refuses a tag commit off master', async () => {
        const off = fakeGit({ tags: { 'v1.0.0': SHA } });
        await expect(
            guardExistingTag({
                git: off,
                api: fakeApi(routes()),
                tag: 'v1.0.0',
                unzip,
                log: () => {},
            }),
        ).rejects.toThrow(/not on master/u);
    });
});

describe('main', () => {
    const env = {
        REPOSITORY: 'ChipIn-one/chipin-frontend',
        REF: 'refs/heads/master',
        ACTOR: 'syllik',
        TRIGGERING_ACTOR: 'syllik',
        MODE: 'release',
        CANDIDATE_SHA: SHA,
        TARGETS: 'app+site',
    };
    const api = fakeApi({});

    test.each([
        ['another branch', { REF: 'refs/heads/feature' }, /on master/u],
        ['another actor', { ACTOR: 'someone' }, /Only syllik/u],
        ['a re-run by another actor', { TRIGGERING_ACTOR: 'someone' }, /Only syllik/u],
        ['unknown targets', { TARGETS: 'www' }, /targets must be/u],
        ['an unknown mode', { MODE: 'promote' }, /mode must be/u],
        ['another repository', { REPOSITORY: 'fork/chipin-frontend' }, /REPOSITORY/u],
    ])('refuses %s', async (_, overrides, message) => {
        await expect(
            main({ env: { ...env, ...overrides }, git: fakeGit(), api, log: () => {} }),
        ).rejects.toThrow(message);
    });

    test('passes DRY_RUN to the release-on-production.yml check', async () => {
        const vercel = fakeApi({ [vercelRoute]: { state: 'active' } });
        await expect(main({ env, git: fakeGit(), api: vercel, log: () => {} })).rejects.toThrow(
            /release-on-production\.yml is enabled/u,
        );
        // Past the check, the fake git has no master ancestry.
        await expect(
            main({ env: { ...env, DRY_RUN: 'true' }, git: fakeGit(), api: vercel, log: () => {} }),
        ).rejects.toThrow(/not on master/u);
    });
});
