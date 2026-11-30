import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { PlusIcon } from 'lucide-react';
import { MemoryRouter } from 'react-router-dom';
import { Link } from 'react-router-dom';
import { expect, test, vi } from 'vitest';

import { Button, type ButtonVariant } from './Button';

const SAVE = 'Save';
const ADD_EXPENSE = 'Add expense';
const SAVING = 'Saving';
const VIEW_ALL = 'View all';
const OPEN = 'Open';

const VARIANTS: ButtonVariant[] = ['primary', 'secondary', 'tertiary', 'destructive', 'link'];

test.each(VARIANTS)('renders the %s variant as a native button of type button', variant => {
    render(<Button variant={variant}>{SAVE}</Button>);

    const button = screen.getByRole('button', { name: 'Save' });

    expect(button.tagName).toBe('BUTTON');
    expect(button.getAttribute('type')).toBe('button');
    expect(button.getAttribute('data-variant')).toBe(variant);
});

test('defaults to md and takes sm; the link variant has no size', () => {
    const { rerender } = render(<Button variant="primary">{SAVE}</Button>);
    expect(screen.getByRole('button').getAttribute('data-size')).toBe('md');

    rerender(
        <Button variant="secondary" size="sm">
            {SAVE}
        </Button>,
    );
    expect(screen.getByRole('button').getAttribute('data-size')).toBe('sm');

    rerender(
        <Button variant="link" size="sm">
            {SAVE}
        </Button>,
    );
    expect(screen.getByRole('button').hasAttribute('data-size')).toBe(false);
});

test('keeps a submit type and renders the leading icon before the label', () => {
    render(
        <Button variant="primary" type="submit" leadingIcon={<PlusIcon data-testid="icon" />}>
            {ADD_EXPENSE}
        </Button>,
    );

    const button = screen.getByRole('button', { name: 'Add expense' });

    expect(button.getAttribute('type')).toBe('submit');
    expect(button.firstElementChild?.contains(screen.getByTestId('icon'))).toBe(true);
});

test('disabled is a native disabled button that ignores clicks', async () => {
    const onClick = vi.fn();
    render(
        <Button variant="primary" disabled onClick={onClick}>
            {SAVE}
        </Button>,
    );

    const button = screen.getByRole('button', { name: 'Save' });
    await userEvent.click(button);

    expect(button.hasAttribute('disabled')).toBe(true);
    expect(onClick).not.toHaveBeenCalled();
});

test('loading is busy, keeps its label and focus, shows a spinner and ignores clicks', async () => {
    const onClick = vi.fn();
    render(
        <Button
            variant="primary"
            loading
            leadingIcon={<PlusIcon data-testid="icon" />}
            onClick={onClick}
        >
            {SAVING}
        </Button>,
    );

    const button = screen.getByRole('button', { name: 'Saving' });
    await userEvent.click(button);

    expect(button.getAttribute('aria-busy')).toBe('true');
    expect(button.getAttribute('aria-disabled')).toBe('true');
    // Still focusable: a native disabled would drop the focus mid-save.
    expect(button.hasAttribute('disabled')).toBe(false);
    expect(screen.queryByTestId('icon')).toBeNull();
    expect(button.querySelector('svg')).toBeTruthy();
    expect(onClick).not.toHaveBeenCalled();
});

test('a focused loading button ignores Enter and Space, and does not submit its form', async () => {
    const user = userEvent.setup();
    const onClick = vi.fn();
    const onSubmit = vi.fn((event: SubmitEvent) => event.preventDefault());
    render(
        <form aria-label="Expense" ref={form => form?.addEventListener('submit', onSubmit)}>
            <Button variant="primary" type="submit" loading onClick={onClick}>
                {SAVING}
            </Button>
        </form>,
    );

    const button = screen.getByRole('button', { name: SAVING });
    button.focus();
    expect(document.activeElement).toBe(button);

    await user.keyboard('{Enter}');
    await user.keyboard(' ');

    expect(onClick).not.toHaveBeenCalled();
    expect(onSubmit).not.toHaveBeenCalled();
});

test('the link variant has no loading state', async () => {
    const onClick = vi.fn();
    render(
        <Button variant="link" loading onClick={onClick}>
            {VIEW_ALL}
        </Button>,
    );

    const button = screen.getByRole('button', { name: 'View all' });
    await userEvent.click(button);

    expect(button.hasAttribute('aria-busy')).toBe(false);
    expect(onClick).toHaveBeenCalledOnce();
});

test('asChild renders a router link with the button look, without button attributes', () => {
    render(
        <MemoryRouter>
            <Button variant="link" asChild>
                <Link to="/activity">{VIEW_ALL}</Link>
            </Button>
        </MemoryRouter>,
    );

    const link = screen.getByRole('link', { name: 'View all' });

    expect(link.tagName).toBe('A');
    expect(link.getAttribute('href')).toBe('/activity');
    expect(link.getAttribute('data-variant')).toBe('link');
    expect(link.hasAttribute('type')).toBe(false);
});

test('a disabled asChild link is aria-disabled, out of the tab order and does not navigate', async () => {
    const onClick = vi.fn();
    render(
        <MemoryRouter>
            <Button variant="secondary" asChild disabled onClick={onClick}>
                <Link to="/activity">{OPEN}</Link>
            </Button>
        </MemoryRouter>,
    );

    const link = screen.getByRole('link', { name: 'Open' });
    await userEvent.click(link);

    expect(link.getAttribute('aria-disabled')).toBe('true');
    expect(link.getAttribute('tabindex')).toBe('-1');
    expect(onClick).not.toHaveBeenCalled();
});

test('loading wins over disabled: no native disabled, focusable, busy and ignores clicks', async () => {
    const onClick = vi.fn();
    render(
        <Button variant="primary" loading disabled onClick={onClick}>
            {SAVING}
        </Button>,
    );

    const button = screen.getByRole('button', { name: 'Saving' });
    await userEvent.click(button);

    expect(button.hasAttribute('disabled')).toBe(false);
    expect(button.getAttribute('aria-busy')).toBe('true');
    expect(button.getAttribute('aria-disabled')).toBe('true');
    expect(onClick).not.toHaveBeenCalled();

    button.focus();
    expect(document.activeElement).toBe(button);
});

test('passes a caller aria-disabled through when not loading', () => {
    render(
        <Button variant="secondary" aria-disabled="true">
            {SAVE}
        </Button>,
    );

    expect(screen.getByRole('button', { name: 'Save' }).getAttribute('aria-disabled')).toBe('true');
});
