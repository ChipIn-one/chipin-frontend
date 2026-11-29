import { render, screen } from '@testing-library/react';
import { SearchIcon, TriangleAlertIcon } from 'lucide-react';
import { expect, test } from 'vitest';

import { ResultScreen } from './ResultScreen';

import styles from './ResultScreen.module.css';

const TITLE = 'Page not found';
const DESCRIPTION = 'This link may be old or mistyped.';
const GO_HOME = 'Go to Home';
const RELOAD = 'Reload';
const TRY_AGAIN = 'Try again';
const STILL_UNAVAILABLE = 'Still unavailable';

test('#1011 renders a decorative tile with a 40 px icon, an h1, one line and one action', () => {
    const { container } = render(
        <ResultScreen
            icon={SearchIcon}
            title={TITLE}
            description={DESCRIPTION}
            action={<button type="button">{GO_HOME}</button>}
        />,
    );

    const tile = container.querySelector('[data-result-tile]');
    expect(tile?.getAttribute('aria-hidden')).toBe('true');
    expect(tile?.getAttribute('data-result-tile')).toBe('neutral');
    expect(tile?.classList.contains(styles.danger ?? '')).toBe(false);
    expect(tile?.querySelector('svg')?.getAttribute('width')).toBe('40');
    expect(screen.getByRole('heading', { level: 1, name: TITLE })).toBeTruthy();
    expect(screen.getByText(DESCRIPTION).tagName).toBe('P');
    expect(screen.getAllByRole('button')).toHaveLength(1);
    // Tile, title, description, action: the order of the board.
    const root = container.firstElementChild;
    expect(Array.from(root?.children ?? []).map(child => child.tagName)).toEqual([
        'SPAN',
        'H1',
        'P',
        'DIV',
    ]);
});

test('#1011 the danger tone colours the tile only when something failed', () => {
    const { container } = render(
        <ResultScreen
            icon={TriangleAlertIcon}
            tone="danger"
            title="Something went wrong"
            description="Reload to try again. Your data is safe."
            action={<button type="button">{RELOAD}</button>}
        />,
    );

    const tile = container.querySelector('[data-result-tile]');
    expect(tile?.getAttribute('data-result-tile')).toBe('danger');
    expect(tile?.classList.contains(styles.danger ?? '')).toBe(true);
});

test('with a role it is labelled by its title and described by its line', () => {
    render(
        <ResultScreen
            icon={SearchIcon}
            as="main"
            role="alertdialog"
            fullHeight
            title={TITLE}
            description={DESCRIPTION}
            action={<button type="button">{GO_HOME}</button>}
            footer={<p role="status">{STILL_UNAVAILABLE}</p>}
        />,
    );

    const dialog = screen.getByRole('alertdialog', { name: TITLE });
    expect(dialog.tagName).toBe('MAIN');
    expect(dialog.getAttribute('aria-modal')).toBe('true');
    expect(dialog.classList.contains(styles.fullHeight ?? '')).toBe(true);
    expect(dialog.getAttribute('aria-describedby')).toBe(screen.getByText(DESCRIPTION).id);
    expect(screen.getByRole('status').textContent).toBe(STILL_UNAVAILABLE);
});

test('without a role it adds no labelling attributes', () => {
    const { container } = render(
        <ResultScreen
            icon={SearchIcon}
            title={TITLE}
            description={DESCRIPTION}
            action={<button type="button">{GO_HOME}</button>}
        />,
    );

    const root = container.firstElementChild;
    expect(root?.hasAttribute('role')).toBe(false);
    expect(root?.hasAttribute('aria-labelledby')).toBe(false);
});

test('a dialog renders its own title and description elements', () => {
    render(
        <ResultScreen
            icon={SearchIcon}
            title={TITLE}
            description={DESCRIPTION}
            action={<button type="button">{TRY_AGAIN}</button>}
            renderTitle={({ className, children }) => (
                <h2 className={className} data-custom-title>
                    {children}
                </h2>
            )}
            renderDescription={({ className, children }) => (
                <span className={className}>{children}</span>
            )}
        />,
    );

    const title = screen.getByRole('heading', { level: 2, name: TITLE });
    expect(title.hasAttribute('data-custom-title')).toBe(true);
    expect(title.className).toBe(styles.title);
    expect(screen.getByText(DESCRIPTION).tagName).toBe('SPAN');
});
