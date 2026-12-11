import {
    cpSync,
    mkdirSync,
    mkdtempSync,
    readFileSync,
    renameSync,
    rmSync,
    symlinkSync,
    writeFileSync,
} from 'node:fs';
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { describe, expect, test } from 'vitest';

import {
    assetManifest,
    buildMeta,
    checkArtifact,
    checkReleaseArtifact,
    checkWranglerConfig,
    crossCheckMeta,
    main,
    parseJsonc,
    parseMeta,
    PRODUCTION_WORKERS,
    readVersionUpload,
    releaseEntries,
    serializeManifest,
    WORKERS_DEV_SUBDOMAIN,
    writeAssetManifest,
} from './workers-artifact.mjs';

const SHA = 'a'.repeat(40);
const VERSION = '1234abcd-0000-4000-8000-000000000001';

const write = (root, path, content = 'x') => {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), content);
};

/** A valid artifact for `apps`, optionally with meta.json. */
const artifact = ({ apps = ['app', 'site'], meta = true, pr = '12' } = {}) => {
    const root = mkdtempSync(join(tmpdir(), 'workers-artifact-'));
    for (const app of apps) {
        write(root, `${app}/dist/index.html`, `<html>${app}</html>`);
        write(root, `${app}/dist/.well-known/assetlinks.json`, '[]');
        write(root, `${app}/dist/_headers`, '/*\n  X-Robots-Tag: noindex, nofollow\n');
        write(root, `${app}/worker/worker.js`, 'export default {}');
        write(root, `${app}/worker/README.md`, 'built by wrangler');
        writeAssetManifest(join(root, app, 'dist'), join(root, app, 'asset-manifest.json'));
    }
    if (meta) {
        write(root, 'meta.json', buildMeta({ sha: SHA, pr, scope: apps.join('+') }));
    }
    return root;
};

describe('asset manifest', () => {
    test('maps every asset path to its SHA-256, index.html included, keys sorted', () => {
        const root = artifact({ apps: ['app'], meta: false });
        const manifest = assetManifest(join(root, 'app/dist'));
        expect(Object.keys(manifest)).toEqual([
            '.well-known/assetlinks.json',
            '_headers',
            'index.html',
        ]);
        expect(manifest['index.html']).toMatch(/^[0-9a-f]{64}$/u);
        expect(readFileSync(join(root, 'app/asset-manifest.json'), 'utf8')).toBe(
            serializeManifest(manifest),
        );
    });

    test('refuses a dist without index.html', () => {
        const root = mkdtempSync(join(tmpdir(), 'workers-artifact-'));
        write(root, 'dist/a.js');
        expect(() => writeAssetManifest(join(root, 'dist'), join(root, 'm.json'))).toThrow(
            /no index\.html/u,
        );
    });
});

describe('meta.json', () => {
    test('round-trips and is checked against the event values', () => {
        const meta = parseMeta(buildMeta({ sha: SHA, pr: '7', scope: 'app+site' }));
        expect(crossCheckMeta(meta, { sha: SHA, pr: '7' })).toEqual(meta);
        expect(() => crossCheckMeta(meta, { sha: 'b'.repeat(40), pr: '7' })).toThrow(/event SHA/u);
        expect(() => crossCheckMeta(meta, { sha: SHA, pr: '8' })).toThrow(/event PR/u);
        expect(() => crossCheckMeta(meta, { sha: SHA, pr: null })).toThrow(/event PR/u);
    });

    test.each([
        ['extra key', { sha: SHA, pr: '7', scope: 'app', url: 'x' }],
        ['short SHA', { sha: 'abc', pr: '7', scope: 'app' }],
        ['leading zero PR', { sha: SHA, pr: '07', scope: 'app' }],
        ['numeric PR', { sha: SHA, pr: 7, scope: 'app' }],
        ['unknown scope', { sha: SHA, pr: '7', scope: 'none' }],
        ['scope with junk', { sha: SHA, pr: '7', scope: 'app\n' }],
    ])('refuses %s', (_, meta) => {
        expect(() => parseMeta(JSON.stringify(meta))).toThrow();
    });

    test('a master build has pr null', () => {
        expect(parseMeta(buildMeta({ sha: SHA, pr: null, scope: 'app+site' })).pr).toBeNull();
    });
});

describe('checkArtifact (the allowlist)', () => {
    test('accepts a well-formed preview and development artifact', () => {
        expect(checkArtifact(artifact(), { withMeta: true }).apps).toEqual(['app', 'site']);
        expect(
            checkArtifact(artifact({ meta: false }), { withMeta: false, scope: 'app+site' }).apps,
        ).toEqual(['app', 'site']);
        expect(checkArtifact(artifact({ apps: ['site'] }), { withMeta: true }).apps).toEqual([
            'site',
        ]);
    });

    test.each([
        ['wrangler.json at the top', root => write(root, 'wrangler.json', '{}')],
        ['wrangler.jsonc in the bundle', root => write(root, 'app/worker/wrangler.jsonc', '{}')],
        ['wrangler.json in dist', root => write(root, 'app/dist/wrangler.json', '{}')],
        ['wrangler.toml in dist', root => write(root, 'site/dist/sub/wrangler.toml', '')],
        [
            '.wrangler state in the bundle',
            root => write(root, 'app/worker/.wrangler/deploy/config.json'),
        ],
        ['.wrangler state in dist', root => write(root, 'app/dist/.wrangler/x')],
        ['a stray top-level directory', root => write(root, 'extra/x')],
        ['a stray app entry', root => write(root, 'app/notes.txt')],
        ['an unexpected bundle file', root => write(root, 'app/worker/run.sh')],
        ['a bundle subdirectory', root => write(root, 'app/worker/sub/x.js')],
        ['a dist the manifest does not describe', root => write(root, 'app/dist/new.js')],
        ['a changed asset', root => write(root, 'site/dist/index.html', 'evil')],
        [
            'an app outside the scope',
            root => write(root, 'meta.json', buildMeta({ sha: SHA, pr: '12', scope: 'app' })),
        ],
        ['a symlink in dist', root => symlinkSync('/etc/passwd', join(root, 'app/dist/link'))],
        ['a symlinked bundle', root => symlinkSync('/tmp', join(root, 'site/worker/x.js'))],
        // Review M1: the directories themselves, with a manifest that matches what they point to.
        [
            'a symlinked dist directory',
            root => {
                const real = mkdtempSync(join(tmpdir(), 'workers-real-dist-'));
                cpSync(join(root, 'app/dist'), real, { recursive: true });
                rmSync(join(root, 'app/dist'), { recursive: true });
                symlinkSync(real, join(root, 'app/dist'));
            },
        ],
        [
            'a symlinked worker directory',
            root => {
                const real = mkdtempSync(join(tmpdir(), 'workers-real-worker-'));
                cpSync(join(root, 'site/worker'), real, { recursive: true });
                rmSync(join(root, 'site/worker'), { recursive: true });
                symlinkSync(real, join(root, 'site/worker'));
            },
        ],
        [
            'a symlinked app directory',
            root => {
                const real = join(mkdtempSync(join(tmpdir(), 'workers-real-app-')), 'app');
                renameSync(join(root, 'app'), real);
                symlinkSync(real, join(root, 'app'));
            },
        ],
        // Carried from the PR 1 review: no source map anywhere.
        ['a source map in the bundle', root => write(root, 'app/worker/worker.js.map', '{}')],
        [
            'a source map in dist (manifest updated)',
            root => {
                write(root, 'site/dist/assets/index.js.map', '{}');
                writeAssetManifest(join(root, 'site/dist'), join(root, 'site/asset-manifest.json'));
            },
        ],
        // Review L9: names are printable ASCII only.
        [
            'a name with a newline (manifest updated)',
            root => {
                write(root, 'app/dist/a\n::warning::x.txt');
                writeFileSync(
                    join(root, 'app/asset-manifest.json'),
                    serializeManifest({
                        ...JSON.parse(readFileSync(join(root, 'app/asset-manifest.json'), 'utf8')),
                        'a\n::warning::x.txt': '0'.repeat(64),
                    }),
                );
            },
        ],
        ['a name with a control character', root => write(root, 'site/dist/a\u0007.txt')],
        ['a name outside ASCII', root => write(root, 'site/dist/caf\u00e9.txt')],
    ])('refuses %s', (_, mutate) => {
        const root = artifact();
        mutate(root);
        expect(() => checkArtifact(root, { withMeta: true })).toThrow();
    });

    test('refuses a bundle without worker.js and a preview without meta.json', () => {
        const noMain = artifact({ apps: ['app'] });
        rmSync(join(noMain, 'app/worker/worker.js'));
        expect(() => checkArtifact(noMain, { withMeta: true })).toThrow(/no worker\.js/u);
        const noMeta = artifact({ meta: false });
        expect(() => checkArtifact(noMeta, { withMeta: true })).toThrow(/meta\.json/u);
    });

    test('names the reason for a symlinked dist, a source map and a control character', () => {
        const linked = artifact();
        const real = mkdtempSync(join(tmpdir(), 'workers-real-dist-'));
        cpSync(join(linked, 'app/dist'), real, { recursive: true });
        rmSync(join(linked, 'app/dist'), { recursive: true });
        symlinkSync(real, join(linked, 'app/dist'));
        expect(() => checkArtifact(linked, { withMeta: true })).toThrow(/Symlink app\/dist/u);
        const map = artifact();
        write(map, 'app/worker/worker.js.map', '{}');
        expect(() => checkArtifact(map, { withMeta: true })).toThrow(/Source map/u);
        const control = artifact();
        write(control, 'app/dist/x\ry');
        expect(() => checkArtifact(control, { withMeta: true })).toThrow(/printable ASCII/u);
    });

    test('accepts a dot file such as .assetsignore in dist', () => {
        const root = artifact({ apps: ['app'] });
        write(root, 'app/dist/.assetsignore', '*.map\n.assetsignore\n');
        writeAssetManifest(join(root, 'app/dist'), join(root, 'app/asset-manifest.json'));
        expect(checkArtifact(root, { withMeta: true }).apps).toEqual(['app']);
    });
});

describe('wrangler.jsonc of the trusted ref', () => {
    const config = `// comment with "quotes"
{
    "name": "chipin-app-dev", /* top level is non-prod */
    "main": "cloudflare/worker.ts",
    "vars": { "URL": "https://x//y" },
    "env": {
        "dev": { "name": "chipin-app-dev", },
        "preview": { "name": "chipin-app-preview" },
        "production": { "name": "chipin-app" },
    },
}`;

    test('parses comments and trailing commas without touching strings', () => {
        expect(parseJsonc(config).vars.URL).toBe('https://x//y');
    });

    test('accepts the expected Worker per environment', () => {
        expect(() =>
            checkWranglerConfig(config, { env: 'preview', worker: 'chipin-app-preview' }),
        ).not.toThrow();
        expect(() =>
            checkWranglerConfig(config, { env: 'dev', worker: 'chipin-app-dev' }),
        ).not.toThrow();
    });

    test('refuses a build key, at the top level or in an environment, and a wrong Worker', () => {
        const withBuild = config.replace('"main"', '"build": { "command": "x" },\n    "main"');
        expect(() =>
            checkWranglerConfig(withBuild, { env: 'preview', worker: 'chipin-app-preview' }),
        ).toThrow(/build key/u);
        const envBuild = config.replace(
            '"preview": { "name": "chipin-app-preview" }',
            '"preview": { "name": "chipin-app-preview", "build": {} }',
        );
        expect(() =>
            checkWranglerConfig(envBuild, { env: 'preview', worker: 'chipin-app-preview' }),
        ).toThrow(/build key/u);
        expect(() => checkWranglerConfig(config, { env: 'preview', worker: 'chipin-app' })).toThrow(
            /expected chipin-app/u,
        );
    });
});

test('the workers.dev subdomain is the account one', () => {
    // Must equal WORKERS_DEV_SUBDOMAIN of apps/app/cloudflare/hostClass.ts once PR 1 (#1277) is on master.
    expect(WORKERS_DEV_SUBDOMAIN).toBe('olegbalah');
});

describe("Wrangler's output file", () => {
    const line = entry => JSON.stringify(entry);
    const upload = (overrides = {}) =>
        [
            line({ type: 'wrangler-session', version: 1 }),
            line({
                type: 'version-upload',
                version: 1,
                worker_name: 'chipin-app-preview',
                worker_tag: 'tag',
                version_id: VERSION,
                preview_url: 'https://1234abcd-chipin-app-preview.olegbalah.workers.dev',
                ...overrides,
            }),
        ].join('\n');

    test('reads the version id and preview URL', () => {
        expect(readVersionUpload(upload(), { worker: 'chipin-app-preview' })).toEqual({
            versionId: VERSION,
            previewUrl: 'https://1234abcd-chipin-app-preview.olegbalah.workers.dev',
            subdomain: 'olegbalah',
            aliasUrl: null,
        });
    });

    test.each([
        ['another Worker', { worker_name: 'chipin-app' }],
        ['a malformed version id', { version_id: 'nope' }],
        [
            'a URL of another version',
            { preview_url: 'https://ffffffff-chipin-app-preview.olegbalah.workers.dev' },
        ],
        [
            'a URL with an extra label',
            { preview_url: 'https://1234abcd-chipin-app-preview.a.olegbalah.workers.dev' },
        ],
        [
            'a URL on another workers.dev subdomain',
            { preview_url: 'https://1234abcd-chipin-app-preview.s.workers.dev' },
        ],
        [
            'a URL on another host',
            { preview_url: 'https://1234abcd-chipin-app-preview.olegbalah.workers.dev.evil' },
        ],
    ])('refuses %s', (_, overrides) => {
        expect(() =>
            readVersionUpload(upload(overrides), { worker: 'chipin-app-preview' }),
        ).toThrow();
    });

    test('requires the preview URL on a preview Worker', () => {
        expect(() =>
            readVersionUpload(upload({ preview_url: undefined }), { worker: 'chipin-app-preview' }),
        ).toThrow(/Unexpected preview URL undefined/u);
        expect(() =>
            readVersionUpload(upload({ worker_name: 'chipin-site-preview', preview_url: null }), {
                worker: 'chipin-site-preview',
            }),
        ).toThrow(/Unexpected preview URL null/u);
    });

    test.each(['chipin-app-dev', 'chipin-site-dev'])(
        'accepts no preview URL on %s (Preview URLs off)',
        worker => {
            expect(
                readVersionUpload(upload({ worker_name: worker, preview_url: undefined }), {
                    worker,
                }),
            ).toEqual({ versionId: VERSION, previewUrl: null, subdomain: null, aliasUrl: null });
        },
    );

    test('still checks a preview URL that a dev Worker reports', () => {
        expect(() =>
            readVersionUpload(
                upload({
                    worker_name: 'chipin-app-dev',
                    preview_url: 'https://ffffffff-chipin-app-dev.olegbalah.workers.dev',
                }),
                { worker: 'chipin-app-dev' },
            ),
        ).toThrow(/Unexpected preview URL/u);
    });

    test('version-output writes only the version id for a dev upload', () => {
        const dir = mkdtempSync(join(tmpdir(), 'workers-version-output-'));
        try {
            const file = join(dir, 'out.ndjson');
            const githubOutput = join(dir, 'github-output');
            writeFileSync(file, upload({ worker_name: 'chipin-app-dev', preview_url: undefined }));
            writeFileSync(githubOutput, '');
            main({
                argv: ['version-output', file, 'chipin-app-dev'],
                env: { GITHUB_OUTPUT: githubOutput },
            });
            expect(readFileSync(githubOutput, 'utf8')).toBe(`version_id=${VERSION}\n`);
            expect(() =>
                main({
                    argv: ['version-output', file, 'chipin-app-dev', 'master'],
                    env: { GITHUB_OUTPUT: githubOutput },
                }),
            ).toThrow(/no alias URL/u);
        } finally {
            rmSync(dir, { recursive: true, force: true });
        }
    });

    test('version-output writes the preview and alias URLs for a preview upload', () => {
        const dir = mkdtempSync(join(tmpdir(), 'workers-version-output-'));
        try {
            const file = join(dir, 'out.ndjson');
            const githubOutput = join(dir, 'github-output');
            writeFileSync(file, upload());
            writeFileSync(githubOutput, '');
            main({
                argv: ['version-output', file, 'chipin-app-preview', 'pr-7'],
                env: { GITHUB_OUTPUT: githubOutput },
            });
            expect(readFileSync(githubOutput, 'utf8')).toBe(
                [
                    `version_id=${VERSION}`,
                    'preview_url=https://1234abcd-chipin-app-preview.olegbalah.workers.dev',
                    'alias_url=https://pr-7-chipin-app-preview.olegbalah.workers.dev',
                    '',
                ].join('\n'),
            );
        } finally {
            rmSync(dir, { recursive: true, force: true });
        }
    });

    test('refuses zero or two uploads', () => {
        expect(() => readVersionUpload('', { worker: 'chipin-app-preview' })).toThrow(/found 0/u);
        expect(() =>
            readVersionUpload(`${upload()}\n${upload()}`, { worker: 'chipin-app-preview' }),
        ).toThrow(/found 2/u);
    });
});

describe('the release artifact (release.yml, §6.2)', () => {
    /** A valid release artifact for `targets`: app/site as in a preview artifact, www with only its bundle. */
    const releaseArtifact = targets => {
        const entries = releaseEntries(targets);
        const root = artifact({ apps: entries.filter(entry => entry !== 'www'), meta: false });
        if (entries.includes('www')) write(root, 'www/worker/worker.js', 'export default {}');
        return root;
    };

    test('names the entries of each targets value in the promote order', () => {
        expect(releaseEntries('app+site')).toEqual(['app', 'site', 'www']);
        expect(releaseEntries('app')).toEqual(['app']);
        expect(releaseEntries('site')).toEqual(['site', 'www']);
        expect(() => releaseEntries('www')).toThrow(/Invalid targets/u);
        expect(() => releaseEntries(undefined)).toThrow(/Invalid targets/u);
    });

    test.each(['app+site', 'app', 'site'])(
        'accepts %s and returns the manifest digests',
        targets => {
            const root = releaseArtifact(targets);
            const { entries, digests } = checkReleaseArtifact(root, { targets });
            expect(entries).toEqual(releaseEntries(targets));
            expect(Object.keys(digests)).toEqual(entries.filter(entry => entry !== 'www'));
            for (const [app, digest] of Object.entries(digests)) {
                expect(digest).toMatch(/^[0-9a-f]{64}$/u);
                expect(digest).toBe(
                    createHash('sha256')
                        .update(readFileSync(join(root, app, 'asset-manifest.json')))
                        .digest('hex'),
                );
            }
        },
    );

    test('refuses entries that do not match the targets', () => {
        expect(() => checkReleaseArtifact(releaseArtifact('app+site'), { targets: 'app' })).toThrow(
            /expected app$/u,
        );
        const noWww = artifact({ apps: ['site'], meta: false });
        expect(() => checkReleaseArtifact(noWww, { targets: 'site' })).toThrow(
            /expected site, www/u,
        );
    });

    test('refuses www with assets, a www without worker.js, a source map and a config', () => {
        const assets = releaseArtifact('site');
        write(assets, 'www/dist/index.html');
        expect(() => checkReleaseArtifact(assets, { targets: 'site' })).toThrow(/www\/ holds/u);
        const noMain = releaseArtifact('site');
        renameSync(join(noMain, 'www/worker/worker.js'), join(noMain, 'www/worker/other.js'));
        expect(() => checkReleaseArtifact(noMain, { targets: 'site' })).toThrow(/no worker\.js/u);
        const map = releaseArtifact('app');
        write(map, 'app/dist/assets/index.js.map');
        expect(() => checkReleaseArtifact(map, { targets: 'app' })).toThrow(/Source map/u);
        const config = releaseArtifact('site');
        write(config, 'www/worker/wrangler.json', '{}');
        expect(() => checkReleaseArtifact(config, { targets: 'site' })).toThrow(/Forbidden entry/u);
    });

    test('the prod upload output has no preview URL', () => {
        const upload = (overrides = {}) =>
            JSON.stringify({
                type: 'version-upload',
                worker_name: 'chipin-app',
                version_id: VERSION,
                ...overrides,
            });
        expect(readVersionUpload(upload(), { worker: 'chipin-app', production: true })).toEqual({
            versionId: VERSION,
            previewUrl: null,
            subdomain: null,
            aliasUrl: null,
        });
        expect(() =>
            readVersionUpload(
                upload({ preview_url: 'https://1234abcd-chipin-app.olegbalah.workers.dev' }),
                { worker: 'chipin-app', production: true },
            ),
        ).toThrow(/preview URLs on/u);
        expect(() =>
            readVersionUpload(upload({ worker_name: 'chipin-site' }), {
                worker: 'chipin-app',
                production: true,
            }),
        ).toThrow(/expected chipin-app/u);
        expect(PRODUCTION_WORKERS).toEqual({
            app: 'chipin-app',
            site: 'chipin-site',
            www: 'chipin-www',
        });
    });
});
