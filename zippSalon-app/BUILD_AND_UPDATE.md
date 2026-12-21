# ZippSalon app: build and update guide

All commands run from THIS folder (the one with app.json), never from the backend folder.

    cd /run/media/mahi/ExtraStorage/inven8/ZippSalon-Consumer-App/zippSalon-app

## One-time setup (already done)
- Expo account `mahi_in`, EAS project `zippSalon-app` (id in app.json, extra.eas.projectId).
- `eas.json`: `preview` profile builds an APK, pins Node 22.13.0, auto-increments versionCode,
  uses channel `preview`, and sets the backend URL.
- `app.json`: Android package `com.zippsalon.app`, cleartext HTTP allowed (test builds only),
  `expo-updates` URL and `runtimeVersion` (follows the app version).
- Signing keystore: created and stored by EAS. Never delete it (see "Keystore").

## Log in (once per computer)
    npx eas-cli login
    npx eas-cli whoami          # should print mahi_in

## A. Make a new APK (needed for native changes)
Native changes = new native library, app.json change, icon, package name, version bump.

1. Check the backend URL in eas.json: `EXPO_PUBLIC_API_URL`. It must be your laptop's current
   Wi-Fi IP, e.g. `http://192.168.1.16:4000/api/v1`. Find the IP with `ip -4 addr`.
2. Build:

       npx eas-cli build -p android --profile preview

3. Wait about 10 to 20 minutes. EAS prints a link and QR code.
4. Download the APK from the build page (menu next to Install). Links expire after about
   2 weeks, so save the APK file yourself.
5. Send the APK to testers. They install it over the old app (no uninstall needed).

## B. Send a code update without a new APK (JavaScript changes only)
Screens, styles, logic, bug fixes. Testers get it automatically.

    npx eas-cli update --channel preview --message "what changed"

Testers open the app, it downloads in the background, and the change shows on the next launch
(they may need to open the app twice).

## Which one do I need?
| I changed...                                   | Do |
|------------------------------------------------|----|
| Screen code, styles, logic                     | B (update) |
| Backend IP in eas.json                         | A (new APK) |
| app.json, icon, package.json (new library)     | A (new APK) |
| App version number in app.json                 | A (new APK) |

## Checks before building
    npx expo-doctor             # expects: all checks passed
    npx eslint src              # optional

## Test checklist for each build
- Backend is running and listens on 0.0.0.0:4000; firewall allows port 4000.
- Phone and laptop are on the same Wi-Fi.
- Sign up, log in, search a salon, book, review.
- Check bottom buttons on a phone with 3-button navigation (they must not be hidden).

## Common problems
- Build fails at "Prebuild": you ran it from the wrong folder. cd to this folder.
- "Node is outdated": make sure eas.json still has `"node": "22.13.0"`.
- App crashes at launch in a release build: EXPO_PUBLIC_API_URL is empty or not http(s).
- "App not installed": the new APK has a lower versionCode or was signed with a different
  keystore. Keep `autoIncrement: true` and the same keystore, or uninstall the old app.
- Phone cannot reach the backend: IP changed, wrong Wi-Fi, or backend not on 0.0.0.0.
- Update does not appear: the build and the update must share the same channel (`preview`)
  and runtime version (app version in app.json).

## Keystore
EAS holds it. To download a backup: `npx eas-cli credentials` -> Android -> preview.
Keep the backup safe. If it is lost, testers must uninstall and reinstall.

## Icon
The AI-icon brief is in ICON_BRIEF.md. To replace
the icon, overwrite assets/icon.png (1024x1024, no transparency) and the three
assets/android-icon-*.png files, then make a new APK (A).
