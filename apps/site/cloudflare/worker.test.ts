// The site Worker (docs/architecture/workers-release-flow.md §3), from the pilot of #1054.
import { readFileSync } from 'node:fs';

import { afterEach, describe, expect, it, vi } from 'vitest';

import { JOIN_REFERRER_POLICY, joinHeaders, securityHeaders, STATS_CACHE_CONTROL } from './headers';
import { DEPLOY_TARGET_OF_CLASS, type HostClass } from './hostClass';
import { type Env, handleRequest, localeRedirectTarget, STATS_URL_OF_CLASS } from './worker';

interface VercelRule {
    source: string;
    has?: unknown[];
}

const vercelJson = JSON.parse(readFileSync(new URL('../vercel.json', import.meta.url), 'utf8')) as {
    redirects: VercelRule[];
};

const SUB = 'example';
const HOST_OF_CLASS: Record<HostClass, string> = {
    prod: 'chipin.one',
    dev: 'dev.chipin.one',
    preview: '0a1b2c3d-chipin-site-preview.example.workers.dev',
};
const DEV_HOST = HOST_OF_CLASS.dev;
const PAGE = '<!doctype html><title>page</title>';
const NOT_FOUND_PAGE = '<!doctype html><title>404</title>';

const firstCall = <T>(calls: T[]): T => {
    const call = calls[0];

    if (call === undefined) {
        throw new Error('expected a call');
    }
    return call;
};

const createEnv = (hostClass: string | undefined = 'dev') => {
    const assetsFetch = vi.fn(async (assetRequest: Request) => {
        const { pathname } = new URL(assetRequest.url);

        return ['/ru', '/join/group', '/join/friend'].includes(pathname)
            ? new Response(PAGE, { status: 200, headers: { 'Content-Type': 'text/html' } })
            : new Response(NOT_FOUND_PAGE, {
                  status: 404,
                  headers: { 'Content-Type': 'text/html' },
              });
    });
    const env: Env = { ASSETS: { fetch: assetsFetch }, WORKER_HOST_CLASS: hostClass };

    return { env, assetsFetch };
};

const request = (path: string, init?: RequestInit, host = DEV_HOST) =>
    new Request(`https://${host}${path}`, init);

const handle = (req: Request, env: Env) => handleRequest(req, env, SUB);

const expectHeaders = (response: Response, headers: ReturnType<typeof securityHeaders>) => {
    for (const [name, value] of headers) {
        expect(response.headers.get(name)).toBe(value);
    }
};

const devHeaders = securityHeaders('development');

afterEach(() => {
    vi.unstubAllGlobals();
});

describe('vercel.json pattern redirects', () => {
    it('has exactly the pattern redirects the Workers, html_handling or _redirects cover', () => {
        const patterns = vercelJson.redirects
            .filter(rule => rule.has || /[:(]/.test(rule.source))
            .map(rule => rule.source);

        expect(patterns).toEqual([
            '/:path(.*)', // www host: the chipin-www Worker (www-redirect.ts)
            '/group/join/:token', // dist/_redirects placeholder row (headers.ts DYNAMIC_REDIRECTS)
            '/friends/join/:token', // dist/_redirects placeholder row (headers.ts DYNAMIC_REDIRECTS)
            '/:path([^/\\\\].*?)/index.html', // html_handling drop-trailing-slash (307)
            '/:locale(es|pt-br|pt-pt|pt-BR|pt-PT){/:path([^/\\\\].*?)}?{/}?', // Worker
        ]);
    });
});

describe('host classes (fail closed)', () => {
    it.each([
        ['prod', 'chipin.one'],
        ['prod', 'site-cutover.chipin.one'],
        ['dev', 'dev.chipin.one'],
        ['dev', 'site-dev.chipin.one'],
        ['preview', HOST_OF_CLASS.preview],
    ])('a %s Worker serves %s', async (hostClass, host) => {
        const { env } = createEnv(hostClass);

        expect((await handle(request('/ru/', undefined, host), env)).status).toBe(200);
    });

    it.each([
        ['prod', 'dev.chipin.one'],
        ['prod', HOST_OF_CLASS.preview],
        ['dev', 'chipin.one'],
        ['dev', HOST_OF_CLASS.preview],
        ['preview', 'chipin.one'],
        ['preview', 'site-dev.chipin.one'],
        ['prod', 'www.chipin.one'],
        ['prod', 'evil.example'],
        ['preview', 'chipin-site-preview.example.workers.dev'],
        [undefined, 'chipin.one'],
        ['', 'dev.chipin.one'],
        ['production', 'chipin.one'],
    ])(
        'a %j Worker answers 404 for %s without calling the API or the assets',
        async (hostClass, host) => {
            const fetchMock = vi.fn();
            vi.stubGlobal('fetch', fetchMock);
            const { env, assetsFetch } = createEnv(hostClass);

            for (const path of ['/api/stats', '/ru/', '/join/group/abc']) {
                const response = await handle(request(path, undefined, host), env);

                expect(response.status).toBe(404);
                expectHeaders(response, securityHeaders(undefined));
            }
            expect(fetchMock).not.toHaveBeenCalled();
            expect(assetsFetch).not.toHaveBeenCalled();
        },
    );
});

describe('plain http (never served)', () => {
    it.each([
        ['prod', 'chipin.one'],
        ['dev', DEV_HOST],
        ['preview', HOST_OF_CLASS.preview],
    ])('a %s Worker answers 404 for http://%s before any routing', async (hostClass, host) => {
        const fetchMock = vi.fn();
        vi.stubGlobal('fetch', fetchMock);
        const { env, assetsFetch } = createEnv(hostClass);

        for (const path of ['/api/stats', '/ru', '/ru/', '/es/x', '/join/group/abc']) {
            const response = await handle(new Request(`http://${host}${path}`), env);

            expect(response.status).toBe(404);
            expect(response.headers.get('Location')).toBeNull();
            expectHeaders(response, securityHeaders(undefined));
        }
        expect(fetchMock).not.toHaveBeenCalled();
        expect(assetsFetch).not.toHaveBeenCalled();
    });
});

describe('/api/stats proxy', () => {
    it.each([
        ['prod', 'https://api.chipin.one/stats'],
        ['dev', 'https://api-dev.chipin.one/stats'],
        ['preview', 'https://api-dev.chipin.one/stats'],
    ] as const)('a %s host goes to %s', async (hostClass, url) => {
        const fetchMock = vi.fn(
            async (_input: URL, _init: RequestInit) =>
                new Response('{"groups":1}', {
                    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'max-age=300' },
                }),
        );
        vi.stubGlobal('fetch', fetchMock);
        const { env } = createEnv(hostClass);
        const host = HOST_OF_CLASS[hostClass];

        const response = await handle(request('/api/stats?v=2', undefined, host), env);

        const [target, init] = firstCall(fetchMock.mock.calls);
        expect(STATS_URL_OF_CLASS[hostClass]).toBe(url);
        expect(target.href).toBe(`${url}?v=2`);
        expect(init.body).toBeNull();
        expect(init.redirect).toBe('manual');
        expect(response.status).toBe(200);
        expect(await response.text()).toBe('{"groups":1}');
        expect(response.headers.get('Cache-Control')).toBe(STATS_CACHE_CONTROL);
        expectHeaders(response, securityHeaders(DEPLOY_TARGET_OF_CLASS[hostClass]));
    });

    it('drops spoofed forwarding and hop-by-hop headers and sets its own', async () => {
        const fetchMock = vi.fn(async (_input: URL, _init: RequestInit) => new Response('{}'));
        vi.stubGlobal('fetch', fetchMock);
        const { env } = createEnv('prod');

        await handle(
            request(
                '/api/stats',
                {
                    headers: {
                        'X-Forwarded-For': '6.6.6.6',
                        'X-Forwarded-Host': 'evil.example',
                        'X-Forwarded-Proto': 'http',
                        'X-Real-IP': '6.6.6.6',
                        Forwarded: 'for=6.6.6.6',
                        Connection: 'keep-alive',
                        'Keep-Alive': 'timeout=5',
                        TE: 'trailers',
                        Trailer: 'Expires',
                        'Transfer-Encoding': 'chunked',
                        Upgrade: 'websocket',
                        Host: 'evil.example',
                        'Proxy-Authorization': 'Basic eA==',
                        'Proxy-Connection': 'keep-alive',
                        'X-Forwarded-Port': '8443',
                        'X-Forwarded-Prefix': '/evil',
                        'X-Forwarded-Ssl': 'off',
                        'X-Forwarded-Server': 'evil.example',
                        'X-Original-Forwarded-For': '6.6.6.6',
                        'True-Client-IP': '6.6.6.6',
                        'X-Client-IP': '6.6.6.6',
                        'X-Cluster-Client-IP': '6.6.6.6',
                        'CF-Connecting-IPv6': '2001:db8::6',
                        'X-Original-URL': '/admin',
                        'X-Rewrite-URL': '/admin',
                        'CF-Connecting-IP': '203.0.113.7',
                        Origin: 'https://chipin.one',
                    },
                },
                'chipin.one',
            ),
            env,
        );

        const headers = new Headers(firstCall(fetchMock.mock.calls)[1].headers);
        expect(headers.get('x-forwarded-for')).toBe('203.0.113.7');
        expect(headers.get('x-forwarded-host')).toBe('chipin.one');
        expect(headers.get('x-forwarded-proto')).toBe('https');
        for (const name of [
            'x-real-ip',
            'forwarded',
            'connection',
            'keep-alive',
            'te',
            'trailer',
            'transfer-encoding',
            'upgrade',
            'host',
            'proxy-authorization',
            'proxy-connection',
            'x-forwarded-port',
            'x-forwarded-prefix',
            'x-forwarded-ssl',
            'x-forwarded-server',
            'x-original-forwarded-for',
            'true-client-ip',
            'x-client-ip',
            'x-cluster-client-ip',
            'cf-connecting-ipv6',
            'x-original-url',
            'x-rewrite-url',
        ]) {
            expect(headers.get(name)).toBeNull();
        }
        // The site never rewrites Origin (only the app preview class does).
        expect(headers.get('origin')).toBe('https://chipin.one');
    });

    it('sends no X-Forwarded-For without CF-Connecting-IP', async () => {
        const fetchMock = vi.fn(async (_input: URL, _init: RequestInit) => new Response('{}'));
        vi.stubGlobal('fetch', fetchMock);
        const { env } = createEnv();

        await handle(request('/api/stats', { headers: { 'X-Forwarded-For': '6.6.6.6' } }), env);

        expect(
            new Headers(firstCall(fetchMock.mock.calls)[1].headers).get('x-forwarded-for'),
        ).toBeNull();
    });

    it('answers 502 no-store when the API is unreachable', async () => {
        vi.stubGlobal(
            'fetch',
            vi.fn(async () => {
                throw new TypeError('network');
            }),
        );
        const { env } = createEnv();

        const response = await handle(request('/api/stats'), env);

        expect(response.status).toBe(502);
        expect(response.headers.get('Cache-Control')).toBe(STATS_CACHE_CONTROL);
    });
});

describe('locale redirects', () => {
    it.each([
        ['/es', '/'],
        ['/pt-br/', '/'],
        ['/es/privacy', '/privacy'],
        ['/pt-PT/use-cases/', '/use-cases'],
    ])('redirects %s to %s', async (path, location) => {
        const { env } = createEnv();

        const response = await handle(request(path), env);

        expect(response.status).toBe(301);
        expect(response.headers.get('Location')).toBe(location);
        expectHeaders(response, devHeaders);
    });

    it.each(['/es//evil.example', '/ru/', '/esx'])('does not redirect %s', path => {
        expect(localeRedirectTarget(new URL(`https://${DEV_HOST}${path}`))).toBeNull();
    });
});

describe('pages served by the Worker', () => {
    it('serves /ru/ from the /ru page without a redirect', async () => {
        const { env, assetsFetch } = createEnv();

        const response = await handle(request('/ru/'), env);

        expect(response.status).toBe(200);
        expect(await response.text()).toBe(PAGE);
        expect(new URL(firstCall(assetsFetch.mock.calls)[0].url).pathname).toBe('/ru');
        expectHeaders(response, devHeaders);
    });

    it('redirects /ru to /ru/', async () => {
        const { env, assetsFetch } = createEnv();

        const response = await handle(request('/ru?x=1'), env);

        expect(response.status).toBe(301);
        expect(response.headers.get('Location')).toBe('/ru/?x=1');
        expect(assetsFetch).not.toHaveBeenCalled();
        expectHeaders(response, devHeaders);
    });

    it.each([
        ['/join/group/abc123', '/join/group'],
        ['/join/group/abc123/', '/join/group'],
        ['/join/friend/xyz', '/join/friend'],
        ['/join/friend', '/join/friend'],
    ])('serves %s from %s with the join headers', async (path, asset) => {
        for (const hostClass of ['prod', 'dev'] as const) {
            const { env, assetsFetch } = createEnv(hostClass);

            const response = await handle(request(path, undefined, HOST_OF_CLASS[hostClass]), env);

            expect(response.status).toBe(200);
            expect(new URL(firstCall(assetsFetch.mock.calls)[0].url).pathname).toBe(asset);
            expectHeaders(response, joinHeaders(DEPLOY_TARGET_OF_CLASS[hostClass]));
            expect(response.headers.get('Referrer-Policy')).toBe(JOIN_REFERRER_POLICY);
            expect(response.headers.get('X-Robots-Tag')).toBe(
                hostClass === 'prod' ? 'noindex' : 'noindex, nofollow',
            );
        }
    });

    it.each(['/join/group/a/b', '/join/team/abc', '/join/'])(
        'answers the 404 page with the join headers for %s',
        async path => {
            const { env } = createEnv('prod');

            const response = await handle(request(path, undefined, 'chipin.one'), env);

            expect(response.status).toBe(404);
            expect(await response.text()).toBe(NOT_FOUND_PAGE);
            expectHeaders(response, joinHeaders('production'));
        },
    );

    it('answers the 404 page with status 404 for any other unmatched path', async () => {
        const { env } = createEnv();

        const response = await handle(request('/missing.js'), env);

        expect(response.status).toBe(404);
        expect(await response.text()).toBe(NOT_FOUND_PAGE);
        expectHeaders(response, devHeaders);
    });

    it('a prod 404 page carries no X-Robots-Tag (as vercel.json on chipin.one)', async () => {
        const { env } = createEnv('prod');

        const response = await handle(request('/missing', undefined, 'chipin.one'), env);

        expect(response.status).toBe(404);
        expect(response.headers.get('X-Robots-Tag')).toBeNull();
    });

    it('answers a plain 404 for a POST to a page', async () => {
        const { env, assetsFetch } = createEnv();

        const response = await handle(request('/join/group/abc', { method: 'POST' }), env);

        expect(response.status).toBe(404);
        expect(assetsFetch).not.toHaveBeenCalled();
    });

    it('passes a 304 of a join page through (browser revalidation)', async () => {
        const assetsFetch = vi.fn(async (_request: Request) => new Response(null, { status: 304 }));
        const env: Env = { ASSETS: { fetch: assetsFetch }, WORKER_HOST_CLASS: 'dev' };

        const response = await handle(
            request('/join/group/abc', { headers: { 'If-None-Match': '"e"' } }),
            env,
        );

        expect(response.status).toBe(304);
        expectHeaders(response, joinHeaders('development'));
    });

    it('passes a redirect of the asset binding through instead of answering 404', async () => {
        const assetsFetch = vi.fn(
            async (_request: Request) =>
                new Response(null, { status: 307, headers: { Location: '/ru' } }),
        );
        const env: Env = { ASSETS: { fetch: assetsFetch }, WORKER_HOST_CLASS: 'dev' };

        const response = await handle(request('/ru/'), env);

        expect(response.status).toBe(307);
        expect(response.headers.get('Location')).toBe('/ru');
    });

    it.each([301, 302, 304, 307, 308])(
        'answers a plain 404 without Location when the 404 page lookup returns %i',
        async status => {
            const assetsFetch = vi.fn(
                async (_request: Request) =>
                    new Response(null, { status, headers: { Location: '/elsewhere' } }),
            );
            const env: Env = { ASSETS: { fetch: assetsFetch }, WORKER_HOST_CLASS: 'dev' };

            const response = await handle(request('/does-not-exist'), env);

            expect(response.status).toBe(404);
            expect(response.headers.get('Location')).toBeNull();
            expect(await response.text()).toBe('Not Found');
            expectHeaders(response, devHeaders);
        },
    );

    it('keeps the join headers on the plain 404 of an unmatched /join/ path', async () => {
        const assetsFetch = vi.fn(
            async (_request: Request) =>
                new Response(null, { status: 307, headers: { Location: '/join' } }),
        );
        const env: Env = { ASSETS: { fetch: assetsFetch }, WORKER_HOST_CLASS: 'dev' };

        const response = await handle(request('/join/'), env);

        expect(response.status).toBe(404);
        expect(response.headers.get('Location')).toBeNull();
        expectHeaders(response, joinHeaders('development'));
    });
});
