export const isInputCloseToLimit = (length: number, maxLength: number): boolean => {
    return length >= maxLength * 0.8;
};

export const getFilterFunction = (query: string) => {
    const queryLowerCase = query.trim().toLowerCase().split(/\s+/).filter(Boolean);

    if (queryLowerCase.length === 0) {
        return null;
    }

    return (entities: string[]) =>
        queryLowerCase.every(string =>
            entities.some(entity => entity.toLowerCase().includes(string)),
        );
};

/** Lower case, accents dropped (NFD minus combining marks), `ё` as `е`: "Café" → "cafe". */
export const normalizeSearchText = (text: string): string =>
    text.toLowerCase().replace(/ё/g, 'е').normalize('NFD').replace(/\p{M}/gu, '');

const searchWords = (text: string): string[] =>
    normalizeSearchText(text)
        .split(/[^\p{L}\p{N}]+/u)
        .filter(Boolean);

/** How keywords match a query: one keyword is exactly the query, or its words start with it. */
export type KeywordMatch = 'exact' | 'prefix';

/**
 * The keyword matcher (#1161, EXP-077): a keyword matches when every query word starts some word of
 * that same keyword ("capp" → "cappuccino"), never mid-word and never across keywords; case,
 * accents and `ё` are ignored. `'exact'` when some keyword has exactly the query's words ("uber" vs
 * "uber eats" is a `'prefix'`), `null` when none matches. The factory returns `null` when the query
 * has no words.
 */
export const getKeywordMatchFunction = (query: string) => {
    const queryWords = searchWords(query);

    if (queryWords.length === 0) {
        return null;
    }
    const queryText = queryWords.join(' ');

    return (keywords: readonly string[]): KeywordMatch | null => {
        let result: KeywordMatch | null = null;

        for (const keyword of keywords) {
            const words = searchWords(keyword);

            if (words.join(' ') === queryText) {
                return 'exact';
            }
            if (queryWords.every(queryWord => words.some(word => word.startsWith(queryWord)))) {
                result = 'prefix';
            }
        }

        return result;
    };
};
