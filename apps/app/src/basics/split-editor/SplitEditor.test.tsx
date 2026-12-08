import { PROP_COLOR } from '@chipin/tokens/theme';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, test, vi } from 'vitest';

import { SplitEditor, SplitEditorRow, SplitProgress, type SplitProgressState } from './SplitEditor';

import styles from './SplitEditor.module.css';

const CAPTION = 'caption';

const METHODS = [
    { value: 'equal', label: 'Equally' },
    { value: 'amounts', label: 'Amounts' },
] as const;

const NOT_IN_SPLIT = 'Not in split';

test('EXP-079 the method is a segmented radio group with its help line, and reports the pick', async () => {
    const user = userEvent.setup();
    const onMethodChange = vi.fn();

    render(
        <SplitEditor
            methodLabel="Split method"
            methods={METHODS}
            method="equal"
            onMethodChange={onMethodChange}
            methodHelp="Everyone ticked pays the same."
            participantsTitle="Who is in this split · 1 of 1"
        >
            <SplitEditorRow
                avatar={null}
                name="Alex"
                share="30.00 USD"
                excludedLabel={NOT_IN_SPLIT}
            />
        </SplitEditor>,
    );

    const methods = screen.getByRole('radiogroup', { name: 'Split method' });

    expect(
        within(methods).getByRole('radio', { name: 'Equally' }).getAttribute('aria-checked'),
    ).toBe('true');
    expect(screen.getByText('Everyone ticked pays the same.')).toBeTruthy();
    // The count is part of the list's name.
    expect(screen.getByRole('group', { name: 'Who is in this split · 1 of 1' })).toBeTruthy();
    // The sheet title names the editor: the people title is the only heading inside.
    expect(screen.getAllByRole('heading').map(heading => heading.textContent)).toEqual([
        'Who is in this split · 1 of 1',
    ]);
    await user.click(within(methods).getByRole('radio', { name: 'Amounts' }));
    expect(onMethodChange).toHaveBeenCalledWith('amounts');
});

test('EXP-079 a row without a field is the label of its include checkbox, the tick first', async () => {
    const user = userEvent.setup();
    const onCheckedChange = vi.fn();

    render(
        <SplitEditorRow
            avatar={<span data-testid="avatar" />}
            name="Sam"
            share="30.00 USD"
            include={{ checked: true, onCheckedChange, label: 'Include Sam in split' }}
            excludedLabel={NOT_IN_SPLIT}
        />,
    );

    const checkbox = screen.getByRole('checkbox', { name: 'Include Sam in split' });
    const row = checkbox.closest(`.${styles.row}`);
    const label = row?.querySelector('label');

    // Columns: tick, then the label of the checkbox with the avatar, the name and the money.
    expect(row?.firstElementChild?.contains(checkbox)).toBe(true);
    expect(row?.lastElementChild).toBe(label);
    expect(label?.htmlFor).toBe(checkbox.id);
    expect(label?.lastElementChild?.textContent).toBe('30.00 USD');
    expect(checkbox.parentElement?.classList).toContain(styles.include);
    await user.click(screen.getByText('Sam'));
    expect(onCheckedChange).toHaveBeenCalledWith(false);
});

test('EXP-079 a person left out shows "Not in split" in the money column instead of the field', async () => {
    const user = userEvent.setup();
    const onCheckedChange = vi.fn();

    render(
        <SplitEditorRow
            avatar={null}
            name="Riley"
            field={{
                value: '20',
                onChange: vi.fn(),
                label: 'Riley amount',
                unit: 'USD',
                inputMode: 'decimal',
                width: 'amount',
            }}
            include={{ checked: false, onCheckedChange, label: 'Include Riley in split' }}
            excludedLabel={NOT_IN_SPLIT}
        />,
    );

    expect(screen.queryByRole('textbox')).toBeNull();
    expect(screen.getByText(NOT_IN_SPLIT)).toBeTruthy();
    // Without its field the row is a label again: a tap on the name puts the person back.
    await user.click(screen.getByText('Riley'));
    expect(onCheckedChange).toHaveBeenCalledWith(true);
});

test('EXP-079 a row with a field keeps a 44 hit area for the checkbox and the unit in the field', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();

    render(
        <SplitEditorRow
            avatar={null}
            name="Sam"
            description="24.00 USD"
            field={{
                value: '',
                onChange,
                label: 'Sam shares',
                unit: 'sh.',
                inputMode: 'numeric',
                width: 'compact',
            }}
            include={{ checked: true, onCheckedChange: vi.fn(), label: 'Include Sam in split' }}
            excludedLabel={NOT_IN_SPLIT}
        />,
    );

    const field = screen.getByRole('textbox', { name: 'Sam shares' });

    await user.type(field, '2');
    expect(onChange).toHaveBeenCalledWith('2');
    expect(screen.getByText('sh.')).toBeTruthy();
    expect(screen.getByText('24.00 USD')).toBeTruthy();
    expect(field.closest('label')).toBeNull();
    expect(
        screen.getByRole('checkbox', { name: 'Include Sam in split' }).parentElement?.classList,
    ).toContain(styles.include);
    expect(field.closest(`.${styles.money}`)?.classList).toContain(styles.moneyCompact);
});

test('EXP-079 a locked person has no checkbox but keeps the tick column', () => {
    render(
        <SplitEditorRow avatar={null} name="You" share="30.00 USD" excludedLabel={NOT_IN_SPLIT} />,
    );

    expect(screen.queryByRole('checkbox')).toBeNull();
    expect(screen.getByText('You').closest('div')?.firstElementChild?.classList).toContain(
        styles.tick,
    );
});

test.each([
    ['valid', PROP_COLOR.accent, '100'],
    ['under', PROP_COLOR.accent, '96'],
    ['over', PROP_COLOR.accent, '100'],
    ['idle', PROP_COLOR.accent, '0'],
] as const)(
    '#1012 the %s progress line has the %s bar at %s',
    (state: SplitProgressState, color, valueNow) => {
        const value = state === 'idle' ? 0 : state === 'under' ? 96 : 104;

        render(
            <SplitProgress state={state} value={value} label="Total assigned">
                {CAPTION}
            </SplitProgress>,
        );

        const bar = screen.getByRole('progressbar', { name: 'Total assigned' });

        expect(bar.getAttribute('aria-valuenow')).toBe(valueNow);
        expect(bar.getAttribute('data-accent-color')).toBe(color);
        expect(bar.getAttribute('aria-describedby')).toBe(
            screen.getByText(CAPTION).parentElement?.id,
        );
    },
);

test('#1012 under and over turn the caption to the danger role only when the error is shown', () => {
    const { rerender } = render(
        <SplitProgress state="under" value={50} label="Total assigned">
            {CAPTION}
        </SplitProgress>,
    );
    const caption = () => screen.getByText(CAPTION).parentElement;

    expect(caption()?.classList).not.toContain(styles.captionError);
    rerender(
        <SplitProgress state="under" value={50} label="Total assigned" isErrorShown>
            {CAPTION}
        </SplitProgress>,
    );
    expect(caption()?.classList).toContain(styles.captionError);
    rerender(
        <SplitProgress state="valid" value={100} label="Total assigned" isErrorShown>
            {CAPTION}
        </SplitProgress>,
    );
    expect(caption()?.classList).not.toContain(styles.captionError);
});

test('#1012 the over bar turns danger only when the error is shown (after a save attempt)', () => {
    const { rerender } = render(
        <SplitProgress state="over" value={104} label="Total assigned">
            {CAPTION}
        </SplitProgress>,
    );
    const bar = () => screen.getByRole('progressbar', { name: 'Total assigned' });

    expect(bar().getAttribute('data-accent-color')).toBe(PROP_COLOR.accent);
    rerender(
        <SplitProgress state="over" value={104} label="Total assigned" isErrorShown>
            {CAPTION}
        </SplitProgress>,
    );
    expect(bar().getAttribute('data-accent-color')).toBe(PROP_COLOR.danger);
    rerender(
        <SplitProgress state="under" value={50} label="Total assigned" isErrorShown>
            {CAPTION}
        </SplitProgress>,
    );
    expect(bar().getAttribute('data-accent-color')).toBe(PROP_COLOR.accent);
});
