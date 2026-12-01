import type { SupportedLocale } from '../i18n/locales';

// The comparison of ChipIn with Splitwise and Tricount (#1048, KB SITE-002, SITE-003, SITE-013):
// facts only, each competitor statement from that product's own official source, checked on
// COMPARISON_CHECKED. The home page shows the compact rows; the full comparison page (#147) shows
// all of them. Texts are in compare.json; a cell missing there has no official source and is shown
// as "Not stated".

/** The day every statement was checked against its source (ISO date). */
const COMPARISON_CHECKED = '2026-12-01';

const PRODUCTS = ['chipin', 'splitwise', 'tricount'] as const;

type Product = (typeof PRODUCTS)[number];

/** Product names are not translated. */
const PRODUCT_NAMES: Record<Product, string> = {
    chipin: 'ChipIn',
    splitwise: 'Splitwise',
    tricount: 'Tricount',
};

type ComparisonRowKey =
    'price' | 'limits' | 'ads' | 'platforms' | 'currencies' | 'offline' | 'signup' | 'settling';

/** Every row in page order; `compact` rows are the home page's short comparison. */
const COMPARISON_ROWS: readonly { key: ComparisonRowKey; compact: boolean }[] = [
    { key: 'price', compact: true },
    { key: 'limits', compact: false },
    { key: 'ads', compact: true },
    { key: 'platforms', compact: true },
    { key: 'currencies', compact: true },
    { key: 'offline', compact: false },
    { key: 'signup', compact: false },
    { key: 'settling', compact: true },
];

/** The official sources the statements were checked against (for the PR and the sources line). */
const COMPARISON_SOURCES: readonly string[] = [
    'https://chipin.one/',
    'https://www.splitwise.com/',
    'https://www.splitwise.com/pro',
    'https://www.splitwise.com/pay',
    'https://apps.apple.com/app/splitwise/id458023433',
    'https://kb.splitwise.com/pro/what-is-splitwise-pro',
    'https://tricount.com/',
    'https://tricount.com/features/payment-requests',
    'https://help.tricount.com/articles/what-happened-with-tricount-premium',
];

const comparisonRows = (compact: boolean): ComparisonRowKey[] =>
    COMPARISON_ROWS.filter(row => !compact || row.compact).map(row => row.key);

/** The BCP 47 tag of each site language for the check date ("1 December 2026"). */
const DATE_LOCALES: Record<SupportedLocale, string> = {
    en: 'en-GB',
    ru: 'ru-RU',
};

const formatCheckedDate = (locale: SupportedLocale): string =>
    new Intl.DateTimeFormat(DATE_LOCALES[locale], {
        day: 'numeric',
        month: 'long',
        year: 'numeric',
        timeZone: 'UTC',
    }).format(new Date(`${COMPARISON_CHECKED}T00:00:00Z`));

export {
    COMPARISON_CHECKED,
    COMPARISON_ROWS,
    COMPARISON_SOURCES,
    comparisonRows,
    formatCheckedDate,
    PRODUCT_NAMES,
    PRODUCTS,
};
export type { ComparisonRowKey, Product };
