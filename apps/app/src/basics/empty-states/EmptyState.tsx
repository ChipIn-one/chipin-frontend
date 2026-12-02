import type { ReactElement } from 'react';

import { cx } from 'helpers/cx';

import styles from './EmptyState.module.css';

interface CommonProps {
    /** Already translated. Not a heading: the screen keeps its own title. */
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
    /** `hero` 280 x 210 on a phone, up to 360 x 270 on desktop; `spot` 120 x 90. */
    artSize?: 'hero' | 'spot';
    /** On a card surface: a section of a page with other sections (Home, Solo). */
    contained?: boolean;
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

    return (
        <div
            className={cx(styles.page, props.contained && styles.contained)}
            data-empty-state="page"
            data-art-size={props.art ? artSize : undefined}
        >
            {props.art ? (
                <div className={styles.art} data-size={artSize} aria-hidden="true">
                    {props.art}
                </div>
            ) : null}
            <p className={styles.title}>{title}</p>
            {description ? <p className={styles.description}>{description}</p> : null}
            {action ? (
                <div className={styles.pageAction} data-empty-state-action>
                    {action}
                </div>
            ) : null}
        </div>
    );
};

export { EmptyState };
