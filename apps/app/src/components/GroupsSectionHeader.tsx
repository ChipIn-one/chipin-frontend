import { PROP_COLOR } from '@chipin/tokens/theme';
import { Avatar, Flex, Skeleton, Text } from '@radix-ui/themes';
import { PlusIcon, UsersIcon } from 'lucide-react';
import type { ComponentProps } from 'react';
import { useTranslation } from 'react-i18next';

import { ONLINE_ONLY_ACTIONS } from 'constants/onlineOnlyActions';

import { Button } from 'basics/buttons';
import { OnlineOnly } from 'components/online-only';

import { CreateUpdateGroupModal } from './modals';

type Props = Omit<ComponentProps<typeof Flex>, 'children'> & {
    label: string;
    isLoading?: boolean;
};

const GroupsSectionHeader = ({ label, isLoading = false, ...flexProps }: Props) => {
    const { t } = useTranslation('dashboard');

    return (
        <Flex align="center" justify="between" gap="3" wrap="wrap" {...flexProps}>
            <Flex align="center" gap="2">
                <Skeleton loading={isLoading}>
                    <Avatar
                        size="2"
                        color={PROP_COLOR.neutral}
                        fallback={<UsersIcon size={18} />}
                    />
                </Skeleton>
                <Text size="2" color={PROP_COLOR.neutral} weight="medium">
                    <Skeleton loading={isLoading}>{label}</Skeleton>
                </Text>
            </Flex>

            <CreateUpdateGroupModal type="create">
                <OnlineOnly action={ONLINE_ONLY_ACTIONS.groupCreate}>
                    <Button
                        variant="secondary"
                        size="sm"
                        leadingIcon={<PlusIcon aria-hidden="true" />}
                        loading={isLoading}
                    >
                        {t('common:buttons.create')}
                    </Button>
                </OnlineOnly>
            </CreateUpdateGroupModal>
        </Flex>
    );
};

export default GroupsSectionHeader;
