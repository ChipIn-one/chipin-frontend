import { type ReactNode, useId } from 'react';
import type { LucideIcon } from 'lucide-react';

import styles from './ResultScreen.module.css';

type ResultScreenTone = 'neutral' | 'danger';

interface ResultScreenTextProps {
    id: string;
    className?: string;
    children: string;
}

interface Props {
    icon: LucideIcon;
    /** `danger` only when something failed or expired (crash, expired invite). */
    tone?: ResultScreenTone;
    title: string;
    description: string;
    /** The one primary action: the DS `Button` `variant="primary"` `fullWidth` (#1035). */
    action: ReactNode;
    /** An optional live line under the action (a failed retry). */
    footer?: ReactNode;
    /** `main` for a page of its own; `div` inside a dialog or a layout that has its `main`. */
    as?: 'main' | 'div';
    role?: 'alert' | 'alertdialog';
    /** Fill the viewport height instead of the parent. */
    fullHeight?: boolean;
    /**
     * A dialog renders its own title and description elements (Radix `Dialog.Title`); it keeps the
     * dialog's own ids, so it may drop `id`.
     */
    renderTitle?: (props: ResultScreenTextProps) => ReactNode;
    renderDescription?: (props: ResultScreenTextProps) => ReactNode;
}

const RESULT_ICON_SIZE = 40;

/** The one full-page result (#1011): not found, expired invite, unavailable, crash, update. */
const ResultScreen = ({
    icon: Icon,
    tone = 'neutral',
    title,
    description,
    action,
    footer,
    as: Root = 'div',
    role,
    fullHeight = false,
    renderTitle,
    renderDescription,
}: Props) => {
    const titleId = useId();
    const descriptionId = useId();
    const titleProps = { id: titleId, className: styles.title, children: title };
    const descriptionProps = {
        id: descriptionId,
        className: styles.description,
        children: description,
    };
    const rootClassName = [styles.root, fullHeight ? styles.fullHeight : undefined]
        .filter(Boolean)
        .join(' ');
    const tileClassName = [styles.tile, tone === 'danger' ? styles.danger : undefined]
        .filter(Boolean)
        .join(' ');

    return (
        <Root
            className={rootClassName}
            role={role}
            aria-modal={role === 'alertdialog' ? true : undefined}
            aria-labelledby={role ? titleId : undefined}
            aria-describedby={role ? descriptionId : undefined}
            data-result-screen={tone}
        >
            <span className={tileClassName} aria-hidden="true" data-result-tile={tone}>
                <Icon size={RESULT_ICON_SIZE} />
            </span>
            {renderTitle ? renderTitle(titleProps) : <h1 {...titleProps} />}
            {renderDescription ? renderDescription(descriptionProps) : <p {...descriptionProps} />}
            <div className={styles.action}>{action}</div>
            {footer ? <div className={styles.footer}>{footer}</div> : null}
        </Root>
    );
};

export { ResultScreen };
export type { ResultScreenTextProps, ResultScreenTone };
