import { afterEach, beforeEach, expect, test, vi } from 'vitest';

import { measureBottomOffset } from './useToastBottomOffset';

const VIEWPORT_HEIGHT = 800;

const place = (element: HTMLElement, top: number, height: number): HTMLElement => {
    vi.spyOn(element, 'getBoundingClientRect').mockReturnValue({
        top,
        height,
        bottom: top + height,
        left: 0,
        right: 390,
        width: 390,
        x: 0,
        y: top,
        toJSON: () => ({}),
    });
    document.body.append(element);
    return element;
};

const anchor = (top: number, height = 64): HTMLElement => {
    const element = document.createElement('div');
    element.setAttribute('data-toast-anchor', '');
    return place(element, top, height);
};

const sheet = (top: number): HTMLElement => {
    const element = document.createElement('div');
    element.setAttribute('role', 'dialog');
    element.setAttribute('data-state', 'open');
    return place(element, top, VIEWPORT_HEIGHT - top);
};

beforeEach(() => {
    vi.spyOn(window, 'innerHeight', 'get').mockReturnValue(VIEWPORT_HEIGHT);
});

afterEach(() => {
    document.body.replaceChildren();
    vi.restoreAllMocks();
});

test('#1011 without a tab bar, FAB or sheet the toast is 16 from the bottom edge', () => {
    expect(measureBottomOffset()).toBe(16);
});

test('#1011 the toast is 16 above the tab bar', () => {
    anchor(VIEWPORT_HEIGHT - 64);

    expect(measureBottomOffset()).toBe(64 + 16);
});

test('#1011 with the FAB shown the toast is 16 above the FAB, the highest anchor', () => {
    anchor(VIEWPORT_HEIGHT - 64);
    anchor(VIEWPORT_HEIGHT - 108, 64);

    expect(measureBottomOffset()).toBe(108 + 16);
});

test('#1011 with a sheet open the toast is 16 above the sheet top, not the tab bar', () => {
    anchor(VIEWPORT_HEIGHT - 64);
    sheet(500);

    expect(measureBottomOffset()).toBe(VIEWPORT_HEIGHT - 500 + 16);
});

test('a full-height sheet without a footer anchor sends the toast to the bottom edge, never over the top bar', () => {
    sheet(40);

    expect(measureBottomOffset()).toBe(16);
});

test('#1011 in a full-height sheet the toast is 16 above its footer, not over its primary action', () => {
    anchor(VIEWPORT_HEIGHT - 64);
    const fullSheet = sheet(40);
    const footer = document.createElement('div');
    footer.setAttribute('data-toast-anchor', '');
    vi.spyOn(footer, 'getBoundingClientRect').mockReturnValue({
        top: VIEWPORT_HEIGHT - 88,
        height: 88,
        bottom: VIEWPORT_HEIGHT,
        left: 0,
        right: 390,
        width: 390,
        x: 0,
        y: VIEWPORT_HEIGHT - 88,
        toJSON: () => ({}),
    });
    fullSheet.append(footer);

    expect(measureBottomOffset()).toBe(88 + 16);
});

test('a hidden anchor (the desktop tab bar) is ignored', () => {
    anchor(0, 0);

    expect(measureBottomOffset()).toBe(16);
});
