import {
    Fragment,
    type KeyboardEvent,
    type ReactElement,
    type ReactNode,
    useEffect,
    useId,
    useState,
} from 'react';
import { useTranslation } from 'react-i18next';

import { cx } from 'helpers/cx';
import { getFilterFunction, getKeywordMatchFunction, type KeywordMatch } from 'helpers/text';

import { SearchField } from 'basics/field';
import { ListRow, RowCheck, RowValue, SectionHeader } from 'basics/list';
import { OverlayScroll, Sheet } from 'basics/overlays';

import { highlightMatch, queryTokens } from './highlightMatch';

import styles from './Combobox.module.css';

interface ComboboxItem {
    value: string;
    /** The row title; searched and highlighted ("USD", a member's name). */
    label: string;
    /** The trailing value in secondary text; searched and highlighted ("US dollar"). */
    detail?: string;
    /** A 32 icon tile, an icon or an avatar before the title. */
    leading?: ReactNode;
    /** More text the search matches but the row does not show (a parent category). */
    searchFields?: readonly string[];
    /**
     * Synonyms and brand names searched but never shown or highlighted ("latte", "starbucks"): a
     * every word of the query matches the start of a word of one keyword. Rows matched only by them
     * come after the rows the label, detail or `searchFields` match; a keyword equal to the whole
     * query ranks before a word-start match.
     */
    keywords?: readonly string[];
    /** The row's language, when it differs from the page (a language name). */
    lang?: string;
    /** A child of the row above it (a subcategory): the title starts one level in. */
    isIndented?: boolean;
}

interface ComboboxProps {
    /** The sheet title: what is picked ("Currency"). */
    title: string;
    /**
     * The control that opens the picker: a `PickerRow` or the currency chip of an `AmountField`.
     * It must spread its props and `ref` (a Radix `Dialog.Trigger asChild`); focus returns to it.
     */
    trigger: ReactElement;
    items: readonly ComboboxItem[];
    /** The picked value; its row has a trailing check. */
    value?: string;
    /** Called with the picked value; the sheet then closes. */
    onChange: (value: string) => void;
    /** The search box name and placeholder ("Search currencies"). */
    searchLabel: string;
    /** The one line shown when nothing matches: `No currencies match "xyz"`. */
    noResultsText: (query: string) => string;
    /** Shown when `items` is empty and nothing is typed ("No groups yet"). */
    emptyText: string;
    /**
     * Values shown first under "Recent" while the search is empty, in this order; a value with no
     * item or seen twice is dropped, and the section is hidden when none is left.
     */
    recentValues?: readonly string[];
    /** The title of the full list under Recent ("All currencies"); shown only with Recent. */
    allLabel?: string;
    /** The title of the `recentValues` section; "Recent" by default (KB USR-112: "Suggested"). */
    recentLabel?: string;
    /** One helper line under the sheet title (KB USR-119: "Who paid the bill?"). */
    subtitle?: string;
    /** One icon button before the sheet title (KB USR-118: the help ⓘ). */
    headerAction?: ReactNode;
}

type SectionKey = 'recent' | 'all' | 'results';

interface ComboboxSection {
    key: SectionKey;
    title?: string;
    items: readonly ComboboxItem[];
}

const pickRecent = (
    items: readonly ComboboxItem[],
    recentValues: readonly string[],
): ComboboxItem[] => {
    const result: ComboboxItem[] = [];

    for (const value of recentValues) {
        const item = items.find(candidate => candidate.value === value);

        if (item && !result.includes(item)) {
            result.push(item);
        }
    }

    return result;
};

const searchTexts = (item: ComboboxItem): string[] => [
    item.label,
    ...(item.detail === undefined ? [] : [item.detail]),
    ...(item.searchFields ?? []),
];

/**
 * Typed search results (EXP-078): the rows whose texts match, in their order; then the rows only
 * their keywords match: those with a keyword that is exactly the query first ("uber": Taxi before
 * Food delivery's "uber eats"), each group in item order.
 */
const searchResults = (
    items: readonly ComboboxItem[],
    filter: (texts: string[]) => boolean,
    keywordMatch: ((keywords: readonly string[]) => KeywordMatch | null) | null,
): ComboboxItem[] => {
    const nameMatches = items.filter(item => filter(searchTexts(item)));

    if (!keywordMatch) {
        return nameMatches;
    }
    const matched = new Set(nameMatches);
    const exactMatches: ComboboxItem[] = [];
    const prefixMatches: ComboboxItem[] = [];

    for (const item of items) {
        const match = matched.has(item) || !item.keywords ? null : keywordMatch(item.keywords);

        if (match === 'exact') {
            exactMatches.push(item);
        } else if (match === 'prefix') {
            prefixMatches.push(item);
        }
    }

    return [...nameMatches, ...exactMatches, ...prefixMatches];
};

/**
 * One searchable single-select picker (#1014, Comp-Inputs "Combobox in a Sheet"): the trigger opens
 * a Sheet (a Dialog from `sm`) with a SearchField on top and the list under it. Empty search shows
 * Recent and then every item; typing shows one list of matches with the matched part bold; no match
 * shows one line. Picking a row closes the sheet and the focus returns to the trigger.
 *
 * The search box is the `combobox`; the rows are the `option`s of one `listbox` (Recent and All are
 * its groups) and the box points at the active one (`aria-activedescendant`). ArrowUp / ArrowDown
 * move it, Home / End too while the box is empty, Enter picks it, Escape closes the sheet.
 */
const Combobox = ({
    title,
    trigger,
    items,
    value,
    onChange,
    searchLabel,
    noResultsText,
    emptyText,
    recentValues = [],
    allLabel,
    recentLabel,
    subtitle,
    headerAction,
}: ComboboxProps) => {
    const { t } = useTranslation('common');
    const baseId = useId();
    const listboxId = `${baseId}-listbox`;
    const [isOpen, setIsOpen] = useState(false);
    const [query, setQuery] = useState('');
    const [activeIndex, setActiveIndex] = useState(-1);

    const filter = getFilterFunction(query);
    const keywordMatch = getKeywordMatchFunction(query);
    const tokens = queryTokens(query);
    const recentItems = filter ? [] : pickRecent(items, recentValues);
    let sections: ComboboxSection[];

    if (filter) {
        sections = [{ key: 'results', items: searchResults(items, filter, keywordMatch) }];
    } else if (recentItems.length > 0) {
        sections = [
            { key: 'recent', title: recentLabel ?? t('combobox.recent'), items: recentItems },
            { key: 'all', title: allLabel, items },
        ];
    } else {
        sections = [{ key: 'all', items }];
    }

    const sectionOptions = sections.map(section => ({
        ...section,
        options: section.items.map((item, index) => ({
            id: `${baseId}-${section.key}-${index}`,
            item,
        })),
    }));
    const options = sectionOptions.flatMap(section => section.options);
    const activeOption = options[activeIndex];
    const activeId = activeOption?.id;

    useEffect(() => {
        if (activeId) {
            document.getElementById(activeId)?.scrollIntoView({ block: 'nearest' });
        }
    }, [activeId]);

    const onOpenChange = (next: boolean) => {
        setIsOpen(next);

        if (!next) {
            setQuery('');
            setActiveIndex(-1);
        }
    };

    const pick = (nextValue: string) => {
        onChange(nextValue);
        onOpenChange(false);
    };

    const onQueryChange = (nextQuery: string) => {
        setQuery(nextQuery);
        // While typing the first match is active, so Enter picks it.
        setActiveIndex(nextQuery.trim() ? 0 : -1);
    };

    const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
        const last = options.length - 1;
        let next: number | null = null;

        if (event.key === 'ArrowDown') {
            next = Math.min(activeIndex + 1, last);
        } else if (event.key === 'ArrowUp') {
            next = Math.max(activeIndex - 1, 0);
        } else if (event.key === 'Home' && !query) {
            next = 0;
        } else if (event.key === 'End' && !query) {
            next = last;
        } else if (event.key === 'Enter') {
            // Enter that confirms an IME composition is not a pick.
            if (event.nativeEvent.isComposing) {
                return;
            }
            event.preventDefault();

            if (activeOption) {
                pick(activeOption.item.value);
            }

            return;
        }

        if (next !== null && last >= 0) {
            event.preventDefault();
            setActiveIndex(next);
        }
    };

    const renderRow = (item: ComboboxItem, id: string, section: SectionKey) => {
        const isSelected = item.value === value;
        const hasDetail = item.detail !== undefined;

        return (
            <ListRow
                key={id}
                as="button"
                id={id}
                role="option"
                tabIndex={-1}
                aria-selected={isSelected}
                data-active={id === activeId || undefined}
                lang={item.lang}
                className={cx(
                    styles.option,
                    // Only the full list keeps the tree; Recent and results are flat.
                    section === 'all' && item.isIndented && styles.indented,
                )}
                leading={item.leading}
                title={highlightMatch(item.label, tokens)}
                trailing={
                    hasDetail || isSelected ? (
                        <>
                            {hasDetail ? (
                                <RowValue>{highlightMatch(item.detail ?? '', tokens)}</RowValue>
                            ) : null}
                            {isSelected ? <RowCheck /> : null}
                        </>
                    ) : undefined
                }
                isSelected={isSelected}
                onClick={() => pick(item.value)}
            />
        );
    };

    let statusText = '';

    if (options.length === 0) {
        statusText = filter ? noResultsText(query.trim()) : emptyText;
    }

    const listbox =
        options.length > 0 ? (
            <div className={styles.listbox} id={listboxId} role="listbox" aria-label={title}>
                {sectionOptions.map(section => {
                    const headerId = `${baseId}-${section.key}-title`;

                    if (!section.title) {
                        return (
                            <Fragment key={section.key}>
                                {section.options.map(option =>
                                    renderRow(option.item, option.id, section.key),
                                )}
                            </Fragment>
                        );
                    }

                    return (
                        <div
                            key={section.key}
                            className={styles.group}
                            role="group"
                            aria-labelledby={headerId}
                        >
                            {/* Hidden from the tree: it names the group, a heading may not sit
                                in a listbox. */}
                            <div aria-hidden>
                                <SectionHeader as="h3" id={headerId} title={section.title} />
                            </div>
                            {section.options.map(option =>
                                renderRow(option.item, option.id, section.key),
                            )}
                        </div>
                    );
                })}
            </div>
        ) : null;

    return (
        <Sheet
            title={title}
            subtitle={subtitle}
            headerAction={headerAction}
            trigger={trigger}
            open={isOpen}
            onOpenChange={onOpenChange}
            // No focus in the search as it opens (#1123): the keyboard opens on a tap on the box.
            ownBody
        >
            <div className={styles.search}>
                <SearchField
                    label={searchLabel}
                    placeholder={searchLabel}
                    value={query}
                    onValueChange={onQueryChange}
                    onClear={() => setActiveIndex(-1)}
                    role="combobox"
                    aria-expanded
                    aria-autocomplete="list"
                    aria-controls={options.length > 0 ? listboxId : undefined}
                    aria-activedescendant={activeId}
                    onKeyDown={onKeyDown}
                />
            </div>
            <OverlayScroll>
                {listbox}
                {/* Always mounted, so a screen reader announces the text when it appears. */}
                <p
                    className={cx(styles.status, !statusText && styles.visuallyHidden)}
                    role="status"
                >
                    {statusText}
                </p>
            </OverlayScroll>
        </Sheet>
    );
};

export { Combobox, type ComboboxItem, type ComboboxProps };
