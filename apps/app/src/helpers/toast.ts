import type { ReactElement, ReactNode } from 'react';
import { type ExternalToast, toast as sonnerToast } from 'sonner';

/**
 * The one way to show a toast (#1011): the app never imports `sonner` elsewhere. It lives in
 * `helpers` so hooks and stores can call it; the toaster itself is `AppToaster` (`basics/toast`).
 * Success 4 s, error until dismissed (with a close button), info and warning 4 s, a toast with Undo
 * 6 s; an explicit `duration` wins.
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
    /** The translated "Undo" label (`toasts:common.undo`). */
    label: string;
    onUndo: () => void;
}

type ToastOptions = Pick<
    ExternalToast,
    'id' | 'description' | 'duration' | 'action' | 'onDismiss' | 'onAutoClose'
> & {
    undo?: ToastUndo;
};

const resolveOptions = (
    baseDuration: number,
    options: ToastOptions | undefined,
    extra: ExternalToast = {},
): ExternalToast => {
    const { undo, ...rest } = options ?? {};

    return {
        duration: undo ? TOAST_DURATION_MS.undo : baseDuration,
        ...extra,
        ...(undo && { action: { label: undo.label, onClick: undo.onUndo } }),
        ...rest,
    };
};

const toast = {
    success: (message: ReactNode, options?: ToastOptions): ToastId =>
        sonnerToast.success(message, resolveOptions(TOAST_DURATION_MS.success, options)),
    error: (message: ReactNode, options?: ToastOptions): ToastId =>
        sonnerToast.error(
            message,
            resolveOptions(TOAST_DURATION_MS.error, options, { closeButton: true }),
        ),
    info: (message: ReactNode, options?: ToastOptions): ToastId =>
        sonnerToast.info(message, resolveOptions(TOAST_DURATION_MS.info, options)),
    /** System notices only (session, outbox conflicts); shown like info with the alert icon. */
    warning: (message: ReactNode, options?: ToastOptions): ToastId =>
        sonnerToast.warning(message, resolveOptions(TOAST_DURATION_MS.warning, options)),
    /** A custom body (the PWA update prompt); it brings its own controls. */
    custom: (
        render: (id: ToastId) => ReactElement,
        options?: Pick<ExternalToast, 'id' | 'duration' | 'onDismiss'>,
    ): ToastId => sonnerToast.custom(render, options),
    dismiss: (id?: ToastId): ToastId => sonnerToast.dismiss(id),
};

export { toast, TOAST_DURATION_MS };
export type { ToastId, ToastOptions, ToastUndo };
