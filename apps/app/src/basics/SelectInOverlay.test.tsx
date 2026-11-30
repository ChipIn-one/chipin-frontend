import { useState } from 'react';
import { Theme } from '@radix-ui/themes';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, test, vi } from 'vitest';

import { Sheet } from 'basics/overlays';

import { Select } from './Select';

// #1072: the item-aligned Select (Settle up currency, Leave group new owner) inside an overlay is
// usable and Escape closes only the list. The stacking itself (jsdom does not paint) is guarded in
// packages/tokens/tokens.test.ts.
const ITEMS = [
    { value: 'USD', label: 'USD' },
    { value: 'EUR', label: 'EUR' },
];
const TITLE = 'Settle up';

const renderSelectInSheet = () => {
    const onChange = vi.fn();
    const Wrapped = () => {
        const [value, setValue] = useState('USD');

        return (
            <Select
                items={ITEMS}
                value={value}
                onChange={next => {
                    setValue(next);
                    onChange(next);
                }}
            />
        );
    };
    render(
        <Theme>
            <Sheet title={TITLE} open onOpenChange={() => undefined}>
                <Wrapped />
            </Sheet>
        </Theme>,
    );
    return { onChange, overlay: screen.getByRole('dialog', { name: TITLE }) };
};

test('an item-aligned Select in a Sheet selects an option and keeps the Sheet open', async () => {
    const user = userEvent.setup();
    const { onChange, overlay } = renderSelectInSheet();

    await user.click(within(overlay).getByRole('combobox'));
    await user.click(await screen.findByRole('option', { name: 'EUR' }));

    expect(onChange).toHaveBeenCalledWith('EUR');
    await waitFor(() => expect(screen.queryByRole('listbox')).toBeNull());
    expect(screen.getByRole('dialog', { name: TITLE })).toBeTruthy();
});

test('Escape in an item-aligned Select in a Sheet closes only the list', async () => {
    const user = userEvent.setup();
    const { onChange, overlay } = renderSelectInSheet();
    const trigger = within(overlay).getByRole('combobox');

    await user.click(trigger);
    await screen.findByRole('listbox');
    await user.keyboard('{Escape}');

    await waitFor(() => expect(screen.queryByRole('listbox')).toBeNull());
    expect(screen.getByRole('dialog', { name: TITLE })).toBeTruthy();
    expect(onChange).not.toHaveBeenCalled();
    await waitFor(() => expect(document.activeElement).toBe(trigger));
});
