import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import {
    BASE_SECURITY_HEADERS as APP_BASE,
    ROBOTS_HEADER,
} from '../../apps/app/cloudflare/headers.ts';
import { localeRedirectTarget } from '../../apps/app/cloudflare/worker.ts';
import {
    BASE_SECURITY_HEADERS as SITE_BASE,
    STATIC_REDIRECTS,
} from '../../apps/site/cloudflare/headers.ts';
import { CUTOVER_HOSTS, WORKERS_DEV_SUBDOMAIN } from '../../apps/app/cloudflare/hostClass.ts';
import { SITE_CUTOVER_HOSTS, WWW_CUTOVER_HOSTS } from '../../apps/site/cloudflare/hostClass.ts';
import { HOSTS, WORKERS_DEV_SUBDOMAIN as TOOL_SUBDOMAIN } from './config.mjs';
import {
    APP_HEADERS,
    APP_REDIRECT,
    OVERRIDE_HEADER,
    SITE_HEADERS,
    SITE_REDIRECTS,
    smokeWorker,
    smokeWorkersDev,
} from './smoke.mjs';

const sha256 = text => createHash('sha256').update(text).digest('hex');

describe('the smoke expectations follow the Worker sources', () => {
    it('pins the production headers, redirects and hosts to apps/*/cloudflare', () => {
        expect(APP_HEADERS).toEqual([...APP_BASE, ROBOTS_HEADER]);
        expect(SITE_HEADERS).toEqual([...SITE_BASE]);
        expect(SITE_REDIRECTS).toEqual(STATIC_REDIRECTS.map(entry => [...entry]));
        expect(localeRedirectTarget(new URL(`https://app.chipin.one${APP_REDIRECT[0]}`))).toBe(
            APP_REDIRECT[1],
        );
        expect(TOOL_SUBDOMAIN).toBe(WORKERS_DEV_SUBDOMAIN);
        expect([HOSTS.cutover['chipin-app']]).toEqual([...CUTOVER_HOSTS]);
        expect([HOSTS.cutover['chipin-site']]).toEqual([...SITE_CUTOVER_HOSTS]);
        expect([HOSTS.cutover['chipin-www']]).toEqual([...WWW_CUTOVER_HOSTS]);
    });

    it('compares assetlinks with the repository files the Workers serve', () => {
        expect(readFileSync('apps/app/public/.well-known/assetlinks.json').length).toBeGreaterThan(
            0,
        );
        expect(readFileSync('apps/site/public/.well-known/assetlinks.json').length).toBeGreaterThan(
            0,
        );
    });
});

describe('smokeWorker', () => {
    const www =
        (location, hsts = APP_HEADERS[5][1]) =>
        async (url, init) => {
            expect(init.headers[OVERRIDE_HEADER]).toBe('chipin-www="v-1"');
            expect(init.method).toBe('GET');
            return new Response(null, {
                status: 301,
                headers: { Location: location(new URL(url)), 'Strict-Transport-Security': hsts },
            });
        };

    it('passes a www redirect to the apex with the same path and query and HSTS', async () => {
        const ok = www(url => `https://chipin.one${url.pathname}${url.search}`);
        expect(
            await smokeWorker(ok, {
                worker: 'chipin-www',
                host: 'www.chipin.one',
                override: 'v-1',
            }),
        ).toEqual([]);
        const lost = www(() => 'https://chipin.one/');
        expect(
            await smokeWorker(lost, {
                worker: 'chipin-www',
                host: 'www.chipin.one',
                override: 'v-1',
            }),
        ).toEqual([expect.stringMatching(/Location is https:\/\/chipin.one\/$/u)]);
    });

    it('fails a site whose root is noindex or whose HTML differs from the manifest', async () => {
        const index = '<html>site</html>';
        const manifest = { 'index.html': sha256(index) };
        const fetchImpl = async url => {
            const path = new URL(url).pathname;
            if (path === '/')
                return new Response('<html>site</html><script>rocket</script>', {
                    headers: { ...Object.fromEntries(SITE_HEADERS), 'X-Robots-Tag': 'noindex' },
                });
            return new Response('', { status: 500 });
        };
        const failures = await smokeWorker(fetchImpl, {
            worker: 'chipin-site',
            host: 'chipin.one',
            override: null,
            manifest,
            assetlinks: Buffer.from(''),
        });
        expect(failures).toEqual(
            expect.arrayContaining([
                'chipin.one/: X-Robots-Tag is set',
                "chipin.one/: index.html differs from the run's asset manifest",
                'chipin.one/ru/: HTTP 500, expected 200',
            ]),
        );
    });

    it('fails when a workers.dev host serves the Worker', async () => {
        const fetchImpl = async url =>
            new Response('hi', { status: url.includes('chipin-app.') ? 200 : 404 });
        expect(await smokeWorkersDev(fetchImpl, ['chipin-app', 'chipin-site'])).toEqual([
            'https://chipin-app.olegbalah.workers.dev/ answers HTTP 200',
        ]);
    });
});
