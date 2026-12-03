import { useId } from 'react';
import type { LucideIcon } from 'lucide-react';
import {
    BriefcaseIcon,
    HeartIcon,
    HouseIcon,
    PartyPopperIcon,
    PlaneIcon,
    ShapesIcon,
} from 'lucide-react';
import { ToggleGroup } from 'radix-ui';
import { useTranslation } from 'react-i18next';

import type { GroupType } from 'entities/groups';
import { GROUP_TYPES } from 'entities/groups';
import { cx } from 'helpers/cx';

import { GROUP_TYPE_KEYS } from './groupTypeKeys';

import styles from './GroupTypePicker.module.css';

const GROUP_TYPE_ICONS: Readonly<Record<GroupType, LucideIcon>> = {
    TRIP: PlaneIcon,
    FLATMATES: HouseIcon,
    COUPLE: HeartIcon,
    EVENT: PartyPopperIcon,
    TEAMS: BriefcaseIcon,
    OTHER: ShapesIcon,
};

interface GroupTypePickerProps {
    /** The visible, translated label above the chips; it also names the radio group. */
    label: string;
    /** The picked type; `undefined` shows no chip picked (New group starts so, GRP-006). */
    value: GroupType | undefined;
    onValueChange: (type: GroupType) => void;
    /** Helper text under the chips (board 2 d, Edit group), linked by `aria-describedby`. */
    hint?: string;
    disabled?: boolean;
    className?: string;
}

/**
 * The group type chips (#1067, boards 2 b, b2, d): six single-select chips with icons in the fixed
 * order (`GROUP_TYPES`), none picked until the person picks one. A radio group on Radix
 * ToggleGroup `single` (each chip a `radio` with `aria-checked`; Tab enters the group, the arrows
 * move between chips, Enter or Space picks); a picked chip stays picked when pressed again.
 */
const GroupTypePicker = ({
    label,
    value,
    onValueChange,
    hint,
    disabled = false,
    className,
}: GroupTypePickerProps) => {
    const { t } = useTranslation('group');
    const labelId = useId();
    const hintId = useId();
    const isHintShown = hint !== undefined && hint !== '';

    return (
        <div className={cx(styles.field, className)}>
            <span id={labelId} className={styles.label}>
                {label}
            </span>
            <ToggleGroup.Root
                type="single"
                role="radiogroup"
                aria-labelledby={labelId}
                aria-describedby={isHintShown ? hintId : undefined}
                className={styles.chips}
                value={value ?? ''}
                disabled={disabled}
                onValueChange={next => {
                    // Pressing the picked chip again sends '' in ToggleGroup: a radio keeps it.
                    const type = GROUP_TYPES.find(groupType => groupType === next);

                    if (type) {
                        onValueChange(type);
                    }
                }}
            >
                {GROUP_TYPES.map(type => {
                    const Icon = GROUP_TYPE_ICONS[type];

                    return (
                        <ToggleGroup.Item key={type} value={type} className={styles.chip}>
                            <Icon className={styles.icon} aria-hidden />
                            {t(`types.${GROUP_TYPE_KEYS[type]}`)}
                        </ToggleGroup.Item>
                    );
                })}
            </ToggleGroup.Root>
            {isHintShown && (
                <span id={hintId} className={styles.hint}>
                    {hint}
                </span>
            )}
        </div>
    );
};

export { GroupTypePicker, type GroupTypePickerProps };
