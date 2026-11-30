import { useState } from 'react';
import { Tooltip } from '@radix-ui/themes';
import { CheckIcon, CopyIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { SECOND } from 'constants/time';
import { copyTextToClipboard } from 'helpers/clipboard';

import { Button, type ButtonSize, type ButtonVariant } from './Button';

const COPIED_RESET_DELAY_MS = 2 * SECOND;

interface Props {
    value: string | null;
    /** Shown in the tooltip: "Copy {{what}}" */
    what: string;
    children: React.ReactNode;
    size?: ButtonSize;
    variant?: Exclude<ButtonVariant, 'link' | 'destructive'>;
    disabled?: boolean;
}

const CopyButton = ({
    value,
    what,
    children,
    size = 'md',
    variant = 'primary',
    disabled,
}: Props) => {
    const { t } = useTranslation('common');
    const [isCopied, setIsCopied] = useState(false);

    const onCopy = (): Promise<void> => {
        if (!value) {
            return Promise.resolve();
        }

        return copyTextToClipboard(value).then(result => {
            if (result !== 'copied') {
                return;
            }

            setIsCopied(true);
            setTimeout(() => setIsCopied(false), COPIED_RESET_DELAY_MS);
        });
    };

    const tooltipContent = isCopied ? t('copy.copied') : t('copy.copy', { what });

    return (
        <Tooltip content={tooltipContent}>
            <Button
                size={size}
                variant={variant}
                leadingIcon={
                    isCopied ? <CheckIcon aria-hidden="true" /> : <CopyIcon aria-hidden="true" />
                }
                onClick={() => void onCopy()}
                disabled={disabled || !value}
            >
                {isCopied ? t('copy.copied') : children}
            </Button>
        </Tooltip>
    );
};

export default CopyButton;
