import { act, render, screen } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';

import { FullScreenTask } from './FullScreenTask';
import { emulatePhone, resetViewport } from './overlayTestUtils';
import { StickyActionBar } from './StickyActionBar';

const ADD_EXPENSE = 'Add expense';
const NOT_NOW = 'Not now';
const KEYBOARD_PX = 300;
const SUMMARY = '120 USD of 120 USD';

class FakeVisualViewport extends EventTarget {
    height = window.innerHeight;
    offsetTop = 0;
    scale = 1;
}

afterEach(() => {
    Reflect.deleteProperty(window, 'visualViewport');
    resetViewport();
});

const installViewport = (): FakeVisualViewport => {
    const viewport = new FakeVisualViewport();
    Object.defineProperty(window, 'visualViewport', { configurable: true, value: viewport });
    return viewport;
};

const openKeyboard = (viewport: FakeVisualViewport, scale = 1) =>
    act(() => {
        viewport.scale = scale;
        viewport.height = window.innerHeight - KEYBOARD_PX;
        viewport.dispatchEvent(new Event('resize'));
    });

/** A task with a bar: the keyboard inset lands on the panel, which holds the body and the bar. */
const renderTask = () =>
    render(
        <FullScreenTask
            title="New expense"
            open
            footer={<StickyActionBar primary={<button type="button">{ADD_EXPENSE}</button>} />}
        >
            <input aria-label="Amount" />
            <input aria-label="Note" />
        </FullScreenTask>,
    );

const panelInset = (): string =>
    screen.getByRole('dialog').style.getPropertyValue('--_keyboard-inset');

test('holds the primary, a tertiary under it and a gated-step hint', () => {
    render(
        <StickyActionBar
            hint="Enter an amount to continue"
            primary={<button type="button">{ADD_EXPENSE}</button>}
            tertiary={<button type="button">{NOT_NOW}</button>}
        />,
    );

    expect(screen.getByText('Enter an amount to continue')).toBeTruthy();
    const buttons = screen.getAllByRole('button').map(button => button.textContent);
    expect(buttons).toEqual(['Add expense', 'Not now']);
});

test('#1025 a form hint sits under its dimmed primary, which it describes, and is not live', () => {
    render(
        <StickyActionBar
            primaryHint="Enter an amount to add the expense"
            primaryHintId="bar-hint"
            primary={
                <button type="button" aria-disabled="true" aria-describedby="bar-hint">
                    {ADD_EXPENSE}
                </button>
            }
        />,
    );

    const primary = screen.getByRole('button', { name: ADD_EXPENSE });
    const hint = screen.getByText('Enter an amount to add the expense');
    expect(hint.id).toBe('bar-hint');
    expect(primary.compareDocumentPosition(hint)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    expect(hint.closest('[aria-live], [role="status"], [role="alert"]')).toBeNull();
});

test('#1025 a reserved hint keeps its line (empty, hidden from assistive tech) so the primary does not move under a press', () => {
    const primary = <button type="button">{ADD_EXPENSE}</button>;
    const { container, rerender } = render(
        <StickyActionBar
            primaryHint="Enter an amount to add the expense"
            primaryHintId="bar-hint"
            primary={primary}
        />,
    );
    const lines = (): number => container.querySelectorAll('p').length;
    expect(lines()).toBe(1);

    // The field's error replaced the hint: its line stays, without the text or the id.
    rerender(<StickyActionBar primaryHintId="bar-hint" isPrimaryHintReserved primary={primary} />);
    const reserved = container.querySelector('p');
    expect(lines()).toBe(1);
    expect(reserved?.getAttribute('aria-hidden')).toBe('true');
    expect(reserved?.id).toBe('');
    expect(reserved?.textContent).toBe('\u00a0');

    rerender(<StickyActionBar primaryHintId="bar-hint" primary={primary} />);
    expect(lines()).toBe(0);
});

test('on a phone the keyboard shrinks the panel, so the body scrolls and the bar sits on it', () => {
    emulatePhone();
    const viewport = installViewport();
    renderTask();

    expect(panelInset()).toBe('0px');
    expect(screen.getByRole('dialog').dataset.keyboard).toBeUndefined();

    openKeyboard(viewport);
    expect(panelInset()).toBe(`${KEYBOARD_PX}px`);
    expect(screen.getByRole('dialog').dataset.keyboard).toBe('open');

    act(() => {
        viewport.height = window.innerHeight;
        viewport.dispatchEvent(new Event('resize'));
    });
    expect(panelInset()).toBe('0px');
});

test('from sm (a centred dialog) the keyboard lifts nothing', () => {
    const viewport = installViewport();
    renderTask();

    openKeyboard(viewport);

    expect(panelInset()).toBe('0px');
    expect(screen.getByRole('dialog').dataset.keyboard).toBeUndefined();
});

test('a pinch zoom (scale not 1) is not read as a keyboard', () => {
    emulatePhone();
    const viewport = installViewport();
    renderTask();

    openKeyboard(viewport, 2);

    expect(panelInset()).toBe('0px');
});

test('the viewport listeners are removed on unmount', () => {
    emulatePhone();
    const viewport = installViewport();
    const remove = vi.spyOn(viewport, 'removeEventListener');
    const { unmount } = renderTask();

    unmount();

    expect(remove).toHaveBeenCalledWith('resize', expect.any(Function));
    expect(remove).toHaveBeenCalledWith('scroll', expect.any(Function));
});

test('without visualViewport nothing moves', () => {
    emulatePhone();
    renderTask();

    expect(panelInset()).toBe('0px');
});

test('zoomed in, the last inset is kept only while a field in the panel has the focus', () => {
    emulatePhone();
    const viewport = installViewport();
    renderTask();
    const field = screen.getByRole('textbox', { name: 'Amount' });

    act(() => {
        field.focus();
    });
    openKeyboard(viewport);
    expect(panelInset()).toBe(`${KEYBOARD_PX}px`);

    // A pinch zoom while typing: the reading is not trusted, the inset stays.
    act(() => {
        viewport.scale = 2;
        viewport.height = window.innerHeight / 2;
        viewport.dispatchEvent(new Event('resize'));
    });
    expect(panelInset()).toBe(`${KEYBOARD_PX}px`);

    // Moving to the next field while zoomed keeps the inset (focusout sees `body` as active).
    act(() => {
        screen.getByRole('textbox', { name: 'Note' }).focus();
    });
    expect(panelInset()).toBe(`${KEYBOARD_PX}px`);

    // The field is left (the keyboard goes) while still zoomed: back to 0.
    act(() => {
        screen.getByRole('textbox', { name: 'Note' }).blur();
    });
    expect(panelInset()).toBe('0px');
});

test('#469 a summary sits before the primary and keeps it enabled', () => {
    render(
        <StickyActionBar
            summary={<span>{SUMMARY}</span>}
            primary={<button type="button">{ADD_EXPENSE}</button>}
        />,
    );

    const summary = screen.getByText(SUMMARY);
    const done = screen.getByRole<HTMLButtonElement>('button', { name: ADD_EXPENSE });

    expect(summary.compareDocumentPosition(done) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(done.disabled).toBe(false);
});
