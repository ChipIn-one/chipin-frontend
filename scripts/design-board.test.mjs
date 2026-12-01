import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parse } from 'yaml';
import { describe, expect, test, vi } from 'vitest';

import {
    designStatus,
    graphqlClient,
    GraphqlError,
    isNotFound,
    issueFacts,
    loadProject,
    MAX_RETRIES,
    prFacts,
    main,
    prIssues,
    resolveMode,
    STATUS,
    summary,
    syncIssue,
} from './design-board.mjs';

const URL = 'https://claude.ai/artifact/abc123';
const DESIGN = `Design: ${URL}`;
const issue = (overrides = {}) => ({
    state: 'open',
    stateReason: null,
    body: 'Goal',
    labels: [],
    ...overrides,
});
const pr = (overrides = {}) => ({ state: 'open', labels: [], uiFiles: false, ...overrides });

describe('designStatus', () => {
    test.each([
        ['no design, no labels, no PR', { issue: issue() }, null, null],
        ['a Design: line', { issue: issue({ body: DESIGN }) }, STATUS.awaiting, URL],
        [
            'a [text](url) Design: line',
            { issue: issue({ body: `Design: [home](${URL}) panel 2` }) },
            STATUS.awaiting,
            URL,
        ],
        [
            'a - Design: bullet (not a Design: line)',
            { issue: issue({ body: `- ${DESIGN}` }) },
            null,
            null,
        ],
        [
            'design-approved on the Issue',
            { issue: issue({ body: DESIGN, labels: ['design-approved'] }) },
            STATUS.approved,
            URL,
        ],
        [
            'design-approved on a merged PR only',
            {
                issue: issue({ body: DESIGN }),
                prs: [pr({ state: 'merged', labels: [{ name: 'design-approved' }] })],
            },
            STATUS.inCode,
            URL,
        ],
        [
            'design-approved on a closed, unmerged PR does not count',
            {
                issue: issue({ body: DESIGN }),
                prs: [pr({ state: 'closed', labels: [{ name: 'design-approved' }] })],
            },
            STATUS.awaiting,
            URL,
        ],
        [
            'no-design-needed on a closed, unmerged PR does not count',
            {
                issue: issue(),
                prs: [pr({ state: 'closed', labels: ['no-design-needed'] })],
            },
            null,
            null,
        ],
        [
            'the link falls back to an open PR body',
            { issue: issue(), prs: [pr({ body: `Task identity: x\n${DESIGN}` })] },
            STATUS.awaiting,
            URL,
        ],
        [
            'the Issue link wins over a PR body link',
            {
                issue: issue({ body: 'Design: https://claude.ai/artifact/issue' }),
                prs: [pr({ body: DESIGN })],
            },
            STATUS.awaiting,
            'https://claude.ai/artifact/issue',
        ],
        [
            'a closed, unmerged PR body link does not count',
            { issue: issue(), prs: [pr({ state: 'closed', body: DESIGN })] },
            null,
            null,
        ],
        [
            'Needed never replaces a hand-set Drawing',
            { issue: issue(), prs: [pr({ uiFiles: true })], current: STATUS.drawing },
            STATUS.drawing,
            null,
        ],
        [
            'design-approved on an open PR only, no Design: line',
            { issue: issue(), prs: [pr({ labels: ['design-approved'] })] },
            STATUS.inCode,
            null,
        ],
        [
            'approved with an open PR',
            { issue: issue({ body: DESIGN, labels: ['design-approved'] }), prs: [pr()] },
            STATUS.inCode,
            URL,
        ],
        [
            'approved with a merged PR and the Issue still open',
            {
                issue: issue({ body: DESIGN, labels: ['design-approved'] }),
                prs: [pr({ state: 'merged' })],
            },
            STATUS.inCode,
            URL,
        ],
        [
            'a link with an open PR but no approval',
            { issue: issue({ body: DESIGN }), prs: [pr({ uiFiles: true })] },
            STATUS.awaiting,
            URL,
        ],
        [
            'closed as completed with a link',
            { issue: issue({ state: 'closed', stateReason: 'completed', body: DESIGN }) },
            STATUS.onProduction,
            URL,
        ],
        [
            'closed as completed with approval only',
            {
                issue: issue({
                    state: 'closed',
                    stateReason: 'completed',
                    labels: ['design-approved'],
                }),
                prs: [pr({ state: 'merged' })],
            },
            STATUS.onProduction,
            null,
        ],
        [
            'closed as completed without a design',
            { issue: issue({ state: 'closed', stateReason: 'completed' }) },
            null,
            null,
        ],
        [
            'no-design-needed on the Issue',
            { issue: issue({ labels: ['no-design-needed'] }) },
            STATUS.notNeeded,
            null,
        ],
        [
            'no-design-needed on a PR only',
            { issue: issue(), prs: [pr({ uiFiles: true, labels: ['no-design-needed'] })] },
            STATUS.notNeeded,
            null,
        ],
        [
            'no-design-needed with a Design: line (the link wins)',
            { issue: issue({ body: DESIGN, labels: ['no-design-needed'] }) },
            STATUS.awaiting,
            URL,
        ],
        [
            'an open linked PR that touches UI files',
            { issue: issue(), prs: [pr({ uiFiles: true })] },
            STATUS.needed,
            null,
        ],
        [
            'a merged UI PR alone (legacy, before the gate)',
            { issue: issue(), prs: [pr({ state: 'merged', uiFiles: true })] },
            null,
            null,
        ],
        [
            'a closed UI PR alone',
            { issue: issue(), prs: [pr({ state: 'closed', uiFiles: true })] },
            null,
            null,
        ],
        [
            'a merged UI PR keeps a hand-set Drawing',
            {
                issue: issue(),
                prs: [pr({ state: 'merged', uiFiles: true })],
                current: STATUS.drawing,
            },
            STATUS.drawing,
            null,
        ],
        [
            'closed as completed clears a hand-set Drawing',
            {
                issue: issue({ state: 'closed', stateReason: 'completed' }),
                current: STATUS.drawing,
            },
            null,
            null,
        ],
        [
            'closed as completed clears a hand-set Needed, even with an open UI PR',
            {
                issue: issue({ state: 'closed', stateReason: 'completed' }),
                prs: [pr({ uiFiles: true })],
                current: STATUS.needed,
            },
            null,
            null,
        ],
        [
            'a linked PR without UI files',
            { issue: issue(), prs: [pr({ state: 'merged' })] },
            null,
            null,
        ],
        [
            'Drawing set by hand is kept',
            { issue: issue(), current: STATUS.drawing },
            STATUS.drawing,
            null,
        ],
        [
            'Needed set by hand is kept',
            { issue: issue(), current: STATUS.needed },
            STATUS.needed,
            null,
        ],
        [
            'a stale computed status is cleared',
            { issue: issue(), current: STATUS.approved },
            null,
            null,
        ],
        [
            'Drawing is replaced when a link appears',
            { issue: issue({ body: DESIGN }), current: STATUS.drawing },
            STATUS.awaiting,
            URL,
        ],
        [
            'Drawing is replaced by Not needed',
            { issue: issue({ labels: ['no-design-needed'] }), current: STATUS.drawing },
            STATUS.notNeeded,
            null,
        ],
    ])('%s', (_name, input, status, link) => {
        expect(designStatus(input)).toEqual({ skip: false, status, link });
    });

    test.each(['not_planned', 'duplicate', null])('closed as %s writes nothing', stateReason => {
        const result = designStatus({
            issue: issue({
                state: 'closed',
                stateReason,
                body: DESIGN,
                labels: ['design-approved'],
            }),
            current: STATUS.approved,
        });
        expect(result.skip).toBe(true);
    });
});

const FIELDS = [
    { id: 'F_title', name: 'Title', dataType: 'TITLE' },
    { id: 'F_link', name: 'Design', dataType: 'TEXT' },
    {
        id: 'F_status',
        name: 'Design status',
        dataType: 'SINGLE_SELECT',
        options: Object.values(STATUS).map((name, index) => ({ id: `O${index}`, name })),
    },
];
const projectData = (fields = FIELDS) => ({
    organization: { projectV2: { id: 'P5', fields: { nodes: fields } } },
});
const optionId = name => `O${Object.values(STATUS).indexOf(name)}`;

const rawIssue = (overrides = {}) => ({
    number: 42,
    state: 'OPEN',
    stateReason: null,
    body: DESIGN,
    labels: { nodes: [{ name: 'design-approved' }] },
    closedByPullRequestsReferences: {
        nodes: [
            {
                number: 7,
                state: 'MERGED',
                merged: true,
                body: '',
                headRepository: { nameWithOwner: 'ChipIn-one/chipin-frontend' },
                labels: { nodes: [] },
                files: { nodes: [{ path: 'apps/app/src/pages/home/Home.tsx' }] },
            },
        ],
    },
    projectItems: {
        nodes: [
            { id: 'I_other', project: { number: 3, owner: { login: 'ChipIn-one' } } },
            {
                id: 'I5',
                project: { number: 5, owner: { login: 'ChipIn-one' } },
                link: null,
                status: { name: 'Awaiting approval' },
            },
        ],
    },
    ...overrides,
});

// A fake GraphQL client keyed by the first word after the operation keyword.
const fakeGql = ({ project = projectData(), issues = {}, pullRequest, issuePages } = {}) => {
    const gql = vi.fn((query, variables) => {
        if (query.includes('projectV2(number')) return Promise.resolve(project);
        if (query.includes('pullRequest(number'))
            return Promise.resolve({ repository: { pullRequest: pullRequest ?? null } });
        if (query.includes('issues(first'))
            return Promise.resolve({
                repository: { issues: issuePages[variables.states[0]].shift() },
            });
        if (query.includes('issue(number'))
            return Promise.resolve({ repository: { issue: issues[variables.number] ?? null } });
        return Promise.resolve({ ok: true });
    });
    return gql;
};
const mutations = gql =>
    gql.mock.calls
        .filter(([query]) => query.trimStart().startsWith('mutation'))
        .map(([query, variables]) => ({
            kind: query.includes('clearProjectV2ItemFieldValue') ? 'clear' : 'update',
            ...variables,
        }));

describe('issueFacts', () => {
    test('maps GraphQL PR files (path) to uiFiles and finds the Project #5 item', () => {
        const facts = issueFacts(rawIssue(), 'ChipIn-one/chipin-frontend');
        expect(facts.prs).toEqual([
            { number: 7, state: 'merged', labels: [], body: '', uiFiles: true },
        ]);
        expect(facts.item).toEqual({ id: 'I5', link: null, status: 'Awaiting approval' });
        expect(facts.issue).toMatchObject({ state: 'open', labels: ['design-approved'] });
    });

    test('a test file is not a UI file and an Issue outside Project #5 has no item', () => {
        const facts = issueFacts(
            rawIssue({
                closedByPullRequestsReferences: {
                    nodes: [
                        {
                            number: 8,
                            state: 'OPEN',
                            merged: false,
                            headRepository: { nameWithOwner: 'ChipIn-one/chipin-frontend' },
                            labels: { nodes: [] },
                            files: { nodes: [{ path: 'apps/app/src/pages/Home.test.tsx' }] },
                        },
                    ],
                },
                projectItems: {
                    nodes: [{ id: 'X', project: { number: 5, owner: { login: 'someone' } } }],
                },
            }),
            'ChipIn-one/chipin-frontend',
        );
        expect(facts.prs[0]).toMatchObject({ state: 'open', uiFiles: false });
        expect(facts.item).toBeNull();
    });
});

describe('prFacts and fork heads', () => {
    const node = headRepository => ({
        number: 9,
        state: 'OPEN',
        merged: false,
        body: DESIGN,
        headRepository,
        labels: { nodes: [{ name: 'design-approved' }] },
        files: { nodes: [{ path: 'apps/app/src/pages/home/Home.tsx' }] },
    });

    test.each([
        ['a fork head', { nameWithOwner: 'someone/chipin-frontend' }],
        ['a deleted head repository', null],
    ])('%s is ignored', (_name, head) => {
        expect(prFacts(node(head), 'ChipIn-one/chipin-frontend')).toBeNull();
        const facts = issueFacts(
            rawIssue({
                body: 'Goal',
                labels: { nodes: [] },
                closedByPullRequestsReferences: { nodes: [node(head)] },
            }),
            'ChipIn-one/chipin-frontend',
        );
        expect(facts.prs).toEqual([]);
    });

    test('a same-repository head counts, case-insensitively', () => {
        expect(
            prFacts(
                node({ nameWithOwner: 'chipin-one/Chipin-Frontend' }),
                'ChipIn-one/chipin-frontend',
            ),
        ).toMatchObject({ number: 9, state: 'open', uiFiles: true });
    });
});

describe('loadProject', () => {
    test('looks fields and options up by name', async () => {
        const project = await loadProject(fakeGql());
        expect(project).toMatchObject({
            id: 'P5',
            linkFieldId: 'F_link',
            statusFieldId: 'F_status',
        });
        expect(project.options.get('In code')).toBe(optionId('In code'));
    });

    test.each([
        [
            'a missing field',
            FIELDS.filter(field => field.name !== 'Design'),
            /"Design" is missing/u,
        ],
        [
            'a missing option',
            FIELDS.map(field =>
                field.options
                    ? {
                          ...field,
                          options: field.options.filter(option => option.name !== 'Drawing'),
                      }
                    : field,
            ),
            /no option "Drawing"/u,
        ],
        [
            'a field of the wrong type',
            FIELDS.map(field =>
                field.name === 'Design' ? { ...field, dataType: 'NUMBER' } : field,
            ),
            /not TEXT/u,
        ],
    ])('fails closed on %s', async (_name, fields, message) => {
        await expect(loadProject(fakeGql({ project: projectData(fields) }))).rejects.toThrow(
            message,
        );
    });
});

describe('syncIssue', () => {
    const REPO = 'ChipIn-one/chipin-frontend';

    test('writes only the fields that differ', async () => {
        const gql = fakeGql({ issues: { 42: rawIssue() } });
        const project = await loadProject(gql);
        const result = await syncIssue({ gql, project, repository: REPO, number: 42 });
        expect(result).toMatchObject({ outcome: 'synced', status: STATUS.inCode, link: URL });
        expect(mutations(gql)).toEqual([
            { kind: 'update', project: 'P5', item: 'I5', field: 'F_link', value: { text: URL } },
            {
                kind: 'update',
                project: 'P5',
                item: 'I5',
                field: 'F_status',
                value: { singleSelectOptionId: optionId('In code') },
            },
        ]);
    });

    test('writes nothing when the board is current', async () => {
        const gql = fakeGql({
            issues: {
                42: rawIssue({
                    projectItems: {
                        nodes: [
                            {
                                id: 'I5',
                                project: { number: 5, owner: { login: 'ChipIn-one' } },
                                link: { text: URL },
                                status: { name: 'In code' },
                            },
                        ],
                    },
                }),
            },
        });
        const project = await loadProject(gql);
        const result = await syncIssue({ gql, project, repository: REPO, number: 42 });
        expect(result.changes).toEqual([]);
        expect(mutations(gql)).toEqual([]);
    });

    test('clears both fields when the design is gone', async () => {
        const gql = fakeGql({
            issues: {
                42: rawIssue({
                    body: 'No design',
                    labels: { nodes: [] },
                    closedByPullRequestsReferences: { nodes: [] },
                    projectItems: {
                        nodes: [
                            {
                                id: 'I5',
                                project: { number: 5, owner: { login: 'ChipIn-one' } },
                                link: { text: URL },
                                status: { name: 'Approved' },
                            },
                        ],
                    },
                }),
            },
        });
        const project = await loadProject(gql);
        await syncIssue({ gql, project, repository: REPO, number: 42 });
        expect(mutations(gql)).toEqual([
            { kind: 'clear', project: 'P5', item: 'I5', field: 'F_link' },
            { kind: 'clear', project: 'P5', item: 'I5', field: 'F_status' },
        ]);
    });

    test('a dry run plans the changes and writes nothing', async () => {
        const gql = fakeGql({ issues: { 42: rawIssue() } });
        const project = await loadProject(gql);
        const result = await syncIssue({
            gql,
            project,
            repository: REPO,
            number: 42,
            dryRun: true,
        });
        expect(result.changes).toHaveLength(2);
        expect(mutations(gql)).toEqual([]);
    });

    test('an Issue outside Project #5 and a not planned Issue are left alone', async () => {
        const gql = fakeGql({
            issues: {
                42: rawIssue({ projectItems: { nodes: [] } }),
                43: rawIssue({ state: 'CLOSED', stateReason: 'NOT_PLANNED' }),
            },
        });
        const project = await loadProject(gql);
        await expect(
            syncIssue({ gql, project, repository: REPO, number: 42 }),
        ).resolves.toMatchObject({ outcome: 'not-in-project' });
        await expect(
            syncIssue({ gql, project, repository: REPO, number: 43 }),
        ).resolves.toMatchObject({ outcome: 'skipped' });
        expect(mutations(gql)).toEqual([]);
    });
});

describe('prIssues', () => {
    test('the Task identity and closing references of this repository, deduplicated', async () => {
        const gql = fakeGql({
            pullRequest: {
                body: 'Task identity: ChipIn-one/chipin-frontend#42',
                closingIssuesReferences: {
                    nodes: [
                        { number: 42, repository: { nameWithOwner: 'ChipIn-one/chipin-frontend' } },
                        { number: 43, repository: { nameWithOwner: 'chipin-one/chipin-frontend' } },
                        { number: 9, repository: { nameWithOwner: 'ChipIn-one/chipin-backend' } },
                    ],
                },
            },
        });
        const { numbers, pr } = await prIssues({
            gql,
            repository: 'ChipIn-one/chipin-frontend',
            number: 7,
        });
        expect(numbers).toEqual([42, 43]);
        // No headRepository: treated like a fork.
        expect(pr).toBeNull();
    });

    test('a Task identity of another repository is ignored', async () => {
        const gql = fakeGql({
            pullRequest: {
                body: 'Task identity: ChipIn-one/chipin-backend#42',
                closingIssuesReferences: { nodes: [] },
            },
        });
        await expect(
            prIssues({ gql, repository: 'ChipIn-one/chipin-frontend', number: 7 }),
        ).resolves.toEqual({ numbers: [], pr: null });
    });
});

describe('resolveMode', () => {
    const readEvent = event => () => Promise.resolve(event);

    test.each([
        [['--issue', '42'], { mode: 'issue', number: 42, dryRun: false }],
        [['--pr', '7', '--dry-run'], { mode: 'pr', number: 7, dryRun: true }],
        [['--backfill', '--dry-run'], { mode: 'backfill', dryRun: true }],
    ])('CLI %j', async (argv, mode) => {
        await expect(resolveMode({ argv, env: {}, readEvent: readEvent({}) })).resolves.toEqual(
            mode,
        );
    });

    test.each([
        ['issues', { issue: { number: 42 } }, { mode: 'issue', number: 42, dryRun: false }],
        ['issues', { issue: { number: 42, pull_request: {} } }, { mode: 'none', dryRun: false }],
        [
            'pull_request_target',
            { pull_request: { number: 7 } },
            { mode: 'pr', number: 7, dryRun: false },
        ],
        ['schedule', {}, { mode: 'backfill', dryRun: false }],
        ['workflow_dispatch', { inputs: { 'dry-run': true } }, { mode: 'backfill', dryRun: true }],
        [
            'workflow_dispatch',
            { inputs: { 'dry-run': 'false' } },
            { mode: 'backfill', dryRun: false },
        ],
    ])('event %s', async (name, event, mode) => {
        const env = { GITHUB_EVENT_NAME: name, GITHUB_EVENT_PATH: '/event.json' };
        await expect(resolveMode({ argv: [], env, readEvent: readEvent(event) })).resolves.toEqual(
            mode,
        );
    });

    test('rejects a bad number and an unknown event', async () => {
        await expect(
            resolveMode({ argv: ['--issue', 'x'], env: {}, readEvent: readEvent({}) }),
        ).rejects.toThrow(/positive integer/u);
        await expect(
            resolveMode({ argv: [], env: { GITHUB_EVENT_NAME: 'push' }, readEvent: readEvent({}) }),
        ).rejects.toThrow(/--backfill/u);
    });
});

describe('summary', () => {
    test('counts per status, writes and each change', () => {
        const text = summary(
            [
                {
                    number: 1,
                    outcome: 'synced',
                    status: STATUS.awaiting,
                    changes: [{ field: 'Design status', from: null, to: STATUS.awaiting }],
                },
                { number: 2, outcome: 'synced', status: STATUS.awaiting, changes: [] },
                { number: 3, outcome: 'synced', status: null, changes: [] },
                { number: 4, outcome: 'skipped', changes: [] },
            ],
            { dryRun: true },
        );
        expect(text).toContain('## Design board (dry run)');
        expect(text).toContain('| Awaiting approval | 2 |');
        expect(text).toContain('| (none) | 1 |');
        expect(text).toContain('Planned writes: 1.');
        expect(text).toContain('- #1 Design status: (empty) → Awaiting approval');
    });
});

describe('main', () => {
    test('an empty token warns and passes without any request', async () => {
        const fetch = vi.fn();
        const log = vi.fn();
        await expect(main({ argv: ['--backfill'], env: {}, fetch, log })).resolves.toBe(0);
        expect(fetch).not.toHaveBeenCalled();
        expect(log).toHaveBeenCalledWith(
            expect.stringMatching(/^::warning::CHIPIN_ISSUE_WRITE_TOKEN/u),
        );
    });

    test('backfills open Project #5 Issues and recent closed ones, then writes the step summary', async () => {
        const board = { nodes: [{ project: { number: 5, owner: { login: 'ChipIn-one' } } }] };
        const page = nodes => ({ pageInfo: { hasNextPage: false, endCursor: null }, nodes });
        const gql = fakeGql({
            issues: {
                42: rawIssue(),
                50: rawIssue({ number: 50, state: 'CLOSED', stateReason: 'COMPLETED' }),
            },
            issuePages: {
                OPEN: [
                    {
                        pageInfo: { hasNextPage: true, endCursor: 'c1' },
                        nodes: [{ number: 42, closedAt: null, projectItems: board }],
                    },
                    page([{ number: 44, closedAt: null, projectItems: { nodes: [] } }]),
                ],
                CLOSED: [
                    page([
                        { number: 50, closedAt: '2026-11-30T00:00:00Z', projectItems: board },
                        { number: 51, closedAt: '2026-10-01T00:00:00Z', projectItems: board },
                    ]),
                ],
            },
        });
        const dir = mkdtempSync(join(tmpdir(), 'design-board-'));
        const stepSummary = join(dir, 'summary.md');
        const log = vi.fn();
        const code = await main({
            argv: ['--backfill', '--dry-run'],
            env: {
                GITHUB_REPOSITORY: 'ChipIn-one/chipin-frontend',
                GITHUB_STEP_SUMMARY: stepSummary,
            },
            gql,
            log,
            now: () => new Date('2026-12-01T00:00:00Z'),
        });
        expect(code).toBe(0);
        const synced = gql.mock.calls
            .filter(([query]) => query.includes('issue(number'))
            .map(([, variables]) => variables.number);
        expect(synced).toEqual([42, 50]);
        expect(mutations(gql)).toEqual([]);
        const text = readFileSync(stepSummary, 'utf8');
        expect(text).toContain('| In code | 1 |');
        expect(text).toContain('| On production | 1 |');
    });

    test('syncs at most 4 Issues at a time and logs them in Issue order', async () => {
        const numbers = [1, 2, 3, 4, 5, 6, 7, 8, 9];
        const base = fakeGql({
            issues: Object.fromEntries(
                numbers.map(number => [number, rawIssue({ number, projectItems: { nodes: [] } })]),
            ),
        });
        let inFlight = 0;
        let peak = 0;
        const gql = async (query, variables) => {
            if (!query.includes('issue(number')) return base(query, variables);
            inFlight += 1;
            peak = Math.max(peak, inFlight);
            // Later Issues answer first.
            await new Promise(resolve => {
                setTimeout(resolve, (10 - variables.number) * 2);
            });
            inFlight -= 1;
            return base(query, variables);
        };
        const pages = {
            OPEN: [
                {
                    pageInfo: { hasNextPage: false, endCursor: null },
                    nodes: numbers.map(number => ({
                        number,
                        closedAt: null,
                        projectItems: {
                            nodes: [{ project: { number: 5, owner: { login: 'ChipIn-one' } } }],
                        },
                    })),
                },
            ],
            CLOSED: [{ pageInfo: { hasNextPage: false, endCursor: null }, nodes: [] }],
        };
        const listing = fakeGql({ issuePages: pages });
        const log = vi.fn();
        await main({
            argv: ['--backfill', '--dry-run'],
            env: {},
            gql: (query, variables) =>
                query.includes('issues(first') ? listing(query, variables) : gql(query, variables),
            log,
            now: () => new Date('2026-12-01T00:00:00Z'),
        });
        expect(peak).toBe(4);
        const order = log.mock.calls
            .map(([line]) => /^#(\d+):/u.exec(line)?.[1])
            .filter(Boolean)
            .map(Number);
        expect(order).toEqual(numbers);
    });

    const FRONTEND = 'ChipIn-one/chipin-frontend';
    const prNode = (overrides = {}) => ({
        number: 7,
        state: 'OPEN',
        merged: false,
        body: 'Task identity: ChipIn-one/chipin-frontend#41',
        headRepository: { nameWithOwner: FRONTEND },
        labels: { nodes: [] },
        files: { nodes: [] },
        closingIssuesReferences: {
            nodes: [{ number: 42, repository: { nameWithOwner: FRONTEND } }],
        },
        ...overrides,
    });
    const withFailure = (gql, failNumber, error) =>
        vi.fn((query, variables) =>
            query.includes('issue(number') && variables.number === failNumber
                ? Promise.reject(error)
                : gql(query, variables),
        );

    test('an event run only warns on a per-Issue error and passes', async () => {
        const gql = fakeGql({ issues: { 42: rawIssue() }, pullRequest: prNode() });
        const log = vi.fn();
        const code = await main({
            argv: ['--pr', '7'],
            env: {},
            gql: withFailure(gql, 41, new Error('boom')),
            log,
        });
        expect(code).toBe(0);
        expect(log).toHaveBeenCalledWith('::warning::#41: boom');
        expect(mutations(gql)).toHaveLength(2);
    });

    test('the backfill fails on a per-Issue error and still syncs the others', async () => {
        const board = { nodes: [{ project: { number: 5, owner: { login: 'ChipIn-one' } } }] };
        const page = nodes => ({ pageInfo: { hasNextPage: false, endCursor: null }, nodes });
        const gql = fakeGql({
            issues: { 42: rawIssue() },
            issuePages: {
                OPEN: [
                    page([
                        { number: 41, closedAt: null, projectItems: board },
                        { number: 42, closedAt: null, projectItems: board },
                    ]),
                ],
                CLOSED: [page([])],
            },
        });
        const log = vi.fn();
        const code = await main({
            argv: ['--backfill'],
            env: {},
            gql: withFailure(gql, 41, new Error('boom')),
            log,
            now: () => new Date('2026-12-01T00:00:00Z'),
        });
        expect(code).toBe(1);
        expect(log).toHaveBeenCalledWith('::error::#41: boom');
        expect(mutations(gql)).toHaveLength(2);
    });

    test('a NOT_FOUND Issue is a notice, not an error', async () => {
        const gql = fakeGql({ issues: { 42: rawIssue() }, pullRequest: prNode() });
        const log = vi.fn();
        const notFound = new GraphqlError([
            { type: 'NOT_FOUND', path: ['repository', 'issue'], message: 'Could not resolve' },
        ]);
        const code = await main({
            argv: ['--pr', '7'],
            env: {},
            gql: withFailure(gql, 41, notFound),
            log,
        });
        expect(code).toBe(0);
        expect(log).toHaveBeenCalledWith(
            '::notice::#41: not an Issue of ChipIn-one/chipin-frontend; skipped.',
        );
        expect(log.mock.calls.some(([line]) => /^::(?:error|warning)::/u.test(line))).toBe(false);
        expect(log.mock.calls.at(-1)[0]).toContain('1 missing');
    });

    test('a PR just opened counts for its Issue before the Development link exists', async () => {
        const unlinked = rawIssue({
            body: 'Goal',
            labels: { nodes: [] },
            closedByPullRequestsReferences: { nodes: [] },
            projectItems: {
                nodes: [
                    {
                        id: 'I5',
                        project: { number: 5, owner: { login: 'ChipIn-one' } },
                        link: null,
                        status: null,
                    },
                ],
            },
        });
        const run = async pullRequest => {
            const gql = fakeGql({ issues: { 41: unlinked, 42: unlinked }, pullRequest });
            await main({ argv: ['--pr', '7'], env: {}, gql, log: vi.fn() });
            return mutations(gql);
        };
        const approved = prNode({
            body: `Task identity: ChipIn-one/chipin-frontend#41\n${DESIGN}`,
            labels: { nodes: [{ name: 'design-approved' }] },
            closingIssuesReferences: { nodes: [] },
        });
        expect(await run(approved)).toEqual([
            { kind: 'update', project: 'P5', item: 'I5', field: 'F_link', value: { text: URL } },
            {
                kind: 'update',
                project: 'P5',
                item: 'I5',
                field: 'F_status',
                value: { singleSelectOptionId: optionId('In code') },
            },
        ]);
        // A fork head never moves the board.
        expect(
            await run({
                ...approved,
                headRepository: { nameWithOwner: 'someone/chipin-frontend' },
            }),
        ).toEqual([]);
    });
});

describe('graphqlClient', () => {
    test('sends the token and throws on GraphQL errors', async () => {
        const fetch = vi.fn(() =>
            Promise.resolve({
                ok: true,
                json: () => Promise.resolve({ errors: [{ message: 'bad' }] }),
            }),
        );
        const gql = graphqlClient({ token: 't0k', fetch });
        await expect(gql('query { viewer { login } }')).rejects.toThrow(
            'GitHub GraphQL error: bad',
        );
        expect(fetch.mock.calls[0][0]).toBe('https://api.github.com/graphql');
        expect(fetch.mock.calls[0][1].headers.Authorization).toBe('Bearer t0k');
    });

    const reply = (status, payload, retryAfter) => ({
        ok: status >= 200 && status < 300,
        status,
        headers: { get: name => (name === 'retry-after' ? (retryAfter ?? null) : null) },
        json: () => Promise.resolve(payload),
    });

    test('a non-retryable HTTP error throws at once', async () => {
        const fetch = vi.fn(() => Promise.resolve(reply(404, {})));
        const sleep = vi.fn(() => Promise.resolve());
        const gql = graphqlClient({ token: 't', fetch, sleep });
        await expect(gql('query { x }')).rejects.toThrow('HTTP 404');
        expect(fetch).toHaveBeenCalledTimes(1);
        expect(sleep).not.toHaveBeenCalled();
    });

    test.each([403, 429, 502])('HTTP %i is retried, honouring retry-after', async status => {
        const fetch = vi
            .fn()
            .mockResolvedValueOnce(reply(status, {}, '5'))
            .mockResolvedValueOnce(reply(status, {}, '600'))
            .mockResolvedValueOnce(reply(status, {}))
            .mockResolvedValueOnce(reply(200, { data: { ok: 1 } }));
        const sleep = vi.fn(() => Promise.resolve());
        const gql = graphqlClient({ token: 't', fetch, sleep });
        await expect(gql('query { x }')).resolves.toEqual({ ok: 1 });
        // retry-after 5 s; 600 s capped at 60 s; no header: backoff 4 s on the third retry.
        expect(sleep.mock.calls.map(([ms]) => ms)).toEqual([5000, 60_000, 4000]);
    });

    test(`gives up after ${MAX_RETRIES} retries`, async () => {
        const fetch = vi.fn(() => Promise.resolve(reply(503, {})));
        const sleep = vi.fn(() => Promise.resolve());
        const gql = graphqlClient({ token: 't', fetch, sleep });
        await expect(gql('query { x }')).rejects.toThrow('HTTP 503');
        expect(fetch).toHaveBeenCalledTimes(MAX_RETRIES + 1);
    });

    test('a GraphQL RATE_LIMITED error is retried; NOT_FOUND is exposed, not retried', async () => {
        const fetch = vi
            .fn()
            .mockResolvedValueOnce(
                reply(200, { errors: [{ type: 'RATE_LIMITED', message: 'slow' }] }),
            )
            .mockResolvedValueOnce(
                reply(200, { errors: [{ type: 'NOT_FOUND', message: 'Could not resolve' }] }),
            );
        const sleep = vi.fn(() => Promise.resolve());
        const gql = graphqlClient({ token: 't', fetch, sleep });
        const error = await gql('query { x }').catch(caught => caught);
        expect(error).toBeInstanceOf(GraphqlError);
        expect(isNotFound(error)).toBe(true);
        expect(error.errors[0].type).toBe('NOT_FOUND');
        expect(sleep).toHaveBeenCalledTimes(1);
    });
});

describe('design-board workflow', () => {
    const text = readFileSync('.github/workflows/design-board.yml', 'utf8');
    const workflow = parse(text);
    const gate = parse(readFileSync('.github/workflows/design-gate.yml', 'utf8'));
    const job = workflow.jobs['design-board'];
    const gateUses = gate.jobs['design-gate'].steps.map(step => step.uses).filter(Boolean);

    test('runs on Issue and PR events, daily and by hand, with read-only GITHUB_TOKEN scopes', () => {
        expect(workflow.on.issues.types).toEqual([
            'opened',
            'edited',
            'labeled',
            'unlabeled',
            'closed',
            'reopened',
        ]);
        expect(workflow.on.pull_request_target.branches).toEqual(['master']);
        expect(workflow.on.pull_request_target.types).toEqual(
            expect.arrayContaining(['opened', 'closed', 'labeled', 'unlabeled', 'synchronize']),
        );
        expect(workflow.on.schedule).toHaveLength(1);
        expect(workflow.on.workflow_dispatch.inputs['dry-run']).toMatchObject({
            type: 'boolean',
            default: false,
        });
        expect(workflow.permissions).toEqual({ contents: 'read' });
        expect(workflow.concurrency['cancel-in-progress']).toBe(false);
        expect(job.if).toBe("github.event.pull_request.user.login != 'dependabot[bot]'");
        expect(text).not.toMatch(/github\.event\.pull_request\.head\./u);
    });

    test('runs master code with the design-gate pinned actions and no event value in a shell', () => {
        const checkout = job.steps.find(step => step.uses?.startsWith('actions/checkout@'));
        expect(checkout.with['persist-credentials']).toBe(false);
        for (const step of job.steps.filter(item => item.uses))
            expect(gateUses).toContain(step.uses);
        const runStep = job.steps.find(step => step.run);
        expect(runStep.run).toContain('node scripts/design-board.mjs');
        expect(runStep.run).not.toContain('${{');
        expect(runStep.env).toEqual({
            CHIPIN_ISSUE_WRITE_TOKEN: '${{ secrets.CHIPIN_ISSUE_WRITE_TOKEN }}',
        });
    });
});
