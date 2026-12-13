# HepAura

HepAura is an offline mobile demo built from the supplied v0 project. The TypeScript interface uses the original photos, service listings and navy and amber palette. It runs in a modern browser, the included Android preview shell, or Capacitor on Android and iOS.

## Try it

From a fresh clone, run `node build.mjs` with Node 24.12 or later to generate the offline app. This step uses only Node’s built-in modules.

Open `www/index.html` directly in Chrome or Safari. A recent browser with local storage enabled works best. To run without installing packages, serve the same file from localhost or use the included standalone HTML. The APK uses a separate data store.

1. Tap **Skip**, then **I need a service** and **Try the customer demo**.
2. Search for Rahul, save him, try Chat, and pick a future time for a sample booking. Check **Bookings** to cancel it.
3. In **Post**, describe a job and set a budget. Choose **Profile → Log out**.
4. Choose **I provide a service** and **Try the provider demo**. Accept the job, open **My jobs** and mark it complete. Check the new earnings figure.
5. Return to the customer demo on the same device to see the update in notifications and previous bookings.

The sample provider sees all trades. Newly registered providers see matching requests. Direct bookings with the five listed workers are local calendar records. Posted jobs and priority requests go to the local request board. The seeded listings are in Kochi.

## Data and limits

Use fictional details. This demo stores profiles, a session ID, bookings, favourites, notifications, requests and chat history in local storage. Test passwords use a random salt and PBKDF2 through Web Crypto. Browser storage is editable and does not provide production account security. Local profiles on one device share the request board. Clearing app storage resets the demo. Use one active window to avoid conflicting edits.

Chat replies are scripted. Reviews, availability, prices, promotions, transaction history and starting earnings are examples. Promotions do not process discounts. No real bookings, outgoing messages, emergency dispatch, payment processing, GPS, remote authentication, cross-device sync or push notifications are connected.

## Build and test

Use Node 24.12 or later. Run from the folder containing package.json.

```sh
node build.mjs
```

The dependency-free builder strips TypeScript annotations and inlines the modules, Lucide icons, CSS and local photos into www/index.html. Keep internal imports as single-line named imports without aliases. All modules share the generated script scope. The build checks JavaScript syntax. For static type checking and browser tests, install the development dependencies.

```sh
npm install
npm run check
npx playwright install chromium
npm test
```

Set BROWSER_CHANNEL to chrome to use an installed Google Chrome. The Playwright suite covers four viewport sizes, both roles, account creation and login, request completion, navigation, chat escaping, busy providers, booking cancellation and reload persistence.

## Capacitor projects

Use the platform SDKs and IDEs for [Capacitor 8](https://capacitorjs.com/docs/v8/getting-started). Run npm install and npm run build first. Generate each native project once on the appropriate host.

```sh
npx cap add android
npm run android
```

For iOS, use a Mac with Xcode and select a development team for signing.

```sh
npx cap add ios
npm run ios
```

The platform scripts rebuild the shared bundle, sync it, then open the IDE. Replace the example identifier app.hepaura.mobile with your own identifier before distribution. Generated platform folders, signing credentials and dependencies are excluded from this source package.

## Android preview APK

The supplied APK is an independent test build using the small WebView host under android-preview, package app.hepaura.preview. It embeds the same www/index.html and requests no network permission. It targets API 35, requires API 26 or later and needs an up-to-date Android System WebView. It was signed with a temporary test certificate. The preview is separate from the Capacitor application.

To rebuild that host, run node build.mjs, open android-preview as a standalone Android Studio project and build a debug APK with Android SDK 35 and Gradle 8.13. A new signing identity requires uninstalling the earlier preview first, which clears its local data.

The supplied APK was packaged with cached Android classes, D8 and apksig. The Java compiler emitted the class files and then reported a permissions error closing the SDK archive. D8 compiled the emitted classes. The APK signature, launcher manifest, resource alignment and embedded web bundle were checked. Device installation, native runtime behaviour, full static type checking and iOS compilation remain unverified.

## Project files

- src/model.ts handles local profiles, state and sample jobs.
- src/data.ts contains the supplied provider, booking and transaction examples.
- src/views.ts renders screens and sheets. src/app.ts handles navigation, forms and interactions.
- src/app.css defines touch layouts and safe areas.
- assets contains the v0 images and the Lucide licence. The launcher icon uses the Lucide wrench.
- tests/mobile.mjs contains the browser regression suite.
