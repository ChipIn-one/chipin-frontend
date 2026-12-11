import { PlusIcon, UsersRoundIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import type { Group, GroupUser } from 'entities/groups';
import { useExpenseModalStore } from 'store/expenseModalStore';
import { selectIsJoinedBannerDismissed, useJoinedBannerStore } from 'store/joinedBannerStore';
import { usePinnedPrimary } from 'store/pinnedPrimaryStore';

import { Banner } from 'basics/banner';
import { Button } from 'basics/buttons';
import { GetStartedGuide } from 'components/get-started-guide';

import styles from './GroupFirstExpense.module.css';

interface Props {
    group: Group;
    /** The member the banner names (`joinedMemberOf`); none: the banner is left out. */
    joinedMember: GroupUser | null;
    /** Add expense is available here (`useAddExpenseAvailability`). */
    canAddExpense: boolean;
}

/**
 * Someone joined (#1180 board o1180-Phone f): two or more members and no expense yet. A success
 * banner names the member who joined, the Get started guide is at 2 of 3 and its step 3 opens the
 * expense editor. Above the tabs; the pinned primary is `GroupFirstExpenseBar`. The banner has a
 * close button (#1289 Q6): once closed it stays closed for this group on this device.
 * M3: banner + vertical stepper; iOS: inline notice + inset grouped list.
 */
const GroupFirstExpense = ({ group, joinedMember, canAddExpense }: Props) => {
    const { t } = useTranslation('group');
    const openExpenseModal = useExpenseModalStore(state => state.open);
    const isBannerDismissed = useJoinedBannerStore(selectIsJoinedBannerDismissed(group.id));
    const dismissBanner = useJoinedBannerStore(state => state.dismiss);

    return (
        <div className={styles.root} data-testid="group-first-expense">
            {joinedMember && !isBannerDismissed ? (
                <Banner
                    variant="success"
                    icon={UsersRoundIcon}
                    title={t('getStarted.joinedTitle', {
                        name: joinedMember.displayName,
                        groupName: group.name,
                    })}
                    dismiss={{
                        label: t('common:buttons.close'),
                        onDismiss: () => dismissBanner(group.id),
                    }}
                >
                    {t('getStarted.joinedBody')}
                </Banner>
            ) : null}
            <GetStartedGuide
                progress={2}
                statuses={{
                    ...(joinedMember
                        ? { 2: t('getStarted.joinedStep', { name: joinedMember.displayName }) }
                        : {}),
                    3: t('getStarted.splitWithEveryone'),
                }}
                onCurrentStep={canAddExpense ? () => openExpenseModal() : undefined}
            />
        </div>
    );
};

/**
 * The phone's pinned primary of board f, "Add the first expense", fixed 16 above the tab bar (at the
 * bottom of a short page too); from `sm`
 * the desktop header's Add expense is the primary, so it is hidden there. Rendered last in the
 * page column so it stays pinned while the expenses scroll. While it is mounted the tab-bar Add
 * expense FAB hides (`usePinnedPrimary`).
 */
const GroupFirstExpenseBar = () => {
    const { t } = useTranslation('group');
    const openExpenseModal = useExpenseModalStore(state => state.open);
    // The tab-bar FAB hides while this bar shows: one primary on the screen.
    usePinnedPrimary();

    return (
        <div className={styles.slot}>
            <div className={styles.bar} data-onboarding-actions>
                <Button
                    variant="primary"
                    fullWidth
                    leadingIcon={<PlusIcon aria-hidden="true" />}
                    onClick={() => openExpenseModal()}
                >
                    {t('getStarted.addFirst')}
                </Button>
            </div>
        </div>
    );
};

export { GroupFirstExpense, GroupFirstExpenseBar };
