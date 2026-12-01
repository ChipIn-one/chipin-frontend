// #1015: the page side of pull to refresh: no refresh offline; the spinner promise settles with
// the refetch, when the network goes away (the fetch pauses) or at the cap.
import { onlineManager } from '@tanstack/react-query';
import { act, renderHook } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';

import { PULL_TO_REFRESH_CAP_MS, usePullToRefresh } from './usePullToRefresh';

const never = () => new Promise<never>(() => undefined);

afterEach(() => {
    vi.useRealTimers();
    onlineManager.setOnline(true);
});

test('online: refetches and settles with the refetch', async () => {
    const refetch = vi.fn(() => Promise.resolve('done'));
    const { result } = renderHook(() => usePullToRefresh(refetch));

    expect(result.current.isDisabled).toBe(false);
    await expect(result.current.onRefresh()).resolves.toBe('done');
    expect(refetch).toHaveBeenCalledOnce();
});

test('offline: disabled, and a refresh sends nothing', async () => {
    const refetch = vi.fn(never);
    onlineManager.setOnline(false);
    const { result } = renderHook(() => usePullToRefresh(refetch));

    expect(result.current.isDisabled).toBe(true);
    await expect(result.current.onRefresh()).resolves.toBeUndefined();
    expect(refetch).not.toHaveBeenCalled();
});

test('the network going away mid-refresh (a paused fetch) ends the spinner', async () => {
    const { result } = renderHook(() => usePullToRefresh(never));
    const refresh = result.current.onRefresh();

    act(() => {
        onlineManager.setOnline(false);
    });

    await expect(refresh).resolves.toBeUndefined();
    expect(result.current.isDisabled).toBe(true);
});

test('a refetch that never settles ends the spinner at the cap', async () => {
    vi.useFakeTimers();
    const { result } = renderHook(() => usePullToRefresh(never));
    const settled = vi.fn();

    void result.current.onRefresh().then(settled);
    await vi.advanceTimersByTimeAsync(PULL_TO_REFRESH_CAP_MS - 1);
    expect(settled).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(1);
    expect(settled).toHaveBeenCalledOnce();
});
