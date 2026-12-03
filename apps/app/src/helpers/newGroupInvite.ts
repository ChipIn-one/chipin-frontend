/**
 * #1180 (Q1 A): Create group opens the new group with the InviteSheet on top. The form navigates
 * with this router state; the group page reads it once and drops it (replace), so Back and reload
 * never reopen the sheet. Router state only: nothing is stored.
 */
const NEW_GROUP_NAV_STATE = { isNewGroup: true } as const;

const isNewGroupNavState = (state: unknown): boolean =>
    typeof state === 'object' &&
    state !== null &&
    'isNewGroup' in state &&
    state.isNewGroup === true;

export { isNewGroupNavState, NEW_GROUP_NAV_STATE };
