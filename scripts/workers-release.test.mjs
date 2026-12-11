import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';

import {
    checkExistingTag,
    main,
    parseAssetManifest,
    parseRecord,
    pickRunRecord,
    qualifiesRun,
    remoteTagCommit,
    serializeRecord,
} from './workers-release.mjs';

// chipin-frontend#1215, docs/architecture/workers-release-flow.md §6.2 (run record, run rules, B1 tag checks).

const SHA = 'a'.repeat(40);
const OTHER = 'b'.repeat(40);
const V1 = '11111111-1111-4111-8111-111111111111';
const V2 = '22222222-2222-4222-8222-222222222222';
const V3 = '33333333-3333-4333-8333-333333333333';
const D1 = 'c'.repeat(64);
const D2 = 'd'.repeat(64);

const record = (overrides = {}) => ({
    tag: 'v1.2.3',
    sha: SHA,
    run_id: '4242',
    run_attempt: 1,
    workers: { 'chipin-app': V1, 'chipin-site': V2, 'chipin-www': V3 },
    assets_sha256: { 'chipin-app': D1, 'chipin-site': D2 },
    ...overrides,
});

const run = (overrides = {}) => ({
    id: 4242,
    path: '.github/workflows/release.yml',
    event: 'workflow_dispatch',
    head_branch: 'master',
    status: 'completed',
    conclusion: 'success',
    run_attempt: 1,
    head_repository: { full_name: 'ChipIn-one/chipin-frontend' },
    actor: { login: 'syllik' },
    triggering_actor: { login: 'syllik' },
    ...overrides,
});

describe('the run record', () => {
    test('round-trips through the canonical writer and the strict reader', () => {
        const text = serializeRecord(record());
        expect(parseRecord(text)).toEqual(record());
        expect(Object.keys(JSON.parse(text))).toEqual([
            'tag',
            'sha',
            'run_id',
            'run_attempt',
            'workers',
            'assets_sha256',
        ]);
    });

    test('accepts the app-only and the site-only records', () => {
        expect(() =>
            parseRecord(
                JSON.stringify(
                    record({ workers: { 'chipin-app': V1 }, assets_sha256: { 'chipin-app': D1 } }),
                ),
            ),
        ).not.toThrow();
        expect(() =>
            parseRecord(
                JSON.stringify(
                    record({
                        workers: { 'chipin-site': V2, 'chipin-www': V3 },
                        assets_sha256: { 'chipin-site': D2 },
                    }),
                ),
            ),
        ).not.toThrow();
    });

    test.each([
        ['an extra key', { extra: 1 }],
        ['a tag with a leading zero', { tag: 'v01.2.3' }],
        ['a short SHA', { sha: 'abc' }],
        ['a numeric run id', { run_id: 4242 }],
        ['attempt 0', { run_attempt: 0 }],
        ['a string attempt', { run_attempt: '1' }],
        ['another Worker', { workers: { 'chipin-app-dev': V1 }, assets_sha256: {} }],
        [
            'a version that is no UUID',
            { workers: { 'chipin-app': 'x' }, assets_sha256: { 'chipin-app': D1 } },
        ],
        [
            'site without www',
            { workers: { 'chipin-site': V2 }, assets_sha256: { 'chipin-site': D2 } },
        ],
        ['www alone', { workers: { 'chipin-www': V3 }, assets_sha256: {} }],
        [
            'a digest for www',
            { assets_sha256: { 'chipin-app': D1, 'chipin-site': D2, 'chipin-www': D1 } },
        ],
        ['a missing digest', { assets_sha256: { 'chipin-app': D1 } }],
        [
            'an uppercase digest',
            { assets_sha256: { 'chipin-app': D1.toUpperCase(), 'chipin-site': D2 } },
        ],
        ['no Worker', { workers: {}, assets_sha256: {} }],
    ])('refuses %s', (_, overrides) => {
        expect(() => parseRecord(JSON.stringify(record(overrides)))).toThrow();
    });

    test('refuses text that is no JSON object', () => {
        expect(() => parseRecord('nope')).toThrow(/not JSON/u);
        expect(() => parseRecord('[]')).toThrow(/not an object/u);
    });
});

describe('asset manifests', () => {
    const manifest = entries => `${JSON.stringify(entries, null, 2)}\n`;
    const digest = text => createHash('sha256').update(text).digest('hex');

    test('accepts a manifest whose bytes match the recorded digest', () => {
        const text = manifest({ 'index.html': D1, 'assets/app.js': D2 });
        expect(parseAssetManifest(text, digest(text))).toEqual({
            'index.html': D1,
            'assets/app.js': D2,
        });
    });

    test.each([
        ['a parent segment', { 'index.html': D1, '../x': D1 }],
        ['a leading slash', { 'index.html': D1, '/x': D1 }],
        ['a dot segment', { 'index.html': D1, './x': D1 }],
        ['a backslash', { 'index.html': D1, 'a\\b': D1 }],
        ['a control character', { 'index.html': D1, 'a\nb': D1 }],
        ['no index.html', { 'a.js': D1 }],
        ['a short digest', { 'index.html': 'abc' }],
    ])('refuses %s', (_, entries) => {
        const text = manifest(entries);
        expect(() => parseAssetManifest(text, digest(text))).toThrow();
    });

    test('refuses bytes that do not match the digest', () => {
        const text = manifest({ 'index.html': D1 });
        expect(() => parseAssetManifest(`${text} `, digest(text))).toThrow(/recorded digest/u);
    });
});

describe('run rules and the latest successful attempt', () => {
    test('a dispatch of release.yml on master by the owner that succeeded qualifies', () => {
        expect(qualifiesRun(run())).toBe(true);
    });

    test.each([
        ['another path', { path: '.github/workflows/other.yml' }],
        ['a push', { event: 'push' }],
        ['a branch', { head_branch: 'feature' }],
        ['a failure', { conclusion: 'failure' }],
        ['a run in progress', { status: 'in_progress', conclusion: null }],
        ['another actor', { actor: { login: 'someone' } }],
        ['a re-run by another actor', { triggering_actor: { login: 'someone' } }],
        ['a fork', { head_repository: { full_name: 'fork/chipin-frontend' } }],
    ])('refuses %s', (_, overrides) => {
        expect(qualifiesRun(run(overrides))).toBe(false);
    });

    test('takes the newest attempt that cites the run, never one newer than the run', () => {
        const first = record({ run_attempt: 1 });
        const second = record({
            run_attempt: 2,
            workers: { 'chipin-app': V2 },
            assets_sha256: { 'chipin-app': D1 },
        });
        expect(
            pickRunRecord(run({ run_attempt: 2 }), [
                { attempt: 1, record: first },
                { attempt: 2, record: second },
            ]),
        ).toBe(second);
        expect(
            pickRunRecord(run({ run_attempt: 1 }), [
                { attempt: 1, record: first },
                { attempt: 2, record: second },
            ]),
        ).toBe(first);
        expect(pickRunRecord(run(), [{ attempt: 1, record: record({ run_id: '1' }) }])).toBeNull();
        expect(
            pickRunRecord(run(), [{ attempt: 1, record: record({ run_attempt: 2 }) }]),
        ).toBeNull();
    });
});

describe('B1 checks of deploy_existing_tag', () => {
    const base = {
        tag: 'v1.2.3',
        tagCommit: SHA,
        onMaster: true,
        vercelDeployments: [
            {
                id: 7,
                environment: 'Production – chipin-frontend',
                creator: { login: 'vercel[bot]' },
                sha: SHA,
            },
        ],
    };

    test('passes a released tag on master and names the evidence', () => {
        expect(checkExistingTag(base)).toEqual({
            verifiedSha: SHA,
            evidence: ['Vercel Production Deployment 7'],
        });
        expect(
            checkExistingTag({
                ...base,
                vercelDeployments: [],
                records: [{ run: run(), record: record() }],
            }).evidence,
        ).toEqual(['release.yml run 4242 (attempt 1)']);
    });

    test('a valid app receipt naming the tag on its commit is evidence (PR 4c); another tag or commit is not', () => {
        const receipt = (workers, id = 11) => ({
            deployment: { id },
            payload: { run_id: '5005', workers },
        });
        expect(
            checkExistingTag({
                ...base,
                vercelDeployments: [],
                validReceipts: [
                    receipt({
                        'chipin-app': { tag: 'v1.0.0', sha: OTHER },
                        'chipin-site': { tag: 'v1.2.3', sha: SHA },
                    }),
                ],
            }).evidence,
        ).toEqual(['valid app receipt 11 (receipt run 5005)']);
        expect(() =>
            checkExistingTag({
                ...base,
                vercelDeployments: [],
                validReceipts: [receipt({ 'chipin-app': { tag: 'v9.9.9', sha: SHA } }, 12)],
            }),
        ).toThrow(/never released/u);
    });

    test('refuses a malformed tag, an unresolved tag and a commit off master', () => {
        expect(() => checkExistingTag({ ...base, tag: 'v1.2' })).toThrow(/does not match/u);
        expect(() => checkExistingTag({ ...base, tag: 'v1.02.3' })).toThrow(/does not match/u);
        expect(() => checkExistingTag({ ...base, tagCommit: null })).toThrow(/does not resolve/u);
        expect(() => checkExistingTag({ ...base, onMaster: false })).toThrow(/not on master/u);
    });

    test('refuses a moved tag: a run record of any run naming the tag on another commit', () => {
        const moved = { run: run({ conclusion: 'failure' }), record: record({ sha: OTHER }) };
        expect(() => checkExistingTag({ ...base, records: [moved] })).toThrow(/moved tag/u);
        // A record of another tag never matters.
        expect(() =>
            checkExistingTag({
                ...base,
                records: [{ run: run(), record: record({ tag: 'v9.9.9', sha: OTHER }) }],
            }),
        ).not.toThrow();
    });

    test('refuses a moved tag: a receipt naming the tag on another commit, top level or per Worker', () => {
        const top = { id: 1, sha: OTHER, payload: { tag: 'v1.2.3', sha: OTHER } };
        expect(() => checkExistingTag({ ...base, receipts: [top] })).toThrow(
            /receipt Deployment 1/u,
        );
        const perWorker = {
            id: 2,
            sha: SHA,
            payload: JSON.stringify({
                tag: 'v1.0.0',
                sha: SHA,
                workers: { 'chipin-site': { tag: 'v1.2.3', sha: OTHER } },
            }),
        };
        expect(() => checkExistingTag({ ...base, receipts: [perWorker] })).toThrow(
            /receipt Deployment 2/u,
        );
        const same = { id: 3, sha: SHA, payload: { tag: 'v1.2.3', sha: SHA } };
        expect(() =>
            checkExistingTag({ ...base, receipts: [same, { id: 4, payload: 'x' }] }),
        ).not.toThrow();
    });

    test('compares the GitHub Release only for a 40-hex target_commitish (review r4 Nit 3)', () => {
        expect(() => checkExistingTag({ ...base, release: { target_commitish: OTHER } })).toThrow(
            /GitHub Release/u,
        );
        expect(() =>
            checkExistingTag({ ...base, release: { target_commitish: 'master' } }),
        ).not.toThrow();
        expect(() =>
            checkExistingTag({ ...base, release: { target_commitish: SHA } }),
        ).not.toThrow();
    });

    test('refuses a tag that was never released (review r6 Nit 4, r7 Nit 3)', () => {
        const never = { ...base, vercelDeployments: [] };
        expect(() => checkExistingTag(never)).toThrow(/never released/u);
        // A GitHub Release, a Vercel Deployment by anyone else, of another environment or commit, and a record of a
        // run that fails the run rules are no evidence.
        expect(() =>
            checkExistingTag({
                ...never,
                release: { target_commitish: SHA },
                vercelDeployments: [
                    {
                        id: 1,
                        environment: 'Production – chipin-frontend',
                        creator: { login: 'github-actions[bot]' },
                        sha: SHA,
                    },
                    {
                        id: 2,
                        environment: 'Production – chipin-site',
                        creator: { login: 'vercel[bot]' },
                        sha: SHA,
                    },
                    {
                        id: 3,
                        environment: 'Production – chipin-frontend',
                        creator: { login: 'vercel[bot]' },
                        sha: OTHER,
                    },
                ],
                records: [
                    { run: run({ actor: { login: 'someone' } }), record: record() },
                    { run: run({ head_branch: 'x' }), record: record() },
                ],
            }),
        ).toThrow(/never released/u);
    });
});

describe('the tag on GitHub', () => {
    const fetchFrom = routes => async url => {
        const path = url.replace('https://api.github.com', '');
        if (!(path in routes)) return { ok: false, status: 404, json: async () => ({}) };
        return { ok: true, status: 200, json: async () => routes[path] };
    };
    const api = routes => ({
        request: async (path, { allow404 } = {}) => {
            const response = await fetchFrom(routes)(`https://api.github.com${path}`);
            if (response.status === 404 && allow404) return null;
            if (!response.ok) throw new Error(`HTTP ${response.status}`);
            return response.json();
        },
    });

    test('resolves a lightweight and an annotated tag to its commit, and a missing tag to null', async () => {
        const repo = '/repos/ChipIn-one/chipin-frontend/git';
        expect(
            await remoteTagCommit(
                api({ [`${repo}/ref/tags/v1.2.3`]: { object: { type: 'commit', sha: SHA } } }),
                'v1.2.3',
            ),
        ).toBe(SHA);
        expect(
            await remoteTagCommit(
                api({
                    [`${repo}/ref/tags/v1.2.3`]: { object: { type: 'tag', sha: OTHER } },
                    [`${repo}/tags/${OTHER}`]: { object: { type: 'commit', sha: SHA } },
                }),
                'v1.2.3',
            ),
        ).toBe(SHA);
        expect(await remoteTagCommit(api({}), 'v1.2.3')).toBeNull();
        await expect(remoteTagCommit(api({}), 'main')).rejects.toThrow(/not a release tag/u);
    });

    test('tag-sha fails when the tag moved', async () => {
        const repo = '/repos/ChipIn-one/chipin-frontend/git';
        const fetchImpl = fetchFrom({
            [`${repo}/ref/tags/v1.2.3`]: { object: { type: 'commit', sha: OTHER } },
        });
        const env = {
            REPOSITORY: 'ChipIn-one/chipin-frontend',
            GITHUB_TOKEN: 't',
            TAG: 'v1.2.3',
            EXPECTED_SHA: SHA,
        };
        await expect(main({ argv: ['tag-sha'], env, fetchImpl })).rejects.toThrow(/the tag moved/u);
        await expect(
            main({ argv: ['tag-sha'], env: { ...env, EXPECTED_SHA: OTHER }, fetchImpl }),
        ).resolves.toBe(OTHER);
    });
});

describe('record CLI', () => {
    const env = {
        TAG: 'v1.2.3',
        SHA,
        RUN_ID: '4242',
        RUN_ATTEMPT: '2',
        TARGETS: 'app+site',
        APP_VERSION: V1,
        SITE_VERSION: V2,
        WWW_VERSION: V3,
        APP_SHA256: D1,
        SITE_SHA256: D2,
    };

    test('writes the record of the uploaded targets and check-record reads it with the manifests', async () => {
        const dir = mkdtempSync(join(tmpdir(), 'release-record-'));
        const written = await main({ argv: ['record', join(dir, 'release-versions.json')], env });
        expect(written.run_attempt).toBe(2);
        expect(parseRecord(readFileSync(join(dir, 'release-versions.json'), 'utf8'))).toEqual(
            written,
        );
        // check-record needs the manifests whose digests the record names.
        const app = `${JSON.stringify({ 'index.html': D1 }, null, 2)}\n`;
        const site = `${JSON.stringify({ 'index.html': D2 }, null, 2)}\n`;
        const digest = text => createHash('sha256').update(text).digest('hex');
        await main({
            argv: ['record', join(dir, 'release-versions.json')],
            env: { ...env, APP_SHA256: digest(app), SITE_SHA256: digest(site) },
        });
        writeFileSync(join(dir, 'chipin-app.asset-manifest.json'), app);
        writeFileSync(join(dir, 'chipin-site.asset-manifest.json'), site);
        await expect(main({ argv: ['check-record', dir], env: {} })).resolves.toMatchObject({
            tag: 'v1.2.3',
        });
        writeFileSync(join(dir, 'chipin-site.asset-manifest.json'), app);
        await expect(main({ argv: ['check-record', dir], env: {} })).rejects.toThrow(
            /recorded digest/u,
        );
    });

    test('refuses versions that do not match the targets', async () => {
        const out = join(mkdtempSync(join(tmpdir(), 'release-record-')), 'r.json');
        await expect(
            main({ argv: ['record', out], env: { ...env, TARGETS: 'app' } }),
        ).rejects.toThrow(/do not match the targets/u);
        await expect(
            main({ argv: ['record', out], env: { ...env, WWW_VERSION: '' } }),
        ).rejects.toThrow(/chipin-www/u);
        await expect(main({ argv: ['record', out], env: { ...env, SHA: 'x' } })).rejects.toThrow(
            /full SHA/u,
        );
    });
});
