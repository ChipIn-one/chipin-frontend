// The site `_headers` / `_redirects` generator and the Worker headers against apps/site/vercel.json,
// per target and host (docs/architecture/workers-release-flow.md §3, "Generated `_headers`").
import { readFileSync } from 'node:fs';
import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

import { describe, expect, it } from 'vitest';

import { DEPLOY_TARGETS, type DeployTarget } from './deployTarget';
import {
    DYNAMIC_REDIRECTS,
    type Header,
    renderHeadersFile,
    renderRedirectsFile,
    securityHeaders,
    STATIC_REDIRECTS,
    STATS_CACHE_CONTROL,
} from './headers';
import { DEPLOY_TARGET_OF_CLASS, HOST_CLASSES, type HostClass } from './hostClass';
import { type Env, handleRequest } from './worker';
import { workersAssets } from './workersAssets';

interface VercelRule {
    source: string;
    destination?: string;
    statusCode?: number;
    has?: { type: string; value: { eq?: string; suf?: string } }[];
    headers?: { key: string; value: string }[];
}

const vercelJson = JSON.parse(readFileSync(new URL('../vercel.json', import.meta.url), 'utf8')) as {
    headers: VercelRule[];
    redirects: VercelRule[];
};

const sourceMatches = (source: string, path: string): boolean => {
    if (source === '/(.*)') {
        return true;
    }
    if (source.endsWith('/(.*)')) {
        return path.startsWith(source.slice(0, -'(.*)'.length));
    }
    if (/[:()*]/.test(source)) {
        throw new Error(`unsupported vercel.json source in this test: ${source}`);
    }
    return source === path;
};

const hostMatches = (rule: VercelRule, host: string): boolean =>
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
            for (const { key, value } of rule.headers ?? []) {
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
        if (pattern !== '/*' && /[*:]/.test(pattern)) {
            throw new Error(`unsupported _headers pattern in this test: ${pattern}`);
        }
        if (pattern === '/*' || pattern === path) {
            for (const [name, value] of headers) {
                const key = name.toLowerCase();
                const previous = result.get(key);

                result.set(key, previous === undefined ? value : `${previous}, ${value}`);
            }
        }
    }
    return result;
};

const responseHeaders = (response: Response, names: Iterable<string>): Map<string, string> =>
    new Map(
        [...names].flatMap(name => {
            const value = response.headers.get(name);

            return value === null ? [] : [[name, value] as const];
        }),
    );

/** The Vercel hosts whose headers each target must reproduce. */
const VERCEL_HOSTS_OF_TARGET: Record<DeployTarget, string[]> = {
    production: ['chipin.one'],
    development: ['dev.chipin.one', 'site-dev.chipin.one'],
    preview: ['chipin-site-git-x-sylliks-projects.vercel.app'],
};

const WORKER_HOST_OF_CLASS: Record<HostClass, string> = {
    prod: 'chipin.one',
    dev: 'dev.chipin.one',
    preview: '0a1b2c3d-chipin-site-preview.example.workers.dev',
};

const STATIC_PATHS = ['/', '/ru/', '/privacy', '/sitemap-index.xml', '/_astro/x.js', '/robots.txt'];

const ALL_HEADER_NAMES = [
    'content-security-policy',
    'referrer-policy',
    'x-frame-options',
    'x-content-type-options',
    'permissions-policy',
    'strict-transport-security',
    'x-robots-tag',
];

describe('generated _headers per target match vercel.json of the matching hosts', () => {
    it.each(DEPLOY_TARGETS)('%s', target => {
        const file = renderHeadersFile(target);

        for (const host of VERCEL_HOSTS_OF_TARGET[target]) {
            for (const path of STATIC_PATHS) {
                expect(cloudflareHeaders(file, path), `${host}${path}`).toEqual(
                    vercelHeaders(host, path),
                );
            }
        }
    });

    it('production has no X-Robots-Tag outside /join/*', () => {
        expect(cloudflareHeaders(renderHeadersFile('production'), '/').has('x-robots-tag')).toBe(
            false,
        );
    });

    it('a build without a target gets the noindex headers of the dev hosts (fail-safe)', () => {
        const file = renderHeadersFile(undefined);

        for (const path of STATIC_PATHS) {
            expect(cloudflareHeaders(file, path)).toEqual(vercelHeaders('dev.chipin.one', path));
        }
    });
});

describe('Worker responses match vercel.json of the matching hosts', () => {
    const env = (hostClass: HostClass): Env => ({
        ASSETS: {
            fetch: async (request: Request) =>
                ['/ru', '/join/group', '/join/friend'].includes(new URL(request.url).pathname)
                    ? new Response('page', { status: 200 })
                    : new Response('404 page', { status: 404 }),
        },
        WORKER_HOST_CLASS: hostClass,
    });

    it.each(HOST_CLASSES)('%s class', async hostClass => {
        const target = DEPLOY_TARGET_OF_CLASS[hostClass];
        const slash = parseHeadersFile(renderHeadersFile(target)).find(([path]) => path === '/*');

        expect(slash?.[1]).toEqual(securityHeaders(target));
        for (const path of ['/ru/', '/missing', '/join/group/abc', '/join/friend', '/join/x/y']) {
            const response = await handleRequest(
                new Request(`https://${WORKER_HOST_OF_CLASS[hostClass]}${path}`),
                env(hostClass),
                'example',
            );

            for (const host of VERCEL_HOSTS_OF_TARGET[target]) {
                expect(responseHeaders(response, ALL_HEADER_NAMES), `${host}${path}`).toEqual(
                    new Map(
                        [...vercelHeaders(host, path)].filter(([name]) =>
                            ALL_HEADER_NAMES.includes(name),
                        ),
                    ),
                );
            }
        }
    });

    it('keeps the vercel.json /api/stats Cache-Control without the Vercel-only header', () => {
        expect(vercelHeaders('chipin.one', '/api/stats').get('cache-control')).toBe(
            STATS_CACHE_CONTROL,
        );
    });
});

describe('generated _redirects', () => {
    it('lists every literal-path redirect of vercel.json, in order', () => {
        const literal = vercelJson.redirects.filter(
            rule => !rule.has && !/[:(]/.test(rule.source) && rule.source !== '/ru',
        );

        expect(STATIC_REDIRECTS.map(([from, to, status]) => [from, to, status])).toEqual(
            literal.map(rule => [rule.source, rule.destination, rule.statusCode]),
        );
        expect(
            renderRedirectsFile()
                .split('\n')
                .filter(line => line !== '' && !line.startsWith('#')),
        ).toEqual(
            [...STATIC_REDIRECTS, ...DYNAMIC_REDIRECTS].map(
                ([from, to, status]) => `${from} ${to} ${status}`,
            ),
        );
    });

    it('covers every other vercel.json redirect by a placeholder row or the Worker', () => {
        // Answered elsewhere on Workers (see renderRedirectsFile): the Worker and html_handling.
        const NOT_IN_REDIRECTS_FILE = [
            '/:path([^/\\\\].*?)/index.html',
            '/:locale(es|pt-br|pt-pt|pt-BR|pt-PT){/:path([^/\\\\].*?)}?{/}?',
            '/ru',
        ];
        const covered = new Set([
            ...STATIC_REDIRECTS.map(([from]) => from),
            ...NOT_IN_REDIRECTS_FILE,
        ]);
        const placeholder = vercelJson.redirects.filter(
            rule => !rule.has && !covered.has(rule.source),
        );

        expect(vercelJson.redirects.map(rule => rule.source)).toEqual(
            expect.arrayContaining(NOT_IN_REDIRECTS_FILE),
        );
        expect(DYNAMIC_REDIRECTS.map(([from, to, status]) => [from, to, status])).toEqual(
            placeholder.map(rule => [rule.source, rule.destination, rule.statusCode]),
        );
    });

    it('leaves the old invite paths to _redirects, not to the Worker', () => {
        const wrangler = readFileSync(new URL('../wrangler.jsonc', import.meta.url), 'utf8');

        expect(wrangler).not.toMatch(/"\/(?:group|friends)\//);
    });
});

describe('workersAssets integration', () => {
    const build = async (target: DeployTarget | undefined): Promise<Map<string, string>> => {
        const dir = await mkdtemp(join(tmpdir(), 'chipin-site-dist-'));

        try {
            const hook = workersAssets(target).hooks['astro:build:done'];

            if (hook === undefined) {
                throw new Error('astro:build:done hook is missing');
            }
            await Reflect.apply(hook, undefined, [{ dir: pathToFileURL(`${dir}/`) }]);
            const files = await readdir(dir);

            return new Map(
                await Promise.all(
                    files.map(
                        async file => [file, await readFile(join(dir, file), 'utf8')] as const,
                    ),
                ),
            );
        } finally {
            await rm(dir, { recursive: true, force: true });
        }
    };

    it('writes _headers and _redirects for a deploy target', async () => {
        expect(await build('production')).toEqual(
            new Map([
                ['_headers', renderHeadersFile('production')],
                ['_redirects', renderRedirectsFile()],
            ]),
        );
    });

    it('writes nothing without a target (local, CI and Vercel builds)', async () => {
        expect(await build(undefined)).toEqual(new Map());
    });
});
