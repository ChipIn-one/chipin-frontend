import { type ReactNode, useId, useMemo, useState } from 'react';
import { CheckIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import type { KnownUser } from 'entities/users';
import { cx } from 'helpers/cx';
import { getFilterFunction } from 'helpers/text';
import { useGroups } from 'hooks/useGroupsList';
import { useKnownUsers } from 'hooks/useKnownUsers';
import { useSelfUser } from 'hooks/useSelfUser';

import { Avatar } from 'basics/avatar';
import { Banner, BannerAction } from 'basics/banner';
import { Button } from 'basics/buttons';
import { SearchField } from 'basics/field';
import { List, ListRow, PickerRow, RowCheckbox } from 'basics/list';
import { OverlayScroll, Sheet, StickyActionBar } from 'basics/overlays';
import { SkeletonBlock, SkeletonGroup } from 'basics/skeleton';

import {
    activePinnedIds,
    composeFrequentGrid,
    eligibleFriends,
    FREQUENT_GRID_SIZE,
    frequentOrderKey,
    FRIEND_PICK_LIMIT,
    friendShortName,
    NO_PINNED_CELLS,
    orderFrequentFriends,
    pinCell,
    type PinnedCells,
    SEARCH_THRESHOLD,
    sortFriendsByName,
    toggleSelection,
} from './frequentFriends';

import styles from './FriendPicker.module.css';

interface FriendPickerProps {
    /** The picked user ids, in the order they were picked. */
    selectedIds: readonly string[];
    onSelectedIdsChange: (ids: string[]) => void;
    /**
     * Users never offered: the group's members (Add people, #363) or the ids the server refused.
     * A picked id that becomes excluded is the caller's to drop from `selectedIds`.
     */
    excludedIds?: readonly string[];
    /** While saving, or once the result is final: nothing can be picked. */
    disabled?: boolean;
    /** A caption under the grid while something is picked ("They join right away."). */
    selectionHint?: string;
    /** Replaces the default invite prompt when there is no friend to offer. */
    emptyState?: ReactNode;
    className?: string;
}

const SKELETON_CELLS = Array.from({ length: FREQUENT_GRID_SIZE }, (_, index) => index);

const noop = () => undefined;

interface FriendCellProps {
    friend: KnownUser;
    isSelected: boolean;
    isBlocked: boolean;
    disabled: boolean;
    onToggle: (id: string) => void;
}

/** One grid cell: a native toggle button (aria-pressed); picked = ring, check badge, accent name. */
const FriendCell = ({ friend, isSelected, isBlocked, disabled, onToggle }: FriendCellProps) => (
    <button
        type="button"
        className={styles.cell}
        aria-pressed={isSelected}
        aria-disabled={isBlocked || undefined}
        aria-label={friend.user.displayName}
        disabled={disabled}
        data-selected={isSelected || undefined}
        onClick={() => {
            if (!isBlocked) {
                onToggle(friend.user.id);
            }
        }}
    >
        <span className={styles.avatarWrap}>
            <Avatar
                name={friend.user.displayName}
                src={friend.user.picture}
                seed={friend.user.id}
                size={52}
                decorative
            />
            {isSelected ? (
                <span className={styles.badge} aria-hidden="true">
                    <CheckIcon size={14} strokeWidth={3} />
                </span>
            ) : null}
        </span>
        <span className={styles.name} aria-hidden="true">
            {friendShortName(friend)}
        </span>
    </button>
);

interface FriendCheckRowProps {
    friend: KnownUser;
    isSelected: boolean;
    isBlocked: boolean;
    disabled: boolean;
    onToggle: (id: string) => void;
}

/** A row of All friends or of the search results: the whole row toggles its checkbox. */
const FriendCheckRow = ({
    friend,
    isSelected,
    isBlocked,
    disabled,
    onToggle,
}: FriendCheckRowProps) => (
    <ListRow
        as="label"
        leading={
            <Avatar
                name={friend.user.displayName}
                src={friend.user.picture}
                seed={friend.user.id}
                size={32}
                decorative
            />
        }
        title={friend.user.displayName}
        isSelected={isSelected}
        isDisabled={disabled || isBlocked}
        trailing={
            <RowCheckbox
                checked={isSelected}
                disabled={disabled || isBlocked}
                onCheckedChange={() => onToggle(friend.user.id)}
            />
        }
    />
);

/**
 * GRP-007 (#1101, reused by Add people #363): pick friends to add to a group. A Frequent grid of up
 * to 10 friends (5 per row) that toggles on tap; from 11 friends a search and an All friends list
 * (alphabetical, checkbox rows) in a Sheet. A friend picked there joins the grid at the front. At 50
 * picks the rest is disabled. Nothing takes the focus when it shows (AGENTS 22).
 */
const FriendPicker = ({
    selectedIds,
    onSelectedIdsChange,
    excludedIds,
    disabled = false,
    selectionHint,
    emptyState,
    className,
}: FriendPickerProps) => {
    const { t } = useTranslation('group');
    const headerId = useId();
    const { friends, isError, refetch } = useKnownUsers();
    const groups = useGroups();
    const self = useSelfUser();
    const selfId = self?.id;
    // Names sort in the user's language (the app language follows it).
    const locale = self?.settings.language;
    const [promotedIds, setPromotedIds] = useState<string[]>([]);
    // A cell dropped by a grid tap keeps its place (and the focus) until a list pick re-lays the
    // grid: it stays in the placement as if picked. `placementOrder` keeps the order the cells were
    // placed in, so a kept cell never trades places with another one. The kept cells hold only
    // while the frequent order holds (`activePinnedIds`): after a reload that reorders the
    // friends, they never keep a pick out of the grid (GRP-007).
    const [pinned, setPinned] = useState<PinnedCells>(NO_PINNED_CELLS);
    const [placementOrder, setPlacementOrder] = useState<string[]>([]);
    const [query, setQuery] = useState('');
    const [sheetQuery, setSheetQuery] = useState('');
    const [isSheetOpen, setIsSheetOpen] = useState(false);

    const eligible = useMemo(
        () => (friends ? eligibleFriends(friends, selfId, excludedIds) : []),
        [friends, selfId, excludedIds],
    );
    const ordered = useMemo(
        () => orderFrequentFriends(eligible, groups, locale),
        [eligible, groups, locale],
    );
    const alphabetical = useMemo(() => sortFriendsByName(eligible, locale), [eligible, locale]);

    if (friends === undefined) {
        if (isError) {
            return (
                <div className={className}>
                    <Banner
                        variant="danger"
                        action={
                            <BannerAction onClick={() => void refetch()}>
                                {t('friendPicker.retry')}
                            </BannerAction>
                        }
                    >
                        {t('friendPicker.loadError')}
                    </Banner>
                </div>
            );
        }

        // #1101 board 2 f: the header and the grid as skeletons, the search shown but disabled
        // until the friends are known.
        return (
            <div className={cx(styles.root, className)}>
                <SkeletonGroup label={t('friendPicker.loading')} className={styles.skeleton}>
                    <span className={styles.header}>
                        <SkeletonBlock shape="line" className={styles.skeletonHeader} />
                    </span>
                    <span className={styles.grid}>
                        {SKELETON_CELLS.map(index => (
                            <span key={index} className={styles.skeletonCell}>
                                <SkeletonBlock shape="avatar" className={styles.skeletonAvatar} />
                                <SkeletonBlock shape="line" className={styles.skeletonName} />
                            </span>
                        ))}
                    </span>
                </SkeletonGroup>
                <SearchField
                    label={t('friendPicker.search')}
                    placeholder={t('friendPicker.search')}
                    value=""
                    disabled
                    onValueChange={noop}
                />
            </div>
        );
    }

    if (eligible.length === 0) {
        // A caller's own empty state (Add people, board 2 e) as given; the default invite prompt
        // sits in a card (#1101 board 1 f: an inline empty state in a grouped list).
        return emptyState ? (
            <div className={cx(styles.empty, className)}>{emptyState}</div>
        ) : (
            <List className={className}>
                <ListRow
                    title={t('friendPicker.emptyTitle')}
                    description={t('friendPicker.emptyDescription')}
                />
            </List>
        );
    }

    const orderKey = frequentOrderKey(ordered);
    const kept = new Set([...selectedIds, ...activePinnedIds(pinned, orderKey)]);
    const placedIds = [
        ...placementOrder.filter(id => kept.has(id)),
        ...selectedIds.filter(id => !placementOrder.includes(id)),
    ];
    const grid = composeFrequentGrid(ordered, promotedIds, placedIds);
    const gridIds = new Set(grid.map(friend => friend.user.id));
    const selected = new Set(selectedIds);
    const count = selectedIds.length;
    const isAtLimit = count >= FRIEND_PICK_LIMIT;
    const hasSearch = eligible.length >= SEARCH_THRESHOLD;
    const isBlocked = (id: string): boolean => isAtLimit && !selected.has(id);

    const toggle = (id: string) => {
        onSelectedIdsChange(toggleSelection(selectedIds, id));
    };

    // A grid tap never moves a cell: a dropped one stays where it is, unpicked.
    const toggleCell = (id: string) => {
        if (selected.has(id)) {
            setPinned(previous => pinCell(previous, orderKey, id));
            setPlacementOrder(placedIds);
        }
        toggle(id);
    };

    // A pick from the list or the search that the grid does not show joins it at the front; the
    // grid is laid out anew, so the kept cells go.
    const toggleFromList = (id: string) => {
        if (!selected.has(id) && !isAtLimit && !gridIds.has(id)) {
            setPromotedIds(previous => [id, ...previous.filter(promoted => promoted !== id)]);
            setPinned(NO_PINNED_CELLS);
            setPlacementOrder([]);
        }
        toggle(id);
    };

    // Clear keeps every cell in place too.
    const clear = () => {
        setPinned({ orderKey, ids: [...kept] });
        setPlacementOrder(placedIds);
        onSelectedIdsChange([]);
    };

    const filterResults = (text: string): KnownUser[] => {
        const filter = getFilterFunction(text);

        return filter
            ? alphabetical.filter(friend => filter([friend.user.displayName]))
            : alphabetical;
    };

    const renderRows = (rows: readonly KnownUser[], text: string) =>
        rows.length > 0 ? (
            <List>
                {rows.map(friend => (
                    <FriendCheckRow
                        key={friend.user.id}
                        friend={friend}
                        isSelected={selected.has(friend.user.id)}
                        isBlocked={isBlocked(friend.user.id)}
                        disabled={disabled}
                        onToggle={toggleFromList}
                    />
                ))}
            </List>
        ) : (
            <p className={styles.hint} role="status">
                {t('friendPicker.noResults', { query: text.trim() })}
            </p>
        );

    const countControls =
        count > 0 ? (
            <span className={styles.countControls}>
                <span className={styles.count}>{t('friendPicker.selected', { count })}</span>
                <Button variant="tertiary" size="sm" disabled={disabled} onClick={clear}>
                    {t('friendPicker.clear')}
                </Button>
            </span>
        ) : null;

    let hint: string | undefined;

    if (isAtLimit) {
        hint = t('friendPicker.limit', { limit: FRIEND_PICK_LIMIT });
    } else if (count > 0 && selectionHint) {
        hint = selectionHint;
    }

    const onSheetOpenChange = (open: boolean) => {
        setIsSheetOpen(open);

        if (!open) {
            setSheetQuery('');
        }
    };

    return (
        <div className={cx(styles.root, className)}>
            <div className={styles.header}>
                <h3 id={headerId} className={styles.sectionTitle}>
                    {t('friendPicker.frequent')}
                </h3>
                {countControls}
            </div>

            <div className={styles.grid} role="group" aria-labelledby={headerId}>
                {grid.map(friend => (
                    <FriendCell
                        key={friend.user.id}
                        friend={friend}
                        isSelected={selected.has(friend.user.id)}
                        isBlocked={isBlocked(friend.user.id)}
                        disabled={disabled}
                        onToggle={toggleCell}
                    />
                ))}
            </div>

            {/* Always mounted: the limit is announced when it is reached. */}
            <p className={cx(styles.hint, styles.liveHint)} aria-live="polite">
                {hint}
            </p>

            {hasSearch ? (
                <>
                    <SearchField
                        label={t('friendPicker.search')}
                        placeholder={t('friendPicker.search')}
                        value={query}
                        disabled={disabled}
                        onValueChange={setQuery}
                    />
                    {query.trim() ? renderRows(filterResults(query), query) : null}
                    <List>
                        <Sheet
                            title={t('friendPicker.allFriends')}
                            open={isSheetOpen}
                            onOpenChange={onSheetOpenChange}
                            trigger={
                                <PickerRow
                                    label={t('friendPicker.allFriends')}
                                    value={String(eligible.length)}
                                    disabled={disabled}
                                />
                            }
                            // Nothing focused as it opens: the keyboard opens on a tap on the box.
                            ownBody
                        >
                            <div className={styles.sheetSearch}>
                                <SearchField
                                    label={t('friendPicker.search')}
                                    placeholder={t('friendPicker.search')}
                                    value={sheetQuery}
                                    disabled={disabled}
                                    onValueChange={setSheetQuery}
                                />
                            </div>
                            <OverlayScroll>
                                <div className={styles.sheetBody}>
                                    {countControls ? (
                                        <div className={styles.sheetCount}>{countControls}</div>
                                    ) : null}
                                    {isAtLimit ? <p className={styles.hint}>{hint}</p> : null}
                                    {renderRows(filterResults(sheetQuery), sheetQuery)}
                                </div>
                            </OverlayScroll>
                            <StickyActionBar
                                primary={
                                    <Button
                                        variant="primary"
                                        onClick={() => onSheetOpenChange(false)}
                                    >
                                        {t('friendPicker.done')}
                                    </Button>
                                }
                            />
                        </Sheet>
                    </List>
                </>
            ) : null}
        </div>
    );
};

export { FriendPicker, type FriendPickerProps };
