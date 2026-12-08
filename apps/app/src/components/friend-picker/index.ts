// Public entry of components/friend-picker: the shared friend picker of New group (#1101) and Add
// people (#363), and its selection limits.
export {
    eligibleFriends,
    FREQUENT_GRID_SIZE,
    FRIEND_PICK_LIMIT,
    friendShortName,
    joinFriendNames,
    SEARCH_THRESHOLD,
} from './frequentFriends';
export { FriendPicker, type FriendPickerProps } from './FriendPicker';
