import { DEFAULT_CURRENCY_CODE } from 'constants/currencies';

/**
 * The currency of a region (ISO 3166-1 alpha-2 → ISO 4217), for the suggested default currency
 * of KB USR-113. Compact: the regions whose people are likely to use ChipIn; a region not listed
 * gives no suggestion (the caller falls back to USD). `Intl` has no region → currency lookup.
 */
const REGION_CURRENCIES: Readonly<Record<string, string>> = {
    // Euro area
    AD: 'EUR',
    AT: 'EUR',
    BE: 'EUR',
    CY: 'EUR',
    DE: 'EUR',
    EE: 'EUR',
    ES: 'EUR',
    FI: 'EUR',
    FR: 'EUR',
    GR: 'EUR',
    HR: 'EUR',
    IE: 'EUR',
    IT: 'EUR',
    LT: 'EUR',
    LU: 'EUR',
    LV: 'EUR',
    MC: 'EUR',
    ME: 'EUR',
    MT: 'EUR',
    NL: 'EUR',
    PT: 'EUR',
    SI: 'EUR',
    SK: 'EUR',
    SM: 'EUR',
    VA: 'EUR',
    XK: 'EUR',
    // Rest of Europe
    AL: 'ALL',
    BA: 'BAM',
    BG: 'BGN',
    BY: 'BYN',
    CH: 'CHF',
    CZ: 'CZK',
    DK: 'DKK',
    GB: 'GBP',
    HU: 'HUF',
    IS: 'ISK',
    LI: 'CHF',
    MD: 'MDL',
    MK: 'MKD',
    NO: 'NOK',
    PL: 'PLN',
    RO: 'RON',
    RS: 'RSD',
    RU: 'RUB',
    SE: 'SEK',
    TR: 'TRY',
    UA: 'UAH',
    // Caucasus and Central Asia
    AM: 'AMD',
    AZ: 'AZN',
    GE: 'GEL',
    KG: 'KGS',
    KZ: 'KZT',
    TJ: 'TJS',
    TM: 'TMT',
    UZ: 'UZS',
    // Americas
    AR: 'ARS',
    BR: 'BRL',
    CA: 'CAD',
    CL: 'CLP',
    CO: 'COP',
    CR: 'CRC',
    DO: 'DOP',
    EC: 'USD',
    MX: 'MXN',
    PA: 'USD',
    PE: 'PEN',
    PR: 'USD',
    US: 'USD',
    UY: 'UYU',
    // Middle East and Africa
    AE: 'AED',
    EG: 'EGP',
    IL: 'ILS',
    JO: 'JOD',
    KE: 'KES',
    MA: 'MAD',
    NG: 'NGN',
    QA: 'QAR',
    SA: 'SAR',
    ZA: 'ZAR',
    // Asia and Oceania
    AU: 'AUD',
    BD: 'BDT',
    CN: 'CNY',
    HK: 'HKD',
    ID: 'IDR',
    IN: 'INR',
    JP: 'JPY',
    KR: 'KRW',
    LK: 'LKR',
    MN: 'MNT',
    MY: 'MYR',
    NZ: 'NZD',
    PH: 'PHP',
    PK: 'PKR',
    SG: 'SGD',
    TH: 'THB',
    TW: 'TWD',
    VN: 'VND',
};

interface SuggestCurrencyInput {
    /** The default currency saved in the user's settings, if any. */
    savedCurrency?: string | null;
    /** The supported currency codes (the currency picker's list, USR-051). */
    supportedCurrencies: Iterable<string>;
    /** The browser languages, first preferred; `navigator.languages` by default. */
    languages?: readonly string[];
}

/** `navigator.languages`, or `[navigator.language]` when the list is empty; `[]` if unreadable. */
const readBrowserLanguages = (): readonly string[] => {
    try {
        if (typeof navigator === 'undefined') {
            return [];
        }
        const { languages, language } = navigator;

        if (languages.length > 0) {
            return languages;
        }

        return language ? [language] : [];
    } catch {
        return [];
    }
};

/** The region of a language tag (`en-GB` → `GB`); null without one or for an invalid tag. */
const regionOf = (tag: string): string | null => {
    try {
        return new Intl.Locale(tag).region ?? null;
    } catch {
        return null;
    }
};

/**
 * KB USR-113: the suggested default currency, in order: the saved default currency when it is
 * supported and not `USD` (a saved `USD` cannot be told from the backend default, USR-050); else
 * the currency of the region of the first browser language that has a region, when it is
 * supported; else `USD`. Language-only (`de`) and invalid entries are skipped. No location
 * permission and no IP lookup: only what the browser says about its languages.
 */
const suggestCurrency = ({
    savedCurrency,
    supportedCurrencies,
    languages,
}: SuggestCurrencyInput): string => {
    try {
        const supported = new Set(supportedCurrencies);
        const saved = savedCurrency?.trim().toUpperCase();

        if (saved && saved !== DEFAULT_CURRENCY_CODE && supported.has(saved)) {
            return saved;
        }

        for (const tag of languages ?? readBrowserLanguages()) {
            const region = typeof tag === 'string' ? regionOf(tag) : null;

            if (region === null) {
                continue;
            }
            const currency = REGION_CURRENCIES[region.toUpperCase()];

            return currency !== undefined && supported.has(currency)
                ? currency
                : DEFAULT_CURRENCY_CODE;
        }
    } catch {
        // An exception from a browser API: the default below.
    }

    return DEFAULT_CURRENCY_CODE;
};

export { suggestCurrency, type SuggestCurrencyInput };
