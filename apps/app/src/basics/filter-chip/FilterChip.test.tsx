// #1013: FilterChip (36 pill in a 44 hit): default, selected with aria-pressed, with count, focus
// and disabled.
import { createRef } from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, test, vi } from 'vitest';

import { FilterChip, FilterChipGroup } from './FilterChip';

import styles from './FilterChip.module.css';

const ALL = 'All';
const OWES_YOU = 'Owes you';

test('default: a native button, not pressed', () => {
    render(<FilterChip selected={false}>{ALL}</FilterChip>);

    const chip = screen.getByRole('button', { name: ALL });

    expect(chip.tagName).toBe('BUTTON');
    expect(chip.getAttribute('type')).toBe('button');
    expect(chip.getAttribute('aria-pressed')).toBe('false');
    expect(chip.className).toContain(styles.root);
});

test('selected: aria-pressed is true', () => {
    render(<FilterChip selected>{ALL}</FilterChip>);

    expect(screen.getByRole('button', { name: ALL, pressed: true })).toBeTruthy();
});

test('with count: the count follows the label in the text and the accessible name', () => {
    render(
        <FilterChip selected={false} count={3}>
            {OWES_YOU}
        </FilterChip>,
    );

    const chip = screen.getByRole('button', { name: 'Owes you 3' });

    expect(chip.querySelector(`.${styles.count}`)?.textContent).toBe('3');
});

test('a count of zero is still shown', () => {
    render(
        <FilterChip selected={false} count={0}>
            {OWES_YOU}
        </FilterChip>,
    );

    expect(screen.getByRole('button', { name: 'Owes you 0' })).toBeTruthy();
});

test('a click toggles through the caller, and focus reaches the chip from the keyboard', async () => {
    const onClick = vi.fn();
    const user = userEvent.setup();

    render(
        <FilterChip selected={false} onClick={onClick}>
            {ALL}
        </FilterChip>,
    );

    await user.tab();
    expect(document.activeElement).toBe(screen.getByRole('button', { name: ALL }));

    await user.keyboard('{Enter}');
    expect(onClick).toHaveBeenCalledTimes(1);
});

test('disabled: not clickable and announced as disabled', async () => {
    const onClick = vi.fn();
    const user = userEvent.setup();

    render(
        <FilterChip selected={false} disabled onClick={onClick}>
            {ALL}
        </FilterChip>,
    );

    const chip = screen.getByRole('button', { name: ALL });

    expect(chip).toHaveProperty('disabled', true);
    await user.click(chip);
    expect(onClick).not.toHaveBeenCalled();
});

test('forwards a ref to the button (focus return after Show all)', () => {
    const ref = createRef<HTMLButtonElement>();

    render(
        <FilterChip ref={ref} selected={false}>
            {ALL}
        </FilterChip>,
    );

    expect(ref.current).toBe(screen.getByRole('button', { name: ALL }));
});

test('the group names the chips as one set', () => {
    render(
        <FilterChipGroup label="Group filters">
            <FilterChip selected>{ALL}</FilterChip>
            <FilterChip selected={false}>{OWES_YOU}</FilterChip>
        </FilterChipGroup>,
    );

    const group = screen.getByRole('group', { name: 'Group filters' });

    expect(group.querySelectorAll('button')).toHaveLength(2);
});
