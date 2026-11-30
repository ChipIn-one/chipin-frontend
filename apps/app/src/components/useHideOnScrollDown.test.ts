import { renderHook } from '@testing-library/react';
import { expect, test, vi } from 'vitest';

import { useHideOnScrollDown } from './useHideOnScrollDown';

test('removes its window scroll listener on unmount (#1035)', () => {
    const addSpy = vi.spyOn(window, 'addEventListener');
    const removeSpy = vi.spyOn(window, 'removeEventListener');

    const { unmount } = renderHook(() => useHideOnScrollDown());
    const added = addSpy.mock.calls.find(([type]) => type === 'scroll');

    expect(added).toBeDefined();

    unmount();

    expect(removeSpy).toHaveBeenCalledWith('scroll', added?.[1]);

    addSpy.mockRestore();
    removeSpy.mockRestore();
});
