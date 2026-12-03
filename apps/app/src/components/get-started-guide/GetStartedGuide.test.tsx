import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, test, vi } from 'vitest';

import { i18n } from 'i18n';

import { GetStartedGuide } from './GetStartedGuide';

beforeEach(() => i18n.changeLanguage('en'));

const FOOTER = 'Just you and one friend?';

const steps = () => within(screen.getByRole('list')).getAllByRole('listitem');

describe('#1180 Get started guide', () => {
    test('0 of 3: an ordered list, step 1 current, the markers hidden, each state read as text', () => {
        const { container } = render(<GetStartedGuide progress={0} />);

        const guide = screen.getByRole('region', { name: 'Get started' });
        expect(within(guide).getByRole('heading', { level: 2, name: 'Get started' })).toBeTruthy();
        expect(within(guide).getByText('0 of 3')).toBeTruthy();
        expect(guide.querySelector('ol')).not.toBeNull();
        expect(steps().map(step => step.dataset.state)).toEqual([
            'current',
            'upcoming',
            'upcoming',
        ]);
        expect(steps()[0]?.getAttribute('aria-current')).toBe('step');
        expect(steps()[1]?.hasAttribute('aria-current')).toBe(false);
        expect(steps()[0]?.textContent).toContain('Create a group');
        expect(steps()[0]?.textContent).toContain('For a trip, a flat or an event');
        expect(steps()[0]?.textContent).toContain('Current step');
        expect(steps()[1]?.textContent).toContain('Not started yet');
        container.querySelectorAll('li > span:first-child').forEach(rail => {
            expect(rail.getAttribute('aria-hidden')).toBe('true');
        });
        // No action given: no step is a button; nothing takes the focus.
        expect(screen.queryByRole('button')).toBeNull();
        expect(document.activeElement).toBe(document.body);
    });

    test('1 of 3 and 2 of 3: done steps have a check and read Done; the status lines show', () => {
        const { rerender } = render(
            <GetStartedGuide
                progress={1}
                statuses={{ 2: 'Link shared, waiting for someone to join' }}
            />,
        );

        expect(screen.getByText('1 of 3')).toBeTruthy();
        expect(steps().map(step => step.dataset.state)).toEqual(['done', 'current', 'upcoming']);
        expect(steps()[0]?.textContent).toContain('Done');
        expect(steps()[0]?.querySelector('svg')).not.toBeNull();
        expect(steps()[1]?.textContent).toContain('Link shared, waiting for someone to join');

        rerender(<GetStartedGuide progress={2} statuses={{ 2: 'Sam joined' }} />);
        expect(screen.getByText('2 of 3')).toBeTruthy();
        expect(steps().map(step => step.dataset.state)).toEqual(['done', 'done', 'current']);
        expect(steps()[1]?.textContent).toContain('Sam joined');
    });

    test('the current step is a button when it has an action; other steps are not', async () => {
        const user = userEvent.setup();
        const onCurrentStep = vi.fn();
        render(<GetStartedGuide progress={2} onCurrentStep={onCurrentStep} />);

        const buttons = screen.getAllByRole('button');
        expect(buttons).toHaveLength(1);
        expect(buttons[0]?.textContent).toContain('Add the first expense');

        await user.click(getButton(buttons));
        expect(onCurrentStep).toHaveBeenCalledOnce();
    });

    test('a footer row sits inside the card', () => {
        render(<GetStartedGuide progress={0} footer={<span>{FOOTER}</span>} />);

        expect(
            within(screen.getByRole('region', { name: 'Get started' })).getByText(FOOTER),
        ).toBeTruthy();
    });

    test('Russian copy', async () => {
        await i18n.changeLanguage('ru');
        render(<GetStartedGuide progress={1} />);

        expect(screen.getByRole('region', { name: 'С чего начать' })).toBeTruthy();
        expect(screen.getByText('1 из 3')).toBeTruthy();
        expect(steps()[1]?.textContent).toContain('Пригласите людей');
    });
});

const getButton = (buttons: HTMLElement[]): HTMLElement => {
    const [button] = buttons;
    if (!button) {
        throw new Error('no button');
    }
    return button;
};
