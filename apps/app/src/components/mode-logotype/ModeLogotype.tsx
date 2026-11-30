import LogoMark from '@chipin/tokens/assets/logo.svg?react';
import { PROP_COLOR } from '@chipin/tokens/theme';
import { Badge, Flex, Text } from '@radix-ui/themes';
import { useTranslation } from 'react-i18next';

import styles from './ModeLogotype.module.css';

/** The wordmark of the lockup (#1037): "Chip" in the text colour, "In" in the mark green. */
const WORDMARK = { lead: 'Chip', accent: 'In' } as const;

/** The mark size in px: the site header draws logo.svg at the same 40 px (#1040). */
const MARK_SIZE = 40;

interface Props {
    isSoloMode: boolean;
    isModeBadgeVisible?: boolean;
}

/**
 * The horizontal lockup (#1037): the 40 px mark (the main master `logo.svg`, the same mark and
 * size as the site header, #1040) and the wordmark at every width, never the bare mark; the mode
 * badge carries the solo/group colour, the mark keeps its brand colours in both modes.
 */
const ModeLogotype = ({ isSoloMode, isModeBadgeVisible = true }: Props) => {
    const { t } = useTranslation('common');
    const activeColor = isSoloMode ? PROP_COLOR.solo : PROP_COLOR.accent;
    const modeBadgeKey = isSoloMode ? 'modes.solo' : 'modes.group';

    return (
        <Flex gap="2" align="center">
            <Flex gap="2" align="center" className={styles.lockup}>
                <LogoMark
                    className={styles.mark}
                    width={MARK_SIZE}
                    height={MARK_SIZE}
                    aria-hidden
                />
                <Text size="6" weight="bold" className={styles.wordmark}>
                    {WORDMARK.lead}
                    <span className={styles.accent}>{WORDMARK.accent}</span>
                </Text>
            </Flex>
            {isModeBadgeVisible && (
                <Badge size="1" variant="soft" color={activeColor}>
                    {t(modeBadgeKey)}
                </Badge>
            )}
        </Flex>
    );
};

export { ModeLogotype };
