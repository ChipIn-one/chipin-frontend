import { type ReactElement, useState } from 'react';
// The #763 welcome scene (3-cast) on drifting bars: docs/design-system/illustrations.md. Inline
// (svgr) so its `--cp-*` roles switch with the theme; `viewBox` 240 x 180.
import WelcomeArt from '@chipin/tokens/assets/illustrations/illus-cast-welcome.svg?react';
import { InfoIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { Button, IconButton } from 'basics/buttons';
import { Sheet, StickyActionBar } from 'basics/overlays';

import styles from './ExpenseHelpSheet.module.css';

/** p140-Form-Phone b: the picture at the top of the sheet, 248 x 186 on a phone. */
const HELP_SCENE_WIDTH = 248;
const HELP_SCENE_HEIGHT = 186;

interface Props {
    /**
     * The control that opens the sheet: the tip's "How it works" or an ⓘ icon button. It must
     * spread its props and `ref` (a Radix `Dialog.Trigger asChild`); the focus returns to it.
     */
    trigger: ReactElement;
}

/**
 * KB USR-118 (#140, p140-Form-Phone b): the "How it works" help sheet of the expense form, a
 * bottom sheet on phone and the 560 dialog from `sm`. One decorative picture at the top (hidden
 * from assistive technology, never next to an amount), then the three terms: Paid by, Split,
 * Balances; one primary closes it. It opens from the form tip (USR-117) and from the ⓘ of the Paid
 * by and Split sheets. It changes nothing in the form: closing returns the focus to its opener.
 */
const ExpenseHelpSheet = ({ trigger }: Props) => {
    const { t } = useTranslation('group');
    const [isOpen, setIsOpen] = useState(false);
    const terms = [
        { title: t('common:fields.paidBy'), text: t('expenses.modal.help.paidBy') },
        { title: t('expenses.modal.split.title'), text: t('expenses.modal.help.split') },
        { title: t('expenses.modal.help.balancesTitle'), text: t('expenses.modal.help.balances') },
    ];

    return (
        <Sheet
            open={isOpen}
            onOpenChange={setIsOpen}
            size="form-lg"
            title={t('expenses.modal.help.title')}
            trigger={trigger}
            footer={
                <StickyActionBar
                    primary={
                        <Button variant="primary" onClick={() => setIsOpen(false)}>
                            {t('expenses.modal.help.done')}
                        </Button>
                    }
                />
            }
        >
            <div className={styles.art}>
                <WelcomeArt
                    width={HELP_SCENE_WIDTH}
                    height={HELP_SCENE_HEIGHT}
                    aria-hidden="true"
                    focusable="false"
                    data-testid="expense-help-scene"
                />
            </div>
            <ol className={styles.terms}>
                {terms.map((term, index) => (
                    <li key={term.title} className={styles.term}>
                        <span className={styles.number} aria-hidden="true">
                            {index + 1}
                        </span>
                        <span className={styles.termText}>
                            <span className={styles.termTitle}>{term.title}</span>
                            <span className={styles.termBody}>{term.text}</span>
                        </span>
                    </li>
                ))}
            </ol>
        </Sheet>
    );
};

/**
 * KB USR-118: the ⓘ of the Paid by and Split sheets (their `headerAction`), which opens the help
 * sheet over them; closing it returns the focus to this button.
 */
const ExpenseHelpInfoButton = () => {
    const { t } = useTranslation('group');

    return (
        <ExpenseHelpSheet
            trigger={
                <IconButton variant="ghost" aria-label={t('expenses.modal.help.open')}>
                    <InfoIcon />
                </IconButton>
            }
        />
    );
};

export { ExpenseHelpInfoButton, ExpenseHelpSheet };
