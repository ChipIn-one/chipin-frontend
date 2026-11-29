// The language menus of the site chrome (#217): the header and footer buttons open a dropdown from
// 1024 px and the shared bottom sheet (a modal `<dialog>`) below. A dropdown closes on Escape (focus
// back to its button), when focus leaves it, on a press outside it (any element of the page, at any
// stack level) and when the layout switches; the sheet closes on Escape, its close button and its
// backdrop, and the browser returns focus to the button that opened it.

/** The layout from which a menu is a dropdown, not the sheet (the CSS uses the same width). */
const DROPDOWN_QUERY = '(min-width: 1024px)';

interface Menu {
    root: HTMLElement;
    button: HTMLButtonElement;
    popup: HTMLElement;
}

const findMenus = (doc: Document): Menu[] =>
    Array.from(doc.querySelectorAll<HTMLElement>('[data-lang-menu]')).flatMap(root => {
        const button = root.querySelector<HTMLButtonElement>('[data-lang-toggle]');
        const popup = root.querySelector<HTMLElement>('[data-lang-popup]');

        return button && popup ? [{ root, button, popup }] : [];
    });

/**
 * Whether a focus change has left an open dropdown: not while a press inside the menu is in
 * progress, and only when the focused element (the body when none) is outside the menu.
 */
const leavesMenu = <T>({
    pressing,
    root,
    focused,
}: {
    pressing: boolean;
    root: { contains: (node: T) => boolean };
    focused: T | null;
}): boolean => !pressing && !(focused !== null && root.contains(focused));

const initLanguageMenus = (doc: Document = document): void => {
    const sheet = doc.querySelector<HTMLDialogElement>('dialog[data-lang-sheet]');
    const menus = findMenus(doc);
    const dropdown = window.matchMedia(DROPDOWN_QUERY);
    let open: Menu | null = null;
    let sheetOpener: HTMLButtonElement | null = null;
    let pressing = false;

    // The press ends after its click (a click handler runs first).
    doc.addEventListener('pointerup', () => window.setTimeout(() => (pressing = false), 0), true);
    // A press can also end without a pointerup (a context menu, a drag, leaving the window).
    for (const type of ['pointercancel', 'contextmenu', 'dragend']) {
        doc.addEventListener(type, () => (pressing = false), true);
    }
    window.addEventListener('blur', () => (pressing = false));

    const closeDropdown = (restoreFocus: boolean) => {
        if (!open) {
            return;
        }
        const { button, popup } = open;

        open = null;
        popup.hidden = true;
        button.setAttribute('aria-expanded', 'false');
        if (restoreFocus) {
            button.focus();
        }
    };

    const openDropdown = (menu: Menu) => {
        closeDropdown(false);
        open = menu;
        menu.popup.hidden = false;
        menu.button.setAttribute('aria-expanded', 'true');
        menu.popup.querySelector<HTMLElement>('a[href]')?.focus();
    };

    const openSheet = (menu: Menu) => {
        if (!sheet || sheet.open) {
            return;
        }
        sheetOpener = menu.button;
        menu.button.setAttribute('aria-expanded', 'true');
        sheet.showModal();
        sheet.querySelector<HTMLElement>('a[href]')?.focus();
    };

    for (const menu of menus) {
        menu.button.addEventListener('click', () => {
            if (!dropdown.matches) {
                openSheet(menu);
            } else if (open === menu) {
                closeDropdown(false);
            } else {
                openDropdown(menu);
            }
        });
        // A press inside the menu (its button, the popup padding) is not a focus move out of it:
        // Safari and Firefox on macOS do not focus a clicked button, so focus goes to the body.
        menu.root.addEventListener('pointerdown', () => {
            pressing = true;
        });
        // Tabbing out of the dropdown closes it; focus stays where the visitor moved it. Checked
        // after the event, on the element that really has focus then.
        menu.root.addEventListener('focusout', () => {
            window.setTimeout(() => {
                if (
                    open === menu &&
                    leavesMenu({ pressing, root: menu.root, focused: doc.activeElement })
                ) {
                    closeDropdown(false);
                }
            }, 0);
        });
    }

    // Escape closes the open dropdown wherever focus is (a press on the popup padding leaves focus
    // on the body, outside the menu root).
    doc.addEventListener('keydown', event => {
        if (event.key === 'Escape' && open) {
            event.stopPropagation();
            closeDropdown(true);
        }
    });

    // A press anywhere outside the open dropdown closes it (a document listener, not an overlay, so
    // it works above every stacking context of the page).
    doc.addEventListener('pointerdown', event => {
        const target = event.target;

        if (open && !(target instanceof Node && open.root.contains(target))) {
            closeDropdown(false);
        }
    });

    dropdown.addEventListener('change', () => {
        closeDropdown(false);
        sheet?.close();
    });

    if (sheet) {
        sheet.querySelector('[data-lang-close]')?.addEventListener('click', () => sheet.close());
        // A click outside the sheet's box lands on the dialog element: it is a click on the backdrop.
        sheet.addEventListener('click', event => {
            const box = sheet.getBoundingClientRect();
            const outside =
                event.clientX < box.left ||
                event.clientX > box.right ||
                event.clientY < box.top ||
                event.clientY > box.bottom;

            if (event.target === sheet && outside) {
                sheet.close();
            }
        });
        sheet.addEventListener('close', () => {
            const opener = sheetOpener;

            sheetOpener = null;
            opener?.setAttribute('aria-expanded', 'false');
            // Browsers without dialog focus restoration.
            opener?.focus();
        });
    }
};

export { DROPDOWN_QUERY, initLanguageMenus, leavesMenu };
