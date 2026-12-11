import { readFileSync } from 'node:fs';
import { mkdtemp, mkdir, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test, vi } from 'vitest';
import { summarizeMatrix } from './core.mjs';
import {
    assertAncestry,
    assertRetrySafe,
    assignQa,
    chooseProductionBaseline,
    listAppDeployments,
    fallbackFromEnv,
    formatResolveOutputs,
    GitHubApi,
    prepareReleaseQa,
    probePublicPreview,
    readMatrix,
    readMatrixConclusions,
    readMatrixResults,
    readPackageBuildChanges,
    readReleaseScope,
    readResultAndNotify,
    handoffMessage,
    resolveCandidate,
    resolveReleaseCandidate,
    emitResult,
    loggedResult,
    MATRIX_CONCLUSION_RETRY_DELAYS_MS,
    slackMasks,
    slackOutputs,
    validateResultEvent,
} from './runtime.mjs';

// The workflow's Slack step posts the text a run returns (shared org action); `post` records it the same way.
const recordSlack = sink => value => {
    if (value?.slack) sink(value.slack.text);
    return value;
};
const readAndRecord = ({ post = value => value, ...args }) => readResultAndNotify(args).then(post);
// An instant wait between jobs-list re-reads, so an incomplete list does not slow the suite.
const prepareAndRecord = ({ post = value => value, ...args }) =>
    prepareReleaseQa({ matrixWait: () => Promise.resolve(), ...args }).then(post);

const SHA = 'a'.repeat(40);
const BASE = 'b'.repeat(40);

test('production baseline is latest verified Vercel Production success and precedes candidate', () => {
    const deployments = [
        {
            id: 7,
            sha: BASE,
            environment: 'Production',
            creator: { login: 'vercel[bot]' },
            ref: BASE,
        },
        {
            id: 6,
            sha: 'c'.repeat(40),
            environment: 'Production',
            creator: { login: 'vercel[bot]' },
            ref: 'c'.repeat(40),
        },
    ];
    const statuses = new Map([
        [
            7,
            [
                {
                    state: 'success',
                    environment_url: 'https://chipin-frontend-prod7-sylliks-projects.vercel.app',
                },
            ],
        ],
    ]);
    return chooseProductionBaseline(deployments, id =>
        Promise.resolve(statuses.get(id) ?? []),
    ).then(value => {
        expect(value).toMatchObject({ sha: BASE, id: 7 });
    });
});

// chipin-frontend#801: with chipin-site connected the app's Production is `Production – chipin-frontend`.
test('production baseline takes the app project under either name and never the site project', () => {
    const production = (id, environment) => ({
        id,
        sha: String(id).repeat(40).slice(0, 40),
        ref: 'master',
        environment,
        creator: { login: 'vercel[bot]' },
    });
    const deployments = [
        production(9, 'Production \u2013 chipin-site'),
        production(8, 'Production \u2013 chipin-frontend'),
        production(7, 'Production'),
    ];
    const success = [
        {
            state: 'success',
            environment_url: 'https://chipin-frontend-prod8-sylliks-projects.vercel.app',
        },
    ];
    const read = vi.fn(() => Promise.resolve(success));
    return chooseProductionBaseline(deployments, read).then(value => {
        expect(value).toMatchObject({ id: 8 });
        expect(read).not.toHaveBeenCalledWith(9);
    });
});

test('production baseline refuses a site-only Production history', () => {
    const site = {
        id: 9,
        sha: BASE,
        ref: 'master',
        environment: 'Production \u2013 chipin-site',
        creator: { login: 'vercel[bot]' },
    };
    expect(() =>
        chooseProductionBaseline([site], () =>
            Promise.resolve([{ state: 'success', environment_url: 'https://chipin.one' }]),
        ),
    ).toThrow('No verified previous Production deployment exists.');
});

test('listAppDeployments queries every app name and merges them newest first', () => {
    const paths = [];
    const api = {
        list: path => {
            paths.push(path);
            return Promise.resolve(
                path.includes('%E2%80%93')
                    ? [{ id: 12, environment: 'Production \u2013 chipin-frontend' }]
                    : [{ id: 10, environment: 'Production' }],
            );
        },
    };
    return listAppDeployments(api, 'Production').then(value => {
        expect(paths).toEqual([
            '/repos/ChipIn-one/chipin-frontend/deployments?environment=Production',
            '/repos/ChipIn-one/chipin-frontend/deployments?environment=Production%20%E2%80%93%20chipin-frontend',
        ]);
        expect(value.map(item => item.id)).toEqual([12, 10]);
    });
});

test('candidate must be an ancestor of current master and ahead of Production', () => {
    expect(
        assertAncestry({ status: 'ahead' }, { status: 'ahead', total_commits: 2 }, SHA, BASE),
    ).toBe(true);
    expect(() =>
        assertAncestry({ status: 'diverged' }, { status: 'ahead', total_commits: 2 }, SHA, BASE),
    ).toThrow(/master ancestry/);
    expect(() =>
        assertAncestry({ status: 'ahead' }, { status: 'behind', total_commits: 0 }, SHA, BASE),
    ).toThrow(/Production baseline/);
});

test('pre-create failure, cancellation, or timeout can retry the same SHA when no Issue exists', () => {
    for (const conclusion of ['failure', 'cancelled', 'timed_out']) {
        expect(
            assertRetrySafe(
                [{ id: 99, display_title: `QA prepare ${SHA}`, status: 'completed', conclusion }],
                101,
                SHA,
                null,
            ),
        ).toBe(true);
    }
});

test('in-progress, queued, successful, or create-started same-SHA run without an Issue stays ambiguous', () => {
    const prior = (status, conclusion, extra = {}) => ({
        id: 99,
        display_title: `QA prepare ${SHA}`,
        status,
        conclusion,
        ...extra,
    });
    expect(() => assertRetrySafe([prior('in_progress', null)], 101, SHA, null)).toThrow(
        /ambiguous/,
    );
    expect(() => assertRetrySafe([prior('queued', null)], 101, SHA, null)).toThrow(/ambiguous/);
    expect(() => assertRetrySafe([prior('completed', 'success')], 101, SHA, null)).toThrow(
        /ambiguous/,
    );
    expect(() =>
        assertRetrySafe([prior('completed', 'failure', { create_started: true })], 101, SHA, null),
    ).toThrow(/ambiguous/);
    expect(
        assertRetrySafe(
            [{ id: 100, display_title: `QA prepare ${SHA}`, status: 'in_progress' }],
            100,
            SHA,
            null,
        ),
    ).toBe(true);
});

test('visible same-SHA Issue is reused even when an earlier preparation succeeded', () => {
    expect(
        assertRetrySafe(
            [
                {
                    id: 99,
                    display_title: `QA prepare ${SHA}`,
                    status: 'completed',
                    conclusion: 'success',
                },
            ],
            101,
            SHA,
            { number: 50 },
        ),
    ).toBe(true);
});

test('the handoff message carries the retry guidance the Slack step prints when delivery fails', () => {
    const issue = {
        number: 50,
        html_url: 'https://github.com/ChipIn-one/chipin-frontend/issues/50',
    };
    const value = handoffMessage({
        slackId: 'U0C9X8T4R2Q',
        issue,
        sha: SHA,
        url: 'https://chipin-frontend-abc-sylliks-projects.vercel.app',
    });
    expect(value.failure).toBe(
        'Slack delivery failed; retry the same SHA after checking webhook/channel.',
    );
    expect(value.text).toMatch(/^<@U0C9X8T4R2Q> Релиз-кандидат /);
});

test('the logged result never contains the Slack text or the Slack user ID', () => {
    const result = {
        outcome: 'QA_ISSUE_READY',
        slack: { text: '<@U0C9X8T4R2Q> Релиз-кандидат', failure: 'warn' },
    };
    const logged = loggedResult(result);
    expect(JSON.parse(logged)).toEqual({ outcome: 'QA_ISSUE_READY', slack: { post: true } });
    expect(logged).not.toContain('U0C9X8T4R2Q');
    expect(logged).not.toContain('text');
    expect(result.slack.text).toBe('<@U0C9X8T4R2Q> Релиз-кандидат');
    expect(JSON.parse(loggedResult({ outcome: 'IGNORED' }))).toEqual({ outcome: 'IGNORED' });
});

test('the entry scripts print through emitResult, never the raw result', () => {
    for (const file of ['scripts/release-qa-prepare.mjs', 'scripts/release-qa-result.mjs']) {
        const source = readFileSync(file, 'utf8');
        expect(source, file).toContain('emitResult(result, {');
        expect(source, file).not.toContain('JSON.stringify(result)');
        expect(source, file).not.toContain('slackOutputs(');
    }
});

test('every mentioned Slack user ID is masked before any output is written', () => {
    const run = text => {
        const events = [];
        emitResult(
            { outcome: 'X', slack: { text, failure: 'warn' } },
            {
                write: chunk => {
                    if (chunk) events.push(['write', chunk]);
                },
                output: chunk => events.push(['output', chunk]),
            },
        );
        return events;
    };
    const one = run(`<@U0C9X8T4R2Q> Релиз-кандидат ${COMMIT_LINK} — нужна проверка`);
    expect(one[0]).toEqual(['write', '::add-mask::U0C9X8T4R2Q\n']);
    expect(one.findIndex(([kind]) => kind === 'output')).toBe(2);
    expect(one[1][1]).not.toContain('U0C9X8T4R2Q');
    expect(one[2][1]).toContain('<@U0C9X8T4R2Q>');

    const two = run('<@U0OWNER123> QA PASS, <@U0C9X8T4R2Q> and <@U0OWNER123> again');
    expect(two[0]).toEqual(['write', '::add-mask::U0OWNER123\n::add-mask::U0C9X8T4R2Q\n']);
    expect(two.map(([kind]) => kind)).toEqual(['write', 'write', 'output']);

    expect(slackMasks({ text: 'syllik QA PASS <@not-an-id> <!channel>' })).toBe('');
    expect(slackMasks(undefined)).toBe('');
    const none = [];
    emitResult({ outcome: 'IGNORED' }, { write: chunk => chunk && none.push(chunk) });
    expect(none).toEqual(['{"outcome":"IGNORED"}\n']);
});

test('Slack step outputs use a random heredoc delimiter, and no message means no post', () => {
    const ids = ['ghadelimiter_1', 'ghadelimiter_2'];
    expect(slackOutputs({ text: 'a\nb', failure: 'warn' }, () => ids.shift())).toBe(
        'slack_text<<ghadelimiter_1\na\nb\nghadelimiter_1\n' +
            'slack_failure<<ghadelimiter_2\nwarn\nghadelimiter_2\n' +
            'slack_post=true\n',
    );
    expect(slackOutputs(undefined)).toBe('slack_post=false\n');
    const random = slackOutputs({ text: 'x', failure: 'y' });
    expect(random).toMatch(/^slack_text<<ghadelimiter_[0-9a-f-]{36}\nx\n/);
    expect(() =>
        slackOutputs({ text: 'ghadelimiter_1', failure: '' }, () => 'ghadelimiter_1'),
    ).toThrow(/delimiter/);
});

test('comment event re-reads Issue and comment before accepting current assigned QA result', () => {
    const body = `<!-- chipin-release-qa:v1 repo=ChipIn-one/chipin-frontend sha=${SHA} deployment=42 -->`;
    const issue = {
        number: 50,
        state: 'open',
        title: `Release QA ${SHA}`,
        body,
        created_at: '2026-10-23T10:00:00Z',
        html_url: 'https://github.com/ChipIn-one/chipin-frontend/issues/50',
        assignees: [{ login: 'syllik' }, { login: 'qa-tester' }],
    };
    const comment = {
        id: 8,
        issue_url: 'https://api.github.com/repos/ChipIn-one/chipin-frontend/issues/50',
        user: { login: 'qa-tester', type: 'User' },
        body: 'QA PASS',
        created_at: '2026-10-23T11:00:00Z',
        updated_at: '2026-10-23T11:00:00Z',
    };
    const event = {
        action: 'created',
        repository: { full_name: 'ChipIn-one/chipin-frontend' },
        issue: { number: 50 },
        comment: { id: 8, body: comment.body },
    };
    const api = {
        request: path => Promise.resolve(path.endsWith('/comments/8') ? comment : issue),
    };
    return validateResultEvent({ event, api })
        .then(value => {
            expect(value).toMatchObject({
                outcome: 'VALID_QA_RESULT',
                result: { outcome: 'PASS', sha: SHA, qa: 'qa-tester' },
            });
            return validateResultEvent({
                event,
                api: {
                    request: path =>
                        Promise.resolve(
                            path.endsWith('/comments/8')
                                ? { ...comment, updated_at: '2026-10-23T11:01:00Z' }
                                : issue,
                        ),
                },
            });
        })
        .then(
            () => {
                throw new Error('Edited result was accepted.');
            },
            error => {
                expect(error.message).toMatch(/edited/);
            },
        );
});

test('edited-to-PASS, edited-away and deleted QA results invalidate earlier validation', () => {
    const issue = {
        number: 50,
        state: 'open',
        title: `Release QA ${SHA}`,
        body: `<!-- chipin-release-qa:v1 repo=ChipIn-one/chipin-frontend sha=${SHA} deployment=42 -->`,
        created_at: '2026-10-23T10:00:00Z',
        html_url: 'https://github.com/ChipIn-one/chipin-frontend/issues/50',
        assignees: [{ login: 'syllik' }, { login: 'qa-tester' }],
    };
    const original = 'QA FAIL\nLogin is broken';
    const comment = {
        id: 8,
        issue_url: 'https://api.github.com/repos/ChipIn-one/chipin-frontend/issues/50',
        user: { login: 'qa-tester', type: 'User' },
        body: 'QA PASS',
        created_at: '2026-10-23T11:00:00Z',
        updated_at: '2026-10-23T11:01:00Z',
    };
    const base = {
        repository: { full_name: 'ChipIn-one/chipin-frontend' },
        issue: { number: 50 },
        comment: { id: 8, body: comment.body, user: comment.user },
    };
    const apiFor = current => ({
        request: path => Promise.resolve(path.endsWith('/comments/8') ? current : issue),
    });
    return validateResultEvent({
        event: { ...base, action: 'edited', changes: { body: { from: original } } },
        api: apiFor(comment),
    })
        .then(edited => {
            expect(edited.outcome).toMatch(/INVALIDATED|REVOKED/);
            return validateResultEvent({
                event: {
                    ...base,
                    action: 'edited',
                    comment: { ...base.comment, body: 'No result' },
                    changes: { body: { from: original } },
                },
                api: apiFor({ ...comment, body: 'No result' }),
            });
        })
        .then(away => {
            expect(away.outcome).toMatch(/INVALIDATED|REVOKED/);
            return validateResultEvent({
                event: { ...base, action: 'deleted', comment: { id: 8, user: comment.user } },
                api: apiFor(null),
            });
        })
        .then(deleted => {
            expect(deleted.outcome).toMatch(/INVALIDATED|REVOKED/);
            expect(deleted).not.toHaveProperty('result');
            return validateResultEvent({
                event: {
                    ...base,
                    action: 'deleted',
                    comment: { id: 8, body: comment.body, user: comment.user },
                },
                api: apiFor(null),
            });
        })
        .then(deletedWithBody => {
            expect(deletedWithBody.outcome).toMatch(/INVALIDATED|REVOKED/);
            expect(deletedWithBody).not.toMatchObject({ outcome: 'VALID_QA_RESULT' });
            expect(deletedWithBody).not.toHaveProperty('result');
        });
});

test('comment on an Issue without exactly one QA marker is ignored', () => {
    const comment = {
        id: 8,
        issue_url: 'https://api.github.com/repos/ChipIn-one/chipin-frontend/issues/50',
        user: { login: 'qa-tester', type: 'User' },
        body: 'Please look',
        created_at: '2026-10-23T11:00:00Z',
        updated_at: '2026-10-23T11:00:00Z',
    };
    const plain = {
        number: 50,
        state: 'open',
        title: `Release QA ${SHA}`,
        body: 'Not a QA issue',
        html_url: 'https://github.com/ChipIn-one/chipin-frontend/issues/50',
    };
    const doubled = {
        ...plain,
        body: `<!-- chipin-release-qa:v1 repo=ChipIn-one/chipin-frontend sha=${SHA} deployment=42 -->\n<!-- chipin-release-qa:v1 repo=ChipIn-one/chipin-frontend sha=${SHA} deployment=42 -->`,
    };
    const apiFor = issue => ({
        request: path => Promise.resolve(path.endsWith('/comments/8') ? comment : issue),
    });
    const edited = {
        action: 'edited',
        repository: { full_name: 'ChipIn-one/chipin-frontend' },
        issue: { number: 50 },
        comment: { id: 8, body: comment.body },
        changes: { body: { from: 'Earlier note' } },
    };
    return validateResultEvent({ event: edited, api: apiFor(plain) })
        .then(value => {
            expect(value).toEqual({ outcome: 'IGNORED' });
            return validateResultEvent({
                event: { ...edited, action: 'deleted' },
                api: apiFor(plain),
            });
        })
        .then(deleted => {
            expect(deleted).toEqual({ outcome: 'IGNORED' });
            return validateResultEvent({ event: edited, api: apiFor(doubled) });
        })
        .then(ambiguous => {
            expect(ambiguous).toEqual({ outcome: 'IGNORED' });
            const created = {
                action: 'created',
                repository: { full_name: 'ChipIn-one/chipin-frontend' },
                issue: { number: 50 },
                comment: { id: 8, body: 'QA PASS' },
            };
            const passComment = { ...comment, body: created.comment.body };
            return validateResultEvent({
                event: created,
                api: {
                    request: path =>
                        Promise.resolve(path.endsWith('/comments/8') ? passComment : plain),
                },
            });
        })
        .then(created => {
            expect(created).toEqual({ outcome: 'IGNORED' });
            expect(created).not.toMatchObject({ outcome: 'VALID_QA_RESULT' });
        });
});

test('deleting a non-result comment on a QA Issue is ignored when its body is readable', () => {
    const issue = {
        number: 50,
        state: 'open',
        title: `Release QA ${SHA}`,
        body: `<!-- chipin-release-qa:v1 repo=ChipIn-one/chipin-frontend sha=${SHA} deployment=42 -->`,
        created_at: '2026-10-23T10:00:00Z',
        html_url: 'https://github.com/ChipIn-one/chipin-frontend/issues/50',
        assignees: [{ login: 'qa-tester' }],
    };
    const note = 'Checking the preview now';
    const event = {
        action: 'deleted',
        repository: { full_name: 'ChipIn-one/chipin-frontend' },
        issue: { number: 50 },
        comment: { id: 8, body: note },
    };
    const readable = {
        request: path =>
            Promise.resolve(
                path.endsWith('/comments/8')
                    ? {
                          id: 8,
                          issue_url:
                              'https://api.github.com/repos/ChipIn-one/chipin-frontend/issues/50',
                          body: note,
                      }
                    : issue,
            ),
    };
    return validateResultEvent({ event, api: readable })
        .then(value => {
            expect(value).toEqual({ outcome: 'IGNORED' });
            return validateResultEvent({
                event: { ...event, comment: { id: 8, body: 'Not a result' } },
                api: {
                    request: path => Promise.resolve(path.endsWith('/comments/8') ? null : issue),
                },
            });
        })
        .then(missingComment => {
            expect(missingComment).toEqual({ outcome: 'IGNORED' });
            return validateResultEvent({
                event: { ...event, comment: { id: 8 } },
                api: {
                    request: path => Promise.resolve(path.endsWith('/comments/8') ? null : issue),
                },
            });
        })
        .then(missingBoth => {
            expect(missingBoth.outcome).toBe('QA_RESULT_INVALIDATED');
            expect(missingBoth).not.toHaveProperty('result');
            expect(missingBoth).not.toMatchObject({ outcome: 'VALID_QA_RESULT' });
        });
});

test('unauthorized QA result event cannot become a validated PASS', () => {
    const issue = {
        number: 50,
        state: 'open',
        title: `Release QA ${SHA}`,
        body: `<!-- chipin-release-qa:v1 repo=ChipIn-one/chipin-frontend sha=${SHA} deployment=42 -->`,
        created_at: '2026-10-23T10:00:00Z',
        assignees: [{ login: 'syllik' }, { login: 'qa-tester' }],
    };
    const comment = {
        id: 8,
        issue_url: 'https://api.github.com/repos/ChipIn-one/chipin-frontend/issues/50',
        user: { login: 'syllik', type: 'User' },
        body: 'QA PASS',
        created_at: '2026-10-23T11:00:00Z',
        updated_at: '2026-10-23T11:00:00Z',
    };
    const event = {
        action: 'created',
        repository: { full_name: 'ChipIn-one/chipin-frontend' },
        issue: { number: 50 },
        comment: { id: 8, body: comment.body },
    };
    return validateResultEvent({
        event,
        api: { request: path => Promise.resolve(path.endsWith('/comments/8') ? comment : issue) },
    }).then(
        () => {
            throw new Error('Unauthorized result was accepted.');
        },
        error => expect(error.message).toMatch(/assigned QA/),
    );
});

const OLD = 'c'.repeat(40);
// Our Workers Preview Deployments (docs/architecture/workers-release-flow.md §5.2): the version preview URL starts
// with the first 8 hex digits of the payload's version id.
const WORKERS_PREVIEW = 'Workers Preview \u2013 chipin-app';
const WORKERS_PREVIEW_QUERY = encodeURIComponent(WORKERS_PREVIEW);
const versionId = (prefix = '1a2b3c4d') => `${prefix}-5e6f-4a7b-8c9d-0e1f2a3b4c5d`;
const versionUrl = (prefix = '1a2b3c4d') =>
    `https://${prefix}-chipin-app-preview.olegbalah.workers.dev`;
const VERSION_ID = versionId();
const PREVIEW_URL = versionUrl();
const greenRun = sha => ({
    id: 1,
    head_sha: sha,
    head_branch: 'master',
    conclusion: 'success',
    status: 'completed',
    event: 'push',
    path: '.github/workflows/frontend-ci.yml',
});
const previewFor = (
    id,
    sha,
    environment = WORKERS_PREVIEW,
    prefix = '1a2b3c4d',
    source = 'master',
) => ({
    id,
    sha,
    ref: sha,
    environment,
    creator: { login: 'github-actions[bot]' },
    payload: {
        worker: 'chipin-app-preview',
        version_id: versionId(prefix),
        alias_url: null,
        source,
    },
});
const ok = url => [{ state: 'success', environment_url: url }];

function resolverApi({
    head = [SHA, OLD],
    previews = {},
    statuses = {},
    runs = {},
    deployments = {},
}) {
    return {
        request: path => {
            if (path.includes('/commits?sha=master'))
                return Promise.resolve(head.map(sha => ({ sha })));
            const single = /\/deployments\/(\d+)$/.exec(path);
            if (single && deployments[single[1]]) return Promise.resolve(deployments[single[1]]);
            throw new Error(`Unexpected request ${path}`);
        },
        list: path => {
            // GitHub filters `environment` by exact name, like the real API.
            const preview = /\/deployments\?environment=([^&]+)&sha=([0-9a-f]{40})$/.exec(path);
            if (preview)
                return Promise.resolve(
                    (previews[preview[2]] ?? []).filter(
                        item => item.environment === decodeURIComponent(preview[1]),
                    ),
                );
            const status = /\/deployments\/(\d+)\/statuses$/.exec(path);
            if (status) return Promise.resolve(statuses[status[1]] ?? []);
            throw new Error(`Unexpected list ${path}`);
        },
        listObject: path => Promise.resolve(runs[/head_sha=([0-9a-f]{40})/.exec(path)?.[1]] ?? []),
    };
}

test('zero-input resolver picks the newest successful Workers Preview of the master head with green frontend-ci', () => {
    const api = resolverApi({
        previews: {
            [SHA]: [previewFor(41, SHA, WORKERS_PREVIEW, 'abcd0000'), previewFor(42, SHA)],
        },
        statuses: {
            41: ok(versionUrl('abcd0000')),
            42: ok(PREVIEW_URL),
        },
        runs: { [SHA]: [greenRun(SHA)] },
    });
    return resolveCandidate({ api }).then(value => {
        expect(value).toMatchObject({
            sha: SHA,
            deploymentId: 42,
            url: PREVIEW_URL,
            head: SHA,
            fallback: false,
            skipped: [],
        });
    });
});

test('zero-input resolver takes a master build first and never a Vercel or site Preview', () => {
    const api = resolverApi({
        previews: {
            [SHA]: [
                previewFor(40, SHA, WORKERS_PREVIEW, '1a2b3c4d', 'master'),
                previewFor(41, SHA, WORKERS_PREVIEW, 'aaaa0000', 'pr'),
                previewFor(42, SHA, 'Workers Preview \u2013 chipin-site', 'bbbb0000'),
                previewFor(43, SHA, 'Preview \u2013 chipin-frontend', 'cccc0000'),
            ],
        },
        statuses: {
            40: ok(PREVIEW_URL),
            41: ok(versionUrl('aaaa0000')),
            42: ok(versionUrl('bbbb0000')),
            43: ok(versionUrl('cccc0000')),
        },
        runs: { [SHA]: [greenRun(SHA)] },
    });
    return resolveCandidate({ api }).then(value => {
        expect(value).toMatchObject({ sha: SHA, deploymentId: 40, url: PREVIEW_URL });
    });
});

test('zero-input resolver falls back to the newest master SHA with a successful Preview and green frontend-ci', () => {
    const api = resolverApi({
        head: [SHA, BASE, OLD],
        previews: {
            [BASE]: [previewFor(43, BASE, WORKERS_PREVIEW, '0000abcd')],
            [OLD]: [previewFor(44, OLD)],
        },
        statuses: {
            43: ok(versionUrl('0000abcd')),
            44: ok(PREVIEW_URL),
        },
        runs: {
            [BASE]: [{ ...greenRun(BASE), status: 'in_progress', conclusion: null }],
            [OLD]: [greenRun(OLD)],
        },
    });
    return resolveCandidate({ api }).then(value => {
        expect(value).toMatchObject({ sha: OLD, deploymentId: 44, head: SHA, fallback: true });
        expect(value.skipped.map(item => item.sha)).toEqual([SHA, BASE]);
        expect(value.skipped[0].reason).toMatch(/Preview/);
        expect(value.skipped[1].reason).toMatch(/frontend-ci/);
    });
});

test('zero-input resolver ignores a Preview for a non-head SHA, untrusted creators, failed statuses and moving aliases', () => {
    const api = resolverApi({
        head: [SHA],
        previews: {
            [SHA]: [
                previewFor(45, OLD),
                { ...previewFor(46, SHA), creator: { login: 'syllik' } },
                previewFor(47, SHA),
                previewFor(48, SHA),
                previewFor(49, SHA),
                {
                    ...previewFor(50, SHA),
                    payload: { worker: 'chipin-app-dev', version_id: VERSION_ID },
                },
            ],
        },
        statuses: {
            45: ok(PREVIEW_URL),
            46: ok(PREVIEW_URL),
            47: [{ state: 'failure', environment_url: PREVIEW_URL }],
            48: ok('https://master-chipin-app-preview.olegbalah.workers.dev'),
            49: ok(versionUrl('9a9a9a9a')),
            50: ok(PREVIEW_URL),
        },
        runs: { [SHA]: [greenRun(SHA)] },
    });
    return resolveCandidate({ api }).then(
        () => {
            throw new Error('Untrusted Preview was resolved.');
        },
        error => expect(error.message).toMatch(/No eligible/),
    );
});

test('zero-input resolver fails closed when no master SHA has an eligible Preview', () => {
    return resolveCandidate({ api: resolverApi({}) }).then(
        () => {
            throw new Error('Resolved without a Preview.');
        },
        error => expect(error.message).toMatch(/No eligible.*Preview/),
    );
});

test('explicit overrides: SHA only resolves its Preview, deployment ID only takes its SHA, both pass through', () => {
    const api = resolverApi({
        previews: { [OLD]: [previewFor(44, OLD)] },
        statuses: { 44: ok(PREVIEW_URL) },
        deployments: { 44: previewFor(44, OLD) },
    });
    return resolveCandidate({ api, sha: OLD })
        .then(bySha => {
            expect(bySha).toMatchObject({ sha: OLD, deploymentId: 44, fallback: false });
            return resolveCandidate({ api, deploymentId: '44' });
        })
        .then(byId => {
            expect(byId).toMatchObject({ sha: OLD, deploymentId: 44 });
            return resolveCandidate({ api, sha: SHA, deploymentId: '42' });
        })
        .then(both => {
            expect(both).toMatchObject({ sha: SHA, deploymentId: 42 });
            return resolveCandidate({ api, sha: 'abc' });
        })
        .then(
            () => {
                throw new Error('Short SHA accepted.');
            },
            error => expect(error.message).toMatch(/40-character/),
        );
});

test('zero-input runs: an auto run in progress or a successful auto run for the same head SHA stays ambiguous', () => {
    const auto = (status, conclusion, headSha) => ({
        id: 99,
        display_title: 'QA prepare auto',
        status,
        conclusion,
        head_sha: headSha,
    });
    expect(() => assertRetrySafe([auto('in_progress', null, OLD)], 101, SHA, null)).toThrow(
        /ambiguous/,
    );
    expect(() => assertRetrySafe([auto('completed', 'success', SHA)], 101, SHA, null)).toThrow(
        /ambiguous/,
    );
    expect(assertRetrySafe([auto('completed', 'success', OLD)], 101, SHA, null)).toBe(true);
    expect(assertRetrySafe([auto('completed', 'failure', SHA)], 101, SHA, null)).toBe(true);
});

const COMMIT_LINK = `<https://github.com/ChipIn-one/chipin-frontend/commit/${SHA}|aaaaaaa>`;
const LINK_LINES = [
    `<${PREVIEW_URL}|QA Build>`,
    '<https://github.com/ChipIn-one/chipin-frontend/issues/50|QA Issue #50>',
    '<https://github.com/ChipIn-one/chipin-frontend/blob/master/docs/qa/README.md|QA Guide>',
];
// A prepared handoff links the pinned host: manual QA (Google sign-in included) runs on app-preview.chipin.one.
const PIN_LINK_LINES = ['<https://app-preview.chipin.one|QA Build>', ...LINK_LINES.slice(1)];
// No bare URL: every https:// must open a Slack link.
const noBareUrl = text =>
    expect(text.replace(/<https:\/\/[^<>|\s]+\|[^<>|]+>/g, '')).not.toContain('https://');

test('handoff mentions the QA with Slack links and no "Missing QA steps" line', () => {
    const issue = {
        number: 50,
        html_url: 'https://github.com/ChipIn-one/chipin-frontend/issues/50',
    };
    const value = handoffMessage({
        slackId: 'U0C9X8T4R2Q',
        issue,
        sha: SHA,
        url: PREVIEW_URL,
        missingSteps: [13, 14],
    });
    const posted = [value.text];
    expect(posted[0]).not.toMatch(/Missing QA steps/);
    expect(posted[0]).toBe(
        [`<@U0C9X8T4R2Q> Релиз-кандидат ${COMMIT_LINK} — нужна проверка`, ...LINK_LINES].join('\n'),
    );
    noBareUrl(posted[0]);
});

test('handoff for the owner as QA says the owner checks and mentions nobody', () => {
    const issue = {
        number: 50,
        html_url: 'https://github.com/ChipIn-one/chipin-frontend/issues/50',
    };
    const value = handoffMessage({
        slackId: null,
        issue,
        sha: SHA,
        url: PREVIEW_URL,
    });
    const posted = [value.text];
    expect(posted[0]).toBe(
        [`Релиз-кандидат ${COMMIT_LINK} — проверяет владелец`, ...LINK_LINES].join('\n'),
    );
    expect(posted[0]).not.toContain('<@');
    noBareUrl(posted[0]);
});

function evidenceApi({
    files = ['docs/help.md'],
    pulls = 'linked',
    prFiles = ['docs/help.md'],
    commitFiles = files,
    head = null,
    raw = {},
} = {}) {
    const merged = {
        number: 20,
        node_id: 'PR_20',
        merged_at: '2026-10-23T10:00:00Z',
        base: { ref: 'master' },
    };
    return {
        request: path => {
            if (path.includes('/commits?sha=master'))
                return Promise.resolve(head ? [{ sha: head.sha }, { sha: SHA }] : [{ sha: SHA }]);
            if (path.endsWith('/deployments/42')) return Promise.resolve(previewFor(42, SHA));
            if (path.includes('/rules/branches/master'))
                return Promise.resolve([
                    {
                        type: 'required_status_checks',
                        parameters: {
                            required_status_checks: [
                                { context: 'frontend-ci', integration_id: 15368 },
                            ],
                        },
                    },
                ]);
            if (path.includes(`/compare/${SHA}...master`))
                return Promise.resolve({ status: 'identical' });
            if (path.includes(`/compare/${BASE}...${SHA}`))
                return Promise.resolve({
                    status: 'ahead',
                    total_commits: 1,
                    commits: [{ sha: SHA }],
                    files: files.map(filename => ({ filename })),
                });
            if (path.endsWith(`/commits/${SHA}?per_page=100&page=1`))
                return Promise.resolve({
                    sha: SHA,
                    files: commitFiles.map(filename => ({ filename })),
                });
            if (path.endsWith('/issues/12'))
                return Promise.resolve({
                    number: 12,
                    repository_url: 'https://api.github.com/repos/ChipIn-one/chipin-frontend',
                    body: '## Acceptance\n- [ ] Documentation updated',
                });
            throw new Error(`Unexpected request ${path}`);
        },
        list: path => {
            if (path.endsWith(`/deployments?environment=${WORKERS_PREVIEW_QUERY}&sha=${SHA}`))
                return Promise.resolve([previewFor(42, SHA)]);
            if (
                head &&
                path.endsWith(`/deployments?environment=${WORKERS_PREVIEW_QUERY}&sha=${head.sha}`)
            )
                return Promise.resolve(head.preview ? [previewFor(90, head.sha)] : []);
            if (
                /\/deployments\?environment=(Preview|Production)%20%E2%80%93%20chipin-frontend/.test(
                    path,
                )
            )
                return Promise.resolve([]);
            if (head && path.endsWith('/deployments/90/statuses'))
                return Promise.resolve(ok(PREVIEW_URL));
            if (path.endsWith('/deployments/42/statuses')) return Promise.resolve(ok(PREVIEW_URL));
            if (path.endsWith('/deployments?environment=Production'))
                return Promise.resolve([
                    {
                        id: 7,
                        sha: BASE,
                        ref: BASE,
                        environment: 'Production',
                        creator: { login: 'vercel[bot]' },
                    },
                ]);
            if (path.endsWith('/deployments/7/statuses'))
                return Promise.resolve([
                    { state: 'success', environment_url: 'https://chipin.one' },
                ]);
            if (path.endsWith(`/commits/${SHA}/statuses`)) return Promise.resolve([]);
            if (path.endsWith(`/commits/${SHA}/pulls`))
                return Promise.resolve(pulls ? [merged] : []);
            if (path.endsWith('/pulls/20/files'))
                return Promise.resolve(prFiles.map(filename => ({ filename })));
            throw new Error(`Unexpected list ${path}`);
        },
        listObject: (path, key) =>
            Promise.resolve(
                key === 'check_runs'
                    ? [
                          {
                              name: 'frontend-ci',
                              head_sha: SHA,
                              conclusion: 'success',
                              status: 'completed',
                              app: { id: 15368, slug: 'github-actions' },
                          },
                      ]
                    : [greenRun(SHA)],
            ),
        raw: path => {
            if (Object.hasOwn(raw, path))
                return raw[path] instanceof Error
                    ? Promise.reject(raw[path])
                    : Promise.resolve(raw[path]);
            throw new Error(`Unexpected raw ${path}`);
        },
        graphql: () =>
            Promise.resolve({
                node: {
                    closingIssuesReferences:
                        pulls === 'dependabot'
                            ? { totalCount: 0, nodes: [] }
                            : {
                                  totalCount: 1,
                                  nodes: [
                                      {
                                          number: 12,
                                          repository: {
                                              nameWithOwner: 'ChipIn-one/chipin-frontend',
                                          },
                                      },
                                  ],
                              },
                },
            }),
    };
}

const ownerEnv = {
    CHIPIN_DEV_READ_TOKEN: 'read',
    // The `pin` job's outputs: the candidate pinned on app-preview.chipin.one.
    PINNED_SHA: SHA,
    PINNED_VERSION_ID: VERSION_ID,
    GITHUB_ACTOR: 'syllik',
    GITHUB_TRIGGERING_ACTOR: 'syllik',
    GITHUB_REF: 'refs/heads/master',
    GITHUB_SERVER_URL: 'https://github.com',
    GITHUB_REPOSITORY: 'ChipIn-one/chipin-frontend',
    GITHUB_RUN_ID: '777',
};

test('zero-input dispatch on a non-UI compare resolves the candidate, records no manual QA and returns one Slack line', () => {
    const env = {
        ...ownerEnv,
        CANDIDATE_SHA: '',
        PREVIEW_DEPLOYMENT_ID: '',
        QA_PRIORITY: '',
    };
    return prepareAndRecord({
        env,
        readApi: evidenceApi(),
        writeApi: null,
        probe: () => Promise.resolve(),
    }).then(value => {
        expect(value).toMatchObject({
            outcome: 'NO_MANUAL_QA_REQUIRED',
            sha: SHA,
            evidence: ['docs/help.md'],
            included: [{ issue: 12, pulls: [20] }],
            candidate: { sha: SHA, deploymentId: 42, url: PREVIEW_URL, fallback: false },
        });
        expect(value.slack).toEqual({
            text: `Релиз-кандидат ${COMMIT_LINK} — QA не нужен, UI не менялся\n<${PREVIEW_URL}|Build>`,
            failure: 'Slack delivery failed; check the webhook and channel.',
        });
        noBareUrl(value.slack.text);
    });
});

test('an unlinked docs-only commit and a Dependabot PR without an Issue no longer block', () => {
    const env = { ...ownerEnv, CANDIDATE_SHA: SHA, PREVIEW_DEPLOYMENT_ID: '42', QA_PRIORITY: 'P2' };
    return prepareAndRecord({
        env,
        readApi: evidenceApi({ pulls: null }),
        writeApi: null,
        probe: () => Promise.resolve(),
    })
        .then(value => {
            // No webhook in the script env: the line is still built; the Slack step skips or posts it.
            expect(value).toMatchObject({
                outcome: 'NO_MANUAL_QA_REQUIRED',
                noQa: [{ commit: SHA }],
            });
            expect(value.slack.text).toMatch(/QA не нужен/);
            const dependabot = evidenceApi({
                pulls: 'dependabot',
                files: ['package.json', 'package-lock.json'],
                prFiles: ['package.json', 'package-lock.json'],
                raw: packageRaw({
                    dev: { eslint: '^9.1.0' },
                    lockPackages: {
                        'node_modules/i18next': { version: '26.4.2' },
                        'node_modules/eslint': { version: '9.1.0', dev: true },
                    },
                }),
            });
            return prepareAndRecord({
                env,
                readApi: dependabot,
                writeApi: null,
                probe: () => Promise.resolve(),
            });
        })
        .then(value => {
            expect(value).toMatchObject({
                outcome: 'NO_MANUAL_QA_REQUIRED',
                noQa: [{ pull: 20, commits: [SHA] }],
            });
        });
});

test('an unlinked commit under src/ still blocks the handoff', () => {
    const env = { ...ownerEnv, CANDIDATE_SHA: SHA, PREVIEW_DEPLOYMENT_ID: '42', QA_PRIORITY: 'P2' };
    return prepareAndRecord({
        env,
        readApi: evidenceApi({ pulls: null, files: ['apps/app/src/App.tsx'] }),
        writeApi: null,
        probe: () => Promise.resolve(),
    }).then(
        () => {
            throw new Error('Unlinked UI commit was accepted.');
        },
        error => expect(error.message).toMatch(/unlinked commit.*UI-affecting/),
    );
});

test('the no-QA line never reads the webhook, so a Slack outcome cannot change the outcome', () => {
    const env = {
        ...ownerEnv,
        CANDIDATE_SHA: SHA,
        PREVIEW_DEPLOYMENT_ID: '42',
        QA_PRIORITY: 'P2',
        SLACK_WEBHOOK_CI: 'not a webhook',
        SLACK_WEBHOOK_FE_RELEASES: 'not a webhook',
    };
    return prepareAndRecord({
        env,
        readApi: evidenceApi(),
        writeApi: null,
        probe: () => Promise.resolve(),
    }).then(value =>
        expect(value).toMatchObject({
            outcome: 'NO_MANUAL_QA_REQUIRED',
            slack: { failure: 'Slack delivery failed; check the webhook and channel.' },
        }),
    );
});

test('dispatch outside the owner or with an invalid explicit priority is rejected before any read', () => {
    const env = { ...ownerEnv, CANDIDATE_SHA: '', PREVIEW_DEPLOYMENT_ID: '', QA_PRIORITY: 'P9' };
    expect(() => prepareAndRecord({ env, readApi: evidenceApi(), writeApi: null })).toThrow(
        /QA_PRIORITY/,
    );
    expect(() =>
        prepareAndRecord({
            env: { ...env, QA_PRIORITY: '', GITHUB_ACTOR: 'someone' },
            readApi: evidenceApi(),
            writeApi: null,
        }),
    ).toThrow(/syllik/);
});

const DEN_ASSIGNED = [{ login: 'syllik' }, { login: 'qa-tester' }];
const OWNER_ONLY = [{ login: 'syllik' }];
const OWNER = { login: 'syllik', type: 'User' };

function resultFixture({
    body = 'QA PASS',
    user = { login: 'qa-tester', type: 'User' },
    updatedAt = '2026-10-23T11:00:00Z',
    state = 'open',
    title = `Release QA ${SHA}`,
    assignees = DEN_ASSIGNED,
} = {}) {
    const issue = {
        number: 50,
        state,
        title,
        body: `<!-- chipin-release-qa:v1 repo=ChipIn-one/chipin-frontend sha=${SHA} deployment=42 -->`,
        created_at: '2026-10-23T10:00:00Z',
        html_url: 'https://github.com/ChipIn-one/chipin-frontend/issues/50',
        assignees,
    };
    const comment = {
        id: 8,
        issue_url: 'https://api.github.com/repos/ChipIn-one/chipin-frontend/issues/50',
        user,
        body,
        created_at: '2026-10-23T11:00:00Z',
        updated_at: updatedAt,
    };
    const event = {
        action: 'created',
        repository: { full_name: 'ChipIn-one/chipin-frontend' },
        issue: { number: 50 },
        comment: { id: 8, body },
    };
    return {
        event,
        api: { request: path => Promise.resolve(path.endsWith('/comments/8') ? comment : issue) },
    };
}

test('a valid result with a leading space and notes returns one Slack line mentioning the mapped owner', () => {
    const { event, api } = resultFixture({ body: ' qa pass \nAll checks done' });
    const env = { SLACK_USER_MAP: '{"syllik":"U0OWNER123"}' };
    return readAndRecord({
        event,
        api,
        env,
    }).then(value => {
        expect(value).toMatchObject({
            outcome: 'VALID_QA_RESULT',
            result: { outcome: 'PASS', sha: SHA, qa: 'qa-tester' },
            slack: { failure: 'Slack delivery failed; check the webhook and channel.' },
        });
        const posted = [value.slack.text];
        expect(posted).toEqual([
            `<@U0OWNER123> QA PASS по ${COMMIT_LINK} — <https://github.com/ChipIn-one/chipin-frontend/issues/50|QA Issue #50> (QA: qa-tester)`,
        ]);
        noBareUrl(posted[0]);
        expect(posted[0]).not.toContain('All checks done');
    });
});

test('a valid result carries the guidance the Slack step prints when delivery fails', () => {
    const { event, api } = resultFixture({ body: 'QA FAIL\nSettle up is broken' });
    return readAndRecord({
        event,
        api,
        env: { SLACK_USER_MAP: '{}' },
    }).then(value => {
        expect(value).toMatchObject({
            outcome: 'VALID_QA_RESULT',
            result: { outcome: 'FAIL' },
            slack: { failure: 'Slack delivery failed; check the webhook and channel.' },
        });
        expect(value.slack.text).toMatch(/^syllik QA FAIL по /);
    });
});

test('owner, non-assigned, bot and edited results are rejected and never reach Slack; other comments are ignored', () => {
    let posts = 0;
    const post = recordSlack(() => {
        posts += 1;
    });
    const env = { SLACK_USER_MAP: '{}' };
    const rejected = [
        resultFixture({ user: { login: 'syllik', type: 'User' } }),
        resultFixture({ user: { login: 'stranger', type: 'User' } }),
        resultFixture({ user: { login: 'github-actions[bot]', type: 'Bot' } }),
        resultFixture({ updatedAt: '2026-10-23T11:05:00Z' }),
    ];
    const next = index => {
        if (index === rejected.length) return Promise.resolve();
        return readAndRecord({ ...rejected[index], env, post })
            .then(
                () => {
                    throw new Error(`Rejected case ${index} was accepted.`);
                },
                error => expect(error.message).toMatch(/assigned QA|human|edited/),
            )
            .then(() => next(index + 1));
    };
    return next(0)
        .then(() =>
            readAndRecord({
                ...resultFixture({ body: 'Starting now, QA PASS later' }),
                env,
                post,
            }),
        )
        .then(value => {
            expect(value).toEqual({ outcome: 'IGNORED' });
            expect(posts).toBe(0);
        });
});

const HEAD = 'd'.repeat(40);
const contentsPath = (file, ref) => `/repos/ChipIn-one/chipin-frontend/contents/${file}?ref=${ref}`;
const pkgText = (dependencies, devDependencies, version = '1.0.8') =>
    JSON.stringify({ name: 'chipin-frontend', version, dependencies, devDependencies });
const lockText = (packages, version = '1.0.8') =>
    JSON.stringify({ lockfileVersion: 3, version, packages: { '': { version }, ...packages } });

function packageRaw({
    deps = { i18next: '^26.4.2' },
    dev = { eslint: '^9.0.0' },
    lockPackages = {
        'node_modules/i18next': { version: '26.4.2' },
        'node_modules/eslint': { version: '9.0.0', dev: true },
    },
} = {}) {
    const basePackages = {
        'node_modules/i18next': { version: '26.4.2' },
        'node_modules/eslint': { version: '9.0.0', dev: true },
    };
    return {
        [contentsPath('package.json', BASE)]: pkgText({ i18next: '^26.4.2' }, { eslint: '^9.0.0' }),
        [contentsPath('package-lock.json', BASE)]: lockText(basePackages),
        [contentsPath('package.json', SHA)]: pkgText(deps, dev),
        [contentsPath('package-lock.json', SHA)]: lockText(lockPackages),
        // No app workspace manifest at either commit (the GitHub contents API: absent = null).
        [contentsPath('apps/app/package.json', BASE)]: null,
        [contentsPath('apps/app/package.json', SHA)]: null,
    };
}

test('dependencies moved from the root package.json into apps/app/package.json are not a change (04-0a)', () => {
    const files = ['package.json', 'apps/app/package.json', 'package-lock.json'];
    const moved = raw => ({
        ...packageRaw(),
        [contentsPath('package.json', SHA)]: pkgText({}, { eslint: '^9.0.0' }),
        [contentsPath('apps/app/package.json', SHA)]: JSON.stringify({
            name: '@chipin/app',
            dependencies: { i18next: raw },
        }),
    });
    return readPackageBuildChanges(evidenceApi({ raw: moved('^26.4.2') }), files, BASE, SHA)
        .then(changes => {
            expect(changes).toEqual([]);
            return readPackageBuildChanges(
                evidenceApi({ raw: moved('^26.5.0') }),
                files,
                BASE,
                SHA,
            );
        })
        .then(changes => expect(changes).toEqual(['package.json dependencies: i18next']));
});

test('package evidence is read at the Production baseline and the candidate', () => {
    const files = ['package.json', 'package-lock.json'];
    const bump = evidenceApi({
        raw: packageRaw({
            deps: { i18next: '^26.5.0' },
            lockPackages: {
                'node_modules/i18next': { version: '26.5.0' },
                'node_modules/eslint': { version: '9.0.0', dev: true },
            },
        }),
    });
    return readPackageBuildChanges(bump, files, BASE, SHA)
        .then(changes => {
            expect(changes).toEqual([
                'package.json dependencies: i18next',
                'package-lock.json: i18next',
            ]);
            const lint = evidenceApi({
                raw: packageRaw({
                    dev: { eslint: '^9.1.0' },
                    lockPackages: {
                        'node_modules/i18next': { version: '26.4.2' },
                        'node_modules/eslint': { version: '9.1.0', dev: true },
                    },
                }),
            });
            return readPackageBuildChanges(lint, files, BASE, SHA);
        })
        .then(changes => {
            expect(changes).toEqual([]);
            return readPackageBuildChanges(evidenceApi(), ['apps/app/src/App.tsx'], BASE, SHA);
        })
        .then(changes => {
            expect(changes).toEqual([]);
            const broken = evidenceApi({
                raw: {
                    ...packageRaw(),
                    [contentsPath('package-lock.json', SHA)]: new Error('HTTP 500'),
                },
            });
            return readPackageBuildChanges(broken, files, BASE, SHA);
        })
        .then(changes =>
            expect(changes).toEqual([
                'package.json/package-lock.json evidence is unreadable; treated as build-affecting',
            ]),
        );
});

test('an unlinked Dependabot dependencies bump goes to a QA Issue instead of blocking or skipping QA', () => {
    const files = ['package.json', 'package-lock.json'];
    const readApi = evidenceApi({
        pulls: null,
        files,
        raw: packageRaw({ deps: { i18next: '^26.5.0' } }),
    });
    const env = { ...ownerEnv, CANDIDATE_SHA: SHA, PREVIEW_DEPLOYMENT_ID: '42', QA_PRIORITY: 'P2' };
    // Reaching the handoff configuration check proves the plan needs a QA Issue and nothing blocked before it.
    return prepareAndRecord({ env, readApi, writeApi: null, probe: () => Promise.resolve() }).then(
        () => {
            throw new Error('Build-affecting bump skipped QA.');
        },
        error => expect(error.message).toMatch(/CHIPIN_ISSUE_WRITE_TOKEN/),
    );
});

test('an unlinked lint devDependency bump stays NO_MANUAL_QA_REQUIRED', () => {
    const files = ['package.json', 'package-lock.json'];
    const readApi = evidenceApi({
        pulls: null,
        files,
        raw: packageRaw({
            dev: { eslint: '^9.1.0' },
            lockPackages: {
                'node_modules/i18next': { version: '26.4.2' },
                'node_modules/eslint': { version: '9.1.0', dev: true },
            },
        }),
    });
    const env = { ...ownerEnv, CANDIDATE_SHA: SHA, PREVIEW_DEPLOYMENT_ID: '42', QA_PRIORITY: 'P2' };
    return prepareAndRecord({ env, readApi, writeApi: null, probe: () => Promise.resolve() }).then(
        value =>
            expect(value).toMatchObject({
                outcome: 'NO_MANUAL_QA_REQUIRED',
                noQa: [{ commit: SHA }],
            }),
    );
});

test('a fallback candidate is labelled as not the master head on the no-QA line', () => {
    const posted = [];
    const post = recordSlack(text => posted.push(text));
    const env = {
        ...ownerEnv,
        CANDIDATE_SHA: '',
        PREVIEW_DEPLOYMENT_ID: '',
    };
    return prepareAndRecord({
        env,
        readApi: evidenceApi({ head: { sha: HEAD, preview: true } }),
        writeApi: null,
        post,
        probe: () => Promise.resolve(),
    })
        .then(value => {
            expect(value.candidate).toMatchObject({ sha: SHA, head: HEAD, fallback: true });
            expect(posted[0].split('\n')[0]).toBe(
                `Релиз-кандидат ${COMMIT_LINK} — QA не нужен, UI не менялся (не последний коммит master ${HEAD.slice(0, 7)}: ждёт CI)`,
            );
            posted.length = 0;
            return prepareAndRecord({
                env,
                readApi: evidenceApi({ head: { sha: HEAD, preview: false } }),
                writeApi: null,
                post,
                probe: () => Promise.resolve(),
            });
        })
        .then(() => {
            expect(posted[0]).toContain(
                `(не последний коммит master ${HEAD.slice(0, 7)}: ждёт Preview)`,
            );
            posted.length = 0;
            return prepareAndRecord({
                env,
                readApi: evidenceApi(),
                writeApi: null,
                post,
                probe: () => Promise.resolve(),
            });
        })
        .then(() => expect(posted[0]).not.toContain('не последний коммит'));
});

test('a fallback candidate is labelled as not the master head on the handoff line', () => {
    const issue = {
        number: 50,
        html_url: 'https://github.com/ChipIn-one/chipin-frontend/issues/50',
    };
    const { text } = handoffMessage({
        slackId: 'U0C9X8T4R2Q',
        issue,
        sha: SHA,
        url: PREVIEW_URL,
        fallbackNote: ` (не последний коммит master ${HEAD.slice(0, 7)}: ждёт CI)`,
    });
    expect(text.split('\n')[0]).toBe(
        `<@U0C9X8T4R2Q> Релиз-кандидат ${COMMIT_LINK} — нужна проверка (не последний коммит master ddddddd: ждёт CI)`,
    );
});

function editedFixture({
    action = 'edited',
    user = { login: 'qa-tester', type: 'User' },
    from = 'QA PASS',
    to = 'QA FAIL',
    assignees = DEN_ASSIGNED,
} = {}) {
    const { api } = resultFixture({ updatedAt: '2026-10-23T11:05:00Z', body: to, user, assignees });
    const event = {
        action,
        repository: { full_name: 'ChipIn-one/chipin-frontend' },
        issue: { number: 50 },
        comment: { id: 8, body: action === 'deleted' ? from : to, user },
        changes: action === 'edited' ? { body: { from } } : undefined,
    };
    if (action === 'deleted')
        return {
            event,
            api: {
                request: path =>
                    path.endsWith('/comments/8') ? Promise.resolve(null) : api.request(path),
            },
        };
    return { event, api };
}

test('editing or deleting a result from the assigned QA posts one "no longer valid" line', () => {
    const posted = [];
    const post = recordSlack(text => posted.push(text));
    const env = { SLACK_USER_MAP: '{"syllik":"U0OWNER123"}' };
    return readAndRecord({ ...editedFixture(), env, post })
        .then(value => {
            expect(value).toMatchObject({
                outcome: 'QA_RESULT_INVALIDATED',
                slack: { text: expect.any(String) },
            });
            expect(posted).toEqual([
                `<@U0OWNER123> Результат QA по ${COMMIT_LINK} отозван — <https://github.com/ChipIn-one/chipin-frontend/issues/50|QA Issue #50>`,
            ]);
            noBareUrl(posted[0]);
            return readAndRecord({ ...editedFixture({ action: 'deleted' }), env, post });
        })
        .then(value => {
            expect(value).toMatchObject({
                outcome: 'QA_RESULT_INVALIDATED',
                slack: { text: expect.any(String) },
            });
            expect(posted).toHaveLength(2);
            return readAndRecord({
                ...editedFixture(),
                env,
            });
        })
        .then(value => {
            expect(value).toMatchObject({
                outcome: 'QA_RESULT_INVALIDATED',
                slack: { failure: 'Slack delivery failed; check the webhook and channel.' },
            });
            return readAndRecord({
                ...editedFixture({ user: { login: 'stranger', type: 'User' } }),
                env,
                post,
            });
        })
        .then(value => {
            expect(value.outcome).toBe('QA_RESULT_INVALIDATED');
            expect(value).not.toHaveProperty('slack');
            expect(posted).toHaveLength(2);
        });
});

test('a near-miss first line from the assigned QA fails with the allowed lines; from anyone else it is ignored', () => {
    let posts = 0;
    const post = recordSlack(() => {
        posts += 1;
    });
    const env = { SLACK_USER_MAP: '{}' };
    const next = bodies => {
        if (bodies.length === 0) return Promise.resolve();
        return readAndRecord({ ...resultFixture({ body: bodies[0] }), env, post })
            .then(
                () => {
                    throw new Error(`Near miss ${bodies[0]} passed.`);
                },
                error =>
                    expect(error.message).toBe(
                        'QA result first line must be exactly QA PASS, QA FAIL or QA BLOCKED.',
                    ),
            )
            .then(() => next(bodies.slice(1)));
    };
    return next(['QA PASSED', '**QA PASS**', 'QA PASS.'])
        .then(() =>
            Promise.all([
                readAndRecord({
                    ...resultFixture({
                        body: 'QA PASSED',
                        user: { login: 'stranger', type: 'User' },
                    }),
                    env,
                    post,
                }),
                readAndRecord({
                    ...resultFixture({
                        body: 'QA PASSED',
                        user: { login: 'syllik', type: 'User' },
                    }),
                    env,
                    post,
                }),
            ]),
        )
        .then(values => {
            expect(values).toEqual([{ outcome: 'IGNORED' }, { outcome: 'IGNORED' }]);
            expect(posts).toBe(0);
        });
});

test('a marker in a closed Issue or in an Issue with another title is not accepted', () => {
    const env = { SLACK_USER_MAP: '{}' };
    let posts = 0;
    const post = recordSlack(() => {
        posts += 1;
    });
    return Promise.all([
        readAndRecord({ ...resultFixture({ state: 'closed' }), env, post }),
        readAndRecord({ ...resultFixture({ title: 'My own QA notes' }), env, post }),
        readAndRecord({ ...resultFixture({ title: `Release QA ${BASE}` }), env, post }),
        readAndRecord({
            ...editedFixture(),
            api: resultFixture({ state: 'closed', updatedAt: '2026-10-23T11:05:00Z' }).api,
            env,
            post,
        }),
    ]).then(values => {
        expect(values).toEqual([
            { outcome: 'IGNORED' },
            { outcome: 'IGNORED' },
            { outcome: 'IGNORED' },
            { outcome: 'IGNORED' },
        ]);
        expect(posts).toBe(0);
    });
});

test('the "no longer valid" line is sent only when the previous body was a valid result', () => {
    const posted = [];
    const post = recordSlack(text => posted.push(text));
    const env = { SLACK_USER_MAP: '{}' };
    return readAndRecord({
        ...editedFixture({ from: 'QA PASSED', to: 'QA PASS' }),
        env,
        post,
    })
        .then(nearMissFixed => {
            expect(nearMissFixed.outcome).toBe('QA_RESULT_INVALIDATED');
            expect(nearMissFixed).not.toHaveProperty('slack');
            return readAndRecord({
                ...editedFixture({ from: 'Checking now', to: 'QA PASS' }),
                env,
                post,
            });
        })
        .then(noteToResult => {
            expect(noteToResult).not.toHaveProperty('slack');
            return readAndRecord({
                ...editedFixture({ action: 'deleted', from: 'QA PASSED' }),
                env,
                post,
            });
        })
        .then(deletedNearMiss => {
            expect(deletedNearMiss).toEqual({ outcome: 'IGNORED' });
            const missing = editedFixture({ action: 'deleted' });
            return readAndRecord({
                event: { ...missing.event, comment: { id: 8, user: missing.event.comment.user } },
                api: missing.api,
                env,
                post,
            });
        })
        .then(deletedUnknownBody => {
            expect(deletedUnknownBody.outcome).toBe('QA_RESULT_INVALIDATED');
            expect(deletedUnknownBody).not.toHaveProperty('slack');
            expect(posted).toEqual([]);
            return readAndRecord({
                ...editedFixture({ from: ' qa pass \nnotes', to: 'QA PASSED' }),
                env,
                post,
            });
        })
        .then(resultToNearMiss => {
            expect(resultToNearMiss).toMatchObject({
                outcome: 'QA_RESULT_INVALIDATED',
                slack: { text: expect.any(String) },
            });
            expect(posted).toHaveLength(1);
            return readAndRecord({
                ...editedFixture({ action: 'deleted', from: 'QA BLOCKED' }),
                env,
                post,
            });
        })
        .then(deletedResult => {
            expect(deletedResult).toMatchObject({
                outcome: 'QA_RESULT_INVALIDATED',
                slack: { text: expect.any(String) },
            });
            expect(posted).toHaveLength(2);
        });
});

test('with the owner as sole QA, a new owner QA PASS is valid and posts the result line', () => {
    const posted = [];
    const post = recordSlack(text => posted.push(text));
    const env = { SLACK_USER_MAP: '{"syllik":"U0OWNER123"}' };
    return readAndRecord({
        ...resultFixture({ user: OWNER, assignees: OWNER_ONLY }),
        env,
        post,
    })
        .then(value => {
            expect(value).toMatchObject({
                outcome: 'VALID_QA_RESULT',
                issueNumber: 50,
                result: { outcome: 'PASS', sha: SHA, qa: 'syllik' },
                slack: { text: expect.any(String) },
            });
            expect(posted).toEqual([
                `<@U0OWNER123> QA PASS по ${COMMIT_LINK} — <https://github.com/ChipIn-one/chipin-frontend/issues/50|QA Issue #50> (QA: syllik)`,
            ]);
            return readAndRecord({
                ...resultFixture({ body: 'QA FAIL\nBroken', user: OWNER, assignees: OWNER_ONLY }),
                env,
                post,
            });
        })
        .then(value => {
            expect(value).toMatchObject({
                outcome: 'VALID_QA_RESULT',
                result: { outcome: 'FAIL', qa: 'syllik' },
            });
            expect(posted[1]).toMatch(/ QA FAIL по /);
        });
});

test('with Den as QA, an owner QA PASS is still ignored as a result; with the owner as sole QA, others are rejected', () => {
    let posts = 0;
    const post = recordSlack(() => {
        posts += 1;
    });
    const env = { SLACK_USER_MAP: '{}' };
    const cases = [
        resultFixture({ user: OWNER, assignees: DEN_ASSIGNED }),
        resultFixture({ user: { login: 'qa-tester', type: 'User' }, assignees: OWNER_ONLY }),
        resultFixture({ user: OWNER, assignees: [] }),
        resultFixture({ user: OWNER, assignees: OWNER_ONLY, updatedAt: '2026-10-23T11:05:00Z' }),
        resultFixture({ user: { login: 'syllik', type: 'Bot' }, assignees: OWNER_ONLY }),
    ];
    const next = index => {
        if (index === cases.length) return Promise.resolve();
        return readAndRecord({ ...cases[index], env, post })
            .then(
                () => {
                    throw new Error(`Owner case ${index} was accepted.`);
                },
                error => expect(error.message).toMatch(/assigned QA|human|edited/),
            )
            .then(() => next(index + 1));
    };
    return next(0)
        .then(() =>
            Promise.all([
                readAndRecord({
                    ...resultFixture({ user: OWNER, assignees: OWNER_ONLY, state: 'closed' }),
                    env,
                    post,
                }),
                readAndRecord({
                    ...resultFixture({ user: OWNER, assignees: OWNER_ONLY, title: 'Owner notes' }),
                    env,
                    post,
                }),
            ]),
        )
        .then(values => {
            expect(values).toEqual([{ outcome: 'IGNORED' }, { outcome: 'IGNORED' }]);
            expect(posts).toBe(0);
        });
});

test('near-miss rules apply to the owner as sole QA; with Den as QA the owner near-miss stays ignored', () => {
    const env = { SLACK_USER_MAP: '{}' };
    const post = recordSlack(() => undefined);
    return readAndRecord({
        ...resultFixture({ body: 'QA PASSED', user: OWNER, assignees: OWNER_ONLY }),
        env,
        post,
    })
        .then(
            () => {
                throw new Error('Owner near miss passed.');
            },
            error =>
                expect(error.message).toBe(
                    'QA result first line must be exactly QA PASS, QA FAIL or QA BLOCKED.',
                ),
        )
        .then(() =>
            readAndRecord({
                ...resultFixture({ body: 'QA PASSED', user: OWNER, assignees: DEN_ASSIGNED }),
                env,
                post,
            }),
        )
        .then(value => expect(value).toEqual({ outcome: 'IGNORED' }));
});

test('editing or deleting an owner result withdraws it only when the owner is the sole QA', () => {
    const posted = [];
    const post = recordSlack(text => posted.push(text));
    const env = { SLACK_USER_MAP: '{"syllik":"U0OWNER123"}' };
    const withdrawn = `<@U0OWNER123> Результат QA по ${COMMIT_LINK} отозван — <https://github.com/ChipIn-one/chipin-frontend/issues/50|QA Issue #50>`;
    return readAndRecord({
        ...editedFixture({ user: OWNER, assignees: OWNER_ONLY }),
        env,
        post,
    })
        .then(value => {
            expect(value).toMatchObject({
                outcome: 'QA_RESULT_INVALIDATED',
                withdrewResult: true,
                currentQa: 'syllik',
                slack: { text: expect.any(String) },
            });
            return readAndRecord({
                ...editedFixture({ action: 'deleted', user: OWNER, assignees: OWNER_ONLY }),
                env,
                post,
            });
        })
        .then(value => {
            expect(value).toMatchObject({ outcome: 'QA_RESULT_INVALIDATED', withdrewResult: true });
            expect(posted).toEqual([withdrawn, withdrawn]);
            return readAndRecord({
                ...editedFixture({ user: OWNER, assignees: DEN_ASSIGNED }),
                env,
                post,
            });
        })
        .then(value => {
            expect(value).toMatchObject({
                outcome: 'QA_RESULT_INVALIDATED',
                withdrewResult: false,
                currentQa: 'qa-tester',
            });
            expect(value).not.toHaveProperty('slack');
            expect(posted).toHaveLength(2);
        });
});

function assignmentApi(initial) {
    let assignees = initial.map(login => ({ login }));
    const writes = [];
    const issue = () => ({
        number: 50,
        html_url: 'https://github.com/ChipIn-one/chipin-frontend/issues/50',
        assignees: [...assignees],
    });
    const readApi = {
        request: path => {
            if (/\/assignees\/[^/]+$/.test(path)) return Promise.resolve(null);
            if (path.endsWith('/issues/50')) return Promise.resolve(issue());
            throw new Error(`Unexpected request ${path}`);
        },
    };
    const writeApi = {
        request: (path, { method, body }) => {
            writes.push({ method, assignees: body.assignees });
            if (method === 'DELETE')
                assignees = assignees.filter(user => !body.assignees.includes(user.login));
            if (method === 'POST')
                assignees = [...assignees, ...body.assignees.map(login => ({ login }))];
            return Promise.resolve(issue());
        },
    };
    return {
        readApi,
        writeApi,
        writes,
        issue,
        set: next => {
            assignees = next.map(login => ({ login }));
        },
    };
}

test('assignment read-back accepts owner plus one QA, or the owner alone only when qa_login is the owner', () => {
    const fresh = assignmentApi(['syllik']);
    return assignQa(fresh.readApi, fresh.writeApi, fresh.issue(), 'qa-tester', false)
        .then(value => {
            expect(value.assignees.map(user => user.login)).toEqual(['syllik', 'qa-tester']);
            expect(fresh.writes).toEqual([{ method: 'POST', assignees: ['qa-tester'] }]);
            const owner = assignmentApi(['syllik']);
            return assignQa(owner.readApi, owner.writeApi, owner.issue(), 'syllik', false).then(
                result => {
                    expect(result.assignees.map(user => user.login)).toEqual(['syllik']);
                    expect(owner.writes).toEqual([]);
                },
            );
        })
        .then(() => {
            const moved = assignmentApi(['syllik', 'qa-tester']);
            return assignQa(moved.readApi, moved.writeApi, moved.issue(), 'syllik', false)
                .then(
                    () => {
                        throw new Error('Owner took over without reassign.');
                    },
                    error => expect(error.message).toMatch(/reassignment/),
                )
                .then(() => assignQa(moved.readApi, moved.writeApi, moved.issue(), 'syllik', true))
                .then(result => {
                    expect(result.assignees.map(user => user.login)).toEqual(['syllik']);
                    expect(moved.writes).toEqual([{ method: 'DELETE', assignees: ['qa-tester'] }]);
                });
        })
        .then(() => {
            // Read-back that leaves the owner alone is not accepted for another QA.
            const lost = assignmentApi(['syllik']);
            const writeApi = { request: () => Promise.resolve(null) };
            return assignQa(lost.readApi, writeApi, lost.issue(), 'qa-tester', false).then(
                () => {
                    throw new Error('Owner-only read-back accepted for qa-tester.');
                },
                error => expect(error.message).toMatch(/read-back/),
            );
        })
        .then(() => {
            // Read-back that still has another QA is not accepted for the owner as QA.
            const kept = assignmentApi(['syllik', 'qa-tester']);
            const writeApi = { request: () => Promise.resolve(null) };
            return assignQa(kept.readApi, writeApi, kept.issue(), 'syllik', true).then(
                () => {
                    throw new Error('Two-assignee read-back accepted for the owner as QA.');
                },
                error => expect(error.message).toMatch(/read-back/),
            );
        })
        .then(() => {
            const ownerless = assignmentApi(['qa-tester']);
            return assignQa(
                ownerless.readApi,
                ownerless.writeApi,
                ownerless.issue(),
                'syllik',
                true,
            ).then(
                () => {
                    throw new Error('Issue without owner accepted.');
                },
                error => expect(error.message).toMatch(/owner syllik/),
            );
        });
});

// Fake shared org modules. Kept inside the project: the test runner cannot import modules from the OS temp dir.
const ALWAYS_ADMITTED =
    'export function readAdmission() { return Promise.resolve({ receipt: {} }); }\nexport function assertFreshReceipt() { return true; }\n';

function sharedRoot(admission = ALWAYS_ADMITTED) {
    const parent = join(process.cwd(), 'node_modules', '.cache');
    return mkdir(parent, { recursive: true })
        .then(() => mkdtemp(join(parent, 'release-qa-shared-')))
        .then(root => {
            const dir = join(root, 'automation');
            return mkdir(dir)
                .then(() =>
                    Promise.all([
                        writeFile(
                            join(dir, 'issue-intake.mjs'),
                            "export function run() { throw new Error('create must not run'); }\n",
                        ),
                        writeFile(join(dir, 'issue-admission.mjs'), admission),
                        writeFile(
                            join(dir, 'github-metadata.mjs'),
                            'export class GitHubClient {}\n',
                        ),
                        writeFile(join(dir, 'metadata-migration.config.json'), '{}'),
                    ]),
                )
                .then(() => root);
        });
}

// chipin-frontend#1045: the owner is the default QA; an empty qa_login acts as qa_login=syllik.
for (const qaLogin of ['syllik', undefined]) {
    test(`dispatch with qa_login=${qaLogin ?? '(default)'} and reassign_qa moves an existing QA Issue to the owner alone and mentions nobody`, () => {
        const body = `<!-- chipin-release-qa:v1 repo=ChipIn-one/chipin-frontend sha=${SHA} deployment=42 -->\n- Immutable Preview URL: ${PREVIEW_URL}\n`;
        const assignment = assignmentApi(['syllik', 'qa-tester']);
        const evidence = evidenceApi({
            files: ['apps/app/src/App.tsx'],
            prFiles: ['apps/app/src/App.tsx'],
        });
        const readApi = {
            ...evidence,
            request: path => {
                if (path.endsWith('/issues/12'))
                    return Promise.resolve({
                        number: 12,
                        repository_url: 'https://api.github.com/repos/ChipIn-one/chipin-frontend',
                        body: '## Acceptance\n- [ ] QA: open the app => it loads',
                    });
                if (path.endsWith('/issues/50') || /\/assignees\/[^/]+$/.test(path))
                    return assignment.readApi.request(path);
                return evidence.request(path);
            },
            list: path =>
                path.includes('/issues?state=all')
                    ? Promise.resolve([
                          {
                              ...assignment.issue(),
                              body,
                              title: `Release QA ${SHA}`,
                              state: 'open',
                          },
                      ])
                    : evidence.list(path),
        };
        const posted = [];
        const post = recordSlack(text => posted.push(text));
        const env = {
            ...ownerEnv,
            CANDIDATE_SHA: SHA,
            PREVIEW_DEPLOYMENT_ID: '42',
            QA_PRIORITY: 'P2',
            ...(qaLogin ? { QA_LOGIN: qaLogin } : {}),
            QA_REASSIGN: 'true',
            CHIPIN_ISSUE_WRITE_TOKEN: 'write',
            SLACK_USER_MAP: '{"qa-tester":"U0C9X8T4R2Q"}',
        };
        let root = null;
        return sharedRoot()
            .then(dir => {
                root = dir;
                return prepareAndRecord({
                    env,
                    readApi,
                    writeApi: assignment.writeApi,
                    sharedRoot: dir,
                    post,
                    probe: () => Promise.resolve(),
                });
            })
            .finally(() => (root ? rm(root, { recursive: true, force: true }) : undefined))
            .then(value => {
                expect(value).toMatchObject({
                    outcome: 'QA_ISSUE_READY',
                    issue: 'https://github.com/ChipIn-one/chipin-frontend/issues/50',
                    slack: { text: expect.any(String) },
                });
                expect(assignment.writes).toEqual([{ method: 'DELETE', assignees: ['qa-tester'] }]);
                expect(assignment.issue().assignees).toEqual([{ login: 'syllik' }]);
                expect(posted).toEqual([
                    [`Релиз-кандидат ${COMMIT_LINK} — проверяет владелец`, ...PIN_LINK_LINES].join(
                        '\n',
                    ),
                ]);
            });
    });
}

// chipin-frontend#1169: fake shared admission. Receipts are keyed by Issue number; the check
// mirrors the shared assertFreshReceipt (contract, status, identity, freshness, blockers).
function admissionModule(receipts) {
    return `const receipts = ${JSON.stringify(receipts)};
const CONTRACT = 'chipin-issue-admission/v1';
export function readAdmission({ number }) {
    const receipt = receipts[number] ?? { status: 'INTAKE_COMPLETE', blockers: [] };
    return Promise.resolve({ receipt: { contractVersion: CONTRACT, issue: 'ChipIn-one/chipin-frontend#' + number, checkedAt: new Date().toISOString(), ...receipt } });
}
export function assertFreshReceipt(receipt, { issue }) {
    if (receipt?.contractVersion !== CONTRACT || receipt?.status !== 'INTAKE_COMPLETE') throw new Error('INTAKE_COMPLETE admission receipt required; queued/legacy/blocked is not sufficient.');
    if (receipt.issue !== issue) throw new Error('Admission identity/revision mismatch.');
    if (Date.now() - Date.parse(receipt.checkedAt) > 60000) throw new Error('STALE admission receipt.');
    if (receipt.blockers?.length) throw new Error('Admission receipt has blockers.');
    return true;
}
`;
}

const DEPENDENCY = 'BLOCKED_BY_DEPENDENCY: open ChipIn-one/chipin-backend#309.';

function prepareWithAdmission(receipts, notice = () => {}) {
    const body = `<!-- chipin-release-qa:v1 repo=ChipIn-one/chipin-frontend sha=${SHA} deployment=42 -->\n- Immutable Preview URL: ${PREVIEW_URL}\n`;
    const assignment = assignmentApi(['syllik']);
    const evidence = evidenceApi({
        files: ['apps/app/src/App.tsx'],
        prFiles: ['apps/app/src/App.tsx'],
    });
    const readApi = {
        ...evidence,
        request: path => {
            if (path.endsWith('/issues/12'))
                return Promise.resolve({
                    number: 12,
                    repository_url: 'https://api.github.com/repos/ChipIn-one/chipin-frontend',
                    body: '## Acceptance\n- [ ] QA: open the app => it loads',
                });
            if (path.endsWith('/issues/50') || /\/assignees\/[^/]+$/.test(path))
                return assignment.readApi.request(path);
            return evidence.request(path);
        },
        list: path =>
            path.includes('/issues?state=all')
                ? Promise.resolve([
                      { ...assignment.issue(), body, title: `Release QA ${SHA}`, state: 'open' },
                  ])
                : evidence.list(path),
    };
    const env = {
        ...ownerEnv,
        CANDIDATE_SHA: SHA,
        PREVIEW_DEPLOYMENT_ID: '42',
        QA_PRIORITY: 'P2',
        CHIPIN_ISSUE_WRITE_TOKEN: 'write',
        SLACK_USER_MAP: '{"qa-tester":"U0C9X8T4R2Q"}',
    };
    let root = null;
    return sharedRoot(admissionModule(receipts))
        .then(dir => {
            root = dir;
            return prepareReleaseQa({
                env,
                readApi,
                writeApi: assignment.writeApi,
                sharedRoot: dir,
                probe: () => Promise.resolve(),
                notice,
            });
        })
        .finally(() => (root ? rm(root, { recursive: true, force: true }) : undefined));
}

test('chipin-frontend#1169: an included Issue blocked only by an open dependency does not stop QA prepare and is announced', () => {
    const notices = [];
    return prepareWithAdmission({ 12: { status: 'BLOCKED', blockers: [DEPENDENCY] } }, message =>
        notices.push(message),
    ).then(value => {
        expect(value).toMatchObject({ outcome: 'QA_ISSUE_READY' });
        expect(notices).toEqual([
            `::notice title=Included Issue with open dependency::ChipIn-one/chipin-frontend#12 is accepted with open blocker(s): ${DEPENDENCY}`,
        ]);
    });
});

for (const [name, receipt, reason] of [
    ['stale checkedAt', { checkedAt: '2020-01-01T00:00:00Z' }, 'STALE'],
    ['wrong contractVersion', { contractVersion: 'chipin-issue-admission/v0' }, 'INTAKE_COMPLETE'],
]) {
    test(`chipin-frontend#1169: a dependency-only receipt with ${name} is not accepted for an included Issue`, () => {
        const notices = [];
        return prepareWithAdmission(
            { 12: { status: 'BLOCKED', blockers: [DEPENDENCY], ...receipt } },
            message => notices.push(message),
        ).then(
            () => {
                throw new Error(`Receipt with ${name} was admitted.`);
            },
            error => {
                expect(error.message).toContain('ChipIn-one/chipin-frontend#12');
                expect(error.message).toContain(reason);
                expect(error.message).toContain(`Accepted dependency blockers: ${DEPENDENCY}`);
                expect(notices).toEqual([]);
            },
        );
    });
}

for (const [label, blockers] of [
    ['alone', ['Native Priority missing or unsupported: missing.']],
    ['mixed with a dependency', [DEPENDENCY, 'Native Priority missing or unsupported: missing.']],
    // The dependency prefix counts only at the start of a blocker.
    [
        'with the dependency prefix inside',
        [`STALE: canonical state changed during admission read-back: ${DEPENDENCY}`],
    ],
]) {
    test(`chipin-frontend#1169: an included Issue with a non-dependency blocker ${label} fails naming the Issue`, () =>
        prepareWithAdmission({ 12: { status: 'BLOCKED', blockers } }).then(
            () => {
                throw new Error('Included Issue with a non-dependency blocker was admitted.');
            },
            error => {
                expect(error.message).toContain('ChipIn-one/chipin-frontend#12');
                expect(error.message).toContain('INTAKE_COMPLETE admission receipt required');
                expect(error.message).toContain(`Blockers: ${blockers.join('; ')}`);
                expect(error.message).not.toContain('Accepted dependency blockers');
            },
        ));
}

test('chipin-frontend#1169: a dependency-only receipt of the wrong shape is not accepted for an included Issue', () =>
    prepareWithAdmission({
        12: { status: 'BLOCKED', blockers: [DEPENDENCY], issue: 'ChipIn-one/chipin-frontend#13' },
    }).then(
        () => {
            throw new Error('Receipt for another Issue was admitted.');
        },
        error => {
            expect(error.message).toContain('ChipIn-one/chipin-frontend#12');
            expect(error.message).toContain('identity');
        },
    ));

test('chipin-frontend#1169: the Release QA Issue keeps the full gate and rejects a dependency-only receipt', () =>
    prepareWithAdmission({ 50: { status: 'BLOCKED', blockers: [DEPENDENCY] } }).then(
        () => {
            throw new Error('Release QA Issue with a dependency blocker was admitted.');
        },
        error => {
            expect(error.message).toContain('ChipIn-one/chipin-frontend#50');
            expect(error.message).toContain('INTAKE_COMPLETE admission receipt required');
            expect(error.message).toContain(DEPENDENCY);
        },
    ));

// FE#621: compares at or above the GitHub 300-file bound are rebuilt from per-commit file lists.
const scopeSha = index => index.toString(16).padStart(40, 'c');

function scopeApi({ compareFiles, commits, totalCommits = commits.length, perCommit = {} }) {
    const requests = [];
    return {
        requests,
        request: path => {
            requests.push(path);
            const page = Number(/[?&]page=(\d+)/.exec(path)?.[1] ?? 0);
            if (path.includes(`/compare/${BASE}...${SHA}`)) {
                const slice = commits.slice((page - 1) * 100, page * 100).map(sha => ({ sha }));
                return Promise.resolve(
                    page === 1
                        ? {
                              status: 'ahead',
                              total_commits: totalCommits,
                              commits: slice,
                              files: compareFiles.map(filename => ({ filename })),
                          }
                        : { commits: slice },
                );
            }
            const sha = /\/commits\/([0-9a-f]{40})\?per_page=100&page=\d+$/.exec(path)?.[1];
            if (sha && Object.hasOwn(perCommit, sha)) {
                const files = perCommit[sha];
                if (files instanceof Error) return Promise.reject(files);
                return Promise.resolve({ sha, files: files.slice((page - 1) * 100, page * 100) });
            }
            throw new Error(`Unexpected request ${path}`);
        },
    };
}

const named = paths => paths.map(filename => ({ filename }));

test('FE#621: a compare under 300 files keeps the compare file list and reads no commit', () => {
    const api = scopeApi({
        compareFiles: ['apps/app/src/App.tsx', 'docs/a.md'],
        commits: [scopeSha(1)],
    });
    return readReleaseScope(api, BASE, SHA).then(scope => {
        expect(scope.fileSource).toBe('compare');
        expect(scope.files.map(item => item.filename)).toEqual([
            'apps/app/src/App.tsx',
            'docs/a.md',
        ]);
        expect(scope.commits).toEqual([{ sha: scopeSha(1) }]);
        expect(api.requests.some(path => /\/commits\/[0-9a-f]{40}\?/.test(path))).toBe(false);
    });
});

test('FE#621: a compare with 300+ files is rebuilt from every paginated commit file list', () => {
    const commits = Array.from({ length: 150 }, (_, index) => scopeSha(index + 1));
    const perCommit = Object.fromEntries(
        commits.map((sha, index) => [
            sha,
            index === 0
                ? [
                      {
                          filename: 'apps/app/src/new.tsx',
                          previous_filename: 'apps/app/src/old.tsx',
                      },
                      ...named(Array.from({ length: 361 }, (_, file) => `src/fmt-${file}.ts`)),
                  ]
                : named([`docs/file-${index % 120}.md`, `scripts/tool-${index}.mjs`]),
        ]),
    );
    const api = scopeApi({
        compareFiles: Array.from({ length: 300 }, (_, index) => `docs/cut-${index}.md`),
        commits,
        perCommit,
    });
    return readReleaseScope(api, BASE, SHA).then(scope => {
        expect(scope.fileSource).toBe('commits');
        expect(scope.commits).toHaveLength(150);
        const paths = scope.files.map(item => item.filename);
        expect(new Set(paths).size).toBe(paths.length);
        expect(paths).toContain('apps/app/src/new.tsx');
        expect(paths).toContain('apps/app/src/old.tsx');
        expect(paths).toHaveLength(2 + 361 + 120 + 149);
        expect(scope.commitPaths.size).toBe(150);
        expect(scope.commitPaths.get(commits[0])).toHaveLength(2 + 361);
        expect(scope.commitPaths.get(commits[0]).slice(0, 2)).toEqual([
            'apps/app/src/new.tsx',
            'apps/app/src/old.tsx',
        ]);
        expect(api.requests.filter(path => path.includes(`/commits/${commits[0]}?`))).toHaveLength(
            4,
        );
        expect(api.requests.filter(path => path.includes('/compare/'))).toHaveLength(2);
    });
});

test('FE#621: a commit at its own 3000-file bound or with unreadable files blocks the rebuild', () => {
    const commits = [scopeSha(1), scopeSha(2)];
    const big = scopeApi({
        compareFiles: Array.from({ length: 300 }, (_, index) => `docs/cut-${index}.md`),
        commits,
        perCommit: {
            [commits[0]]: named(['docs/a.md']),
            [commits[1]]: named(Array.from({ length: 3000 }, (_, index) => `src/f-${index}.ts`)),
        },
    });
    const unreadable = scopeApi({
        compareFiles: Array.from({ length: 301 }, (_, index) => `docs/cut-${index}.md`),
        commits,
        perCommit: { [commits[0]]: named(['docs/a.md']), [commits[1]]: new Error('HTTP 502') },
    });
    return Promise.all([
        expect(readReleaseScope(big, BASE, SHA)).rejects.toThrow(
            `Commit ${commits[1]} files are unreadable or exceed complete evidence bounds.`,
        ),
        expect(readReleaseScope(unreadable, BASE, SHA)).rejects.toThrow('HTTP 502'),
    ]);
});

test('FE#621: a compare commit count that differs from the commits read blocks the run', () => {
    const files = Array.from({ length: 300 }, (_, index) => `docs/cut-${index}.md`);
    const short = scopeApi({ compareFiles: files, commits: [scopeSha(1)], totalCommits: 2 });
    const duplicated = scopeApi({
        compareFiles: files,
        commits: [scopeSha(1), scopeSha(1)],
        perCommit: { [scopeSha(1)]: named(['docs/a.md']) },
    });
    const small = scopeApi({
        compareFiles: ['docs/a.md'],
        commits: [scopeSha(1)],
        totalCommits: 2,
    });
    return Promise.all([
        expect(readReleaseScope(short, BASE, SHA)).rejects.toThrow(
            'Compare commit pagination incomplete.',
        ),
        expect(readReleaseScope(duplicated, BASE, SHA)).rejects.toThrow(
            'Compare lists 2 commits but 1 distinct commits were read.',
        ),
        expect(readReleaseScope(small, BASE, SHA)).rejects.toThrow(
            'Compare commit pagination incomplete.',
        ),
    ]);
});

// Release browser matrix (#666).
const MATRIX_RUN_URL = 'https://github.com/ChipIn-one/chipin-frontend/actions/runs/777';
const matrixResult = (profile, overrides = {}) =>
    JSON.stringify({
        version: 1,
        profile,
        status: 'passed',
        passed: 12,
        failed: 0,
        flaky: 0,
        skipped: 0,
        ...overrides,
    });
const PROFILE_IDS = ['chromium', 'firefox', 'webkit', 'pixel', 'iphone'];
const matrixJobs = (conclusions = {}) =>
    PROFILE_IDS.map(id => ({
        name: `e2e ${id} / run`,
        status: 'completed',
        conclusion: conclusions[id] ?? 'success',
    }));

// Writes one artifact folder per entry, as actions/download-artifact lays them out.
function matrixDir(files) {
    return mkdtemp(join(tmpdir(), 'release-qa-matrix-')).then(dir =>
        Promise.all(
            Object.entries(files).map(([profile, text]) =>
                mkdir(join(dir, `e2e-result-${profile}`)).then(() =>
                    writeFile(join(dir, `e2e-result-${profile}`, 'result.json'), text),
                ),
            ),
        ).then(() => dir),
    );
}

// The evidence API plus this run's matrix jobs.
function withJobs(api, jobs) {
    return {
        ...api,
        listObject: (path, key) =>
            key === 'jobs'
                ? path.endsWith('/actions/runs/777/jobs?filter=latest')
                    ? jobs instanceof Error
                        ? Promise.reject(jobs)
                        : Promise.resolve(jobs)
                    : Promise.reject(new Error(`Unexpected jobs path ${path}`))
                : api.listObject(path, key),
    };
}

test('matrix results are read only from the fixed path of each known profile, strictly', () => {
    let dir = null;
    return matrixDir({
        chromium: matrixResult('chromium'),
        firefox: '{"version":1',
        webkit: matrixResult('webkit', { pad: 'x'.repeat(5000) }),
        // A result file that claims another profile is no result.
        pixel: matrixResult('iphone'),
    })
        .then(created => {
            dir = created;
            // A symlink is not a regular file, even when it points at a valid result.
            return mkdir(join(dir, 'e2e-result-iphone')).then(() =>
                symlink(
                    join(dir, 'e2e-result-chromium', 'result.json'),
                    join(dir, 'e2e-result-iphone', 'result.json'),
                ),
            );
        })
        .then(() => readMatrixResults(dir))
        .then(results => {
            expect(results).toEqual({
                chromium: { status: 'passed', passed: 12, failed: 0, flaky: 0, skipped: 0 },
                firefox: null,
                webkit: null,
                pixel: null,
                iphone: null,
            });
            return readMatrixResults(join(dir, 'missing'));
        })
        .then(results => expect(Object.values(results)).toEqual([null, null, null, null, null]))
        .finally(() => (dir ? rm(dir, { recursive: true, force: true }) : undefined));
});

test('job conclusions come from the latest attempt of each job of this run; duplicates, unfinished or unreadable jobs are unknown', () => {
    const api = jobs => withJobs({}, jobs);
    const waits = [];
    const wait = ms => {
        waits.push(ms);
        return Promise.resolve();
    };
    return readMatrixConclusions(
        api([
            ...matrixJobs({ firefox: 'failure' }).filter(job => job.name !== 'e2e iphone / run'),
            { name: 'e2e webkit / run', status: 'completed', conclusion: 'success' },
            { name: 'e2e pixel / run', status: 'in_progress', conclusion: null },
            { name: 'prepare', status: 'completed', conclusion: 'success' },
            // The bare caller name (before e2e-run.yml) or a loose prefix never counts.
            { name: 'e2e chromium', status: 'completed', conclusion: 'failure' },
            { name: 'e2e chromium / run extra', status: 'completed', conclusion: 'failure' },
        ]),
        777,
        { wait },
    )
        .then(conclusions => {
            expect(conclusions).toEqual({
                chromium: 'success',
                firefox: 'failure',
                webkit: null,
                pixel: null,
                iphone: null,
            });
            // A list that stays incomplete is re-read a bounded number of times; the last read stands.
            expect(waits).toEqual([...MATRIX_CONCLUSION_RETRY_DELAYS_MS]);
            waits.length = 0;
            const notices = [];
            return readMatrixConclusions(api(new Error('HTTP 403')), 777, {
                wait,
                notice: message => notices.push(message),
            }).then(conclusions => ({ conclusions, notices }));
        })
        .then(({ conclusions, notices }) => {
            expect(conclusions).toEqual({});
            expect(waits).toEqual([...MATRIX_CONCLUSION_RETRY_DELAYS_MS]);
            expect(notices).toHaveLength(4);
            expect(notices[3]).toBe(
                'Browser matrix job conclusions, read 4/4, incomplete (jobs list unreadable: HTTP 403); this last read stands.',
            );
        });
});

test('a finished job that a read still shows as running is read again (chipin-frontend#1187, run 46949267563)', () => {
    const reads = [
        // The first read misses the finished Firefox job; the second one has it.
        matrixJobs().map(job =>
            job.name === 'e2e firefox / run'
                ? { ...job, status: 'in_progress', conclusion: null }
                : job,
        ),
        matrixJobs(),
    ];
    let index = 0;
    const waits = [];
    const notices = [];
    const api = {
        listObject: () => Promise.resolve(reads[Math.min(index++, reads.length - 1)]),
    };
    return readMatrixConclusions(api, 777, {
        wait: ms => {
            waits.push(ms);
            return Promise.resolve();
        },
        notice: message => notices.push(message),
    }).then(conclusions => {
        expect(index).toBe(2);
        // The incomplete read is named, so a repeat shows whether the job was stale, missing or doubled.
        expect(notices).toEqual([
            'Browser matrix job conclusions, read 1/4, incomplete (firefox: status in_progress, conclusion null); reading again in 5 s.',
        ]);
        expect(waits).toEqual([MATRIX_CONCLUSION_RETRY_DELAYS_MS[0]]);
        expect(conclusions.firefox).toBe('success');
        const matrix = summarizeMatrix({
            results: Object.fromEntries(
                PROFILE_IDS.map(id => [
                    id,
                    { status: 'passed', passed: 18, failed: 0, flaky: 0, skipped: 0 },
                ]),
            ),
            conclusions,
            runId: 46949267563,
        });
        expect(matrix.passed).toBe(true);
    });
});

test('a complete jobs list is read once, without waiting', () => {
    let reads = 0;
    const api = {
        listObject: () => {
            reads += 1;
            return Promise.resolve(matrixJobs({ webkit: 'failure' }));
        },
    };
    return readMatrixConclusions(api, 777, {
        wait: () => Promise.reject(new Error('No wait expected.')),
    }).then(conclusions => {
        expect(reads).toBe(1);
        expect(conclusions.webkit).toBe('failure');
    });
});

test('no matrix directory means no matrix; a matrix needs a valid run id', () =>
    readMatrix({ api: {}, env: { GITHUB_RUN_ID: '777' } })
        .then(value => expect(value).toBeNull())
        .then(() =>
            readMatrix({ api: {}, env: { E2E_MATRIX_DIR: '/nowhere', GITHUB_RUN_ID: 'x' } }),
        )
        .then(
            () => {
                throw new Error('Invalid run id accepted.');
            },
            error => expect(error.message).toMatch(/GITHUB_RUN_ID/),
        ));

test('after "Re-run failed jobs" the jobs list with filter=latest is read over all pages', () => {
    const requested = [];
    // Page 1: 100 other jobs; page 2: the matrix, where only webkit was re-run (attempt 2) and the
    // jobs not re-run keep their attempt-1 conclusions.
    const pages = {
        1: Array.from({ length: 100 }, (_, index) => ({
            name: `other ${index}`,
            status: 'completed',
            conclusion: 'success',
        })),
        2: matrixJobs({ firefox: 'failure' }).map(job =>
            job.name === 'e2e webkit / run'
                ? { ...job, run_attempt: 2 }
                : { ...job, run_attempt: 1 },
        ),
    };
    const fetchImpl = url => {
        requested.push(url);
        const page = Number(new URL(url).searchParams.get('page'));
        return Promise.resolve({
            ok: true,
            status: 200,
            json: () => Promise.resolve({ total_count: 105, jobs: pages[page] ?? [] }),
        });
    };
    return readMatrixConclusions(new GitHubApi('token', fetchImpl), 777).then(conclusions => {
        expect(requested).toEqual([
            'https://api.github.com/repos/ChipIn-one/chipin-frontend/actions/runs/777/jobs?filter=latest&per_page=100&page=1',
            'https://api.github.com/repos/ChipIn-one/chipin-frontend/actions/runs/777/jobs?filter=latest&per_page=100&page=2',
        ]);
        expect(conclusions).toEqual({
            chromium: 'success',
            firefox: 'failure',
            webkit: 'success',
            pixel: 'success',
            iphone: 'success',
        });
    });
});

test('the Preview probe sends no header (Workers previews are public) and fails closed on a refused page', () => {
    const calls = [];
    const fetchImpl = (url, options) => {
        calls.push({ url, headers: options.headers ?? null, redirect: options.redirect });
        return Promise.resolve({ ok: true, headers: new Headers({ 'content-type': 'text/html' }) });
    };
    return probePublicPreview(PREVIEW_URL, fetchImpl).then(() => {
        expect(calls).toEqual([{ url: PREVIEW_URL, headers: null, redirect: 'error' }]);
        const denied = () => Promise.resolve({ ok: false, status: 401, headers: new Headers() });
        return probePublicPreview(PREVIEW_URL, denied).then(
            () => {
                throw new Error('refused Preview accepted');
            },
            error => expect(error.message).toMatch(/not publicly accessible/),
        );
    });
});

test('prepare refuses a run whose pin is not the candidate', () => {
    const rejects = (env, pattern) =>
        prepareAndRecord({
            env: { ...ownerEnv, CANDIDATE_SHA: '', PREVIEW_DEPLOYMENT_ID: '', ...env },
            readApi: evidenceApi(),
            writeApi: null,
            probe: () => Promise.resolve(),
        }).then(
            () => {
                throw new Error('accepted');
            },
            error => expect(error.message).toMatch(pattern),
        );
    return rejects({ PINNED_SHA: BASE }, /pinned to b{40} .*not the candidate a{40}/)
        .then(() => rejects({ PINNED_VERSION_ID: versionId('9a9a9a9a') }, /not the candidate/))
        .then(() => rejects({ PINNED_SHA: '' }, /PINNED_SHA/))
        .then(() => rejects({ PINNED_VERSION_ID: 'x' }, /PINNED_VERSION_ID/));
});

test('emitResult writes the QA Issue number for the pin record only for a ready Issue', () => {
    const outputs = [];
    emitResult(
        { outcome: 'QA_ISSUE_READY', issueNumber: 50, slack: null },
        { write: () => undefined, output: text => outputs.push(text) },
    );
    emitResult(
        { outcome: 'NO_MANUAL_QA_REQUIRED', slack: null },
        { write: () => undefined, output: text => outputs.push(text) },
    );
    expect(outputs).toEqual(['slack_post=false\n', 'qa_issue=50\n', 'slack_post=false\n']);
});

test('a non-UI candidate with a failed matrix still states the failure in its one Slack line', () => {
    const posted = [];
    const post = recordSlack(text => posted.push(text));
    let dir = null;
    return matrixDir({
        chromium: matrixResult('chromium'),
        firefox: matrixResult('firefox', { status: 'failed', passed: 11, failed: 1 }),
        webkit: matrixResult('webkit'),
        pixel: matrixResult('pixel'),
    })
        .then(created => {
            dir = created;
            return prepareAndRecord({
                env: {
                    ...ownerEnv,
                    CANDIDATE_SHA: SHA,
                    PREVIEW_DEPLOYMENT_ID: '42',
                    E2E_MATRIX_DIR: dir,
                },
                readApi: withJobs(
                    evidenceApi(),
                    matrixJobs({ firefox: 'failure', iphone: 'failure' }),
                ),
                writeApi: null,
                post,
                probe: () => Promise.resolve(),
            });
        })
        .finally(() => (dir ? rm(dir, { recursive: true, force: true }) : undefined))
        .then(value => {
            expect(value.outcome).toBe('NO_MANUAL_QA_REQUIRED');
            expect(value.matrix.passed).toBe(false);
            expect(posted).toEqual([
                [
                    `Релиз-кандидат ${COMMIT_LINK} — QA не нужен, UI не менялся`,
                    `Автотесты в браузерах НЕ прошли (упали: Desktop Firefox; без результата: iPhone 15 (WebKit)) — <${MATRIX_RUN_URL}|Run>`,
                    `<${PREVIEW_URL}|Build>`,
                ].join('\n'),
            ]);
            noBareUrl(posted[0]);
        });
});

// Fake shared org modules whose intake records the created Issue body before "creating" #50.
function creatingSharedRoot(events) {
    return sharedRoot().then(root =>
        writeFile(
            join(root, 'automation', 'issue-intake.mjs'),
            [
                "import { readFile, writeFile } from 'node:fs/promises';",
                "import { join } from 'node:path';",
                'export function run(args) {',
                "    const body = args[args.indexOf('--body-file') + 1];",
                '    return readFile(body, "utf8")',
                `        .then(text => writeFile(${JSON.stringify(join(root, 'created.md'))}, text))`,
                "        .then(() => ({ action: 'complete', receipt: { status: 'INTAKE_COMPLETE' }, issue: 'ChipIn-one/chipin-frontend#50' }));",
                '}',
                '',
            ].join('\n'),
        ).then(() => {
            events.push('shared');
            return root;
        }),
    );
}

function uiQaApis(assignment, issues = []) {
    const evidence = evidenceApi({
        files: ['apps/app/src/App.tsx', 'apps/app/vercel.json'],
        prFiles: ['apps/app/src/App.tsx', 'apps/app/vercel.json'],
    });
    return {
        ...evidence,
        request: path => {
            if (path.endsWith('/issues/12'))
                return Promise.resolve({
                    number: 12,
                    repository_url: 'https://api.github.com/repos/ChipIn-one/chipin-frontend',
                    body: '## Acceptance\n- [ ] QA: open the app => it loads',
                });
            if (path.endsWith('/issues/50') || /\/assignees\/[^/]+$/.test(path))
                return assignment.readApi.request(path);
            return evidence.request(path);
        },
        list: path =>
            path.includes('/issues?state=all') ? Promise.resolve(issues) : evidence.list(path),
    };
}

const uiEnv = dir => ({
    ...ownerEnv,
    CANDIDATE_SHA: SHA,
    PREVIEW_DEPLOYMENT_ID: '42',
    QA_PRIORITY: 'P2',
    QA_LOGIN: 'qa-tester',
    CHIPIN_ISSUE_WRITE_TOKEN: 'write',
    SLACK_USER_MAP: '{"qa-tester":"U0C9X8T4R2Q"}',
    E2E_MATRIX_DIR: dir,
});

test('a new QA Issue states a failed matrix at the top, per profile, before the tester is pinged', () => {
    const events = [];
    const assignment = assignmentApi(['syllik']);
    const posted = [];
    const post = recordSlack(text => {
        events.push('slack');
        posted.push(text);
    });
    let root = null;
    let dir = null;
    return matrixDir({
        chromium: matrixResult('chromium'),
        firefox: matrixResult('firefox'),
        webkit: matrixResult('webkit', { status: 'failed', passed: 9, failed: 3 }),
        pixel: matrixResult('pixel'),
        iphone: matrixResult('iphone', { skipped: 1, passed: 11 }),
    })
        .then(created => {
            dir = created;
            return creatingSharedRoot(events);
        })
        .then(shared => {
            root = shared;
            return prepareAndRecord({
                env: uiEnv(dir),
                readApi: withJobs(uiQaApis(assignment), matrixJobs({ webkit: 'failure' })),
                writeApi: assignment.writeApi,
                sharedRoot: root,
                post,
                probe: () => Promise.resolve(),
            }).then(value =>
                readFile(join(root, 'created.md'), 'utf8').then(body => ({ value, body })),
            );
        })
        .finally(() =>
            Promise.all([
                root ? rm(root, { recursive: true, force: true }) : undefined,
                dir ? rm(dir, { recursive: true, force: true }) : undefined,
            ]),
        )
        .then(({ value, body }) => {
            expect(value).toMatchObject({
                outcome: 'QA_ISSUE_READY',
                slack: { text: expect.any(String) },
            });
            expect(value.matrix.profiles.map(profile => profile.status)).toEqual([
                'passed',
                'passed',
                'failed',
                'passed',
                'passed',
            ]);
            expect(body.split('\n').slice(1, 3)).toEqual([
                '> [!CAUTION]',
                `> **The automated browser matrix did not pass.** Failed: Desktop WebKit. See the [run](${MATRIX_RUN_URL}).`,
            ]);
            expect(body).toContain('| Desktop WebKit | **failed** | 9 | 3 | 0 | 0 |');
            expect(body).toContain('| iPhone 15 (WebKit) | passed | 11 | 0 | 0 | 1 |');
            expect(body).toContain(
                `- Pinned on https://app-preview.chipin.one: ${SHA} (version ${VERSION_ID}); `,
            );
            expect(body.match(/- \[ \] SMOKE-SHORT: /g) ?? []).toHaveLength(6);
            expect(posted).toEqual([
                [
                    `<@U0C9X8T4R2Q> Релиз-кандидат ${COMMIT_LINK} — нужна проверка`,
                    `Автотесты в браузерах НЕ прошли (упали: Desktop WebKit) — <${MATRIX_RUN_URL}|Run>`,
                    ...PIN_LINK_LINES,
                ].join('\n'),
            ]);
            expect(events.at(-1)).toBe('slack');
        });
});

test('a missing matrix (no artifacts, jobs unreadable) still creates the QA Issue with the failure at the top', () => {
    const events = [];
    const assignment = assignmentApi(['syllik']);
    const posted = [];
    const notices = [];
    let root = null;
    let dir = null;
    return mkdtemp(join(tmpdir(), 'release-qa-matrix-'))
        .then(created => {
            dir = created;
            return creatingSharedRoot(events);
        })
        .then(shared => {
            root = shared;
            return prepareAndRecord({
                env: uiEnv(dir),
                readApi: withJobs(uiQaApis(assignment), new Error('HTTP 500')),
                writeApi: assignment.writeApi,
                sharedRoot: root,
                post: recordSlack(text => posted.push(text)),
                probe: () => Promise.resolve(),
                notice: message => notices.push(message),
            }).then(value =>
                readFile(join(root, 'created.md'), 'utf8').then(body => ({ value, body })),
            );
        })
        .finally(() =>
            Promise.all([
                root ? rm(root, { recursive: true, force: true }) : undefined,
                dir ? rm(dir, { recursive: true, force: true }) : undefined,
            ]),
        )
        .then(({ value, body }) => {
            expect(value.outcome).toBe('QA_ISSUE_READY');
            // Each read of the unreadable jobs list is noticed; the last one stands.
            expect(notices).toEqual([
                'Browser matrix job conclusions, read 1/4, incomplete (jobs list unreadable: HTTP 500); reading again in 5 s.',
                'Browser matrix job conclusions, read 2/4, incomplete (jobs list unreadable: HTTP 500); reading again in 10 s.',
                'Browser matrix job conclusions, read 3/4, incomplete (jobs list unreadable: HTTP 500); reading again in 15 s.',
                'Browser matrix job conclusions, read 4/4, incomplete (jobs list unreadable: HTTP 500); this last read stands.',
            ]);
            expect(body.split('\n')[2]).toBe(
                `> **The automated browser matrix did not pass.** No result: Desktop Chromium, Desktop Firefox, Desktop WebKit, Pixel 7 (Chromium), iPhone 15 (WebKit). See the [run](${MATRIX_RUN_URL}).`,
            );
            expect(posted[0].split('\n')[1]).toBe(
                `Автотесты в браузерах НЕ прошли (без результата: Desktop Chromium, Desktop Firefox, Desktop WebKit, Pixel 7 (Chromium), iPhone 15 (WebKit)) — <${MATRIX_RUN_URL}|Run>`,
            );
        });
});

test('a same-SHA rerun keeps the Issue body and posts the new matrix result as a comment before Slack', () => {
    const events = [];
    const assignment = assignmentApi(['syllik', 'qa-tester']);
    const existing = {
        ...assignment.issue(),
        title: `Release QA ${SHA}`,
        state: 'open',
        body: `<!-- chipin-release-qa:v1 repo=ChipIn-one/chipin-frontend sha=${SHA} deployment=42 -->\n- Immutable Preview URL: ${PREVIEW_URL}\n`,
    };
    const comments = [];
    const writeApi = {
        request: (path, options) => {
            if (path.endsWith('/issues/50/comments')) {
                events.push('comment');
                comments.push(options);
                return Promise.resolve({ id: 1 });
            }
            return assignment.writeApi.request(path, options);
        },
    };
    let root = null;
    let dir = null;
    return matrixDir(Object.fromEntries(PROFILE_IDS.map(id => [id, matrixResult(id)])))
        .then(created => {
            dir = created;
            return sharedRoot();
        })
        .then(shared => {
            root = shared;
            return prepareAndRecord({
                env: uiEnv(dir),
                readApi: withJobs(uiQaApis(assignment, [existing]), matrixJobs()),
                writeApi,
                sharedRoot: root,
                post: recordSlack(() => events.push('slack')),
                probe: () => Promise.resolve(),
            });
        })
        .finally(() =>
            Promise.all([
                root ? rm(root, { recursive: true, force: true }) : undefined,
                dir ? rm(dir, { recursive: true, force: true }) : undefined,
            ]),
        )
        .then(value => {
            expect(value.outcome).toBe('QA_ISSUE_READY');
            expect(value.matrix.passed).toBe(true);
            expect(events).toEqual(['comment', 'slack']);
            expect(comments).toHaveLength(1);
            expect(comments[0].method).toBe('POST');
            const text = comments[0].body.body;
            expect(
                text.startsWith(
                    '> [!NOTE]\n> The automated browser matrix passed on all 5 profiles',
                ),
            ).toBe(true);
            expect(text).toContain('| Pixel 7 (Chromium) | passed | 12 | 0 | 0 | 0 |');
            // Fail, then pass: the checks a failed run gave back are listed as covered now.
            expect(text).toContain(
                'These SMOKE-SHORT checks are covered by this run of the browser matrix:\n\n- SMOKE-SHORT (automated): Create a group expense split equally',
            );
            expect(text.match(/^- SMOKE-SHORT \(automated\): /gm) ?? []).toHaveLength(4);
            expect(text).not.toContain('- [ ]');
            // The result reader never takes it for a QA result or a near-miss.
            return import('./core.mjs').then(core => {
                expect(core.resultOutcome(text)).toBeNull();
                expect(core.isNearMissResult(text)).toBe(false);
            });
        });
});

test('pass, then fail on a same-SHA rerun: the comment hands SMOKE-SHORT b-e back as unchecked boxes', () => {
    const assignment = assignmentApi(['syllik', 'qa-tester']);
    let root = null;
    let dir = null;
    let created = '';
    const comments = [];
    const events = [];
    const writeApi = {
        request: (path, options) => {
            if (path.endsWith('/issues/50/comments')) {
                events.push('comment');
                comments.push(options.body.body);
                return Promise.resolve({ id: 1 });
            }
            return assignment.writeApi.request(path, options);
        },
    };
    const run = (results, jobs, issues, shared) =>
        prepareAndRecord({
            env: uiEnv(dir),
            readApi: withJobs(uiQaApis(assignment, issues), jobs),
            writeApi,
            sharedRoot: shared,
            post: recordSlack(() => events.push('slack')),
            probe: () => Promise.resolve(),
        });
    return matrixDir(Object.fromEntries(PROFILE_IDS.map(id => [id, matrixResult(id)])))
        .then(value => {
            dir = value;
            return creatingSharedRoot([]);
        })
        .then(shared => {
            root = shared;
            // First round: every profile passed; the new Issue lists b-e as automated.
            return run(null, matrixJobs(), [], shared)
                .then(() => readFile(join(root, 'created.md'), 'utf8'))
                .then(body => {
                    created = body;
                    expect(body.match(/^- SMOKE-SHORT \(automated\): /gm) ?? []).toHaveLength(4);
                    return writeFile(
                        join(dir, 'e2e-result-firefox', 'result.json'),
                        matrixResult('firefox', { status: 'failed', passed: 11, failed: 1 }),
                    );
                })
                .then(() => {
                    events.length = 0;
                    const existing = {
                        ...assignment.issue(),
                        title: `Release QA ${SHA}`,
                        state: 'open',
                        body: created,
                    };
                    // Rerun of the same SHA: Firefox fails now.
                    return run(null, matrixJobs({ firefox: 'failure' }), [existing], shared);
                });
        })
        .finally(() =>
            Promise.all([
                root ? rm(root, { recursive: true, force: true }) : undefined,
                dir ? rm(dir, { recursive: true, force: true }) : undefined,
            ]),
        )
        .then(value => {
            expect(value.matrix.passed).toBe(false);
            expect(events).toEqual(['comment', 'slack']);
            expect(comments).toHaveLength(1);
            const text = comments[0];
            expect(text.split('\n').slice(0, 2)).toEqual([
                '> [!CAUTION]',
                `> **The automated browser matrix did not pass.** Failed: Desktop Firefox. See the [run](${MATRIX_RUN_URL}).`,
            ]);
            expect(text).toContain(
                'This run of the browser matrix did not pass, so these SMOKE-SHORT checks are back with the tester',
            );
            const handedBack = text.match(
                /^- \[ \] SMOKE-SHORT: .* \(the browser matrix did not pass: check by hand\)$/gm,
            );
            expect(handedBack).toHaveLength(4);
            expect(handedBack[0]).toContain('Create a group expense split equally');
            // Only the changed checks: the always-manual ones stay in the body.
            expect(text).not.toContain('Google sign-in');
            expect(text).not.toContain('On a real phone');
        });
});

test('the resolve job returns the candidate, its immutable Preview and the fallback; prepare reuses the fallback', () => {
    const env = { ...ownerEnv, CANDIDATE_SHA: '', PREVIEW_DEPLOYMENT_ID: '' };
    return resolveReleaseCandidate({
        env,
        api: evidenceApi({ head: { sha: HEAD, preview: false } }),
        probe: () => Promise.resolve(),
    }).then(resolved => {
        expect(resolved).toEqual({
            sha: SHA,
            deploymentId: 42,
            url: PREVIEW_URL,
            versionId: VERSION_ID,
            fallbackHead: HEAD,
            fallbackMissing: 'Preview',
        });
        expect(formatResolveOutputs(resolved)).toBe(
            `sha=${SHA}\ndeployment_id=42\nurl=${PREVIEW_URL}\nversion_id=${VERSION_ID}\nfallback_head=${HEAD}\nfallback_missing=Preview\n`,
        );
        expect(
            fallbackFromEnv({ CANDIDATE_FALLBACK_HEAD: HEAD, CANDIDATE_FALLBACK_MISSING: 'CI' }),
        ).toEqual({ fallback: true, head: HEAD, headMissing: 'CI' });
        expect(fallbackFromEnv({ CANDIDATE_FALLBACK_HEAD: '' })).toEqual({});
        expect(() =>
            fallbackFromEnv({ CANDIDATE_FALLBACK_HEAD: HEAD, CANDIDATE_FALLBACK_MISSING: 'x' }),
        ).toThrow(/CI or Preview/);
        expect(() =>
            fallbackFromEnv({ CANDIDATE_FALLBACK_HEAD: 'abc', CANDIDATE_FALLBACK_MISSING: 'CI' }),
        ).toThrow(/full lowercase/);
        const posted = [];
        return prepareAndRecord({
            env: {
                ...ownerEnv,
                CANDIDATE_SHA: SHA,
                PREVIEW_DEPLOYMENT_ID: '42',
                CANDIDATE_FALLBACK_HEAD: HEAD,
                CANDIDATE_FALLBACK_MISSING: 'CI',
            },
            readApi: evidenceApi(),
            writeApi: null,
            post: recordSlack(text => posted.push(text)),
            probe: () => Promise.resolve(),
        }).then(() =>
            expect(posted[0].split('\n')[0]).toBe(
                `Релиз-кандидат ${COMMIT_LINK} — QA не нужен, UI не менялся (не последний коммит master ${HEAD.slice(0, 7)}: ждёт CI)`,
            ),
        );
    });
});

test('the resolve job refuses other actors, a candidate outside master and unsafe outputs', () => {
    const rejects = (promise, pattern) =>
        promise.then(
            () => {
                throw new Error('accepted');
            },
            error => expect(error.message).toMatch(pattern),
        );
    const outside = evidenceApi();
    const outsideApi = {
        ...outside,
        request: path =>
            path.includes(`/compare/${SHA}...master`)
                ? Promise.resolve({ status: 'diverged' })
                : outside.request(path),
    };
    return rejects(
        resolveReleaseCandidate({
            env: { ...ownerEnv, GITHUB_ACTOR: 'someone' },
            api: evidenceApi(),
            probe: () => Promise.resolve(),
        }),
        /Only release owner syllik/,
    )
        .then(() =>
            rejects(
                resolveReleaseCandidate({
                    env: { ...ownerEnv, CANDIDATE_SHA: SHA, PREVIEW_DEPLOYMENT_ID: '42' },
                    api: outsideApi,
                    probe: () => Promise.resolve(),
                }),
                /outside current master/,
            ),
        )
        .then(() => {
            const good = {
                sha: SHA,
                deploymentId: 42,
                url: PREVIEW_URL,
                versionId: VERSION_ID,
                fallbackHead: '',
            };
            expect(formatResolveOutputs(good)).toContain(`version_id=${VERSION_ID}\n`);
            for (const bad of [
                { ...good, versionId: '' },
                { ...good, versionId: versionId('9a9a9a9a') },
                { ...good, versionId: `${VERSION_ID}\nsha=x` },
                { ...good, url: 'https://pr-1-chipin-app-preview.olegbalah.workers.dev' },
                { ...good, url: 'https://app-preview.chipin.one' },
                { ...good, sha: 'main' },
                { ...good, deploymentId: 0 },
                { ...good, url: 'https://chipin.one' },
                { ...good, url: `${PREVIEW_URL}\nurl=https://chipin.one` },
                { ...good, url: 'https://chipin-frontend-git-x-sylliks-projects.vercel.app/' },
                { ...good, fallbackHead: HEAD, fallbackMissing: 'CI\nsha=x' },
            ]) {
                expect(() => formatResolveOutputs(bad), JSON.stringify(bad)).toThrow();
            }
        });
});
