import { type ChangeEvent, type ReactNode, useId } from 'react';
import { PROP_COLOR } from '@chipin/tokens/theme';
import { CheckIcon, CircleAlertIcon } from 'lucide-react';
import { VisuallyHidden } from 'radix-ui';

import { cx } from 'helpers/cx';

import { TextField } from '../field';
import { List, ListSection, RowCheckbox, SectionHeader } from '../list';
import { ProgressBar } from '../progress-bar/ProgressBar';
import { SegmentedControl } from '../SegmentedControl';

import styles from './SplitEditor.module.css';

interface SplitEditorMethod<M extends string> {
    value: M;
    /** The translated method name ("Equally", "Amounts", "Percent", "Shares"). */
    label: string;
}

interface SplitEditorProps<M extends string> {
    /** The translated name of the method control ("Split method"). */
    methodLabel: string;
    methods: readonly SplitEditorMethod<M>[];
    method: M;
    onMethodChange: (method: M) => void;
    /** One line under the method on what it does ("Everyone ticked pays the same."). */
    methodHelp?: ReactNode;
    /**
     * The visible title above the people list, with the count ("Who is in this split · 3 of 4");
     * it names the list.
     */
    participantsTitle: ReactNode;
    /** At most one quiet text action at the end of the people header (Clear selection). */
    participantsAction?: ReactNode;
    /** A polite announcement after a header action ("Selection cleared"); not shown. */
    participantsAnnouncement?: string;
    /** The people rows: `SplitEditorRow`. */
    children: ReactNode;
    className?: string;
}

/**
 * The split money editor (#1012, reworked by #469): the method as a segmented control with one
 * line of help, then one list of people, every row in the same columns (tick · person · money).
 * The progress line (`SplitProgress`) is not part of it: the caller pins it above the primary.
 */
const SplitEditor = <M extends string>({
    methodLabel,
    methods,
    method,
    onMethodChange,
    methodHelp,
    participantsTitle,
    participantsAction,
    participantsAnnouncement,
    children,
    className,
}: SplitEditorProps<M>) => {
    const participantsTitleId = useId();

    const onValueChange = (value: string) => {
        const next = methods.find(item => item.value === value);

        if (next) {
            onMethodChange(next.value);
        }
    };

    return (
        <div className={cx(styles.root, className)}>
            <div className={styles.method}>
                <SegmentedControl
                    // A single choice: a radio group (the Radix items are radios).
                    role="radiogroup"
                    aria-label={methodLabel}
                    items={methods.map(item => ({ value: item.value, label: item.label }))}
                    value={method}
                    onValueChange={onValueChange}
                    fill
                />
                {methodHelp !== undefined ? <p className={styles.help}>{methodHelp}</p> : null}
            </div>
            <ListSection data-split-people="">
                <SectionHeader
                    id={participantsTitleId}
                    title={participantsTitle}
                    action={participantsAction}
                />
                <List role="group" aria-labelledby={participantsTitleId} className={styles.list}>
                    {children}
                </List>
                <VisuallyHidden.Root aria-live="polite">
                    {participantsAnnouncement}
                </VisuallyHidden.Root>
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
    /** `amount` 112 (Amounts), `compact` 88 (Percent, Shares). */
    width: 'amount' | 'compact';
}

interface SplitEditorInclude {
    checked: boolean;
    onCheckedChange: (checked: boolean) => void;
    /** The checkbox name ("Include Alex in split"). */
    label: string;
}

interface SplitEditorRowProps {
    /** The 32 avatar, decorative (the name is the row title). */
    avatar: ReactNode;
    name: string;
    /**
     * The secondary line under the name: "You", "paid", and in Percent and Shares the computed
     * share ("You · paid · 48.00 USD").
     */
    description?: ReactNode;
    /** The money column without a field (Equally): the computed share, an `Amount`. */
    share?: ReactNode;
    /** The method's field in the money column (Amounts, Percent, Shares); none in Equally. */
    field?: SplitEditorField;
    /** The include checkbox; none for a person who cannot be left out (its column stays). */
    include?: SplitEditorInclude;
    /** The money column of a person left out ("Not in split"); replaces the share and the field. */
    excludedLabel: ReactNode;
}

/**
 * One person of the split: the tick (44 hit area) at the start, the 32 avatar, the name (two
 * lines, then an ellipsis) with its secondary line, and the money column at a fixed width, so the
 * values line up and a long name never runs under them. Without a field the whole row is the
 * checkbox's tap target (a `label` after the tick, stretched over the row). A person left out has
 * a grey name and "Not in split" in the money column.
 */
const SplitEditorRow = ({
    avatar,
    name,
    description,
    share,
    field,
    include,
    excludedLabel,
}: SplitEditorRowProps) => {
    const checkboxId = useId();
    const isExcluded = include !== undefined && !include.checked;
    const hasField = field !== undefined && !isExcluded;
    let money: ReactNode = share;

    if (isExcluded) {
        money = <span className={styles.excluded}>{excludedLabel}</span>;
    } else if (field) {
        money = (
            <TextField
                className={styles.field}
                inputClassName={styles.input}
                size="inline"
                label={field.label}
                isLabelHidden
                value={field.value}
                inputMode={field.inputMode}
                trailing={<span className={styles.unit}>{field.unit}</span>}
                onChange={(event: ChangeEvent<HTMLInputElement>) =>
                    field.onChange(event.target.value)
                }
            />
        );
    }

    // The row is the same element whether the person is in or out: swapping a `label` for a
    // `div` would remount the checkbox and drop its focus on a toggle (EXP-079).
    const isRowLabel = include !== undefined && !hasField;
    const body = (
        <>
            <span className={styles.avatar}>{avatar}</span>
            <span className={styles.main}>
                <span className={styles.name}>{name}</span>
                {description !== undefined && description !== null ? (
                    <span className={styles.description}>{description}</span>
                ) : null}
            </span>
            <span
                className={cx(
                    styles.money,
                    field?.width === 'compact' ? styles.moneyCompact : styles.moneyAmount,
                )}
            >
                {money}
            </span>
        </>
    );

    return (
        <div
            className={cx(
                styles.row,
                isExcluded && styles.rowExcluded,
                isRowLabel && styles.interactive,
            )}
        >
            <span className={styles.tick}>
                {include ? (
                    <RowCheckbox
                        id={checkboxId}
                        className={styles.include}
                        checked={include.checked}
                        onCheckedChange={include.onCheckedChange}
                        aria-label={include.label}
                    />
                ) : null}
            </span>
            {/* Without a field the rest of the row labels the tick: a tap anywhere toggles it. */}
            {isRowLabel ? (
                <label htmlFor={checkboxId} className={cx(styles.body, styles.bodyLabel)}>
                    {body}
                </label>
            ) : (
                <span className={styles.body}>{body}</span>
            )}
        </div>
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
 * In the Split sheet it sits in the `StickyActionBar` above Done (#469), so it is always in view.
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
