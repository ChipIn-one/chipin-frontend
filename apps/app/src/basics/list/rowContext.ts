import { createContext, useContext } from 'react';

/** What a trailing control needs from its row: the ids that name and describe it. */
interface ListRowContextValue {
    titleId: string;
    descriptionId: string | undefined;
    isDisabled: boolean;
}

const ListRowContext = createContext<ListRowContextValue | null>(null);

const useListRowContext = () => useContext(ListRowContext);

export { ListRowContext, type ListRowContextValue, useListRowContext };
