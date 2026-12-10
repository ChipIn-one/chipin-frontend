import { type ReactElement, useId } from 'react';

import { cx } from 'helpers/cx';

import styles from './EmptyState.module.css';

interface CommonProps {
    /** Already translated. Not a heading unless a page sets `titleAs`: the screen keeps its title. */
    title: string;
    /** One line of explanation, already translated. */
    description?: string;
    /** The one action at most (DSH-022): a single DS `Button`, never a group of them. */
    action?: ReactElement;
}

interface PageProps extends CommonProps {
    variant: 'page';
    /**
     * A decorative #763 scene (`components/illustrations`), rendered `aria-hidden`. A spot scene is
     * plain (no bars, illustrations.md §Backgrounds). Never next to an amount.
     */
    art?: ReactElement;
    /**
     * `hero` 280 x 210 on a phone, up to 360 x 270 on desktop; `card` 300 x 225 inside a contained
     * card, never wider than the card (DSH-032); `spot` 120 x 90.
     */
    artSize?: 'hero' | 'card' | 'spot';
    /** On a card surface: a section of a page with other sections (Home, Solo). */
    contained?: boolean;
    /**
     * A section of a screen with its own heading (DSH-032): the root is a `section` labelled by
     * the title, rendered as this heading level. Unset: the title is a `p`.
     */
    titleAs?: 'h2' | 'h3';
}

interface InlineProps extends CommonProps {
    variant: 'inline';
    /** The icon of the 40 tile (lucide, 20). */
    icon: ReactElement;
    /** `accent` for a positive line (All settled); `neutral` otherwise. */
    tone?: 'neutral' | 'accent';
}

type Props = PageProps | InlineProps;

/**
 * The DS empty state (#1016, DSH-022). `page`: a full screen or a screen section, an optional
 * decorative scene, a title, one line and at most one action. `inline`: a line in a list or a
 * filter result, a 40 tile, one line and at most one tertiary sm action. M3: custom / ListItem;
 * iOS: ContentUnavailableView / list row.
 */
const EmptyState = (props: Props) => {
    const { title, description, action } = props;
    const titleId = useId();

    if (props.variant === 'inline') {
        return (
            <div className={styles.inline} data-empty-state="inline">
                <span
                    className={styles.tile}
                    data-tone={props.tone ?? 'neutral'}
                    aria-hidden="true"
                >
                    {props.icon}
                </span>
                <div className={styles.inlineText}>
                    <p className={description ? styles.inlineTitle : styles.inlineLine}>{title}</p>
                    {description ? <p className={styles.inlineDescription}>{description}</p> : null}
                </div>
                {action ? (
                    <div className={styles.inlineAction} data-empty-state-action>
                        {action}
                    </div>
                ) : null}
            </div>
        );
    }

    const artSize = props.artSize ?? 'spot';
    const TitleTag = props.titleAs ?? 'p';
    const Root = props.titleAs ? 'section' : 'div';

    return (
        <Root
            className={cx(styles.page, props.contained && styles.contained)}
            data-empty-state="page"
            data-art-size={props.art ? artSize : undefined}
            aria-labelledby={props.titleAs ? titleId : undefined}
        >
            {props.art ? (
                <div className={styles.art} data-size={artSize} aria-hidden="true">
                    {props.art}
                </div>
            ) : null}
            <TitleTag id={props.titleAs ? titleId : undefined} className={styles.title}>
                {title}
            </TitleTag>
            {description ? <p className={styles.description}>{description}</p> : null}
            {action ? (
                <div className={styles.pageAction} data-empty-state-action>
                    {action}
                </div>
            ) : null}
        </Root>
    );
};

export { EmptyState };
