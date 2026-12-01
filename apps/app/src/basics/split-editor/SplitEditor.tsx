import { type ChangeEvent, type ReactNode, useId } from 'react';
import { PROP_COLOR } from '@chipin/tokens/theme';
import { CheckIcon, CircleAlertIcon } from 'lucide-react';

import { cx } from 'helpers/cx';

import { TextField } from '../field';
import { List, ListRow, ListSection, RowCheckbox, RowRadio, SectionHeader } from '../list';
import { ProgressBar } from '../progress-bar/ProgressBar';

import styles from './SplitEditor.module.css';

interface SplitEditorMethod<M extends string> {
    value: M;
    /** The translated method name ("Equally", "Amounts", "Percent", "Shares"). */
    label: string;
}

interface SplitEditorProps<M extends string> {
    /**
     * The section title above the method list; omit it where the overlay title already names the
     * editor (the Split sheet, #1080).
     */
    title?: ReactNode;
    /** The translated name of the method radio group. */
    methodLabel: string;
    methods: readonly SplitEditorMethod<M>[];
    method: M;
    onMethodChange: (method: M) => void;
    /** The visible title above the people list (it names the list). */
    participantsTitle: ReactNode;
    /** One action at the end of the people header (Select all). */
    participantsAction?: ReactNode;
    /** The progress line under the list: a `SplitProgress`. */
    progress?: ReactNode;
    /** The people rows: `SplitEditorRow`. */
    children: ReactNode;
    className?: string;
}

/**
 * The split money editor (#1012, Comp-Lists "SplitEditor"): the method as a radio list, one row per
 * person with the computed share and the method's control, and the progress line under the list.
 */
const SplitEditor = <M extends string>({
    title,
    methodLabel,
    methods,
    method,
    onMethodChange,
    participantsTitle,
    participantsAction,
    progress,
    children,
    className,
}: SplitEditorProps<M>) => {
    const radioName = useId();
    const participantsTitleId = useId();

    const onChecked = (value: string) => {
        const next = methods.find(item => item.value === value);

        if (next) {
            onMethodChange(next.value);
        }
    };

    return (
        <div className={cx(styles.root, className)}>
            <ListSection>
                {title !== undefined ? <SectionHeader title={title} /> : null}
                <List role="radiogroup" aria-label={methodLabel}>
                    {methods.map(item => (
                        <ListRow
                            key={item.value}
                            as="label"
                            titleWeight="regular"
                            title={item.label}
                            isSelected={item.value === method}
                            trailing={
                                <RowRadio
                                    name={radioName}
                                    value={item.value}
                                    checked={item.value === method}
                                    onChecked={onChecked}
                                />
                            }
                        />
                    ))}
                </List>
            </ListSection>
            <ListSection>
                <SectionHeader
                    id={participantsTitleId}
                    title={participantsTitle}
                    action={participantsAction}
                />
                <List role="group" aria-labelledby={participantsTitleId} dividerInset="leading">
                    {children}
                </List>
                {progress}
            </ListSection>
        </div>
    );
};

interface SplitEditorField {
    value: string;
    onChange: (value: string) => void;
    /** The hidden label ("Alex amount"); the row shows the name. */
    label: string;
    /** The unit inside the field: the currency code, "%" or the shares unit. */
    unit: ReactNode;
    inputMode: 'decimal' | 'numeric';
    /** `amount` 112 (Amounts), `compact` (Percent, Shares). */
    width: 'amount' | 'compact';
    isDisabled?: boolean;
}

interface SplitEditorInclude {
    checked: boolean;
    onCheckedChange: (checked: boolean) => void;
    /** The checkbox name ("Include Alex in split"). */
    label: string;
}

interface SplitEditorRowProps {
    /** The 40 avatar, decorative (the name is the row title). */
    avatar: ReactNode;
    name: string;
    /** "You" under the viewer's name. */
    description?: ReactNode;
    /** The person's computed share: an `Amount` with the currency code. */
    share?: ReactNode;
    /** The method's field (Amounts, Percent, Shares); none in Equally. */
    field?: SplitEditorField;
    /** The include checkbox; none for a person who cannot be left out. */
    include?: SplitEditorInclude;
}

/**
 * One person of the split, a 64 row: avatar, name, the share as secondary text, then the method's
 * field and the include checkbox. Without a field the whole row is the checkbox's tap target.
 */
const SplitEditorRow = ({
    avatar,
    name,
    description,
    share,
    field,
    include,
}: SplitEditorRowProps) => {
    const checkbox = include ? (
        <RowCheckbox
            className={cx(field && styles.include)}
            checked={include.checked}
            onCheckedChange={include.onCheckedChange}
            aria-label={include.label}
            // The row title is the person; the checkbox is named by its own sentence.
            aria-labelledby={undefined}
        />
    ) : null;

    const trailing = (
        <span className={styles.trailing}>
            {share ? <span className={styles.share}>{share}</span> : null}
            {field ? (
                <TextField
                    className={cx(
                        styles.field,
                        field.width === 'amount' ? styles.fieldAmount : styles.fieldCompact,
                    )}
                    inputClassName={styles.input}
                    size="inline"
                    label={field.label}
                    isLabelHidden
                    value={field.value}
                    inputMode={field.inputMode}
                    disabled={field.isDisabled}
                    trailing={<span className={styles.unit}>{field.unit}</span>}
                    onChange={(event: ChangeEvent<HTMLInputElement>) =>
                        field.onChange(event.target.value)
                    }
                />
            ) : null}
            {checkbox}
        </span>
    );

    return (
        <ListRow
            // A row without a field is a label: a tap anywhere toggles the checkbox.
            as={field ? 'div' : 'label'}
            height="double"
            leading={avatar}
            title={name}
            description={description}
            trailing={trailing}
        />
    );
};

type SplitProgressState = 'valid' | 'under' | 'over' | 'idle';

interface SplitProgressProps {
    state: SplitProgressState;
    /** The assigned part, 0..100. */
    value: number;
    /** The translated name of the bar ("Total assigned"). */
    label: string;
    /** Under and over (caption, and the over bar) in the danger role: only after a save attempt (#1025). */
    isErrorShown?: boolean;
    /** The caption: "115.00 USD of 120.00 USD · 5.00 USD left". */
    children: ReactNode;
}

/**
 * The progress line (Comp-Lists "SplitEditor: progress"): a 4 px bar, accent (danger when over
 * after a save attempt), and the caption with a check (valid) or an alert icon (under, over).
 */
const SplitProgress = ({
    state,
    value,
    label,
    isErrorShown = false,
    children,
}: SplitProgressProps) => {
    const captionId = useId();
    const isOff = state === 'under' || state === 'over';
    let icon: ReactNode = null;

    if (state === 'valid') {
        icon = <CheckIcon className={cx(styles.icon, styles.iconValid)} aria-hidden />;
    } else if (isOff) {
        icon = <CircleAlertIcon className={styles.icon} aria-hidden />;
    }

    return (
        <div className={styles.progress} data-split-state={state}>
            <ProgressBar
                value={state === 'over' ? 100 : value}
                color={state === 'over' && isErrorShown ? PROP_COLOR.danger : PROP_COLOR.accent}
                aria-label={label}
                aria-describedby={captionId}
            />
            <span
                id={captionId}
                className={cx(styles.caption, isOff && isErrorShown && styles.captionError)}
            >
                {icon}
                <span className={styles.captionText}>{children}</span>
            </span>
        </div>
    );
};

export {
    SplitEditor,
    type SplitEditorField,
    type SplitEditorInclude,
    type SplitEditorMethod,
    type SplitEditorProps,
    SplitEditorRow,
    type SplitEditorRowProps,
    SplitProgress,
    type SplitProgressProps,
    type SplitProgressState,
};
