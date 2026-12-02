/** The three Get started steps (#1180): Create a group, Invite people, Add the first expense. */
type GetStartedStep = 1 | 2 | 3;

/** How many steps are done; the next one is the current step. */
type GetStartedProgress = 0 | 1 | 2;

const GET_STARTED_STEP_COUNT = 3;

interface GetStartedFacts {
    /** The user has a group (Home: any group; inside a group: always). */
    hasGroup: boolean;
    /** Members of the group (the user included); ignored without a group. */
    memberCount?: number;
    /** The group has an expense (or any ledger history). */
    hasExpenses?: boolean;
}

/**
 * The Get started progress from data the app already has (#1180): no group 0 of 3; a group with
 * one member 1 of 3; two or more members and no expense 2 of 3; any expense hides the guide
 * (`null`). No flag and no storage: the guide follows the groups, members and expenses.
 */
const getStartedProgress = ({
    hasGroup,
    memberCount = 0,
    hasExpenses = false,
}: GetStartedFacts): GetStartedProgress | null => {
    if (!hasGroup) {
        return 0;
    }
    if (hasExpenses) {
        return null;
    }

    return memberCount < 2 ? 1 : 2;
};

export {
    GET_STARTED_STEP_COUNT,
    type GetStartedFacts,
    type GetStartedProgress,
    getStartedProgress,
    type GetStartedStep,
};
