// #1013: AvatarStack replaces UsersRow; the "+N" counter stays translated with plural forms
// (#946), now in the one name of the stack.
import { act, render, screen } from '@testing-library/react';
import { afterEach, expect, test } from 'vitest';

import { i18n } from 'i18n';

import { AvatarStack, type AvatarStackPerson } from './AvatarStack';

const NAMES = ['Alex', 'Sam', 'Jordan', 'Riley', 'Kim', 'Lee', 'Max', 'Ann', 'Bo', 'Cy'];

const peopleOf = (count: number): AvatarStackPerson[] =>
    NAMES.slice(0, count).map((displayName, index) => ({
        id: `user-${index}`,
        displayName,
        picture: null,
    }));

afterEach(() => i18n.changeLanguage('en'));

test('names the stack by every member when all fit, with no counter', () => {
    render(<AvatarStack people={peopleOf(4)} max={4} />);

    const stack = screen.getByRole('img', { name: 'Alex, Sam, Jordan, Riley' });

    expect(stack.textContent).toBe('ALSAJORI');
    expect(stack.textContent).not.toContain('+');
});

test('shows at most three by default, then "+N", named with the hidden count', () => {
    render(<AvatarStack people={peopleOf(4)} />);

    const stack = screen.getByRole('img', { name: 'Alex, Sam, Jordan and 1 more' });

    expect(stack.textContent).toBe('ALSAJO+1');
    expect(stack.dataset.size).toBe('24');
});

test('the avatars inside are decorative: the stack is the only image', () => {
    render(<AvatarStack people={peopleOf(7)} max={5} size={32} />);

    expect(screen.getAllByRole('img')).toHaveLength(1);
    expect(screen.getByRole('img').textContent?.endsWith('+2')).toBe(true);
});

test('uses the Russian plural forms', async () => {
    await act(() => i18n.changeLanguage('ru'));

    const { rerender } = render(<AvatarStack people={peopleOf(4)} />);

    expect(screen.getByRole('img', { name: 'Alex, Sam, Jordan и ещё 1' })).toBeTruthy();

    rerender(<AvatarStack people={peopleOf(10)} />);
    expect(screen.getByRole('img', { name: 'Alex, Sam, Jordan и ещё 7' })).toBeTruthy();
});

test('renders nothing without people', () => {
    const { container } = render(<AvatarStack people={[]} />);

    expect(container.firstChild).toBeNull();
});
