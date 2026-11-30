import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, expect, test, vi } from 'vitest';

import { i18n } from 'i18n';

import { AuthModal } from './AuthModal';

vi.mock('assets/google-icon.svg?react', () => ({
    default: () => <svg aria-hidden="true" />,
}));

vi.mock('@chipin/tokens/assets/logo.svg?react', () => ({
    default: () => <svg aria-hidden="true" />,
}));

vi.mock('helpers/pwa', () => ({ checkIsPwaInstalled: () => false }));

const OPEN_SIGN_IN_LABEL = 'Open sign in';

beforeEach(() => i18n.changeLanguage('en'));

test('AUTH-079 the sign-in prompt shows the shared sign-in content under the dialog title', async () => {
    const user = userEvent.setup();

    const { baseElement } = render(
        <AuthModal>
            <button type="button">{OPEN_SIGN_IN_LABEL}</button>
        </AuthModal>,
    );

    await user.click(screen.getByRole('button', { name: OPEN_SIGN_IN_LABEL }));

    const dialog = screen.getByRole('dialog', { name: 'Sign in to ChipIn' });
    expect(dialog.getAttribute('aria-describedby')).toBeTruthy();
    // Board 1 b: the visible title is the panel's h2 under the logo; the dialog title that names
    // the dialog is visually hidden, so the header shows only the close button.
    const titles = screen.getAllByText('Sign in to ChipIn');
    const hidden = titles.filter(title => title.closest('[style*="clip"]'));
    const visible = titles.filter(title => !title.closest('[style*="clip"]'));
    expect(hidden).toHaveLength(1);
    expect(visible.map(title => title.tagName)).toEqual(['H2']);
    expect(screen.getByRole('button', { name: 'Close' })).toBeTruthy();
    expect(baseElement.querySelector('svg[viewBox="0 0 240 180"]')).toBeTruthy();
    expect(screen.getAllByText('Split costs with friends.').length).toBeGreaterThan(0);
    expect(screen.getByText('Chip in, win-win.').getAttribute('lang')).toBe('en');
    expect(screen.getByRole('button', { name: 'Continue with Google' })).toBeTruthy();
    expect(screen.getByText('We use only your name and email. No spam.')).toBeTruthy();
    expect(screen.getByText('New to ChipIn? Signing in creates your account.')).toBeTruthy();
    // The stock illustration is gone.
    expect(baseElement.querySelector('img')).toBeNull();
});

test('can render as a controlled auth gate and request close', async () => {
    const user = userEvent.setup();
    const onOpenChange = vi.fn();

    render(<AuthModal isOpened onOpenChange={onOpenChange} />);

    expect(screen.getByRole('dialog', { name: 'Sign in to ChipIn' })).toBeTruthy();

    await user.click(screen.getByRole('button', { name: 'Close' }));
    expect(onOpenChange).toHaveBeenCalledWith(false);
});
