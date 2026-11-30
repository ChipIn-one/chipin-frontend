import { Theme } from '@radix-ui/themes';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, test, vi } from 'vitest';

import { ActivityHeader } from './ActivityHeader';

vi.mock('react-i18next', () => ({
    useTranslation: () => ({ t: (key: string) => key }),
}));

test('removes the settings action and keeps activity filters interactive', () => {
    const onFilterChange = vi.fn();
    const user = userEvent.setup();

    render(
        <Theme>
            <ActivityHeader isLoading={false} activeFilter="all" onFilterChange={onFilterChange} />
        </Theme>,
    );

    expect(screen.queryByRole('button', { name: 'filterSettingsAction' })).toBeNull();
    expect(screen.getByRole('button', { name: 'filterAll' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'filterExpenses' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'filterSettlements' })).toBeTruthy();

    return user.click(screen.getByRole('button', { name: 'filterExpenses' })).then(() => {
        expect(onFilterChange).toHaveBeenCalledWith('expenses');
    });
});

test('#1013: the activity filters are FilterChips in one named group, the active one pressed', () => {
    render(
        <Theme>
            <ActivityHeader isLoading={false} activeFilter="settlements" onFilterChange={vi.fn()} />
        </Theme>,
    );

    const chips = within(screen.getByRole('group', { name: 'filtersLabel' })).getAllByRole(
        'button',
    );

    expect(chips.map(chip => chip.textContent)).toEqual([
        'filterAll',
        'filterExpenses',
        'filterSettlements',
    ]);
    expect(chips.map(chip => chip.getAttribute('aria-pressed'))).toEqual([
        'false',
        'false',
        'true',
    ]);
});
