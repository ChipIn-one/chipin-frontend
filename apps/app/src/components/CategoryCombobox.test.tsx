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
