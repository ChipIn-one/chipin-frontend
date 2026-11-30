import { type ReactNode, useCallback, useState } from 'react';

interface FieldErrorOptions {
    /** The current validation message; `undefined`, `null`, `false` or `''` is no error. */
    error?: ReactNode;
    /** The form was submitted once: every error shows from then on. */
    isSubmitAttempted?: boolean;
    /**
     * Overrides the timing: `true` shows the error now (a limit the user already knows, such as
     * the AmountField maximum), `false` hides it.
     */
    isErrorVisible?: boolean;
}

const hasError = (error: ReactNode): boolean =>
    error !== undefined && error !== null && error !== false && error !== '';

/**
 * The #1025 timing of a field error: never on open, only after the field was blurred once or the
 * form was submitted (`isSubmitAttempted`). Call `markTouched` from the control's `onBlur`.
 */
const useFieldError = ({ error, isSubmitAttempted = false, isErrorVisible }: FieldErrorOptions) => {
    const [isTouched, setIsTouched] = useState(false);
    const markTouched = useCallback(() => setIsTouched(true), []);
    const isShown = isErrorVisible ?? (isTouched || isSubmitAttempted);

    return {
        visibleError: isShown && hasError(error) ? error : undefined,
        isTouched,
        markTouched,
    };
};

export { type FieldErrorOptions, hasError, useFieldError };
