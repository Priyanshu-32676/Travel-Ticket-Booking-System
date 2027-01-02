# Android app

The app in `android/` opens the website in the browser engine of the phone, full screen and without an address bar (Trusted Web Activity). There is one code base: a change of the website is in the app at once.

## Why this and not Capacitor
| Needed | Trusted Web Activity | Capacitor (WebView) |
|---|---|---|
| Razorpay and jumping to UPI apps | Works as in Chrome | Needs a native plugin and its own tests |
| Notices | The existing web push, shown under the name of the app | Needs Firebase and new server code |
| Sign-in | The session of the browser, as on the website | Separate storage |
| Camera and files | The browser asks | Own permission and plugin |
| Position while the app is open | Passed on by the app (`locationdelegation`) | Plugin |
| Updates | With the website | New app for most changes |

## What works how
- **Links**: links to the website open in the app. A tap on a notice opens the page in the app.
- **Menu of the icon** (press and hold): find a ride, offer a ride, book a ticket, my trips. The build writes the file, because it has to name the package and the address.
- **Start**: the app opens `/?from=app`. Who is signed in goes on to their own first page. The bar with Home, Rides, My trips and Profile is there on the public pages too (class `in-app`, set in `src/main.jsx`).
- **Pull from the top**: loads a list again (`PullRefresh.jsx`). Pages with a form or a map are left out on purpose.
- **Back button**: goes back through the pages, then closes the app.
- **No internet**: the website's own offline page.
- **Payment**: Razorpay Checkout. A payment counts only after the server has checked it, so a closed app cannot make a false success.
- **Permissions**: internet, notices, position while in use. No background position, camera, storage, contacts, phone or advertising id. The build fails if one of these appears.
- **Update of the shell** (icon, name, Android version): raise `versionCode` and `versionName` in `brand.json`, make a signed bundle, upload it. Google Play installs it by itself.

## Build
GitHub, Actions, "Android app" runs for each change:
- `android-app`: `test-app.apk` to try on a phone, and an unsigned `.aab`
- `virtual-phone`: pictures from a virtual phone

The files are under "Artifacts" at the end of the run. The test app shows a small address bar, because it is not signed with the final key.
On a computer with Android Studio: `cd android && ./gradlew :app:assembleDebug`.

## Signing (owner, once)
1. Say yes to the `applicationId` in `brand.json`: `in.yaarido.app`, the domain read backwards. It can never be changed after the first upload to Google Play. Earlier test builds had the package `com.example...`. Nothing was ever published or signed with a final key, so no user is affected. Remove an old test app from your phone by hand.
2. On your own computer:
   ```bash
   keytool -genkeypair -v -keystore upload.jks -alias upload -keyalg RSA -keysize 4096 -validity 10000
   ```
   Keep `upload.jks` and the password in a password manager and in one more safe place. Never in the repository, never in a chat.
3. GitHub, Settings, Environments, new environment `play-store`, only for the branch `main` and with yourself as reviewer. Add the secrets `ANDROID_KEYSTORE_BASE64` (`base64 -w0 upload.jks`), `ANDROID_KEYSTORE_PASSWORD` and `ANDROID_KEY_ALIAS` (`upload`).
4. Actions, "Android app", Run workflow, tick "Make the signed bundle". Download `signed-bundle`.
5. Play Console, new app, accept Play App Signing, upload the bundle to Internal testing.
6. Play Console, "App signing": copy the SHA-256 fingerprint of the **app signing key**, and of the upload key too, into `android.certificates` of `brand.json`. Merge. `https://<domain>/.well-known/assetlinks.json` then holds them and the address bar disappears.

If the upload key is lost, Google can replace it. The app signing key is kept by Google.

## To test on real phones before publishing
Automatic checks and a virtual phone do not replace this. With two phones, one of them with Android 8 to 10:
sign-in and staying signed in, a real UPI app from the payment window and the way back, camera for documents, position on and refused, a notice while the app is closed, links from an e-mail, keyboard in long forms, no internet, back button. The list is in docs/ridemate/DEVICE_CHECKLIST.md.
