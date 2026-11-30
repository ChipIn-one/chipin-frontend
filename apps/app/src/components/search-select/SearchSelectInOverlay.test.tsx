import { useState } from 'react';
import { Button, Theme } from '@radix-ui/themes';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, test, vi } from 'vitest';

import { FullScreenTask, Sheet } from 'basics/overlays';

import { SearchSelect } from './SearchSelect';

// #1072: a picker opened from an overlay is usable: focus, filter, choose, close, focus back.
// jsdom does not paint; the stacking contract is guarded in packages/tokens/tokens.test.ts.
const CURRENCIES = [
    { value: 'USD', label: 'US dollar' },
    { value: 'EUR', label: 'Euro' },
    { value: 'GBP', label: 'Pound sterling' },
];
const TITLE = 'Add expense';
const SEARCH = 'Search currency';

const Picker = ({ onChange }: { onChange: (value: string) => void }) => {
    const [value, setValue] = useState('USD');
    const label = CURRENCIES.find(item => item.value === value)?.label ?? value;

    return (
        <SearchSelect
            items={CURRENCIES}
            value={value}
            searchPlaceholder={SEARCH}
            emptyText="Nothing found"
            triggerElement={<Button>{label}</Button>}
            onChange={next => {
                setValue(next);
                onChange(next);
            }}
        />
    );
};

const OVERLAYS = [
    { name: 'Sheet', Overlay: Sheet },
    { name: 'FullScreenTask', Overlay: FullScreenTask },
] as const;

const renderInOverlay = (index: number) => {
    const { Overlay } = OVERLAYS[index] ?? OVERLAYS[0];
    const onChange = vi.fn();
    render(
        <Theme>
            <Overlay title={TITLE} open onOpenChange={() => undefined}>
                <Picker onChange={onChange} />
            </Overlay>
        </Theme>,
    );
    return { onChange, overlay: screen.getByRole('dialog', { name: TITLE }) };
};

const openPicker = async (user: ReturnType<typeof userEvent.setup>, overlay: HTMLElement) => {
    const trigger = within(overlay).getByRole('button', { name: 'US dollar' });
    await user.click(trigger);
    const search = await screen.findByRole('textbox', { name: SEARCH });
    await waitFor(() => expect(document.activeElement).toBe(search));
    return { trigger, search };
};

test.each(OVERLAYS.map((entry, index) => [entry.name, index] as const))(
    'a picker in a %s filters, selects by click, closes and returns the focus',
    async (_name, index) => {
        const user = userEvent.setup();
        const { onChange, overlay } = renderInOverlay(index);
        const { search } = await openPicker(user, overlay);

        await user.type(search, 'eu');
        expect(screen.getByRole('button', { name: 'Euro' })).toBeTruthy();
        expect(screen.queryByRole('button', { name: 'Pound sterling' })).toBeNull();

        await user.click(screen.getByRole('button', { name: 'Euro' }));

        expect(onChange).toHaveBeenCalledWith('EUR');
        await waitFor(() => expect(screen.queryByRole('textbox', { name: SEARCH })).toBeNull());
        const trigger = within(overlay).getByRole('button', { name: 'Euro' });
        await waitFor(() => expect(document.activeElement).toBe(trigger));
        expect(screen.getByRole('dialog', { name: TITLE })).toBeTruthy();
    },
);

test.each(OVERLAYS.map((entry, index) => [entry.name, index] as const))(
    'a picker in a %s selects by keyboard',
    async (_name, index) => {
        const user = userEvent.setup();
        const { onChange, overlay } = renderInOverlay(index);
        await openPicker(user, overlay);

        await user.keyboard('pound');
        // Tab order in the picker: search, its Clear button, then the filtered options.
        await user.tab();
        expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Clear search' }));
        await user.tab();
        expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Pound sterling' }));
        await user.keyboard('{Enter}');

        expect(onChange).toHaveBeenCalledWith('GBP');
        const trigger = within(overlay).getByRole('button', { name: 'Pound sterling' });
        await waitFor(() => expect(document.activeElement).toBe(trigger));
        expect(screen.getByRole('dialog', { name: TITLE })).toBeTruthy();
    },
);

test.each(OVERLAYS.map((entry, index) => [entry.name, index] as const))(
    'Escape in a picker in a %s closes only the picker',
    async (_name, index) => {
        const user = userEvent.setup();
        const { onChange, overlay } = renderInOverlay(index);
        const { trigger } = await openPicker(user, overlay);

        await user.keyboard('{Escape}');

        await waitFor(() => expect(screen.queryByRole('textbox', { name: SEARCH })).toBeNull());
        expect(screen.getByRole('dialog', { name: TITLE })).toBeTruthy();
        expect(onChange).not.toHaveBeenCalled();
        await waitFor(() => expect(document.activeElement).toBe(trigger));
    },
);
