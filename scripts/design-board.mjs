// Design board (chipin-frontend#1108): keeps the `Design` (text) and `Design status` (single select) fields of the
// org Project #5 in step with each Issue's `Design:` line, its design labels and its linked PRs. The owner reads the
// design state of every UI Issue in the Project's "Design" view (docs/design-system/process.md#design-board).
//
// Modes: `--issue N` syncs one Issue; `--pr N` syncs the Issues of a PR (its Task identity Issue in this repository and
// its closing Issue references); `--backfill` syncs every open Issue of this repository that is in Project #5 and
// every Issue closed in the last 14 days. Without a mode flag the mode comes from the GitHub event
// (GITHUB_EVENT_NAME, GITHUB_EVENT_PATH): `issues` → that Issue, `pull_request_target` → that PR, `schedule` and
// `workflow_dispatch` → backfill (the dispatch input `dry-run` sets the dry run). `--dry-run` prints the planned
// changes and writes nothing.
//
// A field is written only when its value differs. A missing field or option name fails closed before any write. The
// token is CHIPIN_ISSUE_WRITE_TOKEN (an org PAT that writes Project #5); when it is empty the run warns and passes.
// Event runs (one Issue or one PR) are not a gate: a per-Issue error only warns. The backfill fails on any error.
// A GraphQL call is retried up to 3 times on a rate limit (403, 429) or a server error (5xx).
// The workflow is .github/workflows/design-board.yml.
import { appendFile, readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

import {
    APPROVED_LABEL,
    designLink,
    escapeCommand,
    EXEMPT_LABEL,
    parseTaskIdentity,
    uiFiles,
} from './design-gate.mjs';

export const PROJECT_OWNER = 'ChipIn-one';
export const PROJECT_NUMBER = 5;
export const LINK_FIELD = 'Design';
export const STATUS_FIELD = 'Design status';
export const STATUS = Object.freeze({
    needed: 'Needed',
    drawing: 'Drawing',
    awaiting: 'Awaiting approval',
    approved: 'Approved',
    inCode: 'In code',
    onProduction: 'On production',
    notNeeded: 'Not needed',
});
// Set by hand (the orchestrator) and kept until a computed status replaces them.
const MANUAL_STATUSES = [STATUS.needed, STATUS.drawing];
export const BACKFILL_CLOSED_DAYS = 14;
const DEFAULT_API_URL = 'https://api.github.com';
const PAGE_SIZE = 100;
// Issues synced at the same time.
export const CONCURRENCY = 4;
const MAX_PAGES = 30;
export const MAX_RETRIES = 3;
const MAX_RETRY_WAIT_S = 60;

const labelNames = labels =>
    (labels ?? []).map(label => (typeof label === 'string' ? label : label?.name));

// The Design status of one Issue. `issue` = { state: 'open'|'closed', stateReason, body, labels }; `prs` = linked
// same-repository PRs [{ state: 'open'|'closed'|'merged', labels, body, uiFiles: boolean }]; `current` = the current
// Design status or null. Only open or merged PRs count (a closed, unmerged PR is abandoned). Returns
// { skip, status, link }: `skip` means write nothing (closed as not planned, duplicate or with no reason); `status`
// null and `link` null mean the field is cleared.
export function designStatus({ issue, prs = [], current = null }) {
    const closed = issue.state === 'closed';
    if (closed && issue.stateReason !== 'completed')
        return { skip: true, status: null, link: null };
    const active = prs.filter(pr => pr.state === 'open' || pr.state === 'merged');
    // The gate also accepts a `Design:` line in the PR body.
    const link =
        designLink(issue.body) ??
        active.map(pr => designLink(pr.body)).find(value => value !== null) ??
        null;
    const labelled = name =>
        labelNames(issue.labels).includes(name) ||
        active.some(pr => labelNames(pr.labels).includes(name));
    const approved = labelled(APPROVED_LABEL);
    const exempt = labelled(EXEMPT_LABEL);
    const result = status => ({ skip: false, status, link });
    if (!link && !approved && exempt) return result(STATUS.notNeeded);
    if (link || approved) {
        if (closed) return result(STATUS.onProduction);
        if (approved && active.length > 0) return result(STATUS.inCode);
        return result(approved ? STATUS.approved : STATUS.awaiting);
    }
    if (closed) return result(null);
    // Only an open PR counts: merged legacy UI PRs from before the gate do not make an Issue Needed. Needed never
    // replaces a Drawing set by hand: the design is under way.
    if (active.some(pr => pr.state === 'open' && pr.uiFiles))
        return result(current === STATUS.drawing ? STATUS.drawing : STATUS.needed);
    // Hand-set values are kept on open Issues only.
    return result(MANUAL_STATUSES.includes(current) ? current : null);
}

// A GraphQL response with `errors`; `errors` keeps GitHub's list ({ type, message, path }) so callers can tell
// NOT_FOUND apart.
export class GraphqlError extends Error {
    constructor(errors) {
        super(`GitHub GraphQL error: ${errors.map(error => error.message).join('; ')}`);
        this.name = 'GraphqlError';
        this.errors = errors;
    }
}

export const isNotFound = error =>
    error instanceof GraphqlError && error.errors.every(item => item?.type === 'NOT_FOUND');

const sleepFor = ms =>
    new Promise(resolve => {
        setTimeout(resolve, ms);
    });

const retryable = status => status === 403 || status === 429 || status >= 500;

// Seconds to wait before retry `attempt` (0-based): the retry-after header when present, else 1, 2, 4 s; at most 60.
const retryWait = (response, attempt) => {
    const header = Number(response.headers?.get?.('retry-after'));
    const seconds = Number.isFinite(header) && header > 0 ? header : 2 ** attempt;
    return Math.min(seconds, MAX_RETRY_WAIT_S);
};

// A small GitHub GraphQL client: `(query, variables) => data`. A rate limit (403, 429, GraphQL RATE_LIMITED) or a
// 5xx is retried up to MAX_RETRIES times; any other HTTP error throws, and GraphQL errors throw a GraphqlError.
export function graphqlClient({
    token,
    fetch = globalThis.fetch,
    apiUrl = DEFAULT_API_URL,
    sleep = sleepFor,
}) {
    const url = `${apiUrl.replace(/\/+$/u, '')}/graphql`;
    return async (query, variables = {}) => {
        for (let attempt = 0; ; attempt += 1) {
            const response = await fetch(url, {
                method: 'POST',
                headers: {
                    Authorization: `Bearer ${token}`,
                    'Content-Type': 'application/json',
                    'User-Agent': 'chipin-design-board',
                },
                body: JSON.stringify({ query, variables }),
            });
            if (!response.ok) {
                if (retryable(response.status) && attempt < MAX_RETRIES) {
                    await sleep(retryWait(response, attempt) * 1000);
                    continue;
                }
                throw new Error(`GitHub GraphQL returned HTTP ${response.status}.`);
            }
            const payload = await response.json();
            if (payload.errors?.length) {
                const limited = payload.errors.some(error => error?.type === 'RATE_LIMITED');
                if (limited && attempt < MAX_RETRIES) {
                    await sleep(retryWait(response, attempt) * 1000);
                    continue;
                }
                throw new GraphqlError(payload.errors);
            }
            return payload.data;
        }
    };
}

const PROJECT_QUERY = `query($owner: String!, $number: Int!) {
  organization(login: $owner) {
    projectV2(number: $number) {
      id
      fields(first: 100) {
        nodes {
          ... on ProjectV2FieldCommon { id name dataType }
          ... on ProjectV2SingleSelectField { options { id name } }
        }
      }
    }
  }
}`;

// Project #5 with the ids of the two fields and of every Design status option, looked up by name. Throws when the
// project, a field or an option is missing.
export async function loadProject(gql) {
    const data = await gql(PROJECT_QUERY, { owner: PROJECT_OWNER, number: PROJECT_NUMBER });
    const project = data?.organization?.projectV2;
    if (!project) throw new Error(`Project ${PROJECT_OWNER}#${PROJECT_NUMBER} was not found.`);
    const fields = project.fields?.nodes ?? [];
    const field = (name, dataType) => {
        const found = fields.find(item => item?.name === name);
        if (!found) throw new Error(`Project field "${name}" is missing.`);
        if (found.dataType !== dataType)
            throw new Error(`Project field "${name}" is ${found.dataType}, not ${dataType}.`);
        return found;
    };
    const link = field(LINK_FIELD, 'TEXT');
    const status = field(STATUS_FIELD, 'SINGLE_SELECT');
    const options = new Map((status.options ?? []).map(option => [option.name, option.id]));
    for (const name of Object.values(STATUS))
        if (!options.has(name))
            throw new Error(`Project field "${STATUS_FIELD}" has no option "${name}".`);
    return { id: project.id, linkFieldId: link.id, statusFieldId: status.id, options };
}

const ISSUE_QUERY = `query($owner: String!, $repo: String!, $number: Int!) {
  repository(owner: $owner, name: $repo) {
    issue(number: $number) {
      number
      state
      stateReason
      body
      labels(first: 100) { nodes { name } }
      closedByPullRequestsReferences(first: 20, includeClosedPrs: true) {
        nodes {
          number
          state
          merged
          body
          headRepository { nameWithOwner }
          labels(first: 100) { nodes { name } }
          files(first: 100) { nodes { path } }
        }
      }
      projectItems(first: 20) {
        nodes {
          id
          project { number owner { ... on Organization { login } } }
          link: fieldValueByName(name: "${LINK_FIELD}") { ... on ProjectV2ItemFieldTextValue { text } }
          status: fieldValueByName(name: "${STATUS_FIELD}") { ... on ProjectV2ItemFieldSingleSelectValue { name } }
        }
      }
    }
  }
}`;

const isBoardItem = item =>
    item?.project?.number === PROJECT_NUMBER &&
    String(item.project.owner?.login ?? '').toLowerCase() === PROJECT_OWNER.toLowerCase();

const prState = pr => {
    if (pr.merged || pr.state === 'MERGED') return 'merged';
    return pr.state === 'OPEN' ? 'open' : 'closed';
};

const sameRepo = (name, repository) =>
    typeof name === 'string' && name.toLowerCase() === String(repository).toLowerCase();

// A GraphQL PR as designStatus input, or null for a fork head (or a deleted head repository): a fork PR's labels and
// body never move the board.
export function prFacts(pr, repository) {
    if (!pr || !sameRepo(pr.headRepository?.nameWithOwner, repository)) return null;
    return {
        number: pr.number,
        state: prState(pr),
        labels: labelNames(pr.labels?.nodes),
        body: pr.body ?? '',
        // GraphQL PR files carry `path`; uiFiles reads REST `filename`.
        uiFiles:
            uiFiles((pr.files?.nodes ?? []).map(file => ({ filename: file?.path }))).length > 0,
    };
}

// The GraphQL Issue as designStatus input, plus its Project #5 item ({ id, link, status } or null).
export function issueFacts(raw, repository) {
    const item = (raw.projectItems?.nodes ?? []).find(isBoardItem) ?? null;
    return {
        issue: {
            state: raw.state === 'OPEN' ? 'open' : 'closed',
            stateReason: raw.stateReason ? String(raw.stateReason).toLowerCase() : null,
            body: raw.body ?? '',
            labels: labelNames(raw.labels?.nodes),
        },
        prs: (raw.closedByPullRequestsReferences?.nodes ?? [])
            .map(pr => prFacts(pr, repository))
            .filter(Boolean),
        item: item && {
            id: item.id,
            link: item.link?.text || null,
            status: item.status?.name || null,
        },
    };
}

const UPDATE_MUTATION = `mutation($project: ID!, $item: ID!, $field: ID!, $value: ProjectV2FieldValue!) {
  updateProjectV2ItemFieldValue(input: { projectId: $project, itemId: $item, fieldId: $field, value: $value }) {
    projectV2Item { id }
  }
}`;
const CLEAR_MUTATION = `mutation($project: ID!, $item: ID!, $field: ID!) {
  clearProjectV2ItemFieldValue(input: { projectId: $project, itemId: $item, fieldId: $field }) {
    projectV2Item { id }
  }
}`;

// Syncs one Issue of `repository` ("owner/name"). `extraPr` is the triggering PR's facts (prFacts), added to the
// linked PRs when not listed yet: on `opened` the Development link does not exist yet. Returns
// { number, outcome, status, link, changes } where outcome is 'missing' (no such Issue: a PR number, a deleted or
// transferred Issue, a Task identity typo), 'not-in-project', 'skipped' (closed not as completed) or 'synced', and
// `changes` lists the writes (made, or planned in a dry run).
export async function syncIssue({
    gql,
    project,
    repository,
    number,
    dryRun = false,
    extraPr = null,
}) {
    const [owner, repo] = repository.split('/');
    let data;
    try {
        data = await gql(ISSUE_QUERY, { owner, repo, number });
    } catch (error) {
        if (isNotFound(error)) return { number, outcome: 'missing', changes: [] };
        throw error;
    }
    const raw = data?.repository?.issue;
    if (!raw) return { number, outcome: 'missing', changes: [] };
    const facts = issueFacts(raw, repository);
    const { issue, item } = facts;
    const prs =
        extraPr && !facts.prs.some(pr => pr.number === extraPr.number)
            ? [...facts.prs, extraPr]
            : facts.prs;
    if (!item) return { number, outcome: 'not-in-project', changes: [] };
    const decision = designStatus({ issue, prs, current: item.status });
    if (decision.skip) return { number, outcome: 'skipped', status: item.status, changes: [] };

    const changes = [];
    if ((decision.link ?? null) !== item.link)
        changes.push({ field: LINK_FIELD, from: item.link, to: decision.link });
    if (decision.status !== item.status)
        changes.push({ field: STATUS_FIELD, from: item.status, to: decision.status });
    if (!dryRun) {
        for (const change of changes) {
            const fieldId =
                change.field === LINK_FIELD ? project.linkFieldId : project.statusFieldId;
            const target = { project: project.id, item: item.id, field: fieldId };
            if (change.to === null) {
                await gql(CLEAR_MUTATION, target);
            } else {
                const value =
                    change.field === LINK_FIELD
                        ? { text: change.to }
                        : { singleSelectOptionId: project.options.get(change.to) };
                if (value.singleSelectOptionId === undefined && change.field !== LINK_FIELD)
                    throw new Error(
                        `Project field "${STATUS_FIELD}" has no option "${change.to}".`,
                    );
                await gql(UPDATE_MUTATION, { ...target, value });
            }
        }
    }
    return {
        number,
        outcome: 'synced',
        status: decision.status,
        link: decision.link,
        changes,
    };
}

const PR_QUERY = `query($owner: String!, $repo: String!, $number: Int!) {
  repository(owner: $owner, name: $repo) {
    pullRequest(number: $number) {
      number
      state
      merged
      body
      headRepository { nameWithOwner }
      labels(first: 100) { nodes { name } }
      files(first: 100) { nodes { path } }
      closingIssuesReferences(first: 20) {
        nodes { number repository { nameWithOwner } }
      }
    }
  }
}`;

// The Issues of this repository that a PR names (its Task identity and its closing references, deduplicated) and the
// PR's own facts (prFacts; null for a fork head). Returns { numbers, pr }.
export async function prIssues({ gql, repository, number }) {
    const [owner, repo] = repository.split('/');
    const data = await gql(PR_QUERY, { owner, repo, number });
    const raw = data?.repository?.pullRequest;
    if (!raw) return { numbers: [], pr: null };
    const numbers = [];
    const identity = parseTaskIdentity(raw.body);
    if (identity && sameRepo(`${identity.owner}/${identity.repo}`, repository))
        numbers.push(identity.number);
    for (const ref of raw.closingIssuesReferences?.nodes ?? [])
        if (ref && sameRepo(ref.repository?.nameWithOwner, repository)) numbers.push(ref.number);
    return { numbers: [...new Set(numbers)], pr: prFacts(raw, repository) };
}

const ISSUES_PAGE_QUERY = `query($owner: String!, $repo: String!, $states: [IssueState!], $since: DateTime, $after: String) {
  repository(owner: $owner, name: $repo) {
    issues(first: ${PAGE_SIZE}, after: $after, states: $states, filterBy: { since: $since }, orderBy: { field: CREATED_AT, direction: ASC }) {
      pageInfo { hasNextPage endCursor }
      nodes {
        number
        closedAt
        projectItems(first: 20) { nodes { project { number owner { ... on Organization { login } } } } }
      }
    }
  }
}`;

// The backfill set: open Issues of this repository in Project #5, plus Issues in it closed since `closedSince`.
export async function backfillIssues({ gql, repository, closedSince }) {
    const [owner, repo] = repository.split('/');
    const list = async (states, since) => {
        const nodes = [];
        let after = null;
        for (let page = 0; page < MAX_PAGES; page += 1) {
            const data = await gql(ISSUES_PAGE_QUERY, { owner, repo, states, since, after });
            const issues = data?.repository?.issues;
            if (!issues) throw new Error(`Repository ${repository} was not found.`);
            nodes.push(...issues.nodes.filter(Boolean));
            if (!issues.pageInfo.hasNextPage) return nodes;
            after = issues.pageInfo.endCursor;
        }
        throw new Error(`The Issue list has more than ${MAX_PAGES} pages; the backfill stops.`);
    };
    const inBoard = issue => (issue.projectItems?.nodes ?? []).some(isBoardItem);
    const open = (await list(['OPEN'], null)).filter(inBoard);
    // `since` filters by last update, a superset of the Issues closed since then.
    const closed = (await list(['CLOSED'], closedSince)).filter(
        issue => inBoard(issue) && Date.parse(issue.closedAt) >= Date.parse(closedSince),
    );
    return [...new Set([...open, ...closed].map(issue => issue.number))].sort((a, b) => a - b);
}

const positive = (value, name) => {
    const number = Number(value);
    if (!Number.isInteger(number) || number < 1)
        throw new Error(`${name} must be a positive integer.`);
    return number;
};

// The mode from CLI args, else from the GitHub event: { mode: 'issue'|'pr'|'backfill'|'none', number?, dryRun }.
export async function resolveMode({ argv, env, readEvent }) {
    const flag = name => {
        const index = argv.indexOf(name);
        return index === -1 ? undefined : argv[index + 1];
    };
    let dryRun = argv.includes('--dry-run');
    if (argv.includes('--issue'))
        return { mode: 'issue', number: positive(flag('--issue'), '--issue'), dryRun };
    if (argv.includes('--pr'))
        return { mode: 'pr', number: positive(flag('--pr'), '--pr'), dryRun };
    if (argv.includes('--backfill')) return { mode: 'backfill', dryRun };
    const name = env.GITHUB_EVENT_NAME;
    const event = env.GITHUB_EVENT_PATH ? await readEvent(env.GITHUB_EVENT_PATH) : {};
    if (name === 'issues') {
        if (event.issue?.pull_request) return { mode: 'none', dryRun };
        return { mode: 'issue', number: positive(event.issue?.number, 'issue number'), dryRun };
    }
    if (name === 'pull_request_target' || name === 'pull_request')
        return { mode: 'pr', number: positive(event.pull_request?.number, 'PR number'), dryRun };
    if (name === 'schedule' || name === 'workflow_dispatch') {
        dryRun = dryRun || String(event.inputs?.['dry-run']) === 'true';
        return { mode: 'backfill', dryRun };
    }
    throw new Error('Pass --issue N, --pr N or --backfill (or run from a supported GitHub event).');
}

// The run summary as Markdown: counts per Design status, outcomes, writes, and each change.
export function summary(results, { dryRun }) {
    const synced = results.filter(result => result.outcome === 'synced');
    const counts = new Map();
    for (const result of synced) {
        const key = result.status ?? '(none)';
        counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    const order = [...Object.values(STATUS), '(none)'];
    const outcome = name => results.filter(result => result.outcome === name).length;
    const writes = synced.reduce((total, result) => total + result.changes.length, 0);
    const lines = [
        `## Design board${dryRun ? ' (dry run)' : ''}`,
        '',
        `Issues: ${results.length} read, ${synced.length} synced, ${outcome('skipped')} skipped (closed not as completed), ${outcome('not-in-project')} not in Project #${PROJECT_NUMBER}, ${outcome('missing')} missing.`,
        `${dryRun ? 'Planned writes' : 'Writes'}: ${writes}.`,
        '',
        '| Design status | Issues |',
        '| --- | --- |',
        ...order.filter(key => counts.has(key)).map(key => `| ${key} | ${counts.get(key)} |`),
    ];
    const changed = synced.filter(result => result.changes.length > 0);
    if (changed.length > 0) {
        lines.push('', dryRun ? 'Planned changes:' : 'Changes:', '');
        for (const result of changed)
            for (const change of result.changes)
                lines.push(
                    `- #${result.number} ${change.field}: ${change.from ?? '(empty)'} → ${change.to ?? '(empty)'}`,
                );
    }
    return `${lines.join('\n')}\n`;
}

const readJson = async path => JSON.parse(await readFile(path, 'utf8'));

// Resolves the mode, reads and (unless a dry run) writes Project #5, prints the summary. Returns the exit code.
export async function main({
    argv = process.argv.slice(2),
    env = process.env,
    fetch = globalThis.fetch,
    log = text => process.stdout.write(`${text}\n`),
    now = () => new Date(),
    readEvent = readJson,
    sleep = sleepFor,
    gql: injected,
} = {}) {
    const token = env.CHIPIN_ISSUE_WRITE_TOKEN;
    if (!injected && !token) {
        log('::warning::CHIPIN_ISSUE_WRITE_TOKEN is empty; the design board is not synced.');
        return 0;
    }
    const repository = env.GITHUB_REPOSITORY || 'ChipIn-one/chipin-frontend';
    const { mode, number, dryRun } = await resolveMode({ argv, env, readEvent });
    if (mode === 'none') {
        log('The event is not about an Issue; nothing to sync.');
        return 0;
    }
    const gql =
        injected ?? graphqlClient({ token, fetch, apiUrl: env.GITHUB_API_URL || undefined, sleep });
    const project = await loadProject(gql);

    let numbers;
    let extraPr = null;
    if (mode === 'issue') numbers = [number];
    else if (mode === 'pr')
        ({ numbers, pr: extraPr } = await prIssues({ gql, repository, number }));
    else {
        const closedSince = new Date(
            now().getTime() - BACKFILL_CLOSED_DAYS * 24 * 60 * 60 * 1000,
        ).toISOString();
        numbers = await backfillIssues({ gql, repository, closedSince });
    }
    if (mode === 'pr' && numbers.length === 0)
        log(`PR #${number} names no Issue of ${repository}.`);

    // A few Issues at a time; results and logs keep the Issue order, and an error stays with its Issue.
    const outcomes = new Array(numbers.length);
    let next = 0;
    const worker = async () => {
        while (next < numbers.length) {
            const index = next;
            next += 1;
            try {
                outcomes[index] = {
                    result: await syncIssue({
                        gql,
                        project,
                        repository,
                        number: numbers[index],
                        dryRun,
                        extraPr,
                    }),
                };
            } catch (error) {
                outcomes[index] = { error };
            }
        }
    };
    await Promise.all(Array.from({ length: Math.min(CONCURRENCY, numbers.length) }, worker));

    // Event runs are not a gate: an error only warns. The backfill fails on any error.
    const gate = mode === 'backfill';
    const results = [];
    let code = 0;
    numbers.forEach((issueNumber, index) => {
        const { result, error } = outcomes[index];
        if (error !== undefined) {
            const message = error instanceof Error ? error.message : 'unknown error';
            log(`::${gate ? 'error' : 'warning'}::${escapeCommand(`#${issueNumber}: ${message}`)}`);
            if (gate) code = 1;
            return;
        }
        results.push(result);
        if (result.outcome === 'not-in-project')
            log(`#${issueNumber}: not in Project #${PROJECT_NUMBER}; nothing to sync.`);
        else if (result.outcome === 'missing')
            log(`::notice::#${issueNumber}: not an Issue of ${repository}; skipped.`);
        else if (result.outcome === 'skipped')
            log(`#${issueNumber}: closed not as completed; left as is.`);
        else
            log(
                `#${issueNumber}: ${result.status ?? '(no status)'}${result.changes.length ? ` (${result.changes.length} ${dryRun ? 'planned ' : ''}write${result.changes.length === 1 ? '' : 's'})` : ''}.`,
            );
    });
    const text = summary(results, { dryRun });
    log(text);
    if (env.GITHUB_STEP_SUMMARY) await appendFile(env.GITHUB_STEP_SUMMARY, text);
    return code;
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
    main().then(
        code => process.exit(code),
        error => {
            process.stdout.write(
                `::error::${escapeCommand(error instanceof Error ? error.message : 'The design board sync failed.')}\n`,
            );
            process.exit(1);
        },
    );
}
