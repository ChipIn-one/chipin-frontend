import { Popover, Theme } from '@radix-ui/themes';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, test, vi } from 'vitest';

import { Select } from '../Select';

import { List, PickerRow } from './index';

const POPOVER_BODY = 'Popover body';

const items = [
    { value: 'equal', label: 'Equally' },
    { value: 'exact', label: 'Amounts' },
];

test('works as the trigger of a Select: named by label and value, opens and picks', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();

    render(
        <List>
            <Select
                trigger="picker"
                pickerLabel="Split"
                items={items}
                value="equal"
                onChange={onChange}
            />
        </List>,
        { wrapper: Theme },
    );

    const trigger = screen.getByRole('combobox', { name: /Split.*Equally/ });
    expect(trigger.tagName).toBe('BUTTON');

    await user.click(trigger);
    await user.click(await screen.findByRole('option', { name: 'Amounts' }));

    expect(onChange).toHaveBeenCalledWith('exact');
});

test('an invalid picker sets aria-invalid; a disabled one does not open', async () => {
    const user = userEvent.setup();

    render(
        <List>
            <Select
                trigger="picker"
                pickerLabel="Split"
                items={items}
                value="equal"
                onChange={vi.fn()}
                isInvalid
            />
            <Select
                trigger="picker"
                pickerLabel="Group"
                items={items}
                value="exact"
                onChange={vi.fn()}
                isDisabled
            />
        </List>,
        { wrapper: Theme },
    );

    expect(screen.getByRole('combobox', { name: /Split/ }).getAttribute('aria-invalid')).toBe(
        'true',
    );

    const disabled = screen.getByRole('combobox', { name: /Group/ });
    expect(disabled).toHaveProperty('disabled', true);
    await user.click(disabled);
    expect(screen.queryByRole('listbox')).toBeNull();
});

test('works as a popover trigger and shows the placeholder without a value', async () => {
    const user = userEvent.setup();

    render(
        <Popover.Root>
            <Popover.Trigger>
                <PickerRow label="Category" placeholder="Pick one" />
            </Popover.Trigger>
            <Popover.Content>
                <p>{POPOVER_BODY}</p>
            </Popover.Content>
        </Popover.Root>,
        { wrapper: Theme },
    );

    const trigger = screen.getByRole('button', { name: /Category.*Pick one/ });
    expect(trigger.getAttribute('aria-expanded')).toBe('false');

    await user.click(trigger);

    expect(await screen.findByText('Popover body')).toBeTruthy();
    expect(trigger.getAttribute('aria-expanded')).toBe('true');
});

test('a picker Select opens its list as a popover under the row', async () => {
    const user = userEvent.setup();

    render(
        <List>
            <Select
                trigger="picker"
                pickerLabel="Split"
                items={items}
                value="equal"
                onChange={vi.fn()}
            />
        </List>,
        { wrapper: Theme },
    );

    await user.click(screen.getByRole('combobox', { name: /Split/ }));

    const listbox = await screen.findByRole('listbox');
    expect(listbox.getAttribute('data-side')).toBe('bottom');
});

test('a loading picker row shows a spinner and is disabled until it loads', async () => {
    const user = userEvent.setup();
    const onClick = vi.fn();

    const { rerender } = render(
        <List>
            <PickerRow label="Currency" value="USD" isLoading onClick={onClick} />
        </List>,
        { wrapper: Theme },
    );

    const row = screen.getByRole('button', { name: /Currency/ });
    expect(row).toHaveProperty('disabled', true);
    expect(row.getAttribute('aria-busy')).toBe('true');
    expect(screen.queryByText('USD')).toBeNull();
    await user.click(row);
    expect(onClick).not.toHaveBeenCalled();

    rerender(
        <List>
            <PickerRow label="Currency" value="USD" onClick={onClick} />
        </List>,
    );

    expect(screen.getByRole('button', { name: /Currency.*USD/ })).toHaveProperty('disabled', false);
});
