import { useRef } from 'react';
import { PROP_COLOR } from '@chipin/tokens/theme';
import { Flex, Text } from '@radix-ui/themes';
import { useTranslation } from 'react-i18next';

import { ROUTES } from 'constants/routes';
import type { Group } from 'entities/groups';

import { AvatarStack } from 'basics/avatar';
import { BackLink, useIsScrolledPast } from 'basics/top-bar';
import { AddExpenseButton } from 'components/AddExpenseButton';
import { SettleUpModal } from 'components/modals/settle-up-modal';

import { GroupActionsMenu } from './GroupActionsMenu';
import { GroupCoverActions } from './GroupCoverActions';
import { GroupCoverMedia } from './GroupCoverMedia';
import type { GroupCover } from './useGroupCover';

import styles from './GroupDesktopHeader.module.css';

interface Props {
    group: Group;
    /** The page's cover state (useGroupCover). */
    cover: GroupCover;
    /** DSH-017: the next step is shown (one member, no history), so there is no Settle up. */
    isOneMember?: boolean;
    /** From `lg` (#1098): no back link, the sidebar is the way home (#1146). */
    isDesktop?: boolean;
}

/**
 * GRP-018, the group page header from `sm`: the cover card at the top of the main column (232
 * high; the name and description on its scrim, invite and More group actions on it, back on it
 * only below `lg`), then one row on the page surface: the member stack and count, Settle up and
 * Add expense (the page primary). Once the card has scrolled away a sticky compact bar keeps back
 * (below `lg`), the name, More group actions, Settle up and Add expense. The children are the
 * column's own (a fragment), so the bar sticks through the whole page; hidden below `sm`.
 */
const GroupDesktopHeader = ({ group, cover, isOneMember = false, isDesktop = false }: Props) => {
    const { t } = useTranslation(['dashboard']);
    const cardRef = useRef<HTMLDivElement>(null);
    const barRef = useRef<HTMLDivElement>(null);
    const isCollapsed = useIsScrolledPast(cardRef, barRef);
    const members = group.members.map(member => member.user);
    const pageActions = (
        <>
            {isOneMember ? null : <SettleUpModal source="group" group={group} />}
            <AddExpenseButton type="desktop" />
        </>
    );

    return (
        <>
            <div ref={barRef} className={styles.stickyBar} data-collapsed={isCollapsed}>
                {isCollapsed ? (
                    <div className={styles.compactBar} data-testid="group-compact-bar">
                        {isDesktop ? null : <BackLink to={ROUTES.DASHBOARD} />}
                        {/* Repeats the card heading, which stays in the page. */}
                        <span className={styles.compactTitle} aria-hidden>
                            {group.name}
                        </span>
                        <Flex align="center" gap="2" flexShrink="0">
                            <GroupActionsMenu group={group} />
                            {pageActions}
                        </Flex>
                    </div>
                ) : null}
            </div>

            <div ref={cardRef} className={styles.card} data-tone={cover.tone}>
                <GroupCoverMedia cover={cover} />
                <div className={styles.cardControls}>
                    {isDesktop ? null : <BackLink to={ROUTES.DASHBOARD} variant="on-media" />}
                    <div className={styles.cardActions}>
                        <GroupCoverActions group={group} />
                    </div>
                </div>
                <div className={styles.cardText}>
                    <h1 className={styles.title}>{group.name}</h1>
                    {group.description ? (
                        <p className={styles.description}>{group.description}</p>
                    ) : null}
                </div>
            </div>

            <div className={styles.row}>
                <Flex align="center" gap="2" minWidth="0">
                    <AvatarStack people={members} max={4} />
                    <Text size="2" color={PROP_COLOR.neutral}>
                        {t('dashboard:groupsCard.members', { count: members.length })}
                    </Text>
                </Flex>
                <Flex align="center" gap="2" flexShrink="0" wrap="wrap" justify="end">
                    {pageActions}
                </Flex>
            </div>
        </>
    );
};

export { GroupDesktopHeader };
