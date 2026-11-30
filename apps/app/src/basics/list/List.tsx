import type { ComponentPropsWithRef, ReactNode } from 'react';

import { cx } from 'helpers/cx';

import styles from './List.module.css';

interface ListProps extends ComponentPropsWithRef<'div'> {
    /**
     * Where the hairline between rows starts: `default` 16 from the edge, `leading` 68 for rows
     * with a 40 leading (avatar or icon tile), so the line starts under the title.
     */
    dividerInset?: 'default' | 'leading';
}

/**
 * The grouped inset list (#1008): card surface on the grey page, `--cp-radius-card`, hairlines
 * between the rows. Its children are rows (`ListRow`, `PickerRow`, recipes). Never put it inside
 * a `Card`: the list is the card.
 */
const List = ({ dividerInset = 'default', className, ...divProps }: ListProps) => (
    <div
        {...divProps}
        className={cx(styles.list, dividerInset === 'leading' && styles.leadingInset, className)}
    />
);

interface SectionHeaderProps {
    /** The section name, in the label role and secondary text. */
    title: ReactNode;
    /** Heading level of the title; `h3` by default (a section inside a titled screen). */
    as?: 'h2' | 'h3' | 'h4';
    /** Icon buttons at the end (search, add): each with its own translated name. */
    action?: ReactNode;
    /** A total for the section (caption, tabular numbers); an `Amount`. */
    total?: ReactNode;
    /** The title's id, for a list that is labelled by it (`aria-labelledby`). */
    id?: string;
    className?: string;
}

/** Section title above a `List`: 32 high, 8 to the list; an optional action or total at the end. */
const SectionHeader = ({
    title,
    as: Heading = 'h3',
    action,
    total,
    id,
    className,
}: SectionHeaderProps) => (
    <div className={cx(styles.header, className)}>
        <Heading id={id} className={styles.title}>
            {title}
        </Heading>
        {total ? <span className={styles.total}>{total}</span> : null}
        {action ? <span className={styles.action}>{action}</span> : null}
    </div>
);

interface ListSectionProps extends ComponentPropsWithRef<'section'> {
    children: ReactNode;
}

/** A `SectionHeader` and its `List`; sections stack 24 apart inside `ListSections`. */
const ListSection = ({ className, ...sectionProps }: ListSectionProps) => (
    <section {...sectionProps} className={cx(styles.section, className)} />
);

/** Stacks list sections 24 apart (the section spacing of the Comp-Lists board). */
const ListSections = ({ className, ...divProps }: ComponentPropsWithRef<'div'>) => (
    <div {...divProps} className={cx(styles.sections, className)} />
);

export { List, ListSection, ListSections, SectionHeader };
