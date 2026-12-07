# MuseOS Android Lite

A super-light personal Android shell for the MuseOS dashboard. It is a
single native Java `Activity` plus the system WebView — no Capacitor,
Tauri, Kotlin, AndroidX, Gradle, or bundled web assets.

The APK opens `https://museos-ezar.vercel.app` and uses the dashboard's
existing email one-time-code login. No password, owner email, agent token,
Supabase secret, or signing key is embedded in the APK or this repository.

## Features

- JavaScript, DOM storage, cookies, and third-party cookies for Supabase Auth
- Dashboard and Supabase hosts stay in the WebView; other links open externally
- Android back button follows WebView history first
- File chooser and download handling
- Loading progress and an offline/error retry screen
- Cleartext traffic and mixed content blocked
- Camera/microphone/geolocation permission requests denied by default
- Vector/adaptive launcher icon, no heavy image assets

## Build

GitHub Actions workflow **Android Lite APK** builds the APK on
`workflow_dispatch` and when `android-lite/` changes on `main`. Download the
`museos-lite-apk` artifact from the workflow run.

Local build requires JDK 17 and an Android SDK with platform 35 and
build-tools 35:

```bash
export ANDROID_SDK_ROOT="$HOME/Android/Sdk"
bash android-lite/build.sh
```

Output: `android-lite/dist/museos-lite.apk`.

To use your own signing key, set `ANDROID_KEYSTORE_PATH`,
`ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, and optionally
`ANDROID_KEY_PASSWORD`. Never commit a keystore or password.

## Install and update limitation

CI builds without a configured keystore are signed with an ephemeral key
generated during that run. They are suitable for a fresh personal sideload,
but Android will not install them as an in-place update over a build signed
with a different key. Uninstalling first can remove the WebView session, so
expect to sign in again. Use a persistent private keystore for updateable
personal builds.

This shell does not add native push notifications; it is intentionally just
the dashboard in the smallest practical APK.

Licensed under Apache-2.0, same as MuseOS. See [`../LICENSE`](../LICENSE).
