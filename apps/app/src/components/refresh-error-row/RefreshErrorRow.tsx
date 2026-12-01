import { PROP_COLOR } from '@chipin/tokens/theme';
import { Flex, Text } from '@radix-ui/themes';
import { RefreshCwIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { Button } from 'basics/buttons';

interface Props {
    /** Reads the page's queries again. */
    onRetry: () => void;
}

/**
 * A failed refresh while the page still shows its data (#1015): one non-blocking line with a
 * secondary sm Retry above the content, as on the Dashboard. The shown data stays.
 */
const RefreshErrorRow = ({ onRetry }: Props) => {
    const { t } = useTranslation('common');

    return (
        <Flex align="center" justify="between" gap="3" wrap="wrap" py="2" role="alert">
            <Text size="2" color={PROP_COLOR.neutral}>
                {t('refreshError.message')}
            </Text>
            <Button variant="secondary" size="sm" leadingIcon={<RefreshCwIcon />} onClick={onRetry}>
                {t('refreshError.retry')}
            </Button>
        </Flex>
    );
};

export { RefreshErrorRow };
