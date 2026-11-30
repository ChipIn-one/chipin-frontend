import { type ComponentPropsWithRef, type ReactNode, useId } from 'react';
import { CheckIcon } from 'lucide-react';
import { Link } from 'react-router-dom';

import { cx } from 'helpers/cx';

import { ListRowContext, type ListRowContextValue } from './rowContext';

import styles from './ListRow.module.css';

interface ListRowContentProps {
    /** Avatar (40, or 32 in a one-line row), icon tile or nothing. */
    leading?: ReactNode;
    /** Primary text; names a trailing control (`aria-labelledby`). */
    title: ReactNode;
    /** Badges right after the title ("Owner", "You"). */
    titleAddon?: ReactNode;
    /** `medium` for names and items, `regular` for settings and pickers. */
    titleWeight?: 'medium' | 'regular';
    /** Lets a long title wrap instead of truncating (a sentence such as "Sam owes you"). */
    isTitleWrapped?: boolean;
    /** Secondary line under the title; describes a trailing control (`aria-describedby`). */
    description?: ReactNode;
    /** Amount, value + chevron, control, badge or button. A selected row without it shows a check. */
    trailing?: ReactNode;
    /** `single` is 48 (`--cp-row-height`), `double` is 64 (`--cp-row-height-2`): two lines or a 40 avatar. */
    height?: 'single' | 'double';
    isSelected?: boolean;
    isDisabled?: boolean;
    className?: string;
}

type OwnedProps = keyof ListRowContentProps | 'as' | 'children';

type DivRowProps = ListRowContentProps & { as?: 'div' } & Omit<
        ComponentPropsWithRef<'div'>,
        OwnedProps
    >;
type ButtonRowProps = ListRowContentProps & { as: 'button' } & Omit<
        ComponentPropsWithRef<'button'>,
        OwnedProps
    >;
type AnchorRowProps = ListRowContentProps & { as: 'a' } & Omit<
        ComponentPropsWithRef<'a'>,
        OwnedProps
    >;
type LinkRowProps = ListRowContentProps & { as: 'link' } & Omit<
        ComponentPropsWithRef<typeof Link>,
        OwnedProps
    >;
type LabelRowProps = ListRowContentProps & { as: 'label' } & Omit<
        ComponentPropsWithRef<'label'>,
        OwnedProps
    >;

/**
 * `div` (static), `button` (an action; also a Radix trigger), `a` (an external `href`), `link`
 * (a router `Link` with `to`) or `label` (a row around a `RowCheckbox`, `RowRadio` or `RowSwitch`).
 */
type ListRowProps = DivRowProps | ButtonRowProps | AnchorRowProps | LinkRowProps | LabelRowProps;

const splitProps = <P extends ListRowContentProps & { as?: string }>(props: P) => {
    const {
        as,
        leading,
        title,
        titleAddon,
        titleWeight,
        isTitleWrapped,
        description,
        trailing,
        height,
        isSelected,
        isDisabled,
        className,
        ...elementProps
    } = props;

    return {
        content: {
            as,
            leading,
            title,
            titleAddon,
            titleWeight,
            isTitleWrapped,
            description,
            trailing,
            height,
            isSelected,
            isDisabled,
            className,
        },
        elementProps,
    };
};

/** The selected row's trailing check, in accent text. */
const RowCheck = () => <CheckIcon className={styles.check} size={20} aria-hidden="true" />;

/**
 * One row of a grouped `List` (#1008): leading, title with an optional secondary line, trailing.
 * Hover only under `(hover: hover)`, pressed on `:active`, focus ring inset, selected on the
 * accent subtle fill. A `label` row makes the whole row the tap target of its trailing control.
 */
const ListRow = (props: ListRowProps) => {
    const titleId = useId();
    const descriptionId = useId();
    const { content } = splitProps(props);
    const { as = 'div', description, isDisabled = false, isSelected = false } = content;
    const hasDescription = description !== undefined && description !== null;

    const contextValue: ListRowContextValue = {
        titleId,
        descriptionId: hasDescription ? descriptionId : undefined,
        isDisabled,
    };

    const height = content.height ?? (hasDescription ? 'double' : 'single');
    const trailing = content.trailing ?? (isSelected ? <RowCheck /> : undefined);
    const className = cx(
        styles.row,
        height === 'double' && styles.double,
        as !== 'div' && styles.interactive,
        content.className,
    );
    const stateProps = {
        'data-selected': isSelected || undefined,
        'data-disabled': isDisabled || undefined,
    };

    const inner = (
        <ListRowContext.Provider value={contextValue}>
            {content.leading ? <span className={styles.leading}>{content.leading}</span> : null}
            {/* `div`s: the secondary line may hold block content (a balance summary). */}
            <div className={styles.main}>
                <span className={styles.titleRow}>
                    <span
                        id={titleId}
                        className={cx(
                            styles.title,
                            content.titleWeight === 'regular' && styles.titleRegular,
                            content.isTitleWrapped && styles.titleWrapped,
                        )}
                    >
                        {content.title}
                    </span>
                    {content.titleAddon}
                </span>
                {hasDescription ? (
                    <div id={descriptionId} className={styles.description}>
                        {description}
                    </div>
                ) : null}
            </div>
            {trailing ? <span className={styles.trailing}>{trailing}</span> : null}
        </ListRowContext.Provider>
    );

    // A disabled link stays in the document but leaves the tab order and is announced as disabled.
    const disabledLinkProps = isDisabled
        ? { 'aria-disabled': true, tabIndex: -1 }
        : { 'aria-disabled': undefined };

    if (props.as === 'button') {
        const { elementProps } = splitProps(props);

        return (
            <button
                type="button"
                {...elementProps}
                {...stateProps}
                // A Radix trigger passes `disabled` through `asChild`; keep it.
                disabled={isDisabled || elementProps.disabled}
                className={className}
            >
                {inner}
            </button>
        );
    }

    if (props.as === 'a') {
        const { elementProps } = splitProps(props);

        return (
            <a {...elementProps} {...stateProps} {...disabledLinkProps} className={className}>
                {inner}
            </a>
        );
    }

    if (props.as === 'link') {
        const { elementProps } = splitProps(props);

        return (
            <Link {...elementProps} {...stateProps} {...disabledLinkProps} className={className}>
                {inner}
            </Link>
        );
    }

    if (props.as === 'label') {
        const { elementProps } = splitProps(props);

        return (
            <label {...elementProps} {...stateProps} className={className}>
                {inner}
            </label>
        );
    }

    const { elementProps } = splitProps(props);

    return (
        <div {...elementProps} {...stateProps} className={className}>
            {inner}
        </div>
    );
};

export { ListRow, type ListRowContentProps, type ListRowProps, RowCheck };
