// The phone slider of the home page situations (#1048, KB SITE-012). Below 640 px the list is one
// horizontal CSS scroll-snap row; it scrolls by touch and, being focusable, by the arrow keys, also
// without JavaScript. This script adds the previous and next buttons (rendered `hidden`), the dots
// and a polite "2 of 4" status. Under `prefers-reduced-motion` the buttons jump without smooth
// scrolling.

const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)';

/** The slide whose start is nearest the scroll position (`starts` from the first slide's start). */
const nearestSlide = (scrollLeft: number, starts: readonly number[]): number =>
    starts.reduce(
        (best, start, index) =>
            Math.abs(start - scrollLeft) < Math.abs((starts[best] ?? 0) - scrollLeft)
                ? index
                : best,
        0,
    );

/** The slide `delta` steps away, kept within the list. */
const stepSlide = (current: number, delta: number, count: number): number =>
    Math.min(Math.max(current + delta, 0), Math.max(count - 1, 0));

/** The status text: `{{current}} of {{total}}` with the 1-based slide number. */
const positionText = (template: string, index: number, total: number): string =>
    template.replace('{{current}}', String(index + 1)).replace('{{total}}', String(total));

/** Smooth scrolling unless the visitor asked for reduced motion. */
const scrollBehavior = (reducedMotion: boolean): ScrollBehavior =>
    reducedMotion ? 'auto' : 'smooth';

/** The `aria-disabled` values of the buttons: previous at the first slide, next at the last. */
const buttonStates = (index: number, count: number): { prev: boolean; next: boolean } => ({
    prev: index <= 0,
    next: index >= count - 1,
});

const initPainSlider = (root: HTMLElement): void => {
    const list = root.querySelector<HTMLElement>('[data-slider-list]');
    const controls = root.querySelector<HTMLElement>('[data-slider-controls]');
    const prev = root.querySelector<HTMLButtonElement>('[data-slider-prev]');
    const next = root.querySelector<HTMLButtonElement>('[data-slider-next]');
    const status = root.querySelector<HTMLElement>('[data-slider-status]');
    const dots = Array.from(root.querySelectorAll<HTMLElement>('[data-slider-dot]'));

    if (!list || !controls || !prev || !next || !status) {
        return;
    }
    const slides = Array.from(list.children).filter(
        (child): child is HTMLElement => child instanceof HTMLElement,
    );

    if (slides.length < 2) {
        return;
    }
    const template = status.dataset.template ?? '';
    const reducedMotion = window.matchMedia(REDUCED_MOTION_QUERY);
    const starts = () => {
        const first = slides[0]?.offsetLeft ?? 0;

        return slides.map(slide => slide.offsetLeft - first);
    };
    let current = 0;
    let frame = 0;

    const show = (index: number) => {
        current = index;
        dots.forEach((dot, position) => dot.classList.toggle('on', position === index));
        // `aria-disabled`, not `disabled`: the pressed button keeps focus at either end.
        const disabled = buttonStates(index, slides.length);

        prev.setAttribute('aria-disabled', String(disabled.prev));
        next.setAttribute('aria-disabled', String(disabled.next));
        const text = positionText(template, index, slides.length);

        if (status.textContent !== text) {
            status.textContent = text;
        }
    };

    const go = (delta: number) => {
        const target = stepSlide(current, delta, slides.length);

        list.scrollTo({
            left: starts()[target] ?? 0,
            behavior: scrollBehavior(reducedMotion.matches),
        });
    };

    prev.addEventListener('click', () => go(-1));
    next.addEventListener('click', () => go(1));
    list.addEventListener(
        'scroll',
        () => {
            window.cancelAnimationFrame(frame);
            frame = window.requestAnimationFrame(() =>
                show(nearestSlide(list.scrollLeft, starts())),
            );
        },
        { passive: true },
    );
    show(nearestSlide(list.scrollLeft, starts()));
    controls.hidden = false;
};

export { buttonStates, initPainSlider, nearestSlide, positionText, scrollBehavior, stepSlide };
