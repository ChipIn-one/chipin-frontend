import { Theme } from '@radix-ui/themes';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { WifiOffIcon } from 'lucide-react';
import { expect, test, vi } from 'vitest';

import { Banner, BannerAction } from './Banner';

import styles from './Banner.module.css';

const TEXT = 'Check your connection and try again.';
const RETRY = 'Retry';
const OPEN = 'Open';

const renderBanner = (ui: React.ReactElement) => render(<Theme>{ui}</Theme>);

test.each([
    ['info', 'status'],
    ['warning', 'status'],
    ['success', 'status'],
    ['danger', 'alert'],
] as const)('#1011 a %s banner uses its status class and the %s role', (variant, role) => {
    renderBanner(<Banner variant={variant}>{TEXT}</Banner>);

    const banner = screen.getByRole(role);
    expect(banner.textContent).toBe(TEXT);
    expect(banner.classList.contains(styles[variant] ?? '')).toBe(true);
    expect(banner.getAttribute('data-banner')).toBe(variant);
});

test('#1011 the info banner is not the accent: no accent classes or Radix accent colour', () => {
    renderBanner(<Banner variant="info">{TEXT}</Banner>);

    const banner = screen.getByRole('status');
    expect(banner.getAttribute('data-accent-color')).toBeNull();
    expect(banner.className).not.toMatch(/accent/i);
});

test('role none renders a static notice without a live region', () => {
    renderBanner(
        <Banner variant="warning" role="none">
            {TEXT}
        </Banner>,
    );

    expect(screen.queryByRole('status')).toBeNull();
    expect(screen.getByText(TEXT).closest('[data-banner]')?.hasAttribute('role')).toBe(false);
});

test('#1011 the icon is decorative and 24 px; a title is shown above the text', () => {
    renderBanner(
        <Banner variant="warning" icon={WifiOffIcon} title="Pending sync">
            {TEXT}
        </Banner>,
    );

    const banner = screen.getByRole('status');
    const icon = banner.querySelector('svg');
    expect(icon?.closest('[aria-hidden="true"]')).not.toBeNull();
    expect(icon?.getAttribute('width')).toBe('24');
    expect(screen.getByText('Pending sync').className).toBe(styles.title);
});

test('#1011 1-2 lines centre the icon; long text pins it to the first line', () => {
    const { rerender } = renderBanner(<Banner variant="danger">{TEXT}</Banner>);

    const banner = screen.getByRole('alert');
    expect(banner.classList.contains(styles.long ?? '')).toBe(false);

    rerender(
        <Theme>
            <Banner variant="danger" long>
                {TEXT}
            </Banner>
        </Theme>,
    );
    expect(screen.getByRole('alert').classList.contains(styles.long ?? '')).toBe(true);
    expect(screen.getByRole('alert').getAttribute('data-banner-long')).toBe('true');
});

test('#1011 the action is a small tertiary button with the 44 px hit-area class, on the right', async () => {
    const onRetry = vi.fn();
    const user = userEvent.setup();

    renderBanner(
        <Banner variant="danger" action={<BannerAction onClick={onRetry}>{RETRY}</BannerAction>}>
            {TEXT}
        </Banner>,
    );

    const retry = screen.getByRole('button', { name: 'Retry' });
    expect(retry.classList.contains(styles.action ?? '')).toBe(true);
    expect(retry.getAttribute('type')).toBe('button');
    // The DS Button (#1035): sm tertiary; its sm size carries the 44 px hit area.
    expect(retry.getAttribute('data-variant')).toBe('tertiary');
    expect(retry.getAttribute('data-size')).toBe('sm');
    expect(retry.closest('[data-banner-action]')).not.toBeNull();
    // The action slot is the last child, after the text.
    expect(screen.getByRole('alert').lastElementChild?.contains(retry)).toBe(true);

    await user.click(retry);
    expect(onRetry).toHaveBeenCalledOnce();
});

test('a link action keeps its href and gets no button type', () => {
    renderBanner(
        <Banner
            variant="info"
            action={
                <BannerAction asChild>
                    <a href="https://example.com/open">{OPEN}</a>
                </BannerAction>
            }
        >
            {TEXT}
        </Banner>,
    );

    const link = screen.getByRole('link', { name: 'Open' });
    expect(link.getAttribute('href')).toBe('https://example.com/open');
    expect(link.hasAttribute('type')).toBe(false);
    expect(link.classList.contains(styles.action ?? '')).toBe(true);
});

test('#1289 dismiss adds a named sm close button at the end that calls onDismiss', async () => {
    const onDismiss = vi.fn();
    const user = userEvent.setup();

    renderBanner(
        <Banner variant="success" title="Sam joined" dismiss={{ label: 'Close', onDismiss }}>
            {TEXT}
        </Banner>,
    );

    const close = screen.getByRole('button', { name: 'Close' });
    expect(close.getAttribute('type')).toBe('button');
    expect(close.getAttribute('data-size')).toBe('sm');
    expect(close.querySelector('svg')?.getAttribute('aria-hidden')).toBe('true');
    expect(screen.getByRole('status').lastElementChild?.contains(close)).toBe(true);

    await user.click(close);
    expect(onDismiss).toHaveBeenCalledOnce();
});

test('#1289 without dismiss there is no close button', () => {
    renderBanner(<Banner variant="success">{TEXT}</Banner>);

    expect(screen.queryByRole('button')).toBeNull();
});
