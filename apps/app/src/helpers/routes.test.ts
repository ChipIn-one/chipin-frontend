import { expect, test } from 'vitest';

import {
    getHasDesktopSidebar,
    getIsInviteJoinRoute,
    getPreferredModeRoute,
    isNavigationRouteActive,
} from './routes';

test('selects the Solo route when Solo Mode is the user default', () => {
    expect(getPreferredModeRoute(true)).toBe('/solo');
    expect(getPreferredModeRoute(false)).toBe('/dashboard');
});

test.each([
    ['/dashboard', '/dashboard', true],
    ['/dashboard/group', '/dashboard', true],
    ['/activity/activity-1', '/activity', true],
    ['/friends', '/activity', false],
] as const)('resolves navigation route activity for %s against %s', (pathname, href, expected) => {
    expect(isNavigationRouteActive(pathname, href)).toBe(expected);
});

test.each([
    ['/dashboard', true],
    ['/dashboard/', true],
    ['/solo', true],
    ['/group/group-1', true],
    ['/activity', true],
    ['/activity/activity-1', true],
    ['/activity/activity-1/details', false],
    ['/group/group-1/details', false],
    ['/friends', true],
    ['/friends/', true],
    ['/settings', true],
    ['/group/join/invite-token', false],
    ['/', false],
    ['/oauth/callback', false],
    ['/not-found', false],
] as const)('returns desktop sidebar availability for %s', (pathname, expected) => {
    expect(getHasDesktopSidebar(pathname)).toBe(expected);
});

test.each([
    ['/group/join/invite-token', true],
    ['/friends/join/invite-token', true],
    ['/group/join', false],
    ['/group/join/invite-token/extra', false],
    ['/group/group-1', false],
    ['/friends', false],
    ['/dashboard', false],
] as const)('#971 recognises the invite join route for %s', (pathname, expected) => {
    expect(getIsInviteJoinRoute(pathname)).toBe(expected);
});
