import { type ReactNode, useId } from 'react';
import { useTranslation } from 'react-i18next';

import { formatActivityDateDivider } from 'helpers/time';

import { List, ListSection, SectionHeader } from 'basics/list';

import styles from './ActivityDaySection.module.css';

interface Props {
    /** The time of the day's first row: the header reads its date. */
    createdAt: number;
    /** The heading level of the date under the page's headings. */
    headingLevel: 'h2' | 'h3';
    /** The day's rows, each a `listitem`. */
    children: ReactNode;
}

/**
 * One day of a desktop feed (DSH-030, #1235): the date alone as the section header (no day total,
 * no rule), then one card with the day's rows separated by hairlines, a list named by the date.
 */
const ActivityDaySection = ({ createdAt, headingLevel, children }: Props) => {
    const { t, i18n } = useTranslation('activity');
    const headingId = useId();
    const locale = i18n.resolvedLanguage ?? i18n.language;
    const label = formatActivityDateDivider(createdAt, locale, {
        today: t('dateDivider.today'),
        yesterday: t('dateDivider.yesterday'),
    });

    return (
        <ListSection>
            <SectionHeader as={headingLevel} id={headingId} title={label} />
            <List role="list" aria-labelledby={headingId} className={styles.list}>
                {children}
            </List>
        </ListSection>
    );
};

export { ActivityDaySection };
