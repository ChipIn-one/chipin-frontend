// #1267: the react-i18next contract the app relies on (react-i18next 18 with i18next 27): `Trans`
// with named components, values, namespaces, plurals and language switching.
import { memo } from 'react';
import { act, render, screen } from '@testing-library/react';
import i18next, { type i18n as I18n } from 'i18next';
import { I18nextProvider, Trans, useTranslation } from 'react-i18next';
import { describe, expect, test } from 'vitest';

import { i18n } from 'i18n';

/** Renders its own text like the app's `Amount`: a paired `<amount></amount>` tag gives it no children. */
const Money = ({ value, tag = 'em' }: { value: string; tag?: 'em' | 's' | 'strong' }) => {
    const Tag = tag;
    return <Tag>{value}</Tag>;
};

describe('Trans with the app resources', () => {
    test('fills named components and keeps a value with `&` as written', () => {
        const { container } = render(
            <Trans
                t={i18n.getFixedT('en', 'activity')}
                i18nKey="pane.announcement"
                values={{ title: 'Tom & Jerry <b>' }}
                components={{ amount: <Money tag="strong" value="12.50 EUR" /> }}
            />,
        );

        expect(container.textContent).toBe('Tom & Jerry <b>, 12.50 EUR');
        expect(container.querySelector('strong')?.textContent).toBe('12.50 EUR');
        expect(container.querySelector('b')).toBeNull();
    });

    test('fills self-closing and paired component tags', () => {
        const { container } = render(
            <>
                <Trans
                    t={i18n.getFixedT('en', 'activity')}
                    i18nKey="pane.amountChange"
                    components={{
                        from: <Money tag="s" value="10" />,
                        to: <Money tag="strong" value="12" />,
                    }}
                />
                <Trans
                    t={i18n.getFixedT('ru', 'friends')}
                    i18nKey="settleUp.recordAmount"
                    components={{ amount: <Money value="5 EUR" /> }}
                />
            </>,
        );

        expect(container.querySelector('s')?.textContent).toBe('10');
        expect(container.querySelector('strong')?.textContent).toBe('12');
        expect(container.textContent).toContain('Amount 10 → 12');
        expect(container.querySelector('em')?.textContent).toBe('5 EUR');
    });

    test('reads a key of another namespace through its `ns:` prefix', () => {
        const { container } = render(
            <Trans
                t={i18n.getFixedT('en', 'common')}
                i18nKey="activity:pane.amountChange"
                components={{ from: <Money tag="s" value="1" />, to: <Money tag="s" value="2" /> }}
            />,
        );

        expect(container.textContent).toBe('Amount 1 → 2');
    });

    test('picks the plural form of each language', () => {
        const en = i18n.getFixedT('en', 'dashboard');
        const ru = i18n.getFixedT('ru', 'dashboard');

        expect(en('groupsCard.members', { count: 1 })).toBe('1 member');
        expect(en('groupsCard.members', { count: 2 })).toBe('2 members');
        expect(ru('groupsCard.members', { count: 1 })).toBe('1 участник');
        expect(ru('groupsCard.members', { count: 3 })).toBe('3 участника');
        expect(ru('groupsCard.members', { count: 5 })).toBe('5 участников');
        expect(ru('groupsCard.members', { count: 21 })).toBe('21 участник');
    });
});

describe('language switching', () => {
    const instance = (): Promise<I18n> => {
        const created = i18next.createInstance();

        return created
            .init({
                lng: 'en',
                fallbackLng: 'en',
                supportedLngs: ['en', 'ru'],
                defaultNS: 'common',
                interpolation: { escapeValue: false },
                resources: {
                    en: {
                        common: {
                            hello: 'Hello, <name>{{name}}</name>',
                            items_one: '{{count}} item',
                            items_other: '{{count}} items',
                        },
                    },
                    ru: {
                        common: {
                            hello: 'Привет, <name>{{name}}</name>',
                            items_one: '{{count}} предмет',
                            items_few: '{{count}} предмета',
                            items_many: '{{count}} предметов',
                            items_other: '{{count}} предмета',
                        },
                    },
                },
            })
            .then(() => created);
    };

    const Greeting = memo(() => (
        <span data-testid="greeting">
            <Trans i18nKey="hello" values={{ name: 'Ann' }} components={{ name: <b /> }} />
        </span>
    ));

    const Screen = () => {
        const { t, i18n: current } = useTranslation();

        return (
            <>
                <span data-testid="items">{t('items', { count: 5 })}</span>
                <span data-testid="language">{current.language}</span>
            </>
        );
    };

    test('useTranslation and a memoized Trans follow changeLanguage', async () => {
        const local = await instance();
        render(
            <I18nextProvider i18n={local}>
                <Screen />
                <Greeting />
            </I18nextProvider>,
        );

        expect(screen.getByTestId('items').textContent).toBe('5 items');
        expect(screen.getByTestId('greeting').textContent).toBe('Hello, Ann');
        expect(screen.getByTestId('language').textContent).toBe('en');

        await act(() => local.changeLanguage('ru'));

        expect(screen.getByTestId('items').textContent).toBe('5 предметов');
        expect(screen.getByTestId('greeting').textContent).toBe('Привет, Ann');
        expect(screen.getByTestId('greeting').querySelector('b')?.textContent).toBe('Ann');
        expect(screen.getByTestId('language').textContent).toBe('ru');
    });
});
