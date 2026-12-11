import { Theme } from '@radix-ui/themes';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { expect, test, vi } from 'vitest';

import { Tooltip } from './Tooltip';

const ICON = 'copy';

// The root Theme provides the Tooltip provider, as in the app.
const renderInTheme = (node: ReactNode) => render(<Theme>{node}</Theme>);

test('shows on keyboard focus and keeps the button its own name, read once', async () => {
    const user = userEvent.setup();
    renderInTheme(
        <Tooltip content="Copy invite link">
            <button type="button" aria-label="Copy invite link">
                {ICON}
            </button>
        </Tooltip>,
    );

    expect(screen.queryByRole('tooltip', { hidden: true })).toBeNull();
    await user.tab();

    // The text repeats the name: visual only, not a description read after it.
    expect(screen.getByRole('tooltip', { hidden: true }).textContent).toBe('Copy invite link');
    expect(screen.queryByRole('tooltip')).toBeNull();
    const button = screen.getByRole('button', { name: 'Copy invite link' });
    expect(button.getAttribute('aria-describedby')).toBeNull();
});

test('a touch press does not open it', async () => {
    // jsdom 31 matches `:focus-visible` on any focus (no input-modality heuristic); a browser
    // does not match it for a focus a touch press gives a button, so the test reports that.
    const matches = Element.prototype.matches;
    vi.spyOn(Element.prototype, 'matches').mockImplementation(function (
        this: Element,
        selectors: string,
    ) {
        return selectors === ':focus-visible' ? false : matches.call(this, selectors);
    });
    const user = userEvent.setup();
    renderInTheme(
        <Tooltip content="Copy invite link">
            <button type="button" aria-label="Copy invite link">
                {ICON}
            </button>
        </Tooltip>,
    );

    await user.pointer({
        keys: '[TouchA]',
        target: screen.getByRole('button', { name: 'Copy invite link' }),
    });

    expect(screen.queryByRole('tooltip', { hidden: true })).toBeNull();
});

test('DSH-033 a disabled tooltip never shows and does not close an open one', async () => {
    const user = userEvent.setup();
    renderInTheme(
        <>
            <Tooltip content="Copy invite link">
                <button type="button" aria-label="Copy invite link">
                    {ICON}
                </button>
            </Tooltip>
            <Tooltip content="Share" isDisabled>
                <button type="button" aria-label="Share">
                    {ICON}
                </button>
            </Tooltip>
        </>,
    );

    await user.tab();
    expect(screen.getByRole('tooltip', { hidden: true }).textContent).toBe('Copy invite link');

    await user.hover(screen.getByRole('button', { name: 'Share' }));

    // Radix's own open on the disabled trigger is skipped: no "another tooltip opened" event.
    expect(screen.getAllByRole('tooltip', { hidden: true }).map(tip => tip.textContent)).toEqual([
        'Copy invite link',
    ]);
});
