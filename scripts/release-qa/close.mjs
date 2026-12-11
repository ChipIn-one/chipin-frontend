// After a fresh release (engine outcome RELEASED) the `close-qa` job of release-on-production.yml comments on the
// open `Release QA <sha>` Issue of the promoted SHA and closes it as completed (chipin-frontend#1045). No open QA Issue
// (a NO_MANUAL_QA_REQUIRED round, or one already closed) is a notice; duplicates or ambiguous markers fail the job.
// The end of the round re-checks the pin (docs/architecture/workers-release-flow.md §5.3): a QA Issue that names a
// build pinned on app-preview.chipin.one is closed only while the newest valid `Preview pin – app-preview.chipin.one`
// Deployment is that SHA and version; a mismatch (a forced re-pin during the round) fails the job and leaves the Issue
// open.
// The GitHub transport is injected; scripts/release-qa-close.mjs wires the real one.
import { PREVIEW_PIN_ENVIRONMENT } from '../deployment-environments.mjs';
import { newestPinRecord, pinRecordsPath } from '../workers-preview-pin.mjs';
import { RELEASE_OWNER, REPOSITORY, assertFullSha, pinnedBuildOf, qaMarkerShas } from './core.mjs';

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

// The pinned-SHA re-check: null for an Issue that names no pin (prepared before the Workers previews), the SHA when
// app-preview.chipin.one still serves it, else an error. Only a valid pin record counts (created by
// github-actions[bot] with the worker and a UUID version id, `isPinRecord`); it must name the Issue's SHA and version.
export function checkPinnedSha({ api, issue, sha }) {
    let pinned;
    try {
        pinned = pinnedBuildOf(issue.body);
    } catch (error) {
        return Promise.reject(error);
    }
    if (!pinned) return Promise.resolve(null);
    const keep = `QA Issue #${issue.number} stays open: check the round, then close it by hand.`;
    if (pinned.sha !== sha)
        return Promise.reject(
            new Error(
                `QA Issue #${issue.number} names the pinned SHA ${pinned.sha}, not ${sha}. ${keep}`,
            ),
        );
    return api.request(pinRecordsPath(REPOSITORY)).then(deployments => {
        const current = newestPinRecord(deployments);
        if (!Number.isInteger(current?.id))
            throw new Error(`No ${PREVIEW_PIN_ENVIRONMENT} Deployment exists. ${keep}`);
        return api
            .request(`${REPO_PATH}/deployments/${current.id}/statuses?per_page=1`)
            .then(statuses => {
                const state = Array.isArray(statuses) ? statuses[0]?.state : undefined;
                const version = current.payload.version_id;
                if (current.sha !== sha || version !== pinned.versionId || state !== 'success')
                    throw new Error(
                        `app-preview.chipin.one is pinned to ${String(current.sha)} version ${String(version)} (status ${String(state)}), not the QA SHA ${sha} version ${pinned.versionId}. ${keep}`,
                    );
                return sha;
            });
    });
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
        return checkPinnedSha({ api, issue, sha })
            .then(pinned => {
                if (pinned) log(`app-preview.chipin.one is still pinned to ${sha}.`);
                return api.list(`${REPO_PATH}/issues/${issue.number}/comments`);
            })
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
