import { useState } from 'react';
import { Theme } from '@radix-ui/themes';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, test, vi } from 'vitest';

import { i18n } from 'i18n';

import { FullScreenTask, Sheet } from 'basics/overlays';

import { Combobox, type ComboboxItem } from './Combobox';

// #1014 (Comp-Inputs "Combobox in a Sheet"): one searchable single-select picker in a Sheet.
const CURRENCIES: ComboboxItem[] = [
    { value: 'AUD', label: 'AUD', detail: 'Australian dollar' },
    { value: 'EUR', label: 'EUR', detail: 'Euro' },
    { value: 'GBP', label: 'GBP', detail: 'Pound sterling', searchFields: ['quid'] },
    { value: 'USD', label: 'USD', detail: 'US dollar' },
];
const TITLE = 'Currency';
const SEARCH = 'Search currencies';

interface PickerProps {
    onChange?: (value: string) => void;
    recentValues?: readonly string[];
    items?: ComboboxItem[];
}

const Picker = ({ onChange, recentValues = ['USD', 'EUR'], items = CURRENCIES }: PickerProps) => {
    const [value, setValue] = useState('USD');
    const triggerLabel = `Currency ${value}`;

    return (
        <Combobox
            title={TITLE}
            trigger={<button type="button">{triggerLabel}</button>}
            items={items}
            value={value}
            onChange={next => {
                setValue(next);
                onChange?.(next);
            }}
            searchLabel={SEARCH}
            noResultsText={query => `No currencies match "${query}"`}
            emptyText="No currencies yet"
            recentValues={recentValues}
            allLabel="All currencies"
        />
    );
};

const renderPicker = (props: PickerProps = {}) => {
    const onChange = vi.fn();
    render(
        <Theme>
            <Picker onChange={onChange} {...props} />
        </Theme>,
    );
    return { onChange };
};

const isTextField = (element: Element | null) =>
    element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement;

// Opens the picker; the search takes no focus by itself (#1123), so the user taps it to type.
const open = async (user: ReturnType<typeof userEvent.setup>) => {
    const trigger = screen.getByRole('button', { name: 'Currency USD' });
    await user.click(trigger);
    const search = await screen.findByRole('combobox', { name: SEARCH });
    const sheet = screen.getByRole('dialog', { name: TITLE });
    await waitFor(() => expect(sheet.contains(document.activeElement)).toBe(true));
    expect(isTextField(document.activeElement)).toBe(false);
    await user.click(search);
    return { trigger, search, sheet };
};

test('#1123 opening the picker focuses no text field: the keyboard opens on a tap', async () => {
    const user = userEvent.setup();
    renderPicker();

    await user.click(screen.getByRole('button', { name: 'Currency USD' }));
    const sheet = await screen.findByRole('dialog', { name: TITLE });
    const search = screen.getByRole('combobox', { name: SEARCH });

    await waitFor(() => expect(sheet.contains(document.activeElement)).toBe(true));
    expect(isTextField(document.activeElement)).toBe(false);
    expect(document.activeElement).not.toBe(search);

    await user.click(search);
    expect(document.activeElement).toBe(search);
});

const optionNames = () => screen.getAllByRole('option').map(option => option.textContent);

test('#1014 empty search: Recent first, then All, the picked row checked', async () => {
    const user = userEvent.setup();
    renderPicker();
    const { search } = await open(user);

    const recent = screen.getByRole('group', { name: i18n.t('common:combobox.recent') });
    const all = screen.getByRole('group', { name: 'All currencies' });
    expect(
        within(recent)
            .getAllByRole('option')
            .map(option => option.textContent),
    ).toEqual(['USDUS dollar', 'EUREuro']);
    expect(within(all).getAllByRole('option')).toHaveLength(CURRENCIES.length);
    expect(search.getAttribute('aria-expanded')).toBe('true');
    expect(search.getAttribute('aria-controls')).toBe(screen.getByRole('listbox').id);

    const selected = screen.getAllByRole('option', { selected: true });
    expect(selected.map(option => option.textContent)).toEqual(['USDUS dollar', 'USDUS dollar']);
    expect(selected.every(option => option.querySelector('svg') !== null)).toBe(true);
    expect(within(all).getByRole('option', { name: /AUD/ }).getAttribute('aria-selected')).toBe(
        'false',
    );
});

test('#1014 without recent values there are no sections', async () => {
    const user = userEvent.setup();
    renderPicker({ recentValues: ['XXX'] });
    await open(user);

    expect(screen.queryByRole('group')).toBeNull();
    expect(optionNames()).toHaveLength(CURRENCIES.length);
});

test('#1014 typing shows one list of matches on code, name and search fields, match in bold', async () => {
    const user = userEvent.setup();
    renderPicker();
    const { search } = await open(user);

    await user.type(search, 'eu');

    expect(screen.queryByRole('group')).toBeNull();
    const euro = screen.getByRole('option', { name: /EUR/ });
    expect(optionNames()).toEqual(['EUREuro']);
    expect(Array.from(euro.querySelectorAll('mark')).map(mark => mark.textContent)).toEqual([
        'EU',
        'Eu',
    ]);
    // The first match is active, so Enter picks it.
    expect(search.getAttribute('aria-activedescendant')).toBe(euro.id);

    await user.clear(search);
    await user.type(search, 'quid');
    expect(optionNames()).toEqual(['GBPPound sterling']);
});

test('#1014 no results: one status line with the query', async () => {
    const user = userEvent.setup();
    renderPicker();
    const { search } = await open(user);

    await user.type(search, 'xyz');

    expect(screen.queryByRole('listbox')).toBeNull();
    expect(screen.getByRole('status').textContent).toBe('No currencies match "xyz"');
    expect(search.getAttribute('aria-controls')).toBeNull();
});

test('#1014 an empty list shows the empty text', async () => {
    const user = userEvent.setup();
    renderPicker({ items: [] });
    await open(user);

    expect(screen.getByRole('status').textContent).toBe('No currencies yet');
});

test('#1014 picking a row calls onChange, closes the sheet and returns the focus', async () => {
    const user = userEvent.setup();
    const { onChange } = renderPicker();
    await open(user);

    await user.click(screen.getByRole('option', { name: /AUD/ }));

    expect(onChange).toHaveBeenCalledWith('AUD');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await waitFor(() =>
        expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Currency AUD' })),
    );
});

test('#1014 arrow keys move the active option, Enter picks it', async () => {
    const user = userEvent.setup();
    const { onChange } = renderPicker();
    const { search } = await open(user);
    const options = screen.getAllByRole('option');
    const active = () => search.getAttribute('aria-activedescendant');

    expect(active()).toBeNull();
    await user.keyboard('{ArrowDown}');
    expect(active()).toBe(options[0]?.id);
    expect(options[0]?.hasAttribute('data-active')).toBe(true);
    await user.keyboard('{ArrowDown}{ArrowDown}');
    expect(active()).toBe(options[2]?.id);
    await user.keyboard('{ArrowUp}');
    expect(active()).toBe(options[1]?.id);
    await user.keyboard('{End}');
    expect(active()).toBe(options[options.length - 1]?.id);
    await user.keyboard('{Home}');
    expect(active()).toBe(options[0]?.id);
    await user.keyboard('{ArrowDown}{Enter}');

    expect(onChange).toHaveBeenCalledWith('EUR');
    await waitFor(() =>
        expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Currency EUR' })),
    );
});

test('#1014 Escape closes the sheet without a pick and the focus returns to the trigger', async () => {
    const user = userEvent.setup();
    const { onChange } = renderPicker();
    const { trigger, search } = await open(user);

    await user.type(search, 'eu');
    await user.keyboard('{Escape}');

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(onChange).not.toHaveBeenCalled();
    await waitFor(() => expect(document.activeElement).toBe(trigger));

    // The search starts empty the next time.
    await user.click(trigger);
    expect((await screen.findByRole('combobox', { name: SEARCH })).getAttribute('value')).toBe('');
});

test('#1014 the clear button empties the search and keeps the focus in it', async () => {
    const user = userEvent.setup();
    renderPicker();
    const { search } = await open(user);

    await user.type(search, 'eu');
    await user.click(screen.getByRole('button', { name: i18n.t('common:field.clearSearch') }));

    expect(search).toHaveProperty('value', '');
    expect(document.activeElement).toBe(search);
    expect(search.getAttribute('aria-activedescendant')).toBeNull();
    expect(screen.getAllByRole('group')).toHaveLength(2);
});

test('#1014 a child row is indented only in the full list', async () => {
    const user = userEvent.setup();
    const items: ComboboxItem[] = [
        { value: 'USD', label: 'USD' },
        { value: 'EUR', label: 'EUR', isIndented: true },
    ];
    renderPicker({ items, recentValues: ['EUR'] });
    const { search } = await open(user);
    const isIndented = (option: HTMLElement) => /indented/.test(option.className);

    const recent = screen.getByRole('group', { name: i18n.t('common:combobox.recent') });
    const all = screen.getByRole('group', { name: 'All currencies' });
    expect(isIndented(within(recent).getByRole('option', { name: 'EUR' }))).toBe(false);
    expect(isIndented(within(all).getByRole('option', { name: 'EUR' }))).toBe(true);

    await user.type(search, 'eu');
    expect(isIndented(screen.getByRole('option', { name: 'EUR' }))).toBe(false);
});

test('#1014 the status region stays mounted and only its text changes', async () => {
    const user = userEvent.setup();
    renderPicker();
    const { search } = await open(user);
    const status = screen.getByRole('status');

    expect(status.textContent).toBe('');
    await user.type(search, 'xyz');
    expect(screen.getByRole('status')).toBe(status);
    expect(status.textContent).toBe('No currencies match "xyz"');
});

test('#1014 Enter that ends an IME composition does not pick', async () => {
    const user = userEvent.setup();
    const { onChange } = renderPicker();
    const { search } = await open(user);

    await user.type(search, 'eu');
    fireEvent.keyDown(search, { key: 'Enter', isComposing: true });

    expect(onChange).not.toHaveBeenCalled();
    expect(screen.getByRole('dialog', { name: TITLE })).toBeTruthy();
});

// #1072: a picker opened from an overlay is usable and Escape closes only the picker.
const OVERLAYS = [
    { name: 'Sheet', Overlay: Sheet },
    { name: 'FullScreenTask', Overlay: FullScreenTask },
] as const;

test.each(OVERLAYS.map((entry, index) => [entry.name, index] as const))(
    '#1014 a Combobox in a %s picks, closes only itself and returns the focus',
    async (_name, index) => {
        const user = userEvent.setup();
        const { Overlay } = OVERLAYS[index] ?? OVERLAYS[0];
        const onChange = vi.fn();
        const outerChange = vi.fn();
        render(
            <Theme>
                <Overlay title="Add expense" open onOpenChange={outerChange}>
                    <Picker onChange={onChange} />
                </Overlay>
            </Theme>,
        );
        const { trigger, search } = await open(user);

        await user.keyboard('{Escape}');
        await waitFor(() => expect(screen.queryByRole('combobox')).toBeNull());
        expect(screen.getByRole('dialog', { name: 'Add expense' })).toBeTruthy();
        await waitFor(() => expect(document.activeElement).toBe(trigger));
        expect(search.isConnected).toBe(false);
        expect(outerChange).not.toHaveBeenCalled();

        await user.click(trigger);
        await user.type(await screen.findByRole('combobox', { name: SEARCH }), 'pound{Enter}');

        expect(onChange).toHaveBeenCalledWith('GBP');
        await waitFor(() => expect(screen.queryByRole('combobox')).toBeNull());
        expect(screen.getByRole('dialog', { name: 'Add expense' })).toBeTruthy();
        expect(outerChange).not.toHaveBeenCalled();
        await waitFor(() =>
            expect(document.activeElement).toBe(
                screen.getByRole('button', { name: 'Currency GBP' }),
            ),
        );
    },
);

// #1161: keywords are searched but never shown; rows matched by name come first.
const DRINKS: ComboboxItem[] = [
    { value: 'tea', label: 'Tea house', keywords: ['coffee', 'matcha'] },
    { value: 'bar', label: 'Bar', keywords: ['espresso martini'] },
    { value: 'coffee', label: 'Coffee & Cafes', keywords: ['latte'] },
];

test('EXP-078: a name match is listed before a keyword-only match, Enter picks the first', async () => {
    const user = userEvent.setup();
    const { onChange } = renderPicker({ items: DRINKS });
    const { search } = await open(user);

    await user.type(search, 'coffee');

    expect(optionNames()).toEqual(['Coffee & Cafes', 'Tea house']);
    const [first, second] = screen.getAllByRole('option');
    expect(search.getAttribute('aria-activedescendant')).toBe(first?.id);
    expect(first?.querySelector('mark')?.textContent).toBe('Coffee');
    // A keyword-only row shows no keyword and nothing bold.
    expect(second?.querySelector('mark')).toBeNull();

    await user.keyboard('{Enter}');
    expect(onChange).toHaveBeenCalledWith('coffee');
});

test('EXP-077: keywords match at a word start only, in item order', async () => {
    const user = userEvent.setup();
    renderPicker({ items: DRINKS });
    const { search } = await open(user);

    await user.type(search, 'mart');
    expect(optionNames()).toEqual(['Bar']);

    await user.clear(search);
    await user.type(search, 'press');
    expect(screen.queryByRole('listbox')).toBeNull();

    await user.clear(search);
    await user.type(search, 'LATT');
    expect(optionNames()).toEqual(['Coffee & Cafes']);
});

test('EXP-078: among keyword-only rows an exact keyword comes before a word-start one', async () => {
    const user = userEvent.setup();
    renderPicker({
        items: [
            { value: 'delivery', label: 'Food delivery', keywords: ['uber eats'] },
            { value: 'taxi', label: 'Taxi', keywords: ['uber', 'bolt'] },
            { value: 'uber', label: 'Uber Black' },
        ],
    });
    const { search } = await open(user);

    await user.type(search, 'uber');
    expect(optionNames()).toEqual(['Uber Black', 'Taxi', 'Food delivery']);

    await user.clear(search);
    await user.type(search, 'ube');
    expect(optionNames()).toEqual(['Uber Black', 'Food delivery', 'Taxi']);
});
