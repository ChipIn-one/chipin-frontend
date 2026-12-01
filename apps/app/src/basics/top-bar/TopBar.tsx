import { type MouseEvent, type ReactNode, type RefObject, useRef } from 'react';
import { ChevronLeftIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link, type To, useLocation, useNavigate } from 'react-router-dom';

import { cx } from 'helpers/cx';

import { IconButton } from 'basics/buttons';

import { useIsScrolledPast } from './useIsScrolledPast';

import styles from './TopBar.module.css';

type TopBarVariant = 'large' | 'compact' | 'on-cover';

/** The bar height (`--cp-bar-height`): the large title or the cover collapses under it. */
const BAR_HEIGHT_PX = 56;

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
    className?: string;
}

const isPlainLeftClick = (event: MouseEvent<HTMLAnchorElement>) =>
    event.button === 0 && !event.metaKey && !event.altKey && !event.ctrlKey && !event.shiftKey;

/** The back control: a real link to the parent page that prefers the history entry. */
const TopBarBack = ({ to, variant }: { to: To; variant: 'ghost' | 'on-media' }) => {
    const { t } = useTranslation('common');
    const navigate = useNavigate();
    const { key } = useLocation();
    // 'default' is the entry the app was opened on: there is no in-app page to go back to.
    const hasHistory = key !== 'default';

    const onClick = (event: MouseEvent<HTMLAnchorElement>) => {
        if (!hasHistory || event.defaultPrevented || !isPlainLeftClick(event)) {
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
    className,
}: TopBarProps) => {
    // large: its own title; on-cover: the caller's cover; compact never collapses (no target).
    const largeTitleRef = useRef<HTMLHeadingElement>(null);
    const isCollapsed = useIsScrolledPast(collapseTargetRef ?? largeTitleRef, BAR_HEIGHT_PX);
    const isOnCover = variant === 'on-cover';
    const Heading = headingLevel === 1 ? 'h1' : 'h2';
    const back =
        backTo === undefined ? null : (
            <TopBarBack to={backTo} variant={isOnCover ? 'on-media' : 'ghost'} />
        );

    // large and on-cover show the title in the bar only once collapsed; it repeats a heading that
    // stays in the page (the large title, the cover), so it is hidden from assistive technology.
    const barTitle =
        variant === 'compact' ? (
            <Heading className={styles.title}>{title}</Heading>
        ) : isCollapsed ? (
            <span className={styles.title} aria-hidden>
                {title}
            </span>
        ) : null;

    return (
        <>
            <div
                className={cx(styles.bar, className)}
                data-variant={variant}
                data-collapsed={variant === 'compact' ? undefined : isCollapsed}
            >
                {back}
                {barTitle}
                {actions === undefined || actions === null ? null : (
                    <div className={styles.actions}>{actions}</div>
                )}
            </div>
            {variant === 'large' ? (
                <Heading ref={largeTitleRef} className={styles.largeTitle}>
                    {title}
                </Heading>
            ) : null}
        </>
    );
};

export { TopBar, type TopBarProps, type TopBarVariant };
