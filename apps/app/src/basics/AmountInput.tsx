import type { ChangeEvent, ComponentPropsWithRef, ReactNode } from 'react';

import { parseAmountInput } from 'helpers/numbers';

import { FIELD_INPUT_CLASS, FieldBox } from 'basics/field';

interface Props extends Omit<
    ComponentPropsWithRef<'input'>,
    'onChange' | 'type' | 'inputMode' | 'size' | 'color' | 'value' | 'children'
> {
    value?: string;
    onChange: (value: string) => void;
    maxFractionDigits?: number | null;
    /** Content after the amount inside the box (an icon, a unit). */
    children?: ReactNode;
    /** @deprecated Radix props of the old field (ignored): the box is the Field family look. */
    size?: '1' | '2' | '3';
    /** @deprecated Ignored, see `size`. */
    variant?: string;
    /** @deprecated Ignored, see `size`. */
    color?: string;
    /** @deprecated Ignored, see `size`. */
    radius?: string;
}

/**
 * The bare legacy money input (a `FieldBox` with a decimal input, no label): kept for Settle up
 * until it moves to `AmountField` (#1010). New code uses `AmountField` from `basics/field`.
 */
const AmountInput = ({
    value,
    onChange,
    maxFractionDigits = 2,
    placeholder = '0.00',
    className,
    children,
    disabled,
    readOnly,
    size: _size,
    variant: _variant,
    color: _color,
    radius: _radius,
    ...rest
}: Props) => {
    const isInvalid = rest['aria-invalid'] === true || rest['aria-invalid'] === 'true';

    const onValueChange = (event: ChangeEvent<HTMLInputElement>) => {
        const parsed = parseAmountInput(event.target.value, maxFractionDigits, value ?? '');

        if (parsed !== null) {
            onChange(parsed);
        }
    };

    return (
        <FieldBox
            className={className}
            isInvalid={isInvalid}
            isDisabled={disabled}
            isReadOnly={readOnly}
        >
            <input
                {...rest}
                className={FIELD_INPUT_CLASS}
                type="text"
                inputMode="decimal"
                placeholder={placeholder}
                value={value}
                disabled={disabled}
                readOnly={readOnly}
                onChange={onValueChange}
            />
            {children}
        </FieldBox>
    );
};

export { AmountInput };
