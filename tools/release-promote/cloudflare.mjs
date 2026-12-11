// Cloudflare reads and traffic changes of the promote tool, all through the pinned `wrangler` (§6.2). The runner
// (`deps.wrangler`) is the only place that holds the owner's token: promote.mjs passes it into the environment of
// the `wrangler` child process and nowhere else. Every JSON answer is parsed strictly; anything unexpected stops.

import { WORKER_CONFIG } from './config.mjs';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/u;
const isObject = value => value !== null && typeof value === 'object' && !Array.isArray(value);

/**
 * Whether a wrangler failure says the version does not exist. The pinned wrangler's exact wording is not recorded
 * (review L8), so this matches the generic forms: "not found" or an HTTP 404 in the error text.
 */
export const isNotFound = error =>
    /\bnot[ _-]?found\b|\b404\b/iu.test(error instanceof Error ? error.message : String(error));

const parseJson = (text, label) => {
    try {
        return JSON.parse(text);
    } catch {
        throw new Error(`${label} is not JSON`);
    }
};

const timestamp = (value, label) => {
    const time = typeof value === 'string' ? Date.parse(value) : Number.NaN;
    if (!Number.isFinite(time)) throw new Error(`${label} has no valid created_on`);
    return time;
};

/** A deployment of `deployments list` / `deployments status`: `{ id, createdOn, author, versions: [{id, percentage}] }`. */
export const parseDeployment = (value, label = 'A deployment') => {
    if (!isObject(value)) throw new Error(`${label} is not an object`);
    if (typeof value.id !== 'string' || !UUID.test(value.id))
        throw new Error(`${label} has no deployment id`);
    if (!Array.isArray(value.versions) || value.versions.length === 0) {
        throw new Error(`${label} ${value.id} lists no version`);
    }
    const versions = value.versions.map(entry => {
        if (
            !isObject(entry) ||
            typeof entry.version_id !== 'string' ||
            !UUID.test(entry.version_id)
        ) {
            throw new Error(`${label} ${value.id} has a version without an id`);
        }
        if (
            typeof entry.percentage !== 'number' ||
            entry.percentage < 0 ||
            entry.percentage > 100
        ) {
            throw new Error(`${label} ${value.id} has an invalid percentage`);
        }
        return { id: entry.version_id, percentage: entry.percentage };
    });
    const total = versions.reduce((sum, entry) => sum + entry.percentage, 0);
    if (Math.abs(total - 100) > 1e-9)
        throw new Error(`${label} ${value.id} does not add up to 100%`);
    return {
        id: value.id,
        createdOn: timestamp(value.created_on, `${label} ${value.id}`),
        author: typeof value.author_email === 'string' ? value.author_email : '',
        versions,
    };
};

/** The single version at 100% of a deployment, or null (a split, or a version at 0% next to it). */
export const singleVersion = deployment =>
    deployment.versions.length === 1 && deployment.versions[0].percentage === 100
        ? deployment.versions[0].id
        : null;

/** A version of `versions view` / `versions list`: `{ id, tag, message, author, createdOn }`. */
export const parseVersion = (value, label = 'A version') => {
    if (!isObject(value) || typeof value.id !== 'string' || !UUID.test(value.id)) {
        throw new Error(`${label} has no version id`);
    }
    const annotations = isObject(value.annotations) ? value.annotations : {};
    const metadata = isObject(value.metadata) ? value.metadata : {};
    return {
        id: value.id,
        tag: typeof annotations['workers/tag'] === 'string' ? annotations['workers/tag'] : '',
        message:
            typeof annotations['workers/message'] === 'string'
                ? annotations['workers/message']
                : '',
        author: typeof metadata.author_email === 'string' ? metadata.author_email : '',
        createdOn: typeof metadata.created_on === 'string' ? Date.parse(metadata.created_on) : 0,
    };
};

/** The Cloudflare client of one run: `deps.wrangler(worker, args)` returns stdout of the pinned wrangler. */
export const createCloudflare = deps => {
    const run = (worker, args) => {
        if (!Object.hasOwn(WORKER_CONFIG, worker))
            throw new Error(`${worker} is not a prod Worker`);
        return deps.wrangler(worker, [
            ...args,
            '--config',
            WORKER_CONFIG[worker],
            '--env',
            'production',
        ]);
    };
    return {
        /** Every deployment the listing returns, oldest first. */
        deployments: async worker => {
            const list = parseJson(
                await run(worker, ['deployments', 'list', '--json']),
                `${worker} deployments`,
            );
            if (!Array.isArray(list)) throw new Error(`${worker} deployments is not a list`);
            return list
                .map(entry => parseDeployment(entry, `${worker} deployment`))
                .sort((a, b) => a.createdOn - b.createdOn);
        },
        /** The active deployment. */
        status: async worker =>
            parseDeployment(
                parseJson(
                    await run(worker, ['deployments', 'status', '--json']),
                    `${worker} status`,
                ),
                `${worker} active deployment`,
            ),
        /**
         * One version, or null when Cloudflare does not hold it. Only a not-found answer means "no version"; any other
         * wrangler failure (auth, network, API 5xx) is rethrown, so it is never reported as retention (review L5).
         */
        version: async (worker, versionId) => {
            if (!UUID.test(versionId)) throw new Error(`${versionId} is not a version id`);
            let text;
            try {
                text = await run(worker, ['versions', 'view', versionId, '--json']);
            } catch (error) {
                if (isNotFound(error)) return null;
                throw error;
            }
            const version = parseVersion(parseJson(text, `${worker} version`), `${worker} version`);
            return version.id === versionId ? version : null;
        },
        /**
         * The versions `wrangler versions list` returns: only the most recent ones (about 10), not the full history,
         * so a caller can detect a recent duplicate upload only (review L6).
         */
        versions: async worker => {
            const list = parseJson(
                await run(worker, ['versions', 'list', '--json']),
                `${worker} versions`,
            );
            if (!Array.isArray(list)) throw new Error(`${worker} versions is not a list`);
            return list.map(entry => parseVersion(entry, `${worker} version`));
        },
        /** `versions deploy <a>@<p> [<b>@<q>] --yes`: the only call that changes traffic. */
        deploy: async (worker, split, message) => {
            const specs = split.map(([id, percentage]) => {
                if (!UUID.test(id)) throw new Error(`${id} is not a version id`);
                return `${id}@${percentage}`;
            });
            await run(worker, ['versions', 'deploy', ...specs, '--yes', '--message', message]);
        },
    };
};

/** Q14: an active deployment the owner's token did not author (break-glass, dashboard, CI token); off while unset. */
export const needsOwnerRedeploy = (deployment, q14) =>
    q14.ownerAuthor !== null && deployment.author !== q14.ownerAuthor;

/** Q14 with distinct release and dev authors: a version not authored by the release token is refused. */
export const versionAuthorOk = (version, q14) =>
    q14.releaseAuthor === null || version.author === q14.releaseAuthor;
