import { PROP_COLOR } from '@chipin/tokens/theme';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, test, vi } from 'vitest';

import { SplitEditor, SplitEditorRow, SplitProgress, type SplitProgressState } from './SplitEditor';

import styles from './SplitEditor.module.css';

const CAPTION = 'caption';

const METHODS = [
    { value: 'equal', label: 'Equally' },
    { value: 'amounts', label: 'Amounts' },
] as const;

test('#1012 the method radio list reports the picked method', async () => {
    const user = userEvent.setup();
    const onMethodChange = vi.fn();

    render(
        <SplitEditor
            title="Split"
            methodLabel="Split method"
            methods={METHODS}
            method="equal"
            onMethodChange={onMethodChange}
            participantsTitle="Who is in this split"
        >
            <SplitEditorRow avatar={null} name="Alex" share="30.00 USD" />
        </SplitEditor>,
    );

    expect(screen.getByRole('radiogroup', { name: 'Split method' })).toBeTruthy();
    expect(screen.getByRole('group', { name: 'Who is in this split' })).toBeTruthy();
    await user.click(screen.getByRole('radio', { name: 'Amounts' }));
    expect(onMethodChange).toHaveBeenCalledWith('amounts');
});

test('#1080 without a title the method list has no section heading', () => {
    render(
        <SplitEditor
            methodLabel="Split method"
            methods={METHODS}
            method="equal"
            onMethodChange={vi.fn()}
            participantsTitle="Who is in this split"
        >
            <SplitEditorRow avatar={null} name="Alex" share="30.00 USD" />
        </SplitEditor>,
    );

    expect(screen.getAllByRole('heading').map(heading => heading.textContent)).toEqual([
        'Who is in this split',
    ]);
    expect(screen.getByRole('radiogroup', { name: 'Split method' })).toBeTruthy();
});

test('#1012 a row without a field is the label of its include checkbox', async () => {
    const user = userEvent.setup();
    const onCheckedChange = vi.fn();

    render(
        <SplitEditorRow
            avatar={null}
            name="Sam"
            share="30.00 USD"
            include={{ checked: true, onCheckedChange, label: 'Include Sam in split' }}
        />,
    );

    await user.click(screen.getByText('Sam'));
    expect(onCheckedChange).toHaveBeenCalledWith(false);
    expect(screen.getByRole('checkbox', { name: 'Include Sam in split' })).toBeTruthy();
});

test('#1012 a row with a field shows its unit and keeps a 44 hit area for the checkbox', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();

    render(
        <SplitEditorRow
            avatar={null}
            name="Sam"
            share="24.00 USD"
            field={{
                value: '',
                onChange,
                label: 'Sam shares',
                unit: 'sh.',
                inputMode: 'numeric',
                width: 'compact',
            }}
            include={{ checked: true, onCheckedChange: vi.fn(), label: 'Include Sam in split' }}
        />,
    );

    await user.type(screen.getByRole('textbox', { name: 'Sam shares' }), '2');
    expect(onChange).toHaveBeenCalledWith('2');
    expect(screen.getByText('sh.')).toBeTruthy();
    expect(screen.getByText('24.00 USD')).toBeTruthy();
    expect(
        screen.getByRole('checkbox', { name: 'Include Sam in split' }).parentElement?.classList,
    ).toContain(styles.include);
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
