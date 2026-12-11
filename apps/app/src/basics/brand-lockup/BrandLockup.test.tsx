// #1015: the wide brand lockup B: one image named after the project, the words hidden inside.
import { render, screen } from '@testing-library/react';
import { expect, test } from 'vitest';

import { PROJECT_NAME } from 'constants/chipin';

import { BrandLockup } from './BrandLockup';

import styles from './BrandLockup.module.css';

test('one image named after the project; mark, two-colour wordmark and tagline inside', () => {
    const { container } = render(<BrandLockup />);

    const lockup = screen.getByRole('img', { name: PROJECT_NAME });

    expect(lockup.querySelector('svg')?.getAttribute('aria-hidden')).toBe('true');
    expect(container.querySelectorAll(`.${styles.green}`)).toHaveLength(2);
    expect(container.querySelectorAll(`.${styles.gold}`)).toHaveLength(1);
    expect(container.querySelector(`.${styles.accent}`)?.textContent).toBe('In');
    expect(container.querySelector(`.${styles.tagline}`)?.textContent).toBe('win-win');
    expect(container.querySelector(`.${styles.words}`)?.getAttribute('aria-hidden')).toBe('true');
});

test('DSH-033 the mark alone keeps the one image named after the project, without the words', () => {
    const { container } = render(<BrandLockup isMarkOnly />);

    const mark = screen.getByRole('img', { name: PROJECT_NAME });

    expect(mark.className).toContain(styles.markOnly);
    expect(mark.querySelector('svg')).not.toBeNull();
    expect(container.querySelector(`.${styles.words}`)).toBeNull();
});
