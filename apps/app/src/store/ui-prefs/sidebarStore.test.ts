// KB DSH-033 (#419): the side navigation choice of this device.
import { beforeEach, expect, test, vi } from 'vitest';

import { LS_KEY_SIDEBAR_COLLAPSED } from 'constants/localstorage';
import { getSidebarCollapsed, LocalStorage } from 'helpers/localStorage';

beforeEach(() => {
    localStorage.clear();
    vi.resetModules();
});

const loadStore = () => import('./sidebarStore').then(module => module.useSidebarStore);

test('DSH-033 expanded when nothing is stored', async () => {
    const useSidebarStore = await loadStore();

    expect(useSidebarStore.getState().isCollapsed).toBe(false);
});

test('DSH-033 the stored choice is read synchronously when the store is created', async () => {
    LocalStorage.set(LS_KEY_SIDEBAR_COLLAPSED, true);

    const useSidebarStore = await loadStore();

    // No render or effect in between: the first render already has the rail.
    expect(useSidebarStore.getState().isCollapsed).toBe(true);
});

test.each(['"yes"', '1', 'not json', 'false'])(
    'DSH-033 anything but a stored true (%s) reads as expanded',
    async raw => {
        localStorage.setItem(LS_KEY_SIDEBAR_COLLAPSED, raw);

        const useSidebarStore = await loadStore();

        expect(useSidebarStore.getState().isCollapsed).toBe(false);
    },
);

test('DSH-033 a switch is stored on the device', async () => {
    const useSidebarStore = await loadStore();

    useSidebarStore.getState().setIsCollapsed(true);
    expect(getSidebarCollapsed()).toBe(true);
    expect(localStorage.getItem(LS_KEY_SIDEBAR_COLLAPSED)).toBe('true');

    useSidebarStore.getState().setIsCollapsed(false);
    expect(getSidebarCollapsed()).toBe(false);
    expect(useSidebarStore.getState().isCollapsed).toBe(false);
});
