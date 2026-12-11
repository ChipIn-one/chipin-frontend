// #1336: the checks of the built app `dist`, run after `vite build` (`build`, `vercel-build`; CI's
// `verify:full` and the Workers preview build run `build`). The vitest suite runs before the build,
// so the built files are checked only here. A failed check fails the build, so a deploy never ships:
// - without the worker `dist/sw.js` (spec 04 §2.11, 04-5b; the guard the removed rename plugin gave);
// - with `robots.txt` or `sitemap.xml` (the site serves them);
// - with a missing or broken `manifest.webmanifest` or a manifest icon that is not in `dist`;
// - with a missing or broken `.well-known/assetlinks.json` or a web host list other than
//   `ASSET_LINK_SITES` (04-4a2; an `android_app` statement is allowed, see below).
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

/** The hosts `assetlinks.json` lists, sorted (04-4a2); `vercel.config.test.js` checks `public/`. */
export const ASSET_LINK_SITES = [
    'https://app-dev.chipin.one',
    'https://app.chipin.one',
    'https://chipin.one',
    'https://dev.chipin.one',
];

const MANIFEST = 'manifest.webmanifest';
const ASSET_LINKS = '.well-known/assetlinks.json';
const HANDLE_ALL_URLS = 'delegate_permission/common.handle_all_urls';
const MANIFEST_STRING_FIELDS = ['name', 'short_name', 'start_url', 'scope', 'id', 'display'];

const isRecord = value => typeof value === 'object' && value !== null && !Array.isArray(value);
const isFilledString = value => typeof value === 'string' && value.length > 0;

/** `{ value }` with the parsed file, or `{ error }` when it is missing or not JSON. */
const readJson = (distDir, file) => {
    const fullPath = path.join(distDir, file);

    if (!existsSync(fullPath)) {
        return { error: `Expected the build to write ${fullPath}.` };
    }

    try {
        return { value: JSON.parse(readFileSync(fullPath, 'utf8')) };
    } catch (error) {
        return { error: `${fullPath} is not valid JSON: ${error.message}` };
    }
};

const iconErrors = (distDir, icon) => {
    if (!isRecord(icon) || !isFilledString(icon.src)) {
        return [`${MANIFEST} has an icon without "src".`];
    }

    // `/pwa-192x192.png?v=2` (#1040) is the file `dist/pwa-192x192.png`.
    const file = new URL(icon.src, 'https://app.invalid/').pathname.slice(1);

    return existsSync(path.join(distDir, file))
        ? []
        : [`${MANIFEST} icon ${icon.src} has no file ${file} in dist.`];
};

const manifestErrors = distDir => {
    const { value: manifest, error } = readJson(distDir, MANIFEST);

    if (error) {
        return [error];
    }

    if (!isRecord(manifest)) {
        return [`${MANIFEST} is not a JSON object.`];
    }

    const errors = MANIFEST_STRING_FIELDS.filter(key => !isFilledString(manifest[key])).map(
        key => `${MANIFEST} has no "${key}".`,
    );

    if (!Array.isArray(manifest.icons) || manifest.icons.length === 0) {
        return [...errors, `${MANIFEST} has no icons.`];
    }

    return [...errors, ...manifest.icons.flatMap(icon => iconErrors(distDir, icon))];
};

// Digital Asset Links namespaces: `web` (the hosts checked here) and `android_app` (the TWA statement
// of android/twa/README.md, checked by the repo test `scripts/assetlinks.test.mjs`).
const ASSET_LINK_NAMESPACES = ['web', 'android_app'];

/** Every entry: a known target namespace and the handle_all_urls relation; a web target has a site. */
const isAssetLink = entry =>
    isRecord(entry) &&
    Array.isArray(entry.relation) &&
    entry.relation.includes(HANDLE_ALL_URLS) &&
    isRecord(entry.target) &&
    ASSET_LINK_NAMESPACES.includes(entry.target.namespace) &&
    (entry.target.namespace !== 'web' || isFilledString(entry.target.site));

const assetLinksErrors = distDir => {
    const { value: links, error } = readJson(distDir, ASSET_LINKS);

    if (error) {
        return [error];
    }

    if (!Array.isArray(links)) {
        return [`${ASSET_LINKS} is not a JSON array.`];
    }

    if (!links.every(isAssetLink)) {
        return [
            `${ASSET_LINKS} has an entry without ${HANDLE_ALL_URLS} or a ${ASSET_LINK_NAMESPACES.join('/')} target.`,
        ];
    }

    const sites = links
        .filter(entry => entry.target.namespace === 'web')
        .map(entry => entry.target.site)
        .sort();

    return JSON.stringify(sites) === JSON.stringify(ASSET_LINK_SITES)
        ? []
        : [`${ASSET_LINKS} lists ${sites.join(', ')}; expected ${ASSET_LINK_SITES.join(', ')}.`];
};

/** Every problem of the built `distDir`; an empty list when the build is fine. */
export const checkDist = distDir => [
    ...['index.html', 'sw.js']
        .filter(file => !existsSync(path.join(distDir, file)))
        .map(file => `Expected the build to write ${path.join(distDir, file)}.`),
    ...['robots.txt', 'sitemap.xml']
        .filter(file => existsSync(path.join(distDir, file)))
        .map(file => `dist must not contain ${file}: the site serves it.`),
    ...manifestErrors(distDir),
    ...assetLinksErrors(distDir),
];

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
    const errors = checkDist(path.resolve(import.meta.dirname, '..', 'dist'));

    for (const error of errors) {
        console.error(error);
    }

    if (errors.length > 0) {
        process.exit(1);
    }

    console.log('check-dist: sw.js, manifest.webmanifest and assetlinks.json are fine.');
}
