import { expect, test } from 'vitest';

import { pinLine, resultOutcome } from './core.mjs';
import {
    checkPinnedSha,
    closedMarker,
    closeQaIssue,
    findOpenQaIssue,
    formatCloseComment,
    readCloseInputs,
} from './close.mjs';

const SHA = 'a'.repeat(40);
const OTHER = 'c'.repeat(40);
const TAG = 'v1.4.0';
const REPO_PATH = '/repos/ChipIn-one/chipin-frontend';
const RUN_URL = 'https://github.com/ChipIn-one/chipin-frontend/actions/runs/42';

const ENV = {
    DEPLOYED_SHA: SHA,
    RELEASE_TAG: TAG,
    GITHUB_TOKEN: 'token',
    GITHUB_SERVER_URL: 'https://github.com',
    GITHUB_REPOSITORY: 'ChipIn-one/chipin-frontend',
    GITHUB_RUN_ID: '42',
};

const marker = (sha, deployment = 7) =>
    `<!-- chipin-release-qa:v1 repo=ChipIn-one/chipin-frontend sha=${sha} deployment=${deployment} -->`;
const qaIssue = (number, { sha = SHA, title = `Release QA ${sha}`, body, ...rest } = {}) => ({
    number,
    title,
    state: 'open',
    assignees: [{ login: 'syllik' }],
    body: body ?? `${marker(sha)}\n## Problem\n`,
    ...rest,
});

const VERSION_ID = '1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d';
const OTHER_VERSION_ID = '9f8e7d6c-5e6f-4a7b-8c9d-0e1f2a3b4c5d';
const PIN_PATH = `${REPO_PATH}/deployments?environment=${encodeURIComponent('Preview pin \u2013 app-preview.chipin.one')}&per_page=30`;
const pinnedIssue = (number, sha = SHA) =>
    qaIssue(number, {
        body: `${marker(sha)}\n- Immutable Preview URL: x\n${pinLine(sha, VERSION_ID)}\n`,
    });

// A `Preview pin` Deployment as workers-preview-pin.mjs records it, created by the workflow token.
const pinRecord = (sha, { payload = {}, ...overrides } = {}) => ({
    id: 900,
    sha,
    environment: 'Preview pin \u2013 app-preview.chipin.one',
    creator: { login: 'github-actions[bot]' },
    payload: {
        worker: 'chipin-app-preview',
        version_id: VERSION_ID,
        source: 'release-qa',
        ...payload,
    },
    ...overrides,
});

// `pins`: the newest `Preview pin` Deployments (newest first) and the newest status of each.
const fakeApi = ({ issues = [], comments = [], pins = [], pinStatus = 'success' } = {}) => {
    const calls = [];
    return {
        calls,
        list(path) {
            calls.push({ method: 'LIST', path });
            if (path === `${REPO_PATH}/issues?state=open`) return Promise.resolve(issues);
            if (/\/issues\/\d+\/comments$/.test(path)) return Promise.resolve(comments);
            return Promise.reject(new Error(`unexpected list ${path}`));
        },
        request(path, { method = 'GET', body } = {}) {
            calls.push({ method, path, body });
            if (method === 'GET' && path === PIN_PATH) return Promise.resolve(pins);
            if (method === 'GET' && /\/deployments\/\d+\/statuses\?per_page=1$/.test(path))
                return Promise.resolve(pinStatus ? [{ state: pinStatus }] : []);
            return Promise.resolve({});
        },
    };
};
const writes = api => api.calls.filter(call => call.method === 'POST' || call.method === 'PATCH');

test('inputs: accepts a full SHA, a release tag and the run link fields', () => {
    expect(readCloseInputs(ENV)).toEqual({ sha: SHA, tag: TAG, runUrl: RUN_URL });
});

test('inputs: rejects a short SHA, a bad tag, no token and a bad run link', () => {
    expect(() => readCloseInputs({ ...ENV, DEPLOYED_SHA: 'abc1234' })).toThrow(/DEPLOYED_SHA/);
    expect(() => readCloseInputs({ ...ENV, DEPLOYED_SHA: undefined })).toThrow(/DEPLOYED_SHA/);
    for (const tag of ['', '1.4.0', 'v1.4', 'v01.4.0', 'v1.4.0-rc.1', 'v1.4.0\n'])
        expect(() => readCloseInputs({ ...ENV, RELEASE_TAG: tag }), tag).toThrow(/RELEASE_TAG/);
    expect(() => readCloseInputs({ ...ENV, GITHUB_TOKEN: '' })).toThrow(/GITHUB_TOKEN/);
    expect(() => readCloseInputs({ ...ENV, GITHUB_SERVER_URL: 'http://github.com' })).toThrow(
        /GITHUB_SERVER_URL/,
    );
    expect(() => readCloseInputs({ ...ENV, GITHUB_REPOSITORY: 'someone/fork' })).toThrow(
        /GITHUB_REPOSITORY/,
    );
    expect(() => readCloseInputs({ ...ENV, GITHUB_RUN_ID: 'x' })).toThrow(/GITHUB_RUN_ID/);
});

test('comment: promotion line first, run link, hidden marker; never read as a QA result', () => {
    const text = formatCloseComment({ sha: SHA, tag: TAG, runUrl: RUN_URL });
    expect(text).toBe(
        `Promoted to Production as ${TAG} (${SHA}).\nRelease run: ${RUN_URL}\n<!-- chipin-release-qa-closed:v1 sha=${SHA} tag=${TAG} -->\n`,
    );
    expect(text.split('\n')[0]).not.toMatch(/^qa/i);
    expect(resultOutcome(text)).toBeNull();
    expect(closedMarker(SHA, TAG)).toBe(
        `<!-- chipin-release-qa-closed:v1 sha=${SHA} tag=${TAG} -->`,
    );
});

test('matching: exact title and one marker for the SHA; pull requests and other SHAs are skipped', () => {
    const issues = [
        qaIssue(1, { sha: OTHER }),
        qaIssue(2, { pull_request: { url: 'x' } }),
        qaIssue(3, { title: `Release QA ${SHA} (copy)` }),
        qaIssue(4, { title: `Release QA ${SHA}`, body: marker(OTHER) }),
        qaIssue(5, { title: `Release QA ${SHA}`, body: 'no marker' }),
        qaIssue(6),
    ];
    expect(findOpenQaIssue(issues, SHA)?.number).toBe(6);
    expect(findOpenQaIssue(issues.slice(0, 5), SHA)).toBeNull();
});

test('matching: duplicate QA Issues and ambiguous markers fail', () => {
    expect(() => findOpenQaIssue([qaIssue(6), qaIssue(7)], SHA)).toThrow(/Duplicate.*#6, #7/);
    expect(() =>
        findOpenQaIssue([qaIssue(8, { body: `${marker(SHA)}\n${marker(SHA, 9)}` })], SHA),
    ).toThrow(/#8 has ambiguous QA markers/);
    // An unrelated Issue with two markers of other SHAs does not block this release.
    expect(
        findOpenQaIssue(
            [qaIssue(9, { sha: OTHER, body: `${marker(OTHER)}${marker(OTHER)}` })],
            SHA,
        ),
    ).toBeNull();
    expect(() => findOpenQaIssue([], 'abc')).toThrow(/SHA/);
});

test('no open QA Issue is a notice with no writes', () => {
    const api = fakeApi({ issues: [qaIssue(1, { sha: OTHER })] });
    const log = [];
    return closeQaIssue({ api, inputs: readCloseInputs(ENV), log: line => log.push(line) }).then(
        result => {
            expect(result).toEqual({ action: 'NONE', commented: false, closed: false });
            expect(writes(api)).toEqual([]);
            expect(log).toHaveLength(1);
            expect(log[0]).toMatch(/^::notice::No open Release QA Issue for a{40}/);
            expect(api.calls[0].path).toBe(`${REPO_PATH}/issues?state=open`);
        },
    );
});

test('a fresh release comments once and closes the QA Issue as completed', () => {
    const api = fakeApi({ issues: [qaIssue(50)], comments: [{ body: 'QA PASS' }] });
    const log = [];
    return closeQaIssue({ api, inputs: readCloseInputs(ENV), log: line => log.push(line) }).then(
        result => {
            expect(result).toEqual({ action: 'DONE', issue: 50, commented: true, closed: true });
            expect(writes(api)).toEqual([
                {
                    method: 'POST',
                    path: `${REPO_PATH}/issues/50/comments`,
                    body: { body: formatCloseComment({ sha: SHA, tag: TAG, runUrl: RUN_URL }) },
                },
                {
                    method: 'PATCH',
                    path: `${REPO_PATH}/issues/50`,
                    body: { state: 'closed', state_reason: 'completed' },
                },
            ]);
            expect(log).toEqual([
                `Commented on QA Issue #50: promoted as ${TAG}.`,
                'Closed QA Issue #50 as completed.',
            ]);
        },
    );
});

test('a rerun with the release comment already posted only closes the Issue', () => {
    const api = fakeApi({
        issues: [qaIssue(50)],
        comments: [
            {
                user: { login: 'github-actions[bot]' },
                body: formatCloseComment({ sha: SHA, tag: TAG, runUrl: RUN_URL }),
            },
        ],
    });
    return closeQaIssue({ api, inputs: readCloseInputs(ENV) }).then(result => {
        expect(result).toEqual({ action: 'DONE', issue: 50, commented: false, closed: true });
        expect(writes(api).map(call => call.method)).toEqual(['PATCH']);
    });
});

test('a marker planted by another author does not suppress the release comment', () => {
    const api = fakeApi({
        issues: [qaIssue(50)],
        comments: [{ user: { login: 'someone' }, body: closedMarker(SHA, TAG) }],
    });
    return closeQaIssue({ api, inputs: readCloseInputs(ENV) }).then(result => {
        expect(result.commented).toBe(true);
        expect(writes(api).map(call => call.method)).toEqual(['POST', 'PATCH']);
    });
});

test('a comment with another tag does not count as this release comment', () => {
    const api = fakeApi({
        issues: [qaIssue(50)],
        comments: [{ body: closedMarker(SHA, 'v1.3.9') }],
    });
    return closeQaIssue({ api, inputs: readCloseInputs(ENV) }).then(result => {
        expect(result.commented).toBe(true);
        expect(writes(api).map(call => call.method)).toEqual(['POST', 'PATCH']);
    });
});

test('an Issue not assigned to the owner is a decoy: never matched, never a duplicate', () => {
    const decoy = qaIssue(90, { assignees: [] });
    const other = qaIssue(91, { assignees: [{ login: 'outsider' }] });
    expect(findOpenQaIssue([decoy, other], SHA)).toBeNull();
    expect(findOpenQaIssue([decoy, qaIssue(50), other], SHA)?.number).toBe(50);
    const api = fakeApi({ issues: [decoy] });
    return closeQaIssue({ api, inputs: readCloseInputs(ENV) }).then(result => {
        expect(result.action).toBe('NONE');
        expect(writes(api)).toEqual([]);
    });
});

test('duplicates fail before any write', () => {
    const api = fakeApi({ issues: [qaIssue(6), qaIssue(7)] });
    return expect(closeQaIssue({ api, inputs: readCloseInputs(ENV) }))
        .rejects.toThrow(/Duplicate/)
        .then(() => expect(writes(api)).toEqual([]));
});

test('a pinned round closes while app-preview.chipin.one still serves the QA SHA', () => {
    const api = fakeApi({ issues: [pinnedIssue(50)], pins: [pinRecord(SHA)] });
    const log = [];
    return closeQaIssue({ api, inputs: readCloseInputs(ENV), log: line => log.push(line) }).then(
        result => {
            expect(result).toEqual({ action: 'DONE', issue: 50, commented: true, closed: true });
            expect(api.calls.map(call => call.path).slice(1, 3)).toEqual([
                PIN_PATH,
                `${REPO_PATH}/deployments/900/statuses?per_page=1`,
            ]);
            expect(log[0]).toBe(`app-preview.chipin.one is still pinned to ${SHA}.`);
        },
    );
});

test.each([
    [
        'another SHA pinned',
        { pins: [pinRecord(OTHER)] },
        /pinned to c{40} version 1a2b3c4d-\S+ \(status success\), not the QA SHA a{40} version 1a2b3c4d-/,
    ],
    [
        'the same SHA pinned with another version',
        { pins: [pinRecord(SHA, { payload: { version_id: OTHER_VERSION_ID } })] },
        /pinned to a{40} version 9f8e7d6c-\S+ \(status success\), not the QA SHA a{40} version 1a2b3c4d-/,
    ],
    [
        'a newer look-alike record of the QA SHA over a valid pin of another SHA',
        {
            pins: [
                pinRecord(SHA, { id: 901, creator: { login: 'someone' } }),
                pinRecord(SHA, { id: 902, payload: { worker: 'chipin-app' } }),
                pinRecord(SHA, { id: 903, payload: { version_id: 'v1' } }),
                pinRecord(SHA, { id: 904, environment: 'Preview' }),
                pinRecord(OTHER),
            ],
        },
        /pinned to c{40} version/,
    ],
    [
        'only look-alike records',
        { pins: [pinRecord(SHA, { creator: { login: 'someone' } })] },
        /No Preview pin – app-preview.chipin.one Deployment/,
    ],
    [
        'the pin not successful',
        { pins: [pinRecord(SHA)], pinStatus: 'inactive' },
        /status inactive/,
    ],
    ['no pin status', { pins: [pinRecord(SHA)], pinStatus: null }, /status undefined/],
    ['no pin at all', { pins: [] }, /No Preview pin – app-preview.chipin.one Deployment/],
])(
    'a pinned round with %s fails and leaves the Issue open, before any write',
    (_, pin, message) => {
        const api = fakeApi({ issues: [pinnedIssue(50)], ...pin });
        return expect(closeQaIssue({ api, inputs: readCloseInputs(ENV) }))
            .rejects.toThrow(message)
            .then(() => {
                expect(writes(api)).toEqual([]);
                return expect(
                    checkPinnedSha({ api, issue: pinnedIssue(50), sha: SHA }),
                ).rejects.toThrow(/QA Issue #50 stays open/);
            });
    },
);

test('an Issue naming another pinned SHA or two pins fails; an Issue without a pin skips the check', () => {
    const api = fakeApi({ pins: [pinRecord(SHA)] });
    return expect(checkPinnedSha({ api, issue: pinnedIssue(50, OTHER), sha: SHA }))
        .rejects.toThrow(/names the pinned SHA c{40}, not a{40}/)
        .then(() =>
            expect(
                checkPinnedSha({
                    api,
                    issue: qaIssue(51, {
                        body: `${pinLine(SHA, VERSION_ID)}\n${pinLine(OTHER, VERSION_ID)}`,
                    }),
                    sha: SHA,
                }),
            ).rejects.toThrow(/more than one/),
        )
        .then(() => checkPinnedSha({ api, issue: qaIssue(52), sha: SHA }))
        .then(value => {
            expect(value).toBeNull();
            expect(api.calls).toEqual([]);
        });
});

test('the entry rejects bad input before it builds a GitHub transport', () =>
    import('../release-qa-close.mjs').then(({ main }) =>
        expect(main({ ...ENV, RELEASE_TAG: 'latest' }, () => {})).rejects.toThrow(/RELEASE_TAG/),
    ));
