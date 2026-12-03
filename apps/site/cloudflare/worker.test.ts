import { readFileSync } from 'node:fs';

import { afterEach, describe, expect, it, vi } from 'vitest';

import {
    DEV_API_ORIGIN,
    type Env,
    handleRequest,
    JOIN_REFERRER_POLICY,
    localeRedirectTarget,
    ROBOTS_HEADER,
    SECURITY_HEADERS,
    STATS_CACHE_CONTROL,
} from './worker';

interface VercelRule {
    source: string;
    destination?: string;
    statusCode?: number;
    has?: unknown[];
    headers?: { key: string; value: string }[];
}

const vercelJson = JSON.parse(readFileSync(new URL('../vercel.json', import.meta.url), 'utf8')) as {
    headers: VercelRule[];
    redirects: VercelRule[];
    rewrites: VercelRule[];
};

const unconditional = (rules: VercelRule[], source: string): VercelRule => {
    const rule = rules.find(entry => entry.source === source && !entry.has);

    if (!rule) {
        throw new Error(`vercel.json has no unconditional rule for ${source}`);
    }
    return rule;
};

const nonCommentLines = (text: string): string[] =>
    text.split('\n').filter(line => line.trim() !== '' && !line.startsWith('#'));

const headersLines = nonCommentLines(readFileSync(new URL('./_headers', import.meta.url), 'utf8'));
const redirectLines = nonCommentLines(
    readFileSync(new URL('./_redirects', import.meta.url), 'utf8'),
);

const firstCall = <T>(calls: T[]): T => {
    const call = calls[0];

    if (call === undefined) {
        throw new Error('expected a call');
    }
    return call;
};

const HOST = 'chipin-site-pilot.example.workers.dev';
const PAGE = '<!doctype html><title>page</title>';
const NOT_FOUND_PAGE = '<!doctype html><title>404</title>';

const createEnv = (allowedHosts = HOST) => {
    const assetsFetch = vi.fn(async (assetRequest: Request) => {
        const { pathname } = new URL(assetRequest.url);

        return ['/ru', '/join/group', '/join/friend'].includes(pathname)
            ? new Response(PAGE, { status: 200, headers: { 'Content-Type': 'text/html' } })
            : new Response(NOT_FOUND_PAGE, {
                  status: 404,
                  headers: { 'Content-Type': 'text/html' },
              });
    });
    const env: Env = { ASSETS: { fetch: assetsFetch }, ALLOWED_HOSTS: allowedHosts };

    return { env, assetsFetch };
};

const request = (path: string, init?: RequestInit, host = HOST) =>
    new Request(`https://${host}${path}`, init);

const expectPilotHeaders = (response: Response, referrerPolicy?: string) => {
    for (const [name, value] of SECURITY_HEADERS) {
        expect(response.headers.get(name)).toBe(
            name === 'Referrer-Policy' && referrerPolicy !== undefined ? referrerPolicy : value,
        );
    }
    expect(response.headers.get('X-Robots-Tag')).toBe('noindex, nofollow');
};

afterEach(() => {
    vi.unstubAllGlobals();
});

describe('pilot config matches apps/site/vercel.json', () => {
    it('sets the /(.*) headers of vercel.json in code, byte for byte and in order', () => {
        expect(SECURITY_HEADERS.map(([key, value]) => ({ key, value }))).toEqual(
            unconditional(vercelJson.headers, '/(.*)').headers,
        );
    });

    it('lists the same headers in _headers /* plus the dev-host X-Robots-Tag', () => {
        expect(headersLines).toEqual([
            '/*',
            ...SECURITY_HEADERS.map(([key, value]) => `  ${key}: ${value}`),
            `  ${ROBOTS_HEADER[0]}: ${ROBOTS_HEADER[1]}`,
        ]);
    });

    it('uses the /join/(.*) Referrer-Policy and the /api/stats Cache-Control of vercel.json', () => {
        const join = unconditional(vercelJson.headers, '/join/(.*)').headers ?? [];
        const stats = unconditional(vercelJson.headers, '/api/stats').headers ?? [];

        expect(join.find(header => header.key === 'Referrer-Policy')?.value).toBe(
            JOIN_REFERRER_POLICY,
        );
        expect(stats.find(header => header.key === 'Cache-Control')?.value).toBe(
            STATS_CACHE_CONTROL,
        );
    });

    it('copies every literal-path redirect of vercel.json into _redirects, in order', () => {
        const literal = vercelJson.redirects.filter(rule => !rule.has && !/[:(]/.test(rule.source));

        expect(redirectLines).toEqual(
            literal
                // `/ru` -> `/ru/` is answered by the Worker (worker.ts).
                .filter(rule => rule.source !== '/ru')
                .map(rule => `${rule.source} ${rule.destination} ${rule.statusCode}`),
        );
    });

    it('has exactly the pattern redirects the Worker or html_handling covers', () => {
        const patterns = vercelJson.redirects
            .filter(rule => rule.has || /[:(]/.test(rule.source))
            .map(rule => rule.source);

        expect(patterns).toEqual([
            '/:path(.*)', // www host: Worker
            '/:path([^/\\\\].*?)/index.html', // html_handling drop-trailing-slash (307)
            '/:locale(es|pt-br|pt-pt|pt-BR|pt-PT){/:path([^/\\\\].*?)}?{/}?', // Worker
        ]);
    });
});

describe('hosts', () => {
    it('redirects www.chipin.one to the apex with path and query', async () => {
        const { env } = createEnv();

        const response = await handleRequest(
            request('/ru/privacy?x=1', undefined, 'www.chipin.one'),
            env,
        );

        expect(response.status).toBe(301);
        expect(response.headers.get('Location')).toBe('https://chipin.one/ru/privacy?x=1');
    });

    it('answers 404 for a host outside ALLOWED_HOSTS without calling the API', async () => {
        const fetchMock = vi.fn();
        vi.stubGlobal('fetch', fetchMock);
        const { env } = createEnv();

        const response = await handleRequest(request('/api/stats', undefined, 'chipin.one'), env);

        expect(response.status).toBe(404);
        expect(fetchMock).not.toHaveBeenCalled();
    });

    it('answers 404 everywhere when ALLOWED_HOSTS is empty', async () => {
        const { env } = createEnv('');

        expect((await handleRequest(request('/ru/'), env)).status).toBe(404);
    });
});

describe('/api/stats proxy', () => {
    it('forwards to the dev API /stats with no-store', async () => {
        const fetchMock = vi.fn(
            async (_input: URL, _init: RequestInit) =>
                new Response('{"groups":1}', {
                    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'max-age=300' },
                }),
        );
        vi.stubGlobal('fetch', fetchMock);
        const { env } = createEnv();

        const response = await handleRequest(request('/api/stats?v=2'), env);

        const [target, init] = firstCall(fetchMock.mock.calls);
        expect(target.href).toBe(`${DEV_API_ORIGIN}/stats?v=2`);
        expect(init.body).toBeNull();
        expect(new Headers(init.headers as HeadersInit).get('x-forwarded-host')).toBe(HOST);
        expect(response.status).toBe(200);
        expect(await response.text()).toBe('{"groups":1}');
        expect(response.headers.get('Cache-Control')).toBe(STATS_CACHE_CONTROL);
        expectPilotHeaders(response);
    });

    it('answers 502 no-store when the dev API is unreachable', async () => {
        vi.stubGlobal(
            'fetch',
            vi.fn(async () => {
                throw new TypeError('network');
            }),
        );
        const { env } = createEnv();

        const response = await handleRequest(request('/api/stats'), env);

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

        const response = await handleRequest(request(path), env);

        expect(response.status).toBe(301);
        expect(response.headers.get('Location')).toBe(location);
    });

    it.each(['/es//evil.example', '/ru/', '/esx'])('does not redirect %s', path => {
        expect(localeRedirectTarget(new URL(`https://${HOST}${path}`))).toBeNull();
    });
});

describe('pages served by the Worker', () => {
    it('serves /ru/ from the /ru page without a redirect', async () => {
        const { env, assetsFetch } = createEnv();

        const response = await handleRequest(request('/ru/'), env);

        expect(response.status).toBe(200);
        expect(await response.text()).toBe(PAGE);
        expect(new URL(firstCall(assetsFetch.mock.calls)[0].url).pathname).toBe('/ru');
        expectPilotHeaders(response);
    });

    it.each([
        ['/join/group/abc123', '/join/group'],
        ['/join/group/abc123/', '/join/group'],
        ['/join/friend/xyz', '/join/friend'],
        ['/join/friend', '/join/friend'],
    ])('serves %s from %s with no-referrer', async (path, asset) => {
        const { env, assetsFetch } = createEnv();

        const response = await handleRequest(request(path), env);

        expect(response.status).toBe(200);
        expect(new URL(firstCall(assetsFetch.mock.calls)[0].url).pathname).toBe(asset);
        expectPilotHeaders(response, JOIN_REFERRER_POLICY);
    });

    it.each(['/join/group/a/b', '/join/team/abc', '/join/'])(
        'answers the 404 page with no-referrer for %s',
        async path => {
            const { env } = createEnv();

            const response = await handleRequest(request(path), env);

            expect(response.status).toBe(404);
            expect(await response.text()).toBe(NOT_FOUND_PAGE);
            expect(response.headers.get('Referrer-Policy')).toBe(JOIN_REFERRER_POLICY);
        },
    );

    it('answers the 404 page with status 404 for any other unmatched path', async () => {
        const { env } = createEnv();

        const response = await handleRequest(request('/missing.js'), env);

        expect(response.status).toBe(404);
        expect(await response.text()).toBe(NOT_FOUND_PAGE);
        expectPilotHeaders(response);
    });

    it('answers a plain 404 for a POST to a page', async () => {
        const { env, assetsFetch } = createEnv();

        const response = await handleRequest(request('/join/group/abc', { method: 'POST' }), env);

        expect(response.status).toBe(404);
        expect(assetsFetch).not.toHaveBeenCalled();
    });
});

describe('R1 fixes', () => {
    it('redirects /ru to /ru/ in the Worker with the pilot headers', async () => {
        const { env, assetsFetch } = createEnv();

        const response = await handleRequest(request('/ru?x=1'), env);

        expect(response.status).toBe(301);
        expect(response.headers.get('Location')).toBe('/ru/?x=1');
        expect(assetsFetch).not.toHaveBeenCalled();
        expectPilotHeaders(response);
    });

    it('passes a 304 of a join page through (browser revalidation)', async () => {
        const assetsFetch = vi.fn(async (_request: Request) => new Response(null, { status: 304 }));
        const env: Env = { ASSETS: { fetch: assetsFetch }, ALLOWED_HOSTS: HOST };

        const response = await handleRequest(
            request('/join/group/abc', { headers: { 'If-None-Match': '"e"' } }),
            env,
        );

        expect(response.status).toBe(304);
        expectPilotHeaders(response, JOIN_REFERRER_POLICY);
    });

    it('passes a redirect of the asset binding through instead of answering 404', async () => {
        const assetsFetch = vi.fn(
            async (_request: Request) =>
                new Response(null, { status: 307, headers: { Location: '/ru' } }),
        );
        const env: Env = { ASSETS: { fetch: assetsFetch }, ALLOWED_HOSTS: HOST };

        const response = await handleRequest(request('/ru/'), env);

        expect(response.status).toBe(307);
        expect(response.headers.get('Location')).toBe('/ru');
    });
});

describe('R2 fixes', () => {
    it.each([301, 302, 304, 307, 308])(
        'answers a plain 404 without Location when the 404 page lookup returns %i',
        async status => {
            const assetsFetch = vi.fn(
                async (_request: Request) =>
                    new Response(null, { status, headers: { Location: '/elsewhere' } }),
            );
            const env: Env = { ASSETS: { fetch: assetsFetch }, ALLOWED_HOSTS: HOST };

            const response = await handleRequest(request('/does-not-exist'), env);

            expect(response.status).toBe(404);
            expect(response.headers.get('Location')).toBeNull();
            expect(await response.text()).toBe('Not Found');
            expectPilotHeaders(response);
        },
    );

    it('keeps no-referrer on the plain 404 of an unmatched /join/ path', async () => {
        const assetsFetch = vi.fn(
            async (_request: Request) =>
                new Response(null, { status: 307, headers: { Location: '/join' } }),
        );
        const env: Env = { ASSETS: { fetch: assetsFetch }, ALLOWED_HOSTS: HOST };

        const response = await handleRequest(request('/join/'), env);

        expect(response.status).toBe(404);
        expect(response.headers.get('Location')).toBeNull();
        expectPilotHeaders(response, JOIN_REFERRER_POLICY);
    });
});
