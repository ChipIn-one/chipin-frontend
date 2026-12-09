// Cloudflare Worker of the site (docs/architecture/workers-release-flow.md §3), from the pilot of
// #1054. One code for `chipin-site` (prod), `chipin-site-dev` and `chipin-site-preview`; each
// accepts only its own host class (`WORKER_HOST_CLASS` of its Wrangler environment), any other host
// gets 404. The static pages (dist + the generated `_headers` / `_redirects`) are served by
// Cloudflare before this code; it runs only for the paths in `wrangler.jsonc`
// `assets.run_worker_first` and for requests that match no asset. It covers the
// `apps/site/vercel.json` rules that `_headers` / `_redirects` cannot express:
// - `/api/stats`: proxy to the API of the host class (prod API only for `prod`), `private,
//   no-store`, without the client's forwarding and hop-by-hop headers;
// - the 301 locale redirects (in code: a `_redirects` splat would turn `/es//evil.example` into
//   the protocol-relative `//evil.example`);
// - `/join/:kind(group|friend)/:token{/}?` -> `/join/:kind` with the `/join/(.*)` headers;
// - `/ru` -> `/ru/` 301 and `/ru/` itself: html_handling `drop-trailing-slash` would 307 `/ru/` to
//   `/ru`, and `env.ASSETS.fetch` applies `_redirects` too, so both live here.
// `www.chipin.one` is the separate `chipin-www` Worker (www-redirect.ts). Cloudflare does not apply
// `_headers` to Worker responses, so every response here carries the headers of its target.

import type { DeployTarget } from './deployTarget';
import { type Header, joinHeaders, securityHeaders, STATS_CACHE_CONTROL } from './headers';
import {
    classifyHost,
    DEPLOY_TARGET_OF_CLASS,
    type HostClass,
    parseHostClass,
    SITE_HOSTS,
    WORKERS_DEV_SUBDOMAIN,
} from './hostClass';

export interface AssetsBinding {
    fetch(request: Request): Promise<Response>;
}

export interface Env {
    ASSETS: AssetsBinding;
    /** The host class this Worker serves (`prod`, `dev`, `preview`); anything else serves nothing. */
    WORKER_HOST_CLASS?: string;
}

/** `/api/stats` per host class: the prod API only for `prod` (as `vercel.json`). */
export const STATS_URL_OF_CLASS: Readonly<Record<HostClass, string>> = {
    prod: 'https://api.chipin.one/stats',
    dev: 'https://api-dev.chipin.one/stats',
    preview: 'https://api-dev.chipin.one/stats',
};

/**
 * Client headers the proxy never forwards (spec §3, proxy header hygiene): client-IP aliases,
 * URL-override headers and hop-by-hop headers; plus every `X-Forwarded-*` and `Proxy-*` (see
 * `isDroppedRequestHeader`). The Worker then sets its own X-Forwarded-For/-Host/-Proto.
 */
export const DROPPED_REQUEST_HEADERS: ReadonlySet<string> = new Set([
    'x-real-ip',
    'forwarded',
    'true-client-ip',
    'x-client-ip',
    'x-cluster-client-ip',
    'cf-connecting-ipv6',
    'x-original-forwarded-for',
    'x-original-url',
    'x-rewrite-url',
    'connection',
    'keep-alive',
    'te',
    'trailer',
    'transfer-encoding',
    'upgrade',
    'host',
]);

/** Whether a (lower-case) client header name is dropped before the request goes upstream. */
export const isDroppedRequestHeader = (name: string): boolean =>
    DROPPED_REQUEST_HEADERS.has(name) ||
    name.startsWith('x-forwarded-') ||
    name.startsWith('proxy-');

// Same locale rule as the app (see apps/app/cloudflare/worker.ts).
const LOCALE_PATH = /^\/(?:es|pt-br|pt-pt|pt-BR|pt-PT)(?:\/(.*?))?\/?$/;

// `/join/:kind(group|friend)/:token{/}?` (one non-empty token segment) plus the bare page.
const JOIN_PATH = /^\/join\/(group|friend)(?:\/[^/]+)?\/?$/;

interface HeaderOptions {
    headers: readonly Header[];
    cacheControl?: string;
    status?: number;
}

/** A copy of `response` with the given headers set. */
const withHeaders = (response: Response, options: HeaderOptions): Response => {
    const result = new Response(response.body, {
        status: options.status ?? response.status,
        statusText: options.status === undefined ? response.statusText : '',
        headers: response.headers,
    });

    for (const [name, value] of options.headers) {
        result.headers.set(name, value);
    }
    if (options.cacheControl !== undefined) {
        result.headers.set('Cache-Control', options.cacheControl);
    }
    return result;
};

const plainNotFound = (headers: readonly Header[]): Response =>
    withHeaders(
        new Response('Not Found', {
            status: 404,
            headers: { 'Content-Type': 'text/plain; charset=utf-8' },
        }),
        { headers },
    );

/** The 301 target of a locale path, or null when `vercel.json` would not redirect it. */
export const localeRedirectTarget = (url: URL): string | null => {
    const match = LOCALE_PATH.exec(url.pathname);

    if (!match) {
        return null;
    }
    const rest = match[1] ?? '';

    if (rest.startsWith('/')) {
        return null;
    }
    return `/${rest}${url.search}`;
};

/** The upstream request headers: client headers without forwarding and hop-by-hop ones. */
export const upstreamHeaders = (request: Request, url: URL): Headers => {
    const headers = new Headers(request.headers);

    for (const name of [...headers.keys()]) {
        if (isDroppedRequestHeader(name)) {
            headers.delete(name);
        }
    }
    const clientIp = request.headers.get('CF-Connecting-IP');

    if (clientIp !== null && clientIp !== '') {
        headers.set('X-Forwarded-For', clientIp);
    }
    headers.set('X-Forwarded-Host', url.host);
    headers.set('X-Forwarded-Proto', 'https');
    return headers;
};

const assetRequest = (request: Request, url: URL, pathname: string): Request =>
    new Request(new URL(pathname, url), { method: request.method, headers: request.headers });

/** The site's 404 page (not_found_handling `404-page`) with status 404. */
const notFoundPage = async (
    request: Request,
    url: URL,
    env: Env,
    headers: readonly Header[],
): Promise<Response> => {
    if (request.method !== 'GET' && request.method !== 'HEAD') {
        return plainNotFound(headers);
    }
    const page = await env.ASSETS.fetch(assetRequest(request, url, url.pathname));

    // A 3xx of the asset binding (html_handling, `_redirects`) must not become a 404 that keeps
    // its Location.
    if (page.status >= 300 && page.status < 400) {
        return plainNotFound(headers);
    }
    return withHeaders(page, { headers, status: 404 });
};

const serveAsset = async (
    request: Request,
    url: URL,
    env: Env,
    pathname: string,
    headers: readonly Header[],
): Promise<Response> => {
    if (request.method !== 'GET' && request.method !== 'HEAD') {
        return plainNotFound(headers);
    }
    const asset = await env.ASSETS.fetch(assetRequest(request, url, pathname));

    // 304: the request's If-None-Match matched (a browser revalidation). A redirect of the asset
    // binding passes through with its Location instead of becoming a 404.
    if (asset.ok || (asset.status >= 300 && asset.status < 400)) {
        return withHeaders(asset, { headers });
    }
    return notFoundPage(request, url, env, headers);
};

const proxyStats = async (request: Request, url: URL, hostClass: HostClass): Promise<Response> => {
    const target = new URL(`${STATS_URL_OF_CLASS[hostClass]}${url.search}`);
    const headers = securityHeaders(DEPLOY_TARGET_OF_CLASS[hostClass]);
    const hasBody = request.method !== 'GET' && request.method !== 'HEAD';

    try {
        const upstream = await fetch(target, {
            method: request.method,
            headers: upstreamHeaders(request, url),
            body: hasBody ? request.body : null,
            redirect: 'manual',
        });

        return withHeaders(upstream, { headers, cacheControl: STATS_CACHE_CONTROL });
    } catch {
        return withHeaders(
            new Response('Bad Gateway', {
                status: 502,
                headers: { 'Content-Type': 'text/plain; charset=utf-8' },
            }),
            { headers, cacheControl: STATS_CACHE_CONTROL },
        );
    }
};

/** `subdomain` is the committed `WORKERS_DEV_SUBDOMAIN`; tests pass their own. */
export const handleRequest = async (
    request: Request,
    env: Env,
    subdomain: string = WORKERS_DEV_SUBDOMAIN,
): Promise<Response> => {
    const url = new URL(request.url);

    // Plain http is never served (the proxy tells the API `X-Forwarded-Proto: https`, and the
    // preview Origin rewrite compares against an https origin): 404 before any routing.
    if (url.protocol !== 'https:') {
        return plainNotFound(securityHeaders(undefined));
    }
    const hostClass = classifyHost(url.host, SITE_HOSTS, subdomain);

    // Fail closed: an unknown host, or a host of another class than this Worker's, gets 404 with
    // the noindex headers of a build without a target.
    if (hostClass === null || hostClass !== parseHostClass(env.WORKER_HOST_CLASS)) {
        return plainNotFound(securityHeaders(undefined));
    }
    const target: DeployTarget = DEPLOY_TARGET_OF_CLASS[hostClass];
    const headers = securityHeaders(target);

    if (url.pathname === '/api/stats') {
        return proxyStats(request, url, hostClass);
    }
    const redirectTarget = localeRedirectTarget(url);

    if (redirectTarget !== null) {
        return withHeaders(
            new Response(null, { status: 301, headers: { Location: redirectTarget } }),
            { headers },
        );
    }
    if (url.pathname === '/ru') {
        return withHeaders(
            new Response(null, { status: 301, headers: { Location: `/ru/${url.search}` } }),
            { headers },
        );
    }
    if (url.pathname === '/ru/') {
        return serveAsset(request, url, env, '/ru', headers);
    }
    const join = JOIN_PATH.exec(url.pathname);

    if (join) {
        return serveAsset(request, url, env, `/join/${join[1]}`, joinHeaders(target));
    }
    if (url.pathname.startsWith('/join/')) {
        return notFoundPage(request, url, env, joinHeaders(target));
    }
    return notFoundPage(request, url, env, headers);
};

// The Workers module format needs a default export with `fetch`.
// eslint-disable-next-line import-x/no-default-export
export default {
    fetch: (request: Request, env: Env): Promise<Response> => handleRequest(request, env),
};
