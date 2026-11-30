import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { expect, test, vi } from 'vitest';

import { Card } from './Card';

import styles from './Card.module.css';

const TARGET_PAGE = 'Target page';
const STATIC_TEXT = 'Invite your group';
const LINK_TEXT = 'Invite link';
const BUTTON_TEXT = 'Open details';

test('a static card is a plain container, not a target', () => {
    render(<Card>{STATIC_TEXT}</Card>);

    const card = screen.getByText(STATIC_TEXT);

    expect(card.tagName).toBe('DIV');
    expect(screen.queryByRole('link')).toBeNull();
    expect(screen.queryByRole('button')).toBeNull();
});

test('a static card can be a named section', () => {
    render(
        <Card as="section" aria-label="Your balance">
            {STATIC_TEXT}
        </Card>,
    );

    expect(screen.getByRole('region', { name: 'Your balance' })).toBeTruthy();
});

test('a link card is one link to its target and keeps the caller click handler', () => {
    const onClick = vi.fn();

    render(
        <MemoryRouter initialEntries={['/start']}>
            <Routes>
                <Route
                    path="/start"
                    element={
                        <Card as="link" to="/target" aria-current="page" onClick={onClick}>
                            {LINK_TEXT}
                        </Card>
                    }
                />
                <Route path="/target" element={<p>{TARGET_PAGE}</p>} />
            </Routes>
        </MemoryRouter>,
    );

    const link = screen.getByRole('link', { name: LINK_TEXT });

    expect(link.getAttribute('href')).toBe('/target');
    expect(link.getAttribute('aria-current')).toBe('page');
    // The whole card is the target: no nested link or card element inside it.
    expect(link.querySelector('a, button')).toBeNull();

    fireEvent.click(link);

    expect(onClick).toHaveBeenCalledTimes(1);
    expect(screen.getByText(TARGET_PAGE)).toBeTruthy();
});

test('a button card is a native button reachable by keyboard', async () => {
    const user = userEvent.setup();
    const onClick = vi.fn();

    render(
        <Card as="button" onClick={onClick}>
            {BUTTON_TEXT}
        </Card>,
    );

    const button = screen.getByRole('button', { name: BUTTON_TEXT });

    expect(button.getAttribute('type')).toBe('button');

    await user.tab();
    expect(document.activeElement).toBe(button);

    await user.keyboard('{Enter}');
    await user.keyboard(' ');
    expect(onClick).toHaveBeenCalledTimes(2);
});

test('only a target card gets the interactive states; every card has the surface', () => {
    render(
        <MemoryRouter>
            <Card>{STATIC_TEXT}</Card>
            <Card as="link" to="/x">
                {LINK_TEXT}
            </Card>
            <Card as="button">{BUTTON_TEXT}</Card>
        </MemoryRouter>,
    );

    const staticCard = screen.getByText(STATIC_TEXT);

    expect(staticCard.classList.contains(styles.card ?? '')).toBe(true);
    expect(staticCard.classList.contains(styles.interactive ?? '')).toBe(false);
    [screen.getByRole('link'), screen.getByRole('button')].forEach(target => {
        expect(target.classList.contains(styles.card ?? '')).toBe(true);
        expect(target.classList.contains(styles.interactive ?? '')).toBe(true);
    });
});
