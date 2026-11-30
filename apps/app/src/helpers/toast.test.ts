import { beforeEach, expect, test, vi } from 'vitest';

const sonner = vi.hoisted(() => ({
    success: vi.fn(() => 'success-id'),
    error: vi.fn(() => 'error-id'),
    info: vi.fn(() => 'info-id'),
    warning: vi.fn(() => 'warning-id'),
    custom: vi.fn(() => 'custom-id'),
    dismiss: vi.fn(() => 'dismissed'),
}));

vi.mock('sonner', () => ({ toast: sonner }));

import { i18n } from 'i18n';

import { toast, TOAST_DURATION_MS } from './toast';

beforeEach(() => {
    // Forget the toast a previous test left as the current one.
    toast.dismiss();
    vi.clearAllMocks();
});

test('#1011 durations: success 4 s, info 4 s, error until dismissed, undo 6 s', () => {
    expect(TOAST_DURATION_MS.success).toBe(4000);
    expect(TOAST_DURATION_MS.info).toBe(4000);
    expect(TOAST_DURATION_MS.undo).toBe(6000);
    expect(TOAST_DURATION_MS.error).toBe(Number.POSITIVE_INFINITY);
});

test('#1011 a success toast lasts 4 s', () => {
    expect(toast.success('Expense added')).toBe('success-id');
    expect(sonner.success).toHaveBeenCalledWith('Expense added', { duration: 4000 });
});

test('#1011 an error toast stays until dismissed and has a close button', () => {
    toast.error("Couldn't save. Try again.");

    expect(sonner.error).toHaveBeenCalledWith("Couldn't save. Try again.", {
        duration: Number.POSITIVE_INFINITY,
        closeButton: true,
    });
});

test('#1011 an info toast lasts the default 4 s', () => {
    toast.info('Invite link copied');

    expect(sonner.info).toHaveBeenCalledWith('Invite link copied', { duration: 4000 });
});

test('#1011 Undo becomes the action and the toast lasts 6 s', () => {
    const onUndo = vi.fn();

    toast.success('Expense deleted', { undo: { label: 'Undo', onUndo } });

    expect(sonner.success).toHaveBeenCalledWith('Expense deleted', {
        duration: 6000,
        action: { label: 'Undo', onClick: onUndo },
    });
});

test('#1011 Undo without a label uses toasts:common.undo', () => {
    const onUndo = vi.fn();

    toast.info('Expense deleted', { undo: { onUndo } });

    expect(sonner.info).toHaveBeenCalledWith('Expense deleted', {
        duration: 6000,
        action: { label: i18n.t('toasts:common.undo'), onClick: onUndo },
    });
});

test('an undefined option keeps the default instead of overriding it', () => {
    toast.success('Saved', { duration: undefined, description: undefined });

    expect(sonner.success).toHaveBeenCalledWith('Saved', { duration: 4000 });
});

test('#1011 one toast at a time: a new toast dismisses the current one', () => {
    toast.error('Failed');
    expect(sonner.dismiss).not.toHaveBeenCalled();

    toast.success('Saved');

    expect(sonner.dismiss).toHaveBeenCalledExactlyOnceWith('error-id');
});

test('a toast that reuses the current id updates it in place and is not dismissed', () => {
    sonner.info.mockReturnValueOnce('copy').mockReturnValueOnce('copy');

    toast.info('Copying', { id: 'copy' });
    toast.info('Copied', { id: 'copy' });

    expect(sonner.dismiss).not.toHaveBeenCalled();
});

test('the update prompt replaces the current toast; a later toast does not dismiss the prompt', () => {
    toast.error('Failed');
    toast.custom(vi.fn(), { id: 'sw' });
    toast.success('Saved');

    expect(sonner.dismiss).toHaveBeenCalledExactlyOnceWith('error-id');
});

test('an explicit duration and the other options win over the defaults', () => {
    const onClick = vi.fn();

    toast.error('Copy failed', { duration: 8000, action: { label: 'Retry', onClick }, id: 'x' });

    expect(sonner.error).toHaveBeenCalledWith('Copy failed', {
        duration: 8000,
        closeButton: true,
        action: { label: 'Retry', onClick },
        id: 'x',
    });
});

test('warning, custom and dismiss pass through to sonner', () => {
    const render = vi.fn();

    toast.warning('Session expired');
    toast.custom(render, { id: 'sw', duration: Number.POSITIVE_INFINITY });
    toast.dismiss('sw');

    expect(sonner.warning).toHaveBeenCalledWith('Session expired', { duration: 4000 });
    expect(sonner.custom).toHaveBeenCalledWith(render, {
        id: 'sw',
        duration: Number.POSITIVE_INFINITY,
    });
    expect(sonner.dismiss).toHaveBeenCalledWith('sw');
});
