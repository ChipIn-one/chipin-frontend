import { createHash } from 'node:crypto';

import { describe, expect, it } from 'vitest';

import {
    BASE_SECURITY_HEADERS as APP_BASE,
    ROBOTS_HEADER,
} from '../../apps/app/cloudflare/headers.ts';
import { CUTOVER_HOSTS, WORKERS_DEV_SUBDOMAIN } from '../../apps/app/cloudflare/hostClass.ts';
import { localeRedirectTarget } from '../../apps/app/cloudflare/worker.ts';
import {
    BASE_SECURITY_HEADERS as SITE_BASE,
    STATIC_REDIRECTS,
} from '../../apps/site/cloudflare/headers.ts';
import { SITE_CUTOVER_HOSTS, WWW_CUTOVER_HOSTS } from '../../apps/site/cloudflare/hostClass.ts';
import { HOSTS, WORKERS_DEV_SUBDOMAIN as TOOL_SUBDOMAIN } from './config.mjs';
import {
    APP_REDIRECT,
    HSTS,
    INVARIANT_CSP_DIRECTIVES,
    INVARIANT_HEADERS,
    OVERRIDE_HEADER,
    PRESENT_HEADERS,
    SITE_REDIRECT_PROBES,
    smokeWorker,
    smokeWorkersDev,
} from './smoke.mjs';

const sha256 = text => createHash('sha256').update(text).digest('hex');

describe('the release-invariant smoke expectations hold for the current Worker sources', () => {
    it('finds every invariant header, CSP directive and redirect probe in apps/*/cloudflare', () => {
        for (const sources of [[...APP_BASE, ROBOTS_HEADER], [...SITE_BASE]]) {
            const headers = new Map(sources);
            for (const [name, value] of INVARIANT_HEADERS) expect(headers.get(name)).toBe(value);
            for (const name of PRESENT_HEADERS) expect(headers.get(name)).toBeTruthy();
            const csp = headers
                .get('Content-Security-Policy')
                .split(';')
                .map(directive => directive.trim());
            for (const directive of INVARIANT_CSP_DIRECTIVES) expect(csp).toContain(directive);
        }
        expect(ROBOTS_HEADER[1]).toMatch(/\bnoindex\b/u);
        const redirects = STATIC_REDIRECTS.map(([from, to]) => `${from} ${to}`);
        for (const [from, to] of SITE_REDIRECT_PROBES) expect(redirects).toContain(`${from} ${to}`);
        expect(localeRedirectTarget(new URL(`https://app.chipin.one${APP_REDIRECT[0]}`))).toBe(
            APP_REDIRECT[1],
        );
        expect(TOOL_SUBDOMAIN).toBe(WORKERS_DEV_SUBDOMAIN);
        expect([HOSTS.cutover['chipin-app']]).toEqual([...CUTOVER_HOSTS]);
        expect([HOSTS.cutover['chipin-site']]).toEqual([...SITE_CUTOVER_HOSTS]);
        expect([HOSTS.cutover['chipin-www']]).toEqual([...WWW_CUTOVER_HOSTS]);
    });
});

describe('smokeWorker', () => {
    const www =
        (location, hsts = HSTS) =>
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
                    headers: { ...Object.fromEntries(SITE_BASE), 'X-Robots-Tag': 'noindex' },
                });
            return new Response('', { status: 500 });
        };
        const failures = await smokeWorker(fetchImpl, {
            worker: 'chipin-site',
            host: 'chipin.one',
            override: null,
            manifest,
        });
        expect(failures).toEqual(
            expect.arrayContaining([
                'chipin.one/: X-Robots-Tag is set',
                "chipin.one/: index.html differs from the run's asset manifest",
                'chipin.one/ru/: HTTP 500, expected 200',
            ]),
        );
    });

    /** An app Worker that serves `files` with `headers` on `/` (a minimal fake of one version). */
    const appFetch =
        ({ files, headers }) =>
        async url => {
            const path = new URL(url).pathname;
            if (path === '/') return new Response(files['index.html'], { headers });
            if (path === APP_REDIRECT[0])
                return new Response(null, { status: 302, headers: { Location: APP_REDIRECT[1] } });
            if (path === '/api/stats') return new Response('{}');
            const file = path.slice(1);
            if (!Object.hasOwn(files, file)) return new Response('', { status: 404 });
            const etag = `"${sha256(files[file])}"`;
            return new Response(files[file], {
                headers: { 'Content-Type': 'application/json', ETag: etag },
            });
        };
    const manifestOf = files =>
        Object.fromEntries(Object.entries(files).map(([path, body]) => [path, sha256(body)]));

    it('passes an older release whose CSP, Permissions-Policy and assetlinks differ from master (review B1)', async () => {
        const files = {
            'index.html': '<html>old</html>',
            '.well-known/assetlinks.json': '[{"old":true}]',
        };
        const headers = Object.fromEntries([
            ...APP_BASE.map(([name, value]) => [
                name,
                name === 'Content-Security-Policy'
                    ? value.replace(/'sha256-[^']+'/u, "'sha256-older='")
                    : name === 'Permissions-Policy'
                      ? 'camera=()'
                      : value,
            ]),
            ROBOTS_HEADER,
        ]);
        const failures = await smokeWorker(appFetch({ files, headers }), {
            worker: 'chipin-app',
            host: 'app.chipin.one',
            override: null,
            manifest: manifestOf(files),
        });
        expect(failures).toEqual([]);
    });

    it('fails a release that drops an invariant security property or serves other assetlinks', async () => {
        const files = { 'index.html': '<html>x</html>', '.well-known/assetlinks.json': '[]' };
        const headers = Object.fromEntries(
            APP_BASE.filter(([name]) => name !== 'Permissions-Policy').map(([name, value]) => [
                name,
                name === 'Content-Security-Policy'
                    ? value.replace("frame-ancestors 'none'", 'frame-ancestors *')
                    : name === 'X-Frame-Options'
                      ? 'SAMEORIGIN'
                      : value,
            ]),
        );
        const failures = await smokeWorker(appFetch({ files, headers }), {
            worker: 'chipin-app',
            host: 'app.chipin.one',
            override: null,
            manifest: { ...manifestOf(files), '.well-known/assetlinks.json': sha256('[1]') },
        });
        expect(failures).toEqual(
            expect.arrayContaining([
                'app.chipin.one/: X-Frame-Options is "SAMEORIGIN"',
                'app.chipin.one/: Permissions-Policy is missing',
                expect.stringMatching(/lacks frame-ancestors 'none'/u),
                'app.chipin.one/: X-Robots-Tag is not noindex',
                "app.chipin.one/.well-known/assetlinks.json: differs from the run's asset manifest",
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
