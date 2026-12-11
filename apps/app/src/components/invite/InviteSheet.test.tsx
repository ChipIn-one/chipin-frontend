import { useState } from 'react';
import { Theme } from '@radix-ui/themes';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, test, vi } from 'vitest';

import { MEDIA_QUERIES } from 'constants/breakpoints';
import type { UseInviteResult } from 'hooks/pwaHooks';

import { InviteSheet } from './InviteSheet';

vi.mock('react-i18next', () => ({
    useTranslation: () => ({ t: (key: string) => key }),
}));

vi.mock('components/OfflineQRCode', () => ({
    OfflineQRCode: ({ url }: { url: string }) => <div data-testid="qr-code">{url}</div>,
}));

// jsdom has no `matchMedia` (the layout from `sm`); this one matches below `sm` (a phone).
const emulatePhone = (): void => {
    Object.defineProperty(window, 'matchMedia', {
        configurable: true,
        value: (query: string) => ({
            matches: query === MEDIA_QUERIES.belowSm,
            media: query,
            addEventListener: () => undefined,
            removeEventListener: () => undefined,
        }),
    });
};

const resetViewport = (): void => {
    Reflect.deleteProperty(window, 'matchMedia');
};

const LINK = 'https://chipin.one/join/group/invite-token';
const TITLE = 'Invite to Lisbon trip';
const OPEN = 'Open invite';

const makeInvite = (overrides: Partial<UseInviteResult> = {}): UseInviteResult => ({
    inviteLink: LINK,
    isNativeShareSupported: false,
    isCopied: false,
    copyError: null,
    qr: { caption: 'Scan with a phone camera to join' },
    shareContent: { title: 'Join Lisbon trip on ChipIn', text: 'Join Lisbon trip.' },
    onShare: vi.fn(() => Promise.resolve()),
    onCopyLink: vi.fn(() => Promise.resolve()),
    onEmailShare: vi.fn(),
    ...overrides,
});

/** The entry point: a button that opens the sheet, as every invite entry does. */
const Harness = ({ invite }: { invite: UseInviteResult }) => {
    const [isOpen, setIsOpen] = useState(false);

    return (
        <Theme>
            <button type="button" onClick={() => setIsOpen(true)}>
                {OPEN}
            </button>
            <InviteSheet invite={invite} title={TITLE} open={isOpen} onOpenChange={setIsOpen} />
        </Theme>
    );
};

const openSheet = async (invite: UseInviteResult) => {
    const user = userEvent.setup();
    const view = render(<Harness invite={invite} />);

    await user.click(screen.getByRole('button', { name: OPEN }));

    return { user, view, dialog: screen.getByRole('dialog', { name: TITLE }) };
};

afterEach(resetViewport);

describe('DSH-025 InviteSheet on a phone', () => {
    test('DSH-025 #1289 shows the read-only Invite link field with Copy, Share, Show QR code and the shielded trust line; no field is focused on open', async () => {
        emulatePhone();
        const { dialog } = await openSheet(makeInvite());

        const field = within(dialog).getByRole('textbox', { name: 'inviteSheet.linkLabel' });
        expect(field).toHaveProperty('readOnly', true);
        expect(field).toHaveProperty('value', LINK);
        // Copy (sm secondary) sits inside the field box, after the link.
        const copy = within(dialog).getByRole('button', { name: 'inviteSheet.copy' });
        expect(copy.getAttribute('data-variant')).toBe('secondary');
        expect(copy.getAttribute('data-size')).toBe('sm');
        expect(field.parentElement?.contains(copy)).toBe(true);
        expect(within(dialog).getByRole('button', { name: 'inviteSheet.share' })).toBeTruthy();
        // #1289 Q2: the trust line has a shield and no expiry date.
        const trust = within(dialog).getByText('inviteSheet.trust');
        expect(trust.parentElement?.querySelector('svg[aria-hidden="true"]')).not.toBeNull();
        expect(document.activeElement).not.toBe(field);
        expect(document.activeElement?.tagName).not.toBe('INPUT');
    });

    test('DSH-025 Copy copies the link and shows Copied, announced once by the status line', async () => {
        emulatePhone();
        const invite = makeInvite();
        const { user, view, dialog } = await openSheet(invite);

        expect(within(dialog).getByRole('status').textContent).toBe('');
        await user.click(within(dialog).getByRole('button', { name: 'inviteSheet.copy' }));
        expect(invite.onCopyLink).toHaveBeenCalledOnce();

        // The hook flips `isCopied` for 2 s after a copy.
        view.rerender(<Harness invite={{ ...invite, isCopied: true }} />);
        const copied = screen.getByRole('dialog', { name: TITLE });
        expect(within(copied).getByRole('button', { name: 'inviteSheet.copied' })).toBeTruthy();
        expect(within(copied).getByRole('status').textContent).toBe('inviteSheet.copied');
    });

    test('DSH-025 a failed copy is announced inside the sheet with the copy error text', async () => {
        emulatePhone();
        const invite = makeInvite();
        const { view } = await openSheet(invite);

        view.rerender(<Harness invite={{ ...invite, copyError: 'Could not copy the link' }} />);
        const dialog = screen.getByRole('dialog', { name: TITLE });
        expect(within(dialog).getByRole('status').textContent).toBe('Could not copy the link');
        expect(within(dialog).getByRole('button', { name: 'inviteSheet.copy' })).toBeTruthy();
    });

    test('DSH-025 Share opens the system share sheet when it is supported', async () => {
        emulatePhone();
        const invite = makeInvite({ isNativeShareSupported: true });
        const { user, dialog } = await openSheet(invite);

        await user.click(within(dialog).getByRole('button', { name: 'inviteSheet.share' }));

        expect(invite.onShare).toHaveBeenCalledOnce();
        expect(invite.onCopyLink).not.toHaveBeenCalled();
    });

    test('DSH-025 Share falls back to Copy without the system share sheet', async () => {
        emulatePhone();
        const invite = makeInvite({ isNativeShareSupported: false });
        const { user, dialog } = await openSheet(invite);

        await user.click(within(dialog).getByRole('button', { name: 'inviteSheet.share' }));

        expect(invite.onCopyLink).toHaveBeenCalledOnce();
        expect(invite.onShare).not.toHaveBeenCalled();
    });

    test('DSH-025 Show QR code expands the QR in place, without a second dialog', async () => {
        emulatePhone();
        const { user, dialog } = await openSheet(makeInvite());
        const toggle = within(dialog).getByRole('button', { name: 'inviteSheet.showQr' });

        expect(toggle.getAttribute('aria-expanded')).toBe('false');
        expect(screen.queryByTestId('qr-code')).toBeNull();

        await user.click(toggle);

        const hide = within(dialog).getByRole('button', { name: 'inviteSheet.hideQr' });
        expect(hide.getAttribute('aria-expanded')).toBe('true');
        expect(within(dialog).getByRole('img', { name: 'inviteSheet.qrAria' })).toBeTruthy();
        expect(within(dialog).getByTestId('qr-code').textContent).toBe(LINK);
        expect(within(dialog).getByText('Scan with a phone camera to join')).toBeTruthy();
        expect(screen.getAllByRole('dialog')).toHaveLength(1);

        await user.click(hide);
        expect(
            within(dialog)
                .getByRole('button', { name: 'inviteSheet.showQr' })
                .getAttribute('aria-expanded'),
        ).toBe('false');
        expect(screen.queryByTestId('qr-code')).toBeNull();
    });
});

describe('DSH-025 InviteSheet from sm (480 dialog)', () => {
    test('DSH-025 shows the read-only link field, Copy as the primary, Share via email and the QR; the field is not focused', async () => {
        const invite = makeInvite();
        const { user, dialog } = await openSheet(invite);

        const field = within(dialog).getByRole('textbox', { name: 'inviteSheet.linkLabel' });
        expect(field).toHaveProperty('readOnly', true);
        expect(field).toHaveProperty('value', LINK);
        expect(document.activeElement).not.toBe(field);
        expect(document.activeElement?.tagName).not.toBe('INPUT');
        // #1289: the trust hint has a shield.
        const trust = within(dialog).getByText('inviteSheet.trust');
        expect(trust.parentElement?.querySelector('svg[aria-hidden="true"]')).not.toBeNull();

        const email = within(dialog).getByRole('link', { name: 'inviteSheet.email' });
        const href = email.getAttribute('href') ?? '';
        expect(href.startsWith('mailto:?subject=')).toBe(true);
        expect(decodeURIComponent(href)).toContain('Join Lisbon trip on ChipIn');
        expect(decodeURIComponent(href)).toContain(LINK);

        expect(within(dialog).getByText('inviteSheet.qrLabel')).toBeTruthy();
        expect(within(dialog).getByTestId('qr-code').textContent).toBe(LINK);
        expect(within(dialog).queryByRole('button', { name: 'inviteSheet.share' })).toBeNull();

        const copy = within(dialog).getByRole('button', { name: 'inviteSheet.copy' });
        expect(copy.getAttribute('data-variant')).toBe('primary');
        await user.click(copy);
        expect(invite.onCopyLink).toHaveBeenCalledOnce();
    });

    test('DSH-026 Share via email marks the link shared and still opens the mail client', async () => {
        const invite = makeInvite();
        const { user, dialog } = await openSheet(invite);
        let isNavigationPrevented: boolean | null = null;
        // After React's handler: read whether the row kept its navigation, then stop jsdom from
        // navigating to `mailto:`.
        const onWindowClick = (event: MouseEvent) => {
            isNavigationPrevented = event.defaultPrevented;
            event.preventDefault();
        };
        window.addEventListener('click', onWindowClick);

        await user.click(within(dialog).getByRole('link', { name: 'inviteSheet.email' }));
        window.removeEventListener('click', onWindowClick);

        expect(invite.onEmailShare).toHaveBeenCalledOnce();
        expect(isNavigationPrevented).toBe(false);
        expect(invite.onCopyLink).not.toHaveBeenCalled();
    });
});

// #1180 (Q1 A, board o1180-Phone d): the sheet a new group opens with.
describe('#1180 the new group InviteSheet with Skip for now', () => {
    afterEach(resetViewport);

    const SkippableHarness = ({ invite }: { invite: UseInviteResult }) => {
        const [isOpen, setIsOpen] = useState(true);

        return (
            <Theme>
                <InviteSheet
                    invite={invite}
                    title={TITLE}
                    open={isOpen}
                    onOpenChange={setIsOpen}
                    onSkip={() => setIsOpen(false)}
                />
            </Theme>
        );
    };

    test('phone: Share invite link is the one primary, Skip for now closes the sheet, no field focused', async () => {
        emulatePhone();
        const user = userEvent.setup();
        const invite = makeInvite({ isNativeShareSupported: true });
        render(<SkippableHarness invite={invite} />);

        const dialog = screen.getByRole('dialog', { name: TITLE });
        expect(document.activeElement?.tagName).not.toBe('INPUT');
        // The Share row moves to the bar's primary.
        expect(within(dialog).queryByRole('button', { name: 'inviteSheet.share' })).toBeNull();
        const primary = within(dialog).getByRole('button', { name: 'inviteSheet.shareLink' });
        expect(primary.dataset.variant).toBe('primary');

        await user.click(primary);
        expect(invite.onShare).toHaveBeenCalledOnce();

        await user.click(within(dialog).getByRole('button', { name: 'inviteSheet.skip' }));
        expect(screen.queryByRole('dialog')).toBeNull();
    });

    test('from sm: Skip for now under the dialog body closes it', async () => {
        const user = userEvent.setup();
        render(<SkippableHarness invite={makeInvite()} />);

        const dialog = screen.getByRole('dialog', { name: TITLE });
        await user.click(within(dialog).getByRole('button', { name: 'inviteSheet.skip' }));

        expect(screen.queryByRole('dialog')).toBeNull();
    });

    test('without onSkip there is no Skip for now and the Share row stays (every other entry point)', async () => {
        emulatePhone();
        const { dialog } = await openSheet(makeInvite());

        expect(within(dialog).queryByRole('button', { name: 'inviteSheet.skip' })).toBeNull();
        expect(within(dialog).getByRole('button', { name: 'inviteSheet.share' })).toBeTruthy();
    });
});
