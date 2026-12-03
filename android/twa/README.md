# ChipIn on Google Play (Trusted Web Activity)

The Play app is a Trusted Web Activity (TWA) that opens https://app.chipin.one full screen
(chipin-frontend#1177). The repo holds only the Bubblewrap config (`twa-manifest.json`), the build
script (`build.sh`), the pinned Bubblewrap CLI (`package.json` and `package-lock.json`) and the
workflow `.github/workflows/android-twa-build.yml`. The workflow generates the Android project
(Bubblewrap CLI 1.28.1, JDK 17, targetSdk 36) on each run. No signing key or password is ever
committed (`.gitignore` blocks `*.keystore`, `*.jks`, `*.p12`, `*.pfx` and `*.pem`).

The Play build has no purchase UI. Google Play's Payments policy would require Play Billing for
in-app purchases of digital goods; ChipIn records shared expenses and sells nothing in the app.

## Owner steps

1. **Play Console organization account.**
   - Check whether the company has a D-U-N-S number at
     [dnb.com](https://www.dnb.com/duns-number/lookup.html). If not, request one there. It is free
     and takes up to 30 days.
   - Register at [play.google.com/console](https://play.google.com/console/signup) as an
     **Organization**: US$25 one-time fee, the organization website and phone number, and the
     legal name and address exactly as D&B has them.
2. **Confirm the package ID** `one.chipin.app` (`packageId` in `twa-manifest.json`). It cannot be
   changed after the first upload. Tell the developer if it should differ.
3. **Generate the upload key** on your computer (JDK 17 `keytool`). Use a password of letters and
   digits only (`build.sh` rejects `"`, `$`, backtick and backslash). PKCS12 keeps one password,
   so the store and key passwords are the same.

   ```sh
   keytool -genkeypair -v -keystore chipin-upload.keystore -storetype PKCS12 \
     -alias upload -keyalg RSA -keysize 2048 -validity 10000
   ```

   Store a backup of `chipin-upload.keystore` and its password in the company password manager.
   If it is lost, Play support can reset the upload key, but it takes days.

4. **Create the GitHub environment** `play-release` (repo Settings › Environments › New
   environment) and protect it:
   - **Deployment branches and tags** › **Selected branches and tags** › add `master`. Then only
     a run from `master` gets the secrets. This rule is required: the workflow's own `master`
     check can be edited on any pushed branch, so only this rule really protects the key.
   - **Required reviewers**: add yourself (recommended). Each release run then waits for your
     approval before it can read the upload key.

   Add these environment secrets:

   | Secret                             | Value                                        |
   | ---------------------------------- | -------------------------------------------- |
   | `ANDROID_UPLOAD_KEYSTORE_BASE64`   | the keystore as base64 (command below)       |
   | `ANDROID_UPLOAD_KEYSTORE_PASSWORD` | the keystore password                        |
   | `ANDROID_UPLOAD_KEY_PASSWORD`      | the key password (the same value for PKCS12) |
   | `ANDROID_UPLOAD_KEY_ALIAS`         | optional, defaults to `upload`               |

   On macOS, copy the base64 to the clipboard and paste it as the secret value:

   ```sh
   base64 -i chipin-upload.keystore | pbcopy
   ```

5. **Run the workflow**: Actions › Android TWA build › Run workflow, branch `master`. Enter
   `version_name` (e.g. `1.0.0`) and `version_code` (an integer above 0, higher than every earlier
   upload; start at `1`). Download the `chipin-twa-<name>-<code>` artifact: `.aab` for Play and `.apk` for
   direct installs on a test device. Artifacts are kept 14 days. If a secret is missing, the run
   fails at its first step and names the secret.
6. **Create the app** in Play Console (Create app: name ChipIn, App, Free). Upload the `.aab` to
   **Internal testing** and accept **Play App Signing**. Google then holds the app signing key and
   your key becomes the upload key.
7. **Send the fingerprints**: Test and release › App integrity › App signing. Copy the
   **SHA-256** of the **App signing key certificate** and of the **Upload key certificate**. Send
   both to the developer or agent. A PR then adds this statement to both
   `apps/app/public/.well-known/assetlinks.json` and `apps/site/public/.well-known/assetlinks.json`
   (the repo test `scripts/assetlinks.test.mjs` rejects a wrong package or a malformed
   fingerprint):

   ```json
   {
       "relation": ["delegate_permission/common.handle_all_urls"],
       "target": {
           "namespace": "android_app",
           "package_name": "one.chipin.app",
           "sha256_cert_fingerprints": ["<APP SIGNING SHA-256>", "<UPLOAD SHA-256>"]
       }
   }
   ```

   After that PR reaches production, https://app.chipin.one/.well-known/assetlinks.json serves
   it.

8. **Verify on a device**: install from the internal testing link. The app must open without a
   browser URL bar. If a URL bar shows, the fingerprints or the served `assetlinks.json` do not
   match. Check them with the
   [Statement List Generator and Tester](https://developers.google.com/digital-asset-links/tools/generator).
9. **Store listing and policy forms** (Play Console › Grow users › Store presence, and Policy ›
   App content):
   - Store listing: short and full description, icon 512×512, feature graphic 1024×500, at least
     2 phone screenshots.
   - Privacy Policy URL: https://chipin.one/privacy
   - App access: login is required. Provide a test account (email and password) for reviewers.
   - Data safety (proposed; confirm against the privacy policy):
     - collected: name, email address, user IDs, app interactions, other user-generated content
       (groups, expenses, comments), other financial info (expense amounts and balances), crash
       logs and diagnostics;
     - not sold or shared with third parties for advertising;
     - encrypted in transit: yes;
     - users can request deletion: yes. The form asks for the **account deletion web URL**, so it
       cannot be completed until that URL exists (step 11).
   - Content rating questionnaire; target audience (proposed: 18 and over); ads: none.
10. **Testing tracks**: Internal testing first, then Closed testing, then Production. The rule of
    12 testers for 14 days before production applies only to personal developer accounts, not to
    an organization account.
11. **Blocker: account deletion.** Play requires account deletion both inside the app and through
    a web URL. That needs a separate design-first Issue. Until chipin-backend#334 ships real
    deletion, the support team deletes accounts by a manual procedure on request. The Data safety
    form (step 9) asks for the deletion web URL, and Play may require a completed Data safety form
    before a release reaches Closed testing, not only Production. So the deletion web URL may
    block Closed testing too: create it before the Closed testing step (step 10). Do not promote to
    Production before both the in-app path and the web URL exist.

## Release later versions

Run the workflow again with a higher `version_code`, upload the `.aab` to a testing track, then
promote it. A web deploy needs no new Play release: the TWA always loads the live site.

## Developer notes

- `build.sh` installs the CLI from `package-lock.json` with `npm ci --ignore-scripts` into a
  temporary folder (no package in the locked tree has an install script), then runs
  `bubblewrap update --skipVersionUpgrade` and `bubblewrap build`, with a config file passed by
  `--config` and stdin closed so the CLI never prompts. It checks that the generated
  `app/build.gradle` targets SDK 36 and has the requested `versionCode` and `versionName`, and
  verifies both signatures.
- To move to a newer Bubblewrap, change the exact version in `package.json` and `BUBBLEWRAP_VERSION`
  in `build.sh`, then run `npm install --package-lock-only --ignore-scripts` in `android/twa`.
  `android/twa` is not a root workspace; the root `package-lock.json` does not change.
- Pull requests that touch `android/twa/**` or the workflow run the `dry-run` job: the same build
  with a throwaway key, no environment and no secrets.
- `npm audit` on `android/twa/package-lock.json` reports advisories in `tar` and `extract-zip`
  (and moderate ones in `glob`, `minimatch`, `file-type`, `jimp`). The locked versions are the newest
  that Bubblewrap 1.28.1 allows. `tar` and `extract-zip` only unpack a JDK or SDK that Bubblewrap
  downloads itself, which `build.sh` prevents by passing `jdkPath` and `androidSdkPath` with
  `--config`. Do not run `npm audit fix --force`: it downgrades the CLI to 0.x and breaks the build.
  Upgrade by moving to a newer Bubblewrap release instead.
- Do not run Bubblewrap or Gradle in an agent session; CI builds the app.
