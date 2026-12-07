import { PROP_COLOR } from '@chipin/tokens/theme';
import { Box, Flex, Separator, Text } from '@radix-ui/themes';
import { useTranslation } from 'react-i18next';

import { partitionBalances } from 'entities/balance';
import { formatActivityDateDivider } from 'helpers/time';
import type { Money } from 'shared/money';

import { BalanceText } from 'basics/balance-text';

interface Props {
    createdAt: number;
    summary: Money[];
}

const ActivityDateDivider = ({ createdAt, summary }: Props) => {
    const { t, i18n } = useTranslation('activity');
    const locale = i18n.resolvedLanguage ?? i18n.language;
    const label = formatActivityDateDivider(createdAt, locale, {
        today: t('dateDivider.today'),
        yesterday: t('dateDivider.yesterday'),
    });

    return (
        <Flex align="center" gap="3" py="2">
            <Text size="1" color={PROP_COLOR.neutral} weight="medium" wrap="nowrap">
                {label}
            </Text>

            <Box flexGrow="1">
                <Separator size="4" />
            </Box>

            {/* The day's expense total, not a balance (#1212): never "You are owed" or "Settled up". */}
            {summary.length > 0 && (
                <BalanceText
                    {...partitionBalances(summary, net => net)}
                    labels={{ owed: t('event.youLent'), owe: t('event.youBorrowed') }}
                    size="caption"
                    align="end"
                />
            )}
        </Flex>
    );
};

export { ActivityDateDivider };
