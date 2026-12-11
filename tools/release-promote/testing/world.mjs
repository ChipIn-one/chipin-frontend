// A fake world for the promote tool tests: git, `gh`, the pinned `wrangler` and fetch, all in memory (no network,
// no Cloudflare token). Each test builds a world, changes what it needs, and runs the tool against `world.deps`.
// The CI scripts of PR 4c (release-after-promote.yml, release-followup.yml, workers-drift.yml) use the same world:
// `gh api -X POST` writes Deployments and statuses, and fetch answers the read-only Cloudflare REST calls.

import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import {
    BASE_SECURITY_HEADERS as APP_BASE,
    ROBOTS_HEADER,
} from '../../../apps/app/cloudflare/headers.ts';
import { BASE_SECURITY_HEADERS as SITE_BASE } from '../../../apps/site/cloudflare/headers.ts';
import { manifestFile, serializeRecord } from '../../../scripts/workers-release.mjs';
import { RECEIPT_JOB, RECEIPT_TASK, RECEIPT_WORKFLOW_PATH, WORKER_CONFIG } from '../config.mjs';
import { HSTS } from '../smoke.mjs';

export const REPO = 'ChipIn-one/chipin-frontend';
export const OWNER = 'syllik';
export const NOW = Date.parse('2026-12-11T12:00:00Z');
const HOUR = 3_600_000;

const sha256 = text => createHash('sha256').update(text).digest('hex');
const iso = time => new Date(time).toISOString();
let uuidCounter = 0;
export const uuid = () => {
    uuidCounter += 1;
    return `00000000-0000-4000-8000-${uuidCounter.toString(16).padStart(12, '0')}`;
};
export const shaOf = char => char.repeat(40);

export const ASSETLINKS = Buffer.from(
    '[{"relation":["delegate_permission/common.handle_all_urls"]}]\n',
);

/** The headers the current sources give each Worker's production responses (a version may override them). */
export const defaultHeaders = worker =>
    worker === 'chipin-app' ? [...APP_BASE, ROBOTS_HEADER] : [...SITE_BASE];

/** The files a version serves; the manifest is computed from them. */
const filesOf = (worker, label, assetlinks) =>
    worker === 'chipin-www'
        ? null
        : {
              'index.html': `<html>${worker} ${label}</html>`,
              [`assets/${label}.js`]: `console.log(${JSON.stringify(label)})`,
              '.well-known/assetlinks.json': assetlinks ?? ASSETLINKS.toString('utf8'),
              _headers: `# ${label}\n`,
          };

const manifestOf = files =>
    Object.fromEntries(Object.entries(files).map(([path, body]) => [path, sha256(body)]));

const manifestText = manifest => `${JSON.stringify(manifest, null, 2)}\n`;

const notFound = path => new Error(`gh: GET ${path} failed: HTTP 404 Not Found`);

export const createWorld = () => {
    let clock = NOW - 48 * HOUR;
    const tick = () => (clock += 60_000);
    const world = {
        now: NOW,
        log: [],
        prompts: [],
        answers: [],
        dispatches: [],
        variablesSet: [],
        git: {
            clean: true,
            head: shaOf('f'),
            master: shaOf('f'),
            tags: {},
            onMaster: new Set([shaOf('f')]),
        },
        runs: new Map(),
        artifacts: new Map(),
        appReceipts: [],
        statuses: new Map(),
        jobs: new Map(),
        logs: new Map(),
        variables: new Map(),
        drift: { state: 'active', lastCompleted: iso(NOW - HOUR) },
        receiptConclusion: 'success',
        receiptRuns: [],
        followupRuns: [],
        vercelReceipts: [],
        otherReceipts: { 'chipin-site': [], 'chipin-www': [] },
        settings: {},
        cf: {},
        wranglerCalls: [],
        broken: new Set(),
        q14: {
            ownerAuthor: null,
            releaseAuthor: null,
            ciAuthors: [],
            sameVersionDeployIsNew: true,
        },
        readToken: 'read-token-0123456789abcdef',
        accountId: '0123456789abcdef0123456789abcdef',
        hosts: {
            'app.chipin.one': 'chipin-app',
            'chipin.one': 'chipin-site',
            'www.chipin.one': 'chipin-www',
            'app-cutover.chipin.one': 'chipin-app',
            'site-cutover.chipin.one': 'chipin-site',
            'www-cutover.chipin.one': 'chipin-www',
        },
        fetched: [],
        posted: [],
    };
    for (const worker of Object.keys(WORKER_CONFIG))
        world.cf[worker] = { versions: new Map(), deployments: [] };

    world.tick = tick;

    /** Uploads a version of `worker` built from `sha` with `tag` (the release.yml upload). */
    world.upload = (
        worker,
        { tag, sha, label, author = 'ci@release', headers = null, assetlinks = null },
    ) => {
        const id = uuid();
        world.cf[worker].versions.set(id, {
            id,
            tag: sha.slice(0, 12),
            message: `${tag} ${sha}`,
            author,
            createdOn: iso(tick()),
            files: filesOf(worker, label, assetlinks?.[worker]),
            headers: headers?.[worker] ?? defaultHeaders(worker),
        });
        return id;
    };

    world.deployRaw = (worker, split, author = 'owner@example.com') => {
        const deployment = {
            id: uuid(),
            created_on: iso(tick()),
            author_email: author,
            versions: split.map(([version_id, percentage]) => ({ version_id, percentage })),
        };
        world.cf[worker].deployments.push(deployment);
        return deployment;
    };

    world.active = worker => world.cf[worker].deployments.at(-1);

    /** A qualifying release.yml run with its record artifact(s) for `tag`. */
    world.release = ({
        id,
        tag,
        sha,
        label,
        workers = Object.keys(WORKER_CONFIG),
        actor = OWNER,
        attempts = [1],
        headers = null,
        assetlinks = null,
    }) => {
        world.git.tags[tag] = sha;
        world.git.onMaster.add(sha);
        const versions = Object.fromEntries(
            workers.map(worker => [
                worker,
                world.upload(worker, { tag, sha, label, headers, assetlinks }),
            ]),
        );
        const run = {
            id,
            path: '.github/workflows/release.yml',
            event: 'workflow_dispatch',
            head_branch: 'master',
            status: 'completed',
            conclusion: 'success',
            head_repository: { full_name: REPO },
            actor: { login: actor },
            triggering_actor: { login: actor },
            run_attempt: Math.max(...attempts),
            created_at: iso(tick()),
        };
        world.runs.set(id, run);
        const artifacts = attempts.map(attempt => {
            const manifests = {};
            for (const worker of workers) {
                const files = world.cf[worker].versions.get(versions[worker]).files;
                if (files) manifests[worker] = manifestText(manifestOf(files));
            }
            const record = {
                tag,
                sha,
                run_id: String(id),
                run_attempt: attempt,
                workers: versions,
                assets_sha256: Object.fromEntries(
                    Object.entries(manifests).map(([w, text]) => [w, sha256(text)]),
                ),
            };
            const files = { 'release-versions.json': serializeRecord(record) };
            for (const [worker, text] of Object.entries(manifests))
                files[manifestFile(worker)] = text;
            return { name: `release-versions-${attempt}`, expired: false, files };
        });
        world.artifacts.set(id, artifacts);
        return { run, versions };
    };

    /** A valid app receipt written by a release-after-promote.yml run (the PR 4c contract). */
    world.receipt = ({
        runId,
        kind = 'release',
        targets = 'app+site',
        entries,
        reanchored = {},
        headSha = world.git.master,
        headBranch = 'master',
    }) => {
        const start = tick();
        const deploymentId = 9000 + world.appReceipts.length;
        const app = entries['chipin-app'];
        const payload = {
            run_id: String(runId),
            path: RECEIPT_WORKFLOW_PATH,
            kind,
            targets,
            tag: app.tag,
            sha: app.sha,
            workers: entries,
            reanchored,
        };
        const run = {
            id: runId,
            path: RECEIPT_WORKFLOW_PATH,
            event: 'workflow_dispatch',
            head_branch: headBranch,
            head_sha: headSha,
            status: 'completed',
            conclusion: 'success',
            run_attempt: 1,
            head_repository: { full_name: REPO },
            html_url: `https://github.com/${REPO}/actions/runs/${runId}`,
            run_started_at: iso(start),
            updated_at: iso(start + 600_000),
            created_at: iso(start),
            actor: { login: OWNER },
        };
        world.runs.set(runId, run);
        world.receiptRuns.unshift(run);
        world.jobs.set(runId, [
            {
                id: runId * 10,
                name: RECEIPT_JOB,
                conclusion: 'success',
                started_at: iso(start + 1000),
                completed_at: iso(start + 500_000),
            },
        ]);
        world.logs.set(
            runId * 10,
            `::notice::Production receipt: deployment ${deploymentId} for ${app.sha}\n`,
        );
        const deployment = {
            id: deploymentId,
            sha: app.sha,
            task: RECEIPT_TASK,
            creator: { login: 'github-actions[bot]' },
            created_at: iso(start + 100_000),
            payload,
        };
        world.appReceipts.unshift(deployment);
        world.statuses.set(deploymentId, [{ state: 'success', log_url: run.html_url }]);
        return deployment;
    };

    /**
     * Completes a release-after-promote.yml run that the CI receipt script ran in this world: the run, its single
     * `receipt` job and the job log (the lines the script logged) become what GitHub would show afterwards.
     */
    world.completeReceiptRun = (runId, logLines, { conclusion = 'success' } = {}) => {
        const run = world.runs.get(runId);
        run.status = 'completed';
        run.conclusion = conclusion;
        run.updated_at = iso(tick());
        world.jobs.set(runId, [
            {
                id: runId * 10,
                name: RECEIPT_JOB,
                conclusion,
                started_at: run.run_started_at,
                completed_at: run.updated_at,
            },
        ]);
        world.logs.set(runId * 10, `${logLines.join('\n')}\n`);
        return run;
    };

    /** An in-progress release-after-promote.yml run (the receipt script's own run). */
    world.startReceiptRun = runId => {
        const start = tick();
        const run = {
            id: runId,
            path: RECEIPT_WORKFLOW_PATH,
            event: 'workflow_dispatch',
            head_branch: 'master',
            // 4b requires the commit that ran to be on origin/master (review 1325 finding 1).
            head_sha: world.git.master,
            status: 'in_progress',
            conclusion: null,
            run_attempt: 1,
            head_repository: { full_name: REPO },
            html_url: `https://github.com/${REPO}/actions/runs/${runId}`,
            run_started_at: iso(start),
            updated_at: iso(start),
            created_at: iso(start),
            actor: { login: OWNER },
        };
        world.runs.set(runId, run);
        world.receiptRuns.unshift(run);
        return run;
    };

    // --- git ---
    const git = async args => {
        const [command, ...rest] = args;
        if (command === 'status') return world.git.clean ? '' : ' M file\n';
        if (command === 'fetch') return '';
        if (command === 'rev-parse' && rest[0] === 'HEAD') return `${world.git.head}\n`;
        if (command === 'rev-parse' && rest[0] === 'origin/master') return `${world.git.master}\n`;
        if (command === 'rev-parse') {
            const tag = /^refs\/tags\/(.+)\^\{commit\}$/u.exec(rest.at(-1))?.[1];
            if (tag && world.git.tags[tag]) return `${world.git.tags[tag]}\n`;
            throw new Error('unknown revision');
        }
        if (command === 'merge-base') {
            if (world.git.onMaster.has(rest[1])) return '';
            throw new Error('not an ancestor');
        }
        throw new Error(`git ${args.join(' ')} not faked`);
    };

    // --- gh ---
    const route = path => {
        const [base, query = ''] = path.split('?');
        const params = new URLSearchParams(query);
        if (Number(params.get('page') ?? '1') > 1) return { base, page: 'empty' };
        return { base, params };
    };
    const api = path => {
        const { base, page, params } = route(path);
        const prefix = `/repos/${REPO}`;
        if (!base.startsWith(prefix)) throw notFound(path);
        const rest = base.slice(prefix.length);
        let match;
        if (rest === '/actions/workflows/release.yml/runs') {
            const runs = page
                ? []
                : [...world.runs.values()].filter(
                      run => run.path === '.github/workflows/release.yml',
                  );
            return { total_count: runs.length, workflow_runs: runs };
        }
        if ((match = /^\/actions\/runs\/(\d+)\/artifacts$/u.exec(rest))) {
            const artifacts = page
                ? []
                : (world.artifacts.get(Number(match[1])) ?? []).map(({ name, expired }) => ({
                      name,
                      expired,
                  }));
            return { total_count: artifacts.length, artifacts };
        }
        if ((match = /^\/actions\/runs\/(\d+)\/jobs$/u.exec(rest))) {
            return { total_count: 1, jobs: page ? [] : (world.jobs.get(Number(match[1])) ?? []) };
        }
        if ((match = /^\/actions\/runs\/(\d+)$/u.exec(rest))) {
            const run = world.runs.get(Number(match[1]));
            if (!run) throw notFound(path);
            return run;
        }
        if (rest === '/deployments') {
            if (page) return [];
            const environment = params.get('environment');
            const sha = params.get('sha');
            const list =
                environment === 'Workers Production – chipin-app'
                    ? world.appReceipts
                    : environment === 'Production – chipin-frontend'
                      ? world.vercelReceipts
                      : environment === 'Workers Production – chipin-site'
                        ? world.otherReceipts['chipin-site']
                        : environment === 'Workers Production – chipin-www'
                          ? world.otherReceipts['chipin-www']
                          : [];
            return sha ? list.filter(deployment => deployment.sha === sha) : list;
        }
        if ((match = /^\/deployments\/(\d+)\/statuses$/u.exec(rest)))
            return [...(world.statuses.get(Number(match[1])) ?? [])].reverse();
        if ((match = /^\/actions\/variables\/(\w+)$/u.exec(rest))) {
            if (!world.variables.has(match[1])) throw notFound(path);
            return { name: match[1], value: world.variables.get(match[1]) };
        }
        if (rest === '/actions/workflows/workers-drift.yml') {
            if (world.drift.state === null) throw notFound(path);
            return { state: world.drift.state };
        }
        if (rest === '/actions/workflows/workers-drift.yml/runs' && world.drift.runs) {
            const runs = page
                ? []
                : world.drift.runs
                      .filter(
                          run =>
                              (!params.get('event') || run.event === params.get('event')) &&
                              (!params.get('status') || run.status === params.get('status')),
                      )
                      .sort((a, b) => b.id - a.id);
            return { total_count: runs.length, workflow_runs: runs };
        }
        if (rest === '/actions/workflows/workers-drift.yml/runs') {
            return {
                workflow_runs: world.drift.lastCompleted
                    ? [{ updated_at: world.drift.lastCompleted }]
                    : [],
            };
        }
        if (rest === '/actions/workflows/release-after-promote.yml/runs')
            return { workflow_runs: page ? [] : world.receiptRuns };
        if (rest === '/actions/workflows/release-followup.yml/runs')
            return { workflow_runs: page ? [] : world.followupRuns };
        throw notFound(path);
    };
    /** `gh api -X POST <path> --input <file>`: a Deployment or a Deployment status. */
    const post = (path, body) => {
        // A transient GitHub failure of one POST (review 1325 finding 2): `world.failPost(path, body)` returns true.
        if (world.failPost?.(path, body))
            throw new Error(`gh api -X POST ${path} failed: HTTP 502`);
        const prefix = `/repos/${REPO}`;
        const rest = path.slice(prefix.length);
        let match;
        if (rest === '/deployments') {
            const deployment = {
                id: 9500 + world.posted.length,
                sha: body.ref,
                task: body.task,
                environment: body.environment,
                creator: { login: 'github-actions[bot]' },
                created_at: iso(tick()),
                payload: body.payload,
            };
            world.posted.push({ path, body, deployment });
            if (body.environment === 'Workers Production – chipin-app')
                world.appReceipts.unshift(deployment);
            else if (body.environment === 'Workers Production – chipin-site')
                world.otherReceipts['chipin-site'].unshift(deployment);
            else if (body.environment === 'Workers Production – chipin-www')
                world.otherReceipts['chipin-www'].unshift(deployment);
            return deployment;
        }
        if ((match = /^\/deployments\/(\d+)\/statuses$/u.exec(rest))) {
            const id = Number(match[1]);
            world.posted.push({ path, body });
            world.statuses.set(id, [
                ...(world.statuses.get(id) ?? []),
                { state: body.state, log_url: body.log_url },
            ]);
            return { id: world.posted.length, state: body.state };
        }
        throw new Error(`POST ${path} not faked`);
    };
    const gh = async args => {
        if (args[0] === 'api' && args[1] === '-X' && args[2] === 'POST') {
            const path = args[5];
            const body = JSON.parse(readFileSync(args[args.indexOf('--input') + 1], 'utf8'));
            return JSON.stringify(post(path, body));
        }
        if (args[0] === 'api' && args[1] === '-H') return JSON.stringify(api(args[3]));
        if (args[0] === 'api') {
            const match = /\/actions\/jobs\/(\d+)\/logs$/u.exec(args[1]);
            if (match && world.logs.has(Number(match[1]))) return world.logs.get(Number(match[1]));
            throw notFound(args[1]);
        }
        if (args[0] === 'run' && args[1] === 'download') {
            const runId = Number(args[2]);
            const name = args[args.indexOf('--name') + 1];
            const dir = args[args.indexOf('--dir') + 1];
            const artifact = (world.artifacts.get(runId) ?? []).find(entry => entry.name === name);
            if (!artifact) throw new Error('no artifact');
            mkdirSync(dir, { recursive: true });
            for (const [file, text] of Object.entries(artifact.files))
                writeFileSync(join(dir, file), text);
            return '';
        }
        if (args[0] === 'workflow' && args[1] === 'run') {
            const inputs = Object.fromEntries(
                args.flatMap((arg, index) =>
                    arg === '-f' ? [args[index + 1].split(/=(.*)/su).slice(0, 2)] : [],
                ),
            );
            world.dispatches.push({ workflow: args[2], inputs });
            if (args[2] === 'release-after-promote.yml') {
                world.receiptRuns.unshift({
                    id: Math.max(6999, ...world.receiptRuns.map(entry => entry.id)) + 1,
                    status: 'completed',
                    conclusion: world.receiptConclusion,
                    created_at: iso(world.now),
                    actor: { login: OWNER },
                    html_url: 'https://example.invalid/run',
                });
            }
            return '';
        }
        if (args[0] === 'variable' && args[1] === 'set') {
            const value = args[args.indexOf('--body') + 1];
            world.variables.set(args[2], value);
            world.variablesSet.push({ name: args[2], value });
            return '';
        }
        throw new Error(`gh ${args.join(' ')} not faked`);
    };

    // --- wrangler ---
    const wrangler = async (worker, args) => {
        world.wranglerCalls.push({ worker, args });
        const tail = args.slice(-4);
        if (
            tail[0] !== '--config' ||
            tail[1] !== WORKER_CONFIG[worker] ||
            tail[2] !== '--env' ||
            tail[3] !== 'production'
        ) {
            throw new Error(`wrangler for ${worker} without its production config`);
        }
        const cf = world.cf[worker];
        const [group, command, ...rest] = args.slice(0, -4);
        const version = entry => ({
            id: entry.id,
            metadata: { author_email: entry.author, created_on: entry.createdOn },
            annotations: { 'workers/tag': entry.tag, 'workers/message': entry.message },
        });
        if (group === 'deployments' && command === 'list') return JSON.stringify(cf.deployments);
        if (group === 'deployments' && command === 'status')
            return JSON.stringify(cf.deployments.at(-1));
        if (group === 'versions' && command === 'view') {
            const entry = cf.versions.get(rest[0]);
            if (!entry) throw new Error('version not found');
            return JSON.stringify(version(entry));
        }
        if (group === 'versions' && command === 'list')
            return JSON.stringify([...cf.versions.values()].map(version));
        if (group === 'versions' && command === 'deploy') {
            const specs = rest.slice(0, rest.indexOf('--yes'));
            world.deployRaw(
                worker,
                specs.map(spec => {
                    const [id, percentage] = spec.split('@');
                    return [id, Number(percentage)];
                }),
                world.q14.ownerAuthor ?? 'owner@example.com',
            );
            return '';
        }
        throw new Error(`wrangler ${args.join(' ')} not faked`);
    };

    // --- fetch: the Workers behind the public hosts ---
    const respond = (status, headers, body = '') =>
        new Response(status === 304 || status === 301 || status === 302 ? null : body, {
            status,
            headers,
        });
    const cloudflareApi = (parsed, init) => {
        const match =
            /^\/client\/v4\/accounts\/([0-9a-f]{32})\/workers\/scripts\/([\w-]+)\/(deployments|subdomain)$/u.exec(
                parsed.pathname,
            );
        const json = (status, body) =>
            new Response(JSON.stringify(body), {
                status,
                headers: { 'Content-Type': 'application/json' },
            });
        if (!match || (init.headers ?? {}).Authorization !== `Bearer ${world.readToken}`)
            return json(403, { success: false });
        const [, , worker, what] = match;
        if (!world.cf[worker]) return json(404, { success: false });
        if (what === 'subdomain') {
            const settings = world.settings[worker] ?? { enabled: false, previews_enabled: false };
            return json(200, { success: true, result: settings });
        }
        // Newest first, as the Cloudflare API lists them.
        return json(200, {
            success: true,
            result: { deployments: [...world.cf[worker].deployments].reverse() },
        });
    };
    const fetchImpl = async (url, init = {}) => {
        const parsed = new URL(url);
        world.fetched.push({ url, headers: init.headers ?? {} });
        if (parsed.host === 'api.cloudflare.com') return cloudflareApi(parsed, init);
        if (parsed.host.endsWith('.workers.dev')) return respond(404, {}, 'nothing');
        const worker = world.hosts[parsed.host];
        if (!worker) throw new Error(`fetch ${url}: unknown host`);
        const override = (init.headers ?? {})['Cloudflare-Workers-Version-Overrides'];
        let versionId = world
            .active(worker)
            .versions.find(entry => entry.percentage === 100).version_id;
        if (override) {
            // Cloudflare applies an override only to the Worker it names (`<worker>="<version>"`).
            const match = /^([a-z-]+)="([^"]+)"$/u.exec(override);
            if (match?.[1] === worker) versionId = match[2];
        }
        const entry = world.cf[worker].versions.get(versionId);
        const path = parsed.pathname;
        if (worker === 'chipin-www') {
            return respond(301, {
                Location: `https://chipin.one${path}${parsed.search}`,
                'Strict-Transport-Security': HSTS,
            });
        }
        const isApp = worker === 'chipin-app';
        const base = Object.fromEntries(entry.headers);
        const broken = world.broken.has(versionId);
        if (path === '/')
            return respond(200, base, broken ? 'tampered' : entry.files['index.html']);
        if (isApp && path === '/es') return respond(301, { Location: '/' });
        if (!isApp && path === '/ru/') return respond(200, base, 'ru');
        if (!isApp && path.startsWith('/join/')) {
            return respond(
                200,
                { ...base, 'Referrer-Policy': 'no-referrer', 'X-Robots-Tag': 'noindex' },
                'join',
            );
        }
        if (!isApp && path.endsWith('/') && path !== '/')
            return respond(301, { Location: path.slice(0, -1) });
        if (!isApp && path === '/sitemap.xml')
            return respond(302, { Location: '/sitemap-index.xml' });
        if (!isApp && path === '/index.html') return respond(302, { Location: '/' });
        if (path === '/api/stats')
            return respond(200, { 'Cache-Control': 'private, no-store' }, '{}');
        const file = path.slice(1);
        if (Object.hasOwn(entry.files, file)) {
            const etag = `"${sha256(entry.files[file]).slice(0, 16)}"`;
            if ((init.headers ?? {})['If-None-Match'] === etag) return respond(304, { ETag: etag });
            const type = file.endsWith('.json') ? 'application/json' : 'text/javascript';
            return respond(200, { 'Content-Type': type, ETag: etag }, entry.files[file]);
        }
        return respond(404, {}, 'not found');
    };

    world.deps = {
        repository: REPO,
        owner: OWNER,
        tmpRoot: '',
        git,
        gh,
        wrangler,
        fetch: fetchImpl,
        now: () => world.now,
        sleep: async () => {},
        log: line => world.log.push(line),
        prompt: async question => {
            world.prompts.push(question);
            return world.answers.shift() ?? '';
        },
        readToken: async () => {},
        get q14() {
            return world.q14;
        },
    };
    return world;
};

/**
 * The standard world: v1.1.0 (run 100) is live on all three Workers since the baseline deployment, v1.2.0 (run 200)
 * is uploaded and waits; WORKERS_DRIFT_BASELINE names the live state (baseline phase, no receipt yet). `oldRelease`
 * overrides the options of the v1.1.0 release (its headers or assetlinks, for example).
 */
export const standardWorld = ({ oldRelease = {} } = {}) => {
    const world = createWorld();
    const old = world.release({
        id: 100,
        tag: 'v1.1.0',
        sha: shaOf('b'),
        label: 'old',
        ...oldRelease,
    });
    const baseline = {};
    for (const worker of Object.keys(WORKER_CONFIG)) {
        const deployment = world.deployRaw(worker, [[old.versions[worker], 100]]);
        baseline[worker] = { version_id: old.versions[worker], deployment_id: deployment.id };
    }
    world.variables.set('WORKERS_DRIFT_BASELINE', JSON.stringify(baseline));
    const next = world.release({ id: 200, tag: 'v1.2.0', sha: shaOf('c'), label: 'new' });
    world.old = old.versions;
    world.next = next.versions;
    return world;
};

/** The receipt entries for a state where every Worker runs `versions` of `tag`/`sha` from release run `runId`. */
export const receiptEntries = (world, { versions, tag, sha, runId }) =>
    Object.fromEntries(
        Object.keys(WORKER_CONFIG).map(worker => {
            const files = world.cf[worker].versions.get(versions[worker]).files;
            return [
                worker,
                {
                    version_id: versions[worker],
                    tag,
                    sha,
                    release_run_id: String(runId),
                    cloudflare_deployment_id: world.active(worker).id,
                    index_sha256: files ? sha256(files['index.html']) : null,
                },
            ];
        }),
    );
