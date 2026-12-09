// chipin-www: the www -> apex redirect (docs/architecture/workers-release-flow.md §7).
import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import { securityHeaders } from './headers';
import { APEX_ORIGIN, type Env, handleRequest } from './www-redirect';

const vercelJson = JSON.parse(readFileSync(new URL('../vercel.json', import.meta.url), 'utf8')) as {
    redirects: { source: string; destination: string; statusCode: number; has?: unknown[] }[];
};

const PROD: Env = { WORKER_HOST_CLASS: 'prod' };
const HSTS = 'max-age=63072000; includeSubDomains; preload';

const redirect = (url: string, env: Env = PROD, init?: RequestInit) =>
    handleRequest(new Request(url, init), env, 'example');

describe('www -> apex', () => {
    it('mirrors the www rule of apps/site/vercel.json', () => {
        const rule = vercelJson.redirects.find(entry => entry.source === '/:path(.*)');

        expect(rule).toEqual({
            source: '/:path(.*)',
            has: [{ type: 'host', value: { eq: 'www.chipin.one' } }],
            destination: `${APEX_ORIGIN}/:path`,
            statusCode: 301,
        });
    });

    it.each([
        ['https://www.chipin.one/', 'https://chipin.one/'],
        ['https://www.chipin.one/ru/?a=1', 'https://chipin.one/ru/?a=1'],
        ['https://www.chipin.one/privacy', 'https://chipin.one/privacy'],
        [
            'https://WWW.chipin.one/join/group/abc?x=1&y=2',
            'https://chipin.one/join/group/abc?x=1&y=2',
        ],
        ['https://www-cutover.chipin.one/ru/?a=1', 'https://chipin.one/ru/?a=1'],
        ['https://www.chipin.one//evil.example', 'https://chipin.one//evil.example'],
    ])('%s -> 301 %s with HSTS', (url, location) => {
        const response = redirect(url);

        expect(response.status).toBe(301);
        expect(response.headers.get('Location')).toBe(location);
        expect(new URL(response.headers.get('Location') ?? '').origin).toBe(APEX_ORIGIN);
        expect(response.headers.get('Strict-Transport-Security')).toBe(HSTS);
    });

    it('redirects every method', () => {
        expect(redirect('https://www.chipin.one/x', PROD, { method: 'POST' }).status).toBe(301);
    });

    it.each([
        ['another host', 'https://chipin.one/', PROD],
        ['a look-alike host', 'https://www.chipin.one.evil.example/', PROD],
        ['a workers.dev host', 'https://chipin-www.example.workers.dev/', PROD],
        ['a version host', 'https://abc-chipin-www.example.workers.dev/', PROD],
        ['the non-prod top level', 'https://www.chipin.one/', { WORKER_HOST_CLASS: 'dev' }],
        ['a Worker without a class', 'https://www.chipin.one/', {}],
    ])('answers 404 for %s', (_name, url, env) => {
        const response = redirect(url, env);

        expect(response.status).toBe(404);
        expect(response.headers.get('Location')).toBeNull();
        for (const [name, value] of securityHeaders(undefined)) {
            expect(response.headers.get(name)).toBe(value);
        }
    });
});
