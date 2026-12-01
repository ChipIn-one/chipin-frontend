// #1015: pull to refresh: a touch pull past the threshold at the top refetches, once; a short pull,
// a pull with the page scrolled or a mouse does not; the spinner holds until the refetch settles.
import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';

import { PULL_THRESHOLD_PX, PullToRefresh } from './PullToRefresh';

import 'i18n/index';

const CONTENT = 'Groups';

const setScrollY = (y: number) => {
    Object.defineProperty(window, 'scrollY', { value: y, configurable: true });
};

afterEach(() => {
    setScrollY(0);
});

const pull = (target: Element, distance: number) => {
    fireEvent.touchStart(target, { touches: [{ clientY: 100 }] });
    fireEvent.touchMove(target, { touches: [{ clientY: 100 + distance }] });
    fireEvent.touchEnd(target, { touches: [] });
};

// The pull has a 0.5 resistance: the finger travels twice the indicator.
const PAST_THRESHOLD = PULL_THRESHOLD_PX * 2 + 10;

const renderPull = (onRefresh: () => Promise<unknown>) =>
    render(
        <PullToRefresh onRefresh={onRefresh}>
            <p>{CONTENT}</p>
        </PullToRefresh>,
    );

test('a pull past the threshold at the top refetches once and shows the spinner until it settles', async () => {
    let settle: () => void = () => undefined;
    const onRefresh = vi.fn(
        () =>
            new Promise<void>(resolve => {
                settle = resolve;
            }),
    );
    const { container } = renderPull(onRefresh);
    const content = screen.getByText('Groups');

    pull(content, PAST_THRESHOLD);

    expect(onRefresh).toHaveBeenCalledOnce();

    const indicator = container.querySelector('[data-state]');

    expect(indicator?.getAttribute('data-state')).toBe('refreshing');
    expect(screen.getByText('Refreshing')).toBeTruthy();

    // A second pull while refreshing starts nothing.
    pull(content, PAST_THRESHOLD);
    expect(onRefresh).toHaveBeenCalledOnce();

    await act(async () => {
        settle();
        await Promise.resolve();
    });

    expect(indicator?.getAttribute('data-state')).toBe('idle');
    expect(screen.queryByText('Refreshing')).toBeNull();
});

test('a short pull does not refetch', () => {
    const onRefresh = vi.fn(() => Promise.resolve());
    renderPull(onRefresh);

    pull(screen.getByText('Groups'), PULL_THRESHOLD_PX);

    expect(onRefresh).not.toHaveBeenCalled();
});

test('with the page scrolled the native scroll owns the gesture', () => {
    const onRefresh = vi.fn(() => Promise.resolve());
    renderPull(onRefresh);
    setScrollY(120);

    pull(screen.getByText('Groups'), PAST_THRESHOLD);

    expect(onRefresh).not.toHaveBeenCalled();
});

test('an upward swipe does not refetch', () => {
    const onRefresh = vi.fn(() => Promise.resolve());
    renderPull(onRefresh);

    pull(screen.getByText('Groups'), -PAST_THRESHOLD);

    expect(onRefresh).not.toHaveBeenCalled();
});

test('a mouse drag never refetches (touch only)', () => {
    const onRefresh = vi.fn(() => Promise.resolve());
    renderPull(onRefresh);
    const content = screen.getByText('Groups');

    fireEvent.mouseDown(content, { clientY: 100 });
    fireEvent.mouseMove(content, { clientY: 100 + PAST_THRESHOLD });
    fireEvent.mouseUp(content);

    expect(onRefresh).not.toHaveBeenCalled();
});

test('disabled (offline): a pull starts nothing', () => {
    const onRefresh = vi.fn(() => Promise.resolve());
    const { container } = render(
        <PullToRefresh onRefresh={onRefresh} disabled>
            <p>{CONTENT}</p>
        </PullToRefresh>,
    );

    pull(screen.getByText(CONTENT), PAST_THRESHOLD);

    expect(onRefresh).not.toHaveBeenCalled();
    expect(container.querySelector('[data-state]')?.getAttribute('data-state')).toBe('idle');
});
