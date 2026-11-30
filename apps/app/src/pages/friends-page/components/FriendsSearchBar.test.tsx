// #950: the friends search field and the currency filter have accessible names; #1013 chips.
import { Theme } from '@radix-ui/themes';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, test, vi } from 'vitest';

import { FriendsSearchBar } from './FriendsSearchBar';

import 'i18n/index';

const renderBar = (filterKey = 'all') =>
    render(
        <FriendsSearchBar
            search=""
            onSearchChange={vi.fn()}
            currencies={['USD', 'EUR']}
            filterKey={filterKey}
            onFilterChange={vi.fn()}
            isLoading={false}
        />,
        { wrapper: Theme },
    );

test('#950: the search field is named "Search friends"', () => {
    renderBar();

    expect(screen.getByRole('textbox', { name: 'Search friends' })).toBeTruthy();
});

test('#1013: the currency filter is one named group of FilterChips, All pressed by default', () => {
    renderBar();

    const chips = within(screen.getByRole('group', { name: 'Filter by currency' })).getAllByRole(
        'button',
    );

    expect(chips.map(chip => chip.textContent)).toEqual(['All', 'USD', 'EUR']);
    expect(chips.map(chip => chip.getAttribute('aria-pressed'))).toEqual([
        'true',
        'false',
        'false',
    ]);
});

test('#1013: a selected currency is the pressed chip and a click picks another', async () => {
    const onFilterChange = vi.fn();
    const user = userEvent.setup();

    render(
        <FriendsSearchBar
            search=""
            onSearchChange={vi.fn()}
            currencies={['USD', 'EUR']}
            filterKey="EUR"
            onFilterChange={onFilterChange}
            isLoading={false}
        />,
        { wrapper: Theme },
    );

    expect(screen.getByRole('button', { name: 'EUR' }).getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByRole('button', { name: 'All' }).getAttribute('aria-pressed')).toBe('false');

    await user.click(screen.getByRole('button', { name: 'USD' }));
    expect(onFilterChange).toHaveBeenCalledWith('USD');
});

test('#1013: no currency filter without currencies', () => {
    render(
        <FriendsSearchBar
            search=""
            onSearchChange={vi.fn()}
            currencies={[]}
            filterKey="all"
            onFilterChange={vi.fn()}
            isLoading={false}
        />,
        { wrapper: Theme },
    );

    expect(screen.queryByRole('group', { name: 'Filter by currency' })).toBeNull();
});

test.each([
    ['another currency', ['USD']],
    ['no currency', []],
])(
    '#1013: a selected currency outside the search result with %s stays a pressed chip and All resets',
    async (_, currencies) => {
        const onFilterChange = vi.fn();
        const user = userEvent.setup();

        render(
            <FriendsSearchBar
                search="zz"
                onSearchChange={vi.fn()}
                currencies={currencies}
                filterKey="EUR"
                onFilterChange={onFilterChange}
                isLoading={false}
            />,
            { wrapper: Theme },
        );

        const chips = within(
            screen.getByRole('group', { name: 'Filter by currency' }),
        ).getAllByRole('button');

        expect(chips.map(chip => chip.textContent)).toEqual(['All', ...currencies, 'EUR']);
        expect(screen.getByRole('button', { name: 'EUR' }).getAttribute('aria-pressed')).toBe(
            'true',
        );

        await user.click(screen.getByRole('button', { name: 'All' }));
        expect(onFilterChange).toHaveBeenCalledWith('all');
    },
);
