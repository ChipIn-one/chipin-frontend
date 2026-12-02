import { type ReactElement, type ReactNode, useId } from 'react';
import { InfoIcon } from 'lucide-react';

import styles from './OnboardingCard.module.css';

type OnboardingCardSurface = 'dashboard' | 'group' | 'friends';

interface Props {
    /**
     * `dashboard` (DSH-008, DSH-018) and `group` (DSH-017): a full-screen first run, the actions
     * pinned 16 above the tab bar on a phone. `friends` (DSH-014): a card with the share rows of
     * the page under it, nothing pinned.
     */
    surface: OnboardingCardSurface;
    /** A decorative #763 scene (inline SVG or the invite image); rendered `aria-hidden`. */
    art: ReactNode;
    /** A short caption above the title (accent text, caps). */
    eyebrow?: string;
    title: string;
    /** The heading level: the screen's own title (`h1`) or a section under it. */
    titleAs?: 'h1' | 'h2' | 'h3';
    body: string;
    /** "Chip in, win-win": English in every language (owner decision 7A, AUTH-079). */
    tagline?: string;
    /** A caption with an info icon under the body. */
    note?: string;
    /** The one primary action, full width (a DS `Button` `variant="primary"` `fullWidth`). */
    primaryAction: ReactElement;
    /** An optional tertiary action under the primary, full width. */
    secondaryAction?: ReactElement;
    'data-testid'?: string;
}

/**
 * The first-run card (#1016): one layout for the empty dashboard, the one-member group and the
 * friendless Friends page. Reading order: art (hidden), eyebrow, title, body, tagline, note,
 * actions. It never moves the focus on mount. M3: empty state, filled + text button; iOS:
 * ContentUnavailableView style, borderedProminent + plain.
 */
const OnboardingCard = ({
    surface,
    art,
    eyebrow,
    title,
    titleAs: Title = 'h2',
    body,
    tagline,
    note,
    primaryAction,
    secondaryAction,
    'data-testid': testId,
}: Props) => {
    const titleId = useId();

    return (
        <section
            className={styles.root}
            aria-labelledby={titleId}
            data-surface={surface}
            data-testid={testId}
        >
            <div className={styles.art} aria-hidden="true">
                {art}
            </div>

            <div className={styles.text}>
                {eyebrow ? <p className={styles.eyebrow}>{eyebrow}</p> : null}
                <Title id={titleId} className={styles.title}>
                    {title}
                </Title>
                <p className={styles.body}>{body}</p>
                {tagline ? (
                    <p className={styles.tagline} lang="en">
                        {tagline}
                    </p>
                ) : null}
                {note ? (
                    <p className={styles.note}>
                        <InfoIcon aria-hidden="true" />
                        {note}
                    </p>
                ) : null}
            </div>

            <div className={styles.actions} data-onboarding-actions>
                {primaryAction}
                {secondaryAction}
            </div>
        </section>
    );
};

export { OnboardingCard, type OnboardingCardSurface };
