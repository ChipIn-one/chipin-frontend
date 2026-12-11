// The CI side of the production records (chipin-frontend#1215, docs/architecture/workers-release-flow.md §6.2, PR 4c):
// the context that release-after-promote.yml, release-followup.yml and workers-drift.yml hand to the rules of
// tools/release-promote (receipts.mjs, drift.mjs, github.mjs), so the owner's preflight and these workflows read the
// same receipts, anchors and known versions with the same code. Node built-ins only: the workflows run it from a
// `master` checkout without `npm ci`.
//
// - GitHub: the runner's `gh` with GITHUB_TOKEN (the same client the promote tool uses through the owner's `gh`).
//   Repository variables come from the `vars` context through env, because GITHUB_TOKEN cannot read the variables API.
// - Cloudflare: read-only REST calls with CLOUDFLARE_API_TOKEN_READ (Workers Scripts Read). No wrangler runs here, so
//   no script can move traffic (D7); the token lives only in the `fetch` headers of this module.

import { execFile } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { parseDeployment } from '../tools/release-promote/cloudflare.mjs';
import {
    BASELINE_VARIABLE,
    PRODUCTION_WORKERS,
    Q14,
    REANCHOR_VARIABLE,
    RELEASE_OWNER,
} from '../tools/release-promote/config.mjs';
import { createGitHub, readRunRecord } from '../tools/release-promote/github.mjs';

const CLOUDFLARE_API = 'https://api.cloudflare.com/client/v4';
const ACCOUNT_ID = /^[0-9a-f]{32}$/u;
const MAX_BUFFER = 64 * 1024 * 1024;

const exec = (command, args, env) =>
    new Promise((resolvePromise, reject) => {
        execFile(command, args, { env, maxBuffer: MAX_BUFFER }, (error, stdout, stderr) => {
            if (error) reject(new Error(`${command} ${args[0]} failed: ${String(stderr).trim()}`));
            else resolvePromise(stdout);
        });
    });

/**
 * One workflow-command annotation line (`::error::`, `::warning::`). The message may hold text from a forged Deployment
 * payload, so it is escaped as GitHub's toolkit escapes command data (`%`, CR, LF): a newline can never start a
 * second command such as `::stop-commands::` (review 1325 finding 5).
 */
export const annotation = (level, message) =>
    `::${level}::${String(message).replace(/%/gu, '%25').replace(/\r/gu, '%0D').replace(/\n/gu, '%0A')}`;

/** The repository variables of the drift rules, as the `vars` context passes them (an empty value = unset). */
export const variablesFromEnv = env => ({
    [BASELINE_VARIABLE]: env.WORKERS_DRIFT_BASELINE ? env.WORKERS_DRIFT_BASELINE : null,
    [REANCHOR_VARIABLE]: env.WORKERS_DRIFT_REANCHOR ? env.WORKERS_DRIFT_REANCHOR : null,
});

/**
 * The read-only Cloudflare client: every deployment of a prod Worker (oldest first, parsed as the promote tool parses
 * wrangler's JSON), the active one (the newest), and the `workers_dev` / `preview_urls` settings.
 */
export const createCloudflareRead = ({ fetchImpl, token, accountId }) => {
    if (!ACCOUNT_ID.test(String(accountId ?? '')))
        throw new Error('CLOUDFLARE_ACCOUNT_ID is not an account id');
    if (typeof token !== 'string' || token.length < 20)
        throw new Error('CLOUDFLARE_API_TOKEN_READ is not set');
    const get = async (worker, path) => {
        if (!PRODUCTION_WORKERS.includes(worker)) throw new Error(`${worker} is not a prod Worker`);
        const url = `${CLOUDFLARE_API}/accounts/${accountId}/workers/scripts/${worker}/${path}`;
        const response = await fetchImpl(url, {
            headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
            signal: AbortSignal.timeout(30_000),
        });
        let body = null;
        try {
            body = await response.json();
        } catch {
            body = null;
        }
        if (!response.ok || body?.success !== true) {
            throw new Error(`Cloudflare ${worker}/${path} answered HTTP ${response.status}`);
        }
        return body.result;
    };
    const deployments = async worker => {
        const result = await get(worker, 'deployments');
        const list = Array.isArray(result?.deployments) ? result.deployments : null;
        if (list === null) throw new Error(`Cloudflare ${worker}/deployments is not a list`);
        return list
            .map(entry => parseDeployment(entry, `${worker} deployment`))
            .sort((a, b) => a.createdOn - b.createdOn);
    };
    return {
        deployments,
        /** The active deployment: the newest one (a deployment is immutable; a new one replaces it). */
        status: async worker => {
            const list = await deployments(worker);
            if (list.length === 0) throw new Error(`${worker} has no deployment`);
            return list.at(-1);
        },
        settings: async worker => {
            const result = await get(worker, 'subdomain');
            if (
                typeof result?.enabled !== 'boolean' ||
                typeof result?.previews_enabled !== 'boolean'
            ) {
                throw new Error(`Cloudflare ${worker}/subdomain has no enabled / previews_enabled`);
            }
            return { workersDev: result.enabled, previewUrls: result.previews_enabled };
        },
    };
};

/**
 * The context of one workflow run, the shape tools/release-promote/drift.mjs reads: `{ deps, github, cloudflare,
 * q14, owner, runRecord, tmpRoot }`. `deps` holds git, gh, fetch, now and log; `github.post` writes Deployments and
 * statuses (receipt run only); `variables` replaces the variables API (see above) unless null.
 */
export const createContext = ({ deps, cloudflare, variables = null, q14 = Q14 }) => {
    const base = createGitHub(deps, deps.repository);
    const github = {
        ...base,
        variable: variables === null ? base.variable : async name => variables[name] ?? null,
        /** POST of a JSON body through `gh api --input`; returns the parsed answer. */
        post: async (path, body) => {
            const dir = mkdtempSync(join(deps.tmpRoot, 'post-'));
            try {
                const file = join(dir, 'body.json');
                writeFileSync(file, JSON.stringify(body));
                const text = await deps.gh([
                    'api',
                    '-X',
                    'POST',
                    '-H',
                    'Accept: application/vnd.github+json',
                    path,
                    '--input',
                    file,
                ]);
                return JSON.parse(text);
            } finally {
                rmSync(dir, { recursive: true, force: true });
            }
        },
    };
    const downloads = mkdtempSync(join(deps.tmpRoot, 'records-'));
    const records = new Map();
    return {
        deps,
        github,
        cloudflare,
        q14,
        owner: deps.owner ?? RELEASE_OWNER,
        runRecord: run => {
            if (!records.has(run.id)) records.set(run.id, readRunRecord(github, run, downloads));
            return records.get(run.id);
        },
    };
};

/** The real dependencies of a workflow step: `gh` with GITHUB_TOKEN, git in the checkout, the global fetch. */
export const realDeps = env => {
    if (!env.GITHUB_TOKEN) throw new Error('GITHUB_TOKEN is required');
    const tmpRoot = mkdtempSync(join(env.RUNNER_TEMP || tmpdir(), 'workers-production-'));
    // gh sees GITHUB_TOKEN only; no Cloudflare token reaches a child process.
    const ghEnv = {
        PATH: env.PATH,
        HOME: env.HOME,
        GH_TOKEN: env.GITHUB_TOKEN,
        GH_PROMPT_DISABLED: '1',
    };
    const gitEnv = { PATH: env.PATH, HOME: env.HOME };
    return {
        repository: env.GITHUB_REPOSITORY,
        tmpRoot,
        git: args => exec('git', args, gitEnv),
        gh: args => exec('gh', args, ghEnv),
        fetch: (url, init) => fetch(url, init),
        now: () => Date.now(),
        sleep: ms => new Promise(resolvePromise => setTimeout(resolvePromise, ms)),
        log: line => process.stdout.write(`${line}\n`),
    };
};
