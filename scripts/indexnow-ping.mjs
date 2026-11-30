// Tells IndexNow (Bing, Yandex and the other engines that share it) the pages of https://chipin.one after a site
// Production deployment (chipin-frontend#499 item 7). IndexNow speeds up discovery; it does not change ranking.
//
// The key is public: it is the one `apps/site/public/<32 hex>.txt` file, whose body is the key itself, so the site
// serves it at https://chipin.one/<key>.txt. That file is the only source of the key (rotation replaces the file).
// Steps: check that the live key file answers the key, read the page URLs from the sitemap index and its sitemaps
// (same origin only, deduplicated, at most MAX_URLS), POST them to the IndexNow endpoint. HTTP 200 and 202 are success;
// any other answer or a failed request exits 1. `--dry-run` prints the payload and sends nothing.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const SITE_ORIGIN = 'https://chipin.one';
export const SITE_HOST = 'chipin.one';
export const SITEMAP_INDEX_URL = `${SITE_ORIGIN}/sitemap-index.xml`;
export const INDEXNOW_ENDPOINT = 'https://api.indexnow.org/indexnow';
/** The IndexNow limit of URLs per request. */
export const MAX_URLS = 10_000;
export const TIMEOUT_MS = 15_000;
/**
 * The key file and the sitemap index are tried up to ATTEMPTS times, RETRY_DELAY_MS apart (a fresh Promote can answer
 * late). Worst case: 2 × (3 × 15 s + 2 × 20 s) + sitemaps + POST stays inside the job's timeout-minutes: 5.
 */
export const ATTEMPTS = 3;
export const RETRY_DELAY_MS = 20_000;
export const KEY_DIR = fileURLToPath(new URL('../apps/site/public/', import.meta.url));

const KEY_FILE = /^([0-9a-f]{32})\.txt$/u;
const BODY_EXCERPT = 500;

/** The key from the one `<32 hex>.txt` file in `dir`; throws unless there is exactly one and its body is its name. */
export function readKey(dir = KEY_DIR) {
    const keys = readdirSync(dir)
        .map(name => KEY_FILE.exec(name)?.[1])
        .filter(key => key !== undefined);
    if (keys.length !== 1)
        throw new Error(
            `Expected one IndexNow key file <32 hex>.txt in ${dir}, found ${keys.length}.`,
        );
    const [key] = keys;
    const body = readFileSync(join(dir, `${key}.txt`), 'utf8');
    if (body.trim() !== key)
        throw new Error(`The IndexNow key file ${key}.txt must contain exactly its key.`);
    return key;
}

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };

/** The `<loc>` values of a sitemap or sitemap index, XML entities decoded, in document order. */
export function parseLocs(xml) {
    return [...String(xml).matchAll(/<loc>\s*([^<]*?)\s*<\/loc>/gu)].map(([, value]) =>
        value.replace(/&(amp|lt|gt|quot|apos);/gu, (_, name) => ENTITIES[name]),
    );
}

/** True for an absolute https URL on https://chipin.one (no other host, port, scheme or credentials). */
export function isSiteUrl(value) {
    // The URL parser drops tabs and newlines silently; such a value would reach the payload unchanged.
    if (/[\t\r\n]/u.test(value)) return false;
    let url;
    try {
        url = new URL(value);
    } catch {
        return false;
    }
    return url.origin === SITE_ORIGIN && url.username === '' && url.password === '';
}

/** The IndexNow request body for `key` and the page URLs. */
export function buildPayload(key, urlList) {
    return {
        host: SITE_HOST,
        key,
        keyLocation: `${SITE_ORIGIN}/${key}.txt`,
        urlList,
    };
}

/** Escapes text for a workflow command (`::warning::`, `::error::`) as @actions/core does. */
export const escapeCommandData = text =>
    String(text).replaceAll('%', '%25').replaceAll('\r', '%0D').replaceAll('\n', '%0A');

const defaultSleep = ms => new Promise(resolve => setTimeout(resolve, ms));

/** Runs `attempt` up to `attempts` times, `delayMs` apart, calling `onRetry(error, n)` before each retry. */
export function withRetries(
    attempt,
    {
        attempts = ATTEMPTS,
        delayMs = RETRY_DELAY_MS,
        sleep = defaultSleep,
        onRetry = () => {},
    } = {},
) {
    const run = n =>
        Promise.resolve()
            .then(attempt)
            .catch(error => {
                if (n >= attempts) throw error;
                onRetry(error, n);
                return sleep(delayMs).then(() => run(n + 1));
            });
    return run(1);
}

const excerpt = text => (text.length > BODY_EXCERPT ? `${text.slice(0, BODY_EXCERPT)}…` : text);

const getText = (fetchImpl, url, timeoutMs) =>
    Promise.resolve()
        .then(() => fetchImpl(url, { signal: AbortSignal.timeout(timeoutMs) }))
        .then(response =>
            response.text().then(text => {
                if (!response.ok)
                    throw new Error(
                        `GET ${url} returned HTTP ${response.status}: ${excerpt(text)}`,
                    );
                return text;
            }),
        );

/** Fails unless the live key file at keyLocation answers the key (retried, see ATTEMPTS). */
export function verifyKeyFile(
    key,
    { fetchImpl = globalThis.fetch, timeoutMs = TIMEOUT_MS, retry = {} } = {},
) {
    const url = `${SITE_ORIGIN}/${key}.txt`;
    return withRetries(
        () =>
            getText(fetchImpl, url, timeoutMs).then(body => {
                if (body.trim() !== key)
                    throw new Error(
                        `${url} does not answer the key from the repository; deploy the site with the key file first.`,
                    );
            }),
        retry,
    );
}

/**
 * The page URLs of the site: the `<loc>` of every same-origin sitemap in the sitemap index, same origin only,
 * deduplicated in order, at most MAX_URLS. A sitemap on another origin is skipped with a warning. The index fetch is
 * retried (see ATTEMPTS).
 */
export function collectUrls({
    fetchImpl = globalThis.fetch,
    timeoutMs = TIMEOUT_MS,
    warn = () => {},
    retry = {},
} = {}) {
    return withRetries(() => getText(fetchImpl, SITEMAP_INDEX_URL, timeoutMs), retry).then(
        index => {
            const sitemaps = parseLocs(index).filter(loc => {
                if (isSiteUrl(loc)) return true;
                warn(`Skipped the sitemap ${loc}: not on ${SITE_ORIGIN}.`);
                return false;
            });
            if (sitemaps.length === 0)
                throw new Error(`${SITEMAP_INDEX_URL} lists no sitemap on ${SITE_ORIGIN}.`);
            return Promise.all(sitemaps.map(url => getText(fetchImpl, url, timeoutMs))).then(
                bodies => {
                    const urls = [...new Set(bodies.flatMap(parseLocs).filter(isSiteUrl))].slice(
                        0,
                        MAX_URLS,
                    );
                    if (urls.length === 0)
                        throw new Error(`The sitemaps of ${SITE_ORIGIN} list no page.`);
                    return urls;
                },
            );
        },
    );
}

/** POSTs the payload; resolves the HTTP status on 200 or 202, rejects with a body excerpt otherwise. */
export function submit(payload, { fetchImpl = globalThis.fetch, timeoutMs = TIMEOUT_MS } = {}) {
    return Promise.resolve()
        .then(() =>
            fetchImpl(INDEXNOW_ENDPOINT, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json; charset=utf-8' },
                body: JSON.stringify(payload),
                signal: AbortSignal.timeout(timeoutMs),
            }),
        )
        .then(response =>
            response.text().then(text => {
                if (response.status !== 200 && response.status !== 202)
                    throw new Error(`IndexNow returned HTTP ${response.status}: ${excerpt(text)}`);
                return response.status;
            }),
        );
}

export function main(
    argv = process.argv.slice(2),
    {
        fetchImpl = globalThis.fetch,
        keyDir = KEY_DIR,
        timeoutMs = TIMEOUT_MS,
        sleep = defaultSleep,
        write = text => process.stdout.write(text),
    } = {},
) {
    const dryRun = argv.includes('--dry-run');
    const unknown = argv.filter(arg => arg !== '--dry-run');
    if (unknown.length > 0)
        return Promise.reject(new Error(`Unknown arguments: ${unknown.join(' ')}`));
    let key;
    try {
        key = readKey(keyDir);
    } catch (error) {
        return Promise.reject(error);
    }
    const warn = text => write(`::warning::${escapeCommandData(text)}\n`);
    const retry = {
        sleep,
        onRetry: (error, n) =>
            warn(
                `Attempt ${n} of ${ATTEMPTS} failed, retrying: ${error instanceof Error ? error.message : String(error)}`,
            ),
    };
    const options = { fetchImpl, timeoutMs, retry };
    return verifyKeyFile(key, options)
        .then(() => collectUrls({ ...options, warn }))
        .then(urls => {
            const payload = buildPayload(key, urls);
            if (dryRun) {
                write(
                    `Dry run: ${urls.length} URLs, nothing sent.\n${JSON.stringify(payload, null, 2)}\n`,
                );
                return { status: 'dry-run', payload };
            }
            return submit(payload, options).then(status => {
                write(`IndexNow accepted ${urls.length} URLs of ${SITE_ORIGIN}: HTTP ${status}.\n`);
                return { status: 'sent', httpStatus: status, payload };
            });
        });
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
    main().catch(error => {
        process.stdout.write(
            `::error::${escapeCommandData(error instanceof Error ? error.message : 'IndexNow ping failed.')}\n`,
        );
        process.exitCode = 1;
    });
}
