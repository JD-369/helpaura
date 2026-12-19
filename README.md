# HelpAura 1.26

HelpAura is a TypeScript mobile demo based on the supplied v0 project. It runs in a browser, the Android preview shell, or a generated Capacitor project for Android or iOS.

## Google Maps in 1.26

- Set `HELPAURA_MAPS_KEY` in the local build environment and run `node build.mjs --email-links` before building the Android preview. The client key is visible in the generated HTML and APK. Keep demo builds private and use only a dedicated [Maps Demo Key](https://developers.google.com/maps/documentation/javascript/demo-key) for evaluation. This project does not publish the key to Git or CI. Never reuse a Firebase or server credential.
- The Android preview serves `www/map.html` from a separate local HTTPS origin. For a browser deployment, host that file on a dedicated HTTPS origin and set `HELPAURA_MAPS_ORIGIN` to its origin before building the main page. Use a different origin from the page that handles sign-in. Without a key, GPS pins, manually entered coordinates, direct distance and Google navigation links remain available.
- Google Maps JavaScript renders the picker and both worker maps. Places Text Search receives submitted queries and a city bias where available. Geocoding v4 provides address suggestions for GPS or a saved pin. Routes provides driving geometry and time per step, without live traffic. Distance and ETA update locally as the worker moves. A direct distance replaces an unavailable route and the app hides the ETA.
- The demo quota is shared across devices. Before production, replace the demo credentials with restricted production map credentials and put web service calls behind an authenticated, rate-limited server. Review [Google Maps Platform terms](https://cloud.google.com/maps-platform/terms) and retention limits before release.

## Addresses, notifications and reviews in 1.25

- Under **Profile → Saved addresses**, give a place a nickname and select the entrance on the map or use current location. Check the suggested street and city before saving. Home lists saved places. Direct bookings use the selected address and pin. Regular and emergency posts can still specify another site.
- The signed-in pilot ranks providers and available work by approximate distance where pins exist. Urgent requests remain first. The worker shares a service area rounded to a 0.02° grid. Unknown distances stay unlabelled. The in-app map stays available and **Full map → Open in Google Maps** passes the job destination to Google. Live GPS pauses while HelpAura is in the background.
- Confirmation releases the test earnings immediately. **Rate later** leaves the completed job eligible for one review. The customer gets one reminder on a later opening and can also rate the job in its details. **My performance** in the worker profile and Earnings lists ratings and written feedback. Only aggregate stars and counts are shared on public provider cards and profiles.
- Notification rows and Android alerts link to the relevant booking or conversation. The signed-in Android pilot uses Firebase Cloud Messaging for new requests, quotes, acceptance, payment, travel, work, chat, cancellation and ratings. Open once after updating and allow notifications. The active role registers its device and a local binding. Logout removes that binding. Android may delay or suppress delivery, especially after a force stop. Live calls still require a running app.

### Push configuration

The locally signed pilot APK uses the Android client for `app.helpaura.preview.v114`. Place its Firebase client file in `android-preview/google-services.json` and build with `-PupdateLocalPreview`. This file is ignored by Git. Parallel CI builds use another package and run without FCM. Keep sender credentials out of the app and source control.

For the pilot, apply `supabase/work.sql` and enable pg_net and Vault. Configure the Firebase service account with only `cloudmessaging.messages.create`. Store its JSON in Vault as `helpaura_sender_125` and the pilot's gateway anon JWT as `helpaura_gateway_125`. Deploy `supabase/functions/booking-push` with JWT verification enabled, then apply `supabase/push.sql`. Use a separate endpoint and Firebase project for another environment. The trigger passes a one-use ticket that expires after two minutes. Only the service role can claim it. FCM receives a device token, binding, event key and generic title. No address, chat content, review or photo is included. Check the Edge Function response status for failures. The in-app inbox reconciles on next sync.

## Journey tracking in 1.24

- Update both phones and the two Supabase functions. In a regular post, emergency or saved address, select **Set map pin**. Search for a landmark or use GPS, then tap the entrance or drag the map and confirm. You can also pin a saved address or add a missing pin from booking details. The worker gets the pin after acceptance. A pinned destination locks once travel begins.
- After test payment, the worker taps **Start journey**, allows precise location and opens **Full map** in the booking. **Fit route** restores the entire drive. Keep HelpAura visible on the worker phone with a network connection. Use **Resume GPS** after restarting. There is no background tracker.
- The customer's booking shows the remaining road distance, estimated driving time and progress from the initial distance. The app uses GPS updates, without live traffic. If routing fails, only direct distance is available. After 45 seconds without updates the time estimate disappears. Arrival or cancellation clears the shared trip and booking pin.
- Supabase receives the work pin and the latest distance and time summary. Worker GPS fixes and route geometry stay out of the booking. Google Maps receives the worker and work site coordinates for directions.

## Booking updates in 1.23

- Update both phones and use the matching SQL functions. The customer sees a test payment window when the worker accepts a direct booking or the customer selects a quote. Reopen it from booking details if dismissed.
- Only a successful test payment unlocks **Start journey**. The company test wallet holds the agreed amount on the booking. Customer confirmation releases it to the worker once. Cancellation records a refund and any existing travel deduction. The payment and earnings are simulated.
- Open the Home bell to read updates for the current role. Its red dot marks unread events. This device keeps the latest 150 notifications per profile. The inbox updates as bookings sync. Allow Android notifications for phone banners while HelpAura runs. Device settings may suppress banners or delay background sync. For closed-app delivery see the 1.26 instructions above.
- Incoming calls and outgoing calls play distinct tones while ringing. Voice notes show playback time and duration with a play/pause control.
- On the previous release, journeys could begin without payment. These jobs can still finish. Existing completed jobs retain their earnings.

## Requests, addresses and calls in 1.22

- Add up to six photos to a normal or emergency request. Combine camera shots and gallery selections, then remove individual thumbnails before submitting. Open the booking to see the photos.
- Add, select or remove addresses from **Profile → Saved addresses** or the Home location menu. Each profile keeps its list on this device. New requests and bookings use the selected address. Existing jobs keep their original address.
- Once a worker accepts or the customer selects a quote, chat and voice notes open. The customer can confirm **Test payment** in the booking to unlock **Call in app** for both participants. No funds move. Only completion and customer approval credit earnings.
- Update both phones and keep HelpAura in the foreground. Calls require microphone access and a working direct WebRTC connection. Signed-in calls use Google STUN for network discovery. There is no TURN relay, so restrictive networks can prevent calls. Supabase passes setup messages between the two participants. Old messages expire after 45 seconds and are cleaned up on sync. Audio flows directly between the devices.
- The one-phone test can simulate a payment. Calls require two endpoints. The temporary role-code test remains text only.

## Booking cards and home layout in 1.21

The banner is above search, and providers scroll horizontally. Booking cards show a status and an HA-###### display reference. These six digits are a convenience label and can repeat. Use the original internal ID for lookups. Tap a card to open the full details.

## Bookings and photos in 1.20

Busy providers can receive scheduled bookings and offers. They must go online to accept. Use the matching `supabase/work.sql` for signed-in accounts. Open a job to see its attachments, price, address, status and actions. Swipe between the two request tabs without losing a draft. After camera capture, choose **Retake** or **Use photo**.

## Profiles and appearance in 1.19

Tap the photo, name or pencil on the Profile tab to open personal details. Registered workers can also manage services, availability, pricing and verification documents there. Both themes use translucent panels, with reduced motion and reduced transparency supported where available.

## Work and customer approval in 1.18

1. The worker opens **Bookings** after accepting a booking or winning a quote. **Cancel** opens a confirmation with an optional reason. The worker can cancel for a full estimated refund until they confirm **Start journey**.
2. After the customer confirms test payment the worker can confirm departure, then tap **I’ve arrived** at the site. The customer sees a four-digit arrival code in the app and on the job card. Share it in person. Until verification, the customer can still cancel with the existing 75% travel deduction after departure. Verification locks cancellation.
3. The worker enters the code and slides to start work. Both sides see elapsed time. A worker can have only one running timer. Sliding to finish freezes the duration and requests customer review. Time never changes the agreed price.
4. The customer checks the work. **Confirm completion** credits the worker once and opens an optional rating window. Rate the work, add a comment or photo, or tap **Skip**. **Not finished yet** keeps the job pending and leaves chat open.
5. Upgrade both phones before testing. Existing completed jobs keep their credit. An existing journey continues with **I’ve arrived**. Signed-in job timestamps and status come from Supabase and survive app restarts. The one-phone and direct pairing demos are temporary. The role-code test supports text feedback only.

For signed-in accounts, use separate customer and provider logins for a booking. The pilot accepts feedback only from the customer who owns that job. The server checks every step, hides the code from worker snapshots, and pauses verification for one minute after five wrong attempts. A review photo is available to the two participants. Prompts appear while the app is open or after reconnecting.

## Profiles and pricing

- Tap **View [worker name]** on a quote to open a half-screen profile. Review their introduction, services, availability, usual rate and quote. Closing the panel leaves the job open. **Confirm worker** accepts the quote.
- A worker can add a photo during registration or in Edit profile and choose whether to show it to customers. Existing private photos stay private until shared. The fictional Divya Thomas uses the cleaning banner photo.
- Leave the usual rate blank for **Rate on request**. Customers can offer a rate when booking. The worker must accept before work begins. Existing jobs retain their original prices.
- Hourly work is billed by the minute. Each started 24-hour period or calendar month counts in full for daily and monthly rates. A month starting on January 31 runs to the last day of February at the same time. Scheduled quotes use the request’s unit. Emergency quotes stay flat. The separate role-code test supports hourly schedules only.
- Page changes, tab swipes, registration steps and popups use spring easing and respect reduced motion.

## Other preview features

- Emergency tabs follow horizontal drags, and the draft stays in place when quotes arrive. The customer profile now has a pencil edit control.
- Choose **Take photo → Allow camera** and grant the device permission when prompted. Choose **Not now** to keep using files. The app closes camera streams when leaving the view.
- Select a government ID type to reveal **Attach file** and **Take photo** within the field. Changing the type clears a pending file. Police clearance and course certificates remain optional.
- **Profile → Delete account** asks customers and workers to type `remove`. This clears the saved sign-in, both local profiles for that login and their documents on this device. Your HelpAura account, membership, worker listing, requests, bookings, chats and attachments stay on the server. You can sign back in. Providers must register again on this device. The one-phone test only ends its temporary session.
- Use the Gradle option `-PupdateLocalPreview` for a local 1.14, 1.15, 1.16 or 1.17 upgrade signed with the original key. The separate CI build uses `-PparallelInstall`.


- Posting an emergency opens **My emergencies** with the new request, delivery status and live quotes. Switching tabs preserves the form, attachments and scroll position.
- Take an issue photo with the camera or choose one from Gallery. Signed-in users and one-phone testers can add a photo and a voice note to requests and direct bookings, then send voice notes in accepted job chats. The role-code test is still text only.
- First-time providers complete personal details, document verification, work details and weekly availability. Choose one or more services, an optional rate and one time range for the selected days. Government ID is required. PCC and course certificates are optional. **Use fictional test files only.** Documents and registration completion stay on this device and files are unverified. A fresh installation requires registration again.
- Both profiles have a **Dark mode** switch. The theme applies to the whole installation.
- The CI APK installs separately as `app.helpaura.preview.v126`. Choose HelpAura 1.26 when opening a sign-in link. Sign in once on the new installation. The app stores a rotating refresh credential in IndexedDB, keeps access tokens in memory, and renews on expiry or restart. A revoked session requires login. If reopening offline, reconnect to resume. Log out before sharing a device.

## Shared pilot jobs

Install HelpAura 1.26 on both phones and select this version if Android asks where to open the sign-in link. Sign in with approved accounts as customer and provider. No pair codes are needed. Switch the worker online and keep both apps visible. Check for **Connected · Worker online** on the customer phone, then submit a new request. The worker receives normal requests and emergency alerts on Home. Alert status, quotes, confirmation, text chat, journey and completion sync across phones. Regular posts stay under Post → My requests. Use Emergency → Post emergency to send an urgent request and Emergency → My emergencies to see open quotes, select a worker or track the job. The badge counts available emergency quotes. Direct bookings use the worker’s published rate or the customer’s offer if no rate is listed.

Apply `supabase/work.sql` for a new project or rerun it to upgrade an earlier pilot in place. In a private SQL session, insert each approved lowercase email into `helpaura_private.pilot_members(email)`. Set enabled to false to revoke pilot access. The server checks confirmed email and auth.uid() for every request. It exposes no raw table reads, emails, phone fields or auth IDs to participants. Pilot customers see provider display names, shared portraits, categories, city, introduction, hours, rate and online state. Job posts may include photos and recordings. Keep private details out of these fields. Use fictional details, including in descriptions. Unassigned posts are visible to all pilot providers across trades. Direct requests go only to the chosen worker. Workers see only their own quotes. Addresses and job chat require acceptance. The same approved account can test both roles. Local jobs and old pair rooms are separate.

The app checks for updates every two seconds while active. Emergency popups are per worker for unassigned requests under 30 minutes old and before their chosen expiry. The half-screen alert counts down for ten seconds with a repeating two-tone signal. Opening or dismissing it stops the sound. Signed-in Android push is described above. Request media is visible to online workers who can see the job. Chat recordings are restricted to the participants. Attachments up to 1.8 MB after encoding as JPEG or audio are stored separately and fetched by ID. Payments are simulated. Shared records are kept until removal by the database owner. CI uses disposable PostgreSQL identities for `tests/work.mjs` and two isolated mobile browser contexts with simulated sign-in.

## Continue with Google

Install 1.26, select a role and tap **Continue with Google**. Use the phone’s browser to select a Google account and return to HelpAura. The current Google project is in testing mode. Manage testers in Google Auth Platform → Audience. Google login does not need a Supabase organization role, SMS, or a link in your inbox.

Use a web application OAuth client with the Supabase project’s exact HTTPS /auth/v1/callback URL. Configure its client ID and secret solely in the Supabase Google provider. Register `in.helpaura.mobile://auth/finish` as an allowed redirect. The older 1.9 and 1.10 callbacks remain separate. Android holds a pending callback privately until the web app handles it or five minutes pass. Launch, resume and focus all check for it. The APK opens a browser restricted to the configured Supabase authorization endpoint. Capacitor uses its Browser plugin. Only a random PKCE challenge leaves the device at launch. The verifier expires after ten minutes. The app exchanges the returned code for the signed-in Supabase identity and checks for a confirmed Google email. Local role selection gives no database privileges.

Test the connected build with `node build.mjs --email-links`, `node tests/google.mjs`, `node tests/email-link.mjs` and `node tests/session.mjs`. These simulate authentication. The android-return CI job also opens Android VIEW intents with the WebView running and on a fresh process. Only the separate emulator build uses mock authentication. Run `node tests/check-endpoint.mjs` to check the live redirect without signing in.

## Email sign-in on mobile

The 1.26 Android test APK uses the Supabase team email sender. Select a role, enter a project team email address, then open the newest sign-in or confirmation link on the same phone. Select HelpAura if prompted. SMS and numeric OTP are hidden in this build. The separate **Connect to Supabase** action starts the temporary two-device test using a role code. Email login alone does not connect that test.

The mobile build uses `node build.mjs --email-links`. The default project is the public client configuration in src/cloud.ts. Override both SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY together for another project. Allow the exact redirect `in.helpaura.mobile://auth/finish` in Authentication → URL Configuration and enable email signups, confirmation and magic links. No private credentials belong in a client build. The local browser demo remains available with `node build.mjs` without environment variables.

The app generates a PKCE verifier on the requesting device and holds it locally for the pending link. A new attempt replaces it. It is discarded after sign-in or cancellation and rejected after one hour. The app only accepts a matching Supabase identity. Earlier APKs register the same return link. Choose HelpAura 1.26 when prompted.

## Supabase database test on separate networks

1. In a dedicated Supabase test project, open **SQL Editor → New query** and run [supabase/helpaura.sql](supabase/helpaura.sql). Save the returned customer and worker codes privately. Each run issues a separate pair valid for seven days. Reuse the two codes from the same row. They are bearer credentials and are never needed in chat or GitHub.
2. The 1.26 test build includes the HelpAura URL and client publishable key. If using a different project, expand **Project settings** and use that project's URL and public publishable key beginning with `sb_publishable_`. Never enter secret keys or database passwords in the app. This test does not require OTP, anonymous signups, payment details or a service role key.
3. Install the 1.26 APK on both phones. Choose the customer role on one, provider on the other. Tap **Connect to Supabase** under Test emergency alerts, and enter the corresponding role code. The app remembers only the URL and publishable key.
4. Switch the worker online. On the customer device tap **Emergency → Fill sample emergency → Send emergency request**. Tap the worker popup, send a quote and select it under **Emergency → My emergencies**. Reconnect using the same codes to see the stored jobs.

This private test connects one customer to one worker. All provider listings route to that test worker. A server-side PostgreSQL function handles posted jobs, direct bookings, quotes, status changes, cancellation estimates, receipts, text chat after acceptance and earnings from completed work. It checks the role code on each operation and locks the test row while changing state. The app polls every 2.5 seconds while visible. Other app modes are separate. The test uses fictional data only. Job descriptions, addresses and messages are visible to the other tester. Profile edits are temporary. Attachments, live calls, payments, production identity and background push are outside this test.

The SQL creates two tables under helpaura_private and the public.helpaura_test RPC. Each test is limited to 100 jobs, each job to 100 chat messages. Codes expire after seven days. Expiry blocks access but leaves records for the database owner to remove. No existing HelpAura demo data is imported. To remove expired tests after review run `delete from helpaura_private.tests where expires_at <= now();` in the dashboard. Related jobs are removed by cascade.

CI runs the SQL on a disposable PostgreSQL database. It routes browser requests into that database to test permissions, job transitions and two-device sync. A separate deployment check uses the publishable key and a deliberately invalid code to verify the live endpoint rejects it. No private codes are used by CI.

## Test customer → worker emergency alerts

The Android preview installs separately as `app.helpaura.preview.v16`. Use fictional details and keep the app open. The test does not contact emergency services or dispatch real workers. Test sessions are temporary. Disconnecting or reloading ends them.

**One phone** — Choose **I need a service → Test on one phone**. Tap **Fill sample emergency**, then **Send emergency request → Open worker screen**. Tap the popup, submit a quote and switch to the customer to confirm it. Switch back to see the job in Bookings. This uses one shared in-memory session. Live calls require two phones.

**Two Android phones** — Install the same APK on both. Use the same private Wi-Fi with local device communication enabled. Select **I need a service** on one and **I provide a service** on the other. Tap **Pair two devices** on both. The customer taps **Create invite** and privately shares the code. The worker pastes it and taps **Connect to customer**. Android exchanges WebRTC connection details over Wi-Fi using a one-use invite containing a private IPv4 address, port and key. Keep the invite private. It expires in three minutes.

1. Wait for **Worker online** and **Customer connected**. On the customer phone choose **Emergency → Fill sample emergency → Send emergency request**.
2. A ten-second alert appears on the online worker’s screen. Tap it to open the job. The customer sees updates when the worker app receives the job, displays the alert and opens the request. The same status appears in **Emergency → My emergencies**.
3. Try another request with the worker offline. It stays grey until the worker goes online. Unexpired emergency jobs are eligible for an alert during their first 30 minutes. Sound and vibration depend on device settings.

If the invite fails, use **Use manual pairing instead** on both phones. Browsers use the manual flow by default. The existing paired voice and job workflow works with both methods.

## Provider workspace in 1.5

Use Skip → I provide a service → Try the provider demo. The demo starts online. New registered providers start offline. The switch on Home or Requests controls access to job details, quotes, travel, completion, chat and calls. Offline cards are grey and show only summaries. Bookings separates active and previous work. Earnings totals customer-confirmed job amounts and includes sample rows for demo users.

Online providers receive a ten-second foreground alert for eligible customer emergencies posted in the last 30 minutes, subject to earlier expiry. Tap it to open the request. The alert uses a repeating two-tone Web Audio signal and supported device vibration. Audio can require a tap after opening the app. Use a paired session or two tabs for a live demonstration. No background push or hosted dispatch is configured.

Profile → Edit accepts a photo, contact details, an introduction and sample government ID, police clearance, experience and achievement files. Attach a PDF, JPEG or PNG up to 5 MB per category per save, with 16 files total. Document files stay in IndexedDB or in temporary memory during pairing. They do not change public verification badges. Use fictional documents only. There is no protected production document service.

## Changes in 1.4

- Next, Skip and swipes move the onboarding text without reloading the photo. Log out asks for confirmation, including in a paired session.
- Each home offer stays still for three seconds after scrolling stops. Swipe manually or use the pause button. Autoplay starts paused when the device requests reduced motion.
- Choose **Email** or **Phone** for a single one-time code. Delivery is off until a project is connected. Use **Try the customer demo**, **Try the provider demo** or **Use a local password** in the offline build.
- The GitHub Actions APK installs separately as `app.helpaura.preview.v14`. It starts with empty storage and leaves earlier installations untouched.

## Optional numeric OTP build (separate from the 1.26 mobile build)

1. In Supabase Auth, enable [email OTP](https://supabase.com/docs/guides/auth/auth-email-passwordless) and put the numeric code `{{ .Token }}` in both the Magic Link and Confirm signup email templates. Configure [custom SMTP](https://supabase.com/docs/guides/auth/auth-smtp) to reach users outside the project team.
2. Enable [phone login](https://supabase.com/docs/guides/auth/phone-login) and configure an SMS provider in Supabase. Keep sender credentials there. Allow signups for first-time users and configure rate limits before opening delivery to the public.
3. In GitHub → Settings → Secrets and variables → Actions → Variables, set `SUPABASE_URL` to your project URL (`https://PROJECTREF.supabase.co`) and `SUPABASE_PUBLISHABLE_KEY` to your public `sb_publishable_…` key. Both values ship in the app. Never supply secret or service-role keys. Local builds use the same two environment variables with `node build.mjs`.
4. Run `node build.mjs` with both environment variables and without `--email-links` for the numeric OTP variant. The standard CI preview uses links.

A connected build hides the demo sign-in options. Each request goes only to the selected email address or SMS number. Ten-digit Indian mobile numbers default to +91. Include the country code for other numbers. Verify each method with a test recipient before rollout. Signing in separately by email and phone can create different accounts. The app does not link identities.

In this separate numeric OTP build, Supabase verifies identity only. Session renewal works as in the mobile build when Supabase returns a refresh token. User roles are local choices with no server permissions. Profiles, requests and messages still use local demo storage. Deleting a profile on this device does not remove the Supabase user. A production deployment needs server-side authorization, storage and account management.

## Changes in 1.3

Drag the booking cards horizontally to move between Current and Previous. The active tab follows the drag, and each list remembers its vertical scroll position. Tapping the tabs or using the arrow keys also works.

## Changes in 1.2

- **Post → New request** creates a request. **My requests** tracks regular posts and quotes. **Emergency → My emergencies** tracks urgent posts and their quotes. **Bookings** contains only requests made through a specific provider profile.
- Providers use **Send quote** to propose a rate in the scheduled unit or a flat amount for emergencies. Customers compare totals before confirming one provider. The offline customer demo includes two labelled example quotes for practice. Both route to the local provider demo. Paired sessions and registered customers receive only submitted quotes.
- Tap **Use current location** for a one-time location request. Google Maps looks up an approximate address. Check the result before submitting. Manual entry works without location permission.
- Tap the name or photo on **Profile** to edit details. Removing a profile from this device requires typing `remove` in the confirmation dialog.
- Profile and job text chats check for phone numbers, including digit words, country codes, common keyboard substitutions and fragments across messages. This client-side heuristic may miss disguises or reject harmless text. It does not analyse voice, photos or live calls.

## Try a booking

Run `node build.mjs` with Node 24.12 or later. Open `www/index.html` in a recent browser, or install the Android preview. Use fictional details.

1. Choose **Skip → I need a service → Try the customer demo**. Swipe the offers or provider cards. **Others** opens searchable service categories. You can post a request if a category has no local listings.
2. Open **Profile → Edit** to change the name, phone, email, city and default address. The sign-in ID stays the same. Sample providers are in Kochi. The PCC badge uses a sample certificate flag only.
3. Book an available provider or open **Post**. Choose start and end dates and times. Select hourly, daily or monthly pricing for a posted job. Hourly charges include overnight hours and round to the nearest paise. A 36-hour job at ₹350 per hour totals ₹12,600.
4. Add photos or record up to 60 seconds of audio. You can review and remove either before submitting. For **Emergency**, the expiry is 1–60 minutes from posting, defaulting to 60. Open requests expire automatically while active or on the next launch. Emergencies with a selected quote remain in My emergencies.
5. Switch roles through **Profile → Log out → confirm Log out → I provide a service → Try the provider demo**. The demo provider can act for any listed worker. Registered providers see matching public requests. Accept a direct booking, or have the customer choose your quote, to enable **Chat & voice** and **Call in app**. **Start journey** changes the cancellation terms. On arrival, verify the customer’s code. Slide to start and finish, then have the customer rate and confirm the work.
6. Until arrival verification, customers can cancel active work from **Bookings**, **My requests** or **My emergencies** with a required reason. Before travel, the estimated refund is 100%. After travel starts, 75% is deducted and 25% is refundable. If travel starts during confirmation, review the updated estimate before proceeding. Previous bookings show the reason and amounts.

## Test two-way audio

For separate devices, join the same Wi-Fi and start from the sign-in screen on both. Choose the customer role on one device and the provider role on the other.

1. For manual pairing, tap **Pair two devices** on both and choose **Use manual pairing instead** if available. The customer creates an invite and shares the entire code privately with the provider.
2. The provider pastes it, taps **Create reply** and returns the new code. The customer pastes the reply and taps **Connect**. Codes expire after three minutes.
3. Create a new job in the paired session. After the provider accepts a direct booking or the customer selects a quote, open the booking to send voice messages. Confirm a test payment as the customer to unlock calls. Keep both apps open and grant microphone access when prompted. The recipient can answer or decline. Either participant can mute or hang up.

Pairing uses a direct WebRTC data channel and shares new job details, attachments, status and messages with the paired device. The temporary session starts empty and ends on disconnect or reload. No local account database is transferred. Use only with a trusted tester. There is no hosted signalling or TURN relay. Networks that block local peer traffic may prevent pairing or calls. Use compatible browsers with a secure context and WebRTC support.

Alternatively, serve the app on localhost and open two tabs in one browser profile. Use the regular customer and provider demos in separate tabs. If the second tab opens an existing account, log out in that tab and choose the other role. The tabs share local storage and IndexedDB, and exchange call signals via BroadcastChannel. For a standalone APK on one device you can switch roles to review messages, but live calls require a second participant.

## Data and limits

Regular demo profiles, requests, bookings, chat history, favourites and notices are stored locally. Media is stored in IndexedDB. Clearing app storage resets the demo. Test passwords use salted PBKDF2 through Web Crypto. This is editable client-side data. There is no hosted marketplace, payment or refund processing, provider verification service, real dispatch, background ringing or push notification system. Pre-booking replies, reviews, transactions, promotions and sample earnings are examples. Never rely on this demo for emergency assistance.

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

Set BROWSER_CHANNEL to chrome to use an installed Google Chrome. The sign-in tests simulate Supabase responses without sending email or SMS. They check channel selection, invalid codes, resend, session handling, logout confirmation, onboarding and banner timing. The Playwright suite covers four viewport sizes, both roles, account creation and login, request completion, navigation, chat escaping, busy providers, booking cancellation and reload persistence. Additional tests use simulated microphones in two tabs and separate browser contexts for media, real WebRTC audio tracks, acceptance, travel, refund changes and emergency expiry.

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

The platform scripts rebuild the shared bundle, sync it, add the camera, microphone and related permissions with permissions.mjs, then open the IDE. Replace the example identifier app.hepaura.mobile with your own identifier before distribution. Generated platform folders, signing credentials and dependencies are excluded from this source package.

## Android preview APK

**GitHub builds** — Open the latest successful HelpAura preview run in Actions and download the HelpAura-preview artifact. Extract the ZIP to find the Android test APK and standalone HTML. A fresh debug certificate is generated on each runner. To retain local data across builds, sign with a consistent key outside this repository.

The independent test app in `android-preview` embeds the same HTML with package ID `app.hepaura.preview`. It targets API 35, requires API 26 or later and needs an up-to-date Android System WebView. Network permission enables WebRTC peers. The host blocks external page navigation, grants audio capture only for the embedded page with Android permission and uses the system image picker.

To rebuild, run `node build.mjs`, open `android-preview` as a standalone Android Studio project and build a debug APK with Android SDK 35 and Gradle 8.13. A different signing identity requires uninstalling the previous preview, which clears its local data.
