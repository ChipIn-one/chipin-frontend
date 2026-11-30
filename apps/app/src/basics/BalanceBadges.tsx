import { type ComponentProps, useState } from 'react';
import { Badge, Flex } from '@radix-ui/themes';
import { ChevronLeftIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { Button } from './buttons';
import { Amount } from './numbers';
import { BalanceBadgesSkeleton } from './skeletons/BalanceBadgesSkeleton';

export interface BadgeItem {
    tokenCode: string;
    value: number;
    color: ComponentProps<typeof Badge>['color'];
}

const DEFAULT_MAX_VISIBLE = 3;

interface Props {
    items: BadgeItem[];
    isLoading?: boolean;
    maxVisible?: number;
}

const BalanceBadges: React.FC<Props> = ({
    items,
    isLoading = false,
    maxVisible = DEFAULT_MAX_VISIBLE,
}) => {
    const { t } = useTranslation('common');
    const [isExpanded, setIsExpanded] = useState(false);

    if (!isLoading && items.length === 0) {
        return null;
    }

    if (isLoading) {
        return <BalanceBadgesSkeleton />;
    }

    const visibleItems = isExpanded ? items : items.slice(0, maxVisible);
    const hiddenCount = items.length - visibleItems.length;

    return (
        <Flex gap="2" wrap="wrap" align="center">
            {visibleItems.map(item => (
                <Badge key={item.tokenCode} color={item.color} variant="soft" size="3">
                    <Amount
                        type="summary"
                        value={item.value}
                        tokenCode={item.tokenCode}
                        precision={0}
                    />
                </Badge>
            ))}

            {!isExpanded && hiddenCount > 0 && (
                <Button variant="secondary" size="sm" onClick={() => setIsExpanded(true)}>
                    +{hiddenCount}
                </Button>
            )}

            {isExpanded && (
                <Button
                    variant="secondary"
                    size="sm"
                    leadingIcon={<ChevronLeftIcon aria-hidden="true" />}
                    onClick={() => setIsExpanded(false)}
                >
                    {t('buttons.hide')}
                </Button>
            )}
        </Flex>
    );
};

export { BalanceBadges };
