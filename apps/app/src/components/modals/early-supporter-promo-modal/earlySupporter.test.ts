import { expect, test } from 'vitest';

import { i18n, i18nReady } from 'i18n/index';

import { formatPremiumDate } from './earlySupporter';

// Midday UTC, so the calendar day is 1 December in every test time zone.
const UNTIL = Date.UTC(2027, 11, 1, 12) / 1000;

test.each(['en', 'en-US', 'en-GB'])(
    'USR-037 USR-039 writes the %s Premium date day-month-year',
    locale => {
        expect(formatPremiumDate(locale, UNTIL, 'long')).toBe('1 December 2027');
        expect(formatPremiumDate(locale, UNTIL, 'short')).toBe('1 Dec 2027');
    },
);

test('USR-037 USR-039 keeps the Russian Premium date as before', () => {
    expect(formatPremiumDate('ru', UNTIL, 'long')).toBe('1 декабря 2027 г.');
    expect(formatPremiumDate('ru', UNTIL, 'short')).toBe('1 дек. 2027 г.');
});

test('USR-037 ends the English position line with a full stop, Russian unchanged', async () => {
    await i18nReady;
    await i18n.loadLanguages(['en', 'ru']);
    const options = { position: '312', total: '5,000' };

    expect(i18n.getFixedT('en', 'landing')('promo.position', options)).toBe(
        'You’re #312 of 5,000.',
    );
    expect(i18n.getFixedT('ru', 'landing')('promo.position', { ...options, total: '5 000' })).toBe(
        'Вы №312 из 5 000',
    );
});
