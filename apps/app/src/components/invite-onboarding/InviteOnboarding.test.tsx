import { Theme } from '@radix-ui/themes';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, test, vi } from 'vitest';

import type { UseInviteResult } from 'hooks/pwaHooks';

import { InviteOnboarding } from './InviteOnboarding';

vi.mock('react-i18next', () => ({
    useTranslation: () => ({ t: (key: string) => key }),
}));

const invite = (isNativeShareSupported: boolean): UseInviteResult => ({
    inviteLink: 'https://chipin.one/invite/friend-1',
    isNativeShareSupported,
    isShareDone: false,
    isCopied: false,
    qr: {
        title: 'group:qr.title',
        accessibleDescription: 'group:qr.description',
        description: 'group:qr.joinDescription',
        subtitle: 'group:page.settings.showQRSubtitle',
    },
    onShare: vi.fn(() => Promise.resolve()),
    onCopyLink: vi.fn(() => Promise.resolve()),
});

const renderOnboarding = (value: UseInviteResult) =>
    render(
        <Theme>
            <InviteOnboarding invite={value} />
        </Theme>,
    );

describe('DSH-014 DSH-015 InviteOnboarding', () => {
    test.each([true, false])(
        'the card button is the one share; the rows are Copy invite link and Show QR code (native share %s)',
        isNativeShareSupported => {
            renderOnboarding(invite(isNativeShareSupported));

            expect(screen.getByRole('button', { name: 'page.expenses.inviteAction' })).toBeTruthy();
            expect(screen.queryByRole('button', { name: /buttons\.invitePeople/ })).toBeNull();
            expect(
                screen.getAllByRole('button', { name: /page\.settings\.copyLinkTitle/ }),
            ).toHaveLength(1);
            expect(
                screen.getByRole('button', { name: /page\.settings\.showQRTitle/ }),
            ).toBeTruthy();
        },
    );

    test('the card shares natively, else copies; nothing is focused on mount', async () => {
        const user = userEvent.setup();
        const value = invite(true);

        renderOnboarding(value);
        expect(document.activeElement).toBe(document.body);

        await user.click(screen.getByRole('button', { name: 'page.expenses.inviteAction' }));
        expect(value.onShare).toHaveBeenCalledOnce();
        expect(value.onCopyLink).not.toHaveBeenCalled();
    });
});
