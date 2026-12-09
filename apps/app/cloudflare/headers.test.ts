// @vitest-environment node
// The `_headers` generator against apps/app/vercel.json, per target and host
// (docs/architecture/workers-release-flow.md §3, "Generated `_headers`").
import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import { DEPLOY_TARGETS, type DeployTarget } from './deployTarget';
import {
    API_CACHE_CONTROL,
    type Header,
    renderHeadersFile,
    securityHeaders,
    workersHeadersPlugin,
} from './headers';
import { DEPLOY_TARGET_OF_CLASS, HOST_CLASSES } from './hostClass';
import { type Env, handleRequest } from './worker';

interface VercelHeaderRule {
    source: string;
    has?: { type: string; value: { eq?: string; suf?: string } }[];
    headers: { key: string; value: string }[];
}

const vercelJson = JSON.parse(readFileSync(new URL('../vercel.json', import.meta.url), 'utf8')) as {
    headers: VercelHeaderRule[];
};

const sourceMatches = (source: string, path: string): boolean => {
    if (source === '/(.*)') {
        return true;
    }
    if (source.endsWith('/:path*')) {
        const prefix = source.slice(0, -'/:path*'.length);

        return path === prefix || path.startsWith(`${prefix}/`);
    }
    if (/[:()*]/.test(source)) {
        throw new Error(`unsupported vercel.json source in this test: ${source}`);
    }
    return source === path;
};

const hostMatches = (rule: VercelHeaderRule, host: string): boolean =>
    (rule.has ?? []).every(condition => {
        if (condition.type !== 'host') {
            throw new Error(`unsupported vercel.json condition: ${condition.type}`);
        }
        const { eq, suf } = condition.value;

        return (eq === undefined || host === eq) && (suf === undefined || host.endsWith(suf));
    });

/** The headers Vercel sends for a host and path: every matching rule, a later value wins. */
const vercelHeaders = (host: string, path: string): Map<string, string> => {
    const result = new Map<string, string>();

    for (const rule of vercelJson.headers) {
        if (sourceMatches(rule.source, path) && hostMatches(rule, host)) {
            for (const { key, value } of rule.headers) {
                result.set(key.toLowerCase(), value);
            }
        }
    }
    return result;
};

/** `_headers` as [path, headers] rules (Cloudflare syntax: a path line, indented headers). */
const parseHeadersFile = (text: string): [string, Header[]][] => {
    const rules: [string, Header[]][] = [];

    for (const line of text.split('\n')) {
        if (line.trim() === '' || line.startsWith('#')) {
            continue;
        }
        if (!line.startsWith(' ')) {
            rules.push([line.trim(), []]);
            continue;
        }
        const separator = line.indexOf(':');

        rules.at(-1)?.[1].push([line.slice(0, separator).trim(), line.slice(separator + 1).trim()]);
    }
    return rules;
};

/** The headers Cloudflare sets on a static asset: every matching rule, repeated names joined. */
const cloudflareHeaders = (file: string, path: string): Map<string, string> => {
    const result = new Map<string, string>();

    for (const [pattern, headers] of parseHeadersFile(file)) {
        const matches = pattern === '/*' || pattern === path;

        if (pattern !== '/*' && /[*:]/.test(pattern)) {
            throw new Error(`unsupported _headers pattern in this test: ${pattern}`);
        }
        if (matches) {
            for (const [name, value] of headers) {
                const key = name.toLowerCase();
                const previous = result.get(key);

                result.set(key, previous === undefined ? value : `${previous}, ${value}`);
            }
        }
    }
    return result;
};

/** The Vercel host whose headers each target must reproduce. */
const VERCEL_HOST_OF_TARGET: Record<DeployTarget, string> = {
    production: 'app.chipin.one',
    development: 'app-dev.chipin.one',
    preview: 'chipin-frontend-git-x-sylliks-projects.vercel.app',
};

const STATIC_PATHS = [
    '/',
    '/index.html',
    '/assets/index-abc.js',
    '/sw.js',
    '/manifest.webmanifest',
    '/.well-known/assetlinks.json',
    '/favicon.svg',
];

const withoutVercelOnly = (headers: Map<string, string>): Map<string, string> =>
    new Map(
        [...headers].filter(
            ([name]) => !name.startsWith('x-vercel-') && !name.startsWith('vercel-'),
        ),
    );

describe('generated _headers per target match vercel.json of the matching host', () => {
    it.each(DEPLOY_TARGETS)('%s', target => {
        const file = renderHeadersFile(target);
        const host = VERCEL_HOST_OF_TARGET[target];

        for (const path of STATIC_PATHS) {
            expect(cloudflareHeaders(file, path), `${host}${path}`).toEqual(
                vercelHeaders(host, path),
            );
        }
    });

    it('a build without a target gets the noindex headers of the dev hosts (fail-safe)', () => {
        const file = renderHeadersFile(undefined);

        for (const path of STATIC_PATHS) {
            expect(cloudflareHeaders(file, path)).toEqual(
                vercelHeaders('app-dev.chipin.one', path),
            );
        }
        expect(cloudflareHeaders(file, '/').get('x-robots-tag')).toBe('noindex, nofollow');
    });

    it('names the target in the file', () => {
        expect(renderHeadersFile('production')).toMatch(/CHIPIN_DEPLOY_TARGET=production/);
    });
});

describe('Worker responses carry the same headers as _headers /*', () => {
    it.each(HOST_CLASSES)('%s class', async hostClass => {
        const target = DEPLOY_TARGET_OF_CLASS[hostClass];
        const host = {
            prod: 'app.chipin.one',
            dev: 'app-dev.chipin.one',
            preview: 'app-preview.chipin.one',
        }[hostClass];
        const env: Env = {
            ASSETS: { fetch: async () => new Response('shell') },
            WORKER_HOST_CLASS: hostClass,
        };
        const slash = parseHeadersFile(renderHeadersFile(target)).find(([path]) => path === '/*');

        expect(slash?.[1]).toEqual(securityHeaders(target));
        for (const path of ['/dashboard', '/missing.png']) {
            const response = await handleRequest(new Request(`https://${host}${path}`), env);
            const vercel = vercelHeaders(VERCEL_HOST_OF_TARGET[target], path);

            for (const [name, value] of securityHeaders(target)) {
                expect(response.headers.get(name)).toBe(value);
                expect(vercel.get(name.toLowerCase())).toBe(value);
            }
        }
    });

    it('keeps the vercel.json /api Cache-Control without the Vercel-only headers', () => {
        const api = withoutVercelOnly(vercelHeaders('app.chipin.one', '/api/users/self'));

        expect(api.get('cache-control')).toBe(API_CACHE_CONTROL);
    });
});

describe('workersHeadersPlugin', () => {
    const emitted = (target: DeployTarget | undefined) => {
        const files: { fileName?: string; source?: unknown }[] = [];
        const plugin = workersHeadersPlugin(target);
        const hook = plugin.generateBundle;

        if (typeof hook !== 'function') {
            throw new TypeError('generateBundle must be a function');
        }
        Reflect.apply(hook, { emitFile: (file: (typeof files)[number]) => files.push(file) }, []);
        return files;
    };

    it('writes dist/_headers for a deploy target', () => {
        expect(emitted('preview')).toEqual([
            expect.objectContaining({ fileName: '_headers', source: renderHeadersFile('preview') }),
        ]);
    });

    it('writes nothing without a target (local, CI and Vercel builds)', () => {
        expect(emitted(undefined)).toEqual([]);
    });
});
