import { useState } from 'react';
import { PROP_COLOR } from '@chipin/tokens/theme';
import { Flex, Text } from '@radix-ui/themes';
import { UserPlusIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { ROUTES } from 'constants/routes';
import type { Group } from 'entities/groups';

import { Avatar, AvatarStack } from 'basics/avatar';
import { IconButton } from 'basics/buttons';
import { BackLink } from 'basics/top-bar';
import { AddExpenseButton } from 'components/AddExpenseButton';
import { SettleUpModal } from 'components/modals/settle-up-modal';

import { EditGroupAction } from './EditGroupAction';
import { GroupActionsMenu } from './GroupActionsMenu';
import { GroupInviteSheet } from './GroupInviteSheet';
import { useGroupMeta } from './useGroupMeta';

import styles from './GroupDesktopHeader.module.css';

interface Props {
    group: Group;
    /** DSH-017: the next step is shown (one member, no history), so there is no Settle up. */
    isOneMember?: boolean;
    /**
     * From `lg` (#1098): no back link (the sidebar is the way home, #1146) and one
     * `More group actions` menu in place of the invite and edit buttons.
     */
    isDesktop?: boolean;
}

/**
 * The group page header from `sm` (#1015, Flow-Group-Desktop board): back, the group avatar 64,
 * the title-1 heading with the member stack and count, Settle up (secondary), Add expense (the
 * page primary: no FAB on desktop), invite and edit icon buttons; from `lg` (#1098) the one
 * `More group actions` menu instead of them and no back link (#1146). The phone has the cover with
 * its on-cover TopBar.
 */
const GroupDesktopHeader = ({ group, isOneMember = false, isDesktop = false }: Props) => {
    const { t } = useTranslation(['group', 'common', 'dashboard']);
    const [isInviteOpen, setIsInviteOpen] = useState(false);
    const members = group.members.map(member => member.user);
    const meta = useGroupMeta(group);

    return (
        <div className={styles.root}>
            {isDesktop ? null : <BackLink to={ROUTES.DASHBOARD} />}
            <Avatar
                kind="group"
                size={64}
                name={group.name}
                src={group.coverUrl}
                seed={group.id}
                decorative
            />
            <Flex direction="column" gap="1" minWidth="0" flexGrow="1">
                <h1 className={styles.title}>{group.name}</h1>
                <Flex align="center" gap="2">
                    <AvatarStack people={members} max={4} />
                    <Text size="1" color={PROP_COLOR.neutral}>
                        {meta}
                    </Text>
                </Flex>
            </Flex>
            <Flex align="center" gap="2" flexShrink="0" wrap="wrap" justify="end">
                {isOneMember ? null : <SettleUpModal source="group" group={group} />}
                <AddExpenseButton type="desktop" />
                {isDesktop ? (
                    <GroupActionsMenu group={group} />
                ) : (
                    <>
                        <IconButton
                            aria-label={t('common:buttons.invitePeople')}
                            onClick={() => setIsInviteOpen(true)}
                        >
                            <UserPlusIcon />
                        </IconButton>
                        <EditGroupAction group={group} variant="ghost" />
                        <GroupInviteSheet
                            group={group}
                            open={isInviteOpen}
                            onOpenChange={setIsInviteOpen}
                        />
                    </>
                )}
            </Flex>
        </div>
    );
};

export { GroupDesktopHeader };
