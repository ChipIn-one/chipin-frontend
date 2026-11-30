import { type ComponentPropsWithoutRef, forwardRef, type ReactNode } from 'react';
import { PROP_COLOR } from '@chipin/tokens/theme';
import { Flex, Text } from '@radix-ui/themes';
import { ChevronDownIcon } from 'lucide-react';

import { cx } from 'helpers/cx';

import { Button } from 'basics/buttons';

import styles from './ExpenseSearchSelectContent.module.css';

interface Props extends Omit<
    ComponentPropsWithoutRef<typeof Button>,
    'children' | 'value' | 'variant'
> {
    icon?: ReactNode;
    title: string;
    value: string;
    isLoading?: boolean;
}

const ExpenseSearchSelectContent = forwardRef<HTMLButtonElement, Props>(
    ({ icon, title, value, isLoading = false, className, ...triggerProps }, ref) => {
        return (
            <Button
                {...triggerProps}
                ref={ref}
                className={cx(styles.root, className)}
                variant="secondary"
                fullWidth
                loading={isLoading}
            >
                <Flex align="center" gap="3" width="100%" minWidth="0">
                    {icon}

                    <Flex direction="column" align="start" minWidth="0" flexGrow="1">
                        <Text
                            as="span"
                            size="2"
                            weight="medium"
                            color={PROP_COLOR.neutral}
                            truncate
                        >
                            {title}
                        </Text>
                        <Text as="span" size="3" weight="bold" truncate>
                            {value}
                        </Text>
                    </Flex>

                    <ChevronDownIcon size={18} />
                </Flex>
            </Button>
        );
    },
);

ExpenseSearchSelectContent.displayName = 'ExpenseSearchSelectContent';

export { ExpenseSearchSelectContent };
