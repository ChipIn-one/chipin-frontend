import {
    APP_PREVIEW_HOST,
    isAppEnvironment,
    WORKERS_PREVIEW_ENVIRONMENTS,
} from '../deployment-environments.mjs';
import { WORKERS, WORKERS_DEV_SUBDOMAIN } from '../workers-artifact.mjs';
import { impactChecks, smokeChecks, touchesSmokePath } from './impact-rules.mjs';
import { buildAffectingFiles, isUiAffecting, uiAffectingFiles } from './ui-paths.mjs';

export const REPOSITORY = 'ChipIn-one/chipin-frontend';
const FULL_SHA = /^[0-9a-f]{40}$/;
const QA_MARKER =
    /<!-- chipin-release-qa:v1 repo=ChipIn-one\/chipin-frontend sha=([0-9a-f]{40}) deployment=([1-9]\d*) -->/g;
const RESULT_LINE = /^qa\s+(pass|fail|blocked)$/i;
// Leading Markdown decoration a tester may type before a result, such as ** or >.
const LEADING_MARKUP = /^[\s*_#>`~-]+/;
export const SLACK_USER_ID = /^U[A-Z0-9]{8,}$/;
export const RELEASE_OWNER = 'syllik';
// Russian tester guide on master, linked from every new QA Issue and the #fe-releases handoff.
export const TESTER_GUIDE_URL = `https://github.com/${REPOSITORY}/blob/master/docs/qa/README.md`;

// Release browser matrix (docs/e2e-tests.md#release-browser-matrix). An id is the Playwright project
// name and the matrix leg of prepare-release-qa.yml; a label is fixed text for the Issue and Slack.
export const MATRIX_PROFILES = Object.freeze([
    { id: 'chromium', label: 'Desktop Chromium' },
    { id: 'firefox', label: 'Desktop Firefox' },
    { id: 'webkit', label: 'Desktop WebKit' },
    { id: 'pixel', label: 'Pixel 7 (Chromium)' },
    { id: 'iphone', label: 'iPhone 15 (WebKit)' },
]);
const MATRIX_RESULT_KEYS = ['failed', 'flaky', 'passed', 'profile', 'skipped', 'status', 'version'];
// `unsupported`: the candidate's Playwright config predates the five-profile matrix (it has only the
// old `chromium` project), so no profile ran on it, Chromium included.
const MATRIX_RESULT_STATUSES = new Set(['passed', 'failed', 'error', 'unsupported']);
const MATRIX_COUNTS = ['passed', 'failed', 'flaky', 'skipped'];
const MAX_MATRIX_COUNT = 10000;

// One leg's result file. The e2e job that writes it runs the candidate's install scripts and test
// code, so the file is untrusted: anything but this exact shape is no result.
export function parseMatrixResult(text, profileId) {
    let value;
    try {
        value = JSON.parse(text);
    } catch {
        return null;
    }
    if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
    if (Object.keys(value).sort().join() !== MATRIX_RESULT_KEYS.join()) return null;
    if (
        value.version !== 1 ||
        value.profile !== profileId ||
        !MATRIX_RESULT_STATUSES.has(value.status)
    )
        return null;
    const counts = {};
    for (const key of MATRIX_COUNTS) {
        const count = value[key];
        if (!Number.isSafeInteger(count) || count < 0 || count > MAX_MATRIX_COUNT) return null;
        counts[key] = count;
    }
    return { status: value.status, ...counts };
}

export function matrixRunUrl(runId) {
    if (!Number.isSafeInteger(runId) || runId <= 0)
        throw new Error('GITHUB_RUN_ID must be a positive integer for the browser matrix.');
    return `https://github.com/${REPOSITORY}/actions/runs/${runId}`;
}

// A profile passed only when its job concluded `success` (read from the GitHub API, trusted) and its
// result file reports passed tests and no failure. A failure in either is `failed`; a candidate
// whose Playwright config predates the five-profile matrix is `predates` (every profile); no valid result, or an unverified pass, is `not_run`.
export function summarizeMatrix({ results = {}, conclusions = {}, runId }) {
    const runUrl = matrixRunUrl(runId);
    const profiles = MATRIX_PROFILES.map(({ id, label }) => {
        const result = results[id] ?? null;
        const conclusion = conclusions[id] ?? null;
        let status = 'not_run';
        if (result?.status === 'unsupported') status = 'predates';
        else if (result && result.status !== 'error') {
            if (result.status === 'failed' || result.failed > 0 || conclusion === 'failure')
                status = 'failed';
            else if (conclusion === 'success' && result.passed > 0) status = 'passed';
        }
        const counts = result
            ? {
                  passed: result.passed,
                  failed: result.failed,
                  flaky: result.flaky,
                  skipped: result.skipped,
              }
            : null;
        return { id, label, status, counts };
    });
    return {
        runUrl,
        profiles,
        passed: profiles.every(profile => profile.status === 'passed'),
    };
}

const MATRIX_STATUS_TEXT = {
    passed: 'passed',
    failed: '**failed**',
    not_run: '**no result**',
    predates: '**not in this candidate**',
};

function matrixProblems(matrix) {
    const named = status =>
        matrix.profiles.filter(profile => profile.status === status).map(profile => profile.label);
    return { failed: named('failed'), missing: named('not_run'), predates: named('predates') };
}

// The first block of a QA Issue (and of a same-SHA retry comment): the verdict before any detail.
export function renderMatrixBanner(matrix) {
    const run = `[run](${matrix.runUrl})`;
    if (matrix.passed)
        return `> [!NOTE]\n> The automated browser matrix passed on all ${matrix.profiles.length} profiles (${run}). The SMOKE-SHORT checks it covers are marked as automated.`;
    const { failed, missing, predates } = matrixProblems(matrix);
    const parts = [
        failed.length ? `Failed: ${failed.join(', ')}.` : '',
        missing.length ? `No result: ${missing.join(', ')}.` : '',
        predates.length
            ? `The candidate predates the browser matrix (its Playwright config has no five-profile matrix): ${predates.join(', ')}.`
            : '',
    ].filter(Boolean);
    return `> [!CAUTION]\n> **The automated browser matrix did not pass.** ${parts.join(' ')} See the ${run}.\n> The SMOKE-SHORT checks it covers stay in the manual list.`;
}

export function renderMatrixTable(matrix) {
    const rows = matrix.profiles.map(profile => {
        const counts = profile.counts
            ? MATRIX_COUNTS.map(key => profile.counts[key]).join(' | ')
            : '- | - | - | -';
        return `| ${profile.label} | ${MATRIX_STATUS_TEXT[profile.status]} | ${counts} |`;
    });
    return [
        `### Automated browser matrix`,
        `Playwright smoke and money flows against the immutable Preview URL ([run](${matrix.runUrl})).`,
        '',
        '| Profile | Result | Passed | Failed | Flaky | Skipped |',
        '| --- | --- | --- | --- | --- | --- |',
        ...rows,
    ].join('\n');
}

// The Slack line about the matrix, built from fixed labels and the validated run URL only.
export function formatMatrixLine(matrix) {
    const run = slackLink(matrix.runUrl, 'Run');
    if (matrix.passed)
        return `Автотесты в браузерах прошли на всех ${matrix.profiles.length} профилях — ${run}`;
    const { failed, missing, predates } = matrixProblems(matrix);
    const parts = [
        failed.length ? `упали: ${failed.join(', ')}` : '',
        missing.length ? `без результата: ${missing.join(', ')}` : '',
        predates.length ? `кандидат старше этих профилей: ${predates.join(', ')}` : '',
    ].filter(Boolean);
    return `Автотесты в браузерах НЕ прошли (${parts.join('; ')}) — ${run}`;
}

export function assertFullSha(value, label = 'SHA') {
    if (!FULL_SHA.test(value ?? ''))
        throw new Error(`${label} must be a full lowercase 40-character SHA.`);
    return value;
}

// Candidate SHAs of every `chipin-release-qa:v1` marker in a QA Issue body; a QA Issue has exactly one.
export function qaMarkerShas(body) {
    return [...(typeof body === 'string' ? body : '').matchAll(QA_MARKER)].map(match => match[1]);
}

export function isOwnerLogin(login) {
    return typeof login === 'string' && login.toLowerCase() === RELEASE_OWNER;
}

// The owner is the QA only when he is the sole assignee; otherwise the QA is every non-owner assignee.
export function currentQaLogins(assignees) {
    const logins = (assignees ?? [])
        .map(user => user?.login)
        .filter(login => typeof login === 'string');
    if (logins.length === 1 && isOwnerLogin(logins[0])) return [logins[0]];
    return logins.filter(login => !isOwnerLogin(login));
}

export function commitUrl(sha) {
    return `https://github.com/${REPOSITORY}/commit/${assertFullSha(sha)}`;
}

const escapeSlack = value => value.replace(/&/g, '&amp;');

// Slack mrkdwn link <url|text>. Values are validated fields; anything that could break the link is rejected.
export function slackLink(url, text) {
    if (
        typeof url !== 'string' ||
        !/^https:\/\/[^\s<>|]+$/.test(url) ||
        typeof text !== 'string' ||
        !text ||
        /[<>|\n]/.test(text)
    ) {
        throw new Error('Slack link value contains characters that cannot be linked safely.');
    }
    return `<${escapeSlack(url)}|${escapeSlack(text)}>`;
}

export function slackCommitLink(sha) {
    return slackLink(commitUrl(sha), sha.slice(0, 7));
}

export function slackIssueLink(issueUrl, issueNumber) {
    if (!Number.isInteger(issueNumber) || issueNumber <= 0)
        throw new Error('QA Issue number is required for a Slack link.');
    return slackLink(issueUrl, `QA Issue #${issueNumber}`);
}

const GITHUB_LOGIN = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$/;

function slackLogin(login) {
    if (typeof login !== 'string' || !GITHUB_LOGIN.test(login))
        throw new Error('QA login is not a valid GitHub login.');
    return login;
}

export function assertConfiguration(env, qaLogin) {
    for (const key of ['CHIPIN_DEV_READ_TOKEN', 'CHIPIN_ISSUE_WRITE_TOKEN', 'SLACK_USER_MAP']) {
        if (!env[key]) throw new Error(`${key} is required before a QA handoff.`);
    }
    // The webhook is not read here: the Slack step of the workflow posts the handoff (shared org action).
    let map;
    try {
        map = JSON.parse(env.SLACK_USER_MAP);
    } catch {
        throw new Error('SLACK_USER_MAP must be JSON.');
    }
    // The owner as QA dispatched the run himself; his handoff mentions nobody.
    if (isOwnerLogin(qaLogin)) return { slackId: null };
    const slackId = map?.[qaLogin];
    if (typeof slackId !== 'string' || !SLACK_USER_ID.test(slackId)) {
        throw new Error(`SLACK_USER_MAP must map ${qaLogin} to an explicit Slack user ID.`);
    }
    return { slackId };
}

// The release candidate's preview (docs/architecture/workers-release-flow.md §5.2): our Deployment
// `Workers Preview – chipin-app` of the exact SHA, written by .github/workflows/workers-preview-deploy.yml. It is a
// hint: its version id must be a UUID on chipin-app-preview and its success URL the immutable version preview URL of
// that id (`https://<version8>-chipin-app-preview.<sub>.workers.dev`); prepare-release-qa.yml verifies the version
// on Cloudflare before it pins it. GitHub marks an older Deployment of the environment `inactive` when a newer one
// succeeds; its version URL still serves, so `inactive` after a `success` counts.
export const PREVIEW_WORKER = WORKERS.app.preview;
export const PREVIEW_ENVIRONMENT = WORKERS_PREVIEW_ENVIRONMENTS.app;
export const PREVIEW_VERSION_ORIGIN = new RegExp(
    `^https://([0-9a-f]{8})-${PREVIEW_WORKER}\\.${WORKERS_DEV_SUBDOMAIN}\\.workers\\.dev$`,
);
/** The fixed preview host the candidate is pinned on for manual QA (§5.3). */
export const PIN_ORIGIN = `https://${APP_PREVIEW_HOST}`;
const VERSION_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const ACTIONS_BOT = 'github-actions[bot]';

export function assertVersionId(value, name = 'Version id') {
    if (typeof value !== 'string' || !VERSION_ID.test(value))
        throw new Error(`${name} must be a lowercase UUID.`);
    return value;
}

// `statuses` newest first, as GitHub lists them.
export function validatePreviewDeployment(deployment, statuses, expectedSha = null) {
    if (
        !Number.isInteger(deployment?.id) ||
        deployment.id <= 0 ||
        deployment.environment !== PREVIEW_ENVIRONMENT ||
        deployment.creator?.login !== ACTIONS_BOT
    ) {
        throw new Error(`A ${PREVIEW_ENVIRONMENT} Deployment by ${ACTIONS_BOT} is required.`);
    }
    const sha = assertFullSha(deployment.sha, 'Deployment SHA');
    if (expectedSha && sha !== assertFullSha(expectedSha))
        throw new Error('Deployment SHA does not match the selected candidate SHA.');
    if (deployment.ref !== sha) throw new Error('Deployment ref is not the exact SHA.');
    const versionId = deployment.payload?.version_id;
    if (deployment.payload?.worker !== PREVIEW_WORKER || !VERSION_ID.test(String(versionId)))
        throw new Error(`Deployment payload must name a ${PREVIEW_WORKER} version.`);
    const list = Array.isArray(statuses) ? statuses : [];
    const latest = list[0]?.state;
    const success =
        latest === 'success' || latest === 'inactive'
            ? list.find(status => status?.state === 'success')
            : undefined;
    if (!success) throw new Error('Preview deployment latest status must be success.');
    const match = PREVIEW_VERSION_ORIGIN.exec(
        String(success.environment_url ?? '').replace(/\/$/, ''),
    );
    if (!match || match[1] !== versionId.slice(0, 8))
        throw new Error(
            'Deployment URL must be the immutable version preview URL of its version, not an alias.',
        );
    return {
        id: deployment.id,
        sha,
        url: match[0],
        versionId,
        source: typeof deployment.payload?.source === 'string' ? deployment.payload.source : '',
        statusId: success.id ?? null,
    };
}

// The line of the QA Issue that names the build pinned on app-preview.chipin.one; release-qa-close.mjs re-checks
// it against the `Preview pin` Deployment at the end of the round.
export function pinLine(sha, versionId) {
    assertFullSha(sha, 'Pinned SHA');
    assertVersionId(versionId, 'Pinned version id');
    return `- Pinned on ${PIN_ORIGIN}: ${sha} (version ${versionId}); test there, after checking that the build label in Settings ends with -dev-${sha.slice(0, 7)}`;
}

const PIN_LINE =
    /^- Pinned on https:\/\/app-preview\.chipin\.one: ([0-9a-f]{40}) \(version ([0-9a-f-]{36})\)/gm;

// The pinned build ({ sha, versionId }) a QA Issue names, or null for an Issue without a pin (prepared before the
// Workers previews).
export function pinnedBuildOf(body) {
    const pins = [...String(body ?? '').matchAll(PIN_LINE)];
    if (pins.length > 1) throw new Error('The QA Issue names more than one pinned SHA.');
    if (!pins.length) return null;
    const [, sha, versionId] = pins[0];
    assertVersionId(versionId, 'Pinned version id');
    return { sha, versionId };
}

// The pinned SHA a QA Issue names, or null for an Issue without a pin.
export function pinnedShaOf(body) {
    return pinnedBuildOf(body)?.sha ?? null;
}

// `kind` is `Production` or `Preview`; the deployment's environment must be one of the app's names for it
// (scripts/deployment-environments.mjs), never the site project's. Release QA reads only the Vercel Production
// baseline through it until the cut-over (the candidate is a Workers preview, `validatePreviewDeployment`).
export function validateDeployment(deployment, status, kind, expectedSha = null) {
    if (
        !Number.isInteger(deployment?.id) ||
        deployment.id <= 0 ||
        !isAppEnvironment(kind, deployment.environment) ||
        deployment.creator?.login !== 'vercel[bot]'
    ) {
        throw new Error(`A trusted vercel[bot] ${kind} deployment is required.`);
    }
    const sha = assertFullSha(deployment.sha, 'Deployment SHA');
    if (expectedSha && sha !== assertFullSha(expectedSha))
        throw new Error('Deployment SHA does not match the selected candidate SHA.');
    if (deployment.ref !== sha && deployment.ref !== 'master')
        throw new Error('Deployment ref is not master or the exact SHA.');
    if (status?.state !== 'success')
        throw new Error(`${kind} deployment latest status must be success.`);
    const rawUrl = status.environment_url;
    let url;
    try {
        url = new URL(rawUrl);
    } catch {
        throw new Error('Deployment has no valid immutable public URL.');
    }
    const previewSlug = /^chipin-frontend-([a-z0-9]+)-sylliks-projects\.vercel\.app$/.exec(
        url.hostname,
    )?.[1];
    const isPreviewBuild = Boolean(previewSlug) && previewSlug !== 'master';
    if (
        url.protocol !== 'https:' ||
        url.username ||
        url.password ||
        url.pathname !== '/' ||
        url.search ||
        url.hash ||
        (kind === 'Preview' && !isPreviewBuild) ||
        (kind === 'Production' && url.hostname !== 'chipin.one' && !isPreviewBuild)
    ) {
        throw new Error(
            'Deployment URL must be an immutable Vercel build URL, not a moving alias.',
        );
    }
    return {
        id: deployment.id,
        sha,
        url: url.href.replace(/\/$/, ''),
        statusId: status.id ?? null,
    };
}

function latestEvidence(values, label) {
    if (values.length === 0) return null;
    let latest = values[0];
    for (const value of values.slice(1)) {
        if (!Number.isInteger(value.id) || !Number.isInteger(latest.id) || value.id === latest.id) {
            throw new Error(`Required context ${label} has ambiguous duplicate evidence.`);
        }
        if (value.id > latest.id) latest = value;
    }
    return latest;
}

export function verifyCi(rule, checks, runs, sha, statuses = []) {
    assertFullSha(sha);
    const required = rule?.required_status_checks;
    if (!Array.isArray(required) || required.length === 0)
        throw new Error('Active master ruleset has no readable required-check policy.');
    const checkRule = required.find(item => item.context === 'frontend-ci');
    if (!checkRule || !Number.isInteger(checkRule.integration_id))
        throw new Error('Active policy does not require trusted frontend-ci.');
    for (const entry of required) {
        if (
            !entry?.context ||
            (entry.integration_id != null && !Number.isInteger(entry.integration_id))
        ) {
            throw new Error(
                'Active required-check policy contains unreadable context/integration.',
            );
        }
        const contextChecks = checks.filter(
            item => item.name === entry.context && item.head_sha === sha,
        );
        const latestCheck = latestEvidence(contextChecks, entry.context);
        const latestStatus =
            entry.integration_id == null
                ? latestEvidence(
                      statuses.filter(item => item.context === entry.context && item.sha === sha),
                      entry.context,
                  )
                : null;
        if (latestCheck && latestStatus)
            throw new Error(
                `Required context ${entry.context} has ambiguous Check and commit-status producers.`,
            );
        if (latestCheck) {
            if (
                latestCheck.status !== 'completed' ||
                latestCheck.conclusion !== 'success' ||
                (entry.integration_id != null && latestCheck.app?.id !== entry.integration_id) ||
                (entry.context === 'frontend-ci' && latestCheck.app?.slug !== 'github-actions')
            ) {
                throw new Error(
                    `Required context ${entry.context} is not successful at exact SHA from the required producer.`,
                );
            }
            continue;
        }
        if (!latestStatus || latestStatus.state !== 'success') {
            throw new Error(
                `Required context ${entry.context} has no current successful exact SHA evidence.`,
            );
        }
    }
    const run = latestEvidence(masterPushRuns(runs, sha), 'frontend-ci workflow');
    if (!run || run.status !== 'completed' || run.conclusion !== 'success') {
        throw new Error(
            'No current successful master push frontend-ci workflow run for exact SHA.',
        );
    }
    return true;
}

function masterPushRuns(runs, sha) {
    return runs.filter(
        item =>
            item.head_sha === sha &&
            item.head_branch === 'master' &&
            item.path === '.github/workflows/frontend-ci.yml' &&
            item.event === 'push',
    );
}

// Cheap candidate filter for zero-input resolution; verifyCi stays the full trust check.
export function hasGreenFrontendCiRun(runs, sha) {
    let latest = null;
    for (const run of masterPushRuns(runs, sha)) {
        if (!latest || (Number.isInteger(run.id) && run.id > latest.id)) latest = run;
    }
    return Boolean(latest) && latest.status === 'completed' && latest.conclusion === 'success';
}

function qaSteps(body, issueNumber) {
    const checks = [];
    for (const line of (body ?? '').split('\n')) {
        const qaNote = /^\s*-\s*\[[ xX]\]\s*QA:\s*(.+?)\s*=>\s*(.+?)\s*$/.exec(line);
        const criterion =
            /^\s*-\s*\[[ xX]\]\s*(?:Given .+?,\s*)?When\s+(.+?),\s*then\s+(.+?)\s*$/i.exec(line);
        const match = qaNote ?? criterion;
        if (match) checks.push({ issue: issueNumber, step: match[1], expected: match[2] });
    }
    return checks;
}

const MAX_PR_STEPS = 20;
const MAX_TEXT_LENGTH = 300;
// GitHub rejects Issue bodies above 65,536 characters; PR steps share this budget across the release.
const MAX_PR_TEXT_TOTAL = 40000;
const QA_HEADING = /^QA(?:\s*\([^)]*\))?$/i;
const NO_STEP = /^(?:none|n\/a|no qa(?: needed)?)(?:\s*[.!]?|\s*(?:[(—–,:;-]|=>).*)$/i;
const THEMATIC_BREAK = /^\s*(?:[-*_]\s*){3,}$/;
const LIST_ITEM = /^(\s*)(?:[-*+]|\d+[.)])\s+(.*)$/;

// PR bodies and titles are free text that reaches the QA Issue: drop anything that could fake the QA
// marker or render HTML, break @mentions and #references so a release round never notifies anyone or
// adds cross-references, and cut by code point so an emoji is never split.
function safeText(value) {
    const text = String(value ?? '')
        .replace(/[<>]/g, '')
        .replace(/@(?=[A-Za-z0-9])/g, '@\u200b')
        .replace(/#(?=\d)/g, '#\u200b')
        .replace(/\s+/g, ' ')
        .trim();
    return Array.from(text).slice(0, MAX_TEXT_LENGTH).join('').trim();
}

// The text of a step item without its checkbox and `QA:` prefix; empty for an unfilled `- [ ]`.
function itemText(text) {
    return text
        .replace(/^\[[ xX]\](?:\s+|$)/, '')
        .replace(/^QA:\s*/i, '')
        .trim();
}

function toStep(text) {
    const at = text.indexOf('=>');
    const step = safeText(at < 0 ? text : text.slice(0, at));
    const expected = at < 0 ? '' : safeText(text.slice(at + 2));
    return expected ? { step, expected } : { step };
}

// Steps from a merged PR body: every list item of a `## QA` / `## QA (owner)` section, plus any
// `- [ ] QA:` line elsewhere. `step => expected` splits; a plain item is a step with no expected result.
// Nested items and continuation lines join their parent step; code blocks and HTML comments are skipped.
export function prQaSteps(body) {
    const items = [];
    let inSection = false;
    let fence = null;
    let comment = false;
    let parent = null;
    for (const raw of (body ?? '').split('\n')) {
        const line = raw.replace(/\r$/, '');
        if (fence) {
            const close = /^\s*(`{3,}|~{3,})\s*$/.exec(line)?.[1];
            if (close && close[0] === fence[0] && close.length >= fence.length) fence = null;
            continue;
        }
        if (comment) {
            if (line.includes('-->')) comment = false;
            continue;
        }
        // Any indent: a fence nested in a list item sits at 4+ spaces.
        // A backtick fence's info string has no backticks; otherwise it is an inline code span.
        const open = /^\s*(`{3,}(?=[^`]*$)|~{3,})/.exec(line)?.[1];
        if (open) {
            fence = open;
            parent = null;
            continue;
        }
        if (/^\s*<!--/.test(line)) {
            comment = !line.includes('-->');
            continue;
        }
        const heading = /^\s{0,3}(#{1,6})\s+(.*?)\s*#*\s*$/.exec(line);
        if (heading) {
            if (heading[1].length <= 2) inSection = QA_HEADING.test(heading[2]);
            parent = null;
            continue;
        }
        if (!line.trim() || THEMATIC_BREAK.test(line)) {
            parent = null;
            continue;
        }
        const listed = LIST_ITEM.exec(line);
        if (inSection) {
            if (listed && (!parent || listed[1].length <= parent.indent)) {
                parent = { indent: listed[1].length, text: itemText(listed[2]) };
                items.push(parent);
            } else if (parent) {
                // A nested item or an indented continuation line belongs to its parent step.
                const extra = itemText(listed ? listed[2] : line.trim());
                if (extra) parent.text = parent.text ? `${parent.text}; ${extra}` : extra;
            }
            continue;
        }
        const qaLine = /^\s*-\s*\[[ xX]\]\s*QA:\s*(.+?)\s*$/.exec(line);
        if (qaLine) items.push({ text: qaLine[1] });
    }
    const steps = [];
    const seen = new Set();
    for (const { text } of items) {
        if (!text || NO_STEP.test(text)) continue;
        const item = toStep(text);
        const key = `${item.step}=>${item.expected ?? ''}`;
        if (!item.step || seen.has(key)) continue;
        seen.add(key);
        steps.push(item);
        if (steps.length === MAX_PR_STEPS) break;
    }
    return steps;
}

function issueUrl(issue) {
    return issue.html_url ?? `https://github.com/${REPOSITORY}/issues/${issue.number}`;
}

// The Production-to-candidate compare decides whether manual QA is needed at all: only UI-affecting
// paths (scripts/release-qa/ui-paths.mjs) do. Work without one canonical Issue link blocks only when
// it touches those paths. QA steps come from the Issue and the bodies of its UI PRs in the compare; an
// included UI Issue where neither has any gets a check-against-Acceptance line.
export function buildChecklist({
    files,
    commits,
    pulls,
    issues,
    commitFiles = {},
    buildChanges = [],
}) {
    if (
        !Array.isArray(files) ||
        files.length === 0 ||
        !Array.isArray(commits) ||
        commits.length === 0
    ) {
        throw new Error('Complete compare files and commits are required.');
    }
    const byIssue = new Map(issues.map(issue => [issue.number, issue]));
    const included = new Map();
    const noQa = [];
    const seenCommits = new Set();
    for (const pull of pulls) {
        if (!Number.isInteger(pull.number) || !Array.isArray(pull.issues))
            throw new Error('PR evidence is unreadable.');
        if (!Array.isArray(pull.files)) throw new Error(`PR #${pull.number} files are unreadable.`);
        const pullCommits = pull.commits ?? [];
        for (const commit of pullCommits) seenCommits.add(commit);
        const touchesUi = pull.files.some(isUiAffecting);
        if (pull.issues.length !== 1) {
            if (touchesUi)
                throw new Error(
                    `PR #${pull.number} touches UI-affecting paths without one canonical Issue link.`,
                );
            noQa.push({ pull: pull.number, commits: [...pullCommits] });
            continue;
        }
        const issueNumber = pull.issues[0];
        if (!byIssue.has(issueNumber))
            throw new Error(`Canonical Issue #${issueNumber} is unreadable.`);
        const linked = included.get(issueNumber) ?? {
            pulls: new Set(),
            needsManualQa: false,
            uiPulls: [],
            paths: new Set(),
        };
        linked.pulls.add(pull.number);
        if (touchesUi) {
            linked.needsManualQa = true;
            linked.uiPulls.push(pull);
        }
        for (const path of pull.files) linked.paths.add(path);
        included.set(issueNumber, linked);
    }
    for (const commit of commits) {
        if (seenCommits.has(commit)) continue;
        const changed = Object.hasOwn(commitFiles, commit) ? commitFiles[commit] : null;
        if (!Array.isArray(changed))
            throw new Error(`Candidate contains unlinked commit ${commit} with unreadable files.`);
        if (changed.some(isUiAffecting))
            throw new Error(
                `Candidate contains unlinked commit ${commit} that touches UI-affecting paths.`,
            );
        noQa.push({ commit });
    }
    const includedList = [];
    for (const [issueNumber, linked] of included) {
        includedList.push({ issue: issueNumber, pulls: [...linked.pulls].sort((a, b) => a - b) });
    }
    includedList.sort((a, b) => a.issue - b.issue);
    // Build-affecting changes (ui-paths.mjs) never block; they only force a QA round with SMOKE-SHORT.
    const buildAffecting = [...buildAffectingFiles(files), ...buildChanges];
    if (uiAffectingFiles(files).length === 0 && buildAffecting.length === 0) {
        return {
            kind: 'none',
            reason: 'NO_MANUAL_QA_REQUIRED',
            evidence: files,
            included: includedList,
            noQa,
        };
    }
    const smoke = buildAffecting.length > 0 || touchesSmokePath(files);
    const checks = [];
    const missingSteps = [];
    const titles = { issues: {}, pulls: {} };
    let prTextBudget = MAX_PR_TEXT_TOTAL;
    for (const [issueNumber, linked] of included) {
        if (!linked.needsManualQa) continue;
        const issue = byIssue.get(issueNumber);
        if (issue.title) titles.issues[issueNumber] = safeText(issue.title);
        const steps = qaSteps(issue.body, issueNumber);
        const pullSteps = [];
        for (const pull of [...linked.uiPulls].sort((a, b) => a.number - b.number)) {
            if (pull.title) titles.pulls[pull.number] = safeText(pull.title);
            // The group heading costs about its title plus the label.
            prTextBudget -= (titles.pulls[pull.number]?.length ?? 0) + 40;
            for (const item of prQaSteps(pull.body)) {
                prTextBudget -= item.step.length + (item.expected?.length ?? 0) + 24;
                if (prTextBudget < 0) {
                    pullSteps.push({
                        issue: issueNumber,
                        pull: pull.number,
                        step: `more QA steps are in the body of PR #${pull.number}`,
                        expected:
                            pull.html_url ?? `https://github.com/${REPOSITORY}/pull/${pull.number}`,
                    });
                    break;
                }
                pullSteps.push({ issue: issueNumber, pull: pull.number, ...item });
            }
        }
        // The Acceptance fallback only when neither the Issue nor any of its UI PRs has QA steps.
        if (steps.length === 0 && pullSteps.length === 0) {
            missingSteps.push(issueNumber);
            checks.push({
                issue: issueNumber,
                step: `check against the Acceptance of #${issueNumber}`,
                expected: issueUrl(issue),
                missing: true,
            });
        } else {
            checks.push(...steps);
        }
        // SMOKE-SHORT already holds AUTH-041; never add the same check twice.
        if (!smoke) checks.push(...impactChecks([...linked.paths], issueNumber));
        checks.push(...pullSteps);
    }
    if (smoke) checks.push(...smokeChecks());
    if (checks.length === 0)
        throw new Error('UI-affecting compare has no included UI Issue or smoke checks.');
    missingSteps.sort((a, b) => a - b);
    return {
        kind: 'checks',
        checks,
        included: includedList,
        missingSteps,
        noQa,
        smoke,
        buildAffecting,
        titles,
    };
}

function renderCheck(item) {
    const label = item.smoke ? 'SMOKE-SHORT' : item.pull ? `PR #${item.pull}` : `#${item.issue}`;
    const source =
        item.source && item.source !== 'SMOKE-SHORT'
            ? ` ([${item.source}](${item.sourceUrl}))`
            : '';
    const expected = item.expected ? ` => ${item.expected}` : '';
    if (item.covered) return `- ${label} (automated): ${item.step}${expected}${source}`;
    const handBack = item.handBack ? ' (the browser matrix did not pass: check by hand)' : '';
    return `- [ ] ${label}: ${item.step}${expected}${source}${handBack}`;
}

const titled = (label, title) => (title ? `${label}: ${title}` : label);

function groupHeading(item, titles) {
    if (item.covered) return '#### SMOKE-SHORT covered by the browser matrix';
    if (item.smoke) return '#### SMOKE-SHORT';
    if (item.pull)
        return `#### ${titled(`PR #${item.pull}`, titles?.pulls?.[item.pull])} (#${item.issue})`;
    return `#### ${titled(`#${item.issue}`, titles?.issues?.[item.issue])}`;
}

// Checks grouped per Issue and per PR, so a tester sees which change every step belongs to.
function renderChecks(checks, titles) {
    const lines = [];
    let current = null;
    for (const item of checks) {
        const heading = groupHeading(item, titles);
        if (heading !== current) {
            if (current !== null) lines.push('');
            lines.push(heading);
            current = heading;
        }
        lines.push(renderCheck(item));
    }
    return lines.join('\n');
}

function renderNoQa(item) {
    return item.pull
        ? `- PR #${item.pull} (no canonical Issue, no UI-affecting paths)`
        : `- ${item.commit} (no PR, no UI-affecting paths)`;
}

// With a matrix result, the automated SMOKE-SHORT checks are listed as covered (after the manual ones)
// when every profile passed, and stay manual with a note otherwise. Without one (no matrix ran) the
// list is unchanged.
function applyMatrix(checks, matrix) {
    if (!matrix) return checks;
    const marked = checks.map(item =>
        item.smoke && item.automated
            ? { ...item, covered: matrix.passed, handBack: !matrix.passed }
            : item,
    );
    return [...marked.filter(item => !item.covered), ...marked.filter(item => item.covered)];
}

// For a same-SHA rerun comment: the SMOKE-SHORT checks whose owner this matrix changes. A failed
// matrix gives them to the tester as unchecked boxes (the kept body may list them as automated); a
// passed one lists them as covered. Empty when the plan has no automated check.
export function renderMatrixChecks(plan, matrix) {
    if (plan?.kind !== 'checks') return '';
    const changed = applyMatrix(plan.checks, matrix).filter(item => item.covered || item.handBack);
    if (changed.length === 0) return '';
    const intro = matrix.passed
        ? 'These SMOKE-SHORT checks are covered by this run of the browser matrix:'
        : 'This run of the browser matrix did not pass, so these SMOKE-SHORT checks are back with the tester (they count even if the Issue body lists them as automated):';
    return `${intro}\n\n${changed.map(renderCheck).join('\n')}`;
}

export function buildIssueBody({
    sha,
    baselineSha,
    deploymentId,
    url,
    versionId,
    plan,
    matrix = null,
}) {
    assertFullSha(sha);
    assertFullSha(baselineSha, 'Production baseline SHA');
    const pinned = pinLine(sha, versionId);
    if (plan.kind !== 'checks') throw new Error('A QA Issue requires explicit checks.');
    const marker = `<!-- chipin-release-qa:v1 repo=${REPOSITORY} sha=${sha} deployment=${deploymentId} -->`;
    const included =
        plan.included
            .map(
                item =>
                    `- #${item.issue} via ${item.pulls.map(number => `PR #${number}`).join(', ')}`,
            )
            .join('\n') || '- None';
    const checks = renderChecks(applyMatrix(plan.checks, matrix), plan.titles);
    const banner = matrix ? `${renderMatrixBanner(matrix)}\n\n` : '';
    const matrixSection = matrix ? `\n\n${renderMatrixTable(matrix)}` : '';
    const missing = plan.missingSteps?.length
        ? `\n\n### Missing QA steps\n${plan.missingSteps.map(number => `- Neither #${number} nor its PRs in this release have QA steps; check it against its Acceptance.`).join('\n')}`
        : '';
    const noQa = plan.noQa?.length
        ? `\n\n### No QA needed\n${plan.noQa.map(renderNoQa).join('\n')}`
        : '';
    const build = plan.buildAffecting?.length
        ? `\n\n### Build-affecting changes\n${plan.buildAffecting.map(reason => `- ${reason}`).join('\n')}`
        : '';
    return `${marker}\n${banner}## Problem\nRelease candidate ${sha} needs manual frontend QA.\n\n## Outcome\nOwner reviews this Issue before deciding whether to manually Promote the selected deployment.\n\n## Acceptance\n- Candidate SHA: ${sha}\n- Previous verified Production SHA: ${baselineSha}\n- Preview deployment: ${deploymentId}\n- Immutable Preview URL: ${url}\n${pinned}${matrixSection}\n\n### Included work\n${included}\n\n### Checks (step => expected)\n${checks}${missing}${build}${noQa}\n\n### QA result\nPost a new comment whose first line is \`QA PASS\`, \`QA FAIL\` or \`QA BLOCKED\`; notes may follow on the next lines. Only the assigned QA counts. Checkboxes alone are not acceptance.\nTester guide (Russian): ${TESTER_GUIDE_URL}\n\n### Defects and retest\n- Defect links: add canonical Bug Issues here.\n\n## Dependencies\n- Manual owner Promote only after owner review.\n\n## References\n- ${TESTER_GUIDE_URL}\n- https://github.com/${REPOSITORY}/blob/master/docs/engineering/release-qa.md\n`;
}

export function findQaIssue(issues, sha, deploymentId, url) {
    assertFullSha(sha);
    const matches = [];
    for (const issue of issues) {
        const markers = [...(issue.body ?? '').matchAll(QA_MARKER)];
        if (markers.length > 1) throw new Error(`Issue #${issue.number} has ambiguous QA markers.`);
        if (markers.length === 1 && markers[0][1] === sha)
            matches.push({ issue, marker: markers[0] });
    }
    if (matches.length > 1) throw new Error(`duplicate QA Issues for ${sha}; resolve manually.`);
    if (matches.length === 0) return null;
    const match = matches[0];
    if (
        Number(match.marker[2]) !== deploymentId ||
        !match.issue.body.includes(`- Immutable Preview URL: ${url}\n`)
    ) {
        throw new Error('Same-SHA QA Issue has conflicting deployment identity or URL.');
    }
    return match.issue;
}

// The first non-empty line, trimmed and case-insensitive, is the result. Notes may follow.
export function resultOutcome(body) {
    if (typeof body !== 'string') return null;
    for (const line of body.split('\n')) {
        const trimmed = line.trim();
        if (!trimmed) continue;
        return RESULT_LINE.exec(trimmed)?.[1].toUpperCase() ?? null;
    }
    return null;
}

// A first line that starts with "qa" (after Markdown decoration) but is not an allowed result line.
export function isNearMissResult(body) {
    if (typeof body !== 'string' || resultOutcome(body) !== null) return false;
    for (const line of body.split('\n')) {
        const trimmed = line.trim();
        if (!trimmed) continue;
        return /^qa/i.test(trimmed.replace(LEADING_MARKUP, ''));
    }
    return false;
}

export function parseQaResult(comment, issue) {
    const markers = [...(issue?.body ?? '').matchAll(QA_MARKER)];
    if (markers.length !== 1) throw new Error('QA Issue has no single candidate SHA marker.');
    if (!comment?.created_at || comment.updated_at !== comment.created_at)
        throw new Error('QA result comment was edited or has ambiguous timestamps.');
    const login = comment.user?.login ?? '';
    if (comment.user?.type !== 'User' || /\[bot\]$/i.test(login))
        throw new Error('QA result author must be a human user.');
    const assignees = currentQaLogins(issue.assignees);
    if (assignees.length !== 1) throw new Error('QA Issue has no sole currently assigned QA.');
    if (login.toLowerCase() !== assignees[0].toLowerCase()) {
        throw new Error('QA result author is not the sole currently assigned QA.');
    }
    const outcome = resultOutcome(comment.body);
    if (!outcome) throw new Error('QA result must start with QA PASS, QA FAIL or QA BLOCKED.');
    return { outcome, sha: markers[0][1], qa: login };
}

function ownerMention(userMap) {
    let map = null;
    try {
        map = JSON.parse(userMap ?? '');
    } catch {
        map = null;
    }
    const ownerId = map?.[RELEASE_OWNER];
    return typeof ownerId === 'string' && SLACK_USER_ID.test(ownerId)
        ? `<@${ownerId}>`
        : RELEASE_OWNER;
}

// Slack lines are built from validated values only; comment text never reaches Slack.
export function formatResultLine({ result, issueUrl, issueNumber, userMap }) {
    if (!['PASS', 'FAIL', 'BLOCKED'].includes(result.outcome))
        throw new Error('QA result outcome is invalid.');
    return `${ownerMention(userMap)} QA ${result.outcome} по ${slackCommitLink(result.sha)} — ${slackIssueLink(issueUrl, issueNumber)} (QA: ${slackLogin(result.qa)})`;
}

export function formatInvalidationLine({ sha, issueUrl, issueNumber, userMap }) {
    return `${ownerMention(userMap)} Результат QA по ${slackCommitLink(assertFullSha(sha))} отозван — ${slackIssueLink(issueUrl, issueNumber)}`;
}
