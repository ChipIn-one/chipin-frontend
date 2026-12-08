import {
    type FocusEvent,
    type KeyboardEvent,
    type ReactNode,
    useEffect,
    useId,
    useMemo,
    useRef,
    useState,
} from 'react';
import { flushSync } from 'react-dom';
import { PROP_COLOR } from '@chipin/tokens/theme';
import { Box, Flex, Separator, Text } from '@radix-ui/themes';
import {
    ChevronDownIcon,
    ChevronUpIcon,
    CircleCheckIcon,
    PlusIcon,
    SearchIcon,
    UserRoundPlusIcon,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { GROUP_DEBT_FILTERS, type GroupDebtFilter } from 'constants/groups';
import { ONLINE_ONLY_ACTIONS } from 'constants/onlineOnlyActions';
import { legacyRatesFromDecimals } from 'entities/balance';
import { EMPTY_CURRENCY_RATES, useCurrencyRatesQuery } from 'entities/currency-rates';
import type { Group } from 'entities/groups';
import { userCurrency } from 'entities/users';
import { cx } from 'helpers/cx';
import { getUnixTimestampInSec } from 'helpers/time';
import { useIsDesktop } from 'hooks/common';
import { useGroupsList } from 'hooks/useGroupsList';
import { useUserSetting } from 'hooks/useSelfUser';
import { selectGroupsCardsView } from 'store/groupsSelectors';

import { Button, IconButton } from 'basics/buttons';
import { SearchField } from 'basics/field';
import { FilterChip, FilterChipGroup } from 'basics/filter-chip';
import { List } from 'basics/list';
import { EmptyStatePreset } from 'components/empty-state-preset';
import { OnlineOnly } from 'components/online-only';

import { GroupCard, GroupNetRow } from './group-card';
import { CreateUpdateGroupModal } from './modals';
import { GroupsCardsSkeleton } from './skeletons';

import styles from './GroupsCards.module.css';

/** In the pane card the empty line keeps the card's inset; elsewhere it stands as it is. */
const EmptyStateSlot = ({ isPane, children }: { isPane: boolean; children: ReactNode }) =>
    isPane ? <div className={styles.paneBody}>{children}</div> : children;

/** The groups the Home supporting pane shows before `All groups` expands the list (#1235). */
const PANE_COLLAPSED_COUNT = 6;

interface Props {
    groups: Group[];
    label: string;
    selectedGroupId?: Group['id'];
    /**
     * `list` (default): the full Groups list with the debt filters and the settled section.
     * `pane` (#1235, the Home supporting pane from `lg`): a titled section with search and
     * Create, every group in the source order, at most six until `All groups` expands it in place.
     */
    variant?: 'list' | 'pane';
}

const GroupsCards = ({ groups, label, selectedGroupId, variant = 'list' }: Props) => {
    const isPane = variant === 'pane';
    const [activeFilter, setActiveFilter] = useState<GroupDebtFilter>(GROUP_DEBT_FILTERS.ALL);
    const [isSettledVisible, setIsSettledVisible] = useState(false);
    const [isPaneExpanded, setIsPaneExpanded] = useState(false);
    const paneListId = useId();
    const [isSearchOpen, setIsSearchOpen] = useState(false);
    const [searchQuery, setSearchQuery] = useState('');
    const searchInputRef = useRef<HTMLInputElement>(null);
    const searchButtonRef = useRef<HTMLButtonElement>(null);
    const allFilterButtonRef = useRef<HTMLButtonElement>(null);
    const shouldRestoreSearchButtonFocusRef = useRef(false);
    const { t } = useTranslation(['dashboard', 'activity']);
    // Below `lg` the header actions follow #450 (36 high like the filter chips, Create labelled);
    // from `lg` (the desktop layouts) they stay the 44 icon buttons.
    const isDesktop = useIsDesktop();
    // The pane header follows #450 at every width (36 search, labelled Create; #1235).
    const isCompactHeader = isPane || !isDesktop;
    const [nowTimestamp] = useState(() => getUnixTimestampInSec());
    // The list has data, or its first load has settled (a failed one included).
    const { isLoading: isGroupListLoading } = useGroupsList();
    const defaultCurrency = useUserSetting(userCurrency);
    const { data: currencyRates = EMPTY_CURRENCY_RATES, isLoading: isRatesLoading } =
        useCurrencyRatesQuery();
    // The cards convert group balances with the rates: wait for their first load (failed or
    // paused offline counts as done), as for the list.
    const isReady = !isGroupListLoading && !isRatesLoading;
    const rates = useMemo(() => legacyRatesFromDecimals(currencyRates.rates), [currencyRates]);
    const { displayedGroups, hiddenSettledGroups, settledCount } = selectGroupsCardsView(groups, {
        filter: activeFilter,
        query: searchQuery,
        selectedGroupId,
        rates,
        baseCurrency: currencyRates.base,
        defaultCurrency,
        nowTimestamp,
    });
    const hasSearchQuery = searchQuery.trim().length > 0;
    const showSettledSection =
        !isPane && activeFilter === GROUP_DEBT_FILTERS.ALL && !hasSearchQuery && settledCount > 0;
    // The pane lists every matching group, the auto-hidden settled ones included, in the source
    // order (the pane has no settled section, #1235).
    const paneModels = new Map(
        [...displayedGroups, ...hiddenSettledGroups].map(model => [model.group.id, model]),
    );
    const paneGroups = isPane ? groups.flatMap(group => paneModels.get(group.id) ?? []) : [];
    // A search shows every match; otherwise the pane shows six until it is expanded.
    const isPaneCapped = isPane && !hasSearchQuery && paneGroups.length > PANE_COLLAPSED_COUNT;
    const listedGroups = isPane
        ? isPaneCapped && !isPaneExpanded
            ? paneGroups.slice(0, PANE_COLLAPSED_COUNT)
            : paneGroups
        : displayedGroups;
    const showEmptyState = listedGroups.length === 0 && !showSettledSection;
    const searchButtonLabel = hasSearchQuery
        ? t('groups.searchActiveLabel', { query: searchQuery.trim() })
        : t('groups.searchLabel');
    // Show all only when there is something to reset: an unfiltered empty list (an empty or failed
    // list on the group page) has no next step here.
    const canShowAll = activeFilter !== GROUP_DEBT_FILTERS.ALL || hasSearchQuery;

    useEffect(() => {
        if (!isSearchOpen && shouldRestoreSearchButtonFocusRef.current) {
            shouldRestoreSearchButtonFocusRef.current = false;
            searchButtonRef.current?.focus();
        }
    }, [isSearchOpen]);

    if (!isReady) {
        return <GroupsCardsSkeleton />;
    }

    const filterItems: { value: GroupDebtFilter; label: string }[] = [
        { value: GROUP_DEBT_FILTERS.ALL, label: t('groups.filterAll') },
        { value: GROUP_DEBT_FILTERS.OWED, label: t('summary.owedToYou') },
        { value: GROUP_DEBT_FILTERS.OWES, label: t('summary.youOwe') },
    ];

    const onSearchBlur = (event: FocusEvent<HTMLDivElement>) => {
        const nextFocusedElement = event.relatedTarget;

        if (
            nextFocusedElement instanceof Node &&
            event.currentTarget.contains(nextFocusedElement)
        ) {
            return;
        }

        setIsSearchOpen(false);
    };

    // On the container: Escape closes the search from the input and from the container itself.
    const onSearchKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
        if (event.key === 'Escape') {
            shouldRestoreSearchButtonFocusRef.current = true;
            setIsSearchOpen(false);
        }
    };

    // `Show all` of an empty result (DSH-006): the All filter and no query. The action unmounts with
    // the empty state, so focus moves to the All filter instead of falling back to the page.
    const onShowAll = () => {
        setActiveFilter(GROUP_DEBT_FILTERS.ALL);
        setSearchQuery('');
        // The pane has no filters: focus goes to its search button.
        (isPane ? searchButtonRef : allFilterButtonRef).current?.focus();
    };

    const heading = isPane ? (
        <h2 className={styles.paneTitle}>{label}</h2>
    ) : (
        // Size 4 below `lg` (#450, #376); the desktop heading keeps size 3.
        <Text size={{ initial: '4', lg: '3' }} weight="bold" truncate>
            {label}
        </Text>
    );

    const content = (
        <Flex direction="column" gap={isPane ? '0' : '3'}>
            <Flex
                align="center"
                justify="between"
                gap="2"
                minWidth="0"
                className={cx(styles.header, isPane && styles.paneHead)}
            >
                <Flex align="center" flexGrow="1" minWidth="0">
                    {isSearchOpen ? (
                        <Box
                            role="search"
                            aria-label={t('groups.searchLabel')}
                            tabIndex={-1}
                            className={styles.searchField}
                            width="100%"
                            minWidth="0"
                            onBlur={onSearchBlur}
                            onKeyDown={onSearchKeyDown}
                        >
                            <SearchField
                                ref={searchInputRef}
                                value={searchQuery}
                                onValueChange={setSearchQuery}
                                placeholder={t('groups.searchPlaceholder')}
                                label={t('groups.searchLabel')}
                                clearLabel={t('groups.clearSearch')}
                            />
                        </Box>
                    ) : (
                        heading
                    )}
                </Flex>

                <Flex align="center" gap={isPane ? '2' : { initial: '2', lg: '3' }} flexShrink="0">
                    {!isSearchOpen && (
                        <Flex as="span" display="inline-flex" position="relative">
                            <IconButton
                                ref={searchButtonRef}
                                variant="neutral-soft"
                                size={isCompactHeader ? 'sm' : 'md'}
                                aria-label={searchButtonLabel}
                                data-query-active={hasSearchQuery || undefined}
                                onClick={() => {
                                    // The user's tap opens the search and focuses its input in the
                                    // same gesture, so the on-screen keyboard opens at once (#1123):
                                    // iOS Safari opens it only for a focus inside the tap handler,
                                    // hence flushSync to mount the field before focusing it.
                                    flushSync(() => setIsSearchOpen(true));
                                    searchInputRef.current?.focus();
                                }}
                            >
                                <SearchIcon />
                            </IconButton>
                            {hasSearchQuery && (
                                <span className={styles.searchIndicator} aria-hidden />
                            )}
                        </Flex>
                    )}
                    <CreateUpdateGroupModal type="create">
                        <OnlineOnly action={ONLINE_ONLY_ACTIONS.groupCreate}>
                            {!isCompactHeader ? (
                                <IconButton
                                    variant="neutral-soft"
                                    aria-label={t('common:buttons.createGroup')}
                                >
                                    <PlusIcon />
                                </IconButton>
                            ) : (
                                // The short visible label; the name stays "Create group" (#450).
                                <Button
                                    variant="secondary"
                                    size="sm"
                                    leadingIcon={
                                        isPane ? (
                                            <PlusIcon aria-hidden />
                                        ) : (
                                            <UserRoundPlusIcon aria-hidden />
                                        )
                                    }
                                    aria-label={t('common:buttons.createGroup')}
                                >
                                    {t('common:buttons.create')}
                                </Button>
                            )}
                        </OnlineOnly>
                    </CreateUpdateGroupModal>
                </Flex>
            </Flex>

            {!isPane && (
                <FilterChipGroup label={t('groups.filtersLabel')}>
                    {filterItems.map(item => (
                        <FilterChip
                            key={item.value}
                            ref={
                                item.value === GROUP_DEBT_FILTERS.ALL
                                    ? allFilterButtonRef
                                    : undefined
                            }
                            selected={activeFilter === item.value}
                            onClick={() => setActiveFilter(item.value)}
                        >
                            {item.label}
                        </FilterChip>
                    ))}
                </FilterChipGroup>
            )}

            {showEmptyState && (
                <EmptyStateSlot isPane={isPane}>
                    <EmptyStatePreset
                        name="noMatchingGroups"
                        match={
                            hasSearchQuery
                                ? 'search'
                                : activeFilter === GROUP_DEBT_FILTERS.ALL
                                  ? 'none'
                                  : 'filter'
                        }
                        action={
                            canShowAll ? (
                                <Button variant="tertiary" size="sm" onClick={onShowAll}>
                                    {t('activity:showAllAction')}
                                </Button>
                            ) : undefined
                        }
                    />
                </EmptyStateSlot>
            )}

            {isPane
                ? listedGroups.length > 0 && (
                      // Plain rows in the one pane card (#1235, DSH-031).
                      <List id={paneListId} dividerInset="leading" className={styles.paneList}>
                          {listedGroups.map(model => (
                              <GroupNetRow key={model.group.id} model={model} />
                          ))}
                      </List>
                  )
                : listedGroups.map(model => (
                      <GroupCard
                          key={model.group.id}
                          model={model}
                          isSelected={model.group.id === selectedGroupId}
                      />
                  ))}

            {isPaneCapped && (
                // `All groups (N)` expands the list in place; `Show fewer` collapses it (#1235).
                <div className={styles.paneFoot}>
                    <Button
                        variant="tertiary"
                        size="sm"
                        leadingIcon={isPaneExpanded ? <ChevronUpIcon /> : <ChevronDownIcon />}
                        aria-expanded={isPaneExpanded}
                        aria-controls={paneListId}
                        onClick={() => setIsPaneExpanded(isExpanded => !isExpanded)}
                    >
                        {isPaneExpanded
                            ? t('pane.showFewer')
                            : t('pane.allGroups', { total: paneGroups.length })}
                    </Button>
                </div>
            )}

            {showSettledSection && (
                <Flex direction="column" gap="3" mt="1">
                    <Separator size="4" />
                    {/* body-sm below `lg` (#451); the desktop note keeps the caption size. */}
                    <Text
                        size={{ initial: '2', lg: '1' }}
                        color={PROP_COLOR.neutral}
                        align="center"
                    >
                        {t('groups.settledAutoHide')}
                    </Text>
                    <Button
                        variant="secondary"
                        fullWidth
                        aria-expanded={isSettledVisible}
                        onClick={() => setIsSettledVisible(isVisible => !isVisible)}
                    >
                        <Flex align="center" justify="between" gap="3" width="100%" minWidth="0">
                            <Flex align="center" gap="2" minWidth="0">
                                <CircleCheckIcon size={16} />
                                <Text size="2" weight="medium" truncate>
                                    {t('groups.settledCount', {
                                        count: settledCount,
                                    })}
                                </Text>
                            </Flex>
                            <Flex align="center" gap="1" flexShrink="0">
                                <Text size="2">
                                    {isSettledVisible
                                        ? t('groups.hideSettled')
                                        : t('groups.showSettled')}
                                </Text>
                                {isSettledVisible ? (
                                    <ChevronUpIcon size={18} />
                                ) : (
                                    <ChevronDownIcon size={18} />
                                )}
                            </Flex>
                        </Flex>
                    </Button>

                    {isSettledVisible &&
                        hiddenSettledGroups.map(model => (
                            <GroupCard
                                key={model.group.id}
                                model={model}
                                isSelected={model.group.id === selectedGroupId}
                            />
                        ))}
                </Flex>
            )}
        </Flex>
    );

    // The pane variant is a named section of the Home supporting pane (#1235); the name stays
    // while the open search replaces the heading.
    return isPane ? (
        <section aria-label={label} className={styles.paneCard}>
            {content}
        </section>
    ) : (
        content
    );
};

export { GroupsCards };
