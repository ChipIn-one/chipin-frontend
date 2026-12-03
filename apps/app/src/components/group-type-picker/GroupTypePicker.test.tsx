// #1067: the group type chips: six single-select radio chips with icons in the fixed order, none
// picked at first (GRP-006), keyboard-operable, translated in EN and RU.
import { useState } from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, test, vi } from 'vitest';

import type { GroupType } from 'entities/groups';
import enGroup from 'i18n/locales/en/group.json';
import ruGroup from 'i18n/locales/ru/group.json';

import { defaultGroupCover } from './defaultGroupCover';
import { GroupTypePicker } from './GroupTypePicker';

import styles from './GroupTypePicker.module.css';

vi.mock('react-i18next', () => ({
    useTranslation: () => ({ t: (key: string) => key }),
}));

const LABEL = 'What is it for?';
const NAMES = [
    'types.trip',
    'types.flatmates',
    'types.couple',
    'types.event',
    'types.teams',
    'types.other',
];

const Controlled = ({
    initial,
    onValueChange,
}: {
    initial?: GroupType;
    onValueChange?: (type: GroupType) => void;
}) => {
    const [value, setValue] = useState<GroupType | undefined>(initial);

    return (
        <GroupTypePicker
            label={LABEL}
            value={value}
            onValueChange={type => {
                setValue(type);
                onValueChange?.(type);
            }}
        />
    );
};

test('GRP-006 a radio group named by its visible label, six chips with icons in order, none picked', () => {
    render(<Controlled />);

    const group = screen.getByRole('radiogroup', { name: LABEL });
    const chips = screen.getAllByRole('radio');

    expect(group).toBeTruthy();
    expect(chips.map(chip => chip.textContent)).toEqual(NAMES);
    expect(chips.every(chip => chip.getAttribute('aria-checked') === 'false')).toBe(true);
    expect(chips.every(chip => chip.classList.contains(String(styles.chip)))).toBe(true);
    // Each chip carries its decorative icon before the label.
    expect(chips.every(chip => chip.querySelector('svg[aria-hidden="true"]') !== null)).toBe(true);
});

test('GRP-006 a click picks one type; another click moves the pick; the picked chip stays picked', async () => {
    const onValueChange = vi.fn();
    const user = userEvent.setup();
    render(<Controlled onValueChange={onValueChange} />);

    await user.click(screen.getByRole('radio', { name: 'types.couple' }));
    expect(screen.getByRole('radio', { name: 'types.couple', checked: true })).toBeTruthy();

    await user.click(screen.getByRole('radio', { name: 'types.event' }));
    expect(screen.getAllByRole('radio', { checked: true })).toHaveLength(1);
    expect(screen.getByRole('radio', { name: 'types.event', checked: true })).toBeTruthy();

    await user.click(screen.getByRole('radio', { name: 'types.event' }));
    expect(screen.getByRole('radio', { name: 'types.event', checked: true })).toBeTruthy();
    expect(onValueChange.mock.calls).toEqual([['COUPLE'], ['EVENT']]);
});

test('GRP-025 keyboard: Tab enters on the picked chip, arrows move, Space picks', async () => {
    const onValueChange = vi.fn();
    const user = userEvent.setup();
    render(<Controlled initial="TRIP" onValueChange={onValueChange} />);

    await user.tab();
    expect(document.activeElement).toBe(screen.getByRole('radio', { name: 'types.trip' }));

    await user.keyboard('{ArrowRight}');
    expect(document.activeElement).toBe(screen.getByRole('radio', { name: 'types.flatmates' }));

    await user.keyboard(' ');
    expect(onValueChange).toHaveBeenCalledWith('FLATMATES');
    expect(screen.getByRole('radio', { name: 'types.flatmates', checked: true })).toBeTruthy();
});

test('disabled: no chip can be picked', async () => {
    const onValueChange = vi.fn();
    const user = userEvent.setup();
    render(
        <GroupTypePicker label={LABEL} value={undefined} disabled onValueChange={onValueChange} />,
    );

    await user.click(screen.getByRole('radio', { name: 'types.trip' }));
    expect(onValueChange).not.toHaveBeenCalled();
});

test('GRP-006 no default cover art yet (#1060 plugs the six covers in)', () => {
    expect(defaultGroupCover('TRIP')).toBeUndefined();
    expect(defaultGroupCover('OTHER')).toBeUndefined();
});

test('#1067 EN and RU copy: the label, the six names and the name hints', () => {
    expect(enGroup.modal.type.label).toBe("What's it for?");
    expect(ruGroup.modal.type.label).toBe('Для чего группа?');
    expect(Object.values(enGroup.types)).toEqual([
        'Trip',
        'Flatmates',
        'Couple',
        'Event',
        'Teams',
        'Other',
    ]);
    expect(Object.values(ruGroup.types)).toEqual([
        'Поездка',
        'Соседи',
        'Пара',
        'Событие',
        'Команда',
        'Другое',
    ]);
    expect(enGroup.modal.type.hints.trip).toBe('e.g. Lisbon trip');
    expect(ruGroup.modal.type.hints.trip).toBe('например, Поездка в Лиссабон');
    expect(ruGroup.modal.type.hints.couple).toBe('например, Аня и Саша');
    expect(ruGroup.modal.type.hints.other).toBe('Название группы');
});
