import { PROP_COLOR } from '@chipin/tokens/theme';
import { Card, Flex, Text } from '@radix-ui/themes';
import { CircleCheckIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';

/**
 * The outcome of a payment that settles the debt in full (Flow-SettleUp-Phone b). A partial
 * payment has none here: the amount field's "Remaining after this" hint says what stays owed.
 */
const SettlementStatus = () => {
    const { t } = useTranslation('friends');

    return (
        <Card size="2">
            <Flex align="center" justify="center" gap="2" wrap="wrap">
                <Text color={PROP_COLOR.success} asChild>
                    <CircleCheckIcon size={18} />
                </Text>
                <Text size="3" weight="medium" color={PROP_COLOR.success}>
                    {t('friends:settleUp.debtWillBeSettled')}
                </Text>
            </Flex>
        </Card>
    );
};

export { SettlementStatus };
