import { act, renderHook } from '@testing-library/react';
import { afterEach, expect, test } from 'vitest';

import { useIsDesktop } from './common';

// The hook re-reads `matches` on change, so the stub calls its listeners without an event.
type Listener = () => void;

const original = Object.getOwnPropertyDescriptor(window, 'matchMedia');

// One media query list per test: `matches` and its change listeners.
const stubMatchMedia = (initial: boolean) => {
    const state = {
        matches: initial,
        listeners: new Set<Listener>(),
        queries: new Array<string>(),
    };

    Object.defineProperty(window, 'matchMedia', {
        configurable: true,
        value: (query: string) => {
            state.queries.push(query);

            return {
                get matches() {
                    return state.matches;
                },
                media: query,
                addEventListener: (_type: string, listener: Listener) =>
                    state.listeners.add(listener),
                removeEventListener: (_type: string, listener: Listener) =>
                    state.listeners.delete(listener),
            };
        },
    });

    return {
        state,
        change: (matches: boolean) => {
            state.matches = matches;
            state.listeners.forEach(listener => listener());
        },
    };
};

afterEach(() => {
    if (original) {
        Object.defineProperty(window, 'matchMedia', original);
    } else {
        Reflect.deleteProperty(window, 'matchMedia');
    }
});

test('DSH-029 useIsDesktop reads the lg (1280) query and follows its changes', () => {
    const media = stubMatchMedia(false);
    const { result } = renderHook(() => useIsDesktop());

    expect(media.state.queries).toContain('(min-width: 1280px)');
    expect(result.current).toBe(false);

    act(() => media.change(true));
    expect(result.current).toBe(true);

    act(() => media.change(false));
    expect(result.current).toBe(false);
});

test('DSH-029 useIsDesktop starts true on a desktop viewport', () => {
    stubMatchMedia(true);

    expect(renderHook(() => useIsDesktop()).result.current).toBe(true);
});

test('DSH-029 useIsDesktop reads false without matchMedia (jsdom)', () => {
    Reflect.deleteProperty(window, 'matchMedia');

    expect(renderHook(() => useIsDesktop()).result.current).toBe(false);
});
