// Design gate (D35, chipin-frontend#995): a PR that changes UI files needs an approved Claude Design mockup.
//
// The PR body names its Issue with one `Task identity: Owner/repo#N` line. The owner's `design-approved` label must be
// on that Issue or on the PR, and a `Design: <https link>` line pointing at the approved artifact must be in the Issue
// body or the PR body (chipin-frontend#1090). The owner's `no-design-needed` PR label exempts a change that touches UI
// files but changes nothing visible. A PR opened before this script landed on master is exempt. Any GitHub API error
// while reading fails the check (fail closed).
//
// The workflow (.github/workflows/design-gate.yml) runs on `pull_request_target`: the workflow file and this script
// both come from master and no PR code is checked out or run, so a PR cannot weaken its own gate. The PR that adds
// the gate does not run it (master has no workflow yet). On failure the gate posts or updates one sticky PR comment
// naming the missing action and turns it into a "passed" note on pass; a comment error only warns and never changes the result.
//
// `node scripts/design-gate.mjs --retrigger` is run by .github/workflows/design-gate-retrigger.yml on Issue label and
// body changes: it re-runs the latest design-gate run of every open PR whose Task identity names that Issue.
import { appendFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

export const APPROVED_LABEL = 'design-approved';
export const EXEMPT_LABEL = 'no-design-needed';
// The exemption date is the first master commit of this path: renaming the script moves that date, so do not rename
// it without hard-coding the date.
export const GATE_PATH = 'scripts/design-gate.mjs';
const DEFAULT_API_URL = 'https://api.github.com';
const PER_PAGE = 100;
const MAX_PAGES = 30;
const SHOWN_FILES = 5;
export const GATE_WORKFLOW = 'design-gate.yml';
// The sticky comment starts with this marker and the time the gate read the PR, so an older run never overwrites the
// verdict of a newer one.
const STICKY_MARKER = '<!-- design-gate:sticky';
const STICKY_AUTHOR = 'github-actions[bot]';
const WAIT_POLLS = 18;
const WAIT_MS = 10_000;

// packages/tokens/** is deliberately not UI here: code owns token values, a mockup never sets them (D17, D35).
const UI_PATTERNS = [
    /^apps\/app\/src\/.+\.(?:tsx|css)$/u,
    /\.module\.css$/u,
    /^apps\/.+\/styled\.tsx?$/u,
    /^apps\/site\/src\//u,
    /^apps\/app\/src\/i18n\/locales\//u,
    /^packages\/i18n-content\/common\//u, // shared UI copy the app and the site bundle
];
const NOT_UI_PATTERNS = [
    /\.(?:test|spec|stories)\.[^/]+$/u,
    /(?:^|\/)__tests__\//u,
    /^apps\/app\/src\/test\//u, // test support (render helpers, fixtures)
];

// True for a path whose change can alter what a user sees: app TSX and CSS, CSS Modules, legacy styled.ts files,
// site sources, locale files. Tests, test support and stories are not UI.
export function isUiFile(path) {
    if (typeof path !== 'string' || path.length === 0) return false;
    if (NOT_UI_PATTERNS.some(pattern => pattern.test(path))) return false;
    return UI_PATTERNS.some(pattern => pattern.test(path));
}

// The UI paths of a list of GitHub PR files. A rename counts when either side is UI; a removed file counts.
export function uiFiles(files) {
    const matches = [];
    for (const file of files) {
        for (const path of [file.filename, file.previous_filename]) {
            if (isUiFile(path) && !matches.includes(path)) matches.push(path);
        }
    }
    return matches;
}

const IDENTITY_LINE = /^Task identity:[ \t]*(\S+)[ \t]*\r?$/gmu;
const IDENTITY_VALUE = /^([A-Za-z0-9][A-Za-z0-9-]*)\/([A-Za-z0-9._-]+)#([1-9]\d*)$/u;

// `Task identity: Owner/repo#N` (as written by scripts/create-pr.mjs) → { owner, repo, number }; null when the
// line is missing, malformed, or appears with conflicting values.
export function parseTaskIdentity(prBody) {
    const values = new Set(
        [...String(prBody ?? '').matchAll(IDENTITY_LINE)].map(([, value]) => value),
    );
    if (values.size !== 1) return null;
    const match = IDENTITY_VALUE.exec([...values][0]);
    if (!match) return null;
    return { owner: match[1], repo: match[2], number: Number(match[3]) };
}

const DESIGN_LINE =
    /^[ \t]*Design:[ \t]*(?:<?(https:\/\/[^\s<>]+)>?|\[[^\]\n]*\]\((https:\/\/[^\s)]+)\))(?:[ \t][^\n]*)?$/mu;

// The https link of the first `Design: https://...` line of a body (Issue or PR), or null: `Design: <https://...>` and
// `Design: [text](https://...)` give the bare URL. Text after the link, separated by a space, is allowed
// (`Design: https://... (panel 3)`). A line inside a code block also counts (accepted: only the owner approves,
// through the label). The design board (scripts/design-board.mjs) uses this same Design-line parser.
export function designLink(body) {
    const match = DESIGN_LINE.exec(String(body ?? ''));
    return match ? (match[1] ?? match[2]) : null;
}

// True when a body (Issue or PR) has a `Design:` line with an https link (see designLink).
export function hasDesignLink(issueBody) {
    return designLink(issueBody) !== null;
}

const labelNames = labels =>
    (labels ?? []).map(label => (typeof label === 'string' ? label : label?.name));

// File names are PR-controlled. Inside a code span mentions and links do not render, so only a backtick or a control
// character could break out of it: those become `?`.
const listFiles = paths => {
    const shown = paths
        .slice(0, SHOWN_FILES)
        .map(path => `\`${path.replaceAll(/[`\p{Cc}]/gu, '?')}\``)
        .join(', ');
    return paths.length > SHOWN_FILES ? `${shown} and ${paths.length - SHOWN_FILES} more` : shown;
};

const EXEMPT_HINT = `If the change touches UI files but changes nothing visible, the owner adds \`${EXEMPT_LABEL}\` to this PR instead.`;
const RERUNS =
    'The check re-runs by itself when the labels or body of this PR or of its Issue change.';

// Escapes a message for a GitHub workflow command, so a file name with a newline cannot start another command.
export function escapeCommand(message) {
    return message.replaceAll('%', '%25').replaceAll('\r', '%0D').replaceAll('\n', '%0A');
}

const fail = (changed, action) => ({ ok: false, action, reason: `${changed} ${action}` });

// Decides the gate. `files` are GitHub PR file objects; `identity` is parseTaskIdentity's result; `prBody` is the PR
// body; `issue` is the GitHub Issue ({ labels, body, pull_request }), or undefined when not read yet: then the result
// is `{ needsIssue: true }` once the decision depends on it. `repository` is GITHUB_REPOSITORY; dates are ISO
// strings; `gateSince` is null until the gate is on master. A failure carries `action`: the one missing step.
export function evaluate({
    repository,
    prLabels,
    prBody,
    prCreatedAt,
    gateSince,
    files,
    identity,
    issue,
}) {
    const ui = uiFiles(files ?? []);
    if (ui.length === 0) return { ok: true, reason: 'No UI files changed; no design needed.' };
    if (gateSince == null)
        return { ok: true, reason: 'The design gate is not on master yet; the check passes.' };
    if (Date.parse(prCreatedAt) < Date.parse(gateSince))
        return {
            ok: true,
            reason: `The PR was opened before the design gate landed (${gateSince}); it is exempt.`,
        };
    const onPr = labelNames(prLabels);
    if (onPr.includes(EXEMPT_LABEL))
        return { ok: true, reason: `The owner marked this PR \`${EXEMPT_LABEL}\`.` };
    const prApproved = onPr.includes(APPROVED_LABEL);
    const prLink = hasDesignLink(prBody);
    if (prApproved && prLink)
        return {
            ok: true,
            reason: `This PR has \`${APPROVED_LABEL}\` and a \`Design:\` line.`,
        };
    const changed = `This PR changes UI files (${listFiles(ui)}), so it needs an approved design (AGENTS.md rule 21, D35).`;
    if (!identity) {
        const prRoute = prApproved
            ? ` or add a \`Design: <https link to the approved artifact>\` line to this PR body`
            : prLink
              ? ` or the owner adds \`${APPROVED_LABEL}\` to this PR`
              : '';
        return fail(
            changed,
            `Add one \`Task identity: Owner/repo#N\` line to this PR body so the Issue can be checked${prRoute}. ${EXEMPT_HINT}`,
        );
    }
    const ref = `${identity.owner}/${identity.repo}#${identity.number}`;
    if (`${identity.owner}/${identity.repo}`.toLowerCase() !== String(repository).toLowerCase())
        return fail(
            changed,
            `The Task identity ${ref} is not an Issue of ${repository}: name this repository's Issue. ${EXEMPT_HINT}`,
        );
    if (issue === undefined)
        return { ok: false, needsIssue: true, reason: `Issue ${ref} has not been read.` };
    if (issue?.pull_request)
        return fail(
            changed,
            `The Task identity ${ref} is a pull request, not an Issue: name the Issue.`,
        );
    const approved = prApproved || labelNames(issue?.labels).includes(APPROVED_LABEL);
    const linked = prLink || hasDesignLink(issue?.body);
    const addLine = `add a \`Design: <https link to the approved artifact>\` line to ${ref} or to this PR body`;
    if (!approved)
        return fail(
            changed,
            `Neither ${ref} nor this PR has \`${APPROVED_LABEL}\`: the owner reviews the Claude Design mockup and, when approved, adds \`${APPROVED_LABEL}\` to ${ref} (or to this PR)${linked ? '' : `, and someone must ${addLine}`}. ${EXEMPT_HINT}`,
        );
    if (!linked)
        return fail(
            changed,
            `\`${APPROVED_LABEL}\` is set but there is no \`Design: <https link>\` line: ${addLine}.`,
        );
    return {
        ok: true,
        reason: `${prApproved ? 'This PR' : `Issue ${ref}`} has \`${APPROVED_LABEL}\` and a \`Design:\` line is present.`,
    };
}

// The sticky comment body: the marker with the read time, then the verdict.
export function stickyBody(result, checkedAt) {
    const verdict = result.ok
        ? `### Design gate: passed\n\n${result.reason}\n`
        : `### Design gate: failed\n\n${result.reason}\n\n${RERUNS}\n`;
    return `${STICKY_MARKER} checked-at=${checkedAt} -->\n${verdict}`;
}

const withoutMarker = body => String(body ?? '').replace(/^[^\n]*\n/u, '');

// The read time recorded in a sticky comment body, or null when the body is not one.
export function stickyCheckedAt(body) {
    const match = /^<!-- design-gate:sticky checked-at=(\S+) -->/u.exec(String(body ?? ''));
    return match ? match[1] : null;
}

const isSticky = comment =>
    comment?.user?.login === STICKY_AUTHOR && stickyCheckedAt(comment.body) !== null;

const requireEnv = (env, name) => {
    const value = env[name];
    if (!value) throw new Error(`${name} is required.`);
    return value;
};

// A small GitHub REST client: JSON reads, paged lists (fail closed past MAX_PAGES) and writes.
function gitHub({ env, fetch }) {
    const token = requireEnv(env, 'GITHUB_TOKEN');
    const apiUrl = (env.GITHUB_API_URL || DEFAULT_API_URL).replace(/\/+$/u, '');
    const request = async (method, path, body) => {
        const response = await fetch(`${apiUrl}${path}`, {
            method,
            headers: {
                Accept: 'application/vnd.github+json',
                Authorization: `Bearer ${token}`,
                'X-GitHub-Api-Version': '2022-11-28',
                ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
            },
            ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        });
        if (!response.ok)
            throw new Error(`GitHub API ${method} ${path} returned HTTP ${response.status}.`);
        const text = await response.text();
        return text ? JSON.parse(text) : null;
    };
    const getJson = path => request('GET', path);
    const getPages = async path => {
        const items = [];
        for (let page = 1; page <= MAX_PAGES; page += 1) {
            const separator = path.includes('?') ? '&' : '?';
            const batch = await getJson(`${path}${separator}per_page=${PER_PAGE}&page=${page}`);
            if (!Array.isArray(batch)) throw new Error(`GitHub API ${path} did not return a list.`);
            items.push(...batch);
            if (batch.length < PER_PAGE) return items;
        }
        throw new Error(
            `GitHub API ${path} has more than ${MAX_PAGES} pages; the gate fails closed.`,
        );
    };
    return { request, getJson, getPages };
}

// The decision inputs of a PR and its Issue (null or undefined when not read).
export const fingerprint = (pr, issue) =>
    JSON.stringify([
        pr?.head?.sha ?? null,
        pr?.body ?? '',
        labelNames(pr?.labels).sort(),
        issue == null
            ? null
            : [issue.body ?? '', labelNames(issue.labels).includes(APPROVED_LABEL)],
    ]);

// Keeps one sticky comment in step with the verdict: posts or updates it on failure; on pass it turns an existing one
// into a "passed" note (kept, so its read time still orders later writes) and posts nothing when there is none.
// Racing runs: the sticky with the newest read time wins and the others are deleted; a run whose read time is older
// than that comment's, or whose decision inputs changed after it read them (`isStale`: a newer run is on its way),
// writes nothing. Accepted residual: a run that passes the guard ~100 ms before a newer passing run finds no sticky
// can still post a stale failure; closing that needs a lock.
export async function syncSticky({ api, repository, prNumber, result, checkedAt, isStale }) {
    const path = `/repos/${repository}/issues/${prNumber}/comments`;
    const stickies = (await api.getPages(path))
        .filter(isSticky)
        .sort(
            (a, b) =>
                Date.parse(stickyCheckedAt(b.body)) - Date.parse(stickyCheckedAt(a.body)) ||
                b.id - a.id,
        );
    const [newest, ...extra] = stickies;
    if (!newest && result.ok) return 'none';
    if (newest && Date.parse(stickyCheckedAt(newest.body)) > Date.parse(checkedAt)) return 'newer';
    if (await isStale()) return 'stale';
    for (const comment of extra)
        await api.request('DELETE', `/repos/${repository}/issues/comments/${comment.id}`);
    const body = stickyBody(result, checkedAt);
    if (!newest) {
        await api.request('POST', path, { body });
        return 'created';
    }
    if (withoutMarker(newest.body) === withoutMarker(body)) return 'unchanged';
    await api.request('PATCH', `/repos/${repository}/issues/comments/${newest.id}`, { body });
    return 'updated';
}

// Reads the PR, its files, the gate's first master commit and the Issue, then evaluates, syncs the sticky comment
// and returns the exit code.
export async function run({
    env = process.env,
    fetch = globalThis.fetch,
    log = text => process.stdout.write(`${text}\n`),
    now = () => new Date(),
} = {}) {
    const repository = requireEnv(env, 'GITHUB_REPOSITORY');
    const prNumber = requireEnv(env, 'PR_NUMBER');
    const api = gitHub({ env, fetch });
    const checkedAt = now().toISOString();

    const pr = await api.getJson(`/repos/${repository}/pulls/${prNumber}`);
    const files = await api.getPages(`/repos/${repository}/pulls/${prNumber}/files`);
    // Commits are listed newest first, so the last one is the commit that added the gate to master.
    const gateCommits = await api.getPages(
        `/repos/${repository}/commits?sha=master&path=${encodeURIComponent(GATE_PATH)}`,
    );
    const gateSince = gateCommits.at(-1)?.commit?.committer?.date ?? null;
    const identity = parseTaskIdentity(pr.body);
    const facts = {
        repository,
        prLabels: pr.labels,
        prBody: pr.body,
        prCreatedAt: pr.created_at,
        gateSince,
        files,
        identity,
    };
    // The Issue is read only when the decision depends on it, so an exempt PR never fails on that request.
    let result = evaluate(facts);
    let issue;
    const issuePath = identity
        ? `/repos/${identity.owner}/${identity.repo}/issues/${identity.number}`
        : null;
    if (result.needsIssue) {
        issue = (await api.getJson(issuePath)) ?? null;
        result = evaluate({ ...facts, issue });
    }
    // Stale only when an input of the decision changed: each such change (push, PR label or body, Issue body or
    // `design-approved`) starts a newer run, so skipping this write is safe. Comments, title edits and other labels
    // change `updated_at` but start no run, so they are not compared.
    const read = fingerprint(pr, issue);
    const isStale = async () => {
        const freshPr = await api.getJson(`/repos/${repository}/pulls/${prNumber}`);
        const freshIssue = issue == null ? issue : await api.getJson(issuePath);
        return fingerprint(freshPr, freshIssue) !== read;
    };
    log(result.ok ? result.reason : `::error::${escapeCommand(result.reason)}`);
    if (env.GITHUB_STEP_SUMMARY) {
        await appendFile(
            env.GITHUB_STEP_SUMMARY,
            `## Design gate: ${result.ok ? 'passed' : 'failed'}\n\n${result.reason}\n`,
        );
    }
    try {
        const sticky = await syncSticky({
            api,
            repository,
            prNumber,
            result,
            checkedAt,
            isStale,
        });
        log(`Sticky comment: ${sticky}.`);
    } catch (error) {
        const message = error instanceof Error ? error.message : 'unknown error';
        log(`::warning::${escapeCommand(`The sticky comment was not updated: ${message}`)}`);
    }
    return result.ok ? 0 : 1;
}

const sleepFor = ms =>
    new Promise(resolve => {
        setTimeout(resolve, ms);
    });

// Issue event (labeled, unlabeled, edited): re-runs the latest design-gate run of every open PR into master whose
// Task identity names this Issue. A run still in progress is awaited first (a run cannot be re-run while it runs).
// Returns the exit code; a GitHub API error throws.
export async function retrigger({
    env = process.env,
    fetch = globalThis.fetch,
    log = text => process.stdout.write(`${text}\n`),
    sleep = sleepFor,
} = {}) {
    const repository = requireEnv(env, 'GITHUB_REPOSITORY');
    const issueNumber = Number(requireEnv(env, 'ISSUE_NUMBER'));
    if (!Number.isInteger(issueNumber) || issueNumber < 1)
        throw new Error('ISSUE_NUMBER must be a positive integer.');
    const api = gitHub({ env, fetch });
    const pulls = await api.getPages(`/repos/${repository}/pulls?state=open&base=master`);
    const named = pulls.filter(pull => {
        const identity = parseTaskIdentity(pull.body);
        return (
            identity !== null &&
            identity.number === issueNumber &&
            `${identity.owner}/${identity.repo}`.toLowerCase() === repository.toLowerCase()
        );
    });
    if (named.length === 0) log(`No open PR names ${repository}#${issueNumber}.`);
    let code = 0;
    for (const pull of named) {
        try {
            code = Math.max(code, await retriggerPull({ api, repository, pull, log, sleep }));
        } catch (error) {
            const message = error instanceof Error ? error.message : 'unknown error';
            log(`::error::${escapeCommand(`PR #${pull.number}: ${message}`)}`);
            code = 1;
        }
    }
    return code;
}

// Waits for the latest design-gate run of one PR head to finish, then re-runs it. Returns the exit code.
async function retriggerPull({ api, repository, pull, log, sleep }) {
    const runs = await api.getJson(
        `/repos/${repository}/actions/workflows/${GATE_WORKFLOW}/runs?event=pull_request_target&head_sha=${encodeURIComponent(pull.head.sha)}&per_page=1`,
    );
    let latest = runs?.workflow_runs?.[0];
    if (!latest) {
        log(
            `PR #${pull.number}: no design-gate run for ${pull.head.sha}; push a commit to start one.`,
        );
        return 0;
    }
    for (let poll = 0; latest.status !== 'completed' && poll < WAIT_POLLS; poll += 1) {
        await sleep(WAIT_MS);
        latest = await api.getJson(`/repos/${repository}/actions/runs/${latest.id}`);
    }
    if (latest.status !== 'completed') {
        log(
            `::error::PR #${pull.number}: design-gate run ${latest.id} did not finish; re-run it by hand.`,
        );
        return 1;
    }
    await api.request('POST', `/repos/${repository}/actions/runs/${latest.id}/rerun`);
    log(`PR #${pull.number}: re-ran design-gate run ${latest.id}.`);
    return 0;
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
    (process.argv.includes('--retrigger') ? retrigger() : run()).then(
        code => process.exit(code),
        error => {
            process.stdout.write(
                `::error::${escapeCommand(error instanceof Error ? error.message : 'The design gate failed.')}\n`,
            );
            process.exit(1);
        },
    );
}
