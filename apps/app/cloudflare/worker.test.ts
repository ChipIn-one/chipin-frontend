// @vitest-environment node
import { readFileSync } from 'node:fs';

import { afterEach, describe, expect, it, vi } from 'vitest';

import {
    API_CACHE_CONTROL,
    DEV_API_ORIGIN,
    type Env,
    handleRequest,
    localeRedirectTarget,
    ROBOTS_HEADER,
    SECURITY_HEADERS,
} from './worker';

interface VercelHeaderRule {
    source: string;
    has?: unknown[];
    headers: { key: string; value: string }[];
}

const vercelJson = JSON.parse(readFileSync(new URL('../vercel.json', import.meta.url), 'utf8')) as {
    headers: VercelHeaderRule[];
};

const vercelRule = (source: string): VercelHeaderRule => {
    const rule = vercelJson.headers.find(entry => entry.source === source && !entry.has);

    if (!rule) {
        throw new Error(`vercel.json has no unconditional header rule for ${source}`);
    }
    return rule;
};

/** `_headers` as path -> [name, value][] (Cloudflare syntax: a path line, indented headers). */
const parseHeadersFile = (text: string): Map<string, [string, string][]> => {
    const rules = new Map<string, [string, string][]>();
    let current: [string, string][] | null = null;

    for (const line of text.split('\n')) {
        if (line.trim() === '' || line.startsWith('#')) {
            continue;
        }
        if (!line.startsWith(' ')) {
            current = [];
            rules.set(line.trim(), current);
            continue;
        }
        const separator = line.indexOf(':');

        current?.push([line.slice(0, separator).trim(), line.slice(separator + 1).trim()]);
    }
    return rules;
};

const headersFile = parseHeadersFile(readFileSync(new URL('./_headers', import.meta.url), 'utf8'));

const firstCall = <T>(calls: T[]): T => {
    const call = calls[0];

    if (call === undefined) {
        throw new Error('expected a call');
    }
    return call;
};

const HOST = 'chipin-app-pilot.example.workers.dev';
const SHELL = '<!doctype html><div id="root"></div>';

const createEnv = (allowedHosts = HOST) => {
    const assetsFetch = vi.fn(
        async (_request: Request) =>
            new Response(SHELL, { status: 200, headers: { 'Content-Type': 'text/html' } }),
    );
    const env: Env = { ASSETS: { fetch: assetsFetch }, ALLOWED_HOSTS: allowedHosts };

    return { env, assetsFetch };
};

const request = (path: string, init?: RequestInit, host = HOST) =>
    new Request(`https://${host}${path}`, init);

const expectPilotHeaders = (response: Response) => {
    for (const [name, value] of SECURITY_HEADERS) {
        expect(response.headers.get(name)).toBe(value);
    }
    expect(response.headers.get('X-Robots-Tag')).toBe('noindex, nofollow');
};

afterEach(() => {
    vi.unstubAllGlobals();
});

describe('pilot headers match apps/app/vercel.json', () => {
    it('sets the /(.*) headers of vercel.json in code, byte for byte and in order', () => {
        expect(SECURITY_HEADERS.map(([key, value]) => ({ key, value }))).toEqual(
            vercelRule('/(.*)').headers,
        );
    });

    it('lists the same /(.*) headers in _headers /* plus the dev-host X-Robots-Tag', () => {
        expect(headersFile.get('/*')).toEqual([
            ...SECURITY_HEADERS.map(([key, value]) => [key, value]),
            [...ROBOTS_HEADER],
        ]);
    });

    it('uses the vercel.json X-Robots-Tag of the dev hosts', () => {
        const devHostRule = vercelJson.headers.find(
            entry =>
                entry.source === '/(.*)' &&
                JSON.stringify(entry.has ?? null).includes('app-dev.chipin.one'),
        );

        expect(devHostRule?.headers).toEqual([{ key: ROBOTS_HEADER[0], value: ROBOTS_HEADER[1] }]);
    });

    it.each(['/.well-known/assetlinks.json', '/manifest.webmanifest', '/sw.js'])(
        'copies the %s rule into _headers',
        source => {
            expect(headersFile.get(source)).toEqual(
                vercelRule(source).headers.map(({ key, value }) => [key, value]),
            );
        },
    );

    it('keeps the vercel.json /api Cache-Control without the Vercel-only headers', () => {
        const apiRule = vercelRule('/api/:path*');

        expect(apiRule.headers.find(header => header.key === 'Cache-Control')?.value).toBe(
            API_CACHE_CONTROL,
        );
        expect(headersFile.has('/api/*')).toBe(false);
    });
});

describe('host allowlist (fail closed)', () => {
    it('answers 404 for a host outside ALLOWED_HOSTS without calling the API or the assets', async () => {
        const fetchMock = vi.fn();
        vi.stubGlobal('fetch', fetchMock);
        const { env, assetsFetch } = createEnv();

        const response = await handleRequest(
            request('/api/users/self', undefined, 'evil.example'),
            env,
        );

        expect(response.status).toBe(404);
        expectPilotHeaders(response);
        expect(fetchMock).not.toHaveBeenCalled();
        expect(assetsFetch).not.toHaveBeenCalled();
    });

    it('answers 404 everywhere when ALLOWED_HOSTS is empty', async () => {
        const { env } = createEnv('');

        expect((await handleRequest(request('/dashboard'), env)).status).toBe(404);
    });

    it('accepts any host of a comma-separated list, case-insensitively', async () => {
        const { env } = createEnv(` other.example , ${HOST.toUpperCase()} `);

        expect((await handleRequest(request('/dashboard'), env)).status).toBe(200);
    });
});

describe('/api proxy', () => {
    it('forwards to the dev API with path, query, method, body and headers', async () => {
        const fetchMock = vi.fn(
            async (_input: URL, _init: RequestInit) =>
                new Response('{"ok":true}', {
                    status: 201,
                    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'max-age=60' },
                }),
        );
        vi.stubGlobal('fetch', fetchMock);
        const { env } = createEnv();

        const response = await handleRequest(
            request('/api/groups/1/expenses?limit=5', {
                method: 'POST',
                body: '{"amount":1}',
                headers: { Authorization: 'Bearer t', Cookie: 'a=b' },
            }),
            env,
        );

        expect(fetchMock).toHaveBeenCalledTimes(1);
        const [target, init] = firstCall(fetchMock.mock.calls);
        expect(target.href).toBe(`${DEV_API_ORIGIN}/groups/1/expenses?limit=5`);
        expect(init.method).toBe('POST');
        expect(init.redirect).toBe('manual');
        expect(init.body).not.toBeNull();
        const headers = new Headers(init.headers);
        expect(headers.get('authorization')).toBe('Bearer t');
        expect(headers.get('cookie')).toBe('a=b');
        expect(headers.get('host')).toBeNull();
        expect(headers.get('x-forwarded-host')).toBe(HOST);
        expect(headers.get('x-forwarded-proto')).toBe('https');
        expect(response.status).toBe(201);
        expect(await response.text()).toBe('{"ok":true}');
        expect(response.headers.get('Cache-Control')).toBe(API_CACHE_CONTROL);
        expect(response.headers.get('Content-Type')).toBe('application/json');
        expectPilotHeaders(response);
    });

    it('sends no body for GET and maps a bare /api to the API root', async () => {
        const fetchMock = vi.fn(async (_input: URL, _init: RequestInit) => new Response('ok'));
        vi.stubGlobal('fetch', fetchMock);
        const { env } = createEnv();

        await handleRequest(request('/api'), env);

        const [target, init] = firstCall(fetchMock.mock.calls);
        expect(target.href).toBe(`${DEV_API_ORIGIN}/`);
        expect(init.body).toBeNull();
    });

    it('keeps a doubled slash on the dev API origin (no open proxy)', async () => {
        const fetchMock = vi.fn(async (_input: URL, _init: RequestInit) => new Response('ok'));
        vi.stubGlobal('fetch', fetchMock);
        const { env } = createEnv();

        await handleRequest(request('/api//evil.example/x'), env);

        const [target] = firstCall(fetchMock.mock.calls);
        expect(target.origin).toBe(DEV_API_ORIGIN);
        expect(target.pathname).toBe('//evil.example/x');
    });

    it('never targets the production API', async () => {
        const fetchMock = vi.fn(async (_input: URL, _init: RequestInit) => new Response('ok'));
        vi.stubGlobal('fetch', fetchMock);
        const { env } = createEnv();

        for (const path of [
            '/api/x',
            '/api/%2F%2Fapi.chipin.one',
            '/api/..%2F..%2Fx',
            '/api/@api.chipin.one',
        ]) {
            await handleRequest(request(path), env);
        }
        for (const [target] of fetchMock.mock.calls) {
            expect(target.origin).toBe(DEV_API_ORIGIN);
        }
    });

    it('passes an upstream redirect through instead of following it', async () => {
        vi.stubGlobal(
            'fetch',
            vi.fn(
                async () =>
                    new Response(null, {
                        status: 302,
                        headers: { Location: 'https://accounts.example/o' },
                    }),
            ),
        );
        const { env } = createEnv();

        const response = await handleRequest(request('/api/auth/google'), env);

        expect(response.status).toBe(302);
        expect(response.headers.get('Location')).toBe('https://accounts.example/o');
        expect(response.headers.get('Cache-Control')).toBe(API_CACHE_CONTROL);
    });

    it('answers 502 no-store when the dev API is unreachable', async () => {
        vi.stubGlobal(
            'fetch',
            vi.fn(async () => {
                throw new TypeError('network');
            }),
        );
        const { env } = createEnv();

        const response = await handleRequest(request('/api/users/self'), env);

        expect(response.status).toBe(502);
        expect(response.headers.get('Cache-Control')).toBe(API_CACHE_CONTROL);
        expectPilotHeaders(response);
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
        const { env } = createEnv();

        const response = await handleRequest(request(path), env);

        expect(response.status).toBe(301);
        expect(response.headers.get('Location')).toBe(location);
        expectPilotHeaders(response);
    });

    it.each(['/es//evil.example', '/es/\\evil.example', '/esx', '/de/x', '/ES/x'])(
        'does not redirect %s',
        path => {
            expect(localeRedirectTarget(new URL(`https://${HOST}${path}`))).toBeNull();
        },
    );
});

describe('fallback for requests that match no asset', () => {
    it.each(['/', '/dashboard', '/groups/1/expenses', '/join/group/abc'])(
        'serves the shell for %s',
        async path => {
            const { env, assetsFetch } = createEnv();

            const response = await handleRequest(request(path), env);

            expect(response.status).toBe(200);
            expect(await response.text()).toBe(SHELL);
            expect(new URL(firstCall(assetsFetch.mock.calls)[0].url).pathname).toBe('/');
            expectPilotHeaders(response);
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
        const { env, assetsFetch } = createEnv();

        const response = await handleRequest(request(path), env);

        expect(response.status).toBe(404);
        expect(assetsFetch).not.toHaveBeenCalled();
        expectPilotHeaders(response);
    });

    it('answers 404 for a POST to an app path', async () => {
        const { env } = createEnv();

        expect((await handleRequest(request('/dashboard', { method: 'POST' }), env)).status).toBe(
            404,
        );
    });
});

describe('browser revalidation (R1 B1)', () => {
    it('passes a 304 of the shell through instead of answering 404', async () => {
        const assetsFetch = vi.fn(async (_request: Request) => new Response(null, { status: 304 }));
        const env: Env = { ASSETS: { fetch: assetsFetch }, ALLOWED_HOSTS: HOST };

        const response = await handleRequest(
            request('/dashboard', { headers: { 'If-None-Match': '"abc"' } }),
            env,
        );

        expect(response.status).toBe(304);
        expect(firstCall(assetsFetch.mock.calls)[0].headers.get('If-None-Match')).toBe('"abc"');
        expectPilotHeaders(response);
    });
});
