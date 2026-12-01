import { Theme } from '@radix-ui/themes';
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, test, vi } from 'vitest';

import { Dropdown } from './Dropdown';

test('exposes a selected radio item in a selectable section', () => {
    const interaction = userEvent.setup();
    const onValueChange = vi.fn();
    const triggerLabel = 'Open menu';

    render(
        <Theme>
            <Dropdown
                sections={[
                    {
                        label: 'Language',
                        value: 'en',
                        onValueChange,
                        items: [
                            { value: 'en', label: 'English' },
                            { value: 'ru', label: 'Russian' },
                        ],
                    },
                ]}
                trigger={<button type="button">{triggerLabel}</button>}
            />
        </Theme>,
    );

    return interaction
        .click(screen.getByRole('button', { name: triggerLabel }))
        .then(() => {
            expect(
                screen.getByRole('menuitemradio', {
                    name: 'English',
                    checked: true,
                }),
            ).toBeTruthy();

            return interaction.click(
                screen.getByRole('menuitemradio', {
                    name: 'Russian',
                    checked: false,
                }),
            );
        })
        .then(() => {
            expect(onValueChange).toHaveBeenCalledWith('ru');
        });
});

test('OVL-001 system Back closes the open menu and keeps the page URL', async () => {
    const interaction = userEvent.setup();
    const triggerLabel = 'Friend actions';
    const pageUrl = window.location.href;
    render(
        <Theme>
            <Dropdown
                items={[{ value: 'remove', label: 'Remove friend' }]}
                trigger={<button type="button">{triggerLabel}</button>}
            />
        </Theme>,
    );
    await interaction.click(screen.getByRole('button', { name: triggerLabel }));
    expect(screen.getByRole('menu')).toBeTruthy();

    await act(async () => {
        window.history.back();
        for (let tick = 0; tick < 10; tick += 1) {
            await new Promise(resolve => setTimeout(resolve, 0));
        }
    });

    expect(screen.queryByRole('menu')).toBeNull();
    expect(window.location.href).toBe(pageUrl);
});
