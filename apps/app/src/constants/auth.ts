/**
 * Sign-in with an emailed code (#710, blocked by ChipIn-one/chipin-backend#286). While false the
 * sign-in offers no email row at all (absent, not disabled) and, in an in-app browser (AUTH-078),
 * "Open in browser" or "Copy link" is the main action. Turning it on, once #710 ships, adds
 * "Continue with email" under Google and makes it the main action in an in-app browser, without a
 * redesign (#1068).
 */
export const EMAIL_SIGN_IN_ENABLED = false;
