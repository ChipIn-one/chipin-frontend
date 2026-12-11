// The smoke of promote steps 4 and 6 (§6.2): the same checks with the version override header on every request
// (assets included) before the promote, and without it after. Prod data is only read: GET requests only.
//
// The tool runs from the `master` tip, but the version under test may be an older tag (a rollback) or a tag cut before
// `master` changed its headers, redirects or assetlinks (review 1324 B1). So the smoke never compares the tag's build
// with `master`'s exact values: file bodies (`index.html`, assets, `.well-known/assetlinks.json`) are compared with
// the run's asset manifest (the tag's own build), and headers and redirects only with release-invariant properties.
// smoke.test.mjs pins those invariants to the current sources in apps/{app,site}/cloudflare.

import { createHash } from 'node:crypto';

import { WORKERS_DEV_SUBDOMAIN } from './config.mjs';

export const OVERRIDE_HEADER = 'Cloudflare-Workers-Version-Overrides';

export const HSTS = 'max-age=63072000; includeSubDomains; preload';

/** Security headers with the same exact value in every release, on every app and site response. */
export const INVARIANT_HEADERS = Object.freeze([
    ['Strict-Transport-Security', HSTS],
    ['X-Frame-Options', 'DENY'],
    ['X-Content-Type-Options', 'nosniff'],
    ['Referrer-Policy', 'strict-origin-when-cross-origin'],
]);
/** Headers every release sets with a value that may change between releases (only presence is checked). */
export const PRESENT_HEADERS = Object.freeze(['Permissions-Policy']);
/** Content-Security-Policy directives every release keeps (the script hashes and sources may change). */
export const INVARIANT_CSP_DIRECTIVES = Object.freeze([
    "frame-ancestors 'none'",
    "object-src 'none'",
]);

/**
 * Site redirects of apps/site/cloudflare/headers.ts STATIC_REDIRECTS that every release keeps (only the target is
 * compared; any redirect status passes, so a 301/302 change between releases does not block a rollback).
 */
export const SITE_REDIRECT_PROBES = Object.freeze([
    ['/sitemap.xml', '/sitemap-index.xml'],
    ['/index.html', '/'],
]);
const REDIRECT_STATUSES = new Set([301, 302, 307, 308]);

/** A locale path the app Worker redirects (apps/app/cloudflare/worker.ts localeRedirectTarget). */
export const APP_REDIRECT = Object.freeze(['/es', '/']);
/** The read-only API call: the public stats endpoint, through each Worker's `/api` proxy. */
export const API_PROBE = '/api/stats';
export const JOIN_PROBE = '/join/group/release-smoke';
export const WWW_PROBE = '/release-smoke/path?probe=1';
const ASSETLINKS = '.well-known/assetlinks.json';
/** Files in `dist` that configure the Worker and are never served. */
const NOT_SERVED = new Set(['_headers', '_redirects']);
const CONCURRENCY = 8;

const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');

const sameLocation = (location, host, path) =>
    location === path || location === `https://${host}${path}`;

/**
 * Runs the smoke of one Worker on `host`. `override` is the version id for the override header, or null after the
 * promote. `manifest` is the run's asset manifest (null for `chipin-www`). Returns the list of failures (empty when
 * the smoke passed). "Version label = tag" (§6.2 step 4) is covered by the manifest: findCandidate checks the
 * version's Cloudflare tag and message against the record, and every served body here against the record's manifest.
 */
export const smokeWorker = async (fetchImpl, { worker, host, override, manifest }) => {
    const failures = [];
    const headers = override ? { [OVERRIDE_HEADER]: `${worker}="${override}"` } : {};
    const get = async (path, extra = {}) => {
        try {
            const response = await fetchImpl(`https://${host}${path}`, {
                method: 'GET',
                redirect: 'manual',
                headers: { ...headers, ...extra },
            });
            const body = Buffer.from(await response.arrayBuffer());
            return { status: response.status, headers: response.headers, body };
        } catch (error) {
            failures.push(
                `${host}${path}: ${error instanceof Error ? error.message : String(error)}`,
            );
            return null;
        }
    };
    const expectStatus = (response, path, status) => {
        if (response && response.status !== status)
            failures.push(`${host}${path}: HTTP ${response.status}, expected ${status}`);
        return response?.status === status;
    };
    const expectRedirect = (response, path, to) => {
        if (!response) return;
        if (!REDIRECT_STATUSES.has(response.status)) {
            failures.push(`${host}${path}: HTTP ${response.status}, expected a redirect`);
        } else if (!sameLocation(response.headers.get('Location'), host, to)) {
            failures.push(
                `${host}${path}: Location is ${String(response.headers.get('Location'))}`,
            );
        }
    };
    const expectSecurityHeaders = (response, path) => {
        for (const [name, value] of INVARIANT_HEADERS) {
            const actual = response.headers.get(name);
            if (actual !== value)
                failures.push(`${host}${path}: ${name} is ${JSON.stringify(actual)}`);
        }
        for (const name of PRESENT_HEADERS) {
            if (!response.headers.get(name)) failures.push(`${host}${path}: ${name} is missing`);
        }
        const csp = response.headers.get('Content-Security-Policy');
        const directives = new Set(
            String(csp ?? '')
                .split(';')
                .map(directive => directive.trim().replace(/\s+/gu, ' '))
                .filter(Boolean),
        );
        for (const directive of INVARIANT_CSP_DIRECTIVES) {
            if (!directives.has(directive))
                failures.push(
                    `${host}${path}: Content-Security-Policy lacks ${directive} (${JSON.stringify(csp)})`,
                );
        }
    };
    const expectNoRobots = (response, path) => {
        if (response.headers.get('X-Robots-Tag') !== null)
            failures.push(`${host}${path}: X-Robots-Tag is set`);
    };

    if (worker === 'chipin-www') {
        const response = await get(WWW_PROBE);
        if (expectStatus(response, WWW_PROBE, 301)) {
            if (response.headers.get('Location') !== `https://chipin.one${WWW_PROBE}`) {
                failures.push(
                    `${host}${WWW_PROBE}: Location is ${String(response.headers.get('Location'))}`,
                );
            }
            if (response.headers.get('Strict-Transport-Security') !== HSTS)
                failures.push(`${host}${WWW_PROBE}: no HSTS`);
        }
        return failures;
    }

    const isApp = worker === 'chipin-app';
    const root = await get('/');
    if (expectStatus(root, '/', 200)) {
        expectSecurityHeaders(root, '/');
        if (isApp) {
            // The production app is noindex in every release (apps/app/cloudflare/headers.ts ROBOTS_BY_TARGET).
            if (!/\bnoindex\b/u.test(String(root.headers.get('X-Robots-Tag'))))
                failures.push(`${host}/: X-Robots-Tag is not noindex`);
        } else expectNoRobots(root, '/');
        // The HTML body, not only headers: catches zone rewrites (Email Obfuscation, Rocket Loader, analytics).
        if (sha256(root.body) !== manifest['index.html'])
            failures.push(`${host}/: index.html differs from the run's asset manifest`);
    }
    if (isApp) {
        const [from, to] = APP_REDIRECT;
        expectRedirect(await get(from), from, to);
    } else {
        const ru = await get('/ru/');
        if (expectStatus(ru, '/ru/', 200)) expectNoRobots(ru, '/ru/');
        const join = await get(JOIN_PROBE);
        if (expectStatus(join, JOIN_PROBE, 200)) {
            if (!join.headers.get('X-Robots-Tag'))
                failures.push(`${host}${JOIN_PROBE}: X-Robots-Tag is missing`);
            if (join.headers.get('Referrer-Policy') !== 'no-referrer')
                failures.push(`${host}${JOIN_PROBE}: Referrer-Policy is not no-referrer`);
        }
        for (const [from, to] of SITE_REDIRECT_PROBES) expectRedirect(await get(from), from, to);
    }
    const api = await get(API_PROBE);
    if (
        expectStatus(api, API_PROBE, 200) &&
        !isApp &&
        api.headers.get('Cache-Control') !== 'private, no-store'
    ) {
        failures.push(
            `${host}${API_PROBE}: Cache-Control is ${String(api.headers.get('Cache-Control'))}`,
        );
    }
    // assetlinks (TWA of #1177): the tag's own file, from the run's manifest, never the working tree (review B1).
    const links = await get(`/${ASSETLINKS}`);
    if (expectStatus(links, `/${ASSETLINKS}`, 200)) {
        if (!String(links.headers.get('Content-Type')).startsWith('application/json'))
            failures.push(`${host}/${ASSETLINKS}: not application/json`);
        if (!Object.hasOwn(manifest, ASSETLINKS))
            failures.push(`${host}/${ASSETLINKS}: the run's asset manifest has no ${ASSETLINKS}`);
        else if (sha256(links.body) !== manifest[ASSETLINKS])
            failures.push(`${host}/${ASSETLINKS}: differs from the run's asset manifest`);
    }

    // Asset bodies equal to the manifest (the version is the one CI built, and assets follow the override, Q4).
    // HTML pages other than `/` answer html_handling redirects, so only non-HTML files are compared.
    const assets = Object.entries(manifest).filter(
        ([path]) => !path.endsWith('.html') && !NOT_SERVED.has(path) && path !== ASSETLINKS,
    );
    let revalidated = false;
    for (let start = 0; start < assets.length; start += CONCURRENCY) {
        await Promise.all(
            assets.slice(start, start + CONCURRENCY).map(async ([path, digest]) => {
                const response = await get(`/${path}`);
                if (!expectStatus(response, `/${path}`, 200)) return;
                if (sha256(response.body) !== digest)
                    failures.push(`${host}/${path}: body differs from the asset manifest`);
            }),
        );
    }
    // Asset revalidation: a conditional request with the ETag answers 304.
    const [firstAsset] = assets;
    if (firstAsset) {
        const response = await get(`/${firstAsset[0]}`);
        const etag = response?.headers.get('ETag');
        if (etag) {
            const conditional = await get(`/${firstAsset[0]}`, { 'If-None-Match': etag });
            revalidated = conditional?.status === 304;
        }
        if (!revalidated) failures.push(`${host}/${firstAsset[0]}: no 304 on revalidation`);
    }
    return failures;
};

/** `<worker>.<sub>.workers.dev` must serve nothing (workers_dev off on the prod Workers). */
export const smokeWorkersDev = async (fetchImpl, workers) => {
    const failures = [];
    for (const worker of workers) {
        const url = `https://${worker}.${WORKERS_DEV_SUBDOMAIN}.workers.dev/`;
        try {
            const response = await fetchImpl(url, { method: 'GET', redirect: 'manual' });
            await response.arrayBuffer();
            if (response.status < 400) failures.push(`${url} answers HTTP ${response.status}`);
        } catch {
            // No answer at all is "serves nothing" too.
        }
    }
    return failures;
};
