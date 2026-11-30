import { Separator } from '@radix-ui/themes';
import type { ReactNode } from 'react';

import styles from './OverlayFooter.module.css';

interface Props {
    cancelAction: ReactNode;
    primaryAction: ReactNode;
}

const OverlayFooter = ({ cancelAction, primaryAction }: Props) => {
    return (
        // In a full-height sheet a toast sits 16 above this footer, not over it (#1011).
        <div className={styles.root} data-toast-anchor="">
            <Separator className={styles.separator} orientation="horizontal" size="4" />
            <div className={styles.footer}>
                {cancelAction}
                {primaryAction}
            </div>
        </div>
    );
};

export { OverlayFooter };
