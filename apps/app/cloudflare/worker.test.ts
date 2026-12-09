// @vitest-environment node
// The app Worker (docs/architecture/workers-release-flow.md §3, §5.3), from the pilot of #1054.
import { afterEach, describe, expect, it, vi } from 'vitest';

import { API_CACHE_CONTROL, securityHeaders } from './headers';
import { DEPLOY_TARGET_OF_CLASS, type HostClass } from './hostClass';
import {
    API_ORIGIN_OF_CLASS,
    type Env,
    handleRequest,
    localeRedirectTarget,
    PREVIEW_ORIGIN,
    shouldRewriteOrigin,
} from './worker';

const SUB = 'example';
const PROD_HOST = 'app.chipin.one';
const DEV_HOST = 'app-dev.chipin.one';
const PREVIEW_HOST = 'app-preview.chipin.one';
const VERSION_HOST = '0a1b2c3d-chipin-app-preview.example.workers.dev';
const OTHER_VERSION_HOST = 'ffffffff-chipin-app-preview.example.workers.dev';
const SHELL = '<!doctype html><div id="root"></div>';

const HOST_OF_CLASS: Record<HostClass, string> = {
    prod: PROD_HOST,
    dev: DEV_HOST,
    preview: VERSION_HOST,
};

const firstCall = <T>(calls: T[]): T => {
    const call = calls[0];

    if (call === undefined) {
        throw new Error('expected a call');
    }
    return call;
};

const createEnv = (hostClass: string | undefined) => {
    const assetsFetch = vi.fn(
        async (_request: Request) =>
            new Response(SHELL, { status: 200, headers: { 'Content-Type': 'text/html' } }),
    );
    const env: Env = { ASSETS: { fetch: assetsFetch }, WORKER_HOST_CLASS: hostClass };

    return { env, assetsFetch };
};

const request = (host: string, path: string, init?: RequestInit) =>
    new Request(`https://${host}${path}`, init);

const handle = (req: Request, env: Env) => handleRequest(req, env, SUB);

const stubUpstream = (response = () => new Response('ok')) => {
    const fetchMock = vi.fn(async (_input: URL, _init: RequestInit) => response());

    vi.stubGlobal('fetch', fetchMock);
    return fetchMock;
};

const upstreamCall = (fetchMock: ReturnType<typeof stubUpstream>) => {
    const [target, init] = firstCall(fetchMock.mock.calls);

    return { target, headers: new Headers(init.headers), init };
};

/** Exactly the headers of the target: the `_headers` `/*` rule of headers.ts. */
const expectTargetHeaders = (response: Response, hostClass: HostClass | undefined) => {
    const target = hostClass === undefined ? undefined : DEPLOY_TARGET_OF_CLASS[hostClass];

    for (const [name, value] of securityHeaders(target)) {
        expect(response.headers.get(name)).toBe(value);
    }
};

afterEach(() => {
    vi.unstubAllGlobals();
});

describe('host classes (fail closed)', () => {
    it.each([
        ['prod', PROD_HOST],
        ['prod', 'app-cutover.chipin.one'],
        ['dev', DEV_HOST],
        ['preview', PREVIEW_HOST],
        ['preview', VERSION_HOST],
    ])('a %s Worker serves %s', async (hostClass, host) => {
        const { env } = createEnv(hostClass);

        expect((await handle(request(host, '/dashboard'), env)).status).toBe(200);
    });

    it.each([
        // each Worker accepts only its own class
        ['prod', DEV_HOST],
        ['prod', PREVIEW_HOST],
        ['prod', VERSION_HOST],
        ['dev', PROD_HOST],
        ['dev', PREVIEW_HOST],
        ['dev', VERSION_HOST],
        ['preview', PROD_HOST],
        ['preview', DEV_HOST],
        ['preview', 'app-cutover.chipin.one'],
        // unknown hosts
        ['prod', 'evil.example'],
        ['preview', 'chipin-app-preview.example.workers.dev'],
        ['preview', 'abc-chipin-app-preview.other.workers.dev'],
        ['dev', 'chipin-app-dev.example.workers.dev'],
        ['prod', 'chipin-app.example.workers.dev'],
        // a Worker without a valid class
        [undefined, PROD_HOST],
        ['', DEV_HOST],
        ['production', PROD_HOST],
    ])(
        'a %j Worker answers 404 for %s without calling the API or the assets',
        async (hostClass, host) => {
            const fetchMock = stubUpstream();
            const { env, assetsFetch } = createEnv(hostClass);

            for (const path of ['/api/users/self', '/dashboard', '/es/x']) {
                const response = await handle(request(host, path), env);

                expect(response.status).toBe(404);
                expectTargetHeaders(response, undefined);
            }
            expect(fetchMock).not.toHaveBeenCalled();
            expect(assetsFetch).not.toHaveBeenCalled();
        },
    );
});

describe('/api upstream by host class', () => {
    it.each([
        ['prod', PROD_HOST, 'https://api.chipin.one'],
        ['prod', 'app-cutover.chipin.one', 'https://api.chipin.one'],
        ['dev', DEV_HOST, 'https://api-dev.chipin.one'],
        ['preview', PREVIEW_HOST, 'https://api-dev.chipin.one'],
        ['preview', VERSION_HOST, 'https://api-dev.chipin.one'],
    ] as const)('%s host %s goes to %s', async (hostClass, host, origin) => {
        const fetchMock = stubUpstream();
        const { env } = createEnv(hostClass);

        await handle(request(host, '/api/users/self?x=1'), env);

        expect(upstreamCall(fetchMock).target.href).toBe(`${origin}/users/self?x=1`);
        expect(API_ORIGIN_OF_CLASS[hostClass]).toBe(origin);
    });

    it('forwards path, query, method, body and the client headers', async () => {
        const fetchMock = stubUpstream(
            () =>
                new Response('{"ok":true}', {
                    status: 201,
                    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'max-age=60' },
                }),
        );
        const { env } = createEnv('dev');

        const response = await handle(
            request(DEV_HOST, '/api/groups/1/expenses?limit=5', {
                method: 'POST',
                body: '{"amount":1}',
                headers: { Authorization: 'Bearer t', Cookie: 'a=b' },
            }),
            env,
        );

        const { target, headers, init } = upstreamCall(fetchMock);
        expect(target.href).toBe('https://api-dev.chipin.one/groups/1/expenses?limit=5');
        expect(init.method).toBe('POST');
        expect(init.redirect).toBe('manual');
        expect(init.body).not.toBeNull();
        expect(headers.get('authorization')).toBe('Bearer t');
        expect(headers.get('cookie')).toBe('a=b');
        expect(response.status).toBe(201);
        expect(await response.text()).toBe('{"ok":true}');
        expect(response.headers.get('Cache-Control')).toBe(API_CACHE_CONTROL);
        expect(response.headers.get('Content-Type')).toBe('application/json');
        expectTargetHeaders(response, 'dev');
    });

    it('sends no body for GET and maps a bare /api to the API root', async () => {
        const fetchMock = stubUpstream();
        const { env } = createEnv('prod');

        await handle(request(PROD_HOST, '/api'), env);

        const { target, init } = upstreamCall(fetchMock);
        expect(target.href).toBe('https://api.chipin.one/');
        expect(init.body).toBeNull();
    });

    it.each(['prod', 'dev', 'preview'] as const)(
        'keeps every %s path on the API origin of its class (no open proxy)',
        async hostClass => {
            const fetchMock = stubUpstream();
            const { env } = createEnv(hostClass);

            for (const path of [
                '/api//evil.example/x',
                '/api/%2F%2Fapi.chipin.one',
                '/api/..%2F..%2Fx',
                '/api/@api.chipin.one',
                '/api/@evil.example',
            ]) {
                await handle(request(HOST_OF_CLASS[hostClass], path), env);
            }
            for (const [target] of fetchMock.mock.calls) {
                expect(target.origin).toBe(API_ORIGIN_OF_CLASS[hostClass]);
            }
        },
    );

    it.each(['dev', 'preview'] as const)('never sends the %s class to the prod API', hostClass => {
        expect(API_ORIGIN_OF_CLASS[hostClass]).not.toBe('https://api.chipin.one');
    });

    it('passes an upstream redirect through instead of following it', async () => {
        stubUpstream(
            () =>
                new Response(null, {
                    status: 302,
                    headers: { Location: 'https://accounts.example/o' },
                }),
        );
        const { env } = createEnv('dev');

        const response = await handle(request(DEV_HOST, '/api/auth/google'), env);

        expect(response.status).toBe(302);
        expect(response.headers.get('Location')).toBe('https://accounts.example/o');
        expect(response.headers.get('Cache-Control')).toBe(API_CACHE_CONTROL);
    });

    it('answers 502 no-store when the API is unreachable', async () => {
        vi.stubGlobal(
            'fetch',
            vi.fn(async () => {
                throw new TypeError('network');
            }),
        );
        const { env } = createEnv('prod');

        const response = await handle(request(PROD_HOST, '/api/users/self'), env);

        expect(response.status).toBe(502);
        expect(response.headers.get('Cache-Control')).toBe(API_CACHE_CONTROL);
        expectTargetHeaders(response, 'prod');
    });
});

describe('proxy header hygiene (spoofed forwarding headers)', () => {
    const SPOOFED = {
        'X-Forwarded-For': '6.6.6.6',
        'X-Forwarded-Host': 'evil.example',
        'X-Forwarded-Proto': 'http',
        'X-Real-IP': '6.6.6.6',
        Forwarded: 'for=6.6.6.6;host=evil.example;proto=http',
        Connection: 'keep-alive, X-Custom',
        'Keep-Alive': 'timeout=5',
        TE: 'trailers',
        Trailer: 'Expires',
        Upgrade: 'websocket',
        'Transfer-Encoding': 'chunked',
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
    };

    it.each(['prod', 'dev', 'preview'] as const)(
        'a %s Worker drops the client values and sets its own',
        async hostClass => {
            const fetchMock = stubUpstream();
            const { env } = createEnv(hostClass);
            const host = HOST_OF_CLASS[hostClass];

            await handle(
                request(host, '/api/users/self', {
                    headers: { ...SPOOFED, 'CF-Connecting-IP': '203.0.113.7', Cookie: 'a=b' },
                }),
                env,
            );

            const { headers } = upstreamCall(fetchMock);
            expect(headers.get('x-forwarded-for')).toBe('203.0.113.7');
            expect(headers.get('x-forwarded-host')).toBe(host);
            expect(headers.get('x-forwarded-proto')).toBe('https');
            expect(headers.get('host')).toBeNull();
            for (const name of [
                'x-real-ip',
                'forwarded',
                'connection',
                'keep-alive',
                'te',
                'trailer',
                'transfer-encoding',
                'upgrade',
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
            expect(headers.get('cookie')).toBe('a=b');
        },
    );

    it('sends no X-Forwarded-For without CF-Connecting-IP, even when the client sent one', async () => {
        const fetchMock = stubUpstream();
        const { env } = createEnv('dev');

        await handle(
            request(DEV_HOST, '/api/users/self', { headers: { 'X-Forwarded-For': '6.6.6.6' } }),
            env,
        );

        expect(upstreamCall(fetchMock).headers.get('x-forwarded-for')).toBeNull();
    });
});

describe('plain http (never served)', () => {
    it.each([
        ['prod', PROD_HOST],
        ['dev', DEV_HOST],
        ['preview', PREVIEW_HOST],
        ['preview', VERSION_HOST],
    ] as const)(
        'a %s Worker answers 404 for http://%s before any routing',
        async (hostClass, host) => {
            const fetchMock = stubUpstream();
            const { env, assetsFetch } = createEnv(hostClass);

            for (const path of ['/api/users/self', '/dashboard', '/es/x']) {
                const response = await handle(new Request(`http://${host}${path}`), env);

                expect(response.status).toBe(404);
                expectTargetHeaders(response, undefined);
            }
            expect(fetchMock).not.toHaveBeenCalled();
            expect(assetsFetch).not.toHaveBeenCalled();
        },
    );

    it('does not rewrite (or forward) an http version host request with its own http Origin', async () => {
        const fetchMock = stubUpstream();
        const { env } = createEnv('preview');

        const response = await handle(
            new Request(`http://${VERSION_HOST}/api/auth/refresh`, {
                method: 'POST',
                headers: { Origin: `http://${VERSION_HOST}`, 'Sec-Fetch-Site': 'same-origin' },
            }),
            env,
        );

        expect(response.status).toBe(404);
        expect(fetchMock).not.toHaveBeenCalled();
    });
});

describe('Origin rewrite (spec §5.3)', () => {
    const originAfter = async (hostClass: HostClass, host: string, headers: HeadersInit) => {
        const fetchMock = stubUpstream();
        const { env } = createEnv(hostClass);

        await handle(request(host, '/api/auth/refresh', { method: 'POST', headers }), env);
        return upstreamCall(fetchMock).headers.get('origin');
    };

    it.each([
        ['same-origin', { Origin: `https://${VERSION_HOST}`, 'Sec-Fetch-Site': 'same-origin' }],
        ['no Sec-Fetch-Site', { Origin: `https://${VERSION_HOST}` }],
    ])('rewrites a preview version host request with %s', async (_name, headers) => {
        expect(await originAfter('preview', VERSION_HOST, headers)).toBe(PREVIEW_ORIGIN);
    });

    it('keeps the fixed preview host as it is', async () => {
        expect(await originAfter('preview', PREVIEW_HOST, { Origin: PREVIEW_ORIGIN })).toBe(
            PREVIEW_ORIGIN,
        );
    });

    it.each([
        [
            'cross-site',
            { Origin: 'https://evil.example', 'Sec-Fetch-Site': 'cross-site' },
            'https://evil.example',
        ],
        [
            'cross-site with a forged own Origin',
            { Origin: `https://${VERSION_HOST}`, 'Sec-Fetch-Site': 'cross-site' },
            `https://${VERSION_HOST}`,
        ],
        [
            'same-site',
            { Origin: `https://${VERSION_HOST}`, 'Sec-Fetch-Site': 'same-site' },
            `https://${VERSION_HOST}`,
        ],
        ['null', { Origin: 'null' }, 'null'],
        ['absent', {}, null],
        [
            'upper case',
            { Origin: `https://${VERSION_HOST.toUpperCase()}` },
            `https://${VERSION_HOST.toUpperCase()}`,
        ],
        ['a trailing slash', { Origin: `https://${VERSION_HOST}/` }, `https://${VERSION_HOST}/`],
        ['http', { Origin: `http://${VERSION_HOST}` }, `http://${VERSION_HOST}`],
        [
            'another preview label',
            { Origin: `https://${OTHER_VERSION_HOST}` },
            `https://${OTHER_VERSION_HOST}`,
        ],
        ['the fixed preview host', { Origin: PREVIEW_ORIGIN }, PREVIEW_ORIGIN],
    ])('passes a preview request with a %s Origin unchanged', async (_name, headers, expected) => {
        expect(await originAfter('preview', VERSION_HOST, headers)).toBe(expected);
    });

    it.each([
        ['prod', PROD_HOST],
        ['prod', 'app-cutover.chipin.one'],
        ['dev', DEV_HOST],
    ] as const)('a %s Worker never rewrites (%s)', async (hostClass, host) => {
        expect(
            await originAfter(hostClass, host, {
                Origin: `https://${host}`,
                'Sec-Fetch-Site': 'same-origin',
            }),
        ).toBe(`https://${host}`);
    });

    it('decides from the request origin only', () => {
        const url = new URL(`https://${VERSION_HOST}/api/x`);

        expect(
            shouldRewriteOrigin(
                new Request(url, { headers: { Origin: `https://${VERSION_HOST}` } }),
                url,
            ),
        ).toBe(true);
        expect(
            shouldRewriteOrigin(
                new Request(url, { headers: { Origin: `https://${VERSION_HOST}:443` } }),
                url,
            ),
        ).toBe(false);
    });
});

describe('locale redirects (vercel.json 301)', () => {
    it.each([
        ['/es', '/'],
        ['/es/', '/'],
        ['/es/groups/1', '/groups/1'],
        ['/es/groups/1/', '/groups/1'],
        ['/pt-br/login?locale=ru', '/login?locale=ru'],
        ['/pt-PT/a/b', '/a/b'],
    ])('redirects %s to %s', async (path, location) => {
        const { env } = createEnv('dev');

        const response = await handle(request(DEV_HOST, path), env);

        expect(response.status).toBe(301);
        expect(response.headers.get('Location')).toBe(location);
        expectTargetHeaders(response, 'dev');
    });

    it.each(['/es//evil.example', '/es/\\evil.example', '/esx', '/de/x', '/ES/x'])(
        'does not redirect %s',
        path => {
            expect(localeRedirectTarget(new URL(`https://${DEV_HOST}${path}`))).toBeNull();
        },
    );
});

describe('fallback for requests that match no asset', () => {
    it.each(['/', '/dashboard', '/groups/1/expenses', '/join/group/abc'])(
        'serves the shell for %s',
        async path => {
            const { env, assetsFetch } = createEnv('prod');

            const response = await handle(request(PROD_HOST, path), env);

            expect(response.status).toBe(200);
            expect(await response.text()).toBe(SHELL);
            expect(new URL(firstCall(assetsFetch.mock.calls)[0].url).pathname).toBe('/');
            expectTargetHeaders(response, 'prod');
        },
    );

    it.each([
        '/assets/does-not-exist.js',
        '/assets/x',
        '/missing.png',
        '/a/b.json',
        '/.well-known/missing',
        '/_vercel/insights/script.js',
    ])('answers 404 for %s', async path => {
        const { env, assetsFetch } = createEnv('dev');

        const response = await handle(request(DEV_HOST, path), env);

        expect(response.status).toBe(404);
        expect(assetsFetch).not.toHaveBeenCalled();
        expectTargetHeaders(response, 'dev');
    });

    it('answers 404 for a POST to an app path', async () => {
        const { env } = createEnv('dev');

        expect(
            (await handle(request(DEV_HOST, '/dashboard', { method: 'POST' }), env)).status,
        ).toBe(404);
    });

    it('passes a 304 of the shell through instead of answering 404', async () => {
        const assetsFetch = vi.fn(async (_request: Request) => new Response(null, { status: 304 }));
        const env: Env = { ASSETS: { fetch: assetsFetch }, WORKER_HOST_CLASS: 'dev' };

        const response = await handle(
            request(DEV_HOST, '/dashboard', { headers: { 'If-None-Match': '"abc"' } }),
            env,
        );

        expect(response.status).toBe(304);
        expect(firstCall(assetsFetch.mock.calls)[0].headers.get('If-None-Match')).toBe('"abc"');
        expectTargetHeaders(response, 'dev');
    });
});
