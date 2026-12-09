import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { describe, expect, test } from 'vitest';

import {
    assetManifest,
    buildMeta,
    checkArtifact,
    checkWranglerConfig,
    crossCheckMeta,
    parseJsonc,
    parseMeta,
    readVersionUpload,
    serializeManifest,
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
                preview_url: 'https://1234abcd-chipin-app-preview.sub-domain.workers.dev',
                ...overrides,
            }),
        ].join('\n');

    test('reads the version id and preview URL', () => {
        expect(readVersionUpload(upload(), { worker: 'chipin-app-preview' })).toEqual({
            versionId: VERSION,
            previewUrl: 'https://1234abcd-chipin-app-preview.sub-domain.workers.dev',
            subdomain: 'sub-domain',
            aliasUrl: null,
        });
    });

    test.each([
        ['another Worker', { worker_name: 'chipin-app' }],
        ['a malformed version id', { version_id: 'nope' }],
        [
            'a URL of another version',
            { preview_url: 'https://ffffffff-chipin-app-preview.s.workers.dev' },
        ],
        [
            'a URL with an extra label',
            { preview_url: 'https://1234abcd-chipin-app-preview.a.b.workers.dev' },
        ],
        [
            'a URL on another host',
            { preview_url: 'https://1234abcd-chipin-app-preview.s.workers.dev.evil' },
        ],
    ])('refuses %s', (_, overrides) => {
        expect(() =>
            readVersionUpload(upload(overrides), { worker: 'chipin-app-preview' }),
        ).toThrow();
    });

    test('refuses zero or two uploads', () => {
        expect(() => readVersionUpload('', { worker: 'chipin-app-preview' })).toThrow(/found 0/u);
        expect(() =>
            readVersionUpload(`${upload()}\n${upload()}`, { worker: 'chipin-app-preview' }),
        ).toThrow(/found 2/u);
    });
});
