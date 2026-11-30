import { act, render, screen } from '@testing-library/react';
import { afterEach, expect, test } from 'vitest';

import { StickyActionBar } from './StickyActionBar';

const ADD_EXPENSE = 'Add expense';
const NOT_NOW = 'Not now';

class FakeVisualViewport extends EventTarget {
    height = window.innerHeight;
    offsetTop = 0;
}

afterEach(() => {
    Reflect.deleteProperty(window, 'visualViewport');
});

const installViewport = (): FakeVisualViewport => {
    const viewport = new FakeVisualViewport();
    Object.defineProperty(window, 'visualViewport', { configurable: true, value: viewport });
    return viewport;
};

const barOf = (button: HTMLElement): HTMLElement => {
    const bar = button.closest<HTMLElement>('[data-toast-anchor]');
    if (!bar) {
        throw new Error('No bar');
    }
    return bar;
};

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

test('rides above the on-screen keyboard reported by visualViewport', () => {
    const viewport = installViewport();
    render(<StickyActionBar primary={<button type="button">{ADD_EXPENSE}</button>} />);
    const bar = barOf(screen.getByRole('button', { name: 'Add expense' }));

    expect(bar.style.getPropertyValue('--_keyboard-inset')).toBe('0px');
    expect(bar.dataset.keyboard).toBeUndefined();

    act(() => {
        viewport.height = window.innerHeight - 300;
        viewport.dispatchEvent(new Event('resize'));
    });

    expect(bar.style.getPropertyValue('--_keyboard-inset')).toBe('300px');
    expect(bar.dataset.keyboard).toBe('open');

    act(() => {
        viewport.height = window.innerHeight;
        viewport.dispatchEvent(new Event('resize'));
    });

    expect(bar.style.getPropertyValue('--_keyboard-inset')).toBe('0px');
});

test('without visualViewport it stays at the bottom', () => {
    Reflect.deleteProperty(window, 'visualViewport');
    render(<StickyActionBar primary={<button type="button">{ADD_EXPENSE}</button>} />);

    const bar = barOf(screen.getByRole('button', { name: 'Add expense' }));
    expect(bar.style.getPropertyValue('--_keyboard-inset')).toBe('0px');
});
