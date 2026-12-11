import { afterEach, describe, expect, test, vi } from 'vitest';

import { suggestCurrency } from './suggestCurrency';

const SUPPORTED = ['USD', 'EUR', 'GBP', 'RUB', 'KZT', 'JPY'];

const suggest = (languages: readonly string[], savedCurrency?: string | null) =>
    suggestCurrency({ savedCurrency, supportedCurrencies: SUPPORTED, languages });

afterEach(() => {
    vi.restoreAllMocks();
});

describe('USR-113 suggested currency', () => {
    test.each([
        ['en-US', 'USD'],
        ['en-GB', 'GBP'],
        ['de-DE', 'EUR'],
        ['ru-RU', 'RUB'],
        ['kk-KZ', 'KZT'],
    ])('USR-113: %s gives %s', (tag, currency) => {
        expect(suggest([tag])).toBe(currency);
    });

    test('USR-113: a language-only entry is skipped for the next one with a region', () => {
        expect(suggest(['de', 'en-GB'])).toBe('GBP');
    });

    test('USR-113: an invalid entry is skipped', () => {
        expect(suggest(['not a tag!', '', 'ru-RU'])).toBe('RUB');
    });

    test('USR-113: with no region in any entry, the likely region of the first valid one decides', () => {
        expect(suggest(['de'])).toBe('EUR');
        expect(suggest(['xx-invalid', 'ru'])).toBe('RUB');
        expect(suggest(['bg'])).toBe('EUR');
    });

    test('USR-113: no valid entry at all gives USD', () => {
        expect(suggest(['not a tag!', ''])).toBe('USD');
        expect(suggest([])).toBe('USD');
    });

    test('USR-113: the first entry with a region decides, even when its currency is not supported', () => {
        // CH → CHF is not in the supported list: USD, not the later en-GB.
        expect(suggest(['de-CH', 'en-GB'])).toBe('USD');
    });

    test('USR-113: a region with no known currency gives USD', () => {
        expect(suggest(['en-AQ'])).toBe('USD');
        expect(suggest(['es-419'])).toBe('USD');
    });

    test('USR-113: an exception from the browser API gives USD', () => {
        // `Intl.Locale` is a constructor: vitest wants a `function` (not an arrow) to mock `new`.
        const locale = vi.spyOn(Intl, 'Locale').mockImplementation(function () {
            throw new Error('Intl.Locale is broken');
        });

        expect(suggest(['en-GB'])).toBe('USD');
        expect(locale).toHaveBeenCalled();
    });

    test('USR-113: unreadable navigator languages give USD', () => {
        vi.spyOn(navigator, 'languages', 'get').mockImplementation(() => {
            throw new Error('blocked');
        });

        expect(suggestCurrency({ supportedCurrencies: SUPPORTED })).toBe('USD');
    });

    test('USR-113: reads navigator.languages, then navigator.language when the list is empty', () => {
        vi.spyOn(navigator, 'languages', 'get').mockReturnValue(['ru-RU']);
        expect(suggestCurrency({ supportedCurrencies: SUPPORTED })).toBe('RUB');

        vi.spyOn(navigator, 'languages', 'get').mockReturnValue([]);
        vi.spyOn(navigator, 'language', 'get').mockReturnValue('en-GB');
        expect(suggestCurrency({ supportedCurrencies: SUPPORTED })).toBe('GBP');
    });

    test('USR-113: a saved supported currency other than USD comes first', () => {
        expect(suggest(['en-GB'], 'JPY')).toBe('JPY');
        expect(suggest(['en-GB'], 'jpy')).toBe('JPY');
    });

    test('USR-113: a saved USD is ignored in favour of the browser region', () => {
        expect(suggest(['de-DE'], 'USD')).toBe('EUR');
    });

    test('USR-113: a saved unsupported currency is ignored', () => {
        expect(suggest(['de-DE'], 'XYZ')).toBe('EUR');
        expect(suggest(['de-DE'], null)).toBe('EUR');
    });
});
