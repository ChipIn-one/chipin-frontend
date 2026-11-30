import type { ReactNode } from 'react';

import styles from './Combobox.module.css';

/** The lower-cased words of a search query; empty when the query is blank. */
const queryTokens = (query: string): string[] =>
    query.trim().toLowerCase().split(/\s+/).filter(Boolean);

/**
 * The text with every occurrence of a query word in a `<mark>` (bold, no fill: Comp-Inputs
 * "Combobox in a Sheet"). Without words, or when lower-casing changes the length (a few
 * non-Latin letters), the text is returned as it is.
 */
const highlightMatch = (text: string, tokens: readonly string[]): ReactNode => {
    const lower = text.toLowerCase();

    if (tokens.length === 0 || lower.length !== text.length) {
        return text;
    }

    const isMarked = Array.from({ length: text.length }, () => false);

    for (const token of tokens) {
        let from = lower.indexOf(token);

        while (from !== -1) {
            isMarked.fill(true, from, from + token.length);
            from = lower.indexOf(token, from + token.length);
        }
    }

    const parts: ReactNode[] = [];
    let start = 0;

    for (let index = 1; index <= text.length; index += 1) {
        if (index === text.length || isMarked[index] !== isMarked[start]) {
            const part = text.slice(start, index);
            parts.push(
                isMarked[start] ? (
                    <mark key={start} className={styles.mark}>
                        {part}
                    </mark>
                ) : (
                    part
                ),
            );
            start = index;
        }
    }

    return parts;
};

export { highlightMatch, queryTokens };
