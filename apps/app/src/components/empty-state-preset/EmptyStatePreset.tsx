import InviteArt from '@chipin/tokens/assets/illustrations/illus-cast-invite.svg?react';
import {
    CheckIcon,
    ListTreeIcon,
    RefreshCwIcon,
    SearchIcon,
    UsersIcon,
    WalletCardsIcon,
    WifiOffIcon,
} from 'lucide-react';
import type { ReactElement } from 'react';
import { useTranslation } from 'react-i18next';

import { Button } from 'basics/buttons';
import { EmptyState } from 'basics/empty-states';
import { EmptyScene, ErrorScene } from 'components/illustrations';

/**
 * The next step an empty feed offers (DSH-032), from the account state: a group with people,
 * only a friend, or groups where the user is still alone (`groupName` set when exactly one waits).
 */
type NoActivityNextStep =
    { kind: 'group' } | { kind: 'friend' } | { kind: 'waiting'; groupName: string | null };

/**
 * The named empty states of the app (#1016, DSH-022; e1016-Main preset table): each fixes the
 * variant, the scene or icon and the i18n keys. A preset takes at most one action; the inline
 * filter results take the `Show all` action of DSH-006 / EXP-066.
 */
type EmptyStatePresetProps =
    /** Home › Groups, no group (DSH-011): spot on a card, the Create group action. */
    | { name: 'noGroups'; action?: ReactElement }
    /**
     * Home › Groups, the list shows nothing (DSH-006): one line, + Show all when a search or a
     * debt filter is on. `match` names what left it empty: the search, a non-All filter, or
     * neither (the All filter and no search).
     */
    | { name: 'noMatchingGroups'; match: 'search' | 'filter' | 'none'; action?: ReactElement }
    /**
     * An empty feed (EXP-065): hero on the Activity page, spot on Home; `textOnly` on Home when
     * the groups section already shows its picture (one picture per screen, DSH-022). With `next`
     * (DSH-032) the texts and the scene follow the account state, and on Home (`card` or
     * `textOnly`) it is a section labelled by its h3 title.
     */
    | {
          name: 'noActivity';
          size: 'hero' | 'card' | 'spot' | 'textOnly';
          next?: NoActivityNextStep;
          /** The heading of a Home card with `next`: h2 below `lg`, h3 under the feed's h2. */
          titleAs?: 'h2' | 'h3';
          action?: ReactElement;
      }
    /** An Activity type filter left nothing (EXP-066): one line + Show all. */
    | { name: 'noFilteredActivity'; action?: ReactElement }
    /** Group › Expenses with 2+ members and no expense (EXP-065). */
    | { name: 'noGroupExpenses'; action?: ReactElement }
    /** Group › Balances of a one-member group with a history (DSH-019): inline, no art. */
    | { name: 'noGroupMembers'; action?: ReactElement }
    /** Home summary, nothing owed: inline, no art (next to money), no action. */
    | { name: 'noDebts' }
    /** Add expense › Friends, no mutual friend (EXP-067): inline, no art; actions are the editor's. */
    | { name: 'noDirectFriend' }
    /** Activity subevents with no update yet: inline, no art. */
    | { name: 'noUpdates' }
    /** Nothing cached and no network: no Retry (the offline banner has it). */
    | { name: 'offline'; inline?: boolean }
    /** A first load failed: the block's own texts and one Retry (states.md). */
    | { name: 'loadError'; title: string; description: string; onRetry: () => void }
    /**
     * Solo page placeholder (DSH-016): the activity column is a spot, the summary inline (one
     * picture per screen); each keeps its Go to dashboard.
     */
    | { name: 'soloInDevelopment'; section: 'summary' | 'activity'; action?: ReactElement };

const EmptyStatePreset = (props: EmptyStatePresetProps) => {
    const { t } = useTranslation(['activity', 'common', 'dashboard', 'errors', 'group']);

    switch (props.name) {
        case 'noGroups':
            return (
                <EmptyState
                    variant="page"
                    art={<EmptyScene plain />}
                    contained
                    title={t('dashboard:groups.emptyTitle')}
                    description={t('dashboard:groups.emptyDescription')}
                    action={props.action}
                />
            );
        case 'noMatchingGroups':
            return (
                <EmptyState
                    variant="inline"
                    icon={<SearchIcon />}
                    title={
                        props.match === 'search'
                            ? t('dashboard:groups.searchEmptyDescription')
                            : props.match === 'filter'
                              ? t('dashboard:groups.filterEmptyDescription')
                              : t('dashboard:groups.filterEmptyTitle')
                    }
                    action={props.action}
                />
            );
        case 'noActivity': {
            const { next, size } = props;
            const texts = next
                ? {
                      title: t(`activity:emptyNext.${next.kind}.title`),
                      description:
                          next.kind !== 'waiting'
                              ? t(`activity:emptyNext.${next.kind}.description`)
                              : next.groupName !== null
                                ? t('activity:emptyNext.waiting.description', {
                                      group: next.groupName,
                                  })
                                : t('activity:emptyNext.waiting.descriptionMany'),
                  }
                : { title: t('activity:emptyTitle'), description: t('activity:emptyDescription') };
            const titleAs = next && size !== 'hero' ? (props.titleAs ?? 'h3') : undefined;

            if (size === 'textOnly') {
                return (
                    <EmptyState
                        variant="page"
                        contained
                        titleAs={titleAs}
                        {...texts}
                        action={props.action}
                    />
                );
            }

            const art =
                next?.kind === 'waiting' ? (
                    <InviteArt aria-hidden="true" focusable="false" />
                ) : (
                    <EmptyScene plain={size === 'spot'} />
                );

            return (
                <EmptyState
                    variant="page"
                    art={art}
                    artSize={size}
                    contained={size !== 'hero'}
                    titleAs={titleAs}
                    {...texts}
                    action={props.action}
                />
            );
        }
        case 'noFilteredActivity':
            return (
                <EmptyState
                    variant="inline"
                    icon={<SearchIcon />}
                    title={t('activity:filteredEmptyTitle')}
                    action={props.action}
                />
            );
        case 'noGroupExpenses':
            return (
                <EmptyState
                    variant="page"
                    art={<EmptyScene plain />}
                    title={t('group:page.expenses.emptyTitle')}
                    description={t('group:page.expenses.emptyDescription')}
                    action={props.action}
                />
            );
        case 'noGroupMembers':
            return (
                <EmptyState
                    variant="inline"
                    icon={<UsersIcon />}
                    title={t('group:page.balances.empty')}
                    action={props.action}
                />
            );
        case 'noDebts':
            return (
                <EmptyState
                    variant="inline"
                    icon={<CheckIcon />}
                    tone="accent"
                    title={t('common:noDebtsTitle')}
                />
            );
        case 'noDirectFriend':
            return (
                <EmptyState
                    variant="inline"
                    icon={<UsersIcon />}
                    title={t('group:expenses.modal.directNoFriend.title')}
                    description={t('group:expenses.modal.directNoFriend.description')}
                />
            );
        case 'noUpdates':
            return (
                <EmptyState
                    variant="inline"
                    icon={<ListTreeIcon />}
                    title={t('activity:subeventsEmptyTitle')}
                    description={t('activity:subeventsEmptyDescription')}
                />
            );
        case 'offline':
            return props.inline ? (
                <EmptyState
                    variant="inline"
                    icon={<WifiOffIcon />}
                    title={t('errors:network.offline')}
                />
            ) : (
                <EmptyState
                    variant="page"
                    art={<ErrorScene plain />}
                    title={t('errors:network.offline')}
                />
            );
        case 'loadError':
            return (
                <EmptyState
                    variant="page"
                    art={<ErrorScene plain />}
                    title={props.title}
                    description={props.description}
                    action={
                        <Button
                            variant="secondary"
                            leadingIcon={<RefreshCwIcon aria-hidden="true" />}
                            onClick={props.onRetry}
                        >
                            {t('activity:retryAction')}
                        </Button>
                    }
                />
            );
        case 'soloInDevelopment':
            return props.section === 'summary' ? (
                <EmptyState
                    variant="inline"
                    icon={<WalletCardsIcon />}
                    title={t('dashboard:solo.summaryTitle')}
                    description={t('dashboard:solo.inDevelopment')}
                    action={props.action}
                />
            ) : (
                <EmptyState
                    variant="page"
                    art={<EmptyScene plain />}
                    contained
                    title={t('dashboard:solo.activityTitle')}
                    description={t('dashboard:solo.inDevelopment')}
                    action={props.action}
                />
            );
    }
};

export { EmptyStatePreset, type EmptyStatePresetProps, type NoActivityNextStep };
