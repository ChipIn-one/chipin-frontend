// KB DSH-033 (#419): the desktop side navigation, expanded or the icon rail. A device choice (UI
// state), stored under LS_KEY_SIDEBAR_COLLAPSED. It is read synchronously when this module loads,
// so the first render already has it (no frame of the expanded navigation, no animation on load).
// Not reset at sign-out: `resetUiPrefs` does not touch it and the sign-out cleanup keeps the key.
import { create } from 'zustand';

import { getSidebarCollapsed, setSidebarCollapsed } from 'helpers/localStorage';

export interface SidebarStore {
    /** True: the icon rail; false (the default when nothing is stored): the full navigation. */
    isCollapsed: boolean;
    setIsCollapsed: (isCollapsed: boolean) => void;
}

export const useSidebarStore = create<SidebarStore>(set => ({
    isCollapsed: getSidebarCollapsed(),
    setIsCollapsed: isCollapsed => {
        setSidebarCollapsed(isCollapsed);
        set({ isCollapsed });
    },
}));

export const selectIsSidebarCollapsed = (state: SidebarStore) => state.isCollapsed;

export const selectSetIsSidebarCollapsed = (state: SidebarStore) => state.setIsCollapsed;

/** Tests only: read the stored choice again, as at startup. */
export const resetSidebarStore = (): void => {
    useSidebarStore.setState({ isCollapsed: getSidebarCollapsed() });
};
