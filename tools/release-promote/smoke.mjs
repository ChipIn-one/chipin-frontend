// The smoke of promote steps 4 and 6 (§6.2): the same checks with the version override header on every request
// (assets included) before the promote, and without it after. Prod data is only read: GET requests only. The
// expected headers repeat apps/{app,site}/cloudflare/headers.ts for the production target, because the tool uses
// Node built-ins only; smoke.test.mjs pins them to those sources.

import { createHash } from 'node:crypto';

import { WORKERS_DEV_SUBDOMAIN } from './config.mjs';

export const OVERRIDE_HEADER = 'Cloudflare-Workers-Version-Overrides';

const HSTS = 'max-age=63072000; includeSubDomains; preload';
const PERMISSIONS = 'camera=(), microphone=(), geolocation=(), payment=(), usb=()';

/** apps/app/cloudflare/headers.ts BASE_SECURITY_HEADERS plus ROBOTS_HEADER (the production app is noindex). */
export const APP_HEADERS = Object.freeze([
    [
        'Content-Security-Policy',
        "default-src 'self'; img-src 'self' data: blob: https:; script-src 'self' 'sha256-csvYgt4QHyi37935f6OISh43lFcujwqd2YA+fdnDPOc='; style-src 'self' 'unsafe-inline'; font-src 'self' data:; manifest-src 'self'; worker-src 'self' blob:; connect-src 'self' https://*.sentry.io; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none';",
    ],
    ['X-Frame-Options', 'DENY'],
    ['X-Content-Type-Options', 'nosniff'],
    ['Referrer-Policy', 'strict-origin-when-cross-origin'],
    ['Permissions-Policy', PERMISSIONS],
    ['Strict-Transport-Security', HSTS],
    ['X-Robots-Tag', 'noindex, nofollow'],
]);

/** apps/site/cloudflare/headers.ts BASE_SECURITY_HEADERS (the production site has no X-Robots-Tag outside /join). */
export const SITE_HEADERS = Object.freeze([
    [
        'Content-Security-Policy',
        "default-src 'self'; script-src 'self' 'sha256-RJMajugPYbN+lISmwXR5PoqA2k9KnK6a0Xwh/T8iAdQ=' 'sha256-csvYgt4QHyi37935f6OISh43lFcujwqd2YA+fdnDPOc=' 'sha256-xdaVP8y9P2Z9LYgdgUt3ML27hG5cT0wm6RPtSpX4EjQ='; style-src 'self'; img-src 'self' data:; font-src 'self'; connect-src 'self'; manifest-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'",
    ],
    ['Referrer-Policy', 'strict-origin-when-cross-origin'],
    ['X-Frame-Options', 'DENY'],
    ['X-Content-Type-Options', 'nosniff'],
    ['Permissions-Policy', PERMISSIONS],
    ['Strict-Transport-Security', HSTS],
]);

/** apps/site/cloudflare/headers.ts STATIC_REDIRECTS. */
export const SITE_REDIRECTS = Object.freeze([
    ['/sitemap.xml', '/sitemap-index.xml', 302],
    ['/index.html', '/', 302],
    ['/compare/', '/compare', 301],
    ['/privacy/', '/privacy', 301],
    ['/terms/', '/terms', 301],
    ['/use-cases/', '/use-cases', 301],
    ['/ru/compare/', '/ru/compare', 301],
    ['/ru/privacy/', '/ru/privacy', 301],
    ['/ru/terms/', '/ru/terms', 301],
    ['/ru/use-cases/', '/ru/use-cases', 301],
]);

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
 * promote. `manifest` is the run's asset manifest (null for `chipin-www`); `assetlinks` the repository file bytes.
 * Returns the list of failures (empty when the smoke passed).
 */
export const smokeWorker = async (fetchImpl, { worker, host, override, manifest, assetlinks }) => {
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
    const expectHeaders = (response, path, expected) => {
        for (const [name, value] of expected) {
            const actual = response.headers.get(name);
            if (actual !== value)
                failures.push(`${host}${path}: ${name} is ${JSON.stringify(actual)}`);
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
        expectHeaders(root, '/', isApp ? APP_HEADERS : SITE_HEADERS);
        if (!isApp) expectNoRobots(root, '/');
        // The HTML body, not only headers: catches zone rewrites (Email Obfuscation, Rocket Loader, analytics).
        if (sha256(root.body) !== manifest['index.html'])
            failures.push(`${host}/: index.html differs from the run's asset manifest`);
    }
    if (isApp) {
        const [from, to] = APP_REDIRECT;
        const response = await get(from);
        if (
            expectStatus(response, from, 301) &&
            !sameLocation(response.headers.get('Location'), host, to)
        ) {
            failures.push(
                `${host}${from}: Location is ${String(response.headers.get('Location'))}`,
            );
        }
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
        for (const [from, to, status] of SITE_REDIRECTS) {
            const response = await get(from);
            if (
                expectStatus(response, from, status) &&
                !sameLocation(response.headers.get('Location'), host, to)
            ) {
                failures.push(
                    `${host}${from}: Location is ${String(response.headers.get('Location'))}`,
                );
            }
        }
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
    const links = await get(`/${ASSETLINKS}`);
    if (expectStatus(links, `/${ASSETLINKS}`, 200)) {
        if (!String(links.headers.get('Content-Type')).startsWith('application/json'))
            failures.push(`${host}/${ASSETLINKS}: not application/json`);
        if (!links.body.equals(assetlinks))
            failures.push(`${host}/${ASSETLINKS}: differs from the repository file`);
    }

    // Asset bodies equal to the manifest (the version is the one CI built, and assets follow the override, Q4).
    // HTML pages other than `/` answer html_handling redirects, so only non-HTML files are compared.
    const assets = Object.entries(manifest).filter(
        ([path]) => !path.endsWith('.html') && !NOT_SERVED.has(path),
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
