import { SECOND } from 'constants/time';
import { getUnixTimestampInSec } from 'helpers/time';

/** Premium is active until `subscriptionUntil` (Unix seconds): hidden from that moment on. */
const isPremiumActive = (subscriptionUntil: number | null): boolean =>
    subscriptionUntil !== null && subscriptionUntil > getUnixTimestampInSec();

/** English dates read day-month-year, as in the mockup (es1118): British English order. */
const dateLocale = (locale: string): string =>
    locale.split(/[-_]/)[0]?.toLowerCase() === 'en' ? 'en-GB' : locale;

/**
 * The Premium end date: `long` "1 December 2027", `short` "1 Dec 2027". English is always
 * day-month-year; other languages keep their own order ("1 декабря 2027 г.").
 */
const formatPremiumDate = (
    locale: string,
    subscriptionUntil: number,
    month: 'long' | 'short',
): string =>
    new Intl.DateTimeFormat(dateLocale(locale), { day: 'numeric', month, year: 'numeric' }).format(
        new Date(subscriptionUntil * SECOND),
    );

/** A place or the promo size, grouped as the locale writes it ("5,000", "5 000"); not money. */
const formatPromoCount = (locale: string, count: number): string => count.toLocaleString(locale);

/**
 * USR-036: the user's place in the promo from the server counter, only when the server gives the
 * limit and the place is in [1, limit]; otherwise null (the position line is left out).
 */
const promoPlace = (
    remaining: number | null,
    limit: number | null,
): { position: number; limit: number } | null => {
    if (remaining === null || limit === null) {
        return null;
    }
    const position = limit - remaining;

    return Number.isInteger(position) && position >= 1 && position <= limit
        ? { position, limit }
        : null;
};

export { formatPremiumDate, formatPromoCount, isPremiumActive, promoPlace };
