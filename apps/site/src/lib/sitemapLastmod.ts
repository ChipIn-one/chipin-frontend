import { readdirSync, readFileSync } from 'node:fs';

import { localizedPath, SUPPORTED_LOCALES } from '../i18n/locales';

// #499 (G6): `<lastmod>` only where the page has a real content date. The legal pages carry
// `updatedAt` in their frontmatter (src/content/legal/<locale>/<slug>.md); the home pages have no
// content date, so they get no `<lastmod>` (a build date would be a false signal).

/** The `updatedAt` frontmatter value of a Markdown file, as `YYYY-MM-DD`. */
const frontmatterUpdatedAt = (source: string): string | undefined => {
    const frontmatter = /^---\r?\n([\s\S]*?)\r?\n---/.exec(source)?.[1] ?? '';

    return /^updatedAt:\s*["']?(\d{4}-\d{2}-\d{2})["']?\s*$/m.exec(frontmatter)?.[1];
};

/**
 * The content date of every legal page by its canonical path (`/privacy`, `/ru/terms`, ...).
 * `legalDir` is the `src/content/legal/` folder.
 */
const legalLastmod = (legalDir: URL): Map<string, string> => {
    const dates = new Map<string, string>();

    for (const locale of SUPPORTED_LOCALES) {
        const dir = new URL(`${locale}/`, legalDir);

        for (const file of readdirSync(dir).filter(name => name.endsWith('.md'))) {
            const updatedAt = frontmatterUpdatedAt(readFileSync(new URL(file, dir), 'utf8'));

            if (updatedAt !== undefined) {
                dates.set(localizedPath(locale, file.replace(/\.md$/, '')), updatedAt);
            }
        }
    }
    return dates;
};

export { frontmatterUpdatedAt, legalLastmod };
