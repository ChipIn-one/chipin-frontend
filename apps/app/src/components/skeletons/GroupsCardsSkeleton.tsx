import { PROP_COLOR } from '@chipin/tokens/theme';
import { Flex, Skeleton, Text } from '@radix-ui/themes';
import { PlusIcon, SearchIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { Avatar } from 'basics/avatar';
import { IconButton } from 'basics/buttons';
import { Card } from 'basics/card';
import { FilterChip } from 'basics/filter-chip';

const SKELETON_COUNT = 3;

interface Props {
    label: string;
}

export const GroupsCardsSkeleton = ({ label }: Props) => {
    const { t: tDashboard } = useTranslation('dashboard');
    const { t: tSkeletons } = useTranslation('skeletons');

    return (
        <Flex direction="column" gap="3">
            <Flex align="center" justify="between" gap="2">
                <Text size="4" weight="bold">
                    <Skeleton>{label}</Skeleton>
                </Text>
                <Flex gap="3">
                    <Skeleton>
                        <IconButton
                            variant="neutral-soft"
                            aria-label={tDashboard('groups.searchLabel')}
                        >
                            <SearchIcon />
                        </IconButton>
                    </Skeleton>
                    <Skeleton>
                        <IconButton
                            variant="neutral-soft"
                            aria-label={tDashboard('common:buttons.createGroup')}
                        >
                            <PlusIcon />
                        </IconButton>
                    </Skeleton>
                </Flex>
            </Flex>

            <Flex gap="2" wrap="wrap">
                <Skeleton>
                    <FilterChip selected={false}>{tDashboard('groups.filterAll')}</FilterChip>
                </Skeleton>
                <Skeleton>
                    <FilterChip selected={false}>{tDashboard('summary.owedToYou')}</FilterChip>
                </Skeleton>
                <Skeleton>
                    <FilterChip selected={false}>{tDashboard('summary.youOwe')}</FilterChip>
                </Skeleton>
            </Flex>

            {Array.from({ length: SKELETON_COUNT }, (_, index) => (
                <Card key={index}>
                    <Flex gap="3" align="center" justify="between">
                        <Avatar kind="group" isLoading />

                        <Flex direction="column" flexGrow="1" minWidth="0">
                            <Text size="3" weight="bold" as="span">
                                <Skeleton>{tSkeletons('groupsCards.groupName')}</Skeleton>
                            </Text>
                            <Text size="1" color={PROP_COLOR.neutral}>
                                <Skeleton>{tSkeletons('groupsCards.members')}</Skeleton>
                            </Text>
                        </Flex>

                        <Text size="3" color={PROP_COLOR.neutral} weight="bold" as="span">
                            <Skeleton>{tSkeletons('groupsCards.groupBalance')}</Skeleton>
                        </Text>
                    </Flex>
                </Card>
            ))}
        </Flex>
    );
};
