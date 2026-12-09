// Cloudflare Worker of the app (docs/architecture/workers-release-flow.md §3), from the pilot of
// #1054. One code for `chipin-app` (prod), `chipin-app-dev` and `chipin-app-preview`; each accepts
// only its own host class (`WORKER_HOST_CLASS` of its Wrangler environment), any other host gets
// 404. The static assets (dist + the generated `_headers`) are served by Cloudflare before this
// code; it runs only for the paths in `wrangler.jsonc` `assets.run_worker_first` and for requests
// that match no asset:
// - `/api` and `/api/*`: proxy to the API of the host class (prod API only for `prod`), `no-store`,
//   without the client's forwarding and hop-by-hop headers; `Origin` rewrite only for `preview`;
// - the 301 locale redirects of `apps/app/vercel.json` (in code: a `_redirects` splat would turn
//   `/es//evil.example` into the protocol-relative `//evil.example`);
// - the SPA fallback of `vercel.json`, 404 for missing files.
// Cloudflare does not apply `_headers` to Worker responses, so every response here carries the
// headers of its target, set in code from the same generator.

import type { DeployTarget } from './deployTarget';
import { API_CACHE_CONTROL, securityHeaders } from './headers';
import {
    classifyHost,
    DEPLOY_TARGET_OF_CLASS,
    type HostClass,
    parseHostClass,
    PREVIEW_HOST,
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

/** The API behind `/api` per host class: the prod API only for `prod` (as `vercel.json`). */
export const API_ORIGIN_OF_CLASS: Readonly<Record<HostClass, string>> = {
    prod: 'https://api.chipin.one',
    dev: 'https://api-dev.chipin.one',
    preview: 'https://api-dev.chipin.one',
};

/** The `Origin` a same-origin preview request carries upstream (spec §5.3). */
export const PREVIEW_ORIGIN = `https://${PREVIEW_HOST}`;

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

// `vercel.json`: `/:locale(es|pt-br|pt-pt|pt-BR|pt-PT){/:path([^/\\\t\n\r].*?)}?{/}?` -> `/:path`.
// The URL parser has already turned `\` into `/` and removed tabs and newlines, so only a rest
// that starts with `/` is excluded (no redirect, as on Vercel).
const LOCALE_PATH = /^\/(?:es|pt-br|pt-pt|pt-BR|pt-PT)(?:\/(.*?))?\/?$/;

// `vercel.json` SPA catch-all: `/((?!api/|assets/|_vercel/|\.well-known/)(?!.*\.[^/]+$).*)`.
const SPA_PATH = /^\/(?!api\/|assets\/|_vercel\/|\.well-known\/)(?!.*\.[^/]+$).*$/;

/** A copy of `response` with the headers of the target set (and Cache-Control when given). */
const withHeaders = (
    response: Response,
    target: DeployTarget | undefined,
    cacheControl?: string,
): Response => {
    const result = new Response(response.body, response);

    for (const [name, value] of securityHeaders(target)) {
        result.headers.set(name, value);
    }
    if (cacheControl !== undefined) {
        result.headers.set('Cache-Control', cacheControl);
    }
    return result;
};

const notFound = (target: DeployTarget | undefined): Response =>
    withHeaders(
        new Response('Not Found', {
            status: 404,
            headers: { 'Content-Type': 'text/plain; charset=utf-8' },
        }),
        target,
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

/** The API URL of an `/api` path: string concatenation, so `/api//host` stays on the origin. */
export const apiTarget = (url: URL, apiOrigin: string): URL | null => {
    const rest = url.pathname.slice('/api'.length);
    const target = new URL(`${apiOrigin}${rest === '' ? '/' : rest}${url.search}`);

    return target.origin === apiOrigin ? target : null;
};

/**
 * Whether a preview request's `Origin` is rewritten (spec §5.3): only when it equals the request's
 * own origin exactly and, when `Sec-Fetch-Site` is present, it is `same-origin`. Cross-site, `null`
 * and absent `Origin` pass unchanged.
 */
export const shouldRewriteOrigin = (request: Request, url: URL): boolean => {
    const origin = request.headers.get('Origin');

    if (origin === null || origin !== url.origin) {
        return false;
    }
    const fetchSite = request.headers.get('Sec-Fetch-Site');

    return fetchSite === null || fetchSite === 'same-origin';
};

/** The upstream request headers: client headers without forwarding and hop-by-hop ones. */
export const upstreamHeaders = (request: Request, url: URL, hostClass: HostClass): Headers => {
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
    if (hostClass === 'preview' && shouldRewriteOrigin(request, url)) {
        headers.set('Origin', PREVIEW_ORIGIN);
    }
    return headers;
};

const proxyApi = async (request: Request, url: URL, hostClass: HostClass): Promise<Response> => {
    const target = DEPLOY_TARGET_OF_CLASS[hostClass];
    const upstreamUrl = apiTarget(url, API_ORIGIN_OF_CLASS[hostClass]);

    if (upstreamUrl === null) {
        return notFound(target);
    }
    const hasBody = request.method !== 'GET' && request.method !== 'HEAD';

    try {
        const upstream = await fetch(upstreamUrl, {
            method: request.method,
            headers: upstreamHeaders(request, url, hostClass),
            body: hasBody ? request.body : null,
            redirect: 'manual',
        });

        return withHeaders(upstream, target, API_CACHE_CONTROL);
    } catch {
        return withHeaders(
            new Response('Bad Gateway', {
                status: 502,
                headers: { 'Content-Type': 'text/plain; charset=utf-8' },
            }),
            target,
            API_CACHE_CONTROL,
        );
    }
};

const serveShell = async (
    request: Request,
    url: URL,
    env: Env,
    target: DeployTarget,
): Promise<Response> => {
    // `/` and not `/index.html`: html_handling would answer `/index.html` with a redirect.
    const shell = await env.ASSETS.fetch(
        new Request(new URL('/', url), { method: request.method, headers: request.headers }),
    );

    // 304: the request's If-None-Match matched the shell (a browser revalidation), not a miss.
    return shell.ok || shell.status === 304 ? withHeaders(shell, target) : notFound(target);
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
        return notFound(undefined);
    }
    const hostClass = classifyHost(url.host, subdomain);

    // Fail closed: an unknown host, or a host of another class than this Worker's, gets 404 with
    // the noindex headers of a build without a target.
    if (hostClass === null || hostClass !== parseHostClass(env.WORKER_HOST_CLASS)) {
        return notFound(undefined);
    }
    const target = DEPLOY_TARGET_OF_CLASS[hostClass];

    if (url.pathname === '/api' || url.pathname.startsWith('/api/')) {
        return proxyApi(request, url, hostClass);
    }
    const redirectTarget = localeRedirectTarget(url);

    if (redirectTarget !== null) {
        return withHeaders(
            new Response(null, { status: 301, headers: { Location: redirectTarget } }),
            target,
        );
    }
    if ((request.method === 'GET' || request.method === 'HEAD') && SPA_PATH.test(url.pathname)) {
        return serveShell(request, url, env, target);
    }
    return notFound(target);
};

// The Workers module format needs a default export with `fetch`.
// eslint-disable-next-line import-x/no-default-export
export default {
    fetch: (request: Request, env: Env): Promise<Response> => handleRequest(request, env),
};
