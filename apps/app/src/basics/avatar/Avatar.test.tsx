// #1013: one Avatar (user circle, group rounded square; 24 / 32 / 40 / 64) with photo, initials on
// a seeded colour and a skeleton; the accessible name contract of #946 is kept.
import { AVATAR_COLORS } from '@chipin/tokens/theme';
import { render, screen } from '@testing-library/react';
import { afterEach, describe, expect, test, vi } from 'vitest';

import { Avatar } from './Avatar';
import { avatarColor, avatarInitials } from './avatarFallback';

// jsdom never loads images: this `Image` reports every photo as already loaded, so Radix renders
// the `<img>` instead of the initials.
class LoadedImage extends EventTarget {
    src = '';
    complete = true;
    naturalWidth = 1;
    referrerPolicy = '';
    crossOrigin: string | null = null;
}

afterEach(() => {
    vi.unstubAllGlobals();
});

describe('photo', () => {
    test('shows the photo inside the named root, with no second name', () => {
        vi.stubGlobal('Image', LoadedImage);

        const { container } = render(
            <Avatar name="Misha" src="https://example.com/misha.webp" seed="user-1" />,
        );

        const avatar = screen.getByRole('img', { name: 'Misha' });
        const photo = container.querySelector('img');

        expect(photo?.getAttribute('src')).toBe('https://example.com/misha.webp');
        expect(photo?.getAttribute('alt')).toBe('');
        expect(avatar.contains(photo)).toBe(true);
        expect(avatar.textContent).toBe('');
    });

    test('shows the initials while the photo has not loaded', () => {
        render(<Avatar name="Misha" src="https://example.com/misha.webp" />);

        expect(screen.getByRole('img', { name: 'Misha' }).textContent).toBe('MI');
    });
});

describe('initials', () => {
    test('two letters of one word, the first letters of two words', () => {
        expect(avatarInitials('Alex')).toBe('AL');
        expect(avatarInitials('lisbon trip 2026')).toBe('LT');
        expect(avatarInitials('  Sam  ')).toBe('SA');
        expect(avatarInitials('Я')).toBe('Я');
        expect(avatarInitials('😀 party')).toBe('😀P');
        expect(avatarInitials('')).toBe('');
    });

    test('a user without a photo shows the initials and is named by the full name', () => {
        render(<Avatar name="Misha Petrov" src={null} />);

        const avatar = screen.getByRole('img', { name: 'Misha Petrov' });

        expect(avatar.textContent).toBe('MP');
        expect(avatar.dataset.kind).toBe('user');
        expect(avatar.dataset.size).toBe('40');
    });

    test('a group is the group kind at the asked size', () => {
        render(<Avatar kind="group" name="Lisbon trip" size={64} />);

        const avatar = screen.getByRole('img', { name: 'Lisbon trip' });

        expect(avatar.dataset.kind).toBe('group');
        expect(avatar.dataset.size).toBe('64');
        expect(avatar.textContent).toBe('LT');
    });

    test('the photo upload preview size 128 is available off the list scale', () => {
        render(<Avatar name="Misha" size={128} />);

        expect(screen.getByRole('img', { name: 'Misha' }).dataset.size).toBe('128');
    });

    test('no name shows an icon and nothing is announced', () => {
        const { container } = render(<Avatar />);

        expect(screen.queryByRole('img')).toBeNull();
        expect(container.querySelector('svg')).toBeTruthy();
        expect(container.firstElementChild?.getAttribute('aria-hidden')).toBe('true');
    });
});

describe('seeded colour', () => {
    test('one seed always gets the same avatar colour role', () => {
        const colour = avatarColor('user-42');

        expect(AVATAR_COLORS).toContain(colour);
        expect(avatarColor('user-42')).toBe(colour);
    });

    test('the seeds spread over every avatar colour role', () => {
        const colours = new Set(
            Array.from({ length: 60 }, (_, index) => avatarColor(`user-${index}`)),
        );

        expect(colours).toEqual(new Set(AVATAR_COLORS));
    });

    test('the colour follows the id, not the name, and the name seeds it without an id', () => {
        const { rerender } = render(<Avatar name="Misha" seed="user-42" />);

        expect(screen.getByRole('img').dataset.color).toBe(avatarColor('user-42'));

        rerender(<Avatar name="Michael" seed="user-42" />);
        expect(screen.getByRole('img').dataset.color).toBe(avatarColor('user-42'));

        rerender(<Avatar name="Misha" />);
        expect(screen.getByRole('img').dataset.color).toBe(avatarColor('Misha'));
    });

    test('no seed and no name is the neutral pair', () => {
        expect(avatarColor('')).toBe('olive');
    });
});

describe('skeleton', () => {
    test('loading shows a hidden placeholder of the same shape and size', () => {
        const { container } = render(<Avatar name="Misha" kind="group" size={32} isLoading />);

        const placeholder = container.firstElementChild;

        expect(screen.queryByRole('img')).toBeNull();
        expect(placeholder?.getAttribute('aria-hidden')).toBe('true');
        expect(placeholder?.className).toContain('rt-Skeleton');
        expect(placeholder?.getAttribute('data-kind')).toBe('group');
        expect(placeholder?.getAttribute('data-size')).toBe('32');
        expect(placeholder?.textContent).toBe('');
    });
});

describe('accessible name', () => {
    test('a caller alt replaces the name', () => {
        render(<Avatar name="Misha" alt="Performed by Misha" />);

        expect(screen.getByRole('img', { name: 'Performed by Misha' })).toBeTruthy();
    });

    test('a decorative avatar is hidden from assistive technology', () => {
        const { container } = render(<Avatar name="Misha" decorative />);

        expect(screen.queryByRole('img')).toBeNull();
        expect(container.firstElementChild?.getAttribute('aria-hidden')).toBe('true');
        expect(container.firstElementChild?.textContent).toBe('MI');
    });
});
