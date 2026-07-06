# SDK Integration Guide

This guide walks through integrating the ControlKit Android SDK into an **existing** application.
If you just want to run the bundled demo, see [Installation](./installation.md) instead.

You will need a running backend and an API key for the environment you're targeting (see
[Installation](./installation.md); the key comes from `npm run seed` or the portal's Projects
screen).

## Requirements

- `minSdk` **23** or higher (the SDK module targets `minSdk = 23`).
- Java/Kotlin compiled against **JDK 17** (`jvmTarget = 17`).
- The SDK pulls in OkHttp, Kotlin coroutines, and AndroidX WorkManager transitively — you don't
  add them yourself.

## 1. Add the Gradle dependency

ControlKit is currently distributed as a **source Gradle module**, not a published Maven artifact.
Include the module in your project and depend on it.

In `settings.gradle.kts`, make the module visible (adjust the path to wherever
`controlkit-sdk` lives relative to your project):

```kotlin
include(":controlkit-sdk")
project(":controlkit-sdk").projectDir = file("../controlkit/android/controlkit-sdk")
```

In your app module's `build.gradle.kts`:

```kotlin
dependencies {
    implementation(project(":controlkit-sdk"))
}
```

> If ControlKit is later published to a Maven repository, this becomes a normal coordinate such as
> `implementation("com.controlkit:controlkit-sdk:<version>")`. The public API described in the
> [SDK API Reference](./sdk-api-reference.md) stays the same either way.

## 2. AndroidManifest changes

The SDK needs internet access. Its library manifest already declares:

```xml
<uses-permission android:name="android.permission.INTERNET" />
```

This **merges automatically** into your app via the manifest merger, so you normally don't add
anything. Two cases where you do touch the manifest:

- **Plaintext HTTP (development only).** If your `baseUrl` is `http://…` (e.g. the emulator's
  `http://10.0.2.2:4000`), Android blocks cleartext by default. Enable it for development:

  ```xml
  <application
      android:usesCleartextTraffic="true"
      … >
  ```

  For production use **HTTPS** and leave cleartext disabled. Prefer a scoped
  `network_security_config` over a blanket `usesCleartextTraffic` if you must allow cleartext to a
  single host.

- **Custom `Application` class.** Registering your `Application` subclass (below) requires the
  `android:name` attribute on `<application>`.

## 3. Initialize in your Application class

Call [`ControlKit.init`](./sdk-api-reference.md#init) **once**, as early as possible — the
`Application.onCreate` callback is the right place. `init` loads the local cache synchronously, so
the first `isEnabled`/`getXxx` calls after a relaunch already return real data.

```kotlin
class MyApplication : Application() {
    override fun onCreate() {
        super.onCreate()

        ControlKit.init(
            context     = this,
            apiKey      = BuildConfig.CONTROLKIT_API_KEY,
            environment = BuildConfig.CONTROLKIT_ENV,      // e.g. "production"
            baseUrl     = BuildConfig.CONTROLKIT_BASE_URL, // e.g. "https://config.example.com"
            defaults    = ControlKitDefaults(
                features = mapOf(
                    "dark_mode"        to false,
                    "show_buy_button"  to true,
                ),
                config = mapOf(
                    "welcome_text" to "Welcome",
                    "max_items"    to 10,
                ),
            ),
        )
    }
}
```

Register it in the manifest:

```xml
<application
    android:name=".MyApplication"
    … >
```

`defaults` are used before the first successful fetch **and** before any cache exists (e.g. a
fresh install that's offline). Always provide defaults for every key your UI reads — see
[Best Practices → Always provide default values](./best-practices.md#always-provide-default-values).

## 4. Trigger a fetch and read values

`init` starts background refreshing automatically, but you can also fetch on demand. Then read
values with the typed accessors:

```kotlin
// Anywhere with a coroutine scope (e.g. a ViewModel):
viewModelScope.launch {
    runCatching { ControlKit.fetch() }   // suspend; throws on network error
}

val darkMode  = ControlKit.isEnabled("dark_mode", defaultValue = false)
val welcome   = ControlKit.getString("welcome_text", "Welcome")
val maxItems  = ControlKit.getInt("max_items", 10)
```

For Jetpack Compose, observe `ControlKit.configVersion` so the UI recomposes when a background
refresh brings new data — see [Examples → Reactive reads in Compose](./examples.md#reactive-reads-in-jetpack-compose).

## 5. API key configuration

Each API key is bound to **one project and one environment** on the backend. Treat keys as
config, not source:

- **Do not hard‑code** keys in committed source. The demo reads them from `local.properties` (via
  `BuildConfig`) so they never enter version control:

  ```kotlin
  // demo-app/build.gradle.kts
  buildConfigField("String", "CONTROLKIT_API_KEY", "\"$controlKitApiKey\"")
  ```

- Other acceptable sources: Gradle properties from CI secrets, a resource that's injected at build
  time, or your dependency‑injection layer. The SDK only needs the string at `init`.
- If a key is passed for the wrong environment (see below), the backend rejects the request with
  `403`. See [Troubleshooting → Wrong environment](./troubleshooting.md#wrong-environment).

## 6. Base URL configuration

`baseUrl` is the root of your backend (no trailing `/sdk`). The SDK appends
`/sdk/config?environment=<env>` itself.

| Context | Typical `baseUrl` |
|---------|-------------------|
| Emulator → backend on your machine | `http://10.0.2.2:4000` |
| Physical device → backend on your machine | `http://<your-LAN-IP>:4000` |
| Production | `https://config.yourcompany.com` |

Use **HTTPS in production**. Only development against a local backend needs cleartext HTTP (see
[AndroidManifest changes](#2-androidmanifest-changes)).

## 7. Environment configuration

The `environment` you pass to `init` must match the environment the API key was minted for
(`production`, `staging`, or any custom name you created in the portal). The SDK sends it as
`?environment=<env>`, and the backend verifies it against the key. Keeping environments separate
lets you validate a release in `staging` and then **promote** it to `production` from the portal —
see [Portal → Versions](./portal.md#versions).

A common pattern is one build variant per environment, each with its own key and `environment`
string sourced from `BuildConfig`.

## Integration checklist

- [ ] `controlkit-sdk` module is on the classpath (`implementation(project(":controlkit-sdk"))`).
- [ ] `ControlKit.init(...)` is called once in `Application.onCreate`.
- [ ] Your `Application` subclass is registered with `android:name`.
- [ ] `apiKey`, `baseUrl`, and `environment` come from config, not hard‑coded source.
- [ ] `defaults` cover every key your UI reads.
- [ ] Cleartext is enabled **only** for local HTTP development; production uses HTTPS.

## Next steps

- [SDK API Reference](./sdk-api-reference.md) — every function in detail.
- [Internal SDK Architecture](./sdk-architecture.md) — what happens under the hood.
- [Examples](./examples.md) — complete, copy‑paste samples.
