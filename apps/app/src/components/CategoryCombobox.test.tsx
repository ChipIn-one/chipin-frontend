import { Theme } from '@radix-ui/themes';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, test, vi } from 'vitest';

import { i18n } from 'i18n';
import { createTestQueryClient, renderWithQueryClient } from 'test/renderWithQueryClient';

import { CategoryCombobox } from './CategoryCombobox';

const renderCombobox = (value: string) => {
    const onChange = vi.fn();

    renderWithQueryClient(
        <Theme>
            <CategoryCombobox value={value} onChange={onChange} />
        </Theme>,
        createTestQueryClient(),
    );

    return { onChange };
};

const label = (key: string) => i18n.t(`group:expenses.modal.${key}`);

test('#1014 Recent is the picked category, then the default one; subcategories sit one level in', async () => {
    const user = userEvent.setup();
    renderCombobox('coffee');

    await user.click(
        screen.getByRole('button', { name: new RegExp(label('subcategories.coffee')) }),
    );

    const recent = screen.getByRole('group', { name: i18n.t('common:combobox.recent') });
    expect(
        within(recent)
            .getAllByRole('option')
            .map(option => option.textContent),
    ).toEqual([label('subcategories.coffee'), label('categories.other')]);
    const all = screen.getByRole('group', { name: label('categoryAll') });
    expect(
        within(all)
            .getByRole('option', { name: label('subcategories.groceries') })
            .className.includes('indented'),
    ).toBe(true);
});

test('#1014 a subcategory also matches the name of its category', async () => {
    const user = userEvent.setup();
    const { onChange } = renderCombobox('other');

    await user.click(screen.getByRole('button', { name: new RegExp(label('categories.other')) }));
    await user.type(
        screen.getByRole('combobox', { name: label('categorySearchPlaceholder') }),
        label('categories.food'),
    );

    const names = screen.getAllByRole('option').map(option => option.textContent);
    expect(names).toContain(label('subcategories.groceries'));
    expect(names).not.toContain(label('categories.transport'));

    await user.click(screen.getByRole('option', { name: label('subcategories.groceries') }));
    expect(onChange).toHaveBeenCalledWith('groceries');
});

const searchFor = async (query: string) => {
    const user = userEvent.setup();
    const result = renderCombobox('other');

    await user.click(screen.getByRole('button', { name: new RegExp(label('categories.other')) }));
    const search = screen.getByRole('combobox', { name: label('categorySearchPlaceholder') });
    await user.type(search, query);

    return { ...result, user, search };
};

test.each(['coffee', 'latte', 'capp', 'starbucks'])(
    'EXP-077: "%s" lists Coffee & Cafes first',
    async query => {
        await searchFor(query);

        expect(screen.getAllByRole('option')[0]?.textContent).toBe(label('subcategories.coffee'));
    },
);

test('EXP-077: a category name still matches as before', async () => {
    await searchFor(label('subcategories.pharmacy'));

    expect(screen.getAllByRole('option')[0]?.textContent).toBe(label('subcategories.pharmacy'));
});

test('EXP-078: "uber" lists Taxi before Food delivery', async () => {
    await searchFor('uber');

    const names = screen.getAllByRole('option').map(option => option.textContent);
    expect(names.slice(0, 2)).toEqual([
        label('subcategories.taxi'),
        label('subcategories.food_delivery'),
    ]);
});

test.each([
    ['grab', 'taxi'],
    ['wolt', 'food_delivery'],
    ['airbnb', 'accommodation'],
    ['petrol station', 'fuel'],
])('EXP-077: "%s" lists the %s subcategory first', async (query, subcategory) => {
    await searchFor(query);

    expect(screen.getAllByRole('option')[0]?.textContent).toBe(
        label(`subcategories.${subcategory}`),
    );
});

test('EXP-078: Enter picks the first row a keyword finds', async () => {
    const { onChange, user } = await searchFor('cappuccino');

    await user.keyboard('{Enter}');
    expect(onChange).toHaveBeenCalledWith('coffee');
});

test('EXP-077: in the Russian UI Russian and English keywords both find Coffee & Cafes', async () => {
    await i18n.changeLanguage('ru');

    try {
        const { user, search } = await searchFor('капуч');
        expect(screen.getAllByRole('option')[0]?.textContent).toBe(label('subcategories.coffee'));

        await user.clear(search);
        await user.type(search, 'кофе');
        expect(screen.getAllByRole('option')[0]?.textContent).toBe(label('subcategories.coffee'));

        await user.clear(search);
        await user.type(search, 'заправки');
        expect(screen.getAllByRole('option')[0]?.textContent).toBe(label('subcategories.fuel'));

        await user.clear(search);
        await user.type(search, 'пятерочка');
        expect(screen.getAllByRole('option')[0]?.textContent).toBe(
            label('subcategories.groceries'),
        );

        await user.clear(search);
        await user.type(search, 'latte');
        expect(screen.getAllByRole('option')[0]?.textContent).toBe(label('subcategories.coffee'));
    } finally {
        await i18n.changeLanguage('en');
    }
});
