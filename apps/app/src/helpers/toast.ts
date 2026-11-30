import type { ReactElement, ReactNode } from 'react';
import { type ExternalToast, toast as sonnerToast } from 'sonner';

import { i18n } from 'i18n';

/**
 * The one way to show a toast (#1011): the app never imports `sonner` elsewhere. It lives in
 * `helpers` so hooks and stores can call it; the toaster itself is `AppToaster` (`basics/toast`).
 * Success 4 s, error until dismissed (with a close button), info and warning 4 s, a toast with Undo
 * 6 s; an explicit `duration` wins.
 *
 * One toast at a time: a new toast dismisses the current one (unless it reuses its `id`, which
 * updates it in place). Hiding is not enough: a hidden toast keeps its timer, an error never
 * expires and would come back once the newer one closes, and a hidden Undo cannot be clicked.
 */
const TOAST_DURATION_MS = {
    success: 4000,
    info: 4000,
    warning: 4000,
    undo: 6000,
    error: Number.POSITIVE_INFINITY,
} as const;

type ToastId = string | number;

interface ToastUndo {
    onUndo: () => void;
    /** Defaults to `toasts:common.undo`. */
    label?: string;
}

type ToastBaseOptions = Pick<
    ExternalToast,
    'id' | 'description' | 'duration' | 'onDismiss' | 'onAutoClose'
>;

/** Undo is the toast's one action: a toast has either `undo` or `action`, never both. */
type ToastOptions = ToastBaseOptions &
    ({ undo: ToastUndo; action?: never } | { undo?: undefined; action?: ExternalToast['action'] });

type ShowToast = (message: ReactNode, data?: ExternalToast) => ToastId;

// The result toast on screen. `toast.custom` (the PWA update prompt) replaces it too, but is not
// tracked itself: it waits for its answer (Update or Later) and a later result toast does not
// count as "Later".
let currentToastId: ToastId | undefined;

const definedEntries = (options: Record<string, unknown>): ExternalToast =>
    Object.fromEntries(Object.entries(options).filter(([, value]) => value !== undefined));

const resolveOptions = (
    baseDuration: number,
    options: ToastOptions | undefined,
    extra: ExternalToast = {},
): ExternalToast => {
    const { undo, ...rest } = options ?? {};

    return {
        duration: undo ? TOAST_DURATION_MS.undo : baseDuration,
        ...extra,
        ...(undo && {
            action: { label: undo.label ?? i18n.t('toasts:common.undo'), onClick: undo.onUndo },
        }),
        // An explicit `duration: undefined` keeps the default.
        ...definedEntries(rest),
    };
};

const dismissCurrent = (nextId?: ToastId): void => {
    if (currentToastId !== undefined && currentToastId !== nextId) {
        sonnerToast.dismiss(currentToastId);
        currentToastId = undefined;
    }
};

const show = (showToast: ShowToast, message: ReactNode, data: ExternalToast): ToastId => {
    dismissCurrent(data.id);
    const id = showToast(message, data);

    currentToastId = id;
    return id;
};

const toast = {
    success: (message: ReactNode, options?: ToastOptions): ToastId =>
        show(sonnerToast.success, message, resolveOptions(TOAST_DURATION_MS.success, options)),
    error: (message: ReactNode, options?: ToastOptions): ToastId =>
        show(
            sonnerToast.error,
            message,
            resolveOptions(TOAST_DURATION_MS.error, options, { closeButton: true }),
        ),
    info: (message: ReactNode, options?: ToastOptions): ToastId =>
        show(sonnerToast.info, message, resolveOptions(TOAST_DURATION_MS.info, options)),
    /** System notices only (session, outbox conflicts); shown like info with the alert icon. */
    warning: (message: ReactNode, options?: ToastOptions): ToastId =>
        show(sonnerToast.warning, message, resolveOptions(TOAST_DURATION_MS.warning, options)),
    /** A custom body (the PWA update prompt); it brings its own controls. */
    custom: (
        render: (id: ToastId) => ReactElement,
        options?: Pick<ExternalToast, 'id' | 'duration' | 'onDismiss'>,
    ): ToastId => {
        dismissCurrent(options?.id);
        return sonnerToast.custom(render, options);
    },
    dismiss: (id?: ToastId): ToastId => {
        if (id === undefined || id === currentToastId) {
            currentToastId = undefined;
        }
        return sonnerToast.dismiss(id);
    },
};

export { toast, TOAST_DURATION_MS };
export type { ToastId, ToastOptions, ToastUndo };
