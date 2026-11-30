import { Flex, TextField } from '@radix-ui/themes';
import { MinusIcon, PlusIcon } from 'lucide-react';
import type { ChangeEvent } from 'react';

import { IconButton } from 'basics/buttons';

import styles from './ExpenseInputActions.module.css';

interface Props {
    value: string;
    inputMode: 'decimal' | 'numeric';
    isDisabled?: boolean;
    stepSize?: number;
    inputLabel: string;
    minLabel: string;
    plusLabel: string;
    onChange: (value: string) => void;
    onStep: (delta: number) => void;
}

const ExpenseInputActions = ({
    value,
    inputMode,
    isDisabled = false,
    stepSize = 1,
    inputLabel,
    minLabel,
    plusLabel,
    onChange,
    onStep,
}: Props) => {
    const onInputChange = (event: ChangeEvent<HTMLInputElement>) => {
        onChange(event.target.value);
    };
    const decrementLabel = `${minLabel} ${stepSize}`;
    const incrementLabel = `${plusLabel} ${stepSize}`;

    return (
        <Flex align="center" justify="end" gap="1" width="100%">
            <IconButton
                variant="neutral-soft"
                disabled={isDisabled}
                onClick={() => onStep(-1)}
                aria-label={decrementLabel}
            >
                <MinusIcon />
            </IconButton>
            <TextField.Root
                className={styles.input}
                value={value}
                onChange={onInputChange}
                inputMode={inputMode}
                disabled={isDisabled}
                aria-label={inputLabel}
                size="3"
            />
            <IconButton
                variant="neutral-soft"
                disabled={isDisabled}
                onClick={() => onStep(1)}
                aria-label={incrementLabel}
            >
                <PlusIcon />
            </IconButton>
        </Flex>
    );
};

export { ExpenseInputActions };
