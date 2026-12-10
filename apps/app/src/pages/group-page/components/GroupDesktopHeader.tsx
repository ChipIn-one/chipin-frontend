import { useRef } from 'react';
import { PROP_COLOR } from '@chipin/tokens/theme';
import { Flex, Text } from '@radix-ui/themes';
import { PlusIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { ROUTES } from 'constants/routes';
import type { Group } from 'entities/groups';
import { useIsMobile } from 'hooks/common';

import { AvatarStack } from 'basics/avatar';
import { IconButton } from 'basics/buttons';
import {
    BackLink,
    type TitleFocusLatch,
    useFocusTitleOnOpen,
    useIsScrolledPast,
} from 'basics/top-bar';
import { AddExpenseButton } from 'components/AddExpenseButton';
import { SettleUpModal } from 'components/modals/settle-up-modal';

import { GroupActionsMenu } from './GroupActionsMenu';
import { GroupCoverActions } from './GroupCoverActions';
import { GroupCoverMedia } from './GroupCoverMedia';
import { useCompactBarFocus } from './useCompactBarFocus';
import type { GroupCover } from './useGroupCover';
import { useGroupMeta } from './useGroupMeta';

import styles from './GroupDesktopHeader.module.css';

interface Props {
    group: Group;
    /** The page's cover state (useGroupCover). */
    cover: GroupCover;
    /** DSH-017: the next step is shown (one member, no history), so there is no Settle up. */
    isOneMember?: boolean;
    /** From `lg` (#1098): no back link, the sidebar is the way home (#1146). */
    isDesktop?: boolean;
    /** #1180: Invite people opens the page's one InviteSheet. */
    onInvite?: () => void;
    /** GRP-064 from `lg`: the round Add people after the avatars opens the page's Add people. */
    onAddPeople?: () => void;
    /**
     * GRP-064: the page's title focus latch (useTitleFocusLatch), so the focus is taken once per
     * group opened: not again when the header remounts as the window crosses `lg`.
     */
    titleFocusLatch?: TitleFocusLatch;
}

/**
 * GRP-018, the group page header from `sm`: the cover card at the top of the main column (232
 * high; the name and description on its scrim, invite and More group actions on it, back on it
 * only below `lg`), then one row on the page surface: the member stack and count, Settle up and
 * Add expense (the page primary). Once the card has scrolled away a sticky compact bar keeps back
 * (below `lg`), the name, More group actions, Settle up and Add expense. The children are the
 * column's own (a fragment), so the bar sticks through the whole page; hidden below `sm`.
 * GRP-064 from `lg` (#1235): no buttons on the card; the row starts with the 32 avatars and a
 * round Add people. GRP-065: under the name the description (up to two lines) and the count.
 */
const GroupDesktopHeader = ({
    group,
    cover,
    isOneMember = false,
    isDesktop = false,
    onInvite,
    onAddPeople,
    titleFocusLatch,
}: Props) => {
    const { t } = useTranslation(['group', 'dashboard']);
    const cardRef = useRef<HTMLDivElement>(null);
    const titleRef = useRef<HTMLHeadingElement>(null);
    const barRef = useRef<HTMLDivElement>(null);
    // Below `sm` the phone header and its TopBar are the page's; no second bar there.
    const isMobile = useIsMobile();
    // The bar mounts from `sm`: measured again when it does (a rotation into `sm`).
    const isCollapsed = useIsScrolledPast(cardRef, barRef, isMobile);
    // Focus inside the bar (or in a dialog it opened) keeps it shown when the card comes back.
    const barFocus = useCompactBarFocus(barRef);
    const isBarShown = isCollapsed || barFocus.isHoldingFocus;
    const members = group.members.map(member => member.user);
    // #1180: "N members · Type" (the count alone for OTHER).
    const meta = useGroupMeta(group);

    // GRP-064 from `lg` (DSH-029): the focus goes to the page title when the group opens, once
    // per group (another group on the same page is a new open), never on a resize across `lg`.
    useFocusTitleOnOpen(titleRef, isDesktop, { latch: titleFocusLatch, openKey: group.id });
    const pageActions = (
        <>
            {isOneMember ? null : <SettleUpModal source="group" group={group} />}
            <AddExpenseButton type="desktop" />
        </>
    );

    return (
        <>
            {isMobile ? null : (
                <div className={styles.stickyBar}>
                    {/* Always mounted, so a dialog opened from it outlives the card scrolling
                        back; hidden (and inert) until the card has gone, unless the focus is in it
                        or in a dialog it opened (useCompactBarFocus). */}
                    <div
                        ref={barRef}
                        role="group"
                        aria-label={group.name}
                        className={styles.compactBar}
                        data-testid="group-compact-bar"
                        data-collapsed={isBarShown}
                        aria-hidden={isBarShown ? undefined : true}
                        inert={!isBarShown}
                        onFocus={barFocus.onFocus}
                        onBlur={barFocus.onBlur}
                    >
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
                </div>
            )}

            <div
                ref={cardRef}
                className={styles.card}
                data-tone={cover.tone}
                data-desktop={isDesktop || undefined}
            >
                <GroupCoverMedia cover={cover} placement="card" />
                {isDesktop ? null : (
                    <div className={styles.cardControls}>
                        <BackLink to={ROUTES.DASHBOARD} variant="on-media" />
                        <div className={styles.cardActions}>
                            <GroupCoverActions group={group} onInvite={onInvite} />
                        </div>
                    </div>
                )}
                <div className={styles.cardText}>
                    <h1
                        ref={titleRef}
                        className={styles.title}
                        tabIndex={isDesktop ? -1 : undefined}
                    >
                        {group.name}
                    </h1>
                    {group.description ? (
                        <p className={styles.description}>{group.description}</p>
                    ) : null}
                    {isDesktop ? (
                        <p className={styles.memberCount}>
                            {t('dashboard:groupsCard.members', { count: group.members.length })}
                        </p>
                    ) : null}
                </div>
            </div>

            <div className={styles.row} data-desktop={isDesktop || undefined}>
                {isDesktop ? (
                    <Flex align="center" gap="2" minWidth="0">
                        <AvatarStack people={members} max={4} size={32} />
                        <IconButton
                            variant="neutral-soft"
                            size="sm"
                            className={styles.addPeople}
                            aria-label={t('group:addPeople.row')}
                            onClick={onAddPeople}
                        >
                            <PlusIcon />
                        </IconButton>
                    </Flex>
                ) : (
                    <Flex align="center" gap="2" minWidth="0">
                        <AvatarStack people={members} max={4} />
                        <Text size="2" color={PROP_COLOR.neutral}>
                            {meta}
                        </Text>
                    </Flex>
                )}
                <Flex align="center" gap="2" flexShrink="0" wrap="wrap" justify="end">
                    {pageActions}
                </Flex>
            </div>
        </>
    );
};

export { GroupDesktopHeader };
