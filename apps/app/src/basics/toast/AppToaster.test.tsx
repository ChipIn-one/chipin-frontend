import { Theme } from '@radix-ui/themes';
import { act, render, waitFor } from '@testing-library/react';
import { toast } from 'sonner';
import { afterEach, expect, test } from 'vitest';

import { toast as appToast } from 'helpers/toast';
import { i18n } from 'i18n';

import { AppToaster, VISIBLE_TOASTS } from './AppToaster';

const findToasts = () =>
    waitFor(() => {
        const toasts = document.querySelectorAll('[data-sonner-toast]');

        expect(toasts.length).toBeGreaterThan(0);
        return Array.from(toasts);
    });

afterEach(() => {
    act(() => {
        toast.dismiss();
    });
});

test('#1011 shows one toast at a time', async () => {
    expect(VISIBLE_TOASTS).toBe(1);
    render(
        <Theme>
            <AppToaster theme="light" isMobile />
        </Theme>,
    );

    act(() => {
        toast.success('First');
        toast.success('Second');
    });
    const toasts = await waitFor(() => {
        const items = Array.from(document.querySelectorAll('[data-sonner-toast]'));

        expect(items).toHaveLength(2);
        return items;
    });

    // Sonner keeps the older toast mounted for its exit, hidden past `visibleToasts`.
    expect(toasts.filter(item => item.getAttribute('data-visible') !== 'false')).toHaveLength(1);
});

test('#1011 a newer toast replaces an error: once it is dismissed, no toast is left', async () => {
    render(
        <Theme>
            <AppToaster theme="light" isMobile />
        </Theme>,
    );

    let successId: string | number = '';
    act(() => {
        appToast.error('Save failed');
        successId = appToast.success('Saved');
    });
    await waitFor(() => {
        expect(document.querySelectorAll('[data-sonner-toast]')).toHaveLength(1);
    });
    expect(document.querySelector('[data-sonner-toast]')?.textContent).toContain('Saved');

    act(() => {
        appToast.dismiss(successId);
    });

    // The error does not come back from behind: nothing is mounted, hidden or not.
    await waitFor(() => {
        expect(document.querySelectorAll('[data-sonner-toast]')).toHaveLength(0);
    });
});

test('#1011 sits at the bottom on a phone, 16 above its anchor, and is announced by a labelled live region', async () => {
    render(
        <Theme>
            <AppToaster theme="dark" isMobile bottomOffset={120} />
        </Theme>,
    );

    act(() => {
        toast.info('Invite link copied');
    });
    await findToasts();

    const toaster = document.querySelector<HTMLElement>('[data-sonner-toaster]');
    expect(toaster?.getAttribute('data-y-position')).toBe('bottom');
    expect(toaster?.style.getPropertyValue('--mobile-offset-bottom')).toBe('120px');
    expect(toaster?.style.zIndex).toBe('var(--cp-z-toast)');
    const region = toaster?.closest('section');
    expect(region?.getAttribute('aria-live')).toBe('polite');
    expect(region?.getAttribute('aria-label')).toContain(i18n.t('toasts:common.region'));
});

test('#1011 the close button of an error toast has the translated name', async () => {
    render(
        <Theme>
            <AppToaster theme="light" isMobile={false} />
        </Theme>,
    );

    act(() => {
        toast.error('Failed', { closeButton: true });
    });
    await findToasts();

    const close = document.querySelector('[data-close-button]');
    expect(close?.getAttribute('aria-label')).toBe(i18n.t('common:buttons.close'));
    expect(document.querySelector('[data-sonner-toaster]')?.getAttribute('data-x-position')).toBe(
        'left',
    );
});
