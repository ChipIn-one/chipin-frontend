// After a fresh release (engine outcome RELEASED) the `close-qa` job of release-on-production.yml comments on the
// open `Release QA <sha>` Issue of the promoted SHA and closes it as completed (chipin-frontend#1045). No open QA Issue
// (a NO_MANUAL_QA_REQUIRED round, or one already closed) is a notice; duplicates or ambiguous markers fail the job.
// The GitHub transport is injected; scripts/release-qa-close.mjs wires the real one.
import { RELEASE_OWNER, REPOSITORY, assertFullSha, qaMarkerShas } from './core.mjs';

const REPO_PATH = `/repos/${REPOSITORY}`;
const RELEASE_TAG = /^v(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;
const SERVER_URL = /^https:\/\/[^\s/]+$/;
const RUN_ID = /^[1-9]\d*$/;
// The job posts with GITHUB_TOKEN; only that author's marker proves an earlier run, so a planted marker never
// suppresses the release comment.
const ACTIONS_BOT = 'github-actions[bot]';

export function closedMarker(sha, tag) {
    return `<!-- chipin-release-qa-closed:v1 sha=${sha} tag=${tag} -->`;
}

export function readCloseInputs(env) {
    const sha = assertFullSha(env.DEPLOYED_SHA, 'DEPLOYED_SHA');
    const tag = env.RELEASE_TAG ?? '';
    if (!RELEASE_TAG.test(tag))
        throw new Error(`RELEASE_TAG must be a release tag like v1.2.3, got '${tag}'.`);
    if (!env.GITHUB_TOKEN) throw new Error('GITHUB_TOKEN is required.');
    if (!SERVER_URL.test(env.GITHUB_SERVER_URL ?? ''))
        throw new Error('GITHUB_SERVER_URL must be an https origin.');
    if (env.GITHUB_REPOSITORY !== REPOSITORY)
        throw new Error(`GITHUB_REPOSITORY must be ${REPOSITORY}.`);
    if (!RUN_ID.test(env.GITHUB_RUN_ID ?? ''))
        throw new Error('GITHUB_RUN_ID must be a positive integer.');
    const runUrl = `${env.GITHUB_SERVER_URL}/${REPOSITORY}/actions/runs/${env.GITHUB_RUN_ID}`;
    return { sha, tag, runUrl };
}

// The first line never starts with `qa`, so the QA result reader ignores the comment.
export function formatCloseComment({ sha, tag, runUrl }) {
    return `Promoted to Production as ${tag} (${sha}).\nRelease run: ${runUrl}\n${closedMarker(sha, tag)}\n`;
}

// The open QA Issue of `sha`: titled exactly `Release QA <sha>` with exactly one marker for that SHA, and assigned to
// the owner. The repository is public: an outside user can copy the title and marker but cannot assign anyone, and the
// prepare run always assigns the owner, so an unassigned decoy is never commented on, closed or counted as a duplicate.
export function findOpenQaIssue(issues, sha) {
    assertFullSha(sha);
    const matches = [];
    for (const issue of issues) {
        if (issue.pull_request) continue;
        const ownerAssigned = (issue.assignees ?? []).some(
            assignee => (assignee?.login ?? '').toLowerCase() === RELEASE_OWNER,
        );
        if (!ownerAssigned) continue;
        const shas = qaMarkerShas(issue.body);
        const titled = issue.title === `Release QA ${sha}`;
        if (shas.length > 1 && (titled || shas.includes(sha)))
            throw new Error(`Issue #${issue.number} has ambiguous QA markers.`);
        if (titled && shas.length === 1 && shas[0] === sha) matches.push(issue);
    }
    if (matches.length > 1) {
        const numbers = matches.map(issue => `#${issue.number}`).join(', ');
        throw new Error(`Duplicate open QA Issues for ${sha} (${numbers}); resolve manually.`);
    }
    return matches[0] ?? null;
}

export function closeQaIssue({ api, inputs, log = () => {} }) {
    const { sha, tag } = inputs;
    return api.list(`${REPO_PATH}/issues?state=open`).then(issues => {
        const issue = findOpenQaIssue(issues, sha);
        if (!issue) {
            log(
                `::notice::No open Release QA Issue for ${sha} (a NO_MANUAL_QA_REQUIRED round, or it is already closed); nothing to close.`,
            );
            return { action: 'NONE', commented: false, closed: false };
        }
        const marker = closedMarker(sha, tag);
        return api
            .list(`${REPO_PATH}/issues/${issue.number}/comments`)
            .then(comments => {
                if (
                    comments.some(
                        comment =>
                            comment.user?.login === ACTIONS_BOT &&
                            (comment.body ?? '').includes(marker),
                    )
                ) {
                    log(`QA Issue #${issue.number} already has the ${tag} release comment.`);
                    return false;
                }
                return api
                    .request(`${REPO_PATH}/issues/${issue.number}/comments`, {
                        method: 'POST',
                        body: { body: formatCloseComment(inputs) },
                    })
                    .then(() => {
                        log(`Commented on QA Issue #${issue.number}: promoted as ${tag}.`);
                        return true;
                    });
            })
            .then(commented =>
                api
                    .request(`${REPO_PATH}/issues/${issue.number}`, {
                        method: 'PATCH',
                        body: { state: 'closed', state_reason: 'completed' },
                    })
                    .then(() => {
                        log(`Closed QA Issue #${issue.number} as completed.`);
                        return { action: 'DONE', issue: issue.number, commented, closed: true };
                    }),
            );
    });
}
