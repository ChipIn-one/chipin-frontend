import { useState } from 'react';
import { act, fireEvent, render, renderHook, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, test } from 'vitest';

import { TextArea } from './TextArea';
import { TextField } from './TextField';
import { useFieldError } from './useFieldError';

const boxOf = (input: HTMLElement) => {
    const box = input.parentElement;
    if (!box) {
        throw new Error('field box not found');
    }
    return box;
};

const NameField = ({ isSubmitAttempted = false }: { isSubmitAttempted?: boolean }) => {
    const [value, setValue] = useState('');

    return (
        <TextField
            id="name"
            label="Group name"
            hint="Everyone in the group sees this"
            maxLength={40}
            value={value}
            onChange={event => setValue(event.target.value)}
            error={value.trim() ? undefined : 'Enter a group name'}
            isSubmitAttempted={isSubmitAttempted}
        />
    );
};

test('#1009 renders the label above, the hint and the counter below, linked by aria-describedby', () => {
    render(<NameField />);

    const input = screen.getByRole('textbox', { name: 'Group name' });
    const label = screen.getByText('Group name');

    expect(label.tagName).toBe('LABEL');
    expect(label.compareDocumentPosition(input) & Node.DOCUMENT_POSITION_FOLLOWING).not.toBe(0);
    expect(input.getAttribute('aria-describedby')).toBe('name-hint');
    expect(screen.getByText('Everyone in the group sees this').id).toBe('name-hint');
    expect(screen.getByText('0/40')).toBeTruthy();
});

test('#1025 shows no error on open, even for an invalid value', () => {
    render(<NameField />);

    const input = screen.getByRole('textbox', { name: 'Group name' });

    expect(screen.queryByRole('alert')).toBeNull();
    expect(input.getAttribute('aria-invalid')).toBeNull();
    expect(boxOf(input).hasAttribute('data-invalid')).toBe(false);
});

test('#1025 shows the error with role alert after blur and marks the field invalid', async () => {
    const user = userEvent.setup();
    render(<NameField />);

    const input = screen.getByRole('textbox', { name: 'Group name' });
    await user.click(input);
    expect(screen.queryByRole('alert')).toBeNull();
    await user.tab();

    const alert = screen.getByRole('alert');
    expect(alert.textContent).toBe('Enter a group name');
    expect(input.getAttribute('aria-invalid')).toBe('true');
    expect(input.getAttribute('aria-describedby')).toBe('name-error');
    expect(boxOf(input).hasAttribute('data-invalid')).toBe(true);
    // The error replaces the hint.
    expect(screen.queryByText('Everyone in the group sees this')).toBeNull();

    await user.type(input, 'Lisbon');
    expect(screen.queryByRole('alert')).toBeNull();
    expect(input.getAttribute('aria-invalid')).toBeNull();
    expect(screen.getByText('6/40')).toBeTruthy();
});

test('#1025 shows the error after a submit attempt without a blur', () => {
    const { rerender } = render(<NameField />);
    expect(screen.queryByRole('alert')).toBeNull();

    rerender(<NameField isSubmitAttempted />);

    expect(screen.getByRole('alert').textContent).toBe('Enter a group name');
});

test('#1009 disabled and read-only states reach the control and the box', () => {
    render(
        <>
            <TextField label="Description" value="" disabled onChange={() => undefined} />
            <TextField label="Group currency" value="USD" readOnly />
        </>,
    );

    const disabled = screen.getByRole('textbox', { name: 'Description' });
    const readOnly = screen.getByRole('textbox', { name: 'Group currency' });

    expect(disabled).toHaveProperty('disabled', true);
    expect(boxOf(disabled).hasAttribute('data-disabled')).toBe(true);
    expect(readOnly).toHaveProperty('readOnly', true);
    expect(boxOf(readOnly).hasAttribute('data-readonly')).toBe(true);
});

test('#1009 a hidden label still names the control; inline and dense sizes reach the box', () => {
    render(
        <>
            <TextField label="Alex share" isLabelHidden size="inline" />
            <TextField label="Filter" size="dense" />
        </>,
    );

    const inline = screen.getByRole('textbox', { name: 'Alex share' });
    expect(boxOf(inline).getAttribute('data-size')).toBe('inline');
    expect(boxOf(screen.getByRole('textbox', { name: 'Filter' })).getAttribute('data-size')).toBe(
        'dense',
    );
});

test('#1009 TextArea has the same label, counter and error timing', async () => {
    const user = userEvent.setup();
    const Note = () => {
        const [value, setValue] = useState('');

        return (
            <TextArea
                label="Note"
                maxLength={160}
                value={value}
                onChange={event => setValue(event.target.value)}
                error={value ? undefined : 'Add a note'}
            />
        );
    };
    render(<Note />);

    const textarea = screen.getByRole('textbox', { name: 'Note' });
    expect(textarea.tagName).toBe('TEXTAREA');
    expect(screen.getByText('0/160')).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();

    await user.click(textarea);
    await user.tab();

    expect(screen.getByRole('alert').textContent).toBe('Add a note');
    expect(textarea.getAttribute('aria-invalid')).toBe('true');
});

test('#1025 useFieldError: hidden until touched or submitted; isErrorVisible overrides', () => {
    const { result, rerender } = renderHook(
        (props: { isSubmitAttempted?: boolean; isErrorVisible?: boolean }) =>
            useFieldError({ error: 'Required', ...props }),
        { initialProps: {} },
    );

    expect(result.current.visibleError).toBeUndefined();

    act(() => result.current.markTouched());
    expect(result.current.visibleError).toBe('Required');

    rerender({ isErrorVisible: false });
    expect(result.current.visibleError).toBeUndefined();

    const { result: submitted } = renderHook(() =>
        useFieldError({ error: 'Required', isSubmitAttempted: true }),
    );
    expect(submitted.current.visibleError).toBe('Required');

    const { result: empty } = renderHook(() => useFieldError({ error: '', isErrorVisible: true }));
    expect(empty.current.visibleError).toBeUndefined();
});

test('#1009 a press on the box padding or an icon slot focuses the input, not a control', () => {
    render(
        <TextField
            label="Search"
            leading={<svg data-testid="icon" />}
            trailing={<button type="button" aria-label="Clear" />}
        />,
    );

    const input = screen.getByRole('textbox', { name: 'Search' });
    fireEvent.pointerDown(screen.getByTestId('icon'));
    expect(document.activeElement).toBe(input);

    input.blur();
    fireEvent.pointerDown(screen.getByRole('button', { name: 'Clear' }));
    expect(document.activeElement).not.toBe(input);
});

test('#1009 an empty polite error region sits outside the hint row and takes no row', () => {
    const { container } = render(<TextField label="Amount" errorLive="polite" />);

    const region = container.querySelector('[aria-live="polite"]');
    expect(region?.childElementCount).toBe(0);
    // Direct child of the field: label, box, region; no hint row is rendered.
    expect(region?.parentElement?.childElementCount).toBe(3);
});

test('GRP-066 a side label: the label and hint beside the control; an error under it keeps the hint', () => {
    render(
        <TextField
            id="side-name"
            label="Name"
            hint="Shown on the cover"
            labelPlacement="side"
            value=""
            onChange={() => undefined}
            error="Enter a group name"
            isErrorVisible
        />,
    );

    const input = screen.getByRole('textbox', { name: 'Name' });
    const hint = screen.getByText('Shown on the cover');
    const error = screen.getByText('Enter a group name');

    // The hint sits in the label column, not under the control; the error sits under the control.
    expect(hint.parentElement?.contains(screen.getByText('Name'))).toBe(true);
    expect(hint.parentElement?.contains(input)).toBe(false);
    expect(boxOf(input).parentElement?.contains(error)).toBe(true);
    expect(input.getAttribute('aria-describedby')).toBe('side-name-hint side-name-error');
    expect(input.getAttribute('aria-invalid')).toBe('true');
});
