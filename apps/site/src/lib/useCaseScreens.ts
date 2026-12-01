import type { SupportedLocale } from '../i18n/locales';

import type { IconName } from './icons';
import type { Member } from './landingImages';

// The app screens of the situations (#1048, #147, design "SEO pages" v58, usecase-UcScreen): each
// group's Balances tab as Den sees it. The home page shows the first four (`isHomeUseCase`); the
// use cases page shows all five. Amounts are whole cents of the group currency, shown by
// `formatMoney` as the hero device shows them; the words are in landing.json (`uses.rows.*`) and,
// for the team lunches, useCases.json (`rows.teams`). Every group adds up (useCaseScreens.test.ts):
// Den's net = the sum of what the others owe him = what he lent minus what he borrowed in the
// expenses shown, and the expenses shown are all that was spent.

type UseCaseId = 'trips' | 'flatmates' | 'couples' | 'events' | 'teams';

/** The situations of the home page; the team lunches are only on the use cases page. */
type HomeUseCaseId = Exclude<UseCaseId, 'teams'>;

interface Debtor {
    member: Member;
    /** The member's share of all the group's expenses. */
    share: number;
    /** What the member paid. */
    paid: number;
    /** What the member pays Den when the group settles up (greedy, KB simplify-debts). */
    owes: number;
}

interface Expense {
    icon: IconName;
    paidBy: Member;
    total: number;
    /** Den's part of it: lent when Den paid, borrowed otherwise. */
    yourPart: number;
}

interface UseCaseScreen {
    currency: 'EUR' | 'GBP' | 'PLN' | 'USD';
    members: readonly Member[];
    /** Den's net: what the group owes him in all. */
    net: number;
    spent: number;
    /** The payments that settle the whole group, as the greedy settling counts them. */
    payments: 1 | 2 | 3;
    debtors: readonly Debtor[];
    /** The latest three expenses, newest first. */
    expenses: readonly [Expense, Expense, Expense];
}

interface UseCase {
    id: UseCaseId;
    icon: IconName;
    screen: UseCaseScreen;
}

/** The viewer of every screen. */
const VIEWER: Member = 'den';

/** The members' own Latin spellings, the same in every language. */
const MEMBER_NAMES: Record<Member, string> = {
    den: 'Den',
    michal: 'Michał',
    aleh: 'Aleh',
    superkeka: 'superkeka',
};

const ALL: readonly Member[] = ['den', 'michal', 'aleh', 'superkeka'];

const USE_CASES: readonly UseCase[] = [
    {
        id: 'trips',
        icon: 'plane',
        screen: {
            currency: 'EUR',
            members: ALL,
            net: 14000,
            spent: 40000,
            payments: 2,
            debtors: [
                { member: 'superkeka', share: 10000, paid: 0, owes: 10000 },
                { member: 'aleh', share: 10000, paid: 6000, owes: 4000 },
            ],
            expenses: [
                { icon: 'bed', paidBy: 'den', total: 24000, yourPart: 18000 },
                { icon: 'utensils', paidBy: 'michal', total: 10000, yourPart: 2500 },
                { icon: 'bus', paidBy: 'aleh', total: 6000, yourPart: 1500 },
            ],
        },
    },
    {
        id: 'flatmates',
        icon: 'house',
        screen: {
            currency: 'GBP',
            members: ALL,
            net: 130400,
            spent: 198400,
            payments: 3,
            debtors: [
                { member: 'superkeka', share: 49600, paid: 0, owes: 49600 },
                { member: 'michal', share: 49600, paid: 6400, owes: 43200 },
                { member: 'aleh', share: 49600, paid: 12000, owes: 37600 },
            ],
            expenses: [
                { icon: 'house', paidBy: 'den', total: 180000, yourPart: 135000 },
                { icon: 'receipt', paidBy: 'aleh', total: 12000, yourPart: 3000 },
                { icon: 'shoppingCart', paidBy: 'michal', total: 6400, yourPart: 1600 },
            ],
        },
    },
    {
        id: 'couples',
        icon: 'heart',
        screen: {
            currency: 'USD',
            members: ['den', 'michal'],
            net: 3020,
            spent: 16040,
            payments: 1,
            debtors: [{ member: 'michal', share: 8020, paid: 5000, owes: 3020 }],
            expenses: [
                { icon: 'shoppingCart', paidBy: 'den', total: 8640, yourPart: 4320 },
                { icon: 'receipt', paidBy: 'michal', total: 5000, yourPart: 2500 },
                { icon: 'ticket', paidBy: 'den', total: 2400, yourPart: 1200 },
            ],
        },
    },
    {
        id: 'events',
        icon: 'partyPopper',
        screen: {
            currency: 'PLN',
            members: ALL,
            net: 47000,
            spent: 132000,
            payments: 3,
            // superkeka (share 330, paid 120) pays Den 140 and Michał 70: three payments in all.
            debtors: [
                { member: 'aleh', share: 33000, paid: 0, owes: 33000 },
                { member: 'superkeka', share: 33000, paid: 12000, owes: 14000 },
            ],
            expenses: [
                { icon: 'mapPin', paidBy: 'den', total: 80000, yourPart: 60000 },
                { icon: 'utensils', paidBy: 'michal', total: 40000, yourPart: 10000 },
                { icon: 'partyPopper', paidBy: 'superkeka', total: 12000, yourPart: 3000 },
            ],
        },
    },
    {
        id: 'teams',
        icon: 'utensils',
        screen: {
            currency: 'EUR',
            members: ALL,
            net: 3800,
            spent: 23200,
            payments: 3,
            // superkeka (share 58, paid 0) pays Aleh 58 and Michał pays Den 38 and Aleh 4.
            debtors: [{ member: 'michal', share: 5800, paid: 1600, owes: 3800 }],
            expenses: [
                { icon: 'utensils', paidBy: 'den', total: 9600, yourPart: 7200 },
                { icon: 'utensils', paidBy: 'aleh', total: 12000, yourPart: 3000 },
                { icon: 'receipt', paidBy: 'michal', total: 1600, yourPart: 400 },
            ],
        },
    },
];

const isHomeUseCase = (id: UseCaseId): id is HomeUseCaseId => id !== 'teams';

/** The number separators of each site language, as the hero device writes amounts. */
const SEPARATORS: Record<SupportedLocale, { group: string; decimal: string }> = {
    en: { group: ',', decimal: '.' },
    ru: { group: '\u00a0', decimal: ',' },
};

/** Whole cents as `1,304.00` (en) or `1 304,00` (ru, no-break space). */
const formatAmount = (cents: number, locale: SupportedLocale): string => {
    const { group, decimal } = SEPARATORS[locale];
    const integer = String(Math.floor(cents / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, group);
    const fraction = String(cents % 100).padStart(2, '0');

    return `${integer}${decimal}${fraction}`;
};

/** An amount with its currency code after a no-break space: `140.00 EUR`. */
const formatMoney = (cents: number, currency: string, locale: SupportedLocale): string =>
    [formatAmount(cents, locale), currency].join('\u00a0');

export { formatAmount, formatMoney, isHomeUseCase, MEMBER_NAMES, USE_CASES, VIEWER };
export type { Debtor, Expense, HomeUseCaseId, UseCase, UseCaseId, UseCaseScreen };
