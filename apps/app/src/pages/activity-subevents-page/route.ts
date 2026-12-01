import { validateUuidParam } from 'helpers/validateUuidParam';

export { ActivitySubeventsPage as Component } from './ActivitySubeventsPage';
export const loader = validateUuidParam('parentActivityId');
