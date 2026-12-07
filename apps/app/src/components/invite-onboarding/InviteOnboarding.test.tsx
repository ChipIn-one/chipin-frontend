import { Theme } from '@radix-ui/themes';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, test, vi } from 'vitest';

import type { UseInviteResult } from 'hooks/pwaHooks';

import { InviteOnboarding } from './InviteOnboarding';

vi.mock('react-i18next', () => ({
    useTranslation: () => ({ t: (key: string) => key }),
}));

vi.mock('components/OfflineQRCode', () => ({
    OfflineQRCode: () => <div data-testid="qr-code" />,
}));

const invite = (): UseInviteResult => ({
    inviteLink: 'https://chipin.one/join/friend/friend-1',
    isNativeShareSupported: true,
    copyError: null,
    isCopied: false,
    qr: { caption: 'friends:invite.qrCaption' },
    shareContent: { title: 'friends:invite.shareTitle', text: 'friends:invite.shareText' },
    onShare: vi.fn(() => Promise.resolve()),
    onCopyLink: vi.fn(() => Promise.resolve()),
    onEmailShare: vi.fn(),
});

const renderOnboarding = (value: UseInviteResult) =>
    render(
        <Theme>
            <InviteOnboarding invite={value} />
        </Theme>,
    );

describe('DSH-014 DSH-025 InviteOnboarding', () => {
    test('DSH-025 only the card: no inline invite rows and no "or share via" divider', () => {
        renderOnboarding(invite());

        expect(screen.getByRole('button', { name: 'page.expenses.inviteAction' })).toBeTruthy();
        expect(screen.queryByText('page.expenses.shareVia')).toBeNull();
        expect(screen.queryByRole('button', { name: 'inviteSheet.share' })).toBeNull();
        expect(screen.queryByRole('dialog')).toBeNull();
    });

    test('DSH-025 Invite friends opens the InviteSheet "Invite a friend" without sharing at once; nothing is focused on mount', async () => {
        const user = userEvent.setup();
        const value = invite();

        renderOnboarding(value);
        expect(document.activeElement).toBe(document.body);

        await user.click(screen.getByRole('button', { name: 'page.expenses.inviteAction' }));

        const dialog = screen.getByRole('dialog', { name: 'friends:invite.sheetTitle' });
        expect(within(dialog).getByRole('button', { name: 'inviteSheet.copy' })).toBeTruthy();
        expect(document.activeElement?.tagName).not.toBe('INPUT');
        expect(value.onShare).not.toHaveBeenCalled();
        expect(value.onCopyLink).not.toHaveBeenCalled();
    });
});
