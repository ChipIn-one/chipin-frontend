import { type MouseEvent, type ReactNode, type RefObject, useRef } from 'react';
import { ChevronLeftIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link, type To, useNavigate } from 'react-router-dom';

import { cx } from 'helpers/cx';

import { IconButton } from 'basics/buttons';

import { type TitleFocusLatch, useFocusTitleOnOpen } from './useFocusTitleOnOpen';
import { useIsScrolledPast } from './useIsScrolledPast';

import styles from './TopBar.module.css';

type TopBarVariant = 'large' | 'compact' | 'on-cover';

interface TopBarProps {
    /**
     * large: a top-level tab, the title-1 heading below the actions row, collapsing to the compact
     * title on scroll. compact: a pushed page, back + title-2 heading + actions. on-cover: over a
     * cover photo (the cover holds the page heading), on-media controls pinned at the top that turn
     * into the solid compact bar once `collapseTargetRef` (the cover) has scrolled away.
     */
    variant?: TopBarVariant;
    /** The page title: the heading of large and compact; the collapsed label of on-cover. */
    title: ReactNode;
    /** The heading level of the title (large, compact). */
    headingLevel?: 1 | 2;
    /**
     * The parent page: shows the back control (chevron, no label). It goes back in history when the
     * app has one, so the browser and Android back stay in step; opened directly, it opens `backTo`.
     */
    backTo?: To;
    /** Icon buttons (IconButton, 24 icon in a 44 hit) and at most one Button, right-aligned. */
    actions?: ReactNode;
    /** on-cover: the element the bar collapses after (the cover). */
    collapseTargetRef?: RefObject<HTMLElement | null>;
    /**
     * on-cover: photo (default) keeps the on-media controls; plain is a cover without a photo (the
     * type's default cover, GRP-018, GRP-019): primary icons on card discs until the bar collapses.
     */
    coverTone?: 'photo' | 'plain';
    /**
     * compact and large: the title takes the focus when the page opens (`tabIndex=-1`, never a
     * field, so no on-screen keyboard), as an overlay focuses its title. large: its own title
     * (desktop Home, DSH-029).
     */
    focusTitleOnOpen?: boolean;
    /**
     * large: the title's ref. With it the title is a focus target (`tabIndex=-1`, never tabbed
     * to): the page moves the focus there when the focused control goes away (KB USR-104).
     */
    titleRef?: RefObject<HTMLHeadingElement | null>;
    /**
     * The page's title focus latch (useTitleFocusLatch): a page that swaps its tree at `lg`
     * passes it to the TopBar of both layouts, so the title takes the focus once per open.
     */
    titleFocusLatch?: TitleFocusLatch;
    className?: string;
}

const isPlainLeftClick = (event: MouseEvent<HTMLAnchorElement>) =>
    event.button === 0 && !event.metaKey && !event.altKey && !event.ctrlKey && !event.shiftKey;

/**
 * The index of the current entry in the app's history: React Router's browser history keeps it
 * as `idx` in `history.state`. 0 (or no index) is the first app entry, also after a replace
 * from it (the invite join, the OAuth callback): there is no in-app page to go back to.
 */
const getHistoryIndex = (): number => {
    const state: unknown = window.history.state;

    return typeof state === 'object' &&
        state !== null &&
        'idx' in state &&
        typeof state.idx === 'number'
        ? state.idx
        : 0;
};

interface BackLinkProps {
    /** The parent page: the link target when the app has no entry to go back to. */
    to: To;
    variant?: 'ghost' | 'on-media';
}

/**
 * The back control: chevron-left 24 in a 44 hit, named "Back", no text; a real link to the
 * parent page that goes back in history when the app has an entry before (browser and Android
 * back stay in step). The TopBar's, and a page header's without a TopBar (desktop group page).
 */
const BackLink = ({ to, variant = 'ghost' }: BackLinkProps) => {
    const { t } = useTranslation('common');
    const navigate = useNavigate();

    const onClick = (event: MouseEvent<HTMLAnchorElement>) => {
        // Read at the click: the index changes with every navigation, the render may be older.
        if (getHistoryIndex() < 1 || event.defaultPrevented || !isPlainLeftClick(event)) {
            return;
        }
        event.preventDefault();
        void navigate(-1);
    };

    return (
        <IconButton asChild variant={variant} aria-label={t('buttons.back')}>
            <Link to={to} onClick={onClick}>
                <ChevronLeftIcon aria-hidden />
            </Link>
        </IconButton>
    );
};

/**
 * The DS top bar (#1015, Comp-Nav "TopBar variants"): 56 high plus the top safe area, title left,
 * back = chevron-left 24 in a 44 hit with a translated name and no text, icon buttons 44. Sticky
 * on the page surface; the large title and the cover collapse into the compact bar on scroll.
 */
const TopBar = ({
    variant = 'compact',
    title,
    headingLevel = 1,
    backTo,
    actions,
    collapseTargetRef,
    coverTone = 'photo',
    focusTitleOnOpen = false,
    titleRef,
    titleFocusLatch,
    className,
}: TopBarProps) => {
    // large: its own title; on-cover: the caller's cover; compact never collapses (no target).
    const ownTitleRef = useRef<HTMLHeadingElement>(null);
    const largeTitleRef = titleRef ?? ownTitleRef;
    const barRef = useRef<HTMLDivElement>(null);
    const barTitleRef = useRef<HTMLHeadingElement>(null);
    const isTitleFocused = focusTitleOnOpen && variant !== 'on-cover';
    const isCollapsed = useIsScrolledPast(collapseTargetRef ?? largeTitleRef, barRef);
    const isOnCover = variant === 'on-cover';
    const Heading = headingLevel === 1 ? 'h1' : 'h2';
    const back =
        backTo === undefined ? null : (
            <BackLink to={backTo} variant={isOnCover ? 'on-media' : 'ghost'} />
        );

    useFocusTitleOnOpen(variant === 'large' ? largeTitleRef : barTitleRef, isTitleFocused, {
        latch: titleFocusLatch,
    });

    // large and on-cover show the title in the bar only once collapsed; it repeats a heading that
    // stays in the page (the large title, the cover), so it is hidden from assistive technology.
    const barTitle =
        variant === 'compact' ? (
            <Heading
                ref={barTitleRef}
                className={styles.title}
                tabIndex={isTitleFocused ? -1 : undefined}
            >
                {title}
            </Heading>
        ) : isCollapsed ? (
            <span className={styles.title} aria-hidden>
                {title}
            </span>
        ) : null;

    return (
        <>
            <div
                ref={barRef}
                className={cx(styles.bar, className)}
                data-variant={variant}
                data-collapsed={variant === 'compact' ? undefined : isCollapsed}
                data-cover-tone={isOnCover ? coverTone : undefined}
            >
                {back}
                {barTitle}
                {actions === undefined || actions === null ? null : (
                    <div className={styles.actions}>{actions}</div>
                )}
            </div>
            {variant === 'large' ? (
                <Heading
                    ref={largeTitleRef}
                    className={styles.largeTitle}
                    tabIndex={titleRef || isTitleFocused ? -1 : undefined}
                >
                    {title}
                </Heading>
            ) : null}
        </>
    );
};

export { BackLink, type BackLinkProps, TopBar, type TopBarProps, type TopBarVariant };
